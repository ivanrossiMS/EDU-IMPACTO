import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'
import {
  getAdminClient,
  findAuthUserByEmail,
  invalidateAuthUsersCache,
} from '@/lib/server/supabaseAdminSingleton'
import { clearAuthGuardCache, resolveUserRole } from '@/lib/server/authGuard'
import { extractClientIp, isTurnstileEnabled, verifyTurnstileToken } from '@/lib/server/turnstile'
import { enviarEmailRecuperacaoSenha } from '@/lib/server/emailService'
import { isNonDeliverableTestEmail } from '@/lib/utils/emailValidation'
import {
  isStudentAccessBlocked,
  isResponsavelAccessBlocked,
  checkResponsavelHasActiveStudent,
} from '@/lib/server/studentStatusHelper'
import { quotePostgrestValue } from '@/lib/server/postgrestSanitize'

export const dynamic = 'force-dynamic'

const RECOVER_IP_WINDOW_MS = 5 * 60 * 1000
const RECOVER_IP_MAX = 5
const RECOVER_EMAIL_COOLDOWN_MS = 60 * 1000
const recoverIpMap = new Map<string, { count: number; resetAt: number }>()
const recoverEmailMap = new Map<string, number>()

const isValidEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && !email.endsWith('@impactoedu.local')

const isSamePasswordError = (err: any): boolean => {
  if (!err) return false
  const msg = (err.message || '').toLowerCase()
  const code = (err.code || '').toLowerCase()
  return (
    code === 'same_password' ||
    msg.includes('different from the old password') ||
    msg.includes('should be different') ||
    msg.includes('same password') ||
    (err.status === 422 && msg.includes('password'))
  )
}

function resolveSafeOrigin(request: Request, clientOrigin?: string): string {
  const allowedOrigins = new Set<string>([
    'https://impacto-edu.net',
    'https://www.impacto-edu.net',
    'https://resilient-cuchufli-2b4125.netlify.app',
  ])

  const envUrls = [
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
  ]
  for (const raw of envUrls) {
    if (!raw) continue
    try {
      const u = new URL(raw.trim())
      if (u.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && u.protocol === 'http:')) {
        allowedOrigins.add(u.origin)
      }
    } catch {}
  }

  try {
    const reqUrl = new URL(request.url)
    if (
      reqUrl.hostname === 'localhost' ||
      reqUrl.hostname === '127.0.0.1' ||
      reqUrl.hostname.endsWith('.impacto-edu.net') ||
      reqUrl.hostname.endsWith('.netlify.app')
    ) {
      allowedOrigins.add(reqUrl.origin)
    }
  } catch {}

  const candidates = [
    clientOrigin,
    request.headers.get('origin'),
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
  ].filter(Boolean) as string[]

  for (const c of candidates) {
    try {
      const u = new URL(c.trim())
      if (allowedOrigins.has(u.origin)) {
        return u.origin
      }
    } catch {}
  }

  try {
    const reqOrigin = new URL(request.url).origin
    if (allowedOrigins.has(reqOrigin)) return reqOrigin
  } catch {}

  return process.env.NEXT_PUBLIC_SITE_URL || 'https://impacto-edu.net'
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const rawEmail = typeof body.email === 'string' ? body.email : ''
    const cleanEmail = rawEmail.trim().toLowerCase()

    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      return NextResponse.json(
        { error: 'Por favor, informe um endereço de e-mail válido.' },
        { status: 400 }
      )
    }

    if (isNonDeliverableTestEmail(cleanEmail)) {
      return NextResponse.json(
        {
          error:
            'O domínio deste e-mail é reservado para testes/exemplos (RFC 2606) e não recebe mensagens. Por favor, informe um endereço de e-mail válido.',
        },
        { status: 400 }
      )
    }

    const clientIp = extractClientIp(request) || 'unknown'
    const roleCtx = await resolveUserRole(request).catch(() => null)
    const isAuthedStaff = Boolean(roleCtx && !roleCtx.errorResponse && roleCtx.isStaff)
    if (!isAuthedStaff) {
      const captchaCheck = await verifyTurnstileToken(
        body.captchaToken,
        clientIp !== 'unknown' ? clientIp : undefined
      )
      if (!captchaCheck.ok) {
        return NextResponse.json(
          { error: captchaCheck.error, captchaFailed: true },
          { status: 400 }
        )
      }
    }

    const nowMs = Date.now()
    if (recoverIpMap.size > 2000) recoverIpMap.clear()
    if (recoverEmailMap.size > 2000) recoverEmailMap.clear()

    if (clientIp !== 'unknown') {
      const ipEntry = recoverIpMap.get(clientIp)
      if (!ipEntry || ipEntry.resetAt <= nowMs) {
        recoverIpMap.set(clientIp, { count: 1, resetAt: nowMs + RECOVER_IP_WINDOW_MS })
      } else if (ipEntry.count >= RECOVER_IP_MAX) {
        const waitSecs = Math.max(1, Math.ceil((ipEntry.resetAt - nowMs) / 1000))
        return NextResponse.json(
          { error: `Muitas solicitações de recuperação. Aguarde ${waitSecs} segundos e tente novamente.` },
          { status: 429 }
        )
      } else {
        ipEntry.count += 1
      }
    }

    const emailCooldownUntil = recoverEmailMap.get(cleanEmail) || 0
    if (emailCooldownUntil > nowMs) {
      const waitSecs = Math.max(1, Math.ceil((emailCooldownUntil - nowMs) / 1000))
      return NextResponse.json(
        { error: `Aguarde ${waitSecs} segundos antes de solicitar outro link de recuperação.` },
        { status: 429 }
      )
    }
    recoverEmailMap.set(cleanEmail, nowMs + RECOVER_EMAIL_COOLDOWN_MS)

    const baseOrigin = resolveSafeOrigin(request, body.origin)
    const supabaseAdmin = getAdminClient()

    // 1. Verifica cadastro em system_users, responsaveis, alunos e auth.users
    const [sysRes, respRes, alunoRes, initialAuthUser] = await Promise.all([
      supabaseAdmin
        .from('system_users')
        .select('id, nome, email, cargo, perfil, status, auth_id, senha_definida')
        .ilike('email', cleanEmail)
        .limit(1),
      supabaseAdmin
        .from('responsaveis')
        .select('id, nome, email, auth_id, proibido, dados')
        .ilike('email', cleanEmail)
        .limit(1),
      supabaseAdmin
        .from('alunos')
        .select('id, nome, email, matricula, dados, status')
        .or(`email.ilike.${quotePostgrestValue(cleanEmail)},dados->>email.ilike.${quotePostgrestValue(cleanEmail)}`)
        .limit(1),
      findAuthUserByEmail(cleanEmail),
    ])

    const sysUser = sysRes.data?.[0] || null
    const respUser = respRes.data?.[0] || null
    const alunoUser = alunoRes.data?.[0] || null
    let existingAuthUser = initialAuthUser

    // Se for aluno e ainda não localizou pelo e-mail real, verifica se já fez primeiro acesso com e-mail virtual
    if (!existingAuthUser && alunoUser) {
      const matricula = alunoUser.matricula || alunoUser.dados?.codigo || alunoUser.id
      if (matricula) {
        const virtualEmail = `aluno.${matricula}@impactoedu.local`.toLowerCase()
        existingAuthUser = await findAuthUserByEmail(virtualEmail)
      }
    }

    if (!sysUser && !respUser && !alunoUser && !existingAuthUser) {
      return NextResponse.json(
        {
          error:
            'Nenhum cadastro ativo encontrado com este e-mail. Verifique se digitou o e-mail cadastrado na secretaria escolar.',
        },
        { status: 404 }
      )
    }

    const isSysInactive = Boolean(sysUser && String(sysUser.status || '').trim().toLowerCase() === 'inativo')
    if (isSysInactive && !respUser && !alunoUser) {
      return NextResponse.json(
        { error: 'Acesso bloqueado: Usuário inativo. Contate o suporte ou a secretaria.' },
        { status: 403 }
      )
    }

    const effectiveSysUser = sysUser && !isSysInactive ? sysUser : null

    if (!effectiveSysUser && respUser) {
      if (isResponsavelAccessBlocked(respUser)) {
        return NextResponse.json(
          { error: 'Acesso bloqueado: Conta de responsável inativa. Contate a secretaria escolar.' },
          { status: 403 }
        )
      }

      const { data: links } = await supabaseAdmin
        .from('aluno_responsavel')
        .select('resp_financeiro, resp_pedagogico')
        .eq('responsavel_id', respUser.id)

      const isAllowed = (links || []).some(
        (l: any) => l.resp_financeiro === true || l.resp_pedagogico === true
      )

      if (!isAllowed && !alunoUser) {
        return NextResponse.json(
          {
            error:
              'Acesso não autorizado. Apenas responsáveis Financeiro ou Pedagógico possuem login no sistema.',
          },
          { status: 403 }
        )
      }

      const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(respUser.id), {
        requireFinOrPed: true,
        supabaseClient: supabaseAdmin,
      })

      if (!hasActiveStudent && (!alunoUser || isStudentAccessBlocked(alunoUser))) {
        return NextResponse.json(
          {
            error:
              'Acesso bloqueado: Não há alunos ativos vinculados a este responsável. Por favor, verifique com a secretaria escolar.',
          },
          { status: 403 }
        )
      }
    }

    if (!effectiveSysUser && !respUser && alunoUser) {
      if (isStudentAccessBlocked(alunoUser)) {
        return NextResponse.json(
          { error: 'Acesso bloqueado: Matrícula inativa. Por favor, verifique com a secretaria escolar.' },
          { status: 403 }
        )
      }
    }

    const nomeDestinatario =
      effectiveSysUser?.nome ||
      respUser?.nome ||
      alunoUser?.nome ||
      existingAuthUser?.user_metadata?.nome ||
      undefined

    // 2. Verifica se o usuário já realizou o Primeiro Acesso (primeiro cadastro de senha).
    // Caso ainda não tenha feito o Primeiro Acesso, bloqueia o envio de redefinição e orienta o usuário.
    const hasAuthSignInOrConfirmation = Boolean(
      existingAuthUser &&
        (existingAuthUser.last_sign_in_at ||
          existingAuthUser.user_metadata?.password_confirmed_at)
    )

    const hasCompletedFirstAccess = effectiveSysUser
      ? Boolean(
          existingAuthUser &&
            (effectiveSysUser.senha_definida === true || hasAuthSignInOrConfirmation)
        )
      : hasAuthSignInOrConfirmation

    if (!hasCompletedFirstAccess) {
      return NextResponse.json(
        {
          error:
            'Você ainda não realizou o seu Primeiro Acesso. Para cadastrar sua senha pela primeira vez, volte para a tela de login, clique em "Primeiro Acesso" e siga as instruções enviadas para o seu e-mail.',
          needsFirstAccess: true,
        },
        { status: 403 }
      )
    }

    // Se o aluno já tinha feito Primeiro Acesso com e-mail virtual e agora possui e-mail real cadastrado, sincroniza antes de gerar o link
    if (existingAuthUser && existingAuthUser.email?.toLowerCase() !== cleanEmail) {
      await supabaseAdmin.auth.admin
        .updateUserById(existingAuthUser.id, {
          email: cleanEmail,
          email_confirm: true,
        })
        .catch(() => {})
      invalidateAuthUsersCache()
    }

    // 3. Gera o link/token de recuperação via Supabase Admin API
    const redirectTarget = `${baseOrigin}/atualizar-senha`
    const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
      type: 'recovery',
      email: cleanEmail,
      options: {
        redirectTo: redirectTarget,
      },
    })

    if (linkErr || !linkData?.properties) {
      console.warn('[API recover-password] generateLink error:', linkErr?.message)
      return NextResponse.json(
        { error: linkErr?.message || 'Não foi possível gerar o link de recuperação.' },
        { status: 500 }
      )
    }

    let hashedToken = linkData.properties.hashed_token || ''
    if (!hashedToken && linkData.properties.action_link) {
      try {
        const actionUrl = new URL(linkData.properties.action_link)
        hashedToken = actionUrl.searchParams.get('token') || ''
      } catch {}
    }

    // Link direto para /atualizar-senha com token_hash, evitando o redirect_to para / da Site URL do Supabase
    const directResetUrl = hashedToken
      ? `${baseOrigin}/atualizar-senha?token_hash=${encodeURIComponent(hashedToken)}&type=recovery`
      : linkData.properties.action_link

    const emailResult = await enviarEmailRecuperacaoSenha({
      destinatario: cleanEmail,
      nomeDestinatario,
      resetUrl: directResetUrl,
    })

    if (!emailResult.success) {
      if (isTurnstileEnabled()) {
        console.warn('[API recover-password] Falha no envio SMTP direto (Turnstile ativo, fallback resetPasswordForEmail ignorado):', emailResult.error)
        return NextResponse.json(
          { error: 'Não foi possível enviar o e-mail de recuperação no momento. Tente novamente em instantes.' },
          { status: 500 }
        )
      }
      console.warn(
        '[API recover-password] Falha no envio SMTP direto, acionando fallback Supabase:',
        emailResult.error
      )
      const { error: fallbackErr } = await supabaseAdmin.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectTarget,
      })
      if (fallbackErr) {
        return NextResponse.json({ error: fallbackErr.message }, { status: 500 })
      }
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error('[API recover-password POST] Error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao processar recuperação de senha.' },
      { status: 500 }
    )
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const { accessToken, tokenHash, newPassword } = body

    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return NextResponse.json(
        { error: 'A senha deve ter no mínimo 6 caracteres.' },
        { status: 400 }
      )
    }

    const supabaseAdmin = getAdminClient()
    let targetUser: any = null

    if (accessToken && typeof accessToken === 'string') {
      const { data, error } = await supabaseAdmin.auth.getUser(accessToken)
      if (!error && data?.user) {
        targetUser = data.user
      }
    }

    if (!targetUser && tokenHash && typeof tokenHash === 'string') {
      const tempClient = createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false, autoRefreshToken: false } }
      )
      const { data, error } = await tempClient.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'recovery',
      })
      if (!error && data?.user) {
        targetUser = data.user
      }
    }

    if (!targetUser?.id) {
      return NextResponse.json(
        { error: 'Sessão de recuperação inválida ou expirada. Solicite um novo link.' },
        { status: 401 }
      )
    }

    const userEmail = (targetUser.email || '').trim().toLowerCase()
    if (userEmail) {
      const [sysRowsRes, respRowsRes, alunoRowsRes] = await Promise.all([
        supabaseAdmin
          .from('system_users')
          .select('id, status, senha_definida')
          .ilike('email', userEmail)
          .limit(1),
        supabaseAdmin
          .from('responsaveis')
          .select('id, proibido, dados')
          .ilike('email', userEmail)
          .limit(1),
        supabaseAdmin
          .from('alunos')
          .select('id, status, dados')
          .or(`email.ilike.${quotePostgrestValue(userEmail)},dados->>email.ilike.${quotePostgrestValue(userEmail)}`)
          .limit(1),
      ])

      const sysCheck = sysRowsRes.data?.[0]
      const respCheck = respRowsRes.data?.[0]
      const alunoCheck = alunoRowsRes.data?.[0]
      const isSysCheckInactive = Boolean(sysCheck && String(sysCheck.status || '').trim().toLowerCase() === 'inativo')
      const effectiveSysCheck = sysCheck && !isSysCheckInactive ? sysCheck : null

      if (isSysCheckInactive && !respCheck && !alunoCheck) {
        return NextResponse.json(
          { error: 'Acesso bloqueado: Usuário inativo. Contate o suporte ou a secretaria.' },
          { status: 403 }
        )
      }

      if (effectiveSysCheck) {
        if (effectiveSysCheck.senha_definida !== true && !targetUser.user_metadata?.password_confirmed_at) {
          return NextResponse.json(
            {
              error:
                'Você ainda não realizou o seu Primeiro Acesso. Para cadastrar sua senha pela primeira vez, acesse a opção "Primeiro Acesso" na tela de login.',
              needsFirstAccess: true,
            },
            { status: 403 }
          )
        }
      } else {
        if (respCheck) {
          if (isResponsavelAccessBlocked(respCheck)) {
            return NextResponse.json(
              { error: 'Acesso bloqueado: Conta de responsável inativa. Contate a secretaria escolar.' },
              { status: 403 }
            )
          }
          const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(respCheck.id), {
            requireFinOrPed: true,
            supabaseClient: supabaseAdmin,
          })
          if (!hasActiveStudent) {
            return NextResponse.json(
              { error: 'Acesso bloqueado: Não há alunos ativos vinculados a este responsável.' },
              { status: 403 }
            )
          }
        } else if (alunoCheck && isStudentAccessBlocked(alunoCheck)) {
          return NextResponse.json(
            { error: 'Acesso bloqueado: Matrícula inativa. Contate a secretaria escolar.' },
            { status: 403 }
          )
        }
      }
    }

    let mantemMesmaSenha = false
    const { data: activeStaffCheck } = userEmail
      ? await supabaseAdmin
          .from('system_users')
          .select('id')
          .ilike('email', userEmail)
          .or('status.is.null,status.not.ilike.inativo')
          .limit(1)
      : { data: [] }
    const hasActiveStaff = Boolean(activeStaffCheck && activeStaffCheck.length > 0)

    const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
      password: newPassword,
      email_confirm: true,
      ...(!hasActiveStaff
        ? {
            app_metadata: {
              ...(targetUser.app_metadata || {}),
              role_type: targetUser.app_metadata?.role_type === 'aluno' ? 'aluno' : 'responsavel',
              perfil: 'Família',
              cargo: targetUser.app_metadata?.role_type === 'aluno' ? 'Aluno' : 'Responsável',
              system_user_id: null,
              colaborador_id: null,
            },
            user_metadata: {
              ...(targetUser.user_metadata || {}),
              perfil: 'Família',
              cargo: targetUser.app_metadata?.role_type === 'aluno' ? 'Aluno' : 'Responsável',
              colaborador_id: null,
              system_user_id: null,
              hasDualRole: false,
              password_confirmed_at: new Date().toISOString(),
            },
          }
        : {
            user_metadata: {
              ...(targetUser.user_metadata || {}),
              password_confirmed_at: new Date().toISOString(),
            },
          }),
    })

    if (upErr) {
      if (isSamePasswordError(upErr)) {
        mantemMesmaSenha = true
      } else {
        return NextResponse.json(
          { error: `Falha ao atualizar: ${upErr.message}` },
          { status: 400 }
        )
      }
    }

    if (userEmail) {
      await Promise.all([
        ...(hasActiveStaff
          ? [
              supabaseAdmin
                .from('system_users')
                .update({ senha_definida: true, auth_id: targetUser.id })
                .or(`auth_id.eq.${targetUser.id},email.ilike.${userEmail}`),
            ]
          : []),
        supabaseAdmin
          .from('responsaveis')
          .update({ auth_id: targetUser.id })
          .ilike('email', userEmail)
          .is('auth_id', null),
      ]).catch(() => {})
    }

    invalidateAuthUsersCache()
    clearAuthGuardCache()

    return NextResponse.json({
      ok: true,
      email: userEmail,
      mantemMesmaSenha,
    })
  } catch (err: any) {
    console.error('[API recover-password PUT] Error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao atualizar senha.' },
      { status: 500 }
    )
  }
}

import crypto from 'crypto'
import { NextResponse } from 'next/server'
import {
  getAdminClient,
  findAuthUserByEmail,
  invalidateAuthUsersCache,
  syncAlunoAuthOnEmailChange,
  syncResponsavelAuthOnEmailChange,
} from '@/lib/server/supabaseAdminSingleton'
import { requireStaff, requireAdminOrDirecao, clearAuthGuardCache } from '@/lib/server/authGuard'
import { invalidateColaboradoresCache } from '@/lib/server/colaboradoresCache'
import { enviarEmailCredenciaisPrimeiroAcesso } from '@/lib/server/emailService'
import {
  isStudentAccessBlocked,
  isResponsavelAccessBlocked,
  checkResponsavelHasActiveStudent,
} from '@/lib/server/studentStatusHelper'
import { findEmailConflict } from '@/lib/server/emailUniqueness'

export const dynamic = 'force-dynamic'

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

function generateRandomPassword(length = 10): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghjkmnpqrstuvwxyz'
  const digits = '23456789'
  const all = upper + lower + digits

  const chars: string[] = [
    upper.charAt(crypto.randomInt(upper.length)),
    lower.charAt(crypto.randomInt(lower.length)),
    digits.charAt(crypto.randomInt(digits.length)),
  ]

  for (let i = 3; i < length; i++) {
    chars.push(all.charAt(crypto.randomInt(all.length)))
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }

  return chars.join('')
}

function resolveBaseOrigin(request: Request, clientOrigin?: string): string {
  const allowedOrigins = new Set<string>([
    'https://impacto-edu.net',
    'https://www.impacto-edu.net',
    'https://resilient-cuchufli-2b4125.netlify.app',
  ])

  for (const raw of [process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_APP_URL, process.env.URL, process.env.DEPLOY_PRIME_URL]) {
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
    const { type, id, email: rawCustomEmail, password: rawPassword, sendEmail = false, origin } = body

    if (!type || !id) {
      return NextResponse.json({ error: 'Tipo e ID do usuário são obrigatórios.' }, { status: 400 })
    }

    let callerPerfil = ''
    if (type === 'system_user') {
      const adminCheck = await requireAdminOrDirecao(request)
      if (adminCheck.errorResponse) return adminCheck.errorResponse
      callerPerfil = String(adminCheck.perfil || '').toLowerCase()
    } else {
      const { errorResponse } = await requireStaff(request)
      if (errorResponse) return errorResponse
    }

    const finalPassword =
      typeof rawPassword === 'string' && rawPassword.trim().length >= 6
        ? rawPassword.trim()
        : generateRandomPassword(8)

    const customEmail = typeof rawCustomEmail === 'string' ? rawCustomEmail.trim().toLowerCase() : ''
    const supabaseAdmin = getAdminClient()
    const confirmedIso = new Date().toISOString()
    const baseOrigin = resolveBaseOrigin(request, origin)

    let loginIdentifier = ''
    let targetEmailForSend = ''
    let nomeDestinatario = ''
    let perfilOuCargo = ''

    // ── 1. COLABORADOR (system_users) ───────────────────────────────────
    if (type === 'system_user') {
      const { data: sysUser, error: dbErr } = await supabaseAdmin
        .from('system_users')
        .select('id, nome, email, cargo, perfil, status, auth_id, dados')
        .eq('id', id)
        .maybeSingle()

      if (dbErr) throw dbErr
      if (!sysUser) {
        return NextResponse.json({ error: 'Colaborador não encontrado.' }, { status: 404 })
      }
      if (
        String(sysUser.perfil || '').toLowerCase().includes('master') &&
        !callerPerfil.includes('master')
      ) {
        return NextResponse.json(
          { error: 'Apenas um Administrador Master pode gerenciar credenciais de outro Master.' },
          { status: 403 }
        )
      }
      if (String(sysUser.status || 'ativo').trim().toLowerCase() === 'inativo') {
        return NextResponse.json(
          { error: 'Colaborador inativo. Reative o cadastro antes de gerar acesso institucional.' },
          { status: 403 }
        )
      }

      const storedEmail = (sysUser.email || '').trim().toLowerCase()
      const finalEmail = customEmail || storedEmail

      if (!isValidEmail(finalEmail)) {
        return NextResponse.json(
          { error: 'Informe um e-mail válido para criar o acesso do colaborador.' },
          { status: 400 }
        )
      }

      if (customEmail && customEmail !== storedEmail) {
        const conflict = await findEmailConflict(customEmail, {
          systemUserId: String(sysUser.id),
          authUserId: sysUser.auth_id || sysUser.id,
          funcionarioId: sysUser.dados?.funcionario_id || null,
        })
        if (conflict.conflict) {
          return NextResponse.json({ error: conflict.message }, { status: 400 })
        }
      }

      nomeDestinatario = sysUser.nome || 'Colaborador'
      perfilOuCargo = sysUser.cargo || sysUser.perfil || 'Colaborador'
      loginIdentifier = finalEmail
      targetEmailForSend = finalEmail

      // Busca usuário existente no Supabase Auth (por auth_id, id ou e-mail)
      let existingAuthUser: any = null
      const candidateId = sysUser.auth_id || sysUser.id
      const { data: byIdRes } = await supabaseAdmin.auth.admin
        .getUserById(candidateId)
        .catch(() => ({ data: { user: null } }))

      if (byIdRes?.user) {
        existingAuthUser = byIdRes.user
      } else {
        existingAuthUser = await findAuthUserByEmail(finalEmail)
        if (!existingAuthUser && storedEmail && storedEmail !== finalEmail) {
          existingAuthUser = await findAuthUserByEmail(storedEmail)
        }
      }

      // Verifica se também possui papel de responsável (dual role)
      const { data: respMatch } = await supabaseAdmin
        .from('responsaveis')
        .select('id')
        .ilike('email', finalEmail)
        .maybeSingle()

      const hasDualRole = Boolean(respMatch?.id || sysUser.dados?.responsavel_id)
      let resolvedAuthId = existingAuthUser?.id || null

      if (existingAuthUser) {
        const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(existingAuthUser.id, {
          email: finalEmail,
          password: finalPassword,
          email_confirm: true,
          app_metadata: {
            ...(existingAuthUser.app_metadata || {}),
            role_type: 'staff',
            cargo: sysUser.cargo,
            perfil: sysUser.perfil,
            system_user_id: sysUser.id,
          },
          user_metadata: {
            ...(existingAuthUser.user_metadata || {}),
            nome: sysUser.nome,
            cargo: sysUser.cargo,
            perfil: sysUser.perfil,
            colaborador_id: sysUser.id,
            system_user_id: sysUser.id,
            ...(respMatch?.id ? { responsavel_id: String(respMatch.id) } : {}),
            hasDualRole,
            password_confirmed_at: confirmedIso,
          },
        })
        if (upErr && !isSamePasswordError(upErr)) throw upErr
        resolvedAuthId = existingAuthUser.id
      } else {
        const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: finalEmail,
          password: finalPassword,
          email_confirm: true,
          app_metadata: {
            role_type: 'staff',
            cargo: sysUser.cargo,
            perfil: sysUser.perfil,
            system_user_id: sysUser.id,
          },
          user_metadata: {
            nome: sysUser.nome,
            cargo: sysUser.cargo,
            perfil: sysUser.perfil,
            colaborador_id: sysUser.id,
            system_user_id: sysUser.id,
            ...(respMatch?.id ? { responsavel_id: String(respMatch.id) } : {}),
            hasDualRole,
            password_confirmed_at: confirmedIso,
          },
        })
        if (createErr) throw createErr
        resolvedAuthId = created?.user?.id || null
      }

      await supabaseAdmin
        .from('system_users')
        .update({
          email: finalEmail,
          auth_id: resolvedAuthId,
          senha_definida: true,
          status: 'ativo',
        })
        .eq('id', sysUser.id)
    }

    // ── 2. RESPONSÁVEL (responsaveis) ───────────────────────────────────
    else if (type === 'responsavel') {
      const { data: resp, error: dbErr } = await supabaseAdmin
        .from('responsaveis')
        .select('id, nome, email, celular, auth_id, proibido, dados')
        .eq('id', id)
        .maybeSingle()

      if (dbErr) throw dbErr
      if (!resp) {
        return NextResponse.json({ error: 'Responsável não encontrado.' }, { status: 404 })
      }

      if (isResponsavelAccessBlocked(resp)) {
        return NextResponse.json(
          { error: 'Não é possível gerar acesso para um responsável com acesso bloqueado/inativo.' },
          { status: 403 }
        )
      }

      const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(resp.id), {
        requireFinOrPed: true,
        supabaseClient: supabaseAdmin,
      })

      if (!hasActiveStudent) {
        return NextResponse.json(
          { error: 'Não é possível gerar acesso: este responsável não possui nenhum aluno ativo vinculado.' },
          { status: 403 }
        )
      }

      const storedEmail = (resp.email || '').trim().toLowerCase()
      const finalEmail = customEmail || storedEmail

      if (!isValidEmail(finalEmail)) {
        return NextResponse.json(
          { error: 'Informe um e-mail válido para criar o acesso deste responsável.' },
          { status: 400 }
        )
      }

      if (customEmail && customEmail !== storedEmail) {
        const conflict = await findEmailConflict(customEmail, {
          responsavelId: String(resp.id),
          authUserId: resp.auth_id || null,
        })
        if (conflict.conflict) {
          return NextResponse.json({ error: conflict.message }, { status: 400 })
        }
      }

      nomeDestinatario = resp.nome || 'Responsável'
      perfilOuCargo = 'Responsável'
      loginIdentifier = finalEmail
      targetEmailForSend = finalEmail

      await syncResponsavelAuthOnEmailChange({
        responsavelId: String(resp.id),
        oldEmail: storedEmail || null,
        newEmail: finalEmail,
        authId: resp.auth_id || null,
        nome: resp.nome,
      })

      const existing = await findAuthUserByEmail(finalEmail)
      let resolvedAuthId: string | null = resp.auth_id || null

      if (existing) {
        const { data: activeStaffRows } = await supabaseAdmin
          .from('system_users')
          .select('id, perfil, cargo, status')
          .ilike('email', finalEmail)
          .or('status.is.null,status.not.ilike.inativo')
          .limit(1)
        const activeStaff = activeStaffRows?.[0] || null

        const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
          email: finalEmail,
          password: finalPassword,
          email_confirm: true,
          app_metadata: activeStaff
            ? {
                ...(existing.app_metadata || {}),
                role_type: 'staff',
                perfil: activeStaff.perfil || existing.app_metadata?.perfil,
                cargo: activeStaff.cargo || existing.app_metadata?.cargo,
                system_user_id: activeStaff.id,
                responsavel_id: resp.id,
              }
            : {
                ...(existing.app_metadata || {}),
                role_type: 'responsavel',
                perfil: 'Família',
                cargo: 'Responsável',
                responsavel_id: resp.id,
                system_user_id: null,
                colaborador_id: null,
              },
          user_metadata: activeStaff
            ? {
                ...(existing.user_metadata || {}),
                nome: existing.user_metadata?.nome || resp.nome,
                responsavel_id: resp.id,
                colaborador_id: activeStaff.id,
                system_user_id: activeStaff.id,
                hasDualRole: true,
                password_confirmed_at: confirmedIso,
              }
            : {
                ...(existing.user_metadata || {}),
                nome: resp.nome || existing.user_metadata?.nome,
                perfil: 'Família',
                cargo: 'Responsável',
                responsavel_id: resp.id,
                colaborador_id: null,
                system_user_id: null,
                hasDualRole: false,
                password_confirmed_at: confirmedIso,
              },
        })
        if (upErr && !isSamePasswordError(upErr)) throw upErr
        resolvedAuthId = existing.id
      } else {
        const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: finalEmail,
          password: finalPassword,
          email_confirm: true,
          app_metadata: {
            role_type: 'responsavel',
            perfil: 'Família',
            cargo: 'Responsável',
            responsavel_id: resp.id,
          },
          user_metadata: {
            nome: resp.nome,
            cargo: 'Responsável',
            perfil: 'Família',
            responsavel_id: resp.id,
            password_confirmed_at: confirmedIso,
          },
        })
        if (createErr) throw createErr
        resolvedAuthId = created?.user?.id || null
      }

      await supabaseAdmin
        .from('responsaveis')
        .update({
          email: finalEmail,
          auth_id: resolvedAuthId,
        })
        .eq('id', resp.id)
    }

    // ── 3. ALUNO (alunos) ───────────────────────────────────────────────
    else if (type === 'aluno') {
      const { data: aluno, error: dbErr } = await supabaseAdmin
        .from('alunos')
        .select('id, nome, email, matricula, status, dados')
        .eq('id', id)
        .maybeSingle()

      if (dbErr) throw dbErr
      if (!aluno) {
        return NextResponse.json({ error: 'Aluno não encontrado.' }, { status: 404 })
      }

      if (isStudentAccessBlocked(aluno)) {
        return NextResponse.json(
          { error: 'Não é possível gerar acesso para um aluno com matrícula ou acesso inativo.' },
          { status: 403 }
        )
      }

      const matricula = aluno.matricula || aluno.dados?.codigo || aluno.id
      const virtualEmail = `aluno.${matricula}@impactoedu.local`.toLowerCase()
      const storedEmail = (aluno.email || aluno.dados?.email || '').trim().toLowerCase()
      const finalEmail = customEmail || storedEmail

      if (!isValidEmail(finalEmail)) {
        return NextResponse.json(
          { error: 'Informe um e-mail válido para criar o acesso deste aluno (o login é realizado com e-mail e senha).' },
          { status: 400 }
        )
      }

      if (customEmail && customEmail !== storedEmail) {
        const conflict = await findEmailConflict(customEmail, {
          alunoId: String(aluno.id),
          authUserId: aluno.dados?.auth_id || null,
        })
        if (conflict.conflict) {
          return NextResponse.json({ error: conflict.message }, { status: 400 })
        }
      }

      nomeDestinatario = aluno.nome || 'Estudante'
      perfilOuCargo = 'Aluno'
      loginIdentifier = finalEmail
      targetEmailForSend = finalEmail

      await syncAlunoAuthOnEmailChange({
        alunoId: String(aluno.id),
        matricula: String(matricula || ''),
        oldEmail: storedEmail || null,
        newEmail: finalEmail,
        nome: aluno.nome,
      })

      const existingByVirtual = await findAuthUserByEmail(virtualEmail)
      const existingByReal = await findAuthUserByEmail(finalEmail)
      const targetUser = existingByReal || existingByVirtual

      if (targetUser) {
        const { error: upErr } = await supabaseAdmin.auth.admin.updateUserById(targetUser.id, {
          email: finalEmail,
          password: finalPassword,
          email_confirm: true,
          app_metadata: {
            ...(targetUser.app_metadata || {}),
            role_type: 'aluno',
            perfil: 'Família',
            cargo: 'Aluno',
            aluno_id: aluno.id,
          },
          user_metadata: {
            ...(targetUser.user_metadata || {}),
            nome: aluno.nome,
            cargo: 'Aluno',
            perfil: 'Família',
            matricula,
            aluno_id: aluno.id,
            password_confirmed_at: confirmedIso,
          },
        })
        if (upErr && !isSamePasswordError(upErr)) throw upErr
      } else {
        const { error: createErr } = await supabaseAdmin.auth.admin.createUser({
          email: finalEmail,
          password: finalPassword,
          email_confirm: true,
          app_metadata: {
            role_type: 'aluno',
            perfil: 'Família',
            cargo: 'Aluno',
            aluno_id: aluno.id,
          },
          user_metadata: {
            nome: aluno.nome,
            cargo: 'Aluno',
            perfil: 'Família',
            matricula,
            aluno_id: aluno.id,
            password_confirmed_at: confirmedIso,
          },
        })
        if (createErr) throw createErr
      }

      if (finalEmail !== storedEmail) {
        await supabaseAdmin
          .from('alunos')
          .update({
            email: finalEmail,
            dados: {
              ...(aluno.dados || {}),
              email: finalEmail,
            },
          })
          .eq('id', aluno.id)
      }
    } else {
      return NextResponse.json({ error: 'Tipo de usuário inválido.' }, { status: 400 })
    }

    invalidateAuthUsersCache()
    clearAuthGuardCache()
    invalidateColaboradoresCache()

    let emailSent = false
    let emailError: string | undefined

    if (sendEmail && isValidEmail(targetEmailForSend)) {
      const loginUrl = `${baseOrigin}/login?email=${encodeURIComponent(loginIdentifier)}`
      const mailRes = await enviarEmailCredenciaisPrimeiroAcesso({
        destinatario: targetEmailForSend,
        nomeDestinatario,
        login: loginIdentifier,
        senhaGerada: finalPassword,
        perfilOuCargo,
        loginUrl,
      })
      emailSent = mailRes.success
      if (!mailRes.success) {
        emailError = mailRes.error
      }
    }

    return NextResponse.json({
      ok: true,
      nome: nomeDestinatario,
      login: loginIdentifier,
      password: finalPassword,
      emailSent,
      emailError,
      message: 'Primeiro acesso criado com sucesso!',
    })
  } catch (err: any) {
    console.error('[API create-first-access] Error:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao criar primeiro acesso.' },
      { status: 500 }
    )
  }
}

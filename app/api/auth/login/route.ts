import { NextResponse, type NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { getAdminClient, findAuthUserByEmail, invalidateAuthUsersCache } from '@/lib/server/supabaseAdminSingleton'
import {
  isStudentAccessBlocked,
  isResponsavelAccessBlocked,
  checkResponsavelHasActiveStudent,
} from '@/lib/server/studentStatusHelper'
import { quotePostgrestValue } from '@/lib/server/postgrestSanitize'
import {
  sanitizeCaptchaToken,
  isSupabaseCaptchaError,
  signRecentPasswordProof,
} from '@/lib/server/turnstile'

export const dynamic = 'force-dynamic'

// Valid email: must have TLD of at least 2 chars after last dot, not our internal domain
const isValidEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && !email.endsWith('@impactoedu.local')

const LOGIN_WINDOW_MS = 5 * 60 * 1000
const LOGIN_MAX_FAILURES = 10
const loginFailureMap = new Map<string, { count: number; resetAt: number }>()

function checkLoginRateLimit(key: string): number | null {
  const now = Date.now()
  const entry = loginFailureMap.get(key)
  if (!entry || entry.resetAt <= now) {
    if (entry) loginFailureMap.delete(key)
    return null
  }
  if (entry.count >= LOGIN_MAX_FAILURES) {
    return Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
  }
  return null
}

function recordLoginFailure(key: string) {
  const now = Date.now()
  if (loginFailureMap.size > 2000) loginFailureMap.clear()
  const entry = loginFailureMap.get(key)
  if (!entry || entry.resetAt <= now) {
    loginFailureMap.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS })
  } else {
    entry.count += 1
  }
}

export async function POST(request: NextRequest) {
  try {
    const { email: rawLogin, password, keepConnected, captchaToken } = await request.json()
    const cleanCaptchaToken = sanitizeCaptchaToken(captchaToken)
    
    if (!rawLogin || !password) {
      return NextResponse.json({ error: 'E-mail e senha são obrigatórios' }, { status: 400 })
    }

    const loginInput = rawLogin.trim().toLowerCase()
    const clientIp = (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown').split(',')[0].trim()
    const waitEmail = checkLoginRateLimit(`email:${loginInput}`)
    const waitIp = clientIp !== 'unknown' ? checkLoginRateLimit(`ip:${clientIp}`) : null
    const waitSecs = Math.max(waitEmail || 0, waitIp || 0)
    if (waitSecs > 0) {
      return NextResponse.json(
        { error: `Muitas tentativas de login. Aguarde ${waitSecs} segundos e tente novamente.` },
        { status: 429 }
      )
    }

    if (!isValidEmail(loginInput)) {
      return NextResponse.json(
        { error: 'O login deve ser realizado com seu e-mail cadastrado.' },
        { status: 400 }
      )
    }

    const supabaseAdmin = getAdminClient()

    // ── Resolve the actual email for Supabase Auth ──────────────────
    let resolvedEmail = loginInput
    let userType: 'system_user' | 'aluno' | 'responsavel' = 'system_user'
    let alunoRecord: any = null
    let responsavelRecord: any = null

    // ── Pre-check database status before authenticating ──
    const [preSysRows, preRespRows, preAlunoRows] = await Promise.all([
      supabaseAdmin
        .from('system_users')
        .select('id, nome, email, cargo, perfil, status, dados')
        .ilike('email', loginInput)
        .limit(1)
        .then(r => r.data || []),
      supabaseAdmin
        .from('responsaveis')
        .select('id, nome, email, proibido, dados')
        .ilike('email', loginInput)
        .limit(5)
        .then(r => r.data || []),
      supabaseAdmin
        .from('alunos')
        .select('id, nome, email, matricula, status, foto, dados')
        .or(`email.ilike."${loginInput.replace(/"/g, '')}",dados->>email.ilike."${loginInput.replace(/"/g, '')}"`)
        .limit(5)
        .then(r => r.data || []),
    ])

    const preSys = preSysRows[0] || null
    const isPreStaffActive = Boolean(preSys && String(preSys.status || 'ativo').toLowerCase() !== 'inativo')

    if (!isPreStaffActive) {
      if (preSys && String(preSys.status || '').toLowerCase() === 'inativo' && preRespRows.length === 0 && preAlunoRows.length === 0) {
        return NextResponse.json(
          { error: 'Acesso bloqueado: Usuário inativo. Contate o suporte.' },
          { status: 200 }
        )
      }

      const activePreAlunos = preAlunoRows.filter((a: any) => !isStudentAccessBlocked(a))
      let activePreResp: any = null
      for (const r of preRespRows) {
        if (isResponsavelAccessBlocked(r)) continue
        const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(r.id), {
          requireFinOrPed: true,
          supabaseClient: supabaseAdmin,
        })
        if (hasActiveStudent) {
          activePreResp = r
          break
        }
      }

      if (!activePreResp && activePreAlunos.length === 0) {
        if (preRespRows.length > 0) {
          return NextResponse.json(
            {
              error:
                'Acesso bloqueado: Não há alunos ativos vinculados a este responsável. Entre em contato com a secretaria.',
            },
            { status: 200 }
          )
        }
        if (preAlunoRows.length > 0) {
          return NextResponse.json(
            {
              error:
                'Acesso bloqueado: A matrícula deste aluno encontra-se inativa. Entre em contato com a secretaria.',
            },
            { status: 200 }
          )
        }
      }

      if (activePreResp) {
        responsavelRecord = activePreResp
        userType = 'responsavel'
      } else if (activePreAlunos.length > 0) {
        alunoRecord = activePreAlunos[0]
        userType = 'aluno'
      }
    }

    // Pré-resolve o e-mail real existente no Auth antes do único signInWithPassword
    // (tokens do Cloudflare Turnstile são de uso único e não podem ser reaproveitados no fallback)
    if (isPreStaffActive || responsavelRecord || alunoRecord) {
      let existingAuth = await findAuthUserByEmail(resolvedEmail)

      if (!existingAuth) {
        const candidateAluno = alunoRecord || preAlunoRows[0] || null
        if (candidateAluno) {
          const matricula = candidateAluno.matricula || candidateAluno.dados?.codigo || candidateAluno.id
          if (matricula) {
            const virtualEmail = `aluno.${matricula}@impactoedu.local`
            const virtualAuth = await findAuthUserByEmail(virtualEmail)
            if (virtualAuth) {
              existingAuth = virtualAuth
              resolvedEmail = virtualEmail
              alunoRecord = candidateAluno
              userType = 'aluno'
            }
          }
        }
      }

      if (existingAuth?.banned_until && new Date(existingAuth.banned_until) > new Date()) {
        await supabaseAdmin.auth.admin
          .updateUserById(existingAuth.id, {
            ban_duration: 'none',
            user_metadata: {
              ...(existingAuth.user_metadata || {}),
              status: 'ativo',
              acesso_bloqueado: false,
            },
          })
          .catch(() => {})
        invalidateAuthUsersCache()
      }
    }

    const cookieStore = await cookies()
    const INFINITE_SESSION_SECONDS = 31536000 // 1 ano (365 dias) — seguro contra overflow de 32 bits (RFC 6265bis)
    const expiresDate = new Date(Date.now() + INFINITE_SESSION_SECONDS * 1000)
    const capturedCookiesToSet: { name: string; value: string; options: any }[] = []

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
    const projectRef = supabaseUrl.replace(/^https?:\/\//, '').split('.')[0]
    const projectCookiePrefix = `sb-${projectRef}-auth-token`

    const supabase = createServerClient(
      supabaseUrl,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() { return cookieStore.getAll() },
          setAll(cookiesToSet) {
            const newNames = cookiesToSet.map(c => c.name)
            cookieStore.getAll().forEach(c => {
               if ((c.name === projectCookiePrefix || c.name.startsWith(`${projectCookiePrefix}.`)) && !newNames.includes(c.name)) {
                  try { 
                    cookieStore.set(c.name, '', { maxAge: 0, expires: new Date(0), path: '/' }) 
                    capturedCookiesToSet.push({ name: c.name, value: '', options: { maxAge: 0, expires: new Date(0), path: '/' } })
                  } catch(e) {}
               }
            })
            cookiesToSet.forEach(({ name, value, options }) => {
              try { 
                const sessionOptions = { 
                  ...options,
                  path: options?.path || '/',
                  sameSite: options?.sameSite || 'lax',
                  httpOnly: options?.httpOnly !== undefined ? options.httpOnly : false,
                };
                if (keepConnected === false) {
                  delete sessionOptions.maxAge;
                  delete sessionOptions.expires;
                } else {
                  // Sessão permanente/vitalícia
                  sessionOptions.maxAge = INFINITE_SESSION_SECONDS;
                  sessionOptions.expires = expiresDate;
                }
                cookieStore.set(name, value, sessionOptions)
                capturedCookiesToSet.push({ name, value, options: sessionOptions })
              } catch(e) {}
            })
          },
        },
      }
    )

    let signInResult: any = null
    const isShortPassword = String(password).length > 0 && String(password).length < 6
    const primaryPassword = isShortPassword ? `${password}::imp6` : password
    try {
      signInResult = await Promise.race([
        supabase.auth.signInWithPassword({
          email: resolvedEmail,
          password: primaryPassword,
          ...(cleanCaptchaToken ? { options: { captchaToken: cleanCaptchaToken } } : {}),
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_SUPABASE')), 18000))
      ])
    } catch (e: any) {
      if (e?.message === 'TIMEOUT_SUPABASE') {
        return NextResponse.json({ 
          error: 'O banco de dados do Supabase está temporariamente indisponível ou reiniciando (Timeout 522). Se o projeto estiver pausado, acesse o painel do Supabase para restaurá-lo.' 
        }, { status: 504 })
      }
      throw e
    }

    let user = signInResult?.data?.user
    let session = signInResult?.data?.session
    let error = signInResult?.error

    if (error && isSupabaseCaptchaError(error)) {
      return NextResponse.json(
        {
          error: 'Verificação de segurança (CAPTCHA) expirada ou inválida. Aguarde um instante e tente novamente.',
          captchaFailed: true,
        },
        { status: 400 }
      )
    }

    // FALLBACK for students: somente quando não há captchaToken (pois o token Turnstile é de uso único
    // e o pré-resolve acima já direcionou para o e-mail virtual quando ele existe no Auth)
    if (error && !cleanCaptchaToken) {
      let studentToTry = alunoRecord
      if (!studentToTry) {
        const { data: matchAlunos } = await supabaseAdmin
          .from('alunos')
          .select('id, nome, email, matricula, dados, status, foto')
          .or(`email.ilike.${quotePostgrestValue(loginInput)},dados->>email.ilike.${quotePostgrestValue(loginInput)}`)
          .limit(1)
        studentToTry = matchAlunos?.[0] || null
      }

      if (studentToTry) {
        const matricula = studentToTry.matricula || studentToTry.dados?.codigo || studentToTry.id
        const virtualEmail = `aluno.${matricula}@impactoedu.local`
        
        if (resolvedEmail !== virtualEmail) {
          const fallbackAttempt: any = await Promise.race([
            supabase.auth.signInWithPassword({ email: virtualEmail, password: primaryPassword }),
            new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT_SUPABASE')), 8000))
          ]).catch(() => null)

          if (fallbackAttempt && !fallbackAttempt.error && fallbackAttempt.data?.user) {
            user = fallbackAttempt.data.user
            session = fallbackAttempt.data.session
            error = null
            resolvedEmail = virtualEmail // update resolved email for downstream logic
            userType = 'aluno'
            alunoRecord = studentToTry
          }
        }
      }
    }

    if (error || !user) {
      const errMsg = (error?.message || '').toLowerCase()
      const isNetworkError = errMsg.includes('fetch') || errMsg.includes('timed out') || errMsg.includes('522') || error?.status === 522;
      const isHtmlError = error?.message?.includes('Unexpected token') || error?.message?.includes('is not valid JSON');
      
      if (isNetworkError || isHtmlError) {
        return NextResponse.json({ error: 'Erro de conexão com o banco de dados (Timeout 522). O projeto no Supabase pode estar acordando ou em pausa. Verifique o painel do Supabase.' }, { status: 504 })
      }

      recordLoginFailure(`email:${loginInput}`)
      if (clientIp !== 'unknown') recordLoginFailure(`ip:${clientIp}`)
      return NextResponse.json({ error: 'E-mail ou senha incorretos. Se nunca acessou, clique em "Primeiro Acesso".' }, { status: 200 })
    }

    // ── Enrich metadata & Database validation based on actual DB tables ──────────────────────────
    let nome   = user?.user_metadata?.nome   || rawLogin.split('@')[0]
    let cargo  = user?.user_metadata?.cargo  || 'Usuário'
    let perfil = user?.user_metadata?.perfil || 'Usuário'

    let dbRecordExists = false
    let responsavel_id = ''
    let aluno_id = ''

    // 1. Tenta identificar na tabela system_users (Colaboradores / Administradores)
    let hasDualRole = false
    let dbSystemUser: any = null

    let resolvedFoto: string | undefined = user?.user_metadata?.foto || user?.user_metadata?.fotoUrl || undefined
    let respFoundRecord: any = null
    let alunoFoundRecord: any = null

    if (userType === 'system_user') {
      const { data: dbSystemUserRows } = await supabaseAdmin
        .from('system_users')
        .select('id, nome, email, cargo, perfil, status, dados, senha_definida')
        .ilike('email', resolvedEmail)
        .limit(1)

      dbSystemUser = dbSystemUserRows?.[0] || null

      if (dbSystemUser) {
        if (String(dbSystemUser.status || '').trim().toLowerCase() === 'inativo') {
          if (responsavelRecord || alunoRecord) {
            // Colaborador inativo, mas mantém vínculo ativo como Responsável/Aluno:
            // ignora acesso de colaborador e segue no fluxo estrito de Família/Aluno.
            dbSystemUser = null
          } else {
            const supabaseSignOut = createServerClient(
              process.env.NEXT_PUBLIC_SUPABASE_URL!,
              process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
              {
                cookies: {
                  getAll() { return cookieStore.getAll() },
                  setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value, options }) => {
                      cookieStore.set({ name, value, ...options, maxAge: 0 })
                    })
                  },
                },
              }
            )
            await supabaseSignOut.auth.signOut()
            return NextResponse.json({ error: 'Acesso bloqueado: Usuário inativo. Contate o suporte.' }, { status: 200 })
          }
        }
      }

      if (dbSystemUser) {
        dbRecordExists = true
        if (dbSystemUser.senha_definida !== true) {
          supabaseAdmin
            .from('system_users')
            .update({ senha_definida: true, auth_id: user.id })
            .eq('id', dbSystemUser.id)
            .then(() => {})
        }
        nome   = dbSystemUser.nome   || nome
        cargo  = dbSystemUser.cargo  || cargo
        perfil = dbSystemUser.perfil || perfil
        const sysFoto = dbSystemUser.dados?.foto
        if (sysFoto) resolvedFoto = sysFoto
        
        // Verifica papel duplo para colaboradores rapidamente (apenas se possuir aluno ativo)
        const { data: respFound } = await supabaseAdmin
          .from('responsaveis')
          .select('id, proibido, dados')
          .ilike('email', resolvedEmail)
          .limit(1)
        if (respFound && respFound.length > 0 && !isResponsavelAccessBlocked(respFound[0])) {
          const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(respFound[0].id), {
            requireFinOrPed: true,
            supabaseClient: supabaseAdmin,
          })
          if (hasActiveStudent) {
            hasDualRole = true
            if (!responsavel_id) responsavel_id = respFound[0].id
            const dualRespFoto = respFound[0].dados?.foto
            if (!resolvedFoto && dualRespFoto) resolvedFoto = dualRespFoto
          }
        }
      }
    }

    const signOutAndBlock = async (message: string) => {
      const supabaseSignOut = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll() { return cookieStore.getAll() },
            setAll(cookiesToSet) {
              cookiesToSet.forEach(({ name, value, options }) => {
                cookieStore.set({ name, value, ...options, maxAge: 0 })
              })
            },
          },
        }
      )
      await supabaseSignOut.auth.signOut().catch(() => {})
      return NextResponse.json({ error: message }, { status: 200 })
    }

    if (!dbRecordExists) {
      if (responsavelRecord) {
        if (isResponsavelAccessBlocked(responsavelRecord)) {
          return await signOutAndBlock('Acesso bloqueado: Conta de responsável inativa. Entre em contato com a secretaria.')
        }
        const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(responsavelRecord.id), {
          requireFinOrPed: true,
          supabaseClient: supabaseAdmin,
        })
        if (!hasActiveStudent) {
          return await signOutAndBlock('Acesso bloqueado: Não há alunos ativos vinculados a este responsável.')
        }

        dbRecordExists = true
        respFoundRecord = responsavelRecord
        responsavel_id = responsavelRecord.id
        nome   = responsavelRecord.nome || nome
        cargo  = 'Responsável'
        perfil = 'Família'
        const rFoto = responsavelRecord.dados?.foto
        if (rFoto) resolvedFoto = rFoto

        // Verifica se este responsável também é colaborador ativo na system_users
        if (resolvedEmail) {
          const { data: sysUserMatch } = await supabaseAdmin
            .from('system_users')
            .select('id, cargo, perfil, status')
            .ilike('email', resolvedEmail)
            .eq('status', 'ativo')
            .limit(1)
          if (sysUserMatch && sysUserMatch.length > 0) {
            hasDualRole = true
            dbSystemUser = sysUserMatch[0]
          }
        }
      } else if (userType === 'aluno' && alunoRecord) {
        if (isStudentAccessBlocked(alunoRecord)) {
          return await signOutAndBlock('Acesso bloqueado: A matrícula deste aluno encontra-se inativa.')
        }
        dbRecordExists = true
        alunoFoundRecord = alunoRecord
        aluno_id = alunoRecord.id
        nome   = alunoRecord.nome || nome
        cargo  = 'Aluno'
        perfil = 'Família'
        const aFoto = alunoRecord.foto || alunoRecord.dados?.foto
        if (aFoto) resolvedFoto = aFoto
      } else {
        // Usuário logou com e-mail direto mas não é system_user: verifica se o e-mail ainda pertence a um Responsável ou Aluno ativo
        const [respLookup, alunoLookup] = await Promise.all([
          supabaseAdmin
            .from('responsaveis')
            .select('id, nome, email, proibido, dados')
            .ilike('email', resolvedEmail)
            .limit(1)
            .then(r => r.data?.[0] || null),
          supabaseAdmin
            .from('alunos')
            .select('id, nome, email, matricula, status, foto, dados')
            .or(`email.ilike.${quotePostgrestValue(resolvedEmail)},dados->>email.ilike.${quotePostgrestValue(resolvedEmail)}`)
            .limit(1)
            .then(r => r.data?.[0] || null)
        ])

        if (respLookup) {
          if (isResponsavelAccessBlocked(respLookup)) {
            return await signOutAndBlock('Acesso bloqueado: Conta de responsável inativa. Entre em contato com a secretaria.')
          }

          const { data: links } = await supabaseAdmin
            .from('aluno_responsavel')
            .select('resp_financeiro, resp_pedagogico')
            .eq('responsavel_id', respLookup.id)

          const isAllowed = (links || []).some(
            (l: any) => l.resp_financeiro === true || l.resp_pedagogico === true
          )

          if (!isAllowed) {
            return await signOutAndBlock(
              'Acesso não autorizado. Apenas responsáveis Financeiro ou Pedagógico possuem login no sistema.'
            )
          }

          const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(respLookup.id), {
            requireFinOrPed: true,
            supabaseClient: supabaseAdmin,
          })

          if (!hasActiveStudent) {
            return await signOutAndBlock(
              'Acesso bloqueado: Não há alunos ativos vinculados a este responsável. Entre em contato com a secretaria.'
            )
          }

          dbRecordExists = true
          respFoundRecord = respLookup
          userType = 'responsavel'
          responsavel_id = respLookup.id
          nome   = respLookup.nome || nome
          cargo  = 'Responsável'
          perfil = 'Família'
          const rFoto = respLookup.dados?.foto
          if (rFoto) resolvedFoto = rFoto
        } else if (alunoLookup) {
          if (isStudentAccessBlocked(alunoLookup)) {
            return await signOutAndBlock(
              'Acesso bloqueado: A matrícula deste aluno encontra-se inativa. Entre em contato com a secretaria.'
            )
          }
          dbRecordExists = true
          alunoFoundRecord = alunoLookup
          userType = 'aluno'
          aluno_id = alunoLookup.id
          nome   = alunoLookup.nome || nome
          cargo  = 'Aluno'
          perfil = 'Família'
          const aFoto = alunoLookup.foto || alunoLookup.dados?.foto
          if (aFoto) resolvedFoto = aFoto
        }
      }
    }

    if (!dbRecordExists) {
      const supabaseSignOut = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
          cookies: {
            getAll() { return cookieStore.getAll() },
            setAll(cookiesToSet) {
              cookiesToSet.forEach(({ name, value, options }) => {
                cookieStore.set({ name, value, ...options, maxAge: 0 })
              })
            },
          },
        }
      )
      await supabaseSignOut.auth.signOut()

      // Auto-limpeza: se a credencial do Supabase Auth não corresponde a nenhum registro ativo (ex: e-mail antigo substituído), remove do Auth
      if (user?.id) {
        await supabaseAdmin.auth.admin.deleteUser(user.id).catch(() => {})
        invalidateAuthUsersCache()
      }

      return NextResponse.json({ error: 'Acesso não autorizado. Cadastro não encontrado no sistema escolar.' }, { status: 200 })
    }

    // Persist enriched metadata if changed
    const userMetadataUpdate: any = {
      nome,
      cargo,
      perfil,
      colaborador_id: dbSystemUser?.id || null,
      system_user_id: dbSystemUser?.id || null,
    }
    if (responsavel_id) userMetadataUpdate.responsavel_id = responsavel_id
    if (aluno_id) userMetadataUpdate.aluno_id = aluno_id
    userMetadataUpdate.hasDualRole = Boolean(hasDualRole)
    // Only store short/hosted URLs in user_metadata to avoid overflowing JWT headers and cookies (>16KB)
    if (resolvedFoto && !resolvedFoto.startsWith('data:') && resolvedFoto.length <= 500) {
      userMetadataUpdate.foto = resolvedFoto
    } else if (user?.user_metadata?.foto && (user.user_metadata.foto.startsWith('data:') || user.user_metadata.foto.length > 500)) {
      // Remove any legacy massive base64 image from user_metadata to fix cookie header overflow
      userMetadataUpdate.foto = null
    }

    if (user) {
      const currentMeta = user.user_metadata || {}
      const currentAppMeta = user.app_metadata || {}
      const expectedRoleType = dbSystemUser ? 'staff' : (userType === 'aluno' || (!responsavel_id && aluno_id) ? 'aluno' : 'responsavel')
      const expectedSysId = dbSystemUser?.id || null
      let hasChanges =
        currentAppMeta.role_type !== expectedRoleType ||
        currentAppMeta.perfil !== perfil ||
        currentAppMeta.cargo !== cargo ||
        (currentAppMeta.system_user_id || null) !== expectedSysId ||
        (currentAppMeta.colaborador_id || null) !== expectedSysId
      for (const key of Object.keys(userMetadataUpdate)) {
        if (currentMeta[key] !== userMetadataUpdate[key]) hasChanges = true
      }
      if (hasChanges) {
        supabaseAdmin.auth.admin.updateUserById(user.id, {
          app_metadata: {
            ...currentAppMeta,
            role_type: expectedRoleType,
            perfil,
            cargo,
            system_user_id: expectedSysId,
            colaborador_id: expectedSysId,
            ...(responsavel_id ? { responsavel_id } : {}),
            ...(aluno_id ? { aluno_id } : {}),
          },
          user_metadata: userMetadataUpdate
        }).catch((e: any) => console.warn('[login] metadata update failed:', e.message))
      }
    }

    const enrichedUser = {
      ...user,
      foto: resolvedFoto,
      hasDualRole: Boolean(hasDualRole),
      user_metadata: { ...user?.user_metadata, ...userMetadataUpdate, hasDualRole: Boolean(hasDualRole) }
    }

    let recentPasswordProof: string | undefined
    try {
      recentPasswordProof = signRecentPasswordProof(user.id)
    } catch {}

    const response = NextResponse.json(
      {
        user: enrichedUser,
        session: session,
        ...(recentPasswordProof ? { recentPasswordProof } : {}),
      },
      { status: 200 }
    )
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
    response.headers.set('Pragma', 'no-cache')

    // Garantir que todos os cookies de sessão sejam anexados no cabeçalho Set-Cookie da resposta
    capturedCookiesToSet.forEach(({ name, value, options }) => {
      try {
        response.cookies.set(name, value, options)
      } catch (e) {}
    })

    try {
      if (keepConnected !== false) {
        (await cookies()).set('edu_keep_connected', '1', { maxAge: INFINITE_SESSION_SECONDS, expires: expiresDate, path: '/' })
        response.cookies.set('edu_keep_connected', '1', {
          maxAge: INFINITE_SESSION_SECONDS,
          expires: expiresDate,
          path: '/',
          sameSite: 'lax',
          httpOnly: false,
        })
      } else {
        (await cookies()).set('edu_keep_connected', '0', { path: '/', sameSite: 'lax', httpOnly: false })
        response.cookies.set('edu_keep_connected', '0', {
          path: '/',
          sameSite: 'lax',
          httpOnly: false,
        })
      }
      (await cookies()).delete('edu_logout_pending_barrier')
      response.cookies.delete('edu_logout_pending_barrier')
    } catch(e) {}

    return response
  } catch (err: any) {
    console.error('[API login]', err)
    return NextResponse.json({ error: 'Erro interno de autenticação' }, { status: 500 })
  }
}

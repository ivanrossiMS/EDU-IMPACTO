import { NextResponse } from 'next/server'
import { getAdminClient, findAuthUserByEmail } from '@/lib/server/supabaseAdminSingleton'
import { maskEmail } from '@/lib/server/firstAccessSecurity'
import {
  isStudentAccessBlocked,
  isResponsavelAccessBlocked,
  checkResponsavelHasActiveStudent,
} from '@/lib/server/studentStatusHelper'
import { extractClientIp, verifyTurnstileToken } from '@/lib/server/turnstile'

export const dynamic = 'force-dynamic'

const VERIFY_FA_WINDOW_MS = 5 * 60 * 1000
const VERIFY_FA_MAX_PER_IP = 10
const verifyFaIpMap = new Map<string, { count: number; resetAt: number }>()

// Consistent with login/update-password: valid email must have TLD of >=2 chars
const isValidEmail = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && !email.endsWith('@impactoedu.local')

export async function POST(request: Request) {
  try {
    const clientIp = (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown').split(',')[0].trim()
    if (clientIp !== 'unknown') {
      const nowMs = Date.now()
      if (verifyFaIpMap.size > 2000) verifyFaIpMap.clear()
      const entry = verifyFaIpMap.get(clientIp)
      if (!entry || entry.resetAt <= nowMs) {
        verifyFaIpMap.set(clientIp, { count: 1, resetAt: nowMs + VERIFY_FA_WINDOW_MS })
      } else if (entry.count >= VERIFY_FA_MAX_PER_IP) {
        const waitSecs = Math.max(1, Math.ceil((entry.resetAt - nowMs) / 1000))
        return NextResponse.json(
          { error: `Muitas tentativas. Aguarde ${waitSecs} segundos e tente novamente.` },
          { status: 429 }
        )
      } else {
        entry.count += 1
      }
    }

    const { query, captchaToken } = await request.json()
    
    if (!query) {
      return NextResponse.json({ error: 'E-mail, matrícula ou CPF obrigatório' }, { status: 400 })
    }

    const captchaCheck = await verifyTurnstileToken(captchaToken, extractClientIp(request))
    if (!captchaCheck.ok) {
      return NextResponse.json(
        { error: captchaCheck.error, captchaFailed: true },
        { status: 400 }
      )
    }

    const q = query.trim().toLowerCase()
    const queriedByEmail = q.includes('@')

    const supabaseAdmin = getAdminClient()
    
    // ── 1. Check system_users by email ──────────────────────────────
    const { data: sysUserRows } = await supabaseAdmin
      .from('system_users')
      .select('id, nome, email, cargo, perfil, status, senha_definida')
      .eq('email', q)
      .eq('status', 'ativo')
      .limit(1)
    
    const sysUser = sysUserRows?.[0]
    
    if (sysUser) {
      const userPayload = {
        id: sysUser.id,
        realId: sysUser.id,
        nome: sysUser.nome,
        email: queriedByEmail ? sysUser.email : '',
        emailMasked: sysUser.email ? maskEmail(sysUser.email) : '',
        cargo: sysUser.cargo,
        perfil: sysUser.perfil,
        userType: 'system_user'
      }

      if (sysUser.senha_definida === true) {
        return NextResponse.json({ 
          error: "Sua senha já foi configurada. Use o Login normal ou 'Esqueci minha senha' para receber um link por e-mail.",
          alreadyConfigured: true,
          emailMasked: userPayload.emailMasked
        }, { status: 409 })
      }
      return NextResponse.json({ user: userPayload })
    }

    // Helper: busca auth user por email usando índice/cache rápido
    const findAuthByEmail = async (email: string) => {
      return findAuthUserByEmail(email)
    }

    // ── 2. Check ALUNOS — by email, matricula or CPF ────────────────
    const safeQ = q.replace(/"/g, '""')
    const qDigits = q.replace(/\D/g, '')

    let orAlunos = `id.eq."${safeQ}",email.eq."${safeQ}",matricula.eq."${safeQ}",dados->>email.eq."${safeQ}",dados->>codigo.eq."${safeQ}"`
    if (qDigits.length >= 11) {
      orAlunos += `,cpf.eq."${qDigits}",dados->>cpf.eq."${qDigits}"`
    }

    const { data: alunosRows } = await supabaseAdmin
      .from('alunos')
      .select('id, nome, email, matricula, telefone, dados, status')
      .or(orAlunos)

    const aluno = (alunosRows || []).find((a: any) => {
      const emailA   = (a.email || a.dados?.email || '').trim().toLowerCase()
      const matricA  = (a.matricula || a.dados?.codigo || '').trim().toLowerCase()
      const idA      = (a.id || '').trim().toLowerCase()
      const cpfA     = (a.cpf || a.dados?.cpf || '').replace(/\D/g, '')
      const qDigits  = q.replace(/\D/g, '')
      return (
        (idA && idA === q) ||
        (emailA && emailA === q) ||
        (matricA && matricA === q) ||
        (cpfA && qDigits.length >= 11 && cpfA === qDigits)
      )
    })

    if (aluno) {
      if (isStudentAccessBlocked(aluno)) {
        return NextResponse.json({ error: 'Acesso bloqueado: Matrícula inativa. Verifique com a secretaria.' }, { status: 403 })
      }

      // Check if student already set a password in Auth
      const matricula = aluno.matricula || aluno.dados?.codigo || aluno.id
      const virtualEmail = `aluno.${matricula}@impactoedu.local`
      const storedAlunoEmail = (aluno.email || aluno.dados?.email || '').trim().toLowerCase()
      
      let existingAuth = await findAuthByEmail(virtualEmail)
      if (!existingAuth && isValidEmail(storedAlunoEmail)) {
        existingAuth = await findAuthByEmail(storedAlunoEmail)
      }
      if (!existingAuth && isValidEmail(q)) {
        existingAuth = await findAuthByEmail(q)
      }
      
      const authEmail = existingAuth?.email && isValidEmail(existingAuth.email) ? existingAuth.email : ''
      const finalAlunoEmail = storedAlunoEmail || authEmail || (isValidEmail(q) ? q : '')
      
      const userPayload = {
        id: `aluno-${aluno.id}`,
        realId: aluno.id,
        nome: aluno.nome,
        email: queriedByEmail ? finalAlunoEmail : '',
        emailMasked: finalAlunoEmail ? maskEmail(finalAlunoEmail) : '',
        cargo: 'Aluno',
        perfil: 'Família',
        matricula: aluno.matricula || aluno.dados?.codigo || aluno.id || '',
        userType: 'aluno'
      }

      if (existingAuth && (existingAuth.last_sign_in_at || existingAuth.user_metadata?.password_confirmed_at)) {
        return NextResponse.json({ 
          error: "Sua senha já foi configurada. Use o Login normal ou 'Esqueci minha senha' para receber um link por e-mail.",
          alreadyConfigured: true,
          emailMasked: userPayload.emailMasked
        }, { status: 409 })
      }

      return NextResponse.json({ 
        user: userPayload
      })
    }

    // ── 3. Check RESPONSAVEIS table — by email, CPF or celular ──────
    let orResp = `email.eq."${safeQ}",codigo.eq."${safeQ}"`
    if (qDigits.length >= 10) {
      orResp += `,celular.ilike.%${qDigits}%,telefone.ilike.%${qDigits}%`
    }
    if (qDigits.length >= 11) {
      orResp += `,cpf.eq."${qDigits}",dados->>cpf.eq."${qDigits}"`
    }

    const { data: responsaveisRows } = await supabaseAdmin
      .from('responsaveis')
      .select('id, nome, email, celular, codigo, telefone, dados')
      .or(orResp)

    const responsavel = (responsaveisRows || []).find((r: any) => {
      const emailR   = (r.email || '').trim().toLowerCase()
      const cpfR     = (r.cpf || r.dados?.cpf || '').replace(/\D/g, '')
      const celR     = (r.celular || r.telefone || '').replace(/\D/g, '')
      const codigoR  = (r.codigo || '').trim().toLowerCase()
      const qDigits  = q.replace(/\D/g, '')
      return (
        (emailR && emailR === q) ||
        (cpfR && qDigits.length >= 11 && cpfR === qDigits) ||
        (celR && qDigits.length >= 10 && celR === qDigits) ||
        (codigoR && codigoR === q)
      )
    })

    if (responsavel) {
      if (isResponsavelAccessBlocked(responsavel)) {
        return NextResponse.json({ error: 'Acesso bloqueado: Conta de responsável inativa. Verifique com a secretaria.' }, { status: 403 })
      }

      // ── Verify if they are Financeiro or Pedagogico ────────────────
      const { data: links } = await supabaseAdmin
        .from('aluno_responsavel')
        .select('resp_financeiro, resp_pedagogico')
        .eq('responsavel_id', responsavel.id)

      const isAllowed = (links || []).some(
        (l: any) => l.resp_financeiro === true || l.resp_pedagogico === true
      )

      if (!isAllowed) {
        return NextResponse.json({ 
          error: 'Acesso não autorizado. Apenas responsáveis Financeiro ou Pedagógico possuem login no sistema.' 
        }, { status: 403 })
      }

      const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(responsavel.id), {
        requireFinOrPed: true,
        supabaseClient: supabaseAdmin,
      })

      if (!hasActiveStudent) {
        return NextResponse.json({
          error: 'Acesso bloqueado: Não há alunos ativos vinculados a este responsável. Verifique com a secretaria.'
        }, { status: 403 })
      }

      const storedRespEmail = (responsavel.email || '').trim().toLowerCase()
      const finalRespEmail = storedRespEmail || (isValidEmail(q) ? q : '')

      const userPayload = {
        id: `responsavel-${responsavel.id}`,
        realId: responsavel.id,
        nome: responsavel.nome,
        email: queriedByEmail ? finalRespEmail : '',
        emailMasked: finalRespEmail ? maskEmail(finalRespEmail) : '',
        cargo: 'Responsável',
        perfil: 'Família',
        userType: 'responsavel'
      }

      const emailToCheck = finalRespEmail || responsavel.email
      if (emailToCheck) {
        const existingAuthResp = await findAuthByEmail(emailToCheck.trim())
        if (existingAuthResp && (existingAuthResp.last_sign_in_at || existingAuthResp.user_metadata?.password_confirmed_at)) {
          return NextResponse.json({ 
            error: "Sua senha já foi configurada. Use o Login normal ou 'Esqueci minha senha' para receber um link por e-mail.",
            alreadyConfigured: true,
            emailMasked: userPayload.emailMasked
          }, { status: 409 })
        }
      }
      return NextResponse.json({ 
        user: userPayload
      })
    }

    return NextResponse.json({ error: 'Nenhum cadastro ativo encontrado.' }, { status: 404 })
  } catch (err: any) {
    console.error('[API verify-first-access]', err)
    return NextResponse.json({ error: 'Erro interno na verificação' }, { status: 500 })
  }
}

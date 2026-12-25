import {
  clearAuthGuardCache,
} from '@/lib/server/authGuard'
import {
  getAdminClient,
  syncAlunoAuthOnEmailChange,
  syncResponsavelAuthOnEmailChange,
} from '@/lib/server/supabaseAdminSingleton'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import { clearPerfilAcessoCache } from '@/lib/server/perfilAcessoCache'
import {
  extractResponsavelEmail,
  extractStudentEmail,
  findEmailConflict,
  isValidRealEmail,
  normalizeEmail,
} from '@/lib/server/emailUniqueness'
import { maskEmail } from '@/lib/server/firstAccessSecurity'
import { isStudentInactiveStatus } from '@/lib/server/studentStatusHelper'
import { recordAtendimentoAudit } from './configStore'
import { cleanDigits } from './irpfService'
import { buildBrazilianPhoneVariants, normalizePhoneE164 } from './whatsappCloud'

export function normalizeText(str?: string | null): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function maskPhoneDisplay(phone?: string | null): string {
  const digits = cleanDigits(phone)
  if (digits.length < 8) return 'Não informado'
  const last4 = digits.slice(-4)
  const ddd = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2, 4) : digits.slice(0, 2)
  return `(${ddd}) •••••-${last4}`
}

export function formatBrazilianPhoneInput(rawPhone?: string | null): {
  ok: boolean
  formatted: string
  e164: string
  error?: string
} {
  let digits = cleanDigits(rawPhone)
  if (!digits) {
    return { ok: false, formatted: '', e164: '', error: 'Número de celular não informado.' }
  }
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2)
  }
  if (digits.length < 10 || digits.length > 11) {
    return {
      ok: false,
      formatted: '',
      e164: '',
      error: 'Informe um celular válido com DDD (10 ou 11 dígitos, ex: (67) 99988-7766).',
    }
  }
  const ddd = digits.slice(0, 2)
  const rest = digits.slice(2)
  const formatted =
    rest.length === 9
      ? `(${ddd}) ${rest.slice(0, 5)}-${rest.slice(5)}`
      : `(${ddd}) ${rest.slice(0, 4)}-${rest.slice(4)}`

  return {
    ok: true,
    formatted,
    e164: normalizePhoneE164(`55${digits}`),
  }
}

export function normalizeDateIso(rawDate?: string | null): string | null {
  const clean = String(rawDate || '').trim()
  if (!clean) return null
  const brMatch = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
  return null
}

async function loadLinkedAlunosForResponsavel(supabase: any, responsavelId: string): Promise<any[]> {
  const { data: links } = await supabase
    .from('aluno_responsavel')
    .select('aluno_id, parentesco, resp_pedagogico, resp_financeiro, resp_outro')
    .eq('responsavel_id', responsavelId)

  const studentRefs: string[] = Array.from(
    new Set<string>((links || []).map((l: any) => String(l.aluno_id || '').trim()).filter(Boolean))
  )
    .map((r) => r.replace(/[^A-Za-z0-9_-]/g, ''))
    .filter(Boolean)

  if (studentRefs.length === 0) return []

  const formatRef = (r: string) => (/[ ,()\/]/.test(r) ? `"${r.replace(/"/g, '\\"')}"` : r)
  const formattedAll = studentRefs.map(formatRef).join(',')
  const { data: alRows, error: alErr } = await supabase
    .from('alunos')
    .select('id, nome, matricula, turma, email, telefone, data_nascimento, status, dados')
    .or(`id.in.(${formattedAll}),matricula.in.(${formattedAll})`)

  const rawRows = alErr
    ? (
        await supabase
          .from('alunos')
          .select('id, nome, matricula, turma, email, telefone, status, dados')
          .or(`id.in.(${formattedAll}),matricula.in.(${formattedAll})`)
      ).data || []
    : alRows || []

  return rawRows
    .filter((a: any) => !isStudentInactiveStatus(a))
    .map((a: any) => {
      const aId = String(a.id || '').trim()
      const aMat = String(a.matricula || '').trim()
      const matchedLink = (links || []).find((l: any) => {
        const ref = String(l.aluno_id || '').trim()
        return ref === aId || (aMat && ref === aMat)
      })
      return {
        ...a,
        _link: matchedLink
          ? {
              aluno_id: String(matchedLink.aluno_id || '').trim(),
              parentesco: matchedLink.parentesco || '',
              resp_pedagogico: matchedLink.resp_pedagogico === true,
              resp_financeiro: matchedLink.resp_financeiro === true,
              resp_outro: matchedLink.resp_outro === true,
            }
          : null,
      }
    })
}

function getStudentBirthDateIsoList(aluno: any): string[] {
  return [
    aluno?.data_nascimento,
    aluno?.data_nasc,
    aluno?.dataNasc,
    aluno?.dados?.dataNascimento,
    aluno?.dados?.dataNasc,
    aluno?.dados?.data_nasc,
    aluno?.dados?.data_nascimento,
  ]
    .map((d) => normalizeDateIso(d))
    .filter((d): d is string => Boolean(d))
}

export async function resolveRegisteredFamilyBundle(params: {
  identifiedResponsavelId?: string | null
  guardianNameInput?: string | null
  studentNameInput?: string | null
  studentBirthDateInput?: string | null
  senderPhoneE164: string
  isSimulator: boolean
  requirePhoneMatch?: boolean
}): Promise<{
  ok: boolean
  status?: 'phone_not_registered' | 'verification_required'
  phoneVerified?: boolean
  reason?: string
  responsavel?: any
  alunos?: any[]
}> {
  const supabase = getAdminClient()
  let resp: any = null
  let phoneVerified = false

  if (params.identifiedResponsavelId) {
    const { data: respRow } = await supabase
      .from('responsaveis')
      .select('*')
      .eq('id', params.identifiedResponsavelId)
      .maybeSingle()

    if (!respRow) {
      return {
        ok: false,
        status: 'phone_not_registered',
        reason: 'Cadastro do responsável não localizado no Gestão Escolar.',
      }
    }

    if (params.isSimulator) {
      resp = respRow
      phoneVerified = true
    } else {
      const senderVariants = new Set(buildBrazilianPhoneVariants(params.senderPhoneE164))
      const respPhones = [
        respRow.telefone,
        respRow.celular,
        respRow.whatsapp,
        respRow.dados?.telefone,
        respRow.dados?.celular,
        respRow.dados?.whatsapp,
        respRow.dados?.contato,
      ].filter(Boolean)

      const matched = respPhones.some((p) => {
        const variants = buildBrazilianPhoneVariants(String(p))
        return variants.some((v) => senderVariants.has(v))
      })

      if (matched) {
        resp = respRow
        phoneVerified = true
      } else if (params.requirePhoneMatch) {
        return {
          ok: false,
          status: 'phone_not_registered',
          reason:
            'Este número de WhatsApp não confere com os telefones cadastrados para este responsável no Gestão Escolar. Transfira para a Secretaria realizar a atualização presencial/documental.',
        }
      }
    }
  }

  if (resp) {
    const alunos = await loadLinkedAlunosForResponsavel(supabase, String(resp.id))
    return { ok: true, phoneVerified, responsavel: resp, alunos }
  }

  // Fallback quando não está falando do telefone cadastrado (outro número): localizar SEM CPF, via nome do responsável + data de nascimento de um dos alunos vinculados (xx/xx/xxxx)
  if (params.requirePhoneMatch) {
    return {
      ok: false,
      status: 'phone_not_registered',
      reason:
        'Para segurança dos dados de acesso, a consulta e alteração pelo WhatsApp só estão liberadas a partir de um celular já cadastrado na ficha do responsável no Gestão Escolar. Se mudou de número, posso transferir para a Secretaria atualizar seu cadastro!',
    }
  }

  const nameTokens = normalizeText(params.guardianNameInput)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2)
  const birthIso = normalizeDateIso(params.studentBirthDateInput)

  if (nameTokens.length === 0 || !birthIso) {
    return {
      ok: false,
      status: 'verification_required',
      reason:
        'Como este número não está identificado no sistema, informe o *nome completo do responsável* e a *data de nascimento de um dos alunos vinculados* no formato xx/xx/xxxx (não é preciso informar CPF).',
    }
  }

  const anchorToken = [...nameTokens].sort((a, b) => b.length - a.length)[0]
  const { data: candidates } = await supabase
    .from('responsaveis')
    .select('*')
    .ilike('nome', `%${anchorToken}%`)
    .limit(30)

  const matchingResps = (candidates || []).filter((r: any) => {
    const normNome = normalizeText(r.nome)
    return nameTokens.every((t) => normNome.includes(t))
  })

  if (matchingResps.length === 0) {
    return {
      ok: false,
      status: 'verification_required',
      reason:
        'Não localizei responsável com esse nome no cadastro. Confira o nome completo ou peça atendimento da Secretaria.',
    }
  }

  const studentQueryNorm = normalizeText(params.studentNameInput)
  const verifiedBundles: Array<{ resp: any; alunos: any[] }> = []

  for (const cand of matchingResps) {
    const candAlunos = await loadLinkedAlunosForResponsavel(supabase, String(cand.id))
    const hasBirthMatch = candAlunos.some((a) => {
      if (studentQueryNorm && !normalizeText(a.nome).includes(studentQueryNorm)) {
        return false
      }
      return getStudentBirthDateIsoList(a).includes(birthIso)
    })
    if (hasBirthMatch) {
      verifiedBundles.push({ resp: cand, alunos: candAlunos })
    }
  }

  if (verifiedBundles.length === 0) {
    return {
      ok: false,
      status: 'verification_required',
      reason:
        'A data de nascimento informada não conferiu com nenhum aluno vinculado a esse responsável. Verifique no formato xx/xx/xxxx ou transfira para a Secretaria.',
    }
  }

  if (verifiedBundles.length > 1) {
    return {
      ok: false,
      status: 'verification_required',
      reason:
        'Encontrei mais de um cadastro com esses dados. Por segurança, informe o *nome completo do responsável* e também o *nome completo do aluno*, ou fale com nossa Secretaria.',
    }
  }

  return {
    ok: true,
    phoneVerified: false,
    responsavel: verifiedBundles[0].resp,
    alunos: verifiedBundles[0].alunos,
  }
}

export async function verifyStudentBirthDateFactor(params: {
  phoneVerified: boolean
  alunos: any[]
  studentBirthDateInput?: string | null
  alreadyVerifiedInSession?: boolean
}): Promise<{ verified: boolean; method?: string; reason?: string }> {
  // Falando diretamente do telefone já cadastrado do responsável: libera consulta e atualização sem pedir data de nascimento nem e-mail atual!
  if (params.phoneVerified) {
    return { verified: true, method: 'registered_phone' }
  }

  if (params.alreadyVerifiedInSession) {
    return { verified: true, method: 'session_verified' }
  }

  // Quando falando de telefone NÃO cadastrado, exige exclusivamente a data de nascimento (xx/xx/xxxx) de um dos alunos vinculados (nunca do responsável).
  const birthIso = normalizeDateIso(params.studentBirthDateInput)
  const studentBirthDates = (params.alunos || []).flatMap((a) => getStudentBirthDateIsoList(a))

  if (studentBirthDates.length === 0) {
    return {
      verified: false,
      reason:
        'Não encontrei alunos vinculados com data de nascimento cadastrada para validar neste número. Por segurança, transfira o atendimento para a Secretaria.',
    }
  }

  if (!birthIso) {
    return {
      verified: false,
      reason:
        'Como este número não é o telefone cadastrado da família, informe a *data de nascimento de um dos alunos vinculados* no formato xx/xx/xxxx para confirmar sua identidade.',
    }
  }

  if (studentBirthDates.includes(birthIso)) {
    return { verified: true, method: 'student_birth_date' }
  }

  return {
    verified: false,
    reason:
      'A data de nascimento informada não conferiu com nenhum aluno vinculado a este responsável. Confira e envie no formato xx/xx/xxxx.',
  }
}

export async function inspectFamilyAccessContacts(params: {
  identifiedResponsavelId?: string | null
  guardianNameInput?: string | null
  studentNameInput?: string | null
  senderPhoneE164: string
  isSimulator: boolean
  requirePhoneMatch?: boolean
  studentBirthDateInput?: string | null
  alreadyVerifiedInSession?: boolean
  conversationId: string
  assistantName: string
}) {
  const family = await resolveRegisteredFamilyBundle({
    identifiedResponsavelId: params.identifiedResponsavelId,
    guardianNameInput: params.guardianNameInput,
    studentNameInput: params.studentNameInput,
    studentBirthDateInput: params.studentBirthDateInput,
    senderPhoneE164: params.senderPhoneE164,
    isSimulator: params.isSimulator,
    requirePhoneMatch: params.requirePhoneMatch,
  })

  if (!family.ok || !family.responsavel) {
    return {
      ok: false,
      status: family.status || 'phone_not_registered',
      message: family.reason || 'Telefone não cadastrado.',
    }
  }

  const proof = await verifyStudentBirthDateFactor({
    phoneVerified: Boolean(family.phoneVerified),
    alunos: family.alunos || [],
    studentBirthDateInput: params.studentBirthDateInput,
    alreadyVerifiedInSession: params.alreadyVerifiedInSession,
  })

  if (!proof.verified) {
    return {
      ok: false,
      status: 'verification_required',
      responsavelPrimeiroNome: String(family.responsavel.nome || '').split(' ')[0],
      message: proof.reason,
    }
  }

  const resp = family.responsavel
  const respEmail = extractResponsavelEmail(resp)
  const respCel = resp.celular || resp.telefone || resp.dados?.celular || resp.dados?.telefone || ''

  return {
    ok: true,
    status: 'verified',
    verificationMethod: proof.method,
    responsavelId: String(resp.id),
    responsavel: {
      id: String(resp.id),
      nome: String(resp.nome || ''),
      emailAtual: respEmail || 'Não cadastrado',
      emailMascarado: respEmail ? maskEmail(respEmail) : 'Não cadastrado',
      celularAtual: respCel || 'Não cadastrado',
      celularMascarado: respCel ? maskPhoneDisplay(respCel) : 'Não cadastrado',
    },
    alunos: (family.alunos || []).map((a: any) => {
      const aEmail = extractStudentEmail(a)
      const aTel = a.telefone || a.dados?.celular || a.dados?.telefone || ''
      return {
        id: String(a.id),
        nome: String(a.nome || ''),
        turma: String(a.turma || ''),
        emailAtual: aEmail || 'Não cadastrado',
        emailMascarado: aEmail ? maskEmail(aEmail) : 'Não cadastrado',
        celularAtual: aTel || 'Não cadastrado',
        celularMascarado: aTel ? maskPhoneDisplay(aTel) : 'Não cadastrado',
      }
    }),
    message:
      'Cadastro da família liberado! Mostre ao responsável os e-mails e celulares atuais encontrados (do próprio responsável e de cada aluno listado em "alunos", ou informe "Não cadastrado") e pergunte se deseja atualizar algum deles.',
  }
}

export async function updateFamilyAccessContact(params: {
  identifiedResponsavelId?: string | null
  guardianNameInput?: string | null
  senderPhoneE164: string
  isSimulator: boolean
  requirePhoneMatch?: boolean
  studentBirthDateInput?: string | null
  alreadyVerifiedInSession?: boolean
  targetType: 'responsavel' | 'aluno'
  alunoNomeOuId?: string | null
  newEmail?: string | null
  newPhone?: string | null
  confirmedByUser?: boolean
  conversationId: string
  assistantName: string
}): Promise<{
  ok: boolean
  status:
    | 'updated'
    | 'phone_not_registered'
    | 'verification_required'
    | 'confirmation_required'
    | 'invalid_input'
    | 'email_conflict'
    | 'student_not_found'
    | 'error'
  message: string
  verificationMethod?: string
  responsavelId?: string
  updatedEntity?: {
    tipo: 'responsavel' | 'aluno'
    nome: string
    email?: string
    telefone?: string
    authSynced?: boolean
  }
}> {
  if (!params.confirmedByUser) {
    return {
      ok: false,
      status: 'confirmation_required',
      message:
        'Antes de gravar a alteração no Gestão Escolar, apresente exatamente o nome do cadastro e o novo e-mail/celular e peça confirmação explícita da família ("Posso confirmar essa alteração?").',
    }
  }

  const hasNewEmail = Boolean(params.newEmail && String(params.newEmail).trim())
  const hasNewPhone = Boolean(params.newPhone && String(params.newPhone).trim())
  if (!hasNewEmail && !hasNewPhone) {
    return {
      ok: false,
      status: 'invalid_input',
      message: 'Informe o novo e-mail e/ou o novo número de celular para atualizar.',
    }
  }

  const family = await resolveRegisteredFamilyBundle({
    identifiedResponsavelId: params.identifiedResponsavelId,
    guardianNameInput: params.guardianNameInput,
    studentNameInput: params.alunoNomeOuId,
    studentBirthDateInput: params.studentBirthDateInput,
    senderPhoneE164: params.senderPhoneE164,
    isSimulator: params.isSimulator,
    requirePhoneMatch: params.requirePhoneMatch,
  })

  if (!family.ok || !family.responsavel) {
    return {
      ok: false,
      status: family.status || 'phone_not_registered',
      message: family.reason || 'Telefone não cadastrado.',
    }
  }

  const proof = await verifyStudentBirthDateFactor({
    phoneVerified: Boolean(family.phoneVerified),
    alunos: family.alunos || [],
    studentBirthDateInput: params.studentBirthDateInput,
    alreadyVerifiedInSession: params.alreadyVerifiedInSession,
  })

  if (!proof.verified) {
    return {
      ok: false,
      status: 'verification_required',
      message: proof.reason || 'Confirme a data de nascimento de um dos alunos vinculados no formato xx/xx/xxxx.',
    }
  }

  // Validar formatos dos novos dados antes de tocar no banco
  let nextEmailClean: string | undefined
  if (hasNewEmail) {
    nextEmailClean = normalizeEmail(params.newEmail)
    if (!isValidRealEmail(nextEmailClean)) {
      return {
        ok: false,
        status: 'invalid_input',
        message: 'O e-mail informado não é válido (não utilize domínios fictícios). Peça um e-mail real válido.',
      }
    }
  }

  let formattedPhone: { formatted: string; e164: string } | undefined
  if (hasNewPhone) {
    const pRes = formatBrazilianPhoneInput(params.newPhone)
    if (!pRes.ok) {
      return { ok: false, status: 'invalid_input', message: pRes.error || 'Celular inválido.' }
    }
    formattedPhone = { formatted: pRes.formatted, e164: pRes.e164 }
  }

  const supabase = getAdminClient()

  // ── ATUALIZAR RESPONSÁVEL ─────────────────────────────────────────────────
  if (params.targetType === 'responsavel') {
    const resp = family.responsavel
    const oldEmail = extractResponsavelEmail(resp)

    if (nextEmailClean && nextEmailClean !== oldEmail) {
      const conflict = await findEmailConflict(nextEmailClean, {
        responsavelId: String(resp.id),
        authUserId: resp.auth_id || resp.dados?.auth_id || null,
      })
      if (conflict.conflict) {
        return {
          ok: false,
          status: 'email_conflict',
          message:
            conflict.message ||
            'Este e-mail já está em uso por outro usuário no sistema. Informe outro e-mail ou peça atendimento da Secretaria.',
        }
      }
    }

    const nextDados = { ...(resp.dados || {}) }
    const updatePayload: Record<string, any> = {}

    if (nextEmailClean) {
      updatePayload.email = nextEmailClean
      nextDados.email = nextEmailClean
    }
    if (formattedPhone) {
      updatePayload.telefone = formattedPhone.formatted
      updatePayload.celular = formattedPhone.formatted
      nextDados.telefone = formattedPhone.formatted
      nextDados.celular = formattedPhone.formatted
      if ('whatsapp' in nextDados) nextDados.whatsapp = formattedPhone.formatted
    }
    updatePayload.dados = nextDados

    const { data: updatedResp, error } = await supabase
      .from('responsaveis')
      .update(updatePayload)
      .eq('id', resp.id)
      .select()
      .single()

    if (error || !updatedResp) {
      return { ok: false, status: 'error', message: error?.message || 'Erro ao atualizar responsável.' }
    }

    let authSynced = false
    if (nextEmailClean && nextEmailClean !== oldEmail) {
      await syncResponsavelAuthOnEmailChange({
        responsavelId: String(updatedResp.id),
        oldEmail: oldEmail || null,
        newEmail: nextEmailClean,
        nome: updatedResp.nome || resp.nome || null,
        existingAuthId: resp.auth_id || resp.dados?.auth_id || updatedResp.auth_id || null,
      })
      clearAuthGuardCache()
      authSynced = true
    }

    invalidateAlunosCache()

    await Promise.all([
      recordAtendimentoAudit({
        actorType: 'ai',
        actorName: params.assistantName,
        action: 'family_contact_updated_by_ai',
        entityType: 'responsavel',
        entityId: String(resp.id),
        conversationId: params.conversationId,
        phoneE164: params.senderPhoneE164,
        summary: `Cadastro do responsável "${resp.nome}" atualizado via WhatsApp (${[
          nextEmailClean ? `e-mail -> ${maskEmail(nextEmailClean)}` : null,
          formattedPhone ? `celular -> ${maskPhoneDisplay(formattedPhone.formatted)}` : null,
        ]
          .filter(Boolean)
          .join(', ')})`,
        payload: {
          verificationMethod: proof.method,
          oldEmailMasked: oldEmail ? maskEmail(oldEmail) : null,
          newEmailMasked: nextEmailClean ? maskEmail(nextEmailClean) : null,
          authSynced,
        },
        lgpdSensitive: true,
      }),
      supabase.from('logs_auditoria').insert({
        tabela_nome: 'responsaveis',
        registro_id: String(resp.id),
        acao: 'ATUALIZAR_CONTATO_ACESSO_WHATSAPP',
        dados_novos: {
          origem: params.isSimulator ? 'Atendimento IA (Simulador)' : 'Atendimento IA (WhatsApp)',
          verificationMethod: proof.method,
          emailAtualizado: Boolean(nextEmailClean),
          celularAtualizado: Boolean(formattedPhone),
          authSynced,
        },
        data_hora: new Date().toISOString(),
      }),
    ]).catch(() => {})

    return {
      ok: true,
      status: 'updated',
      verificationMethod: proof.method,
      updatedEntity: {
        tipo: 'responsavel',
        nome: String(updatedResp.nome || resp.nome || ''),
        ...(nextEmailClean ? { email: nextEmailClean } : {}),
        ...(formattedPhone ? { telefone: formattedPhone.formatted } : {}),
        authSynced,
      },
      message: `Cadastro do responsável ${updatedResp.nome} atualizado com sucesso no Gestão Escolar${authSynced ? ' e sincronizado com o usuário de acesso ao aplicativo' : ''}!`,
    }
  }

  // ── ATUALIZAR ALUNO VINCULADO ─────────────────────────────────────────────
  const linkedStudents = family.alunos || []
  if (linkedStudents.length === 0) {
    return {
      ok: false,
      status: 'student_not_found',
      message: 'Não encontrei alunos ativos vinculados ao seu cadastro.',
    }
  }

  let targetAluno: any = null
  const q = normalizeText(params.alunoNomeOuId)
  if (q) {
    targetAluno = linkedStudents.find(
      (a: any) =>
        String(a.id) === String(params.alunoNomeOuId || '').trim() ||
        String(a.matricula || '') === String(params.alunoNomeOuId || '').trim() ||
        normalizeText(a.nome).includes(q)
    )
  } else if (linkedStudents.length === 1) {
    targetAluno = linkedStudents[0]
  }

  if (!targetAluno) {
    return {
      ok: false,
      status: 'student_not_found',
      message: `Não identifiquei qual aluno atualizar. Alunos vinculados: ${linkedStudents.map((a: any) => a.nome).join(', ')}. Peça para confirmar o nome do aluno.`,
    }
  }

  const oldStudentEmail = extractStudentEmail(targetAluno)
  if (nextEmailClean && nextEmailClean !== oldStudentEmail) {
    const conflict = await findEmailConflict(nextEmailClean, {
      alunoId: String(targetAluno.id),
      authUserId: targetAluno.dados?.auth_id ? String(targetAluno.dados.auth_id) : null,
    })
    if (conflict.conflict) {
      return {
        ok: false,
        status: 'email_conflict',
        message:
          conflict.message ||
          'Este e-mail já pertence a outro usuário no sistema (lembrando que o e-mail do aluno no app deve ser único e diferente do e-mail do responsável). Informe outro e-mail.',
      }
    }
  }

  const nextAlunoDados = { ...(targetAluno.dados || {}) }
  const alunoUpdate: Record<string, any> = {}

  if (nextEmailClean) {
    alunoUpdate.email = nextEmailClean
    nextAlunoDados.email = nextEmailClean
    if ('emailAluno' in nextAlunoDados) nextAlunoDados.emailAluno = nextEmailClean
    if ('email_aluno' in nextAlunoDados) nextAlunoDados.email_aluno = nextEmailClean
  }
  if (formattedPhone) {
    alunoUpdate.telefone = formattedPhone.formatted
    nextAlunoDados.telefone = formattedPhone.formatted
    nextAlunoDados.celular = formattedPhone.formatted
  }
  alunoUpdate.dados = nextAlunoDados

  const { data: updatedAluno, error: alErr } = await supabase
    .from('alunos')
    .update(alunoUpdate)
    .eq('id', targetAluno.id)
    .select()
    .single()

  if (alErr || !updatedAluno) {
    return { ok: false, status: 'error', message: alErr?.message || 'Erro ao atualizar cadastro do aluno.' }
  }

  invalidateAlunosCache()
  clearPerfilAcessoCache(String(targetAluno.id))
  if (targetAluno.matricula) clearPerfilAcessoCache(String(targetAluno.matricula))

  let studentAuthSynced = false
  if (nextEmailClean && nextEmailClean !== oldStudentEmail) {
    await syncAlunoAuthOnEmailChange({
      alunoId: String(targetAluno.id),
      matricula: String(targetAluno.matricula || targetAluno.dados?.codigo || targetAluno.id),
      oldEmail: oldStudentEmail || null,
      newEmail: nextEmailClean,
      nome: targetAluno.nome || null,
      existingAuthId: targetAluno.dados?.auth_id ? String(targetAluno.dados.auth_id) : null,
    })
    clearAuthGuardCache()
    studentAuthSynced = true
  }

  await Promise.all([
    recordAtendimentoAudit({
      actorType: 'ai',
      actorName: params.assistantName,
      action: 'student_contact_updated_by_ai',
      entityType: 'aluno',
      entityId: String(targetAluno.id),
      conversationId: params.conversationId,
      phoneE164: params.senderPhoneE164,
      summary: `Cadastro do aluno "${targetAluno.nome}" atualizado via WhatsApp pelo responsável "${family.responsavel.nome}"`,
      payload: {
        responsavelId: String(family.responsavel.id),
        verificationMethod: proof.method,
        oldEmailMasked: oldStudentEmail ? maskEmail(oldStudentEmail) : null,
        newEmailMasked: nextEmailClean ? maskEmail(nextEmailClean) : null,
        authSynced: studentAuthSynced,
      },
      lgpdSensitive: true,
    }),
    supabase.from('logs_auditoria').insert({
      tabela_nome: 'alunos',
      registro_id: String(targetAluno.id),
      acao: 'ATUALIZAR_CONTATO_ACESSO_WHATSAPP',
      dados_novos: {
        responsavelId: String(family.responsavel.id),
        origem: params.isSimulator ? 'Atendimento IA (Simulador)' : 'Atendimento IA (WhatsApp)',
        verificationMethod: proof.method,
        emailAtualizado: Boolean(nextEmailClean),
        celularAtualizado: Boolean(formattedPhone),
        authSynced: studentAuthSynced,
      },
      data_hora: new Date().toISOString(),
    }),
  ]).catch(() => {})

  return {
    ok: true,
    status: 'updated',
    verificationMethod: proof.method,
    updatedEntity: {
      tipo: 'aluno',
      nome: String(updatedAluno.nome || targetAluno.nome || ''),
      ...(nextEmailClean ? { email: nextEmailClean } : {}),
      ...(formattedPhone ? { telefone: formattedPhone.formatted } : {}),
      authSynced: studentAuthSynced,
    },
    message: `Cadastro do aluno ${updatedAluno.nome} atualizado com sucesso no Gestão Escolar${studentAuthSynced ? ' e sincronizado com o login de acesso ao aplicativo' : ''}!`,
  }
}

import crypto from 'crypto'
import {
  ALL_WEEKDAYS,
  SCHOOL_WEEKDAYS,
  formatParentescoLabel,
  normalizeParentesco,
} from '@/lib/importacao/normalizers'
import {
  extractResponsavelEmail,
  findEmailConflict,
  isValidRealEmail,
  normalizeEmail,
} from '@/lib/server/emailUniqueness'
import { maskEmail } from '@/lib/server/firstAccessSecurity'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import { recordAtendimentoAudit } from './configStore'
import {
  formatBrazilianPhoneInput,
  maskPhoneDisplay,
  normalizeText,
  resolveRegisteredFamilyBundle,
  verifyStudentBirthDateFactor,
} from './contactUpdateService'
import { cleanDigits } from './irpfService'

const DAY_INDEX_MAP: Array<{ token: (typeof ALL_WEEKDAYS)[number]; patterns: RegExp[] }> = [
  { token: 'Dom', patterns: [/\bdom(?:ingo)?\b/] },
  { token: 'Seg', patterns: [/\bseg(?:unda(?:-feira)?)?\b/, /\b2a\b/, /\b2ª\b/] },
  { token: 'Ter', patterns: [/\bter(?:ca(?:-feira)?)?\b/, /\b3a\b/, /\b3ª\b/] },
  { token: 'Qua', patterns: [/\bqua(?:rta(?:-feira)?)?\b/, /\b4a\b/, /\b4ª\b/] },
  { token: 'Qui', patterns: [/\bqui(?:nta(?:-feira)?)?\b/, /\b5a\b/, /\b5ª\b/] },
  { token: 'Sex', patterns: [/\bsex(?:ta(?:-feira)?)?\b/, /\b6a\b/, /\b6ª\b/] },
  { token: 'Sab', patterns: [/\bsab(?:ado)?\b/] },
]

function findDayOrderIndex(rawToken: string): number {
  const norm = normalizeText(rawToken)
  for (let i = 0; i < DAY_INDEX_MAP.length; i++) {
    if (DAY_INDEX_MAP[i].patterns.some((rx) => rx.test(norm))) return i
  }
  return -1
}

/**
 * Normaliza resposta sobre liberação de retirada e dias da semana para os tokens canônicos do sistema.
 */
export function parseAccessDaysInput(params: {
  retiradaTodosDias?: boolean | null
  diasRetirada?: string[] | string | null
  retiradaLiberada?: boolean | null
}): {
  ok: boolean
  proibido: boolean
  diasAcesso: string[]
  labelResumo: string
  error?: string
} {
  if (params.retiradaLiberada === false) {
    return {
      ok: true,
      proibido: true,
      diasAcesso: [],
      labelResumo: 'Retirada proibida (não liberada)',
    }
  }

  const rawJoined = Array.isArray(params.diasRetirada)
    ? params.diasRetirada.join(', ')
    : String(params.diasRetirada || '')
  const normJoined = normalizeText(rawJoined)

  if (
    normJoined &&
    /^(nao|não|nenhum|proibido|sem retirada|nao liberar|nao pode retirar)$/.test(normJoined)
  ) {
    return {
      ok: true,
      proibido: true,
      diasAcesso: [],
      labelResumo: 'Retirada proibida (não liberada)',
    }
  }

  const selected = new Set<(typeof ALL_WEEKDAYS)[number]>()

  if (normJoined) {
    // Trata intervalos explícitos como "segunda a sexta" ou "seg a qui"
    const rangeMatch = normJoined.match(
      /\b([a-z0-9ª-]+)\s+(?:a|ate|até)\s+([a-z0-9ª-]+)\b/
    )
    if (rangeMatch) {
      const startIdx = findDayOrderIndex(rangeMatch[1])
      const endIdx = findDayOrderIndex(rangeMatch[2])
      if (startIdx >= 0 && endIdx >= startIdx) {
        for (let i = startIdx; i <= endIdx; i++) {
          selected.add(ALL_WEEKDAYS[i])
        }
      }
    }

    if (/\btodos os dias\b|\btoda semana\b|\bsemana toda\b|\bdias letivos\b/.test(normJoined)) {
      for (const d of SCHOOL_WEEKDAYS) selected.add(d)
      if (/\bsabado\b|\bfim de semana\b|\bfinais de semana\b/.test(normJoined)) selected.add('Sab')
      if (/\bdomingo\b|\bfim de semana\b|\bfinais de semana\b/.test(normJoined)) selected.add('Dom')
    }

    for (const entry of DAY_INDEX_MAP) {
      if (entry.patterns.some((rx) => rx.test(normJoined))) {
        selected.add(entry.token)
      }
    }
  }

  if (params.retiradaTodosDias === true) {
    for (const d of SCHOOL_WEEKDAYS) selected.add(d)
  }

  if (selected.size > 0) {
    const ordered = ALL_WEEKDAYS.filter((d) => selected.has(d))
    const isSchoolWeek =
      ordered.length === SCHOOL_WEEKDAYS.length &&
      SCHOOL_WEEKDAYS.every((d) => ordered.includes(d))
    return {
      ok: true,
      proibido: false,
      diasAcesso: [...ordered],
      labelResumo: isSchoolWeek
        ? 'Todos os dias letivos (Seg, Ter, Qua, Qui, Sex)'
        : ordered.join(', '),
    }
  }

  if (params.retiradaTodosDias === false) {
    return {
      ok: false,
      proibido: false,
      diasAcesso: [],
      labelResumo: '',
      error:
        'Pergunte quais dias da semana serão liberados para a retirada (ex.: Segunda, Quarta e Sexta) ou se a retirada não deve ser liberada.',
    }
  }

  return {
    ok: false,
    proibido: false,
    diasAcesso: [],
    labelResumo: '',
    error:
      'Pergunte se a retirada do aluno estará liberada em todos os dias (segunda a sexta) ou apenas em dias específicos.',
  }
}

/**
 * Converte parentesco em texto livre para o valor canônico aceito pelo formulário de Responsáveis.
 */
export function normalizeGuardianParentesco(raw?: string | null): {
  ok: boolean
  canonical: string
  label: string
  detail: string | null
  error?: string
} {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim()
  if (!clean || clean.length < 2) {
    return {
      ok: false,
      canonical: '',
      label: '',
      detail: null,
      error: 'Informe o parentesco ou relação do novo responsável com o aluno (ex.: avó, tio, babá, motorista).',
    }
  }

  const canonical = normalizeParentesco(clean, 'outro')
  const label = formatParentescoLabel(canonical) || 'Outro'
  const normRaw = normalizeText(clean)
  const detail =
    canonical === 'outro' && normRaw !== 'outro' && normRaw !== 'outros' ? clean : null

  return { ok: true, canonical, label, detail }
}

/**
 * Verifica se o responsável identificado tem autoridade primária (Financeiro, Pedagógico ou filiação legal)
 * sobre o vínculo para cadastrar novos autorizados do tipo "Outro".
 */
export function canResponsavelAuthorizeNewGuardian(aluno: any): boolean {
  const link = aluno?._link
  if (!link) return true
  if (link.resp_financeiro === true || link.resp_pedagogico === true) return true
  if (link.resp_outro === true) return false
  const par = normalizeParentesco(link.parentesco, '')
  return par !== 'outro'
}

async function generateUniqueResponsavelCode(supabase: any): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = crypto.randomInt(1000000, 10000000).toString()
    const { data } = await supabase
      .from('responsaveis')
      .select('id')
      .or(`id.eq.${code},codigo.eq.${code}`)
      .limit(1)
    if (!data || data.length === 0) {
      return code
    }
  }
  return `${Date.now().toString().slice(-7)}`
}

function getStudentMatchRefs(aluno: any): string[] {
  return Array.from(
    new Set(
      [
        aluno?.id,
        aluno?.matricula,
        aluno?.dados?.codigo,
        aluno?.dados?.id,
      ]
        .map((v) => String(v || '').trim())
        .filter(Boolean)
    )
  )
}

function matchTargetStudents(
  authorizedAlunos: any[],
  alunoNomesOuIds?: string[] | string | null,
  vincularTodosAlunos?: boolean
): { ok: boolean; targets: any[]; missingQueries: string[] } {
  if (authorizedAlunos.length === 1 && !alunoNomesOuIds) {
    return { ok: true, targets: [authorizedAlunos[0]], missingQueries: [] }
  }

  if (vincularTodosAlunos) {
    return { ok: true, targets: authorizedAlunos, missingQueries: [] }
  }

  const rawList = Array.isArray(alunoNomesOuIds)
    ? alunoNomesOuIds
    : typeof alunoNomesOuIds === 'string' && alunoNomesOuIds.trim()
      ? alunoNomesOuIds.split(/[,;\n]+/)
      : []
  const queries = rawList.map((s) => String(s || '').trim()).filter(Boolean)

  if (queries.length === 0) {
    return { ok: false, targets: [], missingQueries: [] }
  }

  const joinedNorm = normalizeText(queries.join(' '))
  if (/^(todos|ambos|os dois|as duas|todas)$/.test(joinedNorm)) {
    return { ok: true, targets: authorizedAlunos, missingQueries: [] }
  }

  const targets: any[] = []
  const missingQueries: string[] = []

  for (const q of queries) {
    const qNorm = normalizeText(q)
    const found = authorizedAlunos.find(
      (a) =>
        String(a.id) === q ||
        String(a.matricula || '') === q ||
        normalizeText(a.nome).includes(qNorm)
    )
    if (found) {
      if (!targets.some((t) => String(t.id) === String(found.id))) {
        targets.push(found)
      }
    } else {
      missingQueries.push(q)
    }
  }

  if (targets.length === 0 || missingQueries.length > 0) {
    return { ok: false, targets, missingQueries }
  }

  return { ok: true, targets, missingQueries: [] }
}

export interface AddGuardianDeps {
  supabase?: any
  resolveFamilyBundleFn?: typeof resolveRegisteredFamilyBundle
  findEmailConflictFn?: typeof findEmailConflict
}

/**
 * Prepara e valida o contexto do responsável identificado antes de coletar os dados do novo responsável "Outro".
 */
export async function inspectStudentsForAddGuardian(
  params: {
    identifiedResponsavelId?: string | null
    guardianNameInput?: string | null
    studentNameInput?: string | null
    studentBirthDateInput?: string | null
    alreadyVerifiedInSession?: boolean
    senderPhoneE164: string
    isSimulator: boolean
    requirePhoneMatch?: boolean
  },
  deps: AddGuardianDeps = {}
) {
  const resolveBundle = deps.resolveFamilyBundleFn || resolveRegisteredFamilyBundle
  const family = await resolveBundle({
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
      message: family.reason || 'Responsável não identificado.',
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

  const activeAlunos = family.alunos || []
  const authorizedAlunos = activeAlunos.filter((a) => canResponsavelAuthorizeNewGuardian(a))

  if (authorizedAlunos.length === 0) {
    return {
      ok: false,
      status: 'permission_denied',
      responsavelId: String(family.responsavel.id),
      message:
        activeAlunos.length === 0
          ? 'Não encontrei alunos ativos vinculados ao seu cadastro. Encaminhe para a Secretaria.'
          : 'Apenas o Responsável Financeiro ou Pedagógico do aluno pode cadastrar novos responsáveis autorizados. Transfira para a Secretaria se necessário.',
    }
  }

  const alunosDisponiveis = authorizedAlunos.map((a: any) => ({
    id: String(a.id),
    nome: String(a.nome || ''),
    matricula: String(a.matricula || a.dados?.codigo || a.id),
    turma: String(a.turma || ''),
  }))

  return {
    ok: true,
    status: 'ready',
    verificationMethod: proof.method,
    responsavelId: String(family.responsavel.id),
    responsavelNome: String(family.responsavel.nome || ''),
    vinculoAutomatico: alunosDisponiveis.length === 1,
    alunosDisponiveis,
    tipoResponsavelPadrao: 'Outro',
    idCodigoAutomatico: true,
    camposObrigatorios: [
      'nome_completo',
      'parentesco',
      'whatsapp_celular',
      'email',
      'retirada_todos_dias_ou_dias_especificos',
    ],
    message:
      alunosDisponiveis.length === 1
        ? `Responsável identificado! O vínculo será automático com o(a) aluno(a) ${alunosDisponiveis[0].nome} como tipo "Outro" e ID/Código gerado automaticamente. Solicite: nome completo, parentesco, WhatsApp/celular, e-mail e se todos os dias serão liberados para retirada.`
        : `Responsável identificado com ${alunosDisponiveis.length} alunos ativos (${alunosDisponiveis.map((a) => a.nome).join(', ')}). Pergunte para qual(is) aluno(s) deseja vincular (ou se para todos) e solicite: nome completo, parentesco, WhatsApp/celular, e-mail e se todos os dias serão liberados para retirada.`,
  }
}

/**
 * Valida, gera prévia de confirmação e cadastra um novo responsável do tipo "Outro" vinculado ao(s) aluno(s).
 */
export async function addStudentGuardianFromChat(
  params: {
    identifiedResponsavelId?: string | null
    guardianNameInput?: string | null
    studentBirthDateInput?: string | null
    alreadyVerifiedInSession?: boolean
    senderPhoneE164: string
    isSimulator: boolean
    requirePhoneMatch?: boolean
    newGuardianName?: string | null
    newGuardianEmail?: string | null
    semEmail?: boolean
    newGuardianPhone?: string | null
    parentesco?: string | null
    alunoNomesOuIds?: string[] | string | null
    vincularTodosAlunos?: boolean
    retiradaTodosDias?: boolean | null
    diasRetirada?: string[] | string | null
    retiradaLiberada?: boolean | null
    confirmedByUser?: boolean
    conversationId: string
    assistantName: string
  },
  deps: AddGuardianDeps = {}
): Promise<{
  ok: boolean
  status:
    | 'created'
    | 'linked_existing'
    | 'already_linked'
    | 'phone_not_registered'
    | 'verification_required'
    | 'permission_denied'
    | 'student_selection_required'
    | 'confirmation_required'
    | 'invalid_input'
    | 'email_conflict'
    | 'error'
  message: string
  responsavelId?: string
  verificationMethod?: string
  alunosDisponiveis?: Array<{ id: string; nome: string; turma: string }>
  preview?: {
    nomeCompleto: string
    parentesco: string
    parentescoLabel: string
    parentescoDetalhe?: string | null
    tipoResponsavel: 'Outro'
    idCodigoModo: string
    whatsappCelular: string
    email: string
    alunosVinculados: Array<{ id: string; nome: string; turma: string }>
    retiradaLiberada: boolean
    diasAcesso: string[]
    retiradaResumo: string
    reaproveitandoCadastroExistente: boolean
  }
  createdGuardian?: {
    id: string
    codigo: string
    nome: string
    parentesco: string
    parentescoLabel: string
    tipo: 'Outro'
    telefone: string
    email: string | null
    diasAcesso: string[]
    proibido: boolean
    alunosVinculados: Array<{ id: string; nome: string; turma: string }>
  }
}> {
  const resolveBundle = deps.resolveFamilyBundleFn || resolveRegisteredFamilyBundle
  const checkEmailConflict = deps.findEmailConflictFn || findEmailConflict
  const supabase = deps.supabase || getAdminClient()

  // 1. Identificação do responsável solicitante
  const family = await resolveBundle({
    identifiedResponsavelId: params.identifiedResponsavelId,
    guardianNameInput: params.guardianNameInput,
    studentBirthDateInput: params.studentBirthDateInput,
    senderPhoneE164: params.senderPhoneE164,
    isSimulator: params.isSimulator,
    requirePhoneMatch: params.requirePhoneMatch,
  })

  if (!family.ok || !family.responsavel) {
    return {
      ok: false,
      status: family.status || 'phone_not_registered',
      message: family.reason || 'Responsável não identificado.',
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
      message:
        proof.reason ||
        'Confirme a data de nascimento de um dos alunos vinculados no formato xx/xx/xxxx.',
    }
  }

  // 2. Autorização primária e seleção de aluno(s)
  const activeAlunos = family.alunos || []
  const authorizedAlunos = activeAlunos.filter((a) => canResponsavelAuthorizeNewGuardian(a))
  if (authorizedAlunos.length === 0) {
    return {
      ok: false,
      status: 'permission_denied',
      responsavelId: String(family.responsavel.id),
      message:
        'Apenas o Responsável Financeiro ou Pedagógico do aluno pode adicionar novos responsáveis vinculados. Transfira para a Secretaria se necessário.',
    }
  }

  const studentMatch = matchTargetStudents(
    authorizedAlunos,
    params.alunoNomesOuIds,
    params.vincularTodosAlunos
  )

  if (!studentMatch.ok) {
    const avail = authorizedAlunos.map((a: any) => ({
      id: String(a.id),
      nome: String(a.nome || ''),
      turma: String(a.turma || ''),
    }))
    return {
      ok: false,
      status: 'student_selection_required',
      responsavelId: String(family.responsavel.id),
      alunosDisponiveis: avail,
      message:
        studentMatch.missingQueries.length > 0
          ? `Não localizei o(s) aluno(s) "${studentMatch.missingQueries.join(', ')}" entre os dependentes autorizados (${avail.map((a) => a.nome).join(', ')}). Confirme para qual(is) aluno(s) vincular.`
          : `Você possui mais de um aluno vinculado (${avail.map((a) => a.nome).join(', ')}). Pergunte se o novo responsável deve ser vinculado a todos ou a qual(is) aluno(s) específico(s).`,
    }
  }

  const targetAlunos = studentMatch.targets

  // 3. Validação rigorosa de todos os campos obrigatórios
  const cleanNome = String(params.newGuardianName || '').replace(/\s+/g, ' ').trim()
  const nameWords = cleanNome.split(/\s+/).filter((w) => w.length >= 1)
  if (!cleanNome || cleanNome.length < 4 || nameWords.length < 2) {
    return {
      ok: false,
      status: 'invalid_input',
      responsavelId: String(family.responsavel.id),
      message: 'Informe o *nome completo* (nome e sobrenome) do novo responsável.',
    }
  }

  const parentescoRes = normalizeGuardianParentesco(params.parentesco)
  if (!parentescoRes.ok) {
    return {
      ok: false,
      status: 'invalid_input',
      responsavelId: String(family.responsavel.id),
      message: parentescoRes.error || 'Informe o parentesco com o aluno.',
    }
  }

  const phoneRes = formatBrazilianPhoneInput(params.newGuardianPhone)
  if (!phoneRes.ok) {
    return {
      ok: false,
      status: 'invalid_input',
      responsavelId: String(family.responsavel.id),
      message: phoneRes.error || 'Informe um número de WhatsApp/celular válido com DDD.',
    }
  }

  let emailClean: string | null = null
  if (!params.semEmail) {
    const rawEmail = String(params.newGuardianEmail || '').trim()
    if (!rawEmail) {
      return {
        ok: false,
        status: 'invalid_input',
        responsavelId: String(family.responsavel.id),
        message:
          'Informe o *e-mail* do novo responsável (ou avise caso ele realmente não possua e-mail).',
      }
    }
    const normalized = normalizeEmail(rawEmail)
    if (!isValidRealEmail(normalized)) {
      return {
        ok: false,
        status: 'invalid_input',
        responsavelId: String(family.responsavel.id),
        message: 'O e-mail informado não é válido. Peça um e-mail real válido.',
      }
    }
    const callerEmail = extractResponsavelEmail(family.responsavel)
    if (callerEmail && normalized === callerEmail) {
      return {
        ok: false,
        status: 'invalid_input',
        responsavelId: String(family.responsavel.id),
        message:
          'Esse e-mail já pertence ao seu próprio cadastro. Informe o e-mail próprio do novo responsável (ou avise se ele não tiver e-mail).',
      }
    }
    emailClean = normalized
  }

  const daysRes = parseAccessDaysInput({
    retiradaTodosDias: params.retiradaTodosDias,
    diasRetirada: params.diasRetirada,
    retiradaLiberada: params.retiradaLiberada,
  })
  if (!daysRes.ok) {
    return {
      ok: false,
      status: 'invalid_input',
      responsavelId: String(family.responsavel.id),
      message:
        daysRes.error ||
        'Informe se todos os dias serão liberados para a retirada do aluno (ou quais dias específicos).',
    }
  }

  // 4. Verifica se a mesma pessoa já existe no cadastro de responsáveis ou se há conflito de e-mail
  const callerIdStr = String(family.responsavel.id).trim()
  const normNewName = normalizeText(cleanNome)
  const newPhoneTail8 = cleanDigits(phoneRes.formatted).slice(-8)

  const { data: nameCandidates } = await supabase
    .from('responsaveis')
    .select('id, codigo, nome, email, telefone, celular, dias_acesso, proibido, auth_id, dados')
    .ilike('nome', cleanNome)
    .limit(10)

  const existingSamePerson = (nameCandidates || []).find((cand: any) => {
    if (String(cand.id).trim() === callerIdStr) return false
    if (normalizeText(cand.nome) !== normNewName) return false
    const candEmail = extractResponsavelEmail(cand)
    if (emailClean && candEmail && candEmail === emailClean) return true
    const candPhones = [cand.telefone, cand.celular, cand.dados?.telefone, cand.dados?.celular]
      .map((p) => cleanDigits(p).slice(-8))
      .filter((t) => t.length === 8)
    if (newPhoneTail8.length === 8 && candPhones.includes(newPhoneTail8)) return true
    return false
  })

  if (emailClean) {
    const conflict = await checkEmailConflict(
      emailClean,
      existingSamePerson
        ? {
            responsavelId: String(existingSamePerson.id),
            authUserId: existingSamePerson.auth_id || existingSamePerson.dados?.auth_id || null,
          }
        : {}
    )
    if (conflict.conflict) {
      return {
        ok: false,
        status: 'email_conflict',
        responsavelId: String(family.responsavel.id),
        message:
          conflict.message ||
          'Este e-mail já está em uso por outro cadastro no sistema. Informe outro e-mail ou avise se não possuir.',
      }
    }
  }

  // Verifica vínculos existentes caso a pessoa já exista
  let alunosToLink = targetAlunos
  if (existingSamePerson) {
    const existingRespId = String(existingSamePerson.id).trim()
    const allRefs = Array.from(new Set(targetAlunos.flatMap((a) => getStudentMatchRefs(a))))
    const { data: existingLinks } = await supabase
      .from('aluno_responsavel')
      .select('aluno_id')
      .eq('responsavel_id', existingRespId)
      .in('aluno_id', allRefs)

    const linkedSet = new Set(
      (existingLinks || []).map((l: any) => String(l.aluno_id || '').trim())
    )
    alunosToLink = targetAlunos.filter(
      (a) => !getStudentMatchRefs(a).some((ref) => linkedSet.has(ref))
    )

    if (alunosToLink.length === 0) {
      return {
        ok: false,
        status: 'already_linked',
        responsavelId: String(family.responsavel.id),
        message: `${existingSamePerson.nome} (ID/Código ${existingSamePerson.codigo || existingSamePerson.id}) já está cadastrado(a) e vinculado(a) ao(s) aluno(s) ${targetAlunos.map((a) => a.nome).join(', ')}.`,
      }
    }
  }

  const alunosSummary = alunosToLink.map((a: any) => ({
    id: String(a.id),
    nome: String(a.nome || ''),
    turma: String(a.turma || ''),
  }))

  // 5. Portão de confirmação explícita com prévia normalizada
  if (!params.confirmedByUser) {
    return {
      ok: false,
      status: 'confirmation_required',
      responsavelId: String(family.responsavel.id),
      verificationMethod: proof.method,
      preview: {
        nomeCompleto: cleanNome,
        parentesco: parentescoRes.canonical,
        parentescoLabel: parentescoRes.label,
        parentescoDetalhe: parentescoRes.detail,
        tipoResponsavel: 'Outro',
        idCodigoModo: existingSamePerson
          ? `Cadastro existente (${existingSamePerson.codigo || existingSamePerson.id})`
          : 'Gerado automaticamente pelo sistema',
        whatsappCelular: phoneRes.formatted,
        email: emailClean || 'Não possui / Não informado',
        alunosVinculados: alunosSummary,
        retiradaLiberada: !daysRes.proibido,
        diasAcesso: daysRes.diasAcesso,
        retiradaResumo: daysRes.labelResumo,
        reaproveitandoCadastroExistente: Boolean(existingSamePerson),
      },
      message:
        'Apresente ao responsável o resumo completo dos dados (Nome completo, Parentesco, Tipo: Outro, Vínculo automático com o(s) aluno(s), WhatsApp, E-mail, Retirada/Dias e que o ID/Código será gerado automaticamente pelo sistema) e peça confirmação explícita antes de salvar.',
    }
  }

  // 6. Gravação atômica com rollback de segurança caso o vínculo falhe
  const nowIso = new Date().toISOString()
  let savedResp: any = null
  let createdNewResp = false
  let generatedCode = ''

  if (existingSamePerson) {
    savedResp = existingSamePerson
    generatedCode = String(existingSamePerson.codigo || existingSamePerson.id)
    const mergedDados = {
      ...(existingSamePerson.dados || {}),
      telefone: existingSamePerson.telefone || phoneRes.formatted,
      celular: existingSamePerson.celular || phoneRes.formatted,
      whatsapp: existingSamePerson.dados?.whatsapp || phoneRes.formatted,
      diasAcesso: daysRes.diasAcesso,
      proibido: daysRes.proibido,
      isOutro: true,
    }
    const { data: updResp, error: updErr } = await supabase
      .from('responsaveis')
      .update({
        dias_acesso: daysRes.diasAcesso,
        proibido: daysRes.proibido,
        ...(!existingSamePerson.telefone ? { telefone: phoneRes.formatted } : {}),
        ...(!existingSamePerson.celular ? { celular: phoneRes.formatted } : {}),
        ...(!existingSamePerson.email && emailClean ? { email: emailClean } : {}),
        dados: mergedDados,
      })
      .eq('id', existingSamePerson.id)
      .select()
      .single()

    if (updErr || !updResp) {
      return {
        ok: false,
        status: 'error',
        message: updErr?.message || 'Erro ao atualizar dados do responsável existente.',
      }
    }
    savedResp = updResp
  } else {
    generatedCode = await generateUniqueResponsavelCode(supabase)
    const respPayload: Record<string, any> = {
      id: generatedCode,
      codigo: generatedCode,
      nome: cleanNome,
      email: emailClean,
      telefone: phoneRes.formatted,
      celular: phoneRes.formatted,
      dias_acesso: daysRes.diasAcesso,
      proibido: daysRes.proibido,
      dados: {
        codigo: generatedCode,
        email: emailClean || '',
        telefone: phoneRes.formatted,
        celular: phoneRes.formatted,
        whatsapp: phoneRes.formatted,
        parentesco: parentescoRes.canonical,
        ...(parentescoRes.detail ? { parentescoDetalhe: parentescoRes.detail } : {}),
        tipo: 'outro',
        isOutro: true,
        isFinanceiro: false,
        isPedagogico: false,
        diasAcesso: daysRes.diasAcesso,
        proibido: daysRes.proibido,
        origemCadastro: params.isSimulator ? 'Atendimento IA (Simulador)' : 'Atendimento IA (WhatsApp)',
        cadastradoPorResponsavelId: callerIdStr,
        cadastradoPorResponsavelNome: String(family.responsavel.nome || ''),
        cadastradoEm: nowIso,
      },
    }

    const { data: insertedResp, error: insErr } = await supabase
      .from('responsaveis')
      .insert(respPayload)
      .select()
      .single()

    if (insErr || !insertedResp) {
      return {
        ok: false,
        status: 'error',
        message: insErr?.message || 'Erro ao cadastrar novo responsável no Gestão Escolar.',
      }
    }
    savedResp = insertedResp
    createdNewResp = true
  }

  const linkRows = alunosToLink.map((aluno: any) => ({
    aluno_id: String(aluno.id).trim(),
    responsavel_id: String(savedResp.id).trim(),
    parentesco: parentescoRes.canonical,
    resp_pedagogico: false,
    resp_financeiro: false,
    resp_outro: true,
  }))

  const { error: linkErr } = await supabase.from('aluno_responsavel').insert(linkRows)
  if (linkErr) {
    if (createdNewResp) {
      await supabase.from('responsaveis').delete().eq('id', savedResp.id).catch(() => {})
    }
    return {
      ok: false,
      status: 'error',
      message: `Erro ao vincular o novo responsável ao(s) aluno(s): ${linkErr.message}`,
    }
  }

  invalidateAlunosCache()

  await Promise.all([
    recordAtendimentoAudit({
      actorType: 'ai',
      actorName: params.assistantName,
      action: 'student_guardian_added_by_ai',
      entityType: 'responsavel',
      entityId: String(savedResp.id),
      conversationId: params.conversationId,
      phoneE164: params.senderPhoneE164,
      summary: `Novo responsável "${cleanNome}" (ID/Código ${generatedCode}, tipo Outro, parentesco ${parentescoRes.label}) vinculado a ${alunosSummary.map((a) => a.nome).join(', ')} por "${family.responsavel.nome}"`,
      payload: {
        callerResponsavelId: callerIdStr,
        newResponsavelId: String(savedResp.id),
        codigo: generatedCode,
        tipo: 'outro',
        parentesco: parentescoRes.canonical,
        emailMasked: emailClean ? maskEmail(emailClean) : null,
        phoneMasked: maskPhoneDisplay(phoneRes.formatted),
        diasAcesso: daysRes.diasAcesso,
        proibido: daysRes.proibido,
        alunosIds: alunosSummary.map((a) => a.id),
        reusedExisting: !createdNewResp,
        verificationMethod: proof.method,
      },
      lgpdSensitive: true,
    }),
    supabase.from('logs_auditoria').insert({
      tabela_nome: 'responsaveis',
      registro_id: String(savedResp.id),
      acao: 'CADASTRAR_RESPONSAVEL_OUTRO_WHATSAPP',
      dados_novos: {
        origem: params.isSimulator ? 'Atendimento IA (Simulador)' : 'Atendimento IA (WhatsApp)',
        cadastradoPorResponsavelId: callerIdStr,
        codigo: generatedCode,
        tipo: 'outro',
        parentesco: parentescoRes.canonical,
        diasAcesso: daysRes.diasAcesso,
        proibido: daysRes.proibido,
        alunosVinculados: alunosSummary.map((a) => ({ id: a.id, nome: a.nome })),
      },
      data_hora: nowIso,
    }),
  ]).catch(() => {})

  return {
    ok: true,
    status: createdNewResp ? 'created' : 'linked_existing',
    responsavelId: String(family.responsavel.id),
    verificationMethod: proof.method,
    createdGuardian: {
      id: String(savedResp.id),
      codigo: generatedCode,
      nome: cleanNome,
      parentesco: parentescoRes.canonical,
      parentescoLabel: parentescoRes.label,
      tipo: 'Outro',
      telefone: phoneRes.formatted,
      email: emailClean,
      diasAcesso: daysRes.diasAcesso,
      proibido: daysRes.proibido,
      alunosVinculados: alunosSummary,
    },
    message: createdNewResp
      ? `Responsável ${cleanNome} cadastrado com sucesso (ID/Código: ${generatedCode}, Tipo: Outro) e vinculado automaticamente a ${alunosSummary.map((a) => a.nome).join(', ')}! Retirada: ${daysRes.labelResumo}.`
      : `Responsável ${cleanNome} (ID/Código: ${generatedCode}) vinculado com sucesso a ${alunosSummary.map((a) => a.nome).join(', ')} como Tipo: Outro! Retirada: ${daysRes.labelResumo}.`,
  }
}

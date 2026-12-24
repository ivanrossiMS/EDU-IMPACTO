import fs from 'fs'
import path from 'path'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { calculateSha256 } from '@/lib/contracts/cryptoSignature'
import { formatIsaacAmount, getEffectiveAmount, getEffectiveDueDate, IsaacInstallment } from '@/lib/isaac'
import { getOrFetchYearCache, type YearCacheEntry } from '@/lib/isaacCache'
import { valorPorExtenso } from '@/lib/numeroPorExtenso'
import {
  DeclaracaoIrpfData,
  generateDeclaracaoPdf,
} from '@/app/agenda-digital/components/declaracaoPdfGenerator'
import { buildBrazilianPhoneVariants, sendWhatsAppMediaMessage } from './whatsappCloud'
import { recordAtendimentoAudit } from './configStore'

export function cleanDigits(val?: string | null): string {
  return String(val || '').replace(/\D/g, '')
}

export function formatCPF(cpf?: string | null): string {
  const digits = cleanDigits(cpf)
  if (digits.length !== 11) return cpf ? String(cpf) : 'Não informado'
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
}

export function maskCPF(cpf?: string | null): string {
  const d = cleanDigits(cpf)
  if (d.length !== 11) return '***'
  return `***.***.${d.slice(6, 9)}-**`
}

export function isValidCpf(cpf?: string | null): boolean {
  const digits = cleanDigits(cpf)
  if (digits.length !== 11) return false
  if (/^(\d)\1{10}$/.test(digits)) return false

  let sum = 0
  for (let i = 0; i < 9; i++) {
    sum += parseInt(digits[i], 10) * (10 - i)
  }
  let rev = 11 - (sum % 11)
  if (rev >= 10) rev = 0
  if (rev !== parseInt(digits[9], 10)) return false

  sum = 0
  for (let i = 0; i < 10; i++) {
    sum += parseInt(digits[i], 10) * (11 - i)
  }
  rev = 11 - (sum % 11)
  if (rev >= 10) rev = 0
  return rev === parseInt(digits[10], 10)
}

function normalizeString(str?: string | null): string {
  if (!str) return ''
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function isLinkFinanceiro(link: any): boolean {
  return Boolean(
    link &&
      (link.resp_financeiro === true ||
        link.is_financeiro === true ||
        String(link.tipo || '').toLowerCase() === 'financeiro')
  )
}

function getDataExtenso(date: Date = new Date()): string {
  const meses = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]
  return `${date.getDate()} de ${meses[date.getMonth()]} de ${date.getFullYear()}`
}

function getCompetenciaNome(comp?: string | null, due?: string): string {
  const mesesNomes = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]
  if (comp) {
    const parts = comp.split('-')
    if (parts.length >= 2) {
      const monthIdx = parseInt(parts[1], 10) - 1
      if (monthIdx >= 0 && monthIdx < 12) {
        return `${mesesNomes[monthIdx]}/${parts[0]}`
      }
    }
  }
  if (due) {
    const d = new Date(due)
    if (!isNaN(d.getTime())) {
      return `${mesesNomes[d.getMonth()]}/${d.getFullYear()}`
    }
  }
  return 'Mensalidade'
}

function formatDateBr(dateStr?: string | null): string {
  if (!dateStr) return '—'
  const clean = dateStr.split('T')[0]
  const [y, m, d] = clean.split('-')
  if (y && m && d) return `${d}/${m}/${y}`
  return dateStr
}

function isInstallmentForStudent(
  item: IsaacInstallment,
  target: {
    id?: string | null
    matricula?: string | null
    nome?: string | null
    allRefs?: string[]
  }
): boolean {
  if (!item.student) return false
  const itemExtId = String(item.student.external_id || '').trim()
  const itemName = normalizeString(item.student.name)
  const validRefs = new Set(
    [target.id, target.matricula, ...(target.allRefs || [])].filter(Boolean).map((r) => String(r).trim())
  )

  if (itemExtId && validRefs.size > 0) {
    return validRefs.has(itemExtId)
  }

  if (itemName && target.nome) {
    const targetNorm = normalizeString(target.nome)
    if (itemName === targetNorm || itemName.includes(targetNorm) || targetNorm.includes(itemName)) {
      return true
    }
    const itemWords = itemName.split(/\s+/).filter((w) => w.length > 1)
    const targetWords = targetNorm.split(/\s+/).filter((w) => w.length > 1)
    if (itemWords.length >= 2 && targetWords.length >= 2) {
      if (
        itemWords[0] === targetWords[0] &&
        itemWords[itemWords.length - 1] === targetWords[targetWords.length - 1]
      ) {
        const commonWords = itemWords.filter((w) => targetWords.includes(w))
        if (commonWords.length >= Math.min(itemWords.length, targetWords.length) - 1) {
          return true
        }
      }
    }
  }
  return false
}

function isExcludedItem(description?: string | null): boolean {
  const d = (description || '').toLowerCase()
  return (
    d.includes('livro') ||
    d.includes('apostila') ||
    d.includes('material') ||
    d.includes('materiais') ||
    d.includes('uniforme') ||
    d.includes('taxa') ||
    d.includes('seguro') ||
    d.includes('evento') ||
    d.includes('passeio') ||
    d.includes('agenda')
  )
}

function loadSchoolLogoBytes(): Buffer | null {
  try {
    const logoPath = path.join(process.cwd(), 'public', 'logo-impacto.png')
    if (fs.existsSync(logoPath)) {
      return fs.readFileSync(logoPath)
    }
  } catch {}
  return null
}

function slugifyFilePart(name: string): string {
  return (
    normalizeString(name)
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'aluno'
  )
}

export interface IssuedIrpfDocument {
  alunoId: string
  alunoNome: string
  turma: string
  anoCalendario: string
  quantidadeMensalidades: number
  totalPagoFormatado: string
  codigoAutenticidade: string
  escolaCnpj: string
  fileName: string
  storagePath: string
  portalUrl: string
  whatsappSent: boolean
  whatsappError?: string
}

export type IssueIrpfResult = {
  ok: boolean
  status:
    | 'issued'
    | 'need_cpf'
    | 'invalid_cpf'
    | 'not_found'
    | 'phone_mismatch'
    | 'no_financial_students'
    | 'no_paid_installments'
    | 'error'
  message: string
  responsavelNome?: string
  anoCalendario?: string
  documents?: IssuedIrpfDocument[]
  studentsWithoutPayments?: Array<{ alunoNome: string; turma: string }>
}

/**
 * Resolve dados do Responsável Financeiro e todos os seus alunos a partir das parcelas indexadas no Isaac por CPF (tax_id).
 */
export function resolveGuardianAndStudentsFromInstallments(
  cpfHits: IsaacInstallment[],
  cleanCpf: string
): {
  guardianName: string
  guardianExternalIds: string[]
  students: Array<{ externalId: string; isaacId: string; nome: string }>
} {
  const guardianExternalIdSet = new Set<string>()
  const studentsByKey = new Map<string, { externalId: string; isaacId: string; nome: string }>()
  let guardianName = ''

  for (const it of cpfHits) {
    if (cleanCpf && it.guardian?.tax_id && cleanDigits(it.guardian.tax_id) !== cleanCpf) continue
    if (!guardianName && it.guardian?.name) guardianName = String(it.guardian.name).trim()
    const gExt = String(it.guardian?.external_id || '').trim()
    if (gExt) guardianExternalIdSet.add(gExt)

    if (it.student?.name) {
      const stExt = String(it.student.external_id || '').trim()
      const stId = String(it.student.id || '').trim()
      const stName = String(it.student.name).trim()
      const dedupeKey = stExt || normalizeString(stName)
      if (!studentsByKey.has(dedupeKey)) {
        studentsByKey.set(dedupeKey, {
          externalId: stExt,
          isaacId: stId,
          nome: stName,
        })
      }
    }
  }

  return {
    guardianName,
    guardianExternalIds: Array.from(guardianExternalIdSet),
    students: Array.from(studentsByKey.values()),
  }
}

export async function findResponsavelInSupabase(params: {
  cleanCpf: string
  guardianExternalIds: string[]
}): Promise<any[]> {
  const supabase = getAdminClient()
  const rowsById = new Map<string, any>()

  // 1. Prioridade absoluta: buscar pelos external_id(s) retornados pela API do Isaac (= responsaveis.id)
  if (params.guardianExternalIds.length > 0) {
    const safeIds = params.guardianExternalIds
      .map((id) => String(id).replace(/[^A-Za-z0-9_-]/g, ''))
      .filter(Boolean)
    if (safeIds.length > 0) {
      const { data: byIds } = await supabase.from('responsaveis').select('*').in('id', safeIds)
      for (const r of byIds || []) {
        rowsById.set(String(r.id), r)
      }
    }
  }

  // 2. Fallback por CPF no Supabase (caso exista cadastro local sem match de ID)
  if (rowsById.size === 0 && params.cleanCpf.length === 11) {
    const formattedCpf = formatCPF(params.cleanCpf)
    const { data: exact } = await supabase
      .from('responsaveis')
      .select('*')
      .or(
        `cpf.eq.${params.cleanCpf},cpf.eq.${formattedCpf},dados->>cpf.eq.${params.cleanCpf},dados->>cpf.eq.${formattedCpf}`
      )
      .limit(5)

    for (const r of exact || []) {
      rowsById.set(String(r.id), r)
    }

    if (rowsById.size === 0) {
      const { data: partial } = await supabase
        .from('responsaveis')
        .select('*')
        .or(
          `cpf.ilike.%${params.cleanCpf.slice(0, 3)}%${params.cleanCpf.slice(-2)}%,dados->>cpf.ilike.%${params.cleanCpf.slice(0, 3)}%${params.cleanCpf.slice(-2)}%`
        )
        .limit(20)

      for (const r of partial || []) {
        if (cleanDigits(r.cpf) === params.cleanCpf || cleanDigits(r.dados?.cpf) === params.cleanCpf) {
          rowsById.set(String(r.id), r)
        }
      }
    }
  }

  return Array.from(rowsById.values())
}

export function doesPhoneMatchResponsaveis(params: {
  senderPhoneE164: string
  contactResponsavelId?: string | null
  responsaveis: any[]
}): boolean {
  if (
    params.contactResponsavelId &&
    params.responsaveis.some((r) => String(r.id) === String(params.contactResponsavelId))
  ) {
    return true
  }
  const senderVariants = new Set(buildBrazilianPhoneVariants(params.senderPhoneE164))
  if (senderVariants.size === 0) return false

  for (const r of params.responsaveis) {
    const rawPhones = [
      r.telefone,
      r.celular,
      r.whatsapp,
      r.dados?.telefone,
      r.dados?.celular,
      r.dados?.whatsapp,
      r.dados?.contato,
    ].filter(Boolean)

    for (const p of rawPhones) {
      const variants = buildBrazilianPhoneVariants(String(p))
      if (variants.some((v) => senderVariants.has(v))) {
        return true
      }
    }
  }
  return false
}

export async function issueIrpfDeclarationsForCpf(params: {
  cpfInput?: string | null
  anoCalendario?: string | null
  conversationId: string
  senderPhoneE164: string
  contactResponsavelId?: string | null
  requirePhoneMatch: boolean
  channel: 'whatsapp' | 'simulator' | 'web'
  isSimulator: boolean
  assistantName: string
  simulatorMode: 'gemini' | 'openai' | 'local_preview'
  modelUsed: string
}): Promise<IssueIrpfResult> {
  let cleanCpf = cleanDigits(params.cpfInput)
  const hasPhoneLink = Boolean(params.contactResponsavelId)

  if (!cleanCpf && !hasPhoneLink) {
    return {
      ok: false,
      status: 'need_cpf',
      message:
        'Este número ainda não foi identificado no cadastro de responsáveis financeiros. Peça com simpatia o CPF (11 dígitos) do Responsável Financeiro para localizar e gerar a Declaração de IRPF.',
    }
  }

  if (cleanCpf && !isValidCpf(cleanCpf)) {
    return {
      ok: false,
      status: 'invalid_cpf',
      message:
        'O CPF informado não é válido. Peça gentilmente para a família conferir os 11 dígitos do CPF do Responsável Financeiro.',
    }
  }

  const supabase = getAdminClient()

  // Escolha inteligente do ano-calendário (jan-mai prioriza ano anterior; jun-dez prioriza atual com fallback para anterior se vazio)
  const now = new Date()
  const brNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/Campo_Grande' }))
  const curYear = brNow.getFullYear()
  const defaultPrimaryYear = brNow.getMonth() < 5 ? String(curYear - 1) : String(curYear)
  const requestedYearClean = String(params.anoCalendario || '').replace(/\D/g, '')
  const candidateYears =
    requestedYearClean.length === 4
      ? [requestedYearClean]
      : [defaultPrimaryYear, String(Number(defaultPrimaryYear) - 1)]

  // ── 1. BUSCA NA API DO ISAAC (por CPF se informado, ou direto pelo ID do Responsável identificado via telefone) ──
  let chosenYear = candidateYears[0]
  let chosenCache: YearCacheEntry | null = null
  let isaacCpfHits: IsaacInstallment[] = []

  for (const yr of candidateYears) {
    try {
      const cacheEntry = await getOrFetchYearCache(yr)
      let hits: IsaacInstallment[] = []
      if (cleanCpf) {
        hits = cacheEntry.byGuardianTaxId.get(cleanCpf) || []
      }
      if (hits.length === 0 && params.contactResponsavelId) {
        hits = cacheEntry.byGuardianId.get(String(params.contactResponsavelId).trim()) || []
      }
      const hasPaidHits = hits.some((it) => it.status === 'PAID')

      if (hasPaidHits || (hits.length > 0 && !chosenCache)) {
        chosenYear = yr
        chosenCache = cacheEntry
        isaacCpfHits = hits
        if (hasPaidHits) break
      } else if (!chosenCache) {
        chosenYear = yr
        chosenCache = cacheEntry
      }
    } catch (err: any) {
      console.warn(`[Atendimento IA IRPF] Falha ao consultar Isaac ano ${yr}:`, err?.message)
    }
  }

  if (!cleanCpf && isaacCpfHits.length > 0) {
    const firstTax = isaacCpfHits.find((it) => it.guardian?.tax_id)?.guardian?.tax_id
    if (firstTax) cleanCpf = cleanDigits(firstTax)
  }

  const isaacResolved = resolveGuardianAndStudentsFromInstallments(isaacCpfHits, cleanCpf)

  // ── 2. ENRIQUECER COM CADASTRO NO SUPABASE (por external_id do Isaac ou telefone/CPF) ──
  const mergedExternalIds = Array.from(
    new Set(
      [
        ...isaacResolved.guardianExternalIds,
        ...(params.contactResponsavelId ? [String(params.contactResponsavelId).trim()] : []),
      ].filter(Boolean)
    )
  )
  const dbResponsaveis = await findResponsavelInSupabase({
    cleanCpf,
    guardianExternalIds: mergedExternalIds,
  })
  const primaryDbResponsavel = dbResponsaveis[0] || null
  if (!cleanCpf && (primaryDbResponsavel?.cpf || primaryDbResponsavel?.dados?.cpf)) {
    cleanCpf = cleanDigits(primaryDbResponsavel.cpf || primaryDbResponsavel.dados?.cpf)
  }

  // Se o CPF não retornou direto no Isaac byGuardianTaxId, verifica se achamos responsável no Supabase
  // cujo ID exista no índice byGuardianId do Isaac
  if (isaacCpfHits.length === 0 && dbResponsaveis.length > 0 && chosenCache) {
    for (const r of dbResponsaveis) {
      const byIdHits = chosenCache.byGuardianId.get(String(r.id).trim()) || []
      if (byIdHits.length > 0) {
        isaacCpfHits = byIdHits
        break
      }
    }
  }

  // Se NÃO encontrou nem na API do Isaac nem no Supabase: CPF não é de um responsável financeiro
  if (isaacCpfHits.length === 0 && dbResponsaveis.length === 0) {
    return {
      ok: false,
      status: 'not_found',
      message:
        'Não localizei nenhum Responsável Financeiro com esse CPF na base financeira (Isaac) nem no cadastro escolar para o ano consultado. Confirme se o contrato financeiro está no CPF de outro responsável ou transfira para a Secretaria/Financeiro.',
    }
  }

  const guardianDisplayName =
    isaacResolved.guardianName || primaryDbResponsavel?.nome || 'Responsável Financeiro'
  const validGuardianExternalIds = new Set<string>(
    [
      ...isaacResolved.guardianExternalIds,
      ...dbResponsaveis.map((r) => String(r.id).trim()),
    ].filter(Boolean)
  )

  // ── 3. VERIFICAÇÃO DE TITULARIDADE POR TELEFONE (LGPD em WhatsApp de Produção) ──
  if (params.requirePhoneMatch && !params.isSimulator) {
    const phoneOk = doesPhoneMatchResponsaveis({
      senderPhoneE164: params.senderPhoneE164,
      contactResponsavelId: params.contactResponsavelId,
      responsaveis: dbResponsaveis,
    })

    if (!phoneOk) {
      await recordAtendimentoAudit({
        actorType: 'system',
        actorName: params.assistantName,
        action: 'irpf_phone_mismatch_blocked',
        entityType: 'conversation',
        entityId: params.conversationId,
        conversationId: params.conversationId,
        phoneE164: params.senderPhoneE164,
        summary: `Emissão automática de IRPF bloqueada (LGPD): telefone remetente não corresponde ao responsável (${maskCPF(cleanCpf)})`,
        lgpdSensitive: true,
      })

      return {
        ok: false,
        status: 'phone_mismatch',
        message:
          'Por segurança e proteção de dados (LGPD), só podemos enviar declarações fiscais automaticamente para o número de WhatsApp cadastrado na ficha do Responsável Financeiro. Nunca informe nomes de alunos ou valores neste caso; explique com cordialidade e ofereça transferir para a Secretaria/Financeiro validar a identidade.',
      }
    }
  }

  // ── 4. DESCOBRIR TODOS OS ALUNOS DO RESPONSÁVEL FINANCEIRO (Isaac + Supabase) ──
  const nonFinancialStudentRefs = new Set<string>()
  const nonFinancialStudentNames = new Set<string>()
  const dbFinancialStudentIds: string[] = []

  if (dbResponsaveis.length > 0) {
    const respIds = dbResponsaveis.map((r) => r.id)
    const { data: respLinks } = await supabase
      .from('aluno_responsavel')
      .select('aluno_id, parentesco, resp_financeiro, is_financeiro, tipo')
      .in('responsavel_id', respIds)

    const financialLinks = (respLinks || []).filter(isLinkFinanceiro)
    const nonFinancialLinks = (respLinks || []).filter((l: any) => !isLinkFinanceiro(l))

    for (const fl of financialLinks) {
      const ref = String(fl.aluno_id || '').trim()
      if (ref) dbFinancialStudentIds.push(ref)
    }

    if (nonFinancialLinks.length > 0) {
      const nonFinRefs = nonFinancialLinks.map((l: any) => String(l.aluno_id).trim()).filter(Boolean)
      nonFinRefs.forEach((r: string) => nonFinancialStudentRefs.add(r))
      const { data: nonFinStudents } = await supabase
        .from('alunos')
        .select('id, matricula, nome')
        .or(`id.in.(${nonFinRefs.join(',')}),matricula.in.(${nonFinRefs.join(',')})`)
      for (const st of nonFinStudents || []) {
        if (st.id) nonFinancialStudentRefs.add(String(st.id).trim())
        if (st.matricula) nonFinancialStudentRefs.add(String(st.matricula).trim())
        if (st.nome) nonFinancialStudentNames.add(normalizeString(st.nome))
      }
    }
  }

  // Junta referências de alunos do Isaac + vínculos financeiros do Supabase para carregar dados completos (turma, matrícula, etc.)
  const allCandidateStudentRefs = Array.from(
    new Set([
      ...dbFinancialStudentIds,
      ...isaacResolved.students.map((s) => s.externalId).filter(Boolean),
    ])
  )
    .map((r) => String(r).replace(/[^A-Za-z0-9_-]/g, ''))
    .filter(Boolean)

  let dbStudents: any[] = []
  if (allCandidateStudentRefs.length > 0) {
    const { data: studentRows } = await supabase
      .from('alunos')
      .select('id, nome, cpf, matricula, turma, status, dados')
      .or(
        `id.in.(${allCandidateStudentRefs.join(',')}),matricula.in.(${allCandidateStudentRefs.join(',')})`
      )
    dbStudents = studentRows || []
  }

  const eligibleStudentsMap = new Map<
    string,
    { dbAluno: any; isaacExternalId?: string; isaacName?: string }
  >()

  // Primeiro: alunos descobertos diretamente no Isaac sob o CPF do responsável financeiro
  for (const st of isaacResolved.students) {
    const key = normalizeString(st.nome)
    const isExplicitlyNonFin =
      (st.externalId && nonFinancialStudentRefs.has(st.externalId)) || nonFinancialStudentNames.has(key)
    if (isExplicitlyNonFin) continue

    const matchedDb = dbStudents.find(
      (d) =>
        (st.externalId &&
          (String(d.id).trim() === st.externalId ||
            String(d.matricula || '').trim() === st.externalId ||
            String(d.dados?.codigo || '').trim() === st.externalId)) ||
        normalizeString(d.nome) === key
    )

    eligibleStudentsMap.set(key, {
      dbAluno: matchedDb || {
        id: st.externalId || st.isaacId || `isaac-${key}`,
        nome: st.nome,
        matricula: st.externalId || '—',
        turma: '',
        status: 'ativo',
        dados: {},
      },
      isaacExternalId: st.externalId,
      isaacName: st.nome,
    })
  }

  // Segundo: complementar com alunos com vínculo financeiro no Supabase (caso ainda não estejam no mapa)
  for (const d of dbStudents) {
    if (!dbFinancialStudentIds.includes(String(d.id)) && !dbFinancialStudentIds.includes(String(d.matricula))) {
      continue
    }
    const key = normalizeString(d.nome)
    if (!eligibleStudentsMap.has(key)) {
      eligibleStudentsMap.set(key, { dbAluno: d })
    }
  }

  const eligibleStudents = Array.from(eligibleStudentsMap.values())
  if (eligibleStudents.length === 0) {
    return {
      ok: false,
      status: 'no_financial_students',
      responsavelNome: guardianDisplayName,
      message:
        'Encontrei seu cadastro, mas não há alunos vinculados ao seu CPF como Responsável Financeiro para emissão do IRPF. Posso transferir para nossa Secretaria/Financeiro verificar o contrato?',
    }
  }

  const allInstallments = chosenCache?.items || []
  const { data: allTurmas } = await supabase
    .from('turmas')
    .select('id, codigo, nome, serie, turno, ano, dados')

  const logoBytes = loadSchoolLogoBytes()
  const documents: IssuedIrpfDocument[] = []
  const studentsWithoutPayments: Array<{ alunoNome: string; turma: string }> = []

  const dataEmissaoExtenso = getDataExtenso(now)
  const cidadeDataEmissao = `Campo Grande - MS, ${dataEmissaoExtenso}`

  for (const entry of eligibleStudents) {
    const dbAluno = entry.dbAluno
    const targetRefs = [
      entry.isaacExternalId,
      dbAluno?.id,
      dbAluno?.matricula,
      dbAluno?.dados?.codigo,
      dbAluno?.dados?.id,
    ]
      .filter(Boolean)
      .map((r: any) => String(r).trim())

    const targetMatcher = {
      id: entry.isaacExternalId || (dbAluno?.id ? String(dbAluno.id).trim() : null),
      matricula: dbAluno?.matricula ? String(dbAluno.matricula).trim() : null,
      nome: entry.isaacName || dbAluno?.nome || null,
      allRefs: targetRefs,
    }

    const mensalidadesPagas = allInstallments.filter((item) => {
      if (item.status !== 'PAID') return false
      if (isExcludedItem(item.description)) return false
      const desc = (item.description || '').toLowerCase()
      if (!desc.includes('mensalidade') && item.type !== 'TUITION') return false
      if (!isInstallmentForStudent(item, targetMatcher)) return false

      const itemGuardianExt = String(item.guardian?.external_id || '').trim()
      const itemGuardianTax = cleanDigits(item.guardian?.tax_id)
      return itemGuardianTax === cleanCpf || (itemGuardianExt && validGuardianExternalIds.has(itemGuardianExt))
    })

    mensalidadesPagas.sort((a, b) => getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b)))

    // Resolver série/turma legível
    let nomeTurma = ''
    let nomeSerie = ''
    let segmentoTurma = ''
    const studentTurmaRaw = String(dbAluno?.turma || '').trim()

    if (studentTurmaRaw && allTurmas && allTurmas.length > 0) {
      const matchedTurma = allTurmas.find(
        (t: any) =>
          String(t.id).trim() === studentTurmaRaw ||
          String(t.codigo).trim() === studentTurmaRaw ||
          String(t.nome).trim().toLowerCase() === studentTurmaRaw.toLowerCase()
      )
      if (matchedTurma) {
        nomeTurma = matchedTurma.nome || ''
        nomeSerie = matchedTurma.serie || ''
        segmentoTurma = matchedTurma.dados?.segmento || ''
      }
    }

    if (!nomeSerie && dbAluno?.dados?.historicoTurmas && Array.isArray(dbAluno.dados.historicoTurmas)) {
      const hist = dbAluno.dados.historicoTurmas
      const matchAno = hist.find((h: any) => String(h.anoLetivo) === String(chosenYear)) || hist[hist.length - 1]
      if (matchAno) {
        nomeSerie = matchAno.serie || ''
        if (matchAno.turma) nomeTurma = matchAno.turma
        segmentoTurma = segmentoTurma || matchAno.segmento || ''
      }
    }
    if (!nomeSerie) nomeSerie = dbAluno?.dados?.serie || dbAluno?.serie || ''

    // Fallback: extrair série da descrição da mensalidade no Isaac (ex: "Mensalidade - Ensino Infantil - Integral")
    if (!nomeSerie && mensalidadesPagas[0]?.description) {
      const desc = mensalidadesPagas[0].description
      if (/nível\s*(v|iv|iii|ii|i|\d)/i.test(desc)) {
        const m = desc.match(/nível\s*(v|iv|iii|ii|i|\d)/i)
        if (m) nomeSerie = m[0].toUpperCase()
      } else if (/(\d+[ºª]\s*ano|\d+[ºª]\s*série)/i.test(desc)) {
        const m = desc.match(/(\d+[ºª]\s*ano|\d+[ºª]\s*série)/i)
        if (m) nomeSerie = m[0].toUpperCase()
      }
    }

    const serieFormatada =
      nomeTurma ||
      nomeSerie ||
      (studentTurmaRaw && !/^\d+$/.test(studentTurmaRaw) ? studentTurmaRaw : 'Ensino Regular')

    if (mensalidadesPagas.length === 0) {
      studentsWithoutPayments.push({ alunoNome: dbAluno.nome || entry.isaacName || 'Aluno', turma: serieFormatada })
      continue
    }

    let totalPagoCentavos = 0
    const itensFormatados = mensalidadesPagas.map((item, idx) => {
      const valorPagoItem = item.paid_value || getEffectiveAmount(item)
      totalPagoCentavos += valorPagoItem
      const effectiveDueDate = getEffectiveDueDate(item)
      return {
        index: idx + 1,
        id: item.id,
        descricao: item.description,
        competencia: getCompetenciaNome(item.competence_date, effectiveDueDate || item.due_date),
        vencimento: formatDateBr(effectiveDueDate || item.due_date),
        dataPagamento: formatDateBr(item.paid_date || effectiveDueDate || item.due_date),
        valorBase: formatIsaacAmount(item.base_amount),
        valorPago: formatIsaacAmount(valorPagoItem),
        valorNumerico: valorPagoItem / 100,
        tipo: item.type,
        alunoNome: item.student?.name || dbAluno?.nome || 'Aluno',
      }
    })

    const totalPagoReais = totalPagoCentavos / 100
    const totalPagoFormatado = `R$ ${totalPagoReais.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`
    const totalPagoPorExtenso = valorPorExtenso(totalPagoReais)

    const combinedText = `${serieFormatada} ${nomeTurma} ${nomeSerie} ${segmentoTurma} ${mensalidadesPagas[0]?.description || ''}`.toUpperCase()
    const isEnsinoMedio =
      combinedText.includes('MÉDIO') ||
      combinedText.includes('MEDIO') ||
      combinedText.includes('TERCEIRÃO') ||
      combinedText.includes('TERCEIRAO') ||
      /\b[123]ª\s*SÉRIE\b|\b[123]º\s*ANO\s*EM\b/.test(combinedText)

    const escolaInfo = isEnsinoMedio
      ? {
          razaoSocial: 'CENTRO DE ENSINO IMPACTO LTDA',
          nomeFantasia: 'Centro de Ensino Impacto',
          cnpj: '04.397.021/0001-43',
          endereco: 'Rua Alagoas, 1081 - Jardim dos Estados',
          cidadeUf: 'Campo Grande - MS',
          cep: '79020-121',
          telefone: '(67) 3025-5585',
          email: 'impacto@colegioimpacto.net',
          site: 'www.colegioimpacto.net',
          segmento: 'Ensino Médio',
        }
      : {
          razaoSocial: 'COLÉGIO IMPACTO CENTRO DE ENSINO LTDA',
          nomeFantasia: 'Colégio Impacto Centro de Ensino',
          cnpj: '04.395.789/0001-88',
          endereco: 'Rua Alagoas, 1081 - Jardim dos Estados',
          cidadeUf: 'Campo Grande - MS',
          cep: '79020-121',
          telefone: '(67) 3025-5585',
          email: 'impacto@colegioimpacto.net',
          site: 'www.colegioimpacto.net',
          segmento: segmentoTurma || 'Educação Infantil e Ensino Fundamental',
        }

    const matchedGuardian = isaacCpfHits[0]?.guardian
    const responsavelInfo = {
      nome: guardianDisplayName,
      cpf: formatCPF(cleanCpf),
      email: primaryDbResponsavel?.email || (matchedGuardian as any)?.email || '',
      telefone: primaryDbResponsavel?.telefone || (matchedGuardian as any)?.phone || '',
    }

    const studentSample = mensalidadesPagas[0]?.student
    const alunoInfo = {
      id: String(dbAluno.id || studentSample?.external_id || ''),
      nome: dbAluno.nome || studentSample?.name || entry.isaacName || 'Aluno',
      cpf: formatCPF(dbAluno.cpf || dbAluno.dados?.cpf),
      matricula: String(
        dbAluno.matricula || dbAluno.dados?.codigo || studentSample?.external_id || dbAluno.id || '—'
      ),
      turma: serieFormatada,
      segmento: escolaInfo.segmento,
    }

    const guardianSeedId = isaacResolved.guardianExternalIds[0] || primaryDbResponsavel?.id || 'RESP'
    const hashSeed = `${guardianSeedId}-${alunoInfo.id}-${chosenYear}-${totalPagoCentavos}`
    const authCode = `IMP-IRPF-${chosenYear}-${Buffer.from(hashSeed)
      .toString('base64')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 10)
      .toUpperCase()}`

    const irpfHashSha256 = calculateSha256(
      JSON.stringify({
        authCode,
        ano: chosenYear,
        alunoId: alunoInfo.id,
        responsavelNome: responsavelInfo.nome,
        responsavelCpf: cleanCpf,
        totalPagoCentavos,
        quantidadeMensalidades: itensFormatados.length,
      })
    )

    try {
      const { data: existingLog } = await supabase
        .from('logs_auditoria')
        .select('id, dados_novos')
        .eq('tabela_nome', 'declaracao_irpf_emitida')
        .eq('registro_id', authCode)
        .order('data_hora', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (!existingLog || existingLog?.dados_novos?.hashSha256 !== irpfHashSha256) {
        await supabase.from('logs_auditoria').insert({
          tabela_nome: 'declaracao_irpf_emitida',
          registro_id: authCode,
          acao: 'EMITIR_DECLARACAO_IRPF',
          dados_novos: {
            codigoAutenticidade: authCode,
            hashSha256: irpfHashSha256,
            anoCalendario: chosenYear,
            exercicio: String(Number(chosenYear) + 1),
            alunoId: alunoInfo.id,
            alunoNome: alunoInfo.nome,
            alunoTurma: alunoInfo.turma,
            responsavelNome: responsavelInfo.nome,
            responsavelCpfMascarado: maskCPF(cleanCpf),
            quantidadeMensalidades: itensFormatados.length,
            totalPago: totalPagoReais,
            totalPagoFormatado,
            escolaCnpj: escolaInfo.cnpj,
            escolaRazaoSocial: escolaInfo.razaoSocial,
            origem: params.isSimulator ? 'Atendimento IA (Simulador)' : 'Atendimento IA (WhatsApp)',
            dataEmissao: now.toISOString(),
          },
          usuario_id: null,
          data_hora: now.toISOString(),
        })
      }
    } catch {}

    const declaracaoData: DeclaracaoIrpfData = {
      escola: escolaInfo,
      responsavel: responsavelInfo,
      aluno: alunoInfo,
      anoCalendario: chosenYear,
      exercicio: String(Number(chosenYear) + 1),
      mensalidades: itensFormatados,
      quantidadeMensalidades: itensFormatados.length,
      totalPago: totalPagoReais,
      totalPagoFormatado,
      totalPagoPorExtenso,
      codigoAutenticidade: authCode,
      dataEmissao: now.toISOString(),
      dataEmissaoExtenso,
      cidadeDataEmissao,
    }

    const pdfBytes = await generateDeclaracaoPdf(declaracaoData, logoBytes)
    const fileName = `Declaracao_IRPF_${chosenYear}_${slugifyFilePart(alunoInfo.nome)}.pdf`
    const storagePath = `atendimento-ia/irpf/${params.conversationId}/${chosenYear}_${slugifyFilePart(alunoInfo.id)}_${authCode}.pdf`

    const { error: uploadErr } = await supabase.storage
      .from('simulados-arquivos')
      .upload(storagePath, Buffer.from(pdfBytes), {
        contentType: 'application/pdf',
        upsert: true,
      })

    if (uploadErr) {
      throw new Error(`Falha ao salvar PDF da declaração no Storage: ${uploadErr.message}`)
    }

    const portalUrl = `/api/atendimento-ia/irpf-arquivo?path=${encodeURIComponent(storagePath)}`
    let whatsappSent = false
    let whatsappError: string | undefined
    let wamid: string | undefined

    if (params.channel === 'whatsapp' && !params.isSimulator) {
      const { data: signedData } = await supabase.storage
        .from('simulados-arquivos')
        .createSignedUrl(storagePath, 900)

      if (signedData?.signedUrl) {
        const waRes = await sendWhatsAppMediaMessage({
          to: params.senderPhoneE164,
          mediaType: 'document',
          mediaUrl: signedData.signedUrl,
          filename: fileName,
          caption: `Declaração IRPF ${chosenYear} — ${alunoInfo.nome} (${totalPagoFormatado})`,
          conversationId: params.conversationId,
        })
        whatsappSent = Boolean(waRes.ok)
        wamid = waRes.wamid
        if (!waRes.ok && !waRes.simulated) {
          whatsappError = waRes.error
        }
      }
    }

    await supabase.from('atendimento_ia_messages').insert({
      conversation_id: params.conversationId,
      wamid: wamid || null,
      direction: 'outbound',
      sender_type: 'ai',
      sender_name: params.assistantName,
      message_type: 'document',
      content: `Declaração IRPF ${chosenYear} — ${alunoInfo.nome} (${serieFormatada} · Total: ${totalPagoFormatado})`,
      media_url: portalUrl,
      media_mime: 'application/pdf',
      media_filename: fileName,
      media_size_bytes: pdfBytes.byteLength,
      delivery_status: wamid ? 'sent' : whatsappError ? 'failed' : 'pending',
      delivery_error: whatsappError || null,
      processed_by_ai: true,
      ai_metadata: {
        provider: params.simulatorMode,
        model: params.modelUsed,
        isIrpfDocument: true,
        anoCalendario: chosenYear,
        codigoAutenticidade: authCode,
        alunoNome: alunoInfo.nome,
        escolaCnpj: escolaInfo.cnpj,
        simulatorMode: params.simulatorMode,
      },
    })

    documents.push({
      alunoId: alunoInfo.id,
      alunoNome: alunoInfo.nome,
      turma: serieFormatada,
      anoCalendario: chosenYear,
      quantidadeMensalidades: itensFormatados.length,
      totalPagoFormatado,
      codigoAutenticidade: authCode,
      escolaCnpj: escolaInfo.cnpj,
      fileName,
      storagePath,
      portalUrl,
      whatsappSent,
      whatsappError,
    })
  }

  await recordAtendimentoAudit({
    actorType: 'ai',
    actorName: params.assistantName,
    action: 'irpf_declarations_issued',
    entityType: 'conversation',
    entityId: params.conversationId,
    conversationId: params.conversationId,
    phoneE164: params.senderPhoneE164,
    summary: `IRPF ${chosenYear} via Isaac: ${documents.length} declaração(ões) gerada(s) para ${guardianDisplayName} (${maskCPF(cleanCpf)})`,
    payload: {
      anoCalendario: chosenYear,
      responsavelCpfMascarado: maskCPF(cleanCpf),
      documentos: documents.map((d) => ({
        aluno: d.alunoNome,
        codigo: d.codigoAutenticidade,
        total: d.totalPagoFormatado,
      })),
    },
    lgpdSensitive: true,
  })

  if (documents.length === 0) {
    return {
      ok: false,
      status: 'no_paid_installments',
      responsavelNome: guardianDisplayName,
      anoCalendario: chosenYear,
      studentsWithoutPayments,
      message: `Localizei o cadastro financeiro de ${guardianDisplayName}, porém não encontrei mensalidades quitadas no ano-calendário ${chosenYear} (${studentsWithoutPayments.map((s) => s.alunoNome).join(', ')}). Caso deseje consultar outro ano (ex: ${Number(chosenYear) - 1}) ou falar com o Financeiro, me avise!`,
    }
  }

  return {
    ok: true,
    status: 'issued',
    responsavelNome: guardianDisplayName,
    anoCalendario: chosenYear,
    documents,
    studentsWithoutPayments,
    message: `${documents.length} declaração(ões) oficial(is) de IRPF (${chosenYear}) obtida(s) via Isaac e anexada(s) em PDF individual por aluno.`,
  }
}

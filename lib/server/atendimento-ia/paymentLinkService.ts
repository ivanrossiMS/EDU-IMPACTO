import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  formatIsaacAmount,
  getEffectiveAmount,
  getEffectiveDueDate,
  getTodayDateStrBrasilia,
  isInstallmentOverdue,
  IsaacInstallment,
} from '@/lib/isaac'
import { getOrFetchYearCache } from '@/lib/isaacCache'
import { recordAtendimentoAudit } from './configStore'
import {
  cleanDigits,
  findResponsavelInSupabase,
  isValidCpf,
  maskCPF,
  doesPhoneMatchResponsaveis,
} from './irpfService'
import { sendWhatsAppMediaMessage } from './whatsappCloud'

function normalizeText(str?: string | null): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const MONTH_MAP: Array<{ num: string; aliases: string[] }> = [
  { num: '01', aliases: ['jan', 'janeiro', '01', '1'] },
  { num: '02', aliases: ['fev', 'fevereiro', '02', '2'] },
  { num: '03', aliases: ['mar', 'marco', '03', '3'] },
  { num: '04', aliases: ['abr', 'abril', '04', '4'] },
  { num: '05', aliases: ['mai', 'maio', '05', '5'] },
  { num: '06', aliases: ['jun', 'junho', '06', '6'] },
  { num: '07', aliases: ['jul', 'julho', '07', '7'] },
  { num: '08', aliases: ['ago', 'agosto', '08', '8'] },
  { num: '09', aliases: ['set', 'setembro', '09', '9'] },
  { num: '10', aliases: ['out', 'outubro', '10'] },
  { num: '11', aliases: ['nov', 'novembro', '11'] },
  { num: '12', aliases: ['dez', 'dezembro', '12'] },
]

export function parseMonthQueryToTwoDigits(query?: string | null): string | null {
  const norm = normalizeText(query)
  if (!norm) return null
  const slashMatch = norm.match(/\b(0?[1-9]|1[0-2])\/20\d{2}\b/)
  if (slashMatch) return slashMatch[1].padStart(2, '0')
  const words = norm.split(/[^a-z0-9]+/).filter(Boolean)
  for (const m of MONTH_MAP) {
    if (words.some((w) => m.aliases.includes(w))) return m.num
  }
  return null
}

function formatDateBr(dateStr?: string | null): string {
  if (!dateStr) return '—'
  const clean = String(dateStr).split('T')[0]
  const [y, m, d] = clean.split('-')
  return y && m && d ? `${d}/${m}/${y}` : clean
}

function getCompetenciaLabel(comp?: string | null, due?: string): string {
  const nomes = [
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
  const raw = comp || due || ''
  const parts = raw.split('T')[0].split('-')
  if (parts.length >= 2) {
    const idx = parseInt(parts[1], 10) - 1
    if (idx >= 0 && idx < 12) return `${nomes[idx]}/${parts[0]}`
  }
  return 'Mensalidade'
}

export interface PaymentLinkItem {
  installmentId: string
  alunoNome: string
  descricao: string
  competencia: string
  vencimento: string
  status: 'OVERDUE' | 'OPEN'
  statusLabel: string
  valorFormatado: string
  checkoutUrl: string | null
  boletoPdfUrl: string | null
  pixCode: string | null
}

export interface FinancialOpenSummary {
  totalQuantidade: number
  totalGeralCentavos: number
  totalGeralFormatado: string
  emAtrasoQuantidade: number
  emAtrasoTotalCentavos: number
  emAtrasoTotalFormatado: string
  aVencerQuantidade: number
  aVencerTotalCentavos: number
  aVencerTotalFormatado: string
  porAluno: Array<{
    alunoNome: string
    quantidade: number
    totalCentavos: number
    totalFormatado: string
    emAtrasoQuantidade: number
    aVencerQuantidade: number
  }>
  observacaoAtualizacao: string
}

export interface IssuePaymentLinksResult {
  ok: boolean
  status:
    | 'found'
    | 'need_cpf'
    | 'invalid_cpf'
    | 'not_found'
    | 'phone_mismatch'
    | 'no_open_installments'
    | 'student_not_matched'
    | 'error'
  message: string
  identifiedBy?: 'phone' | 'cpf'
  responsavelNome?: string
  availableStudents?: string[]
  totalOpenCount?: number
  resumoFinanceiro?: FinancialOpenSummary
  parcelasCompactas?: Array<{
    alunoNome: string
    descricao: string
    competencia: string
    vencimento: string
    statusLabel: string
    valorFormatado: string
  }>
  items?: PaymentLinkItem[]
  truncatedLinksNote?: string
}

/**
 * Consolida exatamente (em centavos) todas as parcelas em aberto e vencidas, separadas por situação e por aluno.
 */
export function summarizeInstallmentsForPayment(
  installments: IsaacInstallment[],
  todayStr: string = getTodayDateStrBrasilia()
): FinancialOpenSummary {
  let totalGeralCentavos = 0
  let emAtrasoQuantidade = 0
  let emAtrasoTotalCentavos = 0
  let aVencerQuantidade = 0
  let aVencerTotalCentavos = 0

  const byStudentMap = new Map<
    string,
    {
      alunoNome: string
      quantidade: number
      totalCentavos: number
      emAtrasoQuantidade: number
      aVencerQuantidade: number
    }
  >()

  for (const it of installments) {
    const amount = getEffectiveAmount(it)
    const overdue = isInstallmentOverdue(it, todayStr)
    totalGeralCentavos += amount

    if (overdue) {
      emAtrasoQuantidade++
      emAtrasoTotalCentavos += amount
    } else {
      aVencerQuantidade++
      aVencerTotalCentavos += amount
    }

    const alunoNome = String(it.student?.name || 'Aluno').trim()
    const key = normalizeText(alunoNome) || 'aluno'
    const cur = byStudentMap.get(key) || {
      alunoNome,
      quantidade: 0,
      totalCentavos: 0,
      emAtrasoQuantidade: 0,
      aVencerQuantidade: 0,
    }
    cur.quantidade++
    cur.totalCentavos += amount
    if (overdue) cur.emAtrasoQuantidade++
    else cur.aVencerQuantidade++
    byStudentMap.set(key, cur)
  }

  return {
    totalQuantidade: installments.length,
    totalGeralCentavos,
    totalGeralFormatado: formatIsaacAmount(totalGeralCentavos),
    emAtrasoQuantidade,
    emAtrasoTotalCentavos,
    emAtrasoTotalFormatado: formatIsaacAmount(emAtrasoTotalCentavos),
    aVencerQuantidade,
    aVencerTotalCentavos,
    aVencerTotalFormatado: formatIsaacAmount(aVencerTotalCentavos),
    porAluno: Array.from(byStudentMap.values()).map((s) => ({
      ...s,
      totalFormatado: formatIsaacAmount(s.totalCentavos),
    })),
    observacaoAtualizacao:
      'Soma exata dos valores-base atuais registrados no Isaac. Parcelas em atraso podem ter atualização automática de multa/juros ao abrir o link de pagamento conforme a data do pagamento.',
  }
}

export async function issueIsaacPaymentLinksForFamily(params: {
  cpfInput?: string | null
  identifiedResponsavelId?: string | null
  alunoNomeFiltro?: string | null
  mesReferencia?: string | null
  anoCalendario?: string | null
  incluirTodas?: boolean
  conversationId: string
  senderPhoneE164: string
  requirePhoneMatch: boolean
  channel: 'whatsapp' | 'simulator' | 'web'
  isSimulator: boolean
  assistantName: string
  simulatorMode: 'gemini' | 'openai' | 'local_preview'
  modelUsed: string
}): Promise<IssuePaymentLinksResult> {
  const cleanCpf = cleanDigits(params.cpfInput)
  const hasPhoneLink = Boolean(params.identifiedResponsavelId)

  if (!hasPhoneLink && !cleanCpf) {
    return {
      ok: false,
      status: 'need_cpf',
      message:
        'Este número ainda não foi identificado no cadastro de responsáveis financeiros. Peça com simpatia o CPF (11 dígitos) do Responsável Financeiro para localizar as faturas no Isaac com segurança.',
    }
  }

  if (cleanCpf && !isValidCpf(cleanCpf)) {
    return {
      ok: false,
      status: 'invalid_cpf',
      message:
        'O CPF informado não é válido. Peça gentilmente para confirmar os 11 dígitos do CPF do Responsável Financeiro.',
    }
  }

  const supabase = getAdminClient()
  const now = new Date()
  const brNow = new Date(now.toLocaleString('en-US', { timeZone: 'America/Campo_Grande' }))
  const curYear = brNow.getFullYear()
  const requestedYear = String(params.anoCalendario || '').replace(/\D/g, '')
  const candidateYears =
    requestedYear.length === 4 ? [requestedYear] : [String(curYear), String(curYear + 1)]

  const matchedMap = new Map<string, IsaacInstallment>()
  let guardianName = ''
  let identifiedBy: 'phone' | 'cpf' = cleanCpf ? 'cpf' : 'phone'
  const externalIdSet = new Set<string>()
  if (params.identifiedResponsavelId) externalIdSet.add(String(params.identifiedResponsavelId).trim())

  for (const yr of candidateYears) {
    try {
      const cache = await getOrFetchYearCache(yr)
      let hits: IsaacInstallment[] = []

      if (cleanCpf) {
        hits = cache.byGuardianTaxId.get(cleanCpf) || []
        if (hits.length > 0) identifiedBy = 'cpf'
      }

      if (hits.length === 0 && params.identifiedResponsavelId) {
        hits = cache.byGuardianId.get(String(params.identifiedResponsavelId).trim()) || []
        if (hits.length > 0) identifiedBy = 'phone'
      }

      for (const h of hits) {
        if (h.id) matchedMap.set(h.id, h)
        if (!guardianName && h.guardian?.name) guardianName = String(h.guardian.name).trim()
        if (h.guardian?.external_id) externalIdSet.add(String(h.guardian.external_id).trim())
      }
    } catch (err: any) {
      console.warn(`[Atendimento IA Boleto] Falha ao consultar Isaac ano ${yr}:`, err?.message)
    }
  }

  const dbResponsaveis = await findResponsavelInSupabase({
    cleanCpf,
    guardianExternalIds: Array.from(externalIdSet),
  })

  if (!guardianName && dbResponsaveis[0]?.nome) {
    guardianName = String(dbResponsaveis[0].nome)
  }

  if (matchedMap.size === 0 && dbResponsaveis.length > 0) {
    for (const yr of candidateYears) {
      try {
        const cache = await getOrFetchYearCache(yr)
        for (const r of dbResponsaveis) {
          const byId = cache.byGuardianId.get(String(r.id).trim()) || []
          for (const h of byId) {
            if (h.id) matchedMap.set(h.id, h)
          }
        }
      } catch {}
    }
  }

  if (matchedMap.size === 0) {
    return {
      ok: false,
      status: 'not_found',
      message: cleanCpf
        ? 'Não localizei nenhuma fatura ou vínculo financeiro no Isaac para esse CPF. Pergunte se o contrato pode estar no CPF de outro responsável ou transfira para o Financeiro.'
        : 'Encontrei seu contato, mas não localizei faturas financeiras vinculadas diretamente a esse cadastro no Isaac. Peça o CPF do Responsável Financeiro titular do contrato para consultar.',
    }
  }

  if (params.requirePhoneMatch && !params.isSimulator && identifiedBy === 'cpf' && !hasPhoneLink) {
    const phoneOk = doesPhoneMatchResponsaveis({
      senderPhoneE164: params.senderPhoneE164,
      contactResponsavelId: params.identifiedResponsavelId,
      responsaveis: dbResponsaveis,
    })

    if (!phoneOk) {
      await recordAtendimentoAudit({
        actorType: 'system',
        actorName: params.assistantName,
        action: 'payment_link_phone_mismatch_blocked',
        entityType: 'conversation',
        entityId: params.conversationId,
        conversationId: params.conversationId,
        phoneE164: params.senderPhoneE164,
        summary: `Envio de boleto/link bloqueado (LGPD): telefone remetente difere do responsável (${maskCPF(cleanCpf)})`,
        lgpdSensitive: true,
      })

      return {
        ok: false,
        status: 'phone_mismatch',
        message:
          'Por segurança (LGPD), não é permitido enviar cobranças ou links de pagamento para um número diferente do telefone cadastrado do Responsável Financeiro. Não revele nomes de alunos nem valores; ofereça transferir para o Financeiro validar a identidade.',
      }
    }
  }

  const openOrOverdue = Array.from(matchedMap.values()).filter(
    (it) => it.status === 'OPEN' || it.status === 'OVERDUE'
  )

  if (openOrOverdue.length === 0) {
    return {
      ok: false,
      status: 'no_open_installments',
      identifiedBy,
      responsavelNome: guardianName || 'Responsável',
      message: `Não há nenhuma parcela em aberto ou em atraso no Isaac para ${guardianName || 'este responsável'} nos anos consultados — está tudo quitado! 🎉`,
    }
  }

  const availableStudents = Array.from(
    new Set(openOrOverdue.map((it) => String(it.student?.name || '').trim()).filter(Boolean))
  )

  let filtered = [...openOrOverdue]
  const cleanStudentQ = normalizeText(params.alunoNomeFiltro)
  if (cleanStudentQ) {
    const studentMatches = filtered.filter((it) =>
      normalizeText(it.student?.name).includes(cleanStudentQ)
    )
    if (studentMatches.length === 0) {
      return {
        ok: false,
        status: 'student_not_matched',
        identifiedBy,
        responsavelNome: guardianName || 'Responsável',
        availableStudents,
        message: `Não encontrei parcelas em aberto para "${params.alunoNomeFiltro}". Os alunos com faturas em aberto sob este responsável são: ${availableStudents.join(', ')}. Confirme para qual aluno deseja consultar.`,
      }
    }
    filtered = studentMatches
  }

  const monthTwo = parseMonthQueryToTwoDigits(params.mesReferencia)
  if (monthTwo) {
    const monthMatches = filtered.filter((it) => {
      const comp = String(it.competence_date || '')
      const due = String(getEffectiveDueDate(it) || '')
      return comp.split('-')[1] === monthTwo || due.split('-')[1] === monthTwo
    })
    if (monthMatches.length > 0) {
      filtered = monthMatches
    } else {
      const fullSummary = summarizeInstallmentsForPayment(filtered)
      return {
        ok: false,
        status: 'no_open_installments',
        identifiedBy,
        responsavelNome: guardianName || 'Responsável',
        availableStudents,
        resumoFinanceiro: fullSummary,
        message: `Não há parcela em aberto/atraso referente ao mês informado (${params.mesReferencia}). Meses em aberto disponíveis: ${filtered
          .slice(0, 8)
          .map((f) => `${getCompetenciaLabel(f.competence_date, getEffectiveDueDate(f))} (${f.student?.name})`)
          .join(', ')}.`,
      }
    }
  }

  filtered.sort((a, b) => getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b)))

  const todayStr = getTodayDateStrBrasilia()
  const resumoFinanceiro = summarizeInstallmentsForPayment(filtered, todayStr)
  const totalOpenCount = filtered.length

  // Lista completa compacta (até 40 parcelas) para a IA sempre responder totais e todos os meses sem truncar
  const parcelasCompactas = filtered.slice(0, 40).map((it) => {
    const dueStr = getEffectiveDueDate(it)
    const compLabel = getCompetenciaLabel(it.competence_date, dueStr)
    const overdue = isInstallmentOverdue(it, todayStr)
    return {
      alunoNome: it.student?.name || 'Aluno',
      descricao: it.description || `Mensalidade ${compLabel}`,
      competencia: compLabel,
      vencimento: formatDateBr(dueStr),
      statusLabel: overdue ? 'Em atraso' : 'Em aberto',
      valorFormatado: formatIsaacAmount(getEffectiveAmount(it)),
    }
  })

  // Quando o responsável pede todas OU há até 15 parcelas, retorna TODAS com link; caso > 15 sem incluirTodas, retorna as 8 mais urgentes + resumo completo
  const linkLimit = params.incluirTodas ? 30 : totalOpenCount <= 15 ? totalOpenCount : 8
  const selected = filtered.slice(0, linkLimit)

  const items: PaymentLinkItem[] = []
  for (const it of selected) {
    const rec =
      it.active_receivables?.find((r) => r.status === 'OPEN' || r.status === 'OVERDUE') ||
      it.active_receivables?.[0]

    const checkoutUrl = rec?.checkout_url || null
    const boletoPdfUrl = rec?.bank_slip_url || null
    const pixCode = rec?.pix_qr_code || rec?.pix_key || null
    const dueStr = getEffectiveDueDate(it)
    const amountStr = formatIsaacAmount(getEffectiveAmount(it))
    const compLabel = getCompetenciaLabel(it.competence_date, dueStr)
    const overdue = isInstallmentOverdue(it, todayStr)

    if (boletoPdfUrl && /\.pdf(\?|$)/i.test(boletoPdfUrl)) {
      let wamid: string | undefined
      if (params.channel === 'whatsapp' && !params.isSimulator) {
        const waRes = await sendWhatsAppMediaMessage({
          to: params.senderPhoneE164,
          mediaType: 'document',
          mediaUrl: boletoPdfUrl,
          filename: `Boleto_${compLabel.replace('/', '_')}.pdf`,
          caption: `Boleto ${compLabel} — ${it.student?.name || ''} (${amountStr})`,
          conversationId: params.conversationId,
        })
        wamid = waRes.wamid
      }
      await supabase.from('atendimento_ia_messages').insert({
        conversation_id: params.conversationId,
        wamid: wamid || null,
        direction: 'outbound',
        sender_type: 'ai',
        sender_name: params.assistantName,
        message_type: 'document',
        content: `Boleto ${compLabel} — ${it.student?.name || ''} (${amountStr})`,
        media_url: boletoPdfUrl,
        media_mime: 'application/pdf',
        media_filename: `Boleto_${compLabel.replace('/', '_')}.pdf`,
        delivery_status: wamid ? 'sent' : 'pending',
        processed_by_ai: true,
        ai_metadata: {
          provider: params.simulatorMode,
          model: params.modelUsed,
          isPaymentSlip: true,
          installmentId: it.id,
        },
      })
    }

    items.push({
      installmentId: it.id,
      alunoNome: it.student?.name || 'Aluno',
      descricao: it.description || `Mensalidade ${compLabel}`,
      competencia: compLabel,
      vencimento: formatDateBr(dueStr),
      status: overdue ? 'OVERDUE' : 'OPEN',
      statusLabel: overdue ? 'Em atraso' : 'Em aberto',
      valorFormatado: amountStr,
      checkoutUrl,
      boletoPdfUrl,
      pixCode,
    })
  }

  await recordAtendimentoAudit({
    actorType: 'ai',
    actorName: params.assistantName,
    action: 'payment_links_issued',
    entityType: 'conversation',
    entityId: params.conversationId,
    conversationId: params.conversationId,
    phoneE164: params.senderPhoneE164,
    summary: `Isaac 2ª via (${identifiedBy}): ${totalOpenCount} parcela(s) consultada(s), total ${resumoFinanceiro.totalGeralFormatado} para ${guardianName || 'Responsável'}`,
    payload: {
      identifiedBy,
      responsavelCpfMascarado: cleanCpf ? maskCPF(cleanCpf) : null,
      totalOpenCount,
      totalGeralFormatado: resumoFinanceiro.totalGeralFormatado,
      linksReturned: items.length,
    },
    lgpdSensitive: true,
  })

  return {
    ok: true,
    status: 'found',
    identifiedBy,
    responsavelNome: guardianName || 'Responsável',
    availableStudents,
    totalOpenCount,
    resumoFinanceiro,
    parcelasCompactas,
    items,
    truncatedLinksNote:
      totalOpenCount > items.length
        ? `Mostrando os ${items.length} links principais de um total de ${totalOpenCount} parcelas (a soma total em resumoFinanceiro já contempla todas as ${totalOpenCount}).`
        : undefined,
    message: `Consolidado completo pronto: ${totalOpenCount} parcela(s) somando ${resumoFinanceiro.totalGeralFormatado} (${resumoFinanceiro.emAtrasoQuantidade} em atraso = ${resumoFinanceiro.emAtrasoTotalFormatado} | ${resumoFinanceiro.aVencerQuantidade} a vencer = ${resumoFinanceiro.aVencerTotalFormatado}). Todos os itens e links estão retornados abaixo.`,
  }
}

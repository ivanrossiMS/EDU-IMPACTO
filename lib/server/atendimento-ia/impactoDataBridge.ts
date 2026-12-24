import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { isAlunoCursandoTurma } from '@/lib/studentTurmaUtils'
import { buildDefaultConfig2027, DEFAULT_CONVENIOS_2027, DEFAULT_SERIES_2027 } from '@/app/(app)/matriculas/valores/defaults'
import { getAtendimentoAIConfig } from './configStore'
import { buildBrazilianPhoneVariants, normalizePhoneE164 } from './whatsappCloud'

export async function lookupFamilyByPhone(phoneRaw: string): Promise<{
  isExistingFamily: boolean
  responsavelId: string | null
  responsavelNome: string | null
  alunoIds: string[]
  alunosResumo: Array<{ id: string; nome: string; turma: string }>
}> {
  const variants = buildBrazilianPhoneVariants(phoneRaw)
  if (variants.length === 0) {
    return { isExistingFamily: false, responsavelId: null, responsavelNome: null, alunoIds: [], alunosResumo: [] }
  }

  const supabase = getAdminClient()
  try {
    const cleanE164 = normalizePhoneE164(phoneRaw)
    const tail4 = cleanE164.slice(-4)
    if (!tail4 || tail4.length < 4) {
      return { isExistingFamily: false, responsavelId: null, responsavelNome: null, alunoIds: [], alunosResumo: [] }
    }

    // Busca pelos últimos 4 dígitos (funciona mesmo quando o telefone está salvo com hífen: "(67) 99988-7766")
    const { data: resps } = await supabase
      .from('responsaveis')
      .select('id, nome, telefone, celular, dados')
      .or(
        `telefone.ilike.%${tail4}%,celular.ilike.%${tail4}%,dados->>telefone.ilike.%${tail4}%,dados->>celular.ilike.%${tail4}%,dados->>whatsapp.ilike.%${tail4}%`
      )
      .limit(40)

    const matchedResp = (resps || []).find((r: any) => {
      const candidates = [
        r.telefone,
        r.celular,
        r.dados?.telefone,
        r.dados?.celular,
        r.dados?.whatsapp,
        r.dados?.contato,
      ]
        .filter(Boolean)
        .map((c: any) => normalizePhoneE164(String(c)))
      return candidates.some((c) => variants.includes(c) || (c.length >= 8 && variants.some((v) => c.endsWith(v.slice(-8)))))
    })

    if (!matchedResp) {
      return { isExistingFamily: false, responsavelId: null, responsavelNome: null, alunoIds: [], alunosResumo: [] }
    }

    const { data: links } = await supabase
      .from('aluno_responsavel')
      .select('aluno_id')
      .eq('responsavel_id', matchedResp.id)

    const alunoIds = Array.from(
      new Set((links || []).map((l: any) => String(l.aluno_id || '').trim()).filter(Boolean))
    )

    let alunosResumo: Array<{ id: string; nome: string; turma: string }> = []
    if (alunoIds.length > 0) {
      const safeRefs = alunoIds.map((r) => r.replace(/[^A-Za-z0-9_-]/g, '')).filter(Boolean)
      if (safeRefs.length > 0) {
        const { data: alRows } = await supabase
          .from('alunos')
          .select('id, nome, turma')
          .or(`id.in.(${safeRefs.join(',')}),matricula.in.(${safeRefs.join(',')})`)
        alunosResumo = (alRows || []).map((a: any) => ({
          id: String(a.id),
          nome: String(a.nome || ''),
          turma: String(a.turma || ''),
        }))
      }
    }

    return {
      isExistingFamily: true,
      responsavelId: String(matchedResp.id),
      responsavelNome: String(matchedResp.nome || ''),
      alunoIds,
      alunosResumo,
    }
  } catch {
    return { isExistingFamily: false, responsavelId: null, responsavelNome: null, alunoIds: [], alunosResumo: [] }
  }
}

export async function queryTuitionAndDiscounts(params: {
  anoLetivo?: string
  serieOuSegmento?: string
  incluirConvenios?: boolean
}) {
  const supabase = getAdminClient()
  const ano = String(params.anoLetivo || '2027').trim()
  const filterQ = String(params.serieOuSegmento || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

  let valoresPorAno: any[] = []
  let conveniosDb: any[] = []

  try {
    const { data } = await supabase
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['cfgValoresPorAno', 'cfgConvenios'])

    for (const row of data || []) {
      if (row.chave === 'cfgValoresPorAno' && Array.isArray(row.valor)) {
        valoresPorAno = row.valor
      }
      if (row.chave === 'cfgConvenios' && Array.isArray(row.valor)) {
        conveniosDb = row.valor
      }
    }
  } catch {}

  const fallback2027 = buildDefaultConfig2027()
  const anoConfig =
    valoresPorAno.find((v: any) => String(v?.ano || '') === ano) ||
    valoresPorAno[0] ||
    fallback2027

  const seriesRaw = Array.isArray(anoConfig?.series) && anoConfig.series.length > 0
    ? anoConfig.series
    : DEFAULT_SERIES_2027

  const activeSeries = seriesRaw
    .filter((s: any) => s?.ativo !== false)
    .filter((s: any) => {
      if (!filterQ) return true
      const hay = `${s.nome || ''} ${s.segmento || ''} ${s.detalhe || ''} ${(s.keywordsAutoDetect || []).join(' ')}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      return hay.includes(filterQ) || filterQ.split(/\s+/).some((w) => w.length >= 2 && hay.includes(w))
    })

  const campanhasAtivas = (anoConfig?.campanhas || []).filter((c: any) => c?.ativo !== false)
  const servicos = anoConfig?.servicos || fallback2027.servicos
  const convenios = (
    params.incluirConvenios !== false
      ? (conveniosDb.length > 0 ? conveniosDb : anoConfig?.convenios || DEFAULT_CONVENIOS_2027)
      : []
  ).filter((c: any) => c?.ativo !== false)

  return {
    anoLetivoConsultado: anoConfig?.ano || ano,
    fonteOficial: valoresPorAno.length > 0 ? 'configuracoes_impacto_edu' : 'tabela_padrao_2027',
    series: (activeSeries.length > 0 ? activeSeries : seriesRaw.filter((s: any) => s?.ativo !== false)).map(
      (s: any) => ({
        nome: s.nome,
        segmento: s.segmento,
        detalhe: s.detalhe || '',
        mensalidadeBase: Number(s.mensalidadeBase || 0),
        anuidadeBase: Number(s.anuidadeBase || 0),
        taxaMaterial: Number(s.taxaMaterial || 0),
        taxaMaterialDesc: s.taxaMaterialDesc || '',
      })
    ),
    campanhasVigentes: campanhasAtivas.map((c: any) => ({
      mes: c.mes,
      tag: c.tag,
      descontoAVistaPct: Number(c.aVistaPct || 0),
      descontoParceladoPct: Number(c.parceladoPct || 0),
      maxParcelasCartao: Number(c.maxParcelas || 1),
      destaque: c.destaque || '',
      descricao: c.descricao || '',
    })),
    conveniosAtivos: convenios.map((c: any) => ({
      nome: c.nome,
      descontoPct: Number(c.desconto || 0),
      observacao: c.desc || '',
    })),
    extracurriculares: servicos?.extracurriculares?.ativo
      ? {
          valorMensal: servicos.extracurriculares.valorMensal,
          frequencia: servicos.extracurriculares.frequenciaTexto,
          modalidades: servicos.extracurriculares.modalidades,
        }
      : null,
    idadesCorte: servicos?.idadesCorte || null,
    regraDescontos:
      'Somente descontos oficiais de campanha ou convênios ativos acima podem ser informados. Negociações especiais dependem de análise humana com a equipe de Matrículas/Direção.',
  }
}

export async function queryClassVacancies(params: {
  anoLetivo?: string
  serieOuSegmento?: string
  turno?: string
  hideVacancyNumbers?: boolean
  hideSchoolUnitName?: boolean
}) {
  const supabase = getAdminClient()
  const anoFilter = params.anoLetivo ? parseInt(String(params.anoLetivo), 10) : null
  const filterQ = String(params.serieOuSegmento || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
  const turnoQ = String(params.turno || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()

  try {
    let turmasQuery = supabase
      .from('turmas')
      .select('id, nome, serie, turno, capacidade, unidade, ano, dados')
      .order('nome')
    if (anoFilter && !Number.isNaN(anoFilter)) {
      turmasQuery = turmasQuery.eq('ano', anoFilter)
    }

    const [{ data: turmas }, { data: alunos }] = await Promise.all([
      turmasQuery,
      supabase
        .from('alunos')
        .select('id, turma, serie, turno, status, dados')
        .limit(5000),
    ])

    const activeAlunos = (alunos || []).filter((a: any) => {
      const st = String(a?.status || a?.dados?.status || 'ativo').trim().toLowerCase()
      return !['inativo', 'transferido', 'cancelado', 'desistente', 'concluido', 'concluído'].includes(st)
    })

    const filteredTurmas = (turmas || []).filter((t: any) => {
      const tStatus = String(t?.dados?.status || 'ativa').toLowerCase()
      if (tStatus === 'inativa' || tStatus === 'arquivada') return false

      if (turnoQ) {
        const tTurno = String(t.turno || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
        if (!tTurno.includes(turnoQ)) return false
      }

      if (!filterQ) return true
      const hay = `${t.nome || ''} ${t.serie || ''} ${t.dados?.segmento || ''} ${t.turno || ''}`
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      return hay.includes(filterQ) || filterQ.split(/\s+/).some((w) => w.length >= 2 && hay.includes(w))
    })

    const summary = filteredTurmas.map((t: any) => {
      const matriculados = activeAlunos.filter((a: any) => isAlunoCursandoTurma(a, t)).length
      const capacidade = Number(t.capacidade || 0)
      const vagasRestantes = capacidade > 0 ? Math.max(0, capacidade - matriculados) : null
      let disponibilidade = 'Consultar Secretaria'
      if (vagasRestantes !== null) {
        if (vagasRestantes === 0) {
          disponibilidade = 'Lista de espera (turma completa)'
        } else if (params.hideVacancyNumbers) {
          disponibilidade = vagasRestantes <= 4 ? 'Últimas vagas' : 'Vagas disponíveis'
        } else if (vagasRestantes <= 4) {
          disponibilidade = `Últimas ${vagasRestantes} vaga(s)`
        } else {
          disponibilidade = `Vagas disponíveis (${vagasRestantes} vagas)`
        }
      }
      return {
        turma: t.nome,
        serie: t.serie || '',
        segmento: t.dados?.segmento || '',
        turno: t.turno || '',
        ...(params.hideSchoolUnitName ? {} : { unidade: t.unidade || 'Unidade Centro' }),
        ano: t.ano,
        disponibilidade,
        ...(params.hideVacancyNumbers ? {} : { vagasRestantes }),
      }
    })

    return {
      totalTurmasEncontradas: summary.length,
      turmas: summary.slice(0, 20),
      avisoPrivacidade: 'Nomes de alunos nunca são exibidos; apenas status de vagas por turma.',
    }
  } catch (err: any) {
    return {
      totalTurmasEncontradas: 0,
      turmas: [],
      error: err?.message || 'Não foi possível consultar turmas no momento.',
    }
  }
}

export async function querySchedulesAndModalities() {
  const supabase = getAdminClient()
  let turnosDb: any[] = []
  let valoresPorAno: any[] = []
  try {
    const { data } = await supabase
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['cfgTurnos', 'cfgValoresPorAno'])
    for (const row of data || []) {
      if (row.chave === 'cfgTurnos' && Array.isArray(row.valor)) turnosDb = row.valor
      if (row.chave === 'cfgValoresPorAno' && Array.isArray(row.valor)) valoresPorAno = row.valor
    }
  } catch {}

  const fallback2027 = buildDefaultConfig2027()
  const anoConfig = valoresPorAno[0] || fallback2027

  return {
    turnosSistema: turnosDb,
    horariosPadraoColegio: {
      educacaoInfantil: { matutino: '07h00 às 11h00', vespertino: '13h00 às 17h00' },
      fundamental1: { matutino: '07h00 às 11h20', vespertino: '13h00 às 17h20' },
      fundamental2: { matutino: '07h00 às 11h30', vespertino: '13h00 às 17h30' },
      ensinoMedio: { matutino: '07h00 às 12h20' },
      integral: { horario: '07h00 às 17h20', detalhe: 'Inclui almoço cortesia e atividades de contraturno' },
      intermediario: { detalhe: 'Período estendido com almoço cortesia' },
    },
    modalidadesExtras: anoConfig?.servicos?.extracurriculares || fallback2027.servicos.extracurriculares,
  }
}

export async function scheduleSchoolVisitFromAi(params: {
  conversationId?: string | null
  contactId?: string | null
  leadId?: string | null
  responsavelNome: string
  telefone: string
  email?: string
  alunoNome?: string
  serieInteresse?: string
  unidade?: string
  scheduledDate: string // YYYY-MM-DD
  scheduledTime: string // HH:mm
  notes?: string
}): Promise<{ ok: boolean; visit?: any; availableSlots?: string[]; message: string }> {
  const cfg = await getAtendimentoAIConfig()
  const supabase = getAdminClient()

  const dateStr = String(params.scheduledDate || '').slice(0, 10)
  const timeStr = String(params.scheduledTime || '').trim()

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { ok: false, message: 'Data inválida. Informe no formato YYYY-MM-DD.' }
  }

  const parsedDate = new Date(`${dateStr}T12:00:00-03:00`)
  const weekday = parsedDate.getDay()
  if (cfg.visitDaysOfWeek.length > 0 && !cfg.visitDaysOfWeek.includes(weekday)) {
    return {
      ok: false,
      availableSlots: cfg.visitSlots,
      message: 'Não realizamos visitas guiadas neste dia da semana. Atendemos de segunda a sexta-feira.',
    }
  }

  if (cfg.visitSlots.length > 0 && !cfg.visitSlots.includes(timeStr)) {
    return {
      ok: false,
      availableSlots: cfg.visitSlots,
      message: `Horário ${timeStr} fora da grade padrão de visitas. Horários disponíveis: ${cfg.visitSlots.join(', ')}.`,
    }
  }

  // Checa lotação do horário
  const { data: existingVisits } = await supabase
    .from('atendimento_ia_visits')
    .select('id')
    .eq('scheduled_date', dateStr)
    .eq('scheduled_time', timeStr)
    .in('status', ['agendada', 'confirmada'])

  if ((existingVisits || []).length >= (cfg.maxVisitsPerSlot || 2)) {
    return {
      ok: false,
      availableSlots: cfg.visitSlots,
      message: `O horário ${timeStr} do dia ${dateStr} já atingiu a capacidade máxima de visitas. Por favor, escolha outro horário.`,
    }
  }

  const normalizedPhone = normalizePhoneE164(params.telefone)
  let resolvedLeadId = params.leadId || null

  // Garante vínculo automático com o CRM: localiza lead existente ou cria um novo lead quente
  if (!resolvedLeadId && params.conversationId) {
    const { data: leadByConv } = await supabase
      .from('atendimento_ia_leads')
      .select('id')
      .eq('conversation_id', params.conversationId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (leadByConv?.id) resolvedLeadId = leadByConv.id
  }

  if (!resolvedLeadId && normalizedPhone) {
    const { data: leadByPhone } = await supabase
      .from('atendimento_ia_leads')
      .select('id')
      .eq('telefone', normalizedPhone)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (leadByPhone?.id) resolvedLeadId = leadByPhone.id
  }

  if (!resolvedLeadId) {
    const { data: createdLead } = await supabase
      .from('atendimento_ia_leads')
      .insert({
        contact_id: params.contactId || null,
        conversation_id: params.conversationId || null,
        responsavel_nome: params.responsavelNome || 'Responsável',
        telefone: normalizedPhone,
        email: params.email || '',
        aluno_nome: params.alunoNome || '',
        serie_interesse: params.serieInteresse || '',
        unidade: params.unidade || cfg.defaultVisitUnit || 'Unidade Centro',
        stage: 'visita_agendada',
        temperature: 'quente',
        score_ia: 85,
        origem: 'Visita Agendada IA',
        notas: params.notes ? `Visita agendada para ${dateStr} às ${timeStr}. ${params.notes}` : `Visita agendada pela IA para ${dateStr} às ${timeStr}.`,
      })
      .select('id')
      .single()
    if (createdLead?.id) resolvedLeadId = createdLead.id
  }

  const { data: visit, error } = await supabase
    .from('atendimento_ia_visits')
    .insert({
      lead_id: resolvedLeadId,
      conversation_id: params.conversationId || null,
      contact_id: params.contactId || null,
      responsavel_nome: params.responsavelNome || 'Responsável',
      telefone: normalizedPhone,
      email: params.email || '',
      aluno_nome: params.alunoNome || '',
      serie_interesse: params.serieInteresse || '',
      unidade: params.unidade || cfg.defaultVisitUnit || 'Unidade Centro',
      scheduled_date: dateStr,
      scheduled_time: timeStr,
      duration_minutes: 45,
      status: 'agendada',
      notes: params.notes || '',
      created_by_ai: true,
    })
    .select()
    .single()

  if (error) {
    return { ok: false, message: `Não foi possível concluir o agendamento: ${error.message}` }
  }

  // Atualiza estágio do lead e da conversa
  if (resolvedLeadId) {
    await supabase
      .from('atendimento_ia_leads')
      .update({
        stage: 'visita_agendada',
        temperature: 'quente',
        ...(params.alunoNome ? { aluno_nome: params.alunoNome } : {}),
        ...(params.serieInteresse ? { serie_interesse: params.serieInteresse } : {}),
      })
      .eq('id', resolvedLeadId)
  }
  if (params.conversationId) {
    await supabase
      .from('atendimento_ia_conversations')
      .update({ lead_stage: 'visita_agendada' })
      .eq('id', params.conversationId)
  }

  return {
    ok: true,
    visit,
    message: `Visita guiada agendada com sucesso para ${dateStr} às ${timeStr} na ${visit.unidade}.`,
  }
}

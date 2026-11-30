// ==============================================================================
// Repositório de Banco de Dados Resiliente do CredImpacto
// Suporta tabelas relacionais dedicadas com fallback resiliente para zero downtime
// ==============================================================================

import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  CredImpactoConfig,
  CredImpactoPushConfig,
  CredImpactoNotificationItem,
  CredImpactoEmprestimo,
  CredImpactoParcela,
  CredImpactoQuitacao,
  CredImpactoRescisao,
  CredImpactoAuditLog,
  StatusParcela
} from '@/types/credimpacto'
import { roundMoney } from './engine'
import { DEFAULT_TERMO_AUTORIZACAO } from './contractTemplate'

let isCredImpactoDedicatedAvailable: boolean | null = null

function isTableMissingError(err: any): boolean {
  if (!err) return false
  const msg = (err.message || '').toLowerCase()
  const code = err.code || ''
  const status = err.status || err.statusCode || 0
  return (
    status === 404 ||
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('relation') ||
    msg.includes('schema cache')
  )
}

export const DEFAULT_PUSH_CONFIG: CredImpactoPushConfig = {
  habilitado: true,
  notificarAdminNovaSolicitacao: true,
  notificarAdminSimulacao: true,
  notificarAdminContrapropostaRespondida: true,
  notificarAdminContratoAssinado: true,
  notificarAdminQuitacaoSolicitada: true,
  notificarAdminCancelamentoColaborador: true,
  notificarAdminChavePixAtualizada: true,
  notificarColaboradorSolicitacaoRecebida: true,
  notificarColaboradorConcessao: true,
  notificarColaboradorAprovado: true,
  notificarColaboradorRecusado: true,
  notificarColaboradorContraproposta: true,
  notificarColaboradorAssinaturaConfirmada: true,
  notificarColaboradorLiberado: true,
  notificarColaboradorParcelaBaixada: true,
  notificarColaboradorParcelaEstornada: true,
  notificarColaboradorQuitacao: true,
  notificarColaboradorRescisao: true,
  notificarColaboradorCancelado: true
}

const DEFAULT_CONFIG: CredImpactoConfig = {
  taxaMensalPadrao: 1.5,
  metodoCalculoPadrao: 'JUROS_SIMPLES_SALDO',
  metodosPermitidos: [
    'JUROS_SIMPLES_SALDO',
    'JUROS_SIMPLES_INICIAL',
    'ACRESCIMO_UNICO',
    'TABELA_PRICE',
    'BALAO_FINAL_COMPOSTO'
  ],
  margemMaximaConsignavel: 30,
  prazoMinimoParcelas: 1,
  prazoMaximoParcelas: 24,
  valorMinimoEmprestimo: 200,
  valorMaximoEmprestimo: 25000,
  diaPadraoDescontoFolha: 5,
  exigeAprovacaoDupla: false,
  limiteCompensacaoRescisaoCltPercentual: 100,
  termoAutorizacaoDesconto: DEFAULT_TERMO_AUTORIZACAO,
  pushConfig: DEFAULT_PUSH_CONFIG
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. CONFIGURAÇÕES GERAIS
// ─────────────────────────────────────────────────────────────────────────────

export async function dbGetConfiguracao(): Promise<CredImpactoConfig> {
  const sb = getAdminClient()

  // Lê também da tabela 'configuracoes' para preservar campos extras como pushConfig
  let extraConfig: Partial<CredImpactoConfig> = {}
  try {
    const { data: extraRow } = await sb
      .from('configuracoes')
      .select('valor, updated_at')
      .eq('chave', 'credimpacto_config')
      .maybeSingle()

    if (extraRow && extraRow.valor && typeof extraRow.valor === 'object') {
      extraConfig = {
        ...(extraRow.valor as any),
        updatedAt: extraRow.updated_at
      }
    }
  } catch {}

  // 1. Tenta tabela dedicada apenas se disponivel
  if (isCredImpactoDedicatedAvailable !== false) {
    try {
      const { data, error } = await sb
        .from('credimpacto_configuracao')
        .select('*')
        .eq('id', 'default')
        .maybeSingle()

      if (!error && data) {
        isCredImpactoDedicatedAvailable = true
        return {
          id: data.id,
          taxaMensalPadrao: Number(data.taxa_mensal_padrao ?? extraConfig.taxaMensalPadrao ?? DEFAULT_CONFIG.taxaMensalPadrao),
          metodoCalculoPadrao: data.metodo_calculo_padrao || extraConfig.metodoCalculoPadrao || DEFAULT_CONFIG.metodoCalculoPadrao,
          metodosPermitidos: data.metodos_permitidos || extraConfig.metodosPermitidos || DEFAULT_CONFIG.metodosPermitidos,
          margemMaximaConsignavel: Number(data.margem_maxima_consignavel ?? extraConfig.margemMaximaConsignavel ?? DEFAULT_CONFIG.margemMaximaConsignavel),
          prazoMinimoParcelas: Number(data.prazo_minimo_parcelas ?? extraConfig.prazoMinimoParcelas ?? DEFAULT_CONFIG.prazoMinimoParcelas),
          prazoMaximoParcelas: Number(data.prazo_maximo_parcelas ?? extraConfig.prazoMaximoParcelas ?? DEFAULT_CONFIG.prazoMaximoParcelas),
          valorMinimoEmprestimo: Number(data.valor_minimo_emprestimo ?? extraConfig.valorMinimoEmprestimo ?? DEFAULT_CONFIG.valorMinimoEmprestimo),
          valorMaximoEmprestimo: Number(data.valor_maximo_emprestimo ?? extraConfig.valorMaximoEmprestimo ?? DEFAULT_CONFIG.valorMaximoEmprestimo),
          diaPadraoDescontoFolha: Number(data.dia_padrao_desconto_folha ?? extraConfig.diaPadraoDescontoFolha ?? DEFAULT_CONFIG.diaPadraoDescontoFolha),
          exigeAprovacaoDupla: Boolean(data.exige_aprovacao_dupla ?? extraConfig.exigeAprovacaoDupla),
          limiteCompensacaoRescisaoCltPercentual: Number(data.limite_compensacao_rescisao_clt_percentual ?? extraConfig.limiteCompensacaoRescisaoCltPercentual ?? 100),
          textoContratoPadrao: data.texto_contrato_padrao || extraConfig.textoContratoPadrao,
          termoAutorizacaoDesconto: data.termo_autorizacao_desconto || extraConfig.termoAutorizacaoDesconto || DEFAULT_CONFIG.termoAutorizacaoDesconto,
          pushConfig: {
            ...DEFAULT_PUSH_CONFIG,
            ...(extraConfig.pushConfig || {})
          },
          updatedAt: data.updated_at || extraConfig.updatedAt
        }
      }

      if (error && isTableMissingError(error)) {
        isCredImpactoDedicatedAvailable = false
      }
    } catch (err: any) {
      if (isTableMissingError(err)) {
        isCredImpactoDedicatedAvailable = false
      } else {
        console.error('[dbGetConfiguracao dedicated]', err)
      }
    }
  }

  // 2. Fallback na tabela geral 'configuracoes' (chave: 'credimpacto_config')
  if (Object.keys(extraConfig).length > 0) {
    return {
      ...DEFAULT_CONFIG,
      ...extraConfig,
      pushConfig: {
        ...DEFAULT_PUSH_CONFIG,
        ...(extraConfig.pushConfig || {})
      }
    }
  }

  return DEFAULT_CONFIG
}

export async function dbSaveConfiguracao(
  config: Partial<CredImpactoConfig>,
  autor: { id: string; nome: string; perfil?: string }
): Promise<CredImpactoConfig> {
  const sb = getAdminClient()
  const previous = await dbGetConfiguracao()
  const merged: CredImpactoConfig = { ...previous, ...config, updatedAt: new Date().toISOString() }

  // 1. Tenta salvar na tabela dedicada
  let savedDedicated = false
  try {
    const row = {
      id: 'default',
      taxa_mensal_padrao: merged.taxaMensalPadrao,
      metodo_calculo_padrao: merged.metodoCalculoPadrao,
      metodos_permitidos: merged.metodosPermitidos,
      margem_maxima_consignavel: merged.margemMaximaConsignavel,
      prazo_minimo_parcelas: merged.prazoMinimoParcelas,
      prazo_maximo_parcelas: merged.prazoMaximoParcelas,
      valor_minimo_emprestimo: merged.valorMinimoEmprestimo,
      valor_maximo_emprestimo: merged.valorMaximoEmprestimo,
      dia_padrao_desconto_folha: merged.diaPadraoDescontoFolha,
      exige_aprovacao_dupla: merged.exigeAprovacaoDupla,
      limite_compensacao_rescisao_clt_percentual: merged.limiteCompensacaoRescisaoCltPercentual,
      texto_contrato_padrao: merged.textoContratoPadrao || null,
      termo_autorizacao_desconto: merged.termoAutorizacaoDesconto || DEFAULT_CONFIG.termoAutorizacaoDesconto,
      updated_at: new Date().toISOString()
    }

    const { error } = await sb.from('credimpacto_configuracao').upsert(row)
    if (!error) savedDedicated = true
  } catch (err) {
    // segue para fallback
  }

  // 2. Garante persistência também na tabela 'configuracoes'
  try {
    await sb.from('configuracoes').upsert({
      chave: 'credimpacto_config',
      valor: merged,
      updated_at: new Date().toISOString()
    })
  } catch (err) {
    console.warn('[dbSaveConfiguracao fallback error]', err)
  }

  // Registra log de auditoria
  await dbRegistrarAuditLog({
    id: crypto.randomUUID(),
    entidadeTipo: 'configuracao',
    entidadeId: 'default',
    acao: 'ALTERACAO_CONFIG',
    autorId: autor.id,
    autorNome: autor.nome,
    autorPerfil: autor.perfil,
    dadosAnteriores: previous,
    dadosNovos: merged,
    justificativa: 'Atualização de políticas e parâmetros de crédito',
    createdAt: new Date().toISOString()
  })

  // Emite broadcast Realtime para sincronização imediata entre clientes
  await broadcastCredImpactoRealtimeEvent({
    type: 'CONFIG_UPDATE',
    acao: 'ALTERACAO_CONFIG',
    config: merged,
    autorId: autor.id,
    autorNome: autor.nome
  })

  return merged
}

// ─────────────────────────────────────────────────────────────────────────────
// REALTIME BROADCAST HELPER (SUB-100MS SERVER -> CLIENT)
// ─────────────────────────────────────────────────────────────────────────────

export interface CredImpactoRealtimePayload {
  eventId: string
  type: 'EMPRESTIMO_UPSERT' | 'EMPRESTIMO_DELETE' | 'CONFIG_UPDATE' | 'AUDIT_LOG_INSERT'
  acao?: string
  emprestimoId?: string
  codigoOperacao?: string
  colaboradorId?: string
  colaboradorEmail?: string
  colaboradorNome?: string
  colaboradorCpf?: string
  status?: string
  emprestimo?: CredImpactoEmprestimo
  config?: CredImpactoConfig
  autorId?: string
  autorNome?: string
  timestamp: string
}

export async function broadcastCredImpactoRealtimeEvent(
  payload: Omit<CredImpactoRealtimePayload, 'eventId' | 'timestamp'>
): Promise<void> {
  try {
    const sb = getAdminClient()
    const fullPayload: CredImpactoRealtimePayload = {
      ...payload,
      eventId: crypto.randomUUID(),
      timestamp: new Date().toISOString()
    }
    const channel = sb.channel('credimpacto_realtime_room')
    if (typeof (channel as any).httpSend === 'function') {
      await (channel as any).httpSend('CREDIMPACTO_EVENT', fullPayload)
    } else {
      await channel.send({
        type: 'broadcast',
        event: 'CREDIMPACTO_EVENT',
        payload: fullPayload
      })
    }
    await sb.removeChannel(channel).catch(() => {})
  } catch (err) {
    console.warn('[CredImpacto Realtime Broadcast Error]', err)
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. OPERAÇÕES DE EMPRÉSTIMO
// ─────────────────────────────────────────────────────────────────────────────

export async function dbGetEmprestimos(filtros?: {
  colaboradorId?: string
  colaboradorIds?: string[]
  colaboradorEmail?: string
  colaboradorNome?: string
  colaboradorCpf?: string
  status?: string
  competencia?: string
  omitHeavyBlobs?: boolean
}): Promise<CredImpactoEmprestimo[]> {
  const sb = getAdminClient()

  const idList = Array.from(
    new Set([filtros?.colaboradorId, ...(filtros?.colaboradorIds || [])].filter(Boolean))
  ) as string[]
  const cleanEmail = (filtros?.colaboradorEmail || '').trim().toLowerCase()
  const normalizeText = (s?: string) =>
    (s || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  const cleanNome = normalizeText(filtros?.colaboradorNome)
  const cleanCpfDigits = (filtros?.colaboradorCpf || '').replace(/\D/g, '')
  const validFilterCpf = cleanCpfDigits.length === 11 && cleanCpfDigits !== '00000000000' ? cleanCpfDigits : ''

  // Map para unificar operações de ambas as origens (dedicada + fallback) sem duplicidade
  const loansMap = new Map<string, CredImpactoEmprestimo>()

  // 1. Tenta buscar na tabela dedicada
  let dedicatedSucceeded = false
  if (isCredImpactoDedicatedAvailable !== false) {
    try {
      const empCols = (filtros?.omitHeavyBlobs
        ? 'id,codigo_operacao,colaborador_id,colaborador_nome,colaborador_cpf,colaborador_email,colaborador_cargo,colaborador_matricula,colaborador_salario_base,valor_solicitado,valor_aprovado,quantidade_parcelas,taxa_mensal,metodo_calculo,total_juros,total_a_pagar,saldo_devedor_atual,total_amortizado,status,criado_por_tipo,created_at,updated_at,dados'
        : '*') as '*'
      let query = sb
        .from('credimpacto_emprestimos')
        .select(empCols)
        .order('created_at', { ascending: false })

      if (filtros?.status && filtros.status !== 'todos') {
        query = query.eq('status', filtros.status)
      }

      const { data: emprestimos, error } = await query

      if (!error && Array.isArray(emprestimos)) {
        isCredImpactoDedicatedAvailable = true
        dedicatedSucceeded = true
        const empIds = emprestimos.map((e: any) => e.id)
        const parcelasMap: Record<string, CredImpactoParcela[]> = {}

        if (empIds.length > 0) {
          const CHUNK = 100
          const parcelBatches: PromiseLike<any>[] = []
          for (let i = 0; i < empIds.length; i += CHUNK) {
            parcelBatches.push(
              sb
                .from('credimpacto_parcelas')
                .select('*')
                .in('emprestimo_id', empIds.slice(i, i + CHUNK))
                .order('numero', { ascending: true })
            )
          }
          const parcelResults = await Promise.all(parcelBatches)
          const parcs = parcelResults.flatMap((r) => (Array.isArray(r?.data) ? r.data : []))

          parcs.forEach((p: any) => {
              const parsedParcela: CredImpactoParcela = {
                id: p.id,
                emprestimoId: p.emprestimo_id,
                numero: p.numero,
                competencia: p.competencia,
                dataVencimento: p.data_vencimento,
                valorAmortizacao: Number(p.valor_amortizacao || 0),
                valorJuros: Number(p.valor_juros || 0),
                valorTotal: Number(p.valor_total || 0),
                saldoDevedorApos: Number(p.saldo_devedor_apos || 0),
                status: p.status,
                dataPagamento: p.data_pagamento,
                valorPago: p.valor_pago ? Number(p.valor_pago) : undefined,
                metodoPagamento: p.metodo_pagamento,
                loteFolhaId: p.lote_folha_id,
                comprovanteUrl: p.comprovante_url,
                observacao: p.observacao,
                responsavelBaixaId: p.responsavel_baixa_id,
                responsavelBaixaNome: p.responsavel_baixa_nome,
                baixadoEm: p.baixado_em
              }
              if (!parcelasMap[p.emprestimo_id]) parcelasMap[p.emprestimo_id] = []
              parcelasMap[p.emprestimo_id].push(parsedParcela)
            })
        }

        for (const e of emprestimos) {
          const mapped = mapDbRowToEmprestimo(e, parcelasMap[e.id] || [])
          loansMap.set(mapped.id, mapped)
        }
      } else if (error && isTableMissingError(error)) {
        isCredImpactoDedicatedAvailable = false
      }
    } catch (err: any) {
      if (isTableMissingError(err)) {
        isCredImpactoDedicatedAvailable = false
      } else {
        console.error('[dbGetEmprestimos dedicated error]', err)
      }
    }
  }

  // 2. Busca do fallback relatorios_records caso a tabela dedicada não esteja disponível ou tenha falhado
  if (!dedicatedSucceeded) {
    try {
      const { data: fallbackRows, error: fbError } = await sb
        .from('relatorios_records')
        .select('*')
        .like('id', 'credimpacto:emp:%')
        .order('created_at', { ascending: false })

      if (!fbError && Array.isArray(fallbackRows)) {
        for (const row of fallbackRows) {
          const id = row.id.replace('credimpacto:emp:', '')
          const existing = loansMap.get(id)
          if (!existing || (!existing.parcelas?.length && row.dados?.parcelas?.length)) {
            const rawParcelas = Array.isArray(row.dados?.parcelas) ? row.dados.parcelas : []
            loansMap.set(id, {
              ...row.dados,
              id,
              parcelas: rawParcelas.map((p: any, idx: number) => ({
                ...p,
                id: p.id || `${id}_parc_${p.numero ?? idx + 1}`,
                emprestimoId: p.emprestimoId || p.emprestimo_id || id
              })),
              createdAt: row.created_at || row.dados?.createdAt,
              updatedAt: row.dados?.updatedAt || row.created_at
            })
          }
        }
      }
    } catch (err: any) {
      console.error('[dbGetEmprestimos fallback error]', err)
    }
  }

  let list = Array.from(loansMap.values())

  // Ordena por data de criação descrescente
  list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())

  // Filtragem flexível de colaborador (por ID, e-mail, CPF ou nome completo normalizado)
  const allowedIds = new Set(idList)
  if (allowedIds.size > 0 || cleanEmail || cleanNome || validFilterCpf) {
    list = list.filter((e) => {
      if (allowedIds.has(e.colaboradorId)) return true
      if (cleanEmail && e.colaboradorEmail && e.colaboradorEmail.trim().toLowerCase() === cleanEmail) return true
      if (validFilterCpf && e.colaboradorCpf && e.colaboradorCpf.replace(/\D/g, '') === validFilterCpf) return true
      if (cleanNome && e.colaboradorNome && normalizeText(e.colaboradorNome) === cleanNome) return true
      return false
    })
  }

  if (filtros?.status && filtros.status !== 'todos') {
    list = list.filter((e) => e.status === filtros.status)
  }

  if (filtros?.competencia) {
    list = list.filter((e) =>
      (e.parcelas || []).some((p) => p.competencia === filtros.competencia)
    )
  }

  return list
}

export async function dbGetEmprestimoById(id: string): Promise<CredImpactoEmprestimo | null> {
  const sb = getAdminClient()

  // 1. Tenta tabela dedicada apenas se disponivel
  if (isCredImpactoDedicatedAvailable !== false) {
    try {
      const { data: e, error } = await sb
        .from('credimpacto_emprestimos')
        .select('*')
        .eq('id', id)
        .maybeSingle()

      if (!error && e) {
        isCredImpactoDedicatedAvailable = true
        const { data: parcs } = await sb
          .from('credimpacto_parcelas')
          .select('*')
          .eq('emprestimo_id', id)
          .order('numero', { ascending: true })

        const parcelas: CredImpactoParcela[] = (parcs || []).map((p: any) => ({
          id: p.id,
          emprestimoId: p.emprestimo_id,
          numero: p.numero,
          competencia: p.competencia,
          dataVencimento: p.data_vencimento,
          valorAmortizacao: Number(p.valor_amortizacao),
          valorJuros: Number(p.valor_juros),
          valorTotal: Number(p.valor_total),
          saldoDevedorApos: Number(p.saldo_devedor_apos),
          status: p.status,
          dataPagamento: p.data_pagamento,
          valorPago: p.valor_pago ? Number(p.valor_pago) : undefined,
          metodoPagamento: p.metodo_pagamento,
          loteFolhaId: p.lote_folha_id,
          comprovanteUrl: p.comprovante_url,
          observacao: p.observacao,
          responsavelBaixaId: p.responsavel_baixa_id,
          responsavelBaixaNome: p.responsavel_baixa_nome,
          baixadoEm: p.baixado_em
        }))

        return mapDbRowToEmprestimo(e, parcelas)
      }

      if (error && isTableMissingError(error)) {
        isCredImpactoDedicatedAvailable = false
      }
    } catch (err: any) {
      if (isTableMissingError(err)) {
        isCredImpactoDedicatedAvailable = false
      } else {
        console.error('[dbGetEmprestimoById dedicated]', err)
      }
    }
  }

  // 2. Fallback
  try {
    const { data } = await sb
      .from('relatorios_records')
      .select('*')
      .eq('id', `credimpacto:emp:${id}`)
      .maybeSingle()

    if (data && data.dados) {
      const rawParcelas = Array.isArray(data.dados.parcelas) ? data.dados.parcelas : []
      return {
        ...data.dados,
        id,
        parcelas: rawParcelas.map((p: any, idx: number) => ({
          ...p,
          id: p.id || `${id}_parc_${p.numero ?? idx + 1}`,
          emprestimoId: p.emprestimoId || p.emprestimo_id || id
        })),
        createdAt: data.created_at,
        updatedAt: data.dados.updatedAt || data.created_at
      }
    }
  } catch (e) {}

  return null
}

export async function dbSaveEmprestimo(
  emprestimo: CredImpactoEmprestimo,
  autor: { id: string; nome: string; perfil?: string },
  acaoAudit: CredImpactoAuditLog['acao'] = 'CRIACAO',
  justificativa?: string
): Promise<CredImpactoEmprestimo> {
  const sb = getAdminClient()
  const previous = await dbGetEmprestimoById(emprestimo.id)

  const nowIso = new Date().toISOString()
  const updatedLoan: CredImpactoEmprestimo = {
    ...emprestimo,
    updatedAt: nowIso
  }

  // Recalcula totais amortizados e saldo devedor real a partir das parcelas
  if (updatedLoan.status === 'quitado') {
    updatedLoan.totalAmortizado = roundMoney(updatedLoan.valorAprovado)
    updatedLoan.saldoDevedorAtual = 0
  } else if ((updatedLoan as any).valorAbatidoRescisao || (updatedLoan.status as string) === 'renegociado') {
    updatedLoan.saldoDevedorAtual = roundMoney(Math.max(0, Number(updatedLoan.saldoDevedorAtual || 0)))
    updatedLoan.totalAmortizado = roundMoney(
      Math.max(0, updatedLoan.valorAprovado - updatedLoan.saldoDevedorAtual)
    )
  } else if (updatedLoan.parcelas && updatedLoan.parcelas.length > 0) {
    const parcelasValidas = updatedLoan.parcelas.filter((p) => p.status !== 'cancelada')
    const parcelasPagas = parcelasValidas.filter(
      (p) => p.status === 'descontada' || p.status === 'paga_avulso'
    )
    const totalAmortizado = roundMoney(
      parcelasPagas.reduce((acc, p) => acc + (p.valorAmortizacao || 0), 0)
    )
    updatedLoan.totalAmortizado = totalAmortizado
    updatedLoan.saldoDevedorAtual = roundMoney(
      Math.max(0, updatedLoan.valorAprovado - totalAmortizado)
    )

    // Se quitou todas as parcelas válidas
    const todasPagas =
      parcelasValidas.length > 0 &&
      parcelasPagas.length === parcelasValidas.length
    if (
      (todasPagas || (updatedLoan.saldoDevedorAtual <= 0.05 && parcelasPagas.length >= updatedLoan.quantidadeParcelas)) &&
      updatedLoan.status === 'ativo'
    ) {
      updatedLoan.totalAmortizado = roundMoney(updatedLoan.valorAprovado)
      updatedLoan.saldoDevedorAtual = 0
      updatedLoan.status = 'quitado'
      updatedLoan.quitadoEm = nowIso
    }
  }

  // 1. Tenta salvar na tabela dedicada
  let dedicatedSaved = false
  try {
    const row = {
      id: updatedLoan.id,
      codigo_operacao: updatedLoan.codigoOperacao,
      colaborador_id: updatedLoan.colaboradorId,
      colaborador_nome: updatedLoan.colaboradorNome,
      colaborador_cpf: updatedLoan.colaboradorCpf || '',
      colaborador_email: updatedLoan.colaboradorEmail || null,
      colaborador_cargo: updatedLoan.colaboradorCargo || null,
      colaborador_matricula: updatedLoan.colaboradorMatricula || null,
      colaborador_salario_base: updatedLoan.colaboradorSalarioBase ? Number(updatedLoan.colaboradorSalarioBase) : null,
      valor_solicitado: Number(updatedLoan.valorSolicitado || 0),
      valor_aprovado: Number(updatedLoan.valorAprovado || 0),
      quantidade_parcelas: Number(updatedLoan.quantidadeParcelas || 1),
      taxa_mensal: Number(updatedLoan.taxaMensal || 0),
      metodo_calculo: updatedLoan.metodoCalculo,
      total_juros: Number(updatedLoan.totalJuros || 0),
      total_a_pagar: Number(updatedLoan.totalAPagar || 0),
      saldo_devedor_atual: Number(updatedLoan.saldoDevedorAtual || 0),
      total_amortizado: Number(updatedLoan.totalAmortizado || 0),
      status: updatedLoan.status,
      motivo_recusa: updatedLoan.motivoRecusa || null,
      justificativa_solicitacao: updatedLoan.justificativaSolicitacao || null,
      finalidade: updatedLoan.finalidade || null,
      contraproposta: updatedLoan.contraproposta || null,
      dados_bancarios: updatedLoan.dadosBancarios || null,
      comprovante_liberacao_url: updatedLoan.comprovanteLiberacaoUrl || null,
      liberado_por_id: updatedLoan.liberadoPorId || null,
      liberado_por_nome: updatedLoan.liberadoPorNome || null,
      data_liberacao: updatedLoan.dataLiberacao || null,
      contrato_conteudo_html: updatedLoan.contratoConteudoHtml || null,
      contrato_hash_sha256: updatedLoan.contratoHashSha256 || null,
      codigo_verificacao_assinatura: updatedLoan.codigoVerificacaoAssinatura || null,
      assinado_em: updatedLoan.assinadoEm || null,
      assinante_ip: updatedLoan.assinanteIp || null,
      assinante_user_agent: updatedLoan.assinanteUserAgent || null,
      assinante_documento: updatedLoan.assinanteDocumento || null,
      quitado_em: updatedLoan.quitadoEm || null,
      cancelado_em: updatedLoan.canceladoEm || null,
      cancelado_por_id: updatedLoan.canceladoPorId || null,
      cancelado_por_nome: updatedLoan.canceladoPorNome || null,
      motivo_cancelamento: updatedLoan.motivoCancelamento || null,
      criado_por_tipo: updatedLoan.criadoPorTipo,
      criado_por_id: updatedLoan.criadoPorId || null,
      criado_por_nome: updatedLoan.criadoPorNome || null,
      memoria_calculo: updatedLoan.memoriaCalculo || null,
      dados: {
        ...((updatedLoan as any).dados || {}),
        colaboradorUnidade: updatedLoan.colaboradorUnidade,
        colaboradorTelefone: updatedLoan.colaboradorTelefone,
        termoAutorizacaoDesconto: updatedLoan.termoAutorizacaoDesconto,
        primeiraParcelaCompetencia: updatedLoan.primeiraParcelaCompetencia || updatedLoan.parcelas?.[0]?.competencia,
        primeiraParcelaVencimento: updatedLoan.primeiraParcelaVencimento || updatedLoan.parcelas?.[0]?.dataVencimento,
        assinanteNome: updatedLoan.assinanteNome,
        aprovadoDiretoPorNome: updatedLoan.aprovadoDiretoPorNome,
        aprovadoDiretoPorId: updatedLoan.aprovadoDiretoPorId,
        comprovanteLiberacaoUrl: updatedLoan.comprovanteLiberacaoUrl
      },
      created_at: updatedLoan.createdAt || nowIso,
      updated_at: nowIso
    }

    const { error: empError } = await sb.from('credimpacto_emprestimos').upsert(row)
    if (!empError) {
      dedicatedSaved = true

      // Salva parcelas na tabela dedicada e remove parcelas antigas órfãs (ex: renegociação/recálculo)
      if (updatedLoan.parcelas && updatedLoan.parcelas.length > 0) {
        const parcRows = updatedLoan.parcelas.map((p) => ({
          id: p.id,
          emprestimo_id: updatedLoan.id,
          numero: p.numero,
          competencia: p.competencia,
          data_vencimento: p.dataVencimento,
          valor_amortizacao: Number(p.valorAmortizacao || 0),
          valor_juros: Number(p.valorJuros || 0),
          valor_total: Number(p.valorTotal || 0),
          saldo_devedor_apos: Number(p.saldoDevedorApos || 0),
          status: p.status || 'prevista',
          data_pagamento: p.dataPagamento || null,
          valor_pago: p.valorPago ? Number(p.valorPago) : null,
          metodo_pagamento: p.metodoPagamento || null,
          lote_folha_id: p.loteFolhaId || null,
          comprovante_url: p.comprovanteUrl || null,
          observacao: p.observacao || null,
          responsavel_baixa_id: p.responsavelBaixaId || null,
          responsavel_baixa_nome: p.responsavelBaixaNome || null,
          baixado_em: p.baixadoEm || null,
          created_at: (p as any).createdAt || updatedLoan.createdAt || nowIso,
          updated_at: nowIso
        }))

        const activeParcelaIds = parcRows.map((r) => r.id).filter(Boolean)
        const { data: existingParcelas } = await sb
          .from('credimpacto_parcelas')
          .select('id')
          .eq('emprestimo_id', updatedLoan.id)
        const orphanIds = (existingParcelas || [])
          .map((r: any) => String(r.id))
          .filter((id: string) => !activeParcelaIds.includes(id))
        if (orphanIds.length > 0) {
          await sb.from('credimpacto_parcelas').delete().in('id', orphanIds)
        }

        await sb.from('credimpacto_parcelas').upsert(parcRows)
      }
    } else {
      console.error('[dbSaveEmprestimo dedicated error]', empError)
    }
  } catch (err: any) {
    console.error('[dbSaveEmprestimo dedicated catch]', err)
  }

  // 2. Sempre persiste também no fallback resiliente
  try {
    await sb.from('relatorios_records').upsert({
      id: `credimpacto:emp:${updatedLoan.id}`,
      dados: updatedLoan,
      created_at: updatedLoan.createdAt || nowIso
    })
  } catch (err) {
    console.error('[dbSaveEmprestimo fallback]', err)
  }

  // 3. Registra auditoria
  await dbRegistrarAuditLog({
    id: crypto.randomUUID(),
    entidadeTipo: 'emprestimo',
    entidadeId: updatedLoan.id,
    acao: acaoAudit,
    autorId: autor.id,
    autorNome: autor.nome,
    autorPerfil: autor.perfil,
    dadosAnteriores: previous,
    dadosNovos: updatedLoan,
    justificativa: justificativa || `Operação ${acaoAudit} do empréstimo ${updatedLoan.codigoOperacao}`,
    createdAt: nowIso
  })

  // 4. Emite broadcast Realtime sanitizado (sem valores financeiros/parcelas em texto aberto no canal compartilhado)
  await broadcastCredImpactoRealtimeEvent({
    type: 'EMPRESTIMO_UPSERT',
    acao: acaoAudit,
    emprestimoId: updatedLoan.id,
    codigoOperacao: updatedLoan.codigoOperacao,
    colaboradorId: updatedLoan.colaboradorId,
    colaboradorEmail: '',
    colaboradorNome: '',
    colaboradorCpf: '',
    status: updatedLoan.status,
    autorId: autor.id,
    autorNome: autor.nome
  })

  return updatedLoan
}

export async function dbDeleteEmprestimo(
  id: string,
  autor: { id: string; nome: string; perfil?: string },
  justificativa: string = 'Exclusão de empréstimo solicitada pelo gestor'
): Promise<boolean> {
  const sb = getAdminClient()
  const previous = await dbGetEmprestimoById(id)
  if (!previous) return false

  // 1. Tenta deletar da tabela dedicada
  try {
    await sb.from('credimpacto_solicitacoes_quitacao').delete().eq('emprestimo_id', id)
    await sb.from('credimpacto_rescisao_simulacoes').delete().eq('emprestimo_id', id)
    await sb.from('credimpacto_parcelas').delete().eq('emprestimo_id', id)
    await sb.from('credimpacto_emprestimos').delete().eq('id', id)
  } catch (err) {}

  // 2. Deleta do fallback relatorios_records
  try {
    await sb.from('relatorios_records').delete().eq('id', `credimpacto:emp:${id}`)
  } catch (err) {}

  // 3. Registra auditoria
  try {
    await dbRegistrarAuditLog({
      id: crypto.randomUUID(),
      entidadeTipo: 'emprestimo',
      entidadeId: id,
      acao: 'EXCLUSAO',
      autorId: autor.id,
      autorNome: autor.nome,
      autorPerfil: autor.perfil,
      dadosAnteriores: previous,
      justificativa: `${justificativa} (Operação: ${previous.codigoOperacao} - ${previous.colaboradorNome})`,
      createdAt: new Date().toISOString()
    })
  } catch (err) {}

  // 4. Emite broadcast Realtime de exclusão
  await broadcastCredImpactoRealtimeEvent({
    type: 'EMPRESTIMO_DELETE',
    acao: 'EXCLUSAO',
    emprestimoId: id,
    codigoOperacao: previous.codigoOperacao,
    colaboradorId: previous.colaboradorId,
    colaboradorEmail: previous.colaboradorEmail,
    colaboradorNome: previous.colaboradorNome,
    colaboradorCpf: previous.colaboradorCpf,
    autorId: autor.id,
    autorNome: autor.nome
  })

  return true
}

// ─────────────────────────────────────────────────────────────────────────────
// 3. CONCILIAÇÃO MENSAL DE FOLHA DE PAGAMENTO
// ─────────────────────────────────────────────────────────────────────────────

export async function dbGetParcelasFolha(competencia?: string): Promise<
  Array<
    CredImpactoParcela & {
      colaboradorNome: string
      colaboradorCpf: string
      colaboradorMatricula?: string
      codigoOperacao: string
    }
  >
> {
  const emprestimos = await dbGetEmprestimos({ omitHeavyBlobs: true, competencia })
  const result: Array<
    CredImpactoParcela & {
      colaboradorNome: string
      colaboradorCpf: string
      colaboradorMatricula?: string
      codigoOperacao: string
    }
  > = []

  for (const emp of emprestimos) {
    // Considera empréstimos que estejam ativos ou quitados (para histórico de competência)
    if (['ativo', 'quitado'].includes(emp.status)) {
      for (const p of emp.parcelas || []) {
        if (!competencia || p.competencia === competencia) {
          result.push({
            ...p,
            colaboradorNome: emp.colaboradorNome,
            colaboradorCpf: emp.colaboradorCpf,
            colaboradorMatricula: emp.colaboradorMatricula,
            codigoOperacao: emp.codigoOperacao
          })
        }
      }
    }
  }

  return result.sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento))
}

export interface DadosBaixaParcelaInput {
  valorPago?: number
  modoValor?: 'integral' | 'sem_juros' | 'personalizado'
  metodoPagamento: CredImpactoParcela['metodoPagamento']
  dataPagamento?: string
  comprovanteUrl?: string
  observacao?: string
  loteFolhaId?: string
}

export async function dbConciliarParcelasLote(
  parcelaIds: string[],
  dadosBaixa: DadosBaixaParcelaInput,
  autor: { id: string; nome: string; perfil?: string }
): Promise<{
  success: boolean
  emprestimosAtualizados: CredImpactoEmprestimo[]
  parcelasBaixadas: Array<{ emprestimo: CredImpactoEmprestimo; parcela: CredImpactoParcela }>
  erros: Array<{ parcelaId: string; erro: string }>
}> {
  const uniqueIds = Array.from(
    new Set((parcelaIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  )

  if (uniqueIds.length === 0) {
    throw new Error('Nenhuma parcela selecionada para baixa.')
  }

  const emprestimos = await dbGetEmprestimos()
  const nowIso = new Date().toISOString()
  const todayDate = nowIso.split('T')[0]

  const matchedTargets: Array<{ loan: CredImpactoEmprestimo; parcela: CredImpactoParcela }> = []
  const erros: Array<{ parcelaId: string; erro: string }> = []

  for (const pid of uniqueIds) {
    let foundLoan: CredImpactoEmprestimo | null = null
    let foundParcela: CredImpactoParcela | null = null

    for (const emp of emprestimos) {
      const found = (emp.parcelas || []).find(
        (p) =>
          p.id === pid ||
          `${emp.id}_parc_${p.numero}` === pid ||
          `${emp.id}:${p.numero}` === pid
      )
      if (found) {
        foundLoan = emp
        foundParcela = found
        break
      }
    }

    if (!foundLoan || !foundParcela) {
      if (uniqueIds.length === 1) {
        throw new Error('Parcela não encontrada.')
      }
      erros.push({ parcelaId: pid, erro: 'Parcela não encontrada.' })
      continue
    }

    if (foundParcela.status === 'descontada' || foundParcela.status === 'paga_avulso') {
      if (uniqueIds.length === 1) {
        throw new Error('Esta parcela já foi baixada anteriormente.')
      }
      erros.push({ parcelaId: pid, erro: 'Esta parcela já foi baixada anteriormente.' })
      continue
    }

    matchedTargets.push({ loan: foundLoan, parcela: foundParcela })
  }

  if (matchedTargets.length === 0) {
    throw new Error(
      erros[0]?.erro || 'Nenhuma parcela válida ou pendente encontrada para realizar a baixa.'
    )
  }

  // Soma total nominal das parcelas selecionadas (para rateio quando modoValor === 'personalizado' em lote)
  const somaNominalTotal = matchedTargets.reduce((acc, t) => acc + (t.parcela.valorTotal || 0), 0)
  const loansToSaveMap = new Map<string, { loan: CredImpactoEmprestimo; parcelas: CredImpactoParcela[] }>()

  let acumuladoRateio = 0
  matchedTargets.forEach(({ loan, parcela }, idx) => {
    let valorEfetivo = parcela.valorTotal
    if (dadosBaixa.modoValor === 'sem_juros') {
      valorEfetivo = roundMoney(parcela.valorAmortizacao)
    } else if (
      dadosBaixa.modoValor === 'personalizado' &&
      dadosBaixa.valorPago !== undefined &&
      dadosBaixa.valorPago > 0
    ) {
      if (matchedTargets.length === 1) {
        valorEfetivo = roundMoney(dadosBaixa.valorPago)
      } else if (idx === matchedTargets.length - 1) {
        valorEfetivo = roundMoney(Math.max(0.01, dadosBaixa.valorPago - acumuladoRateio))
      } else {
        const peso = somaNominalTotal > 0 ? (parcela.valorTotal || 0) / somaNominalTotal : 1 / matchedTargets.length
        valorEfetivo = roundMoney(dadosBaixa.valorPago * peso)
        acumuladoRateio = roundMoney(acumuladoRateio + valorEfetivo)
      }
    } else if (
      matchedTargets.length === 1 &&
      dadosBaixa.valorPago !== undefined &&
      dadosBaixa.valorPago > 0
    ) {
      valorEfetivo = roundMoney(dadosBaixa.valorPago)
    } else {
      valorEfetivo = roundMoney(parcela.valorTotal)
    }

    parcela.status =
      dadosBaixa.metodoPagamento === 'folha_pagamento' ? 'descontada' : 'paga_avulso'
    parcela.valorPago = roundMoney(valorEfetivo)
    parcela.dataPagamento = dadosBaixa.dataPagamento || todayDate
    parcela.metodoPagamento = dadosBaixa.metodoPagamento
    if (dadosBaixa.comprovanteUrl !== undefined && dadosBaixa.comprovanteUrl !== '') {
      parcela.comprovanteUrl = dadosBaixa.comprovanteUrl
    }
    if (dadosBaixa.observacao !== undefined && dadosBaixa.observacao !== '') {
      parcela.observacao = dadosBaixa.observacao
    } else if (dadosBaixa.modoValor === 'sem_juros' && !parcela.observacao) {
      parcela.observacao = 'Baixa com isenção/dispensa de juros'
    }
    if (dadosBaixa.loteFolhaId !== undefined) {
      parcela.loteFolhaId = dadosBaixa.loteFolhaId
    }
    parcela.responsavelBaixaId = autor.id
    parcela.responsavelBaixaNome = autor.nome
    parcela.baixadoEm = nowIso

    const group = loansToSaveMap.get(loan.id) || { loan, parcelas: [] }
    group.parcelas.push(parcela)
    loansToSaveMap.set(loan.id, group)
  })

  const emprestimosAtualizados: CredImpactoEmprestimo[] = []
  const parcelasBaixadas: Array<{ emprestimo: CredImpactoEmprestimo; parcela: CredImpactoParcela }> = []

  for (const { loan, parcelas } of loansToSaveMap.values()) {
    const nums = parcelas.map((p) => `#${p.numero}`).join(', ')
    const descAudit =
      parcelas.length === 1
        ? `Baixa da parcela ${parcelas[0].numero}/${loan.quantidadeParcelas} via ${dadosBaixa.metodoPagamento}`
        : `Baixa em lote de ${parcelas.length} parcelas (${nums} de ${loan.quantidadeParcelas}) via ${dadosBaixa.metodoPagamento}`

    const updatedLoan = await dbSaveEmprestimo(loan, autor, 'CONCILIACAO_FOLHA', descAudit)
    emprestimosAtualizados.push(updatedLoan)
    for (const p of parcelas) {
      parcelasBaixadas.push({ emprestimo: updatedLoan, parcela: p })
    }
  }

  return {
    success: true,
    emprestimosAtualizados,
    parcelasBaixadas,
    erros
  }
}

export async function dbConciliarParcela(
  parcelaId: string,
  dadosBaixa: DadosBaixaParcelaInput,
  autor: { id: string; nome: string; perfil?: string }
): Promise<{ success: boolean; emprestimo: CredImpactoEmprestimo; parcela: CredImpactoParcela }> {
  const res = await dbConciliarParcelasLote([parcelaId], dadosBaixa, autor)
  const item = res.parcelasBaixadas[0]
  if (!item) {
    throw new Error(res.erros[0]?.erro || 'Não foi possível conciliar a parcela.')
  }
  return { success: true, emprestimo: item.emprestimo, parcela: item.parcela }
}

export async function dbEstornarParcelasLote(
  parcelaIds: string[],
  justificativa: string,
  autor: { id: string; nome: string; perfil?: string }
): Promise<{
  success: boolean
  emprestimosAtualizados: CredImpactoEmprestimo[]
  parcelasEstornadas: Array<{ emprestimo: CredImpactoEmprestimo; parcela: CredImpactoParcela }>
  erros: Array<{ parcelaId: string; erro: string }>
}> {
  if (!justificativa || justificativa.trim().length < 5) {
    throw new Error('Justificativa obrigatória para estorno de baixa (mínimo 5 caracteres).')
  }

  const uniqueIds = Array.from(
    new Set((parcelaIds || []).map((id) => String(id || '').trim()).filter(Boolean))
  )

  if (uniqueIds.length === 0) {
    throw new Error('Nenhuma parcela selecionada para estorno.')
  }

  const emprestimos = await dbGetEmprestimos()
  const loansToSaveMap = new Map<string, { loan: CredImpactoEmprestimo; parcelas: CredImpactoParcela[] }>()
  const erros: Array<{ parcelaId: string; erro: string }> = []

  for (const pid of uniqueIds) {
    let foundLoan: CredImpactoEmprestimo | null = null
    let foundParcela: CredImpactoParcela | null = null

    for (const emp of emprestimos) {
      const found = (emp.parcelas || []).find(
        (p) =>
          p.id === pid ||
          `${emp.id}_parc_${p.numero}` === pid ||
          `${emp.id}:${p.numero}` === pid
      )
      if (found) {
        foundLoan = emp
        foundParcela = found
        break
      }
    }

    if (!foundLoan || !foundParcela) {
      if (uniqueIds.length === 1) {
        throw new Error('Parcela não encontrada.')
      }
      erros.push({ parcelaId: pid, erro: 'Parcela não encontrada.' })
      continue
    }

    if (foundParcela.status !== 'descontada' && foundParcela.status !== 'paga_avulso') {
      if (uniqueIds.length === 1) {
        throw new Error('Apenas parcelas já quitadas ou descontadas podem ser estornadas.')
      }
      erros.push({ parcelaId: pid, erro: 'Parcela não está baixada.' })
      continue
    }

    foundParcela.status = 'prevista'
    foundParcela.valorPago = undefined
    foundParcela.dataPagamento = undefined
    foundParcela.metodoPagamento = undefined
    foundParcela.comprovanteUrl = undefined
    foundParcela.responsavelBaixaId = undefined
    foundParcela.responsavelBaixaNome = undefined
    foundParcela.baixadoEm = undefined
    foundParcela.observacao = `Estornado em ${new Date().toLocaleDateString('pt-BR')}: ${justificativa.trim()}`

    if (foundLoan.status === 'quitado') {
      foundLoan.status = 'ativo'
      foundLoan.quitadoEm = undefined
    }

    const group = loansToSaveMap.get(foundLoan.id) || { loan: foundLoan, parcelas: [] }
    group.parcelas.push(foundParcela)
    loansToSaveMap.set(foundLoan.id, group)
  }

  if (loansToSaveMap.size === 0) {
    throw new Error(
      erros[0]?.erro || 'Nenhuma parcela baixada válida encontrada para estorno.'
    )
  }

  const emprestimosAtualizados: CredImpactoEmprestimo[] = []
  const parcelasEstornadas: Array<{ emprestimo: CredImpactoEmprestimo; parcela: CredImpactoParcela }> = []

  for (const { loan, parcelas } of loansToSaveMap.values()) {
    const nums = parcelas.map((p) => `#${p.numero}`).join(', ')
    const descAudit =
      parcelas.length === 1
        ? `Estorno da parcela ${parcelas[0].numero}: ${justificativa.trim()}`
        : `Estorno em lote de ${parcelas.length} parcelas (${nums}): ${justificativa.trim()}`

    const updatedLoan = await dbSaveEmprestimo(loan, autor, 'ESTORNO_BAIXA', descAudit)
    emprestimosAtualizados.push(updatedLoan)
    for (const p of parcelas) {
      parcelasEstornadas.push({ emprestimo: updatedLoan, parcela: p })
    }
  }

  return {
    success: true,
    emprestimosAtualizados,
    parcelasEstornadas,
    erros
  }
}

export async function dbEstornarParcela(
  parcelaId: string,
  justificativa: string,
  autor: { id: string; nome: string; perfil?: string }
): Promise<{ success: boolean; emprestimo: CredImpactoEmprestimo; parcela: CredImpactoParcela }> {
  const res = await dbEstornarParcelasLote([parcelaId], justificativa, autor)
  const item = res.parcelasEstornadas[0]
  if (!item) {
    throw new Error(res.erros[0]?.erro || 'Não foi possível estornar a parcela.')
  }
  return { success: true, emprestimo: item.emprestimo, parcela: item.parcela }
}

// ─────────────────────────────────────────────────────────────────────────────
// 4. QUITAÇÃO ANTECIPADA
// ─────────────────────────────────────────────────────────────────────────────

export async function dbProcessarQuitacaoAntecipada(
  emprestimoId: string,
  dadosQuitacao: {
    valorPago: number
    metodoPagamento: CredImpactoParcela['metodoPagamento']
    comprovanteUrl?: string
    observacao?: string
  },
  autor: { id: string; nome: string; perfil?: string }
): Promise<CredImpactoEmprestimo> {
  const loan = await dbGetEmprestimoById(emprestimoId)
  if (!loan) throw new Error('Empréstimo não encontrado.')
  if (loan.status !== 'ativo') throw new Error('Apenas empréstimos ativos podem ser quitados.')

  const nowIso = new Date().toISOString()
  const todayDate = nowIso.split('T')[0]

  // Cancela parcelas futuras ainda não pagas e zera saldo devedor
  loan.parcelas = (loan.parcelas || []).map((p) => {
    if (p.status === 'prevista' || p.status === 'exportada_folha' || p.status === 'atrasada') {
      return {
        ...p,
        status: 'cancelada',
        observacao: `Dispensada por Quitação Antecipada em ${todayDate}.`
      }
    }
    return p
  })

  loan.status = 'quitado'
  loan.quitadoEm = nowIso
  loan.totalAmortizado = loan.valorAprovado
  loan.saldoDevedorAtual = 0

  return await dbSaveEmprestimo(
    loan,
    autor,
    'QUITACAO_ANTECIPADA',
    `Quitação antecipada liquidada no valor de R$ ${dadosQuitacao.valorPago.toFixed(2)}`
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 5. AUDITORIA IMUTÁVEL
// ─────────────────────────────────────────────────────────────────────────────

export async function dbRegistrarAuditLog(log: CredImpactoAuditLog): Promise<void> {
  const sb = getAdminClient()

  // 1. Tenta tabela dedicada
  try {
    const row = {
      id: log.id || crypto.randomUUID(),
      entidade_tipo: log.entidadeTipo,
      entidade_id: log.entidadeId,
      acao: log.acao,
      autor_id: log.autorId,
      autor_nome: log.autorNome,
      autor_perfil: log.autorPerfil || null,
      dados_anteriores: log.dadosAnteriores || null,
      dados_novos: log.dadosNovos || null,
      justificativa: log.justificativa || null,
      ip_address: log.ipAddress || null,
      user_agent: log.userAgent || null,
      created_at: log.createdAt || new Date().toISOString()
    }

    const { error } = await sb.from('credimpacto_audit_logs').insert(row)
    if (!error) return
  } catch (err) {}

  // 2. Fallback resiliente
  try {
    await sb.from('relatorios_records').insert({
      id: `credimpacto:audit:${log.id || crypto.randomUUID()}`,
      dados: log,
      created_at: log.createdAt || new Date().toISOString()
    })
  } catch (err) {
    console.warn('[dbRegistrarAuditLog fallback error]', err)
  }
}

export async function dbGetAuditLogs(entidadeId?: string): Promise<CredImpactoAuditLog[]> {
  const sb = getAdminClient()

  // 1. Tenta tabela dedicada
  try {
    let query = sb
      .from('credimpacto_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100)

    if (entidadeId) {
      query = query.eq('entidade_id', entidadeId)
    }

    const { data, error } = await query
    if (!error && Array.isArray(data)) {
      return data.map((r) => ({
        id: r.id,
        entidadeTipo: r.entidade_tipo,
        entidadeId: r.entidade_id,
        acao: r.acao,
        autorId: r.autor_id,
        autorNome: r.autor_nome,
        autorPerfil: r.autor_perfil,
        dadosAnteriores: r.dados_anteriores,
        dadosNovos: r.dados_novos,
        justificativa: r.justificativa,
        ipAddress: r.ip_address,
        userAgent: r.user_agent,
        createdAt: r.created_at
      }))
    }
  } catch (err) {}

  // 2. Fallback
  try {
    const { data } = await sb
      .from('relatorios_records')
      .select('*')
      .like('id', 'credimpacto:audit:%')
      .order('created_at', { ascending: false })
      .limit(100)

    let list = (data || []).map((r: any) => ({
      ...r.dados,
      id: r.id.replace('credimpacto:audit:', ''),
      createdAt: r.created_at
    }))

    if (entidadeId) {
      list = list.filter((l: any) => l.entidadeId === entidadeId)
    }

    return list
  } catch (e) {
    return []
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPER DE MAPEAMENTO
// ─────────────────────────────────────────────────────────────────────────────

function mapDbRowToEmprestimo(e: any, parcelas: CredImpactoParcela[]): CredImpactoEmprestimo {
  return {
    id: e.id,
    codigoOperacao: e.codigo_operacao || e.codigoOperacao,
    colaboradorId: e.colaborador_id || e.colaboradorId,
    colaboradorNome: e.colaborador_nome || e.colaboradorNome,
    colaboradorCpf: e.colaborador_cpf || e.colaboradorCpf,
    colaboradorEmail: e.colaborador_email || e.colaboradorEmail,
    colaboradorCargo: e.colaborador_cargo || e.colaboradorCargo,
    colaboradorMatricula: e.colaborador_matricula || e.colaboradorMatricula,
    colaboradorSalarioBase: e.colaborador_salario_base ? Number(e.colaborador_salario_base) : (e.colaboradorSalarioBase ? Number(e.colaboradorSalarioBase) : undefined),
    colaboradorUnidade: e.dados?.colaboradorUnidade || e.colaborador_unidade || e.colaboradorUnidade || '',
    colaboradorTelefone: e.dados?.colaboradorTelefone || e.colaborador_telefone || e.colaboradorTelefone || '',
    valorSolicitado: Number(e.valor_solicitado ?? e.valorSolicitado ?? 0),
    valorAprovado: Number(e.valor_aprovado ?? e.valorAprovado ?? 0),
    quantidadeParcelas: Number(e.quantidade_parcelas ?? e.quantidadeParcelas ?? 1),
    taxaMensal: Number(e.taxa_mensal ?? e.taxaMensal ?? 0),
    metodoCalculo: e.metodo_calculo || e.metodoCalculo,
    primeiraParcelaCompetencia: e.dados?.primeiraParcelaCompetencia || e.primeira_parcela_competencia || e.primeiraParcelaCompetencia || parcelas[0]?.competencia,
    primeiraParcelaVencimento: e.dados?.primeiraParcelaVencimento || e.primeira_parcela_vencimento || e.primeiraParcelaVencimento || parcelas[0]?.dataVencimento,
    totalJuros: Number(e.total_juros ?? e.totalJuros ?? 0),
    totalAPagar: Number(e.total_a_pagar ?? e.totalAPagar ?? 0),
    saldoDevedorAtual: Number(e.saldo_devedor_atual ?? e.saldoDevedorAtual ?? 0),
    totalAmortizado: Number(e.total_amortizado ?? e.totalAmortizado ?? 0),
    status: e.status,
    motivoRecusa: e.motivo_recusa || e.motivoRecusa,
    justificativaSolicitacao: e.justificativa_solicitacao || e.justificativaSolicitacao,
    finalidade: e.finalidade,
    contraproposta: e.contraproposta,
    dadosBancarios: e.dados_bancarios || e.dadosBancarios,
    comprovanteLiberacaoUrl: e.comprovante_liberacao_url || e.comprovanteLiberacaoUrl || e.dados?.comprovanteLiberacaoUrl,
    liberadoPorId: e.liberado_por_id || e.liberadoPorId,
    liberadoPorNome: e.liberado_por_nome || e.liberadoPorNome,
    dataLiberacao: e.data_liberacao || e.dataLiberacao,
    contratoConteudoHtml: e.contrato_conteudo_html || e.contratoConteudoHtml,
    contratoHashSha256: e.contrato_hash_sha256 || e.contratoHashSha256,
    codigoVerificacaoAssinatura: e.codigo_verificacao_assinatura || e.codigoVerificacaoAssinatura,
    termoAutorizacaoDesconto: e.dados?.termoAutorizacaoDesconto || e.termo_autorizacao_desconto || e.termoAutorizacaoDesconto,
    assinadoEm: e.assinado_em || e.assinadoEm,
    assinanteIp: e.assinante_ip || e.assinanteIp,
    assinanteUserAgent: e.assinante_user_agent || e.assinanteUserAgent,
    assinanteDocumento: e.assinante_documento || e.assinanteDocumento,
    assinanteNome: e.dados?.assinanteNome || e.assinante_nome || e.assinanteNome,
    aprovadoDiretoPorNome: e.dados?.aprovadoDiretoPorNome || e.aprovado_direto_por_nome || e.aprovadoDiretoPorNome,
    aprovadoDiretoPorId: e.dados?.aprovadoDiretoPorId || e.aprovado_direto_por_id || e.aprovadoDiretoPorId,
    quitadoEm: e.quitado_em || e.quitadoEm,
    canceladoEm: e.cancelado_em || e.canceladoEm,
    canceladoPorId: e.cancelado_por_id || e.canceladoPorId,
    canceladoPorNome: e.cancelado_por_nome || e.canceladoPorNome,
    motivoCancelamento: e.motivo_cancelamento || e.motivoCancelamento,
    criadoPorTipo: e.criado_por_tipo || e.criadoPorTipo || 'colaborador',
    criadoPorId: e.criado_por_id || e.criadoPorId,
    criadoPorNome: e.criado_por_nome || e.criadoPorNome,
    memoriaCalculo: e.memoria_calculo || e.memoriaCalculo,
    parcelas: (parcelas.length > 0 ? parcelas : e.parcelas || []).map((p: any, idx: number) => ({
      ...p,
      id: p.id || `${e.id}_parc_${p.numero ?? idx + 1}`,
      emprestimoId: p.emprestimoId || p.emprestimo_id || e.id
    })),
    createdAt: e.created_at || e.createdAt,
    updatedAt: e.updated_at || e.updatedAt
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 7. CENTRAL DE NOTIFICAÇÕES PUSH CREDIMPACTO (HISTÓRICO & LEITURA)
// ─────────────────────────────────────────────────────────────────────────────

const NOTIFICACOES_KEY = 'credimpacto_push_notifications_v1'
const MAX_STORED_NOTIFICACOES = 200

export async function dbListarNotificacoesPush(): Promise<CredImpactoNotificationItem[]> {
  const sb = getAdminClient()

  try {
    const { data } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', NOTIFICACOES_KEY)
      .maybeSingle()

    if (data && Array.isArray(data.valor)) {
      return data.valor as CredImpactoNotificationItem[]
    }
  } catch (err) {
    console.warn('[dbListarNotificacoesPush]', err)
  }

  return []
}

export async function dbRegistrarNotificacaoPush(
  item: CredImpactoNotificationItem
): Promise<void> {
  const sb = getAdminClient()

  try {
    const current = await dbListarNotificacoesPush()
    const updated = [item, ...current.filter((n) => n.id !== item.id)].slice(0, MAX_STORED_NOTIFICACOES)

    await sb.from('configuracoes').upsert({
      chave: NOTIFICACOES_KEY,
      valor: updated,
      updated_at: new Date().toISOString()
    })
  } catch (err) {
    console.warn('[dbRegistrarNotificacaoPush]', err)
  }
}

export async function dbMarcarNotificacoesLidas(
  userIdentifiers: string[],
  notificationIds?: string[]
): Promise<number> {
  const sb = getAdminClient()
  const cleanUserIds = userIdentifiers.map((id) => String(id || '').trim()).filter(Boolean)
  if (cleanUserIds.length === 0) return 0

  try {
    const current = await dbListarNotificacoesPush()
    let modifiedCount = 0

    const updated = current.map((n) => {
      if (notificationIds && notificationIds.length > 0 && !notificationIds.includes(n.id)) {
        return n
      }
      const existingReads = Array.isArray(n.readByUserIds) ? n.readByUserIds : []
      const hasAll = cleanUserIds.every((uid) => existingReads.includes(uid))
      if (hasAll) return n
      modifiedCount++
      return {
        ...n,
        readByUserIds: Array.from(new Set([...existingReads, ...cleanUserIds]))
      }
    })

    if (modifiedCount > 0) {
      await sb.from('configuracoes').upsert({
        chave: NOTIFICACOES_KEY,
        valor: updated,
        updated_at: new Date().toISOString()
      })
    }

    return modifiedCount
  } catch (err) {
    console.warn('[dbMarcarNotificacoesLidas]', err)
    return 0
  }
}


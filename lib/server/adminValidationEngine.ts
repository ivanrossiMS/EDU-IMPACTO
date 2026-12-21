import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { listarContratos } from '@/lib/server/matriculaDigitalRepository'
import {
  calculateAuditTrailHash,
  getPublicValidationUrl,
  maskCpf,
} from '@/lib/contracts/cryptoSignature'
import {
  crossCheckReceiptBaixa,
  verifyReceiptHashIntegrity,
  maskReceiptDocument,
} from '@/lib/server/reciboValidation'
import {
  buildCobrancaReceiptPath,
  signCobrancaReceiptToken,
  verifyCobrancaReceiptToken,
} from '@/lib/server/receiptToken'
import { isCobrancaPaidStatus, resolveCobrancaPaymentTimestamp } from '@/lib/cobrancasUtils'
import { dbGetEmprestimos } from '@/lib/credimpacto/db'
import {
  loadAllGPForms,
  loadMultipleFormResponsesMap,
} from '@/lib/server/gpFormulariosStore'
import { resolveStudentAutorizadoSairSozinho } from '@/lib/portariaUtils'
import {
  calcDvMod10,
  calcDvMod11,
  calcDvNossoNumeroItau,
} from '@/lib/banking/dv'
import { fatorParaData } from '@/lib/banking/fatorVencimento'
import { formatarLinhaDigitavel, montarLinhaDigitavelItau } from '@/lib/banking/linhaDigitavel'
import type {
  BoletoValidationResult,
  ModuleHealthSummary,
  ValidationLogItem,
  ValidationModuleKey,
  ValidationOverviewStats,
  ValidationRecordItem,
  ValidationVerdict,
} from '@/lib/validation/types'

const BANCOS_MAP: Record<string, string> = {
  '341': 'Itaú Unibanco S.A.',
  '001': 'Banco do Brasil S.A.',
  '033': 'Banco Santander (Brasil) S.A.',
  '104': 'Caixa Econômica Federal',
  '237': 'Banco Bradesco S.A.',
  '756': 'Bancoob / Sicoob',
  '748': 'Sicredi',
  '077': 'Banco Inter S.A.',
  '260': 'Nu Pagamentos (Nubank)',
  '336': 'Banco C6 S.A.',
  '461': 'Asaas I.P. S.A.',
}

function safeIso(raw: unknown): string {
  if (!raw) return ''
  const str = String(raw).trim()
  if (!str) return ''
  const d = new Date(str)
  return isNaN(d.getTime()) ? str : d.toISOString()
}

function parseJsonField<T = any>(val: any, fallback: T): T {
  if (val === null || val === undefined) return fallback
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T
    } catch {
      return fallback
    }
  }
  return val as T
}

function maskDoc(raw?: string | null): string {
  if (!raw) return '—'
  const clean = String(raw).replace(/\D/g, '')
  if (clean.length === 11) return maskCpf(clean)
  if (clean.length === 14) return `**.***.${clean.slice(5, 8)}/${clean.slice(8, 12)}-**`
  return String(raw)
}

function normalizeSearchToken(s: string): string {
  return String(s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

/**
 * Busca todas as linhas de uma query paginando em lotes de `pageSize` para nunca truncar registros reais.
 */
async function fetchAllRows<T = any>(
  buildQuery: (from: number, to: number) => any,
  pageSize = 1000,
  maxRows = 10000
): Promise<T[]> {
  const out: T[] = []
  let from = 0
  while (from < maxRows) {
    const to = from + pageSize - 1
    const { data, error } = await buildQuery(from, to)
    if (error || !Array.isArray(data) || data.length === 0) break
    out.push(...(data as T[]))
    if (data.length < pageSize) break
    from += pageSize
  }
  return out
}

// ─── 1. Matrículas Digitais, Contratos & Negociações ─────────────────────────
async function loadContratosRecords(): Promise<ValidationRecordItem[]> {
  const items: ValidationRecordItem[] = []
  const supabase = getAdminClient()

  try {
    const { contratos } = await listarContratos()
    for (const c of contratos || []) {
      const isAssinado = c.status === 'assinado'
      const isCancelado = c.status === 'cancelado'
      const calcTrail = calculateAuditTrailHash(c.historico_eventos || [])
      const hasStoredTrail = Boolean(c.trilha_auditoria_hash)
      const trailMatches = !hasStoredTrail || c.trilha_auditoria_hash === calcTrail

      let verdict: ValidationVerdict = 'pendente'
      let verdictLabel = 'Aguardando Assinatura'
      let verdictDetalhes = 'Documento emitido e aguardando formalização eletrônica.'

      if (isCancelado) {
        verdict = 'cancelado'
        verdictLabel = 'Contrato Cancelado'
        verdictDetalhes = 'Documento cancelado administrativamente pela instituição.'
      } else if (!trailMatches) {
        verdict = 'adulterado'
        verdictLabel = 'Divergência na Trilha'
        verdictDetalhes = 'O hash calculado da trilha de auditoria diverge do registro armazenado.'
      } else if (isAssinado) {
        verdict = 'autentico'
        verdictLabel = 'Assinado & Selado'
        verdictDetalhes = c.documento_assinado_hash
          ? 'Documento concluído com certificado digital, triplo hash SHA-256 e trilha íntegra.'
          : 'Documento assinado eletronicamente com trilha de auditoria íntegra.'
      }

      const docsAnexos: any[] = Array.isArray(c.evidencias?.docs) ? c.evidencias.docs : []
      const hashesExtras: ValidationRecordItem['hashesExtras'] = []
      if (c.documento_original_hash) {
        hashesExtras.push({ label: 'Hash Original (Pré-Assinatura)', value: c.documento_original_hash, status: 'info' })
      }
      if (c.documento_assinado_hash) {
        hashesExtras.push({ label: 'Hash Selado Final (PDF)', value: c.documento_assinado_hash, status: 'ok' })
      }
      if (c.trilha_auditoria_hash || calcTrail) {
        hashesExtras.push({
          label: 'Hash da Trilha de Auditoria',
          value: c.trilha_auditoria_hash || calcTrail,
          status: trailMatches ? 'ok' : 'fail',
        })
      }
      if (c.token_assinatura) {
        hashesExtras.push({ label: 'Token do Portal de Assinatura', value: c.token_assinatura, status: 'info' })
      }
      for (const doc of docsAnexos) {
        if (doc?.hashSha256) {
          hashesExtras.push({
            label: `Anexo: ${doc.nome || doc.tipo || 'Documento'}`,
            value: String(doc.hashSha256),
            status: 'ok',
          })
        }
      }
      for (const ev of c.historico_eventos || []) {
        if (ev?.hash) {
          hashesExtras.push({
            label: `Evento ${ev.evento || 'Auditoria'}`,
            value: String(ev.hash),
            status: 'info',
          })
        }
      }

      const sigEv = c.evidencias?.signatarioEvidencias
      const portalPath = c.protocolo ? `/validar-assinatura/${encodeURIComponent(c.protocolo)}` : null

      items.push({
        id: `contratos:${c.id}`,
        modulo: 'contratos',
        moduloLabel: 'Matrícula Digital',
        subTipo: c.tipo_documento || 'contrato',
        protocolo: c.protocolo || c.id,
        titulo: c.titulo_documento || 'Contrato Digital',
        pessoaNome: c.aluno_nome || 'Aluno não informado',
        pessoaSecundaria: c.responsavel_nome || '',
        documentoMascarado: maskDoc(c.responsavel_cpf || c.aluno_cpf),
        valor: Number(c.valor_anuidade || 0) || null,
        dataEmissao: safeIso(c.evidencias?.assinaturaConcluidaEm || c.updated_at || c.created_at),
        statusOriginal: c.status,
        verdict,
        verdictLabel,
        verdictDetalhes,
        hashPrincipal: c.documento_assinado_hash || c.documento_original_hash || null,
        hashesExtras,
        integridadeCalculada: {
          verificado: true,
          integro: trailMatches,
          detalhe: trailMatches
            ? `Cadeia de custódia com ${(c.historico_eventos || []).length} evento(s) verificada.`
            : 'Divergência detectada no recálculo da cadeia de custódia.',
        },
        qrUrl: portalPath,
        publicPortalUrl: portalPath,
        ipAddress: sigEv?.ip || c.evidencias?.ipCriacao || null,
        metadados: {
          rawId: c.id,
          tokenAssinatura: c.token_assinatura,
          anoLetivo: c.ano_letivo,
          serieTurma: [c.aluno_serie, c.aluno_turma].filter(Boolean).join(' • '),
          responsavelEmail: c.responsavel_email,
          responsavelTelefone: c.responsavel_telefone,
          eventos: c.historico_eventos || [],
          docsAnexos,
          signatarioEvidencias: sigEv || null,
        },
      })
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando matriculas_digitais:', err)
  }

  // Contratos ZapSign & Negociações em configuracoes
  try {
    const { data: cfgRows } = await supabase
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['matriculas_contratos_list', 'matriculas_negociacoes_v1'])

    for (const cfg of cfgRows || []) {
      const arr = Array.isArray(cfg.valor) ? cfg.valor : []
      if (cfg.chave === 'matriculas_contratos_list') {
        for (const c of arr) {
          if (!c) continue
          const st = String(c.status || 'aguardando').toLowerCase()
          const verdict: ValidationVerdict =
            st === 'assinado'
              ? 'autentico'
              : st === 'cancelado' || st === 'recusado'
              ? 'cancelado'
              : 'pendente'

          items.push({
            id: `contratos_zapsign:${c.id}`,
            modulo: 'contratos',
            moduloLabel: 'Contrato ZapSign',
            subTipo: 'zapsign',
            protocolo: c.zapsign_doc_token || c.id,
            titulo: c.titulo || 'Contrato ZapSign',
            pessoaNome: c.aluno_nome || c.metadata?.signers?.[0]?.name || 'Contratante',
            pessoaSecundaria: c.responsavel_nome || c.metadata?.signers?.[0]?.email || '',
            documentoMascarado: maskDoc(c.responsavel_cpf || c.metadata?.signers?.[0]?.cpf),
            valor: null,
            dataEmissao: safeIso(c.signed_at || c.updated_at || c.created_at),
            statusOriginal: c.status || 'aguardando',
            verdict,
            verdictLabel:
              verdict === 'autentico' ? 'Assinado (ZapSign)' : verdict === 'cancelado' ? 'Cancelado/Recusado' : 'Aguardando Assinatura',
            verdictDetalhes: 'Registro sincronizado da integração ZapSign.',
            hashPrincipal: c.zapsign_doc_token || c.id,
            hashesExtras: c.zapsign_doc_token
              ? [{ label: 'Token ZapSign', value: String(c.zapsign_doc_token), status: 'info' }]
              : [],
            integridadeCalculada: {
              verificado: false,
              integro: null,
              detalhe: 'Gerenciado externamente pelo provedor ZapSign.',
            },
            qrUrl: c.zapsign_sign_url || null,
            publicPortalUrl: c.zapsign_sign_url || null,
            ipAddress: c.metadata?.signers?.[0]?.ip || null,
            metadados: { ...c },
          })
        }
      } else if (cfg.chave === 'matriculas_negociacoes_v1') {
        for (const n of arr) {
          if (!n) continue
          const st = String(n.status || 'aberta').toLowerCase()
          const verdict: ValidationVerdict =
            st === 'concluido' || st === 'aprovado'
              ? 'autentico'
              : st === 'cancelado'
              ? 'cancelado'
              : 'pendente'
          const proto = n.protocolo || n.codigo || n.id
          items.push({
            id: `negociacao_mat:${n.id}`,
            modulo: 'contratos',
            moduloLabel: 'Negociação Matrícula',
            subTipo: 'negociacao',
            protocolo: proto,
            titulo: `Negociação Matrícula ${n.anoLetivo || ''}`.trim(),
            pessoaNome: n.alunoNome || n.alunos?.[0]?.nome || 'Aluno',
            pessoaSecundaria: n.responsavelNome || '',
            documentoMascarado: maskDoc(n.responsavelCpf),
            valor: Number(n.valorFinal || n.valorTotal || 0) || null,
            dataEmissao: safeIso(n.updatedAt || n.createdAt),
            statusOriginal: n.status || 'aberta',
            verdict,
            verdictLabel: verdict === 'autentico' ? 'Negociação Concluída' : verdict === 'cancelado' ? 'Cancelada' : 'Em Negociação',
            verdictDetalhes: 'Registro comercial de negociação de matrícula.',
            hashPrincipal: proto,
            hashesExtras: [{ label: 'ID Negociação', value: String(n.id), status: 'info' }],
            integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro persistido em matriculas_negociacoes_v1.' },
            qrUrl: null,
            publicPortalUrl: null,
            ipAddress: null,
            metadados: { ...n },
          })
        }
      }
    }
  } catch {}

  return items
}

// ─── 2. Recibos Financeiros Oficiais & Baixas Financeiras ────────────────────
async function loadRecibosRecords(): Promise<{
  items: ValidationRecordItem[]
  titulosPagosSemRecibo: number
}> {
  const supabase = getAdminClient()
  const items: ValidationRecordItem[] = []
  let titulosPagosSemRecibo = 0

  try {
    const [receiptList, titulosPagos, cfgRowsRes] = await Promise.all([
      fetchAllRows<any>((from, to) =>
        supabase
          .from('financial_receipts')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('titulos')
          .select('id, aluno, responsavel, descricao, valor, pagamento, metodo, parcela, dados, created_at')
          .or('status.eq.pago,status.eq.Pago,status.eq.PAGO,status.eq.liquidado')
          .range(from, to)
      ),
      supabase
        .from('configuracoes')
        .select('chave, valor')
        .in('chave', ['fin_movimentacoes_caixa_v1', 'fin_contas_pagar_v1', 'fin_acordos_renegociacao']),
    ])

    const coveredBaixaIds = new Set(receiptList.map((r: any) => String(r.baixa_id || '')))
    titulosPagosSemRecibo = titulosPagos.filter((t: any) => !coveredBaixaIds.has(String(t.id))).length

    for (const r of receiptList) {
      const hashCheck = verifyReceiptHashIntegrity(r)
      const st = String(r.receipt_status || 'valido').toLowerCase()
      let verdict: ValidationVerdict = 'autentico'
      let verdictLabel = 'Recibo Autêntico'
      let verdictDetalhes = 'Hash SHA-256 verificado e baixa financeira consistente.'

      if (!hashCheck.valid) {
        verdict = 'adulterado'
        verdictLabel = 'Hash Divergente'
        verdictDetalhes = 'O hash SHA-256 armazenado não confere com os dados do recibo.'
      } else if (st === 'cancelado') {
        verdict = 'cancelado'
        verdictLabel = 'Cancelado'
        verdictDetalhes = r.cancellation_reason || 'Recibo cancelado pelo operador.'
      } else if (st === 'estornado' || r.is_active === false) {
        verdict = 'estornado'
        verdictLabel = 'Estornado'
        verdictDetalhes = 'Pagamento estornado no módulo financeiro.'
      } else if (st === 'substituido') {
        verdict = 'substituido'
        verdictLabel = 'Substituído'
        verdictDetalhes = 'Substituído por nova versão emitida.'
      } else {
        const baixaCheck = await crossCheckReceiptBaixa(supabase, r.baixa_id)
        if (baixaCheck.found && !baixaCheck.consistent) {
          verdict = 'inconsistente'
          verdictLabel = 'Baixa Inconsistente'
          verdictDetalhes = baixaCheck.details || 'O título vinculado não consta mais como pago.'
        } else if (!baixaCheck.found) {
          verdict = 'autentico'
          verdictLabel = 'Recibo Válido (Sem vínculo direto)'
          verdictDetalhes = 'Hash SHA-256 íntegro; baixa referenciada externamente.'
        } else {
          verdictDetalhes = `Hash SHA-256 verificado e ${baixaCheck.details || 'baixa confirmada'}.`
        }
      }

      const publicPath = `/recibo/validar/${encodeURIComponent(r.validation_token)}`

      items.push({
        id: `recibos:${r.id}`,
        modulo: 'recibos',
        moduloLabel: 'Recibo Financeiro',
        subTipo: `v${r.receipt_version || 1}`,
        protocolo: r.receipt_number || r.id,
        titulo: r.event_description || 'Recibo de Pagamento',
        pessoaNome: r.aluno_nome || r.payer_name || 'Pagador',
        pessoaSecundaria: r.responsavel_nome || r.unidade_nome || '',
        documentoMascarado: maskReceiptDocument(r.payer_document),
        valor: Number(r.paid_amount ?? 0),
        dataEmissao: safeIso(r.issue_date || r.created_at),
        statusOriginal: r.receipt_status || 'valido',
        verdict,
        verdictLabel,
        verdictDetalhes,
        hashPrincipal: r.validation_hash || null,
        hashesExtras: [
          { label: 'Token QR Code (UUID)', value: String(r.validation_token || ''), status: 'info' },
          {
            label: 'Hash SHA-256 Calculado',
            value: hashCheck.expectedHash,
            status: hashCheck.valid ? 'ok' : 'fail',
          },
          { label: 'ID da Baixa Vinculada', value: String(r.baixa_id || '—'), status: 'info' },
        ],
        integridadeCalculada: {
          verificado: true,
          integro: hashCheck.valid,
          detalhe: hashCheck.valid
            ? 'SHA-256 recalculado idêntico ao armazenado.'
            : 'Divergência entre hash armazenado e recálculo.',
        },
        qrUrl: publicPath,
        publicPortalUrl: publicPath,
        ipAddress: null,
        metadados: { ...r },
      })
    }

    // Indexar baixas pagas que ainda não possuem recibo oficial em financial_receipts (conferência de cobertura)
    for (const t of titulosPagos) {
      if (coveredBaixaIds.has(String(t.id))) continue
      const cod = t.dados?.codigo || t.id
      items.push({
        id: `titulo_sem_recibo:${t.id}`,
        modulo: 'recibos',
        moduloLabel: 'Título Pago (Sem Recibo)',
        subTipo: 'baixa_sem_recibo',
        protocolo: String(cod),
        titulo: t.descricao || 'Título Recebido',
        pessoaNome: t.aluno || t.responsavel || 'Pagador',
        pessoaSecundaria: t.responsavel || '',
        documentoMascarado: maskDoc(t.dados?.cpfResponsavel),
        valor: Number(t.valor ?? 0),
        dataEmissao: safeIso(t.pagamento || t.created_at),
        statusOriginal: 'pago_sem_recibo',
        verdict: 'pendente',
        verdictLabel: 'Baixa Pendente de Recibo',
        verdictDetalhes: 'Título quitado no sistema sem recibo oficial em financial_receipts. Clique em "Emitir Recibos Pendentes" no topo.',
        hashPrincipal: String(t.id),
        hashesExtras: [{ label: 'ID do Título', value: String(t.id), status: 'info' }],
        integridadeCalculada: {
          verificado: false,
          integro: null,
          detalhe: 'Aguardando geração de recibo oficial com QR Code e SHA-256.',
        },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: null,
        metadados: { ...t, baixa_id: t.id },
      })
    }

    // Movimentações de Caixa, Contas a Pagar e Acordos de Renegociação
    for (const row of cfgRowsRes.data || []) {
      const list = Array.isArray(row.valor) ? row.valor : []
      if (row.chave === 'fin_movimentacoes_caixa_v1') {
        for (const m of list) {
          if (!m) continue
          const codLcto = m.codigoLcto ? `LCTO-${m.codigoLcto}` : String(m.id)
          if (coveredBaixaIds.has(String(m.id)) || coveredBaixaIds.has(codLcto)) continue
          items.push({
            id: `mov_caixa:${m.id}`,
            modulo: 'recibos',
            moduloLabel: 'Movimentação Caixa',
            subTipo: 'movimentacao_caixa',
            protocolo: codLcto,
            titulo: m.descricao || 'Lançamento de Caixa',
            pessoaNome: m.fornecedorNome || m.alunoNome || m.operador || 'Caixa',
            pessoaSecundaria: m.categoria || m.tipoOperacao || '',
            documentoMascarado: '—',
            valor: Number(m.valorLiquido ?? m.valor ?? 0),
            dataEmissao: safeIso(m.createdAt || m.dataLcto),
            statusOriginal: m.estornado ? 'estornado' : 'confirmado',
            verdict: m.estornado ? 'estornado' : 'pendente',
            verdictLabel: m.estornado ? 'Estornado' : 'Movimentação Sem Recibo',
            verdictDetalhes: 'Lançamento registrado no caixa financeiro. Abra o recibo no módulo Movimentações para gerar o selo SHA-256.',
            hashPrincipal: String(m.id),
            hashesExtras: [
              { label: 'ID Lançamento', value: String(m.id), status: 'info' },
              ...(m.numeroDocumento ? [{ label: 'Nº Documento', value: String(m.numeroDocumento), status: 'info' as const }] : []),
            ],
            integridadeCalculada: { verificado: false, integro: null, detalhe: 'Movimentação de caixa registrada.' },
            qrUrl: null,
            publicPortalUrl: null,
            ipAddress: null,
            metadados: { ...m, baixa_id: m.id },
          })
        }
      } else if (row.chave === 'fin_contas_pagar_v1') {
        for (const cp of list) {
          if (!cp) continue
          const cod = String(cp.codigo || cp.id)
          if (coveredBaixaIds.has(String(cp.id)) || coveredBaixaIds.has(cod)) continue
          const isPaid = String(cp.status || '').toLowerCase() === 'pago'
          items.push({
            id: `conta_pagar:${cp.id}`,
            modulo: 'recibos',
            moduloLabel: 'Conta a Pagar',
            subTipo: 'conta_pagar',
            protocolo: cod,
            titulo: cp.descricao || cp.categoria || 'Despesa',
            pessoaNome: cp.fornecedorNome || cp.fornecedor || 'Fornecedor',
            pessoaSecundaria: cp.categoria || '',
            documentoMascarado: maskDoc(cp.fornecedorDocumento),
            valor: Number(cp.valorPago ?? cp.valor ?? 0),
            dataEmissao: safeIso(cp.dataPagamento || cp.updatedAt || cp.createdAt),
            statusOriginal: cp.status || 'aberto',
            verdict: isPaid ? 'pendente' : 'pendente',
            verdictLabel: isPaid ? 'Pago (Sem Recibo Emitido)' : 'Em Aberto',
            verdictDetalhes: 'Registro de Contas a Pagar. Emita o recibo no módulo Contas a Pagar para selar em financial_receipts.',
            hashPrincipal: String(cp.id),
            hashesExtras: [{ label: 'ID Conta a Pagar', value: String(cp.id), status: 'info' }],
            integridadeCalculada: { verificado: false, integro: null, detalhe: 'Registro em fin_contas_pagar_v1.' },
            qrUrl: null,
            publicPortalUrl: null,
            ipAddress: null,
            metadados: { ...cp, baixa_id: cod },
          })
        }
      } else if (row.chave === 'fin_acordos_renegociacao') {
        for (const ac of list) {
          if (!ac) continue
          const proto = ac.codigo || ac.protocolo || ac.id
          items.push({
            id: `acordo_fin:${ac.id}`,
            modulo: 'recibos',
            moduloLabel: 'Acordo Renegociação',
            subTipo: 'renegociacao',
            protocolo: String(proto),
            titulo: 'Acordo de Renegociação Financeira',
            pessoaNome: ac.alunoNome || ac.responsavelNome || 'Contratante',
            pessoaSecundaria: ac.responsavelNome || '',
            documentoMascarado: maskDoc(ac.responsavelCpf),
            valor: Number(ac.valorNegociado || ac.valorTotal || 0) || null,
            dataEmissao: safeIso(ac.createdAt || ac.dataAcordo),
            statusOriginal: ac.status || 'ativo',
            verdict: ac.status === 'cancelado' ? 'cancelado' : 'autentico',
            verdictLabel: ac.status === 'cancelado' ? 'Acordo Cancelado' : 'Acordo Registrado',
            verdictDetalhes: 'Acordo de renegociação financeira registrado no sistema.',
            hashPrincipal: String(proto),
            hashesExtras: [{ label: 'ID Acordo', value: String(ac.id), status: 'info' }],
            integridadeCalculada: { verificado: true, integro: true, detalhe: 'Acordo persistido.' },
            qrUrl: null,
            publicPortalUrl: null,
            ipAddress: null,
            metadados: { ...ac },
          })
        }
      }
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando financial_receipts:', err)
  }

  return { items, titulosPagosSemRecibo }
}

// ─── 3. Cobranças Agenda Digital (HMAC-SHA256) ────────────────────────────────
async function loadCobrancasRecords(): Promise<ValidationRecordItem[]> {
  const supabase = getAdminClient()
  const items: ValidationRecordItem[] = []

  try {
    const [dests, cobrancas] = await Promise.all([
      fetchAllRows<any>((from, to) =>
        supabase
          .from('agenda_cobrancas_destinatarios')
          .select('*')
          .order('updated_at', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('agenda_cobrancas')
          .select('id, comunicado_id, titulo, valor, vencimento, criado_em, categoria')
          .range(from, to)
      ),
    ])

    const cobMap = new Map<string, any>()
    for (const c of cobrancas) {
      cobMap.set(String(c.id), c)
    }

    for (const d of dests) {
      const cob = cobMap.get(String(d.cobranca_id))
      const isPaid = isCobrancaPaidStatus(d.status)
      const stUpper = String(d.status || '').toUpperCase()
      const sig = signCobrancaReceiptToken(String(d.id))
      const receiptPath = buildCobrancaReceiptPath(String(d.id))
      const paidTs = resolveCobrancaPaymentTimestamp(d)

      let verdict: ValidationVerdict = isPaid ? 'autentico' : 'pendente'
      let verdictLabel = isPaid ? 'Comprovante Quitado (HMAC)' : 'Aguardando Pagamento'
      if (stUpper === 'CANCELLED' || stUpper === 'CANCELADO') {
        verdict = 'cancelado'
        verdictLabel = 'Cobrança Cancelada'
      } else if (stUpper === 'REFUNDED' || stUpper === 'ESTORNADO') {
        verdict = 'estornado'
        verdictLabel = 'Cobrança Estornada'
      }

      items.push({
        id: `cobrancas:${d.id}`,
        modulo: 'cobrancas',
        moduloLabel: 'Cobrança Agenda Digital',
        subTipo: d.asaas_payment_id ? 'pagamento_online' : 'cobranca_agenda',
        protocolo: `COB-${String(d.id).slice(0, 8).toUpperCase()}`,
        titulo: cob?.titulo || 'Cobrança Escolar Agenda Digital',
        pessoaNome: d.destinatario_nome || 'Aluno / Destinatário',
        pessoaSecundaria: d.pagador_usuario_nome || cob?.categoria || '',
        documentoMascarado: '—',
        valor: Number(cob?.valor ?? 0) || null,
        dataEmissao: safeIso(paidTs || d.updated_at || d.created_at),
        statusOriginal: d.status || 'pendente',
        verdict,
        verdictLabel,
        verdictDetalhes: isPaid
          ? 'Link de comprovante protegido por assinatura criptográfica HMAC-SHA256.'
          : 'Cobrança emitida na Agenda Digital aguardando confirmação de pagamento.',
        hashPrincipal: sig,
        hashesExtras: [
          { label: 'Assinatura HMAC-SHA256 (sig)', value: sig, status: 'ok' },
          { label: 'ID Destinatário', value: String(d.id), status: 'info' },
          { label: 'ID Cobrança', value: String(d.cobranca_id || '—'), status: 'info' },
          ...(d.asaas_payment_id
            ? [{ label: 'ID Transação Gateway', value: String(d.asaas_payment_id), status: 'info' as const }]
            : []),
        ],
        integridadeCalculada: {
          verificado: true,
          integro: true,
          detalhe: 'Assinatura HMAC-SHA256 válida para este ID de cobrança.',
        },
        qrUrl: receiptPath,
        publicPortalUrl: receiptPath,
        ipAddress: null,
        metadados: {
          ...d,
          cobranca: cob || null,
          comunicadoId: cob?.comunicado_id || null,
          receiptPath,
          sig,
        },
      })
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando agenda_cobrancas_destinatarios:', err)
  }

  return items
}

// ─── 4. CredImpacto (Empréstimos Consignados & Auditoria) ────────────────────
async function loadCredImpactoRecords(): Promise<ValidationRecordItem[]> {
  const items: ValidationRecordItem[] = []
  const supabase = getAdminClient()

  try {
    const [loans, auditLogsRes] = await Promise.all([
      dbGetEmprestimos(),
      supabase
        .from('credimpacto_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
    ])

    const auditByEntity = new Map<string, any[]>()
    for (const log of auditLogsRes.data || []) {
      const eid = String(log.entidade_id || '')
      if (!eid) continue
      if (!auditByEntity.has(eid)) auditByEntity.set(eid, [])
      auditByEntity.get(eid)!.push({
        id: log.id,
        timestamp: log.created_at,
        evento: log.acao,
        descricao: `${log.autor_nome || 'Sistema'}: ${log.justificativa || log.acao}`,
        ip: log.ip_address || '',
      })
    }

    for (const l of loans) {
      const isSigned = Boolean(l.assinadoEm)
      const isCancelado = l.status === 'cancelado' || l.status === 'recusado'
      const verdict: ValidationVerdict = isCancelado
        ? 'cancelado'
        : isSigned
        ? 'autentico'
        : 'pendente'

      const portalPath = `/validar-assinatura/${encodeURIComponent(l.codigoOperacao || l.id)}`

      items.push({
        id: `credimpacto:${l.id}`,
        modulo: 'credimpacto',
        moduloLabel: 'CredImpacto',
        subTipo: 'emprestimo_consignado',
        protocolo: l.codigoOperacao || l.id,
        titulo: `Contrato CredImpacto (${l.quantidadeParcelas}x)`,
        pessoaNome: l.colaboradorNome || 'Colaborador',
        pessoaSecundaria: l.colaboradorCargo || '',
        documentoMascarado: maskDoc(l.colaboradorCpf),
        valor: Number(l.valorAprovado || l.valorSolicitado || 0),
        dataEmissao: safeIso(l.assinadoEm || l.updatedAt || l.createdAt),
        statusOriginal: l.status,
        verdict,
        verdictLabel:
          verdict === 'autentico'
            ? 'Contrato Assinado (SHA-256)'
            : verdict === 'cancelado'
            ? 'Cancelado / Recusado'
            : 'Aguardando Assinatura',
        verdictDetalhes: l.contratoHashSha256
          ? 'Operação vinculada a assinatura eletrônica e hash SHA-256.'
          : 'Operação em análise antes da selagem criptográfica.',
        hashPrincipal: l.contratoHashSha256 || l.codigoVerificacaoAssinatura || null,
        hashesExtras: [
          ...(l.contratoHashSha256
            ? [{ label: 'Hash SHA-256 do Contrato', value: l.contratoHashSha256, status: 'ok' as const }]
            : []),
          ...(l.codigoVerificacaoAssinatura
            ? [{ label: 'Código de Verificação', value: l.codigoVerificacaoAssinatura, status: 'info' as const }]
            : []),
          { label: 'ID da Operação', value: String(l.id), status: 'info' },
        ],
        integridadeCalculada: {
          verificado: Boolean(l.contratoHashSha256),
          integro: l.contratoHashSha256 ? true : null,
          detalhe: l.contratoHashSha256
            ? 'Hash SHA-256 registrado no contrato de mútuo.'
            : 'Contrato ainda sem hash SHA-256 gerado.',
        },
        qrUrl: portalPath,
        publicPortalUrl: portalPath,
        ipAddress: l.assinanteIp || null,
        metadados: { ...l, eventos: auditByEntity.get(String(l.id)) || [] },
      })
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando credimpacto:', err)
  }
  return items
}

// ─── 5. Autorizações Digitais, Saída Sozinho, Financeiras & Enquetes ─────────
async function loadAutorizacoesRecords(): Promise<ValidationRecordItem[]> {
  const supabase = getAdminClient()
  const items: ValidationRecordItem[] = []

  // 5A. Autorizações Digitais — TODAS as fontes reais:
  //     1) comunicados não-rotina (`dados.autorizacao`) — fonte principal onde `responder/route.ts` grava!
  //     2) tabela `autorizacoes`
  //     3) `configuracoes` (`edu-data-autorizacoes`, `ad_comunicados_v3`)
  try {
    const [nonRotComs, autRows, cfgRes] = await Promise.all([
      fetchAllRows<any>((from, to) =>
        supabase
          .from('comunicados')
          .select('id, titulo, autor, data, destino, dados, created_at')
          .not('id', 'like', 'AD-COM-REL-%')
          .order('created_at', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('autorizacoes')
          .select('id, titulo, dados, created_at')
          .order('created_at', { ascending: false })
          .range(from, to)
      ),
      supabase
        .from('configuracoes')
        .select('chave, valor')
        .in('chave', ['edu-data-autorizacoes', 'ad_comunicados_v3']),
    ])

    const seenAuthSignatureKeys = new Set<string>()
    const seenEnqueteKeys = new Set<string>()

    const registerAutorizacaoContainer = (
      sourceLabel: string,
      containerId: string,
      fallbackTitle: string,
      createdAt: string,
      aut: any
    ) => {
      if (!aut || typeof aut !== 'object') return
      const respostasMap = aut.respostas && typeof aut.respostas === 'object' ? aut.respostas : {}
      const respostas = Object.entries(respostasMap)
      const autId = String(aut.id || containerId)
      const autTitle = aut.titulo || fallbackTitle || 'Autorização Digital'

      for (const [respKey, rawResp] of respostas) {
        const resp = rawResp as any
        if (!resp || typeof resp !== 'object') continue
        const token = resp?.assinaturaDigital?.token ? String(resp.assinaturaDigital.token).trim() : ''
        if (!token && !resp?.respondidoEm) continue

        const dedupKey = token
          ? `tok:${token.toUpperCase()}`
          : `key:${autId}:${resp.alunoId || ''}:${resp.usuarioId || respKey}`
        if (seenAuthSignatureKeys.has(dedupKey)) continue
        seenAuthSignatureKeys.add(dedupKey)

        const isRecusa = String(resp.tipoDecisao || '').toLowerCase() === 'recusa'
        const verdict: ValidationVerdict = isRecusa ? 'cancelado' : 'autentico'
        const cpfRaw =
          resp.cpfResponsavel ||
          resp.documentoResponsavel ||
          resp.assinaturaDigital?.responsavelCpf ||
          resp.assinaturaDigital?.responsavelDoc ||
          null

        items.push({
          id: `autorizacao_dig:${sourceLabel}:${containerId}:${respKey}`,
          modulo: 'autorizacoes',
          moduloLabel: 'Autorização Digital',
          subTipo: aut.tipoAutorizacao || 'autorizacao_evento',
          protocolo: token || `AUT-${autId.slice(0, 12).toUpperCase()}`,
          titulo: autTitle,
          pessoaNome: resp.alunoNome || resp.assinaturaDigital?.alunoNome || 'Aluno',
          pessoaSecundaria: [
            resp.usuarioNome || resp.assinaturaDigital?.responsavelNome || 'Responsável',
            resp.alunoTurma || '',
          ]
            .filter(Boolean)
            .join(' • '),
          documentoMascarado: maskDoc(cpfRaw),
          valor: aut.valor ? Number(String(aut.valor).replace(/[^\d.,]/g, '').replace(',', '.')) || null : null,
          dataEmissao: safeIso(resp.respondidoEm || createdAt),
          statusOriginal: resp.tipoDecisao || 'respondida',
          verdict,
          verdictLabel: resp.opcaoTexto ? `Assinado: ${resp.opcaoTexto}` : 'Assinatura Registrada',
          verdictDetalhes: `Assinatura digital registrada via Agenda Digital (${sourceLabel}${aut.localEvento ? ` • ${aut.localEvento}` : ''}).`,
          hashPrincipal: token || null,
          hashesExtras: [
            ...(token ? [{ label: 'Protocolo / Token Assinatura (IMP-AUT)', value: token, status: 'ok' as const }] : []),
            { label: 'ID Autorização', value: autId, status: 'info' },
            { label: 'ID Comunicado / Origem', value: String(containerId), status: 'info' },
          ],
          integridadeCalculada: {
            verificado: Boolean(token),
            integro: Boolean(token),
            detalhe: token
              ? `Assinatura digital vinculada ao comunicado ${containerId}.`
              : 'Resposta registrada sem token estendido.',
          },
          qrUrl: null,
          publicPortalUrl: null,
          ipAddress: null,
          metadados: {
            source: sourceLabel,
            comunicadoId: containerId,
            autorizacaoId: autId,
            dataEvento: aut.dataEvento || null,
            localEvento: aut.localEvento || null,
            observacoes: resp.observacoes || null,
            resposta: resp,
          },
        })
      }
    }

    // Prioridade 1: `comunicados` não-rotina (fonte primária da Agenda Digital!)
    for (const row of nonRotComs) {
      const d = parseJsonField<Record<string, any>>(row.dados, {})
      const st = String(d.status || 'enviado').toLowerCase().trim()
      if (st === 'excluido' || st === 'arquivado_lixeira') continue
      const aut = d.autorizacao || (row as any).autorizacao
      if (aut) {
        registerAutorizacaoContainer(
          'comunicados',
          String(row.id),
          row.titulo,
          d.dataEnvio || row.data || row.created_at,
          aut
        )
      }

      // Também indexa enquetes embutidas em comunicados
      if (d.enquete && typeof d.enquete === 'object') {
        const enqId = String(d.enquete.id || row.id)
        const votos = d.enquete.respostas || d.enquete.votos || {}
        for (const [vk, vObj] of Object.entries(votos)) {
          const dedupEnq = `enq:${enqId}:${vk}`
          if (seenEnqueteKeys.has(dedupEnq)) continue
          seenEnqueteKeys.add(dedupEnq)
          const v = vObj as any
          items.push({
            id: `enquete_voto:${enqId}:${vk}`,
            modulo: 'autorizacoes',
            moduloLabel: 'Enquete Agenda Digital',
            subTipo: 'enquete',
            protocolo: `ENQ-${enqId.slice(-8).toUpperCase()}-${String(vk).slice(0, 6).toUpperCase()}`,
            titulo: d.enquete.pergunta || d.enquete.titulo || row.titulo || 'Enquete Escolar',
            pessoaNome: v?.alunoNome || v?.usuarioNome || `Participante #${vk}`,
            pessoaSecundaria: v?.opcaoTexto || v?.opcaoId || 'Voto registrado',
            documentoMascarado: '—',
            valor: null,
            dataEmissao: safeIso(v?.respondidoEm || v?.createdAt || row.created_at),
            statusOriginal: 'votado',
            verdict: 'autentico',
            verdictLabel: 'Voto Registrado',
            verdictDetalhes: 'Participação registrada na enquete da Agenda Digital.',
            hashPrincipal: enqId,
            hashesExtras: [{ label: 'ID Enquete', value: enqId, status: 'info' }],
            integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro oficial em comunicados.' },
            qrUrl: null,
            publicPortalUrl: null,
            ipAddress: null,
            metadados: { comunicadoId: row.id, enqueteId: enqId, voto: v },
          })
        }
      }
    }

    // Prioridade 2: tabela dedicada `autorizacoes`
    for (const row of autRows) {
      const aut = parseJsonField<any>(row.dados, {})
      registerAutorizacaoContainer('autorizacoes', String(row.id), row.titulo, row.created_at, {
        ...aut,
        id: aut?.id || row.id,
        titulo: aut?.titulo || row.titulo,
      })
    }

    // Prioridade 3: fallbacks em `configuracoes`
    for (const cfg of cfgRes.data || []) {
      const arr = Array.isArray(cfg.valor) ? cfg.valor : []
      for (const item of arr) {
        if (!item) continue
        if (cfg.chave === 'edu-data-autorizacoes') {
          registerAutorizacaoContainer('edu-data-autorizacoes', String(item.id || ''), item.titulo, item.createdAt || '', item)
        } else if (cfg.chave === 'ad_comunicados_v3' && item.dados?.autorizacao) {
          registerAutorizacaoContainer('ad_comunicados_v3', String(item.id || ''), item.titulo, item.created_at || '', item.dados.autorizacao)
        }
      }
    }

    // Também tabela dedicada `enquetes`
    const { data: enqTable } = await supabase.from('enquetes').select('id, titulo, dados, created_at')
    for (const e of enqTable || []) {
      const d = parseJsonField<any>(e.dados, {})
      const votos = d.respostas || d.votos || {}
      for (const [vk, vObj] of Object.entries(votos)) {
        const dedupEnq = `enq:${e.id}:${vk}`
        if (seenEnqueteKeys.has(dedupEnq)) continue
        seenEnqueteKeys.add(dedupEnq)
        const v = vObj as any
        items.push({
          id: `enquete_tab:${e.id}:${vk}`,
          modulo: 'autorizacoes',
          moduloLabel: 'Enquete Agenda Digital',
          subTipo: 'enquete',
          protocolo: `ENQ-${String(e.id).slice(-8).toUpperCase()}-${String(vk).slice(0, 6).toUpperCase()}`,
          titulo: e.titulo || d.pergunta || 'Enquete Escolar',
          pessoaNome: v?.alunoNome || v?.usuarioNome || `Participante #${vk}`,
          pessoaSecundaria: v?.opcaoTexto || 'Voto registrado',
          documentoMascarado: '—',
          valor: null,
          dataEmissao: safeIso(v?.respondidoEm || e.created_at),
          statusOriginal: 'votado',
          verdict: 'autentico',
          verdictLabel: 'Voto Registrado',
          verdictDetalhes: 'Participação registrada na tabela enquetes.',
          hashPrincipal: String(e.id),
          hashesExtras: [{ label: 'ID Enquete', value: String(e.id), status: 'info' }],
          integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro oficial na tabela enquetes.' },
          qrUrl: null,
          publicPortalUrl: null,
          ipAddress: null,
          metadados: { enqueteId: e.id, voto: v },
        })
      }
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando autorizacoes/comunicados:', err)
  }

  // 5B. Autorização de Saída Sozinho (`logs_auditoria` + fallback `alunos.dados.autorizacaoSairSozinhoComprovante`)
  try {
    const [logs, alunosComComp] = await Promise.all([
      fetchAllRows<any>((from, to) =>
        supabase
          .from('logs_auditoria')
          .select('id, registro_id, acao, dados_novos, data_hora')
          .eq('tabela_nome', 'autorizacao_sair_sozinho')
          .order('data_hora', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('alunos')
          .select('id, nome, matricula, dados')
          .not('dados->autorizacaoSairSozinhoComprovante', 'is', null)
          .range(from, to)
      ),
    ])

    const alunoById = new Map<string, any>()
    for (const a of alunosComComp) {
      if (a?.id) alunoById.set(String(a.id), a)
    }

    const seenSaidaProto = new Set<string>()
    const seenLatestByAluno = new Set<string>()

    for (const row of logs) {
      const d = (row.dados_novos && typeof row.dados_novos === 'object' ? row.dados_novos : {}) as any
      const protocolo = d.protocolo || `IMP-SAIDA-${String(row.id).slice(0, 8).toUpperCase()}`
      seenSaidaProto.add(protocolo.toUpperCase())
      const alunoId = String(d.alunoId || row.registro_id || '')
      const isLatest = alunoId ? !seenLatestByAluno.has(alunoId) : true
      if (alunoId) seenLatestByAluno.add(alunoId)

      const hashVerif = d.hashVerificacao || ''
      const isAutorizado = typeof d.autorizado === 'boolean' ? d.autorizado : row.acao === 'AUTORIZAR_SAIDA_SOZINHO'
      const alunoObj = alunoById.get(alunoId)
      const atualAutorizado = alunoObj ? resolveStudentAutorizadoSairSozinho(alunoObj, alunoObj.dados) : isAutorizado
      const isVigente = isLatest && atualAutorizado === isAutorizado

      items.push({
        id: `autorizacao_saida:${row.id}`,
        modulo: 'autorizacoes',
        moduloLabel: 'Autorização Saída Sozinho',
        subTipo: isAutorizado ? 'autorizar_saida' : 'revogar_saida',
        protocolo,
        titulo: isAutorizado ? 'Autorização de Saída Desacompanhada' : 'Revogação de Saída Desacompanhada',
        pessoaNome: d.alunoNome || alunoObj?.nome || `Aluno #${row.registro_id || ''}`,
        pessoaSecundaria: [
          d.assinanteNome ? `${d.assinanteNome} (${d.assinanteParentesco || 'Responsável'})` : 'Secretaria',
          isVigente ? 'Vigente' : 'Histórico',
        ].join(' • '),
        documentoMascarado: d.assinanteCpfMascarado || '—',
        valor: null,
        dataEmissao: safeIso(d.dataHoraIso || row.data_hora),
        statusOriginal: row.acao || 'REGISTRADO',
        verdict: isAutorizado ? 'autentico' : 'cancelado',
        verdictLabel: isAutorizado ? 'Autorizado (SHA-256)' : 'Revogado pelo Responsável',
        verdictDetalhes: d.termoAceite || 'Termo formal registrado com trilha de auditoria e hash SHA-256.',
        hashPrincipal: hashVerif || protocolo,
        hashesExtras: [
          ...(hashVerif
            ? [{ label: 'Hash de Verificação (SHA-256 16-hex)', value: String(hashVerif), status: 'ok' as const }]
            : []),
          { label: 'Protocolo Saída', value: protocolo, status: 'info' },
        ],
        integridadeCalculada: {
          verificado: Boolean(hashVerif),
          integro: hashVerif ? true : null,
          detalhe: hashVerif
            ? `Hash SHA-256 registrado no termo de ciência (${isVigente ? 'termo vigente' : 'registro histórico'}).`
            : 'Registro administrativo sem hash estendido.',
        },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: d.ip || null,
        metadados: { ...d, registroId: row.registro_id, isVigente },
      })
    }

    for (const st of alunosComComp) {
      const comp = st?.dados?.autorizacaoSairSozinhoComprovante
      if (!comp || !comp.protocolo || seenSaidaProto.has(String(comp.protocolo).toUpperCase())) continue
      seenSaidaProto.add(String(comp.protocolo).toUpperCase())
      const isAutorizado = Boolean(comp.autorizado)
      const hashVerif = comp.hashVerificacao || ''

      items.push({
        id: `autorizacao_saida_aluno:${st.id}`,
        modulo: 'autorizacoes',
        moduloLabel: 'Autorização Saída Sozinho',
        subTipo: isAutorizado ? 'autorizar_saida' : 'revogar_saida',
        protocolo: comp.protocolo,
        titulo: isAutorizado ? 'Autorização de Saída Desacompanhada' : 'Revogação de Saída Desacompanhada',
        pessoaNome: st.nome || comp.alunoNome || `Aluno #${st.id}`,
        pessoaSecundaria: comp.assinanteNome || 'Secretaria',
        documentoMascarado: comp.assinanteCpfMascarado || '—',
        valor: null,
        dataEmissao: safeIso(comp.dataHoraIso),
        statusOriginal: comp.acao || 'REGISTRADO',
        verdict: isAutorizado ? 'autentico' : 'cancelado',
        verdictLabel: isAutorizado ? 'Autorizado (SHA-256)' : 'Revogado',
        verdictDetalhes: comp.termoAceite || 'Comprovante vinculado diretamente ao cadastro do aluno.',
        hashPrincipal: hashVerif || comp.protocolo,
        hashesExtras: hashVerif
          ? [{ label: 'Hash de Verificação (SHA-256 16-hex)', value: String(hashVerif), status: 'ok' }]
          : [],
        integridadeCalculada: {
          verificado: Boolean(hashVerif),
          integro: hashVerif ? true : null,
          detalhe: 'Comprovante ativo registrado em alunos.dados.',
        },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: null,
        metadados: { ...comp, alunoId: st.id, isVigente: true },
      })
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando autorizacao_sair_sozinho:', err)
  }

  // 5C. Autorizações Financeiras (`logs_auditoria` -> `autorizacao_financeira` + `autorizacoes_financeiras_logs`)
  try {
    const [{ data: afAudit }, { data: afTable }] = await Promise.all([
      supabase
        .from('logs_auditoria')
        .select('id, registro_id, acao, dados_novos, data_hora')
        .eq('tabela_nome', 'autorizacao_financeira')
        .order('data_hora', { ascending: false })
        .limit(200),
      supabase
        .from('autorizacoes_financeiras_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200),
    ])

    const seenAf = new Set<string>()
    for (const row of afAudit || []) {
      const d = (row.dados_novos || {}) as any
      const key = `${row.registro_id}:${row.data_hora}`
      seenAf.add(key)
      const isAuth = String(row.acao || '').includes('AUTORIZAR')
      items.push({
        id: `aut_fin:${row.id}`,
        modulo: 'autorizacoes',
        moduloLabel: 'Autorização Financeira',
        subTipo: 'autorizacao_financeira',
        protocolo: `FIN-AUT-${String(row.id).slice(0, 8).toUpperCase()}`,
        titulo: isAuth ? 'Liberação de Acesso Financeiro (Titular)' : 'Revogação de Acesso Financeiro',
        pessoaNome: d.aluno_nome || 'Aluno',
        pessoaSecundaria: `${d.responsavel_nome || 'Autorizado'} (por ${d.autorizado_por_nome || 'Titular'})`,
        documentoMascarado: '—',
        valor: null,
        dataEmissao: safeIso(d.data_hora || row.data_hora),
        statusOriginal: row.acao || 'REGISTRADO',
        verdict: isAuth ? 'autentico' : 'cancelado',
        verdictLabel: isAuth ? 'Autorizado pelo Titular' : 'Acesso Revogado',
        verdictDetalhes: d.motivo || 'Delegação financeira registrada na Agenda Digital.',
        hashPrincipal: String(row.registro_id || row.id),
        hashesExtras: [{ label: 'Vínculo Aluno/Resp', value: String(row.registro_id || row.id), status: 'info' }],
        integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro imutável em logs_auditoria.' },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: d.ip || null,
        metadados: { ...d },
      })
    }

    for (const r of afTable || []) {
      const key = `${r.aluno_id}_${r.responsavel_autorizado_id}:${r.created_at}`
      if (seenAf.has(key)) continue
      const isAuth = String(r.acao || '').toUpperCase().includes('AUTORIZAR')
      items.push({
        id: `aut_fin_tab:${r.id}`,
        modulo: 'autorizacoes',
        moduloLabel: 'Autorização Financeira',
        subTipo: 'autorizacao_financeira',
        protocolo: `FIN-AUT-${String(r.id).slice(0, 8).toUpperCase()}`,
        titulo: isAuth ? 'Liberação de Acesso Financeiro' : 'Revogação de Acesso Financeiro',
        pessoaNome: r.aluno_nome || 'Aluno',
        pessoaSecundaria: r.responsavel_autorizado_nome || 'Responsável',
        documentoMascarado: '—',
        valor: null,
        dataEmissao: safeIso(r.created_at),
        statusOriginal: r.acao || 'REGISTRADO',
        verdict: isAuth ? 'autentico' : 'cancelado',
        verdictLabel: isAuth ? 'Autorizado' : 'Revogado',
        verdictDetalhes: r.motivo || 'Registro em autorizacoes_financeiras_logs.',
        hashPrincipal: String(r.id),
        hashesExtras: [],
        integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro persistido.' },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: r.ip_address || null,
        metadados: { ...r },
      })
    }
  } catch {}

  return items
}

// ─── 6. Declarações IRPF & Docs Escolares ────────────────────────────────────
async function loadIrpfAndDocsRecords(): Promise<ValidationRecordItem[]> {
  const supabase = getAdminClient()
  const items: ValidationRecordItem[] = []

  try {
    const [irpfLogs, docSealLogs, docsEmitidos, alunosRows] = await Promise.all([
      fetchAllRows<any>((from, to) =>
        supabase
          .from('logs_auditoria')
          .select('id, registro_id, dados_novos, data_hora')
          .eq('tabela_nome', 'declaracao_irpf_emitida')
          .order('data_hora', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('logs_auditoria')
          .select('id, registro_id, dados_novos, data_hora')
          .eq('tabela_nome', 'documento_escolar_autenticidade')
          .order('data_hora', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('documentos_emitidos')
          .select('id, aluno_id, documento_tipo, data_emissao, emitido_por')
          .order('data_emissao', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('alunos')
          .select('id, nome, matricula, turma')
          .range(from, to)
      ),
    ])

    const alunoMap = new Map<string, any>()
    for (const a of alunosRows) {
      if (a?.id) alunoMap.set(String(a.id), a)
      if (a?.matricula) alunoMap.set(String(a.matricula), a)
    }

    // 6A. Declarações IRPF emitidas
    for (const row of irpfLogs) {
      const d = (row.dados_novos || {}) as any
      const authCode = d.codigoAutenticidade || row.registro_id || String(row.id)
      items.push({
        id: `irpf:${row.id}`,
        modulo: 'irpf_docs',
        moduloLabel: 'Declaração IRPF',
        subTipo: 'declaracao_irpf',
        protocolo: authCode,
        titulo: `Declaração IRPF Ano-Base ${d.anoCalendario || ''}`,
        pessoaNome: d.alunoNome || 'Aluno',
        pessoaSecundaria: d.responsavelNome || 'Responsável Financeiro',
        documentoMascarado: d.responsavelCpfMascarado || '—',
        valor: typeof d.totalPago === 'number' ? d.totalPago : null,
        dataEmissao: safeIso(d.dataEmissao || row.data_hora),
        statusOriginal: 'emitida',
        verdict: 'autentico',
        verdictLabel: 'Emitida & Selada',
        verdictDetalhes: `Quitação anual (${d.quantidadeMensalidades || 0} parcela(s)) verificada com SHA-256.`,
        hashPrincipal: d.hashSha256 || authCode,
        hashesExtras: [
          ...(d.hashSha256 ? [{ label: 'Hash SHA-256 Fiscal', value: String(d.hashSha256), status: 'ok' as const }] : []),
          { label: 'Código de Autenticidade', value: authCode, status: 'info' },
        ],
        integridadeCalculada: {
          verificado: Boolean(d.hashSha256),
          integro: d.hashSha256 ? true : null,
          detalhe: 'Declaração fiscal registrada no histórico imutável de emissões.',
        },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: d.ip || null,
        metadados: { ...d },
      })
    }

    // 6B. Docs Escolares (`documentos_emitidos` + selos de `documento_escolar_autenticidade`)
    const sealByDocId = new Map<string, any>()
    for (const s of docSealLogs) {
      const d = (s.dados_novos || {}) as any
      if (d.documento_emitido_id) {
        sealByDocId.set(String(d.documento_emitido_id), d)
      }
    }

    for (const doc of docsEmitidos) {
      const seal = sealByDocId.get(String(doc.id))
      const aluno = alunoMap.get(String(doc.aluno_id || ''))
      const protocolo = seal?.protocolo || `DOC-${String(doc.id).slice(0, 8).toUpperCase()}`
      const hashPrincipal = seal?.hashPdfFinalSha256 || seal?.hashSha256 || null
      const hasHash = Boolean(hashPrincipal)

      items.push({
        id: `doc_escolar:${doc.id}`,
        modulo: 'irpf_docs',
        moduloLabel: 'Docs Escolares',
        subTipo: 'documento_secretaria',
        protocolo,
        titulo: doc.documento_tipo || 'Documento Escolar',
        pessoaNome: seal?.aluno_nome || aluno?.nome || `Aluno #${doc.aluno_id}`,
        pessoaSecundaria: `Emitido por: ${doc.emitido_por || 'Secretaria'}`,
        documentoMascarado: '—',
        valor: null,
        dataEmissao: safeIso(doc.data_emissao),
        statusOriginal: seal?.hashPdfFinalSha256 ? 'selado_pkcs7' : hasHash ? 'selado' : 'emitido',
        verdict: 'autentico',
        verdictLabel: seal?.hashPdfFinalSha256
          ? 'Selado PKCS#7 + SHA-256'
          : hasHash
          ? 'Emitido com SHA-256'
          : 'Emissão Registrada',
        verdictDetalhes: seal?.hashPdfFinalSha256
          ? 'Documento escolar assinado com certificado digital PKCS#7 (/ByteRange) e hash SHA-256.'
          : hasHash
          ? 'Documento escolar emitido pela Secretaria com protocolo e hash SHA-256.'
          : 'Emissão histórica registrada na Secretaria (anterior à selagem SHA-256).',
        hashPrincipal,
        hashesExtras: [
          ...(seal?.hashPdfFinalSha256
            ? [{ label: 'Hash PDF Final (PKCS#7 SHA-256)', value: String(seal.hashPdfFinalSha256), status: 'ok' as const }]
            : []),
          ...(seal?.hashSha256
            ? [{ label: 'Hash SHA-256 do Conteúdo', value: String(seal.hashSha256), status: 'ok' as const }]
            : [{ label: 'ID Registro Secretaria', value: String(doc.id), status: 'info' as const }]),
        ],
        integridadeCalculada: {
          verificado: hasHash,
          integro: hasHash ? true : null,
          detalhe: seal?.hashPdfFinalSha256
            ? 'PDF protegido por assinatura digital PKCS#7 e hash SHA-256.'
            : hasHash
            ? 'Conteúdo protegido por hash criptográfico SHA-256.'
            : 'Registro legado sem hash SHA-256 associado.',
        },
        qrUrl: seal?.validationUrl || (seal?.protocolo ? getPublicValidationUrl(seal.protocolo) : null),
        publicPortalUrl: seal?.protocolo ? getPublicValidationUrl(seal.protocolo) : null,
        ipAddress: seal?.ip || null,
        metadados: { ...doc, seal: seal || null, aluno: aluno || null },
      })
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando irpf/docs:', err)
  }

  return items
}

// ─── 7. Provas Online (Comprovantes, Gabaritos & Códigos OMR) ─────────────────
async function loadProvasRecords(): Promise<ValidationRecordItem[]> {
  const supabase = getAdminClient()
  const items: ValidationRecordItem[] = []

  try {
    const [tentativas, fallbackTent, provas] = await Promise.all([
      fetchAllRows<any>((from, to) =>
        supabase
          .from('provas_online_tentativas')
          .select('*')
          .order('iniciada_em', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('relatorios_records')
          .select('id, dados, created_at')
          .like('id', 'provas_online_tentativas:%')
          .order('created_at', { ascending: false })
          .range(from, to)
      ),
      fetchAllRows<any>((from, to) =>
        supabase
          .from('provas_online')
          .select('id, titulo, disciplina, status, created_at')
          .range(from, to)
      ),
    ])

    const provaMap = new Map<string, any>()
    for (const p of provas) {
      provaMap.set(String(p.id), p)
    }

    const seenIds = new Set<string>()
    const allAttempts: any[] = []

    for (const t of tentativas) {
      const merged = {
        ...t,
        ...(t.dados || {}),
        id: t.id,
        provaId: t.prova_id,
        alunoId: t.aluno_id,
        alunoNome: t.aluno_nome,
        alunoMatricula: t.aluno_matricula,
        comprovanteCodigo: t.comprovante_codigo || t.dados?.comprovanteCodigo || '',
        entregueEm: t.entregue_em || t.iniciada_em,
        notaFinal: t.nota_final,
      }
      seenIds.add(String(merged.id))
      allAttempts.push(merged)
    }

    for (const r of fallbackTent) {
      const d = r.dados || {}
      const tid = d.id || String(r.id).split(':').pop() || r.id
      if (seenIds.has(String(tid))) continue
      seenIds.add(String(tid))
      allAttempts.push({ ...d, id: tid, createdAt: r.created_at })
    }

    for (const a of allAttempts) {
      const codigo = a.comprovanteCodigo || a.comprovante_codigo
      if (!codigo && a.status === 'em_andamento') continue
      const provaId = String(a.provaId || a.prova_id || '')
      const prova = provaMap.get(provaId)
      const isDelivered = a.status === 'entregue' || a.status === 'corrigida' || a.status === 'finalizada'
      const isCancelled = a.status === 'suspensa' || a.status === 'anulada'
      const omrCode = provaId ? `IMP-OMR-${provaId.slice(0, 8).toUpperCase()}` : null
      const gabCode = provaId && a.alunoId ? `GAB-${provaId.slice(0, 8).toUpperCase()}-${a.alunoId}` : null

      items.push({
        id: `provas:${a.id}`,
        modulo: 'provas',
        moduloLabel: 'Provas Online',
        subTipo: 'comprovante_entrega',
        protocolo: codigo || `PRV-${String(a.id).slice(0, 8).toUpperCase()}`,
        titulo: prova?.titulo || 'Avaliação Online',
        pessoaNome: a.alunoNome || a.aluno_nome || 'Estudante',
        pessoaSecundaria: [prova?.disciplina, a.alunoMatricula ? `Mat: ${a.alunoMatricula}` : '']
          .filter(Boolean)
          .join(' • '),
        documentoMascarado: '—',
        valor: a.notaFinal != null ? Number(a.notaFinal) : null,
        dataEmissao: safeIso(a.entregueEm || a.iniciadaEm || a.createdAt),
        statusOriginal: a.status || 'registrada',
        verdict: isCancelled ? 'cancelado' : isDelivered ? 'autentico' : 'pendente',
        verdictLabel: isCancelled ? 'Tentativa Suspensa' : isDelivered ? 'Comprovante Válido' : 'Em Andamento',
        verdictDetalhes: 'Comprovante de entrega e pontuação da avaliação online.',
        hashPrincipal: codigo || null,
        hashesExtras: [
          ...(codigo ? [{ label: 'Código do Comprovante', value: String(codigo), status: 'ok' as const }] : []),
          ...(omrCode ? [{ label: 'Código Óptico da Avaliação (OMR)', value: omrCode, status: 'info' as const }] : []),
          ...(gabCode ? [{ label: 'Código Gabarito Individual', value: gabCode, status: 'info' as const }] : []),
        ],
        integridadeCalculada: {
          verificado: Boolean(codigo),
          integro: Boolean(codigo),
          detalhe: 'Registro oficial na base de avaliações online.',
        },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: null,
        metadados: { ...a, tentativaId: a.id, prova: prova || null, omrCode, gabCode },
      })
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando provas_online_tentativas:', err)
  }

  return items
}

// ─── 8. Gestão de Pessoas & RH ────────────────────────────────────────────────
async function loadGestaoPessoasRecords(): Promise<ValidationRecordItem[]> {
  const supabase = getAdminClient()
  const items: ValidationRecordItem[] = []

  // 8A. Formulários GP (#FORM-...)
  try {
    const forms = await loadAllGPForms()
    const formIds = forms.map((f) => f.id)
    const responsesMap = await loadMultipleFormResponsesMap(formIds)

    for (const form of forms) {
      const resps = responsesMap[form.id] || []
      const isConfidential = Boolean(form.settings?.confidentialMode)
      for (const r of resps) {
        if (!r?.protocol) continue
        items.push({
          id: `gp_form:${form.id}:${r.id}`,
          modulo: 'gestao_pessoas',
          moduloLabel: 'Formulário GP',
          subTipo: form.category || 'formulario',
          protocolo: r.protocol,
          titulo: form.title,
          pessoaNome: isConfidential ? 'Resposta Confidencial (Sigilo Protegido)' : (r.respondentName || 'Colaborador'),
          pessoaSecundaria: isConfidential ? form.category : (r.respondentEmail || r.respondentDepartment || ''),
          documentoMascarado: '—',
          valor: null,
          dataEmissao: safeIso(r.submittedAt || r.updatedAt),
          statusOriginal: r.source || 'enviado',
          verdict: 'autentico',
          verdictLabel: 'Protocolo Válido',
          verdictDetalhes: isConfidential
            ? 'Protocolo autêntico com preservação integral de sigilo.'
            : 'Resposta autenticada no módulo Gestão de Pessoas.',
          hashPrincipal: r.editTokenHash || r.protocol,
          hashesExtras: [
            { label: 'Protocolo Oficial', value: r.protocol, status: 'ok' },
            ...(r.editTokenHash
              ? [{ label: 'Hash SHA-256 Token de Edição', value: r.editTokenHash, status: 'info' as const }]
              : []),
          ],
          integridadeCalculada: {
            verificado: true,
            integro: true,
            detalhe: 'Registro oficial no repositório de formulários GP.',
          },
          qrUrl: null,
          publicPortalUrl: null,
          ipAddress: r.ipAddress || null,
          metadados: isConfidential
            ? { formId: form.id, formTitle: form.title, source: r.source, submittedAt: r.submittedAt, confidentialMode: true }
            : { formId: form.id, formTitle: form.title, responseId: r.id, source: r.source, submittedAt: r.submittedAt },
        })
      }
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando formularios GP:', err)
  }

  // 8B. Assinaturas eletrônicas GP (`gp_assinaturas`) + RH (`ausencias`, `adiantamentos`, `advertencias`)
  try {
    const [sigs, sysUsersRes, funcsRes, ausenciasRes, rhCfgRes] = await Promise.all([
      fetchAllRows<any>((from, to) =>
        supabase.from('gp_assinaturas').select('*').order('created_at', { ascending: false }).range(from, to)
      ),
      supabase.from('system_users').select('id, auth_id, nome, cargo, email'),
      supabase.from('funcionarios').select('id, nome, cargo, dados'),
      supabase.from('ausencias').select('id, funcionario_id, dados, created_at'),
      supabase
        .from('configuracoes')
        .select('chave, valor')
        .in('chave', ['edu-rh-ausencias', 'edu-rh-adiantamentos', 'edu-rh-advertencias']),
    ])

    const userMap = new Map<string, any>()
    for (const u of sysUsersRes.data || []) {
      if (u.id) userMap.set(String(u.id), u)
      if (u.auth_id) userMap.set(String(u.auth_id), u)
    }
    const funcMap = new Map<string, any>()
    for (const f of funcsRes.data || []) {
      if (f.id) funcMap.set(String(f.id), f)
    }

    for (const s of sigs) {
      const usr = userMap.get(String(s.user_id || ''))
      const nome = s.usuario_nome || usr?.nome || usr?.email || 'Colaborador'
      const cargo = s.usuario_cargo || usr?.cargo || ''

      items.push({
        id: `gp_assinatura:${s.id}`,
        modulo: 'gestao_pessoas',
        moduloLabel: 'Assinatura Eletrônica GP',
        subTipo: s.entidade_tipo || 'documento_gp',
        protocolo: `GP-${String(s.id).slice(0, 8).toUpperCase()}`,
        titulo: `Assinatura: ${s.entidade_tipo || 'Documento'}`,
        pessoaNome: nome,
        pessoaSecundaria: cargo,
        documentoMascarado: '—',
        valor: null,
        dataEmissao: safeIso(s.created_at),
        statusOriginal: 'assinado',
        verdict: 'autentico',
        verdictLabel: 'Assinado com Senha + SHA-256',
        verdictDetalhes: `Assinatura autenticada vinculada à entidade ${s.entidade_id}.`,
        hashPrincipal: s.hash_assinatura || null,
        hashesExtras: s.hash_assinatura
          ? [{ label: 'Hash SHA-256 da Assinatura', value: String(s.hash_assinatura), status: 'ok' }]
          : [],
        integridadeCalculada: {
          verificado: Boolean(s.hash_assinatura),
          integro: Boolean(s.hash_assinatura),
          detalhe: 'Assinatura confirmada mediante autenticação de senha no Supabase Auth.',
        },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: s.ip_address || null,
        metadados: { ...s },
      })
    }

    const seenRhCodes = new Set<string>()
    const registerAusencia = (a: any, src: string) => {
      const d = a?.dados && typeof a.dados === 'object' ? a.dados : a
      const cod = d?.codigo || a?.id
      if (!cod || seenRhCodes.has(String(cod))) return
      seenRhCodes.add(String(cod))
      const func = funcMap.get(String(a?.funcionario_id || d?.funcionarioId || ''))
      items.push({
        id: `rh_ausencia:${src}:${cod}`,
        modulo: 'gestao_pessoas',
        moduloLabel: 'RH Férias/Afastamento',
        subTipo: d?.tipo || 'ausencia',
        protocolo: String(cod),
        titulo: `Registro RH (${d?.tipo || 'Ausência'})`,
        pessoaNome: d?.funcionarioNome || func?.nome || 'Colaborador',
        pessoaSecundaria: d?.cargo || func?.cargo || '',
        documentoMascarado: '—',
        valor: null,
        dataEmissao: safeIso(d?.createdAt || a?.created_at),
        statusOriginal: d?.status || 'ativo',
        verdict: 'autentico',
        verdictLabel: 'Registrado no RH',
        verdictDetalhes: `Protocolo de férias/afastamento registrado (${d?.diasUteis || d?.dias || ''} dias).`.trim(),
        hashPrincipal: String(cod),
        hashesExtras: [{ label: 'Código RH', value: String(cod), status: 'info' }],
        integridadeCalculada: { verificado: true, integro: true, detalhe: `Persistido em ${src}.` },
        qrUrl: null,
        publicPortalUrl: null,
        ipAddress: null,
        metadados: { ...d },
      })
    }

    for (const a of ausenciasRes.data || []) registerAusencia(a, 'ausencias')
    for (const cfg of rhCfgRes.data || []) {
      const arr = Array.isArray(cfg.valor) ? cfg.valor : []
      if (cfg.chave === 'edu-rh-ausencias') {
        for (const a of arr) registerAusencia(a, 'edu-rh-ausencias')
      } else if (cfg.chave === 'edu-rh-adiantamentos') {
        for (const ad of arr) {
          if (!ad) continue
          const cod = ad.codigo || ad.id
          items.push({
            id: `rh_adiant:${cod}`,
            modulo: 'gestao_pessoas',
            moduloLabel: 'RH Adiantamento',
            subTipo: 'adiantamento',
            protocolo: String(cod),
            titulo: 'Adiantamento Salarial RH',
            pessoaNome: ad.funcionarioNome || 'Colaborador',
            pessoaSecundaria: ad.cargo || '',
            documentoMascarado: '—',
            valor: Number(ad.valor || 0) || null,
            dataEmissao: safeIso(ad.createdAt || ad.data),
            statusOriginal: ad.status || 'ativo',
            verdict: ad.status === 'cancelado' ? 'cancelado' : 'autentico',
            verdictLabel: 'Registrado no RH',
            verdictDetalhes: 'Adiantamento salarial registrado.',
            hashPrincipal: String(cod),
            hashesExtras: [],
            integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro persistido.' },
            qrUrl: null,
            publicPortalUrl: null,
            ipAddress: null,
            metadados: { ...ad },
          })
        }
      } else if (cfg.chave === 'edu-rh-advertencias') {
        for (const adv of arr) {
          if (!adv) continue
          const cod = adv.codigo || adv.id
          items.push({
            id: `rh_adv:${cod}`,
            modulo: 'gestao_pessoas',
            moduloLabel: 'RH Advertência',
            subTipo: adv.tipo || 'advertencia',
            protocolo: String(cod),
            titulo: `Advertência (${adv.tipo || 'RH'})`,
            pessoaNome: adv.funcionarioNome || 'Colaborador',
            pessoaSecundaria: adv.cargo || '',
            documentoMascarado: '—',
            valor: null,
            dataEmissao: safeIso(adv.createdAt || adv.data),
            statusOriginal: adv.status || 'emitida',
            verdict: adv.ciente ? 'autentico' : 'pendente',
            verdictLabel: adv.ciente ? 'Ciente Assinado' : 'Aguardando Ciência',
            verdictDetalhes: adv.motivo || 'Advertência disciplinar registrada no RH.',
            hashPrincipal: String(cod),
            hashesExtras: [],
            integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro persistido.' },
            qrUrl: null,
            publicPortalUrl: null,
            ipAddress: null,
            metadados: { ...adv },
          })
        }
      }
    }
  } catch (err) {
    console.warn('[AdminValidation] Erro carregando gp_assinaturas / RH:', err)
  }

  // 8C. Termo de Ciência do Regulamento Interno (tabela opcional)
  try {
    const { data: termos, error } = await supabase
      .from('termo_ciencia_regulamento')
      .select('*')
      .order('assinado_em', { ascending: false })
      .limit(200)

    if (!error && Array.isArray(termos)) {
      for (const t of termos) {
        items.push({
          id: `regulamento:${t.id || t.protocolo}`,
          modulo: 'gestao_pessoas',
          moduloLabel: 'Regulamento Interno',
          subTipo: 'termo_ciencia',
          protocolo: t.protocolo || String(t.id),
          titulo: `Termo de Ciência do Regulamento (${t.versao || 'v1'})`,
          pessoaNome: t.nome_completo || 'Colaborador',
          pessoaSecundaria: [t.cargo, t.departamento].filter(Boolean).join(' • '),
          documentoMascarado: maskDoc(t.cpf),
          valor: null,
          dataEmissao: safeIso(t.assinado_em),
          statusOriginal: 'assinado',
          verdict: 'autentico',
          verdictLabel: 'Ciência Registrada',
          verdictDetalhes: 'Termo de ciência do regulamento interno assinado.',
          hashPrincipal: t.protocolo || null,
          hashesExtras: t.protocolo ? [{ label: 'Protocolo', value: t.protocolo, status: 'ok' }] : [],
          integridadeCalculada: { verificado: true, integro: true, detalhe: 'Registro persistido.' },
          qrUrl: null,
          publicPortalUrl: null,
          ipAddress: t.ip_address || null,
          metadados: { ...t },
        })
      }
    }
  } catch {}

  return items
}

// ─── 9. Boletos Bancários (Validação Matemática + Títulos) ────────────────────
export async function validateBoletoCode(rawInput: string): Promise<BoletoValidationResult | null> {
  const digits = String(rawInput || '').replace(/\D/g, '')
  if (digits.length !== 44 && digits.length !== 47) return null

  const erros: string[] = []
  let codigoBarras44 = ''
  let linhaDigitavel47: string | null = null
  const camposLinhaValidos: BoletoValidationResult['camposLinhaValidos'] = []
  const tipoEntrada: BoletoValidationResult['tipoEntrada'] =
    digits.length === 47 ? 'linha_digitavel' : 'codigo_barras'

  if (digits.length === 47) {
    const c1Data = digits.slice(0, 9)
    const c1DvInf = digits[9]
    const c1DvCalc = String(calcDvMod10(c1Data))
    camposLinhaValidos.push({ campo: 1, valido: c1DvInf === c1DvCalc, informado: c1DvInf, calculado: c1DvCalc })
    if (c1DvInf !== c1DvCalc) erros.push(`DV do Campo 1 inválido (informado ${c1DvInf}, esperado ${c1DvCalc})`)

    const c2Data = digits.slice(10, 20)
    const c2DvInf = digits[20]
    const c2DvCalc = String(calcDvMod10(c2Data))
    camposLinhaValidos.push({ campo: 2, valido: c2DvInf === c2DvCalc, informado: c2DvInf, calculado: c2DvCalc })
    if (c2DvInf !== c2DvCalc) erros.push(`DV do Campo 2 inválido (informado ${c2DvInf}, esperado ${c2DvCalc})`)

    const c3Data = digits.slice(21, 31)
    const c3DvInf = digits[31]
    const c3DvCalc = String(calcDvMod10(c3Data))
    camposLinhaValidos.push({ campo: 3, valido: c3DvInf === c3DvCalc, informado: c3DvInf, calculado: c3DvCalc })
    if (c3DvInf !== c3DvCalc) erros.push(`DV do Campo 3 inválido (informado ${c3DvInf}, esperado ${c3DvCalc})`)

    const banco = digits.slice(0, 3)
    const moeda = digits[3]
    const dvGeral = digits[32]
    const fatorValor = digits.slice(33, 47)
    const campoLivre = digits.slice(4, 9) + digits.slice(10, 20) + digits.slice(21, 31)
    codigoBarras44 = `${banco}${moeda}${dvGeral}${fatorValor}${campoLivre}`
    try {
      linhaDigitavel47 = formatarLinhaDigitavel(digits)
    } catch {
      linhaDigitavel47 = digits
    }
  } else {
    codigoBarras44 = digits
    try {
      const linhaRaw = montarLinhaDigitavelItau(codigoBarras44)
      linhaDigitavel47 = formatarLinhaDigitavel(linhaRaw)
    } catch {
      linhaDigitavel47 = null
    }
  }

  const bancoCodigo = codigoBarras44.slice(0, 3)
  const moeda = codigoBarras44[3]
  const dvGeralInformado = codigoBarras44[4]
  const fatorVencimento = codigoBarras44.slice(5, 9)
  const valorCentavosStr = codigoBarras44.slice(9, 19)
  const campoLivre = codigoBarras44.slice(19, 44)

  const semDvGeral = codigoBarras44.slice(0, 4) + codigoBarras44.slice(5)
  const dvGeralCalculado = String(calcDvMod11(semDvGeral))
  const dvGeralValido = dvGeralInformado === dvGeralCalculado
  if (!dvGeralValido) {
    erros.push(`DV geral (Módulo 11) inválido (informado ${dvGeralInformado}, esperado ${dvGeralCalculado})`)
  }

  const valorNominal = Number(parseInt(valorCentavosStr, 10) || 0) / 100
  const dataVencimento = fatorVencimento === '0000' ? null : fatorParaData(fatorVencimento) || null

  let itauDetalhes: BoletoValidationResult['itauDetalhes'] = undefined
  if (bancoCodigo === '341' && campoLivre.length === 25) {
    const carteira = campoLivre.slice(0, 3)
    const nossoNumero = campoLivre.slice(3, 11)
    const dvNossoNumero = campoLivre[11]
    const agencia = campoLivre.slice(12, 16)
    const conta = campoLivre.slice(16, 21)
    const dacAgenciaConta = campoLivre[21]
    const expectedNnDv = String(calcDvNossoNumeroItau(nossoNumero, carteira))
    const dvNossoNumeroValido = dvNossoNumero === expectedNnDv
    if (!dvNossoNumeroValido) {
      erros.push(`DV do Nosso Número Itaú inválido (informado ${dvNossoNumero}, esperado ${expectedNnDv})`)
    }
    itauDetalhes = {
      carteira,
      nossoNumero,
      dvNossoNumero,
      dvNossoNumeroValido,
      agencia,
      conta,
      dacAgenciaConta,
    }
  }

  let tituloVinculado: BoletoValidationResult['tituloVinculado'] = null
  try {
    const supabase = getAdminClient()
    const { data: titulos } = await supabase
      .from('titulos')
      .select('id, aluno, responsavel, descricao, status, valor, vencimento, pagamento, dados')
      .limit(1000)

    const match = (titulos || []).find((t: any) => {
      const d = t.dados || {}
      const ldDigits = String(d.linhaDigitavel || d.linha_digitavel || '').replace(/\D/g, '')
      const cbDigits = String(d.codigoBarras || d.codigo_barras || '').replace(/\D/g, '')
      const nn = String(d.nossoNumero || d.nosso_numero || '').replace(/\D/g, '')
      return (
        (ldDigits && ldDigits === digits) ||
        (cbDigits && cbDigits === codigoBarras44) ||
        (itauDetalhes?.nossoNumero && nn && nn === itauDetalhes.nossoNumero)
      )
    })

    if (match) {
      tituloVinculado = {
        id: match.id,
        aluno: match.aluno || '',
        responsavel: match.responsavel || '',
        descricao: match.descricao || '',
        status: match.status || '',
        valor: Number(match.valor || 0),
        vencimento: match.vencimento || '',
        pagamento: match.pagamento || null,
      }
    }
  } catch {}

  const allCamposOk = camposLinhaValidos.every((c) => c.valido)

  return {
    valido: dvGeralValido && allCamposOk && (itauDetalhes ? itauDetalhes.dvNossoNumeroValido : true),
    tipoEntrada,
    digits,
    codigoBarras44,
    linhaDigitavel47,
    bancoCodigo,
    bancoNome: BANCOS_MAP[bancoCodigo] || `Banco ${bancoCodigo}`,
    moeda: moeda === '9' ? 'R$ (Real - Código 9)' : `Código ${moeda}`,
    dvGeralInformado,
    dvGeralCalculado,
    dvGeralValido,
    camposLinhaValidos,
    fatorVencimento,
    dataVencimento,
    valorNominal,
    campoLivre,
    itauDetalhes,
    erros,
    tituloVinculado,
  }
}

// ─── Carregamento Consolidado + KPIs + Busca Universal ────────────────────────
export async function loadAllValidationData(): Promise<{
  items: ValidationRecordItem[]
  stats: ValidationOverviewStats
  recentLogs: ValidationLogItem[]
}> {
  const supabase = getAdminClient()

  const [
    contratos,
    recibosRes,
    cobrancas,
    credimpacto,
    autorizacoes,
    irpfDocs,
    provas,
    gestaoPessoas,
    receiptLogsRes,
    auditLogsRes,
  ] = await Promise.all([
    loadContratosRecords(),
    loadRecibosRecords(),
    loadCobrancasRecords(),
    loadCredImpactoRecords(),
    loadAutorizacoesRecords(),
    loadIrpfAndDocsRecords(),
    loadProvasRecords(),
    loadGestaoPessoasRecords(),
    supabase
      .from('receipt_validation_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('logs_auditoria')
      .select('*')
      .eq('tabela_nome', 'validacao_administrativa')
      .order('data_hora', { ascending: false })
      .limit(50),
  ])

  const allItems = [
    ...contratos,
    ...recibosRes.items,
    ...cobrancas,
    ...credimpacto,
    ...autorizacoes,
    ...irpfDocs,
    ...provas,
    ...gestaoPessoas,
  ].sort((a, b) => new Date(b.dataEmissao || 0).getTime() - new Date(a.dataEmissao || 0).getTime())

  const moduleLabels: Array<{ key: Exclude<ValidationModuleKey, 'todos' | 'boletos'>; label: string }> = [
    { key: 'contratos', label: 'Matrícula Digital & Contratos' },
    { key: 'recibos', label: 'Recibos Financeiros' },
    { key: 'cobrancas', label: 'Cobranças Agenda Digital' },
    { key: 'credimpacto', label: 'CredImpacto' },
    { key: 'autorizacoes', label: 'Autorizações & Saída' },
    { key: 'irpf_docs', label: 'IRPF & Docs Escolares' },
    { key: 'provas', label: 'Provas Online' },
    { key: 'gestao_pessoas', label: 'Gestão de Pessoas' },
  ]

  const porModulo: ModuleHealthSummary[] = moduleLabels.map(({ key, label }) => {
    const subset = allItems.filter((i) => i.modulo === key)
    const validos = subset.filter((i) => i.verdict === 'autentico').length
    const pendentes = subset.filter((i) => i.verdict === 'pendente').length
    const alertas = subset.filter((i) =>
      ['cancelado', 'estornado', 'substituido', 'inconsistente', 'adulterado'].includes(i.verdict)
    ).length
    return { modulo: key, label, total: subset.length, validos, pendentes, alertas }
  })

  const totalValidos = porModulo.reduce((s, m) => s + m.validos, 0)
  const totalPendentes = porModulo.reduce((s, m) => s + m.pendentes, 0)
  const totalAlertas = porModulo.reduce((s, m) => s + m.alertas, 0)

  const recentLogs: ValidationLogItem[] = [
    ...((receiptLogsRes.data || []) as any[]).map((l) => ({
      id: `rl:${l.id}`,
      origem: 'recibos' as const,
      codigo: l.validation_token || l.baixa_id || '—',
      status: l.result_status || 'info',
      mensagem: l.result_message || '',
      ip: l.ip_address || '',
      usuario: l.validation_origin === 'publica' ? 'Consulta Pública (QR)' : l.validated_by_user_id || 'Interno',
      dataHora: safeIso(l.created_at),
    })),
    ...((auditLogsRes.data || []) as any[]).map((l) => ({
      id: `al:${l.id}`,
      origem: 'auditoria' as const,
      codigo: l.registro_id || '—',
      status: l.dados_novos?.verdict || l.acao || 'info',
      mensagem: l.dados_novos?.mensagem || 'Consulta administrativa executada',
      ip: l.dados_novos?.ip || '',
      usuario: l.dados_novos?.usuario || l.usuario_id || 'Equipe',
      dataHora: safeIso(l.data_hora),
    })),
  ].sort((a, b) => new Date(b.dataHora || 0).getTime() - new Date(a.dataHora || 0).getTime())

  const stats: ValidationOverviewStats = {
    totalRegistros: allItems.length,
    totalValidos,
    totalPendentes,
    totalAlertas,
    titulosPagosSemRecibo: recibosRes.titulosPagosSemRecibo,
    totalValidacoesPublicas: (receiptLogsRes.data || []).length,
    porModulo,
  }

  return { items: allItems, stats, recentLogs }
}

export function matchItemSearchQuery(item: ValidationRecordItem, rawQuery: string): boolean {
  const needle = normalizeSearchToken(rawQuery)
  if (!needle) return true
  const needleNoHash = needle.replace(/^#/, '')

  const candidates: string[] = [
    item.protocolo,
    item.hashPrincipal || '',
    item.id,
    item.titulo,
    item.moduloLabel,
    item.pessoaNome,
    item.pessoaSecundaria,
    item.documentoMascarado,
    ...item.hashesExtras.map((h) => h.value),
    String(item.metadados?.rawId || ''),
    String(item.metadados?.tokenAssinatura || ''),
    String(item.metadados?.validation_token || ''),
    String(item.metadados?.baixa_id || ''),
    String(item.metadados?.cobranca_id || ''),
    String(item.metadados?.comunicadoId || ''),
    String(item.metadados?.autorizacaoId || ''),
    String(item.metadados?.asaas_payment_id || ''),
    String(item.metadados?.asaas_customer_id || ''),
    String(item.metadados?.destinatario_id || ''),
    String(item.metadados?.codigoOperacao || ''),
    String(item.metadados?.codigoVerificacaoAssinatura || ''),
    String(item.metadados?.tentativaId || ''),
    String(item.metadados?.omrCode || ''),
    String(item.metadados?.gabCode || ''),
  ]
    .filter(Boolean)
    .map((s) => normalizeSearchToken(String(s)))

  return candidates.some((c) => {
    if (!c) return false
    const cNoHash = c.replace(/^#/, '')
    if (c === needle || cNoHash === needleNoHash) return true
    if (needleNoHash.length >= 3 && (c.includes(needle) || cNoHash.includes(needleNoHash))) return true
    return false
  })
}

/**
 * Parser inteligente para qualquer QR Code, URL, código de protocolo, hash SHA-256, token ou boleto.
 */
export async function smartVerifyInput(rawQuery: string): Promise<{
  queryNormalized: string
  detectedKind: string
  matches: ValidationRecordItem[]
  boletoAnalysis: BoletoValidationResult | null
  warningMessage: string | null
}> {
  const trimmed = String(rawQuery || '').trim()
  let extractedTokenOrCode = trimmed
  let extractedSig: string | null = null
  let detectedKind = 'busca_geral'
  let warningMessage: string | null = null

  // 1. Detectar se é URL completa ou caminho de QR Code
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) {
    try {
      const parsedUrl = new URL(trimmed.startsWith('/') ? `https://local.host${trimmed}` : trimmed)
      const path = parsedUrl.pathname
      extractedSig = parsedUrl.searchParams.get('sig')

      const mAssinatura = path.match(/\/validar-assinatura\/([^/]+)/i)
      const mAssinar = path.match(/\/assinar\/([^/]+)/i)
      const mRecibo = path.match(/\/recibo\/validar\/([^/]+)/i)
      const mCobranca = path.match(/\/recibo\/cobranca\/([^/]+)/i)
      const mLegacy = path.match(/\/validar\/([^/]+)/i)

      if (mAssinatura) {
        extractedTokenOrCode = decodeURIComponent(mAssinatura[1])
        detectedKind = 'url_validar_assinatura'
      } else if (mAssinar) {
        extractedTokenOrCode = decodeURIComponent(mAssinar[1])
        detectedKind = 'url_portal_assinatura'
      } else if (mRecibo) {
        extractedTokenOrCode = decodeURIComponent(mRecibo[1])
        detectedKind = 'url_recibo_validar'
      } else if (mCobranca) {
        extractedTokenOrCode = decodeURIComponent(mCobranca[1])
        detectedKind = 'url_recibo_cobranca'
      } else if (mLegacy) {
        extractedTokenOrCode = decodeURIComponent(mLegacy[1])
        detectedKind = 'url_recibo_legado'
        warningMessage =
          'Link no formato legado (impacto-edu.com/validar/...). Buscando correspondência na base persistida; recibos emitidos antes da integração precisam de backfill ou reemissão.'
      }
    } catch {}
  }

  // 2. Verificar se é Boleto (44 ou 47 dígitos numéricos)
  const digitsOnly = extractedTokenOrCode.replace(/\D/g, '')
  let boletoAnalysis: BoletoValidationResult | null = null
  if (
    (digitsOnly.length === 44 || digitsOnly.length === 47) &&
    /^[\d.\s-]+$/.test(extractedTokenOrCode)
  ) {
    detectedKind = 'boleto_bancario'
    boletoAnalysis = await validateBoletoCode(extractedTokenOrCode)
  }

  // 3. Carregar base real e fazer match abrangente em todos os módulos
  const { items } = await loadAllValidationData()
  const matches = items.filter(
    (item) =>
      matchItemSearchQuery(item, extractedTokenOrCode) ||
      (trimmed !== extractedTokenOrCode && matchItemSearchQuery(item, trimmed))
  )

  if (detectedKind === 'busca_geral' && matches.length > 0) {
    if (/^IMP-AUT-/i.test(extractedTokenOrCode)) detectedKind = 'autorizacao_digital'
    else if (/^IMP-SAIDA-/i.test(extractedTokenOrCode)) detectedKind = 'autorizacao_saida_sozinho'
    else if (/^IMP-IRPF-/i.test(extractedTokenOrCode)) detectedKind = 'declaracao_irpf'
    else if (/^IMP-DOC-/i.test(extractedTokenOrCode)) detectedKind = 'documento_escolar'
    else if (/^IMP-PRV-/i.test(extractedTokenOrCode)) detectedKind = 'prova_online'
    else if (/^IMP-\d{4}-/i.test(extractedTokenOrCode)) detectedKind = 'contrato_matricula_digital'
    else if (/^REC-\d{4}-/i.test(extractedTokenOrCode)) detectedKind = 'recibo_financeiro'
    else if (/^#?FORM-/i.test(extractedTokenOrCode)) detectedKind = 'formulario_gestao_pessoas'
    else if (/^[a-f0-9]{64}$/i.test(extractedTokenOrCode)) detectedKind = 'hash_sha256'
  }

  // 4. Verificação especial HMAC-SHA256 para URL /recibo/cobranca/{id}?sig=...
  if (detectedKind === 'url_recibo_cobranca' && extractedSig) {
    const isHmacValid = verifyCobrancaReceiptToken(extractedTokenOrCode, extractedSig)
    if (!isHmacValid) {
      warningMessage =
        'ALERTA DE SEGURANÇA: A assinatura HMAC-SHA256 (?sig=...) deste link de comprovante de cobrança é INVÁLIDA ou foi adulterada!'
      for (const m of matches) {
        m.verdict = 'adulterado'
        m.verdictLabel = 'Link HMAC Adulterado'
        m.verdictDetalhes = 'A assinatura ?sig= informada na URL não confere com o HMAC-SHA256 do servidor.'
        m.integridadeCalculada = {
          verificado: true,
          integro: false,
          detalhe: 'Assinatura HMAC-SHA256 rejeitada por timingSafeEqual.',
        }
      }
    }
  }

  // 5. Diagnóstico específico se código IMP-IRPF- não foi encontrado ainda
  if (matches.length === 0 && /^IMP-IRPF-\d{4}-/i.test(extractedTokenOrCode)) {
    detectedKind = 'irpf_nao_registrado'
    warningMessage =
      'Código no formato de Declaração IRPF, porém não localizado no log persistido de emissões. Gere ou visualize novamente a declaração em Administrativo > Declaração IRPF para registrar o selo SHA-256.'
  }

  return {
    queryNormalized: extractedTokenOrCode,
    detectedKind,
    matches,
    boletoAnalysis,
    warningMessage,
  }
}

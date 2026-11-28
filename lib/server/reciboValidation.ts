import { createHash } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

export interface FinancialReceiptHashInput {
  id: string
  validation_token: string
  baixa_id: string
  paid_amount: number | string
  payment_date: string | null
}

/**
 * Normaliza datas para YYYY-MM-DD aceito pela coluna DATE do PostgreSQL.
 */
export function normalizePaymentDateIso(raw?: string | null): string | null {
  const clean = String(raw || '').trim()
  if (!clean) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(clean)) return clean.slice(0, 10)
  const brMatch = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`
  const parsed = new Date(clean)
  if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  return null
}

/**
 * Calcula o hash SHA-256 oficial do recibo financeiro.
 */
export function generateReceiptValidationHash(data: FinancialReceiptHashInput): string {
  const content = `${data.id}|${data.validation_token}|${data.baixa_id}|${data.paid_amount}|${data.payment_date || ''}`
  return createHash('sha256').update(content).digest('hex')
}

/**
 * Verifica o hash armazenado considerando eventuais diferenças de formatação numérica do driver (ex: 100 vs "100.00").
 */
export function verifyReceiptHashIntegrity(receipt: any): {
  valid: boolean
  expectedHash: string
} {
  const numericAmount = Number(receipt.paid_amount ?? 0)
  const datePart = receipt.payment_date ? String(receipt.payment_date).slice(0, 10) : ''

  const expectedPrimary = generateReceiptValidationHash({
    id: receipt.id,
    validation_token: receipt.validation_token,
    baixa_id: receipt.baixa_id,
    paid_amount: numericAmount,
    payment_date: datePart || null,
  })

  if (receipt.validation_hash === expectedPrimary) {
    return { valid: true, expectedHash: expectedPrimary }
  }

  const expectedRaw = generateReceiptValidationHash({
    id: receipt.id,
    validation_token: receipt.validation_token,
    baixa_id: receipt.baixa_id,
    paid_amount: receipt.paid_amount,
    payment_date: receipt.payment_date || null,
  })

  return {
    valid: receipt.validation_hash === expectedRaw,
    expectedHash: expectedPrimary,
  }
}

export interface BaixaCrossCheckResult {
  found: boolean
  consistent: boolean
  source: 'titulos' | 'movimentacoes_caixa' | 'contas_pagar' | 'nao_localizada'
  details?: string
}

/**
 * Confere a baixa associada ao recibo em todas as fontes financeiras reais do ERP:
 * - tabela `titulos`
 * - chave `fin_movimentacoes_caixa_v1` em `configuracoes`
 * - chave `fin_contas_pagar_v1` em `configuracoes`
 */
export async function crossCheckReceiptBaixa(
  supabase: SupabaseClient,
  baixaId: string
): Promise<BaixaCrossCheckResult> {
  const cleanBaixa = String(baixaId || '').trim()
  if (!cleanBaixa) {
    return { found: false, consistent: true, source: 'nao_localizada', details: 'Sem baixa vinculada' }
  }

  // 1. Títulos (Contas a Receber) — busca por UUID ou por código/lote
  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanBaixa)
    let titulo: any = null
    if (isUuid) {
      const { data } = await supabase
        .from('titulos')
        .select('id, status, valor, pagamento, metodo, aluno')
        .eq('id', cleanBaixa)
        .maybeSingle()
      titulo = data
    } else {
      const safeVal = cleanBaixa.replace(/[^A-Za-z0-9_.:-]/g, '')
      if (safeVal) {
        const { data } = await supabase
          .from('titulos')
          .select('id, status, valor, pagamento, metodo, aluno')
          .or(`dados->>codigo.eq.${safeVal},dados->>codBaixa.eq.${safeVal}`)
          .limit(1)
          .maybeSingle()
        titulo = data
      }
    }

    if (titulo) {
      const st = String(titulo.status || '').trim().toLowerCase()
      const isPaid = st === 'pago' || st === 'liquidado'
      return {
        found: true,
        consistent: isPaid,
        source: 'titulos',
        details: isPaid ? 'Título liquidado' : `Título com status '${titulo.status}' (esperado: pago)`,
      }
    }
  } catch {}

  // 2. Movimentações de Caixa (`fin_movimentacoes_caixa_v1`) e Contas a Pagar (`fin_contas_pagar_v1`)
  try {
    const { data: cfgRows } = await supabase
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', ['fin_movimentacoes_caixa_v1', 'fin_contas_pagar_v1'])

    for (const row of cfgRows || []) {
      const list = Array.isArray(row.valor) ? row.valor : []
      if (row.chave === 'fin_movimentacoes_caixa_v1') {
        const cleanNum = cleanBaixa.replace(/^LCTO-/i, '')
        const mov = list.find(
          (m: any) =>
            m &&
            (String(m.id || '') === cleanBaixa ||
              String(m.codigoLcto || '') === cleanBaixa ||
              String(m.codigoLcto || '') === cleanNum ||
              String(m.codBaixa || '') === cleanBaixa)
        )
        if (mov) {
          const isEstornado = Boolean(mov.estornado || String(mov.status || '').toLowerCase() === 'estornado')
          return {
            found: true,
            consistent: !isEstornado,
            source: 'movimentacoes_caixa',
            details: isEstornado ? 'Movimentação estornada no caixa' : 'Lançamento confirmado no caixa',
          }
        }
      }

      if (row.chave === 'fin_contas_pagar_v1') {
        const cp = list.find(
          (c: any) =>
            c &&
            (String(c.id || '') === cleanBaixa || String(c.codigo || '') === cleanBaixa)
        )
        if (cp) {
          const st = String(cp.status || '').trim().toLowerCase()
          const isPaid = st === 'pago' || st === 'liquidado'
          return {
            found: true,
            consistent: isPaid,
            source: 'contas_pagar',
            details: isPaid ? 'Conta a pagar liquidada' : `Conta a pagar com status '${cp.status}'`,
          }
        }
      }
    }
  } catch {}

  return {
    found: false,
    consistent: false,
    source: 'nao_localizada',
    details: 'Baixa associada não localizada nas tabelas financeiras',
  }
}

export function maskReceiptDocument(doc: string | null | undefined): string {
  if (!doc) return '—'
  if (doc.includes('*')) return doc
  const clean = doc.replace(/\D/g, '')
  if (clean.length === 11) return `***.***.${clean.slice(6, 9)}-**`
  if (clean.length === 14) return `**.***.${clean.slice(5, 8)}/${clean.slice(8, 12)}-**`
  return doc.slice(0, 3) + '***'
}

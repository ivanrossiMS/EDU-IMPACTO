/**
 * lib/isaac.ts
 * Cliente HTTP seguro para a API do Isaac Escola.
 * Executa EXCLUSIVAMENTE no servidor (Next.js API Routes / Server Actions).
 * A ISAAC_API_KEY nunca é exposta ao browser.
 */

const ISAAC_API_URL = process.env.ISAAC_API_URL || 'https://api.olaisaac.io/v2'
const ISAAC_API_KEY = process.env.ISAAC_API_KEY

// ─── Types ──────────────────────────────────────────────────────────────────

export type IsaacInstallmentStatus =
  | 'OPEN'
  | 'PAID'
  | 'OVERDUE'
  | 'CANCELED'
  | 'AGGLUTINATED'
  | 'RENEGOTIATED'

export interface IsaacDiscount {
  days_before_due_date: number
  amount: number
  description: string
  internal_discount: boolean
}

export interface IsaacInstallment {
  id: string
  created_at: string
  updated_at: string
  external_id: string
  description: string
  type: 'TUITION' | 'ENROLLMENT' | 'MATERIAL' | 'OTHER'
  base_amount: number
  due_date: string
  paid_date: string | null
  competence_date: string
  amount_including_scholarship: number
  payable_amount: number
  minimum_amount: number
  reference_year: string
  penalty_and_interest_paid: number
  paid_value: number
  late_payment_fee_paid: number
  late_payment_interest_paid: number
  discounts: IsaacDiscount[]
  status: IsaacInstallmentStatus
  status_details: any
  school_id: string
  contract_id: string
  product: { id: string; external_id: string }
  guardian: {
    id: string
    name: string
    tax_id: string
    external_id: string
  }
  student: {
    id: string
    name: string
    external_id: string
  }
  active_receivables: IsaacReceivable[] | null
  academic_period: string
  accrual_scope: string
}

export interface IsaacReceivable {
  id: string
  checkout_url?: string
  bank_slip_url?: string
  pix_qr_code?: string
  pix_key?: string
  due_date?: string
  paid_date?: string | null
  amount?: number
  status?: string
  payment_source?: string | null
  payment_method?: string | null
}

export interface IsaacListResponse<T> {
  data: { items: T[] }
  pagination: {
    per_page: number
    page: number
    total: number
  }
}

// ─── Core Request ────────────────────────────────────────────────────────────

const ISAAC_REQUEST_TIMEOUT_MS = 15_000

async function parseJsonSafe(response: Response): Promise<any> {
  const raw = await response.text()
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export async function isaacRequest<T = any>(
  endpoint: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET',
  body?: Record<string, any>
): Promise<T> {
  const apiKey = process.env.ISAAC_API_KEY || ISAAC_API_KEY
  const apiUrl = process.env.ISAAC_API_URL || ISAAC_API_URL || 'https://api.olaisaac.io/v2'

  if (!apiKey) {
    throw new Error('ISAAC_API_KEY não configurada no ambiente do servidor.')
  }

  const url = `${apiUrl}${endpoint}`
  const maxAttempts = method === 'GET' ? 3 : 1

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const options: RequestInit = {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      // Sem cache — dados financeiros devem ser sempre frescos
      cache: 'no-store',
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(ISAAC_REQUEST_TIMEOUT_MS)
        : undefined,
    }

    if (body && method !== 'GET') {
      options.body = JSON.stringify(body)
    }

    try {
      const response = await fetch(url, options)

      if (!response.ok) {
        const isRetryableStatus = [429, 500, 502, 503, 504].includes(response.status)
        if (method === 'GET' && attempt < maxAttempts && isRetryableStatus) {
          await new Promise((r) => setTimeout(r, attempt * 350))
          continue
        }

        let message = `Isaac API Error ${response.status}: ${response.statusText}`
        const errData = await parseJsonSafe(response)
        if (errData?.errors?.length) {
          message = errData.errors.map((e: any) => e.message || e.description).join(', ')
        }
        throw new Error(message)
      }

      const data = await parseJsonSafe(response)
      if (data === null) {
        if (method === 'GET' && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, attempt * 350))
          continue
        }
        throw new Error('Resposta inválida recebida da API do Isaac.')
      }

      return data as T
    } catch (err: any) {
      const isLastAttempt = attempt >= maxAttempts
      const errMsg = String(err?.message || '').toLowerCase()
      const isTransient =
        err?.name === 'TimeoutError' ||
        err?.name === 'AbortError' ||
        errMsg.includes('fetch failed') ||
        errMsg.includes('network') ||
        errMsg.includes('socket') ||
        errMsg.includes('econnreset') ||
        errMsg.includes('etimedout')

      if (method === 'GET' && !isLastAttempt && isTransient) {
        await new Promise((r) => setTimeout(r, attempt * 350))
        continue
      }
      throw err
    }
  }

  throw new Error('Falha ao consultar a API do Isaac.')
}

// ─── Domain Helpers ──────────────────────────────────────────────────────────

export interface FetchInstallmentsParams {
  /** ID do responsável no Supabase (= external_id do guardian no Isaac) */
  guardianExternalId: string
  /** Filtro de status. Omitir = todos */
  status?: IsaacInstallmentStatus | IsaacInstallmentStatus[]
  /** Ano de referência (ex: "2026") */
  referenceYear?: string
  page?: number
  perPage?: number
}

/**
 * Busca as parcelas/faturas de um responsável específico.
 * Filtragem por guardian.external_id (= id na tabela responsaveis do Supabase).
 */
export async function fetchInstallmentsByGuardian(
  params: FetchInstallmentsParams
): Promise<IsaacListResponse<IsaacInstallment>> {
  const {
    guardianExternalId,
    status,
    referenceYear,
    page = 0,
    perPage = 100,
  } = params

  const qs = new URLSearchParams()
  qs.set('page', String(page))
  qs.set('per_page', String(perPage))

  if (referenceYear) qs.set('reference_year', referenceYear)
  qs.set('include_active_receivables', 'true')

  // Isaac aceita múltiplos status via query repetida: ?status=OPEN&status=OVERDUE
  if (status) {
    const statuses = Array.isArray(status) ? status : [status]
    statuses.forEach((s) => qs.append('status', s))
  }

  const result = await isaacRequest<IsaacListResponse<IsaacInstallment>>(
    `/consolidated-installments?${qs.toString()}`
  )

  // Filtra client-side pelo guardian.external_id (a API não aceita esse filtro direto)
  if (result?.data?.items) {
    result.data.items = result.data.items.filter(
      (item) => item.guardian?.external_id === guardianExternalId
    )
  }

  return result
}

// ─── Formatting Utilities ────────────────────────────────────────────────────

/** Converte centavos (int) em reais formatados: ex. 169500 → "R$ 1.695,00" */
export function formatIsaacAmount(centavos: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(centavos / 100)
}

/** Retorna o valor efetivo a pagar (payable_amount ou minimum_amount) em centavos */
export function getEffectiveAmount(installment: IsaacInstallment): number {
  return installment.payable_amount > 0
    ? installment.payable_amount
    : installment.minimum_amount
}

/**
 * Retorna a data de vencimento efetiva da parcela no formato YYYY-MM-DD.
 * 
 * Regra de Ouro da API Isaac:
 * 1. Se houver `active_receivables` com `due_date`, esta é a data real da fatura/boleto emitida
 *    ao pagador (considerando negociações de dia de vencimento, prorrogações da secretaria e
 *    ajuste automático de dias não úteis/bancários do Isaac).
 * 2. Caso contrário, recai sobre `installment.due_date` (data original base do contrato).
 */
export function getEffectiveDueDate(installment: {
  due_date?: string | null
  active_receivables?: Array<{ due_date?: string | null; status?: string | null }> | null
}): string {
  if (Array.isArray(installment?.active_receivables) && installment.active_receivables.length > 0) {
    const validRec = installment.active_receivables.find(
      (r) => r && r.status !== 'CANCELED' && Boolean(r.due_date)
    ) || installment.active_receivables[0]

    if (validRec?.due_date && typeof validRec.due_date === 'string') {
      const clean = validRec.due_date.split('T')[0].trim()
      if (clean) return clean
    }
  }

  if (installment?.due_date && typeof installment.due_date === 'string') {
    return installment.due_date.split('T')[0].trim()
  }
  return ''
}

/**
 * Retorna a data de HOJE no fuso horário oficial de Brasília (America/Sao_Paulo)
 * no formato 'YYYY-MM-DD'.
 */
export function getTodayDateStrBrasilia(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

/**
 * Avalia se uma parcela do Isaac está estritamente vencida (inadimplente).
 * 
 * Regras:
 * - Parcela com status 'PAID', 'CANCELED', 'AGGLUTINATED' ou 'RENEGOTIATED' NUNCA está vencida.
 * - Parcela com status 'OVERDUE' está vencida.
 * - Parcela com status 'OPEN':
 *   - Vence hoje (effectiveDueDate === today): NÃO está vencida (está no dia do vencimento).
 *   - effectiveDueDate < today: ESTÁ vencida.
 *   - effectiveDueDate > today: A VENCER (futura).
 */
export function isInstallmentOverdue(
  installment: {
    status?: string | null
    due_date?: string | null
    active_receivables?: Array<{ due_date?: string | null; status?: string | null }> | null
  },
  todayStr: string = getTodayDateStrBrasilia()
): boolean {
  const status = String(installment?.status || '').toUpperCase()
  if (['PAID', 'CANCELED', 'AGGLUTINATED', 'RENEGOTIATED'].includes(status)) {
    return false
  }
  if (status === 'OVERDUE') return true
  if (status === 'OPEN') {
    const dueDate = getEffectiveDueDate(installment)
    return Boolean(dueDate && dueDate < todayStr)
  }
  return false
}

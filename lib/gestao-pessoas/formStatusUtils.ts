import { GPForm } from './formulariosTypes'

export const FORM_TIMEZONE = 'America/Campo_Grande'
// America/Campo_Grande é permanentemente UTC-04:00 (sem horário de verão)
const CAMPO_GRANDE_OFFSET = '-04:00'

/**
 * Converte a string da data limite (YYYY-MM-DD ou ISO) para timestamp UTC (ms)
 * referente ao último milissegundo do dia no fuso horário America/Campo_Grande.
 */
export function parseFormDeadlineEndMs(deadline?: string | null): number | null {
  if (!deadline || typeof deadline !== 'string') return null
  const trimmed = deadline.trim()
  if (!trimmed) return null

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const dt = new Date(`${trimmed}T23:59:59.999${CAMPO_GRANDE_OFFSET}`)
    return Number.isNaN(dt.getTime()) ? null : dt.getTime()
  }

  const withTz =
    trimmed.includes('T') && !trimmed.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(trimmed)
      ? `${trimmed}${CAMPO_GRANDE_OFFSET}`
      : trimmed
  const dt = new Date(withTz)
  return Number.isNaN(dt.getTime()) ? null : dt.getTime()
}

export function isFormDeadlineExpired(
  deadline?: string | null,
  nowMs: number = Date.now()
): boolean {
  const endMs = parseFormDeadlineEndMs(deadline)
  if (endMs === null) return false
  return nowMs > endMs
}

export function formatFormDeadlinePtBr(deadline?: string | null): string {
  if (!deadline || typeof deadline !== 'string') return ''
  const trimmed = deadline.trim()
  if (!trimmed) return ''

  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (ymdMatch) {
    return `${ymdMatch[3]}/${ymdMatch[2]}/${ymdMatch[1]}`
  }

  const dt = new Date(trimmed)
  if (Number.isNaN(dt.getTime())) return trimmed
  return dt.toLocaleDateString('pt-BR', { timeZone: FORM_TIMEZONE })
}

export type FormClosureReason = 'deadline_expired' | 'status_encerrado' | 'status_rascunho'

export interface FormClosureState {
  isClosed: boolean
  isAcceptingResponses: boolean
  isDeadlineExpired: boolean
  effectiveStatus: 'ativo' | 'rascunho' | 'encerrado'
  reason: FormClosureReason | null
  formattedDeadline: string
  message: string
}

/**
 * Avalia de forma unificada se um formulário está aceitando novas respostas / edições pelo link,
 * considerando tanto o status manual quanto a Data Limite de Encerramento (America/Campo_Grande).
 */
export function getFormClosureState(
  form: Pick<GPForm, 'status' | 'settings'>,
  nowMs: number = Date.now()
): FormClosureState {
  const deadline = form.settings?.deadline
  const isDeadlineExpired = isFormDeadlineExpired(deadline, nowMs)
  const formattedDeadline = formatFormDeadlinePtBr(deadline)
  const isPublicForm = Boolean(
    form.settings?.publicLink || form.settings?.requireLogin === false
  )

  if (form.status === 'encerrado') {
    return {
      isClosed: true,
      isAcceptingResponses: false,
      isDeadlineExpired,
      effectiveStatus: 'encerrado',
      reason: 'status_encerrado',
      formattedDeadline,
      message: 'Este formulário foi encerrado e não está mais aceitando respostas.',
    }
  }

  if (isDeadlineExpired) {
    return {
      isClosed: true,
      isAcceptingResponses: false,
      isDeadlineExpired: true,
      effectiveStatus: 'encerrado',
      reason: 'deadline_expired',
      formattedDeadline,
      message: formattedDeadline
        ? `O prazo limite para responder a este formulário encerrou em ${formattedDeadline}.`
        : 'O prazo para responder a este formulário já foi encerrado.',
    }
  }

  if (form.status === 'rascunho' && !isPublicForm) {
    return {
      isClosed: true,
      isAcceptingResponses: false,
      isDeadlineExpired: false,
      effectiveStatus: 'rascunho',
      reason: 'status_rascunho',
      formattedDeadline,
      message: 'Este formulário ainda está em rascunho e não está aberto para respostas.',
    }
  }

  return {
    isClosed: false,
    isAcceptingResponses: true,
    isDeadlineExpired: false,
    effectiveStatus: form.status === 'rascunho' ? 'ativo' : form.status,
    reason: null,
    formattedDeadline,
    message: '',
  }
}

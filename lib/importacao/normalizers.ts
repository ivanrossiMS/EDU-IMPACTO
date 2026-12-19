export const ALL_WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sab'] as const
export const SCHOOL_WEEKDAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'] as const

export function resolveRetiradaConfig(
  parsedRet: boolean | undefined,
  isNewResp: boolean,
  existing?: { proibido?: boolean | null; dias_acesso?: unknown; diasAcesso?: unknown } | null
): { proibido: boolean; dias_acesso: string[]; autorizacao_retirada: boolean } | null {
  if (parsedRet === true) {
    return {
      proibido: false,
      dias_acesso: [...SCHOOL_WEEKDAYS],
      autorizacao_retirada: true,
    }
  }
  if (parsedRet === false) {
    return {
      proibido: true,
      dias_acesso: [],
      autorizacao_retirada: false,
    }
  }
  if (isNewResp) {
    return {
      proibido: false,
      dias_acesso: [...SCHOOL_WEEKDAYS],
      autorizacao_retirada: true,
    }
  }
  if (existing && !existing.proibido) {
    const curDays = Array.isArray(existing.dias_acesso)
      ? existing.dias_acesso
      : Array.isArray(existing.diasAcesso)
        ? existing.diasAcesso
        : []
    if (curDays.length === 0) {
      return {
        proibido: false,
        dias_acesso: [...SCHOOL_WEEKDAYS],
        autorizacao_retirada: true,
      }
    }
  }
  return null
}

export const CANONICAL_PARENTESCO_VALUES = [
  'mae',
  'pai',
  'responsavel_legal',
  'padrasto',
  'madrasta',
  'avo',
  'tio',
  'irmao',
  'outro',
] as const

export type CanonicalParentesco = (typeof CANONICAL_PARENTESCO_VALUES)[number]

const PARENTESCO_LABELS: Record<string, string> = {
  mae: 'Mãe',
  pai: 'Pai',
  responsavel_legal: 'Resp. Legal',
  padrasto: 'Padrasto',
  madrasta: 'Madrasta',
  avo: 'Avô / Avó',
  tio: 'Tio / Tia',
  irmao: 'Irmão / Irmã',
  outro: 'Outro',
}

export function cleanText(val: unknown): string {
  if (val === undefined || val === null) return ''
  return String(val)
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function cleanIdString(val: unknown): string {
  if (val === undefined || val === null) return ''
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return ''
    return Number.isInteger(val) ? String(val) : String(val).replace(/\.0+$/, '')
  }
  const s = cleanText(val).replace(/\.0+$/, '')
  if (!s) return ''
  const lower = s.toLowerCase()
  if (['null', 'undefined', 'n/a', 'na', '-', '—', 'none', 'nenhum'].includes(lower)) {
    return ''
  }
  return s
}

export function normalizeCompare(val: unknown): string {
  const s = cleanText(val)
  if (!s) return ''
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function normalizeCompareTight(val: unknown): string {
  return normalizeCompare(val).replace(/[^a-z0-9]/g, '')
}

export function cleanDigits(val: unknown): string {
  if (val === undefined || val === null) return ''
  return String(val).replace(/\D/g, '')
}

export function formatCpf(val: unknown): string {
  const digits = cleanDigits(val)
  if (digits.length !== 11) return cleanText(val)
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`
}

export function isValidCpfCheckDigits(val: unknown): boolean {
  const n = cleanDigits(val)
  if (!n) return true
  if (n.length !== 11 || /^(\d)\1+$/.test(n)) return false
  let d1 = 0
  let d2 = 0
  for (let i = 0; i < 9; i++) d1 += Number(n[i]) * (10 - i)
  d1 = ((d1 * 10) % 11) % 10
  for (let i = 0; i < 10; i++) d2 += Number(n[i]) * (11 - i)
  d2 = ((d2 * 10) % 11) % 10
  return d1 === Number(n[9]) && d2 === Number(n[10])
}

export function formatPhone(val: unknown): string {
  const digits = cleanDigits(val)
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6, 10)}`
  }
  return cleanText(val)
}

export function parsePortugueseBoolean(val: unknown): boolean | undefined {
  if (val === undefined || val === null) return undefined
  if (typeof val === 'boolean') return val
  if (typeof val === 'number') {
    if (val === 1) return true
    if (val === 0) return false
  }
  const norm = normalizeCompare(val)
  if (!norm) return undefined
  if (['sim', 's', 'true', '1', 'yes', 'y', 'x', 'ativo', 'ativa', 'matriculado', 'matriculada', 'liberado', 'autorizado', 'ok'].includes(norm)) {
    return true
  }
  if (['nao', 'n', 'false', '0', 'no', 'inativo', 'inativa', 'bloqueado', 'proibido', 'negado', 'desautorizado'].includes(norm)) {
    return false
  }
  return undefined
}

export function parseStudentStatus(val: unknown): 'matriculado' | 'inativo' | undefined {
  if (val === undefined || val === null) return undefined
  if (typeof val === 'boolean') return val ? 'matriculado' : 'inativo'
  if (typeof val === 'number') {
    if (val === 1) return 'matriculado'
    if (val === 0) return 'inativo'
  }
  const norm = normalizeCompare(val)
  if (!norm) return undefined
  if (
    ['nao', 'n', 'false', '0', 'no', 'inativo', 'inativa', 'transferido', 'transferida', 'cancelado', 'cancelada', 'desistente', 'trancado', 'trancada', 'evadido', 'evadida'].includes(norm)
  ) {
    return 'inativo'
  }
  if (
    ['sim', 's', 'true', '1', 'yes', 'ativo', 'ativa', 'matriculado', 'matriculada', 'cursando', 'regular'].includes(norm)
  ) {
    return 'matriculado'
  }
  return undefined
}

export function normalizeParentesco(val: unknown, fallback: string = ''): string {
  const norm = normalizeCompare(val)
  if (!norm) return fallback ? normalizeParentesco(fallback, 'outro') : ''

  if (
    norm === 'mae' ||
    norm === 'genitora' ||
    norm === 'maternidade' ||
    norm === 'resp 1' ||
    norm === 'filiacao 1' ||
    norm === 'filiacao mae' ||
    norm.startsWith('mae ') ||
    norm.includes('mae /')
  ) {
    return 'mae'
  }
  if (
    norm === 'pai' ||
    norm === 'genitor' ||
    norm === 'paternidade' ||
    norm === 'resp 2' ||
    norm === 'filiacao 2' ||
    norm === 'filiacao pai' ||
    norm.startsWith('pai ') ||
    norm.includes('pai /')
  ) {
    return 'pai'
  }
  if (
    norm === 'responsavel legal' ||
    norm === 'responsavel_legal' ||
    norm === 'resp legal' ||
    norm.includes('responsavel legal') ||
    norm.includes('tutor') ||
    norm.includes('guardi') ||
    norm.includes('curador')
  ) {
    return 'responsavel_legal'
  }
  if (norm === 'padrasto' || norm.includes('padrasto')) {
    return 'padrasto'
  }
  if (norm === 'madrasta' || norm.includes('madrasta')) {
    return 'madrasta'
  }
  if (
    norm === 'avo' ||
    norm === 'avos' ||
    norm.includes('avo') ||
    norm.includes('avó') ||
    norm.includes('avô') ||
    norm.includes('bisav')
  ) {
    return 'avo'
  }
  if (norm === 'tio' || norm === 'tia' || norm.includes('tio') || norm.includes('tia')) {
    return 'tio'
  }
  if (norm === 'irmao' || norm === 'irma' || norm.includes('irmao') || norm.includes('irma')) {
    return 'irmao'
  }
  if (norm === 'outro' || norm === 'outros' || norm === 'terceiro' || norm === 'responsavel' || norm === 'parente') {
    return 'outro'
  }

  return fallback ? normalizeParentesco(fallback, 'outro') : 'outro'
}

export function formatParentescoLabel(val: unknown): string {
  const norm = normalizeParentesco(val, '')
  if (!norm) return ''
  return PARENTESCO_LABELS[norm] || norm
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1920 || year > 2040) return false
  if (month < 1 || month > 12) return false
  if (day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  )
}

export function excelSerialToDate(serial: number): string | null {
  try {
    if (!Number.isFinite(serial) || serial < 10000 || serial > 70000) return null
    const utcDays = Math.floor(serial - 25569)
    const date = new Date(utcDays * 86400 * 1000)
    if (isNaN(date.getTime())) return null
    const y = date.getUTCFullYear()
    const m = date.getUTCMonth() + 1
    const d = date.getUTCDate()
    if (!isValidCalendarDate(y, m, d)) return null
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  } catch {
    return null
  }
}

export function parseBrazilianDate(val: unknown): { iso: string | null; formatted: string; valid: boolean } {
  if (val === undefined || val === null || cleanText(val) === '') {
    return { iso: null, formatted: '', valid: true }
  }

  if (val instanceof Date && !isNaN(val.getTime())) {
    const y = val.getUTCFullYear()
    const m = val.getUTCMonth() + 1
    const d = val.getUTCDate()
    if (isValidCalendarDate(y, m, d)) {
      const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      return { iso, formatted: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`, valid: true }
    }
  }

  if (typeof val === 'number') {
    const iso = excelSerialToDate(val)
    if (iso) {
      const [y, m, d] = iso.split('-')
      return { iso, formatted: `${d}/${m}/${y}`, valid: true }
    }
    return { iso: null, formatted: String(val), valid: false }
  }

  const str = cleanText(val)
  // Numeric string representing Excel serial
  if (/^\d{5}(\.\d+)?$/.test(str)) {
    const serial = parseFloat(str)
    const iso = excelSerialToDate(serial)
    if (iso) {
      const [y, m, d] = iso.split('-')
      return { iso, formatted: `${d}/${m}/${y}`, valid: true }
    }
  }

  // ISO YYYY-MM-DD (optional T... time suffix)
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/)
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10)
    const month = parseInt(isoMatch[2], 10)
    const day = parseInt(isoMatch[3], 10)
    if (isValidCalendarDate(year, month, day)) {
      const y = String(year)
      const m = String(month).padStart(2, '0')
      const d = String(day).padStart(2, '0')
      return { iso: `${y}-${m}-${d}`, formatted: `${d}/${m}/${y}`, valid: true }
    }
  }

  // Brazilian DD/MM/YYYY, DD-MM-YYYY or DD.MM.YYYY
  const brMatch = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:\s.*)?$/)
  if (brMatch) {
    const day = parseInt(brMatch[1], 10)
    const month = parseInt(brMatch[2], 10)
    const year = parseInt(brMatch[3], 10)
    if (isValidCalendarDate(year, month, day)) {
      const y = String(year)
      const m = String(month).padStart(2, '0')
      const d = String(day).padStart(2, '0')
      return { iso: `${y}-${m}-${d}`, formatted: `${d}/${m}/${y}`, valid: true }
    }
  }

  return { iso: null, formatted: str, valid: false }
}

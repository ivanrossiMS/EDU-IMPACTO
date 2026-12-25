import {
  cleanSaudacaoStudentId,
  formatResponsaveisLabel,
  isStudentEligibleForSaudacao,
} from '../importacao/saudacaoUtils'

export {
  cleanSaudacaoStudentId as cleanAniversarioStudentId,
  formatResponsaveisLabel as formatAniversarioResponsaveisLabel,
  isStudentEligibleForSaudacao as isStudentEligibleForAniversario,
}

export interface BirthDateParts {
  year: number | null
  month: number
  day: number
}

/**
 * Interpreta datas de nascimento em formatos variados:
 * - YYYY-MM-DD (ou ISO timestamp YYYY-MM-DDTHH:mm:ss...)
 * - DD/MM/YYYY
 * - DD-MM-YYYY
 */
export function parseBirthDateParts(raw: unknown): BirthDateParts | null {
  const str = String(raw || '').trim()
  if (!str) return null

  const datePart = str.split('T')[0].split(' ')[0].trim()

  // Formato ISO: YYYY-MM-DD
  const isoMatch = datePart.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10)
    const month = parseInt(isoMatch[2], 10)
    const day = parseInt(isoMatch[3], 10)
    if (isValidMonthDay(month, day)) {
      return { year: year > 1900 ? year : null, month, day }
    }
    return null
  }

  // Formato BR: DD/MM/YYYY ou DD-MM-YYYY
  const brMatch = datePart.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?$/)
  if (brMatch) {
    const day = parseInt(brMatch[1], 10)
    const month = parseInt(brMatch[2], 10)
    let year: number | null = null
    if (brMatch[3]) {
      const rawYear = parseInt(brMatch[3], 10)
      year = rawYear < 100 ? (rawYear <= 30 ? 2000 + rawYear : 1900 + rawYear) : rawYear
    }
    if (isValidMonthDay(month, day)) {
      return { year, month, day }
    }
    return null
  }

  return null
}

function isValidMonthDay(month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const maxDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return day <= maxDays[month - 1]
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

/**
 * Verifica se uma data de nascimento corresponde ao aniversário na data alvo (YYYY-MM-DD).
 * Em anos não bissextos, nascidos em 29/02 comemoram no dia 28/02.
 */
export function matchesBirthdayOnDate(rawBirthDate: unknown, targetDateStr: string): boolean {
  const birth = parseBirthDateParts(rawBirthDate)
  const target = parseBirthDateParts(targetDateStr)
  if (!birth || !target || !target.year) return false

  if (birth.month === target.month && birth.day === target.day) {
    return true
  }

  if (birth.month === 2 && birth.day === 29 && !isLeapYear(target.year)) {
    return target.month === 2 && target.day === 28
  }

  return false
}

export function calculateAgeOnDate(rawBirthDate: unknown, targetDateStr: string): number | null {
  const birth = parseBirthDateParts(rawBirthDate)
  const target = parseBirthDateParts(targetDateStr)
  if (!birth || !birth.year || !target || !target.year) return null
  const age = target.year - birth.year
  if (age < 0 || age > 120) return null
  return age
}

export function extractFirstName(fullName: unknown): string {
  const clean = String(fullName || '').replace(/\s+/g, ' ').trim()
  if (!clean) return 'Aluno(a)'
  return clean.split(' ')[0] || 'Aluno(a)'
}

export function buildBirthdayComunicadoId(year: number, alunoId: string): string {
  const cleanId = cleanSaudacaoStudentId(alunoId)
  return `AD-COM-ANIV-${year}-${cleanId}`
}

export function applyAniversarioTemplateVars(
  template: string,
  vars: {
    nomeAluno?: string | null
    primeiroNome?: string | null
    nomeResponsavel?: string | null
    turma?: string | null
    idade?: number | string | null
    anoLetivo?: string | null
  }
): string {
  const nomeAlunoStr = String(vars.nomeAluno || '').trim() || 'Aluno(a)'
  const primeiroNomeStr = String(vars.primeiroNome || '').trim() || extractFirstName(nomeAlunoStr)
  const nomeRespStr = String(vars.nomeResponsavel || '').trim() || 'Família'
  const turmaStr = String(vars.turma || '').trim() || 'sua turma'
  const anoStr = String(vars.anoLetivo || '').trim() || new Date().getFullYear().toString()
  const idadeStr =
    vars.idade !== null && vars.idade !== undefined && String(vars.idade).trim() !== ''
      ? String(vars.idade).trim()
      : ''

  return String(template || '')
    .replace(/{nome_aluno}/g, nomeAlunoStr)
    .replace(/{primeiro_nome}/g, primeiroNomeStr)
    .replace(/{nome_responsavel}/g, nomeRespStr)
    .replace(/{turma}/g, turmaStr)
    .replace(/{idade}/g, idadeStr ? `${idadeStr} anos` : 'mais um ano de vida')
    .replace(/{ano_letivo}/g, anoStr)
}

export function isHourMinuteReached(
  nowHour: number,
  nowMinute: number,
  targetHHmm?: string | null
): boolean {
  const raw = String(targetHHmm || '08:00').trim()
  const match = raw.match(/^(\d{1,2}):(\d{2})$/)
  const targetH = match ? Math.min(23, Math.max(0, parseInt(match[1], 10))) : 8
  const targetM = match ? Math.min(59, Math.max(0, parseInt(match[2], 10))) : 0

  if (nowHour > targetH) return true
  if (nowHour === targetH && nowMinute >= targetM) return true
  return false
}

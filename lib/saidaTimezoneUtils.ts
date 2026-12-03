export const SCHOOL_TIMEZONE = 'America/Campo_Grande'
export const SCHOOL_UTC_OFFSET = '-04:00'

/**
 * Normaliza timestamps ISO sem fuso explícito para o fuso oficial da escola (-04:00, America/Campo_Grande).
 * Diferente de `!str.includes('-')`, verifica o sufixo de offset ao final da string para não falhar em datas YYYY-MM-DD.
 */
export function normalizeCampoGrandeIso(rawTime?: string | null): string {
  const str = String(rawTime || '').trim()
  if (!str) return ''
  if (str.includes('T') && !str.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(str)) {
    return `${str}${SCHOOL_UTC_OFFSET}`
  }
  return str
}

/**
 * Formata uma string ISO ou HH:mm para HH:mm no fuso horário America/Campo_Grande.
 */
export function formatHoraSaida(rawTime?: string | null, nowDate: Date = new Date()): string {
  const trimmed = String(rawTime || '').trim()
  if (!trimmed) {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: SCHOOL_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
    }).format(nowDate)
  }
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(':')
    return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`
  }
  const dateStr = normalizeCampoGrandeIso(trimmed)
  const date = new Date(dateStr)
  if (isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: SCHOOL_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
    }).format(nowDate)
  }
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: SCHOOL_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

/**
 * Em confirmações em tempo real na portaria (Chamadas / RFID / Autorização Especial / Saiu Sozinho),
 * protege contra terminais com fuso horário/relógio descalibrado (ex: -03:00 Brasília com hora local
 * de Campo Grande), que enviam `confirmedAt` deslocado em ~1 hora.
 */
export function normalizeLiveConfirmedAt(dados: any, nowMs: number = Date.now()): any {
  if (!dados || typeof dados !== 'object' || dados.status !== 'confirmed') return dados
  const gId = String(dados.guardianId || '').toLowerCase()
  const src = String(dados.source || '').toLowerCase()
  const orig = String(dados.origem || '').toLowerCase()
  const isManualScheduleOrHardware =
    gId === 'manual-infantil' ||
    gId === 'frequencia-diario' ||
    gId === 'catraca-saida' ||
    src === 'frequencia' ||
    src === 'catraca' ||
    orig === 'catraca_idface'
  if (isManualScheduleOrHardware) return dados

  const rawConf = typeof dados.confirmedAt === 'string' ? dados.confirmedAt.trim() : ''
  const parsed = rawConf ? new Date(normalizeCampoGrandeIso(rawConf)) : null
  const parsedMs = parsed && !isNaN(parsed.getTime()) ? parsed.getTime() : NaN
  const diffMs = Number.isFinite(parsedMs) ? Math.abs(nowMs - parsedMs) : Infinity

  // Se ausente/inválido ou deslocado entre 2 min e 12 horas (ex: erro de fuso de 1h no PC da portaria), usa hora oficial do servidor
  if (!Number.isFinite(parsedMs) || (diffMs > 2 * 60 * 1000 && diffMs < 12 * 60 * 60 * 1000)) {
    const serverIso = new Date(nowMs).toISOString()
    const next = { ...dados, confirmedAt: serverIso }
    if (next.calledAt) {
      const calledParsed = new Date(normalizeCampoGrandeIso(next.calledAt))
      if (!isNaN(calledParsed.getTime()) && calledParsed.getTime() > nowMs) {
        next.calledAt = serverIso
      }
    }
    return next
  }
  return dados
}

/**
 * Monta ISO com offset fixo da escola (-04:00) a partir de data (YYYY-MM-DD) e hora (HH:mm),
 * evitando usar `getTimezoneOffset()` do navegador.
 */
export function buildSchoolLocalIso(dia: string, hora: string): string {
  if (!dia || !hora) return new Date().toISOString()
  const cleanDia = dia.trim()
  const cleanHora = hora.trim().slice(0, 5)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDia) || !/^\d{2}:\d{2}$/.test(cleanHora)) {
    return new Date().toISOString()
  }
  return `${cleanDia}T${cleanHora}:00${SCHOOL_UTC_OFFSET}`
}

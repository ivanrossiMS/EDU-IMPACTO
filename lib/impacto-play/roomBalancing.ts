import { gradeToYear } from './questionEngine'

export function isPublicOpenRoomCode(code?: string | null): boolean {
  const clean = String(code || '').trim()
  return !clean || clean.startsWith('OPEN-')
}

export function sanitizeRoomForClient<T extends Record<string, any>>(room: T): T {
  if (!room) return room
  const needsPin = Boolean(room.is_private) || room.mode === 'classroom'
  if (!needsPin || isPublicOpenRoomCode(room.code)) {
    return { ...room, code: null }
  }
  return room
}

export function yearToGradeLabel(year: number): string {
  const safe = Math.min(12, Math.max(1, Math.round(year)))
  if (safe >= 10) return `${safe - 9}º Médio`
  return `${safe}º Ano`
}

export function parseValidGradeYear(raw?: string | null): number | null {
  const s = String(raw || '').trim()
  if (!s) return null
  if (!/\d+/.test(s) && !/m[eé]dio/i.test(s)) return null
  return gradeToYear(s)
}

export function resolveLowestGradeFromSeries(
  seriesList: Array<string | null | undefined>
): { minYear: number; label: string } | null {
  const parsed = seriesList
    .map(s => parseValidGradeYear(s))
    .filter((n): n is number => n !== null && !isNaN(n))

  if (parsed.length === 0) return null
  const minYear = Math.min(...parsed)
  return {
    minYear,
    label: yearToGradeLabel(minYear),
  }
}

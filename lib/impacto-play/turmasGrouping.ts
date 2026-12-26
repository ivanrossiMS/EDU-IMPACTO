import { compareTurmasBySerie } from '@/lib/studentTurmaUtils'

export interface NormalizedPlayTurma {
  id: string
  codigo?: string
  nome: string
  serie: string
  turno: string
  ano: number | string | null
  anoLetivo: string
}

export interface TurmasByAnoLetivoGroup {
  anoLetivo: string
  label: string
  turmas: NormalizedPlayTurma[]
}

/**
 * Extracts the academic year (`anoLetivo`) string from a `turmas` row or legacy object.
 */
export function extractTurmaAnoLetivo(t: any): string {
  if (!t) return ''
  const raw =
    t.anoLetivo ??
    t.ano_letivo ??
    t.ano ??
    t.dados?.anoLetivo ??
    t.dados?.ano_letivo ??
    t.dados?.ano
  const s = String(raw ?? '').trim()
  if (!s || s === 'null' || s === 'undefined') return ''
  return s
}

function compareAnoLetivoDesc(a: string, b: string): number {
  if (a === b) return 0
  if (!a) return 1
  if (!b) return -1
  const numA = Number(a)
  const numB = Number(b)
  if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
    return numB - numA
  }
  return b.localeCompare(a, 'pt-BR', { numeric: true })
}

/**
 * Normalizes raw `turmas` records and sorts them by `anoLetivo` descending
 * and by school grade order (`compareTurmasBySerie`) within each year.
 */
export function sortAndNormalizeTurmasByAnoLetivo(turmas: any[]): NormalizedPlayTurma[] {
  if (!Array.isArray(turmas)) return []
  const seenIds = new Set<string>()
  const normalized: NormalizedPlayTurma[] = []

  for (const t of turmas) {
    const nome = String(t?.nome || '').trim()
    if (!nome) continue
    const anoLetivo = extractTurmaAnoLetivo(t)
    const rawId = t?.id !== undefined && t?.id !== null ? String(t.id).trim() : ''
    const fallbackId = anoLetivo ? `${anoLetivo}::${nome}` : nome
    let id = rawId || fallbackId
    if (seenIds.has(id)) {
      let suffix = 1
      let candidate = `${id}::${anoLetivo || normalized.length}`
      while (seenIds.has(candidate)) {
        suffix += 1
        candidate = `${id}::${anoLetivo || 'dup'}::${suffix}`
      }
      id = candidate
    }
    seenIds.add(id)

    const parsedAno = anoLetivo
      ? Number.isFinite(Number(anoLetivo))
        ? Number(anoLetivo)
        : anoLetivo
      : null

    normalized.push({
      id,
      codigo: t?.codigo ? String(t.codigo).trim() : undefined,
      nome,
      serie: t?.serie ? String(t.serie).trim() : '',
      turno: t?.turno ? String(t.turno).trim() : '',
      ano: parsedAno,
      anoLetivo,
    })
  }

  return normalized.sort((a, b) => {
    const yearCmp = compareAnoLetivoDesc(a.anoLetivo, b.anoLetivo)
    if (yearCmp !== 0) return yearCmp
    return compareTurmasBySerie(a, b)
  })
}

/**
 * Groups `turmas` by `anoLetivo` (descending, most recent first) with each
 * year's classes sorted by school grade (`compareTurmasBySerie`).
 */
export function groupTurmasByAnoLetivo(turmas: any[]): TurmasByAnoLetivoGroup[] {
  const sorted = sortAndNormalizeTurmasByAnoLetivo(turmas)
  const map = new Map<string, NormalizedPlayTurma[]>()

  for (const t of sorted) {
    const key = t.anoLetivo || ''
    const bucket = map.get(key)
    if (bucket) bucket.push(t)
    else map.set(key, [t])
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => compareAnoLetivoDesc(a, b))
    .map(([anoLetivo, items]) => ({
      anoLetivo,
      label: anoLetivo ? `Ano Letivo ${anoLetivo}` : 'Sem Ano Letivo',
      turmas: items,
    }))
}

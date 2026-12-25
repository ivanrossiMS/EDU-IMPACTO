export interface CalendarioLetivoEntry {
  id?: string
  ano?: string | number
  status?: string
  isVigente?: boolean | string | number
}

export interface TurmaYearEntry {
  ano?: string | number
}

export function normalizeSchoolYear(raw: unknown): string | null {
  const clean = String(raw ?? '').trim()
  if (/^\d{4}$/.test(clean)) return clean
  return null
}

export interface ResolveSchoolYearsInput {
  cfgCalendarioLetivo?: CalendarioLetivoEntry[] | null
  turmas?: TurmaYearEntry[] | null
  extraYears?: Array<unknown> | null
  fallbackYears?: string[]
  fallbackCurrentYear?: string
}

export interface ResolveSchoolYearsResult {
  anoVigente: string
  anosDisponiveis: string[]
}

/**
 * Resolve todos os anos letivos do sistema (incluindo não vigentes / encerrados / futuros)
 * ordenados do mais recente ao mais antigo, identificando qual é o ano vigente.
 */
export function resolveSystemSchoolYears({
  cfgCalendarioLetivo = [],
  turmas = [],
  extraYears = [],
  fallbackYears = ['2026', '2025', '2024'],
  fallbackCurrentYear = String(new Date().getFullYear()),
}: ResolveSchoolYearsInput): ResolveSchoolYearsResult {
  const calList = Array.isArray(cfgCalendarioLetivo) ? cfgCalendarioLetivo : []

  const explicitVigente = calList.find(
    (c) => c?.isVigente === true || c?.isVigente === 'true' || c?.isVigente === 1
  )
  const openFallback = calList
    .filter(
      (c) =>
        String(c?.status || '').trim().toLowerCase() === 'aberto' &&
        normalizeSchoolYear(c?.ano)
    )
    .sort((a, b) => Number(b.ano) - Number(a.ano))[0]

  const anoVigente =
    normalizeSchoolYear(explicitVigente?.ano) ||
    normalizeSchoolYear(openFallback?.ano) ||
    normalizeSchoolYear(fallbackCurrentYear) ||
    '2026'

  const yearsSet = new Set<string>()
  yearsSet.add(anoVigente)

  for (const c of calList) {
    const y = normalizeSchoolYear(c?.ano)
    if (y) yearsSet.add(y)
  }

  for (const t of Array.isArray(turmas) ? turmas : []) {
    const y = normalizeSchoolYear(t?.ano)
    if (y) yearsSet.add(y)
  }

  for (const raw of Array.isArray(extraYears) ? extraYears : []) {
    const y = normalizeSchoolYear(raw)
    if (y) yearsSet.add(y)
  }

  for (const fb of fallbackYears || []) {
    const y = normalizeSchoolYear(fb)
    if (y) yearsSet.add(y)
  }

  const anosDisponiveis = Array.from(yearsSet).sort((a, b) => Number(b) - Number(a))
  return { anoVigente, anosDisponiveis }
}

export type SchoolStage = 'ei' | 'ef1' | 'ef2' | 'em'

export interface ParsedGradeContext {
  year: number
  stage: SchoolStage
  label: string
  isExplicit: boolean
  isEarlyChildhood: boolean
}

function normalizeGradeText(raw?: string | null): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function yearToCanonicalGradeLabel(year: number, isEarlyChildhood = false): string {
  if (isEarlyChildhood) return 'Educação Infantil'
  const safe = Math.min(12, Math.max(1, Math.round(year)))
  if (safe >= 10) return `${safe - 9}ª Série EM`
  return `${safe}º Ano`
}

/**
 * Parses school grade or class strings (e.g. "1ª Série", "1º EM", "6º ANO A", "Nível 5", "Pré II")
 * accurately into a 1..12 academic year and school stage without confusing 1ª Série EM with 1º Ano EF1
 * or treating segment-only labels ("Ensino Médio") as an explicit 1ª Série EM when `turma` is more specific.
 */
export function parseGradeContext(raw?: string | null): ParsedGradeContext {
  const g = normalizeGradeText(raw)
  if (!g) {
    return { year: 6, stage: 'ef2', label: '6º Ano', isExplicit: false, isEarlyChildhood: false }
  }

  // Educação Infantil ("Nível 3/4/5", "Infantil", "Maternal", "Pré", "Creche")
  if (
    /\b(infantil|maternal|creche|pre[\s-]*escola|pre\b|bercario|nivel\s*[1-5]|grupo\s*[1-5])\b/.test(g)
  ) {
    return {
      year: 1,
      stage: 'ei',
      label: 'Educação Infantil',
      isExplicit: true,
      isEarlyChildhood: true,
    }
  }

  const isExplicitFundamental = /\b(ef|ef1|ef2|fundamental|anos iniciais|anos finais)\b/.test(g)
  const isExplicitEM =
    !isExplicitFundamental &&
    (/\b(em|medio|ensino medio)\b/.test(g) ||
      /\b([123])\s*[aª°º]?\s*serie\b/.test(g) ||
      /\b([123])\s*[oº°]?\s*ano\s*(?:do\s*)?(?:em|medio|ensino medio)\b/.test(g) ||
      /\b([123])\s*em\b/.test(g))

  // Strip calendar years (2024..2039) and room/building numbers ("sala 12")
  const cleaned = g
    .replace(/\b20\d{2}\b/g, ' ')
    .replace(/\bsala\s*\d+\b/g, ' ')
    .replace(/\bbloco\s*\d+\b/g, ' ')

  // Prefer explicit grade-linked number (e.g. "2º ano", "3ª serie", "1em", "6a") before generic numbers
  const keywordMatch =
    cleaned.match(/\b(\d{1,2})\s*[oºª°]?\s*(?:ano|serie|em|ef)\b/) ||
    cleaned.match(/\b(\d{1,2})\s*[a-f]\b/) ||
    cleaned.match(/\b(\d{1,2})\b/)

  if (!keywordMatch) {
    // Segment-only label (e.g. "Ensino Médio", "Fundamental I"): preserve stage hint, but mark isExplicit=false
    // so resolveStudentGradeInfo can still inspect `turma` / `profileSerie` for the exact year!
    if (isExplicitEM) {
      return { year: 10, stage: 'em', label: '1ª Série EM', isExplicit: false, isEarlyChildhood: false }
    }
    if (/\b(ef1|anos iniciais|fundamental i|fundamental 1)\b/.test(g)) {
      return { year: 3, stage: 'ef1', label: '3º Ano', isExplicit: false, isEarlyChildhood: false }
    }
    return { year: 6, stage: 'ef2', label: '6º Ano', isExplicit: false, isEarlyChildhood: false }
  }

  const rawNum = parseInt(keywordMatch[1], 10)

  if (isExplicitEM) {
    const emSeries = Math.min(3, Math.max(1, rawNum >= 10 ? rawNum - 9 : rawNum))
    const year = 9 + emSeries
    return {
      year,
      stage: 'em',
      label: `${emSeries}ª Série EM`,
      isExplicit: true,
      isEarlyChildhood: false,
    }
  }

  const year = Math.min(12, Math.max(1, rawNum))
  const stage: SchoolStage = year <= 5 ? 'ef1' : year <= 9 ? 'ef2' : 'em'
  return {
    year,
    stage,
    label: yearToCanonicalGradeLabel(year, false),
    isExplicit: true,
    isEarlyChildhood: false,
  }
}

export function resolveStudentGradeInfo(input: {
  serie?: string | null
  turma?: string | null
  profileSerie?: string | null
}): ParsedGradeContext {
  const candidates = [input.serie, input.turma, input.profileSerie]
  let stageFallback: ParsedGradeContext | null = null
  for (const cand of candidates) {
    if (!cand || !String(cand).trim()) continue
    const parsed = parseGradeContext(cand)
    if (parsed.isExplicit) return parsed
    if (!stageFallback && parsed.stage !== 'ef2') {
      stageFallback = parsed
    }
  }
  return stageFallback || { year: 6, stage: 'ef2', label: '6º Ano', isExplicit: false, isEarlyChildhood: false }
}

/**
 * Tighter adjacent grade window inside the same school stage so 6º Ano does not
 * regularly receive 9º Ano questions (or 1º Ano receive 3º Ano questions) when avoidable.
 */
export function getStrictAdjacentGradeBounds(gradeYear: number): { min: number; max: number } {
  const y = Math.min(12, Math.max(1, Math.round(gradeYear)))
  if (y <= 2) return { min: 1, max: 2 }
  if (y <= 5) return { min: Math.max(2, y - 1), max: Math.min(5, y + 1) }
  if (y <= 9) return { min: Math.max(6, y - 1), max: Math.min(9, y + 1) }
  return { min: Math.max(10, y - 1), max: Math.min(12, y + 1) }
}

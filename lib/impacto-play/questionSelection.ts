import type { PlayDifficulty, PlayOptionFull, PlayTheme } from './types'

export interface BankQuestionCandidate {
  id: string
  theme: string
  subtopic?: string | null
  disciplina_nome?: string | null
  grade_min: number
  grade_max: number
  difficulty: PlayDifficulty
  question_text: string
  question_images?: string[]
  options: PlayOptionFull[]
  hint?: string | null
  explanation?: string | null
  tags?: unknown
  bncc?: string | null
  origin?: string | null
  quality_score?: number | null
  usage_count?: number | null
  is_active?: boolean
  created_at?: string | null
}

export interface StudentSeenRecord {
  lastSeenMs: number
  anyIncorrect: boolean
  seenCount: number
}

export interface SelectQuestionsParams {
  candidates: BankQuestionCandidate[]
  theme: PlayTheme | string
  effectiveDifficulty: PlayDifficulty
  gradeYear: number
  count: number
  historyByQuestionId: Map<string, StudentSeenRecord>
  recentRoomQuestionIds?: Set<string>
  topic?: string
  nowMs?: number
  cooldownDays?: number
  reviewCooldownDays?: number
  minHealthyPoolSize?: number
  allowRecentFallback?: boolean
  randomizeSeed?: number
}

export interface SelectQuestionsResult {
  selected: BankQuestionCandidate[]
  freshUsed: number
  cooledUsed: number
  recentUsed: number
  eligiblePoolSize: number
  missingCount: number
  shouldCallAi: boolean
  aiBatchSize: number
}

const PORTUGUESE_STOPWORDS = new Set([
  'a',
  'ao',
  'aos',
  'as',
  'com',
  'como',
  'da',
  'das',
  'de',
  'do',
  'dos',
  'e',
  'em',
  'entre',
  'na',
  'nas',
  'no',
  'nos',
  'o',
  'os',
  'ou',
  'para',
  'pela',
  'pelas',
  'pelo',
  'pelos',
  'por',
  'qual',
  'quais',
  'que',
  'se',
  'sobre',
  'um',
  'uma',
  'uns',
  'umas',
])

export function gradeToYear(grade?: string | null): number {
  const g = String(grade || '').toLowerCase()
  const isEM = g.includes('em') || g.includes('médio') || g.includes('medio')
  const match = g.match(/(\d+)/)
  const y = match ? parseInt(match[1], 10) : 6
  if (isEM) return Math.min(12, Math.max(10, y + 9))
  return Math.min(12, Math.max(1, y))
}

export function getSafeGradeCycleBounds(gradeYear: number): { min: number; max: number } {
  const y = Math.min(12, Math.max(1, Math.round(gradeYear)))
  if (y <= 5) {
    return { min: Math.max(1, y - 2), max: y === 5 ? 6 : Math.min(5, y + 2) }
  }
  if (y <= 9) {
    return { min: y === 6 ? 5 : 6, max: 9 }
  }
  return { min: 10, max: 12 }
}

export function normalizeQuestionFingerprint(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\[imagem\s*\d+\]/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function isNearDuplicateQuestion(
  candidateText: string,
  existingFingerprints: Set<string>,
  existingTokenSets?: Array<Set<string>>
): boolean {
  const fp = normalizeQuestionFingerprint(candidateText)
  if (!fp) return true
  if (existingFingerprints.has(fp)) return true

  if (!existingTokenSets || existingTokenSets.length === 0) return false
  const tokens = new Set(fp.split(' ').filter(t => t.length >= 3))
  if (tokens.size < 4) return false

  for (const prev of existingTokenSets) {
    if (prev.size < 4) continue
    let overlap = 0
    for (const t of tokens) {
      if (prev.has(t)) overlap++
    }
    const union = tokens.size + prev.size - overlap
    if (union > 0 && overlap / union >= 0.84) {
      return true
    }
  }
  return false
}

export function tokenizeTopic(topic?: string | null): string[] {
  const norm = normalizeQuestionFingerprint(topic || '')
  if (!norm) return []
  return Array.from(
    new Set(
      norm
        .split(' ')
        .filter(tok => tok.length >= 2 && !PORTUGUESE_STOPWORDS.has(tok))
    )
  )
}

export function matchesTopicFilter(row: Pick<BankQuestionCandidate, 'subtopic' | 'disciplina_nome' | 'tags' | 'question_text' | 'bncc'>, topic?: string | null): boolean {
  const tokens = tokenizeTopic(topic)
  if (tokens.length === 0) return true

  const tagsStr = Array.isArray(row.tags) ? row.tags.join(' ') : String(row.tags || '')
  const haystack = normalizeQuestionFingerprint(
    `${row.subtopic || ''} ${row.disciplina_nome || ''} ${tagsStr} ${row.bncc || ''} ${row.question_text || ''}`
  )
  if (!haystack) return false

  const hayWords = haystack.split(' ')
  let matched = 0
  for (const tok of tokens) {
    if (tok.length <= 3) {
      if (hayWords.includes(tok)) matched++
    } else if (haystack.includes(tok)) {
      matched++
    }
  }

  if (tokens.length === 1) return matched === 1
  if (tokens.length === 2) return matched === 2
  return matched >= Math.ceil(tokens.length * 0.7)
}

function difficultyDistance(target: PlayDifficulty, actual: PlayDifficulty | string): number {
  const order: Record<string, number> = { easy: 0, medium: 1, hard: 2 }
  const a = order[target] ?? 1
  const b = order[actual] ?? 1
  return Math.abs(a - b)
}

function matchesRequestedTheme(row: BankQuestionCandidate, requestedTheme: string): boolean {
  if (!requestedTheme || requestedTheme === 'aleatorio') return true
  if (requestedTheme === 'simulados') {
    return (
      row.theme === 'simulados' ||
      row.origin === 'simulados' ||
      row.origin === 'manual' ||
      row.origin === 'teacher'
    )
  }
  return row.theme === requestedTheme
}

function getCandidateFitTier(
  row: BankQuestionCandidate,
  gradeYear: number,
  effectiveDifficulty: PlayDifficulty
): number | null {
  const gMin = Number(row.grade_min || 1)
  const gMax = Number(row.grade_max || 12)
  const exactGrade = gMin <= gradeYear && gMax >= gradeYear
  const bounds = getSafeGradeCycleBounds(gradeYear)
  const cycleGrade = gMax >= bounds.min && gMin <= bounds.max

  if (!exactGrade && !cycleGrade) return null

  const diffDist = difficultyDistance(effectiveDifficulty, row.difficulty)
  if (exactGrade && diffDist === 0) return 0
  if (exactGrade && diffDist === 1) return 1
  if (exactGrade) return 2
  if (cycleGrade && diffDist === 0) return 3
  if (cycleGrade && diffDist === 1) return 4
  return 5
}

function seededUnitHash(str: string, seed: number): number {
  let h = (2166136261 ^ Math.floor(seed)) >>> 0
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return (h >>> 0) / 4294967296
}

function pickDiverseFromSortedPool(
  sorted: Array<{ row: BankQuestionCandidate; fitTier: number; usageBucket: number; rand: number }>,
  limit: number,
  alreadyPicked: BankQuestionCandidate[],
  alreadyTexts: Set<string>,
  diversifyCategories: boolean
): BankQuestionCandidate[] {
  if (limit <= 0 || sorted.length === 0) return []

  const picked: BankQuestionCandidate[] = []
  const usedIds = new Set(alreadyPicked.map(p => p.id))
  const categoryCounts = new Map<string, number>()

  for (const prev of alreadyPicked) {
    const cat = prev.disciplina_nome || prev.theme || 'geral'
    categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1)
  }

  const maxPerCategoryPass1 = diversifyCategories
    ? Math.max(2, Math.ceil((alreadyPicked.length + limit) / 4))
    : limit

  // Pass 1: respect theme/discipline diversity cap
  for (const item of sorted) {
    if (picked.length >= limit) break
    if (usedIds.has(item.row.id)) continue
    const fp = normalizeQuestionFingerprint(item.row.question_text)
    if (alreadyTexts.has(fp)) continue

    const cat = item.row.disciplina_nome || item.row.theme || 'geral'
    const currentCatCount = categoryCounts.get(cat) || 0
    if (diversifyCategories && currentCatCount >= maxPerCategoryPass1) continue

    usedIds.add(item.row.id)
    alreadyTexts.add(fp)
    categoryCounts.set(cat, currentCatCount + 1)
    picked.push(item.row)
  }

  // Pass 2: fill any remaining slots ignoring diversity cap so we still maximize DB reuse
  if (picked.length < limit) {
    for (const item of sorted) {
      if (picked.length >= limit) break
      if (usedIds.has(item.row.id)) continue
      const fp = normalizeQuestionFingerprint(item.row.question_text)
      if (alreadyTexts.has(fp)) continue

      usedIds.add(item.row.id)
      alreadyTexts.add(fp)
      picked.push(item.row)
    }
  }

  return picked
}

/**
 * Ranks and selects match questions DB-first with per-student anti-repetition,
 * spaced cooldown windows, cycle-safe grade/difficulty fallbacks, and AI deficit sizing.
 */
export function selectQuestionsFromPool(params: SelectQuestionsParams): SelectQuestionsResult {
  const {
    candidates,
    theme,
    effectiveDifficulty,
    gradeYear,
    count,
    historyByQuestionId,
    recentRoomQuestionIds = new Set<string>(),
    topic = '',
    nowMs = Date.now(),
    cooldownDays = 14,
    reviewCooldownDays = 7,
    minHealthyPoolSize = 36,
    allowRecentFallback = false,
    randomizeSeed = nowMs,
  } = params

  const cooldownMs = cooldownDays * 86_400_000
  const reviewCooldownMs = reviewCooldownDays * 86_400_000
  const hasTopic = tokenizeTopic(topic).length > 0
  const diversifyCategories = theme === 'aleatorio' || theme === 'simulados'

  interface RankedCandidate {
    row: BankQuestionCandidate
    fitTier: number
    usageBucket: number
    lastSeenMs: number
    rand: number
  }

  const freshList: RankedCandidate[] = []
  const cooledList: RankedCandidate[] = []
  const recentList: RankedCandidate[] = []

  let eligiblePoolSize = 0

  for (const row of candidates) {
    if (row.is_active === false) continue
    if (!matchesRequestedTheme(row, theme)) continue
    if (hasTopic && !matchesTopicFilter(row, topic)) continue

    const fitTier = getCandidateFitTier(row, gradeYear, effectiveDifficulty)
    if (fitTier === null) continue

    eligiblePoolSize++
    const seenRec = historyByQuestionId.get(row.id)
    const inRecentRoom = recentRoomQuestionIds.has(row.id)
    const usageBucket = Math.floor(Math.max(0, Number(row.usage_count || 0)) / 2)
    const rand = seededUnitHash(row.id, randomizeSeed)

    if (!seenRec && !inRecentRoom) {
      freshList.push({ row, fitTier, usageBucket, lastSeenMs: 0, rand })
      continue
    }

    const lastSeenMs = seenRec?.lastSeenMs ?? (inRecentRoom ? nowMs : 0)
    const ageMs = Math.max(0, nowMs - lastSeenMs)
    const reqCooldown = seenRec?.anyIncorrect && !inRecentRoom ? reviewCooldownMs : cooldownMs

    if (!inRecentRoom && ageMs >= reqCooldown) {
      cooledList.push({ row, fitTier, usageBucket, lastSeenMs, rand })
    } else {
      recentList.push({ row, fitTier, usageBucket, lastSeenMs, rand })
    }
  }

  const sortFresh = (a: RankedCandidate, b: RankedCandidate) => {
    if (a.fitTier !== b.fitTier) return a.fitTier - b.fitTier
    if (a.usageBucket !== b.usageBucket) return a.usageBucket - b.usageBucket
    return a.rand - b.rand
  }

  const sortByOldestSeen = (a: RankedCandidate, b: RankedCandidate) => {
    if (a.lastSeenMs !== b.lastSeenMs) return a.lastSeenMs - b.lastSeenMs
    if (a.fitTier !== b.fitTier) return a.fitTier - b.fitTier
    return a.rand - b.rand
  }

  freshList.sort(sortFresh)
  cooledList.sort(sortByOldestSeen)
  recentList.sort(sortByOldestSeen)

  const selected: BankQuestionCandidate[] = []
  const alreadyTexts = new Set<string>()

  const freshPicked = pickDiverseFromSortedPool(
    freshList,
    count,
    selected,
    alreadyTexts,
    diversifyCategories
  )
  selected.push(...freshPicked)

  let cooledUsed = 0
  let recentUsed = 0

  // Use cooled questions (past cooldown window) only when pool is already healthy
  const canRecycleCooled = hasTopic
    ? eligiblePoolSize >= Math.max(count * 2, 16)
    : eligiblePoolSize >= minHealthyPoolSize

  if (selected.length < count && canRecycleCooled && cooledList.length > 0) {
    const cooledPicked = pickDiverseFromSortedPool(
      cooledList,
      count - selected.length,
      selected,
      alreadyTexts,
      diversifyCategories
    )
    cooledUsed = cooledPicked.length
    selected.push(...cooledPicked)
  }

  const missingAfterFreshAndCooled = Math.max(0, count - selected.length)
  const shouldCallAi = missingAfterFreshAndCooled > 0

  if (allowRecentFallback && selected.length < count) {
    if (cooledList.length > 0 && !canRecycleCooled) {
      const cooledEmergency = pickDiverseFromSortedPool(
        cooledList,
        count - selected.length,
        selected,
        alreadyTexts,
        false
      )
      cooledUsed += cooledEmergency.length
      selected.push(...cooledEmergency)
    }
    if (selected.length < count && recentList.length > 0) {
      const recentEmergency = pickDiverseFromSortedPool(
        recentList,
        count - selected.length,
        selected,
        alreadyTexts,
        false
      )
      recentUsed = recentEmergency.length
      selected.push(...recentEmergency)
    }
  }

  let aiBatchSize = 0
  if (shouldCallAi) {
    if (hasTopic) {
      aiBatchSize = Math.min(10, Math.max(missingAfterFreshAndCooled, 4))
    } else if (eligiblePoolSize < 20) {
      aiBatchSize = Math.min(10, Math.max(missingAfterFreshAndCooled, 6))
    } else {
      aiBatchSize = Math.min(10, Math.max(missingAfterFreshAndCooled, 4))
    }
  }

  return {
    selected: selected.slice(0, count),
    freshUsed: freshPicked.length,
    cooledUsed,
    recentUsed,
    eligiblePoolSize,
    missingCount: missingAfterFreshAndCooled,
    shouldCallAi,
    aiBatchSize,
  }
}

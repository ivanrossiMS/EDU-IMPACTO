import { getStrictAdjacentGradeBounds, parseGradeContext } from './gradeResolution'
import {
  computeEmpiricalQuestionDifficultyScore,
  difficultyToScore,
} from './matchCalibration'
import { detectUnresolvedQuestionMedia, unpackOptionsAndQuestionImages } from './questionMedia'
import { evaluateQuestionReadability, normalizeTargetAnswer } from './questionReadability'
import type { PlayDifficulty, PlayOptionFull, PlayTheme } from './types'

export interface BankQuestionCandidate {
  id: string
  theme: string
  subtopic?: string | null
  disciplina_nome?: string | null
  grade_min: number
  grade_max: number
  difficulty: PlayDifficulty
  calibrated_difficulty?: PlayDifficulty | null
  question_text: string
  question_images?: string[]
  options: PlayOptionFull[]
  hint?: string | null
  explanation?: string | null
  tags?: unknown
  bncc?: string | null
  origin?: string | null
  simulado_questao_id?: string | null
  concept_tag?: string | null
  target_answer_norm?: string | null
  bloom_level?: string | null
  attempts_count?: number | null
  correct_count?: number | null
  grade_verified?: boolean | null
  is_concise?: boolean | null
  embedding?: number[] | null
  quality_score?: number | null
  usage_count?: number | null
  is_active?: boolean
  created_at?: string | null
}

export interface StudentSeenRecord {
  lastSeenMs: number
  anyIncorrect: boolean
  seenCount: number
  consecutiveCorrect?: number
  wrongCount?: number
  correctCount?: number
  nextReviewMs?: number | null
  mastered?: boolean
  conceptTag?: string | null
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
  maxReviewRatio?: number
  /** Continuous target difficulty score in [0, 2] (0=easy, 1=medium, 2=hard) */
  targetDifficultyScore?: number
  /** When true, cross-cycle (>1 year away) and unverified 1..12 rows are held in reserve and will trigger AI instead */
  strictGradeMatch?: boolean
  /** When true, mismatched-difficulty rows are held in reserve and will trigger AI instead */
  strictDifficultyMatch?: boolean
}

export interface SelectQuestionsResult {
  selected: BankQuestionCandidate[]
  /** Truly new questions (never seen, no concept/semantic twin already seen) still available BEFORE this pick */
  freshPoolSize: number
  /** Unseen ids, but conceptually duplicated with something the student already saw */
  conceptDuplicatePoolSize: number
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
  return parseGradeContext(grade).year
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

export function computeCosineSimilarity(a?: number[] | null, b?: number[] | null): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0
  }
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    const va = Number(a[i]) || 0
    const vb = Number(b[i]) || 0
    dot += va * vb
    normA += va * va
    normB += vb * vb
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  return denom > 0 ? dot / denom : 0
}

export function isSemanticEmbeddingDuplicate(
  candidateEmbedding: number[] | null | undefined,
  existingEmbeddings: Array<number[] | null | undefined>,
  threshold = 0.85
): boolean {
  if (!Array.isArray(candidateEmbedding) || candidateEmbedding.length === 0) return false
  for (const prev of existingEmbeddings) {
    if (!Array.isArray(prev) || prev.length === 0) continue
    if (computeCosineSimilarity(candidateEmbedding, prev) >= threshold) {
      return true
    }
  }
  return false
}

const CONCEPT_STOPWORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'para', 'por', 'com', 'que', 'uma', 'uns'])

export function conceptTokens(tag?: string | null): string[] {
  return String(tag || '')
    .toLowerCase()
    .split(/[_\s:\-]+/)
    .map(t => (t.length > 4 && t.endsWith('s') ? t.slice(0, -1) : t))
    .filter(t => t.length >= 3 && !CONCEPT_STOPWORDS.has(t))
}

/**
 * Concept-level similarity between two snake_case concept tags.
 * Catches "eclipse_solar" vs "eclipse_solar_alinhamento" or "prensa_de_gutenberg" vs "prensa_gutenberg_invencao"
 * which exact-match comparison misses.
 */
export function areConceptsSimilar(a?: string | null, b?: string | null): boolean {
  const x = String(a || '').trim().toLowerCase()
  const y = String(b || '').trim().toLowerCase()
  if (!x || !y) return false
  if (x === y) return true
  const tx = conceptTokens(x)
  const ty = conceptTokens(y)
  if (tx.length === 0 || ty.length === 0) return false
  const setY = new Set(ty)
  let overlap = 0
  for (const t of new Set(tx)) if (setY.has(t)) overlap++
  const minLen = Math.min(new Set(tx).size, setY.size)
  const maxLen = Math.max(new Set(tx).size, setY.size)
  if (overlap >= 2 && overlap / minLen >= 0.66) return true
  if (minLen === 1 && overlap === 1 && maxLen <= 2) return true
  return false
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

export function matchesTopicFilter(
  row: Pick<BankQuestionCandidate, 'subtopic' | 'disciplina_nome' | 'tags' | 'question_text' | 'bncc'>,
  topic?: string | null
): boolean {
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

export function computeNextReviewPlan(params: {
  wasCorrect: boolean | null
  assisted?: boolean
  previousConsecutiveCorrect?: number
  nowMs?: number
}): { consecutiveCorrect: number; nextReviewMs: number; mastered: boolean } {
  const nowMs = params.nowMs ?? Date.now()
  const dayMs = 86_400_000
  if (params.wasCorrect === null) {
    return { consecutiveCorrect: 0, nextReviewMs: nowMs + 2 * dayMs, mastered: false }
  }
  if (!params.wasCorrect || params.assisted) {
    return { consecutiveCorrect: 0, nextReviewMs: nowMs + 3 * dayMs, mastered: false }
  }
  const streak = Math.max(0, Number(params.previousConsecutiveCorrect || 0)) + 1
  if (streak >= 3) {
    return { consecutiveCorrect: streak, nextReviewMs: nowMs + 180 * dayMs, mastered: true }
  }
  if (streak === 2) {
    return { consecutiveCorrect: streak, nextReviewMs: nowMs + 60 * dayMs, mastered: false }
  }
  return { consecutiveCorrect: streak, nextReviewMs: nowMs + 21 * dayMs, mastered: false }
}

function difficultyDistance(target: PlayDifficulty, actual: PlayDifficulty | string): number {
  const order: Record<string, number> = { easy: 0, medium: 1, hard: 2 }
  const a = order[target] ?? 1
  const b = order[actual] ?? 1
  return Math.abs(a - b)
}

export function isSimuladoQuestionRow(
  row: Pick<BankQuestionCandidate, 'theme' | 'origin' | 'simulado_questao_id'>
): boolean {
  return (
    row.theme === 'simulados' ||
    row.origin === 'simulados' ||
    Boolean(row.simulado_questao_id)
  )
}

function matchesRequestedTheme(row: BankQuestionCandidate, requestedTheme: string): boolean {
  if (!requestedTheme || requestedTheme === 'aleatorio') {
    return !isSimuladoQuestionRow(row)
  }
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

function getEffectiveRowDifficulty(row: BankQuestionCandidate): PlayDifficulty {
  if (row.calibrated_difficulty === 'easy' || row.calibrated_difficulty === 'medium' || row.calibrated_difficulty === 'hard') {
    return row.calibrated_difficulty
  }
  if (Number(row.attempts_count || 0) >= 15 && row.correct_count !== null && row.correct_count !== undefined) {
    const acc = Number(row.correct_count) / Math.max(1, Number(row.attempts_count))
    if (acc > 0.85) return 'easy'
    if (acc < 0.45) return 'hard'
    return 'medium'
  }
  return row.difficulty
}

function getCandidateFitDetails(
  row: BankQuestionCandidate,
  gradeYear: number,
  effectiveDifficulty: PlayDifficulty,
  targetDifficultyScore: number
): {
  fitTier: number
  gradePenalty: number
  diffLoss: number
  isStrictGradeEligible: boolean
  isDifficultyEligible: boolean
} | null {
  const gMin = Number(row.grade_min || 1)
  const gMax = Number(row.grade_max || 12)
  const exactGrade = gMin <= gradeYear && gMax >= gradeYear
  const adjacent = getStrictAdjacentGradeBounds(gradeYear)
  const adjacentGrade = gMax >= adjacent.min && gMin <= adjacent.max
  const bounds = getSafeGradeCycleBounds(gradeYear)
  const cycleGrade = gMax >= bounds.min && gMin <= bounds.max

  if (!exactGrade && !cycleGrade) return null

  const isCatchAllBroad = gMin <= 1 && gMax >= 12 && !row.grade_verified
  const empDiff = computeEmpiricalQuestionDifficultyScore({
    difficulty: row.difficulty,
    calibratedDifficulty: row.calibrated_difficulty,
    attemptsCount: row.attempts_count,
    correctCount: row.correct_count,
  })
  const diffDist = difficultyDistance(effectiveDifficulty, empDiff.effectiveDifficulty)
  const diffLoss = Math.abs(empDiff.score - targetDifficultyScore) * 2.2
  const isDifficultyEligible =
    empDiff.effectiveDifficulty === effectiveDifficulty ||
    Math.abs(empDiff.score - targetDifficultyScore) <= 0.68

  if (isCatchAllBroad) {
    return {
      fitTier: 7 + diffDist,
      gradePenalty: 15,
      diffLoss,
      isStrictGradeEligible: false,
      isDifficultyEligible,
    }
  }

  let fitTier = 6
  let gradePenalty = 10
  let isStrictGradeEligible = false

  if (exactGrade) {
    gradePenalty = 0
    isStrictGradeEligible = true
    fitTier = diffDist === 0 ? 0 : diffDist === 1 ? 1 : 4
  } else if (adjacentGrade) {
    gradePenalty = 6
    isStrictGradeEligible = true
    fitTier = diffDist === 0 ? 2 : diffDist === 1 ? 3 : 5
  } else {
    gradePenalty = 11
    isStrictGradeEligible = false
    fitTier = diffDist === 0 ? 5 : 6
  }

  return { fitTier, gradePenalty, diffLoss, isStrictGradeEligible, isDifficultyEligible }
}

function seededUnitHash(str: string, seed: number): number {
  let h = (2166136261 ^ Math.floor(seed)) >>> 0
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return (h >>> 0) / 4294967296
}

function resolveRowConciseFlag(row: BankQuestionCandidate): boolean {
  if (typeof row.is_concise === 'boolean') return row.is_concise
  return evaluateQuestionReadability({
    questionText: row.question_text,
    options: row.options || [],
    gradeMin: row.grade_min,
    gradeMax: row.grade_max,
  }).isConcise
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
  const usedConcepts: string[] = alreadyPicked
    .map(p => String(p.concept_tag || '').trim().toLowerCase())
    .filter(Boolean)
  const usedEmbeddings: number[][] = alreadyPicked
    .map(p => p.embedding)
    .filter((e): e is number[] => Array.isArray(e) && e.length > 0)
  const usedAnswers = new Set(
    alreadyPicked
      .map(p => String(p.target_answer_norm || normalizeTargetAnswer(p.options || [])).trim())
      .filter(Boolean)
  )
  const categoryCounts = new Map<string, number>()

  for (const prev of alreadyPicked) {
    const cat = prev.disciplina_nome || prev.theme || 'geral'
    categoryCounts.set(cat, (categoryCounts.get(cat) || 0) + 1)
  }

  const maxPerCategoryPass1 = diversifyCategories
    ? Math.max(2, Math.ceil((alreadyPicked.length + limit) / 4))
    : limit

  // Pass 1: enforce discipline diversity AND unique concept/answer per match
  for (const item of sorted) {
    if (picked.length >= limit) break
    if (usedIds.has(item.row.id)) continue
    const fp = normalizeQuestionFingerprint(item.row.question_text)
    if (alreadyTexts.has(fp)) continue

    const conceptKey = String(item.row.concept_tag || '').trim().toLowerCase()
    if (conceptKey && usedConcepts.some(c => areConceptsSimilar(c, conceptKey))) continue
    if (isSemanticEmbeddingDuplicate(item.row.embedding, usedEmbeddings, 0.88)) continue

    const ansKey = String(
      item.row.target_answer_norm || normalizeTargetAnswer(item.row.options || [])
    ).trim()
    if (ansKey && usedAnswers.has(ansKey)) continue

    const cat = item.row.disciplina_nome || item.row.theme || 'geral'
    const currentCatCount = categoryCounts.get(cat) || 0
    if (diversifyCategories && currentCatCount >= maxPerCategoryPass1) continue

    usedIds.add(item.row.id)
    alreadyTexts.add(fp)
    if (conceptKey) usedConcepts.push(conceptKey)
    if (Array.isArray(item.row.embedding) && item.row.embedding.length > 0) {
      usedEmbeddings.push(item.row.embedding)
    }
    if (ansKey) usedAnswers.add(ansKey)
    categoryCounts.set(cat, currentCatCount + 1)
    picked.push(item.row)
  }

  // Pass 2: relax diversity/concept constraints only if needed to avoid starving DB reuse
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
 * Ranks and selects match questions DB-first with:
 * - per-student spaced repetition (mastered items excluded, wrong answers prioritized in reviews)
 * - strict repetition budget per match (<= 20-25% review when healthy, triggering AI for fresh items)
 * - within-match concept/answer deduplication and conciseness preference
 * - stage-safe grade/difficulty tiers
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
    maxReviewRatio = 0.25,
    targetDifficultyScore = difficultyToScore(effectiveDifficulty),
    strictGradeMatch = false,
    strictDifficultyMatch = false,
  } = params

  const cooldownMs = cooldownDays * 86_400_000
  const reviewCooldownMs = reviewCooldownDays * 86_400_000
  const conceptFatigueMs = 3 * 86_400_000
  const hasTopic = tokenizeTopic(topic).length > 0
  const diversifyCategories =
    theme === 'aleatorio' || theme === 'conhecimentos_gerais' || theme === 'simulados'

  // Student-level novelty model: concepts the student already saw (any time) and how recently,
  // plus embeddings of seen questions to catch "same idea, different wording" twins.
  const seenConceptLastMs = new Map<string, number>()
  const seenEmbeddings: number[][] = []
  const themeExposure = new Map<string, number>()
  const exposureWindowMs = 14 * 86_400_000
  const candidateById = new Map<string, BankQuestionCandidate>()
  for (const row of candidates) candidateById.set(row.id, row)

  for (const [qid, rec] of historyByQuestionId.entries()) {
    const row = candidateById.get(qid)
    const tag = String(rec.conceptTag || row?.concept_tag || '').trim().toLowerCase()
    if (tag) {
      seenConceptLastMs.set(tag, Math.max(seenConceptLastMs.get(tag) || 0, rec.lastSeenMs || 0))
    }
    if (row) {
      if (Array.isArray(row.embedding) && row.embedding.length > 0) seenEmbeddings.push(row.embedding)
      if (rec.lastSeenMs > 0 && nowMs - rec.lastSeenMs < exposureWindowMs) {
        const th = row.disciplina_nome || row.theme || 'geral'
        themeExposure.set(th, (themeExposure.get(th) || 0) + 1)
      }
    }
  }
  const maxThemeExposure = Math.max(1, ...Array.from(themeExposure.values()), 1)

  const recentConceptSet = new Set<string>()
  for (const [tag, ms] of seenConceptLastMs.entries()) {
    if (ms > 0 && nowMs - ms < conceptFatigueMs) recentConceptSet.add(tag)
  }

  /**
   * 0 = genuinely new idea for this student.
   * 2 = same/similar concept (or semantic twin) seen before.
   * 3 = same/similar concept seen in the last 3 days.
   */
  const computeNoveltyPenalty = (row: BankQuestionCandidate): number => {
    const tag = String(row.concept_tag || '').trim().toLowerCase()
    let penalty = 0
    if (tag) {
      for (const [seenTag, ms] of seenConceptLastMs.entries()) {
        if (!areConceptsSimilar(tag, seenTag)) continue
        penalty = Math.max(penalty, nowMs - ms < conceptFatigueMs ? 3 : 2)
        if (penalty === 3) break
      }
    }
    if (penalty < 3 && seenEmbeddings.length > 0 && isSemanticEmbeddingDuplicate(row.embedding, seenEmbeddings, 0.86)) {
      penalty = Math.max(penalty, 2)
    }
    return penalty
  }

  interface RankedCandidate {
    row: BankQuestionCandidate
    fitTier: number
    gradePenalty: number
    diffLoss: number
    isStrictGradeEligible: boolean
    isDifficultyEligible: boolean
    conciseRank: number
    conceptFatigue: number
    needsReviewPriority: number
    usageBucket: number
    lastSeenMs: number
    seenCount: number
    /** 0 = new idea; >0 = conceptual/semantic twin of something already seen */
    novelty: number
    rand: number
  }

  const freshList: RankedCandidate[] = []
  const cooledList: RankedCandidate[] = []
  const recentList: RankedCandidate[] = []
  const masteredList: RankedCandidate[] = []

  let eligiblePoolSize = 0
  let trulyFreshCount = 0
  let conceptDuplicateCount = 0

  for (const row of candidates) {
    if (row.is_active === false) continue
    if (!matchesRequestedTheme(row, theme)) continue
    if (hasTopic && !matchesTopicFilter(row, topic)) continue

    const unpackedMedia = unpackOptionsAndQuestionImages(row.options, row.question_images)
    const mediaCheck = detectUnresolvedQuestionMedia({
      questionText: row.question_text,
      questionImages: unpackedMedia.questionImages,
      options: unpackedMedia.options,
    })
    if (mediaCheck.missingMedia) continue

    const fit = getCandidateFitDetails(row, gradeYear, effectiveDifficulty, targetDifficultyScore)
    if (fit === null) continue

    if (
      (!strictGradeMatch || fit.isStrictGradeEligible) &&
      (!strictDifficultyMatch || fit.isDifficultyEligible)
    ) {
      eligiblePoolSize++
    }
    const seenRec = historyByQuestionId.get(row.id)
    const inRecentRoom = recentRoomQuestionIds.has(row.id)
    const conciseRank = resolveRowConciseFlag(row) ? 0 : 1
    const noveltyPenalty = seenRec || inRecentRoom ? 0 : computeNoveltyPenalty(row)
    const exposurePenalty = diversifyCategories
      ? Math.round(((themeExposure.get(row.disciplina_nome || row.theme || 'geral') || 0) / maxThemeExposure) * 2)
      : 0
    const conceptFatigue = noveltyPenalty + exposurePenalty
    const usageBucket = Math.floor(Math.max(0, Number(row.usage_count || 0)) / 3)
    const rand = seededUnitHash(row.id, randomizeSeed)
    const seenCountForRank = seenRec?.seenCount ?? 0

    if (!seenRec && !inRecentRoom) {
      freshList.push({
        row,
        fitTier: fit.fitTier,
        gradePenalty: fit.gradePenalty,
        diffLoss: fit.diffLoss,
        isStrictGradeEligible: fit.isStrictGradeEligible,
        isDifficultyEligible: fit.isDifficultyEligible,
        conciseRank,
        conceptFatigue,
        needsReviewPriority: 0,
        usageBucket,
        lastSeenMs: 0,
        seenCount: 0,
        novelty: noveltyPenalty,
        rand,
      })
      const strictlyMatches =
        (!strictGradeMatch || fit.isStrictGradeEligible) &&
        (!strictDifficultyMatch || fit.isDifficultyEligible)
      if (noveltyPenalty === 0 && strictlyMatches) trulyFreshCount++
      else if (noveltyPenalty > 0 && strictlyMatches) conceptDuplicateCount++
      continue
    }

    const lastSeenMs = seenRec?.lastSeenMs ?? (inRecentRoom ? nowMs : 0)
    const needsReviewPriority = seenRec?.anyIncorrect || (seenRec?.wrongCount ?? 0) > 0 ? 0 : 1

    if (seenRec?.mastered && !inRecentRoom) {
      masteredList.push({
        row,
        fitTier: fit.fitTier,
        gradePenalty: fit.gradePenalty,
        diffLoss: fit.diffLoss,
        isStrictGradeEligible: fit.isStrictGradeEligible,
        isDifficultyEligible: fit.isDifficultyEligible,
        conciseRank,
        conceptFatigue,
        needsReviewPriority: 2,
        usageBucket,
        lastSeenMs,
        seenCount: seenCountForRank,
        novelty: 0,
        rand,
      })
      continue
    }

    const isDueBySpacedRepetition =
      !inRecentRoom &&
      typeof seenRec?.nextReviewMs === 'number' &&
      Number.isFinite(seenRec.nextReviewMs)
        ? nowMs >= seenRec.nextReviewMs
        : null

    const ageMs = Math.max(0, nowMs - lastSeenMs)
    const reqCooldown = seenRec?.anyIncorrect && !inRecentRoom ? reviewCooldownMs : cooldownMs
    const isCooled =
      isDueBySpacedRepetition !== null ? isDueBySpacedRepetition : !inRecentRoom && ageMs >= reqCooldown

    if (isCooled) {
      cooledList.push({
        row,
        fitTier: fit.fitTier,
        gradePenalty: fit.gradePenalty,
        diffLoss: fit.diffLoss,
        isStrictGradeEligible: fit.isStrictGradeEligible,
        isDifficultyEligible: fit.isDifficultyEligible,
        conciseRank,
        conceptFatigue,
        needsReviewPriority,
        usageBucket,
        lastSeenMs,
        seenCount: seenCountForRank,
        novelty: 0,
        rand,
      })
    } else {
      recentList.push({
        row,
        fitTier: fit.fitTier,
        gradePenalty: fit.gradePenalty,
        diffLoss: fit.diffLoss,
        isStrictGradeEligible: fit.isStrictGradeEligible,
        isDifficultyEligible: fit.isDifficultyEligible,
        conciseRank,
        conceptFatigue,
        needsReviewPriority,
        usageBucket,
        lastSeenMs,
        seenCount: seenCountForRank,
        novelty: 0,
        rand,
      })
    }
  }

  const sortFresh = (a: RankedCandidate, b: RankedCandidate) => {
    // Multi-objective loss: grade fit dominates cross-grade leakage, while calibrated difficulty,
    // novelty, theme exposure, and conciseness smoothly rank items within the grade band.
    const lossA = a.gradePenalty + a.diffLoss + a.conceptFatigue * 0.85 + a.conciseRank * 0.5
    const lossB = b.gradePenalty + b.diffLoss + b.conceptFatigue * 0.85 + b.conciseRank * 0.5
    if (Math.abs(lossA - lossB) > 0.001) return lossA - lossB
    if (a.fitTier !== b.fitTier) return a.fitTier - b.fitTier
    if (a.usageBucket !== b.usageBucket) return a.usageBucket - b.usageBucket
    return a.rand - b.rand
  }

  const sortReview = (a: RankedCandidate, b: RankedCandidate) => {
    if (a.gradePenalty !== b.gradePenalty) return a.gradePenalty - b.gradePenalty
    if (a.needsReviewPriority !== b.needsReviewPriority) {
      return a.needsReviewPriority - b.needsReviewPriority
    }
    if (a.conciseRank !== b.conciseRank) return a.conciseRank - b.conciseRank
    if (a.lastSeenMs !== b.lastSeenMs) return a.lastSeenMs - b.lastSeenMs
    if (Math.abs(a.diffLoss - b.diffLoss) > 0.001) return a.diffLoss - b.diffLoss
    return a.rand - b.rand
  }

  // Emergency recycling: least-exposed first (seen once before seen 5x), then wrong answers (learning value), then oldest.
  const sortEmergency = (a: RankedCandidate, b: RankedCandidate) => {
    if (a.gradePenalty !== b.gradePenalty) return a.gradePenalty - b.gradePenalty
    if (a.seenCount !== b.seenCount) return a.seenCount - b.seenCount
    if (a.needsReviewPriority !== b.needsReviewPriority) {
      return a.needsReviewPriority - b.needsReviewPriority
    }
    if (a.lastSeenMs !== b.lastSeenMs) return a.lastSeenMs - b.lastSeenMs
    if (a.fitTier !== b.fitTier) return a.fitTier - b.fitTier
    return a.rand - b.rand
  }

  freshList.sort(sortFresh)
  // Genuinely new ideas matching the strict grade band and difficulty are served first;
  // mismatched-difficulty, cross-cycle/broad unverified rows, and conceptual twins are held in reserve so AI can generate exact-fit items.
  const isStrictFreshFit = (c: RankedCandidate) =>
    (!strictGradeMatch || c.isStrictGradeEligible) &&
    (!strictDifficultyMatch || c.isDifficultyEligible)
  const freshNovelList = freshList.filter(c => c.novelty === 0 && isStrictFreshFit(c))
  const freshDifficultyMismatchReserve = strictDifficultyMatch
    ? freshList.filter(
        c =>
          c.novelty === 0 &&
          (!strictGradeMatch || c.isStrictGradeEligible) &&
          !c.isDifficultyEligible
      )
    : []
  const freshGradeMismatchReserve = strictGradeMatch
    ? freshList.filter(c => c.novelty === 0 && !c.isStrictGradeEligible)
    : []
  const freshTwinList = freshList.filter(c => c.novelty > 0)
  const strictCooledList = cooledList.filter(
    c =>
      (!strictGradeMatch || c.isStrictGradeEligible) &&
      (!strictDifficultyMatch || c.isDifficultyEligible)
  )
  const reserveCooledList = cooledList.filter(
    c =>
      (strictGradeMatch && !c.isStrictGradeEligible) ||
      (strictDifficultyMatch && !c.isDifficultyEligible)
  )
  strictCooledList.sort(sortReview)
  reserveCooledList.sort(sortReview)
  recentList.sort(sortEmergency)
  masteredList.sort(sortEmergency)

  const selected: BankQuestionCandidate[] = []
  const alreadyTexts = new Set<string>()

  // Reserve up to maxReviewForMatch slots for spaced review of mistakes/cooled items ONLY if fresh can fill the rest (or cap recycled items strictly so we still expand via AI)
  const maxReviewPerMatch = Math.max(2, Math.floor(count * maxReviewRatio))
  const dueMistakesAvailable = strictCooledList.filter(c => c.needsReviewPriority === 0).length
  const reservedMistakeSlots =
    dueMistakesAvailable > 0 && freshNovelList.length >= count - 1
      ? Math.min(1, dueMistakesAvailable, maxReviewPerMatch)
      : 0

  const freshTarget = Math.max(0, count - reservedMistakeSlots)
  const freshPicked = pickDiverseFromSortedPool(
    freshNovelList,
    freshTarget,
    selected,
    alreadyTexts,
    diversifyCategories
  )
  selected.push(...freshPicked)

  // If still room (e.g. fewer than freshTarget or reservedMistakeSlots > 0), try remaining fresh items first before review if needed
  let cooledUsed = 0
  let recentUsed = 0

  const canRecycleCooled = hasTopic
    ? eligiblePoolSize >= Math.max(count * 2, 16)
    : eligiblePoolSize >= minHealthyPoolSize

  if (selected.length < count && canRecycleCooled && strictCooledList.length > 0) {
    const reviewBudgetLeft = Math.max(0, maxReviewPerMatch - cooledUsed)
    const cooledLimit = Math.min(count - selected.length, reviewBudgetLeft)
    if (cooledLimit > 0) {
      const cooledPicked = pickDiverseFromSortedPool(
        strictCooledList,
        cooledLimit,
        selected,
        alreadyTexts,
        diversifyCategories
      )
      cooledUsed += cooledPicked.length
      selected.push(...cooledPicked)
    }
  }

  // If we reserved a slot for a mistake review that didn't qualify (e.g. pool < minHealthyPoolSize), fill with fresh!
  if (selected.length < count && freshPicked.length < freshNovelList.length) {
    const extraFresh = pickDiverseFromSortedPool(
      freshNovelList,
      count - selected.length,
      selected,
      alreadyTexts,
      diversifyCategories
    )
    selected.push(...extraFresh)
  }

  const missingAfterFreshAndCooled = Math.max(0, count - selected.length)
  const shouldCallAi = missingAfterFreshAndCooled > 0

  if (allowRecentFallback && selected.length < count) {
    // 1st resort: unseen-but-twin questions in strict grade band beat re-showing exact same question
    if (freshTwinList.length > 0) {
      const twinEmergency = pickDiverseFromSortedPool(
        freshTwinList,
        count - selected.length,
        selected,
        alreadyTexts,
        diversifyCategories
      )
      selected.push(...twinEmergency)
    }
    if (selected.length < count && freshDifficultyMismatchReserve.length > 0) {
      const diffFallback = pickDiverseFromSortedPool(
        freshDifficultyMismatchReserve,
        count - selected.length,
        selected,
        alreadyTexts,
        diversifyCategories
      )
      selected.push(...diffFallback)
    }
    if (selected.length < count && freshGradeMismatchReserve.length > 0) {
      const broadEmergency = pickDiverseFromSortedPool(
        freshGradeMismatchReserve,
        count - selected.length,
        selected,
        alreadyTexts,
        diversifyCategories
      )
      selected.push(...broadEmergency)
    }
    if (selected.length < count && strictCooledList.length > 0) {
      const cooledEmergency = pickDiverseFromSortedPool(
        strictCooledList,
        count - selected.length,
        selected,
        alreadyTexts,
        false
      )
      cooledUsed += cooledEmergency.length
      selected.push(...cooledEmergency)
    }
    if (selected.length < count && reserveCooledList.length > 0) {
      const reserveCooledEmergency = pickDiverseFromSortedPool(
        reserveCooledList,
        count - selected.length,
        selected,
        alreadyTexts,
        false
      )
      cooledUsed += reserveCooledEmergency.length
      selected.push(...reserveCooledEmergency)
    }
    if (selected.length < count && recentList.length > 0) {
      const recentEmergency = pickDiverseFromSortedPool(
        recentList,
        count - selected.length,
        selected,
        alreadyTexts,
        false
      )
      recentUsed += recentEmergency.length
      selected.push(...recentEmergency)
    }
    if (selected.length < count && masteredList.length > 0) {
      const masteredEmergency = pickDiverseFromSortedPool(
        masteredList,
        count - selected.length,
        selected,
        alreadyTexts,
        false
      )
      recentUsed += masteredEmergency.length
      selected.push(...masteredEmergency)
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
    freshPoolSize: trulyFreshCount,
    conceptDuplicatePoolSize: conceptDuplicateCount,
    freshUsed: selected.filter(s => !historyByQuestionId.has(s.id) && !recentRoomQuestionIds.has(s.id)).length,
    cooledUsed,
    recentUsed,
    eligiblePoolSize,
    missingCount: missingAfterFreshAndCooled,
    shouldCallAi,
    aiBatchSize,
  }
}

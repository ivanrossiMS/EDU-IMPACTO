import type { PlayDifficulty } from './types'

export interface StudentAbilityObservation {
  wasCorrect: boolean | null
  difficulty?: PlayDifficulty | string | null
  seenAtMs?: number | null
  assisted?: boolean | null
}

export interface BayesianAbilityEstimate {
  /** Posterior mean ability in [0, 1] */
  theta: number
  /** Statistical confidence in [0, 1] based on effective sample size */
  confidence: number
  /** Recency-weighted effective sample size */
  effectiveSamples: number
}

export interface EmpiricalDifficultyEstimate {
  /** Continuous difficulty score in [0, 2] where 0=easy, 1=medium, 2=hard */
  score: number
  /** Discrete difficulty tier derived from smoothed score */
  effectiveDifficulty: PlayDifficulty
  /** Bayesian-smoothed pass probability in [0, 1] */
  smoothedPassRate: number
}

export interface ParticipantCalibrationInput {
  playerId: string
  ability: BayesianAbilityEstimate
  gradeYear: number
  isEarlyChildhood?: boolean
}

export interface MatchCalibrationResult {
  /** Continuous difficulty target in [0, 2] */
  targetDifficultyScore: number
  /** Discrete difficulty label used for AI prompts and candidate filtering */
  effectiveDifficulty: PlayDifficulty
  /** Enforce strict grade-band matching (avoid cross-cycle & 1..12 catch-all leaks) */
  strictGradeMatch: boolean
  /** Anchor Bayesian ability used for calibration */
  anchorAbility: number
  /** Applied cross-grade cognitive compensation inside the anchor grade */
  gapCompensation: number
}

const PRIOR_ALPHA = 3.6
const PRIOR_BETA = 2.4 // Prior mean = 0.60, strength M = 6.0
const PRIOR_STRENGTH = PRIOR_ALPHA + PRIOR_BETA

export function normalizePlayDifficulty(raw: unknown): PlayDifficulty {
  const val = String(raw || '').trim().toLowerCase()
  if (val === 'easy' || val === 'facil' || val === 'fácil') return 'easy'
  if (val === 'hard' || val === 'dificil' || val === 'difícil') return 'hard'
  return 'medium'
}

export function difficultyToScore(difficulty?: PlayDifficulty | string | null): number {
  if (difficulty === 'easy') return 0
  if (difficulty === 'hard') return 2
  return 1
}

export function scoreToDifficulty(score: number): PlayDifficulty {
  if (score < 0.58) return 'easy'
  if (score > 1.42) return 'hard'
  return 'medium'
}

/**
 * Estimates a student's latent ability (theta in [0, 1]) via Empirical Bayes
 * Beta-Binomial shrinkage with exponential recency decay and item-difficulty weighting.
 */
export function computeBayesianStudentAbility(
  observations: StudentAbilityObservation[],
  nowMs: number = Date.now()
): BayesianAbilityEstimate {
  let weightedSuccesses = 0
  let weightedTotal = 0

  const validObs = (observations || [])
    .filter(o => o && o.wasCorrect !== null && o.wasCorrect !== undefined)
    .slice(0, 30)

  for (const obs of validObs) {
    const seenMs = typeof obs.seenAtMs === 'number' && Number.isFinite(obs.seenAtMs) ? obs.seenAtMs : nowMs
    const ageDays = Math.max(0, (nowMs - seenMs) / 86_400_000)
    const recencyWeight = Math.max(0.35, Math.exp(-ageDays / 28))

    const diff = obs.difficulty
    const itemWeight =
      obs.wasCorrect === true
        ? diff === 'hard'
          ? 1.35
          : diff === 'easy'
            ? 0.75
            : 1.0
        : diff === 'easy'
          ? 1.35
          : diff === 'hard'
            ? 0.75
            : 1.0

    const w = recencyWeight * itemWeight
    weightedTotal += w
    if (obs.wasCorrect === true) {
      // Assisted correct answers count partially so power-heavy wins don't inflate latent ability
      weightedSuccesses += obs.assisted ? w * 0.45 : w
    }
  }

  const theta = (PRIOR_ALPHA + weightedSuccesses) / (PRIOR_STRENGTH + weightedTotal)
  const confidence = weightedTotal / (weightedTotal + PRIOR_STRENGTH)

  return {
    theta: Math.min(0.99, Math.max(0.01, Number(theta.toFixed(4)))),
    confidence: Number(confidence.toFixed(4)),
    effectiveSamples: Number(weightedTotal.toFixed(2)),
  }
}

/**
 * Computes continuous empirical question difficulty in [0, 2] using Beta-Binomial shrinkage
 * toward the question's nominal/calibrated label prior.
 */
export function computeEmpiricalQuestionDifficultyScore(input: {
  difficulty?: PlayDifficulty | string | null
  calibratedDifficulty?: PlayDifficulty | string | null
  attemptsCount?: number | null
  correctCount?: number | null
}): EmpiricalDifficultyEstimate {
  const baseLabel =
    input.calibratedDifficulty === 'easy' ||
    input.calibratedDifficulty === 'medium' ||
    input.calibratedDifficulty === 'hard'
      ? input.calibratedDifficulty
      : input.difficulty === 'easy' || input.difficulty === 'hard'
        ? input.difficulty
        : 'medium'

  const priorPassRate = baseLabel === 'easy' ? 0.82 : baseLabel === 'hard' ? 0.38 : 0.62
  const attempts = Math.max(0, Number(input.attemptsCount || 0))
  const corrects = Math.min(attempts, Math.max(0, Number(input.correctCount || 0)))

  const priorCount = 8
  const smoothedPassRate = (priorCount * priorPassRate + corrects) / (priorCount + attempts)
  const score = Math.min(2, Math.max(0, (0.85 - smoothedPassRate) / 0.24))

  return {
    score: Number(score.toFixed(4)),
    effectiveDifficulty: scoreToDifficulty(score),
    smoothedPassRate: Number(smoothedPassRate.toFixed(4)),
  }
}

function clampScore(v: number): number {
  return Math.min(2, Math.max(0, Number(v.toFixed(3))))
}

function computeLowerQuartileBlend(values: number[]): number {
  if (values.length === 0) return 0.6
  const sorted = [...values].sort((a, b) => a - b)
  const mean = sorted.reduce((acc, v) => acc + v, 0) / sorted.length
  const p25Index = Math.max(0, Math.floor((sorted.length - 1) * 0.25))
  const p25 = sorted[p25Index]
  return 0.65 * p25 + 0.35 * mean
}

/**
 * Calibrates continuous match difficulty and grade strictness across solo, 1v1, 2v2, and classroom modes.
 * - Explicit `easy` / `hard` choices are NEVER flipped into another band (`easy` stays in [0, 0.55],
 *   `hard` stays in [1.45, 2.0]) so the user's difficulty choice is always honored.
 * - `medium` adapts smoothly within [0.25, 1.75] in Solo mode, and within [0.62, 1.38] in competitive modes.
 * - When `autoBalance === false`: locks strictly to the creator's grade and ability.
 * - When `autoBalance === true`: anchors on the lowest grade & lower-quartile participant ability,
 *   adding mild cognitive depth compensation within that lower grade when cross-grade gaps are large.
 */
export function calibrateMatchDifficultyAndGrade(params: {
  mode?: 'solo' | 'challenge' | '1v1' | '2v2' | 'classroom'
  autoBalance: boolean
  baseDifficulty: PlayDifficulty
  anchorGradeYear: number
  gradeGap?: number
  creatorAbility?: BayesianAbilityEstimate
  participants?: ParticipantCalibrationInput[]
}): MatchCalibrationResult {
  const baseDifficulty = normalizePlayDifficulty(params.baseDifficulty)
  const baseScore = difficultyToScore(baseDifficulty)
  const participants = params.participants || []
  const creatorAbility = params.creatorAbility || participants[0]?.ability || {
    theta: 0.6,
    confidence: 0,
    effectiveSamples: 0,
  }

  const bandBounds = (rawScore: number, allowCrossBandMedium: boolean): number => {
    if (baseDifficulty === 'easy') return Math.min(0.55, Math.max(0, rawScore))
    if (baseDifficulty === 'hard') return Math.min(2, Math.max(1.45, rawScore))
    if (allowCrossBandMedium) return Math.min(1.75, Math.max(0.25, rawScore))
    return Math.min(1.38, Math.max(0.62, rawScore))
  }

  // Fixed-level mode (autoBalance === false): ignore opponent grades/abilities completely
  if (!params.autoBalance) {
    const abilityDelta =
      params.mode === 'classroom'
        ? 0
        : Math.min(
            0.55,
            Math.max(-0.55, (creatorAbility.theta - 0.6) * 1.45 * creatorAbility.confidence)
          )
    const targetDifficultyScore = Number(
      bandBounds(baseScore + abilityDelta, params.mode === 'solo').toFixed(3)
    )
    return {
      targetDifficultyScore,
      effectiveDifficulty: scoreToDifficulty(targetDifficultyScore),
      strictGradeMatch: true,
      anchorAbility: creatorAbility.theta,
      gapCompensation: 0,
    }
  }

  // Balanced mode (autoBalance === true): calibrate jointly across participants
  const gradeGap = Math.max(0, Number(params.gradeGap || 0))
  const anchorPlayers =
    gradeGap > 0 && participants.length > 0
      ? participants.filter(
          p =>
            p.gradeYear === params.anchorGradeYear ||
            (params.anchorGradeYear === 1 && p.isEarlyChildhood)
        )
      : participants

  const effectiveGroup = anchorPlayers.length > 0 ? anchorPlayers : participants
  const anchorAbility =
    effectiveGroup.length > 0
      ? computeLowerQuartileBlend(effectiveGroup.map(p => p.ability.theta))
      : creatorAbility.theta
  const anchorConfidence =
    effectiveGroup.length > 0
      ? effectiveGroup.reduce((s, p) => s + p.ability.confidence, 0) / effectiveGroup.length
      : creatorAbility.confidence

  const abilityDelta = Math.min(
    0.6,
    Math.max(-0.65, (anchorAbility - 0.6) * 1.5 * anchorConfidence)
  )

  // When a much older student faces a younger student (e.g. 8º Ano vs 6º Ano),
  // gently raise analytical depth within the younger student's grade ONLY if the younger
  // student is performing solidly (never punishing struggling learners).
  let gapCompensation = 0
  if (gradeGap >= 2 && anchorAbility >= 0.52) {
    gapCompensation = gradeGap >= 3 && anchorAbility >= 0.6 ? 0.32 : 0.22
  }

  const targetDifficultyScore = Number(
    bandBounds(baseScore + abilityDelta + gapCompensation, false).toFixed(3)
  )

  return {
    targetDifficultyScore,
    effectiveDifficulty: scoreToDifficulty(targetDifficultyScore),
    strictGradeMatch: true,
    anchorAbility: Number(anchorAbility.toFixed(4)),
    gapCompensation,
  }
}

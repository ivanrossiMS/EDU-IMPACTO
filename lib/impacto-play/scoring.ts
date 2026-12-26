import type { PlayAnswerData, PlayPowerType } from './types'

export const TIME_PER_QUESTION = 30
export const INITIAL_ENERGY = 0
export const MAX_ENERGY = 5
export const MAX_POWERS_PER_MATCH = 3
export const BASE_CORRECT_POINTS = 100

export function getMaxPowerUses(questionCount: number): number {
  return questionCount <= 5 ? 2 : 3
}

export function calcSpeedBonus(timeUsed: number): number {
  if (timeUsed <= 4) return 45
  if (timeUsed <= 8) return 30
  if (timeUsed <= 14) return 15
  return 0
}

export function calcStreakBonus(streak: number): number {
  if (streak >= 5) return 40
  if (streak >= 3) return 20
  if (streak >= 2) return 10
  return 0
}

export function calcComboMultiplier(streak: number): number {
  if (streak >= 7) return 1.3
  if (streak >= 5) return 1.2
  if (streak >= 3) return 1.1
  return 1.0
}

export interface QuestionScoreResult {
  points: number
  speedBonus: number
  streakBonus: number
  comboMultiplier: number
  newStreak: number
}

export function calcQuestionScore(params: {
  isCorrect: boolean
  timeUsed: number
  streakBefore: number
  shieldAbsorbed?: boolean
  wasSkipped?: boolean
  burnBonusPct?: number
}): QuestionScoreResult {
  const { isCorrect, timeUsed, streakBefore, shieldAbsorbed, wasSkipped, burnBonusPct = 0 } = params

  if (wasSkipped) {
    return { points: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, newStreak: 0 }
  }

  const effectivelyCorrect = isCorrect || Boolean(shieldAbsorbed)
  const newStreak = effectivelyCorrect ? streakBefore + 1 : 0

  if (!isCorrect) {
    return { points: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, newStreak }
  }

  const speedBonus = calcSpeedBonus(timeUsed)
  const comboMultiplier = calcComboMultiplier(newStreak)
  const streakBonus = calcStreakBonus(newStreak)
  const basePoints = Math.round(BASE_CORRECT_POINTS * comboMultiplier + speedBonus + streakBonus)
  const points = burnBonusPct > 0 ? Math.round(basePoints * (1 + burnBonusPct / 100)) : basePoints

  return { points, speedBonus, streakBonus, comboMultiplier, newStreak }
}

export interface QuestionScoreBreakdown {
  basePoints: number
  comboMultiplier: number
  comboBasePoints: number
  comboBonusPoints: number
  speedBonus: number
  streakBonus: number
  subtotalBeforeBurn: number
  burnBonusPct: number
  burnBonusPoints: number
  totalPoints: number
  formulaText: string
}

/**
 * Decompõe a pontuação de um acerto nos seus fatores e monta a fórmula legível do cálculo:
 * points = round((round(100 * comboMultiplier) + speedBonus + streakBonus) * (1 + burnBonusPct / 100)).
 */
export function buildQuestionScoreBreakdown(params: {
  pointsEarned: number
  speedBonus?: number
  streakBonus?: number
  comboMultiplier?: number
  burnBonusPct?: number
}): QuestionScoreBreakdown | null {
  const totalPoints = Math.max(0, Math.round(Number(params.pointsEarned || 0)))
  if (totalPoints <= 0) return null

  const rawCombo = Number(params.comboMultiplier || 1)
  const comboMultiplier = Number.isFinite(rawCombo) && rawCombo > 1 ? Math.round(rawCombo * 10) / 10 : 1
  const comboBasePoints = Math.round(BASE_CORRECT_POINTS * comboMultiplier)
  const comboBonusPoints = Math.max(0, comboBasePoints - BASE_CORRECT_POINTS)
  const speedBonus = Math.max(0, Math.round(Number(params.speedBonus || 0)))
  const streakBonus = Math.max(0, Math.round(Number(params.streakBonus || 0)))
  const subtotalBeforeBurn = comboBasePoints + speedBonus + streakBonus

  const rawBurnPct = Math.max(0, Math.round(Number(params.burnBonusPct || 0)))
  const burnBonusPoints = Math.max(0, totalPoints - subtotalBeforeBurn)
  const burnBonusPct =
    rawBurnPct > 0
      ? rawBurnPct
      : burnBonusPoints > 0 && subtotalBeforeBurn > 0
        ? Math.round((burnBonusPoints / subtotalBeforeBurn) * 100)
        : 0

  if (subtotalBeforeBurn + burnBonusPoints !== totalPoints) {
    return {
      basePoints: BASE_CORRECT_POINTS,
      comboMultiplier,
      comboBasePoints,
      comboBonusPoints,
      speedBonus,
      streakBonus,
      subtotalBeforeBurn,
      burnBonusPct,
      burnBonusPoints: 0,
      totalPoints,
      formulaText: `${totalPoints} pts`,
    }
  }

  const baseTerm =
    comboMultiplier > 1
      ? `(${BASE_CORRECT_POINTS} × ${comboMultiplier.toFixed(1)} = ${comboBasePoints})`
      : `${BASE_CORRECT_POINTS} base`

  const terms = [baseTerm]
  if (speedBonus > 0) terms.push(`${speedBonus} rapidez`)
  if (streakBonus > 0) terms.push(`${streakBonus} sequência`)
  const sumExpr = terms.join(' + ')

  let formulaText = `${sumExpr} = ${totalPoints} pts`
  if (burnBonusPoints > 0) {
    const wrapped = terms.length > 1 || comboMultiplier > 1 ? `[${sumExpr}]` : sumExpr
    const burnLabel =
      burnBonusPct > 0
        ? `${burnBonusPoints} Supernova (+${burnBonusPct}%)`
        : `${burnBonusPoints} Supernova`
    formulaText = `${wrapped} + ${burnLabel} = ${totalPoints} pts`
  }

  return {
    basePoints: BASE_CORRECT_POINTS,
    comboMultiplier,
    comboBasePoints,
    comboBonusPoints,
    speedBonus,
    streakBonus,
    subtotalBeforeBurn,
    burnBonusPct,
    burnBonusPoints,
    totalPoints,
    formulaText,
  }
}

export function calcEnergyGain(newStreak: number, turboActive = false): number {
  const base = newStreak >= 2 ? 2 : 1
  return turboActive ? base * 2 : base
}

export function calcTotalDetailed(data: PlayAnswerData[]) {
  if (!data.length) {
    return {
      totalPoints: 0,
      correctCount: 0,
      accuracy: 0,
      avgTimeUsed: 0,
      maxStreak: 0,
      powersUsed: [] as PlayPowerType[],
    }
  }

  const totalPoints = data.reduce((s, d) => s + (d.pointsEarned || 0), 0)
  const correctCount = data.filter(d => d.isCorrect).length
  const accuracy = Math.round((correctCount / data.length) * 100)
  const avgTimeUsed = Math.round(data.reduce((s, d) => s + (d.timeUsed || 0), 0) / data.length)

  let maxStreak = 0
  let cur = 0
  for (const d of data) {
    if (d.isCorrect || d.shieldActivated) {
      cur++
      maxStreak = Math.max(maxStreak, cur)
    } else {
      cur = 0
    }
  }

  const powersUsed = data.filter(d => Boolean(d.powerUsed)).map(d => d.powerUsed!)

  return { totalPoints, correctCount, accuracy, avgTimeUsed, maxStreak, powersUsed }
}

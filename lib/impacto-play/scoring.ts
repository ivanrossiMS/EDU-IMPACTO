import type { PlayAnswerData, PlayPowerType } from './types'
import { formatBonusMultiplierLabel, type PlayPowerEffectsConfig } from './powerEffects'

export const TIME_PER_QUESTION = 30
export const INITIAL_ENERGY = 0
export const MAX_ENERGY = 5
export const MAX_POWERS_PER_MATCH = 3
export const BASE_CORRECT_POINTS = 100
export const MAX_SPEED_BONUS = 45

export function getMaxPowerUses(questionCount: number): number {
  return questionCount <= 5 ? 2 : 3
}

export interface SpeedBonusThresholds {
  relampagoMax: number
  velozMax: number
  agilMax: number
}

export type SpeedBonusTierId = 'relampago' | 'veloz' | 'agil' | 'precisao'

export interface SpeedBonusTierInfo {
  tier: SpeedBonusTierId
  bonus: number
  thresholds: SpeedBonusThresholds
}

/**
 * Calcula as janelas de tempo (em segundos) de acordo com o tempo total da questão:
 * - Relâmpago (+45): primeiros ~17% (1/6) do tempo (mín. 3s)
 * - Veloz (+30): até ~33% (1/3) do tempo
 * - Ágil (+15): até ~53% do tempo
 */
export function getSpeedBonusThresholds(timeMax: number = TIME_PER_QUESTION): SpeedBonusThresholds {
  const safeMax =
    Number.isFinite(timeMax) && timeMax > 0 ? Math.max(10, Math.round(timeMax)) : TIME_PER_QUESTION
  const relampagoMax = Math.max(3, Math.ceil(safeMax / 6))
  const velozMax = Math.max(relampagoMax + 2, Math.round(safeMax / 3))
  const agilMax = Math.max(velozMax + 2, Math.round(safeMax * 0.53))
  return { relampagoMax, velozMax, agilMax }
}

export function getSpeedBonusTier(
  timeUsed: number,
  timeMax: number = TIME_PER_QUESTION
): SpeedBonusTierInfo {
  const thresholds = getSpeedBonusThresholds(timeMax)
  const safeUsed = Number.isFinite(timeUsed) ? Math.max(0, timeUsed) : thresholds.agilMax + 1
  if (safeUsed <= thresholds.relampagoMax) {
    return { tier: 'relampago', bonus: MAX_SPEED_BONUS, thresholds }
  }
  if (safeUsed <= thresholds.velozMax) {
    return { tier: 'veloz', bonus: 30, thresholds }
  }
  if (safeUsed <= thresholds.agilMax) {
    return { tier: 'agil', bonus: 15, thresholds }
  }
  return { tier: 'precisao', bonus: 0, thresholds }
}

export function calcSpeedBonus(timeUsed: number, timeMax: number = TIME_PER_QUESTION): number {
  return getSpeedBonusTier(timeUsed, timeMax).bonus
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

export const DOUBLE_CHOICE_SCORE_RATIO = 0.6

export function calcQuestionScore(params: {
  isCorrect: boolean
  timeUsed: number
  timeMax?: number
  streakBefore: number
  shieldAbsorbed?: boolean
  wasSkipped?: boolean
  burnBonusPct?: number
  maxBetActive?: boolean
  doubleChoiceActive?: boolean
  lightningReflexActive?: boolean
  powerEffects?: Partial<PlayPowerEffectsConfig>
}): QuestionScoreResult {
  const {
    isCorrect,
    timeUsed,
    timeMax = TIME_PER_QUESTION,
    streakBefore,
    shieldAbsorbed,
    wasSkipped,
    burnBonusPct = 0,
    maxBetActive = false,
    doubleChoiceActive = false,
    lightningReflexActive = false,
    powerEffects,
  } = params

  if (wasSkipped) {
    return { points: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, newStreak: 0 }
  }

  // Aposta Máxima é incompatível com proteção de combo
  const effectiveShield = maxBetActive ? false : Boolean(shieldAbsorbed)
  const effectivelyCorrect = isCorrect || effectiveShield
  const newStreak = effectivelyCorrect ? streakBefore + 1 : 0

  if (!isCorrect) {
    return { points: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, newStreak }
  }

  const configuredReflexoPoints =
    typeof powerEffects?.reflexoPoints === 'number' && Number.isFinite(powerEffects.reflexoPoints)
      ? Math.max(1, Math.round(powerEffects.reflexoPoints))
      : MAX_SPEED_BONUS
  const speedBonus = lightningReflexActive ? configuredReflexoPoints : calcSpeedBonus(timeUsed, timeMax)
  const comboMultiplier = calcComboMultiplier(newStreak)
  const streakBonus = calcStreakBonus(newStreak)
  const basePoints = Math.round(BASE_CORRECT_POINTS * comboMultiplier + speedBonus + streakBonus)
  const configuredMaxBetPct =
    typeof powerEffects?.apostaMaximaBonusPct === 'number' &&
    Number.isFinite(powerEffects.apostaMaximaBonusPct)
      ? Math.max(1, Math.round(powerEffects.apostaMaximaBonusPct))
      : 100
  const effectiveBonusPct = maxBetActive ? Math.max(configuredMaxBetPct, burnBonusPct) : burnBonusPct
  const pointsBeforeDoubleChoice =
    effectiveBonusPct > 0 ? Math.round(basePoints * (1 + effectiveBonusPct / 100)) : basePoints
  const configuredDoublePct =
    typeof powerEffects?.duplaEscolhaPct === 'number' && Number.isFinite(powerEffects.duplaEscolhaPct)
      ? Math.min(100, Math.max(1, Math.round(powerEffects.duplaEscolhaPct)))
      : Math.round(DOUBLE_CHOICE_SCORE_RATIO * 100)
  const points = doubleChoiceActive
    ? Math.round(pointsBeforeDoubleChoice * (configuredDoublePct / 100))
    : pointsBeforeDoubleChoice

  return { points, speedBonus, streakBonus, comboMultiplier, newStreak }
}

/**
 * Calcula a maior sequência perdida (≥ 2) nas respostas anteriores da partida,
 * retornando 0 caso não haja uma sequência anterior maior que a atual para restaurar.
 */
export function computeRestorableFenixStreak(
  answers: PlayAnswerData[] | null | undefined,
  currentStreak = 0
): number {
  if (!Array.isArray(answers) || answers.length === 0) return 0
  let running = 0
  let maxLost = 0
  for (const ans of answers) {
    if (ans?.isCorrect || ans?.shieldActivated) {
      running++
    } else {
      if (running >= 2) {
        maxLost = Math.max(maxLost, running)
      }
      running = 0
    }
  }
  if (maxLost < 2 || currentStreak >= maxLost) return 0
  return maxLost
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
  maxBetActive: boolean
  maxBetMultLabel: string
  doubleChoiceActive: boolean
  doubleChoicePct: number
  bombaRelogioBonusPoints: number
  totalPoints: number
  formulaText: string
}

/**
 * Decompõe a pontuação de um acerto nos seus fatores e monta a fórmula legível do cálculo:
 * points = round((round(100 * comboMultiplier) + speedBonus + streakBonus) * (1 + burnBonusPct / 100) * (doubleChoiceActive ? doubleChoicePct / 100 : 1)) + bombaRelogioBonusPoints.
 */
export function buildQuestionScoreBreakdown(params: {
  pointsEarned: number
  speedBonus?: number
  streakBonus?: number
  comboMultiplier?: number
  burnBonusPct?: number
  maxBetActive?: boolean
  maxBetBonusPct?: number
  doubleChoiceActive?: boolean
  doubleChoicePct?: number
  bombaRelogioBonusPoints?: number
}): QuestionScoreBreakdown | null {
  const totalPoints = Math.max(0, Math.round(Number(params.pointsEarned || 0)))
  if (totalPoints <= 0) return null

  const maxBetActive = Boolean(params.maxBetActive)
  const doubleChoiceActive = Boolean(params.doubleChoiceActive)
  const doubleChoicePct =
    typeof params.doubleChoicePct === 'number' && Number.isFinite(params.doubleChoicePct)
      ? Math.min(100, Math.max(1, Math.round(params.doubleChoicePct)))
      : Math.round(DOUBLE_CHOICE_SCORE_RATIO * 100)
  const doubleChoiceRatio = doubleChoicePct / 100
  const maxBetBonusPct =
    typeof params.maxBetBonusPct === 'number' && Number.isFinite(params.maxBetBonusPct)
      ? Math.max(1, Math.round(params.maxBetBonusPct))
      : 100
  const maxBetMultLabel = formatBonusMultiplierLabel(maxBetBonusPct)
  const bombaBonus = Math.max(0, Math.round(Number(params.bombaRelogioBonusPoints || 0)))
  const questionPoints = Math.max(0, totalPoints - bombaBonus)

  const rawCombo = Number(params.comboMultiplier || 1)
  const comboMultiplier = Number.isFinite(rawCombo) && rawCombo > 1 ? Math.round(rawCombo * 10) / 10 : 1
  const comboBasePoints = Math.round(BASE_CORRECT_POINTS * comboMultiplier)
  const comboBonusPoints = Math.max(0, comboBasePoints - BASE_CORRECT_POINTS)
  const speedBonus = Math.max(0, Math.round(Number(params.speedBonus || 0)))
  const streakBonus = Math.max(0, Math.round(Number(params.streakBonus || 0)))
  const subtotalBeforeBurn = comboBasePoints + speedBonus + streakBonus

  const rawBurnPct = Math.max(0, Math.round(Number(params.burnBonusPct || 0)))
  let burnBonusPoints = 0
  let burnBonusPct = rawBurnPct

  if (doubleChoiceActive) {
    const inferredBurnPct = rawBurnPct > 0 ? rawBurnPct : maxBetActive ? maxBetBonusPct : 0
    burnBonusPct = inferredBurnPct
    burnBonusPoints = inferredBurnPct > 0 ? Math.round(subtotalBeforeBurn * (inferredBurnPct / 100)) : 0
    const expectedQuestionPoints = Math.round((subtotalBeforeBurn + burnBonusPoints) * doubleChoiceRatio)
    if (expectedQuestionPoints !== questionPoints) {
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
        maxBetActive,
        maxBetMultLabel,
        doubleChoiceActive,
        doubleChoicePct,
        bombaRelogioBonusPoints: bombaBonus,
        totalPoints,
        formulaText: `${totalPoints} pts`,
      }
    }
  } else {
    burnBonusPoints = Math.max(0, questionPoints - subtotalBeforeBurn)
    burnBonusPct =
      rawBurnPct > 0
        ? rawBurnPct
        : burnBonusPoints > 0 && subtotalBeforeBurn > 0
          ? Math.round((burnBonusPoints / subtotalBeforeBurn) * 100)
          : 0

    if (subtotalBeforeBurn + burnBonusPoints + bombaBonus !== totalPoints) {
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
        maxBetActive,
        maxBetMultLabel,
        doubleChoiceActive: false,
        doubleChoicePct,
        bombaRelogioBonusPoints: bombaBonus,
        totalPoints,
        formulaText: `${totalPoints} pts`,
      }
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

  let expr = sumExpr
  if (burnBonusPoints > 0) {
    const wrapped = terms.length > 1 || comboMultiplier > 1 ? `[${sumExpr}]` : sumExpr
    const effectiveMaxBetLabel =
      burnBonusPct > 0 ? formatBonusMultiplierLabel(burnBonusPct) : maxBetMultLabel
    const burnLabel = maxBetActive
      ? `${burnBonusPoints} Aposta Máxima (${effectiveMaxBetLabel})`
      : burnBonusPct > 0
        ? `${burnBonusPoints} Supernova (+${burnBonusPct}%)`
        : `${burnBonusPoints} Supernova`
    expr = `${wrapped} + ${burnLabel}`
  }

  if (doubleChoiceActive) {
    expr = `(${expr}) × ${doubleChoicePct}% Dupla Escolha`
  }
  if (bombaBonus > 0) {
    expr = `${expr} + ${bombaBonus} Bomba Relógio`
  }

  const formulaText = `${expr} = ${totalPoints} pts`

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
    maxBetActive,
    maxBetMultLabel:
      burnBonusPct > 0 ? formatBonusMultiplierLabel(burnBonusPct) : maxBetMultLabel,
    doubleChoiceActive,
    doubleChoicePct,
    bombaRelogioBonusPoints: bombaBonus,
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

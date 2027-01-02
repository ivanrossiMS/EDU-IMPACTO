import type { PlayAvatarCatalogSeedItem } from './avatarCatalogSeed'
import {
  PASSIVE_POWERS_LIST,
  type PassivePowerDefinition,
  type PassivePowerId,
} from './passivePowers'
import { buildSnakeCatalog, type SnakeCatalogItem } from './snake/cosmeticsMeta'
import { computeSoloMedalPct } from './geoguess/scopes'
import type { SnakeCosmeticCategory } from './snake/types'

export type CrateTier = 'wood' | 'bronze' | 'silver' | 'gold' | 'diamond'
export type CrateTierWeights = Record<CrateTier, number>
export const CRATE_TIERS_ORDER: CrateTier[] = ['wood', 'bronze', 'silver', 'gold', 'diamond']
export type CrateRarity = 'common' | 'rare' | 'epic' | 'legendary'
export type CrateRewardKind =
  | 'xp'
  | 'coins'
  | 'avatar'
  | 'sticker'
  | 'background'
  | 'border'
  | 'snake_skin'
  | 'snake_head'
  | 'snake_hat'
  | 'snake_trail'
  | 'passive_power'
export type CrateSourceMode = 'solo' | 'duel' | 'arena' | 'pirate' | 'snake' | 'geoguess'
export type CrateMatchOutcome = 'victory' | 'draw' | 'defeat' | 'podium' | 'solo'

export interface CrateRewardItem {
  id: string
  kind: CrateRewardKind
  rarity: CrateRarity
  name: string
  subtitle: string
  amount?: number
  catalogItemId?: string
  assetUrl?: string
  snakeCategory?: SnakeCosmeticCategory
  snakeItemId?: string
  snakeEmoji?: string
  snakeColors?: string[]
  passivePowerId?: PassivePowerId
  passiveEmoji?: string
  passiveColor?: string
  passiveSecondaryColor?: string
  duplicateFallback?: {
    coins: number
    xp: number
  }
}

export interface CrateTierMeta {
  tier: CrateTier
  label: string
  tagline: string
  emoji: string
  accentHex: string
  glowRgba: string
  gradient: string
  borderClass: string
}

export const CRATE_TIER_META: Record<CrateTier, CrateTierMeta> = {
  wood: {
    tier: 'wood',
    label: 'Caixa de Treino',
    tagline: 'Recompensa básica de aquecimento',
    emoji: '📦',
    accentHex: '#a8a29e',
    glowRgba: 'rgba(168, 162, 158, 0.45)',
    gradient: 'from-stone-600 via-amber-900/70 to-stone-800',
    borderClass: 'border-stone-400/40',
  },
  bronze: {
    tier: 'bronze',
    label: 'Caixa Bronze',
    tagline: 'Esforço reconhecido na arena',
    emoji: '🥉',
    accentHex: '#d97706',
    glowRgba: 'rgba(217, 119, 6, 0.5)',
    gradient: 'from-amber-700 via-orange-900 to-stone-900',
    borderClass: 'border-amber-500/50',
  },
  silver: {
    tier: 'silver',
    label: 'Caixa Prata',
    tagline: 'Desempenho sólido de competidor',
    emoji: '🥈',
    accentHex: '#38bdf8',
    glowRgba: 'rgba(56, 189, 248, 0.55)',
    gradient: 'from-slate-500 via-sky-900 to-slate-900',
    borderClass: 'border-sky-400/55',
  },
  gold: {
    tier: 'gold',
    label: 'Caixa Ouro',
    tagline: 'Prêmio de campeão da partida',
    emoji: '🥇',
    accentHex: '#facc15',
    glowRgba: 'rgba(250, 204, 21, 0.65)',
    gradient: 'from-yellow-500 via-amber-700 to-yellow-950',
    borderClass: 'border-yellow-400/70',
  },
  diamond: {
    tier: 'diamond',
    label: 'Caixa Diamante',
    tagline: 'Lendária • Elite absoluta do Impacto Play',
    emoji: '💎',
    accentHex: '#c084fc',
    glowRgba: 'rgba(192, 132, 252, 0.72)',
    gradient: 'from-cyan-400 via-violet-700 to-fuchsia-900',
    borderClass: 'border-fuchsia-400/75',
  },
}

export const RARITY_META: Record<
  CrateRarity,
  {
    label: string
    colorHex: string
    bgClass: string
    borderClass: string
    textClass: string
    glowRgba: string
  }
> = {
  common: {
    label: 'Comum',
    colorHex: '#94a3b8',
    bgClass: 'from-slate-700/80 to-slate-900/95',
    borderClass: 'border-slate-400/50',
    textClass: 'text-slate-200',
    glowRgba: 'rgba(148, 163, 184, 0.45)',
  },
  rare: {
    label: 'Raro',
    colorHex: '#38bdf8',
    bgClass: 'from-sky-600/70 to-blue-950/95',
    borderClass: 'border-sky-400/70',
    textClass: 'text-sky-200',
    glowRgba: 'rgba(56, 189, 248, 0.65)',
  },
  epic: {
    label: 'Épico',
    colorHex: '#c084fc',
    bgClass: 'from-violet-600/75 to-purple-950/95',
    borderClass: 'border-purple-400/80',
    textClass: 'text-purple-200',
    glowRgba: 'rgba(192, 132, 252, 0.75)',
  },
  legendary: {
    label: 'Lendário',
    colorHex: '#facc15',
    bgClass: 'from-amber-500/80 via-orange-700/75 to-yellow-950/95',
    borderClass: 'border-amber-300/90',
    textClass: 'text-amber-200',
    glowRgba: 'rgba(250, 204, 21, 0.85)',
  },
}

export interface GeoCrateStats {
  mode?: string
  isSolo?: boolean
  isDraw?: boolean
  isHardcore?: boolean
  isChallenge?: boolean
  totalScore?: number
  maxPossibleScore?: number
  roundsPlayed?: number
  countriesHit?: number
  citiesHit?: number
  perfectGuesses?: number
  avgErrorKm?: number
  soloMedal?: string
  finalRank?: number
  totalParticipants?: number
  teamBased?: boolean
  teamRank?: number
  totalTeams?: number
  durationSeconds?: number
}

export interface CrateEvaluationInput {
  source: CrateSourceMode
  outcome: CrateMatchOutcome
  correctCount: number
  totalQuestions: number
  detailedScore: number
  playerLevel: number
  difficulty?: string
  rank?: number
  totalParticipants?: number
  teamBased?: boolean
  teamRank?: number
  totalTeams?: number
  pirateMatchMode?: 'solo' | 'duel' | 'arena'
  snakeStats?: {
    mode?: string
    finalRank?: number
    totalParticipants?: number
    teamRank?: number
    totalTeams?: number
    isWinner?: boolean
    isDraw?: boolean
    maxMass?: number
    eliminations?: number
    bonusGemsEaten?: number
    megaCoresEaten?: number
    durationSeconds?: number
    finalScore?: number
  }
  geoStats?: GeoCrateStats
}

export function resolveGeoCrateOutcome(params: {
  isSolo: boolean
  isWinner: boolean
  isDraw?: boolean
  rank: number
  totalParticipants: number
  teamBased?: boolean
  teamRank?: number
  totalTeams?: number
}): CrateMatchOutcome {
  if (params.isSolo) return 'solo'
  if (params.isWinner) return 'victory'
  if (params.isDraw) return 'draw'
  const effPool = params.teamBased && params.totalTeams ? params.totalTeams : params.totalParticipants
  const effPos = params.teamBased && params.teamRank ? params.teamRank : params.rank
  if (effPool >= 3 && (effPos === 2 || (effPos === 3 && effPool >= 4))) {
    return 'podium'
  }
  return 'defeat'
}

export interface CrateEvaluationResult {
  tier: CrateTier
  representativeTier: CrateTier
  tierWeights: CrateTierWeights
  positionLabel: string
  positionPercentile: number
  performanceFactor: number
  powerScore: number
  accuracyPct: number
  levelMultiplier: number
  xpLevelMultiplier?: number
  isSolo?: boolean
  rarityWeights: Record<CrateRarity, number>
}

export const BASE_TIER_RARITY_WEIGHTS: Record<CrateTier, Record<CrateRarity, number>> = {
  wood: { common: 82, rare: 16, epic: 2, legendary: 0 },
  bronze: { common: 60, rare: 30, epic: 9, legendary: 1 },
  silver: { common: 42, rare: 40, epic: 15, legendary: 3 },
  gold: { common: 26, rare: 44, epic: 23, legendary: 7 },
  diamond: { common: 14, rare: 38, epic: 34, legendary: 14 },
}

function applyLevelRarityShift(
  base: Record<CrateRarity, number>,
  safeLevel: number,
  outcome: CrateMatchOutcome = 'defeat'
): Record<CrateRarity, number> {
  // Bônus sutil de raridade por nível (máx. +5 pts) + polimento por vitória/pódio (+3/+1 pts)
  const levelShift = Math.min(5, Math.floor((safeLevel - 1) / 10))
  const outcomeShift = outcome === 'victory' ? 3 : outcome === 'draw' || outcome === 'podium' ? 1 : 0
  const rawShift = levelShift + outcomeShift
  const w = { ...base }
  const maxTake = Math.max(0, w.common - Math.ceil(base.common * 0.55))
  const takeFromCommon = Math.min(maxTake, rawShift)
  if (takeFromCommon <= 0) return w

  w.common -= takeFromCommon
  const addRare = Math.ceil(takeFromCommon * 0.45)
  const addEpic = Math.floor(takeFromCommon * 0.35)
  const addLegendary = Math.max(0, takeFromCommon - addRare - addEpic)
  w.rare += addRare
  w.epic += addEpic
  if (base.legendary > 0) {
    w.legendary += addLegendary
  } else {
    w.epic += addLegendary
  }
  return w
}

function clampNum(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min
  return Math.min(max, Math.max(min, v))
}

function normalizeTierWeightsTo100(raw: Record<CrateTier, number>): CrateTierWeights {
  const clamped: Record<CrateTier, number> = {
    wood: Math.max(0, raw.wood || 0),
    bronze: Math.max(0, raw.bronze || 0),
    silver: Math.max(0, raw.silver || 0),
    gold: Math.max(0, raw.gold || 0),
    diamond: Math.max(0, raw.diamond || 0),
  }
  const sum = CRATE_TIERS_ORDER.reduce((s, t) => s + clamped[t], 0)
  if (sum <= 0) {
    return { wood: 100, bronze: 0, silver: 0, gold: 0, diamond: 0 }
  }

  const exact = CRATE_TIERS_ORDER.map(t => ({
    tier: t,
    val: (clamped[t] / sum) * 100,
  }))
  const floored: CrateTierWeights = {
    wood: Math.floor(exact[0].val),
    bronze: Math.floor(exact[1].val),
    silver: Math.floor(exact[2].val),
    gold: Math.floor(exact[3].val),
    diamond: Math.floor(exact[4].val),
  }
  let remainder = 100 - CRATE_TIERS_ORDER.reduce((s, t) => s + floored[t], 0)
  const byFraction = [...exact]
    .filter(e => clamped[e.tier] > 0)
    .sort((a, b) => (b.val - Math.floor(b.val)) - (a.val - Math.floor(a.val)))

  let idx = 0
  while (remainder > 0 && byFraction.length > 0) {
    const target = byFraction[idx % byFraction.length].tier
    floored[target] += 1
    remainder -= 1
    idx += 1
  }
  return floored
}

function interpolateTierStops(
  score: number,
  stops: Array<{ at: number; weights: CrateTierWeights }>
): CrateTierWeights {
  const clamped = clampNum(score, stops[0].at, stops[stops.length - 1].at)
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    if (clamped >= a.at && clamped <= b.at) {
      const span = Math.max(1e-6, b.at - a.at)
      const t = (clamped - a.at) / span
      return normalizeTierWeightsTo100({
        wood: a.weights.wood + (b.weights.wood - a.weights.wood) * t,
        bronze: a.weights.bronze + (b.weights.bronze - a.weights.bronze) * t,
        silver: a.weights.silver + (b.weights.silver - a.weights.silver) * t,
        gold: a.weights.gold + (b.weights.gold - a.weights.gold) * t,
        diamond: a.weights.diamond + (b.weights.diamond - a.weights.diamond) * t,
      })
    }
  }
  return stops[stops.length - 1].weights
}

function pickModalTier(weights: CrateTierWeights): CrateTier {
  // Tie-break favoring higher tier when equal
  let bestTier: CrateTier = 'wood'
  let bestWeight = -1
  for (const tier of CRATE_TIERS_ORDER) {
    const w = weights[tier] || 0
    if (w >= bestWeight) {
      bestWeight = w
      bestTier = tier
    }
  }
  return bestTier
}

const VICTORY_TIER_STOPS: Array<{ at: number; weights: CrateTierWeights }> = [
  { at: 0, weights: { wood: 0, bronze: 28, silver: 46, gold: 22, diamond: 4 } },
  { at: 50, weights: { wood: 0, bronze: 14, silver: 36, gold: 36, diamond: 14 } },
  { at: 75, weights: { wood: 0, bronze: 7, silver: 24, gold: 45, diamond: 24 } },
  { at: 100, weights: { wood: 0, bronze: 2, silver: 9, gold: 34, diamond: 55 } },
]

const DRAW_TIER_STOPS: Array<{ at: number; weights: CrateTierWeights }> = [
  { at: 0, weights: { wood: 10, bronze: 38, silver: 38, gold: 12, diamond: 2 } },
  { at: 50, weights: { wood: 3, bronze: 25, silver: 42, gold: 23, diamond: 7 } },
  { at: 100, weights: { wood: 0, bronze: 12, silver: 34, gold: 36, diamond: 18 } },
]

const NON_WINNER_TIER_STOPS: Array<{ at: number; weights: CrateTierWeights }> = [
  { at: 0, weights: { wood: 84, bronze: 16, silver: 0, gold: 0, diamond: 0 } },
  { at: 20, weights: { wood: 64, bronze: 30, silver: 6, gold: 0, diamond: 0 } },
  { at: 36, weights: { wood: 42, bronze: 42, silver: 14, gold: 2, diamond: 0 } },
  { at: 56, weights: { wood: 16, bronze: 38, silver: 34, gold: 10, diamond: 2 } },
  { at: 74, weights: { wood: 5, bronze: 26, silver: 43, gold: 21, diamond: 5 } },
  { at: 92, weights: { wood: 2, bronze: 16, silver: 40, gold: 31, diamond: 11 } },
]

function computeMultiplayerPlacement(params: {
  outcome: CrateMatchOutcome
  rank?: number
  totalParticipants?: number
  teamBased?: boolean
  teamRank?: number
  totalTeams?: number
  performanceFactor: number
  isSnake?: boolean
  snakeMode?: string
}): {
  tierWeights: CrateTierWeights
  positionScore: number
  positionPercentile: number
  positionLabel: string
} {
  const {
    outcome,
    teamBased = false,
    performanceFactor,
    isSnake = false,
    snakeMode,
  } = params

  const defaultTotal = isSnake
    ? snakeMode === 'duelo_1v1'
      ? 2
      : 10
    : 2

  const safeTotal = Math.max(1, Math.round(params.totalParticipants || defaultTotal))
  const safeRank = clampNum(
    Math.round(params.rank || (outcome === 'victory' || outcome === 'draw' ? 1 : 2)),
    1,
    Math.max(safeTotal, 1)
  )

  const defaultTeamCount = snakeMode === 'equipes' ? 4 : snakeMode === 'batalha_turmas' ? 3 : 2
  const safeTotalTeams = teamBased ? Math.max(2, Math.round(params.totalTeams || defaultTeamCount)) : 0
  const safeTeamRank = teamBased
    ? clampNum(Math.round(params.teamRank || (outcome === 'victory' || outcome === 'draw' ? 1 : 2)), 1, safeTotalTeams)
    : 0

  if (outcome === 'victory') {
    const tierWeights = interpolateTierStops(performanceFactor, VICTORY_TIER_STOPS)
    return {
      tierWeights,
      positionScore: 100,
      positionPercentile: 100,
      positionLabel: teamBased ? '🏆 Equipe Campeã • Vitória' : '🏆 1º Lugar • Vitória',
    }
  }

  if (outcome === 'draw') {
    const tierWeights = interpolateTierStops(performanceFactor, DRAW_TIER_STOPS)
    return {
      tierWeights,
      positionScore: 86,
      positionPercentile: 90,
      positionLabel: teamBased ? '🤝 Empate na Liderança' : '🤝 Empate no Topo',
    }
  }

  // Non-winner placement decay
  const effectiveTotal = teamBased ? safeTotalTeams : safeTotal
  const effectiveRank = teamBased ? safeTeamRank : safeRank

  if (effectiveTotal <= 2) {
    // 1v1 / 2-team defeat: individual performance still softens a close loss (22 base -> up to 36)
    const individualShare =
      teamBased && safeTotal >= 2
        ? ((safeTotal - safeRank) / Math.max(1, safeTotal - 1)) * 6
        : 0
    const posScore = 22
    const nonWinnerQuality = clampNum(posScore * 0.72 + performanceFactor * 0.28 + individualShare, 0, 52)
    return {
      tierWeights: interpolateTierStops(nonWinnerQuality, NON_WINNER_TIER_STOPS),
      positionScore: posScore,
      positionPercentile: 25,
      positionLabel: teamBased ? '2º Lugar • Equipe Vice' : '2º Lugar • Duelo 1v1',
    }
  }

  // Multi-player (N >= 3) or Multi-team (T >= 3) smooth progressive decay
  const q = clampNum((effectiveTotal - effectiveRank) / Math.max(1, effectiveTotal - 1), 0, 1)
  let posScore: number
  let positionLabel: string

  if (effectiveRank === 2) {
    posScore = 68 + 14 * q
    positionLabel = teamBased
      ? `🥈 ${effectiveRank}º de ${effectiveTotal} equipes • Pódio`
      : `🥈 2º de ${effectiveTotal} • Pódio`
  } else if (effectiveRank === 3 && effectiveTotal >= 4) {
    posScore = 54 + 14 * q
    positionLabel = teamBased
      ? `🥉 ${effectiveRank}º de ${effectiveTotal} equipes • Pódio`
      : `🥉 3º de ${effectiveTotal} • Pódio`
  } else {
    posScore = 8 + 44 * Math.pow(q, 1.15)
    const pctTop = Math.max(1, Math.round((effectiveRank / effectiveTotal) * 100))
    positionLabel = teamBased
      ? `${effectiveRank}º de ${effectiveTotal} equipes`
      : pctTop <= 50
        ? `${effectiveRank}º de ${effectiveTotal} • Top ${pctTop}%`
        : `${effectiveRank}º de ${effectiveTotal}`
  }

  const individualTieBreakerBoost =
    teamBased && safeTotal >= 3
      ? ((safeTotal - safeRank) / Math.max(1, safeTotal - 1)) * 5
      : 0
  const nonWinnerQuality = clampNum(
    posScore * 0.74 + performanceFactor * 0.26 + individualTieBreakerBoost,
    0,
    92
  )

  return {
    tierWeights: interpolateTierStops(nonWinnerQuality, NON_WINNER_TIER_STOPS),
    positionScore: Math.round(posScore),
    positionPercentile: Math.round(q * 100),
    positionLabel,
  }
}

export function rollCrateTier(evaluation: CrateEvaluationResult, randomFloat?: number): CrateTier {
  const weights = evaluation.tierWeights
  const total = CRATE_TIERS_ORDER.reduce((sum, t) => sum + Math.max(0, weights[t] || 0), 0)
  if (total <= 0) return evaluation.tier
  const unit =
    typeof randomFloat === 'number' && Number.isFinite(randomFloat)
      ? Math.min(0.999999, Math.max(0, randomFloat))
      : Math.random()
  let r = unit * total
  for (const t of CRATE_TIERS_ORDER) {
    const w = Math.max(0, weights[t] || 0)
    if (r < w) return t
    r -= w
  }
  return evaluation.tier
}

export function applyRolledTier(
  evaluation: CrateEvaluationResult,
  rolledTier: CrateTier,
  playerLevel = 1,
  outcome: CrateMatchOutcome = 'defeat'
): CrateEvaluationResult {
  const safeLevel = Math.max(1, Math.min(100, playerLevel || 1))
  const isSoloTier = outcome === 'solo' || Boolean(evaluation.isSolo)
  const baseRarityWeights =
    isSoloTier && rolledTier === 'wood'
      ? { common: 88, rare: 12, epic: 0, legendary: 0 }
      : isSoloTier && rolledTier === 'bronze'
        ? { common: 74, rare: 22, epic: 4, legendary: 0 }
        : BASE_TIER_RARITY_WEIGHTS[rolledTier]
  return {
    ...evaluation,
    tier: rolledTier,
    rarityWeights: applyLevelRarityShift(baseRarityWeights, safeLevel, outcome),
  }
}

export const SOLO_CRATE_WIN_MIN_ACCURACY_PCT = 70

export function isSoloCrateVictory(correctCount: number, totalQuestions: number): boolean {
  const safeTotal = Math.max(1, totalQuestions || 5)
  const safeCorrect = Math.max(0, Math.min(safeTotal, correctCount || 0))
  return Math.round((safeCorrect / safeTotal) * 100) >= SOLO_CRATE_WIN_MIN_ACCURACY_PCT
}

export function evaluateCrateTier(input: CrateEvaluationInput): CrateEvaluationResult {
  const safeTotal = Math.max(1, input.totalQuestions || 5)
  const safeCorrect = Math.max(0, Math.min(safeTotal, input.correctCount || 0))
  const accuracy = safeCorrect / safeTotal
  const accuracyPct = Math.round(accuracy * 100)
  const safeLevel = Math.max(1, Math.min(100, input.playerLevel || 1))
  const diff = String(input.difficulty || 'medium')
  const diffPerf = diff === 'hard' ? 20 : diff === 'medium' ? 10 : 0
  const avgScorePerQ = Math.max(0, input.detailedScore || 0) / safeTotal

  // 1. Treino Solo: calibrado por precisão, dificuldade e pontuação (limitado a Madeira/Bronze/Prata para incentivar PvP)
  if (input.source === 'solo') {
    const scorePerf = Math.min(16, Math.round(avgScorePerQ / 12))
    const perfFactor = Math.round(clampNum(accuracy * 64 + diffPerf + scorePerf, 0, 100))

    let soloWeights: CrateTierWeights
    let soloLabel: string
    if (safeCorrect === 0) {
      soloWeights = { wood: 100, bronze: 0, silver: 0, gold: 0, diamond: 0 }
      soloLabel = 'Treino Solo • Sem acertos'
    } else if (accuracy < 0.5) {
      soloWeights = { wood: 90, bronze: 10, silver: 0, gold: 0, diamond: 0 }
      soloLabel = `Treino Solo • ${accuracyPct}% de acerto`
    } else if (accuracy < 0.7) {
      soloWeights = { wood: 70, bronze: 28, silver: 2, gold: 0, diamond: 0 }
      soloLabel = `Treino Solo • ${accuracyPct}% de acerto`
    } else if (accuracy < 0.9 || safeCorrect < 4) {
      soloWeights =
        diff === 'hard'
          ? { wood: 10, bronze: 64, silver: 26, gold: 0, diamond: 0 }
          : { wood: 16, bronze: 68, silver: 16, gold: 0, diamond: 0 }
      soloLabel = `Treino Solo • ${accuracyPct}% de acerto`
    } else if (accuracy < 1) {
      soloWeights =
        diff === 'hard'
          ? { wood: 0, bronze: 36, silver: 64, gold: 0, diamond: 0 }
          : { wood: 2, bronze: 44, silver: 54, gold: 0, diamond: 0 }
      soloLabel = `Treino Solo • ${accuracyPct}% Alta Performance`
    } else {
      soloWeights =
        diff === 'hard'
          ? { wood: 0, bronze: 16, silver: 84, gold: 0, diamond: 0 }
          : { wood: 0, bronze: 28, silver: 72, gold: 0, diamond: 0 }
      soloLabel = 'Treino Solo • 100% Perfeito!'
    }

    const soloTier = pickModalTier(soloWeights)
    return {
      tier: soloTier,
      representativeTier: soloTier,
      tierWeights: soloWeights,
      positionLabel: soloLabel,
      positionPercentile: accuracyPct,
      performanceFactor: perfFactor,
      powerScore: Math.min(60, Math.round(accuracy * 42 + scorePerf + diffPerf * 0.3)),
      accuracyPct,
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.012,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.025,
      rarityWeights: applyLevelRarityShift(
        soloTier === 'silver'
          ? BASE_TIER_RARITY_WEIGHTS.silver
          : soloTier === 'bronze'
            ? { common: 74, rare: 22, epic: 4, legendary: 0 }
            : { common: 88, rare: 12, epic: 0, legendary: 0 },
        safeLevel,
        accuracy >= 0.9 ? 'podium' : 'solo'
      ),
    }
  }

  // 2. Baú do Tesouro Pirata: bônus por 3 acertos seguidos, calibrado por modo, dificuldade e pontos
  if (input.source === 'pirate') {
    const pirateMode = input.pirateMatchMode ?? 'duel'
    const scorePerf = Math.min(35, Math.round(avgScorePerQ / 8))
    const modeBonus = pirateMode === 'arena' ? 14 : pirateMode === 'duel' ? 8 : 0
    const perfFactor = Math.round(clampNum(12 + diffPerf * 1.4 + scorePerf + modeBonus, 0, 100))

    let pirateWeights: CrateTierWeights
    if (pirateMode === 'solo') {
      pirateWeights = interpolateTierStops(perfFactor, [
        { at: 0, weights: { wood: 0, bronze: 66, silver: 30, gold: 4, diamond: 0 } },
        { at: 38, weights: { wood: 0, bronze: 44, silver: 46, gold: 10, diamond: 0 } },
        { at: 72, weights: { wood: 0, bronze: 14, silver: 38, gold: 48, diamond: 0 } },
        { at: 100, weights: { wood: 0, bronze: 8, silver: 32, gold: 60, diamond: 0 } },
      ])
    } else {
      pirateWeights = interpolateTierStops(perfFactor, [
        { at: 0, weights: { wood: 0, bronze: 46, silver: 42, gold: 10, diamond: 2 } },
        { at: 45, weights: { wood: 0, bronze: 18, silver: 46, gold: 28, diamond: 8 } },
        { at: 68, weights: { wood: 0, bronze: 8, silver: 26, gold: 46, diamond: 20 } },
        { at: 82, weights: { wood: 0, bronze: 3, silver: 14, gold: 38, diamond: 45 } },
        { at: 100, weights: { wood: 0, bronze: 2, silver: 10, gold: 34, diamond: 54 } },
      ])
    }

    const pirateTier = pickModalTier(pirateWeights)
    return {
      tier: pirateTier,
      representativeTier: pirateTier,
      tierWeights: pirateWeights,
      positionLabel:
        pirateMode === 'solo'
          ? '🏴‍☠️ Saque Pirata • Treino Solo'
          : pirateMode === 'arena'
            ? '🏴‍☠️ Saque Pirata • Arena Ao Vivo'
            : '🏴‍☠️ Saque Pirata • Duelo',
      positionPercentile: 100,
      performanceFactor: perfFactor,
      powerScore: perfFactor,
      accuracyPct: 100,
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
      rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS[pirateTier], safeLevel, 'victory'),
    }
  }

  // 3. IMPACTO - Snake: posição na partida/equipe + massa máxima, abates, gemas/mega núcleos e duração
  if (input.source === 'snake') {
    const st = input.snakeStats || {}
    const snakeMode = String(st.mode || 'arena_global')
    const isTeamMode = Boolean(input.teamBased) || snakeMode === 'batalha_turmas' || snakeMode === 'equipes'
    const maxMass = Math.max(40, Number(st.maxMass || 160))
    const eliminations = Math.max(0, Number(st.eliminations || 0))
    const bonusGemsEaten = Math.max(0, Number(st.bonusGemsEaten || 0))
    const megaCoresEaten = Math.max(0, Number(st.megaCoresEaten || 0))
    const durationSeconds = Math.max(10, Number(st.durationSeconds || 60))

    const massPerf = Math.min(35, Math.max(0, maxMass - 150) / 55)
    const elimPerf = Math.min(25, eliminations * 4.5)
    const objPerf = Math.min(18, megaCoresEaten * 4 + bonusGemsEaten * 1.5)
    const durPerf = Math.min(12, durationSeconds / 18)
    const duelModeBonus = snakeMode === 'duelo_1v1' ? 8 : 0
    const snakePerf = Math.round(clampNum(massPerf + elimPerf + objPerf + durPerf + duelModeBonus, 0, 100))

    const rank = input.rank ?? st.finalRank ?? (input.outcome === 'victory' ? 1 : 2)
    const totalParticipants =
      input.totalParticipants ?? st.totalParticipants ?? (snakeMode === 'duelo_1v1' ? 2 : 10)
    const teamRank = input.teamRank ?? st.teamRank
    const totalTeams = input.totalTeams ?? st.totalTeams

    // Anti-AFK guard: saída muito rápida ou derrota sem progresso mínimo fica em Madeira/Bronze
    if (durationSeconds < 20 && input.outcome !== 'victory') {
      const quickLossWeights: CrateTierWeights = { wood: 90, bronze: 10, silver: 0, gold: 0, diamond: 0 }
      return {
        tier: 'wood',
        representativeTier: 'wood',
        tierWeights: quickLossWeights,
        positionLabel: `${rank}º lugar • Partida curta`,
        positionPercentile: 10,
        performanceFactor: snakePerf,
        powerScore: 15,
        accuracyPct: 20,
        levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
        xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
        rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS.wood, safeLevel, 'defeat'),
      }
    }

    const placement = computeMultiplayerPlacement({
      outcome: input.outcome,
      rank,
      totalParticipants,
      teamBased: isTeamMode,
      teamRank,
      totalTeams,
      performanceFactor: snakePerf,
      isSnake: true,
      snakeMode,
    })

    const snakePowerScore = Math.round(placement.positionScore * 0.55 + snakePerf * 0.45)
    const snakeTier = pickModalTier(placement.tierWeights)

    return {
      tier: snakeTier,
      representativeTier: snakeTier,
      tierWeights: placement.tierWeights,
      positionLabel: placement.positionLabel,
      positionPercentile: placement.positionPercentile,
      performanceFactor: snakePerf,
      powerScore: snakePowerScore,
      accuracyPct: Math.min(100, Math.max(15, snakePowerScore)),
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
      rarityWeights: applyLevelRarityShift(
        BASE_TIER_RARITY_WEIGHTS[snakeTier],
        safeLevel,
        input.outcome
      ),
    }
  }

  // 3.5. Impacto - Geo: Expedição Solo (teto Prata como Treino Solo) & Multiplayer (posição/equipe + pontuação/países/perfeitos)
  if (input.source === 'geoguess') {
    const gs = input.geoStats || {}
    const geoMode = String(gs.mode || 'explorador_mundial')
    const totalParticipants = Math.max(
      1,
      Math.round(input.totalParticipants ?? gs.totalParticipants ?? (input.outcome === 'solo' ? 1 : 2))
    )
    const isSoloGeo =
      typeof gs.isSolo === 'boolean'
        ? gs.isSolo
        : input.outcome === 'solo' || totalParticipants <= 1
    const roundsPlayed = Math.max(1, Math.round(gs.roundsPlayed ?? input.totalQuestions ?? 5))
    const totalScore = Math.max(0, Number(gs.totalScore ?? input.detailedScore ?? 0))
    const maxPossibleScore = Math.max(5000, Number(gs.maxPossibleScore || roundsPlayed * 5000))
    const scoreRatio = clampNum(totalScore / maxPossibleScore, 0, 1)
    const scorePct = computeSoloMedalPct(totalScore, maxPossibleScore)
    const countriesHit = Math.max(0, Number(gs.countriesHit ?? input.correctCount ?? 0))
    const citiesHit = Math.max(0, Number(gs.citiesHit ?? 0))
    const perfectGuesses = Math.max(0, Number(gs.perfectGuesses ?? 0))
    const isHardcore = Boolean(gs.isHardcore)
    const isDaily = geoMode === 'desafio_diario'

    if (isSoloGeo) {
      const hardBoost = isHardcore || isDaily
      const countryRatio = clampNum(countriesHit / roundsPlayed, 0, 1)
      const soloPerf = Math.round(
        clampNum(
          scoreRatio * 68 +
            countryRatio * 14 +
            Math.min(10, perfectGuesses * 5 + citiesHit * 2) +
            (hardBoost ? 8 : 0),
          0,
          100
        )
      )

      let geoSoloWeights: CrateTierWeights
      let geoSoloLabel: string
      if (totalScore <= 0) {
        geoSoloWeights = { wood: 100, bronze: 0, silver: 0, gold: 0, diamond: 0 }
        geoSoloLabel = '🧭 Expedição Solo • Sem pontuação'
      } else if (scorePct < 30) {
        geoSoloWeights = { wood: 90, bronze: 10, silver: 0, gold: 0, diamond: 0 }
        geoSoloLabel = `🧭 Expedição Solo • ${scorePct}%`
      } else if (scorePct < 40) {
        geoSoloWeights = { wood: 72, bronze: 26, silver: 2, gold: 0, diamond: 0 }
        geoSoloLabel = `🧭 Expedição Solo • ${scorePct}%`
      } else if (scorePct < 60) {
        geoSoloWeights = hardBoost
          ? { wood: 12, bronze: 64, silver: 24, gold: 0, diamond: 0 }
          : { wood: 18, bronze: 68, silver: 14, gold: 0, diamond: 0 }
        geoSoloLabel = `🥉 Expedição Solo • ${scorePct}% (Bronze)`
      } else if (scorePct < 80) {
        geoSoloWeights = hardBoost
          ? { wood: 0, bronze: 36, silver: 64, gold: 0, diamond: 0 }
          : { wood: 2, bronze: 46, silver: 52, gold: 0, diamond: 0 }
        geoSoloLabel = `🥈 Expedição Solo • ${scorePct}% (Prata)`
      } else if (scorePct < 96) {
        geoSoloWeights = hardBoost
          ? { wood: 0, bronze: 18, silver: 82, gold: 0, diamond: 0 }
          : { wood: 0, bronze: 28, silver: 72, gold: 0, diamond: 0 }
        geoSoloLabel = `🥇 Expedição Solo • ${scorePct}% (Ouro)`
      } else {
        geoSoloWeights = hardBoost
          ? { wood: 0, bronze: 10, silver: 90, gold: 0, diamond: 0 }
          : { wood: 0, bronze: 16, silver: 84, gold: 0, diamond: 0 }
        geoSoloLabel = `💎 Expedição Solo • ${scorePct}% (Platina!)`
      }

      const geoSoloTier = pickModalTier(geoSoloWeights)
      return {
        tier: geoSoloTier,
        representativeTier: geoSoloTier,
        tierWeights: geoSoloWeights,
        positionLabel: geoSoloLabel,
        positionPercentile: scorePct,
        performanceFactor: soloPerf,
        powerScore: Math.min(60, Math.round(scoreRatio * 44 + Math.min(10, perfectGuesses * 4) + (hardBoost ? 6 : 0))),
        accuracyPct: scorePct,
        levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.012,
        xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.025,
        isSolo: true,
        rarityWeights: applyLevelRarityShift(
          geoSoloTier === 'silver'
            ? BASE_TIER_RARITY_WEIGHTS.silver
            : geoSoloTier === 'bronze'
              ? { common: 74, rare: 22, epic: 4, legendary: 0 }
              : { common: 88, rare: 12, epic: 0, legendary: 0 },
          safeLevel,
          scorePct >= 80 ? 'podium' : 'solo'
        ),
      }
    }

    // Multiplayer Anti-AFK: 0 pontos sempre resulta em Caixa Básica (Wood)
    if (totalScore <= 0) {
      const zeroWeights: CrateTierWeights = { wood: 100, bronze: 0, silver: 0, gold: 0, diamond: 0 }
      return {
        tier: 'wood',
        representativeTier: 'wood',
        tierWeights: zeroWeights,
        positionLabel: '0 pontos • Caixa Básica',
        positionPercentile: 0,
        performanceFactor: 0,
        powerScore: 0,
        accuracyPct: 0,
        levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
        xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
        isSolo: false,
        rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS.wood, safeLevel, 'defeat'),
      }
    }

    const countryRatio = clampNum(countriesHit / roundsPlayed, 0, 1)
    const modeBonus = isHardcore
      ? 10
      : geoMode === 'corrida_global'
        ? Math.min(12, Math.max(0, roundsPlayed - 3) * 2.5)
        : geoMode === 'sobrevivencia'
          ? Math.min(10, Math.max(0, roundsPlayed - 2) * 2)
          : 6
    const geoPerf = Math.round(
      clampNum(
        scoreRatio * 56 +
          countryRatio * 18 +
          Math.min(14, perfectGuesses * 7 + citiesHit * 2.5) +
          modeBonus,
        0,
        100
      )
    )

    const rank = input.rank ?? gs.finalRank ?? (input.outcome === 'victory' || input.outcome === 'draw' ? 1 : 2)
    const isTeamGeo = Boolean(input.teamBased ?? gs.teamBased)
    const teamRank = input.teamRank ?? gs.teamRank
    const totalTeams = input.totalTeams ?? gs.totalTeams

    const placement = computeMultiplayerPlacement({
      outcome: input.outcome,
      rank,
      totalParticipants,
      teamBased: isTeamGeo,
      teamRank,
      totalTeams,
      performanceFactor: geoPerf,
      isSnake: false,
    })

    const geoPowerScore = Math.round(placement.positionScore * 0.52 + geoPerf * 0.48)
    const geoTier = pickModalTier(placement.tierWeights)

    return {
      tier: geoTier,
      representativeTier: geoTier,
      tierWeights: placement.tierWeights,
      positionLabel: placement.positionLabel,
      positionPercentile: placement.positionPercentile,
      performanceFactor: geoPerf,
      powerScore: geoPowerScore,
      accuracyPct: scorePct,
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
      isSolo: false,
      rarityWeights: applyLevelRarityShift(
        BASE_TIER_RARITY_WEIGHTS[geoTier],
        safeLevel,
        input.outcome
      ),
    }
  }

  // 4. Duelos 1v1 & Arena Ao Vivo (1v1, 2v2, Sala de Aula)
  const scorePerf = Math.min(26, Math.round(avgScorePerQ / 8))
  const modeBonus = input.source === 'arena' ? 6 : 4
  const quizPerf = Math.round(clampNum(accuracy * 50 + scorePerf + diffPerf + modeBonus, 0, 100))

  // Derrota com 0 acertos nunca passa de wood (anti-AFK)
  if (input.outcome === 'defeat' && safeCorrect === 0) {
    const zeroWeights: CrateTierWeights = { wood: 100, bronze: 0, silver: 0, gold: 0, diamond: 0 }
    return {
      tier: 'wood',
      representativeTier: 'wood',
      tierWeights: zeroWeights,
      positionLabel: '0 acertos • Caixa Básica',
      positionPercentile: 0,
      performanceFactor: 0,
      powerScore: 0,
      accuracyPct: 0,
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
      rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS.wood, safeLevel, 'defeat'),
    }
  }

  const defaultQuizParticipants = input.source === 'duel' ? 2 : input.outcome === 'podium' ? 6 : 2
  const placement = computeMultiplayerPlacement({
    outcome: input.outcome,
    rank: input.rank,
    totalParticipants: input.totalParticipants ?? defaultQuizParticipants,
    teamBased: input.teamBased,
    teamRank: input.teamRank,
    totalTeams: input.totalTeams,
    performanceFactor: quizPerf,
    isSnake: false,
  })

  const powerScore = Math.round(placement.positionScore * 0.52 + quizPerf * 0.48)
  const tier = pickModalTier(placement.tierWeights)

  return {
    tier,
    representativeTier: tier,
    tierWeights: placement.tierWeights,
    positionLabel: placement.positionLabel,
    positionPercentile: placement.positionPercentile,
    performanceFactor: quizPerf,
    powerScore,
    accuracyPct,
    levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
    xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
    rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS[tier], safeLevel, input.outcome),
  }
}

function pickWeighted<T>(entries: Array<{ value: T; weight: number }>): T {
  const total = entries.reduce((sum, e) => sum + Math.max(0, e.weight), 0)
  if (total <= 0) return entries[0].value
  let r = Math.random() * total
  for (const e of entries) {
    const w = Math.max(0, e.weight)
    if (r < w) return e.value
    r -= w
  }
  return entries[entries.length - 1].value
}

function randomInt(min: number, max: number): number {
  const lo = Math.ceil(min)
  const hi = Math.floor(max)
  return Math.floor(Math.random() * (hi - lo + 1)) + lo
}

export const CRATE_XP_RANGES: Record<CrateTier, [number, number]> = {
  wood: [55, 95],
  bronze: [110, 175],
  silver: [200, 310],
  gold: [340, 510],
  diamond: [540, 820],
}

export const CRATE_COIN_RANGES: Record<CrateTier, [number, number]> = {
  wood: [30, 55],
  bronze: [60, 105],
  silver: [115, 190],
  gold: [200, 320],
  diamond: [340, 520],
}

const RARITY_VALUE_MULT: Record<CrateRarity, number> = {
  common: 1.0,
  rare: 1.25,
  epic: 1.55,
  legendary: 2.0,
}

const KIND_SUBTITLE: Record<CrateRewardKind, string> = {
  xp: 'Experiência Bônus',
  coins: 'Moedas da Arena',
  avatar: 'Skin de Capivara',
  sticker: 'Sticker Colecionável',
  background: 'Fundo de Perfil',
  border: 'Moldura de Avatar',
  snake_skin: 'Skin 3D do Snake',
  snake_head: 'Cabeça do Snake',
  snake_hat: 'Acessório do Snake',
  snake_trail: 'Rastro Turbo do Snake',
  passive_power: 'Poder Passivo Lendário',
}

const SNAKE_CATEGORY_BY_KIND: Record<
  'snake_skin' | 'snake_head' | 'snake_hat' | 'snake_trail',
  SnakeCosmeticCategory
> = {
  snake_skin: 'skin',
  snake_head: 'head',
  snake_hat: 'hat',
  snake_trail: 'trail',
}

const SNAKE_KIND_BY_CATEGORY: Record<
  SnakeCosmeticCategory,
  'snake_skin' | 'snake_head' | 'snake_hat' | 'snake_trail'
> = {
  skin: 'snake_skin',
  head: 'snake_head',
  hat: 'snake_hat',
  trail: 'snake_trail',
}

function isSnakeRewardKind(
  kind: CrateRewardKind
): kind is 'snake_skin' | 'snake_head' | 'snake_hat' | 'snake_trail' {
  return (
    kind === 'snake_skin' ||
    kind === 'snake_head' ||
    kind === 'snake_hat' ||
    kind === 'snake_trail'
  )
}

function toSnakeCrateRewardItem(item: SnakeCatalogItem, idPrefix = 'snake'): CrateRewardItem {
  const kind = SNAKE_KIND_BY_CATEGORY[item.category]
  return {
    id: `${idPrefix}-${item.category}-${item.id}`,
    kind,
    rarity: item.rarity,
    name: item.name,
    subtitle: KIND_SUBTITLE[kind],
    snakeCategory: item.category,
    snakeItemId: item.id,
    snakeEmoji: item.emoji,
    snakeColors: item.colors,
  }
}

function getUnlockableSnakeCatalog(customCatalog?: SnakeCatalogItem[]): SnakeCatalogItem[] {
  const base = customCatalog ?? buildSnakeCatalog(0)
  return base.filter(item => !item.isFree && item.priceCoins > 0)
}

function computeCurrencyRewardMultipliers(params: {
  evaluation: CrateEvaluationResult
  rarity: CrateRarity
  source?: CrateSourceMode
  xpMultiplier?: number
  coinsMultiplier?: number
}): { xpMult: number; coinMult: number; safeXpConfigMult: number; safeCoinConfigMult: number } {
  const { evaluation, rarity, source = 'duel', xpMultiplier = 1, coinsMultiplier = 1 } = params
  const isSoloCrate = source === 'solo' || Boolean(evaluation.isSolo)
  const accPct = Math.max(0, Math.min(100, evaluation.accuracyPct || 0))
  const accMult = 0.9 + (accPct / 100) * 0.35
  const soloFactor = isSoloCrate ? 0.85 : 1
  const rarityMult = RARITY_VALUE_MULT[rarity] ?? 1
  const xpLvlMult = evaluation.xpLevelMultiplier ?? evaluation.levelMultiplier ?? 1
  const coinLvlMult = evaluation.levelMultiplier ?? 1

  const safeXpConfigMult = Math.max(0, Number.isFinite(xpMultiplier) ? xpMultiplier : 1)
  const safeCoinConfigMult = Math.max(0, Number.isFinite(coinsMultiplier) ? coinsMultiplier : 1)

  return {
    xpMult: xpLvlMult * accMult * rarityMult * soloFactor * safeXpConfigMult,
    coinMult: coinLvlMult * accMult * rarityMult * soloFactor * safeCoinConfigMult,
    safeXpConfigMult,
    safeCoinConfigMult,
  }
}

function rollCurrencyAmount(range: [number, number], mult: number, minFloor: number): number {
  if (mult <= 0) return 0
  return Math.max(minFloor, Math.round(randomInt(range[0], range[1]) * mult))
}

export function rollCrateReward(params: {
  evaluation: CrateEvaluationResult
  source: CrateSourceMode
  catalog: Array<Pick<PlayAvatarCatalogSeedItem, 'id' | 'name' | 'type' | 'rarity' | 'asset_url' | 'is_active'>>
  ownedItemIds: Set<string>
  includeAvatarItems?: boolean
  includeSnakeItems?: boolean
  snakeCatalog?: SnakeCatalogItem[]
  ownedSnakeItemIds?: Set<string>
  passiveCatalog?: PassivePowerDefinition[]
  ownedPassiveIds?: Set<string>
  passivePowersEnabled?: boolean
  xpMultiplier?: number
  coinsMultiplier?: number
}): CrateRewardItem {
  const {
    evaluation,
    source,
    catalog,
    ownedItemIds,
    includeAvatarItems = true,
    includeSnakeItems = true,
    snakeCatalog,
    ownedSnakeItemIds = new Set<string>(),
    passiveCatalog = PASSIVE_POWERS_LIST,
    ownedPassiveIds = new Set<string>(),
    passivePowersEnabled = true,
    xpMultiplier = 1,
    coinsMultiplier = 1,
  } = params
  const tier = evaluation.tier

  const rarity = pickWeighted<CrateRarity>([
    { value: 'common', weight: evaluation.rarityWeights.common },
    { value: 'rare', weight: evaluation.rarityWeights.rare },
    { value: 'epic', weight: evaluation.rarityWeights.epic },
    { value: 'legendary', weight: evaluation.rarityWeights.legendary },
  ])

  const { xpMult, coinMult, safeXpConfigMult, safeCoinConfigMult } = computeCurrencyRewardMultipliers({
    evaluation,
    rarity,
    source,
    xpMultiplier,
    coinsMultiplier,
  })

  const unownedPassives = passivePowersEnabled
    ? passiveCatalog.filter(p => !ownedPassiveIds.has(p.id))
    : []

  const isSoloCrate = source === 'solo' || Boolean(evaluation.isSolo)

  // Poderes passivos são sempre Lendários: só entram na disputa quando a raridade sorteada é Lendário
  const passiveWeight =
    rarity !== 'legendary' || unownedPassives.length === 0
      ? 0
      : isSoloCrate
        ? tier === 'wood'
          ? 8
          : 16
        : tier === 'diamond'
          ? 38
          : tier === 'gold'
            ? 32
            : tier === 'silver'
              ? 24
              : 18

  const avatarMult = includeAvatarItems ? 1 : 0
  const snakeMult = includeSnakeItems ? 1 : 0

  const kindWeights: Array<{ value: CrateRewardKind; weight: number }> =
    isSoloCrate
      ? [
          { value: 'xp', weight: safeXpConfigMult > 0 ? 48 : 0 },
          { value: 'coins', weight: safeCoinConfigMult > 0 ? 36 : 0 },
          { value: 'avatar', weight: 4 * avatarMult },
          { value: 'sticker', weight: 4 * avatarMult },
          { value: 'background', weight: 2 * avatarMult },
          { value: 'border', weight: 2 * avatarMult },
          { value: 'snake_skin', weight: 4 * snakeMult },
          { value: 'snake_head', weight: 3 * snakeMult },
          { value: 'snake_hat', weight: 3 * snakeMult },
          { value: 'snake_trail', weight: 2 * snakeMult },
          { value: 'passive_power', weight: passiveWeight },
        ]
      : [
          { value: 'xp', weight: safeXpConfigMult > 0 ? 27 : 0 },
          { value: 'coins', weight: safeCoinConfigMult > 0 ? 25 : 0 },
          { value: 'avatar', weight: 16 * avatarMult },
          { value: 'sticker', weight: 13 * avatarMult },
          { value: 'background', weight: 7 * avatarMult },
          { value: 'border', weight: 6 * avatarMult },
          { value: 'snake_skin', weight: 10 * snakeMult },
          { value: 'snake_head', weight: 8 * snakeMult },
          { value: 'snake_hat', weight: 7 * snakeMult },
          { value: 'snake_trail', weight: 6 * snakeMult },
          { value: 'passive_power', weight: passiveWeight },
        ]

  const rolledKind = pickWeighted(kindWeights)

  if (rolledKind === 'passive_power' && unownedPassives.length > 0) {
    const picked = unownedPassives[Math.floor(Math.random() * unownedPassives.length)]
    return {
      id: `passive-${picked.id}`,
      kind: 'passive_power',
      rarity: 'legendary',
      name: `${picked.emoji} ${picked.name}`,
      subtitle: KIND_SUBTITLE.passive_power,
      passivePowerId: picked.id,
      passiveEmoji: picked.emoji,
      passiveColor: picked.color,
      passiveSecondaryColor: picked.secondaryColor,
    }
  }

  if (rolledKind === 'xp') {
    const amount = rollCurrencyAmount(CRATE_XP_RANGES[tier], xpMult, 25)
    return {
      id: `xp-${rarity}-${amount}`,
      kind: 'xp',
      rarity,
      name: `+${amount} XP`,
      subtitle: KIND_SUBTITLE.xp,
      amount,
    }
  }

  if (rolledKind === 'coins') {
    const amount = rollCurrencyAmount(CRATE_COIN_RANGES[tier], coinMult, 15)
    return {
      id: `coins-${rarity}-${amount}`,
      kind: 'coins',
      rarity,
      name: `+${amount} Moedas`,
      subtitle: KIND_SUBTITLE.coins,
      amount,
    }
  }

  if (isSnakeRewardKind(rolledKind) && includeSnakeItems) {
    const activeSnakeCatalog = getUnlockableSnakeCatalog(snakeCatalog)
    const targetCategory = SNAKE_CATEGORY_BY_KIND[rolledKind]
    const unownedOfKindAndRarity = activeSnakeCatalog.filter(
      c => c.category === targetCategory && c.rarity === rarity && !ownedSnakeItemIds.has(c.id)
    )
    const unownedOfRarity = activeSnakeCatalog.filter(
      c => c.rarity === rarity && !ownedSnakeItemIds.has(c.id)
    )
    const exactSnakePool =
      unownedOfKindAndRarity.length > 0 ? unownedOfKindAndRarity : unownedOfRarity

    if (exactSnakePool.length > 0) {
      const picked = exactSnakePool[Math.floor(Math.random() * exactSnakePool.length)]
      return toSnakeCrateRewardItem(picked)
    }
  }

  // Cosmetic item roll: mantém estritamente a raridade sorteada (sem inflacionar Comum/Raro para Épico/Lendário)
  const activeCatalog = includeAvatarItems ? catalog.filter(c => c.is_active !== false) : []
  const unownedOfKindAndRarity = activeCatalog.filter(
    c => c.type === rolledKind && c.rarity === rarity && !ownedItemIds.has(c.id)
  )
  const unownedOfRarity = activeCatalog.filter(
    c => c.rarity === rarity && !ownedItemIds.has(c.id)
  )
  const unownedAny = activeCatalog.filter(c => !ownedItemIds.has(c.id))

  const exactRarityPool =
    unownedOfKindAndRarity.length > 0 ? unownedOfKindAndRarity : unownedOfRarity

  if (exactRarityPool.length > 0) {
    const picked = exactRarityPool[Math.floor(Math.random() * exactRarityPool.length)]
    return {
      id: `item-${picked.id}`,
      kind: picked.type,
      rarity: picked.rarity,
      name: picked.name,
      subtitle: KIND_SUBTITLE[picked.type],
      catalogItemId: picked.id,
      assetUrl: picked.asset_url,
    }
  }

  // Jogador já possui todos os cosméticos dessa raridade -> entrega XP/Moedas na própria raridade sorteada
  if (safeXpConfigMult > 0 || safeCoinConfigMult > 0) {
    const giveXp = safeXpConfigMult > 0 && (safeCoinConfigMult <= 0 || Math.random() < 0.5)
    if (giveXp) {
      const amount = rollCurrencyAmount(CRATE_XP_RANGES[tier], xpMult, 25)
      return {
        id: `xp-${rarity}-${amount}`,
        kind: 'xp',
        rarity,
        name: `+${amount} XP`,
        subtitle: KIND_SUBTITLE.xp,
        amount,
      }
    }
    const amount = rollCurrencyAmount(CRATE_COIN_RANGES[tier], coinMult, 15)
    return {
      id: `coins-${rarity}-${amount}`,
      kind: 'coins',
      rarity,
      name: `+${amount} Moedas`,
      subtitle: KIND_SUBTITLE.coins,
      amount,
    }
  }

  if (unownedAny.length > 0) {
    const rarityRank: Record<CrateRarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 }
    const sorted = [...unownedAny].sort((a, b) => rarityRank[a.rarity] - rarityRank[b.rarity])
    const lowestRank = rarityRank[sorted[0].rarity]
    const lowestPool = sorted.filter(c => rarityRank[c.rarity] === lowestRank)
    const picked = lowestPool[Math.floor(Math.random() * lowestPool.length)]
    return {
      id: `item-${picked.id}`,
      kind: picked.type,
      rarity: picked.rarity,
      name: picked.name,
      subtitle: KIND_SUBTITLE[picked.type],
      catalogItemId: picked.id,
      assetUrl: picked.asset_url,
    }
  }

  if (includeSnakeItems) {
    const unownedSnakeAny = getUnlockableSnakeCatalog(snakeCatalog).filter(
      c => !ownedSnakeItemIds.has(c.id)
    )
    if (unownedSnakeAny.length > 0) {
      const rarityRank: Record<CrateRarity, number> = { common: 0, rare: 1, epic: 2, legendary: 3 }
      const sorted = [...unownedSnakeAny].sort((a, b) => rarityRank[a.rarity] - rarityRank[b.rarity])
      const lowestRank = rarityRank[sorted[0].rarity]
      const lowestPool = sorted.filter(c => rarityRank[c.rarity] === lowestRank)
      const picked = lowestPool[Math.floor(Math.random() * lowestPool.length)]
      return toSnakeCrateRewardItem(picked)
    }
  }

  // Player owns the entire catalog -> Duplicate Jackpot!
  const dupCoins = rollCurrencyAmount(CRATE_COIN_RANGES[tier], coinMult * 1.25, 45)
  const dupXp = rollCurrencyAmount(CRATE_XP_RANGES[tier], xpMult * 1.25, 75)
  return {
    id: `dup-${rarity}-${dupCoins}`,
    kind: 'coins',
    rarity,
    name: `Coleção Completa! +${dupCoins} Moedas`,
    subtitle:
      dupXp > 0
        ? `Item convertido em +${dupCoins} Moedas e +${dupXp} XP`
        : `Item convertido em +${dupCoins} Moedas`,
    amount: dupCoins,
    duplicateFallback: { coins: dupCoins, xp: dupXp },
  }
}

export function buildRouletteStrip(params: {
  winner: CrateRewardItem
  evaluation: CrateEvaluationResult
  source?: CrateSourceMode
  catalog: Array<Pick<PlayAvatarCatalogSeedItem, 'id' | 'name' | 'type' | 'rarity' | 'asset_url' | 'is_active'>>
  includeAvatarItems?: boolean
  includeSnakeItems?: boolean
  snakeCatalog?: SnakeCatalogItem[]
  passiveCatalog?: PassivePowerDefinition[]
  passivePowersEnabled?: boolean
  xpMultiplier?: number
  coinsMultiplier?: number
  stripLength?: number
  winnerIndex?: number
}): { items: CrateRewardItem[]; winnerIndex: number } {
  const {
    winner,
    evaluation,
    source = 'duel',
    catalog,
    includeAvatarItems = true,
    includeSnakeItems = true,
    snakeCatalog,
    passiveCatalog = PASSIVE_POWERS_LIST,
    passivePowersEnabled = true,
    xpMultiplier = 1,
    coinsMultiplier = 1,
    stripLength = 36,
    winnerIndex = 29,
  } = params
  const active = includeAvatarItems ? catalog.filter(c => c.is_active !== false) : []
  const activeSnake = includeSnakeItems ? getUnlockableSnakeCatalog(snakeCatalog) : []
  const tier = evaluation.tier
  const items: CrateRewardItem[] = []

  const makeDecoy = (idx: number, forceHighRarity = false): CrateRewardItem => {
    const canShowHigh = evaluation.rarityWeights.epic + evaluation.rarityWeights.legendary > 0
    const decRarity: CrateRarity =
      forceHighRarity && canShowHigh
        ? evaluation.rarityWeights.legendary > 0 && Math.random() < 0.35
          ? 'legendary'
          : 'epic'
        : pickWeighted<CrateRarity>([
            { value: 'common', weight: Math.max(0, evaluation.rarityWeights.common) },
            { value: 'rare', weight: Math.max(0, evaluation.rarityWeights.rare) },
            { value: 'epic', weight: Math.max(0, evaluation.rarityWeights.epic) },
            { value: 'legendary', weight: Math.max(0, evaluation.rarityWeights.legendary) },
          ])

    if (
      passivePowersEnabled &&
      passiveCatalog.length > 0 &&
      decRarity === 'legendary' &&
      Math.random() < 0.35
    ) {
      const pickedPassive = passiveCatalog[Math.floor(Math.random() * passiveCatalog.length)]
      return {
        id: `decoy-passive-${idx}-${pickedPassive.id}`,
        kind: 'passive_power',
        rarity: 'legendary',
        name: `${pickedPassive.emoji} ${pickedPassive.name}`,
        subtitle: KIND_SUBTITLE.passive_power,
        passivePowerId: pickedPassive.id,
        passiveEmoji: pickedPassive.emoji,
        passiveColor: pickedPassive.color,
        passiveSecondaryColor: pickedPassive.secondaryColor,
      }
    }

    const { xpMult, coinMult, safeXpConfigMult, safeCoinConfigMult } = computeCurrencyRewardMultipliers({
      evaluation,
      rarity: decRarity,
      source,
      xpMultiplier,
      coinsMultiplier,
    })

    const kindRoll = Math.random()
    if (kindRoll < 0.25 && safeXpConfigMult > 0) {
      const amount = rollCurrencyAmount(CRATE_XP_RANGES[tier], xpMult, 25)
      return {
        id: `decoy-xp-${idx}-${amount}`,
        kind: 'xp',
        rarity: decRarity,
        name: `+${amount} XP`,
        subtitle: KIND_SUBTITLE.xp,
        amount,
      }
    }
    if (kindRoll < 0.48 && safeCoinConfigMult > 0) {
      const amount = rollCurrencyAmount(CRATE_COIN_RANGES[tier], coinMult, 15)
      return {
        id: `decoy-coins-${idx}-${amount}`,
        kind: 'coins',
        rarity: decRarity,
        name: `+${amount} Moedas`,
        subtitle: KIND_SUBTITLE.coins,
        amount,
      }
    }

    const matching = active.filter(c => c.rarity === decRarity)
    const matchingSnake = activeSnake.filter(c => c.rarity === decRarity)
    const pool = matching.length > 0 ? matching : active
    const snakePool = matchingSnake.length > 0 ? matchingSnake : activeSnake

    const pickSnakeDecoy = snakePool.length > 0 && (pool.length === 0 || Math.random() < 0.45)
    if (pickSnakeDecoy) {
      const picked = snakePool[Math.floor(Math.random() * snakePool.length)]
      return toSnakeCrateRewardItem(picked, `decoy-${idx}`)
    }

    if (pool.length > 0) {
      const picked = pool[Math.floor(Math.random() * pool.length)]
      return {
        id: `decoy-${idx}-${picked.id}`,
        kind: picked.type,
        rarity: picked.rarity,
        name: picked.name,
        subtitle: KIND_SUBTITLE[picked.type],
        catalogItemId: picked.id,
        assetUrl: picked.asset_url,
      }
    }

    const fbCoins = rollCurrencyAmount(CRATE_COIN_RANGES[tier], coinMult, 15)
    return {
      id: `decoy-fb-${idx}`,
      kind: 'coins',
      rarity: decRarity,
      name: `+${fbCoins} Moedas`,
      subtitle: KIND_SUBTITLE.coins,
      amount: fbCoins,
    }
  }

  for (let i = 0; i < stripLength; i++) {
    if (i === winnerIndex) {
      items.push(winner)
    } else {
      // Near-miss excitement right beside the winner!
      const nearWinner = i === winnerIndex - 1 || i === winnerIndex + 1
      items.push(makeDecoy(i, nearWinner && Math.random() < 0.65))
    }
  }

  return { items, winnerIndex }
}

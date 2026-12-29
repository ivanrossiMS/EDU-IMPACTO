import type { PlayAvatarCatalogSeedItem } from './avatarCatalogSeed'
import {
  PASSIVE_POWERS_LIST,
  type PassivePowerDefinition,
  type PassivePowerId,
} from './passivePowers'

export type CrateTier = 'wood' | 'bronze' | 'silver' | 'gold' | 'diamond'
export type CrateRarity = 'common' | 'rare' | 'epic' | 'legendary'
export type CrateRewardKind = 'xp' | 'coins' | 'avatar' | 'sticker' | 'background' | 'border' | 'passive_power'
export type CrateSourceMode = 'solo' | 'duel' | 'arena' | 'pirate' | 'snake'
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

export interface CrateEvaluationInput {
  source: CrateSourceMode
  outcome: CrateMatchOutcome
  correctCount: number
  totalQuestions: number
  detailedScore: number
  playerLevel: number
  difficulty?: string
  pirateMatchMode?: 'solo' | 'duel' | 'arena'
  snakeStats?: {
    mode?: string
    finalRank?: number
    isWinner?: boolean
    maxMass?: number
    eliminations?: number
    bonusGemsEaten?: number
    megaCoresEaten?: number
    durationSeconds?: number
    finalScore?: number
  }
}

export interface CrateEvaluationResult {
  tier: CrateTier
  powerScore: number
  accuracyPct: number
  levelMultiplier: number
  xpLevelMultiplier?: number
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
  safeLevel: number
): Record<CrateRarity, number> {
  // Bônus sutil de raridade por nível (máx. +5 pts) sem esvaziar Comum/Raro
  const rawShift = Math.min(5, Math.floor((safeLevel - 1) / 10))
  const w = { ...base }
  const maxTake = Math.max(0, w.common - Math.ceil(base.common * 0.6))
  const takeFromCommon = Math.min(maxTake, rawShift)
  if (takeFromCommon <= 0) return w

  w.common -= takeFromCommon
  const addRare = Math.ceil(takeFromCommon * 0.5)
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

  // Solo / Treino: limitado a caixas básicas (Madeira/Bronze) para incentivar Duelos e Arena
  if (input.source === 'solo') {
    const soloTier: CrateTier = accuracy >= 0.75 && safeCorrect >= 4 ? 'bronze' : 'wood'
    const avgPtsPerQ = Math.max(0, input.detailedScore || 0) / safeTotal
    const soloPower = Math.min(48, Math.round(accuracy * 32 + Math.min(16, avgPtsPerQ / 14)))
    return {
      tier: soloTier,
      powerScore: soloPower,
      accuracyPct,
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.012,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.025,
      rarityWeights:
        soloTier === 'bronze'
          ? { common: 76, rare: 21, epic: 3, legendary: 0 }
          : { common: 88, rare: 12, epic: 0, legendary: 0 },
    }
  }

  // Baú do Tesouro Pirata: calibrado por modo da partida, dificuldade, velocidade/pontos e nível
  if (input.source === 'pirate') {
    const pirateMode = input.pirateMatchMode ?? 'duel'
    const modeBonus = pirateMode === 'arena' ? 18 : pirateMode === 'duel' ? 14 : 0
    const diffBonus = input.difficulty === 'hard' ? 18 : input.difficulty === 'medium' ? 8 : 0
    const avgScorePerQ = Math.max(0, input.detailedScore || 0) / safeTotal
    const scorePoints = Math.min(20, Math.round(avgScorePerQ / 10))
    const levelPoints = Math.min(8, Math.floor((safeLevel - 1) / 5))
    const piratePowerScore = 24 + modeBonus + diffBonus + scorePoints + levelPoints

    let pirateTier: CrateTier = 'bronze'
    if (piratePowerScore >= 84) pirateTier = 'diamond'
    else if (piratePowerScore >= 68) pirateTier = 'gold'
    else if (piratePowerScore >= 50) pirateTier = 'silver'

    // Treino Solo nunca concede Caixa Diamante no Baú Pirata (máx. Ouro em desempenho excepcional)
    if (pirateMode === 'solo' && pirateTier === 'diamond') {
      pirateTier = 'gold'
    }

    return {
      tier: pirateTier,
      powerScore: piratePowerScore,
      accuracyPct: 100,
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
      rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS[pirateTier], safeLevel),
    }
  }

  // IMPACTO Snake: avalia vitória/pódio, massa máxima, abates, objetivos (gemas/mega núcleos), duração e nível
  if (input.source === 'snake') {
    const st = input.snakeStats || {}
    const maxMass = Math.max(40, Number(st.maxMass || 160))
    const eliminations = Math.max(0, Number(st.eliminations || 0))
    const bonusGemsEaten = Math.max(0, Number(st.bonusGemsEaten || 0))
    const megaCoresEaten = Math.max(0, Number(st.megaCoresEaten || 0))
    const durationSeconds = Math.max(10, Number(st.durationSeconds || 60))

    const outcomeBonus =
      input.outcome === 'victory'
        ? 30
        : input.outcome === 'podium'
          ? 18
          : input.outcome === 'draw'
            ? 14
            : 6
    const massPoints = Math.min(28, Math.round(Math.max(0, maxMass - 120) / 65))
    const elimPoints = Math.min(20, eliminations * 4)
    const objPoints = Math.min(10, megaCoresEaten * 3 + Math.floor(bonusGemsEaten / 2))
    const durationPoints = Math.min(10, Math.floor(durationSeconds / 18))
    const levelPoints = Math.min(12, Math.floor((safeLevel - 1) * 0.4))

    const snakePowerScore =
      outcomeBonus + massPoints + elimPoints + objPoints + durationPoints + levelPoints

    let snakeTier: CrateTier = 'wood'
    if (snakePowerScore >= 90) snakeTier = 'diamond'
    else if (snakePowerScore >= 72) snakeTier = 'gold'
    else if (snakePowerScore >= 52) snakeTier = 'silver'
    else if (snakePowerScore >= 28) snakeTier = 'bronze'

    if (durationSeconds < 20 && input.outcome !== 'victory') {
      snakeTier = 'wood'
    }

    return {
      tier: snakeTier,
      powerScore: snakePowerScore,
      accuracyPct: Math.min(100, Math.max(15, snakePowerScore)),
      levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
      xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
      rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS[snakeTier], safeLevel),
    }
  }

  const diffBonus = input.difficulty === 'hard' ? 12 : input.difficulty === 'medium' ? 5 : 0
  const outcomeBonus =
    input.outcome === 'victory'
      ? 32
      : input.outcome === 'podium'
        ? 20
        : input.outcome === 'draw'
          ? 16
          : 4
  const modeBonus = input.source === 'arena' ? 6 : 0
  const avgScorePerQ = Math.max(0, input.detailedScore || 0) / safeTotal
  const scorePoints = Math.min(20, Math.round(avgScorePerQ / 12))
  const accuracyPoints = Math.round(accuracy * 40)
  const levelPoints = Math.min(18, Math.floor((safeLevel - 1) * 0.6))

  const powerScore = accuracyPoints + scorePoints + diffBonus + outcomeBonus + modeBonus + levelPoints

  let tier: CrateTier = 'wood'
  if (powerScore >= 93) tier = 'diamond'
  else if (powerScore >= 75) tier = 'gold'
  else if (powerScore >= 55) tier = 'silver'
  else if (powerScore >= 35) tier = 'bronze'

  // Derrota com 0 acertos nunca passa de wood
  if (input.outcome === 'defeat' && safeCorrect === 0) {
    tier = 'wood'
  }

  return {
    tier,
    powerScore,
    accuracyPct,
    levelMultiplier: 1 + Math.min(safeLevel - 1, 40) * 0.015,
    xpLevelMultiplier: 1 + Math.min(safeLevel - 1, 60) * 0.032,
    rarityWeights: applyLevelRarityShift(BASE_TIER_RARITY_WEIGHTS[tier], safeLevel),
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
  passive_power: 'Poder Passivo Lendário',
}

function computeCurrencyRewardMultipliers(params: {
  evaluation: CrateEvaluationResult
  rarity: CrateRarity
  source?: CrateSourceMode
  xpMultiplier?: number
  coinsMultiplier?: number
}): { xpMult: number; coinMult: number; safeXpConfigMult: number; safeCoinConfigMult: number } {
  const { evaluation, rarity, source = 'duel', xpMultiplier = 1, coinsMultiplier = 1 } = params
  const accPct = Math.max(0, Math.min(100, evaluation.accuracyPct || 0))
  const accMult = 0.9 + (accPct / 100) * 0.35
  const soloFactor = source === 'solo' ? 0.85 : 1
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

  // Poderes passivos são sempre Lendários: só entram na disputa quando a raridade sorteada é Lendário
  const passiveWeight =
    rarity !== 'legendary' || unownedPassives.length === 0
      ? 0
      : source === 'solo'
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

  const kindWeights: Array<{ value: CrateRewardKind; weight: number }> =
    source === 'solo'
      ? [
          { value: 'xp', weight: safeXpConfigMult > 0 ? 48 : 0 },
          { value: 'coins', weight: safeCoinConfigMult > 0 ? 36 : 0 },
          { value: 'avatar', weight: 4 },
          { value: 'sticker', weight: 4 },
          { value: 'background', weight: 2 },
          { value: 'border', weight: 2 },
          { value: 'passive_power', weight: passiveWeight },
        ]
      : [
          { value: 'xp', weight: safeXpConfigMult > 0 ? 27 : 0 },
          { value: 'coins', weight: safeCoinConfigMult > 0 ? 25 : 0 },
          { value: 'avatar', weight: 16 },
          { value: 'sticker', weight: 13 },
          { value: 'background', weight: 7 },
          { value: 'border', weight: 6 },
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

  // Cosmetic item roll: mantém estritamente a raridade sorteada (sem inflacionar Comum/Raro para Épico/Lendário)
  const activeCatalog = catalog.filter(c => c.is_active !== false)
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

  // Player owns the entire catalog -> Duplicate Jackpot!
  const dupCoins = rollCurrencyAmount(CRATE_COIN_RANGES[tier], coinMult * 1.25, 45)
  const dupXp = rollCurrencyAmount(CRATE_XP_RANGES[tier], xpMult * 1.25, 75)
  return {
    id: `dup-${rarity}-${dupCoins}`,
    kind: 'coins',
    rarity,
    name: `Coleção Completa! +${dupCoins} Moedas`,
    subtitle: `Item convertido em +${dupCoins} Moedas e +${dupXp} XP`,
    amount: dupCoins,
    duplicateFallback: { coins: dupCoins, xp: dupXp },
  }
}

export function buildRouletteStrip(params: {
  winner: CrateRewardItem
  evaluation: CrateEvaluationResult
  source?: CrateSourceMode
  catalog: Array<Pick<PlayAvatarCatalogSeedItem, 'id' | 'name' | 'type' | 'rarity' | 'asset_url' | 'is_active'>>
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
    passiveCatalog = PASSIVE_POWERS_LIST,
    passivePowersEnabled = true,
    xpMultiplier = 1,
    coinsMultiplier = 1,
    stripLength = 36,
    winnerIndex = 29,
  } = params
  const active = catalog.filter(c => c.is_active !== false)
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
    const pool = matching.length > 0 ? matching : active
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

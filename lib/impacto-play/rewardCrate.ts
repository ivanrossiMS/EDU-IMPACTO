import type { PlayAvatarCatalogSeedItem } from './avatarCatalogSeed'

export type CrateTier = 'wood' | 'bronze' | 'silver' | 'gold' | 'diamond'
export type CrateRarity = 'common' | 'rare' | 'epic' | 'legendary'
export type CrateRewardKind = 'xp' | 'coins' | 'avatar' | 'sticker' | 'background' | 'border'
export type CrateSourceMode = 'solo' | 'duel' | 'arena'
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
}

export interface CrateEvaluationResult {
  tier: CrateTier
  powerScore: number
  accuracyPct: number
  levelMultiplier: number
  rarityWeights: Record<CrateRarity, number>
}

export function evaluateCrateTier(input: CrateEvaluationInput): CrateEvaluationResult {
  const safeTotal = Math.max(1, input.totalQuestions || 5)
  const safeCorrect = Math.max(0, Math.min(safeTotal, input.correctCount || 0))
  const accuracy = safeCorrect / safeTotal
  const accuracyPct = Math.round(accuracy * 100)
  const safeLevel = Math.max(1, Math.min(100, input.playerLevel || 1))

  // Solo / Treino: intencionalmente bem fraco para incentivar Duelos e Arena
  if (input.source === 'solo') {
    const soloTier: CrateTier = accuracy >= 0.8 && safeTotal >= 8 && input.detailedScore >= 1200 ? 'bronze' : 'wood'
    const soloPower = Math.min(38, Math.round(accuracy * 24 + Math.min(8, input.detailedScore / 350)))
    return {
      tier: soloTier,
      powerScore: soloPower,
      accuracyPct,
      levelMultiplier: 1 + Math.min(safeLevel - 1, 30) * 0.008,
      rarityWeights:
        soloTier === 'bronze'
          ? { common: 84, rare: 15, epic: 1, legendary: 0 }
          : { common: 93, rare: 7, epic: 0, legendary: 0 },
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
  const scorePoints = Math.min(20, Math.round(Math.max(0, input.detailedScore || 0) / 250))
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

  const baseWeights: Record<CrateTier, Record<CrateRarity, number>> = {
    wood: { common: 75, rare: 22, epic: 3, legendary: 0 },
    bronze: { common: 52, rare: 36, epic: 11, legendary: 1 },
    silver: { common: 30, rare: 44, epic: 21, legendary: 5 },
    gold: { common: 12, rare: 38, epic: 36, legendary: 14 },
    diamond: { common: 4, rare: 24, epic: 42, legendary: 30 },
  }

  // Pequeno bônus de raridade proporcional ao nível do jogador
  const lvlShift = Math.min(10, Math.floor((safeLevel - 1) / 5))
  const w = { ...baseWeights[tier] }
  const takeFromCommon = Math.min(w.common, lvlShift)
  w.common -= takeFromCommon
  w.rare += Math.ceil(takeFromCommon * 0.5)
  w.epic += Math.floor(takeFromCommon * 0.35)
  w.legendary += Math.max(0, takeFromCommon - Math.ceil(takeFromCommon * 0.5) - Math.floor(takeFromCommon * 0.35))

  return {
    tier,
    powerScore,
    accuracyPct,
    levelMultiplier: 1 + Math.min(safeLevel - 1, 50) * 0.022,
    rarityWeights: w,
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

const XP_RANGES: Record<CrateTier, [number, number]> = {
  wood: [16, 34],
  bronze: [42, 78],
  silver: [85, 145],
  gold: [155, 245],
  diamond: [260, 390],
}

const COIN_RANGES: Record<CrateTier, [number, number]> = {
  wood: [8, 18],
  bronze: [22, 42],
  silver: [48, 85],
  gold: [90, 150],
  diamond: [160, 265],
}

const RARITY_VALUE_MULT: Record<CrateRarity, number> = {
  common: 0.9,
  rare: 1.15,
  epic: 1.45,
  legendary: 1.85,
}

const KIND_SUBTITLE: Record<CrateRewardKind, string> = {
  xp: 'Experiência Bônus',
  coins: 'Moedas da Arena',
  avatar: 'Skin de Capivara',
  sticker: 'Sticker Colecionável',
  background: 'Fundo de Perfil',
  border: 'Moldura de Avatar',
}

export function rollCrateReward(params: {
  evaluation: CrateEvaluationResult
  source: CrateSourceMode
  catalog: Array<Pick<PlayAvatarCatalogSeedItem, 'id' | 'name' | 'type' | 'rarity' | 'asset_url' | 'is_active'>>
  ownedItemIds: Set<string>
}): CrateRewardItem {
  const { evaluation, source, catalog, ownedItemIds } = params
  const tier = evaluation.tier

  const rarity = pickWeighted<CrateRarity>([
    { value: 'common', weight: evaluation.rarityWeights.common },
    { value: 'rare', weight: evaluation.rarityWeights.rare },
    { value: 'epic', weight: evaluation.rarityWeights.epic },
    { value: 'legendary', weight: evaluation.rarityWeights.legendary },
  ])

  const kindWeights: Array<{ value: CrateRewardKind; weight: number }> =
    source === 'solo'
      ? [
          { value: 'xp', weight: 52 },
          { value: 'coins', weight: 36 },
          { value: 'avatar', weight: 4 },
          { value: 'sticker', weight: 4 },
          { value: 'background', weight: 2 },
          { value: 'border', weight: 2 },
        ]
      : [
          { value: 'xp', weight: 25 },
          { value: 'coins', weight: 25 },
          { value: 'avatar', weight: 19 },
          { value: 'sticker', weight: 14 },
          { value: 'background', weight: 9 },
          { value: 'border', weight: 8 },
        ]

  const rolledKind = pickWeighted(kindWeights)
  const accMult = 0.75 + (evaluation.accuracyPct / 100) * 0.55
  const soloPenalty = source === 'solo' ? 0.32 : 1
  const totalMult = evaluation.levelMultiplier * accMult * RARITY_VALUE_MULT[rarity] * soloPenalty

  if (rolledKind === 'xp') {
    const [minXp, maxXp] = XP_RANGES[tier]
    const amount = Math.max(8, Math.round(randomInt(minXp, maxXp) * totalMult))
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
    const [minC, maxC] = COIN_RANGES[tier]
    const amount = Math.max(4, Math.round(randomInt(minC, maxC) * totalMult))
    return {
      id: `coins-${rarity}-${amount}`,
      kind: 'coins',
      rarity,
      name: `+${amount} Moedas`,
      subtitle: KIND_SUBTITLE.coins,
      amount,
    }
  }

  // Cosmetic item roll
  const activeCatalog = catalog.filter(c => c.is_active !== false)
  const unownedOfKindAndRarity = activeCatalog.filter(
    c => c.type === rolledKind && c.rarity === rarity && !ownedItemIds.has(c.id)
  )
  const unownedOfKind = activeCatalog.filter(c => c.type === rolledKind && !ownedItemIds.has(c.id))
  const unownedAny = activeCatalog.filter(c => !ownedItemIds.has(c.id))

  const pool =
    unownedOfKindAndRarity.length > 0
      ? unownedOfKindAndRarity
      : unownedOfKind.length > 0
        ? unownedOfKind
        : unownedAny

  if (pool.length > 0) {
    const picked = pool[Math.floor(Math.random() * pool.length)]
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
  const dupCoins = Math.max(15, Math.round(randomInt(COIN_RANGES[tier][0], COIN_RANGES[tier][1]) * 1.25 * soloPenalty))
  const dupXp = Math.max(20, Math.round(randomInt(XP_RANGES[tier][0], XP_RANGES[tier][1]) * 1.15 * soloPenalty))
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
  catalog: Array<Pick<PlayAvatarCatalogSeedItem, 'id' | 'name' | 'type' | 'rarity' | 'asset_url' | 'is_active'>>
  stripLength?: number
  winnerIndex?: number
}): { items: CrateRewardItem[]; winnerIndex: number } {
  const { winner, evaluation, catalog, stripLength = 36, winnerIndex = 29 } = params
  const active = catalog.filter(c => c.is_active !== false)
  const tier = evaluation.tier
  const items: CrateRewardItem[] = []

  const makeDecoy = (idx: number, forceHighRarity = false): CrateRewardItem => {
    const decRarity: CrateRarity = forceHighRarity
      ? Math.random() < 0.55
        ? 'legendary'
        : 'epic'
      : pickWeighted<CrateRarity>([
          { value: 'common', weight: Math.max(15, evaluation.rarityWeights.common) },
          { value: 'rare', weight: Math.max(20, evaluation.rarityWeights.rare) },
          { value: 'epic', weight: Math.max(12, evaluation.rarityWeights.epic) },
          { value: 'legendary', weight: Math.max(5, evaluation.rarityWeights.legendary) },
        ])

    const kindRoll = Math.random()
    if (kindRoll < 0.25) {
      const [lo, hi] = XP_RANGES[tier]
      const amount = Math.max(10, Math.round(randomInt(lo, hi) * RARITY_VALUE_MULT[decRarity]))
      return {
        id: `decoy-xp-${idx}-${amount}`,
        kind: 'xp',
        rarity: decRarity,
        name: `+${amount} XP`,
        subtitle: KIND_SUBTITLE.xp,
        amount,
      }
    }
    if (kindRoll < 0.48) {
      const [lo, hi] = COIN_RANGES[tier]
      const amount = Math.max(6, Math.round(randomInt(lo, hi) * RARITY_VALUE_MULT[decRarity]))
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

    return {
      id: `decoy-fb-${idx}`,
      kind: 'coins',
      rarity: decRarity,
      name: '+30 Moedas',
      subtitle: KIND_SUBTITLE.coins,
      amount: 30,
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

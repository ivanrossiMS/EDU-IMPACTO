import { ALL_PLAY_POWER_IDS } from './powerConfig'
import {
  PASSIVE_POWER_EFFECT_BOUNDS,
  normalizePassivePowerEffects,
  pluralizePt,
  type PassivePowerEffectsConfig,
} from './powerEffects'
import { PLAY_POWERS, type PlayPowerType } from './types'

export type PassivePowerId =
  | 'zeus'
  | 'poseidon'
  | 'fenix_passiva'
  | 'dragao_ancestral'
  | 'cronos'
  | 'midas'
  | 'horus'
  | 'thor'
  | 'aquiles'
  | 'entidade_quantica'
  | 'big_bang'
  | 'zero_absoluto'
  | 'kraken'
  | 'merlin'
  | 'milagre'
  | 'tesouro_pirata'

export interface PassivePowerDefinition {
  id: PassivePowerId
  name: string
  emoji: string
  rarity: 'legendary'
  priceCoins: number
  shortDesc: string
  description: string
  triggerLabel: string
  color: string
  secondaryColor: string
  glowRgba: string
  kicker: string
  heroTitle: string
  badgeText: string
  sortOrder: number
}

export const PASSIVE_POWER_IDS: PassivePowerId[] = [
  'zeus',
  'poseidon',
  'fenix_passiva',
  'dragao_ancestral',
  'cronos',
  'midas',
  'horus',
  'thor',
  'aquiles',
  'entidade_quantica',
  'big_bang',
  'zero_absoluto',
  'kraken',
  'merlin',
  'milagre',
  'tesouro_pirata',
]

export const PIRATE_TREASURE_TARGET = 3 as const

export const PASSIVE_POWERS_CATALOG: Record<PassivePowerId, PassivePowerDefinition> = {
  zeus: {
    id: 'zeus',
    name: 'Zeus',
    emoji: '⚡',
    rarity: 'legendary',
    priceCoins: 520,
    shortDesc: '3 acertos seguidos = próximo poder 0⚡',
    description: 'A cada 3 acertos consecutivos NA PARTIDA, o próximo poder custa zero energia.',
    triggerLabel: 'A cada 3 acertos seguidos',
    color: '#facc15',
    secondaryColor: '#38bdf8',
    glowRgba: 'rgba(250, 204, 21, 0.82)',
    kicker: 'TROVÃO DO OLIMPO',
    heroTitle: 'BÊNÇÃO DE ZEUS',
    badgeText: '3 acertos consecutivos! Seu próximo poder custará ZERO energia (0⚡)!',
    sortOrder: 1,
  },
  poseidon: {
    id: 'poseidon',
    name: 'Poseidon',
    emoji: '🔱',
    rarity: 'legendary',
    priceCoins: 540,
    shortDesc: '4 acertos = 1 poder aleatório grátis',
    description: 'A cada 4 acertos NA PARTIDA, recebe um poder aleatório gratuito.',
    triggerLabel: 'A cada 4 acertos',
    color: '#06b6d4',
    secondaryColor: '#3b82f6',
    glowRgba: 'rgba(6, 182, 212, 0.82)',
    kicker: 'MARÉ DOS OCEANOS',
    heroTitle: 'TRIDENTE DE POSEIDON',
    badgeText: '4 acertos alcançados! Você recebeu um poder aleatório gratuito!',
    sortOrder: 2,
  },
  fenix_passiva: {
    id: 'fenix_passiva',
    name: 'Fênix',
    emoji: '🐦‍🔥',
    rarity: 'legendary',
    priceCoins: 560,
    shortDesc: 'Após 2 erros seguidos = nova chance',
    description: 'Depois de 2 erros consecutivos, tem uma nova chance de responder a questão em cada partida.',
    triggerLabel: 'Após 2 erros seguidos (1×/partida)',
    color: '#fb7185',
    secondaryColor: '#f97316',
    glowRgba: 'rgba(251, 113, 133, 0.84)',
    kicker: 'RENASCIMENTO LENDÁRIO',
    heroTitle: 'ASAS DA FÊNIX',
    badgeText: 'Renascido das cinzas após 2 erros seguidos — nova chance liberada!',
    sortOrder: 3,
  },
  dragao_ancestral: {
    id: 'dragao_ancestral',
    name: 'Dragão Ancestral',
    emoji: '🐲',
    rarity: 'legendary',
    priceCoins: 620,
    shortDesc: '+30% pontos com energia máxima',
    description: 'Recebe 30% de pontos extras enquanto possuir energia máxima de cada partida.',
    triggerLabel: 'Com energia máxima (5/5⚡)',
    color: '#10b981',
    secondaryColor: '#f59e0b',
    glowRgba: 'rgba(16, 185, 129, 0.82)',
    kicker: 'FÚRIA DRACÔNICA',
    heroTitle: 'DRAGÃO ANCESTRAL',
    badgeText: 'Energia no máximo! Seus acertos agora recebem +30% de pontos extras!',
    sortOrder: 4,
  },
  cronos: {
    id: 'cronos',
    name: 'Cronos',
    emoji: '⏳',
    rarity: 'legendary',
    priceCoins: 580,
    shortDesc: '+30% tempo em todas as questões',
    description: 'Acrescenta automaticamente 30% ao tempo de todas as questões de cada partida.',
    triggerLabel: 'Todas as questões da partida',
    color: '#fbbf24',
    secondaryColor: '#a855f7',
    glowRgba: 'rgba(251, 191, 36, 0.8)',
    kicker: 'SENHOR DO TEMPO',
    heroTitle: 'DOMÍNIO DE CRONOS',
    badgeText: 'Ampulheta expandida! +30% de tempo adicionado em todas as questões!',
    sortOrder: 5,
  },
  midas: {
    id: 'midas',
    name: 'Midas',
    emoji: '👑',
    rarity: 'legendary',
    priceCoins: 600,
    shortDesc: '+20% pontos e moedas na partida',
    description: 'Recebe 20% de pontos extras e moedas durante toda a partida.',
    triggerLabel: 'Toda a partida',
    color: '#fde047',
    secondaryColor: '#eab308',
    glowRgba: 'rgba(253, 224, 71, 0.85)',
    kicker: 'TOQUE DE OURO',
    heroTitle: 'FORTUNA DE MIDAS',
    badgeText: 'Tudo vira ouro! +20% em pontos e moedas durante toda a partida!',
    sortOrder: 6,
  },
  horus: {
    id: 'horus',
    name: 'Hórus',
    emoji: '🦅',
    rarity: 'legendary',
    priceCoins: 520,
    shortDesc: 'Elimina 1 errada a cada 3 questões',
    description: 'Elimina automaticamente uma alternativa incorreta a cada 3 questões na partida.',
    triggerLabel: 'A cada 3 questões',
    color: '#f59e0b',
    secondaryColor: '#0ea5e9',
    glowRgba: 'rgba(245, 158, 11, 0.82)',
    kicker: 'OLHO SOLAR DE HÓRUS',
    heroTitle: 'VISÃO DE HÓRUS',
    badgeText: 'Visão celeste ativada! Uma alternativa incorreta foi eliminada!',
    sortOrder: 7,
  },
  thor: {
    id: 'thor',
    name: 'Thor',
    emoji: '🔨',
    rarity: 'legendary',
    priceCoins: 550,
    shortDesc: '4 acertos = descarga de +5⚡',
    description: 'A cada 4 acertos, recebe uma descarga de cinco energias na partida.',
    triggerLabel: 'A cada 4 acertos',
    color: '#60a5fa',
    secondaryColor: '#facc15',
    glowRgba: 'rgba(96, 165, 250, 0.85)',
    kicker: 'IMPACTO DE MJÖLNIR',
    heroTitle: 'DESCARGA DE THOR',
    badgeText: '4 acertos! O martelo descarregou +5⚡ de energia máxima na arena!',
    sortOrder: 8,
  },
  aquiles: {
    id: 'aquiles',
    name: 'Aquiles',
    emoji: '🏹',
    rarity: 'legendary',
    priceCoins: 540,
    shortDesc: '+20% pontos até o 1º erro',
    description: 'Recebe 20% de pontos adicionais até cometer o primeiro erro na partida.',
    triggerLabel: 'Enquanto invicto na partida',
    color: '#fb923c',
    secondaryColor: '#ef4444',
    glowRgba: 'rgba(251, 146, 60, 0.82)',
    kicker: 'INVENCIBILIDADE HEROICA',
    heroTitle: 'GLÓRIA DE AQUILES',
    badgeText: 'Postura invicta! +20% de pontos extras até o primeiro erro!',
    sortOrder: 9,
  },
  entidade_quantica: {
    id: 'entidade_quantica',
    name: 'Entidade Quântica',
    emoji: '🦋',
    rarity: 'legendary',
    priceCoins: 680,
    shortDesc: '15% de chance de dobrar pontos (2×)',
    description: 'A cada acerto, possui 15% de chance de duplicar os pontos conquistados na partida.',
    triggerLabel: '15% por acerto',
    color: '#c084fc',
    secondaryColor: '#22d3ee',
    glowRgba: 'rgba(192, 132, 252, 0.86)',
    kicker: 'COLAPSO QUÂNTICO 2×',
    heroTitle: 'ENTIDADE QUÂNTICA',
    badgeText: 'Efeito borboleta ativado! Pontos deste acerto DUPLICADOS (2×)!',
    sortOrder: 10,
  },
  big_bang: {
    id: 'big_bang',
    name: 'Big Bang',
    emoji: '🎇',
    rarity: 'legendary',
    priceCoins: 660,
    shortDesc: 'Metade com ≥80% = +5⚡ e +300 pts',
    description: 'Ao alcançar metade da partida com pelo menos 80% de acertos, recebe cinco energias e 300 pontos.',
    triggerLabel: 'Metade da partida (≥80%)',
    color: '#f472b6',
    secondaryColor: '#818cf8',
    glowRgba: 'rgba(244, 114, 182, 0.88)',
    kicker: 'SINGULARIDADE CÓSMICA',
    heroTitle: 'EXPLOSÃO BIG BANG',
    badgeText: 'Metade da partida com ≥80% de precisão! +5⚡ e +300 pontos extras!',
    sortOrder: 11,
  },
  zero_absoluto: {
    id: 'zero_absoluto',
    name: 'Zero Absoluto',
    emoji: '🧊',
    rarity: 'legendary',
    priceCoins: 590,
    shortDesc: 'Cronômetro congelado nos 5s iniciais',
    description: 'O cronômetro permanece congelado nos primeiros 5 segundos de todas as questões da partida.',
    triggerLabel: 'Primeiros 5s de cada questão',
    color: '#38bdf8',
    secondaryColor: '#bae6fd',
    glowRgba: 'rgba(56, 189, 248, 0.86)',
    kicker: 'CRIOSTASE SUPREMA',
    heroTitle: 'ZERO ABSOLUTO',
    badgeText: 'Arena congelada! Os primeiros 5s de cada questão não gastam tempo!',
    sortOrder: 12,
  },
  kraken: {
    id: 'kraken',
    name: 'Kraken',
    emoji: '🐙',
    rarity: 'legendary',
    priceCoins: 530,
    shortDesc: '3 acertos = -1⚡ nos próximos 3 poderes',
    description: 'A cada 3 acertos, reduz em uma energia o custo dos próximos três poderes na partida.',
    triggerLabel: 'A cada 3 acertos',
    color: '#a855f7',
    secondaryColor: '#14b8a6',
    glowRgba: 'rgba(168, 85, 247, 0.84)',
    kicker: 'CHAMADO DO ABISMO',
    heroTitle: 'PODER DO KRAKEN',
    badgeText: '3 acertos! Os próximos 3 poderes custam -1⚡ de energia!',
    sortOrder: 13,
  },
  merlin: {
    id: 'merlin',
    name: 'Merlin',
    emoji: '🪄',
    rarity: 'legendary',
    priceCoins: 610,
    shortDesc: '3 poderes diferentes = 1 poder grátis',
    description: 'A cada três poderes diferentes utilizados na partida, recebe um poder gratuito.',
    triggerLabel: 'A cada 3 poderes distintos',
    color: '#818cf8',
    secondaryColor: '#f472b6',
    glowRgba: 'rgba(129, 140, 248, 0.85)',
    kicker: 'ARCANO SUPREMO',
    heroTitle: 'MAGIA DE MERLIN',
    badgeText: '3 poderes distintos conjurados! Você ganhou 1 poder gratuito!',
    sortOrder: 14,
  },
  milagre: {
    id: 'milagre',
    name: 'Milagre',
    emoji: '🦄',
    rarity: 'legendary',
    priceCoins: 640,
    shortDesc: '1º erro da partida = 2ª tentativa grátis',
    description: 'Na primeira questão respondida incorretamente EM CADA PARTIDA, libera automaticamente uma segunda tentativa.',
    triggerLabel: '1º erro da partida (1×/partida)',
    color: '#f9a8d4',
    secondaryColor: '#67e8f9',
    glowRgba: 'rgba(249, 168, 212, 0.86)',
    kicker: 'INTERVENÇÃO CELESTIAL',
    heroTitle: 'MILAGRE LENDÁRIO',
    badgeText: 'Um milagre aconteceu! 2ª tentativa automática liberada no seu 1º erro!',
    sortOrder: 15,
  },
  tesouro_pirata: {
    id: 'tesouro_pirata',
    name: 'Tesouro Pirata',
    emoji: '🏴‍☠️',
    rarity: 'legendary',
    priceCoins: 590,
    shortDesc: '3 acertos seguidos = Baú extra',
    description:
      'Desbloqueie um baú de recompensas extra se acertar as próximas três questões na partida.',
    triggerLabel: '3 primeiras questões certas',
    color: '#f59e0b',
    secondaryColor: '#10b981',
    glowRgba: 'rgba(250, 204, 21, 0.86)',
    kicker: 'SAQUE LENDÁRIO DOS MARES',
    heroTitle: 'BAÚ DO TESOURO PIRATA',
    badgeText: '3/3 acertos conquistados! Seu Baú do Tesouro Pirata extra está pronto para abrir!',
    sortOrder: 16,
  },
}

export const PASSIVE_POWERS_LIST: PassivePowerDefinition[] = PASSIVE_POWER_IDS.map(
  id => PASSIVE_POWERS_CATALOG[id]
)

export function isValidPassivePowerId(value: unknown): value is PassivePowerId {
  return typeof value === 'string' && value in PASSIVE_POWERS_CATALOG
}

export function normalizePassivePowerIds(raw: unknown, maxLimit?: number): PassivePowerId[] {
  if (!Array.isArray(raw)) return []
  const cleaned = Array.from(
    new Set(raw.map(v => String(v || '').trim()).filter(isValidPassivePowerId))
  )
  if (typeof maxLimit === 'number' && maxLimit >= 0) {
    return cleaned.slice(0, maxLimit)
  }
  return cleaned
}

/**
 * Passive powers are NEVER activated in Arena Kahoot ("classroom") matches.
 * Allowed in: 'solo', 'challenge', 'duel', '1v1', '2v2'.
 */
export function isPassiveAllowedInMode(mode?: string | null): boolean {
  if (!mode) return true
  const normalized = String(mode).trim().toLowerCase()
  if (normalized === 'classroom' || normalized === 'kahoot') return false
  return true
}

export function getCronosTimePerQuestion(
  baseTimeSeconds: number,
  activePassives: PassivePowerId[],
  passiveEffects?: Partial<PassivePowerEffectsConfig>
): number {
  const safeBase = Math.max(10, Math.round(Number(baseTimeSeconds || 30)))
  if (!activePassives.includes('cronos')) return safeBase
  const pct = normalizePassivePowerEffects(passiveEffects).cronosTimeBonusPct
  return Math.round(safeBase * (1 + pct / 100))
}

export function getCronosExtraMs(
  baseTimeSeconds: number,
  activePassives: PassivePowerId[],
  passiveEffects?: Partial<PassivePowerEffectsConfig>
): number {
  if (!activePassives.includes('cronos')) return 0
  const safeBase = Math.max(10, Math.round(Number(baseTimeSeconds || 30)))
  return Math.max(0, (getCronosTimePerQuestion(safeBase, activePassives, passiveEffects) - safeBase) * 1000)
}

export const ZERO_ABSOLUTO_FREEZE_SECONDS = 5
export const ZERO_ABSOLUTO_FREEZE_MS = ZERO_ABSOLUTO_FREEZE_SECONDS * 1000

export function getZeroAbsolutoFreezeSeconds(
  activePassives: PassivePowerId[],
  passiveEffects?: Partial<PassivePowerEffectsConfig>
): number {
  if (!activePassives.includes('zero_absoluto')) return 0
  return normalizePassivePowerEffects(passiveEffects).zeroAbsolutoSeconds
}

export function shouldTriggerHorusOnQuestion(
  questionNumber1Based: number,
  activePassives: PassivePowerId[],
  passiveEffects?: Partial<PassivePowerEffectsConfig>
): boolean {
  if (!activePassives.includes('horus')) return false
  const interval = normalizePassivePowerEffects(passiveEffects).horusIntervalQuestions
  return questionNumber1Based > 0 && questionNumber1Based % interval === 0
}

export interface PassiveTriggeredEvent {
  passiveId: PassivePowerId
  headline: string
  detail: string
  grantedPowerId?: PlayPowerType
  bonusPoints?: number
  energyDelta?: number
}

export type PirateTreasurePassiveStatus = 'idle' | 'active' | 'unlocked' | 'failed'

export interface PassiveMatchRuntimeState {
  totalCorrect: number
  answeredCount: number
  consecutiveCorrect: number
  consecutiveWrong: number
  hasMadeAnyError: boolean
  milagreUsed: boolean
  fenixPassiveUsed: boolean
  bigBangUsed: boolean
  zeusFreeCharges: number
  krakenDiscountCharges: number
  grantedFreePowers: PlayPowerType[]
  distinctPowersUsed: PlayPowerType[]
  merlinTriggersCount: number
  horusEliminatedQuestionIds: string[]
  pirateTreasureStatus: PirateTreasurePassiveStatus
  pirateTreasureHits: number
}

export function createInitialPassiveMatchState(): PassiveMatchRuntimeState {
  return {
    totalCorrect: 0,
    answeredCount: 0,
    consecutiveCorrect: 0,
    consecutiveWrong: 0,
    hasMadeAnyError: false,
    milagreUsed: false,
    fenixPassiveUsed: false,
    bigBangUsed: false,
    zeusFreeCharges: 0,
    krakenDiscountCharges: 0,
    grantedFreePowers: [],
    distinctPowersUsed: [],
    merlinTriggersCount: 0,
    horusEliminatedQuestionIds: [],
    pirateTreasureStatus: 'idle',
    pirateTreasureHits: 0,
  }
}

export function normalizePassiveMatchState(
  raw: unknown,
  maxPirateTarget: number = PIRATE_TREASURE_TARGET
): PassiveMatchRuntimeState {
  const def = createInitialPassiveMatchState()
  if (!raw || typeof raw !== 'object') return def
  const s = raw as Record<string, unknown>
  const pirateTreasureStatus: PirateTreasurePassiveStatus =
    s.pirateTreasureStatus === 'active' ||
    s.pirateTreasureStatus === 'unlocked' ||
    s.pirateTreasureStatus === 'failed'
      ? s.pirateTreasureStatus
      : 'idle'
  return {
    totalCorrect: Math.max(0, Math.round(Number(s.totalCorrect || 0))),
    answeredCount: Math.max(0, Math.round(Number(s.answeredCount || 0))),
    consecutiveCorrect: Math.max(0, Math.round(Number(s.consecutiveCorrect || 0))),
    consecutiveWrong: Math.max(0, Math.round(Number(s.consecutiveWrong || 0))),
    hasMadeAnyError: Boolean(s.hasMadeAnyError),
    milagreUsed: Boolean(s.milagreUsed),
    fenixPassiveUsed: Boolean(s.fenixPassiveUsed),
    bigBangUsed: Boolean(s.bigBangUsed),
    zeusFreeCharges: Math.max(0, Math.round(Number(s.zeusFreeCharges || 0))),
    krakenDiscountCharges: Math.max(0, Math.round(Number(s.krakenDiscountCharges || 0))),
    grantedFreePowers: Array.isArray(s.grantedFreePowers)
      ? s.grantedFreePowers.map(String).filter((p): p is PlayPowerType => Boolean(PLAY_POWERS[p as PlayPowerType]))
      : [],
    distinctPowersUsed: Array.isArray(s.distinctPowersUsed)
      ? Array.from(
          new Set(
            s.distinctPowersUsed.map(String).filter((p): p is PlayPowerType => Boolean(PLAY_POWERS[p as PlayPowerType]))
          )
        )
      : [],
    merlinTriggersCount: Math.max(0, Math.round(Number(s.merlinTriggersCount || 0))),
    horusEliminatedQuestionIds: Array.isArray(s.horusEliminatedQuestionIds)
      ? Array.from(new Set(s.horusEliminatedQuestionIds.map(String)))
      : [],
    pirateTreasureStatus,
    pirateTreasureHits: Math.max(
      0,
      Math.min(
        Math.max(PIRATE_TREASURE_TARGET, Math.round(maxPirateTarget || PIRATE_TREASURE_TARGET)),
        Math.round(Number(s.pirateTreasureHits || 0))
      )
    ),
  }
}

export function pickRandomGrantablePower(params: {
  allowedActivePowers?: PlayPowerType[]
  alreadyGranted?: PlayPowerType[]
  usedPowers?: PlayPowerType[]
  rng?: () => number
}): PlayPowerType {
  const rng = params.rng ?? Math.random
  const basePool =
    Array.isArray(params.allowedActivePowers) && params.allowedActivePowers.length > 0
      ? params.allowedActivePowers.filter(p => Boolean(PLAY_POWERS[p]))
      : [...ALL_PLAY_POWER_IDS]

  const grantedSet = new Set(params.alreadyGranted || [])
  const usedSet = new Set(params.usedPowers || [])
  const freshPool = basePool.filter(p => !grantedSet.has(p) && !usedSet.has(p))
  const ungrantedPool = basePool.filter(p => !grantedSet.has(p))
  const pool = freshPool.length > 0 ? freshPool : ungrantedPool.length > 0 ? ungrantedPool : basePool
  const idx = Math.min(pool.length - 1, Math.max(0, Math.floor(rng() * pool.length)))
  return pool[idx] || 'shield'
}

export function getEffectiveActivePowerCost(params: {
  powerId: PlayPowerType
  state: PassiveMatchRuntimeState
  powerCosts?: Partial<Record<PlayPowerType, number>>
  passiveEffects?: Partial<PassivePowerEffectsConfig>
}): {
  cost: number
  baseCost: number
  source: 'free_grant' | 'zeus' | 'kraken' | 'normal'
  consumesNormalSlot: boolean
} {
  const configured = params.powerCosts?.[params.powerId]
  const baseCost =
    typeof configured === 'number' && Number.isFinite(configured)
      ? Math.max(0, Math.round(configured))
      : (PLAY_POWERS[params.powerId]?.cost ?? 1)
  if (params.state.grantedFreePowers.includes(params.powerId)) {
    return {
      cost: 0,
      baseCost,
      source: 'free_grant',
      consumesNormalSlot: false,
    }
  }
  if (params.state.zeusFreeCharges > 0) {
    return {
      cost: 0,
      baseCost,
      source: 'zeus',
      consumesNormalSlot: true,
    }
  }
  if (params.state.krakenDiscountCharges > 0) {
    const discount = normalizePassivePowerEffects(params.passiveEffects).krakenDiscountEnergy
    return {
      cost: Math.max(0, baseCost - discount),
      baseCost,
      source: 'kraken',
      consumesNormalSlot: true,
    }
  }
  return {
    cost: baseCost,
    baseCost,
    source: 'normal',
    consumesNormalSlot: true,
  }
}

export function applyPowerActivationToPassiveState(params: {
  state: PassiveMatchRuntimeState
  powerId: PlayPowerType
  activePassives: PassivePowerId[]
  allowedActivePowers?: PlayPowerType[]
  powerCosts?: Partial<Record<PlayPowerType, number>>
  passiveEffects?: Partial<PassivePowerEffectsConfig>
  rng?: () => number
}): {
  nextState: PassiveMatchRuntimeState
  costPaid: number
  costSource: 'free_grant' | 'zeus' | 'kraken' | 'normal'
  consumesNormalSlot: boolean
  merlinTriggeredPower: PlayPowerType | null
  triggeredEvents: PassiveTriggeredEvent[]
} {
  const { state, powerId, activePassives, allowedActivePowers, powerCosts, passiveEffects, rng } = params
  const eff = normalizePassivePowerEffects(passiveEffects)
  const next: PassiveMatchRuntimeState = {
    ...state,
    grantedFreePowers: [...state.grantedFreePowers],
    distinctPowersUsed: [...state.distinctPowersUsed],
    horusEliminatedQuestionIds: [...state.horusEliminatedQuestionIds],
  }

  const pricing = getEffectiveActivePowerCost({
    powerId,
    state: next,
    powerCosts,
    passiveEffects: eff,
  })
  if (pricing.source === 'free_grant') {
    const idx = next.grantedFreePowers.indexOf(powerId)
    if (idx !== -1) next.grantedFreePowers.splice(idx, 1)
  } else if (pricing.source === 'zeus') {
    next.zeusFreeCharges = Math.max(0, next.zeusFreeCharges - 1)
  } else if (pricing.source === 'kraken') {
    next.krakenDiscountCharges = Math.max(0, next.krakenDiscountCharges - 1)
  }

  if (!next.distinctPowersUsed.includes(powerId)) {
    next.distinctPowersUsed.push(powerId)
  }

  const triggeredEvents: PassiveTriggeredEvent[] = []
  let merlinTriggeredPower: PlayPowerType | null = null

  if (activePassives.includes('merlin')) {
    const merlinTarget = eff.merlinDistinctPowersTarget
    const expectedTriggers = Math.floor(next.distinctPowersUsed.length / merlinTarget)
    if (expectedTriggers > next.merlinTriggersCount) {
      next.merlinTriggersCount = expectedTriggers
      const granted = pickRandomGrantablePower({
        allowedActivePowers,
        alreadyGranted: next.grantedFreePowers,
        rng,
      })
      next.grantedFreePowers.push(granted)
      merlinTriggeredPower = granted
      const pMeta = PLAY_POWERS[granted]
      triggeredEvents.push({
        passiveId: 'merlin',
        headline: 'Magia de Merlin!',
        detail: `${merlinTarget} ${pluralizePt(merlinTarget, 'poder diferente usado', 'poderes diferentes usados')}! Poder gratuito recebido: ${pMeta?.emoji || '✨'} ${pMeta?.label || granted} (0⚡)!`,
        grantedPowerId: granted,
      })
    }
  }

  return {
    nextState: next,
    costPaid: pricing.cost,
    costSource: pricing.source,
    consumesNormalSlot: pricing.consumesNormalSlot,
    merlinTriggeredPower,
    triggeredEvents,
  }
}

export function evaluateWrongAnswerRetryPassives(params: {
  state: PassiveMatchRuntimeState
  activePassives: PassivePowerId[]
  secondChanceArmed: boolean
  wasSkipped: boolean
  remainingWrongOptionsCount: number
  passiveEffects?: Partial<PassivePowerEffectsConfig>
}): {
  shouldRetry: boolean
  retrySource: 'segunda_chance' | 'milagre' | 'fenix_passiva' | null
  nextState: PassiveMatchRuntimeState
  triggeredEvent: PassiveTriggeredEvent | null
} {
  const {
    state,
    activePassives,
    secondChanceArmed,
    wasSkipped,
    remainingWrongOptionsCount,
    passiveEffects,
  } = params
  if (wasSkipped || remainingWrongOptionsCount < 1) {
    return { shouldRetry: false, retrySource: null, nextState: state, triggeredEvent: null }
  }

  if (secondChanceArmed) {
    return { shouldRetry: false, retrySource: 'segunda_chance', nextState: state, triggeredEvent: null }
  }

  // Milagre: Na primeira questão respondida incorretamente EM CADA PARTIDA
  if (activePassives.includes('milagre') && !state.milagreUsed && !state.hasMadeAnyError) {
    const nextState: PassiveMatchRuntimeState = {
      ...state,
      milagreUsed: true,
    }
    return {
      shouldRetry: true,
      retrySource: 'milagre',
      nextState,
      triggeredEvent: {
        passiveId: 'milagre',
        headline: 'Milagre Ativado!',
        detail: '1º erro da partida protegido — 2ª tentativa automática liberada!',
      },
    }
  }

  // Fênix (Passiva): Depois de N erros consecutivos, nova chance em cada partida
  const eff = normalizePassivePowerEffects(passiveEffects)
  const fenixTarget = eff.fenixWrongStreakTarget
  if (
    activePassives.includes('fenix_passiva') &&
    !state.fenixPassiveUsed &&
    state.consecutiveWrong >= Math.max(0, fenixTarget - 1)
  ) {
    const nextState: PassiveMatchRuntimeState = {
      ...state,
      fenixPassiveUsed: true,
    }
    return {
      shouldRetry: true,
      retrySource: 'fenix_passiva',
      nextState,
      triggeredEvent: {
        passiveId: 'fenix_passiva',
        headline: 'Asas da Fênix!',
        detail: `Após ${fenixTarget} ${pluralizePt(fenixTarget, 'erro', 'erros consecutivos')}, você renasceu das cinzas para uma nova chance!`,
      },
    }
  }

  return { shouldRetry: false, retrySource: null, nextState: state, triggeredEvent: null }
}

export interface EvaluateAnswerPassivesResult {
  nextState: PassiveMatchRuntimeState
  finalPoints: number
  passivePctBonusTotal: number
  passivePctBreakdown: Array<{ passiveId: PassivePowerId; label: string; pct: number; bonusPoints: number }>
  quantumDuplicated: boolean
  bigBangBonusPoints: number
  energyBonusFromPassives: number
  forceMaxEnergy: boolean
  pirateCrateUnlocked: boolean
  pirateProgressedHits: number | null
  pirateJustFailed: boolean
  triggeredEvents: PassiveTriggeredEvent[]
}

export function evaluateAnswerPassives(params: {
  state: PassiveMatchRuntimeState
  activePassives: PassivePowerId[]
  isCorrect: boolean
  wasSkipped: boolean
  basePoints: number
  energyBefore: number
  maxEnergy: number
  totalQuestions: number
  allowedActivePowers?: PlayPowerType[]
  passiveEffects?: Partial<PassivePowerEffectsConfig>
  rng?: () => number
}): EvaluateAnswerPassivesResult {
  const {
    state,
    activePassives,
    isCorrect,
    wasSkipped,
    basePoints,
    energyBefore,
    maxEnergy,
    totalQuestions,
    allowedActivePowers,
    passiveEffects,
    rng = Math.random,
  } = params

  const eff = normalizePassivePowerEffects(passiveEffects)

  const next: PassiveMatchRuntimeState = {
    ...state,
    grantedFreePowers: [...state.grantedFreePowers],
    distinctPowersUsed: [...state.distinctPowersUsed],
    horusEliminatedQuestionIds: [...state.horusEliminatedQuestionIds],
    answeredCount: state.answeredCount + 1,
  }

  const triggeredEvents: PassiveTriggeredEvent[] = []
  const passivePctBreakdown: Array<{
    passiveId: PassivePowerId
    label: string
    pct: number
    bonusPoints: number
  }> = []

  let pointsAfterPct = Math.max(0, Math.round(basePoints))
  let passivePctBonusTotal = 0
  let quantumDuplicated = false
  let bigBangBonusPoints = 0
  let energyBonusFromPassives = 0
  let forceMaxEnergy = false

  if (isCorrect && !wasSkipped) {
    // 1. Multiplicadores percentuais sobre os pontos base da questão
    const pctContributors: Array<{ passiveId: PassivePowerId; label: string; pct: number }> = []

    if (activePassives.includes('dragao_ancestral') && energyBefore >= maxEnergy) {
      pctContributors.push({
        passiveId: 'dragao_ancestral',
        label: 'Dragão Ancestral',
        pct: eff.dragaoAncestralBonusPct,
      })
    }
    if (activePassives.includes('aquiles') && !state.hasMadeAnyError) {
      pctContributors.push({ passiveId: 'aquiles', label: 'Aquiles', pct: eff.aquilesBonusPct })
    }
    if (activePassives.includes('midas')) {
      pctContributors.push({ passiveId: 'midas', label: 'Midas', pct: eff.midasBonusPct })
    }

    if (pctContributors.length > 0 && pointsAfterPct > 0) {
      const totalPct = pctContributors.reduce((sum, item) => sum + item.pct, 0)
      passivePctBonusTotal = totalPct
      const prevPoints = pointsAfterPct
      pointsAfterPct = Math.round(prevPoints * (1 + totalPct / 100))
      const totalAdded = Math.max(0, pointsAfterPct - prevPoints)

      let distributed = 0
      pctContributors.forEach((item, idx) => {
        const share =
          idx === pctContributors.length - 1
            ? Math.max(0, totalAdded - distributed)
            : Math.round((totalAdded * item.pct) / totalPct)
        distributed += share
        passivePctBreakdown.push({
          passiveId: item.passiveId,
          label: item.label,
          pct: item.pct,
          bonusPoints: share,
        })
      })
    }

    // 2. Entidade Quântica (X% de chance de duplicar os pontos conquistados)
    if (
      activePassives.includes('entidade_quantica') &&
      pointsAfterPct > 0 &&
      rng() < eff.entidadeQuanticaChancePct / 100
    ) {
      quantumDuplicated = true
      pointsAfterPct = pointsAfterPct * 2
      triggeredEvents.push({
        passiveId: 'entidade_quantica',
        headline: 'Entidade Quântica 2×!',
        detail: `Colapso quântico! Seus pontos nesta questão foram duplicados para ${pointsAfterPct} pts!`,
        bonusPoints: Math.round(pointsAfterPct / 2),
      })
    }

    // 3. Contadores de acertos
    next.totalCorrect += 1
    next.consecutiveCorrect += 1
    next.consecutiveWrong = 0

    // Zeus: A cada N acertos consecutivos, próximo poder custa 0⚡
    if (
      activePassives.includes('zeus') &&
      next.consecutiveCorrect > 0 &&
      next.consecutiveCorrect % eff.zeusStreakTarget === 0
    ) {
      next.zeusFreeCharges += 1
      triggeredEvents.push({
        passiveId: 'zeus',
        headline: 'Bênção de Zeus!',
        detail: `${next.consecutiveCorrect} ${pluralizePt(next.consecutiveCorrect, 'acerto consecutivo', 'acertos consecutivos')} — seu próximo poder custará 0⚡!`,
      })
    }

    // Thor: A cada N acertos, descarga de +E⚡
    if (
      activePassives.includes('thor') &&
      next.totalCorrect > 0 &&
      next.totalCorrect % eff.thorCorrectTarget === 0
    ) {
      energyBonusFromPassives += eff.thorEnergyGain
      if (eff.thorEnergyGain >= maxEnergy) {
        forceMaxEnergy = true
      }
      triggeredEvents.push({
        passiveId: 'thor',
        headline: 'Descarga de Thor!',
        detail: `${next.totalCorrect} ${pluralizePt(next.totalCorrect, 'acerto', 'acertos')} na partida — descarga elétrica de +${eff.thorEnergyGain}⚡!`,
        energyDelta: eff.thorEnergyGain,
      })
    }

    // Kraken: A cada N acertos, -D⚡ nos próximos C poderes
    if (
      activePassives.includes('kraken') &&
      next.totalCorrect > 0 &&
      next.totalCorrect % eff.krakenCorrectTarget === 0
    ) {
      next.krakenDiscountCharges += eff.krakenDiscountCharges
      triggeredEvents.push({
        passiveId: 'kraken',
        headline: 'Poder do Kraken!',
        detail: `${next.totalCorrect} ${pluralizePt(next.totalCorrect, 'acerto', 'acertos')}! Os próximos ${eff.krakenDiscountCharges} ${pluralizePt(eff.krakenDiscountCharges, 'poder custa', 'poderes custam')} -${eff.krakenDiscountEnergy}⚡ de energia!`,
      })
    }

    // Poseidon: A cada N acertos, recebe um poder aleatório gratuito
    if (
      activePassives.includes('poseidon') &&
      next.totalCorrect > 0 &&
      next.totalCorrect % eff.poseidonCorrectTarget === 0
    ) {
      const granted = pickRandomGrantablePower({
        allowedActivePowers,
        alreadyGranted: next.grantedFreePowers,
        rng,
      })
      next.grantedFreePowers.push(granted)
      const pMeta = PLAY_POWERS[granted]
      triggeredEvents.push({
        passiveId: 'poseidon',
        headline: 'Tridente de Poseidon!',
        detail: `${next.totalCorrect} ${pluralizePt(next.totalCorrect, 'acerto', 'acertos')}! Poder gratuito recebido: ${pMeta?.emoji || '✨'} ${pMeta?.label || granted} (0⚡)!`,
        grantedPowerId: granted,
      })
    }
  } else {
    next.consecutiveCorrect = 0
    next.consecutiveWrong += 1
    next.hasMadeAnyError = true
  }

  // Big Bang: Ao alcançar metade da partida com pelo menos X% de acertos -> +E⚡ e +P pontos
  const safeTotalQ = Math.max(1, Math.round(totalQuestions || 5))
  const halfwayThreshold = Math.ceil(safeTotalQ / 2)
  if (
    activePassives.includes('big_bang') &&
    !next.bigBangUsed &&
    next.answeredCount === halfwayThreshold
  ) {
    const accuracy = next.totalCorrect / next.answeredCount
    if (accuracy >= eff.bigBangMinAccuracyPct / 100) {
      next.bigBangUsed = true
      bigBangBonusPoints = eff.bigBangBonusPoints
      energyBonusFromPassives += eff.bigBangEnergyGain
      if (eff.bigBangEnergyGain >= maxEnergy) {
        forceMaxEnergy = true
      }
      triggeredEvents.push({
        passiveId: 'big_bang',
        headline: 'Explosão Big Bang!',
        detail: `Metade da partida com ${Math.round(accuracy * 100)}% de acertos! +${eff.bigBangEnergyGain}⚡ e +${eff.bigBangBonusPoints} pontos extras!`,
        bonusPoints: eff.bigBangBonusPoints,
        energyDelta: eff.bigBangEnergyGain,
      })
    }
  }

  // Tesouro Pirata (Passivo): desbloqueia um baú de recompensas extra se acertar as próximas N questões na partida (iniciando na Q1)
  const pirateTarget = eff.tesouroPirataTarget
  let pirateCrateUnlocked = false
  let pirateProgressedHits: number | null = null
  let pirateJustFailed = false
  if (activePassives.includes('tesouro_pirata')) {
    const startingStatus =
      state.pirateTreasureStatus === 'idle' && state.answeredCount === 0
        ? 'active'
        : state.pirateTreasureStatus

    if (startingStatus === 'active') {
      if (isCorrect && !wasSkipped) {
        next.pirateTreasureHits = Math.min(pirateTarget, state.pirateTreasureHits + 1)
        if (next.pirateTreasureHits >= pirateTarget) {
          next.pirateTreasureStatus = 'unlocked'
          pirateCrateUnlocked = true
          triggeredEvents.push({
            passiveId: 'tesouro_pirata',
            headline: 'Baú do Tesouro Pirata!',
            detail: `${pirateTarget}/${pirateTarget} acertos conquistados! Seu Baú do Tesouro Pirata extra foi desbloqueado!`,
          })
        } else {
          next.pirateTreasureStatus = 'active'
          pirateProgressedHits = next.pirateTreasureHits
        }
      } else {
        next.pirateTreasureStatus = 'failed'
        pirateJustFailed = true
      }
    }
  }

  return {
    nextState: next,
    finalPoints: pointsAfterPct + bigBangBonusPoints,
    passivePctBonusTotal,
    passivePctBreakdown,
    quantumDuplicated,
    bigBangBonusPoints,
    energyBonusFromPassives,
    forceMaxEnergy,
    pirateCrateUnlocked,
    pirateProgressedHits,
    pirateJustFailed,
    triggeredEvents,
  }
}

export function applyMidasCoinBonus(
  baseCoins: number,
  activePassives: PassivePowerId[],
  passiveEffects?: Partial<PassivePowerEffectsConfig>
): { finalCoins: number; midasBonusCoins: number } {
  const safeBase = Math.max(0, Math.round(Number(baseCoins || 0)))
  if (safeBase <= 0 || !activePassives.includes('midas')) {
    return { finalCoins: safeBase, midasBonusCoins: 0 }
  }
  const pct = normalizePassivePowerEffects(passiveEffects).midasBonusPct
  const midasBonusCoins = Math.max(1, Math.round((safeBase * pct) / 100))
  return {
    finalCoins: safeBase + midasBonusCoins,
    midasBonusCoins,
  }
}

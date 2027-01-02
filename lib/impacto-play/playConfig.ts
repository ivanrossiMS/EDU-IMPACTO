import { ALL_PLAY_POWER_IDS } from './powerConfig'
import { PASSIVE_POWER_IDS, PASSIVE_POWERS_CATALOG, type PassivePowerId } from './passivePowers'
import {
  createDefaultPassivePowerEffects,
  createDefaultPowerEffects,
  normalizePassivePowerEffects,
  normalizePowerEffects,
  type PassivePowerEffectsConfig,
  type PlayPowerEffectsConfig,
} from './powerEffects'
import { PLAY_REWARDS, calcDuelRewards, getStreakBonus } from './rewards'
import { PLAY_POWERS, type PlayPowerType } from './types'
import {
  ALL_SNAKE_POWER_IDS,
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  DEFAULT_SNAKE_MUSIC_TRACK_ID,
  SNAKE_MODES,
  SNAKE_POWER_BANNER_MS,
  SNAKE_POWER_DURATION_MS,
  normalizeSnakeBotDifficulty,
  normalizeSnakeMusicTrackId,
  type SnakeBotDifficulty,
  type SnakeGameMode,
  type SnakeMovementSpeedConfig,
  type SnakeMusicTrackId,
  type SnakePowerId,
} from './snake/types'
import {
  createDefaultSnakeMovementSpeeds,
  normalizeSnakeMovementSpeeds,
} from './snake/physics'
import {
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_MODE_IDS,
  ALL_GEOGUESS_POWER_IDS,
  DEFAULT_GEO_CAREER_CONFIG,
  DEFAULT_GEO_MUSIC_TRACK_ID,
  NEW_GEOGUESS_CHALLENGE_MODE_IDS,
  NEW_GEOGUESS_EVENT_IDS,
  NEW_GEOGUESS_POWER_IDS,
  NEW_GEOGUESS_POWER_IDS_V3,
  normalizeGeoCareerConfig,
  normalizeGeoMusicTrackId,
  type GeoCareerProgressionConfig,
  type GeoEventId,
  type GeoImageQuality,
  type GeoMapProvider,
  type GeoModeId,
  type GeoMusicTrackId,
  type GeoStreetViewProvider,
  type GeoPowerId,
  type GeoSegment,
} from './geoguess/types'
import {
  createDefaultGeoEventEffects,
  createDefaultGeoPowerEffects,
  normalizeGeoEventEffects,
  normalizeGeoPowerEffects,
  type GeoEventEffectsConfig,
  type GeoPowerEffectsConfig,
} from './geoguess/geoEffectsConfig'
import {
  createDefaultSnakeArenaElements,
  createDefaultSnakePowerEffects,
  createDefaultSnakeSpecialEvents,
  normalizeSnakeArenaElements,
  normalizeSnakePowerEffects,
  normalizeSnakeSpecialEvents,
  type SnakeArenaElementsConfig,
  type SnakePowerEffectsConfig,
  type SnakeSpecialEventsConfig,
} from './snake/snakeArenaConfig'

export type PlayRewardSource = 'solo' | 'duels' | 'live' | 'snake' | 'geoguess' | 'missions' | 'achievements' | 'streak'

export const PLAY_REWARD_SOURCES: PlayRewardSource[] = [
  'solo',
  'duels',
  'live',
  'snake',
  'geoguess',
  'missions',
  'achievements',
  'streak',
]

export const ALL_SNAKE_GAME_MODES: SnakeGameMode[] = SNAKE_MODES.map(m => m.id)
export const SNAKE_DURATION_OPTIONS_SEC = [120, 150, 180, 210, 240, 300, 420] as const
export type SnakeDefaultDurationSec = (typeof SNAKE_DURATION_OPTIONS_SEC)[number]
export const MIN_SNAKE_BOT_COUNT = 0
export const MAX_SNAKE_BOT_COUNT = 18
export const DEFAULT_SNAKE_BOT_COUNT = 10
export const MIN_SNAKE_POWER_DURATION_MS = 4000
export const MAX_SNAKE_POWER_DURATION_MS = 20000
export const DEFAULT_SNAKE_POWER_DURATION_MS = SNAKE_POWER_DURATION_MS
export const MIN_SNAKE_BANNER_DURATION_MS = 1500
export const MAX_SNAKE_BANNER_DURATION_MS = 8000
export const DEFAULT_SNAKE_BANNER_DURATION_MS = SNAKE_POWER_BANNER_MS

export const MIN_REWARD_ADJUST_PCT = -100
export const MAX_REWARD_ADJUST_PCT = 400
export const MIN_SHOP_ADJUST_PCT = -80
export const MAX_SHOP_ADJUST_PCT = 200
export const MIN_POWER_ANIMATION_MS = 1000
export const MAX_POWER_ANIMATION_MS = 6000
export const DEFAULT_POWER_ANIMATION_MS = 3000
export const MIN_PASSIVE_ANIMATION_MS = 1000
export const MAX_PASSIVE_ANIMATION_MS = 6000
export const DEFAULT_PASSIVE_ANIMATION_MS = 2500
export const MIN_PASSIVE_SLOTS = 1
export const MAX_PASSIVE_SLOTS = PASSIVE_POWER_IDS.length
export const DEFAULT_PASSIVE_SLOTS = 2
export const MIN_POWER_ENERGY_COST = 0
export const MAX_POWER_ENERGY_COST = 5
export const MIN_POWERS_PER_MATCH = 1
export const MAX_POWERS_PER_MATCH_LIMIT = ALL_PLAY_POWER_IDS.length
export const DEFAULT_POWERS_PER_MATCH = 3
export const MIN_EQUIPPED_STICKERS = 0
export const MAX_EQUIPPED_STICKERS = 8
export const DEFAULT_EQUIPPED_STICKERS = 3
export const MIN_PASSIVE_PRICE_COINS = 0
export const MAX_PASSIVE_PRICE_COINS = 10000
export const MIN_CRATE_DROP_CHANCE_PCT = 0
export const MAX_CRATE_DROP_CHANCE_PCT = 100
export const DEFAULT_CRATE_DROP_CHANCE_PCT = 20
export const MIN_MISSION_DIFFICULTY_ADJUST_PCT = -50
export const MAX_MISSION_DIFFICULTY_ADJUST_PCT = 200

export function getEffectiveMissionTarget(baseTarget: number, adjustPct = 0): number {
  const safeBase = Math.max(1, Math.round(Number(baseTarget || 1)))
  if (safeBase <= 1) return safeBase
  const clampedPct = Math.min(
    MAX_MISSION_DIFFICULTY_ADJUST_PCT,
    Math.max(MIN_MISSION_DIFFICULTY_ADJUST_PCT, Number(adjustPct || 0))
  )
  if (clampedPct === 0) return safeBase
  const scaled = Math.round((safeBase * (100 + clampedPct)) / 100)
  return Math.max(2, scaled)
}

export function createDefaultPowerCosts(): Record<PlayPowerType, number> {
  const costs = {} as Record<PlayPowerType, number>
  for (const pid of ALL_PLAY_POWER_IDS) {
    costs[pid] = PLAY_POWERS[pid].cost
  }
  return costs
}

export function createDefaultPassivePowerPrices(): Record<PassivePowerId, number> {
  const prices = {} as Record<PassivePowerId, number>
  for (const pid of PASSIVE_POWER_IDS) {
    prices[pid] = PASSIVE_POWERS_CATALOG[pid].priceCoins
  }
  return prices
}

export function capEquippedStickers(urls: unknown, maxStickers: number): string[] {
  if (!Array.isArray(urls) || maxStickers <= 0) return []
  const cleaned = Array.from(new Set(urls.map(u => String(u || '').trim()).filter(Boolean)))
  return cleaned.slice(-maxStickers)
}

export interface ModeRewardAdjustment {
  xpAdjustPct: number
  coinsAdjustPct: number
}

export interface PlayBoostEventConfig {
  enabled: boolean
  name: string
  xpBonusPct: number
  coinsBonusPct: number
  startsAt: string | null
  endsAt: string | null
  appliesToModes: PlayRewardSource[]
}

export interface PlayGameplayRulesConfig {
  soloEnabled: boolean
  duelsEnabled: boolean
  liveRoomsStudentCreateEnabled: boolean
  liveRoomsJoinEnabled: boolean
  snakeEnabled: boolean
  snakeBotsEnabled: boolean
  snakeAllowStudentCreateRoom: boolean
  snakeAllowedModes: SnakeGameMode[]
  snakePowersEnabled: boolean
  snakeAllowedPowers: SnakePowerId[]
  snakePowerDurationMs: number
  snakePowerBannerDurationMs: number
  snakeDefaultBotDifficulty: SnakeBotDifficulty
  snakeDefaultBotCount: number
  snakeDefaultDurationSec: SnakeDefaultDurationSec
  snakeDefaultStartingMass: 160 | 320 | 550
  snakeMinesEnabledByDefault: boolean
  snakeWeathersEnabled: boolean
  snakeMovementSpeeds: SnakeMovementSpeedConfig
  snakePowerEffects: SnakePowerEffectsConfig
  snakeArenaElements: SnakeArenaElementsConfig
  snakeSpecialEvents: SnakeSpecialEventsConfig
  snakeMusicEnabled: boolean
  snakeMusicTrack: SnakeMusicTrackId
  snakeShopEnabled: boolean
  snakeShopPriceAdjustPct: number
  geoguessEnabled: boolean
  geoguessAllowStudentCreateRoom: boolean
  geoguessAllowedModes: GeoModeId[]
  geoguessModesCatalogVersion?: number
  geoguessPowersEnabled: boolean
  geoguessAllowedPowers: GeoPowerId[]
  geoguessPowersCatalogVersion?: number
  geoguessPowerEffects: GeoPowerEffectsConfig
  geoguessEventsEnabled: boolean
  geoguessAllowedEvents: GeoEventId[]
  geoguessEventsCatalogVersion?: number
  geoguessEventEffects: GeoEventEffectsConfig
  geoguessDefaultRounds: 3 | 5 | 6 | 8 | 10
  geoguessDefaultDurationSec: 30 | 45 | 60 | 75 | 90
  geoguessAllowedSegments: GeoSegment[]
  geoguessMapProvider: GeoMapProvider
  geoguessInfiniteModeEnabled: boolean
  geoguessStreetViewProvider: GeoStreetViewProvider
  geoguessImageQuality: GeoImageQuality
  geoguessMusicTrack: GeoMusicTrackId
  geoguessGoogleMonthlyCap: number
  geoguessShopEnabled: boolean
  geoguessShopPriceAdjustPct: number
  geoguessAiDailyLimit: number
  geoguessHoursEnabled: boolean
  geoguessHoursStart: string
  geoguessHoursEnd: string
  geoguessCareer: GeoCareerProgressionConfig
  missionDifficultyAdjustPct: number
  avatarShopEnabled: boolean
  rankingEnabled: boolean
  showCoinsInRanking: boolean
  guardianAccessEnabled: boolean
  allowStudentPowers: boolean
  allowedPowers: PlayPowerType[]
  maxPowersPerMatch: number
  powerCosts: Record<PlayPowerType, number>
  powerEffects: PlayPowerEffectsConfig
  maxEquippedStickers: number
  passivePowersEnabled: boolean
  maxActivePassivePowers: number
  passivePowerPrices: Record<PassivePowerId, number>
  passivePowerEffects: PassivePowerEffectsConfig
  defaultQuestionCount: 5 | 8 | 10
  defaultTimePerQuestion: 15 | 20 | 30 | 45 | 60
  powerAnimationDurationMs: number
  passiveAnimationDurationMs: number
  restrictDuelsToSameGrade: boolean
}

export interface PlayPushConfig {
  enabled: boolean
  classroomRoomsEnabled: boolean
  pvpRoomJoinEnabled: boolean
  duelsEnabled: boolean
  snakeDuelsEnabled: boolean
  geoDuelsEnabled: boolean
  missionsAndStreakEnabled: boolean
  eventsAndBonusesEnabled: boolean
  includeGuardians: boolean
  quietHoursEnabled: boolean
  quietHoursStart: string
  quietHoursEnd: string
}

export type PlayAiLanguageStyle =
  | 'infantil_ludico'
  | 'jovial_dinamico'
  | 'equilibrado'
  | 'didatico_escolar'

export type PlayAiGradeAdaptationMode =
  | 'estrito_turma'
  | 'adaptativo_participantes'
  | 'flexivel'

export type PlayAiQuestionFormat =
  | 'situacoes_cotidiano'
  | 'curiosidades_desafios'
  | 'perguntas_diretas'
  | 'misto'

export type PlayAiOptionsStyle =
  | 'curtas_equilibradas'
  | 'ludicas_plausiveis'
  | 'desafiadoras'

export type PlayAiEmojiLevel = 'nenhum' | 'moderado' | 'animado'

export type PlayAiHintStyle = 'amigavel_pista' | 'passo_a_passo' | 'eliminacao'

export type PlayAiExplanationStyle =
  | 'divertida_curta'
  | 'educativa_clara'
  | 'curiosidade_extra'

export type PlayAiConcisenessLevel = 'ultra_curto' | 'equilibrado' | 'detalhado'

export type PlayAiCreativityLevel = 'precisa' | 'equilibrada' | 'criativa'

export interface PlayAiBehaviorConfig {
  languageStyle: PlayAiLanguageStyle
  gradeAdaptationMode: PlayAiGradeAdaptationMode
  questionFormat: PlayAiQuestionFormat
  optionsStyle: PlayAiOptionsStyle
  concisenessLevel: PlayAiConcisenessLevel
  creativityLevel: PlayAiCreativityLevel
  useEmojisInQuestions: PlayAiEmojiLevel
  hintStyle: PlayAiHintStyle
  explanationStyle: PlayAiExplanationStyle
  avoidAcademicFormalism: boolean
  avoidNegativeTraps: boolean
  safetyAndEthicsFilter: boolean
  adaptOnBankAudit: boolean
  customInstructions: string
}

export function createDefaultAiBehaviorConfig(): PlayAiBehaviorConfig {
  return {
    languageStyle: 'jovial_dinamico',
    gradeAdaptationMode: 'adaptativo_participantes',
    questionFormat: 'misto',
    optionsStyle: 'curtas_equilibradas',
    concisenessLevel: 'equilibrado',
    creativityLevel: 'equilibrada',
    useEmojisInQuestions: 'moderado',
    hintStyle: 'amigavel_pista',
    explanationStyle: 'divertida_curta',
    avoidAcademicFormalism: true,
    avoidNegativeTraps: true,
    safetyAndEthicsFilter: true,
    adaptOnBankAudit: true,
    customInstructions: '',
  }
}

export const AI_BEHAVIOR_PRESETS: Array<{
  id: string
  label: string
  emoji: string
  desc: string
  patch: Partial<PlayAiBehaviorConfig>
}> = [
  {
    id: 'infantil_ludico',
    emoji: '🧸',
    label: 'Infantil & Lúdico',
    desc: 'Frases bem curtinhas, palavras fáceis, exemplos do dia a dia e clima divertido.',
    patch: {
      languageStyle: 'infantil_ludico',
      gradeAdaptationMode: 'estrito_turma',
      questionFormat: 'situacoes_cotidiano',
      optionsStyle: 'ludicas_plausiveis',
      concisenessLevel: 'ultra_curto',
      useEmojisInQuestions: 'animado',
      hintStyle: 'amigavel_pista',
      explanationStyle: 'divertida_curta',
      avoidAcademicFormalism: true,
      avoidNegativeTraps: true,
    },
  },
  {
    id: 'jovial_dinamico',
    emoji: '🚀',
    label: 'Jovial & Gamer (Padrão)',
    desc: 'Linguagem leve, jovem e envolvente adaptada automaticamente à turma dos alunos.',
    patch: {
      languageStyle: 'jovial_dinamico',
      gradeAdaptationMode: 'adaptativo_participantes',
      questionFormat: 'misto',
      optionsStyle: 'curtas_equilibradas',
      concisenessLevel: 'equilibrado',
      useEmojisInQuestions: 'moderado',
      hintStyle: 'amigavel_pista',
      explanationStyle: 'divertida_curta',
      avoidAcademicFormalism: true,
      avoidNegativeTraps: true,
    },
  },
  {
    id: 'curiosidades_show',
    emoji: '✨',
    label: 'Show de Curiosidades',
    desc: 'Estilo game show com desafios inteligentes, fatos curiosos e explicações extras.',
    patch: {
      languageStyle: 'jovial_dinamico',
      gradeAdaptationMode: 'adaptativo_participantes',
      questionFormat: 'curiosidades_desafios',
      optionsStyle: 'desafiadoras',
      concisenessLevel: 'equilibrado',
      creativityLevel: 'criativa',
      useEmojisInQuestions: 'moderado',
      hintStyle: 'passo_a_passo',
      explanationStyle: 'curiosidade_extra',
      avoidAcademicFormalism: true,
      avoidNegativeTraps: true,
    },
  },
  {
    id: 'didatico_claro',
    emoji: '📘',
    label: 'Didático & Objetivo',
    desc: 'Tom escolar claro e direto ao ponto, sem gírias nem textões de prova.',
    patch: {
      languageStyle: 'didatico_escolar',
      gradeAdaptationMode: 'estrito_turma',
      questionFormat: 'perguntas_diretas',
      optionsStyle: 'curtas_equilibradas',
      concisenessLevel: 'equilibrado',
      creativityLevel: 'precisa',
      useEmojisInQuestions: 'nenhum',
      hintStyle: 'eliminacao',
      explanationStyle: 'educativa_clara',
      avoidAcademicFormalism: true,
      avoidNegativeTraps: true,
    },
  },
]

function pickEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  const s = typeof val === 'string' ? (val.trim() as T) : fallback
  return allowed.includes(s) ? s : fallback
}

export function normalizeAiBehaviorConfig(raw: unknown): PlayAiBehaviorConfig {
  const def = createDefaultAiBehaviorConfig()
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    languageStyle: pickEnum(
      src.languageStyle,
      ['infantil_ludico', 'jovial_dinamico', 'equilibrado', 'didatico_escolar'] as const,
      def.languageStyle
    ),
    gradeAdaptationMode: pickEnum(
      src.gradeAdaptationMode,
      ['estrito_turma', 'adaptativo_participantes', 'flexivel'] as const,
      def.gradeAdaptationMode
    ),
    questionFormat: pickEnum(
      src.questionFormat,
      ['situacoes_cotidiano', 'curiosidades_desafios', 'perguntas_diretas', 'misto'] as const,
      def.questionFormat
    ),
    optionsStyle: pickEnum(
      src.optionsStyle,
      ['curtas_equilibradas', 'ludicas_plausiveis', 'desafiadoras'] as const,
      def.optionsStyle
    ),
    concisenessLevel: pickEnum(
      src.concisenessLevel,
      ['ultra_curto', 'equilibrado', 'detalhado'] as const,
      def.concisenessLevel
    ),
    creativityLevel: pickEnum(
      src.creativityLevel,
      ['precisa', 'equilibrada', 'criativa'] as const,
      def.creativityLevel
    ),
    useEmojisInQuestions: pickEnum(
      src.useEmojisInQuestions,
      ['nenhum', 'moderado', 'animado'] as const,
      def.useEmojisInQuestions
    ),
    hintStyle: pickEnum(
      src.hintStyle,
      ['amigavel_pista', 'passo_a_passo', 'eliminacao'] as const,
      def.hintStyle
    ),
    explanationStyle: pickEnum(
      src.explanationStyle,
      ['divertida_curta', 'educativa_clara', 'curiosidade_extra'] as const,
      def.explanationStyle
    ),
    avoidAcademicFormalism:
      typeof src.avoidAcademicFormalism === 'boolean'
        ? src.avoidAcademicFormalism
        : def.avoidAcademicFormalism,
    avoidNegativeTraps:
      typeof src.avoidNegativeTraps === 'boolean'
        ? src.avoidNegativeTraps
        : def.avoidNegativeTraps,
    safetyAndEthicsFilter:
      typeof src.safetyAndEthicsFilter === 'boolean'
        ? src.safetyAndEthicsFilter
        : def.safetyAndEthicsFilter,
    adaptOnBankAudit:
      typeof src.adaptOnBankAudit === 'boolean'
        ? src.adaptOnBankAudit
        : def.adaptOnBankAudit,
    customInstructions: String(src.customInstructions ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 500),
  }
}

export interface ImpactoPlayConfig {
  xpAdjustPct: number
  coinsAdjustPct: number
  shopPriceAdjustPct: number
  modes: Record<PlayRewardSource, ModeRewardAdjustment>
  firstLoginCoins: number
  soloDailyLimit: number
  soloPostLimitXp: number
  soloPostLimitCoins: number
  classroomPodiumBonusesEnabled: boolean
  classroomPodium2ndPct: number
  classroomPodium3rdPct: number
  forfeitXp: number
  rewardCrateChancePct: number
  rewardCrateIncludeAvatarItems: boolean
  rewardCrateIncludeSnakeItems: boolean
  event: PlayBoostEventConfig
  rules: PlayGameplayRulesConfig
  push: PlayPushConfig
  aiBehavior: PlayAiBehaviorConfig
  updatedAt?: string
  updatedByName?: string
}

export interface PlayAdminAuditEntry {
  id: string
  createdAt: string
  adminId: string
  adminName: string
  action:
    | 'update_config'
    | 'reset_config'
    | 'adjust_player'
    | 'reset_player'
    | 'batch_turma_bonus'
    | 'recalculate_levels'
    | 'close_stale_rooms'
    | 'create_shop_item'
    | 'update_shop_item'
    | 'delete_shop_item'
    | 'bulk_shop_update'
    | 'restore_shop_defaults'
    | 'update_ai_key'
    | 'remove_ai_key'
  summary: string
  details?: Record<string, any>
}

export function createDefaultImpactoPlayConfig(): ImpactoPlayConfig {
  return {
    xpAdjustPct: 0,
    coinsAdjustPct: 0,
    shopPriceAdjustPct: 0,
    modes: {
      solo: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      duels: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      live: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      snake: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      geoguess: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      missions: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      achievements: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      streak: { xpAdjustPct: 0, coinsAdjustPct: 0 },
    },
    firstLoginCoins: PLAY_REWARDS.FIRST_LOGIN_COINS,
    soloDailyLimit: PLAY_REWARDS.SOLO_DAILY_LIMIT,
    soloPostLimitXp: PLAY_REWARDS.SOLO_POST_LIMIT_XP,
    soloPostLimitCoins: PLAY_REWARDS.SOLO_POST_LIMIT_COINS,
    classroomPodiumBonusesEnabled: true,
    classroomPodium2ndPct: 75,
    classroomPodium3rdPct: 55,
    forfeitXp: 10,
    rewardCrateChancePct: DEFAULT_CRATE_DROP_CHANCE_PCT,
    rewardCrateIncludeAvatarItems: true,
    rewardCrateIncludeSnakeItems: true,
    event: {
      enabled: false,
      name: 'Semana Turbo de Estudos',
      xpBonusPct: 100,
      coinsBonusPct: 50,
      startsAt: null,
      endsAt: null,
      appliesToModes: [...PLAY_REWARD_SOURCES],
    },
    rules: {
      soloEnabled: true,
      duelsEnabled: true,
      liveRoomsStudentCreateEnabled: true,
      liveRoomsJoinEnabled: true,
      snakeEnabled: true,
      snakeBotsEnabled: true,
      snakeAllowStudentCreateRoom: true,
      snakeAllowedModes: [...ALL_SNAKE_GAME_MODES],
      snakePowersEnabled: true,
      snakeAllowedPowers: [...ALL_SNAKE_POWER_IDS],
      snakePowerDurationMs: DEFAULT_SNAKE_POWER_DURATION_MS,
      snakePowerBannerDurationMs: DEFAULT_SNAKE_BANNER_DURATION_MS,
      snakeDefaultBotDifficulty: DEFAULT_SNAKE_BOT_DIFFICULTY,
      snakeDefaultBotCount: DEFAULT_SNAKE_BOT_COUNT,
      snakeDefaultDurationSec: 240,
      snakeDefaultStartingMass: 160,
      snakeMinesEnabledByDefault: true,
      snakeWeathersEnabled: true,
      snakeMovementSpeeds: createDefaultSnakeMovementSpeeds(),
      snakePowerEffects: createDefaultSnakePowerEffects(),
      snakeArenaElements: createDefaultSnakeArenaElements(),
      snakeSpecialEvents: createDefaultSnakeSpecialEvents(),
      snakeMusicEnabled: true,
      snakeMusicTrack: DEFAULT_SNAKE_MUSIC_TRACK_ID,
      snakeShopEnabled: true,
      snakeShopPriceAdjustPct: 0,
      geoguessEnabled: true,
      geoguessAllowStudentCreateRoom: true,
      geoguessAllowedModes: [...ALL_GEOGUESS_MODE_IDS],
      geoguessModesCatalogVersion: 3,
      geoguessPowersEnabled: true,
      geoguessAllowedPowers: [...ALL_GEOGUESS_POWER_IDS],
      geoguessPowersCatalogVersion: 3,
      geoguessPowerEffects: createDefaultGeoPowerEffects(),
      geoguessEventsEnabled: true,
      geoguessAllowedEvents: [...ALL_GEOGUESS_EVENT_IDS],
      geoguessEventsCatalogVersion: 2,
      geoguessEventEffects: createDefaultGeoEventEffects(),
      geoguessDefaultRounds: 5,
      geoguessDefaultDurationSec: 60,
      geoguessAllowedSegments: ['ef1', 'ef2', 'em'],
      geoguessMapProvider: 'openfreemap',
      geoguessInfiniteModeEnabled: true,
      geoguessStreetViewProvider: 'auto_free',
      geoguessImageQuality: 'balanced',
      geoguessMusicTrack: DEFAULT_GEO_MUSIC_TRACK_ID,
      geoguessGoogleMonthlyCap: 4500,
      geoguessShopEnabled: true,
      geoguessShopPriceAdjustPct: 0,
      geoguessAiDailyLimit: 40,
      geoguessHoursEnabled: false,
      geoguessHoursStart: '07:00',
      geoguessHoursEnd: '22:00',
      geoguessCareer: { ...DEFAULT_GEO_CAREER_CONFIG, customRankMinXp: {} },
      missionDifficultyAdjustPct: 0,
      avatarShopEnabled: true,
      rankingEnabled: true,
      showCoinsInRanking: true,
      guardianAccessEnabled: true,
      allowStudentPowers: true,
      allowedPowers: [...ALL_PLAY_POWER_IDS],
      maxPowersPerMatch: DEFAULT_POWERS_PER_MATCH,
      powerCosts: createDefaultPowerCosts(),
      powerEffects: createDefaultPowerEffects(),
      maxEquippedStickers: DEFAULT_EQUIPPED_STICKERS,
      passivePowersEnabled: true,
      maxActivePassivePowers: DEFAULT_PASSIVE_SLOTS,
      passivePowerPrices: createDefaultPassivePowerPrices(),
      passivePowerEffects: createDefaultPassivePowerEffects(),
      defaultQuestionCount: 8,
      defaultTimePerQuestion: 30,
      powerAnimationDurationMs: DEFAULT_POWER_ANIMATION_MS,
      passiveAnimationDurationMs: DEFAULT_PASSIVE_ANIMATION_MS,
      restrictDuelsToSameGrade: false,
    },
    push: {
      enabled: true,
      classroomRoomsEnabled: true,
      pvpRoomJoinEnabled: true,
      duelsEnabled: true,
      snakeDuelsEnabled: true,
      geoDuelsEnabled: true,
      missionsAndStreakEnabled: true,
      eventsAndBonusesEnabled: true,
      includeGuardians: true,
      quietHoursEnabled: true,
      quietHoursStart: '21:00',
      quietHoursEnd: '07:30',
    },
    aiBehavior: createDefaultAiBehaviorConfig(),
  }
}

export const DEFAULT_IMPACTO_PLAY_CONFIG: ImpactoPlayConfig = createDefaultImpactoPlayConfig()

export function isPlayAdminRole(input?: {
  perfil?: string | null
  cargo?: string | null
  isStaff?: boolean
} | null): boolean {
  if (!input) return false
  if (input.isStaff === false) return false
  const p = String(input.perfil || '').toLowerCase()
  const c = String(input.cargo || '').toLowerCase()
  const combined = `${p} ${c}`.trim()
  if (!combined) return false
  if (
    p === 'família' ||
    p === 'familia' ||
    p === 'responsável' ||
    p === 'responsavel' ||
    p === 'aluno' ||
    c === 'responsável' ||
    c === 'responsavel' ||
    c === 'aluno'
  ) {
    return false
  }
  return (
    combined.includes('admin') ||
    combined.includes('master') ||
    combined.includes('diret') ||
    combined.includes('coorden') ||
    combined.includes('gestor')
  )
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, Math.round(num)))
}

function normalizeIsoOrNull(val: unknown): string | null {
  if (!val || typeof val !== 'string') return null
  const clean = val.trim()
  if (!clean) return null
  const parsed = Date.parse(clean)
  if (Number.isNaN(parsed)) return null
  return new Date(parsed).toISOString()
}

function normalizeTimeHHMM(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback
  const m = val.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return fallback
  const h = Number(m[1])
  const min = Number(m[2])
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallback
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

export function normalizeImpactoPlayConfig(raw: any): ImpactoPlayConfig {
  const def = createDefaultImpactoPlayConfig()
  const src = raw && typeof raw === 'object' ? raw : {}
  const rawModes = src.modes && typeof src.modes === 'object' ? src.modes : {}

  const modes = { ...def.modes }
  for (const key of PLAY_REWARD_SOURCES) {
    const m = rawModes[key] && typeof rawModes[key] === 'object' ? rawModes[key] : {}
    modes[key] = {
      xpAdjustPct: clampInt(m.xpAdjustPct, MIN_REWARD_ADJUST_PCT, MAX_REWARD_ADJUST_PCT, 0),
      coinsAdjustPct: clampInt(m.coinsAdjustPct, MIN_REWARD_ADJUST_PCT, MAX_REWARD_ADJUST_PCT, 0),
    }
  }

  const rawEvent = src.event && typeof src.event === 'object' ? src.event : {}
  const appliesToModesRaw: PlayRewardSource[] = Array.isArray(rawEvent.appliesToModes)
    ? Array.from(
        new Set(
          rawEvent.appliesToModes
            .map((v: unknown) => String(v) as PlayRewardSource)
            .filter((v: PlayRewardSource) => PLAY_REWARD_SOURCES.includes(v))
        )
      )
    : [...PLAY_REWARD_SOURCES]

  const startsAt = normalizeIsoOrNull(rawEvent.startsAt)
  let endsAt = normalizeIsoOrNull(rawEvent.endsAt)
  if (startsAt && endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
    endsAt = startsAt
  }

  const rawRules = src.rules && typeof src.rules === 'object' ? src.rules : {}
  const allowedPowersRaw: PlayPowerType[] = Array.isArray(rawRules.allowedPowers)
    ? Array.from(
        new Set(
          rawRules.allowedPowers
            .map((p: unknown) => String(p) as PlayPowerType)
            .filter((p: PlayPowerType) => ALL_PLAY_POWER_IDS.includes(p) && Boolean(PLAY_POWERS[p]))
        )
      )
    : [...ALL_PLAY_POWER_IDS]

  const rawQCount = Number(rawRules.defaultQuestionCount)
  const defaultQuestionCount: 5 | 8 | 10 = rawQCount === 5 || rawQCount === 10 ? rawQCount : 8

  const rawTime = Number(rawRules.defaultTimePerQuestion)
  const defaultTimePerQuestion: 15 | 20 | 30 | 45 | 60 =
    rawTime === 15 || rawTime === 20 || rawTime === 45 || rawTime === 60 ? rawTime : 30

  const snakeAllowedModesRaw: SnakeGameMode[] = Array.isArray(rawRules.snakeAllowedModes)
    ? Array.from(
        new Set(
          rawRules.snakeAllowedModes
            .map((m: unknown) => String(m) as SnakeGameMode)
            .filter((m: SnakeGameMode) => ALL_SNAKE_GAME_MODES.includes(m))
        )
      )
    : [...ALL_SNAKE_GAME_MODES]

  const snakeAllowedPowersRaw: SnakePowerId[] = Array.isArray(rawRules.snakeAllowedPowers)
    ? Array.from(
        new Set(
          rawRules.snakeAllowedPowers
            .map((p: unknown) => String(p) as SnakePowerId)
            .filter((p: SnakePowerId) => ALL_SNAKE_POWER_IDS.includes(p))
        )
      )
    : [...ALL_SNAKE_POWER_IDS]

  const rawSnakeDur = Number(rawRules.snakeDefaultDurationSec)
  const snakeDefaultDurationSec: SnakeDefaultDurationSec = (
    SNAKE_DURATION_OPTIONS_SEC as readonly number[]
  ).includes(rawSnakeDur)
    ? (rawSnakeDur as SnakeDefaultDurationSec)
    : 240

  const rawSnakeMass = Number(rawRules.snakeDefaultStartingMass)
  const snakeDefaultStartingMass: 160 | 320 | 550 =
    rawSnakeMass === 320 || rawSnakeMass === 550 ? rawSnakeMass : 160

  const rawPowerCosts =
    rawRules.powerCosts && typeof rawRules.powerCosts === 'object'
      ? (rawRules.powerCosts as Record<string, unknown>)
      : {}
  const powerCosts = createDefaultPowerCosts()
  for (const pid of ALL_PLAY_POWER_IDS) {
    if (pid in rawPowerCosts) {
      powerCosts[pid] = clampInt(
        rawPowerCosts[pid],
        MIN_POWER_ENERGY_COST,
        MAX_POWER_ENERGY_COST,
        PLAY_POWERS[pid].cost
      )
    }
  }

  const rawPassivePrices =
    rawRules.passivePowerPrices && typeof rawRules.passivePowerPrices === 'object'
      ? (rawRules.passivePowerPrices as Record<string, unknown>)
      : {}
  const passivePowerPrices = createDefaultPassivePowerPrices()
  for (const pid of PASSIVE_POWER_IDS) {
    if (pid in rawPassivePrices) {
      passivePowerPrices[pid] = clampInt(
        rawPassivePrices[pid],
        MIN_PASSIVE_PRICE_COINS,
        MAX_PASSIVE_PRICE_COINS,
        PASSIVE_POWERS_CATALOG[pid].priceCoins
      )
    }
  }

  const snakePowerDurationMs = clampInt(
    rawRules.snakePowerDurationMs,
    MIN_SNAKE_POWER_DURATION_MS,
    MAX_SNAKE_POWER_DURATION_MS,
    def.rules.snakePowerDurationMs
  )
  const snakePowerEffects = normalizeSnakePowerEffects(
    rawRules.snakePowerEffects,
    snakePowerDurationMs
  )
  const snakeArenaElements = normalizeSnakeArenaElements(
    rawRules.snakeArenaElements,
    typeof rawRules.snakeWeathersEnabled === 'boolean' ? rawRules.snakeWeathersEnabled : undefined
  )
  const snakeWeathersEnabled =
    Array.isArray((rawRules.snakeArenaElements as any)?.enabledElements)
      ? snakeArenaElements.enabled && snakeArenaElements.enabledElements.includes('cosmic_weathers')
      : rawRules.snakeWeathersEnabled !== false
  const snakeSpecialEvents = normalizeSnakeSpecialEvents(rawRules.snakeSpecialEvents)
  const rawSnakeMusicTrackStr = String(rawRules.snakeMusicTrack ?? '').trim()
  const snakeMusicEnabled =
    typeof rawRules.snakeMusicEnabled === 'boolean'
      ? rawRules.snakeMusicEnabled
      : rawSnakeMusicTrackStr === 'silencio'
        ? false
        : true
  const snakeMusicTrack: SnakeMusicTrackId = normalizeSnakeMusicTrackId(
    rawRules.snakeMusicTrack
  )

  const rawModesCatalogVersion = Number(rawRules.geoguessModesCatalogVersion || 1)
  const geoAllowedModesParsed: GeoModeId[] = Array.isArray(rawRules.geoguessAllowedModes)
    ? Array.from(
        new Set(
          rawRules.geoguessAllowedModes
            .map((m: unknown) => String(m) as GeoModeId)
            .filter((m: GeoModeId) => ALL_GEOGUESS_MODE_IDS.includes(m))
        )
      )
    : [...ALL_GEOGUESS_MODE_IDS]
  const geoAllowedModesRaw: GeoModeId[] =
    rawModesCatalogVersion < 3 && geoAllowedModesParsed.length > 0
      ? Array.from(new Set([...geoAllowedModesParsed, ...NEW_GEOGUESS_CHALLENGE_MODE_IDS]))
      : geoAllowedModesParsed

  const rawPowersCatalogVersion = Number(rawRules.geoguessPowersCatalogVersion || 1)
  const geoAllowedPowersParsed: GeoPowerId[] = Array.isArray(rawRules.geoguessAllowedPowers)
    ? Array.from(
        new Set(
          rawRules.geoguessAllowedPowers
            .map((p: unknown) => String(p) as GeoPowerId)
            .filter((p: GeoPowerId) => ALL_GEOGUESS_POWER_IDS.includes(p))
        )
      )
    : [...ALL_GEOGUESS_POWER_IDS]
  let geoAllowedPowersRaw: GeoPowerId[] =
    rawPowersCatalogVersion < 2 && geoAllowedPowersParsed.length > 0
      ? Array.from(new Set([...geoAllowedPowersParsed, ...NEW_GEOGUESS_POWER_IDS]))
      : geoAllowedPowersParsed
  if (rawPowersCatalogVersion < 3 && geoAllowedPowersRaw.length > 0) {
    geoAllowedPowersRaw = Array.from(new Set([...geoAllowedPowersRaw, ...NEW_GEOGUESS_POWER_IDS_V3]))
  }

  const rawEventsCatalogVersion = Number(rawRules.geoguessEventsCatalogVersion || 1)
  const geoAllowedEventsParsed: GeoEventId[] = Array.isArray(rawRules.geoguessAllowedEvents)
    ? Array.from(
        new Set(
          rawRules.geoguessAllowedEvents
            .map((e: unknown) => String(e) as GeoEventId)
            .filter((e: GeoEventId) => ALL_GEOGUESS_EVENT_IDS.includes(e))
        )
      )
    : [...ALL_GEOGUESS_EVENT_IDS]
  const geoAllowedEventsRaw: GeoEventId[] =
    rawEventsCatalogVersion < 2 && geoAllowedEventsParsed.length > 0
      ? Array.from(new Set([...geoAllowedEventsParsed, ...NEW_GEOGUESS_EVENT_IDS]))
      : geoAllowedEventsParsed

  const geoAllowedSegmentsRaw: GeoSegment[] = Array.isArray(rawRules.geoguessAllowedSegments)
    ? Array.from(
        new Set(
          rawRules.geoguessAllowedSegments
            .map((s: unknown) => String(s) as GeoSegment)
            .filter((s: GeoSegment) => s === 'ef1' || s === 'ef2' || s === 'em')
        )
      )
    : ['ef1', 'ef2', 'em']

  const rawGeoRounds = Number(rawRules.geoguessDefaultRounds)
  const geoguessDefaultRounds: 3 | 5 | 6 | 8 | 10 =
    rawGeoRounds === 3 || rawGeoRounds === 6 || rawGeoRounds === 8 || rawGeoRounds === 10
      ? rawGeoRounds
      : 5

  const rawGeoDur = Number(rawRules.geoguessDefaultDurationSec)
  const geoguessDefaultDurationSec: 30 | 45 | 60 | 75 | 90 =
    rawGeoDur === 30 || rawGeoDur === 45 || rawGeoDur === 75 || rawGeoDur === 90
      ? rawGeoDur
      : 60

  const geoguessMapProvider: GeoMapProvider =
    rawRules.geoguessMapProvider === 'carto_voyager' || rawRules.geoguessMapProvider === 'osm_raster'
      ? rawRules.geoguessMapProvider
      : 'openfreemap'

  const geoguessStreetViewProvider: GeoStreetViewProvider =
    rawRules.geoguessStreetViewProvider === 'panoramax_only' ||
    rawRules.geoguessStreetViewProvider === 'mapillary_preferred' ||
    rawRules.geoguessStreetViewProvider === 'google_capped'
      ? rawRules.geoguessStreetViewProvider
      : 'auto_free'

  const geoguessImageQuality: GeoImageQuality =
    rawRules.geoguessImageQuality === 'eco' || rawRules.geoguessImageQuality === 'ultra'
      ? rawRules.geoguessImageQuality
      : 'balanced'

  const geoguessMusicTrack: GeoMusicTrackId = normalizeGeoMusicTrackId(
    rawRules.geoguessMusicTrack
  )

  const rawPush = src.push && typeof src.push === 'object' ? src.push : {}

  return {
    xpAdjustPct: clampInt(src.xpAdjustPct, MIN_REWARD_ADJUST_PCT, MAX_REWARD_ADJUST_PCT, def.xpAdjustPct),
    coinsAdjustPct: clampInt(src.coinsAdjustPct, MIN_REWARD_ADJUST_PCT, MAX_REWARD_ADJUST_PCT, def.coinsAdjustPct),
    shopPriceAdjustPct: clampInt(
      src.shopPriceAdjustPct,
      MIN_SHOP_ADJUST_PCT,
      MAX_SHOP_ADJUST_PCT,
      def.shopPriceAdjustPct
    ),
    modes,
    firstLoginCoins: clampInt(src.firstLoginCoins, 0, 5000, def.firstLoginCoins),
    soloDailyLimit: clampInt(src.soloDailyLimit, 0, 200, def.soloDailyLimit),
    soloPostLimitXp: clampInt(src.soloPostLimitXp, 0, 200, def.soloPostLimitXp),
    soloPostLimitCoins: clampInt(src.soloPostLimitCoins, 0, 100, def.soloPostLimitCoins),
    classroomPodiumBonusesEnabled:
      typeof src.classroomPodiumBonusesEnabled === 'boolean'
        ? src.classroomPodiumBonusesEnabled
        : def.classroomPodiumBonusesEnabled,
    classroomPodium2ndPct: clampInt(src.classroomPodium2ndPct, 0, 100, def.classroomPodium2ndPct),
    classroomPodium3rdPct: clampInt(src.classroomPodium3rdPct, 0, 100, def.classroomPodium3rdPct),
    forfeitXp: clampInt(src.forfeitXp, 0, 100, def.forfeitXp),
    rewardCrateChancePct: clampInt(
      src.rewardCrateChancePct,
      MIN_CRATE_DROP_CHANCE_PCT,
      MAX_CRATE_DROP_CHANCE_PCT,
      def.rewardCrateChancePct
    ),
    rewardCrateIncludeAvatarItems:
      typeof src.rewardCrateIncludeAvatarItems === 'boolean'
        ? src.rewardCrateIncludeAvatarItems
        : def.rewardCrateIncludeAvatarItems,
    rewardCrateIncludeSnakeItems:
      typeof src.rewardCrateIncludeSnakeItems === 'boolean'
        ? src.rewardCrateIncludeSnakeItems
        : def.rewardCrateIncludeSnakeItems,
    event: {
      enabled: Boolean(rawEvent.enabled),
      name: String(rawEvent.name ?? def.event.name).trim().slice(0, 60) || def.event.name,
      xpBonusPct: clampInt(rawEvent.xpBonusPct, MIN_REWARD_ADJUST_PCT, MAX_REWARD_ADJUST_PCT, def.event.xpBonusPct),
      coinsBonusPct: clampInt(
        rawEvent.coinsBonusPct,
        MIN_REWARD_ADJUST_PCT,
        MAX_REWARD_ADJUST_PCT,
        def.event.coinsBonusPct
      ),
      startsAt,
      endsAt,
      appliesToModes: appliesToModesRaw.length > 0 ? appliesToModesRaw : [...PLAY_REWARD_SOURCES],
    },
    rules: {
      soloEnabled: rawRules.soloEnabled !== false,
      duelsEnabled: rawRules.duelsEnabled !== false,
      liveRoomsStudentCreateEnabled: rawRules.liveRoomsStudentCreateEnabled !== false,
      liveRoomsJoinEnabled: rawRules.liveRoomsJoinEnabled !== false,
      snakeEnabled: rawRules.snakeEnabled !== false,
      snakeBotsEnabled: rawRules.snakeBotsEnabled !== false,
      snakeAllowStudentCreateRoom: rawRules.snakeAllowStudentCreateRoom !== false,
      snakeAllowedModes: snakeAllowedModesRaw,
      snakePowersEnabled: rawRules.snakePowersEnabled !== false,
      snakeAllowedPowers: snakeAllowedPowersRaw,
      snakePowerDurationMs,
      snakePowerBannerDurationMs: clampInt(
        rawRules.snakePowerBannerDurationMs,
        MIN_SNAKE_BANNER_DURATION_MS,
        MAX_SNAKE_BANNER_DURATION_MS,
        def.rules.snakePowerBannerDurationMs
      ),
      snakeDefaultBotDifficulty: normalizeSnakeBotDifficulty(rawRules.snakeDefaultBotDifficulty),
      snakeDefaultBotCount: clampInt(
        rawRules.snakeDefaultBotCount,
        MIN_SNAKE_BOT_COUNT,
        MAX_SNAKE_BOT_COUNT,
        def.rules.snakeDefaultBotCount
      ),
      snakeDefaultDurationSec,
      snakeDefaultStartingMass,
      snakeMinesEnabledByDefault: rawRules.snakeMinesEnabledByDefault !== false,
      snakeWeathersEnabled,
      snakeMovementSpeeds: normalizeSnakeMovementSpeeds(rawRules.snakeMovementSpeeds),
      snakePowerEffects,
      snakeArenaElements,
      snakeSpecialEvents,
      snakeMusicEnabled,
      snakeMusicTrack,
      snakeShopEnabled: rawRules.snakeShopEnabled !== false,
      snakeShopPriceAdjustPct: clampInt(
        rawRules.snakeShopPriceAdjustPct,
        MIN_SHOP_ADJUST_PCT,
        MAX_SHOP_ADJUST_PCT,
        def.rules.snakeShopPriceAdjustPct
      ),
      geoguessEnabled: rawRules.geoguessEnabled !== false,
      geoguessAllowStudentCreateRoom: rawRules.geoguessAllowStudentCreateRoom !== false,
      geoguessAllowedModes:
        geoAllowedModesRaw.length > 0 ? geoAllowedModesRaw : [...ALL_GEOGUESS_MODE_IDS],
      geoguessModesCatalogVersion: Math.max(3, rawModesCatalogVersion),
      geoguessPowersEnabled: rawRules.geoguessPowersEnabled !== false,
      geoguessAllowedPowers: geoAllowedPowersRaw,
      geoguessPowersCatalogVersion: Math.max(3, rawPowersCatalogVersion),
      geoguessPowerEffects: normalizeGeoPowerEffects(rawRules.geoguessPowerEffects),
      geoguessEventsEnabled: rawRules.geoguessEventsEnabled !== false,
      geoguessAllowedEvents: geoAllowedEventsRaw,
      geoguessEventsCatalogVersion: Math.max(2, rawEventsCatalogVersion),
      geoguessEventEffects: normalizeGeoEventEffects(rawRules.geoguessEventEffects),
      geoguessDefaultRounds,
      geoguessDefaultDurationSec,
      geoguessAllowedSegments:
        geoAllowedSegmentsRaw.length > 0 ? geoAllowedSegmentsRaw : ['ef1', 'ef2', 'em'],
      geoguessMapProvider,
      geoguessInfiniteModeEnabled: rawRules.geoguessInfiniteModeEnabled !== false,
      geoguessStreetViewProvider,
      geoguessImageQuality,
      geoguessMusicTrack,
      geoguessGoogleMonthlyCap: clampInt(
        rawRules.geoguessGoogleMonthlyCap,
        0,
        9500,
        def.rules.geoguessGoogleMonthlyCap
      ),
      geoguessShopEnabled: rawRules.geoguessShopEnabled !== false,
      geoguessShopPriceAdjustPct: clampInt(
        rawRules.geoguessShopPriceAdjustPct,
        MIN_SHOP_ADJUST_PCT,
        MAX_SHOP_ADJUST_PCT,
        def.rules.geoguessShopPriceAdjustPct
      ),
      geoguessAiDailyLimit: clampInt(rawRules.geoguessAiDailyLimit, 0, 500, def.rules.geoguessAiDailyLimit),
      geoguessHoursEnabled: Boolean(rawRules.geoguessHoursEnabled),
      geoguessHoursStart: normalizeTimeHHMM(rawRules.geoguessHoursStart, def.rules.geoguessHoursStart),
      geoguessHoursEnd: normalizeTimeHHMM(rawRules.geoguessHoursEnd, def.rules.geoguessHoursEnd),
      geoguessCareer: normalizeGeoCareerConfig(rawRules.geoguessCareer),
      missionDifficultyAdjustPct: clampInt(
        rawRules.missionDifficultyAdjustPct,
        MIN_MISSION_DIFFICULTY_ADJUST_PCT,
        MAX_MISSION_DIFFICULTY_ADJUST_PCT,
        def.rules.missionDifficultyAdjustPct
      ),
      avatarShopEnabled: rawRules.avatarShopEnabled !== false,
      rankingEnabled: rawRules.rankingEnabled !== false,
      showCoinsInRanking: rawRules.showCoinsInRanking !== false,
      guardianAccessEnabled: rawRules.guardianAccessEnabled !== false,
      allowStudentPowers: rawRules.allowStudentPowers !== false,
      allowedPowers: allowedPowersRaw,
      maxPowersPerMatch: clampInt(
        rawRules.maxPowersPerMatch,
        MIN_POWERS_PER_MATCH,
        MAX_POWERS_PER_MATCH_LIMIT,
        def.rules.maxPowersPerMatch
      ),
      powerCosts,
      powerEffects: normalizePowerEffects(rawRules.powerEffects),
      maxEquippedStickers: clampInt(
        rawRules.maxEquippedStickers,
        MIN_EQUIPPED_STICKERS,
        MAX_EQUIPPED_STICKERS,
        def.rules.maxEquippedStickers
      ),
      passivePowersEnabled: rawRules.passivePowersEnabled !== false,
      maxActivePassivePowers: clampInt(
        rawRules.maxActivePassivePowers,
        MIN_PASSIVE_SLOTS,
        MAX_PASSIVE_SLOTS,
        def.rules.maxActivePassivePowers
      ),
      passivePowerPrices,
      passivePowerEffects: normalizePassivePowerEffects(rawRules.passivePowerEffects),
      defaultQuestionCount,
      defaultTimePerQuestion,
      powerAnimationDurationMs: clampInt(
        rawRules.powerAnimationDurationMs,
        MIN_POWER_ANIMATION_MS,
        MAX_POWER_ANIMATION_MS,
        def.rules.powerAnimationDurationMs
      ),
      passiveAnimationDurationMs: clampInt(
        rawRules.passiveAnimationDurationMs,
        MIN_PASSIVE_ANIMATION_MS,
        MAX_PASSIVE_ANIMATION_MS,
        def.rules.passiveAnimationDurationMs
      ),
      restrictDuelsToSameGrade: Boolean(rawRules.restrictDuelsToSameGrade),
    },
    push: {
      enabled: rawPush.enabled !== false,
      classroomRoomsEnabled: rawPush.classroomRoomsEnabled !== false,
      pvpRoomJoinEnabled: rawPush.pvpRoomJoinEnabled !== false,
      duelsEnabled: rawPush.duelsEnabled !== false,
      snakeDuelsEnabled: rawPush.snakeDuelsEnabled !== false,
      geoDuelsEnabled: rawPush.geoDuelsEnabled !== false,
      missionsAndStreakEnabled: rawPush.missionsAndStreakEnabled !== false,
      eventsAndBonusesEnabled: rawPush.eventsAndBonusesEnabled !== false,
      includeGuardians: rawPush.includeGuardians !== false,
      quietHoursEnabled: rawPush.quietHoursEnabled !== false,
      quietHoursStart: normalizeTimeHHMM(rawPush.quietHoursStart, def.push.quietHoursStart),
      quietHoursEnd: normalizeTimeHHMM(rawPush.quietHoursEnd, def.push.quietHoursEnd),
    },
    aiBehavior: normalizeAiBehaviorConfig(src.aiBehavior),
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
    updatedByName: typeof src.updatedByName === 'string' ? src.updatedByName : undefined,
  }
}

export interface EventStatusInfo {
  active: boolean
  status: 'inactive' | 'scheduled' | 'active' | 'expired'
  remainingMs: number | null
}

export function getBoostEventStatus(config: ImpactoPlayConfig, nowMs = Date.now()): EventStatusInfo {
  const ev = config.event
  if (!ev.enabled) {
    return { active: false, status: 'inactive', remainingMs: null }
  }
  const startMs = ev.startsAt ? Date.parse(ev.startsAt) : null
  const endMs = ev.endsAt ? Date.parse(ev.endsAt) : null

  if (startMs !== null && !Number.isNaN(startMs) && nowMs < startMs) {
    return { active: false, status: 'scheduled', remainingMs: null }
  }
  if (endMs !== null && !Number.isNaN(endMs) && nowMs > endMs) {
    return { active: false, status: 'expired', remainingMs: 0 }
  }
  return {
    active: true,
    status: 'active',
    remainingMs: endMs !== null && !Number.isNaN(endMs) ? Math.max(0, endMs - nowMs) : null,
  }
}

export interface EffectiveSourceMultiplier {
  xpMultiplier: number
  coinsMultiplier: number
  xpNetPct: number
  coinsNetPct: number
  eventApplied: boolean
}

export function getEffectiveRewardMultipliers(
  config: ImpactoPlayConfig,
  source: PlayRewardSource,
  nowMs = Date.now()
): EffectiveSourceMultiplier {
  const modeAdj = config.modes[source] || { xpAdjustPct: 0, coinsAdjustPct: 0 }
  const evStatus = getBoostEventStatus(config, nowMs)
  const eventApplied = evStatus.active && config.event.appliesToModes.includes(source)

  const globalXpFactor = Math.max(0, (100 + config.xpAdjustPct) / 100)
  const modeXpFactor = Math.max(0, (100 + modeAdj.xpAdjustPct) / 100)
  const eventXpFactor = eventApplied ? Math.max(0, (100 + config.event.xpBonusPct) / 100) : 1

  const globalCoinsFactor = Math.max(0, (100 + config.coinsAdjustPct) / 100)
  const modeCoinsFactor = Math.max(0, (100 + modeAdj.coinsAdjustPct) / 100)
  const eventCoinsFactor = eventApplied ? Math.max(0, (100 + config.event.coinsBonusPct) / 100) : 1

  const xpMultiplier = Number((globalXpFactor * modeXpFactor * eventXpFactor).toFixed(4))
  const coinsMultiplier = Number((globalCoinsFactor * modeCoinsFactor * eventCoinsFactor).toFixed(4))

  return {
    xpMultiplier,
    coinsMultiplier,
    xpNetPct: Math.round((xpMultiplier - 1) * 100),
    coinsNetPct: Math.round((coinsMultiplier - 1) * 100),
    eventApplied,
  }
}

export function getCrateRewardMultipliers(
  config: ImpactoPlayConfig,
  crateSource: 'solo' | 'duel' | 'arena' | 'pirate' | 'snake' | 'geoguess',
  nowMs = Date.now()
): EffectiveSourceMultiplier {
  if (crateSource === 'solo') return getEffectiveRewardMultipliers(config, 'solo', nowMs)
  if (crateSource === 'duel') return getEffectiveRewardMultipliers(config, 'duels', nowMs)
  if (crateSource === 'arena') return getEffectiveRewardMultipliers(config, 'live', nowMs)
  if (crateSource === 'snake') return getEffectiveRewardMultipliers(config, 'snake', nowMs)
  if (crateSource === 'geoguess') return getEffectiveRewardMultipliers(config, 'geoguess', nowMs)

  // Baú Pirata pode surgir em qualquer modo: aplica ajuste global + evento ativo (se houver)
  const evStatus = getBoostEventStatus(config, nowMs)
  const eventApplied = evStatus.active
  const globalXpFactor = Math.max(0, (100 + config.xpAdjustPct) / 100)
  const eventXpFactor = eventApplied ? Math.max(0, (100 + config.event.xpBonusPct) / 100) : 1
  const globalCoinsFactor = Math.max(0, (100 + config.coinsAdjustPct) / 100)
  const eventCoinsFactor = eventApplied ? Math.max(0, (100 + config.event.coinsBonusPct) / 100) : 1

  const xpMultiplier = Number((globalXpFactor * eventXpFactor).toFixed(4))
  const coinsMultiplier = Number((globalCoinsFactor * eventCoinsFactor).toFixed(4))

  return {
    xpMultiplier,
    coinsMultiplier,
    xpNetPct: Math.round((xpMultiplier - 1) * 100),
    coinsNetPct: Math.round((coinsMultiplier - 1) * 100),
    eventApplied,
  }
}

export function applyRewardMultiplier(baseAmount: number, multiplier: number): number {
  const base = Math.max(0, Number(baseAmount || 0))
  const mult = Math.max(0, Number(multiplier || 0))
  if (base <= 0 || mult <= 0) return 0
  return Math.max(1, Math.round(base * mult))
}

export function applyShopPriceMultiplier(basePrice: number, shopPriceAdjustPct: number): number {
  const base = Math.max(0, Number(basePrice || 0))
  if (base <= 0) return 0
  const factor = Math.max(0.05, (100 + shopPriceAdjustPct) / 100)
  return Math.max(1, Math.round(base * factor))
}

export function formatAdjustmentLabel(adjustPct: number): string {
  if (adjustPct === 0) return '0% (Padrão • 1,00×)'
  const mult = Math.max(0, (100 + adjustPct) / 100).toFixed(2).replace('.', ',')
  return adjustPct > 0 ? `+${adjustPct}% (${mult}×)` : `${adjustPct}% (${mult}×)`
}

export function calcScaledDuelRewards(
  difficulty: string,
  questionCount: number,
  config: ImpactoPlayConfig,
  source: 'duels' | 'live' = 'duels',
  nowMs = Date.now()
) {
  const base = calcDuelRewards(difficulty, questionCount)
  const mult = getEffectiveRewardMultipliers(config, source, nowMs)
  return {
    winXP: applyRewardMultiplier(base.winXP, mult.xpMultiplier),
    loseXP: applyRewardMultiplier(base.loseXP, mult.xpMultiplier),
    drawXP: applyRewardMultiplier(base.drawXP, mult.xpMultiplier),
    winCoins: applyRewardMultiplier(base.winCoins, mult.coinsMultiplier),
    loseCoins: applyRewardMultiplier(base.loseCoins, mult.coinsMultiplier),
    drawCoins: applyRewardMultiplier(base.drawCoins, mult.coinsMultiplier),
    xpPerCorrect: applyRewardMultiplier(base.xpPerCorrect, mult.xpMultiplier),
    coinsPerCorrect: applyRewardMultiplier(base.coinsPerCorrect, mult.coinsMultiplier),
  }
}

export function calcScaledSoloRewards(
  params: {
    correctCount: number
    totalQuestions: number
    withinDailyCap: boolean
  },
  config: ImpactoPlayConfig,
  nowMs = Date.now()
) {
  const mult = getEffectiveRewardMultipliers(config, 'solo', nowMs)
  const isPerfect = params.correctCount > 0 && params.correctCount === params.totalQuestions
  if (!params.withinDailyCap) {
    return {
      xpEarned: applyRewardMultiplier(config.soloPostLimitXp, mult.xpMultiplier),
      coinsEarned: applyRewardMultiplier(config.soloPostLimitCoins, mult.coinsMultiplier),
    }
  }
  const baseXp =
    PLAY_REWARDS.SOLO_COMPLETE_XP +
    params.correctCount * PLAY_REWARDS.SOLO_XP_PER_CORRECT +
    (isPerfect ? PLAY_REWARDS.SOLO_PERFECT_BONUS_XP : 0)
  const baseCoins =
    PLAY_REWARDS.SOLO_COMPLETE_COINS +
    params.correctCount * PLAY_REWARDS.SOLO_COINS_PER_CORRECT +
    (isPerfect ? PLAY_REWARDS.SOLO_PERFECT_BONUS_COINS : 0)

  return {
    xpEarned: applyRewardMultiplier(baseXp, mult.xpMultiplier),
    coinsEarned: applyRewardMultiplier(baseCoins, mult.coinsMultiplier),
  }
}

export function buildAdjustedRewardsPreview(config: ImpactoPlayConfig, nowMs = Date.now()) {
  const defaultCfg = createDefaultImpactoPlayConfig()

  const soloMult = getEffectiveRewardMultipliers(config, 'solo', nowMs)
  const duelMult = getEffectiveRewardMultipliers(config, 'duels', nowMs)
  const liveMult = getEffectiveRewardMultipliers(config, 'live', nowMs)
  const snakeMult = getEffectiveRewardMultipliers(config, 'snake', nowMs)
  const geoguessMult = getEffectiveRewardMultipliers(config, 'geoguess', nowMs)
  const missionMult = getEffectiveRewardMultipliers(config, 'missions', nowMs)
  const achMult = getEffectiveRewardMultipliers(config, 'achievements', nowMs)
  const streakMult = getEffectiveRewardMultipliers(config, 'streak', nowMs)

  // Amostra realista do IMPACTO - Snake (partida de 2 min, 900 massa, 3 abates, 2 gemas, 1 mega núcleo)
  const snakeBaseWinXp = 148
  const snakeBaseWinCoins = 42
  const snakeBasePartXp = 76
  const snakeBasePartCoins = 22

  const soloBase6of8 = calcScaledSoloRewards({ correctCount: 6, totalQuestions: 8, withinDailyCap: true }, defaultCfg)
  const soloNew6of8 = calcScaledSoloRewards({ correctCount: 6, totalQuestions: 8, withinDailyCap: true }, config, nowMs)

  const soloBasePerfect = calcScaledSoloRewards({ correctCount: 8, totalQuestions: 8, withinDailyCap: true }, defaultCfg)
  const soloNewPerfect = calcScaledSoloRewards({ correctCount: 8, totalQuestions: 8, withinDailyCap: true }, config, nowMs)

  const duelBase = calcDuelRewards('medium', 8)
  const duelNew = calcScaledDuelRewards('medium', 8, config, 'duels', nowMs)

  const liveNew = calcScaledDuelRewards('medium', 8, config, 'live', nowMs)
  const live2ndXp = config.classroomPodiumBonusesEnabled
    ? Math.max(liveNew.loseXP, Math.round((liveNew.winXP * config.classroomPodium2ndPct) / 100))
    : liveNew.loseXP
  const live2ndCoins = config.classroomPodiumBonusesEnabled
    ? Math.max(liveNew.loseCoins, Math.round((liveNew.winCoins * config.classroomPodium2ndPct) / 100))
    : liveNew.loseCoins

  const streak7Base = getStreakBonus(7) || { xp: 150, coins: 75 }

  return {
    multipliers: {
      solo: soloMult,
      duels: duelMult,
      live: liveMult,
      snake: snakeMult,
      geoguess: geoguessMult,
      missions: missionMult,
      achievements: achMult,
      streak: streakMult,
    },
    solo: {
      completeXp: applyRewardMultiplier(PLAY_REWARDS.SOLO_COMPLETE_XP, soloMult.xpMultiplier),
      perCorrectXp: applyRewardMultiplier(PLAY_REWARDS.SOLO_XP_PER_CORRECT, soloMult.xpMultiplier),
      perfectBonusXp: applyRewardMultiplier(PLAY_REWARDS.SOLO_PERFECT_BONUS_XP, soloMult.xpMultiplier),
      completeCoins: applyRewardMultiplier(PLAY_REWARDS.SOLO_COMPLETE_COINS, soloMult.coinsMultiplier),
      perCorrectCoins: applyRewardMultiplier(PLAY_REWARDS.SOLO_COINS_PER_CORRECT, soloMult.coinsMultiplier),
      perfectBonusCoins: applyRewardMultiplier(PLAY_REWARDS.SOLO_PERFECT_BONUS_COINS, soloMult.coinsMultiplier),
      dailyLimit: config.soloDailyLimit,
      sample6of8: { base: soloBase6of8, current: soloNew6of8 },
      samplePerfect8: { base: soloBasePerfect, current: soloNewPerfect },
    },
    duels: {
      base: {
        winXpTotal: duelBase.winXP + 6 * duelBase.xpPerCorrect,
        winCoinsTotal: duelBase.winCoins + 6 * duelBase.coinsPerCorrect,
        winXP: duelBase.winXP,
        drawXP: duelBase.drawXP,
        loseXP: duelBase.loseXP,
        xpPerCorrect: duelBase.xpPerCorrect,
      },
      current: {
        winXpTotal: duelNew.winXP + 6 * duelNew.xpPerCorrect,
        winCoinsTotal: duelNew.winCoins + 6 * duelNew.coinsPerCorrect,
        winXP: duelNew.winXP,
        drawXP: duelNew.drawXP,
        loseXP: duelNew.loseXP,
        xpPerCorrect: duelNew.xpPerCorrect,
      },
    },
    live: {
      firstXp: liveNew.winXP + 6 * liveNew.xpPerCorrect,
      firstCoins: liveNew.winCoins + 6 * liveNew.coinsPerCorrect,
      secondXp: live2ndXp + 5 * liveNew.xpPerCorrect,
      secondCoins: live2ndCoins + 5 * liveNew.coinsPerCorrect,
    },
    missions: {
      baseSampleXp: 55,
      baseSampleCoins: 18,
      currentSampleXp: applyRewardMultiplier(55, missionMult.xpMultiplier),
      currentSampleCoins: applyRewardMultiplier(18, missionMult.coinsMultiplier),
    },
    achievements: {
      baseSampleXp: 75,
      baseSampleCoins: 30,
      currentSampleXp: applyRewardMultiplier(75, achMult.xpMultiplier),
      currentSampleCoins: applyRewardMultiplier(30, achMult.coinsMultiplier),
    },
    streak: {
      minXp: applyRewardMultiplier(15, streakMult.xpMultiplier),
      maxXp: applyRewardMultiplier(360, streakMult.xpMultiplier),
      sample7dBase: { xp: streak7Base.xp, coins: streak7Base.coins },
      sample7dCurrent: {
        xp: applyRewardMultiplier(streak7Base.xp, streakMult.xpMultiplier),
        coins: applyRewardMultiplier(streak7Base.coins, streakMult.coinsMultiplier),
      },
    },
    shop: {
      baseSamplePrice: 200,
      currentSamplePrice: applyShopPriceMultiplier(200, config.shopPriceAdjustPct),
    },
    snake: {
      baseWinXp: snakeBaseWinXp,
      winXp: applyRewardMultiplier(snakeBaseWinXp, snakeMult.xpMultiplier),
      baseWinCoins: snakeBaseWinCoins,
      winCoins: applyRewardMultiplier(snakeBaseWinCoins, snakeMult.coinsMultiplier),
      baseParticipationXp: snakeBasePartXp,
      participationXp: applyRewardMultiplier(snakeBasePartXp, snakeMult.xpMultiplier),
      baseParticipationCoins: snakeBasePartCoins,
      participationCoins: applyRewardMultiplier(snakeBasePartCoins, snakeMult.coinsMultiplier),
    },
    snakeShop: {
      baseSamplePrice: 200,
      currentSamplePrice: applyShopPriceMultiplier(200, config.rules.snakeShopPriceAdjustPct),
    },
  }
}

export function buildPublicPlayConfigSummary(
  config: ImpactoPlayConfig,
  isAdmin: boolean,
  nowMs = Date.now()
) {
  const evStatus = getBoostEventStatus(config, nowMs)
  const preview = buildAdjustedRewardsPreview(config, nowMs)
  return {
    isAdmin,
    xpAdjustPct: config.xpAdjustPct,
    coinsAdjustPct: config.coinsAdjustPct,
    shopPriceAdjustPct: config.shopPriceAdjustPct,
    firstLoginCoins: config.firstLoginCoins,
    soloDailyLimit: config.soloDailyLimit,
    rewardCrateChancePct: config.rewardCrateChancePct,
    rewardCrateIncludeAvatarItems: config.rewardCrateIncludeAvatarItems,
    rewardCrateIncludeSnakeItems: config.rewardCrateIncludeSnakeItems,
    event: {
      ...config.event,
      active: evStatus.active,
      status: evStatus.status,
      remainingMs: evStatus.remainingMs,
    },
    rules: config.rules,
    multipliers: preview.multipliers,
    rewardsInfo: {
      soloCompleteXp: preview.solo.completeXp,
      soloPerCorrectXp: preview.solo.perCorrectXp,
      soloPerfectBonusXp: preview.solo.perfectBonusXp,
      soloDailyLimit: config.soloDailyLimit,
      duelWinBaseXp: preview.duels.current.winXP,
      duelPerCorrectXp: preview.duels.current.xpPerCorrect,
      duelDrawBaseXp: preview.duels.current.drawXP,
      duelLoseBaseXp: preview.duels.current.loseXP,
      streakMinXp: preview.streak.minXp,
      streakMaxXp: preview.streak.maxXp,
      snakeWinSampleXp: preview.snake.winXp,
      snakeWinSampleCoins: preview.snake.winCoins,
    },
  }
}

export function applyRulesToPowerSelection(
  input: { powersEnabled?: unknown; allowedPowers?: unknown },
  config: ImpactoPlayConfig,
  isStaff: boolean
): { powersEnabled?: unknown; allowedPowers?: unknown } {
  if (!isStaff && !config.rules.allowStudentPowers) {
    return { powersEnabled: false, allowedPowers: [] }
  }
  const globalSet = new Set(config.rules.allowedPowers)
  if (globalSet.size === 0) {
    return { powersEnabled: false, allowedPowers: [] }
  }
  if (Array.isArray(input.allowedPowers)) {
    const filtered = input.allowedPowers.filter(p => globalSet.has(String(p) as PlayPowerType))
    return {
      powersEnabled: input.powersEnabled !== false && filtered.length > 0,
      allowedPowers: filtered,
    }
  }
  return {
    powersEnabled: input.powersEnabled,
    allowedPowers: config.rules.allowedPowers,
  }
}

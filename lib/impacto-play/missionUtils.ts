import { getBrasiliaDateParts, getPeriodKey } from './rewards'

export type MissionType = 'daily' | 'weekly' | 'epic'
export type MissionGameId = 'global' | 'quiz' | 'snake' | 'geoguess'
export type MissionDifficulty = 'easy' | 'medium' | 'hard' | 'epic'

export interface MissionLike {
  id: string
  type: MissionType | string
  game_id?: MissionGameId | string | null
  difficulty_tier?: MissionDifficulty | string | null
  title?: string
  description?: string
  criteria?: string
  target_count?: number | null
  current_count?: number | null
  completed_at?: string | null
  claimed_at?: string | null
  reward_xp?: number | null
  reward_coins?: number | null
}

export interface MissionProgressState {
  target: number
  rawCurrent: number
  current: number
  pct: number
  completed: boolean
  claimed: boolean
  claimable: boolean
}

export function getMissionProgressState(m: Pick<MissionLike, 'current_count' | 'target_count' | 'completed_at' | 'claimed_at'>): MissionProgressState {
  const target = Math.max(1, Number(m?.target_count || 1))
  const rawCurrent = Math.max(0, Number(m?.current_count || 0))
  const claimed = Boolean(m?.claimed_at)
  const current = claimed ? target : Math.min(rawCurrent, target)
  const completed = claimed || rawCurrent >= target
  const claimable = completed && !claimed
  const pct = Math.min(100, Math.round((current / target) * 100))

  return {
    target,
    rawCurrent,
    current,
    pct,
    completed,
    claimed,
    claimable,
  }
}

export const MISSION_TYPE_META: Record<
  MissionType,
  { label: string; emoji: string; badgeClass: string; iconBgClass: string }
> = {
  daily: {
    label: 'Diária',
    emoji: '⚡',
    badgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
    iconBgClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300',
  },
  weekly: {
    label: 'Semanal',
    emoji: '🔥',
    badgeClass: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
    iconBgClass: 'bg-violet-500/15 border-violet-400/35 text-violet-300',
  },
  epic: {
    label: 'Épica',
    emoji: '👑',
    badgeClass: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
    iconBgClass: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
  },
}

export const MISSION_GAME_META: Record<
  MissionGameId,
  { label: string; shortLabel: string; emoji: string; badgeClass: string }
> = {
  snake: {
    label: 'IMPACTO - Snake',
    shortLabel: 'Snake',
    emoji: '🐍',
    badgeClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
  },
  geoguess: {
    label: 'Impacto - Geo',
    shortLabel: 'Geo',
    emoji: '🌍',
    badgeClass: 'bg-sky-500/15 border-sky-400/35 text-sky-200',
  },
  quiz: {
    label: 'Impacto - Quiz',
    shortLabel: 'Quiz',
    emoji: '⚡',
    badgeClass: 'bg-indigo-500/18 border-indigo-400/35 text-indigo-200',
  },
  global: {
    label: 'Multi-Jogos',
    shortLabel: 'Multi',
    emoji: '🌟',
    badgeClass: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
  },
}

export const MISSION_DIFFICULTY_META: Record<
  MissionDifficulty,
  { label: string; badgeClass: string }
> = {
  easy: {
    label: 'Fácil',
    badgeClass: 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200',
  },
  medium: {
    label: 'Média',
    badgeClass: 'bg-sky-500/14 border-sky-400/30 text-sky-200',
  },
  hard: {
    label: 'Difícil',
    badgeClass: 'bg-rose-500/15 border-rose-400/35 text-rose-200',
  },
  epic: {
    label: 'Épica',
    badgeClass: 'bg-amber-500/15 border-amber-400/35 text-amber-200',
  },
}

export function getMissionDifficultyMeta(tier?: string | null, type?: string | null) {
  if (tier === 'easy' || tier === 'medium' || tier === 'hard' || tier === 'epic') {
    return MISSION_DIFFICULTY_META[tier]
  }
  if (type === 'epic') return MISSION_DIFFICULTY_META.epic
  if (type === 'weekly') return MISSION_DIFFICULTY_META.medium
  return MISSION_DIFFICULTY_META.easy
}

export function getMissionTypeMeta(type?: string | null) {
  if (type === 'weekly') return MISSION_TYPE_META.weekly
  if (type === 'epic') return MISSION_TYPE_META.epic
  return MISSION_TYPE_META.daily
}

export function getMissionGameMeta(gameId?: string | null) {
  if (gameId === 'snake') return MISSION_GAME_META.snake
  if (gameId === 'geoguess') return MISSION_GAME_META.geoguess
  if (gameId === 'global') return MISSION_GAME_META.global
  return MISSION_GAME_META.quiz
}

function getBrasiliaHourMinute(dateInput: Date | number = Date.now()): { hour: number; minute: number } {
  const d = typeof dateInput === 'number' ? new Date(dateInput) : dateInput
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d)
  const hour = Number(parts.find(p => p.type === 'hour')?.value || 0) % 24
  const minute = Number(parts.find(p => p.type === 'minute')?.value || 0)
  return { hour, minute }
}

/**
 * Computes human-readable time remaining until the mission cycle resets in America/Sao_Paulo,
 * aligned directly with `getPeriodKey('daily' | 'weekly')`.
 */
export function getMissionCycleInfo(type: string, nowMs = Date.now()): {
  label: string
  shortLabel: string
} {
  if (type === 'epic') {
    return {
      label: 'Meta permanente da conta',
      shortLabel: 'Permanente',
    }
  }

  const { hour, minute } = getBrasiliaHourMinute(nowMs)
  const minsRemainingToday = Math.max(1, 24 * 60 - (hour * 60 + minute))
  const hoursLeftToday = Math.floor(minsRemainingToday / 60)
  const minsLeftToday = minsRemainingToday % 60

  if (type === 'daily') {
    const shortLabel = hoursLeftToday > 0 ? `${hoursLeftToday}h ${minsLeftToday}m` : `${minsLeftToday}m`
    return {
      label: `Renova em ${shortLabel}`,
      shortLabel: `↻ ${shortLabel}`,
    }
  }

  // Weekly: find the next day in America/Sao_Paulo where getPeriodKey('weekly') changes
  const curWeekKey = getPeriodKey('weekly', new Date(nowMs))
  const parts = getBrasiliaDateParts(new Date(nowMs))
  const todayUtcMid = Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0)
  let daysUntilReset = 1
  while (daysUntilReset <= 7) {
    const nextDate = new Date(todayUtcMid + daysUntilReset * 86_400_000)
    if (getPeriodKey('weekly', nextDate) !== curWeekKey) break
    daysUntilReset++
  }
  const fullDays = Math.max(0, daysUntilReset - 1)
  const shortLabel =
    fullDays > 0 ? `${fullDays}d ${hoursLeftToday}h` : `${hoursLeftToday}h ${minsLeftToday}m`
  return {
    label: `Renova em ${shortLabel}`,
    shortLabel: `↻ ${shortLabel}`,
  }
}

export function getMissionActionTarget(
  mission: Pick<MissionLike, 'criteria' | 'game_id'>
): { path: string; label: string } {
  const criteria = String(mission.criteria || '')
  const gameId = String(mission.game_id || 'quiz')

  if (criteria === 'avatar_customized') {
    return { path: '/impacto-play/avatar', label: 'Abrir Estúdio' }
  }
  if (gameId === 'snake' || criteria.startsWith('snake_')) {
    return { path: '/impacto-play/snake', label: 'Jogar Snake' }
  }
  if (gameId === 'geoguess' || criteria.startsWith('geoguess_')) {
    if (
      criteria === 'geoguess_countries_discovered' ||
      criteria === 'geoguess_continents_completed' ||
      criteria === 'geoguess_monuments_discovered' ||
      criteria === 'geoguess_medals_gold_plus' ||
      criteria === 'geoguess_medals_silver_plus' ||
      criteria === 'geoguess_medals_platinum' ||
      criteria === 'geoguess_rank_level'
    ) {
      return { path: '/impacto-play/geo?tab=passaporte', label: 'Ver Passaporte Geo' }
    }
    return { path: '/impacto-play/geo', label: 'Explorar Impacto - Geo' }
  }
  if (
    gameId === 'global' ||
    criteria.startsWith('quiz_and_snake') ||
    criteria.startsWith('triad_') ||
    criteria === 'active_days_week'
  ) {
    return { path: '/impacto-play', label: 'Hub dos Jogos' }
  }
  if (criteria === 'duel_solo_completed') {
    return { path: '/impacto-play/solo', label: 'Treino Solo' }
  }
  if (
    criteria === 'duel_challenge_completed' ||
    criteria === 'duel_pvp_completed' ||
    criteria === 'quiz_win' ||
    criteria === 'quiz_hard_win'
  ) {
    return { path: '/impacto-play/duelos', label: 'Duelos & Arena' }
  }
  if (criteria === 'duel_realtime_completed') {
    return { path: '/impacto-play/arena', label: 'Salas Ao Vivo' }
  }
  return { path: '/impacto-play/quiz', label: 'Jogar Quiz' }
}

const TYPE_SORT_WEIGHT: Record<string, number> = {
  daily: 0,
  weekly: 1,
  epic: 2,
}

export function groupAndSortMissions<T extends MissionLike>(missions: T[]): {
  claimable: T[]
  inProgress: T[]
  claimed: T[]
} {
  const claimable: T[] = []
  const inProgress: T[] = []
  const claimed: T[] = []

  for (const m of missions) {
    const state = getMissionProgressState(m)
    if (state.claimed) {
      claimed.push(m)
    } else if (state.claimable) {
      claimable.push(m)
    } else {
      inProgress.push(m)
    }
  }

  inProgress.sort((a, b) => {
    const sa = getMissionProgressState(a)
    const sb = getMissionProgressState(b)
    if (sb.pct !== sa.pct) return sb.pct - sa.pct
    const wa = TYPE_SORT_WEIGHT[String(a.type)] ?? 9
    const wb = TYPE_SORT_WEIGHT[String(b.type)] ?? 9
    return wa - wb
  })

  claimable.sort((a, b) => {
    const wa = TYPE_SORT_WEIGHT[String(a.type)] ?? 9
    const wb = TYPE_SORT_WEIGHT[String(b.type)] ?? 9
    return wa - wb
  })

  return { claimable, inProgress, claimed }
}

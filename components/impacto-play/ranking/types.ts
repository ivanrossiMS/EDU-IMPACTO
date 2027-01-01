import type { PlayTierInfo } from '@/lib/impacto-play/types'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'

export type RankingScope = 'escola' | 'serie' | 'turma'
export type RankingSort =
  | 'xp'
  | 'wins'
  | 'streak'
  | 'level'
  | 'kills'
  | 'mass'
  | 'matches'
  | 'correct'
  | 'accuracy'
export type RankingGameFilter = 'all' | 'quiz' | 'snake' | 'geoguess'
export type RankingViewMode = 'players' | 'turmas'

export interface RankingLevelProgress {
  level: number
  xpInLevel: number
  xpNextLevel: number
  totalXPNext: number
  percentage: number
}

export interface RankingQuizStats {
  matchesPlayed: number
  competitiveMatches: number
  wins: number
  losses: number
  draws: number
  xpEarned: number
  correctTotal: number
  questionsTotal: number
  accuracyPct: number
  bestScore: number
  winRatePct: number
}

export interface RankingSnakeStats {
  matchesPlayed: number
  wins: number
  losses?: number
  eliminationsTotal: number
  bestEliminationsMatch: number
  bestMass: number
  bestScore?: number
  xpEarned: number
}

export interface RankingGeoGuessStats {
  matchesPlayed: number
  wins: number
  countriesCount: number
  perfectGuesses: number
  avgErrorKm: number
  xpEarned: number
}

export interface RankingPlayer {
  position: number
  player_id: string
  display_name: string
  role: string
  turma: string
  serie: string
  unidade: string
  display_turma: string
  level: number
  xp: number
  coins: number
  streak: number
  best_streak: number
  duel_wins: number
  total_wins?: number
  duels_played: number
  total_matches?: number
  win_rate: number
  quiz_stats?: RankingQuizStats
  snake_stats?: RankingSnakeStats
  geoguess_stats?: RankingGeoGuessStats
  selected_avatar_url: string
  selected_background_url: string | null
  selected_border_url: string | null
  equipped_sticker_urls: string[]
  equipped_passive_powers?: PassivePowerId[]
  updated_at: string | null
  level_progress: RankingLevelProgress
  tier: PlayTierInfo
  isCurrentPlayer: boolean
  achievements_count: number | null
}

export interface ClassRankingMvp {
  player_id: string
  display_name: string
  xp: number
  level: number
  duel_wins: number
  selected_avatar_url: string
  selected_background_url: string | null
  selected_border_url: string | null
  equipped_sticker_urls: string[]
  equipped_passive_powers?: PassivePowerId[]
}

export interface ClassRankingEntry {
  position: number
  turma: string
  serie: string
  playerCount: number
  totalXp: number
  avgXp: number
  totalWins: number
  totalMatches?: number
  totalEliminations?: number
  bestMass?: number
  totalCorrect?: number
  bestStreak: number
  avgStreak: number
  isMyTurma: boolean
  mvp: ClassRankingMvp | null
}

export interface RankingSummaryStats {
  totalPlayers: number
  totalSchoolXp: number
  totalDuelsWon: number
  totalWins?: number
  totalMatches?: number
  totalEliminations?: number
  bestMassSchool?: number
  totalCorrect?: number
  highestStreak: number
  activeTurmasCount: number
}

export interface RankingActorInfo {
  playerId: string
  actorRole: 'student' | 'guardian' | 'teacher' | 'admin'
  isStaff: boolean
  isGuardianReadOnly: boolean
  displayName: string
  turma: string
  serie: string
  linkedStudents: { id: string; nome: string; turma: string; serie: string; foto?: string | null }[]
}

export interface RankingResponse {
  disabledByAdmin?: boolean
  game?: RankingGameFilter
  sort?: RankingSort
  ranking: RankingPlayer[]
  myEntry: RankingPlayer | null
  myAccountSummary?: {
    totalWins: number
    quizWins: number
    snakeWins: number
    geoWins?: number
    xp: number
    level: number
    streak: number
  } | null
  rivalAbove: RankingPlayer | null
  totalInScope: number
  classRankings: ClassRankingEntry[]
  summaryStats: RankingSummaryStats
  actor: RankingActorInfo
  playConfigSummary?: any
  myTurma: string
  mySerie: string
  myPlayerId: string
}

export function getFirstName(fullName?: string | null): string {
  const clean = String(fullName || '').trim()
  if (!clean) return 'Estudante'
  return clean.split(/\s+/)[0]
}

const NAME_PARTICLES = new Set(['da', 'das', 'de', 'do', 'dos', 'e'])

/**
 * Abbreviates long multi-word names progressively (preserving first and last names)
 * only when the full string exceeds `maxLength`.
 */
export function abbreviatePlayerName(fullName?: string | null, maxLength = 20): string {
  const clean = String(fullName || '').trim().replace(/\s+/g, ' ')
  if (!clean) return 'Estudante'
  if (clean.length <= maxLength) return clean

  const parts = clean.split(' ')
  if (parts.length === 1) return clean

  const first = parts[0]
  const last = parts[parts.length - 1]
  const middles = parts.slice(1, -1).filter(p => !NAME_PARTICLES.has(p.toLowerCase()))

  if (middles.length > 0) {
    // 1. First + all middle initials + Last (e.g. "José F. A. Ortiz")
    const withAllInitials = `${first} ${middles.map(m => `${m[0]}.`).join(' ')} ${last}`
    if (withAllInitials.length <= maxLength) return withAllInitials

    // 2. First + first middle initial + Last (e.g. "Cecília G. Fonseca")
    if (middles.length > 1) {
      const withOneInitial = `${first} ${middles[0][0]}. ${last}`
      if (withOneInitial.length <= maxLength) return withOneInitial
    }
  }

  // 3. First + Last (e.g. "Cecília Fonseca", "Mirella Rodrigues")
  const firstLast = `${first} ${last}`
  if (firstLast.length <= maxLength) {
    return firstLast
  }

  // 4. First + Last initial (e.g. "Constantino A.")
  return `${first} ${last[0]}.`
}

export function getPlayerGameXp(
  player: RankingPlayer,
  gameFilter: RankingGameFilter = 'all'
): number {
  if (gameFilter === 'snake') return player.snake_stats?.xpEarned || 0
  if (gameFilter === 'geoguess') return player.geoguess_stats?.xpEarned || 0
  if (gameFilter === 'quiz') return player.quiz_stats?.xpEarned ?? 0
  return player.xp || 0
}

export function getPlayerGameWins(
  player: RankingPlayer,
  gameFilter: RankingGameFilter = 'all'
): number {
  if (gameFilter === 'snake') return player.snake_stats?.wins || 0
  if (gameFilter === 'geoguess') return player.geoguess_stats?.wins || 0
  if (gameFilter === 'quiz') return player.quiz_stats?.wins ?? player.duel_wins ?? 0
  return (
    player.total_wins ??
    Number(player.duel_wins || 0) +
      Number(player.snake_stats?.wins || 0) +
      Number(player.geoguess_stats?.wins || 0)
  )
}

export function getPlayerGameMatches(
  player: RankingPlayer,
  gameFilter: RankingGameFilter = 'all'
): number {
  if (gameFilter === 'snake') return player.snake_stats?.matchesPlayed || 0
  if (gameFilter === 'geoguess') return player.geoguess_stats?.matchesPlayed || 0
  if (gameFilter === 'quiz') {
    return player.quiz_stats?.matchesPlayed ?? player.duels_played ?? 0
  }
  return (
    player.total_matches ??
    Number(player.duels_played || 0) +
      Number(player.snake_stats?.matchesPlayed || 0) +
      Number(player.geoguess_stats?.matchesPlayed || 0)
  )
}

export function formatPrimaryMetric(
  player: RankingPlayer,
  sortBy: RankingSort,
  gameFilter: RankingGameFilter = 'all'
): {
  value: number
  unit: string
  label: string
} {
  if (sortBy === 'kills') {
    const k = player.snake_stats?.eliminationsTotal || 0
    return {
      value: k,
      unit: k === 1 ? 'abate' : 'abates',
      label: `${k.toLocaleString('pt-BR')} ${k === 1 ? 'abate' : 'abates'}`,
    }
  }
  if (sortBy === 'mass') {
    const m = player.snake_stats?.bestMass || 0
    return { value: m, unit: 'massa máx', label: `${m.toLocaleString('pt-BR')} massa` }
  }
  if (sortBy === 'correct') {
    const c = player.quiz_stats?.correctTotal || 0
    return {
      value: c,
      unit: c === 1 ? 'acerto' : 'acertos',
      label: `${c.toLocaleString('pt-BR')} ${c === 1 ? 'acerto' : 'acertos'}`,
    }
  }
  if (sortBy === 'accuracy') {
    const acc = player.quiz_stats?.accuracyPct || 0
    return { value: acc, unit: '% precisão', label: `${acc}% precisão` }
  }
  if (sortBy === 'matches') {
    const mt = getPlayerGameMatches(player, gameFilter)
    return {
      value: mt,
      unit: mt === 1 ? 'partida' : 'partidas',
      label: `${mt.toLocaleString('pt-BR')} ${mt === 1 ? 'partida' : 'partidas'}`,
    }
  }
  if (sortBy === 'wins') {
    const v = getPlayerGameWins(player, gameFilter)
    return {
      value: v,
      unit: v === 1 ? 'vitória' : 'vitórias',
      label: `${v.toLocaleString('pt-BR')} ${v === 1 ? 'vitória' : 'vitórias'}`,
    }
  }
  if (sortBy === 'streak') {
    const s = player.streak || 0
    return { value: s, unit: s === 1 ? 'dia' : 'dias', label: `${s} ${s === 1 ? 'dia' : 'dias'}` }
  }
  if (sortBy === 'level') {
    const lvl = player.level || 1
    return { value: lvl, unit: 'nível', label: `Nível ${lvl}` }
  }
  const xp = getPlayerGameXp(player, gameFilter)
  return { value: xp, unit: 'XP', label: `${xp.toLocaleString('pt-BR')} XP` }
}

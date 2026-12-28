import type { PlayTierInfo } from '@/lib/impacto-play/types'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'

export type RankingScope = 'escola' | 'serie' | 'turma'
export type RankingSort = 'xp' | 'wins' | 'streak' | 'level'
export type RankingViewMode = 'players' | 'turmas'

export interface RankingLevelProgress {
  level: number
  xpInLevel: number
  xpNextLevel: number
  totalXPNext: number
  percentage: number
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
  duels_played: number
  win_rate: number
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
  bestStreak: number
  avgStreak: number
  isMyTurma: boolean
  mvp: ClassRankingMvp | null
}

export interface RankingSummaryStats {
  totalPlayers: number
  totalSchoolXp: number
  totalDuelsWon: number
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
  ranking: RankingPlayer[]
  myEntry: RankingPlayer | null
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

export function formatPrimaryMetric(player: RankingPlayer, sortBy: RankingSort): {
  value: number
  unit: string
  label: string
} {
  if (sortBy === 'wins') {
    const v = player.duel_wins || 0
    return { value: v, unit: v === 1 ? 'vitória' : 'vitórias', label: `${v} ${v === 1 ? 'vitória' : 'vitórias'}` }
  }
  if (sortBy === 'streak') {
    const s = player.streak || 0
    return { value: s, unit: s === 1 ? 'dia' : 'dias', label: `${s} ${s === 1 ? 'dia' : 'dias'}` }
  }
  if (sortBy === 'level') {
    const lvl = player.level || 1
    return { value: lvl, unit: 'nível', label: `Nível ${lvl}` }
  }
  const xp = player.xp || 0
  return { value: xp, unit: 'XP', label: `${xp.toLocaleString('pt-BR')} XP` }
}

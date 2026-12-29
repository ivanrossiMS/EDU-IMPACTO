import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import type { PlayDifficulty, PlayPowerType, PlayRoomMode, PlayTheme } from '@/lib/impacto-play/types'

export type ArenaTab = 'abertas' | 'historico'
export type ArenaModeFilter = 'all' | PlayRoomMode

export interface ArenaRoomPlayer {
  room_id?: string
  player_id: string
  player_name: string
  level?: number
  team?: string
  is_ready?: boolean
  avatar_compose?: {
    avatarUrl?: string | null
    backgroundUrl?: string | null
    borderUrl?: string | null
    stickerUrls?: string[]
    passivePowers?: PassivePowerId[]
    serie?: string
  } | null
}

export interface ArenaRoom {
  id: string
  code: string | null
  host_player_id: string
  host_name: string
  host_role?: 'student' | 'teacher' | 'admin'
  mode: PlayRoomMode
  title?: string | null
  theme: PlayTheme
  difficulty: PlayDifficulty
  turma_nome?: string | null
  serie_nome?: string | null
  is_private: boolean
  auto_balance: boolean
  auto_balance_grade?: string | null
  status: string
  current_question?: number
  total_questions?: number
  time_per_question?: number
  created_at?: string
  isHost?: boolean
  powers_enabled?: boolean
  allowed_powers?: PlayPowerType[]
  players?: ArenaRoomPlayer[]
  playerCount?: number
}

export interface ArenaMeSnapshot {
  actor: {
    playerId: string
    actorRole: 'student' | 'guardian' | 'teacher' | 'admin'
    isStaff: boolean
    isGuardianReadOnly: boolean
    canHostClassroom: boolean
    displayName: string
    turma?: string
    serie?: string
  }
  profile: {
    display_name: string
    level: number
    xp: number
    coins: number
    streak: number
    duel_wins: number
    selected_avatar_url?: string | null
    selected_background_url?: string | null
    selected_border_url?: string | null
    equipped_sticker_urls?: string[]
    equipped_passive_powers?: PassivePowerId[]
  } | null
  tierInfo?: {
    totalWins?: number
    quizWins?: number
    snakeWins?: number
  } | null
}

export interface ArenaCreateRoomPayload {
  mode: '1v1' | '2v2'
  title: string
  theme: PlayTheme
  difficulty: PlayDifficulty
  questionCount: 5 | 8 | 10 | 12
  timePerQuestion: 15 | 20 | 30 | 45 | 60
  isPrivate: boolean
  autoBalance: boolean
  powersEnabled: boolean
  allowedPowers: PlayPowerType[]
}

export const DIFFICULTY_META: Record<
  PlayDifficulty,
  {
    label: string
    hint: string
    emoji: string
    color: string
    badgeClass: string
  }
> = {
  easy: {
    label: 'Fácil',
    hint: 'Aquecimento',
    emoji: '🌱',
    color: '#34d399',
    badgeClass: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
  },
  medium: {
    label: 'Médio',
    hint: 'Equilibrado',
    emoji: '⚡',
    color: '#fbbf24',
    badgeClass: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
  },
  hard: {
    label: 'Difícil',
    hint: 'Desafio Pro',
    emoji: '🔥',
    color: '#fb7185',
    badgeClass: 'bg-rose-500/15 border-rose-400/40 text-rose-200',
  },
}

export const MODE_META: Record<
  PlayRoomMode,
  {
    label: string
    shortLabel: string
    maxPlayers: number
    emoji: string
    accentColor: string
    borderClass: string
    badgeClass: string
    gradientFrom: string
    ctaLabel: string
  }
> = {
  classroom: {
    label: 'Arena Turma',
    shortLabel: 'Kahoot',
    maxPlayers: 150,
    emoji: '📺',
    accentColor: '#22d3ee',
    borderClass: 'border-cyan-400/35 hover:border-cyan-300/70',
    badgeClass: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-100',
    gradientFrom: 'from-cyan-500/16 via-violet-500/8 to-slate-950/90',
    ctaLabel: 'Entrar na Lousa',
  },
  '1v1': {
    label: 'Duelo 1v1',
    shortLabel: '1v1',
    maxPlayers: 2,
    emoji: '⚔️',
    accentColor: '#a78bfa',
    borderClass: 'border-violet-400/35 hover:border-violet-300/75',
    badgeClass: 'bg-violet-500/20 border-violet-400/45 text-violet-100',
    gradientFrom: 'from-violet-500/16 via-fuchsia-500/8 to-slate-950/90',
    ctaLabel: 'Aceitar Duelo',
  },
  '2v2': {
    label: 'Equipes 2v2',
    shortLabel: '2v2',
    maxPlayers: 4,
    emoji: '🛡️',
    accentColor: '#ec4899',
    borderClass: 'border-pink-400/35 hover:border-pink-300/75',
    badgeClass: 'bg-pink-500/20 border-pink-400/45 text-pink-100',
    gradientFrom: 'from-pink-500/15 via-violet-500/8 to-slate-950/90',
    ctaLabel: 'Entrar no Time',
  },
}

export interface RoomQuickPreset {
  id: string
  emoji: string
  title: string
  subtitle: string
  accent: string
  config: Partial<ArenaCreateRoomPayload>
}

export const ROOM_QUICK_PRESETS: RoomQuickPreset[] = [
  {
    id: 'blitz-1v1',
    emoji: '⚡',
    title: 'Duelo Relâmpago 1v1',
    subtitle: '5 questões • 20s • Escolha o tema',
    accent: '#a78bfa',
    config: {
      mode: '1v1',
      difficulty: 'medium',
      questionCount: 5,
      timePerQuestion: 20,
      isPrivate: false,
      autoBalance: true,
      powersEnabled: true,
    },
  },
  {
    id: 'squad-2v2',
    emoji: '🛡️',
    title: 'Batalha em Duplas 2v2',
    subtitle: '8 questões • 30s • Com Poderes',
    accent: '#ec4899',
    config: {
      mode: '2v2',
      difficulty: 'medium',
      questionCount: 8,
      timePerQuestion: 30,
      isPrivate: false,
      autoBalance: true,
      powersEnabled: true,
    },
  },
  {
    id: 'classic-1v1',
    emoji: '🎯',
    title: 'Clássico 1v1 (Sem Poderes)',
    subtitle: '8 questões • 30s • Puro Conhecimento',
    accent: '#3b82f6',
    config: {
      mode: '1v1',
      difficulty: 'medium',
      questionCount: 8,
      timePerQuestion: 30,
      isPrivate: false,
      autoBalance: true,
      powersEnabled: false,
    },
  },
]

export function formatRelativeRoomTime(iso?: string): string {
  if (!iso) return 'Aberta agora'
  const ts = new Date(iso).getTime()
  if (Number.isNaN(ts)) return 'Aberta agora'
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000))
  if (diffMin < 1) return 'Aberta agora'
  if (diffMin === 1) return 'há 1 min'
  return `há ${diffMin} min`
}

export function getFirstName(fullName?: string): string {
  const clean = String(fullName || '').trim()
  if (!clean) return 'Jogador'
  return clean.split(/\s+/)[0]
}

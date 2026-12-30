import type { PlayPortalAccent } from '@/components/impacto-play/sidebar/playSidebarConfig'

export type SnakeLobbyTab = 'jogar' | 'salas' | 'personalizar' | 'poderes' | 'missoes'

export const SNAKE_LOBBY_TAB_IDS: readonly SnakeLobbyTab[] = [
  'jogar',
  'salas',
  'personalizar',
  'poderes',
  'missoes',
]

export interface SnakeLobbyTabConfig {
  id: SnakeLobbyTab
  title: string
  shortLabel: string
  defaultSubtitle: string
  accent: PlayPortalAccent
  activeBg: string
  activeBorder: string
  activeGlow: string
  activeBar: string
  iconWrapActive: string
  iconWrapIdle: string
}

export const SNAKE_LOBBY_TABS: readonly SnakeLobbyTabConfig[] = [
  {
    id: 'jogar',
    title: 'Início & Carreira',
    shortLabel: 'Início',
    defaultSubtitle: 'Visão geral e recordes',
    accent: 'emerald',
    activeBg: 'bg-gradient-to-br from-emerald-500/32 via-cyan-500/24 to-teal-500/18',
    activeBorder: 'border-emerald-400/75',
    activeGlow: 'shadow-[0_12px_30px_-10px_rgba(16,185,129,0.55)]',
    activeBar:
      'bg-gradient-to-r from-emerald-300 via-cyan-300 to-teal-300 shadow-[0_0_12px_rgba(52,211,153,0.9)]',
    iconWrapActive: 'bg-emerald-400/25 border-emerald-300/60 text-emerald-200',
    iconWrapIdle: 'bg-emerald-500/14 border-emerald-400/30 text-emerald-300',
  },
  {
    id: 'salas',
    title: 'Salas & Partidas',
    shortLabel: 'Salas',
    defaultSubtitle: 'Arena, PIN e salas ao vivo',
    accent: 'fuchsia',
    activeBg: 'bg-gradient-to-br from-fuchsia-500/32 via-violet-500/24 to-purple-500/18',
    activeBorder: 'border-fuchsia-400/75',
    activeGlow: 'shadow-[0_12px_30px_-10px_rgba(217,70,239,0.55)]',
    activeBar:
      'bg-gradient-to-r from-fuchsia-300 via-violet-300 to-pink-300 shadow-[0_0_12px_rgba(232,121,249,0.9)]',
    iconWrapActive: 'bg-fuchsia-400/25 border-fuchsia-300/60 text-fuchsia-200',
    iconWrapIdle: 'bg-fuchsia-500/14 border-fuchsia-400/30 text-fuchsia-300',
  },
  {
    id: 'personalizar',
    title: 'Skins, Cabeças & Rastros',
    shortLabel: 'Skins',
    defaultSubtitle: 'Garagem e visuais da cobra',
    accent: 'cyan',
    activeBg: 'bg-gradient-to-br from-cyan-500/32 via-sky-500/24 to-indigo-500/20',
    activeBorder: 'border-cyan-400/75',
    activeGlow: 'shadow-[0_12px_30px_-10px_rgba(34,211,238,0.55)]',
    activeBar:
      'bg-gradient-to-r from-cyan-300 via-sky-300 to-indigo-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]',
    iconWrapActive: 'bg-cyan-400/25 border-cyan-300/60 text-cyan-200',
    iconWrapIdle: 'bg-cyan-500/14 border-cyan-400/30 text-cyan-300',
  },
  {
    id: 'poderes',
    title: 'Poderes & Arena',
    shortLabel: 'Poderes',
    defaultSubtitle: 'Guia tático e elementos',
    accent: 'violet',
    activeBg: 'bg-gradient-to-br from-violet-500/32 via-fuchsia-500/24 to-pink-500/20',
    activeBorder: 'border-violet-400/75',
    activeGlow: 'shadow-[0_12px_30px_-10px_rgba(168,85,247,0.55)]',
    activeBar:
      'bg-gradient-to-r from-violet-300 via-fuchsia-300 to-pink-300 shadow-[0_0_12px_rgba(192,132,252,0.9)]',
    iconWrapActive: 'bg-violet-400/25 border-violet-300/60 text-violet-200',
    iconWrapIdle: 'bg-violet-500/14 border-violet-400/30 text-violet-300',
  },
  {
    id: 'missoes',
    title: 'Missões & Conquistas',
    shortLabel: 'Missões',
    defaultSubtitle: 'Desafios e troféus',
    accent: 'amber',
    activeBg: 'bg-gradient-to-br from-amber-500/32 via-orange-500/24 to-rose-500/18',
    activeBorder: 'border-amber-400/75',
    activeGlow: 'shadow-[0_12px_30px_-10px_rgba(245,158,11,0.55)]',
    activeBar:
      'bg-gradient-to-r from-amber-300 via-orange-300 to-yellow-300 shadow-[0_0_12px_rgba(251,191,36,0.95)]',
    iconWrapActive: 'bg-amber-400/25 border-amber-300/60 text-amber-200',
    iconWrapIdle: 'bg-amber-500/14 border-amber-400/30 text-amber-300',
  },
] as const

export interface SnakeLobbySyncPayload {
  activeTab?: SnakeLobbyTab
  openRoomsCount?: number
  claimableMissionsCount?: number
  quickPlayLoading?: boolean
  activePowersCount?: number
  powerDurationSec?: number
  hasPowersGuideContent?: boolean
}

export interface SnakeTabSelectPayload {
  tab: SnakeLobbyTab
  scroll?: boolean
}

export const SNAKE_TAB_SELECT_EVENT = 'impacto-play:snake-tab-select'
export const SNAKE_LOBBY_SYNC_EVENT = 'impacto-play:snake-lobby-sync'
export const SNAKE_CREATE_ROOM_OPEN_EVENT = 'impacto-play:snake-create-room-open'
export const SNAKE_QUICK_PLAY_EVENT = 'impacto-play:snake-quick-play'

export function normalizeSnakeLobbyTab(raw: string | null | undefined): SnakeLobbyTab {
  if (
    raw === 'salas' ||
    raw === 'personalizar' ||
    raw === 'poderes' ||
    raw === 'missoes' ||
    raw === 'jogar'
  ) {
    return raw
  }
  return 'jogar'
}

export function getSnakePowersTabMeta(meta?: {
  activePowersCount?: number | null
  powerDurationSec?: number | null
}): { title: string; shortLabel: string; subtitle: string } {
  const count = meta?.activePowersCount
  const durSec =
    typeof meta?.powerDurationSec === 'number' && Number.isFinite(meta.powerDurationSec) && meta.powerDurationSec > 0
      ? Math.round(meta.powerDurationSec)
      : 10

  if (typeof count === 'number' && Number.isFinite(count)) {
    if (count <= 0) {
      return {
        title: 'Arena & Elementos',
        shortLabel: 'Arena',
        subtitle: 'Elementos e eventos ativos',
      }
    }
    return {
      title: `${count} ${count === 1 ? 'Poder' : 'Poderes'} (${durSec}s) & Arena`,
      shortLabel: 'Poderes',
      subtitle: 'Guia tático e elementos',
    }
  }

  return {
    title: 'Poderes & Arena',
    shortLabel: 'Poderes',
    subtitle: 'Guia tático e elementos',
  }
}

export function getSnakeLobbyTabSubtitle(
  tab: SnakeLobbyTabConfig,
  meta?: {
    openRoomsCount?: number
    claimableMissionsCount?: number
    activePowersCount?: number | null
    powerDurationSec?: number | null
  }
): string {
  const openRooms = Number(meta?.openRoomsCount || 0)
  const claimable = Number(meta?.claimableMissionsCount || 0)
  if (tab.id === 'salas' && openRooms > 0) {
    return `${openRooms} ${openRooms === 1 ? 'sala aberta agora' : 'salas abertas agora'}`
  }
  if (tab.id === 'missoes' && claimable > 0) {
    return `${claimable} ${claimable === 1 ? 'recompensa pronta!' : 'recompensas prontas!'}`
  }
  if (tab.id === 'poderes') {
    return getSnakePowersTabMeta(meta).subtitle
  }
  return tab.defaultSubtitle
}

export function dispatchSnakeTabSelect(tab: SnakeLobbyTab, opts?: { scroll?: boolean }): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<SnakeTabSelectPayload>(SNAKE_TAB_SELECT_EVENT, {
      detail: { tab, scroll: opts?.scroll ?? true },
    })
  )
}

export function dispatchSnakeLobbySync(payload: SnakeLobbySyncPayload): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<SnakeLobbySyncPayload>(SNAKE_LOBBY_SYNC_EVENT, {
      detail: payload,
    })
  )
}

export function dispatchSnakeCreateRoomOpen(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(SNAKE_CREATE_ROOM_OPEN_EVENT))
}

export function dispatchSnakeQuickPlay(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(SNAKE_QUICK_PLAY_EVENT))
}

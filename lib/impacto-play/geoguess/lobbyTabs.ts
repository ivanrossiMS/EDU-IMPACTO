import type { PlayPortalAccent } from '@/components/impacto-play/sidebar/playSidebarConfig'

export type GeoLobbyTab = 'salas' | 'passaporte' | 'poderes' | 'torneios' | 'dicas'

export interface GeoLobbyTabConfig {
  id: GeoLobbyTab
  title: string
  shortLabel: string
  defaultSubtitle: string
  accent: PlayPortalAccent
}

export const GEO_LOBBY_TABS: readonly GeoLobbyTabConfig[] = [
  { id: 'salas', title: 'Salas & Duelos', shortLabel: 'Salas', defaultSubtitle: 'Multiplayer, PIN e equipes', accent: 'violet' },
  { id: 'passaporte', title: 'Passaporte Virtual', shortLabel: 'Passaporte', defaultSubtitle: 'Carimbos, bandeiras e álbum', accent: 'emerald' },
  { id: 'poderes', title: 'Poderes & Eventos', shortLabel: 'Poderes', defaultSubtitle: '8 poderes e 6 eventos', accent: 'amber' },
  { id: 'torneios', title: 'Torneios', shortLabel: 'Torneios', defaultSubtitle: 'Interclasses e campeonatos', accent: 'gold' },
  { id: 'dicas', title: 'Dicas', shortLabel: 'Dicas', defaultSubtitle: 'Bússola, placas, clima e idiomas', accent: 'cyan' },
] as const

export const GEO_TAB_SELECT_EVENT = 'impacto-play:geoguess-tab-select'
export const GEO_LOBBY_SYNC_EVENT = 'impacto-play:geoguess-lobby-sync'
export const GEO_QUICK_PLAY_EVENT = 'impacto-play:geoguess-quick-play'

export function normalizeGeoLobbyTab(raw: string | null | undefined): GeoLobbyTab {
  if (
    raw === 'salas' ||
    raw === 'passaporte' ||
    raw === 'poderes' ||
    raw === 'torneios' ||
    raw === 'dicas'
  ) {
    return raw
  }
  return 'salas'
}

export function dispatchGeoTabSelect(tab: GeoLobbyTab): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(GEO_TAB_SELECT_EVENT, { detail: { tab } }))
}

export function dispatchGeoLobbySync(payload: {
  activeTab?: GeoLobbyTab
  openRoomsCount?: number
  quickPlayLoading?: boolean
}): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(GEO_LOBBY_SYNC_EVENT, { detail: payload }))
}

export function dispatchGeoQuickPlay(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(GEO_QUICK_PLAY_EVENT))
}

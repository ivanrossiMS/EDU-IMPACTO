'use client'

import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Gamepad2,
  Zap,
  Swords,
  Trophy,
  Target,
  Sparkles,
  Tv,
  ArrowLeft,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Volume2,
  VolumeX,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Users,
  Library,
  Settings,
  History,
  Eye,
  Play,
  BookOpen,
  Lightbulb,
} from 'lucide-react'
import { toast } from 'sonner'
import { useApp } from '@/lib/context'
import { useIsMobile } from '@/lib/hooks/useIsMobile'
import { getAgendaDigitalDestination, isFamilyOrStudent } from '@/lib/auth/moduleRouting'
import { performLogout } from '@/lib/auth/logout'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { TrocarModuloModal } from '@/components/layout/TrocarModuloModal'
import { UserAvatar } from '@/components/UserAvatar'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { isPlayAdminRole } from '@/lib/impacto-play/playConfig'
import { isPlayMuted, setPlayMuted, playSfx } from '@/lib/impacto-play/soundEffects'
import { PLAY_HUD_REFRESH_EVENT, triggerLevelUpCinematic } from '@/lib/impacto-play/hudEvents'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  buildAgendaReturnHref,
  buildPlayRouteWithContext,
  clearPlayFamilyContextCookie,
  fetchGuardianPlayMode,
  isStudentOnlyPlayRoute,
  resolveClientPlayFamilyContext,
  setGuardianPlayMode,
  writePlayFamilyContextCookie,
  type GuardianModeChangeDetail,
  type GuardianModeStatus,
} from '@/lib/impacto-play/guardianModeClient'
import { PlaySidebarHud, type SidebarTelemetryData } from '@/components/impacto-play/sidebar/PlaySidebarHud'
import { PlayCommandDrawer } from '@/components/impacto-play/sidebar/PlayCommandDrawer'
import {
  ACCENT_TOKENS,
  PLAY_ACTIVE_GAME_STORAGE_KEY,
  getPortalMeta,
  getRouteGameContext,
  isPlayHubRoot,
  resolveNextStoredGameContext,
  type PlayGameContext,
  type PlayPortalAccent,
} from '@/components/impacto-play/sidebar/playSidebarConfig'
import {
  SNAKE_LOBBY_SYNC_EVENT,
  SNAKE_LOBBY_TABS,
  dispatchSnakeQuickPlay,
  dispatchSnakeTabSelect,
  getSnakeLobbyTabSubtitle,
  getSnakePowersTabMeta,
  normalizeSnakeLobbyTab,
  type SnakeLobbySyncPayload,
  type SnakeLobbyTab,
} from '@/lib/impacto-play/snake/lobbyTabs'
import { SnakeTabIcon } from '@/components/impacto-play/snake/SnakeTabIcon'
import {
  GEO_LOBBY_SYNC_EVENT,
  GEO_LOBBY_TABS,
  dispatchGeoTabSelect,
  normalizeGeoLobbyTab,
  type GeoLobbyTab,
} from '@/lib/impacto-play/geoguess/lobbyTabs'
import { cn } from '@/lib/utils'

type SidebarBadgeKey =
  | 'openRooms'
  | 'pendingDuels'
  | 'claimableMissions'
  | 'snakeRooms'
  | 'snakeMissions'
  | 'geoRooms'

interface NavItem {
  key?: string
  label: string
  shortLabel: string
  href: string
  icon: React.ReactNode
  subtitle?: string
  accent?: PlayPortalAccent
  featured?: boolean
  isBusy?: boolean
  badgeKey?: SidebarBadgeKey
  badgeCountOverride?: number
  isActiveOverride?: boolean
  onClickOverride?: (e: React.MouseEvent<HTMLAnchorElement>) => void
}

interface CollapsedTooltipState {
  label: string
  subtitle: string
  badgeCount: number
  badgeKey?: SidebarBadgeKey
  top: number
  left: number
}

const SIDEBAR_COLLAPSED_STORAGE_KEY = 'impacto_play_sidebar_collapsed'
export { PLAY_HUD_REFRESH_EVENT }

function readStoredPlayGame(): PlayGameContext | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(PLAY_ACTIVE_GAME_STORAGE_KEY)
    return raw === 'quiz' || raw === 'snake' || raw === 'geoguess' ? raw : null
  } catch {
    return null
  }
}

function writeStoredPlayGame(game: PlayGameContext | null): void {
  if (typeof window === 'undefined') return
  try {
    if (game) {
      window.sessionStorage.setItem(PLAY_ACTIVE_GAME_STORAGE_KEY, game)
    } else {
      window.sessionStorage.removeItem(PLAY_ACTIVE_GAME_STORAGE_KEY)
    }
  } catch {}
}

function formatBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count)
}

function getBadgeDescription(
  badgeKey: SidebarBadgeKey | undefined,
  count: number
): string {
  if (!badgeKey || count <= 0) return ''
  if (badgeKey === 'openRooms' || badgeKey === 'snakeRooms' || badgeKey === 'geoRooms') {
    return `${count} ${count === 1 ? 'sala ao vivo disponível' : 'salas ao vivo disponíveis'}`
  }
  if (badgeKey === 'claimableMissions' || badgeKey === 'snakeMissions') {
    return `${count} ${count === 1 ? 'recompensa pronta para resgatar' : 'recompensas prontas para resgatar'}`
  }
  return `${count} ${count === 1 ? 'duelo aguardando sua jogada' : 'duelos aguardando sua jogada'}`
}

export function SidebarImpactoPlay() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const isMobile = useIsMobile()
  const reducedMotion = useReducedMotion()
  const { currentUser, currentUserPerfil } = useApp()

  const [collapsed, setCollapsed] = useState(false)
  const [muted, setMuted] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [isTrocarModuloOpen, setIsTrocarModuloOpen] = useState(false)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [guardianStatus, setGuardianStatus] = useState<GuardianModeStatus | null>(null)
  const [mirrorRejectedByServer, setMirrorRejectedByServer] = useState(false)
  const [switchingGuardianMode, setSwitchingGuardianMode] = useState(false)
  const [telemetry, setTelemetry] = useState<SidebarTelemetryData | null>(null)
  const [collapsedTooltip, setCollapsedTooltip] = useState<CollapsedTooltipState | null>(null)
  const isSnakeLobby = pathname === '/impacto-play/snake'
  const isGeoLobby = pathname === '/impacto-play/geo'
  const isHubRoot = isPlayHubRoot(pathname)
  const routeGame = getRouteGameContext(pathname)
  const [storedGame, setStoredGame] = useState<PlayGameContext | null>(null)
  const [activeSnakeTab, setActiveSnakeTab] = useState<SnakeLobbyTab>(() =>
    normalizeSnakeLobbyTab(searchParams?.get('tab'))
  )
  const [activeGeoTab, setActiveGeoTab] = useState<GeoLobbyTab>(() =>
    normalizeGeoLobbyTab(searchParams?.get('tab'))
  )
  const [geoLobbyMeta, setGeoLobbyMeta] = useState<{ openRoomsCount?: number }>({})
  const [snakeLobbyMeta, setSnakeLobbyMeta] = useState<{
    openRoomsCount: number
    claimableMissionsCount: number
    quickPlayLoading: boolean
    activePowersCount?: number
    powerDurationSec?: number
    hasPowersGuideContent?: boolean
  }>({ openRoomsCount: 0, claimableMissionsCount: 0, quickPlayLoading: false })
  const [mobileScrollState, setMobileScrollState] = useState<{
    left: boolean
    right: boolean
    progress: number
    thumbRatio: number
  }>({ left: false, right: false, progress: 0, thumbRatio: 1 })

  const lastTelemetryFetchRef = useRef<{ at: number; key: string }>({ at: 0, key: '' })
  const inflightTelemetryRef = useRef<Promise<void> | null>(null)
  const guardianSyncSeqRef = useRef(0)
  const prevPathnameRef = useRef<string>(pathname)
  const realtimeSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const prevTelemetryLevelRef = useRef<{ playerId: string; level: number } | null>(null)
  const activeMobileLinkRef = useRef<HTMLElement | null>(null)
  const mobileRailRef = useRef<HTMLDivElement | null>(null)
  const mobileRailContentRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setMuted(isPlayMuted())
    try {
      const saved = window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY)
      if (saved === '1') setCollapsed(true)
    } catch {}
  }, [])

  const playCtx = resolveClientPlayFamilyContext(currentUser, searchParams)
  const serverRejectedGuardian =
    !isFamilyOrStudent(currentUser) && guardianStatus !== null && !guardianStatus.isGuardianUser
  const effectiveRejectedMirror = playCtx.isMirror && mirrorRejectedByServer
  const isStudent = effectiveRejectedMirror ? false : playCtx.isStudent
  const isFamily = serverRejectedGuardian || effectiveRejectedMirror ? false : playCtx.isFamily
  const isResponsible = serverRejectedGuardian || effectiveRejectedMirror ? false : playCtx.isResponsible
  const isStaff = serverRejectedGuardian || effectiveRejectedMirror ? Boolean(currentUser) : playCtx.isStaff
  const isAdmin =
    isStaff &&
    isPlayAdminRole({
      perfil: [currentUser?.perfil, currentUserPerfil].filter(Boolean).join(' '),
      cargo: currentUser?.cargo,
      isStaff,
    })

  const alunoParam = isFamily
    ? searchParams?.get('alunoId') || playCtx.activeAlunoId || currentUser?.aluno_id || guardianStatus?.activeAlunoId || ''
    : ''
  const withAlunoParam = useCallback(
    (href: string) => {
      if (!isFamily) return href
      return buildPlayRouteWithContext(href, {
        alunoId: alunoParam,
        mirrorMode: effectiveRejectedMirror ? null : playCtx.mirrorMode,
        espelharResponsavelId: effectiveRejectedMirror ? '' : playCtx.mirrorResponsavelId,
      })
    },
    [isFamily, alunoParam, effectiveRejectedMirror, playCtx.mirrorMode, playCtx.mirrorResponsavelId]
  )

  const syncGuardianStatus = useCallback(async () => {
    const seq = ++guardianSyncSeqRef.current
    if (!isResponsible) {
      setGuardianStatus(null)
      return
    }
    const status = await fetchGuardianPlayMode(alunoParam || undefined, {
      mirrorMode: playCtx.mirrorMode,
      espelharResponsavelId: playCtx.mirrorResponsavelId,
    }).catch(() => null)
    if (seq !== guardianSyncSeqRef.current) return
    if (status) {
      if (!status.isGuardianUser && !isFamilyOrStudent(currentUser)) {
        clearPlayFamilyContextCookie()
      } else if (status.isGuardianUser && status.activeAlunoId) {
        writePlayFamilyContextCookie(status.activeAlunoId)
      }
      setGuardianStatus(status)
    }
  }, [isResponsible, alunoParam, playCtx.mirrorMode, playCtx.mirrorResponsavelId, currentUser])

  useEffect(() => {
    void syncGuardianStatus()
  }, [syncGuardianStatus])

  const guardianPlayMode = isResponsible && Boolean(guardianStatus?.isGuardianPlayMode)
  const effectiveResponsibleReadOnly = isResponsible && !guardianPlayMode
  const activeStudentFirstName = String(guardianStatus?.displayName || 'Aluno').split(' ')[0]

  const fetchTelemetry = useCallback(
    async (force = false) => {
      if (!currentUser) return
      const key = `${currentUser.id || ''}:${alunoParam}:${guardianPlayMode ? 'coop' : 'std'}`
      const now = Date.now()
      if (!force && lastTelemetryFetchRef.current.key === key && now - lastTelemetryFetchRef.current.at < 2000) {
        return
      }
      if (inflightTelemetryRef.current && !force) return inflightTelemetryRef.current

      const run = (async () => {
        try {
          let badgeUrl = buildPlayRouteWithContext('/api/impacto-play/badges?includeHud=1', {
            alunoId: isFamily ? alunoParam : '',
            mirrorMode: isFamily && !effectiveRejectedMirror ? playCtx.mirrorMode : null,
            espelharResponsavelId: isFamily && !effectiveRejectedMirror ? playCtx.mirrorResponsavelId : '',
          })
          if (
            !isFamily &&
            typeof window !== 'undefined' &&
            new URLSearchParams(window.location.search).get('origem') === 'modulo'
          ) {
            badgeUrl += (badgeUrl.includes('?') ? '&' : '?') + 'origem=modulo'
          }
          const res = await apiFetch(badgeUrl, { cache: 'no-store' })
          if (!res.ok) return
          const json = await res.json()
          if (playCtx.isMirror && json.isStaff) {
            clearPlayFamilyContextCookie()
            setMirrorRejectedByServer(true)
          }
          if (
            json.profile?.player_id &&
            !isStaff &&
            !effectiveResponsibleReadOnly &&
            !playCtx.isMirror
          ) {
            const nextLevel = Number(json.profile.level || 1)
            const prev = prevTelemetryLevelRef.current
            if (prev && prev.playerId === json.profile.player_id && nextLevel > prev.level) {
              triggerLevelUpCinematic({
                playerId: json.profile.player_id,
                oldLevel: prev.level,
                newLevel: nextLevel,
                totalXp: Number(json.profile.xp || 0),
                duelWins: Number(json.profile.duel_wins || 0),
                displayName: json.profile.display_name,
                avatar: {
                  avatarUrl: json.profile.selected_avatar_url,
                  backgroundUrl: json.profile.selected_background_url,
                  borderUrl: json.profile.selected_border_url,
                  stickerUrls: json.profile.equipped_sticker_urls,
                  passivePowers: json.profile.equipped_passive_powers || [],
                },
                source: 'sync',
              })
            }
            prevTelemetryLevelRef.current = {
              playerId: json.profile.player_id,
              level: nextLevel,
            }
          }
          setTelemetry({
            profile: json.profile || null,
            levelProgress: json.levelProgress || null,
            totalWins: typeof json.totalWins === 'number' ? json.totalWins : undefined,
            openRoomsCount: Number(json.openRoomsCount || 0),
            openSnakeRoomsCount: Number(json.openSnakeRoomsCount || 0),
            openGeoGuessRoomsCount: Number(json.openGeoGuessRoomsCount || 0),
            pendingDuelsCount: Number(json.pendingDuelsCount || 0),
            claimableMissionsCount: Number(json.claimableMissionsCount || 0),
            claimableSnakeMissionsCount: Number(json.claimableSnakeMissionsCount || 0),
            snakeActivePowersCount:
              typeof json.snakeActivePowersCount === 'number'
                ? json.snakeActivePowersCount
                : undefined,
            snakePowerDurationSec:
              typeof json.snakePowerDurationSec === 'number'
                ? json.snakePowerDurationSec
                : undefined,
            snakeHasPowersGuideContent:
              typeof json.snakeHasPowersGuideContent === 'boolean'
                ? json.snakeHasPowersGuideContent
                : undefined,
          })
          lastTelemetryFetchRef.current = { at: Date.now(), key }
        } catch {
          // Sidebar HUD degrades gracefully when offline or loading
        } finally {
          inflightTelemetryRef.current = null
        }
      })()

      inflightTelemetryRef.current = run
      return run
    },
    [currentUser, alunoParam, isFamily, guardianPlayMode, effectiveRejectedMirror, playCtx.isMirror, playCtx.mirrorMode, playCtx.mirrorResponsavelId]
  )

  const lastAlunoParamSyncRef = useRef<string | null>(alunoParam)

  useEffect(() => {
    const prevPath = prevPathnameRef.current
    prevPathnameRef.current = pathname
    const returnedFromImmersive =
      Boolean(prevPath) &&
      prevPath !== pathname &&
      (prevPath.startsWith('/impacto-play/solo') ||
        /^\/impacto-play\/arena\/[^/]+$/.test(prevPath) ||
        /^\/impacto-play\/duelos\/[^/]+$/.test(prevPath))
    void fetchTelemetry(returnedFromImmersive)
  }, [fetchTelemetry, pathname])

  useEffect(() => {
    if (lastAlunoParamSyncRef.current === alunoParam) return
    lastAlunoParamSyncRef.current = alunoParam
    setTelemetry(null)
    lastTelemetryFetchRef.current = { at: 0, key: '' }
    void fetchTelemetry(true)
  }, [alunoParam, fetchTelemetry])

  useEffect(() => {
    if (!currentUser) return

    const scheduleRealtimeRefresh = () => {
      if (realtimeSyncTimerRef.current) clearTimeout(realtimeSyncTimerRef.current)
      realtimeSyncTimerRef.current = setTimeout(() => {
        void fetchTelemetry(true)
      }, 380)
    }

    const ch = supabase
      .channel(`play_sidebar_live_${currentUser.id || 'anon'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_rooms' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_players' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_snake_rooms' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_geoguess_rooms' }, scheduleRealtimeRefresh)
      .subscribe()

    const onWindowFocus = () => {
      if (document.hidden || document.visibilityState === 'hidden') return
      if (Date.now() - lastTelemetryFetchRef.current.at > 8000) {
        void fetchTelemetry(true)
      }
    }

    const interval = window.setInterval(() => {
      if (!document.hidden && document.visibilityState === 'visible') {
        void fetchTelemetry(true)
      }
    }, 25_000)

    window.addEventListener('focus', onWindowFocus)
    document.addEventListener('visibilitychange', onWindowFocus)

    return () => {
      if (realtimeSyncTimerRef.current) clearTimeout(realtimeSyncTimerRef.current)
      window.clearInterval(interval)
      window.removeEventListener('focus', onWindowFocus)
      document.removeEventListener('visibilitychange', onWindowFocus)
      void supabase.removeChannel(ch)
    }
  }, [currentUser, fetchTelemetry])

  useEffect(() => {
    if (!isResponsible || typeof window === 'undefined') return
    const onModeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<GuardianModeChangeDetail>).detail
      guardianSyncSeqRef.current += 1
      setGuardianStatus(prev =>
        prev
          ? {
              ...prev,
              isGuardianPlayMode: Boolean(detail?.enabled),
              isGuardianReadOnly: !detail?.enabled,
              activeAlunoId: detail?.alunoId || prev.activeAlunoId,
            }
          : prev
      )
      void syncGuardianStatus()
      void fetchTelemetry(true)
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onModeChange)
  }, [isResponsible, syncGuardianStatus, fetchTelemetry])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onHudRefresh = () => {
      void fetchTelemetry(true)
    }
    window.addEventListener(PLAY_HUD_REFRESH_EVENT, onHudRefresh)
    return () => window.removeEventListener(PLAY_HUD_REFRESH_EVENT, onHudRefresh)
  }, [fetchTelemetry])

  // Persist and restore active game context so shared pages (Avatar, Missões, Ranking, Histórico)
  // keep the active game's sidebar links until the user clicks "Jogos" (/impacto-play).
  useLayoutEffect(() => {
    setStoredGame(prev => {
      const base = prev ?? readStoredPlayGame()
      const next = resolveNextStoredGameContext(base, pathname, {
        disabled: effectiveResponsibleReadOnly,
      })
      writeStoredPlayGame(next)
      return next
    })
  }, [pathname, effectiveResponsibleReadOnly])

  const activeGame: PlayGameContext | null =
    effectiveResponsibleReadOnly || isHubRoot ? null : (routeGame ?? storedGame)

  const clearActiveGameContext = useCallback(() => {
    writeStoredPlayGame(null)
    setStoredGame(null)
  }, [])

  // Close mobile drawer when route changes or viewport expands to desktop
  useEffect(() => {
    setIsDrawerOpen(false)
    setCollapsedTooltip(null)
  }, [pathname, isMobile])

  // Sync Snake lobby section state when on /impacto-play/snake
  const urlSnakeTabParam = isSnakeLobby ? searchParams?.get('tab') : null
  useEffect(() => {
    if (!isSnakeLobby) {
      setSnakeLobbyMeta({ openRoomsCount: 0, claimableMissionsCount: 0, quickPlayLoading: false })
      return
    }
    setActiveSnakeTab(normalizeSnakeLobbyTab(urlSnakeTabParam))
  }, [isSnakeLobby, urlSnakeTabParam])

  useEffect(() => {
    if (!isSnakeLobby || typeof window === 'undefined') return
    const onSnakeSync = (ev: Event) => {
      const detail = (ev as CustomEvent<SnakeLobbySyncPayload>).detail
      if (!detail) return
      if (detail.activeTab) {
        setActiveSnakeTab(normalizeSnakeLobbyTab(detail.activeTab))
      }
      if (
        typeof detail.openRoomsCount === 'number' ||
        typeof detail.claimableMissionsCount === 'number' ||
        typeof detail.quickPlayLoading === 'boolean' ||
        typeof detail.activePowersCount === 'number' ||
        typeof detail.powerDurationSec === 'number' ||
        typeof detail.hasPowersGuideContent === 'boolean'
      ) {
        setSnakeLobbyMeta(prev => ({
          openRoomsCount:
            typeof detail.openRoomsCount === 'number' ? detail.openRoomsCount : prev.openRoomsCount,
          claimableMissionsCount:
            typeof detail.claimableMissionsCount === 'number'
              ? detail.claimableMissionsCount
              : prev.claimableMissionsCount,
          quickPlayLoading:
            typeof detail.quickPlayLoading === 'boolean'
              ? detail.quickPlayLoading
              : prev.quickPlayLoading,
          activePowersCount:
            typeof detail.activePowersCount === 'number'
              ? detail.activePowersCount
              : prev.activePowersCount,
          powerDurationSec:
            typeof detail.powerDurationSec === 'number'
              ? detail.powerDurationSec
              : prev.powerDurationSec,
          hasPowersGuideContent:
            typeof detail.hasPowersGuideContent === 'boolean'
              ? detail.hasPowersGuideContent
              : prev.hasPowersGuideContent,
        }))
      }
    }
    window.addEventListener(SNAKE_LOBBY_SYNC_EVENT, onSnakeSync)
    return () => window.removeEventListener(SNAKE_LOBBY_SYNC_EVENT, onSnakeSync)
  }, [isSnakeLobby])

  const handleSelectSnakeTab = useCallback((tab: SnakeLobbyTab) => {
    playSfx.click()
    setActiveSnakeTab(tab)
    dispatchSnakeTabSelect(tab, { scroll: true })
  }, [])

  // Sync Geo lobby section state when on /impacto-play/geo
  const urlGeoTabParam = isGeoLobby ? searchParams?.get('tab') : null
  useEffect(() => {
    if (!isGeoLobby) {
      setGeoLobbyMeta({})
      return
    }
    setActiveGeoTab(normalizeGeoLobbyTab(urlGeoTabParam))
  }, [isGeoLobby, urlGeoTabParam])

  useEffect(() => {
    if (!isGeoLobby || typeof window === 'undefined') return
    const onGeoSync = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ activeTab?: GeoLobbyTab; openRoomsCount?: number }>
      ).detail
      if (!detail) return
      if (detail.activeTab) {
        setActiveGeoTab(normalizeGeoLobbyTab(detail.activeTab))
      }
      if (typeof detail.openRoomsCount === 'number') {
        setGeoLobbyMeta(prev => ({
          ...prev,
          openRoomsCount: detail.openRoomsCount,
        }))
      }
    }
    window.addEventListener(GEO_LOBBY_SYNC_EVENT, onGeoSync)
    return () => window.removeEventListener(GEO_LOBBY_SYNC_EVENT, onGeoSync)
  }, [isGeoLobby])

  const handleSelectGeoTab = useCallback((tab: GeoLobbyTab) => {
    playSfx.click()
    setActiveGeoTab(tab)
    dispatchGeoTabSelect(tab)
  }, [])

  // Keep active portal centered in the horizontal mobile dock
  const updateMobileScrollIndicators = useCallback(() => {
    const el = mobileRailRef.current
    if (!el) return
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth)
    const left = el.scrollLeft > 8
    const right = maxScroll - el.scrollLeft > 8
    const thumbRatio = el.scrollWidth > 0 ? Math.min(1, el.clientWidth / el.scrollWidth) : 1
    const progress = maxScroll > 0 ? Math.min(1, Math.max(0, el.scrollLeft / maxScroll)) : 0
    setMobileScrollState(prev =>
      prev.left === left &&
      prev.right === right &&
      Math.abs(prev.progress - progress) < 0.02 &&
      Math.abs(prev.thumbRatio - thumbRatio) < 0.02
        ? prev
        : { left, right, progress, thumbRatio }
    )
  }, [])

  const scrollMobileRailBy = useCallback(
    (deltaX: number) => {
      const el = mobileRailRef.current
      if (!el) return
      playSfx.click()
      el.scrollBy({ left: deltaX, behavior: reducedMotion ? 'auto' : 'smooth' })
    },
    [reducedMotion]
  )

  useEffect(() => {
    if (!isMobile) return
    const el = mobileRailRef.current
    if (!el) return
    updateMobileScrollIndicators()
    const observer = new ResizeObserver(() => updateMobileScrollIndicators())
    observer.observe(el)
    if (mobileRailContentRef.current) {
      observer.observe(mobileRailContentRef.current)
    }
    return () => observer.disconnect()
  }, [isMobile, pathname, activeGame, effectiveResponsibleReadOnly, isStaff, isAdmin, updateMobileScrollIndicators])

  useEffect(() => {
    if (!isMobile) return
    const timer = window.setTimeout(() => {
      activeMobileLinkRef.current?.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      })
      window.setTimeout(updateMobileScrollIndicators, 260)
    }, 60)
    return () => window.clearTimeout(timer)
  }, [isMobile, pathname, activeGame, activeSnakeTab, activeGeoTab, reducedMotion, updateMobileScrollIndicators])

  const handleToggleGuardianPlayMode = async () => {
    if (!isResponsible || switchingGuardianMode) return
    const nextEnable = !guardianPlayMode
    setSwitchingGuardianMode(true)
    try {
      const targetId = searchParams?.get('alunoId') || guardianStatus?.activeAlunoId || currentUser?.aluno_id
      await setGuardianPlayMode({
        enabled: nextEnable,
        alunoId: targetId ? String(targetId) : undefined,
        espelharResponsavelId: playCtx.mirrorResponsavelId || undefined,
      })
      if (nextEnable) {
        playSfx.power()
        toast.success(`Visão de aluno ativada! Bora jogar com ${activeStudentFirstName}!`)
        router.refresh()
      } else {
        playSfx.click()
        clearActiveGameContext()
        toast.info('Visão Família restaurada.')
        if (isStudentOnlyPlayRoute(pathname)) {
          router.replace(withAlunoParam('/impacto-play'))
        } else {
          router.refresh()
        }
      }
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível alternar o modo.')
    } finally {
      setSwitchingGuardianMode(false)
    }
  }

  const activeMirroredDisplayName =
    playCtx.isMirror && !effectiveRejectedMirror
      ? playCtx.mirrorMode === 'guardian'
        ? guardianStatus?.mirrorGuardianName || 'Responsável'
        : telemetry?.profile?.display_name || 'Estudante'
      : currentUser?.nome || 'Usuário'

  const activeMirroredRoleLabel =
    playCtx.isMirror && !effectiveRejectedMirror
      ? playCtx.mirrorMode === 'guardian'
        ? 'Espelhando • Responsável'
        : 'Espelhando • Aluno'
      : isResponsible && !isFamilyOrStudent(currentUser)
        ? 'Família • Responsável'
        : currentUserPerfil || currentUser?.cargo || 'Estudante'

  const hudDisplayNameFallback =
    playCtx.isMirror && !effectiveRejectedMirror
      ? telemetry?.profile?.display_name || guardianStatus?.displayName || 'Estudante'
      : currentUser?.nome || 'Jogador'

  const agendaReturnHref = buildAgendaReturnHref({
    alunoId: isFamily ? alunoParam : '',
    mirrorMode: isFamily && !effectiveRejectedMirror ? playCtx.mirrorMode : null,
    espelharResponsavelId: isFamily && !effectiveRejectedMirror ? playCtx.mirrorResponsavelId : '',
    user: currentUser,
  })

  const navItems: NavItem[] = effectiveResponsibleReadOnly
    ? [
        { label: 'Resumo do Filho', shortLabel: 'Resumo', href: '/impacto-play', icon: <Users size={19} /> },
        { label: 'Ranking Escolar', shortLabel: 'Ranking', href: '/impacto-play/ranking', icon: <Trophy size={19} /> },
        { label: 'Duelos', shortLabel: 'Duelos', href: '/impacto-play/duelos', icon: <Swords size={19} /> },
        { label: 'Histórico', shortLabel: 'Histórico', href: '/impacto-play/historico', icon: <History size={19} /> },
        { label: 'Missões & Troféus', shortLabel: 'Troféus', href: '/impacto-play/missoes', icon: <Target size={19} /> },
      ]
    : isStaff
      ? [
          { label: 'Hub dos Jogos', shortLabel: 'Jogos', href: '/impacto-play', icon: <LayoutGrid size={19} /> },
          { label: 'Banco de Questões', shortLabel: 'Banco', href: '/impacto-play/banco', icon: <Library size={19} /> },
          { label: 'Arena Kahoot (Turma)', shortLabel: 'Kahoot', href: '/impacto-play/professor', icon: <Tv size={19} /> },
          { label: 'Entrar por PIN', shortLabel: 'Salas', href: '/impacto-play/arena', icon: <Zap size={19} /> },
          { label: 'Ranking Escolar', shortLabel: 'Ranking', href: '/impacto-play/ranking', icon: <Trophy size={19} /> },
          { label: 'Histórico das Salas', shortLabel: 'Histórico', href: '/impacto-play/historico', icon: <History size={19} /> },
          ...(isAdmin
            ? [{ label: 'Configurações', shortLabel: 'Config.', href: '/impacto-play/configuracoes', icon: <Settings size={19} /> }]
            : []),
        ]
      : [
          { label: 'Hub dos Jogos', shortLabel: 'Jogos', href: '/impacto-play', icon: <LayoutGrid size={19} /> },
          { label: 'Capivara & Loja', shortLabel: 'Avatar', href: '/impacto-play/avatar', icon: <Sparkles size={19} /> },
          { label: 'Missões', shortLabel: 'Missões', href: '/impacto-play/missoes', icon: <Target size={19} /> },
          { label: 'Ranking', shortLabel: 'Ranking', href: '/impacto-play/ranking', icon: <Trophy size={19} /> },
          { label: 'Histórico', shortLabel: 'Histórico', href: '/impacto-play/historico', icon: <History size={19} /> },
        ]

  const showQuizNav = !effectiveResponsibleReadOnly && !isStaff && activeGame === 'quiz'
  const showSnakeNav = !effectiveResponsibleReadOnly && activeGame === 'snake'
  const showGeoGuessNav = !effectiveResponsibleReadOnly && activeGame === 'geoguess'

  const geoOpenRoomsCount =
    isGeoLobby && typeof geoLobbyMeta.openRoomsCount === 'number'
      ? geoLobbyMeta.openRoomsCount
      : (telemetry?.openGeoGuessRoomsCount ?? 0)

  const geoTabIcons: Record<GeoLobbyTab, React.ReactNode> = {
    salas: <Users size={19} />,
    passaporte: <BookOpen size={19} />,
    poderes: <Sparkles size={19} />,
    torneios: <Trophy size={19} />,
    dicas: <Lightbulb size={19} />,
  }

  const geoGuessNavItems: NavItem[] = showGeoGuessNav
    ? [
        ...GEO_LOBBY_TABS.map<NavItem>(tab => {
          const isRoomsTab = tab.id === 'salas'
          return {
            key: `geo:${tab.id}`,
            label: tab.title,
            shortLabel: tab.shortLabel,
            href: `/impacto-play/geo?tab=${tab.id}`,
            icon: geoTabIcons[tab.id],
            subtitle: isRoomsTab && geoOpenRoomsCount > 0
              ? `${geoOpenRoomsCount} ${geoOpenRoomsCount === 1 ? 'sala aberta agora' : 'salas abertas agora'}`
              : tab.defaultSubtitle,
            accent: tab.accent,
            badgeKey: isRoomsTab ? 'geoRooms' : undefined,
            badgeCountOverride: isRoomsTab ? geoOpenRoomsCount : 0,
            isActiveOverride: isGeoLobby && activeGeoTab === tab.id,
            onClickOverride: e => {
              if (isGeoLobby) {
                e.preventDefault()
                handleSelectGeoTab(tab.id)
              } else {
                playSfx.click()
                setActiveGeoTab(tab.id)
              }
            },
          }
        }),
        ...(isStaff
          ? [{ key: 'geo:admin', label: 'Admin Geo', shortLabel: 'Admin', href: '/impacto-play/geo/admin', icon: <Settings size={19} />, accent: 'amber' as PlayPortalAccent }]
          : []),
      ]
    : []

  const quizNavItems: NavItem[] = showQuizNav
    ? [
        { label: 'Início Quiz', shortLabel: 'Quiz', href: '/impacto-play/quiz', icon: <Gamepad2 size={19} /> },
        { label: 'Arena 1v1 / Turma', shortLabel: 'Arena', href: '/impacto-play/arena', icon: <Tv size={19} /> },
        { label: 'Treino Solo', shortLabel: 'Solo', href: '/impacto-play/solo', icon: <Zap size={19} /> },
        { label: 'Duelos & Tiers', shortLabel: 'Duelos', href: '/impacto-play/duelos', icon: <Swords size={19} /> },
      ]
    : []

  const snakeOpenRoomsCount = isSnakeLobby
    ? snakeLobbyMeta.openRoomsCount
    : (telemetry?.openSnakeRoomsCount ?? 0)

  const snakeActivePowersCount =
    typeof snakeLobbyMeta.activePowersCount === 'number'
      ? snakeLobbyMeta.activePowersCount
      : telemetry?.snakeActivePowersCount
  const snakePowerDurationSec =
    typeof snakeLobbyMeta.powerDurationSec === 'number'
      ? snakeLobbyMeta.powerDurationSec
      : telemetry?.snakePowerDurationSec
  const snakeHasPowersGuideContent =
    typeof snakeLobbyMeta.hasPowersGuideContent === 'boolean'
      ? snakeLobbyMeta.hasPowersGuideContent
      : telemetry?.snakeHasPowersGuideContent !== false

  const buildSnakeTabNavItem = (tab: (typeof SNAKE_LOBBY_TABS)[number]): NavItem => {
    const isHomeTab = tab.id === 'jogar'
    const isRoomsTab = tab.id === 'salas'
    const isPowersTab = tab.id === 'poderes'
    const powersTabMeta = isPowersTab
      ? getSnakePowersTabMeta({
          activePowersCount: snakeActivePowersCount,
          powerDurationSec: snakePowerDurationSec,
        })
      : null
    return {
      key: `snake:${tab.id}`,
      label: isHomeTab ? 'Início' : isRoomsTab ? 'Salas' : powersTabMeta ? powersTabMeta.title : tab.title,
      shortLabel: isHomeTab ? 'Início' : isRoomsTab ? 'Salas' : powersTabMeta ? powersTabMeta.shortLabel : tab.shortLabel,
      href: `/impacto-play/snake?tab=${tab.id}`,
      icon: <SnakeTabIcon tabId={tab.id} size={19} />,
      subtitle: isHomeTab
        ? 'Prévia e desempenho'
        : isRoomsTab
          ? snakeOpenRoomsCount > 0
            ? `${snakeOpenRoomsCount} ${snakeOpenRoomsCount === 1 ? 'sala aberta agora' : 'salas abertas agora'}`
            : 'Arena, PIN e criar sala'
          : getSnakeLobbyTabSubtitle(tab, {
              openRoomsCount: snakeOpenRoomsCount,
              activePowersCount: snakeActivePowersCount,
              powerDurationSec: snakePowerDurationSec,
            }),
      accent: tab.accent,
      badgeKey: isRoomsTab ? 'snakeRooms' : undefined,
      badgeCountOverride: isRoomsTab ? snakeOpenRoomsCount : 0,
      isActiveOverride: isSnakeLobby && activeSnakeTab === tab.id,
      onClickOverride: e => {
        if (isSnakeLobby) {
          e.preventDefault()
          handleSelectSnakeTab(tab.id)
        } else {
          playSfx.click()
          setActiveSnakeTab(tab.id)
        }
      },
    }
  }

  const snakeSidebarTabs = SNAKE_LOBBY_TABS.filter(
    tab => tab.id !== 'missoes' && (tab.id !== 'poderes' || snakeHasPowersGuideContent)
  )
  const homeSnakeTab = snakeSidebarTabs.find(tab => tab.id === 'jogar')
  const salasSnakeTab = snakeSidebarTabs.find(tab => tab.id === 'salas')
  const otherSnakeTabs = snakeSidebarTabs.filter(
    tab => tab.id !== 'jogar' && tab.id !== 'salas'
  )

  const snakeNavItems: NavItem[] = showSnakeNav
    ? [
        ...(homeSnakeTab ? [buildSnakeTabNavItem(homeSnakeTab)] : []),
        {
          key: 'snake:quick-play',
          label: snakeLobbyMeta.quickPlayLoading ? 'Conectando...' : 'Partida Rápida',
          shortLabel: snakeLobbyMeta.quickPlayLoading ? 'Entrando' : 'Rápida',
          href: '/impacto-play/snake?quick=1',
          icon: snakeLobbyMeta.quickPlayLoading ? (
            <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          ) : (
            <Play size={18} fill="currentColor" aria-hidden="true" />
          ),
          subtitle: 'Arena Global rápida',
          accent: 'emerald',
          featured: true,
          isBusy: snakeLobbyMeta.quickPlayLoading,
          isActiveOverride: false,
          onClickOverride: e => {
            if (isSnakeLobby) {
              e.preventDefault()
              if (snakeLobbyMeta.quickPlayLoading) return
              playSfx.power()
              dispatchSnakeQuickPlay()
            } else {
              playSfx.power()
            }
          },
        },
        ...(salasSnakeTab ? [buildSnakeTabNavItem(salasSnakeTab)] : []),
        ...otherSnakeTabs.map(buildSnakeTabNavItem),
      ]
    : []

  const getBadgeCount = (badgeKey?: SidebarBadgeKey): number => {
    if (!telemetry || !badgeKey) return 0
    if (badgeKey === 'openRooms') return telemetry.openRoomsCount
    if (badgeKey === 'pendingDuels') return telemetry.pendingDuelsCount
    if (badgeKey === 'claimableMissions') return telemetry.claimableMissionsCount
    if (badgeKey === 'snakeRooms') return snakeOpenRoomsCount
    if (badgeKey === 'geoRooms') return geoOpenRoomsCount
    return 0
  }

  const toggleMute = () => {
    const next = !muted
    setPlayMuted(next)
    setMuted(next)
    if (!next) playSfx.click()
  }

  const toggleCollapsed = () => {
    playSfx.click()
    setCollapsed(prev => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? '1' : '0')
      } catch {}
      return next
    })
    setCollapsedTooltip(null)
  }

  const handleLogout = async () => {
    setIsLoggingOut(true)
    clearActiveGameContext()
    try {
      await performLogout()
    } catch {
      window.location.replace('/login')
    }
  }

  const isRouteActive = (href: string) =>
    pathname === href || (href !== '/impacto-play' && pathname.startsWith(href))

  const getMobileBadgeToneClass = (badgeKey?: SidebarBadgeKey) => {
    if (badgeKey === 'openRooms') return 'bg-rose-500 border-rose-200/70 text-white'
    if (badgeKey === 'claimableMissions') return 'bg-emerald-500 border-emerald-200/70 text-slate-950'
    if (badgeKey === 'snakeRooms' || badgeKey === 'geoRooms') return 'bg-emerald-500 border-emerald-200/80 text-slate-950'
    if (badgeKey === 'snakeMissions') return 'bg-amber-400 border-amber-200/80 text-slate-950'
    return 'bg-fuchsia-500 border-fuchsia-200/70 text-white'
  }

  if (isMobile) {
    activeMobileLinkRef.current = null

    const renderMobileNavItem = (item: NavItem) => {
      const targetHref = withAlunoParam(item.href)
      const isActive = item.isActiveOverride ?? isRouteActive(item.href)
      const meta = getPortalMeta(item.href, {
        isStaff,
        isFamilyReadOnly: effectiveResponsibleReadOnly,
      })
      const accent = item.accent ?? meta.accent
      const tokens = ACCENT_TOKENS[accent]
      const badgeKey = item.badgeKey ?? meta.badgeKey
      const badgeCount = item.badgeCountOverride ?? getBadgeCount(badgeKey)

      return (
        <Link
          key={item.key || item.href}
          ref={
            isActive
              ? el => {
                  activeMobileLinkRef.current = el
                }
              : undefined
          }
          href={targetHref}
          aria-current={isActive ? 'page' : undefined}
          onClick={e => {
            if (item.onClickOverride) {
              item.onClickOverride(e)
              return
            }
            playSfx.click()
            if (item.href === '/impacto-play') {
              clearActiveGameContext()
            }
          }}
          className={cn(
            'relative shrink-0 min-w-[58px] min-h-[50px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-300',
            item.featured
              ? 'play-power-sheen min-w-[68px] px-2.5 bg-gradient-to-b from-emerald-400 via-cyan-400 to-sky-400 text-slate-950 border border-emerald-100/80 shadow-[0_8px_22px_-6px_rgba(34,211,238,0.8)]'
              : isActive
                ? tokens.mobileGlow
                : 'text-slate-400 hover:text-slate-200'
          )}
        >
          {isActive && !item.featured && (
            <motion.span
              layoutId="play-mobile-dock-pill"
              transition={
                reducedMotion ? { duration: 0.1 } : { type: 'spring', stiffness: 440, damping: 32 }
              }
              aria-hidden="true"
              className={cn(
                'absolute inset-0 rounded-2xl bg-gradient-to-b border',
                tokens.pillBg,
                tokens.pillBorder,
                tokens.pillGlow
              )}
            />
          )}

          <motion.span
            animate={
              isActive && !reducedMotion ? { y: -1.5, scale: 1.08 } : { y: 0, scale: 1 }
            }
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            className="relative z-10 flex items-center justify-center"
          >
            {item.icon}
            {item.featured && !item.isBusy && (
              <span
                aria-hidden="true"
                className="absolute -top-0.5 -right-1.5 w-2 h-2 rounded-full bg-slate-950/90 ring-2 ring-emerald-200/90 animate-pulse"
              />
            )}
            {badgeCount > 0 && (
              <span
                aria-label={getBadgeDescription(badgeKey, badgeCount)}
                title={getBadgeDescription(badgeKey, badgeCount)}
                className={cn(
                  'play-badge-trim absolute -top-1.5 -right-2.5 min-w-[17px] h-[17px] px-1 rounded-full text-[9px] font-black flex items-center justify-center shadow tabular-nums border',
                  getMobileBadgeToneClass(badgeKey)
                )}
              >
                {formatBadgeCount(badgeCount)}
              </span>
            )}
          </motion.span>
          <span
            className={cn(
              'relative z-10 text-[10px] leading-none tracking-tight whitespace-nowrap',
              item.featured ? 'font-black text-slate-950' : 'font-extrabold'
            )}
          >
            {item.shortLabel}
          </span>
        </Link>
      )
    }

    return (
      <>
        {isLoggingOut && (
          <div className="fixed inset-0 z-[99999] bg-slate-950/80 backdrop-blur-md flex flex-col items-center justify-center gap-3">
            <Loader2 className="animate-spin text-violet-400" size={40} />
            <span className="text-white font-bold text-sm">Saindo...</span>
          </div>
        )}

        {/* Floating Mobile Arcade Dock — ALL view links horizontally scrollable + pinned Menu button */}
        <nav
          aria-label="Navegação Impacto Play"
          className="fixed bottom-0 inset-x-0 z-[90] md:hidden pointer-events-none"
          style={{
            paddingLeft: 'max(10px, env(safe-area-inset-left, 0px))',
            paddingRight: 'max(10px, env(safe-area-inset-right, 0px))',
            paddingBottom: 'max(8px, env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div className="play-mobile-dock pointer-events-auto mx-auto max-w-xl rounded-[1.5rem] p-1.5 relative flex items-center gap-1.5 overflow-hidden">
            {/* Subtle top laser highlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-violet-300/60 to-transparent"
            />

            {/* Horizontally scrollable rail containing ALL links of the current view + edge indicators */}
            <div className="relative flex-1 min-w-0">
              <div
                ref={mobileRailRef}
                onScroll={updateMobileScrollIndicators}
                className="overflow-x-auto no-scrollbar play-scroll-fade"
              >
                <div ref={mobileRailContentRef} className="flex items-center gap-1 px-1 w-max min-w-full">
                  {snakeNavItems.length > 0 && (
                    <>
                      {snakeNavItems.map(renderMobileNavItem)}
                      <div aria-hidden="true" className="w-px h-7 bg-white/15 mx-1 shrink-0" />
                    </>
                  )}

                  {geoGuessNavItems.length > 0 && (
                    <>
                      {geoGuessNavItems.map(renderMobileNavItem)}
                      <div aria-hidden="true" className="w-px h-7 bg-white/15 mx-1 shrink-0" />
                    </>
                  )}

                  {quizNavItems.length > 0 && (
                    <>
                      {quizNavItems.map(renderMobileNavItem)}
                      <div aria-hidden="true" className="w-px h-7 bg-white/15 mx-1 shrink-0" />
                    </>
                  )}

                  {navItems.map(renderMobileNavItem)}
                </div>
              </div>

              {/* Left more-links indicator */}
              <AnimatePresence>
                {mobileScrollState.left && (
                  <motion.div
                    initial={reducedMotion ? false : { opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, x: -6 }}
                    transition={{ duration: 0.18 }}
                    className="pointer-events-none absolute inset-y-0 left-0 z-20 flex items-center pl-0.5 pr-4 bg-gradient-to-r from-[#090d22] via-[#090d22]/80 to-transparent"
                  >
                    <button
                      type="button"
                      onClick={() => scrollMobileRailBy(-150)}
                      aria-label="Ver links anteriores à esquerda"
                      className="pointer-events-auto w-6 h-8 rounded-full bg-[#11193b]/95 border border-cyan-300/45 text-cyan-200 flex items-center justify-center shadow-[0_0_14px_rgba(34,211,238,0.45)] active:scale-90 cursor-pointer"
                    >
                      <motion.span
                        animate={reducedMotion ? undefined : { x: [0, -2, 0] }}
                        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                        className="flex items-center justify-center"
                      >
                        <ChevronLeft size={14} strokeWidth={2.75} />
                      </motion.span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Right more-links indicator */}
              <AnimatePresence>
                {mobileScrollState.right && (
                  <motion.div
                    initial={reducedMotion ? false : { opacity: 0, x: 6 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reducedMotion ? undefined : { opacity: 0, x: 6 }}
                    transition={{ duration: 0.18 }}
                    className="pointer-events-none absolute inset-y-0 right-0 z-20 flex items-center pr-0.5 pl-4 bg-gradient-to-l from-[#090d22] via-[#090d22]/80 to-transparent"
                  >
                    <button
                      type="button"
                      onClick={() => scrollMobileRailBy(150)}
                      aria-label="Ver mais links à direita"
                      className="pointer-events-auto w-6 h-8 rounded-full bg-[#11193b]/95 border border-violet-300/50 text-violet-100 flex items-center justify-center shadow-[0_0_14px_rgba(139,92,246,0.55)] active:scale-90 cursor-pointer"
                    >
                      <motion.span
                        animate={reducedMotion ? undefined : { x: [0, 2, 0] }}
                        transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                        className="flex items-center justify-center"
                      >
                        <ChevronRight size={14} strokeWidth={2.75} />
                      </motion.span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Horizontal scroll progress track */}
              {(mobileScrollState.left || mobileScrollState.right) && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none mx-auto mt-1 h-[2.5px] w-16 rounded-full bg-white/10 overflow-hidden"
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-cyan-300 transition-[margin] duration-100"
                    style={{
                      width: `${Math.max(24, Math.round(mobileScrollState.thumbRatio * 100))}%`,
                      marginLeft: `${Math.round(
                        mobileScrollState.progress * (100 - Math.max(24, Math.round(mobileScrollState.thumbRatio * 100)))
                      )}%`,
                    }}
                  />
                </div>
              )}
            </div>

            {/* Pinned Right Menu Button (HUD, Co-op, Som, Agenda/Módulos, Sair) */}
            <div className="shrink-0 pl-1.5 border-l border-white/10">
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  setIsDrawerOpen(true)
                }}
                aria-haspopup="dialog"
                aria-expanded={isDrawerOpen}
                aria-label="Abrir menu do jogador e controles"
                className={cn(
                  'relative min-w-[54px] min-h-[50px] rounded-2xl flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 cursor-pointer transition-colors active:scale-95 focus-visible:outline-2 focus-visible:outline-cyan-300',
                  isDrawerOpen
                    ? 'text-cyan-200 bg-gradient-to-b from-cyan-500/26 via-violet-500/16 to-fuchsia-500/12 border border-cyan-300/45 shadow-[0_8px_24px_-8px_rgba(34,211,238,0.55)]'
                    : 'text-slate-200 hover:text-white bg-white/[0.04] border border-white/10'
                )}
              >
                <span className="relative z-10 flex items-center justify-center">
                  {telemetry?.profile && !isStaff ? (
                    <span className="w-[22px] h-[22px] rounded-lg ring-1 ring-white/35 bg-slate-900 flex items-center justify-center relative">
                      <AvatarComposer
                        avatarUrl={telemetry.profile.selected_avatar_url}
                        backgroundUrl={telemetry.profile.selected_background_url}
                        borderUrl={telemetry.profile.selected_border_url}
                        stickerUrls={[]}
                        passivePowerIds={telemetry.profile.equipped_passive_powers || []}
                        size="xs"
                        animate={false}
                        className="!w-full !h-full !rounded-lg !shadow-none !ring-0"
                      />
                    </span>
                  ) : (
                    <LayoutGrid size={19} />
                  )}
                </span>
                <span className="relative z-10 text-[10px] font-extrabold leading-none tracking-tight whitespace-nowrap">
                  Menu
                </span>
              </button>
            </div>
          </div>
        </nav>

        <PlayCommandDrawer
          open={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          withAlunoParam={withAlunoParam}
          telemetry={telemetry}
          isStaff={isStaff}
          isAdmin={isAdmin}
          isFamily={isFamily}
          isResponsible={isResponsible}
          effectiveResponsibleReadOnly={effectiveResponsibleReadOnly}
          guardianPlayMode={guardianPlayMode}
          guardianAccessEnabled={guardianStatus?.guardianAccessEnabled !== false}
          switchingGuardianMode={switchingGuardianMode}
          activeStudentFirstName={activeStudentFirstName}
          displayNameFallback={hudDisplayNameFallback}
          muted={muted}
          onToggleMute={toggleMute}
          onToggleGuardianMode={handleToggleGuardianPlayMode}
          agendaReturnHref={agendaReturnHref}
          onOpenModules={() => setIsTrocarModuloOpen(true)}
          onLogout={handleLogout}
          isLoggingOut={isLoggingOut}
        />

        {!isFamily && (
          <TrocarModuloModal isOpen={isTrocarModuloOpen} onClose={() => setIsTrocarModuloOpen(false)} />
        )}
      </>
    )
  }

  // Group items into clean game sections when expanded
  const firstSectionLabel = isStaff
    ? 'Estúdio Docente'
    : effectiveResponsibleReadOnly
      ? 'Acompanhamento'
      : 'Jogos'
  const secondSectionLabel = isStaff
    ? 'Liga & Gestão'
    : effectiveResponsibleReadOnly
      ? 'Desempenho'
      : 'Progresso & Liga'

  const primarySectionItems = navItems.filter(item => {
    const meta = getPortalMeta(item.href, {
      isStaff,
      isFamilyReadOnly: effectiveResponsibleReadOnly,
    })
    return meta.section === 'play' || meta.section === 'studio'
  })

  const secondarySectionItems = navItems.filter(item => {
    const meta = getPortalMeta(item.href, {
      isStaff,
      isFamilyReadOnly: effectiveResponsibleReadOnly,
    })
    return meta.section === 'progress' || meta.section === 'manage'
  })

  const renderDesktopNavItem = (item: NavItem) => {
    const targetHref = withAlunoParam(item.href)
    const isActive = item.isActiveOverride ?? isRouteActive(item.href)
    const meta = getPortalMeta(item.href, {
      isStaff,
      isFamilyReadOnly: effectiveResponsibleReadOnly,
    })
    const accent = item.accent ?? meta.accent
    const subtitle = item.subtitle ?? meta.subtitle
    const tokens = ACCENT_TOKENS[accent]
    const badgeKey = item.badgeKey ?? meta.badgeKey
    const badgeCount = item.badgeCountOverride ?? getBadgeCount(badgeKey)

    const desktopBadgeClass =
      badgeKey === 'openRooms'
        ? 'bg-rose-500/25 border-rose-400/60 text-rose-200 shadow-[0_0_12px_rgba(244,63,94,0.35)]'
        : badgeKey === 'claimableMissions' || badgeKey === 'snakeRooms' || badgeKey === 'geoRooms'
          ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
          : badgeKey === 'snakeMissions'
            ? 'bg-amber-500/25 border-amber-400/60 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
            : 'bg-fuchsia-500/25 border-fuchsia-400/60 text-fuchsia-200 shadow-[0_0_12px_rgba(217,70,239,0.35)]'

    const desktopBadgeDotClass =
      badgeKey === 'openRooms'
        ? 'bg-rose-400'
        : badgeKey === 'claimableMissions' || badgeKey === 'snakeRooms' || badgeKey === 'geoRooms'
          ? 'bg-emerald-400'
          : badgeKey === 'snakeMissions'
            ? 'bg-amber-400'
            : 'bg-fuchsia-400'

    return (
      <Link
        key={item.key || item.href}
        href={targetHref}
        aria-current={isActive ? 'page' : undefined}
        aria-label={collapsed ? item.label : undefined}
        onClick={e => {
          if (item.onClickOverride) {
            item.onClickOverride(e)
            return
          }
          playSfx.click()
          if (item.href === '/impacto-play') {
            clearActiveGameContext()
          }
        }}
        onMouseEnter={e => {
          if (!collapsed) return
          const rect = e.currentTarget.getBoundingClientRect()
          setCollapsedTooltip({
            label: item.label,
            subtitle,
            badgeCount,
            badgeKey,
            top: rect.top + rect.height / 2,
            left: rect.right + 12,
          })
        }}
        onFocus={e => {
          if (!collapsed) return
          const rect = e.currentTarget.getBoundingClientRect()
          setCollapsedTooltip({
            label: item.label,
            subtitle,
            badgeCount,
            badgeKey,
            top: rect.top + rect.height / 2,
            left: rect.right + 12,
          })
        }}
        onMouseLeave={() => setCollapsedTooltip(null)}
        onBlur={() => setCollapsedTooltip(null)}
        className={cn(
          'play-deck-item group relative flex items-center gap-3 rounded-2xl transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300',
          collapsed ? 'justify-center p-2.5' : 'px-3 py-2.5',
          item.featured
            ? 'play-power-sheen bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400 hover:brightness-105 text-slate-950 border border-emerald-100/80 shadow-[0_12px_28px_-8px_rgba(34,211,238,0.72)] active:scale-[0.98]'
            : isActive
              ? 'text-white'
              : 'text-slate-300/85 hover:text-white hover:bg-white/[0.045] border border-transparent'
        )}
      >
        {isActive && !item.featured && (
          <motion.span
            layoutId="play-sidebar-active-pill"
            transition={reducedMotion ? { duration: 0.1 } : { type: 'spring', stiffness: 420, damping: 32 }}
            aria-hidden="true"
            className={cn(
              'absolute inset-0 rounded-2xl bg-gradient-to-r border',
              tokens.pillBg,
              tokens.pillBorder,
              tokens.pillGlow
            )}
          />
        )}

        {isActive && !collapsed && (
          <motion.span
            layoutId="play-sidebar-active-rail"
            transition={reducedMotion ? { duration: 0.1 } : { type: 'spring', stiffness: 440, damping: 32 }}
            aria-hidden="true"
            className={cn(
              'absolute left-1 top-1/2 -translate-y-1/2 w-1 h-7 rounded-full bg-gradient-to-b shadow-[0_0_12px_rgba(255,255,255,0.45)]',
              tokens.railGradient
            )}
          />
        )}

        <span
          className={cn(
            'relative z-10 w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6',
            item.featured
              ? 'bg-slate-950/15 border-slate-950/15 text-slate-950 shadow-inner'
              : isActive
                ? cn(tokens.iconBoxActive, tokens.iconTextActive)
                : 'bg-white/[0.04] border-white/10 text-slate-400 group-hover:text-white group-hover:border-white/20'
          )}
        >
          {item.icon}
          {collapsed && badgeCount > 0 && (
            <span
              aria-label={getBadgeDescription(badgeKey, badgeCount)}
              title={getBadgeDescription(badgeKey, badgeCount)}
              className={cn(
                'play-badge-trim absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[9px] font-black flex items-center justify-center border shadow tabular-nums',
                getMobileBadgeToneClass(badgeKey)
              )}
            >
              {formatBadgeCount(badgeCount)}
            </span>
          )}
        </span>

        {!collapsed && (
          <span className="relative z-10 flex-1 min-w-0">
            <span
              className={cn(
                'block text-[13px] leading-tight truncate',
                item.featured ? 'font-black text-slate-950' : 'font-extrabold'
              )}
            >
              {item.label}
            </span>
            <span
              className={cn(
                'block text-[10px] leading-tight truncate mt-0.5',
                item.featured
                  ? 'font-bold text-slate-900/80'
                  : isActive
                    ? 'font-semibold text-slate-200/85'
                    : 'font-semibold text-slate-400/85'
              )}
            >
              {subtitle}
            </span>
          </span>
        )}

        {!collapsed && item.featured && (
          <span className="relative z-10 shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950/20 border border-slate-950/15 text-[9px] font-black uppercase tracking-wider text-slate-950">
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-slate-950 animate-pulse shrink-0"
            />
            <span>{item.isBusy ? '...' : 'Jogar'}</span>
          </span>
        )}

        {!collapsed && badgeCount > 0 && (
          <span
            aria-label={getBadgeDescription(badgeKey, badgeCount)}
            title={getBadgeDescription(badgeKey, badgeCount)}
            className={cn(
              'play-badge-trim relative z-10 shrink-0 inline-flex items-center justify-center gap-1.5 min-w-[22px] h-[22px] px-2 rounded-full text-[10px] font-black tabular-nums border',
              desktopBadgeClass
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'w-1.5 h-1.5 rounded-full animate-pulse shrink-0',
                desktopBadgeDotClass
              )}
            />
            <span>{formatBadgeCount(badgeCount)}</span>
          </span>
        )}
      </Link>
    )
  }

  return (
    <>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 86 : 276 }}
        transition={
          reducedMotion
            ? { duration: 0.1 }
            : { type: 'spring', stiffness: 360, damping: 32 }
        }
        aria-label="Barra lateral Impacto Play"
        className="play-sidebar-shell hidden md:flex relative z-40 h-[100dvh] flex-col justify-between shrink-0 select-none"
      >
        {/* Ambient Cinematic Layers (GPU-only, clipped inside its own layer) */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="play-arena-grid-bg absolute inset-0 opacity-25" />
          <div
            className={cn(
              'play-aurora-orb absolute -top-20 -left-16 w-56 h-56 rounded-full blur-3xl transition-colors duration-500',
              guardianPlayMode
                ? 'bg-emerald-500/22'
                : effectiveResponsibleReadOnly
                  ? 'bg-cyan-500/20'
                  : isStaff
                    ? 'bg-indigo-500/22'
                    : 'bg-violet-600/24'
            )}
          />
          <div
            className={cn(
              'play-aurora-orb-delayed absolute -bottom-24 -right-14 w-56 h-56 rounded-full blur-3xl transition-colors duration-500',
              guardianPlayMode ? 'bg-cyan-500/18' : 'bg-pink-500/14'
            )}
          />
          {/* Right vertical energy rail beam */}
          <div className="absolute right-0 inset-y-0 w-px bg-gradient-to-b from-transparent via-white/10 to-transparent">
            <div className="play-sidebar-rail-beam w-px h-28 bg-gradient-to-b from-transparent via-cyan-300/80 to-transparent" />
          </div>
        </div>

        {/* Collapse Toggle Orb */}
        <motion.button
          type="button"
          whileHover={reducedMotion ? undefined : { scale: 1.1 }}
          whileTap={reducedMotion ? undefined : { scale: 0.92 }}
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          title={collapsed ? 'Expandir menu' : 'Recolher menu'}
          className="absolute -right-3.5 top-7 w-7 h-7 rounded-full bg-[#0d132b] border border-violet-400/40 text-slate-200 hover:text-cyan-200 hover:border-cyan-300/60 flex items-center justify-center shadow-[0_0_16px_rgba(139,92,246,0.45)] z-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        </motion.button>

        {/* Top Section: Brand + HUD + Guardian Switcher */}
        <div className="relative z-10 flex flex-col min-h-0 flex-1">
          {/* Brand Console Header */}
          <div className={cn('border-b border-white/8 flex items-center justify-between gap-2.5', collapsed ? 'p-3.5 justify-center' : 'px-4 py-4')}>
            <Link
              href={withAlunoParam('/impacto-play')}
              onClick={() => {
                playSfx.click()
                clearActiveGameContext()
              }}
              className="group flex items-center gap-3 min-w-0 focus-visible:outline-2 focus-visible:outline-cyan-300 rounded-2xl"
            >
              <div className="relative w-11 h-11 rounded-2xl p-[1.5px] shrink-0 overflow-hidden shadow-lg shadow-violet-600/35">
                <div
                  aria-hidden="true"
                  className="play-console-aura-spin absolute inset-[-40%] bg-[conic-gradient(from_0deg,#8b5cf6,#ec4899,#22d3ee,#8b5cf6)] opacity-85"
                />
                <div className="relative w-full h-full rounded-[14px] bg-gradient-to-br from-violet-600 via-purple-700 to-fuchsia-600 flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
                  <Gamepad2 size={21} className="text-white transition-transform duration-200 group-hover:-rotate-12" />
                </div>
              </div>

              {!collapsed && (
                <div className="min-w-0">
                  <div className="text-[17px] font-black leading-tight play-display play-text-gradient-animated">
                    Impacto Play
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'w-1.5 h-1.5 rounded-full',
                        guardianPlayMode
                          ? 'bg-emerald-400'
                          : effectiveResponsibleReadOnly
                            ? 'bg-cyan-400'
                            : isStaff
                              ? 'bg-indigo-400'
                              : 'bg-violet-400'
                      )}
                    />
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-violet-200/90 truncate">
                      {guardianPlayMode
                        ? `Jogando • ${activeStudentFirstName}`
                        : effectiveResponsibleReadOnly
                          ? 'Visão Família'
                          : isAdmin
                            ? 'Administração'
                            : isStaff
                              ? 'Arena Docente'
                              : 'Arena Educacional'}
                    </span>
                  </div>
                </div>
              )}
            </Link>

            {!collapsed && (
              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.9 }}
                onClick={toggleMute}
                aria-label={muted ? 'Ativar sons do jogo' : 'Silenciar sons do jogo'}
                title={muted ? 'Ativar sons' : 'Silenciar sons'}
                className={cn(
                  'w-9 h-9 rounded-xl border flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-cyan-300',
                  muted
                    ? 'bg-white/5 border-white/10 text-slate-400 hover:bg-white/10 hover:text-slate-200'
                    : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200 hover:bg-cyan-500/25'
                )}
              >
                {muted ? (
                  <VolumeX size={15} />
                ) : (
                  <span className="flex items-center gap-1">
                    <Volume2 size={14} />
                    <span aria-hidden="true" className="flex items-end gap-[1.5px] h-3">
                      <span className="play-eq-bar play-eq-bar-1 w-[2px] h-full rounded-full bg-cyan-300" />
                      <span className="play-eq-bar play-eq-bar-2 w-[2px] h-full rounded-full bg-violet-300" />
                      <span className="play-eq-bar play-eq-bar-3 w-[2px] h-full rounded-full bg-pink-300" />
                    </span>
                  </span>
                )}
              </motion.button>
            )}
          </div>

          {/* Live Player / Staff HUD */}
          <div className={cn('pt-3', collapsed ? 'px-2.5' : 'px-3')}>
            <PlaySidebarHud
              telemetry={telemetry}
              isStaff={isStaff}
              isAdmin={isAdmin}
              isFamilyReadOnly={effectiveResponsibleReadOnly}
              guardianPlayMode={guardianPlayMode}
              collapsed={collapsed}
              displayNameFallback={hudDisplayNameFallback}
              withAlunoParam={withAlunoParam}
            />
          </div>

          {/* Guardian Quick Switcher: Jogar com o aluno / Voltar à Visão Família */}
          {isResponsible && guardianStatus?.guardianAccessEnabled !== false && (
            <div className={cn('pt-2.5', collapsed ? 'px-2.5' : 'px-3')}>
              <motion.button
                type="button"
                whileHover={reducedMotion ? undefined : { y: -1 }}
                whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                disabled={switchingGuardianMode}
                onClick={handleToggleGuardianPlayMode}
                title={guardianPlayMode ? 'Voltar à Visão Família' : 'Jogar com o aluno'}
                className={cn(
                  'w-full rounded-2xl transition-all cursor-pointer disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2',
                  collapsed ? 'p-3 flex items-center justify-center' : 'px-3.5 py-2.5 flex items-center justify-between gap-2.5',
                  guardianPlayMode
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/22 border border-emerald-400/40 text-emerald-100 shadow-lg shadow-emerald-950/30'
                    : 'play-power-sheen bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 border border-white/25 text-white shadow-lg shadow-violet-900/45'
                )}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {switchingGuardianMode ? (
                    <Loader2 size={18} className="animate-spin shrink-0" aria-hidden="true" />
                  ) : guardianPlayMode ? (
                    <Eye size={18} className="text-emerald-300 shrink-0" aria-hidden="true" />
                  ) : (
                    <Gamepad2 size={18} className="shrink-0" aria-hidden="true" />
                  )}
                  {!collapsed && (
                    <span className="text-left min-w-0">
                      <span className="block text-xs font-black leading-tight truncate">
                        {guardianPlayMode ? 'Voltar à Visão Família' : 'Jogar com o aluno'}
                      </span>
                      <span className="block text-[10px] font-semibold opacity-85 truncate">
                        {guardianPlayMode ? `Sair do modo de ${activeStudentFirstName}` : `Visão completa de ${activeStudentFirstName}`}
                      </span>
                    </span>
                  )}
                </span>
                {!collapsed && !switchingGuardianMode && (
                  <Sparkles
                    size={14}
                    className={guardianPlayMode ? 'text-emerald-300 shrink-0' : 'text-amber-200 shrink-0'}
                    aria-hidden="true"
                  />
                )}
              </motion.button>
            </div>
          )}

          {/* Scrollable Game Portals Navigation */}
          <nav
            aria-label="Navegação Impacto Play"
            className="flex-1 overflow-y-auto no-scrollbar px-3 py-3 space-y-3"
          >
            <div>
              {!collapsed && (
                <div className="px-2 pb-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400/80">
                  {firstSectionLabel}
                </div>
              )}
              <div className="space-y-1">{primarySectionItems.map(renderDesktopNavItem)}</div>
            </div>

            {quizNavItems.length > 0 && (
              <div>
                {!collapsed ? (
                  <div className="px-2 pb-1.5 pt-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400/80">
                    Impacto - Quiz
                  </div>
                ) : (
                  <div aria-hidden="true" className="mx-3 my-2 h-px bg-white/10" />
                )}
                <div className="space-y-1">{quizNavItems.map(renderDesktopNavItem)}</div>
              </div>
            )}

            {snakeNavItems.length > 0 && (
              <div>
                {!collapsed ? (
                  <div className="px-2 pb-1.5 pt-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400/80">
                    IMPACTO - Snake
                  </div>
                ) : (
                  <div aria-hidden="true" className="mx-3 my-2 h-px bg-white/10" />
                )}
                <div className="space-y-1">{snakeNavItems.map(renderDesktopNavItem)}</div>
              </div>
            )}

            {geoGuessNavItems.length > 0 && (
              <div>
                {!collapsed ? (
                  <div className="px-2 pb-1.5 pt-1 text-[10px] font-black uppercase tracking-[0.16em] text-cyan-300/80">
                    Impacto - Geo
                  </div>
                ) : (
                  <div aria-hidden="true" className="mx-3 my-2 h-px bg-white/10" />
                )}
                <div className="space-y-1">{geoGuessNavItems.map(renderDesktopNavItem)}</div>
              </div>
            )}

            {secondarySectionItems.length > 0 && (
              <div>
                {!collapsed ? (
                  <div className="px-2 pb-1.5 pt-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400/80">
                    {secondSectionLabel}
                  </div>
                ) : (
                  <div aria-hidden="true" className="mx-3 my-2 h-px bg-white/10" />
                )}
                <div className="space-y-1">{secondarySectionItems.map(renderDesktopNavItem)}</div>
              </div>
            )}
          </nav>
        </div>

        {/* Footer Command Bar */}
        <div className="relative z-10 p-3 border-t border-white/8">
          <div className="rounded-2xl bg-white/[0.045] border border-white/10 p-2.5 space-y-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div className={cn('flex items-center gap-2.5', collapsed && 'justify-center')}>
              <UserAvatar
                userId={playCtx.isMirror && !effectiveRejectedMirror ? alunoParam || currentUser?.id : currentUser?.id}
                name={activeMirroredDisplayName}
                fotoUrl={playCtx.isMirror && !effectiveRejectedMirror ? undefined : currentUser?.foto}
                size={34}
                style={{ borderRadius: 11 }}
              />
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-extrabold text-white truncate">{activeMirroredDisplayName}</div>
                  <div className="text-[10px] font-semibold text-slate-400 truncate">
                    {activeMirroredRoleLabel}
                  </div>
                </div>
              )}
            </div>

            {!collapsed ? (
              <div className="grid grid-cols-2 gap-1.5 bg-black/35 p-1 rounded-xl border border-white/5">
                {isFamily ? (
                  <motion.button
                    whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      router.push(agendaReturnHref)
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/15 cursor-pointer transition-colors"
                  >
                    <ArrowLeft size={13} />
                    <span>Agenda</span>
                  </motion.button>
                ) : (
                  <motion.button
                    whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      setIsTrocarModuloOpen(true)
                    }}
                    className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold text-cyan-300 hover:bg-cyan-500/15 cursor-pointer transition-colors"
                  >
                    <LayoutDashboard size={13} />
                    <span>Módulos</span>
                  </motion.button>
                )}

                <motion.button
                  whileTap={reducedMotion ? undefined : { scale: 0.96 }}
                  type="button"
                  disabled={isLoggingOut}
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-[11px] font-bold text-rose-400 hover:bg-rose-500/15 cursor-pointer transition-colors disabled:opacity-60"
                >
                  {isLoggingOut ? <Loader2 size={13} className="animate-spin" /> : <LogOut size={13} />}
                  <span>Sair</span>
                </motion.button>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <button
                  type="button"
                  onClick={toggleMute}
                  title={muted ? 'Ativar sons' : 'Silenciar sons'}
                  aria-label={muted ? 'Ativar sons' : 'Silenciar sons'}
                  className={cn(
                    'p-2 rounded-xl cursor-pointer transition-colors',
                    muted ? 'text-slate-400 hover:bg-white/10' : 'text-cyan-300 hover:bg-cyan-500/15'
                  )}
                >
                  {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
                {isFamily ? (
                  <button
                    type="button"
                    onClick={() => router.push(agendaReturnHref)}
                    title="Voltar à Agenda Digital"
                    aria-label="Voltar à Agenda Digital"
                    className="p-2 rounded-xl text-cyan-300 hover:bg-cyan-500/15 cursor-pointer transition-colors"
                  >
                    <ArrowLeft size={15} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsTrocarModuloOpen(true)}
                    title="Trocar Módulo"
                    aria-label="Trocar Módulo"
                    className="p-2 rounded-xl text-cyan-300 hover:bg-cyan-500/15 cursor-pointer transition-colors"
                  >
                    <LayoutDashboard size={15} />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={handleLogout}
                  title="Sair"
                  aria-label="Sair"
                  className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/15 cursor-pointer transition-colors disabled:opacity-60"
                >
                  {isLoggingOut ? <Loader2 size={15} className="animate-spin" /> : <LogOut size={15} />}
                </button>
              </div>
            )}
          </div>
        </div>
      </motion.aside>

      {/* Floating unclipped tooltip for collapsed desktop rail */}
      {collapsed && collapsedTooltip && (
        <div
          role="tooltip"
          style={{
            position: 'fixed',
            top: collapsedTooltip.top,
            left: collapsedTooltip.left,
            transform: 'translateY(-50%)',
            zIndex: 80,
          }}
          className="pointer-events-none rounded-2xl bg-[#0d132c]/95 border border-violet-400/35 px-3.5 py-2 shadow-[0_14px_32px_-8px_rgba(0,0,0,0.85)] backdrop-blur-xl"
        >
          <div className="flex items-center gap-2">
            <span className="text-xs font-black text-white whitespace-nowrap">{collapsedTooltip.label}</span>
            {collapsedTooltip.badgeCount > 0 && (
              <span
                className={cn(
                  'play-badge-trim px-1.5 py-0.5 rounded-full border text-[10px] font-black tabular-nums',
                  collapsedTooltip.badgeKey === 'openRooms'
                    ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                    : collapsedTooltip.badgeKey === 'claimableMissions' ||
                        collapsedTooltip.badgeKey === 'snakeRooms' ||
                        collapsedTooltip.badgeKey === 'geoRooms'
                      ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                      : collapsedTooltip.badgeKey === 'snakeMissions'
                        ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                        : 'bg-fuchsia-500/25 border-fuchsia-400/50 text-fuchsia-200'
                )}
              >
                {formatBadgeCount(collapsedTooltip.badgeCount)}
              </span>
            )}
          </div>
          <div className="text-[10px] font-semibold text-slate-300/85 whitespace-nowrap">
            {collapsedTooltip.subtitle}
          </div>
        </div>
      )}

      {!isFamily && (
        <TrocarModuloModal isOpen={isTrocarModuloOpen} onClose={() => setIsTrocarModuloOpen(false)} />
      )}
    </>
  )
}

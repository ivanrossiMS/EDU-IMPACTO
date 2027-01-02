'use client'

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import {
  BookOpen,
  Compass,
  Crown,
  Flame,
  Hash,
  Lightbulb,
  Loader2,
  MapPin,
  Play,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  usePlayContextParams,
} from '@/lib/impacto-play/guardianModeClient'
const GeoFamilyView = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoFamilyView').then(m => m.GeoFamilyView),
  { ssr: false }
)
const GeoPassportHeroCard = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoPassportPanel').then(m => m.GeoPassportHeroCard),
  { ssr: false }
)
const GeoPassportPanel = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoPassportPanel').then(m => m.GeoPassportPanel),
  { ssr: false }
)
import { GeoTakeoffCinematic } from '@/components/impacto-play/geoguess/GeoCinematics'
import type { GeoSoloSetupTab } from '@/components/impacto-play/geoguess/GeoSoloSetupDialog'
import { warmGeoMapResources } from '@/lib/impacto-play/geoguess/mapStyleCache'
import {
  getCachedGeoLobbyData,
  setCachedGeoLobbyData,
  waitForPendingGeoExit,
} from '@/lib/impacto-play/geoguess/lobbyCache'
import { reconcileSoloMedals, type GeoScopeSelection } from '@/lib/impacto-play/geoguess/scopes'
import { CRATE_TIER_META, type CrateTier } from '@/lib/impacto-play/rewardCrate'

const GeoCreateRoomDialog = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoCreateRoomDialog').then(m => m.GeoCreateRoomDialog),
  { ssr: false }
)
const GeoSoloSetupDialog = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoSoloSetupDialog').then(m => m.GeoSoloSetupDialog),
  { ssr: false }
)
const GeoChallengesDialog = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoChallengesDialog').then(m => m.GeoChallengesDialog),
  { ssr: false }
)
const GeoPowersEventsShowcase = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoPowersEventsShowcase').then(m => m.GeoPowersEventsShowcase),
  { ssr: false }
)
const GeoTipsGuide = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoTipsGuide').then(m => m.GeoTipsGuide),
  { ssr: false }
)
import {
  GEO_LOBBY_TABS,
  GEO_QUICK_PLAY_EVENT,
  GEO_TAB_SELECT_EVENT,
  dispatchGeoLobbySync,
  normalizeGeoLobbyTab,
  type GeoLobbyTab,
} from '@/lib/impacto-play/geoguess/lobbyTabs'
import {
  GEOGUESS_MODES,
  type GeoEventId,
  type GeoModeId,
  type GeoPowerId,
} from '@/lib/impacto-play/geoguess/types'
import { geoSfx } from '@/lib/impacto-play/geoguess/soundEngine'
import { playSfx } from '@/lib/impacto-play/soundEffects'

const GEO_TAB_STYLES: Record<
  GeoLobbyTab,
  {
    icon: React.ComponentType<{ size?: number; className?: string; 'aria-hidden'?: boolean }>
    activeClass: string
    activeIconClass: string
    idleIconClass: string
  }
> = {
  salas: {
    icon: Users,
    activeClass: 'bg-violet-500/22 border-violet-400/60 text-white shadow-[0_6px_18px_-10px_rgba(139,92,246,0.55)]',
    activeIconClass: 'text-violet-300',
    idleIconClass: 'text-violet-400/75',
  },
  passaporte: {
    icon: BookOpen,
    activeClass: 'bg-emerald-500/22 border-emerald-400/60 text-white shadow-[0_6px_18px_-10px_rgba(16,185,129,0.55)]',
    activeIconClass: 'text-emerald-300',
    idleIconClass: 'text-emerald-400/75',
  },
  poderes: {
    icon: Sparkles,
    activeClass: 'bg-amber-500/22 border-amber-400/60 text-white shadow-[0_6px_18px_-10px_rgba(245,158,11,0.55)]',
    activeIconClass: 'text-amber-300',
    idleIconClass: 'text-amber-400/75',
  },
  torneios: {
    icon: Trophy,
    activeClass: 'bg-amber-400/22 border-amber-300/65 text-white shadow-[0_6px_18px_-10px_rgba(251,191,36,0.55)]',
    activeIconClass: 'text-amber-200',
    idleIconClass: 'text-amber-300/75',
  },
  dicas: {
    icon: Lightbulb,
    activeClass: 'bg-cyan-500/22 border-cyan-400/60 text-white shadow-[0_6px_18px_-10px_rgba(34,211,238,0.55)]',
    activeIconClass: 'text-cyan-300',
    idleIconClass: 'text-cyan-400/75',
  },
}

function formatRelativeAge(iso?: string | null): string {
  if (!iso) return ''
  const ms = new Date(iso).getTime()
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  if (diffSec < 45) return 'agora'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `há ${diffMin} min`
  const diffHours = Math.floor(diffMin / 60)
  return `há ${diffHours} h`
}

function GeoGuessLobbyInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { withPlayContext } = usePlayContextParams()

  const meApiUrl = withPlayContext('/api/impacto-play/geoguess/me')
  const [activeTab, setActiveTab] = useState<GeoLobbyTab>(() => normalizeGeoLobbyTab(searchParams?.get('tab')))
  const [data, setData] = useState<any>(() => getCachedGeoLobbyData(meApiUrl))
  const [loading, setLoading] = useState(() => !getCachedGeoLobbyData(meApiUrl))
  const lastRoomsFreshAtRef = useRef<number>(0)
  const prevMeApiUrlRef = useRef<string>(meApiUrl)
  const [launchingMode, setLaunchingMode] = useState<GeoModeId | null>(null)
  const [pinCode, setPinCode] = useState('')
  const [joiningPin, setJoiningPin] = useState(false)
  const [closingRoomId, setClosingRoomId] = useState<string | null>(null)
  const [refreshingRooms, setRefreshingRooms] = useState(false)
  const [abandoningRoomId, setAbandoningRoomId] = useState<string | null>(null)
  const [seenSettledIds, setSeenSettledIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return []
    try {
      const raw = localStorage.getItem('impacto_geo_seen_settled_v1')
      const parsed = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed.map(String) : []
    } catch {
      return []
    }
  })
  const [createOpen, setCreateOpen] = useState(false)
  const [createInitialMode, setCreateInitialMode] = useState<GeoModeId>('duelo_geografico')
  const [creatingRoom, setCreatingRoom] = useState(false)
  const [useInfiniteEngine, setUseInfiniteEngine] = useState(true)
  const [soloSetupOpen, setSoloSetupOpen] = useState(false)
  const [soloSetupTab, setSoloSetupTab] = useState<GeoSoloSetupTab>('world')
  const [soloSetupScope, setSoloSetupScope] = useState<GeoScopeSelection | null>(null)
  const [challengesOpen, setChallengesOpen] = useState(false)
  const [challengesInitialId, setChallengesInitialId] = useState<GeoModeId | null>(null)
  const [launchingTakeoff, setLaunchingTakeoff] = useState<{
    modeName: string
    modeEmoji?: string
    is360Mode: boolean
    isGlobalRace: boolean
    roundCount: number
    statusLabel: string
  } | null>(null)
  const tabRefs = useRef<Partial<Record<GeoLobbyTab, HTMLButtonElement | null>>>({})
  const activeTabRef = useRef<GeoLobbyTab>(activeTab)
  const launchAbortRef = useRef<AbortController | null>(null)
  const launchSeqRef = useRef(0)

  useEffect(() => {
    return () => {
      launchAbortRef.current?.abort()
      launchAbortRef.current = null
    }
  }, [])

  const handleCancelTakeoff = useCallback(() => {
    launchSeqRef.current += 1
    launchAbortRef.current?.abort()
    launchAbortRef.current = null
    try {
      sessionStorage.removeItem('impacto_geo_active_takeoff')
    } catch {}
    setLaunchingTakeoff(null)
    setLaunchingMode(null)
  }, [])

  useEffect(() => {
    activeTabRef.current = activeTab
  }, [activeTab])

  const syncGeoTabUrl = useCallback((tabId: GeoLobbyTab) => {
    if (typeof window === 'undefined') return
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.get('tab') !== tabId) {
        url.searchParams.set('tab', tabId)
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
      }
    } catch {}
  }, [])

  const selectLobbyTab = useCallback((tabId: GeoLobbyTab, opts?: { focus?: boolean }) => {
    playSfx.click()
    setActiveTab(tabId)
    activeTabRef.current = tabId
    syncGeoTabUrl(tabId)
    dispatchGeoLobbySync({ activeTab: tabId })
    const el = tabRefs.current[tabId]
    if (el) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (opts?.focus) el.focus()
    }
  }, [syncGeoTabUrl])

  const loadData = useCallback(async (silent = false) => {
    const cached = getCachedGeoLobbyData(meApiUrl)
    if (cached && !silent) {
      setData(cached)
      setLoading(false)
    } else if (!silent) {
      setLoading(true)
    }
    try {
      await waitForPendingGeoExit(1500)
      const res = await apiFetch(meApiUrl, { cache: 'no-store' })
      if (!res.ok) throw new Error('Falha ao carregar Impacto - Geo')
      const json = await res.json()
      setCachedGeoLobbyData(meApiUrl, json)
      lastRoomsFreshAtRef.current = Date.now()
      setData(json)
      dispatchGeoLobbySync({
        activeTab: activeTabRef.current,
        openRoomsCount: (json.openRooms || []).length,
        quickPlayLoading: false,
      })
    } catch (err: any) {
      if (!cached) {
        toast.error(err?.message || 'Erro ao carregar Impacto - Geo.')
      }
    } finally {
      setLoading(false)
    }
  }, [meApiUrl])

  useEffect(() => {
    if (prevMeApiUrlRef.current !== meApiUrl) {
      prevMeApiUrlRef.current = meApiUrl
      const cached = getCachedGeoLobbyData(meApiUrl)
      setData(cached)
      setLoading(!cached)
    }
    void loadData(Boolean(getCachedGeoLobbyData(meApiUrl)))
  }, [meApiUrl, loadData])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handleGuardianModeChange = () => {
      void loadData(true)
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, handleGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, handleGuardianModeChange)
  }, [loadData])

  useEffect(() => {
    if (!data?.rules) return
    warmGeoMapResources(data.rules.mapProvider || 'openfreemap')
  }, [data?.rules?.mapProvider])

  const markSettledSeen = useCallback((roomId: string) => {
    setSeenSettledIds(prev => {
      if (prev.includes(roomId)) return prev
      const next = [...prev, roomId].slice(-80)
      try {
        localStorage.setItem('impacto_geo_seen_settled_v1', JSON.stringify(next))
      } catch {}
      return next
    })
  }, [])

  const roomsFetchInFlightRef = useRef(false)
  const refreshOpenRooms = useCallback(async (showSpinner = false) => {
    if (roomsFetchInFlightRef.current && !showSpinner) return
    roomsFetchInFlightRef.current = true
    if (showSpinner) setRefreshingRooms(true)
    try {
      const res = await apiFetch(withPlayContext('/api/impacto-play/geoguess/rooms'), { cache: 'no-store' })
      if (!res.ok) return
      const json = await res.json()
      lastRoomsFreshAtRef.current = Date.now()
      const rooms = Array.isArray(json.rooms) ? json.rooms : []
      const pending = Array.isArray(json.pendingMatches) ? json.pendingMatches : undefined
      const settled = Array.isArray(json.recentSettledMatches) ? json.recentSettledMatches : undefined
      setData((prev: any) => {
        if (!prev) return prev
        const next = {
          ...prev,
          openRooms: rooms,
          ...(pending !== undefined ? { pendingMatches: pending } : {}),
          ...(settled !== undefined ? { recentSettledMatches: settled } : {}),
        }
        setCachedGeoLobbyData(meApiUrl, next)
        return next
      })
      dispatchGeoLobbySync({ openRoomsCount: rooms.length })
    } catch {
      // Silent background refresh
    } finally {
      roomsFetchInFlightRef.current = false
      if (showSpinner) setRefreshingRooms(false)
    }
  }, [withPlayContext, meApiUrl])

  const handleAbandonPendingRoom = useCallback(async (roomId: string) => {
    if (abandoningRoomId) return
    setAbandoningRoomId(roomId)
    try {
      const res = await apiFetch(
        withPlayContext(`/api/impacto-play/geoguess/rooms/${encodeURIComponent(roomId)}`),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'leave_room' }),
        }
      )
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || 'Não foi possível encerrar a partida.')
      }
      setData((prev: any) =>
        prev
          ? {
              ...prev,
              pendingMatches: (prev.pendingMatches || []).filter((m: any) => m.id !== roomId),
            }
          : prev
      )
      void refreshOpenRooms()
      notifyPlayHudRefresh()
      toast.success('Partida encerrada.')
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao encerrar partida.')
    } finally {
      setAbandoningRoomId(null)
    }
  }, [abandoningRoomId, withPlayContext, refreshOpenRooms])

  const handleCloseRoom = useCallback(async (roomId: string) => {
    if (closingRoomId) return
    setClosingRoomId(roomId)
    try {
      const res = await apiFetch(
        withPlayContext(`/api/impacto-play/geoguess/rooms/${encodeURIComponent(roomId)}`),
        {
          method: 'DELETE',
        }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Não foi possível encerrar a sala.')
      setData((prev: any) => {
        if (!prev) return prev
        const nextRooms = (prev.openRooms || []).filter((r: any) => r.id !== roomId)
        dispatchGeoLobbySync({ openRoomsCount: nextRooms.length })
        return { ...prev, openRooms: nextRooms }
      })
      notifyPlayHudRefresh()
      toast.success('Sala encerrada.')
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao encerrar sala.')
    } finally {
      setClosingRoomId(null)
    }
  }, [closingRoomId, withPlayContext])

  const pendingCountForRealtime = Array.isArray(data?.pendingMatches) ? data.pendingMatches.length : 0

  useEffect(() => {
    if ((activeTab !== 'salas' && pendingCountForRealtime === 0) || !data || data.actor?.isGuardianReadOnly) return
    if (Date.now() - lastRoomsFreshAtRef.current >= 4000) {
      void refreshOpenRooms()
    }

    let debounceTimer: ReturnType<typeof setTimeout> | null = null
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      debounceTimer = setTimeout(() => {
        void refreshOpenRooms()
      }, 500)
    }

    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      void refreshOpenRooms()
    }, 10_000)

    const onFocus = () => {
      void refreshOpenRooms()
    }
    window.addEventListener('focus', onFocus)

    const channel = supabase
      .channel('geoguess_open_rooms_lobby')
      .on('broadcast', { event: 'lobby_changed' }, scheduleRefresh)
      .subscribe()

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer)
      clearInterval(pollTimer)
      window.removeEventListener('focus', onFocus)
      void supabase.removeChannel(channel)
    }
  }, [activeTab, pendingCountForRealtime, Boolean(data), data?.actor?.isGuardianReadOnly, refreshOpenRooms])

  useEffect(() => {
    const t = searchParams?.get('tab')
    if (t) setActiveTab(normalizeGeoLobbyTab(t))
  }, [searchParams])

  const startQuickMode = useCallback(async (
    mode: GeoModeId,
    opts?: {
      geoScope?: GeoScopeSelection | null
      roundCount?: number
      roundDurationSec?: number
      useInfiniteOverride?: boolean
      allowStreetWalk?: boolean
      powersEnabled?: boolean
      eventsEnabled?: boolean
      allowedPowers?: GeoPowerId[]
      allowedEvents?: GeoEventId[]
    }
  ) => {
    if (launchingMode) return
    const modeDef = GEOGUESS_MODES.find(m => m.id === mode)
    const isMulti = Boolean(modeDef?.isMultiplayer)
    const is360 =
      (opts?.useInfiniteOverride !== undefined ? opts.useInfiniteOverride : useInfiniteEngine) &&
      Boolean(data?.rules?.infiniteModeEnabled !== false)
    const roundCount = opts?.roundCount || modeDef?.defaultRounds || 5
    const isGlobalRace = mode === 'corrida_global'
    const takeoffStartedAt = Date.now()
    const initialStatus = is360
      ? 'Preparando cenário Street View 360°...'
      : 'Preparando expedição...'

    setSoloSetupOpen(false)
    setLaunchingMode(mode)
    setLaunchingTakeoff({
      modeName: modeDef?.name || 'Impacto - Geo',
      modeEmoji: modeDef?.emoji,
      is360Mode: is360,
      isGlobalRace,
      roundCount,
      statusLabel: initialStatus,
    })
    if (!isGlobalRace) {
      geoSfx.takeoff()
    }
    try {
      sessionStorage.setItem(
        'impacto_geo_active_takeoff',
        JSON.stringify({
          ts: takeoffStartedAt,
          modeName: modeDef?.name || 'Impacto - Geo',
          modeEmoji: modeDef?.emoji,
          is360Mode: is360,
          isGlobalRace,
          roundNumber: 1,
          totalRounds: roundCount,
          statusLabel: initialStatus,
        })
      )
    } catch {}

    const mySeq = ++launchSeqRef.current
    const controller = new AbortController()
    launchAbortRef.current = controller

    try {
      const res = await apiFetch(withPlayContext('/api/impacto-play/geoguess/rooms'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          mode,
          isLobbyRoom: isMulti,
          allowBots: false,
          botCount: 0,
          geoScope: opts?.geoScope || null,
          roundCount: opts?.roundCount,
          roundDurationSec: opts?.roundDurationSec,
          useInfiniteEngine: is360,
          allowStreetWalk: is360 ? opts?.allowStreetWalk !== false : false,
          powersEnabled: Boolean(opts?.powersEnabled),
          eventsEnabled: Boolean(opts?.eventsEnabled),
          ...(Array.isArray(opts?.allowedPowers) ? { allowedPowers: opts.allowedPowers } : {}),
          ...(Array.isArray(opts?.allowedEvents) ? { allowedEvents: opts.allowedEvents } : {}),
        }),
      })
      const json = await res.json()
      if (controller.signal.aborted || launchSeqRef.current !== mySeq) {
        if (res.ok && json?.room?.id) {
          void apiFetch(withPlayContext(`/api/impacto-play/geoguess/rooms/${json.room.id}`), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'leave_room' }),
          }).catch(() => {})
        }
        return
      }
      if (!res.ok) throw new Error(json.error || 'Não foi possível iniciar a expedição.')
      if (json.room?.status === 'waiting') {
        try {
          sessionStorage.removeItem('impacto_geo_active_takeoff')
        } catch {}
        setLaunchingTakeoff(null)
      }
      if (typeof window !== 'undefined' && json.room?.id) {
        try {
          sessionStorage.setItem(
            `impacto_geo_preboot_${json.room.id}`,
            JSON.stringify({
              ts: Date.now(),
              room: json.room,
              sessionToken: json.sessionToken,
              actor: json.actor || data?.actor || null,
              rules: data?.rules || null,
              fromTakeoff: json.room?.status !== 'waiting',
              takeoffStartedAt,
            })
          )
          if (json.room?.status !== 'waiting') {
            sessionStorage.setItem(
              'impacto_geo_active_takeoff',
              JSON.stringify({
                ts: takeoffStartedAt,
                modeName: json.room.modeDef?.name || modeDef?.name || 'Impacto - Geo',
                modeEmoji: json.room.modeDef?.emoji || modeDef?.emoji,
                is360Mode: Boolean(json.room.useInfiniteEngine),
                isGlobalRace: json.room.mode === 'corrida_global',
                roundNumber: (json.room.currentRound || 0) + 1,
                totalRounds: json.room.roundCount || roundCount,
                statusLabel: Boolean(json.room.useInfiniteEngine)
                  ? 'Sincronizando cenário 360° — a contagem começa assim que tudo carregar!'
                  : 'Sincronizando cenário e mapa — a contagem começa assim que tudo carregar!',
              })
            )
          }
        } catch {}
      }
      router.push(withPlayContext(`/impacto-play/geo/${json.room.id}`))
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted || launchSeqRef.current !== mySeq) {
        return
      }
      try {
        sessionStorage.removeItem('impacto_geo_active_takeoff')
      } catch {}
      setLaunchingTakeoff(null)
      toast.error(err?.message || 'Erro ao iniciar a partida.')
      setLaunchingMode(null)
    }
  }, [launchingMode, data?.actor, data?.rules, useInfiniteEngine, router, withPlayContext])

  useEffect(() => {
    const onSelectTab = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: GeoLobbyTab }>).detail?.tab
      if (!tab) return
      const nextTab = normalizeGeoLobbyTab(tab)
      setActiveTab(nextTab)
      activeTabRef.current = nextTab
      syncGeoTabUrl(nextTab)
    }
    const onQuick = () => {
      if (data?.actor?.isGuardianReadOnly) return
      void startQuickMode('explorador_mundial')
    }
    window.addEventListener(GEO_TAB_SELECT_EVENT, onSelectTab)
    window.addEventListener(GEO_QUICK_PLAY_EVENT, onQuick)
    return () => {
      window.removeEventListener(GEO_TAB_SELECT_EVENT, onSelectTab)
      window.removeEventListener(GEO_QUICK_PLAY_EVENT, onQuick)
    }
  }, [startQuickMode, syncGeoTabUrl])

  const handleJoinPin = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = pinCode.replace(/\D/g, '')
    if (clean.length < 4) {
      toast.error('Digite um PIN válido de 6 dígitos.')
      return
    }
    setJoiningPin(true)
    try {
      const res = await apiFetch(withPlayContext('/api/impacto-play/geoguess/rooms/join'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Sala não encontrada.')
      if (typeof window !== 'undefined' && json.room?.id) {
        try {
          sessionStorage.setItem(
            `impacto_geo_preboot_${json.room.id}`,
            JSON.stringify({
              ts: Date.now(),
              room: json.room,
              sessionToken: json.sessionToken,
              actor: json.actor || data?.actor || null,
              rules: data?.rules || null,
              fromTakeoff: false,
            })
          )
        } catch {}
      }
      router.push(withPlayContext(`/impacto-play/geo/${json.room.id}`))
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível entrar na sala.')
    } finally {
      setJoiningPin(false)
    }
  }

  const handleCreateRoom = async (payload: any) => {
    setCreatingRoom(true)
    try {
      const res = await apiFetch(withPlayContext('/api/impacto-play/geoguess/rooms'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, allowBots: false, botCount: 0 }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao criar sala.')
      setCreateOpen(false)
      if (json.room?.id) {
        try {
          sessionStorage.setItem(
            `impacto_geo_preboot_${json.room.id}`,
            JSON.stringify({
              ts: Date.now(),
              room: json.room,
              sessionToken: json.sessionToken,
              actor: json.actor || data?.actor || null,
              rules: data?.rules || null,
              fromTakeoff: false,
            })
          )
        } catch {}
      }
      toast.success(`Sala criada! PIN ${json.room?.code}`)
      router.push(withPlayContext(`/impacto-play/geo/${json.room.id}`))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao criar sala.')
    } finally {
      setCreatingRoom(false)
    }
  }

  if (loading || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
        <Loader2 className="animate-spin text-cyan-400" size={40} />
        <span className="text-sm font-bold text-slate-300">Carregando globo e destinos verificados...</span>
      </div>
    )
  }

  const reconciledPassport = data.passport
    ? { ...data.passport, soloMedals: reconcileSoloMedals(data.passport.soloMedals) }
    : data.passport
  const normalizedData = data.passport ? { ...data, passport: reconciledPassport } : data

  if (normalizedData.actor?.isGuardianReadOnly) {
    return (
      <GeoFamilyView
        data={normalizedData}
        initialTabParam={searchParams?.get('tab')}
        withPlayContext={withPlayContext}
      />
    )
  }

  const isStaff = Boolean(data.actor?.isStaff)
  const rules = data.rules || {}
  const hasAnyVisiblePowers =
    rules.powersEnabled !== false &&
    (!Array.isArray(rules.allowedPowers) || rules.allowedPowers.length > 0)
  const hasAnyVisibleEvents =
    rules.eventsEnabled !== false &&
    (!Array.isArray(rules.allowedEvents) || rules.allowedEvents.length > 0)
  const visibleTabs = isStaff || hasAnyVisiblePowers || hasAnyVisibleEvents
    ? GEO_LOBBY_TABS
    : GEO_LOBBY_TABS.filter(t => t.id !== 'poderes')
  const effectiveTab: GeoLobbyTab = visibleTabs.some(t => t.id === activeTab) ? activeTab : 'salas'

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % visibleTabs.length
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + visibleTabs.length) % visibleTabs.length
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = visibleTabs.length - 1
    if (nextIndex === null) return
    e.preventDefault()
    selectLobbyTab(visibleTabs[nextIndex].id, { focus: true })
  }

  const allowedModes: GeoModeId[] = rules.allowedModes || GEOGUESS_MODES.map(m => m.id)
  const multiPriority: GeoModeId[] = [
    'duelo_geografico',
    'world_battle',
    'sobrevivencia',
    'corrida_global',
    'expedicao_cooperativa',
    'interclasses',
  ]
  const canCreateRoom =
    isStaff ||
    (rules.allowStudentCreateRoom !== false &&
      multiPriority.some(m => allowedModes.includes(m)))
  const rankInfo = data.rankInfo
  const passport = normalizedData.passport
  const openRooms = data.openRooms || []
  const pendingMatches: any[] = Array.isArray(data.pendingMatches) ? data.pendingMatches : []
  const recentSettledMatches: any[] = (Array.isArray(data.recentSettledMatches) ? data.recentSettledMatches : []).filter(
    (m: any) => !seenSettledIds.includes(String(m.id))
  )
  const tournaments = data.tournaments || []
  const soloMedals = (passport?.soloMedals || {}) as Record<string, any>
  const playerDisplayName = data.profile?.display_name || data.actor?.displayName || 'Explorador'
  const avatarCompose = data.profile
    ? {
        avatarUrl: data.profile.selected_avatar_url,
        backgroundUrl: data.profile.selected_background_url,
        borderUrl: data.profile.selected_border_url,
        stickerUrls: data.profile.equipped_sticker_urls || [],
        passivePowerIds: data.profile.equipped_passive_powers || [],
      }
    : undefined

  return (
    <div className="space-y-6 pb-8">
      {/* Main Explorer Passport Card (shared across all GeoGuess tabs) */}
      {passport && rankInfo && (
        <GeoPassportHeroCard
          playerName={playerDisplayName}
          turma={data.actor?.turma}
          passport={passport}
          rankInfo={rankInfo}
          frameId={data.cosmetics?.frameId}
          cosmetics={data.cosmetics || undefined}
          avatarCompose={avatarCompose}
          isStaffMode={isStaff}
          coins={Number(data.profile?.coins || 0)}
          asMainHeading
          headerAction={
            isStaff ? (
              <Link
                href="/impacto-play/geo/admin"
                className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[10px] font-black inline-flex items-center gap-1 hover:bg-amber-500/30 transition"
              >
                <Settings size={11} /> Gerenciar Destinos & IA
              </Link>
            ) : undefined
          }
        />
      )}

      {/* Organized 2-Tier Command Bar & Navigation Tabs Dock */}
      <div className="space-y-3">
        {/* Tier 1: Quick Launch & Creation Command Bar */}
        <section
          aria-label="Ações rápidas de expedição e criação de sala"
          className="rounded-2xl sm:rounded-3xl bg-slate-950/70 border border-white/12 p-2.5 sm:px-4 sm:py-3 backdrop-blur-xl shadow-[0_12px_32px_-18px_rgba(0,0,0,0.85)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 lg:gap-4"
        >
          <div className="hidden lg:flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center shrink-0">
              <Compass size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-black uppercase tracking-wider text-white">
                Acesso Rápido
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Inicie uma expedição solo, explore desafios ou crie uma sala multiplayer
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 lg:flex lg:items-center gap-2 w-full lg:w-auto shrink-0">
            <button
              type="button"
              disabled={Boolean(launchingMode)}
              onClick={() => {
                setSoloSetupTab('world')
                setSoloSetupScope(null)
                setSoloSetupOpen(true)
              }}
              className="play-power-sheen w-full lg:w-auto shrink-0 min-h-[42px] sm:min-h-[44px] px-2.5 sm:px-4 lg:px-5 py-2 rounded-xl sm:rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 font-black text-[11px] sm:text-xs inline-flex items-center justify-center gap-1.5 sm:gap-2 shadow-[0_8px_20px_-6px_rgba(34,211,238,0.45)] transition cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
            >
              {launchingMode ? (
                <Loader2 size={15} className="animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Play size={14} fill="currentColor" className="shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">Jogar Solo</span>
            </button>

            <button
              type="button"
              disabled={Boolean(launchingMode)}
              onClick={() => {
                setChallengesInitialId(null)
                setChallengesOpen(true)
              }}
              className="play-power-sheen relative w-full lg:w-auto shrink-0 min-h-[42px] sm:min-h-[44px] px-2.5 sm:px-4 lg:px-5 py-2 rounded-xl sm:rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:brightness-110 active:scale-[0.98] text-slate-950 font-black text-[11px] sm:text-xs inline-flex items-center justify-center gap-1.5 sm:gap-2 shadow-[0_8px_20px_-6px_rgba(245,158,11,0.45)] transition cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-amber-300 focus-visible:outline-offset-2"
            >
              <Flame size={14} className="shrink-0" aria-hidden="true" />
              <span>Desafios</span>
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-slate-950/25 text-slate-950 text-[10px] font-black leading-none tabular-nums">
                {GEOGUESS_MODES.filter(m => m.group === 'tematico').length}
              </span>
              {!data.dailyCompletedToday && (
                <span
                  aria-label="Desafio diário disponível"
                  title="Desafio diário disponível hoje"
                  className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
                >
                  <span className="geo-solo-beacon-ping absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-80" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-300 border border-slate-950" />
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={Boolean(launchingMode) || creatingRoom || !canCreateRoom}
              title={!canCreateRoom ? 'Criação de salas indisponível pelas regras da escola' : undefined}
              onClick={() => {
                if (!canCreateRoom) return
                const defaultMultiMode = isStaff || allowedModes.includes('duelo_geografico')
                  ? 'duelo_geografico'
                  : multiPriority.find(m => allowedModes.includes(m)) || 'duelo_geografico'
                setCreateInitialMode(defaultMultiMode)
                setCreateOpen(true)
              }}
              className="play-power-sheen w-full lg:w-auto shrink-0 min-h-[42px] sm:min-h-[44px] px-2.5 sm:px-4 lg:px-5 py-2 rounded-xl sm:rounded-2xl bg-gradient-to-r from-violet-500 via-fuchsia-500 to-indigo-500 hover:brightness-110 active:scale-[0.98] text-white font-black text-[11px] sm:text-xs inline-flex items-center justify-center gap-1.5 sm:gap-2 border border-violet-300/35 shadow-[0_8px_20px_-6px_rgba(139,92,246,0.5)] transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-violet-300 focus-visible:outline-offset-2"
            >
              <Users size={14} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{canCreateRoom ? 'Criar Sala' : 'Sala Pausada'}</span>
            </button>
          </div>
        </section>

        {/* Tier 2: Dedicated Full-Width Navigation Tabs Dock (desktop/tablet only; mobile uses sidebar dock) */}
        <div className="hidden md:block rounded-2xl sm:rounded-[1.35rem] bg-slate-950/80 border border-white/12 p-1.5 backdrop-blur-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_14px_34px_-18px_rgba(0,0,0,0.85)]">
          <div
            role="tablist"
            aria-label="Seções do Impacto - Geo"
            style={{ scrollSnapType: 'inline proximity' }}
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar play-scroll-fade"
          >
            {visibleTabs.map((tab, idx) => {
              const active = effectiveTab === tab.id
              const style = GEO_TAB_STYLES[tab.id]
              const Icon = style.icon
              return (
                <button
                  key={tab.id}
                  ref={el => {
                    tabRefs.current[tab.id] = el
                  }}
                  id={`geo-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  style={{ scrollSnapAlign: 'start' }}
                  onClick={() => selectLobbyTab(tab.id)}
                  onKeyDown={e => handleTabKeyDown(e, idx)}
                  className={`play-arena-tab flex-none xl:flex-1 min-w-fit min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-black inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-[-2px] ${
                    active
                      ? style.activeClass
                      : 'border-transparent bg-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Icon
                    size={15}
                    aria-hidden={true}
                    className={`shrink-0 ${active ? style.activeIconClass : style.idleIconClass}`}
                  />
                  <span>{tab.title}</span>
                  {tab.id === 'salas' && openRooms.length > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-black leading-none tabular-nums">
                      <span
                        aria-hidden="true"
                        className="play-arena-beacon w-1.5 h-1.5 rounded-full bg-emerald-400 text-emerald-400 shrink-0"
                      />
                      {openRooms.length}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {(pendingMatches.length > 0 || recentSettledMatches.length > 0) && !data.actor?.isGuardianReadOnly && (
        <section className="play-card rounded-3xl p-4 sm:p-5 border border-amber-400/35 bg-gradient-to-br from-amber-950/35 via-slate-950/85 to-cyan-950/25 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
              <Sparkles size={16} className="text-amber-300" aria-hidden="true" />
              Suas Partidas em Andamento &amp; Resultados Prontos
            </h2>
            <button
              type="button"
              disabled={refreshingRooms}
              onClick={() => void refreshOpenRooms(true)}
              className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw size={11} className={refreshingRooms ? 'animate-spin' : ''} /> Atualizar
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {recentSettledMatches.map((m: any) => (
              <div
                key={`settled-${m.id}`}
                className="rounded-2xl bg-slate-950/80 border border-emerald-400/45 p-4 space-y-2.5 flex flex-col justify-between shadow-[0_0_24px_-12px_rgba(16,185,129,0.55)]"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[9px] font-black uppercase">
                      🏁 Resultado Final Pronto!
                    </span>
                    <button
                      type="button"
                      onClick={() => markSettledSeen(String(m.id))}
                      aria-label="Dispensar aviso"
                      className="text-slate-400 hover:text-white text-xs font-black px-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="text-sm font-black text-white truncate">
                    {m.modeEmoji} {m.title || m.modeName}
                  </div>
                  <div className="text-[11px] text-slate-300 font-bold flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    <span className="text-amber-300">#{m.finalRank}º de {m.totalParticipants}</span>
                    <span>•</span>
                    <span className="text-cyan-300">{Number(m.totalScore || 0).toLocaleString('pt-BR')} pts</span>
                    {m.xpAwarded > 0 && <span className="text-emerald-300">+{m.xpAwarded} XP</span>}
                    {m.coinsAwarded > 0 && <span className="text-yellow-300">+{m.coinsAwarded} 🪙</span>}
                  </div>
                  {m.mode === 'sobrevivencia' && m.winnerName && (
                    <div className="text-[10.5px] font-black text-amber-200/95 truncate tabular-nums">
                      👑 Campeão: {m.winnerIsBot ? '🤖 ' : ''}
                      {String(m.winnerName).split(' ')[0]} ({Number(m.winnerScore || 0).toLocaleString('pt-BR')} pts)
                    </div>
                  )}
                  {m.crateEligible && !m.crateAlreadyClaimed && (() => {
                    const tierMeta =
                      typeof m.crateTier === 'string' && m.crateTier in CRATE_TIER_META
                        ? CRATE_TIER_META[m.crateTier as CrateTier]
                        : null
                    return (
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/45 text-fuchsia-200 text-[10px] font-black">
                        {tierMeta
                          ? `${tierMeta.emoji} ${tierMeta.label} disponível para abrir!`
                          : '🎁 Caixa disponível para abrir!'}
                      </div>
                    )
                  })()}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    markSettledSeen(String(m.id))
                    router.push(withPlayContext(`/impacto-play/geo/${m.id}`))
                  }}
                  className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 text-xs font-black cursor-pointer transition"
                >
                  🏆 Ver Pódio &amp; Resultado
                </button>
              </div>
            ))}

            {pendingMatches.map((m: any) => {
              const isPausedSolo = Boolean(m.isSolo && !m.hasLeft)
              const mm = typeof m.raceRemainingMs === 'number'
                ? String(Math.floor(Math.max(0, m.raceRemainingMs) / 60000)).padStart(2, '0')
                : null
              const ss = typeof m.raceRemainingMs === 'number'
                ? String(Math.floor((Math.max(0, m.raceRemainingMs) % 60000) / 1000)).padStart(2, '0')
                : null
              return (
                <div
                  key={`pending-${m.id}`}
                  className="rounded-2xl bg-slate-950/80 border border-amber-400/40 p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-black uppercase">
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200">
                        {isPausedSolo
                          ? '⏸️ Expedição Pausada'
                          : m.hasLeft
                            ? '⏳ Em Andamento — Resultado Pendente'
                            : '🎮 Partida em Andamento'}
                      </span>
                    </div>
                    <div className="text-sm font-black text-white truncate">
                      {m.modeEmoji} {m.title || m.modeName}
                    </div>
                    <div className="text-[11px] text-slate-300 font-bold flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span className="text-cyan-300">{Number(m.myScore || 0).toLocaleString('pt-BR')} pts</span>
                      <span>•</span>
                      {m.mode === 'sobrevivencia' ? (
                        <span>
                          Aguardando terminarem {m.survivalFinishedCount ?? 0}/{m.survivalTotalCount ?? 0} • Restam {m.aliveTotalCount} vivos
                        </span>
                      ) : m.mode === 'corrida_global' && (m.myRaceFinished || m.hasLeft) ? (
                        <span>
                          ⏳ Aguardando terminarem {m.raceFinishedHumansCount ?? 0}/{m.raceTotalHumansCount ?? 0}
                        </span>
                      ) : m.mode === 'corrida_global' && mm !== null && ss !== null ? (
                        <span>⏱️ ~{mm}:{ss}</span>
                      ) : (
                        <span>
                          Rodada {m.currentRound + 1}
                          {m.unlimitedRounds ? '' : `/${m.roundCount}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => router.push(withPlayContext(`/impacto-play/geo/${m.id}`))}
                      className="flex-1 py-2.5 rounded-xl bg-amber-500/22 hover:bg-amber-500/35 border border-amber-400/45 text-amber-100 text-xs font-black cursor-pointer transition"
                    >
                      {m.mode === 'corrida_global' && (m.myRaceFinished || m.hasLeft)
                        ? `👁️ Ver Espera (${m.raceFinishedHumansCount ?? 0}/${m.raceTotalHumansCount ?? 0}) →`
                        : m.hasLeft
                          ? '👁️ Acompanhar ao Vivo →'
                          : '▶ Retomar Expedição'}
                    </button>
                    {isPausedSolo && (
                      <button
                        type="button"
                        disabled={abandoningRoomId === m.id}
                        onClick={() => void handleAbandonPendingRoom(String(m.id))}
                        className="px-3 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/28 border border-rose-400/40 text-rose-200 text-xs font-black cursor-pointer disabled:opacity-50 transition"
                      >
                        {abandoningRoomId === m.id ? <Loader2 size={13} className="animate-spin" /> : 'Encerrar'}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <div role="tabpanel" aria-labelledby={`geo-tab-${effectiveTab}`}>
      {/* TAB: SALAS & DUELOS */}
      {effectiveTab === 'salas' && (
        <div className="space-y-5">
          <form onSubmit={handleJoinPin} className="play-card rounded-3xl p-5 border border-cyan-400/30 space-y-3">
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <Hash size={17} className="text-cyan-300" /> Entrar em Sala por PIN
            </h2>
            <div className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pinCode}
                onChange={e => setPinCode(e.target.value.replace(/\D/g, ''))}
                placeholder="PIN de 6 dígitos"
                className="flex-1 min-w-0 min-h-[44px] rounded-2xl px-3 sm:px-4 py-2.5 font-mono text-base font-black tracking-widest text-center"
              />
              <button
                type="submit"
                disabled={joiningPin}
                className="shrink-0 min-h-[44px] px-5 py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-60"
              >
                {joiningPin ? 'Entrando...' : 'Entrar'}
              </button>
            </div>
          </form>

          <div className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-black text-white">Salas Abertas Agora ({openRooms.length})</h3>
              <button
                type="button"
                disabled={refreshingRooms}
                onClick={() => void refreshOpenRooms(true)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw size={12} className={refreshingRooms ? 'animate-spin' : ''} /> Atualizar
              </button>
            </div>
            {openRooms.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                Nenhuma sala aberta no momento. Crie uma sala agora e compartilhe o PIN com seus colegas!
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {openRooms.map((r: any) => {
                  const rMode = GEOGUESS_MODES.find(m => m.id === r.mode)
                  const canClose = isStaff || r.host_player_id === data.actor?.playerId
                  const ageLabel = formatRelativeAge(r.created_at)
                  const isWaiting = r.status === 'waiting'
                  const ctaLabel =
                    isStaff && !isWaiting && !r.isParticipant
                      ? 'Assistir Sala →'
                      : !isWaiting
                        ? 'Retomar Partida →'
                        : r.isHost || r.isParticipant
                          ? 'Voltar ao Lobby →'
                          : isStaff
                            ? 'Jogar Agora →'
                            : 'Entrar Agora →'
                  return (
                    <div key={r.id} className="rounded-2xl bg-slate-950/75 border border-white/12 p-4 space-y-2.5 flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-black uppercase">
                          <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-400/35">
                            {rMode?.emoji} {rMode?.shortName || r.mode}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full border ${
                            isWaiting
                              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                              : 'bg-sky-500/20 text-sky-200 border-sky-400/40'
                          }`}>
                            {isWaiting ? '🟢 Aguardando' : '🎮 Em Andamento'}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full border ${
                            r.isPrivate
                              ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                              : 'bg-white/10 text-slate-200 border-white/20'
                          }`}>
                            {r.isPrivate ? '🔒 PIN' : '🌐 Pública'}
                          </span>
                          {r.isRematch && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                              🔁 Revanche
                            </span>
                          )}
                          {r.teamFormat && r.teamFormat !== 'ffa' && (
                            <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-200 border border-violet-400/40">
                              {String(r.teamFormat).replace('v', '×')}
                            </span>
                          )}
                          {r.unlimitedRounds && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40">
                              ∞ Ilimitado
                            </span>
                          )}
                          {r.noRoundTimer && r.totalTimeSec && (
                            <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200 border border-sky-400/40">
                              ⏱️ {Math.round(r.totalTimeSec / 60)}m total
                            </span>
                          )}
                        </div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-black text-white truncate">{r.title}</div>
                            <div className="text-[11px] text-slate-400">
                              Host: {r.host_name} • PIN {r.code}
                              {r.geoScopeLabel ? ` • ${r.geoScopeLabel}` : ''}
                            </div>
                          </div>
                          {ageLabel && (
                            <span className="shrink-0 text-[10px] font-bold text-slate-500">{ageLabel}</span>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-slate-300 flex items-center gap-2">
                          <span>👤 {r.humanCount ?? r.playerCount} humano(s)</span>
                          {Number(r.botCount || 0) > 0 && <span>🤖 {r.botCount} bot(s)</span>}
                          {r.openHumanCapacity ? (
                            <span className="text-emerald-300">• ♾️ Aberto</span>
                          ) : (
                            <span className="text-slate-400">• máx {r.maxPlayers}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => router.push(withPlayContext(`/impacto-play/geo/${r.id}`))}
                          className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500/25 to-emerald-500/25 hover:from-cyan-500/40 hover:to-emerald-500/40 border border-cyan-400/45 text-cyan-100 text-xs font-black cursor-pointer transition"
                        >
                          {ctaLabel}
                        </button>
                        {isStaff && isWaiting && !r.isParticipant && (
                          <button
                            type="button"
                            onClick={() => router.push(withPlayContext(`/impacto-play/geo/${r.id}?spectate=1`))}
                            title="Entrar apenas como espectador / telão"
                            className="px-3 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-slate-200 text-xs font-black cursor-pointer transition"
                          >
                            Assistir
                          </button>
                        )}
                        {canClose && (
                          <button
                            type="button"
                            disabled={closingRoomId === r.id}
                            onClick={() => void handleCloseRoom(r.id)}
                            title="Encerrar sala"
                            aria-label="Encerrar sala"
                            className="px-3 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/28 border border-rose-400/40 text-rose-200 text-xs font-black inline-flex items-center gap-1 cursor-pointer transition disabled:opacity-50"
                          >
                            {closingRoomId === r.id ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              <>
                                <Trash2 size={13} />
                                <span className="hidden sm:inline">Encerrar</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: PASSAPORTE VIRTUAL */}
      {effectiveTab === 'passaporte' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Link
              href={withPlayContext('/impacto-play/missoes?game=geoguess')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-100 text-xs font-black transition"
            >
              🎯 Missões &amp; Conquistas Geo →
            </Link>
          </div>
          <GeoPassportPanel
            playerName={playerDisplayName}
            turma={data.actor?.turma}
            passport={passport}
            rankInfo={rankInfo}
            continentProgress={data.continentProgress || {}}
            frameId={data.cosmetics?.frameId}
            cosmetics={data.cosmetics || undefined}
            avatarCompose={avatarCompose}
            hideHeroCard
          />
        </div>
      )}

      {/* TAB: PODERES & EVENTOS */}
      {effectiveTab === 'poderes' && (
        <GeoPowersEventsShowcase
          powersEnabled={rules.powersEnabled !== false}
          eventsEnabled={rules.eventsEnabled !== false}
          allowedPowers={rules.allowedPowers}
          allowedEvents={rules.allowedEvents}
          isStaff={isStaff}
          eventEffects={rules.eventEffects}
          powerEffects={rules.powerEffects}
        />
      )}

      {/* TAB: DICAS DE IDENTIFICAÇÃO */}
      {effectiveTab === 'dicas' && (
        <GeoTipsGuide
          onStartPractice={() => {
            setSoloSetupTab('world')
            setSoloSetupScope(null)
            setSoloSetupOpen(true)
          }}
        />
      )}

      {/* TAB: TORNEIOS & INTERCLASSES */}
      {effectiveTab === 'torneios' && (
        <div className="space-y-4">
          <div className="play-card rounded-3xl p-5 border border-amber-400/30 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <Trophy size={18} className="text-amber-300" /> Torneios Escolares & Interclasses
              </h2>
              <p className="text-xs text-slate-300">
                Disputas sazonais saudáveis entre turmas e segmentos do Colégio Impacto.
              </p>
            </div>
            {isStaff && (
              <Link
                href="/impacto-play/geo/admin"
                className="min-h-[40px] px-4 py-2 rounded-2xl bg-amber-500 text-slate-950 text-xs font-black inline-flex items-center justify-center hover:brightness-110 transition"
              >
                Gerenciar Torneios →
              </Link>
            )}
          </div>

          {tournaments.length === 0 ? (
            <div className="play-card rounded-3xl p-8 text-center space-y-2 border border-white/10">
              <Crown size={32} className="text-amber-300 mx-auto" />
              <h3 className="text-sm font-black text-white">Nenhum torneio programado ainda</h3>
              <p className="text-xs text-slate-400">
                Enquanto o próximo campeonato interclasses não começa, pratique no modo Interclasses ou crie uma sala com sua turma!
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tournaments.map((t: any) => (
                <div key={t.id} className="play-card rounded-3xl p-5 border border-amber-400/25 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black text-white">{t.title}</span>
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200">
                      {t.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{t.description}</p>
                  <div className="text-[11px] font-bold text-cyan-200 flex items-center gap-2">
                    <MapPin size={12} /> Prêmio: +{t.rewardXp} XP • +{t.rewardCoins} moedas • Título: {t.rewardTitle}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </div>

      <GeoCreateRoomDialog
        open={createOpen}
        initialMode={createInitialMode}
        isStaff={isStaff}
        allowedModes={allowedModes}
        infiniteEnabled={rules.infiniteModeEnabled !== false}
        schoolPowersEnabled={rules.powersEnabled !== false}
        schoolEventsEnabled={rules.eventsEnabled !== false}
        availablePowers={rules.allowedPowers}
        availableEvents={rules.allowedEvents}
        creating={creatingRoom}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreateRoom}
      />

      <GeoSoloSetupDialog
        open={soloSetupOpen}
        initialTab={soloSetupTab}
        initialScope={soloSetupScope}
        allowedModes={allowedModes}
        isStaff={isStaff}
        soloMedals={soloMedals}
        infiniteEnabled={rules.infiniteModeEnabled !== false}
        defaultUseInfinite={useInfiniteEngine}
        schoolPowersEnabled={rules.powersEnabled !== false}
        schoolEventsEnabled={rules.eventsEnabled !== false}
        availablePowers={rules.allowedPowers}
        availableEvents={rules.allowedEvents}
        launching={Boolean(launchingMode)}
        onClose={() => setSoloSetupOpen(false)}
        onStart={payload => {
          setUseInfiniteEngine(payload.useInfiniteEngine)
          void startQuickMode(payload.mode, {
            geoScope: payload.geoScope,
            roundCount: payload.roundCount,
            roundDurationSec: payload.roundDurationSec,
            useInfiniteOverride: payload.useInfiniteEngine,
            allowStreetWalk: payload.allowStreetWalk,
            powersEnabled: payload.powersEnabled,
            eventsEnabled: payload.eventsEnabled,
            allowedPowers: payload.allowedPowers,
            allowedEvents: payload.allowedEvents,
          })
        }}
      />

      <GeoChallengesDialog
        open={challengesOpen}
        initialChallengeId={challengesInitialId}
        allowedModes={allowedModes}
        isStaff={isStaff}
        soloMedals={soloMedals}
        dailyCompletedToday={Boolean(data.dailyCompletedToday)}
        dailyDateKey={data.dailyDateKey}
        infiniteEnabled={rules.infiniteModeEnabled !== false}
        defaultUseInfinite={useInfiniteEngine}
        schoolPowersEnabled={rules.powersEnabled !== false}
        schoolEventsEnabled={rules.eventsEnabled !== false}
        availablePowers={rules.allowedPowers}
        availableEvents={rules.allowedEvents}
        eventEffects={rules.eventEffects}
        launching={Boolean(launchingMode)}
        onClose={() => setChallengesOpen(false)}
        onStart={payload => {
          setChallengesOpen(false)
          const targetModeDef = GEOGUESS_MODES.find(m => m.id === payload.mode)
          if (!targetModeDef?.useCuratedOnly && payload.mode !== 'desafio_diario') {
            setUseInfiniteEngine(payload.useInfiniteEngine)
          }
          void startQuickMode(payload.mode, {
            roundCount: payload.roundCount,
            roundDurationSec: payload.roundDurationSec,
            useInfiniteOverride: payload.useInfiniteEngine,
            allowStreetWalk: payload.allowStreetWalk,
            powersEnabled: payload.powersEnabled,
            eventsEnabled: payload.eventsEnabled,
            allowedPowers: payload.allowedPowers,
            allowedEvents: payload.allowedEvents,
          })
        }}
      />

      <GeoTakeoffCinematic
        visible={Boolean(launchingTakeoff)}
        instantEnter
        isStageReady={false}
        modeName={launchingTakeoff?.modeName || 'Impacto - Geo'}
        modeEmoji={launchingTakeoff?.modeEmoji}
        is360Mode={Boolean(launchingTakeoff?.is360Mode)}
        isGlobalRace={Boolean(launchingTakeoff?.isGlobalRace)}
        roundNumber={1}
        totalRounds={launchingTakeoff?.roundCount || 5}
        statusLabel={launchingTakeoff?.statusLabel}
        onExit={handleCancelTakeoff}
        exitLabel="Cancelar"
      />
    </div>
  )
}

export default function ImpactoGeoGuessLobbyPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <Loader2 className="animate-spin text-cyan-400" size={38} />
        </div>
      }
    >
      <GeoGuessLobbyInner />
    </Suspense>
  )
}

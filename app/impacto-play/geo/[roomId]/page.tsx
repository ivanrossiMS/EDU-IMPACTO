'use client'

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
  Flame,
  Loader2,
  Map as MapIcon,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Pin,
  PinOff,
  Send,
  ShieldCheck,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import {
  GUARDIAN_MODE_CHANGE_EVENT,
  usePlayContextParams,
  type GuardianModeChangeDetail,
} from '@/lib/impacto-play/guardianModeClient'
import { GeoFamilyRoomView } from '@/components/impacto-play/geoguess/GeoFamilyRoomView'
import { GeoDestinationStage } from '@/components/impacto-play/geoguess/GeoDestinationStage'
import { RewardCrateModal, type CrateApiPayload } from '@/components/impacto-play/RewardCrateModal'
import { GeoPowersBar } from '@/components/impacto-play/geoguess/GeoPowersBar'
import {
  GeoEventBanner,
  GeoTakeoffCinematic,
} from '@/components/impacto-play/geoguess/GeoCinematics'
import {
  GeoGuessSubmitButton,
  GeoSavingButtonDecor,
} from '@/components/impacto-play/geoguess/GeoGuessSubmitButton'
import { GeoMovementRuleNotice } from '@/components/impacto-play/geoguess/GeoMovementRuleNotice'
import { GeoSpectatorDirectorBar } from '@/components/impacto-play/geoguess/GeoSpectatorDirectorBar'
import {
  GeoUrgentClockReplacement,
  GeoUrgentCountdownOverlay,
} from '@/components/impacto-play/geoguess/GeoUrgentCountdownOverlay'
import {
  GeoEventAtmosphereLayer,
  GeoEventIntroSplash,
  GeoPowerActivationCinematic,
  GeoSignalTransmissionToast,
  type GeoPowerActivationFXState,
} from '@/components/impacto-play/geoguess/GeoPowerEventFX'
import type { GeoPerfect5kData } from '@/components/impacto-play/geoguess/GeoPerfect5kCinematic'
import type { GeoSurvivalEliminatedData } from '@/components/impacto-play/geoguess/GeoSurvivalEliminatedCinematic'
import type { GeoSurvivalVictoryData } from '@/components/impacto-play/geoguess/GeoSurvivalVictoryCinematic'
import { warmGeoMapResources } from '@/lib/impacto-play/geoguess/mapStyleCache'
import { buildGeoPanoramaTileUrl, buildGeoPreloadUrl } from '@/lib/impacto-play/geoguess/mediaUrl'
import { getInitialCenterTileCoords } from '@/lib/impacto-play/geoguess/panoTiling'

const GeoPanorama360Stage = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoPanorama360Stage').then(m => m.GeoPanorama360Stage),
  { ssr: false, loading: () => <div className="absolute inset-0 bg-slate-950" /> }
)
const GeoInteractiveMap = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoInteractiveMap').then(m => m.GeoInteractiveMap),
  { ssr: false, loading: () => <div className="w-full h-full min-h-[200px] bg-slate-950" /> }
)
const GeoRoundResultStage = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoRoundResultStage').then(m => m.GeoRoundResultStage),
  { ssr: false }
)
const GeoMatchWaitingScreen = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoMatchWaitingScreen').then(m => m.GeoMatchWaitingScreen),
  { ssr: false }
)
const GeoPodiumCeremony = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoPodiumCeremony').then(m => m.GeoPodiumCeremony),
  { ssr: false }
)
const GeoWaitingLobby = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoWaitingLobby').then(m => m.GeoWaitingLobby),
  { ssr: false }
)
const GeoPerfect5kCinematic = dynamic(
  () => import('@/components/impacto-play/geoguess/GeoPerfect5kCinematic').then(m => m.GeoPerfect5kCinematic),
  { ssr: false }
)
const GeoSurvivalEliminatedCinematic = dynamic(
  () =>
    import('@/components/impacto-play/geoguess/GeoSurvivalEliminatedCinematic').then(
      m => m.GeoSurvivalEliminatedCinematic
    ),
  { ssr: false }
)
const GeoSurvivalVictoryCinematic = dynamic(
  () =>
    import('@/components/impacto-play/geoguess/GeoSurvivalVictoryCinematic').then(
      m => m.GeoSurvivalVictoryCinematic
    ),
  { ssr: false }
)
const RewardAchievementCinematic = dynamic(
  () =>
    import('@/components/impacto-play/RewardAchievementCinematic').then(
      m => m.RewardAchievementCinematic
    ),
  { ssr: false }
)
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import { countryCodeToFlagEmoji, type GeoContinent } from '@/lib/impacto-play/geoguess/types'
import {
  GeoGuessRealtimeBridge,
  type GeoCoopMessage,
  type GeoPresenceMember,
  type GeoRealtimeConnectionStatus,
  type GeoSpectatorPovFrame,
  type GeoTeamPinProposal,
} from '@/lib/impacto-play/geoguess/realtime'
import { preloadGeoPanoramaBlob, prewarmTileUrl } from '@/lib/impacto-play/geoguess/clientMediaCache'
import {
  applyOptimisticGeoRoomExit,
  registerPendingGeoExit,
} from '@/lib/impacto-play/geoguess/lobbyCache'
import {
  mergeGeoNextRoundReady,
  mergeGeoRoomSnapshot,
  mergeGeoRoundSync,
  ServerClockEstimator,
} from '@/lib/impacto-play/geoguess/syncState'
import {
  geoSfx,
  isGeoMusicMuted,
  setGeoMusicMode,
  setGeoMusicMuted,
  startGeoMusic,
  stopGeoMusic,
  syncGeoMusicTrack,
} from '@/lib/impacto-play/geoguess/soundEngine'
import {
  notifyPlayHudRefresh,
  triggerLevelUpCinematic,
} from '@/lib/impacto-play/hudEvents'
import {
  GEOGUESS_POWERS,
  normalizeGeoMusicTrackId,
  type GeoDifficulty,
  type GeoEventId,
  type GeoImageQuality,
  type GeoMapProvider,
  type GeoMomentId,
  type GeoMusicTrackId,
  type GeoPowerId,
  type GeoPowerResultPayload,
  type GeoRematchRoomInfo,
  type GeoRoundReveal,
  type GeoStreetGraphClient,
} from '@/lib/impacto-play/geoguess/types'
import { getGeoEventScoreMultiplier } from '@/lib/impacto-play/geoguess/geoEffectsConfig'

function formatClockMMSS(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

const GeoLiveClockDial: React.FC<{
  tone: 'cyan' | 'sky' | 'amber' | 'rose'
  paused?: boolean
  urgent?: boolean
}> = React.memo(({ tone, paused = false, urgent = false }) => {
  const stroke =
    tone === 'rose'
      ? '#fda4af'
      : tone === 'amber'
        ? '#fcd34d'
        : tone === 'sky'
          ? '#7dd3fc'
          : '#67e8f9'
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="w-[17px] h-[17px] sm:w-[19px] sm:h-[19px] shrink-0"
    >
      <circle cx="12" cy="12" r="9.5" stroke={stroke} strokeOpacity="0.28" strokeWidth="1.8" />
      <circle
        cx="12"
        cy="12"
        r="9.5"
        stroke={stroke}
        strokeWidth="1.8"
        strokeDasharray="16 44"
        strokeLinecap="round"
        className="geo-clock-hand"
        data-paused={paused ? 'true' : 'false'}
        data-urgent={urgent ? 'true' : 'false'}
      />
      <line x1="12" y1="2.8" x2="12" y2="5.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
      <line x1="12" y1="18.8" x2="12" y2="21.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.55" />
      <line x1="2.8" y1="12" x2="5.2" y2="12" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.55" />
      <line x1="18.8" y1="12" x2="21.2" y2="12" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeOpacity="0.55" />
      <line
        x1="12"
        y1="12"
        x2="12"
        y2="6.2"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
        className="geo-clock-hand"
        data-paused={paused ? 'true' : 'false'}
        data-urgent={urgent ? 'true' : 'false'}
      />
      <circle cx="12" cy="12" r="1.8" fill={stroke} />
    </svg>
  )
})
GeoLiveClockDial.displayName = 'GeoLiveClockDial'

const PREBOOT_TTL_MS = 20_000
type PrebootEntry = {
  ts: number
  room: any
  actor?: { playerId?: string; displayName?: string; isStaff?: boolean; isGuardianReadOnly?: boolean; isMirrorSession?: boolean } | null
  rules?: {
    allowedPowers?: GeoPowerId[]
    mapProvider?: GeoMapProvider
    imageQuality?: GeoImageQuality
    musicTrack?: GeoMusicTrackId
  } | null
  fromTakeoff?: boolean
  takeoffStartedAt?: number
}
type ActiveTakeoffMeta = {
  ts: number
  modeName: string
  modeEmoji?: string
  is360Mode?: boolean
  isGlobalRace?: boolean
  roundNumber?: number
  totalRounds?: number
  statusLabel?: string
}
const ACTIVE_TAKEOFF_KEY = 'impacto_geo_active_takeoff'
const prebootRoomCache = new Map<string, PrebootEntry>()
const EMPTY_CONTINENTS: GeoContinent[] = []
const EMPTY_ELIM_BOUNDS: Array<{ continent: GeoContinent; bounds: [[number, number], [number, number]] }> = []
const EMPTY_STRINGS: string[] = []

function readPrebootEntry(roomId: string): PrebootEntry | null {
  const cachedMem = prebootRoomCache.get(roomId)
  if (cachedMem) {
    if (Date.now() - cachedMem.ts < PREBOOT_TTL_MS && cachedMem.room?.id === roomId) {
      return cachedMem
    }
    prebootRoomCache.delete(roomId)
  }
  try {
    const raw = sessionStorage.getItem(`impacto_geo_preboot_${roomId}`)
    if (!raw) return null
    sessionStorage.removeItem(`impacto_geo_preboot_${roomId}`)
    const parsed = JSON.parse(raw)
    const ts = Number(parsed?.ts || 0)
    if (parsed?.room?.id === roomId && Date.now() - ts < PREBOOT_TTL_MS) {
      const entry: PrebootEntry = {
        ts,
        room: parsed.room,
        actor: parsed.actor || null,
        rules: parsed.rules || null,
        fromTakeoff: Boolean(parsed.fromTakeoff),
        takeoffStartedAt: typeof parsed.takeoffStartedAt === 'number' ? parsed.takeoffStartedAt : undefined,
      }
      prebootRoomCache.set(roomId, entry)
      return entry
    }
  } catch {}
  return null
}

function readActiveTakeoffMeta(): ActiveTakeoffMeta | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_TAKEOFF_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    const ts = Number(parsed?.ts || 0)
    if (Date.now() - ts < PREBOOT_TTL_MS) {
      return {
        ts,
        modeName: String(parsed?.modeName || 'Impacto - Geo'),
        modeEmoji: parsed?.modeEmoji ? String(parsed.modeEmoji) : undefined,
        is360Mode: Boolean(parsed?.is360Mode),
        isGlobalRace: Boolean(parsed?.isGlobalRace),
        roundNumber: Number(parsed?.roundNumber || 1),
        totalRounds: Number(parsed?.totalRounds || 5),
        statusLabel: parsed?.statusLabel ? String(parsed.statusLabel) : undefined,
      }
    }
    sessionStorage.removeItem(ACTIVE_TAKEOFF_KEY)
  } catch {}
  return null
}

function clearActiveTakeoffMeta() {
  try {
    sessionStorage.removeItem(ACTIVE_TAKEOFF_KEY)
  } catch {}
}

function GeoGuessArenaInner() {
  const params = useParams<{ roomId: string }>()
  const searchParams = useSearchParams()
  const router = useRouter()
  const { withPlayContext } = usePlayContextParams()
  const roomId = decodeURIComponent(String(params?.roomId || ''))
  const initialPreboot = useMemo(
    () => (typeof window !== 'undefined' ? readPrebootEntry(roomId) : null),
    [roomId]
  )
  const initialActiveTakeoff = useMemo(
    () => (typeof window !== 'undefined' ? readActiveTakeoffMeta() : null),
    []
  )
  const initialRoom = initialPreboot?.room ?? null
  const initialIsPlaying = Boolean(initialRoom?.status === 'playing' && initialRoom?.currentRoundClient)

  const [room, setRoom] = useState<any>(initialRoom)
  const [allowedPowers, setAllowedPowers] = useState<GeoPowerId[]>(() =>
    Array.isArray(initialPreboot?.rules?.allowedPowers) ? initialPreboot.rules.allowedPowers : []
  )
  const [mapProvider, setMapProvider] = useState<GeoMapProvider>(
    () => (initialPreboot?.rules?.mapProvider as GeoMapProvider) || 'openfreemap'
  )
  const [imageQuality, setImageQuality] = useState<GeoImageQuality>(
    () => (initialPreboot?.rules?.imageQuality as GeoImageQuality) || 'balanced'
  )
  const [musicTrack, setMusicTrack] = useState<GeoMusicTrackId>(() =>
    normalizeGeoMusicTrackId(initialPreboot?.rules?.musicTrack)
  )
  const [panoQualityState, setPanoQualityState] = useState<'sd' | 'upgrading' | 'hd'>('sd')
  const [loading, setLoading] = useState(!initialRoom)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [myPlayerId, setMyPlayerId] = useState(() => initialPreboot?.actor?.playerId || '')
  const effectiveMyPlayerId = myPlayerId || String(room?.viewerPlayerId || '')
  const [myDisplayName, setMyDisplayName] = useState(() => initialPreboot?.actor?.displayName || 'Explorador')
  const [isGuardianReadOnly, setIsGuardianReadOnly] = useState(() =>
    Boolean(initialPreboot?.actor?.isGuardianReadOnly)
  )
  const [isStaffActor, setIsStaffActor] = useState(() =>
    Boolean(initialPreboot?.actor?.isStaff)
  )
  const [explicitSpectatorMode, setExplicitSpectatorMode] = useState(() =>
    Boolean(searchParams?.get('spectate') === '1')
  )
  const [isMirrorSession, setIsMirrorSession] = useState(() =>
    Boolean(initialPreboot?.actor?.isMirrorSession)
  )
  const isReadOnlyViewer = isGuardianReadOnly || isMirrorSession
  const isMeParticipantInRoom = Boolean(
    room?.participants?.some((p: any) => !p.isBot && p.playerId === effectiveMyPlayerId)
  )
  const isStaffSpectator = Boolean(
    isStaffActor && (explicitSpectatorMode || (room && !isMeParticipantInRoom))
  )
  const isSpectator = Boolean(isReadOnlyViewer || isStaffSpectator)
  const isEffectiveSpectatorRole = isStaffSpectator || isReadOnlyViewer
  const isCrateReadOnly = isEffectiveSpectatorRole
  const applyActorSummary = useCallback((actorLike: any) => {
    if (!actorLike || typeof actorLike !== 'object') return ''
    const pid = actorLike.playerId ? String(actorLike.playerId) : ''
    if (pid) setMyPlayerId(pid)
    if (actorLike.displayName) setMyDisplayName(String(actorLike.displayName))
    if (typeof actorLike.isStaff === 'boolean') {
      setIsStaffActor(actorLike.isStaff)
    }
    if (typeof actorLike.isGuardianReadOnly === 'boolean') {
      setIsGuardianReadOnly(actorLike.isGuardianReadOnly)
    }
    if (typeof actorLike.isMirrorSession === 'boolean') {
      setIsMirrorSession(actorLike.isMirrorSession)
    }
    return pid
  }, [])

  const [selectedPin, setSelectedPin] = useState<{ lat: number; lng: number } | null>(null)
  const [secondPin, setSecondPin] = useState<{ lat: number; lng: number } | null>(null)
  const [zoomScale, setZoomScale] = useState(1)
  const [useSecondaryImg, setUseSecondaryImg] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loadingPower, setLoadingPower] = useState<GeoPowerId | null>(null)
  const [stepping, setStepping] = useState(false)
  const [streetGraphState, setStreetGraphState] = useState<{
    key: string
    graph: GeoStreetGraphClient | null
  }>({ key: '', graph: null })
  const [loadingStreetGraph, setLoadingStreetGraph] = useState(false)
  const [expandingGraph, setExpandingGraph] = useState(false)
  const expandingCountRef = useRef(0)
  const expandedNodeIdsRef = useRef<Set<string>>(new Set())
  const [activePowers, setActivePowers] = useState<Record<string, GeoPowerResultPayload>>(
    () => initialRoom?.myActivePowers || {}
  )
  const [extraSeconds, setExtraSeconds] = useState(() =>
    Number(initialRoom?.myActivePowers?.tempo_extra?.extraSeconds || 0)
  )
  const [powerFx, setPowerFx] = useState<GeoPowerActivationFXState | null>(null)
  const [perfect5kFx, setPerfect5kFx] = useState<GeoPerfect5kData | null>(null)
  const [elimCinematicFx, setElimCinematicFx] = useState<GeoSurvivalEliminatedData | null>(null)
  const [survivalVictoryFx, setSurvivalVictoryFx] = useState<GeoSurvivalVictoryData | null>(null)
  const [geoAchievementCelebration, setGeoAchievementCelebration] = useState<any[] | null>(null)
  const [showCrateModal, setShowCrateModal] = useState(false)
  const [crateClaimedPayload, setCrateClaimedPayload] = useState<CrateApiPayload | null>(null)
  const [podiumCinematicDone, setPodiumCinematicDone] = useState(false)
  const [levelUpActive, setLevelUpActive] = useState(false)
  const crateAutoOpenedRef = useRef(false)
  const celebratedPerfectKeysRef = useRef<Set<string>>(new Set())
  const celebratedElimKeysRef = useRef<Set<string>>(new Set())
  const celebratedSurvivalWinRoomsRef = useRef<Set<string>>(new Set())
  const celebratedMatchFinishRoomRef = useRef<string>('')
  const pendingLevelUpRef = useRef<Parameters<typeof triggerLevelUpCinematic>[0] | null>(null)

  const launchLevelUp = useCallback((payload: Parameters<typeof triggerLevelUpCinematic>[0]) => {
    setLevelUpActive(true)
    const userOnAfterDismiss = payload.onAfterDismiss
    triggerLevelUpCinematic({
      ...payload,
      onAfterDismiss: () => {
        userOnAfterDismiss?.()
        setLevelUpActive(false)
      },
    })
  }, [])

  const handleOpenCrate = useCallback(() => {
    crateAutoOpenedRef.current = true
    setShowCrateModal(true)
  }, [])
  const handleCloseCrate = useCallback(() => setShowCrateModal(false), [])
  const handleCrateClaimed = useCallback((payload: CrateApiPayload) => setCrateClaimedPayload(payload), [])
  const handlePodiumCinematicComplete = useCallback(() => setPodiumCinematicDone(true), [])

  useEffect(() => {
    setShowCrateModal(false)
    setCrateClaimedPayload(null)
    setPodiumCinematicDone(false)
    setLevelUpActive(false)
    setSurvivalWaitingView(false)
    setElimCinematicFx(null)
    setSurvivalVictoryFx(null)
    setFinalizingResults(false)
    setMoveRuleNoticeOpen(false)
    setEventSplashDoneRoundKey('')
    shownMoveNoticeRoundKeyRef.current = ''
    setSpectateTargetId(null)
    setSpectatorFollowLocked(true)
    setPovByPlayerId({})
    setWantsLiveSpectateFromWait(false)
    setPresenceMembers([])
    presenceMembersRef.current = []
    sentRoundReadyKeyRef.current = ''
    setLocalReadyRoundKey('')
    localReadyRoundKeyRef.current = ''
    readyInFlightKeyRef.current = ''
    confirmedRoundReadyKeyRef.current = ''
    readyRetryCountRef.current = {}
    if (readyRetryTimerRef.current) {
      clearTimeout(readyRetryTimerRef.current)
      readyRetryTimerRef.current = null
    }
    crateAutoOpenedRef.current = false
  }, [roomId])

  const triggerMatchFinishCelebrations = useCallback(
    (summary: any, opts?: { deferLevelUpFor5k?: boolean }) => {
      if (!summary || !room?.id) return
      if (celebratedMatchFinishRoomRef.current === room.id) return
      const newAchDetails = Array.isArray(summary?.newlyUnlockedAchievementDetails)
        ? summary.newlyUnlockedAchievementDetails
        : []
      const hasLevelUp = Boolean(summary?.leveledUp && summary?.newLevel)
      if (newAchDetails.length === 0 && !hasLevelUp) return
      celebratedMatchFinishRoomRef.current = room.id
      if (newAchDetails.length > 0) {
        setGeoAchievementCelebration(newAchDetails)
      }
      if (hasLevelUp) {
        const levelUpPayload = {
          playerId: room?.myPlayerId || myPlayerId,
          oldLevel: summary.oldLevel || summary.newLevel - 1,
          newLevel: summary.newLevel,
          xpEarned: summary.xpAwarded,
          coinsEarned: summary.coinsAwarded,
          displayName: myDisplayName,
          source: 'geoguess' as const,
        }
        if (opts?.deferLevelUpFor5k || newAchDetails.length > 0) {
          pendingLevelUpRef.current = levelUpPayload
        } else {
          launchLevelUp(levelUpPayload)
        }
      }
    },
    [room?.id, room?.myPlayerId, myPlayerId, myDisplayName, launchLevelUp]
  )
  const [eventSplashOpen, setEventSplashOpen] = useState(false)
  const [eventSplashDoneRoundKey, setEventSplashDoneRoundKey] = useState('')
  const [moveRuleNoticeOpen, setMoveRuleNoticeOpen] = useState(false)
  const [mapPowerPulse, setMapPowerPulse] = useState<{ color: string; label: string } | null>(null)
  const [mapPeekActive, setMapPeekActive] = useState(false)
  const [timeBoostFlash, setTimeBoostFlash] = useState(false)
  const shownEventSplashKeyRef = useRef('')
  const shownMoveNoticeRoundKeyRef = useRef('')
  const currentRoundKeyRef = useRef('')
  const mapPeekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mapPulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handlePowerFxDone = useCallback(() => setPowerFx(null), [])
  const handleDismissMoveRuleNotice = useCallback(() => setMoveRuleNoticeOpen(false), [])
  const handleDismissEventSplash = useCallback(() => {
    setEventSplashOpen(false)
    if (currentRoundKeyRef.current) {
      setEventSplashDoneRoundKey(currentRoundKeyRef.current)
    }
  }, [])
  const compassLabel = activePowers.bussola_magica?.compassDirectionPt || ''
  const compassDeg = activePowers.bussola_magica?.compassBearingDeg || 0
  const compassDir = useMemo(
    () => (compassLabel ? { deg: compassDeg, label: compassLabel } : null),
    [compassLabel, compassDeg]
  )

  // GeoGuessr Floating Minimap UX
  const [mapHovered, setMapHovered] = useState(false)
  const [mapPinned, setMapPinned] = useState(false)
  const [mapSize, setMapSize] = useState<'md' | 'lg'>('lg')
  const [mobileMapOpen, setMobileMapOpen] = useState(false)
  const [mobileMapExpanded, setMobileMapExpanded] = useState(false)
  const [reviewPhotoOpen, setReviewPhotoOpen] = useState(false)
  const [coopOpen, setCoopOpen] = useState(false)

  const [reveal, setReveal] = useState<GeoRoundReveal | null>(null)
  const [isMatchFinished, setIsMatchFinished] = useState(false)
  const [matchSummary, setMatchSummary] = useState<any>(null)
  const [showPodium, setShowPodium] = useState(false)
  const [showTakeoff, setShowTakeoff] = useState(initialIsPlaying)
  const [takeoffInstant, setTakeoffInstant] = useState(() => Boolean(initialPreboot?.fromTakeoff))
  const [takeoffContinue, setTakeoffContinue] = useState(() => Boolean(initialPreboot?.fromTakeoff))
  const [advancingNextRound, setAdvancingNextRound] = useState(false)
  const [takeoffMeta, setTakeoffMeta] = useState<{
    roundNumber: number
    totalRounds: number
    eventId: GeoEventId | null
    isNextRound: boolean
    statusLabel?: string
  }>(() =>
    initialIsPlaying
      ? {
          roundNumber: (initialRoom.currentRound || 0) + 1,
          totalRounds: initialRoom.roundCount || 5,
          eventId: initialRoom.currentRoundClient?.eventId || null,
          isNextRound: false,
          statusLabel: initialRoom.useInfiniteEngine
            ? 'Sincronizando cenário 360° — a contagem começa assim que tudo carregar!'
            : 'Sincronizando cenário e mapa — a contagem começa assim que tudo carregar!',
        }
      : { roundNumber: 1, totalRounds: 5, eventId: null, isNextRound: false }
  )
  const [activeMoments, setActiveMoments] = useState<GeoMomentId[]>([])
  const [musicMuted, setMusicMuted] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const [rematchInfo, setRematchInfo] = useState<GeoRematchRoomInfo | null>(
    () => initialRoom?.rematchRoom ?? null
  )
  const toastedRematchIdRef = useRef<string>('')

  const [coopText, setCoopText] = useState('')
  const [coopMessages, setCoopMessages] = useState<GeoCoopMessage[]>(() => initialRoom?.coopMessages || [])
  const [teamPinProposals, setTeamPinProposals] = useState<Record<string, GeoTeamPinProposal>>({})
  const [coopUnread, setCoopUnread] = useState(0)
  const coopOpenRef = useRef(false)
  const timeBoostTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [presenceMembers, setPresenceMembers] = useState<GeoPresenceMember[]>([])
  const [myAvatarUrl, setMyAvatarUrl] = useState('')
  const [spectateTargetId, setSpectateTargetId] = useState<string | null>(null)
  const [spectatorFollowLocked, setSpectatorFollowLocked] = useState(true)
  const [povByPlayerId, setPovByPlayerId] = useState<Record<string, GeoSpectatorPovFrame>>({})
  const [wantsLiveSpectateFromWait, setWantsLiveSpectateFromWait] = useState(false)
  const [povRequestNonce, setPovRequestNonce] = useState(0)
  const localPanoPovRef = useRef<{
    yaw: number
    pitch: number
    fov: number
    headingDeg: number
    activeNodeId: string
    distanceWalkedM: number
  } | null>(null)
  const localPhotoPovRef = useRef<{ photoZoom: number; photoPanX: number; photoPanY: number } | null>(null)
  const localMapCamRef = useRef<{ center: [number, number]; zoom: number } | null>(null)
  const povSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const povLastSendAtRef = useRef(0)
  const onlineMembers = Math.max(1, presenceMembers.length)
  const [startingMatch, setStartingMatch] = useState(false)
  const [updatingBots, setUpdatingBots] = useState(false)
  const [movingTeamPlayerId, setMovingTeamPlayerId] = useState<string | null>(null)
  const [shufflingTeams, setShufflingTeams] = useState(false)
  const [leavingRoom, setLeavingRoom] = useState(false)
  const leavingRoomRef = useRef(false)
  const pollAbortRef = useRef<AbortController | null>(null)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)
  const [survivalElimChoiceOpen, setSurvivalElimChoiceOpen] = useState(false)
  const shownElimChoiceRoomRoundRef = useRef('')
  const leaveConfirmDialogRef = useRef<HTMLDialogElement | null>(null)
  const survivalChoiceDialogRef = useRef<HTMLDialogElement | null>(null)
  const dialogOutsidePressRef = useRef<WeakMap<HTMLDialogElement, boolean>>(new WeakMap())
  const [waitingForOthers, setWaitingForOthers] = useState(() => Boolean(initialRoom?.waitingForOthers))
  const [survivalWaitingView, setSurvivalWaitingView] = useState(false)
  const [fastForwardingBots, setFastForwardingBots] = useState(false)
  const [finalizingResults, setFinalizingResults] = useState(false)
  const roomRef = useRef<any>(null)
  roomRef.current = room
  const accessTokenRef = useRef<string | null>(null)
  const explicitlyLeftRef = useRef(false)
  const hydrateAbortRef = useRef<AbortController | null>(null)
  const inflightRoomFetchRef = useRef<Promise<any | null> | null>(null)
  const [raceReveal, setRaceReveal] = useState<GeoRoundReveal | null>(null)
  const [raceBoardOpen, setRaceBoardOpen] = useState(true)
  const [raceFlashPill, setRaceFlashPill] = useState<string | null>(null)
  const raceFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [raceRemainingSec, setRaceRemainingSec] = useState<number | null>(null)
  const [raceClockStarted, setRaceClockStarted] = useState(false)
  const [takeoffSafetyDoneKey, setTakeoffSafetyDoneKey] = useState('')
  const [stageReadyTimedOutKey, setStageReadyTimedOutKey] = useState('')
  const raceAnchorRef = useRef<{ roomId: string; startPerfMs: number; initialRemainingMs: number } | null>(null)
  const frozenRaceRemainingMsRef = useRef<number | null>(null)
  const raceClockStartingRef = useRef(false)
  const racePauseSyncedRef = useRef(false)
  const raceFinishedCalledRef = useRef(false)
  const raceSummaryClaimedRef = useRef(false)
  const raceFinishRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sentRoundReadyKeyRef = useRef<string>('')
  const serverClockRef = useRef<ServerClockEstimator>(new ServerClockEstimator())
  const [realtimeStatus, setRealtimeStatus] = useState<GeoRealtimeConnectionStatus>('connecting')
  const [localReadyRoundKey, setLocalReadyRoundKey] = useState('')
  const localReadyRoundKeyRef = useRef('')
  localReadyRoundKeyRef.current = localReadyRoundKey
  const readyInFlightKeyRef = useRef('')
  const confirmedRoundReadyKeyRef = useRef('')
  const readyRetryCountRef = useRef<Record<string, number>>({})
  const readyRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const syncPollInFlightRef = useRef(false)
  const presenceMembersRef = useRef<GeoPresenceMember[]>([])
  presenceMembersRef.current = presenceMembers
  const getPresenceReadyIdsForRound = useCallback(
    (targetRoomId: string | undefined, roundIndex: number | undefined): string[] => {
      if (!targetRoomId || typeof roundIndex !== 'number') return []
      const expectedKey = `${targetRoomId}:${roundIndex}`
      return presenceMembersRef.current
        .filter(m => m.readyRoundKey === expectedKey && m.playerId)
        .map(m => m.playerId)
    },
    []
  )
  const effectiveMyPlayerIdRef = useRef('')
  effectiveMyPlayerIdRef.current = effectiveMyPlayerId
  const myDisplayNameRef = useRef(myDisplayName)
  myDisplayNameRef.current = myDisplayName
  const myAvatarUrlRef = useRef(myAvatarUrl)
  myAvatarUrlRef.current = myAvatarUrl
  const myTeamRef = useRef<string | null>(room?.myTeam || null)
  myTeamRef.current = room?.myTeam || null
  const isStaffSpectatorRef = useRef(isStaffSpectator)
  isStaffSpectatorRef.current = isStaffSpectator
  const isTakeoffFullyLoadedRef = useRef(false)
  const syncReleaseAnchorRef = useRef<{ key: string; targetGoAtMs: number } | null>(null)
  const recordRoundSyncRelease = useCallback((targetRoomId: string | undefined, rs: any) => {
    if (!targetRoomId || !rs) return
    const key = `${targetRoomId}:${rs.roundIndex}`
    if (!rs.released || !rs.goAt) {
      if (syncReleaseAnchorRef.current?.key === key) {
        syncReleaseAnchorRef.current = null
      }
      return
    }
    if (syncReleaseAnchorRef.current?.key === key) return
    const targetGoAtMs = serverClockRef.current.computeLocalTargetMs(rs.goAt, rs.serverNowMs)
    if (targetGoAtMs === null || !Number.isFinite(targetGoAtMs)) return
    syncReleaseAnchorRef.current = {
      key,
      targetGoAtMs,
    }
  }, [])
  const applyRoomSnapshot = useCallback(
    (incomingRoom: any, opts?: { reqStartMs?: number; reqEndMs?: number }) => {
      if (!incomingRoom) return
      if (
        typeof incomingRoom.serverNowMs === 'number' &&
        typeof opts?.reqStartMs === 'number' &&
        typeof opts?.reqEndMs === 'number'
      ) {
        serverClockRef.current.recordSample(
          incomingRoom.serverNowMs,
          opts.reqStartMs,
          opts.reqEndMs
        )
      }
      if (incomingRoom.roundSync) {
        recordRoundSyncRelease(incomingRoom.id, incomingRoom.roundSync)
      }
      setRoom((prev: any) =>
        mergeGeoRoomSnapshot(prev, incomingRoom, {
          myPlayerId: effectiveMyPlayerIdRef.current || String(incomingRoom?.viewerPlayerId || ''),
          localReadyRoundKey: localReadyRoundKeyRef.current,
          roomId: incomingRoom.id,
          presenceReadyIds: getPresenceReadyIdsForRound(
            incomingRoom.id,
            incomingRoom.roundSync?.roundIndex
          ),
        })
      )
    },
    [recordRoundSyncRelease, getPresenceReadyIdsForRound]
  )
  const isRaceClockPausedForUiRef = useRef(false)
  const freezeRaceClock = useCallback(() => {
    const anchor = raceAnchorRef.current
    if (!anchor) return
    const elapsedMs = Math.max(0, performance.now() - anchor.startPerfMs)
    const remMs = Math.max(0, anchor.initialRemainingMs - elapsedMs)
    frozenRaceRemainingMsRef.current = remMs
    raceAnchorRef.current = null
    setRaceRemainingSec(Math.ceil(remMs / 1000))
  }, [])
  const claimedSummaryRoomRef = useRef('')
  const lastPovRequestAtRef = useRef(0)
  const lockedHumansCountRef = useRef(0)
  const selectedPinRef = useRef<{ lat: number; lng: number } | null>(null)
  const submittingRef = useRef(false)
  const autoSwitchedFromRef = useRef<string | null>(null)

  const [remainingSec, setRemainingSec] = useState(() => Number(initialRoom?.roundDurationSec || 60))
  const [elapsedRatio, setElapsedRatio] = useState(0)
  const [roundElapsedSec, setRoundElapsedSec] = useState(0)
  const [signalPulseNonce, setSignalPulseNonce] = useState(0)
  const [activeSignalToast, setActiveSignalToast] = useState<{
    atSec: number
    phaseLabel: string
    emoji: string
    text: string
  } | null>(null)
  const colorRestorePlayedRoundRef = useRef<string>('')
  const signalCountByRoundRef = useRef<{ roundKey: string; count: number }>({ roundKey: '', count: 0 })
  const [readyMediaToken, setReadyMediaToken] = useState('')
  const loadedMediaTokensRef = useRef<Set<string>>(new Set())
  const currentMediaTokenRef = useRef('')
  const [desktopMapReady, setDesktopMapReady] = useState(false)
  const [isDesktopViewport, setIsDesktopViewport] = useState(true)
  const [mapReadyTimedOutRoundKey, setMapReadyTimedOutRoundKey] = useState('')
  const [clockActiveRoundKey, setClockActiveRoundKey] = useState('')
  const roundClockRef = useRef<{ roundKey: string; startPerfMs: number | null; priorElapsedSec: number } | null>(null)
  const bridgeRef = useRef<GeoGuessRealtimeBridge | null>(null)
  const autoSubmittedRoundKeyRef = useRef<string>('')
  const withPlayContextRef = useRef(withPlayContext)
  withPlayContextRef.current = withPlayContext
  const takeoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastTakeoffKeyRef = useRef<string>('')

  const currentRoundKey =
    room &&
    room.status === 'playing' &&
    room.mode !== 'corrida_global' &&
    !reveal &&
    !waitingForOthers
      ? `${room.id}:${room.currentRound}`
      : ''
  const mapReadyKey =
    currentRoundKey ||
    (room && room.mode === 'corrida_global' && room.status === 'playing' && !raceReveal
      ? `${room.id}:race:${room.currentRound}`
      : '')
  const currentMediaToken = String(room?.currentRoundClient?.mediaToken || '')
  currentMediaTokenRef.current = currentMediaToken
  currentRoundKeyRef.current = currentRoundKey

  const handleStageReady = useCallback((token?: string) => {
    const resolved = token || currentMediaTokenRef.current
    if (!resolved) return
    loadedMediaTokensRef.current.add(resolved)
    setReadyMediaToken(resolved)
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const mq = window.matchMedia('(min-width: 1024px)')
    const syncViewport = () => setIsDesktopViewport(mq.matches)
    syncViewport()
    if (window.innerWidth < 640) {
      setRaceBoardOpen(false)
    }
    mq.addEventListener?.('change', syncViewport)
    return () => mq.removeEventListener?.('change', syncViewport)
  }, [])

  const stageReadyKey =
    currentRoundKey || mapReadyKey
      ? `${currentRoundKey || mapReadyKey}:${currentMediaToken}`
      : ''
  const isTakeoffSafetyForRound = Boolean(mapReadyKey) && takeoffSafetyDoneKey === mapReadyKey
  const isStageReady = Boolean(
    currentMediaToken &&
      (readyMediaToken === currentMediaToken || loadedMediaTokensRef.current.has(currentMediaToken))
  )
  const isStageReadyEffective = Boolean(
    !currentMediaToken ||
      isStageReady ||
      (Boolean(stageReadyKey) && stageReadyTimedOutKey === stageReadyKey) ||
      isTakeoffSafetyForRound
  )
  const isMapReadyForStart =
    !isDesktopViewport ||
    desktopMapReady ||
    (Boolean(mapReadyKey) && (mapReadyTimedOutRoundKey === mapReadyKey || isTakeoffSafetyForRound))
  const isTakeoffFullyLoaded = isStageReadyEffective && isMapReadyForStart
  isTakeoffFullyLoadedRef.current = isTakeoffFullyLoaded

  const isPanoWalkEligible = Boolean(
    room?.status === 'playing' &&
      room?.useInfiniteEngine &&
      room?.allowStreetWalk !== false &&
      room?.currentRoundClient?.isPanorama360 &&
      !room?.currentRoundClient?.isHistoricalMode &&
      !room?.currentRoundClient?.isMysteryZoom &&
      currentMediaToken
  )
  const streetGraphKey = isPanoWalkEligible
    ? `${room.id}:${room.currentRoundClient.roundIndex}:${currentMediaToken}`
    : ''
  const activeStreetGraph =
    streetGraphKey && streetGraphState.key === streetGraphKey ? streetGraphState.graph : null

  const streetGraphStepIndex = room?.currentRoundClient?.stepIndex ?? 0
  const streetGraphHasPrevStep = Boolean(room?.currentRoundClient?.hasPrevStep)
  const streetGraphHasNextStep = Boolean(room?.currentRoundClient?.hasNextStep)

  // Non-blocking fetch of the local 360° street graph AFTER the initial panorama is ready
  // so it never competes for bandwidth or room lock with the initial round load
  useEffect(() => {
    if (!streetGraphKey || !room?.id || !isStageReadyEffective || streetGraphStepIndex > 0) {
      setLoadingStreetGraph(false)
      return
    }
    if (
      streetGraphState.key === streetGraphKey &&
      streetGraphState.graph &&
      Object.keys(streetGraphState.graph.nodes || {}).length > 1
    ) {
      setLoadingStreetGraph(false)
      return
    }

    let cancelled = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const retryDelaysMs = [1500, 3500]
    const rIdx = room.currentRoundClient.roundIndex
    const hasAdjacentSteps = streetGraphHasPrevStep || streetGraphHasNextStep
    expandedNodeIdsRef.current.clear()
    setLoadingStreetGraph(true)

    const runFetch = async (attempt: number) => {
      if (cancelled) return
      try {
        const res = await apiFetch(
          withPlayContextRef.current(
            `/api/impacto-play/geoguess/street-graph?roomId=${encodeURIComponent(room.id)}&round=${encodeURIComponent(String(rIdx))}`
          ),
          { cache: 'no-store' }
        )
        if (cancelled) return
        if (!res.ok) {
          if (attempt < retryDelaysMs.length) {
            retryTimer = setTimeout(() => void runFetch(attempt + 1), retryDelaysMs[attempt])
            return
          }
          setLoadingStreetGraph(false)
          return
        }
        const json = await res.json()
        if (cancelled) return
        if (json?.disabled) {
          setStreetGraphState({ key: streetGraphKey, graph: null })
          setLoadingStreetGraph(false)
          return
        }
        const nodeCount = Object.keys(json?.graph?.nodes || {}).length
        if (nodeCount > 1) {
          setStreetGraphState({
            key: streetGraphKey,
            graph: json.graph,
          })
          setLoadingStreetGraph(false)
          return
        }
        if (hasAdjacentSteps && attempt < retryDelaysMs.length) {
          retryTimer = setTimeout(() => void runFetch(attempt + 1), retryDelaysMs[attempt])
          return
        }
        setStreetGraphState({
          key: streetGraphKey,
          graph: json?.graph || null,
        })
        setLoadingStreetGraph(false)
      } catch {
        if (cancelled) return
        if (attempt < retryDelaysMs.length) {
          retryTimer = setTimeout(() => void runFetch(attempt + 1), retryDelaysMs[attempt])
          return
        }
        setLoadingStreetGraph(false)
      }
    }

    void runFetch(0)
    return () => {
      cancelled = true
      if (retryTimer) clearTimeout(retryTimer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    streetGraphKey,
    room?.id,
    room?.currentRoundClient?.roundIndex,
    room?.currentRoundClient?.stepIndex,
    room?.currentRoundClient?.hasPrevStep,
    room?.currentRoundClient?.hasNextStep,
    isStageReadyEffective,
  ])

  const handleExpandStreetGraph = useCallback(
    async (nodeId: string) => {
      if (!streetGraphKey || !room?.id || !nodeId) return
      const expKey = `${streetGraphKey}:${nodeId}`
      if (expandedNodeIdsRef.current.has(expKey)) return
      expandedNodeIdsRef.current.add(expKey)
      expandingCountRef.current += 1
      setExpandingGraph(true)
      try {
        const rIdx = room.currentRoundClient?.roundIndex ?? 0
        const res = await apiFetch(
          withPlayContextRef.current(
            `/api/impacto-play/geoguess/street-graph?roomId=${encodeURIComponent(room.id)}&round=${encodeURIComponent(String(rIdx))}&expandFrom=${encodeURIComponent(nodeId)}`
          ),
          { cache: 'no-store' }
        )
        if (!res.ok) {
          expandedNodeIdsRef.current.delete(expKey)
          return
        }
        const json = await res.json()
        if (json?.graph) {
          setStreetGraphState(prev => {
            if (prev.key !== streetGraphKey) return prev
            return {
              key: streetGraphKey,
              graph: json.graph,
            }
          })
        }
      } catch {
        expandedNodeIdsRef.current.delete(expKey)
      } finally {
        expandingCountRef.current = Math.max(0, expandingCountRef.current - 1)
        setExpandingGraph(expandingCountRef.current > 0)
      }
    },
    [streetGraphKey, room?.id, room?.currentRoundClient?.roundIndex]
  )
  const isEliminatedInSurvival = Boolean(
    room?.mode === 'sobrevivencia' &&
      room?.myEliminatedRound !== null &&
      room?.myEliminatedRound !== undefined
  )
  const hasLeftMatch = Boolean(room?.myHasLeft)
  const isEffectiveSpectator = isEffectiveSpectatorRole || isEliminatedInSurvival || hasLeftMatch
  const humanParticipants = useMemo(() => {
    const parts: any[] = Array.isArray(room?.participants) ? room.participants : []
    const humans = parts.filter(p => !p.isBot)
    const liveBoard: any[] =
      room?.mode === 'corrida_global' && Array.isArray(room?.liveRaceBoard)
        ? room.liveRaceBoard
        : []
    const boardMap = new Map(liveBoard.map(b => [String(b.playerId), b]))
    const onlineSet = new Set(presenceMembers.map(m => m.playerId))
    return humans
      .map(p => {
        const b = boardMap.get(String(p.playerId))
        return {
          playerId: String(p.playerId),
          playerName: String(p.playerName || 'Jogador'),
          avatarUrl: p.avatarUrl || b?.avatarUrl || null,
          turma: p.turma,
          team: p.team || null,
          totalScore: Number(b?.totalScore ?? p.totalScore ?? 0),
          roundsCompleted: Number(b?.roundsCompleted ?? p.roundsCompleted ?? 0),
          eliminatedRound: p.eliminatedRound ?? null,
          hasLeft: Boolean(b?.hasLeft ?? p.hasLeft),
          raceFinished: Boolean(b?.raceFinished ?? p.raceFinished),
          hasLockedCurrent: Boolean(p.hasLockedCurrent),
          isHost: Boolean(p.isHost),
          isOnline: onlineSet.has(String(p.playerId)),
        }
      })
      .sort((a, b) => {
        const aActive = !a.hasLeft && a.eliminatedRound === null && !a.raceFinished ? 0 : 1
        const bActive = !b.hasLeft && b.eliminatedRound === null && !b.raceFinished ? 0 : 1
        if (aActive !== bActive) return aActive - bActive
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1
        if (a.isHost !== b.isHost) return a.isHost ? -1 : 1
        return a.playerName.localeCompare(b.playerName, 'pt-BR')
      })
  }, [room?.participants, room?.mode, room?.liveRaceBoard, presenceMembers])
  const activeLivingHumansCount = useMemo(
    () =>
      humanParticipants.filter(
        h =>
          h.playerId !== effectiveMyPlayerId &&
          !h.hasLeft &&
          h.eliminatedRound === null &&
          !h.raceFinished
      ).length,
    [humanParticipants, effectiveMyPlayerId]
  )
  const connectedSpectators = useMemo<GeoPresenceMember[]>(() => {
    const playingIds = new Set(
      (Array.isArray(room?.participants) ? room.participants : [])
        .filter(
          (p: any) =>
            !p.isBot &&
            !p.hasLeft &&
            (p.eliminatedRound === null || p.eliminatedRound === undefined) &&
            !p.raceFinished
        )
        .map((p: any) => String(p.playerId))
    )
    const list = presenceMembers.filter(
      m => Boolean(m.isSpectator) || (room?.status !== 'waiting' && !playingIds.has(m.playerId))
    )
    if (
      isEffectiveSpectator &&
      !isGuardianReadOnly &&
      effectiveMyPlayerId &&
      !list.some(s => s.playerId === effectiveMyPlayerId)
    ) {
      return [
        {
          playerId: effectiveMyPlayerId,
          playerName: myDisplayName,
          avatarUrl: myAvatarUrl || undefined,
          isSpectator: true,
          isStaff: isStaffSpectator,
          spectatingTargetId: spectateTargetId,
        },
        ...list,
      ]
    }
    return list
  }, [
    presenceMembers,
    room?.participants,
    room?.status,
    isEffectiveSpectator,
    isGuardianReadOnly,
    effectiveMyPlayerId,
    myDisplayName,
    myAvatarUrl,
    isStaffSpectator,
    spectateTargetId,
  ])
  const isRaceWaitingScreen = Boolean(
    room?.mode === 'corrida_global' &&
      room?.status === 'playing' &&
      !raceReveal &&
      (room?.waitingForRaceFinishers || room?.myRaceFinished || hasLeftMatch) &&
      !(wantsLiveSpectateFromWait && activeLivingHumansCount > 0)
  )
  const isSurvivalWaitingScreen = Boolean(
    room?.mode === 'sobrevivencia' &&
      room?.status !== 'waiting' &&
      room?.status !== 'finished' &&
      (isEliminatedInSurvival || hasLeftMatch) &&
      !(wantsLiveSpectateFromWait && activeLivingHumansCount > 0) &&
      (survivalWaitingView ||
        room?.status === 'playing' ||
        !reveal ||
        reveal.roundIndex !== room?.myEliminatedRound)
  )
  const isWaitingForFinalResults = isRaceWaitingScreen || isSurvivalWaitingScreen
  const isPostGuessSpectating = Boolean(
    waitingForOthers &&
      room?.status === 'playing' &&
      !reveal &&
      !raceReveal &&
      room?.mode !== 'corrida_global' &&
      !isEffectiveSpectatorRole &&
      !isEliminatedInSurvival &&
      !hasLeftMatch
  )
  const isLiveSpectatorMirror = Boolean(
    (isEffectiveSpectator && !isGuardianReadOnly && !isWaitingForFinalResults) ||
      isPostGuessSpectating
  )
  const watchableHumans = useMemo(() => {
    if (!isPostGuessSpectating) return humanParticipants
    let pool = humanParticipants.filter(
      h =>
        h.playerId !== effectiveMyPlayerId &&
        !h.hasLeft &&
        h.eliminatedRound === null
    )
    // Anti-spy fairness in Cooperativo: watch teammates first until all teammates have locked
    if (room?.mode === 'expedicao_cooperativa' && room?.myTeam) {
      const hasUnsubmittedTeammate = pool.some(
        h => h.team === room.myTeam && !h.hasLockedCurrent
      )
      if (hasUnsubmittedTeammate) {
        pool = pool.filter(h => h.team === room.myTeam)
      }
    }
    return [...pool].sort((a, b) => {
      if (a.hasLockedCurrent !== b.hasLockedCurrent) return a.hasLockedCurrent ? 1 : -1
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1
      return a.playerName.localeCompare(b.playerName, 'pt-BR')
    })
  }, [isPostGuessSpectating, humanParticipants, effectiveMyPlayerId, room?.mode, room?.myTeam])

  const spectateTargetIdRef = useRef<string | null>(spectateTargetId)
  spectateTargetIdRef.current = spectateTargetId
  const isEffectiveSpectatorRef = useRef(isEffectiveSpectator)
  isEffectiveSpectatorRef.current = isEffectiveSpectator
  const isPostGuessSpectatingRef = useRef(isPostGuessSpectating)
  isPostGuessSpectatingRef.current = isPostGuessSpectating
  const isSpectatingOrLockedRef = useRef(false)
  isSpectatingOrLockedRef.current = isEffectiveSpectator || isPostGuessSpectating
  lockedHumansCountRef.current = Number(room?.lockedHumansCount ?? 0)
  selectedPinRef.current = selectedPin
  submittingRef.current = submitting
  const connectedSpectatorsCountRef = useRef(0)
  connectedSpectatorsCountRef.current = connectedSpectators.length

  // Auto-select & auto-switch watch target for spectators and post-guess locked players
  useEffect(() => {
    if (!isEffectiveSpectator && !isPostGuessSpectating) {
      if (spectateTargetId !== null) setSpectateTargetId(null)
      autoSwitchedFromRef.current = null
      return
    }
    if (isGuardianReadOnly) return
    if (watchableHumans.length === 0) {
      if (spectateTargetId !== null) setSpectateTargetId(null)
      return
    }
    const currentWatched = spectateTargetId
      ? watchableHumans.find(h => h.playerId === spectateTargetId) || null
      : null
    const nextUnsubmitted = watchableHumans.find(h => !h.hasLockedCurrent) || null

    if (isPostGuessSpectating) {
      if (!currentWatched) {
        const preferred = nextUnsubmitted || watchableHumans[0]
        if (preferred) {
          setSpectatorFollowLocked(true)
          setSpectateTargetId(preferred.playerId)
        }
        return
      }
      if (
        currentWatched.hasLockedCurrent &&
        nextUnsubmitted &&
        nextUnsubmitted.playerId !== currentWatched.playerId &&
        autoSwitchedFromRef.current !== `${currentWatched.playerId}:${room?.currentRound}`
      ) {
        autoSwitchedFromRef.current = `${currentWatched.playerId}:${room?.currentRound}`
        setSpectatorFollowLocked(true)
        setSpectateTargetId(nextUnsubmitted.playerId)
        const lockedFirst = currentWatched.playerName.split(' ')[0]
        const nextFirst = nextUnsubmitted.playerName.split(' ')[0]
        toast.info(`🔒 ${lockedFirst} travou o palpite! Acompanhando ${nextFirst}...`)
      }
      return
    }

    if (!currentWatched) {
      const preferred =
        watchableHumans.find(
          h =>
            h.playerId !== effectiveMyPlayerId &&
            !h.hasLeft &&
            h.eliminatedRound === null &&
            !h.raceFinished
        ) ||
        watchableHumans.find(h => h.playerId !== effectiveMyPlayerId) ||
        watchableHumans[0]
      if (preferred) setSpectateTargetId(preferred.playerId)
    }
  }, [
    isEffectiveSpectator,
    isPostGuessSpectating,
    isGuardianReadOnly,
    watchableHumans,
    spectateTargetId,
    effectiveMyPlayerId,
    room?.currentRound,
  ])

  // Clear live-spectate override if no active humans remain
  useEffect(() => {
    if (wantsLiveSpectateFromWait && activeLivingHumansCount === 0) {
      setWantsLiveSpectateFromWait(false)
    }
  }, [wantsLiveSpectateFromWait, activeLivingHumansCount])

  const activeSpectateHuman = useMemo(
    () =>
      spectateTargetId
        ? watchableHumans.find(h => h.playerId === spectateTargetId) || null
        : watchableHumans[0] || null,
    [watchableHumans, spectateTargetId]
  )
  const activeSpectatePov = useMemo(() => {
    if (!isLiveSpectatorMirror || !spectateTargetId) return null
    const frame = povByPlayerId[spectateTargetId]
    if (!frame) return null
    const expectedRound = room?.currentRoundClient?.roundIndex ?? room?.currentRound ?? 0
    if (frame.roundIndex !== expectedRound) return null
    return frame
  }, [isLiveSpectatorMirror, spectateTargetId, povByPlayerId, room?.currentRoundClient?.roundIndex, room?.currentRound])

  const remotePanoPov = useMemo(
    () =>
      isLiveSpectatorMirror && spectatorFollowLocked && activeSpectatePov
        ? {
            yaw: activeSpectatePov.yaw,
            pitch: activeSpectatePov.pitch,
            fov: activeSpectatePov.fov,
            headingDeg: activeSpectatePov.headingDeg,
            activeNodeId: activeSpectatePov.activeNodeId,
            ts: activeSpectatePov.ts,
          }
        : null,
    [isLiveSpectatorMirror, spectatorFollowLocked, activeSpectatePov]
  )
  const remotePhotoPov = useMemo(
    () =>
      isLiveSpectatorMirror && spectatorFollowLocked && activeSpectatePov
        ? {
            photoZoom: activeSpectatePov.photoZoom,
            photoPanX: activeSpectatePov.photoPanX,
            photoPanY: activeSpectatePov.photoPanY,
            ts: activeSpectatePov.ts,
          }
        : null,
    [isLiveSpectatorMirror, spectatorFollowLocked, activeSpectatePov]
  )
  const remoteMapCamera = useMemo(
    () =>
      isLiveSpectatorMirror &&
      spectatorFollowLocked &&
      activeSpectatePov?.mapCenter &&
      typeof activeSpectatePov?.mapZoom === 'number'
        ? {
            center: activeSpectatePov.mapCenter,
            zoom: activeSpectatePov.mapZoom,
            ts: activeSpectatePov.ts,
          }
        : null,
    [isLiveSpectatorMirror, spectatorFollowLocked, activeSpectatePov]
  )

  const withSpectateQuery = useCallback((baseUrl: string) => {
    const targetId =
      isEffectiveSpectatorRef.current || isPostGuessSpectatingRef.current
        ? spectateTargetIdRef.current
        : null
    if (!targetId) return withPlayContextRef.current(baseUrl)
    const sep = baseUrl.includes('?') ? '&' : '?'
    return withPlayContextRef.current(
      `${baseUrl}${sep}spectatePlayerId=${encodeURIComponent(targetId)}`
    )
  }, [])
  const fetchRoomSnapshotCoalesced = useCallback(async (targetRoomId: string) => {
    if (inflightRoomFetchRef.current) return inflightRoomFetchRef.current
    const p = apiFetch(withSpectateQuery(`/api/impacto-play/geoguess/rooms/${targetRoomId}`), {
      cache: 'no-store',
    })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
      .finally(() => {
        if (inflightRoomFetchRef.current === p) inflightRoomFetchRef.current = null
      })
    inflightRoomFetchRef.current = p
    return p
  }, [withSpectateQuery])
  const markMatchSeenInLobby = useCallback((targetRoomId: string) => {
    if (!targetRoomId || typeof window === 'undefined') return
    try {
      const raw = localStorage.getItem('impacto_geo_seen_settled_v1')
      const arr = raw ? (JSON.parse(raw) as unknown[]) : []
      const list = Array.isArray(arr) ? arr.map(String) : []
      if (!list.includes(targetRoomId)) {
        localStorage.setItem('impacto_geo_seen_settled_v1', JSON.stringify([...list, targetRoomId].slice(-80)))
      }
    } catch {}
  }, [])
  const canAdvanceRound = useMemo(() => {
    if (isReadOnlyViewer) return false
    if (Boolean(room?.isSolo) || isStaffSpectator) return true
    if (isEliminatedInSurvival || hasLeftMatch) return false
    const parts: any[] = Array.isArray(room?.participants) ? room.participants : []
    return parts.some(
      p =>
        !p.isBot &&
        !p.hasLeft &&
        (p.eliminatedRound === null || p.eliminatedRound === undefined) &&
        p.playerId === effectiveMyPlayerId
    )
  }, [
    isReadOnlyViewer,
    room?.isSolo,
    room?.participants,
    isStaffSpectator,
    isEliminatedInSurvival,
    hasLeftMatch,
    effectiveMyPlayerId,
  ])
  const activeRoundSync =
    room?.status === 'playing' &&
    room?.roundSync &&
    room.roundSync.roundIndex === (room.mode === 'corrida_global' ? room.currentRound : room.currentRound)
      ? room.roundSync
      : null
  const isWaitingForRoundSync = Boolean(activeRoundSync && !activeRoundSync.released)

  const isEventSplashBlocking = eventSplashOpen && Boolean(room?.currentRoundClient?.eventId)
  const isRoundClockActive =
    Boolean(currentRoundKey) &&
    !loading &&
    !showTakeoff &&
    !advancingNextRound &&
    !isWaitingForRoundSync &&
    !isEventSplashBlocking &&
    isStageReadyEffective &&
    isMapReadyForStart
  const isRoundPlayable = isRoundClockActive && !isEffectiveSpectator && !isPostGuessSpectating
  const isRacePlayable =
    Boolean(room && room.mode === 'corrida_global' && room.status === 'playing') &&
    !loading &&
    !showTakeoff &&
    !submitting &&
    !room?.myRaceFinished &&
    !room?.waitingForRaceFinishers &&
    !isEffectiveSpectator
  const isRaceClockPausedForUi = Boolean(
    room?.mode === 'corrida_global' &&
      room?.status === 'playing' &&
      !isEffectiveSpectator &&
      !room?.myRaceFinished &&
      !hasLeftMatch &&
      (submitting || !isStageReadyEffective)
  )
  isRaceClockPausedForUiRef.current = isRaceClockPausedForUi
  const raceHumanCount = Number(room?.humanCount ?? 1)

  const teamPinProposalsList = useMemo(
    () => Object.values(teamPinProposals),
    [teamPinProposals]
  )
  const handleToggleSecondaryImg = useCallback(() => setUseSecondaryImg(v => !v), [])

  const preloadMediaToken = useCallback(
    (
      token: string | null | undefined,
      opts?: {
        isPanorama360?: boolean
        isHistoricalMode?: boolean
        hasHistoricalImage?: boolean
        isMysteryZoom?: boolean
        tileGrid?: { cols: number; rows: number } | null
        hasTileGrid?: boolean
        qualityOverride?: GeoImageQuality
      }
    ) => {
      if (!token) return
      const grid = opts?.tileGrid || null
      const effQuality = opts?.qualityOverride || imageQuality
      const { url, mode } = buildGeoPreloadUrl(token, {
        isPanorama360: Boolean(opts?.isPanorama360),
        isHistoricalMode: Boolean(opts?.isHistoricalMode),
        hasHistoricalImage: Boolean(opts?.hasHistoricalImage),
        isMysteryZoom: Boolean(opts?.isMysteryZoom),
        imageQuality: effQuality,
        hasTileGrid: Boolean(opts?.hasTileGrid || grid),
      })
      if (mode === 'pano') {
        void preloadGeoPanoramaBlob(url)
        if (grid && effQuality !== 'eco') {
          const coords = getInitialCenterTileCoords(grid.cols, grid.rows, 6)
          for (const { col, row } of coords) {
            void prewarmTileUrl(buildGeoPanoramaTileUrl(token, col, row))
          }
        }
      } else {
        const img = new Image()
        img.src = url
      }
    },
    [imageQuality]
  )

  useEffect(() => {
    if (!stageReadyKey || loading || advancingNextRound || isStageReady || !currentMediaToken) {
      return
    }
    const waitMs = showTakeoff ? 12_000 : 15_000
    const timer = setTimeout(() => {
      loadedMediaTokensRef.current.add(currentMediaToken)
      setStageReadyTimedOutKey(stageReadyKey)
    }, waitMs)
    return () => clearTimeout(timer)
  }, [stageReadyKey, loading, advancingNextRound, isStageReady, showTakeoff, currentMediaToken])

  useEffect(() => {
    if (
      !mapReadyKey ||
      advancingNextRound ||
      !isDesktopViewport ||
      desktopMapReady
    ) {
      return
    }
    const timer = setTimeout(() => {
      setMapReadyTimedOutRoundKey(mapReadyKey)
    }, 6000)
    return () => clearTimeout(timer)
  }, [mapReadyKey, advancingNextRound, isDesktopViewport, desktopMapReady])

  useEffect(() => {
    warmGeoMapResources(mapProvider)
  }, [mapProvider])

  // Proactively prefetch lobby route so exiting a match navigates instantaneously
  useEffect(() => {
    try {
      router.prefetch(withPlayContextRef.current('/impacto-play/geo'))
    } catch {}
  }, [router])

  useEffect(() => {
    if (!leaveConfirmOpen && !survivalElimChoiceOpen) return
    try {
      router.prefetch(withPlayContextRef.current('/impacto-play/geo'))
    } catch {}
  }, [leaveConfirmOpen, survivalElimChoiceOpen, router])

  useEffect(() => {
    if (room?.status === 'waiting') {
      void import('@/components/impacto-play/geoguess/GeoPanorama360Stage')
      void import('@/components/impacto-play/geoguess/GeoInteractiveMap')
      return
    }
    if (room?.status !== 'playing') return
    void import('@/components/impacto-play/geoguess/GeoRoundResultStage')
  }, [room?.status, room?.mode])

  // Background preload of next Corrida Global destination for instant zero-lag transitions
  useEffect(() => {
    if (room?.mode !== 'corrida_global' || room?.status !== 'playing') return
    const nextToken = String(room?.nextRoundMediaToken || '')
    if (!nextToken) return
    preloadMediaToken(nextToken, {
      isPanorama360: Boolean(room?.nextRoundIsPanorama360),
      tileGrid: room?.nextRoundTileGrid || null,
      hasTileGrid: Boolean(room?.nextRoundTileGrid),
    })
  }, [room?.mode, room?.status, room?.nextRoundMediaToken, room?.nextRoundIsPanorama360, room?.nextRoundTileGrid, preloadMediaToken])

  useEffect(() => {
    setMusicMuted(isGeoMusicMuted())
    if (!initialPreboot?.actor?.isGuardianReadOnly) {
      startGeoMusic('explore', normalizeGeoMusicTrackId(initialPreboot?.rules?.musicTrack))
    }
    void supabase.auth.getSession().then(({ data }) => {
      accessTokenRef.current = data?.session?.access_token || null
    }).catch(() => {})
    return () => {
      stopGeoMusic()
      if (mapPeekTimerRef.current) clearTimeout(mapPeekTimerRef.current)
      if (mapPulseTimerRef.current) clearTimeout(mapPulseTimerRef.current)
      if (timeBoostTimerRef.current) clearTimeout(timeBoostTimerRef.current)
      if (raceFlashTimerRef.current) clearTimeout(raceFlashTimerRef.current)
      if (raceFinishRetryTimerRef.current) clearTimeout(raceFinishRetryTimerRef.current)
    }
  }, [initialPreboot?.actor?.isGuardianReadOnly, initialPreboot?.rules?.musicTrack])

  useEffect(() => {
    syncGeoMusicTrack(musicTrack, {
      autoStartIfAllowed: !isGuardianReadOnly,
      defaultMode: 'explore',
    })
  }, [musicTrack, isGuardianReadOnly])

  useEffect(() => {
    if (isGuardianReadOnly) {
      stopGeoMusic()
    }
  }, [isGuardianReadOnly])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onGuardianModeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<GuardianModeChangeDetail>).detail
      prebootRoomCache.delete(roomId)
      if (detail?.enabled) {
        window.location.reload()
        return
      }
      void apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/me'), { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(meJson => {
          if (meJson?.actor) applyActorSummary(meJson.actor)
        })
        .catch(() => {})
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
  }, [roomId, applyActorSummary])

  const sendAwayBeacon = useCallback((targetRoomId: string) => {
    if (!targetRoomId || explicitlyLeftRef.current) return
    if (roomRef.current?.status === 'finished') return
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (accessTokenRef.current) {
      headers.Authorization = `Bearer ${accessTokenRef.current}`
    }
    try {
      void fetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`), {
        method: 'PATCH',
        keepalive: true,
        credentials: 'include',
        headers,
        body: JSON.stringify({ action: 'mark_away' }),
      }).catch(() => {})
    } catch {}
  }, [])

  // Away beacon: bound ONLY to room.id so phase transitions (waiting→playing→revealing) never mark active players away
  useEffect(() => {
    if (!room?.id) return
    const targetRoomId = room.id
    explicitlyLeftRef.current = false
    const onPageHide = () => sendAwayBeacon(targetRoomId)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.removeEventListener('pagehide', onPageHide)
      sendAwayBeacon(targetRoomId)
    }
  }, [room?.id, sendAwayBeacon])

  // Presence heartbeat while match is active
  useEffect(() => {
    if (!room?.id || room.status === 'finished') return
    const targetRoomId = room.id

    const sendHeartbeat = () => {
      if (explicitlyLeftRef.current || leavingRoomRef.current || roomRef.current?.status === 'finished') return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      void apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'heartbeat' }),
      }).catch(() => {})
    }

    const hbTimer = setInterval(sendHeartbeat, 20_000)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') sendHeartbeat()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearInterval(hbTimer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [room?.id, room?.status])

  const handlePauseSoloAndExit = useCallback(() => {
    if (!room?.id || leavingRoomRef.current) return
    leavingRoomRef.current = true
    explicitlyLeftRef.current = true
    stopGeoMusic()
    hydrateAbortRef.current?.abort()
    pollAbortRef.current?.abort()
    clearActiveTakeoffMeta()
    if (takeoffTimerRef.current) {
      clearTimeout(takeoffTimerRef.current)
      takeoffTimerRef.current = null
    }
    setLeaveConfirmOpen(false)
    sendAwayBeacon(room.id)
    toast.info('⏸️ Expedição pausada! Você pode retomar pelo lobby nos próximos 10 minutos.')
    router.push(withPlayContextRef.current('/impacto-play/geo'))
  }, [room?.id, sendAwayBeacon, router])

  const handleLeaveRoom = useCallback(async (mode: 'leave' | 'close') => {
    if (leavingRoomRef.current) return
    leavingRoomRef.current = true
    explicitlyLeftRef.current = true
    stopGeoMusic()
    hydrateAbortRef.current?.abort()
    pollAbortRef.current?.abort()
    clearActiveTakeoffMeta()
    if (takeoffTimerRef.current) {
      clearTimeout(takeoffTimerRef.current)
      takeoffTimerRef.current = null
    }
    setLeavingRoom(true)

    const currentRoom = roomRef.current
    const targetRoomId = currentRoom?.id
    const lobbyPath = withPlayContextRef.current('/impacto-play/geo')

    if (!targetRoomId || currentRoom.status === 'finished') {
      notifyPlayHudRefresh()
      router.push(lobbyPath)
      return
    }

    const patchPromise = apiFetch(
      withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`),
      {
        method: 'PATCH',
        keepalive: true,
        skipRetry: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: mode === 'close' ? 'close_room' : 'leave_room' }),
      }
    )
      .then(async res => (res.ok ? await res.json().catch(() => ({})) : {}))
      .catch(() => ({}))

    registerPendingGeoExit(targetRoomId, patchPromise)

    const EXIT_NAV_TIMEOUT_MS = 900
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    const raceResult = await Promise.race([
      patchPromise.then(json => ({ timedOut: false as const, json })),
      new Promise<{ timedOut: true; json: null }>(resolve => {
        timeoutId = setTimeout(() => resolve({ timedOut: true, json: null }), EXIT_NAV_TIMEOUT_MS)
      }),
    ])
    if (timeoutId) clearTimeout(timeoutId)

    if (raceResult.timedOut) {
      bridgeRef.current?.broadcastRoomUpdated()
      applyOptimisticGeoRoomExit(targetRoomId, mode === 'close' ? 'closed' : 'left')
    } else {
      const json = raceResult.json || {}
      const isClosed = mode === 'close' || Boolean(json?.closed)
      if (mode === 'leave' && json?.closed) {
        if (currentRoom.mode === 'corrida_global') {
          bridgeRef.current?.broadcastRaceFinished()
        } else if (currentRoom.mode === 'sobrevivencia') {
          bridgeRef.current?.broadcastRoundRevealed({
            roundIndex: currentRoom.currentRound,
            isMatchFinished: true,
          })
        } else {
          bridgeRef.current?.broadcastRoomClosed()
        }
      } else if (mode === 'leave' && json?.advancedRound && (json?.advancePayload || json?.room)) {
        const adv = json.advancePayload
        const nextRoundClient = json.room?.currentRoundClient
        bridgeRef.current?.broadcastRoundAdvance({
          roundIndex: adv?.roundIndex ?? json.room.currentRound,
          status: adv?.status ?? json.room.status,
          mediaToken: adv?.mediaToken ?? nextRoundClient?.mediaToken ?? null,
          isPanorama360: Boolean(adv?.isPanorama360 ?? nextRoundClient?.isPanorama360),
          isHistoricalMode: Boolean(adv?.isHistoricalMode ?? nextRoundClient?.isHistoricalMode),
          hasHistoricalImage: Boolean(adv?.hasHistoricalImage ?? nextRoundClient?.hasHistoricalImage),
        })
      } else if (isClosed) {
        bridgeRef.current?.broadcastRoomClosed()
      } else {
        bridgeRef.current?.broadcastRoomUpdated()
      }

      applyOptimisticGeoRoomExit(targetRoomId, isClosed ? 'closed' : 'left')

      if (mode === 'leave' && json?.pendingSettlement) {
        toast.info(
          'Você saiu da sala. Seus pontos foram salvos e o resultado completo sairá assim que a partida encerrar!'
        )
      }
    }

    notifyPlayHudRefresh()
    router.push(lobbyPath)
  }, [router])

  const handleRequestExit = useCallback(() => {
    if (leavingRoomRef.current) return
    if (
      room?.mode === 'corrida_global' &&
      room.status === 'playing' &&
      (room.myRaceFinished || room.waitingForRaceFinishers)
    ) {
      explicitlyLeftRef.current = true
      hydrateAbortRef.current?.abort()
      pollAbortRef.current?.abort()
      clearActiveTakeoffMeta()
      if (takeoffTimerRef.current) {
        clearTimeout(takeoffTimerRef.current)
        takeoffTimerRef.current = null
      }
      router.push(withPlayContextRef.current('/impacto-play/geo'))
      return
    }
    if (!room || room.status === 'finished' || room.status === 'waiting' || hasLeftMatch || isGuardianReadOnly) {
      if (room?.status === 'waiting' && !isGuardianReadOnly) {
        void handleLeaveRoom('leave')
        return
      }
      explicitlyLeftRef.current = true
      hydrateAbortRef.current?.abort()
      pollAbortRef.current?.abort()
      clearActiveTakeoffMeta()
      if (takeoffTimerRef.current) {
        clearTimeout(takeoffTimerRef.current)
        takeoffTimerRef.current = null
      }
      router.push(withPlayContextRef.current('/impacto-play/geo'))
      return
    }
    if (isStaffSpectator && !room.isSolo) {
      setLeaveConfirmOpen(true)
      return
    }
    setLeaveConfirmOpen(true)
  }, [room, hasLeftMatch, isGuardianReadOnly, isStaffSpectator, handleLeaveRoom, router])

  // Open native Survival elimination choice modal once when eliminated while match continues
  useEffect(() => {
    if (
      !room?.id ||
      room.mode !== 'sobrevivencia' ||
      !isEliminatedInSurvival ||
      room.status === 'finished' ||
      hasLeftMatch ||
      isGuardianReadOnly ||
      isStaffSpectator ||
      elimCinematicFx
    ) {
      return
    }
    const key = `${room.id}:${room.myEliminatedRound ?? 'x'}`
    if (shownElimChoiceRoomRoundRef.current === key) return
    shownElimChoiceRoomRoundRef.current = key
    setSurvivalElimChoiceOpen(true)
  }, [room?.id, room?.mode, room?.status, room?.myEliminatedRound, isEliminatedInSurvival, hasLeftMatch, isGuardianReadOnly, isStaffSpectator, elimCinematicFx])

  // Sync native <dialog> elements (showModal / close)
  useEffect(() => {
    const el = leaveConfirmDialogRef.current
    if (!el) return
    if (leaveConfirmOpen && !el.open) {
      try {
        el.showModal()
      } catch {}
    } else if (!leaveConfirmOpen && el.open) {
      el.close()
    }
  }, [leaveConfirmOpen])

  useEffect(() => {
    const el = survivalChoiceDialogRef.current
    if (!el) return
    if (survivalElimChoiceOpen && !el.open) {
      try {
        el.showModal()
      } catch {}
    } else if (!survivalElimChoiceOpen && el.open) {
      el.close()
    }
  }, [survivalElimChoiceOpen])

  const isPointerOutsideDialog = useCallback((e: React.PointerEvent<HTMLDialogElement>, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }, [])

  // Trigger dramatic Event Intro Splash once per round when playable
  const activeEventIdForSplash = (room?.currentRoundClient?.eventId || null) as GeoEventId | null
  useEffect(() => {
    if (!currentRoundKey || !isRoundPlayable || !activeEventIdForSplash) return
    if (shownEventSplashKeyRef.current === currentRoundKey) return
    shownEventSplashKeyRef.current = currentRoundKey
    setEventSplashOpen(true)
    if (activeEventIdForSplash === 'planeta_em_chamas') geoSfx.fireRoar()
    else if (activeEventIdForSplash === 'chefao_geografico') geoSfx.bossIntro()
    else if (activeEventIdForSplash === 'sinal_intermitente') geoSfx.signalTransmit()
    else geoSfx.eventAlert()
  }, [currentRoundKey, isRoundPlayable, activeEventIdForSplash])

  const pendingRoundEventSplash = Boolean(
    activeEventIdForSplash &&
      !isEffectiveSpectator &&
      room?.mode !== 'corrida_global' &&
      Boolean(currentRoundKey) &&
      eventSplashDoneRoundKey !== currentRoundKey
  )

  const activeMoveNoticeRoundIndex =
    room?.currentRoundClient?.roundIndex ?? room?.currentRound ?? 0
  const moveNoticeRoundKey =
    room?.id && room?.currentRoundClient
      ? `${room.id}:${activeMoveNoticeRoundIndex}`
      : ''

  const isStageLiveForMoveNotice =
    room?.mode === 'corrida_global'
      ? Boolean(
          room?.status === 'playing' &&
            !loading &&
            !showTakeoff &&
            !advancingNextRound &&
            !submitting &&
            !raceReveal &&
            !room?.myRaceFinished &&
            !room?.waitingForRaceFinishers &&
            !isWaitingForFinalResults &&
            isStageReadyEffective &&
            isMapReadyForStart
        )
      : Boolean(isRoundClockActive && !submitting && !isWaitingForFinalResults)

  // Show centered movement rule notice at the start of every round
  useEffect(() => {
    if (!room?.id || room.status !== 'playing' || !room.currentRoundClient) return
    if (!moveNoticeRoundKey) return
    if (!isStageLiveForMoveNotice) return
    if (eventSplashOpen || pendingRoundEventSplash || powerFx || mobileMapOpen) return
    if (shownMoveNoticeRoundKeyRef.current === moveNoticeRoundKey) return
    shownMoveNoticeRoundKeyRef.current = moveNoticeRoundKey
    setMoveRuleNoticeOpen(true)
  }, [
    room?.id,
    room?.status,
    room?.currentRoundClient,
    moveNoticeRoundKey,
    isStageLiveForMoveNotice,
    eventSplashOpen,
    pendingRoundEventSplash,
    powerFx,
    mobileMapOpen,
  ])

  // Auto-dismiss movement rule notice on state transitions that supersede it
  useEffect(() => {
    if (!moveRuleNoticeOpen) return
    if (
      submitting ||
      Boolean(reveal) ||
      Boolean(raceReveal) ||
      showTakeoff ||
      eventSplashOpen ||
      mobileMapOpen ||
      Boolean(powerFx) ||
      room?.status !== 'playing' ||
      (Boolean(shownMoveNoticeRoundKeyRef.current) &&
        moveNoticeRoundKey !== shownMoveNoticeRoundKeyRef.current)
    ) {
      setMoveRuleNoticeOpen(false)
    }
  }, [
    moveRuleNoticeOpen,
    submitting,
    reveal,
    raceReveal,
    showTakeoff,
    eventSplashOpen,
    mobileMapOpen,
    powerFx,
    room?.status,
    moveNoticeRoundKey,
  ])

  const startTakeoffSafetyTimer = useCallback((safetyKey?: string) => {
    if (takeoffTimerRef.current) {
      clearTimeout(takeoffTimerRef.current)
      takeoffTimerRef.current = null
    }
    setTakeoffSafetyDoneKey('')
    takeoffTimerRef.current = setTimeout(() => {
      takeoffTimerRef.current = null
      const r = roomRef.current
      const fallbackKey =
        safetyKey ||
        (r
          ? r.mode === 'corrida_global'
            ? `${r.id}:race:${r.currentRound}`
            : `${r.id}:${r.currentRound}`
          : '')
      if (fallbackKey) setTakeoffSafetyDoneKey(fallbackKey)
    }, 22_000)
  }, [])

  const handleTakeoffComplete = useCallback(() => {
    if (takeoffTimerRef.current) {
      clearTimeout(takeoffTimerRef.current)
      takeoffTimerRef.current = null
    }
    clearActiveTakeoffMeta()
    setShowTakeoff(false)
  }, [])

  const triggerTakeoff = useCallback(
    (
      targetRoomId: string,
      roundNum: number,
      total: number,
      evId: GeoEventId | null = null,
      isNextRound = false,
      isGlobalRace = false,
      instant = false
    ) => {
      const key = `${targetRoomId}:${roundNum}`
      if (lastTakeoffKeyRef.current === key) return
      lastTakeoffKeyRef.current = key

      setTakeoffMeta({
        roundNumber: roundNum,
        totalRounds: total,
        eventId: evId ?? null,
        isNextRound,
        statusLabel: isGlobalRace
          ? 'Preparando primeiro cenário 360° — a contagem começa assim que tudo carregar!'
          : 'Carregando cenário e mapa — a contagem começa assim que tudo carregar!',
      })
      setTakeoffInstant(instant)
      setTakeoffContinue(instant)
      setShowTakeoff(true)
      if (!isGlobalRace && !instant) {
        if (isNextRound) geoSfx.nextRoundWarp()
        else geoSfx.takeoff()
      }
      startTakeoffSafetyTimer()
    },
    [startTakeoffSafetyTimer]
  )

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()
    hydrateAbortRef.current = controller
    lastTakeoffKeyRef.current = ''

    const applyMePayload = (meJson: any) => {
      if (!meJson) return ''
      const pid = applyActorSummary(meJson?.actor)
      if (meJson?.profile?.selected_avatar_url) {
        setMyAvatarUrl(String(meJson.profile.selected_avatar_url))
      }
      if (Array.isArray(meJson?.rules?.allowedPowers)) {
        setAllowedPowers(meJson.rules.allowedPowers)
      }
      if (meJson?.rules?.mapProvider) {
        setMapProvider(meJson.rules.mapProvider as GeoMapProvider)
      }
      if (meJson?.rules?.imageQuality) {
        setImageQuality(meJson.rules.imageQuality as GeoImageQuality)
      }
      if (meJson?.rules?.musicTrack) {
        setMusicTrack(normalizeGeoMusicTrackId(meJson.rules.musicTrack))
      }
      return pid
    }

    const runHydrate = async () => {
      const preboot = readPrebootEntry(roomId)

      try {
        let loadedRoom: any = preboot?.room ?? null
        let pid = preboot?.actor?.playerId || ''

        if (loadedRoom) {
          if (preboot?.actor) {
            applyActorSummary(preboot.actor)
          }
          if (Array.isArray(preboot?.rules?.allowedPowers)) {
            setAllowedPowers(preboot.rules.allowedPowers)
          }
          if (preboot?.rules?.mapProvider) {
            setMapProvider(preboot.rules.mapProvider as GeoMapProvider)
          }
          if (preboot?.rules?.imageQuality) {
            setImageQuality(preboot.rules.imageQuality as GeoImageQuality)
          }
          if (preboot?.rules?.musicTrack) {
            setMusicTrack(normalizeGeoMusicTrackId(preboot.rules.musicTrack))
          }
          if (
            !preboot?.actor?.playerId ||
            !preboot?.rules ||
            preboot?.actor?.isGuardianReadOnly ||
            preboot?.actor?.isMirrorSession
          ) {
            void apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/me'), { cache: 'no-store' })
              .then(r => (r.ok ? r.json() : null))
              .then(meJson => {
                if (!cancelled && meJson) applyMePayload(meJson)
              })
              .catch(() => {})
          }
        } else {
          setLoading(true)
          const [meRes, joinRes] = await Promise.all([
            apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/me'), {
              cache: 'no-store',
              signal: controller.signal,
            }),
            apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/rooms/join'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                roomId,
                asSpectator: searchParams?.get('spectate') === '1',
              }),
              signal: controller.signal,
            }),
          ])
          const meJson = meRes.ok ? await meRes.json() : null
          const joinJson = await joinRes.json()
          if (cancelled || controller.signal.aborted || explicitlyLeftRef.current) return
          if (meJson) {
            applyMePayload(meJson)
          }
          if (joinJson?.actor) {
            pid = applyActorSummary(joinJson.actor) || pid
          } else if (meJson?.actor?.playerId) {
            pid = String(meJson.actor.playerId)
          }
          if (typeof joinJson?.isSpectator === 'boolean') {
            setExplicitSpectatorMode(joinJson.isSpectator && Boolean(joinJson?.actor?.isStaff))
          }
          if (!joinRes.ok) throw new Error(joinJson.error || 'Sala não encontrada.')
          loadedRoom = joinJson.room
        }

        if (!pid && loadedRoom?.viewerPlayerId) {
          pid = String(loadedRoom.viewerPlayerId)
          setMyPlayerId(pid)
        }
        recordRoundSyncRelease(loadedRoom?.id, loadedRoom?.roundSync)
        applyRoomSnapshot(loadedRoom)
        setActivePowers(loadedRoom.myActivePowers || {})
        setExtraSeconds(Number(loadedRoom.myActivePowers?.tempo_extra?.extraSeconds || 0))
        setCoopMessages(loadedRoom.coopMessages || [])
        setRemainingSec(Number(loadedRoom.roundDurationSec || 60))
        setWaitingForOthers(Boolean(loadedRoom.waitingForOthers))
        if (loadedRoom.mode === 'corrida_global') {
          const started = Boolean(loadedRoom.raceClockStarted)
          const totalMs = Number(loadedRoom.raceTotalTimeSec || loadedRoom.roundDurationSec || 180) * 1000
          const remMs = started && typeof loadedRoom.raceRemainingMs === 'number'
            ? loadedRoom.raceRemainingMs
            : totalMs
          setRaceClockStarted(started)
          if (started && !loadedRoom.racePaused) {
            raceAnchorRef.current = {
              roomId: loadedRoom.id,
              startPerfMs: performance.now(),
              initialRemainingMs: remMs,
            }
            frozenRaceRemainingMsRef.current = null
            racePauseSyncedRef.current = false
          } else {
            raceAnchorRef.current = null
            frozenRaceRemainingMsRef.current = remMs
            racePauseSyncedRef.current = Boolean(loadedRoom.racePaused)
          }
          setRaceRemainingSec(Math.ceil(remMs / 1000))
        }
        if (loadedRoom.currentReveal && loadedRoom.mode !== 'corrida_global') {
          const skipElimStaleReveal =
            loadedRoom.mode === 'sobrevivencia' &&
            loadedRoom.myEliminatedRound !== null &&
            loadedRoom.myEliminatedRound !== undefined &&
            loadedRoom.currentReveal.roundIndex !== loadedRoom.myEliminatedRound
          if (!skipElimStaleReveal) {
            const myRev = loadedRoom.currentReveal.participants?.find((p: any) => p.playerId === pid)
            if (myRev) {
              celebratedPerfectKeysRef.current.add(
                `${loadedRoom.id}:${loadedRoom.currentReveal.roundIndex}:${myRev.roundScore}`
              )
              if (myRev.eliminated) {
                celebratedElimKeysRef.current.add(
                  `${loadedRoom.id}:${loadedRoom.currentReveal.roundIndex}`
                )
              }
            }
            setReveal(loadedRoom.currentReveal)
          }
        }
        if (loadedRoom.status === 'finished') {
          setIsMatchFinished(true)
          if (loadedRoom.mode === 'sobrevivencia') {
            celebratedSurvivalWinRoomsRef.current.add(loadedRoom.id)
          }
          if (!loadedRoom.closedBeforeStart && !loadedRoom.closedWithoutRounds && loadedRoom.finishedSummary) {
            setMatchSummary(loadedRoom.finishedSummary)
            const elimFinishedSkipReveal =
              loadedRoom.mode === 'sobrevivencia' &&
              loadedRoom.myEliminatedRound !== null &&
              loadedRoom.myEliminatedRound !== undefined &&
              loadedRoom.currentReveal?.roundIndex !== loadedRoom.myEliminatedRound
            if (!loadedRoom.currentReveal || elimFinishedSkipReveal) {
              setReveal(null)
              setShowPodium(true)
            }
          }
        }
        const skipTakeoffForAlreadyStarted = Boolean(
          loadedRoom.status === 'playing' &&
            loadedRoom.roundSync?.released &&
            loadedRoom.roundSync.goAt &&
            Date.now() - new Date(loadedRoom.roundSync.goAt).getTime() > 3000
        )
        const skipTakeoffForWaiter =
          skipTakeoffForAlreadyStarted ||
          Boolean(loadedRoom.waitingForOthers) ||
          (loadedRoom.mode === 'corrida_global' &&
            (loadedRoom.waitingForRaceFinishers || loadedRoom.myRaceFinished || loadedRoom.myHasLeft)) ||
          (loadedRoom.mode === 'sobrevivencia' &&
            ((loadedRoom.myEliminatedRound !== null && loadedRoom.myEliminatedRound !== undefined) ||
              loadedRoom.myHasLeft))
        if (loadedRoom.status === 'playing' && loadedRoom.currentRoundClient && !skipTakeoffForWaiter) {
          if (loadedRoom.currentRoundClient.mediaToken) {
            const effQuality = (preboot?.rules?.imageQuality as GeoImageQuality) || imageQuality
            preloadMediaToken(loadedRoom.currentRoundClient.mediaToken, {
              isPanorama360: Boolean(loadedRoom.currentRoundClient.isPanorama360),
              isHistoricalMode: Boolean(loadedRoom.currentRoundClient.isHistoricalMode),
              hasHistoricalImage: Boolean(loadedRoom.currentRoundClient.hasHistoricalImage),
              isMysteryZoom: Boolean(loadedRoom.currentRoundClient.isMysteryZoom),
              tileGrid: loadedRoom.currentRoundClient.tileGrid || null,
              hasTileGrid: Boolean(loadedRoom.currentRoundClient.tileGrid),
              qualityOverride: effQuality,
            })
          }
          if (preboot?.room) {
            const isGlobalRace = loadedRoom.mode === 'corrida_global'
            lastTakeoffKeyRef.current = `${loadedRoom.id}:${loadedRoom.currentRound + 1}`
            setTakeoffMeta({
              roundNumber: loadedRoom.currentRound + 1,
              totalRounds: loadedRoom.roundCount,
              eventId: loadedRoom.currentRoundClient.eventId || null,
              isNextRound: false,
              statusLabel: loadedRoom.useInfiniteEngine
                ? 'Sincronizando cenário 360° — a contagem começa assim que tudo carregar!'
                : 'Sincronizando cenário e mapa — a contagem começa assim que tudo carregar!',
            })
            setTakeoffInstant(Boolean(preboot.fromTakeoff))
            setTakeoffContinue(Boolean(preboot.fromTakeoff))
            setShowTakeoff(true)
            if (!preboot.fromTakeoff && !isGlobalRace) {
              geoSfx.takeoff()
            }
            startTakeoffSafetyTimer()
          } else {
            triggerTakeoff(
              loadedRoom.id,
              loadedRoom.currentRound + 1,
              loadedRoom.roundCount,
              loadedRoom.currentRoundClient.eventId || null,
              false,
              loadedRoom.mode === 'corrida_global',
              true
            )
          }
        }
      } catch (err: any) {
        if (!cancelled && !controller.signal.aborted && !explicitlyLeftRef.current && err?.name !== 'AbortError') {
          setErrorMsg(err?.message || 'Erro ao carregar partida.')
        }
      } finally {
        if (!cancelled && !controller.signal.aborted && !explicitlyLeftRef.current) {
          setLoading(false)
        }
      }
    }

    void runHydrate()

    return () => {
      cancelled = true
      controller.abort()
      if (hydrateAbortRef.current === controller) {
        hydrateAbortRef.current = null
      }
      if (takeoffTimerRef.current) {
        clearTimeout(takeoffTimerRef.current)
        takeoffTimerRef.current = null
      }
    }
  }, [roomId, triggerTakeoff, startTakeoffSafetyTimer, recordRoundSyncRelease])

  // Sync rematch room info whenever room payload updates
  useEffect(() => {
    if (!room || room.status !== 'finished') return
    setRematchInfo(room.rematchRoom ?? null)
  }, [room?.id, room?.status, room?.rematchRoom])

  // Keep latest callbacks in refs so GeoGuessRealtimeBridge NEVER disconnects/reconnects on state/callback churn
  const triggerTakeoffRef = useRef(triggerTakeoff)
  triggerTakeoffRef.current = triggerTakeoff
  const triggerMatchFinishCelebrationsRef = useRef(triggerMatchFinishCelebrations)
  triggerMatchFinishCelebrationsRef.current = triggerMatchFinishCelebrations
  const withSpectateQueryRef = useRef(withSpectateQuery)
  withSpectateQueryRef.current = withSpectateQuery
  const fetchRoomSnapshotCoalescedRef = useRef(fetchRoomSnapshotCoalesced)
  fetchRoomSnapshotCoalescedRef.current = fetchRoomSnapshotCoalesced
  const preloadMediaTokenRef = useRef(preloadMediaToken)
  preloadMediaTokenRef.current = preloadMediaToken
  const applyActorSummaryRef = useRef(applyActorSummary)
  applyActorSummaryRef.current = applyActorSummary
  const recordRoundSyncReleaseRef = useRef(recordRoundSyncRelease)
  recordRoundSyncReleaseRef.current = recordRoundSyncRelease
  const applyRoomSnapshotRef = useRef(applyRoomSnapshot)
  applyRoomSnapshotRef.current = applyRoomSnapshot
  const markMatchSeenInLobbyRef = useRef(markMatchSeenInLobby)
  markMatchSeenInLobbyRef.current = markMatchSeenInLobby
  const routerRef = useRef(router)
  routerRef.current = router

  // Realtime bridge (stable across waiting -> playing -> revealing -> finished lobby rematch)
  const isRoomOpenForRealtime = Boolean(
    room?.id && (room.status !== 'finished' || (room.isLobbyRoom && !room.closedBeforeStart))
  )
  useEffect(() => {
    if (!room?.id || !effectiveMyPlayerId || !isRoomOpenForRealtime) return
    const targetRoomId = room.id
    const myPid = effectiveMyPlayerId
    const bridge = new GeoGuessRealtimeBridge({
      roomId: targetRoomId,
      playerId: myPid,
      playerName: myDisplayNameRef.current,
      team: myTeamRef.current || undefined,
      avatarUrl: myAvatarUrlRef.current || undefined,
      isSpectator: isEffectiveSpectatorRef.current,
      isStaff: isStaffSpectatorRef.current,
      spectatingTargetId: spectateTargetIdRef.current,
      readyRoundKey: localReadyRoundKeyRef.current || null,
      onStatusChange: status => setRealtimeStatus(status),
      onSubscribed: () => {
        if (roomRef.current?.status === 'waiting') {
          bridge.broadcastRoomUpdated()
        }
        // Re-sync presence readyRoundKey upon reconnect
        if (localReadyRoundKeyRef.current) {
          bridge.updatePresence({ readyRoundKey: localReadyRoundKeyRef.current })
        }
      },
      onRematchReady: notice => {
        if (!notice?.rematchRoomId) return
        setRematchInfo({
          roomId: notice.rematchRoomId,
          code: String(notice.rematchCode || ''),
          createdByPlayerId: String(notice.createdByPlayerId || ''),
          createdByName: String(notice.createdByName || 'Explorador'),
          waitingCount: Number(notice.waitingCount || 0),
          waitingNames: Array.isArray(notice.waitingNames) ? notice.waitingNames : [],
          isFull: Boolean(notice.isFull),
        })
        if (
          notice.createdByPlayerId !== myPid &&
          toastedRematchIdRef.current !== notice.rematchRoomId
        ) {
          toastedRematchIdRef.current = notice.rematchRoomId
          const firstName = String(notice.createdByName || 'Alguém').split(/\s+/)[0]
          toast.info(`🔁 ${firstName} abriu a nova sala para jogar novamente!`)
        }
      },
      onPresenceChange: members => {
        presenceMembersRef.current = members
        setPresenceMembers(members)
        const curRoom = roomRef.current
        const curSync = curRoom?.roundSync
        if (curRoom?.id && curRoom.status === 'playing' && curSync && !curSync.released) {
          const readyFromPresence = getPresenceReadyIdsForRound(curRoom.id, curSync.roundIndex)
          if (readyFromPresence.length > 0) {
            setRoom((prev: any) => {
              if (!prev || prev.status !== 'playing' || !prev.roundSync) return prev
              if (prev.roundSync.roundIndex !== curSync.roundIndex) return prev
              const merged = mergeGeoRoundSync(prev.roundSync, prev.roundSync, {
                myPlayerId: myPid,
                localReadyRoundKey: localReadyRoundKeyRef.current,
                roomId: prev.id,
                presenceReadyIds: readyFromPresence,
              })
              return merged ? { ...prev, roundSync: merged } : prev
            })
          }
        }
      },
      onPovFrame: frame => {
        if (!frame?.playerId) return
        setPovByPlayerId(prev => ({ ...prev, [frame.playerId]: frame }))
      },
      onPlayerLocked: notice => {
        if (roomRef.current?.status === 'finished') return
        if (!notice?.playerId || notice.playerId === myPid) return
        toast.info(`🔒 ${notice.playerName} travou o palpite!`)
        void fetchRoomSnapshotCoalescedRef.current(targetRoomId)
          .then(j => {
            if (!j?.room) return
            if (j.actor) applyActorSummaryRef.current(j.actor)
            applyRoomSnapshotRef.current(j.room)
            setWaitingForOthers(Boolean(j.room.waitingForOthers))
            if (j.room.currentReveal && j.room.mode !== 'corrida_global') {
              setReveal(j.room.currentReveal)
            }
            if (j.room.status === 'finished') setIsMatchFinished(true)
          })
          .catch(() => {})
      },
      onRoundSync: notice => {
        if (roomRef.current?.status === 'finished') return
        recordRoundSyncReleaseRef.current(targetRoomId, notice)
        setRoom((prev: any) => {
          if (!prev || prev.status !== 'playing') return prev
          const curSync = prev.roundSync
          if (!curSync || curSync.roundIndex !== notice.roundIndex) return prev
          const merged = mergeGeoRoundSync(curSync, notice as any, {
            myPlayerId: myPid,
            localReadyRoundKey: localReadyRoundKeyRef.current,
            roomId: prev.id,
            presenceReadyIds: getPresenceReadyIdsForRound(prev.id, notice.roundIndex),
          })
          return merged ? { ...prev, roundSync: merged } : prev
        })
        if (notice.released && roomRef.current?.mode === 'corrida_global') {
          const reqStartMs = Date.now()
          void apiFetch(withSpectateQueryRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`), { cache: 'no-store' })
            .then(r => (r.ok ? r.json() : null))
            .then(j => {
              if (!j?.room) return
              if (j.actor) applyActorSummaryRef.current(j.actor)
              applyRoomSnapshotRef.current(j.room, { reqStartMs, reqEndMs: Date.now() })
            })
            .catch(() => {})
        }
      },
      onPovRequest: req => {
        if (roomRef.current?.status === 'finished') return
        if (!req?.targetPlayerId || req.targetPlayerId !== myPid) return
        if (isSpectatingOrLockedRef.current) return
        // Only respond with live POV/pins to staff, spectators, eliminated/finished players, or once round is revealed
        const reqId = String(req?.requesterId || '')
        const curParticipants: any[] = Array.isArray(roomRef.current?.participants) ? roomRef.current.participants : []
        const requesterPart = curParticipants.find((p: any) => String(p.playerId) === reqId)
        const requesterIsActiveCompetitor =
          requesterPart &&
          !requesterPart.isBot &&
          !requesterPart.hasLeft &&
          (requesterPart.eliminatedRound === null || requesterPart.eliminatedRound === undefined) &&
          !requesterPart.raceFinished &&
          !requesterPart.lockedGuess
        if (requesterIsActiveCompetitor && roomRef.current?.status === 'playing') {
          return
        }
        lastPovRequestAtRef.current = Date.now()
        sendPovFrameRef.current(true)
        setPovRequestNonce(n => n + 1)
      },
      onCoopMessage: msg => {
        const myTeamNow = roomRef.current?.myTeam
        if (myTeamNow && msg.team && msg.team !== myTeamNow) return
        setCoopMessages(prev => [...prev.slice(-29), msg])
        if (!coopOpenRef.current && msg.playerId !== myPid) {
          setCoopUnread(n => n + 1)
        }
      },
      onTeamPinProposal: pin => {
        const myTeamNow = roomRef.current?.myTeam
        if (pin.playerId === myPid) return
        if (myTeamNow && pin.team && pin.team !== myTeamNow) return
        setTeamPinProposals(prev => ({ ...prev, [pin.playerId]: pin }))
      },
      onRoundAdvance: async payload => {
        if (roomRef.current?.status === 'finished') return
        if (payload?.mediaToken) {
          preloadMediaTokenRef.current(payload.mediaToken, {
            isPanorama360: payload.isPanorama360,
            isHistoricalMode: payload.isHistoricalMode,
            hasHistoricalImage: payload.hasHistoricalImage,
          })
        }
        const reqStartMs = Date.now()
        const r = await apiFetch(withSpectateQueryRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`), { cache: 'no-store' })
        if (r.ok) {
          const j = await r.json()
          if (j.actor) applyActorSummaryRef.current(j.actor)
          applyRoomSnapshotRef.current(j.room, { reqStartMs, reqEndMs: Date.now() })
          setSelectedPin(null)
          setSecondPin(null)
          setReveal(null)
          setReviewPhotoOpen(false)
          setActivePowers({})
          setExtraSeconds(0)
          setPowerFx(null)
          setEventSplashOpen(false)
          setPerfect5kFx(null)
          setMapPowerPulse(null)
          setUseSecondaryImg(false)
          setTeamPinProposals({})
          setRemainingSec(Number(j.room?.roundDurationSec || 60))
          setElapsedRatio(0)
          if (j.room?.status === 'playing') {
            const waiterAfterAdvance =
              j.room.mode === 'sobrevivencia' &&
              ((j.room.myEliminatedRound !== null && j.room.myEliminatedRound !== undefined) ||
                j.room.myHasLeft)
            if (j.room.mode === 'corrida_global') {
              const started = Boolean(j.room.raceClockStarted)
              const totalMs = Number(j.room.raceTotalTimeSec || j.room.roundDurationSec || 180) * 1000
              setRaceClockStarted(started)
              setRaceRemainingSec(Math.ceil((started && typeof j.room.raceRemainingMs === 'number' ? j.room.raceRemainingMs : totalMs) / 1000))
            }
            if (!waiterAfterAdvance) {
              setMapReadyTimedOutRoundKey('')
              setStageReadyTimedOutKey('')
              setTakeoffSafetyDoneKey('')
              triggerTakeoffRef.current(
                j.room.id,
                j.room.currentRound + 1,
                j.room.roundCount,
                j.room.currentRoundClient?.eventId || null,
                j.room.currentRound > 0,
                j.room.mode === 'corrida_global'
              )
            }
          }
        }
      },
      onNextRoundReady: async notice => {
        if (roomRef.current?.status === 'finished') return
        const curRoom = roomRef.current
        // Fast path: patch intermediate ready vote directly in React state with zero HTTP GET
        if (
          notice &&
          !notice.advanced &&
          curRoom?.status === 'revealing' &&
          curRoom?.nextRoundReady &&
          curRoom.nextRoundReady.roundIndex === notice.roundIndex &&
          Array.isArray(notice.readyPlayerIds) &&
          notice.readyCount < notice.totalExpected
        ) {
          const readySet = new Set(notice.readyPlayerIds)
          setRoom((prev: any) => {
            if (!prev || prev.status !== 'revealing' || !prev.nextRoundReady) return prev
            if (prev.nextRoundReady.roundIndex !== notice.roundIndex) return prev
            const nextPlayers = Array.isArray(prev.nextRoundReady.players)
              ? prev.nextRoundReady.players.map((p: any) => ({
                  ...p,
                  ready: Boolean(p.ready) || readySet.has(p.playerId),
                }))
              : []
            const mergedIds = Array.from(
              new Set([
                ...(Array.isArray(prev.nextRoundReady.readyPlayerIds)
                  ? prev.nextRoundReady.readyPlayerIds
                  : []),
                ...notice.readyPlayerIds!,
              ])
            )
            return {
              ...prev,
              nextRoundReady: {
                ...prev.nextRoundReady,
                readyPlayerIds: mergedIds,
                readyCount: nextPlayers.length > 0
                  ? nextPlayers.filter((p: any) => p.ready).length
                  : Math.max(Number(prev.nextRoundReady.readyCount || 0), Number(notice.readyCount || 0)),
                totalExpected: Number(notice.totalExpected || prev.nextRoundReady.totalExpected || 0),
                myReady: Boolean(prev.nextRoundReady.myReady) || readySet.has(myPid),
                players: nextPlayers,
              },
            }
          })
          return
        }
        const reqStartMs = Date.now()
        const j = await fetchRoomSnapshotCoalescedRef.current(targetRoomId)
        if (!j?.room) return
        if (j.actor) applyActorSummaryRef.current(j.actor)
        if (j.room.status === 'playing') {
          applyRoomSnapshotRef.current(j.room, { reqStartMs, reqEndMs: Date.now() })
          setReveal(null)
          setSelectedPin(null)
          setSecondPin(null)
          setReviewPhotoOpen(false)
          setActivePowers({})
          setExtraSeconds(0)
          setPowerFx(null)
          setEventSplashOpen(false)
          setPerfect5kFx(null)
          setMapPowerPulse(null)
          setUseSecondaryImg(false)
          setTeamPinProposals({})
          setRemainingSec(Number(j.room?.roundDurationSec || 60))
          setElapsedRatio(0)
          const waiterAfterAdvance =
            j.room.mode === 'sobrevivencia' &&
            ((j.room.myEliminatedRound !== null && j.room.myEliminatedRound !== undefined) ||
              j.room.myHasLeft)
          if (waiterAfterAdvance) {
            setSurvivalWaitingView(true)
          } else {
            setMapReadyTimedOutRoundKey('')
            setStageReadyTimedOutKey('')
            setTakeoffSafetyDoneKey('')
            triggerTakeoffRef.current(
              j.room.id,
              j.room.currentRound + 1,
              j.room.roundCount,
              j.room.currentRoundClient?.eventId || null,
              j.room.currentRound > 0,
              j.room.mode === 'corrida_global'
            )
          }
          return
        }
        applyRoomSnapshotRef.current(j.room, { reqStartMs, reqEndMs: Date.now() })
        if (j.room.status === 'finished') {
          setIsMatchFinished(true)
        }
      },
      onRoomUpdated: async () => {
        if (roomRef.current?.status === 'finished') return
        const reqStartMs = Date.now()
        const j = await fetchRoomSnapshotCoalescedRef.current(targetRoomId)
        if (j?.room) {
          if (j.actor) applyActorSummaryRef.current(j.actor)
          applyRoomSnapshotRef.current(j.room, { reqStartMs, reqEndMs: Date.now() })
          setWaitingForOthers(Boolean(j.room?.waitingForOthers))
          if (j.room?.currentReveal && j.room?.mode !== 'corrida_global') {
            setReveal(prev =>
              prev && prev.roundIndex === j.room.currentReveal.roundIndex
                ? prev
                : j.room.currentReveal
            )
          }
          if (j.room?.status === 'finished') {
            setIsMatchFinished(true)
          }
        }
      },
      onRoundRevealed: async () => {
        if (roomRef.current?.status === 'finished') return
        const reqStartMs = Date.now()
        const j = await fetchRoomSnapshotCoalescedRef.current(targetRoomId)
        if (j?.room) {
          if (j.actor) applyActorSummaryRef.current(j.actor)
          applyRoomSnapshotRef.current(j.room, { reqStartMs, reqEndMs: Date.now() })
          setWaitingForOthers(false)
          if (j.room?.status === 'finished') {
            setIsMatchFinished(true)
            const isWaiterNow =
              j.room.mode === 'sobrevivencia' &&
              ((j.room.myEliminatedRound !== null && j.room.myEliminatedRound !== undefined) ||
                j.room.myHasLeft)
            if (isWaiterNow) {
              setReveal(null)
              setFinalizingResults(true)
              if (claimedSummaryRoomRef.current !== targetRoomId) {
                claimedSummaryRoomRef.current = targetRoomId
                const claimRes = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`), {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'claim_summary' }),
                })
                if (claimRes.ok) {
                  const cj = await claimRes.json()
                  if (cj.room) applyRoomSnapshotRef.current(cj.room)
                  if (cj.matchSummary) {
                    setMatchSummary(cj.matchSummary)
                    triggerMatchFinishCelebrationsRef.current(cj.matchSummary)
                    markMatchSeenInLobbyRef.current(targetRoomId)
                    notifyPlayHudRefresh()
                    setShowPodium(true)
                  }
                }
              }
              setFinalizingResults(false)
              return
            }
          }
          if (j.room?.currentReveal && j.room?.mode !== 'corrida_global') {
            const skipElimRev =
              j.room.mode === 'sobrevivencia' &&
              j.room.myEliminatedRound !== null &&
              j.room.myEliminatedRound !== undefined &&
              j.room.currentReveal.roundIndex !== j.room.myEliminatedRound
            if (!skipElimRev) {
              setReveal(j.room.currentReveal)
              geoSfx.routeSweep()
            }
          }
        }
      },
      onRaceFinished: async () => {
        if (roomRef.current?.status === 'finished') return
        setRaceReveal(null)
        setFinalizingResults(true)
        claimedSummaryRoomRef.current = targetRoomId
        const r = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'claim_summary' }),
        })
        if (r.ok) {
          const j = await r.json()
          applyRoomSnapshotRef.current(j.room)
          setIsMatchFinished(true)
          if (j.matchSummary) {
            setMatchSummary(j.matchSummary)
            triggerMatchFinishCelebrationsRef.current(j.matchSummary)
            markMatchSeenInLobbyRef.current(targetRoomId)
            notifyPlayHudRefresh()
            setShowPodium(true)
          }
        }
        setFinalizingResults(false)
      },
      onRoomClosed: () => {
        if (roomRef.current?.status === 'finished') return
        void (async () => {
          try {
            const check = await apiFetch(
              withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`),
              { cache: 'no-store' }
            )
            if (check.ok) {
              const j = await check.json()
              if (j.room && j.room.status !== 'finished') return
              if (j.room?.status === 'finished' && !j.room.closedBeforeStart && j.room.closedReason !== 'host_closed') {
                applyRoomSnapshotRef.current(j.room)
                setIsMatchFinished(true)
                return
              }
            }
          } catch {}
          explicitlyLeftRef.current = true
          toast.info('Esta sala foi encerrada pelo organizador.')
          notifyPlayHudRefresh()
          routerRef.current.push(withPlayContextRef.current('/impacto-play/geo'))
        })()
      },
    })
    bridge.connect()
    bridgeRef.current = bridge
    return () => {
      bridge.disconnect()
      bridgeRef.current = null
    }
  }, [room?.id, isRoomOpenForRealtime, effectiveMyPlayerId])

  // Keep Realtime presence metadata synced without reconnecting channel
  useEffect(() => {
    bridgeRef.current?.updatePresence({
      isSpectator: isEffectiveSpectator || isPostGuessSpectating,
      isStaff: isStaffSpectator,
      spectatingTargetId: spectateTargetId,
      readyRoundKey: localReadyRoundKey || null,
      avatarUrl: myAvatarUrl || undefined,
      playerName: myDisplayName,
      team: room?.myTeam || undefined,
    })
  }, [isEffectiveSpectator, isPostGuessSpectating, isStaffSpectator, spectateTargetId, localReadyRoundKey, myAvatarUrl, myDisplayName, room?.myTeam])

  // Request live POV snapshot whenever spectator switches target or enters active round (with 600ms retry)
  useEffect(() => {
    if (!isLiveSpectatorMirror || !spectateTargetId || !effectiveMyPlayerId || room?.status !== 'playing') return
    const targetId = spectateTargetId
    const reqTs = Date.now()
    bridgeRef.current?.requestPovSnapshot({
      targetPlayerId: targetId,
      requesterId: effectiveMyPlayerId,
      ts: reqTs,
    })
    void apiFetch(withSpectateQuery(`/api/impacto-play/geoguess/rooms/${room.id}`), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        if (j?.room) applyRoomSnapshot(j.room)
      })
      .catch(() => {})
    const retryTimer = setTimeout(() => {
      bridgeRef.current?.requestPovSnapshot({
        targetPlayerId: targetId,
        requesterId: effectiveMyPlayerId,
        ts: Date.now(),
      })
    }, 600)
    return () => clearTimeout(retryTimer)
  }, [isLiveSpectatorMirror, spectateTargetId, effectiveMyPlayerId, room?.id, room?.status, room?.currentRound, withSpectateQuery])

  // If a Corrida Global human advances to another round while being spectated, sync room snapshot
  const spectateFrameRound =
    isLiveSpectatorMirror && spectateTargetId ? povByPlayerId[spectateTargetId]?.roundIndex : undefined
  useEffect(() => {
    if (!isLiveSpectatorMirror || !spectateTargetId || room?.mode !== 'corrida_global' || room?.status !== 'playing') return
    if (typeof spectateFrameRound !== 'number') return
    if (spectateFrameRound === (room?.currentRoundClient?.roundIndex ?? -1)) return
    let cancelled = false
    void apiFetch(withSpectateQuery(`/api/impacto-play/geoguess/rooms/${room.id}`), { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(j => {
        if (j?.room && !cancelled) applyRoomSnapshot(j.room)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isLiveSpectatorMirror, spectateTargetId, spectateFrameRound, room?.id, room?.mode, room?.status, room?.currentRoundClient?.roundIndex, withSpectateQuery])

  // Live POV broadcaster for human players while any spectator is connected
  const sendPovFrameRef = useRef<(immediate?: boolean) => void>(() => {})
  const povStateRef = useRef({
    roomId: '',
    playerId: '',
    playerName: '',
    roundIndex: 0,
    mediaToken: '' as string | null,
    isPanorama360: false,
    useSecondaryImg: false,
    mapOpen: false,
    mapSize: 'lg' as 'md' | 'lg' | 'mobile',
    selectedPin: null as { lat: number; lng: number } | null,
    secondPin: null as { lat: number; lng: number } | null,
    lockedGuess: false,
    submitting: false,
    remainingSec: null as number | null,
    activePowers: {} as Record<string, any>,
  })
  povStateRef.current = {
    roomId: room?.id || '',
    playerId: effectiveMyPlayerId,
    playerName: myDisplayName,
    roundIndex: room?.currentRoundClient?.roundIndex ?? room?.currentRound ?? 0,
    mediaToken: room?.currentRoundClient?.mediaToken || null,
    isPanorama360: Boolean(
      room?.currentRoundClient?.isPanorama360 &&
        !room?.currentRoundClient?.isHistoricalMode &&
        !room?.currentRoundClient?.isMysteryZoom
    ),
    useSecondaryImg,
    mapOpen: Boolean(mobileMapOpen || mapHovered || mapPinned || mapPeekActive),
    mapSize: isDesktopViewport ? mapSize : 'mobile',
    selectedPin,
    secondPin,
    lockedGuess: Boolean(waitingForOthers),
    submitting,
    remainingSec:
      room?.mode === 'corrida_global'
        ? raceRemainingSec ?? Number(room?.raceTotalTimeSec || 180)
        : remainingSec,
    activePowers,
  }

  const sendPovFrame = useCallback((immediate = false) => {
    if (isSpectatingOrLockedRef.current) return
    const hasLiveWatcher =
      connectedSpectatorsCountRef.current > 0 ||
      Date.now() - lastPovRequestAtRef.current < 20_000 ||
      lockedHumansCountRef.current > 0
    if (!hasLiveWatcher) return
    const flush = () => {
      const s = povStateRef.current
      if (!s.roomId || !s.playerId) return
      povLastSendAtRef.current = performance.now()
      const pano = localPanoPovRef.current
      const photo = localPhotoPovRef.current
      const cam = localMapCamRef.current
      bridgeRef.current?.broadcastPovFrame({
        playerId: s.playerId,
        playerName: s.playerName,
        roundIndex: s.roundIndex,
        ts: Date.now(),
        mediaToken: s.mediaToken,
        isPanorama360: s.isPanorama360,
        yaw: pano?.yaw,
        pitch: pano?.pitch,
        fov: pano?.fov,
        headingDeg: pano?.headingDeg,
        activeNodeId: pano?.activeNodeId || null,
        distanceWalkedM: pano?.distanceWalkedM ?? 0,
        photoZoom: photo?.photoZoom,
        photoPanX: photo?.photoPanX,
        photoPanY: photo?.photoPanY,
        useSecondaryImg: s.useSecondaryImg,
        mapOpen: s.mapOpen,
        mapSize: s.mapSize,
        mapCenter: cam?.center || null,
        mapZoom: cam?.zoom ?? null,
        selectedPin: s.selectedPin,
        secondPin: s.secondPin,
        lockedGuess: s.lockedGuess,
        submitting: s.submitting,
        remainingSec: s.remainingSec,
        activePowers: s.activePowers,
      })
    }
    if (immediate) {
      if (povSendTimerRef.current) {
        clearTimeout(povSendTimerRef.current)
        povSendTimerRef.current = null
      }
      flush()
      return
    }
    const elapsed = performance.now() - povLastSendAtRef.current
    if (elapsed >= 100) {
      if (povSendTimerRef.current) {
        clearTimeout(povSendTimerRef.current)
        povSendTimerRef.current = null
      }
      flush()
    } else if (!povSendTimerRef.current) {
      povSendTimerRef.current = setTimeout(() => {
        povSendTimerRef.current = null
        flush()
      }, 100 - elapsed)
    }
  }, [])
  sendPovFrameRef.current = sendPovFrame

  useEffect(() => {
    return () => {
      if (povSendTimerRef.current) {
        clearTimeout(povSendTimerRef.current)
        povSendTimerRef.current = null
      }
    }
  }, [])

  // Immediate POV broadcast on key UI / gameplay changes & snapshot requests
  const hasAnyLiveWatcherNow =
    connectedSpectators.length > 0 ||
    Number(room?.lockedHumansCount ?? 0) > 0 ||
    povRequestNonce > 0
  useEffect(() => {
    if (isEffectiveSpectator || isPostGuessSpectating || room?.status !== 'playing' || reveal || raceReveal) return
    if (!hasAnyLiveWatcherNow) return
    sendPovFrame(true)
  }, [
    isEffectiveSpectator,
    isPostGuessSpectating,
    room?.status,
    room?.currentRound,
    reveal,
    raceReveal,
    hasAnyLiveWatcherNow,
    povRequestNonce,
    selectedPin,
    secondPin,
    mobileMapOpen,
    mapHovered,
    mapPinned,
    mapPeekActive,
    mapSize,
    useSecondaryImg,
    activePowers,
    submitting,
    waitingForOthers,
    sendPovFrame,
  ])

  // Periodic heartbeat frame while spectators or locked teammates watch so AO VIVO stays fresh
  useEffect(() => {
    if (isEffectiveSpectator || isPostGuessSpectating || room?.status !== 'playing' || reveal || raceReveal) return
    if (!hasAnyLiveWatcherNow) return
    const hb = setInterval(() => sendPovFrame(true), 2500)
    return () => clearInterval(hb)
  }, [isEffectiveSpectator, isPostGuessSpectating, room?.status, reveal, raceReveal, hasAnyLiveWatcherNow, sendPovFrame])

  const handleLocalPanoPovEmit = useCallback(
    (pov: {
      yaw: number
      pitch: number
      fov: number
      headingDeg: number
      activeNodeId: string
      distanceWalkedM: number
    }) => {
      localPanoPovRef.current = pov
      sendPovFrameRef.current(false)
    },
    []
  )

  const handleLocalPhotoPovEmit = useCallback(
    (pov: { photoZoom: number; photoPanX: number; photoPanY: number }) => {
      localPhotoPovRef.current = pov
      sendPovFrameRef.current(false)
    },
    []
  )

  const handleLocalMapCamChange = useCallback(
    (cam: { center: [number, number]; zoom: number }) => {
      localMapCamRef.current = cam
      sendPovFrameRef.current(false)
    },
    []
  )

  // Auto-poll waiting lobby so players/bots always stay synced
  useEffect(() => {
    if (!room?.id || room.status !== 'waiting') return
    let cancelled = false
    let inFlight = false
    let localAc: AbortController | null = null
    const timer = setInterval(async () => {
      if (cancelled || inFlight || explicitlyLeftRef.current || leavingRoomRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      inFlight = true
      localAc = new AbortController()
      try {
        const r = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), { cache: 'no-store', signal: localAc.signal })
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        if (!j.room || cancelled) return
        if (j.room.status === 'finished') {
          explicitlyLeftRef.current = true
          toast.info('Esta sala foi encerrada pelo organizador.')
          notifyPlayHudRefresh()
          router.push(withPlayContextRef.current('/impacto-play/geo'))
          return
        }
        if (j.actor) applyActorSummary(j.actor)
        applyRoomSnapshot(j.room)
        if (j.room.status === 'playing') {
          if (j.room.currentRoundClient?.mediaToken) {
            preloadMediaToken(j.room.currentRoundClient.mediaToken, {
              isPanorama360: Boolean(j.room.currentRoundClient.isPanorama360),
              isHistoricalMode: Boolean(j.room.currentRoundClient.isHistoricalMode),
              hasHistoricalImage: Boolean(j.room.currentRoundClient.hasHistoricalImage),
              isMysteryZoom: Boolean(j.room.currentRoundClient.isMysteryZoom),
              tileGrid: j.room.currentRoundClient.tileGrid || null,
              hasTileGrid: Boolean(j.room.currentRoundClient.tileGrid),
            })
          }
          if (j.room.mode === 'corrida_global') {
            const started = Boolean(j.room.raceClockStarted)
            const totalMs = Number(j.room.raceTotalTimeSec || j.room.roundDurationSec || 180) * 1000
            const remMs = started && typeof j.room.raceRemainingMs === 'number'
              ? j.room.raceRemainingMs
              : totalMs
            setRaceClockStarted(started)
            setRaceRemainingSec(Math.ceil(remMs / 1000))
            if (started) {
              raceAnchorRef.current = {
                roomId: j.room.id,
                startPerfMs: performance.now(),
                initialRemainingMs: remMs,
              }
            } else {
              raceAnchorRef.current = null
              frozenRaceRemainingMsRef.current = remMs
            }
          }
          setMapReadyTimedOutRoundKey('')
          setStageReadyTimedOutKey('')
          setTakeoffSafetyDoneKey('')
          triggerTakeoff(
            j.room.id,
            1,
            j.room.roundCount,
            j.room.currentRoundClient?.eventId || null,
            false,
            j.room.mode === 'corrida_global'
          )
        }
      } catch {
      } finally {
        inFlight = false
      }
    }, 2500)
    return () => {
      cancelled = true
      clearInterval(timer)
      localAc?.abort()
    }
  }, [room?.id, room?.status, triggerTakeoff, router])

  // Auto-poll while waiting for other humans to lock their guess
  useEffect(() => {
    if (!room?.id || !waitingForOthers) return
    let cancelled = false
    let inFlight = false
    let localAc: AbortController | null = null
    const timer = setInterval(async () => {
      if (cancelled || inFlight || explicitlyLeftRef.current || leavingRoomRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      inFlight = true
      localAc = new AbortController()
      try {
        const r = await apiFetch(withSpectateQuery(`/api/impacto-play/geoguess/rooms/${room.id}`), { cache: 'no-store', signal: localAc.signal })
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        if (!j.room || cancelled) return
        if (j.room.status === 'finished' && (j.room.closedBeforeStart || j.room.closedReason === 'host_closed')) {
          explicitlyLeftRef.current = true
          toast.info('Esta sala foi encerrada pelo organizador.')
          notifyPlayHudRefresh()
          router.push(withPlayContextRef.current('/impacto-play/geo'))
          return
        }
        if (j.actor) applyActorSummary(j.actor)
        applyRoomSnapshot(j.room)
        if (!j.room.waitingForOthers && (j.room.status === 'revealing' || j.room.status === 'finished')) {
          setWaitingForOthers(false)
          if (j.room.currentReveal) {
            setReveal(j.room.currentReveal)
            geoSfx.routeSweep()
          }
          if (j.room.status === 'finished') setIsMatchFinished(true)
        }
      } catch {
      } finally {
        inFlight = false
      }
    }, 2000)
    return () => {
      cancelled = true
      clearInterval(timer)
      localAc?.abort()
    }
  }, [room?.id, waitingForOthers, router])

  // Safety timeout trigger while waiting for other humans so frozen tabs never stall a round
  useEffect(() => {
    if (!room?.id || !waitingForOthers || room.mode === 'corrida_global') return
    let cancelled = false
    const delayMs = Math.max(12_000, (Math.max(0, remainingSec) + 15) * 1000)
    const timer = setTimeout(() => {
      void apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve_round_timeout' }),
      })
        .then(r => (r.ok ? r.json() : null))
        .then(j => {
          if (!j?.room || cancelled) return
          applyRoomSnapshot(j.room)
          if (!j.room.waitingForOthers && (j.room.status === 'revealing' || j.room.status === 'finished')) {
            setWaitingForOthers(false)
            if (j.room.currentReveal) {
              setReveal(j.room.currentReveal)
              geoSfx.routeSweep()
            }
            if (j.room.status === 'finished') setIsMatchFinished(true)
          }
        })
        .catch(() => {})
    }, delayMs)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [room?.id, room?.mode, waitingForOthers, remainingSec])

  // Dedicated 2s waiting poll for Corrida Global finishers & Sobrevivência eliminated/departed players
  useEffect(() => {
    if (!room?.id || !isWaitingForFinalResults || room.status === 'finished') return
    const targetRoomId = room.id
    let cancelled = false
    let inFlight = false
    let localAc: AbortController | null = null
    const poll = async () => {
      if (cancelled || inFlight || explicitlyLeftRef.current || leavingRoomRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      inFlight = true
      localAc = new AbortController()
      try {
        const r = await apiFetch(
          withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`),
          { cache: 'no-store', signal: localAc.signal }
        )
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        if (!j?.room || cancelled) return
        if (j.actor) applyActorSummary(j.actor)
        setRoom((prev: any) => ({
          ...(prev || {}),
          ...j.room,
          finishedSummary: j.room.finishedSummary ?? prev?.finishedSummary,
        }))
        if (j.room.status === 'finished') {
          setFinalizingResults(true)
          setReveal(null)
          setRaceReveal(null)
          setIsMatchFinished(true)
          if (claimedSummaryRoomRef.current !== targetRoomId) {
            claimedSummaryRoomRef.current = targetRoomId
            raceSummaryClaimedRef.current = true
            const claimRes = await apiFetch(
              withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`),
              {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'claim_summary' }),
              }
            )
            if (claimRes.ok && !cancelled) {
              const cj = await claimRes.json()
              if (cj.room) applyRoomSnapshot(cj.room)
              if (cj.matchSummary) {
                setMatchSummary(cj.matchSummary)
                triggerMatchFinishCelebrations(cj.matchSummary)
                markMatchSeenInLobby(targetRoomId)
                notifyPlayHudRefresh()
                setShowPodium(true)
              } else if (j.room.finishedSummary) {
                setMatchSummary(j.room.finishedSummary)
                markMatchSeenInLobby(targetRoomId)
                setShowPodium(true)
              }
            }
          }
          if (!cancelled) setFinalizingResults(false)
        }
      } catch {
      } finally {
        inFlight = false
      }
    }
    const timer = setInterval(() => void poll(), 2000)
    return () => {
      cancelled = true
      clearInterval(timer)
      localAc?.abort()
    }
  }, [room?.id, room?.status, isWaitingForFinalResults, applyActorSummary, triggerMatchFinishCelebrations, markMatchSeenInLobby])

  // Auto-poll for spectators or eliminated survival players during active round
  useEffect(() => {
    if (!room?.id || !isEffectiveSpectator || isWaitingForFinalResults || room.status !== 'playing' || room.mode === 'corrida_global') return
    let cancelled = false
    let inFlight = false
    let localAc: AbortController | null = null
    const timer = setInterval(async () => {
      if (cancelled || inFlight || explicitlyLeftRef.current || leavingRoomRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      inFlight = true
      localAc = new AbortController()
      try {
        const r = await apiFetch(withSpectateQuery(`/api/impacto-play/geoguess/rooms/${room.id}`), { cache: 'no-store', signal: localAc.signal })
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        if (!j.room || cancelled) return
        if (j.actor) applyActorSummary(j.actor)
        applyRoomSnapshot(j.room)
        if (j.room.status === 'revealing' && j.room.currentReveal) {
          setReveal(j.room.currentReveal)
          geoSfx.routeSweep()
        } else if (j.room.status === 'finished') {
          setIsMatchFinished(true)
          if (j.room.currentReveal) setReveal(j.room.currentReveal)
        }
      } catch {
      } finally {
        inFlight = false
      }
    }, 2500)
    return () => {
      cancelled = true
      clearInterval(timer)
      localAc?.abort()
    }
  }, [room?.id, isEffectiveSpectator, isWaitingForFinalResults, room?.status, room?.mode, withSpectateQuery])

  // Auto-poll all multiplayer players during revealing phase so readiness counters and round advance stay in sync
  useEffect(() => {
    if (!room?.id || room.isSolo || room.mode === 'corrida_global' || !reveal || room.status !== 'revealing') return
    let cancelled = false
    let inFlight = false
    let localAc: AbortController | null = null
    const timer = setInterval(async () => {
      if (cancelled || inFlight || explicitlyLeftRef.current || leavingRoomRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      inFlight = true
      localAc = new AbortController()
      try {
        const r = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), { cache: 'no-store', signal: localAc.signal })
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        if (!j.room || cancelled) return
        if (j.actor) applyActorSummary(j.actor)
        if (j.room.status === 'playing' && j.room.currentRound !== reveal.roundIndex) {
          applyRoomSnapshot(j.room)
          setReveal(null)
          if (isEliminatedInSurvival || hasLeftMatch || j.room.myEliminatedRound !== null || j.room.myHasLeft) {
            setSurvivalWaitingView(true)
            return
          }
          setSelectedPin(null)
          setSecondPin(null)
          setActiveMoments([])
          setReviewPhotoOpen(false)
          setActivePowers({})
          setExtraSeconds(0)
          setPowerFx(null)
          setEventSplashOpen(false)
          setPerfect5kFx(null)
          setMapPowerPulse(null)
          setUseSecondaryImg(false)
          setRemainingSec(Number(j.room.roundDurationSec || 60))
          setElapsedRatio(0)
          setMapReadyTimedOutRoundKey('')
          setStageReadyTimedOutKey('')
          setTakeoffSafetyDoneKey('')
          triggerTakeoff(j.room.id, j.room.currentRound + 1, j.room.roundCount, j.room.currentRoundClient?.eventId || null, true)
        } else if (j.room.status === 'revealing') {
          applyRoomSnapshot(j.room)
        } else if (j.room.status === 'finished') {
          applyRoomSnapshot(j.room)
          setIsMatchFinished(true)
        }
      } catch {
      } finally {
        inFlight = false
      }
    }, 2500)
    return () => {
      cancelled = true
      clearInterval(timer)
      localAc?.abort()
    }
  }, [room?.id, room?.isSolo, room?.mode, room?.status, reveal, isEliminatedInSurvival, hasLeftMatch, triggerTakeoff, applyActorSummary, recordRoundSyncRelease])

  // Auto-claim summary & rewards for non-host players when match finishes
  useEffect(() => {
    if (!room?.id || room.status !== 'finished') return
    if (room.closedBeforeStart || room.closedWithoutRounds) return
    if (matchSummary?.rewardsClaimed || (matchSummary?.xpAwarded !== undefined && matchSummary.xpAwarded > 0)) return
    if (claimedSummaryRoomRef.current === room.id) return
    claimedSummaryRoomRef.current = room.id
    void (async () => {
      try {
        const r = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'claim_summary' }),
        })
        if (r.ok) {
          const j = await r.json()
          if (j.matchSummary) {
            setMatchSummary(j.matchSummary)
            triggerMatchFinishCelebrations(j.matchSummary)
            notifyPlayHudRefresh()
          }
        }
      } catch {}
    })()
  }, [room?.id, room?.status, room?.closedBeforeStart, room?.closedWithoutRounds, matchSummary?.rewardsClaimed, matchSummary?.xpAwarded, triggerMatchFinishCelebrations])

  // Synchronized Match/Round Start Barrier: auto-report ready when local stage & map finish loading
  const submitRoundReady = useCallback(
    async (targetRoomId: string, roundIndex: number, expectedTotal: number, currentReadyIds: string[]) => {
      const key = `${targetRoomId}:${roundIndex}`
      if (readyInFlightKeyRef.current === key || confirmedRoundReadyKeyRef.current === key) return
      readyInFlightKeyRef.current = key
      sentRoundReadyKeyRef.current = key

      const myPid = effectiveMyPlayerIdRef.current
      const optimisticReadyIds = Array.from(
        new Set([...currentReadyIds, myPid].filter(Boolean))
      )

      // Optimistic local state + Presence + Realtime broadcast so green check renders immediately and never regresses
      setLocalReadyRoundKey(key)
      localReadyRoundKeyRef.current = key
      setRoom((prev: any) => {
        if (!prev || prev.id !== targetRoomId || prev.status !== 'playing' || !prev.roundSync) return prev
        if (prev.roundSync.roundIndex !== roundIndex) return prev
        const merged = mergeGeoRoundSync(prev.roundSync, prev.roundSync, {
          myPlayerId: myPid,
          localReadyRoundKey: key,
          roomId: targetRoomId,
          presenceReadyIds: getPresenceReadyIdsForRound(targetRoomId, roundIndex),
        })
        return merged ? { ...prev, roundSync: merged } : prev
      })
      bridgeRef.current?.updatePresence({ readyRoundKey: key })
      bridgeRef.current?.broadcastRoundSync({
        roundIndex,
        readyCount: optimisticReadyIds.length,
        totalExpected: expectedTotal,
        released: false,
        readyPlayerIds: optimisticReadyIds,
        senderId: myPid,
        serverNowMs: serverClockRef.current.nowServerMs(),
      })

      const scheduleRetry = () => {
        const attempts = (readyRetryCountRef.current[key] || 0) + 1
        readyRetryCountRef.current[key] = attempts
        if (attempts > 4) return
        const delayMs = attempts === 1 ? 450 : attempts === 2 ? 900 : 1500
        if (readyRetryTimerRef.current) clearTimeout(readyRetryTimerRef.current)
        readyRetryTimerRef.current = setTimeout(() => {
          const cur = roomRef.current
          if (
            !cur ||
            cur.id !== targetRoomId ||
            cur.status !== 'playing' ||
            !cur.roundSync ||
            cur.roundSync.roundIndex !== roundIndex ||
            cur.roundSync.released ||
            confirmedRoundReadyKeyRef.current === key
          ) {
            return
          }
          void submitRoundReady(
            targetRoomId,
            roundIndex,
            Number(cur.roundSync.totalExpected || expectedTotal),
            Array.isArray(cur.roundSync.readyPlayerIds) ? cur.roundSync.readyPlayerIds : optimisticReadyIds
          )
        }, delayMs)
      }

      const reqStartMs = Date.now()
      try {
        const res = await apiFetch(
          withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`),
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'player_round_ready',
              roundIndex,
            }),
          }
        )
        const reqEndMs = Date.now()
        if (!res.ok) {
          sentRoundReadyKeyRef.current = ''
          scheduleRetry()
          return
        }
        const json = await res.json()
        const serverNow =
          typeof json.serverNowMs === 'number'
            ? json.serverNowMs
            : typeof json.room?.serverNowMs === 'number'
              ? json.room.serverNowMs
              : undefined
        if (typeof serverNow === 'number') {
          serverClockRef.current.recordSample(serverNow, reqStartMs, reqEndMs)
        }
        if (json.room) {
          const rs = json.room.roundSync
          applyRoomSnapshot(json.room, { reqStartMs, reqEndMs })
          if (json.barrierReleased || rs?.released || rs?.myReady) {
            confirmedRoundReadyKeyRef.current = key
          } else {
            scheduleRetry()
          }
          if (rs) {
            bridgeRef.current?.broadcastRoundSync({
              roundIndex: rs.roundIndex,
              readyCount: Number(rs.readyCount || 0),
              totalExpected: Number(rs.totalExpected || 0),
              released: Boolean(rs.released),
              readyPlayerIds: Array.isArray(rs.readyPlayerIds) ? rs.readyPlayerIds : optimisticReadyIds,
              countdownStartAt: rs.countdownStartAt || null,
              goAt: rs.goAt || null,
              barrierOpenedAt: rs.barrierOpenedAt || null,
              timeoutMs: rs.timeoutMs,
              senderId: myPid,
              stateRev: Number(json.stateRev ?? rs.stateRev ?? 0),
              serverNowMs: typeof rs.serverNowMs === 'number' ? rs.serverNowMs : serverNow ?? Date.now(),
            })
          }
        }
      } catch {
        sentRoundReadyKeyRef.current = ''
        scheduleRetry()
      } finally {
        if (readyInFlightKeyRef.current === key) {
          readyInFlightKeyRef.current = ''
        }
      }
    },
    [applyRoomSnapshot, getPresenceReadyIdsForRound]
  )

  useEffect(() => {
    if (
      !room?.id ||
      !effectiveMyPlayerId ||
      room.status !== 'playing' ||
      !activeRoundSync ||
      activeRoundSync.released ||
      !isTakeoffFullyLoaded ||
      advancingNextRound ||
      isEffectiveSpectator ||
      isEliminatedInSurvival ||
      hasLeftMatch
    ) {
      return
    }
    const key = `${room.id}:${activeRoundSync.roundIndex}`
    if (confirmedRoundReadyKeyRef.current === key || readyInFlightKeyRef.current === key) return
    if (sentRoundReadyKeyRef.current === key && activeRoundSync.myReady) return
    void submitRoundReady(
      room.id,
      activeRoundSync.roundIndex,
      Number(activeRoundSync.totalExpected || 0),
      Array.isArray(activeRoundSync.readyPlayerIds) ? activeRoundSync.readyPlayerIds : []
    )
  }, [
    room?.id,
    room?.status,
    effectiveMyPlayerId,
    activeRoundSync,
    isTakeoffFullyLoaded,
    advancingNextRound,
    isEffectiveSpectator,
    isEliminatedInSurvival,
    hasLeftMatch,
    submitRoundReady,
  ])

  // Adaptive lightweight fallback poll (?syncOnly=1) while waiting at the synchronized round-start barrier
  useEffect(() => {
    if (!room?.id || !isWaitingForRoundSync || room.status !== 'playing') return
    const targetRoomId = room.id
    const pollIntervalMs = realtimeStatus === 'connected' ? 1600 : 750
    let cancelled = false

    const pollSync = async () => {
      if (cancelled || syncPollInFlightRef.current || explicitlyLeftRef.current || leavingRoomRef.current) return
      syncPollInFlightRef.current = true
      const reqStartMs = Date.now()
      try {
        const controller = new AbortController()
        pollAbortRef.current = controller
        const r = await apiFetch(
          withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}?syncOnly=1`),
          { cache: 'no-store', signal: controller.signal }
        )
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        const reqEndMs = Date.now()
        if (!j || cancelled) return
        if (typeof j.serverNowMs === 'number') {
          serverClockRef.current.recordSample(j.serverNowMs, reqStartMs, reqEndMs)
        }
        const curRoom = roomRef.current
        const needFullRoomFetch =
          !curRoom ||
          j.status !== 'playing' ||
          (curRoom.mode !== 'corrida_global' && j.currentRound !== curRoom.currentRound) ||
          (curRoom.mode === 'corrida_global' && j.roundSync?.released && !curRoom.raceClockStarted)

        if (j.roundSync) {
          recordRoundSyncReleaseRef.current(targetRoomId, j.roundSync)
          setRoom((prev: any) => {
            if (!prev || prev.id !== targetRoomId || prev.status !== 'playing') return prev
            const merged = mergeGeoRoundSync(prev.roundSync, j.roundSync, {
              myPlayerId: effectiveMyPlayerIdRef.current,
              localReadyRoundKey: localReadyRoundKeyRef.current,
              roomId: targetRoomId,
              presenceReadyIds: getPresenceReadyIdsForRound(targetRoomId, j.roundSync.roundIndex),
            })
            return {
              ...prev,
              roundSync: merged,
              ...(typeof j.stateRev === 'number'
                ? { stateRev: Math.max(Number(prev.stateRev || 0), j.stateRev) }
                : {}),
              ...(j.roundStartedAt ? { roundStartedAt: j.roundStartedAt } : {}),
            }
          })

          // If server still doesn't have us marked ready after we finished loading, re-send immediately
          const syncKey = `${targetRoomId}:${j.roundSync.roundIndex}`
          if (
            !j.roundSync.released &&
            !j.roundSync.myReady &&
            isTakeoffFullyLoadedRef.current &&
            readyInFlightKeyRef.current !== syncKey &&
            confirmedRoundReadyKeyRef.current !== syncKey
          ) {
            sentRoundReadyKeyRef.current = ''
            void submitRoundReady(
              targetRoomId,
              j.roundSync.roundIndex,
              Number(j.roundSync.totalExpected || 0),
              Array.isArray(j.roundSync.readyPlayerIds) ? j.roundSync.readyPlayerIds : []
            )
          }
          if (j.roundSync.myReady || j.roundSync.released) {
            confirmedRoundReadyKeyRef.current = syncKey
          }
        }

        if (needFullRoomFetch && !cancelled) {
          const fullStart = Date.now()
          const fullRes = await apiFetch(
            withSpectateQueryRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`),
            { cache: 'no-store' }
          )
          if (fullRes.ok && !cancelled) {
            const fj = await fullRes.json()
            if (fj?.actor) applyActorSummaryRef.current(fj.actor)
            if (fj?.room) applyRoomSnapshotRef.current(fj.room, { reqStartMs: fullStart, reqEndMs: Date.now() })
          }
        }
      } catch {} finally {
        syncPollInFlightRef.current = false
      }
    }

    const timer = setInterval(() => void pollSync(), pollIntervalMs)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [room?.id, room?.status, isWaitingForRoundSync, realtimeStatus, submitRoundReady])

  // Global Race: Personal pausable clock (freezes immediately on guess submit & while next media loads) + buzzer-beater finish at 00:00
  useEffect(() => {
    if (!room?.id || room.mode !== 'corrida_global' || room.status !== 'playing') return
    if (isWaitingForRoundSync || showTakeoff || !room.raceClockStarted) return
    if (room.myRaceFinished || hasLeftMatch) return

    if (isRaceClockPausedForUi) {
      freezeRaceClock()
      if (frozenRaceRemainingMsRef.current === null && typeof room.raceRemainingMs === 'number') {
        frozenRaceRemainingMsRef.current = room.raceRemainingMs
        setRaceRemainingSec(Math.ceil(room.raceRemainingMs / 1000))
      }
      // If paused due to loading (not submitGuess, which pauses server-side in the same request), sync pause lightly
      if (!submitting && !racePauseSyncedRef.current && raceClockStarted) {
        racePauseSyncedRef.current = true
        void apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'race_clock_pause', light: true }),
        }).catch(() => {})
      }
      return
    }

    if (!raceAnchorRef.current || raceAnchorRef.current.roomId !== room.id) {
      const remMs =
        frozenRaceRemainingMsRef.current !== null
          ? frozenRaceRemainingMsRef.current
          : typeof room.raceRemainingMs === 'number'
            ? room.raceRemainingMs
            : Number(room.raceTotalTimeSec || room.roundDurationSec || 180) * 1000
      raceAnchorRef.current = {
        roomId: room.id,
        startPerfMs: performance.now(),
        initialRemainingMs: remMs,
      }
      frozenRaceRemainingMsRef.current = null
    }
    setRaceClockStarted(true)

    if (racePauseSyncedRef.current || room.racePaused) {
      racePauseSyncedRef.current = false
      void apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'race_clock_resume', light: true }),
      })
        .then(r => (r.ok ? r.json() : null))
        .then(j => {
          if (typeof j?.raceRemainingMs === 'number' && !isRaceClockPausedForUiRef.current) {
            const anchor = raceAnchorRef.current
            if (anchor && anchor.roomId === room.id) {
              const localRem = Math.max(0, anchor.initialRemainingMs - (performance.now() - anchor.startPerfMs))
              if (Math.abs(localRem - j.raceRemainingMs) > 1500) {
                raceAnchorRef.current = {
                  roomId: room.id,
                  startPerfMs: performance.now(),
                  initialRemainingMs: j.raceRemainingMs,
                }
              }
            }
          }
        })
        .catch(() => {})
    }

    const finalizeSharedRace = async () => {
      try {
        // Buzzer-beater: submit currently placed pin right at 00:00 if any
        const buzzerPin = selectedPinRef.current
        if (buzzerPin && !submittingRef.current && !roomRef.current?.myRaceFinished) {
          try {
            await apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/guess'), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                roomId: room.id,
                roundIndex: roomRef.current?.currentRound ?? room.currentRound,
                lat: buzzerPin.lat,
                lng: buzzerPin.lng,
                timedOut: true,
                buzzerBeater: true,
              }),
            })
          } catch {}
        }

        const attemptFinish = async (retries = 0): Promise<void> => {
          const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'finish_race' }),
          })
          if (!res.ok) {
            raceFinishedCalledRef.current = false
            return
          }
          const json = await res.json()
          if (json.room) setRoom(json.room)
          setRaceReveal(null)
          if (json.isMatchFinished) {
            setFinalizingResults(false)
            raceSummaryClaimedRef.current = true
            setIsMatchFinished(true)
            if (json.matchSummary) {
              setMatchSummary(json.matchSummary)
              triggerMatchFinishCelebrations(json.matchSummary)
              notifyPlayHudRefresh()
              setShowPodium(true)
            }
            bridgeRef.current?.broadcastRaceFinished()
          } else if (json.waitingForRaceFinishers && retries < 4) {
            setFinalizingResults(true)
            bridgeRef.current?.broadcastRoomUpdated()
            if (raceFinishRetryTimerRef.current) clearTimeout(raceFinishRetryTimerRef.current)
            raceFinishRetryTimerRef.current = setTimeout(() => {
              void attemptFinish(retries + 1)
            }, 1200)
          } else {
            raceFinishedCalledRef.current = false
          }
        }

        await attemptFinish(0)
      } catch {
        raceFinishedCalledRef.current = false
      }
    }

    const tick = setInterval(() => {
      const anchor = raceAnchorRef.current
      if (!anchor || anchor.roomId !== room.id) return
      const elapsedMs = Math.max(0, performance.now() - anchor.startPerfMs)
      const remSec = Math.max(0, Math.ceil((anchor.initialRemainingMs - elapsedMs) / 1000))
      setRaceRemainingSec(remSec)
      if (remSec <= 15 && remSec > 0) setGeoMusicMode('urgent')
      else setGeoMusicMode('explore')

      if (remSec <= 0 && !raceFinishedCalledRef.current && !hasLeftMatch) {
        raceFinishedCalledRef.current = true
        void finalizeSharedRace()
      }
    }, 250)
    return () => clearInterval(tick)
  }, [room?.id, room?.mode, room?.status, room?.raceRemainingMs, room?.raceTotalTimeSec, room?.roundDurationSec, room?.raceClockStarted, room?.racePaused, room?.myRaceFinished, isWaitingForRoundSync, showTakeoff, isRaceClockPausedForUi, submitting, raceClockStarted, hasLeftMatch, freezeRaceClock, triggerMatchFinishCelebrations])

  // Global Race: lightweight live scoreboard & clock sync polling (every 4s — skipped while dedicated 2s waiter is active)
  useEffect(() => {
    if (!room?.id || room.mode !== 'corrida_global' || room.status !== 'playing' || isWaitingForFinalResults) return
    let cancelled = false
    let inFlight = false
    let localAc: AbortController | null = null
    const timer = setInterval(async () => {
      if (cancelled || inFlight || explicitlyLeftRef.current || leavingRoomRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      inFlight = true
      localAc = new AbortController()
      try {
        const r = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), { cache: 'no-store', signal: localAc.signal })
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        if (!j.room) return
        if (typeof j.room.raceRemainingMs === 'number' && j.room.status === 'playing') {
          if (isRaceClockPausedForUiRef.current || j.room.racePaused) {
            if (
              frozenRaceRemainingMsRef.current === null ||
              Math.abs(frozenRaceRemainingMsRef.current - j.room.raceRemainingMs) > 2000
            ) {
              frozenRaceRemainingMsRef.current = j.room.raceRemainingMs
              setRaceRemainingSec(Math.ceil(j.room.raceRemainingMs / 1000))
            }
          } else {
            const anchor = raceAnchorRef.current
            if (!anchor || anchor.roomId !== room.id) {
              raceAnchorRef.current = {
                roomId: room.id,
                startPerfMs: performance.now(),
                initialRemainingMs: j.room.raceRemainingMs,
              }
            } else {
              const localRem = Math.max(0, anchor.initialRemainingMs - (performance.now() - anchor.startPerfMs))
              if (Math.abs(localRem - j.room.raceRemainingMs) > 1500) {
                raceAnchorRef.current = {
                  roomId: room.id,
                  startPerfMs: performance.now(),
                  initialRemainingMs: j.room.raceRemainingMs,
                }
              }
            }
          }
        }
        setRoom((prev: any) =>
          prev
            ? {
                ...prev,
                liveRaceBoard: j.room.liveRaceBoard,
                raceScoreHidden: j.room.raceScoreHidden ?? prev.raceScoreHidden,
                raceRemainingMs: j.room.raceRemainingMs ?? prev.raceRemainingMs,
                nextRoundMediaToken: j.room.nextRoundMediaToken ?? prev.nextRoundMediaToken,
                nextRoundIsPanorama360: j.room.nextRoundIsPanorama360 ?? prev.nextRoundIsPanorama360,
                nextRoundHasHdImage: j.room.nextRoundHasHdImage ?? prev.nextRoundHasHdImage,
                nextRoundTileGrid: j.room.nextRoundTileGrid ?? prev.nextRoundTileGrid,
                humanCount: j.room.humanCount,
                myRaceFinished: j.room.myRaceFinished ?? prev.myRaceFinished,
                waitingForRaceFinishers:
                  j.room.waitingForRaceFinishers ?? prev.waitingForRaceFinishers,
                raceFinishedHumansCount:
                  j.room.raceFinishedHumansCount ?? prev.raceFinishedHumansCount,
                raceTotalHumansCount:
                  j.room.raceTotalHumansCount ?? prev.raceTotalHumansCount,
                raceActiveHumansCount:
                  j.room.raceActiveHumansCount ?? prev.raceActiveHumansCount,
                finishedSummary: j.room.finishedSummary ?? prev.finishedSummary,
                status: j.room.status,
              }
            : j.room
        )
        if (j.room.status === 'finished' && !raceSummaryClaimedRef.current) {
          raceSummaryClaimedRef.current = true
          raceFinishedCalledRef.current = true
          claimedSummaryRoomRef.current = room.id
          setFinalizingResults(true)
          setRaceReveal(null)
          setIsMatchFinished(true)
          const claimRes = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'claim_summary' }),
          })
          if (claimRes.ok) {
            const cj = await claimRes.json()
            if (cj.room) setRoom(cj.room)
            if (cj.matchSummary) {
              setMatchSummary(cj.matchSummary)
              triggerMatchFinishCelebrations(cj.matchSummary)
              markMatchSeenInLobby(room.id)
              notifyPlayHudRefresh()
              setShowPodium(true)
            }
          }
          if (!cancelled) setFinalizingResults(false)
        }
      } catch {
      } finally {
        inFlight = false
      }
    }, 4000)
    return () => {
      cancelled = true
      clearInterval(timer)
      localAc?.abort()
    }
  }, [room?.id, room?.mode, room?.status, isWaitingForFinalResults, triggerMatchFinishCelebrations, markMatchSeenInLobby])

  // Start & run countdown timer only when takeoff is done and stage + map are playable
  useEffect(() => {
    if (!currentRoundKey) {
      setGeoMusicMode(reveal ? 'reveal' : 'explore')
      return
    }

    const baseDur = Number(room?.roundDurationSec || 60) + extraSeconds
    const storageKey = `impacto_geo_elapsed_${currentRoundKey}`
    const evId = room?.currentRoundClient?.eventId
    const isSmoothVisualEvent =
      evId === 'nevoa_misteriosa' ||
      evId === 'mundo_sem_cores'
    const isTimedClueEvent =
      evId === 'sinal_intermitente' || evId === 'chefao_geografico'
    const needsElapsedRatio = Boolean(
      room?.currentRoundClient?.isMysteryZoom ||
        evId === 'imagem_fragmentada' ||
        isSmoothVisualEvent ||
        isTimedClueEvent
    )
    const isFragmentedEvent = evId === 'imagem_fragmentada'

    const readPriorElapsed = () => {
      try {
        const raw = sessionStorage.getItem(storageKey)
        const val = raw ? Number(raw) : 0
        if (Number.isFinite(val) && val > 0 && val < baseDur) return val
      } catch {}
      return 0
    }

    if (!isRoundClockActive || submitting) {
      if (roundClockRef.current?.roundKey !== currentRoundKey) {
        const priorElapsed = readPriorElapsed()
        roundClockRef.current = {
          roundKey: currentRoundKey,
          startPerfMs: null,
          priorElapsedSec: priorElapsed,
        }
        setRemainingSec(Math.max(1, Math.ceil(baseDur - priorElapsed)))
        setRoundElapsedSec(Math.floor(priorElapsed))
        if (needsElapsedRatio) {
          setElapsedRatio(Math.min(1, priorElapsed / Math.max(1, baseDur)))
        }
        setActiveSignalToast(null)
        signalCountByRoundRef.current = { roundKey: currentRoundKey, count: 0 }
      } else if (roundClockRef.current.startPerfMs !== null) {
        roundClockRef.current.priorElapsedSec += Math.max(
          0,
          (performance.now() - roundClockRef.current.startPerfMs) / 1000
        )
        roundClockRef.current.startPerfMs = null
      }
      setGeoMusicMode('explore')
      return
    }

    if (roundClockRef.current?.roundKey !== currentRoundKey) {
      const priorElapsed = readPriorElapsed()
      roundClockRef.current = {
        roundKey: currentRoundKey,
        startPerfMs: performance.now(),
        priorElapsedSec: priorElapsed,
      }
      setClockActiveRoundKey(currentRoundKey)
    } else if (roundClockRef.current.startPerfMs === null) {
      roundClockRef.current.startPerfMs = performance.now()
      setClockActiveRoundKey(currentRoundKey)
    }

    let lastSavedSec = -1
    const syncClock = () => {
      const anchor = roundClockRef.current
      if (!anchor || anchor.roundKey !== currentRoundKey || anchor.startPerfMs === null) return baseDur
      const elapsed = anchor.priorElapsedSec + Math.max(0, (performance.now() - anchor.startPerfMs) / 1000)
      const rem = Math.max(0, Math.ceil(baseDur - elapsed))
      setRemainingSec(rem)
      const wholeElapsed = Math.floor(elapsed)
      setRoundElapsedSec(prev => (prev === wholeElapsed ? prev : wholeElapsed))
      if (needsElapsedRatio) {
        const rawRatio = Math.min(1, elapsed / Math.max(1, baseDur))
        const quantized = isFragmentedEvent
          ? Math.floor(4 + rawRatio * 8.5) / 12
          : isSmoothVisualEvent
            ? Math.round(rawRatio * 100) / 100
            : Math.round(rawRatio * 50) / 50
        setElapsedRatio(prev => (prev === quantized ? prev : quantized))
      }
      if (rem !== lastSavedSec && !isEffectiveSpectator) {
        lastSavedSec = rem
        try {
          sessionStorage.setItem(storageKey, elapsed.toFixed(1))
        } catch {}
      }
      return rem
    }

    if (submitting) return
    syncClock()
    let lastTickSec = -1
    const timer = setInterval(() => {
      const rem = syncClock()
      if (rem <= 10 && rem > 0) {
        setGeoMusicMode('urgent')
        if (rem !== lastTickSec) {
          lastTickSec = rem
          geoSfx.countdown(rem <= 5)
        }
      } else {
        setGeoMusicMode('explore')
      }
    }, 200)
    return () => clearInterval(timer)
  }, [currentRoundKey, isRoundClockActive, isEffectiveSpectator, room?.roundDurationSec, room?.currentRoundClient?.isMysteryZoom, room?.currentRoundClient?.eventId, extraSeconds, reveal, submitting])

  // Mundo Sem Cores midpoint restoration SFX
  useEffect(() => {
    if (!currentRoundKey || reveal) return
    if (room?.currentRoundClient?.eventId !== 'mundo_sem_cores') return
    if (elapsedRatio >= 0.5 && colorRestorePlayedRoundRef.current !== currentRoundKey) {
      colorRestorePlayedRoundRef.current = currentRoundKey
      geoSfx.colorRestore()
    }
  }, [currentRoundKey, reveal, room?.currentRoundClient?.eventId, elapsedRatio])

  // Progressive clue transmissions (Sinal Intermitente 10/20/30s & Chefão Geográfico)
  const eventTimedCluesList = Array.isArray(room?.currentRoundClient?.eventTimedClues)
    ? (room.currentRoundClient.eventTimedClues as Array<{
        atSec: number
        phaseLabel: string
        emoji: string
        text: string
      }>)
    : []
  const unlockedTimedClues = eventTimedCluesList.filter(c => roundElapsedSec >= c.atSec)
  const nextTimedClue = eventTimedCluesList.find(c => roundElapsedSec < c.atSec) || null

  useEffect(() => {
    if (!currentRoundKey || reveal) return
    const evId = room?.currentRoundClient?.eventId
    if (evId !== 'sinal_intermitente' && evId !== 'chefao_geografico') return
    if (signalCountByRoundRef.current.roundKey !== currentRoundKey) {
      signalCountByRoundRef.current = { roundKey: currentRoundKey, count: 0 }
    }
    if (unlockedTimedClues.length > signalCountByRoundRef.current.count) {
      const latest = unlockedTimedClues[unlockedTimedClues.length - 1]
      signalCountByRoundRef.current = { roundKey: currentRoundKey, count: unlockedTimedClues.length }
      setSignalPulseNonce(n => n + 1)
      setActiveSignalToast(latest)
      if (evId === 'chefao_geografico') geoSfx.bossIntro()
      else geoSfx.signalTransmit()
    }
  }, [currentRoundKey, reveal, room?.currentRoundClient?.eventId, unlockedTimedClues.length])

  const myRevealEntry = reveal?.participants.find(p => p.playerId === effectiveMyPlayerId) || null

  const dismissPerfect5k = useCallback(() => {
    setPerfect5kFx(null)
    if (pendingLevelUpRef.current) {
      const payload = pendingLevelUpRef.current
      pendingLevelUpRef.current = null
      launchLevelUp(payload)
    }
  }, [launchLevelUp])

  const activePodiumSummary =
    showPodium && matchSummary
      ? matchSummary
      : room?.status === 'finished' && !room?.closedBeforeStart && !room?.closedWithoutRounds
        ? matchSummary || room.finishedSummary
        : null

  useEffect(() => {
    if (activePodiumSummary && room?.id && !isReadOnlyViewer) {
      markMatchSeenInLobby(room.id)
    }
  }, [activePodiumSummary, room?.id, isReadOnlyViewer, markMatchSeenInLobby])

  useEffect(() => {
    if (
      !activePodiumSummary ||
      !podiumCinematicDone ||
      isCrateReadOnly ||
      activePodiumSummary.isSpectatorSummary ||
      !activePodiumSummary.crateEligible ||
      activePodiumSummary.crateAlreadyClaimed ||
      crateClaimedPayload ||
      crateAutoOpenedRef.current ||
      levelUpActive ||
      pendingLevelUpRef.current ||
      survivalVictoryFx ||
      (geoAchievementCelebration && geoAchievementCelebration.length > 0)
    ) {
      return
    }
    crateAutoOpenedRef.current = true
    setShowCrateModal(true)
  }, [
    activePodiumSummary,
    podiumCinematicDone,
    isCrateReadOnly,
    crateClaimedPayload,
    levelUpActive,
    survivalVictoryFx,
    geoAchievementCelebration,
  ])

  const triggerPerfect5kIfEarned = useCallback(
    (revealData: GeoRoundReveal | null, targetRoom: any, isRace = false): boolean => {
      const pid = effectiveMyPlayerId || String(targetRoom?.viewerPlayerId || '')
      if (!revealData || !targetRoom || !pid) return false
      const myEntry = revealData.participants?.find(p => p.playerId === pid)
      const roundMax = Math.round(5000 * getGeoEventScoreMultiplier(revealData.eventId, targetRoom?.eventEffects))
      const timedOutEmpty = Boolean(
        myEntry?.timedOut && (myEntry.lat === null || myEntry.lng === null)
      )
      if (!myEntry || timedOutEmpty || myEntry.roundScore < roundMax) return false
      const key = `${targetRoom.id}:${revealData.roundIndex}:${myEntry.roundScore}`
      if (celebratedPerfectKeysRef.current.has(key)) return false
      celebratedPerfectKeysRef.current.add(key)

      geoSfx.perfect5000Cinematic()
      setPerfect5kFx({
        id: `${key}-${Date.now()}`,
        score: myEntry.roundScore,
        maxScore: roundMax,
        distanceKm: myEntry.distanceKm,
        destinationName: revealData.destination.name,
        city: revealData.destination.city,
        country: revealData.destination.country,
        countryCode: revealData.destination.countryCode,
        roundNumber: revealData.roundIndex + 1,
        totalRounds: Number(targetRoom.roundCount || 5),
        isDoublePoints: revealData.eventId === 'pontos_dobrados',
        isGlobalRace: isRace,
        isUnlimited: Boolean(targetRoom.unlimitedRounds),
        moments: revealData.myMoments || [],
      })
      return true
    },
    [effectiveMyPlayerId]
  )

  const dismissElimCinematic = useCallback(() => {
    setElimCinematicFx(null)
  }, [])

  const dismissSurvivalVictory = useCallback(() => {
    setSurvivalVictoryFx(null)
    if (pendingLevelUpRef.current) {
      const payload = pendingLevelUpRef.current
      pendingLevelUpRef.current = null
      launchLevelUp(payload)
    }
  }, [launchLevelUp])

  const triggerSurvivalVictoryIfWon = useCallback(
    (revealData: GeoRoundReveal | null, targetRoom: any, summaryOverride?: any): boolean => {
      const pid = effectiveMyPlayerId || String(targetRoom?.viewerPlayerId || '')
      if (!targetRoom || !pid) return false
      if (targetRoom.mode !== 'sobrevivencia') return false
      if (isReadOnlyViewer || isStaffSpectator) return false
      if (celebratedSurvivalWinRoomsRef.current.has(targetRoom.id)) return false

      const effectiveSummary = summaryOverride || targetRoom.finishedSummary || null
      if (targetRoom.status !== 'finished' && !effectiveSummary) return false

      const myEntry = revealData?.participants?.find(p => p.playerId === pid) || null
      const myParticipant = (targetRoom.participants || []).find((p: any) => p.playerId === pid) || null
      const aliveLeft =
        typeof targetRoom.aliveTotalCount === 'number'
          ? targetRoom.aliveTotalCount
          : revealData
            ? (revealData.participants || []).filter(p => !p.eliminated).length
            : (targetRoom.participants || []).filter(
                (p: any) => !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
              ).length

      const isEliminatedMe =
        Boolean(myEntry?.eliminated) ||
        (targetRoom.myEliminatedRound !== null && targetRoom.myEliminatedRound !== undefined) ||
        Boolean(targetRoom.myHasLeft)
      if (isEliminatedMe) return false

      const won =
        effectiveSummary?.isWinner === true || (Boolean(myEntry) && aliveLeft <= 1)
      if (!won) return false

      celebratedSurvivalWinRoomsRef.current.add(targetRoom.id)

      const timedOutEmpty = Boolean(
        myEntry?.timedOut && (myEntry.lat === null || myEntry.lng === null)
      )
      const roundMax = revealData
        ? Math.round(5000 * getGeoEventScoreMultiplier(revealData.eventId, targetRoom?.eventEffects))
        : 5000
      const isPerfectRound = Boolean(
        revealData && myEntry && !timedOutEmpty && myEntry.roundScore >= roundMax
      )
      if (isPerfectRound && revealData && myEntry) {
        celebratedPerfectKeysRef.current.add(
          `${targetRoom.id}:${revealData.roundIndex}:${myEntry.roundScore}`
        )
      }

      const totalParticipants = Number(
        targetRoom.survivalTotalCount ||
          targetRoom.participants?.length ||
          revealData?.participants?.length ||
          2
      )
      const roundsSurvived = Number(
        revealData
          ? revealData.roundIndex + 1
          : effectiveSummary?.roundsCompleted ||
              effectiveSummary?.totalMatchRounds ||
              (typeof targetRoom.currentRound === 'number' ? targetRoom.currentRound + 1 : 1)
      )
      const totalScore = Number(
        myEntry?.totalScore ??
          effectiveSummary?.totalScore ??
          myParticipant?.totalScore ??
          0
      )
      const lastEliminatedNames = revealData
        ? (revealData.participants || [])
            .filter(p => p.eliminated && p.playerId !== pid)
            .map(p => String(p.playerName || '').split(' ')[0])
            .filter(Boolean)
        : []

      geoSfx.survivalVictoryCinematic()
      setSurvivalVictoryFx({
        id: `${targetRoom.id}-win-${Date.now()}`,
        playerName: String(myParticipant?.playerName || myEntry?.playerName || myDisplayName || 'Campeão'),
        avatarUrl: myParticipant?.avatarUrl || null,
        roundsSurvived: Math.max(1, roundsSurvived),
        totalScore,
        roundScore: myEntry ? Number(myEntry.roundScore || 0) : null,
        distanceKm:
          myEntry && !timedOutEmpty && Number.isFinite(myEntry.distanceKm)
            ? myEntry.distanceKm
            : null,
        totalParticipants: Math.max(2, totalParticipants),
        defeatedCount: Math.max(0, totalParticipants - 1),
        lastEliminatedNames,
        isPerfectRound,
        perfectScore: isPerfectRound && myEntry ? myEntry.roundScore : undefined,
        destinationName: revealData?.destination?.name || null,
        city: revealData?.destination?.city || null,
        country: revealData?.destination?.country || null,
        countryCode: revealData?.destination?.countryCode || null,
      })
      return true
    },
    [effectiveMyPlayerId, isReadOnlyViewer, isStaffSpectator, myDisplayName]
  )

  const triggerEliminationCinematicIfNeeded = useCallback(
    (revealData: GeoRoundReveal | null, targetRoom: any): boolean => {
      const pid = effectiveMyPlayerId || String(targetRoom?.viewerPlayerId || '')
      if (!revealData || !targetRoom || !pid) return false
      if (targetRoom.mode !== 'sobrevivencia') return false
      if (isReadOnlyViewer || isStaffSpectator) return false
      const myEntry = revealData.participants?.find(p => p.playerId === pid)
      if (!myEntry?.eliminated) return false
      const key = `${targetRoom.id}:${revealData.roundIndex}`
      if (celebratedElimKeysRef.current.has(key)) return false
      celebratedElimKeysRef.current.add(key)

      const timedOutEmpty = Boolean(
        myEntry.timedOut && (myEntry.lat === null || myEntry.lng === null)
      )
      const aliveLeft =
        typeof targetRoom.aliveTotalCount === 'number'
          ? targetRoom.aliveTotalCount
          : (revealData.participants || []).filter(p => !p.eliminated).length

      geoSfx.eliminationCinematic()
      setElimCinematicFx({
        id: `${key}-${Date.now()}`,
        roundNumber: revealData.roundIndex + 1,
        totalScore: Number(myEntry.totalScore || 0),
        roundScore: Number(myEntry.roundScore || 0),
        distanceKm:
          !timedOutEmpty && Number.isFinite(myEntry.distanceKm)
            ? myEntry.distanceKm
            : null,
        timedOut: timedOutEmpty,
        aliveLeft,
        totalParticipants: Number(
          targetRoom.survivalTotalCount || targetRoom.participants?.length || revealData.participants.length
        ),
        isMatchFinished: targetRoom.status === 'finished',
        destinationName: revealData.destination.name,
        city: revealData.destination.city,
        country: revealData.destination.country,
        countryCode: revealData.destination.countryCode,
      })
      return true
    },
    [effectiveMyPlayerId, isReadOnlyViewer, isStaffSpectator]
  )

  useEffect(() => {
    if (!reveal || !room?.id || !effectiveMyPlayerId || room.mode === 'corrida_global') return
    const firedWin = triggerSurvivalVictoryIfWon(reveal, room, matchSummary || room.finishedSummary)
    if (!firedWin) {
      triggerPerfect5kIfEarned(reveal, room, false)
    }
    triggerEliminationCinematicIfNeeded(reveal, room)
  }, [reveal, room, matchSummary, effectiveMyPlayerId, triggerSurvivalVictoryIfWon, triggerPerfect5kIfEarned, triggerEliminationCinematicIfNeeded])

  useEffect(() => {
    if (!room?.id || room.mode !== 'sobrevivencia') return
    if (room.status !== 'finished' && !matchSummary && !room.finishedSummary) return
    triggerSurvivalVictoryIfWon(reveal, room, matchSummary || room.finishedSummary)
  }, [room, matchSummary, reveal, triggerSurvivalVictoryIfWon])

  const handleSelectPin = useCallback((lat: number, lng: number, slot: 1 | 2) => {
    geoSfx.pinDrop()
    if (slot === 2) setSecondPin({ lat, lng })
    else setSelectedPin({ lat, lng })

    if (room?.modeDef?.isCooperative && bridgeRef.current) {
      bridgeRef.current.broadcastTeamPin({
        playerId: myPlayerId,
        playerName: myDisplayName.split(' ')[0],
        team: room.myTeam || 'Equipe Azul',
        lat,
        lng,
        ts: Date.now(),
      })
    }
  }, [room?.modeDef?.isCooperative, room?.myTeam, myPlayerId, myDisplayName])

  const submitGuess = useCallback(
    async (opts?: { pinOverride?: { lat: number; lng: number } | null; timedOut?: boolean; isSecondChance?: boolean; buzzerBeater?: boolean }) => {
      const timedOut = Boolean(opts?.timedOut)
      const buzzerBeater = Boolean(opts?.buzzerBeater)
      const targetPin = opts?.pinOverride !== undefined ? opts.pinOverride : selectedPin
      if (!room || submitting) return
      if (!timedOut && !targetPin) return

      const isRaceMode = room.mode === 'corrida_global'
      const clickPerfMs = performance.now()
      if (isRaceMode && !buzzerBeater) {
        freezeRaceClock()
        racePauseSyncedRef.current = true
      }
      setPowerFx(null)
      setEventSplashOpen(false)
      setSubmitting(true)
      if (!isRaceMode) geoSfx.calculatingLock()
      try {
        const clientPauseLeadMs = isRaceMode && !buzzerBeater
          ? Math.max(0, Math.min(3000, Math.round(performance.now() - clickPerfMs)))
          : 0
        const res = await apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/guess'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomId: room.id,
            mode: room.mode,
            roundIndex: room.currentRound,
            lat: targetPin ? targetPin.lat : null,
            lng: targetPin ? targetPin.lng : null,
            secondLat: targetPin && secondPin ? secondPin.lat : null,
            secondLng: targetPin && secondPin ? secondPin.lng : null,
            zoomScaleAtLock: zoomScale,
            timedOut,
            isSecondChance: Boolean(opts?.isSecondChance),
            buzzerBeater,
            clientPauseLeadMs,
          }),
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao confirmar palpite.')

        try {
          sessionStorage.removeItem(`impacto_geo_elapsed_${room.id}:${room.currentRound}`)
        } catch {}

        setRoom(json.room)
        setReviewPhotoOpen(false)
        setMobileMapOpen(false)
        setMobileMapExpanded(false)

        if (json.raceMode && json.isMatchFinished) {
          setRaceReveal(null)
          setIsMatchFinished(true)
          if (json.matchSummary) {
            setMatchSummary(json.matchSummary)
            triggerMatchFinishCelebrations(json.matchSummary)
            notifyPlayHudRefresh()
            setShowPodium(true)
          }
          return
        }

        if (json.raceMode && json.waitingForRaceFinishers) {
          setRaceReveal(null)
          raceAnchorRef.current = null
          frozenRaceRemainingMsRef.current = 0
          setRaceRemainingSec(0)
          bridgeRef.current?.broadcastRoomUpdated()
          return
        }

        if (json.raceMode) {
          // Rapid-fire Corrida Global: advance immediately; keep clock paused until the next destination finishes loading
          setRaceReveal(null)
          setSelectedPin(null)
          setSecondPin(null)
          setActivePowers({})
          setUseSecondaryImg(false)
          if (typeof json.room?.raceRemainingMs === 'number') {
            frozenRaceRemainingMsRef.current = json.room.raceRemainingMs
            setRaceRemainingSec(Math.ceil(json.room.raceRemainingMs / 1000))
          }
          racePauseSyncedRef.current = Boolean(json.room?.racePaused ?? true)
          geoSfx.pinDrop()
          const completedNum = Number(json.completedRoundNumber || room.currentRound + 1)
          setRaceFlashPill(`⚡ Destino #${completedNum} salvo!`)
          if (raceFlashTimerRef.current) clearTimeout(raceFlashTimerRef.current)
          raceFlashTimerRef.current = setTimeout(() => setRaceFlashPill(null), 1500)
          bridgeRef.current?.broadcastRoomUpdated()
          return
        }

        if (json.waitingForOthers) {
          setWaitingForOthers(true)
          setReveal(null)
          geoSfx.pinDrop()
          toast.info('🔒 Palpite travado! Acompanhando ao vivo...')
          bridgeRef.current?.broadcastLocked({
            playerId: effectiveMyPlayerId,
            playerName: myDisplayName.split(' ')[0],
            roundIndex: room.currentRound,
          })
          bridgeRef.current?.broadcastRoomUpdated()
          return
        }

        setWaitingForOthers(false)
        setReveal(json.reveal)
        setIsMatchFinished(Boolean(json.isMatchFinished))
        if (json.matchSummary) setMatchSummary(json.matchSummary)
        setGeoMusicMode('reveal')
        geoSfx.routeSweep()

        if (json.roundResolved && !json.room?.isSolo) {
          bridgeRef.current?.broadcastRoundRevealed({
            roundIndex: room.currentRound,
            isMatchFinished: Boolean(json.isMatchFinished),
          })
        } else {
          bridgeRef.current?.broadcastLocked({
            playerId: effectiveMyPlayerId,
            playerName: myDisplayName.split(' ')[0],
            roundIndex: room.currentRound,
          })
        }

        const moments: GeoMomentId[] = json.reveal?.myMoments || []
        const triggeredSurvivalWin = json.isMatchFinished
          ? triggerSurvivalVictoryIfWon(json.reveal, json.room, json.matchSummary)
          : false
        const triggered5k = triggeredSurvivalWin
          ? false
          : triggerPerfect5kIfEarned(json.reveal, json.room, false)
        if (!triggered5k && !triggeredSurvivalWin) {
          if (moments.includes('PERFECT_GUESS')) geoSfx.revealPerfect()
          else if (!timedOut || targetPin) geoSfx.revealGood()
        }

        if (room.mode === 'sobrevivencia') {
          const myRev = json.reveal?.participants?.find((p: any) => p.playerId === effectiveMyPlayerId)
          if (myRev?.eliminated) {
            const firedElim = triggerEliminationCinematicIfNeeded(json.reveal, json.room)
            if (!firedElim) geoSfx.eliminationAlert()
          } else if (!triggeredSurvivalWin) {
            geoSfx.survivedChime()
          }
        }

        if (moments.length > 0) {
          setActiveMoments(moments)
          if (!triggered5k && !triggeredSurvivalWin) geoSfx.momentFanfare()
        }
        if (json.reveal?.continentCompleted) {
          geoSfx.continentMastered()
          toast.success(`🌍 Continente dominado: ${json.reveal.continentCompleted}!`)
        }

        if (json.isMatchFinished && json.matchSummary) {
          triggerMatchFinishCelebrations(json.matchSummary, {
            deferLevelUpFor5k: triggered5k || triggeredSurvivalWin,
          })
        }
        if (json.isMatchFinished) notifyPlayHudRefresh()
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao enviar palpite.')
      } finally {
        setSubmitting(false)
      }
    },
    [selectedPin, secondPin, room, submitting, zoomScale, myPlayerId, myDisplayName, effectiveMyPlayerId, freezeRaceClock, triggerPerfect5kIfEarned, triggerEliminationCinematicIfNeeded, triggerSurvivalVictoryIfWon, triggerMatchFinishCelebrations]
  )

  const handleConfirmGuess = useCallback(() => {
    void submitGuess()
  }, [submitGuess])

  // Auto-submit when countdown hits 0 (authentic GeoGuessr timeout: 0 pts if no pin placed)
  useEffect(() => {
    if (
      !currentRoundKey ||
      !isRoundPlayable ||
      clockActiveRoundKey !== currentRoundKey ||
      !room ||
      room.status !== 'playing' ||
      reveal ||
      waitingForOthers ||
      isPostGuessSpectating ||
      isEffectiveSpectator ||
      submitting
    ) {
      return
    }
    if (remainingSec > 0) return
    const key = `${room.id}:${room.currentRound}`
    if (autoSubmittedRoundKeyRef.current === key) return
    autoSubmittedRoundKeyRef.current = key
    if (selectedPin) {
      toast.info('⏱️ Tempo esgotado! Confirmando seu pin marcado...')
      void submitGuess({ pinOverride: selectedPin, timedOut: true })
    } else {
      toast.info('⏱️ Tempo esgotado! Nenhum pin foi marcado (0 pontos).')
      void submitGuess({ pinOverride: null, timedOut: true })
    }
  }, [currentRoundKey, isRoundPlayable, clockActiveRoundKey, remainingSec, room, reveal, isEffectiveSpectator, submitting, selectedPin, submitGuess])

  const handleActivatePower = async (powerId: GeoPowerId) => {
    if (!room || loadingPower) return
    setLoadingPower(powerId)
    try {
      const res = await apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/power'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: room.id,
          powerId,
          pinLat: selectedPin?.lat ?? null,
          pinLng: selectedPin?.lng ?? null,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Poder indisponível.')

      const result = json.result as GeoPowerResultPayload
      setActivePowers(prev => ({ ...prev, [powerId]: result }))
      setRoom((prev: any) => ({
        ...prev,
        myEnergy: json.energyRemaining,
        myPowersUsedCount: {
          ...(prev?.myPowersUsedCount || {}),
          [powerId]: Number(prev?.myPowersUsedCount?.[powerId] || 0) + 1,
        },
      }))

      // Dedicated SFX per power
      if (powerId === 'radar_continental') geoSfx.radarPing()
      else if (powerId === 'bussola_magica') geoSfx.compassSpin()
      else if (powerId === 'tempo_extra') geoSfx.timeBoost()
      else if (powerId === 'palpite_duplo') geoSfx.doublePin()
      else if (powerId === 'dna_geografico') geoSfx.dnaScan()
      else if (powerId === 'distancia_fantasma') geoSfx.ghostSonar()
      else if (powerId === 'detetive_transito') geoSfx.trafficChime()
      else if (powerId === 'rastreador_solar') geoSfx.solarChime()
      else if (
        powerId === 'passaporte_secreto' ||
        powerId === 'visao_historica'
      ) {
        geoSfx.intelDecode()
      } else {
        geoSfx.powerActivate()
      }

      // Full-screen cinematic activation overlay
      setPowerFx({ id: `${powerId}-${Date.now()}`, powerId, result })

      // Auto-peek desktop minimap + border pulse for map powers
      const MAP_POWERS: GeoPowerId[] = [
        'radar_continental',
        'bussola_magica',
        'distancia_fantasma',
        'raio_geografico',
        'palpite_duplo',
      ]
      if (MAP_POWERS.includes(powerId)) {
        setMapPeekActive(true)
        setMapPowerPulse({
          color: GEOGUESS_POWERS[powerId].color,
          label: `${GEOGUESS_POWERS[powerId].emoji} ${GEOGUESS_POWERS[powerId].name}`,
        })
        if (mapPeekTimerRef.current) clearTimeout(mapPeekTimerRef.current)
        if (mapPulseTimerRef.current) clearTimeout(mapPulseTimerRef.current)
        mapPeekTimerRef.current = setTimeout(() => setMapPeekActive(false), 2200)
        mapPulseTimerRef.current = setTimeout(() => setMapPowerPulse(null), 2400)
      }

      if (result.extraSeconds) {
        setExtraSeconds(s => s + (result.extraSeconds || 0))
        setTimeBoostFlash(true)
        if (timeBoostTimerRef.current) clearTimeout(timeBoostTimerRef.current)
        timeBoostTimerRef.current = setTimeout(() => setTimeBoostFlash(false), 1800)
      }
      toast.success(result.message)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao ativar poder.')
    } finally {
      setLoadingPower(null)
    }
  }

  const handleContinue = useCallback(async () => {
    if (!room || advancingNextRound) return
    if (isMatchFinished) {
      const existingSummary = matchSummary || room.finishedSummary
      if (existingSummary) {
        if (!matchSummary) setMatchSummary(existingSummary)
        setShowPodium(true)
      }
      return
    }

    const activeParticipant = (Array.isArray(room.participants) ? room.participants : []).find(
      (p: any) =>
        !p.isBot &&
        !p.hasLeft &&
        (p.eliminatedRound === null || p.eliminatedRound === undefined) &&
        p.playerId === effectiveMyPlayerId
    )
    const isStaffOverride = Boolean(isStaffSpectator && !activeParticipant)
    const currentReadyState =
      room.nextRoundReady && room.nextRoundReady.roundIndex === (reveal?.roundIndex ?? room.currentRound)
        ? room.nextRoundReady
        : null
    if (!isStaffOverride && currentReadyState?.myReady) {
      return
    }

    const isMultiReadyVote = Boolean(
      !room.isSolo &&
        !isStaffOverride &&
        (currentReadyState?.totalExpected ?? 0) > 1
    )
    const willLikelyAdvanceNow =
      !isMultiReadyVote ||
      (currentReadyState !== null &&
        currentReadyState.readyCount + 1 >= currentReadyState.totalExpected)
    const prevReadySnapshot = currentReadyState ? { ...currentReadyState } : null
    const targetRoundIdx = reveal?.roundIndex ?? room.currentRound

    // Launch full-screen Loading -> Countdown overlay immediately when advancing now,
    // or mark "Pronto!" optimistically (< 1 ms) when waiting for the other player(s).
    const targetRoundNum = room.unlimitedRounds
      ? room.currentRound + 2
      : Math.min(room.roundCount, room.currentRound + 2)
    if (willLikelyAdvanceNow) {
      setAdvancingNextRound(true)
      lastTakeoffKeyRef.current = `${room.id}:${targetRoundNum}`
      if (takeoffTimerRef.current) {
        clearTimeout(takeoffTimerRef.current)
        takeoffTimerRef.current = null
      }
      setTakeoffInstant(false)
      setTakeoffContinue(false)
      setTakeoffSafetyDoneKey('')
      setMapReadyTimedOutRoundKey('')
      setStageReadyTimedOutKey('')
      setTakeoffMeta({
        roundNumber: targetRoundNum,
        totalRounds: room.roundCount,
        eventId: null,
        isNextRound: true,
        statusLabel: 'Conectando ao próximo satélite...',
      })
      setShowTakeoff(true)
      geoSfx.nextRoundWarp()
    } else if (currentReadyState) {
      const optimisticReadyIds = Array.from(
        new Set([
          ...(Array.isArray(currentReadyState.readyPlayerIds)
            ? currentReadyState.readyPlayerIds
            : (currentReadyState.players || []).filter((p: any) => p.ready).map((p: any) => p.playerId)),
          effectiveMyPlayerId,
        ].filter(Boolean))
      )
      const optimisticPlayers = (currentReadyState.players || []).map((p: any) =>
        p.playerId === effectiveMyPlayerId ? { ...p, ready: true } : p
      )
      setRoom((prev: any) =>
        prev && prev.status === 'revealing'
          ? {
              ...prev,
              nextRoundReady: {
                ...currentReadyState,
                readyPlayerIds: optimisticReadyIds,
                readyCount: Math.min(currentReadyState.totalExpected, optimisticReadyIds.length),
                myReady: true,
                players: optimisticPlayers,
              },
            }
          : prev
      )
      bridgeRef.current?.broadcastNextRoundReady({
        roundIndex: currentReadyState.roundIndex,
        readyPlayerIds: optimisticReadyIds,
        readyCount: Math.min(currentReadyState.totalExpected, optimisticReadyIds.length),
        totalExpected: Number(currentReadyState.totalExpected || 0),
        advanced: false,
      })
    }

    try {
      const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'next_round',
          roundIndex: targetRoundIdx,
          ...(!willLikelyAdvanceNow ? { lightVote: true } : {}),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao avançar rodada.')

      if (json.advanced === false && (json.nextRoundReady || json.room?.status === 'revealing')) {
        if (willLikelyAdvanceNow) {
          if (takeoffTimerRef.current) {
            clearTimeout(takeoffTimerRef.current)
            takeoffTimerRef.current = null
          }
          setShowTakeoff(false)
        }
        if (json.room) {
          setRoom(json.room)
        } else if (json.nextRoundReady) {
          setRoom((prev: any) =>
            prev && prev.status === 'revealing'
              ? { ...prev, nextRoundReady: json.nextRoundReady }
              : prev
          )
        }
        setAdvancingNextRound(false)
        const nr = json.nextRoundReady || json.room?.nextRoundReady
        if (nr) {
          const ids = Array.isArray(nr.readyPlayerIds)
            ? nr.readyPlayerIds
            : (nr.players || []).filter((p: any) => p.ready).map((p: any) => p.playerId)
          bridgeRef.current?.broadcastNextRoundReady({
            roundIndex: nr.roundIndex,
            readyPlayerIds: ids,
            readyCount: Number(nr.readyCount || 0),
            totalExpected: Number(nr.totalExpected || 0),
            advanced: false,
          })
        }
        return
      }

      if (json.isMatchFinished || json.room?.status === 'finished') {
        if (takeoffTimerRef.current) {
          clearTimeout(takeoffTimerRef.current)
          takeoffTimerRef.current = null
        }
        setShowTakeoff(false)
        setAdvancingNextRound(false)
        setRoom(json.room)
        setIsMatchFinished(true)
        const finalSummary =
          json.matchSummary || json.room?.finishedSummary || matchSummary || room.finishedSummary
        if (finalSummary) {
          setMatchSummary(finalSummary)
          triggerMatchFinishCelebrations(finalSummary)
          notifyPlayHudRefresh()
          setShowPodium(true)
        }
        return
      }

      const nextRoundClient = json.room?.currentRoundClient
      lastTakeoffKeyRef.current = `${json.room.id}:${json.room.currentRound + 1}`
      if (!willLikelyAdvanceNow) {
        if (takeoffTimerRef.current) {
          clearTimeout(takeoffTimerRef.current)
          takeoffTimerRef.current = null
        }
        setTakeoffInstant(false)
        setTakeoffContinue(false)
        setTakeoffSafetyDoneKey('')
        setMapReadyTimedOutRoundKey('')
        setStageReadyTimedOutKey('')
        setShowTakeoff(true)
        geoSfx.nextRoundWarp()
      }
      setTakeoffMeta({
        roundNumber: json.room.currentRound + 1,
        totalRounds: json.room.roundCount,
        eventId: nextRoundClient?.eventId || null,
        isNextRound: true,
        statusLabel: json.room.useInfiniteEngine
          ? 'Sincronizando cenário 360° — a contagem começa assim que tudo carregar!'
          : 'Sincronizando cenário e mapa — a contagem começa assim que tudo carregar!',
      })

      // Non-blocking warm-up of next destination image while the stage & map mount
      if (nextRoundClient?.mediaToken) {
        preloadMediaToken(nextRoundClient.mediaToken, {
          isPanorama360: Boolean(nextRoundClient.isPanorama360),
          isHistoricalMode: Boolean(nextRoundClient.isHistoricalMode),
          hasHistoricalImage: Boolean(nextRoundClient.hasHistoricalImage),
          isMysteryZoom: Boolean(nextRoundClient.isMysteryZoom),
          tileGrid: nextRoundClient.tileGrid || null,
          hasTileGrid: Boolean(nextRoundClient.tileGrid),
        })
      }

      setMapReadyTimedOutRoundKey('')
      setStageReadyTimedOutKey('')
      setTakeoffSafetyDoneKey('')
      recordRoundSyncRelease(json.room?.id, json.room?.roundSync)
      applyRoomSnapshot(json.room)
      setSelectedPin(null)
      setSecondPin(null)
      setReveal(null)
      setMobileMapOpen(false)
      setMobileMapExpanded(false)
      setActiveMoments([])
      setReviewPhotoOpen(false)
      setActivePowers({})
      setPowerFx(null)
      setEventSplashOpen(false)
      setPerfect5kFx(null)
      setSurvivalVictoryFx(null)
      setMapPowerPulse(null)
      setMapPeekActive(false)
      setExtraSeconds(0)
      setUseSecondaryImg(false)
      setTeamPinProposals({})
      setElapsedRatio(0)
      setRemainingSec(Number(json.room?.roundDurationSec || 60))
      bridgeRef.current?.broadcastRoundAdvance({
        roundIndex: json.room.currentRound,
        status: json.room.status,
        mediaToken: nextRoundClient?.mediaToken || null,
        isPanorama360: Boolean(nextRoundClient?.isPanorama360),
        isHistoricalMode: Boolean(nextRoundClient?.isHistoricalMode),
        hasHistoricalImage: Boolean(nextRoundClient?.hasHistoricalImage),
      })
      startTakeoffSafetyTimer()
      setAdvancingNextRound(false)
    } catch (err: any) {
      if (takeoffTimerRef.current) {
        clearTimeout(takeoffTimerRef.current)
        takeoffTimerRef.current = null
      }
      if (!willLikelyAdvanceNow && prevReadySnapshot) {
        setRoom((prev: any) =>
          prev && prev.status === 'revealing'
            ? { ...prev, nextRoundReady: prevReadySnapshot }
            : prev
        )
      }
      setShowTakeoff(false)
      setAdvancingNextRound(false)
      toast.error(err?.message || 'Erro ao avançar.')
    }
  }, [room, advancingNextRound, isMatchFinished, matchSummary, effectiveMyPlayerId, isStaffSpectator, reveal?.roundIndex, imageQuality, startTakeoffSafetyTimer, triggerMatchFinishCelebrations, recordRoundSyncRelease])

  // Keyboard shortcuts: Space (Confirm / Next Round), M (Pin/Toggle map)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (survivalVictoryFx && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault()
        dismissSurvivalVictory()
        return
      }
      if (perfect5kFx && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault()
        dismissPerfect5k()
        return
      }
      if (elimCinematicFx && (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault()
        dismissElimCinematic()
        return
      }
      if (showPodium || loading || !room || room.status === 'waiting') return
      if (isLiveSpectatorMirror && !reveal && !raceReveal && humanParticipants.length > 0) {
        if (e.code === 'KeyF') {
          e.preventDefault()
          setSpectatorFollowLocked(v => !v)
          return
        }
        if (spectatorFollowLocked && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
          if (humanParticipants.length > 1) {
            e.preventDefault()
            const curIdx = Math.max(0, humanParticipants.findIndex(h => h.playerId === spectateTargetId))
            const delta = e.code === 'ArrowRight' ? 1 : -1
            const next = humanParticipants[(curIdx + delta + humanParticipants.length) % humanParticipants.length]
            if (next) setSpectateTargetId(next.playerId)
            return
          }
        }
        if (/^Digit[1-9]$/.test(e.code)) {
          const idx = Number(e.code.replace('Digit', '')) - 1
          const next = humanParticipants[idx]
          if (next) {
            e.preventDefault()
            setSpectateTargetId(next.playerId)
            return
          }
        }
      }
      if (e.code === 'Space') {
        if (raceReveal) {
          e.preventDefault()
          setRaceReveal(null)
        } else if (reveal) {
          const activeParticipant = (Array.isArray(room.participants) ? room.participants : []).find(
            (p: any) =>
              !p.isBot &&
              !p.hasLeft &&
              (p.eliminatedRound === null || p.eliminatedRound === undefined) &&
              p.playerId === effectiveMyPlayerId
          )
          const isStaffOverride = Boolean(isStaffSpectator && !activeParticipant)
          const alreadyReady = Boolean(
            !isStaffOverride &&
              room.nextRoundReady &&
              room.nextRoundReady.roundIndex === reveal.roundIndex &&
              room.nextRoundReady.myReady
          )
          if (isMatchFinished || (canAdvanceRound && !alreadyReady)) {
            e.preventDefault()
            void handleContinue()
          }
        } else if (selectedPin && !submitting && !isEffectiveSpectator && !waitingForOthers) {
          e.preventDefault()
          handleConfirmGuess()
        }
      } else if (e.code === 'KeyM' && !reveal && !raceReveal) {
        e.preventDefault()
        setMapPinned(v => !v)
        setMobileMapOpen(v => !v)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [showPodium, loading, room, reveal, raceReveal, waitingForOthers, selectedPin, submitting, isEffectiveSpectator, isLiveSpectatorMirror, spectatorFollowLocked, humanParticipants, spectateTargetId, canAdvanceRound, isMatchFinished, effectiveMyPlayerId, isStaffSpectator, handleContinue, handleConfirmGuess, perfect5kFx, dismissPerfect5k, elimCinematicFx, dismissElimCinematic, survivalVictoryFx, dismissSurvivalVictory])

  const handleStreetStep = useCallback(
    async (direction: 'prev' | 'next') => {
      if (!room || stepping) return
      setStepping(true)
      try {
        const res = await apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/step'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId: room.id, direction }),
        })
        const json = await res.json()
        if (!res.ok) {
          toast.error(json.error || 'Não há foto nessa direção.')
          return
        }
        setRoom((prev: any) => ({
          ...prev,
          currentRoundClient: prev?.currentRoundClient
            ? {
                ...prev.currentRoundClient,
                mediaToken: json.mediaToken,
                hasHdImage: json.hasHdImage,
                isPanorama360: json.isPanorama360,
                headingDeg: json.headingDeg,
                hasPrevStep: json.hasPrevStep,
                hasNextStep: json.hasNextStep,
                stepIndex: json.stepIndex,
                maxSteps: json.maxSteps,
              }
            : prev?.currentRoundClient,
        }))
      } catch {
        toast.error('Erro ao avançar na rua.')
      } finally {
        setStepping(false)
      }
    },
    [room, stepping]
  )

  const handleFastForwardSurvivalBots = useCallback(async () => {
    if (!room?.id || fastForwardingBots) return
    setFastForwardingBots(true)
    setFinalizingResults(true)
    try {
      const res = await apiFetch(
        withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'advance_survival_bots', fastForward: true }),
        }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Não foi possível concluir a disputa dos bots.')
      if (json.room) setRoom(json.room)
      setSurvivalElimChoiceOpen(false)
      if (json.isMatchFinished || json.room?.status === 'finished') {
        setReveal(null)
        setIsMatchFinished(true)
        claimedSummaryRoomRef.current = room.id
        const finalSummary = json.matchSummary || json.room?.finishedSummary
        if (finalSummary) {
          setMatchSummary(finalSummary)
          triggerMatchFinishCelebrations(finalSummary)
          markMatchSeenInLobby(room.id)
          notifyPlayHudRefresh()
          setShowPodium(true)
        }
        bridgeRef.current?.broadcastRoundRevealed({
          roundIndex: json.room?.currentRound ?? room.currentRound,
          isMatchFinished: true,
        })
      }
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao acelerar disputa dos bots.')
    } finally {
      setFastForwardingBots(false)
      setFinalizingResults(false)
    }
  }, [room?.id, room?.currentRound, fastForwardingBots, triggerMatchFinishCelebrations, markMatchSeenInLobby])

  // Light poll on finished multiplayer rooms to keep rematch status fresh
  useEffect(() => {
    if (!room?.id || room.status !== 'finished' || !room.isLobbyRoom || room.closedBeforeStart) return
    const targetRoomId = room.id
    let cancelled = false
    let inFlight = false
    let localAc: AbortController | null = null
    const poll = async () => {
      if (cancelled || inFlight || explicitlyLeftRef.current || leavingRoomRef.current) return
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
      inFlight = true
      localAc = new AbortController()
      try {
        const r = await apiFetch(
          withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${targetRoomId}`),
          { cache: 'no-store', signal: localAc.signal }
        )
        if (!r.ok || cancelled || explicitlyLeftRef.current || leavingRoomRef.current) return
        const j = await r.json()
        if (cancelled) return
        setRematchInfo((j?.room?.rematchRoom ?? null) as GeoRematchRoomInfo | null)
      } catch {
      } finally {
        inFlight = false
      }
    }
    const timer = setInterval(() => void poll(), 5000)
    return () => {
      cancelled = true
      clearInterval(timer)
      localAc?.abort()
    }
  }, [room?.id, room?.status, room?.isLobbyRoom, room?.closedBeforeStart])

  const handlePlaySameMode = async () => {
    if (!room || restarting) return
    const isMultiplayerRematch = Boolean(room.isLobbyRoom || room.modeDef?.isMultiplayer)

    if (isMultiplayerRematch) {
      setRestarting(true)
      try {
        const res = await apiFetch(
          withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`),
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'rematch' }),
          }
        )
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Não foi possível preparar a nova sala.')
        const nextRoom = json.room
        const waitingHumans: any[] = (nextRoom?.participants || []).filter(
          (p: any) => !p.isBot && !p.hasLeft
        )
        const isFull =
          !nextRoom?.openHumanCapacity &&
          waitingHumans.length >= Number(nextRoom?.maxPlayers || 40) &&
          !(nextRoom?.participants || []).some((p: any) => p.isBot)
        if (nextRoom?.id && bridgeRef.current) {
          await Promise.race([
            bridgeRef.current
              .broadcastRematchReady({
                rematchRoomId: nextRoom.id,
                rematchCode: String(nextRoom.code || ''),
                createdByPlayerId: effectiveMyPlayerId,
                createdByName: myDisplayName,
                waitingCount: waitingHumans.length,
                waitingNames: waitingHumans.map((p: any) => String(p.playerName || 'Explorador')),
                isFull,
              })
              .catch(() => {}),
            new Promise(resolve => setTimeout(resolve, 250)),
          ])
        }
        if (typeof window !== 'undefined' && nextRoom?.id) {
          try {
            sessionStorage.setItem(
              `impacto_geo_preboot_${nextRoom.id}`,
              JSON.stringify({
                ts: Date.now(),
                room: nextRoom,
                sessionToken: json.sessionToken,
                actor: json.actor || {
                  playerId: myPlayerId,
                  displayName: myDisplayName,
                  isStaff: isStaffSpectator,
                  isGuardianReadOnly,
                  isMirrorSession,
                },
                rules: { allowedPowers, mapProvider, imageQuality, musicTrack },
                fromTakeoff: false,
              })
            )
          } catch {}
        }
        clearActiveTakeoffMeta()
        setShowTakeoff(false)
        explicitlyLeftRef.current = true
        router.push(withPlayContext(`/impacto-play/geo/${nextRoom.id}`))
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao entrar na nova sala.')
        setRestarting(false)
      }
      return
    }

    const takeoffStartedAt = Date.now()
    const is360 = Boolean(room.useInfiniteEngine)
    const isGlobalRace = room.mode === 'corrida_global'
    const initialStatus = is360
      ? 'Preparando cenário Street View 360°...'
      : 'Preparando expedição...'
    setRestarting(true)
    setTakeoffMeta({
      roundNumber: 1,
      totalRounds: room.roundCount || 5,
      eventId: null,
      isNextRound: false,
      statusLabel: initialStatus,
    })
    setTakeoffInstant(true)
    setTakeoffContinue(true)
    setTakeoffSafetyDoneKey('')
    setShowTakeoff(true)
    try {
      sessionStorage.setItem(
        ACTIVE_TAKEOFF_KEY,
        JSON.stringify({
          ts: takeoffStartedAt,
          modeName: room.modeDef?.name || 'Impacto - Geo',
          modeEmoji: room.modeDef?.emoji,
          is360Mode: is360,
          isGlobalRace,
          roundNumber: 1,
          totalRounds: room.roundCount || 5,
          statusLabel: initialStatus,
        })
      )
    } catch {}
    try {
      const res = await apiFetch(withPlayContextRef.current('/api/impacto-play/geoguess/rooms'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: room.mode,
          isLobbyRoom: Boolean(room.modeDef?.isMultiplayer),
          allowBots: false,
          botCount: 0,
          botDifficulty: 'medium',
          useInfiniteEngine: is360,
          allowStreetWalk: room.allowStreetWalk !== false,
          geoScope: room.geoScope || null,
          roundCount: room.roundCount,
          roundDurationSec: room.baseRoundDurationSec || room.roundDurationSec,
          powersEnabled: Boolean(room.powersEnabled),
          eventsEnabled: Boolean(room.eventsEnabled),
          allowedPowers: Array.isArray(room.allowedPowers) ? room.allowedPowers : undefined,
          allowedEvents: Array.isArray(room.allowedEvents) ? room.allowedEvents : undefined,
          allowedContinents: Array.isArray(room.allowedContinents) ? room.allowedContinents : undefined,
          allowedTurmas: Array.isArray(room.allowedTurmas) ? room.allowedTurmas : undefined,
          segment: room.segment || undefined,
          isPrivate: Boolean(room.isPrivate),
          teamFormat: room.teamFormat || null,
          teamSize: room.teamSize || null,
          openHumanCapacity: room.openHumanCapacity,
          unlimitedRounds: room.unlimitedRounds,
          totalTimeSec: room.totalTimeSec || room.raceTotalTimeSec || null,
          noRoundTimer: room.noRoundTimer,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível iniciar nova partida.')
      const opensInWaiting = json.room?.status === 'waiting'
      if (opensInWaiting) {
        clearActiveTakeoffMeta()
        setShowTakeoff(false)
      }
      if (typeof window !== 'undefined' && json.room?.id) {
        try {
          sessionStorage.setItem(
            `impacto_geo_preboot_${json.room.id}`,
            JSON.stringify({
              ts: Date.now(),
              room: json.room,
              sessionToken: json.sessionToken,
              actor: json.actor || {
                playerId: myPlayerId,
                displayName: myDisplayName,
                isStaff: isStaffSpectator,
                isGuardianReadOnly,
                isMirrorSession,
              },
              rules: { allowedPowers, mapProvider, imageQuality, musicTrack },
              fromTakeoff: !opensInWaiting,
              takeoffStartedAt,
            })
          )
          if (!opensInWaiting) {
            sessionStorage.setItem(
              ACTIVE_TAKEOFF_KEY,
              JSON.stringify({
                ts: takeoffStartedAt,
                modeName: json.room.modeDef?.name || room.modeDef?.name || 'Impacto - Geo',
                modeEmoji: json.room.modeDef?.emoji || room.modeDef?.emoji,
                is360Mode: Boolean(json.room.useInfiniteEngine),
                isGlobalRace: json.room.mode === 'corrida_global',
                roundNumber: (json.room.currentRound || 0) + 1,
                totalRounds: json.room.roundCount || room.roundCount || 5,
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
      clearActiveTakeoffMeta()
      setShowTakeoff(false)
      toast.error(err?.message || 'Erro ao reiniciar.')
      setRestarting(false)
    }
  }

  const handleStartWaitingRoom = async () => {
    setStartingMatch(true)
    try {
      const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start_match' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao iniciar sala.')
      applyRoomSnapshot(json.room)
      setRemainingSec(Number(json.room?.roundDurationSec || 60))
      if (json.room?.mode === 'corrida_global') {
        const totalMs = Number(json.room?.raceTotalTimeSec || json.room?.roundDurationSec || 180) * 1000
        setRaceClockStarted(Boolean(json.room?.raceClockStarted))
        setRaceRemainingSec(Math.ceil(totalMs / 1000))
        raceAnchorRef.current = null
        frozenRaceRemainingMsRef.current = totalMs
        raceClockStartingRef.current = false
        racePauseSyncedRef.current = false
      }
      setMapReadyTimedOutRoundKey('')
      setStageReadyTimedOutKey('')
      setTakeoffSafetyDoneKey('')
      triggerTakeoff(
        json.room.id,
        1,
        json.room.roundCount,
        json.room.currentRoundClient?.eventId || null,
        false,
        json.room?.mode === 'corrida_global'
      )
      bridgeRef.current?.broadcastRoundAdvance({
        roundIndex: 0,
        status: 'playing',
        mediaToken: json.room.currentRoundClient?.mediaToken || null,
        isPanorama360: Boolean(json.room.currentRoundClient?.isPanorama360),
        isHistoricalMode: Boolean(json.room.currentRoundClient?.isHistoricalMode),
        hasHistoricalImage: Boolean(json.room.currentRoundClient?.hasHistoricalImage),
      })
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao iniciar.')
    } finally {
      setStartingMatch(false)
    }
  }

  const handleUpdateBots = async (botCount: number, botDifficulty: GeoDifficulty) => {
    if (!room || updatingBots) return
    setUpdatingBots(true)
    try {
      const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_bots', botCount, botDifficulty }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao atualizar bots.')
      setRoom(json.room)
      bridgeRef.current?.broadcastRoomUpdated()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar bots.')
    } finally {
      setUpdatingBots(false)
    }
  }

  const handleFillBots = async () => {
    if (!room || updatingBots) return
    setUpdatingBots(true)
    try {
      const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'fill_bots' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao completar com bots.')
      setRoom(json.room)
      bridgeRef.current?.broadcastRoomUpdated()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao adicionar bots.')
    } finally {
      setUpdatingBots(false)
    }
  }

  const handleSelectTeam = async (team: 'Equipe Azul' | 'Equipe Âmbar') => {
    if (!room) return
    try {
      const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'select_team', team }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível trocar de equipe.')
      setRoom(json.room)
      bridgeRef.current?.broadcastRoomUpdated()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao trocar de equipe.')
    }
  }

  const handleMoveParticipantTeam = async (
    targetPlayerId: string,
    team: 'Equipe Azul' | 'Equipe Âmbar',
    swapWithPlayerId?: string | null
  ) => {
    if (!room || movingTeamPlayerId) return
    setMovingTeamPlayerId(targetPlayerId)
    try {
      const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'move_participant_team',
          targetPlayerId,
          team,
          ...(swapWithPlayerId ? { swapWithPlayerId } : {}),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível mover jogador.')
      setRoom(json.room)
      bridgeRef.current?.broadcastRoomUpdated()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao mover jogador.')
    } finally {
      setMovingTeamPlayerId(null)
    }
  }

  const handleShuffleTeams = async () => {
    if (!room || shufflingTeams) return
    setShufflingTeams(true)
    try {
      const res = await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'shuffle_teams' }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível embaralhar equipes.')
      setRoom(json.room)
      bridgeRef.current?.broadcastRoomUpdated()
      toast.success('Equipes embaralhadas!')
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao embaralhar equipes.')
    } finally {
      setShufflingTeams(false)
    }
  }

  const handleSendCoopMsg = async (e: React.FormEvent) => {
    e.preventDefault()
    const clean = coopText.trim()
    if (!clean || !room) return
    const msg: GeoCoopMessage = {
      id: `local-${Date.now()}`,
      playerId: myPlayerId,
      playerName: myDisplayName.split(' ')[0],
      team: room.myTeam || 'Equipe Azul',
      text: clean,
      ts: Date.now(),
    }
    setCoopMessages(prev => [...prev.slice(-29), msg])
    setCoopText('')
    bridgeRef.current?.broadcastCoopMessage(msg)
    await apiFetch(withPlayContextRef.current(`/api/impacto-play/geoguess/rooms/${room.id}`), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'coop_message', text: clean }),
    }).catch(() => {})
  }

  const desktopMapHeaderControls = useMemo(
    () => (
      <>
        <button
          type="button"
          onClick={() => setMapSize(s => (s === 'md' ? 'lg' : 'md'))}
          title={mapSize === 'md' ? 'Expandir mapa' : 'Reduzir mapa'}
          className="w-6 h-6 rounded-lg bg-slate-950/88 hover:bg-slate-900 border border-white/20 text-white flex items-center justify-center shadow-lg cursor-pointer"
          aria-label="Alternar tamanho do mapa"
        >
          {mapSize === 'md' ? <Maximize2 size={11} /> : <Minimize2 size={11} />}
        </button>
        <button
          type="button"
          onClick={() => setMapPinned(v => !v)}
          title={mapPinned ? 'Desafixar mapa' : 'Fixar mapa aberto'}
          className={`w-6 h-6 rounded-lg border flex items-center justify-center shadow-lg cursor-pointer ${
            mapPinned
              ? 'bg-cyan-500 text-slate-950 border-cyan-300'
              : 'bg-slate-950/88 hover:bg-slate-900 text-white border-white/20'
          }`}
          aria-label="Fixar tamanho do mapa"
        >
          {mapPinned ? <PinOff size={11} /> : <Pin size={11} />}
        </button>
      </>
    ),
    [mapSize, mapPinned]
  )

  if (loading) {
    if (isGuardianReadOnly) {
      return (
        <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-3 bg-slate-950 text-slate-300">
          <Loader2 className="animate-spin text-cyan-400" size={36} aria-hidden="true" />
          <span className="text-sm font-bold">Carregando resumo da expedição...</span>
        </div>
      )
    }
    return (
      <GeoTakeoffCinematic
        visible
        instantEnter
        continueFromLobby={Boolean(initialActiveTakeoff)}
        isStageReady={false}
        modeName={initialActiveTakeoff?.modeName || 'Impacto - Geo'}
        modeEmoji={initialActiveTakeoff?.modeEmoji}
        is360Mode={Boolean(initialActiveTakeoff?.is360Mode)}
        isGlobalRace={Boolean(initialActiveTakeoff?.isGlobalRace)}
        roundNumber={initialActiveTakeoff?.roundNumber || 1}
        totalRounds={initialActiveTakeoff?.totalRounds || 5}
        statusLabel={initialActiveTakeoff?.statusLabel || 'Sincronizando satélite e carregando expedição...'}
        onExit={handleRequestExit}
        exitLabel="Cancelar"
        exiting={leavingRoom}
      />
    )
  }

  if (isGuardianReadOnly) {
    return (
      <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] md:pt-0 md:pb-0">
        <GeoFamilyRoomView
          room={room}
          summary={matchSummary || room?.finishedSummary || null}
          studentPlayerId={effectiveMyPlayerId}
          studentDisplayName={myDisplayName}
          errorMsg={errorMsg}
          withPlayContext={withPlayContext}
        />
      </div>
    )
  }

  if (errorMsg || !room) {
    return (
      <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center gap-4 p-6 pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] text-center bg-slate-950">
        <div className="text-5xl">🧭</div>
        <h1 className="text-2xl font-black text-white">{errorMsg || 'Sala indisponível'}</h1>
        <button
          type="button"
          onClick={() => router.push(withPlayContext('/impacto-play/geo'))}
          className="px-5 py-3 rounded-2xl bg-cyan-500 text-slate-950 font-black text-sm cursor-pointer"
        >
          ← Voltar ao Impacto - Geo
        </button>
      </div>
    )
  }

  if (showPodium && matchSummary) {
    return (
      <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] md:pt-0 md:pb-0">
        <GeoSurvivalVictoryCinematic
          data={survivalVictoryFx}
          onDone={dismissSurvivalVictory}
        />
        <GeoPodiumCeremony
          roomId={room.id}
          mapProvider={mapProvider}
          restarting={restarting}
          rematchInfo={rematchInfo}
          isReadOnly={isCrateReadOnly}
          crateClaimedReward={crateClaimedPayload}
          onOpenCrate={handleOpenCrate}
          onCinematicComplete={handlePodiumCinematicComplete}
          summary={matchSummary}
          myPlayerId={effectiveMyPlayerId}
          onPlayAgain={() => router.push(withPlayContext('/impacto-play/geo'))}
          onPlaySameMode={() => void handlePlaySameMode()}
          onBackToLobby={() => router.push(withPlayContext('/impacto-play/geo'))}
        />
        {matchSummary.crateEligible && !isCrateReadOnly && !matchSummary.isSpectatorSummary && (
          <RewardCrateModal
            open={showCrateModal}
            source="geoguess"
            matchId={room.id}
            onClose={handleCloseCrate}
            onRewardClaimed={handleCrateClaimed}
          />
        )}
        {geoAchievementCelebration && geoAchievementCelebration.length > 0 && (
          <RewardAchievementCinematic
            payload={{ achievements: geoAchievementCelebration }}
            onDismiss={() => {
              setGeoAchievementCelebration(null)
              const pending = pendingLevelUpRef.current
              if (pending) {
                pendingLevelUpRef.current = null
                launchLevelUp(pending)
              }
            }}
          />
        )}
      </div>
    )
  }

  // WAITING LOBBY SCREEN (multiplayer rooms)
  if (room.status === 'waiting') {
    return (
      <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] md:pt-0 md:pb-0">
        <GeoWaitingLobby
          room={room}
          myPlayerId={effectiveMyPlayerId}
          onlineMembers={onlineMembers}
          spectators={connectedSpectators}
          isSpectator={isSpectator}
          starting={startingMatch}
          leaving={leavingRoom}
          movingPlayerId={movingTeamPlayerId}
          shufflingTeams={shufflingTeams}
          onStart={() => void handleStartWaitingRoom()}
          onLeave={() => void handleLeaveRoom('leave')}
          onCloseRoom={() => void handleLeaveRoom('close')}
          onSelectTeam={team => void handleSelectTeam(team)}
          onMoveParticipantTeam={(targetPlayerId, team, swapWithPlayerId) =>
            void handleMoveParticipantTeam(targetPlayerId, team, swapWithPlayerId)
          }
          onShuffleTeams={() => void handleShuffleTeams()}
        />
      </div>
    )
  }

  const rc = room.currentRoundClient
  const is360Stage = Boolean(rc && rc.isPanorama360 && !rc.isHistoricalMode && !rc.isMysteryZoom)
  const canMoveInStage = Boolean(is360Stage && room.useInfiniteEngine && room.allowStreetWalk !== false)
  const moveNoticeDurationMs =
    room.mode !== 'corrida_global' && Number(room.roundDurationSec || 60) <= 25 ? 2400 : 3400
  const isSolo = Boolean(room.isSolo || (room.participants?.length || 1) <= 1)
  const effectiveActivePowers = isLiveSpectatorMirror
    ? (activeSpectatePov?.activePowers || room.spectatedPlayerState?.activePowers || {})
    : activePowers
  const effectiveSelectedPin = isLiveSpectatorMirror
    ? (activeSpectatePov?.selectedPin ?? null)
    : selectedPin
  const effectiveSecondPin = isLiveSpectatorMirror
    ? (activeSpectatePov?.secondPin ?? null)
    : secondPin
  const effectiveUseSecondaryImg = isLiveSpectatorMirror
    ? Boolean(activeSpectatePov?.useSecondaryImg)
    : useSecondaryImg
  const effectiveMediaToken =
    isLiveSpectatorMirror && activeSpectatePov?.mediaToken
      ? activeSpectatePov.mediaToken
      : rc?.mediaToken || ''
  const hintCircle = effectiveActivePowers.raio_geografico?.hintCircle || null
  const ghostDistance = effectiveActivePowers.distancia_fantasma?.ghostDistance || null
  const activeSunAzimuthDeg =
    effectiveActivePowers.rastreador_solar?.solarClue?.dominantAzimuthDeg ?? null
  const effectiveContinent =
    effectiveActivePowers.radar_continental?.continent ||
    (rc?.eventId === 'expedicao_continental' ? rc?.eventContinent || null : null)
  const radarBounds =
    effectiveActivePowers.radar_continental?.continentBounds ||
    (rc?.eventId === 'expedicao_continental' ? rc?.eventContinentBounds || null : null)
  const doubleActive = Boolean(effectiveActivePowers.palpite_duplo?.enableDoubleGuess)
  const secondaryUnlocked = false
  const superZoom = false
  const myScore = (room.participants || []).find((p: any) => p.playerId === effectiveMyPlayerId)?.totalScore || 0
  const maxPossibleScore = Number(room.maxPossibleScore || room.roundCount * 5000)
  const roundHistory: Array<{ roundIndex: number; completed: boolean; roundScore: number; timedOut: boolean; maxScore: number }> =
    Array.isArray(room.myRoundHistory) ? room.myRoundHistory : []
  const markerEmoji = room.myMarkerEmoji || '📍'
  const revealedClues = Object.values(effectiveActivePowers || {}) as GeoPowerResultPayload[]
  const remoteMapAutoExpanded = Boolean(
    isLiveSpectatorMirror &&
      spectatorFollowLocked &&
      (activeSpectatePov?.mapOpen || Boolean(activeSpectatePov?.selectedPin))
  )
  const minimapExpanded = mapHovered || mapPinned || mapPeekActive || remoteMapAutoExpanded
  const minimapSizeCls = minimapExpanded
    ? mapSize === 'lg' && !remoteMapAutoExpanded
      ? 'w-[640px] h-[430px] opacity-100'
      : 'w-[470px] h-[315px] opacity-100'
    : 'w-[300px] h-[196px] opacity-92'

  const urgentCountdownState = (() => {
    if (
      room.status !== 'playing' ||
      Boolean(reveal) ||
      Boolean(raceReveal) ||
      showTakeoff ||
      isWaitingForFinalResults ||
      !rc ||
      isEffectiveSpectator ||
      isPostGuessSpectating ||
      waitingForOthers ||
      hasLeftMatch ||
      submitting
    ) {
      return { active: false, secondsLeft: 0 }
    }
    if (room.mode === 'corrida_global') {
      const sec = raceRemainingSec ?? Number(room.raceTotalTimeSec || 180)
      return {
        active: isRacePlayable && !isRaceClockPausedForUi && sec > 0 && sec <= 10,
        secondsLeft: sec,
      }
    }
    return {
      active: isRoundPlayable && remainingSec > 0 && remainingSec <= 10,
      secondsLeft: remainingSec,
    }
  })()

  // =========================================================================
  // UNIFIED STAGE — Seamless full-screen overlays across Reveal -> Next Round
  // =========================================================================
  return (
    <>
      <GeoPowerActivationCinematic
        state={reveal || room.status !== 'playing' ? null : powerFx}
        onDone={handlePowerFxDone}
      />

      <GeoPerfect5kCinematic
        data={perfect5kFx}
        onDone={dismissPerfect5k}
      />

      <GeoSurvivalEliminatedCinematic
        data={elimCinematicFx}
        onDone={dismissElimCinematic}
      />

      <GeoSurvivalVictoryCinematic
        data={survivalVictoryFx}
        onDone={dismissSurvivalVictory}
      />

      <GeoEventIntroSplash
        eventId={rc?.eventId || null}
        visible={eventSplashOpen && !reveal && room.status === 'playing'}
        eventContinent={rc?.eventContinent || null}
        onDismiss={handleDismissEventSplash}
      />

      <GeoSignalTransmissionToast
        clue={reveal || room.status !== 'playing' ? null : activeSignalToast}
        isBoss={rc?.eventId === 'chefao_geografico'}
        onDismiss={() => setActiveSignalToast(null)}
      />

      <GeoTakeoffCinematic
        visible={showTakeoff && (advancingNextRound || Boolean(rc))}
        modeName={room.modeDef?.name || 'Impacto - Geo'}
        modeEmoji={room.modeDef?.emoji}
        is360Mode={Boolean(room.useInfiniteEngine)}
        isUnlimited={Boolean(room.unlimitedRounds)}
        isGlobalRace={room.mode === 'corrida_global'}
        totalTimeSec={room.mode === 'corrida_global' ? Number(room.raceTotalTimeSec || room.roundDurationSec || 180) : null}
        participantsCount={Array.isArray(room.participants) ? room.participants.length : 0}
        isStageReady={!advancingNextRound && Boolean(rc) && isTakeoffFullyLoaded}
        mediaReady={!advancingNextRound && Boolean(rc) && isStageReadyEffective}
        mapReady={!advancingNextRound && Boolean(rc) && isMapReadyForStart}
        showMapReadiness={isDesktopViewport}
        syncBarrier={
          activeRoundSync
            ? {
                active: true,
                released: Boolean(activeRoundSync.released),
                readyCount: Number(activeRoundSync.readyCount || 0),
                totalExpected: Number(activeRoundSync.totalExpected || 0),
                myReady: Boolean(activeRoundSync.myReady),
                myPlayerId: effectiveMyPlayerId,
                barrierOpenedAt: activeRoundSync.barrierOpenedAt || null,
                timeoutMs: Number(activeRoundSync.timeoutMs || 15_000),
                realtimeStatus,
                targetGoAtMs:
                  activeRoundSync.released && activeRoundSync.goAt
                    ? syncReleaseAnchorRef.current?.key === `${room.id}:${activeRoundSync.roundIndex}`
                      ? syncReleaseAnchorRef.current.targetGoAtMs
                      : serverClockRef.current.computeLocalTargetMs(
                          activeRoundSync.goAt,
                          activeRoundSync.serverNowMs
                        )
                    : null,
                players: Array.isArray(activeRoundSync.players) ? activeRoundSync.players : [],
              }
            : null
        }
        roundKey={`${room.id}:${takeoffMeta.roundNumber}`}
        roundNumber={takeoffMeta.roundNumber}
        totalRounds={takeoffMeta.totalRounds}
        eventId={takeoffMeta.eventId}
        totalScore={myScore}
        isNextRound={takeoffMeta.isNextRound}
        statusLabel={takeoffMeta.statusLabel}
        instantEnter={takeoffInstant}
        continueFromLobby={takeoffContinue}
        onExit={handleRequestExit}
        exitLabel={takeoffMeta.isNextRound ? 'Sair' : 'Cancelar'}
        exiting={leavingRoom}
        onCountdownComplete={handleTakeoffComplete}
      />

      {isWaitingForFinalResults ? (
        <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] md:pt-0 md:pb-0">
          <GeoMatchWaitingScreen
            mode={room.mode === 'corrida_global' ? 'corrida_global' : 'sobrevivencia'}
            room={room}
            myPlayerId={effectiveMyPlayerId}
            myScore={myScore}
            hasLeftMatch={hasLeftMatch}
            isStaffSpectator={isStaffSpectator}
            leavingRoom={leavingRoom}
            finalizingResults={finalizingResults}
            isBotOnlyRemaining={Boolean(room.survivalBotAutoplay)}
            fastForwardingBots={fastForwardingBots}
            lastEliminatedBanner={room.survivalLastEliminated || null}
            activeHumansCount={activeLivingHumansCount}
            onEnterLiveSpectate={
              !isGuardianReadOnly && activeLivingHumansCount > 0
                ? () => setWantsLiveSpectateFromWait(true)
                : undefined
            }
            onFastForwardBots={
              room.mode === 'sobrevivencia' && room.survivalBotAutoplay
                ? () => void handleFastForwardSurvivalBots()
                : undefined
            }
            onBackToLobby={() => {
              explicitlyLeftRef.current = true
              router.push(withPlayContext('/impacto-play/geo'))
            }}
            onLeaveMatch={() => void handleLeaveRoom('leave')}
            onCloseRoom={isStaffSpectator ? () => void handleLeaveRoom('close') : undefined}
          />
        </div>
      ) : reveal ? (
        <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] md:pt-0 md:pb-0">
          <GeoRoundResultStage
            room={room}
            rc={rc}
            reveal={reveal}
            myPlayerId={effectiveMyPlayerId}
            myRevealEntry={myRevealEntry}
            animatedRoundScore={myRevealEntry?.roundScore ?? 0}
            myScore={myScore}
            roundHistory={roundHistory}
            mapProvider={mapProvider}
            canUseSecondChance={false}
            isSpectator={isSpectator}
            isMatchFinished={isMatchFinished}
            advancingNextRound={advancingNextRound}
            activeMoments={activeMoments}
            canAdvanceRound={canAdvanceRound}
            nextRoundReady={room?.nextRoundReady || null}
            isEliminatedInSurvival={isEliminatedInSurvival}
            hasLeftMatch={hasLeftMatch}
            leavingRoom={leavingRoom}
            isBotOnlyRemaining={Boolean(room.survivalBotAutoplay)}
            fastForwardingBots={fastForwardingBots}
            onFastForwardBots={
              room.mode === 'sobrevivencia' && room.survivalBotAutoplay
                ? () => void handleFastForwardSurvivalBots()
                : undefined
            }
            onEnterSurvivalWait={() => {
              setSurvivalElimChoiceOpen(false)
              setSurvivalWaitingView(true)
              setReveal(null)
            }}
            onStaySpectating={() => {
              setSurvivalElimChoiceOpen(false)
              setSurvivalWaitingView(true)
              setReveal(null)
              toast.info('⏳ Aguardando os demais jogadores terminarem!')
            }}
            onLeaveAfterElimination={() => void handleLeaveRoom('leave')}
            onBackToLobby={handleRequestExit}
            onOpenReviewPhoto={() => setReviewPhotoOpen(true)}
            onUseSecondChance={() => {}}
            onContinue={() => void handleContinue()}
          />

          {/* Review Photo Modal */}
          {reviewPhotoOpen && rc && (
            <div
              className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => setReviewPhotoOpen(false)}
            >
              <div
                className="relative w-full max-w-4xl h-[70dvh] rounded-3xl overflow-hidden border border-white/20 shadow-2xl"
                onClick={e => e.stopPropagation()}
              >
                {rc.isPanorama360 && !rc.isHistoricalMode ? (
                  <GeoPanorama360Stage
                    mediaToken={rc.mediaToken}
                    headingDeg={rc.headingDeg}
                    eventId={rc.eventId}
                    superZoomUnlocked
                    isRevealed
                    elapsedRatio={1}
                    sourceProvider={rc.sourceProvider}
                    imageQuality={imageQuality}
                    hasHdImage={rc.hasHdImage}
                    tileGrid={rc.tileGrid}
                    allowStreetWalk={false}
                    className="w-full h-full"
                  />
                ) : (
                  <GeoDestinationStage
                    mediaToken={rc.mediaToken}
                    secondaryMediaToken={null}
                    hasSecondaryImage={rc.hasSecondaryImage}
                    hasHistoricalImage={rc.hasHistoricalImage}
                    historicalYear={rc.historicalYear}
                    eventId={rc.eventId}
                    isMysteryZoom={false}
                    isHistoricalMode={rc.isHistoricalMode}
                    isAerialMode={rc.isAerialMode}
                    useSecondary={useSecondaryImg}
                    superZoomUnlocked
                    isRevealed
                    elapsedRatio={1}
                    imageQuality={imageQuality}
                    onToggleSecondary={handleToggleSecondaryImg}
                    className="w-full h-full"
                  />
                )}
                <button
                  type="button"
                  onClick={() => setReviewPhotoOpen(false)}
                  className="absolute top-3 right-3 z-20 w-9 h-9 rounded-full bg-slate-950/90 hover:bg-slate-900 border border-white/20 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Fechar foto"
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : room.status === 'finished' ? (
        room.closedBeforeStart ? (
          <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center gap-4 p-6 pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] text-center bg-slate-950">
            <div className="text-5xl">🚪</div>
            <h1 className="text-2xl font-black text-white">Sala encerrada antes do início</h1>
            <p className="text-sm text-slate-400 max-w-md">
              Esta sala foi fechada ou expirou no lobby antes da partida começar. Nenhum ponto ou recompensa foi contabilizado.
            </p>
            <button
              type="button"
              onClick={() => {
                explicitlyLeftRef.current = true
                router.push(withPlayContext('/impacto-play/geo'))
              }}
              className="px-5 py-3 rounded-2xl bg-cyan-500 text-slate-950 font-black text-sm cursor-pointer"
            >
              ← Voltar ao Impacto - Geo
            </button>
          </div>
        ) : room.closedWithoutRounds ? (
          <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center gap-4 p-6 pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] text-center bg-slate-950">
            <div className="text-5xl">🧭</div>
            <h1 className="text-2xl font-black text-white">Partida encerrada sem rodadas concluídas</h1>
            <p className="text-sm text-slate-400 max-w-md">
              Esta partida terminou antes de qualquer palpite ser registrado. Nenhum ponto, medalha ou recompensa foi contabilizado.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handlePlaySameMode()}
                disabled={restarting}
                className="px-5 py-3 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-sm cursor-pointer disabled:opacity-60 transition"
              >
                {restarting ? 'Preparando...' : 'Jogar Novamente'}
              </button>
              <button
                type="button"
                onClick={() => {
                  explicitlyLeftRef.current = true
                  router.push(withPlayContext('/impacto-play/geo'))
                }}
                className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-white font-black text-sm cursor-pointer transition"
              >
                ← Voltar ao Impacto - Geo
              </button>
            </div>
          </div>
        ) : matchSummary || room.finishedSummary ? (
          <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] md:pt-0 md:pb-0">
            <GeoPodiumCeremony
              roomId={room.id}
              mapProvider={mapProvider}
              restarting={restarting}
              rematchInfo={rematchInfo}
              isReadOnly={isCrateReadOnly}
              crateClaimedReward={crateClaimedPayload}
              onOpenCrate={handleOpenCrate}
              onCinematicComplete={handlePodiumCinematicComplete}
              summary={matchSummary || room.finishedSummary}
              myPlayerId={effectiveMyPlayerId}
              onPlayAgain={() => router.push(withPlayContext('/impacto-play/geo'))}
              onPlaySameMode={() => void handlePlaySameMode()}
              onBackToLobby={() => router.push(withPlayContext('/impacto-play/geo'))}
            />
            {(matchSummary || room.finishedSummary).crateEligible &&
              !isCrateReadOnly &&
              !(matchSummary || room.finishedSummary).isSpectatorSummary && (
              <RewardCrateModal
                open={showCrateModal}
                source="geoguess"
                matchId={room.id}
                onClose={handleCloseCrate}
                onRewardClaimed={handleCrateClaimed}
              />
            )}
            {geoAchievementCelebration && geoAchievementCelebration.length > 0 && (
              <RewardAchievementCinematic
                payload={{ achievements: geoAchievementCelebration }}
                onDismiss={() => {
                  setGeoAchievementCelebration(null)
                  const pending = pendingLevelUpRef.current
                  if (pending) {
                    pendingLevelUpRef.current = null
                    launchLevelUp(pending)
                  }
                }}
              />
            )}
          </div>
        ) : finalizingResults && (room.mode === 'corrida_global' || room.mode === 'sobrevivencia') ? (
          <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] md:pt-0 md:pb-0">
            <GeoMatchWaitingScreen
              mode={room.mode === 'corrida_global' ? 'corrida_global' : 'sobrevivencia'}
              room={room}
              myPlayerId={effectiveMyPlayerId}
              myScore={myScore}
              hasLeftMatch={hasLeftMatch}
              isStaffSpectator={isStaffSpectator}
              leavingRoom={leavingRoom}
              finalizingResults
              onBackToLobby={() => {
                explicitlyLeftRef.current = true
                router.push(withPlayContext('/impacto-play/geo'))
              }}
              onLeaveMatch={() => void handleLeaveRoom('leave')}
            />
          </div>
        ) : (
          <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center gap-4 p-6 pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] text-center bg-slate-950">
            <div className="text-5xl">🏁</div>
            <h1 className="text-2xl font-black text-white">Expedição encerrada</h1>
            <p className="text-sm text-slate-400 max-w-md">
              Esta partida já foi finalizada. Volte ao lobby ou inicie uma nova expedição.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void handlePlaySameMode()}
                disabled={restarting}
                className="px-5 py-3 rounded-2xl bg-emerald-500 text-slate-950 font-black text-sm cursor-pointer disabled:opacity-60"
              >
                {restarting ? 'Criando...' : 'Jogar Novamente'}
              </button>
              <button
                type="button"
                onClick={() => router.push(withPlayContext('/impacto-play/geo'))}
                className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-black text-sm cursor-pointer"
              >
                ← Voltar ao Impacto - Geo
              </button>
            </div>
          </div>
        )
      ) : !rc ? (
        <div className="h-[100dvh] w-full overflow-y-auto overflow-x-hidden flex flex-col items-center justify-center gap-4 p-6 pt-[max(52px,calc(env(safe-area-inset-top,0px)+12px))] pb-[max(16px,env(safe-area-inset-bottom,0px))] text-center bg-slate-950">
          <div className="text-5xl">🛰️</div>
          <h1 className="text-2xl font-black text-white">Não foi possível carregar o cenário desta rodada</h1>
          <p className="text-sm text-slate-400 max-w-md">
            O sinal desta rodada não ficou disponível. Tente recarregar a página ou voltar ao lobby.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-3 rounded-2xl bg-cyan-500 text-slate-950 font-black text-sm cursor-pointer"
            >
              Recarregar
            </button>
            <button
              type="button"
              onClick={() => router.push(withPlayContext('/impacto-play/geo'))}
              className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-black text-sm cursor-pointer"
            >
              ← Voltar ao Impacto - Geo
            </button>
          </div>
        </div>
      ) : (
        <div
          data-race={room.mode === 'corrida_global' ? 'true' : undefined}
          className="geo-match-stage fixed inset-0 h-[100dvh] w-full overflow-hidden bg-slate-950"
        >

      {/* 1. FULLSCREEN REAL DESTINATION PHOTO OR 360° STREET VIEW */}
      {rc && rc.isPanorama360 && !rc.isHistoricalMode && !rc.isMysteryZoom ? (
        <GeoPanorama360Stage
          mediaToken={effectiveMediaToken}
          headingDeg={rc.headingDeg}
          eventId={rc.eventId}
          superZoomUnlocked={superZoom}
          isRevealed={false}
          elapsedRatio={elapsedRatio}
          fragmentedInitialBlocks={room.eventEffects?.fragmentedInitialBlocks}
          hasPrevStep={rc.hasPrevStep}
          hasNextStep={rc.hasNextStep}
          stepIndex={rc.stepIndex ?? 0}
          maxSteps={rc.maxSteps ?? 10}
          stepping={stepping}
          sourceProvider={rc.sourceProvider}
          imageQuality={imageQuality}
          hasHdImage={rc.hasHdImage}
          tileGrid={rc.tileGrid}
          allowStreetWalk={room.allowStreetWalk !== false}
          streetGraph={activeStreetGraph}
          loadingStreetGraph={loadingStreetGraph}
          expandingGraph={expandingGraph}
          onRequestExpandGraph={handleExpandStreetGraph}
          onQualityStateChange={setPanoQualityState}
          onStep={dir => void handleStreetStep(dir)}
          onZoomChange={setZoomScale}
          onReady={handleStageReady}
          deferHdUpgrade={showTakeoff}
          onPovEmit={handleLocalPanoPovEmit}
          povRequestNonce={povRequestNonce}
          remotePov={remotePanoPov}
          spectatorFollowLocked={Boolean(isLiveSpectatorMirror && spectatorFollowLocked)}
          onSyncMissingRemoteNode={nodeId => void handleExpandStreetGraph(nodeId)}
          hideTopBadge
          sunAzimuthDeg={activeSunAzimuthDeg}
          compassTopClass={
            room.mode === 'corrida_global'
              ? 'top-[calc(var(--geo-hud-top)+62px)] sm:top-[82px]'
              : 'top-[calc(var(--geo-hud-top)+54px)] sm:top-[74px]'
          }
          clockPausedLabel={
            room.mode === 'corrida_global'
              ? submitting
                ? 'Relógio pausado salvando palpite'
                : !raceClockStarted
                  ? 'Tempo total só começa ao carregar'
                  : 'Relógio pausado até carregar'
              : 'Relógio pausado até carregar'
          }
          className="absolute inset-0 w-full h-full"
        />
      ) : rc ? (
        <GeoDestinationStage
          mediaToken={effectiveMediaToken}
          hasSecondaryImage={rc.hasSecondaryImage}
          hasHistoricalImage={rc.hasHistoricalImage}
          historicalYear={rc.historicalYear}
          eventId={rc.eventId}
          isMysteryZoom={rc.isMysteryZoom}
          isHistoricalMode={rc.isHistoricalMode}
          isAerialMode={rc.isAerialMode}
          useSecondary={effectiveUseSecondaryImg}
          secondaryUnlocked={secondaryUnlocked}
          superZoomUnlocked={superZoom}
          isRevealed={false}
          fullBleed
          hideBottomHint
          hideTopBadge
          sunAzimuthDeg={activeSunAzimuthDeg}
          compassTopClass={
            room.mode === 'corrida_global'
              ? 'top-[calc(var(--geo-hud-top)+62px)] sm:top-[82px]'
              : 'top-[calc(var(--geo-hud-top)+54px)] sm:top-[74px]'
          }
          elapsedRatio={elapsedRatio}
          fragmentedInitialBlocks={room.eventEffects?.fragmentedInitialBlocks}
          imageQuality={imageQuality}
          fitMode={rc.isMysteryZoom || rc.isHistoricalMode ? 'cover' : 'contain'}
          onZoomChange={setZoomScale}
          onToggleSecondary={handleToggleSecondaryImg}
          onReady={handleStageReady}
          onPovEmit={handleLocalPhotoPovEmit}
          povRequestNonce={povRequestNonce}
          remotePov={remotePhotoPov}
          spectatorFollowLocked={Boolean(isLiveSpectatorMirror && spectatorFollowLocked)}
          clockPausedLabel={
            room.mode === 'corrida_global'
              ? submitting
                ? 'Relógio pausado salvando palpite'
                : !raceClockStarted
                  ? 'Tempo total só começa ao carregar'
                  : 'Relógio pausado até carregar'
              : 'Relógio pausado até carregar'
          }
          className="absolute inset-0 w-full h-full"
        />
      ) : null}

      {/* Persistent Atmospheric Event FX Layer */}
      <GeoEventAtmosphereLayer
        eventId={rc?.eventId || null}
        elapsedRatio={elapsedRatio}
        elapsedSec={roundElapsedSec}
        roundDurationSec={Number(room?.roundDurationSec || 60) + extraSeconds}
        eventContinent={rc?.eventContinent || null}
        isRevealed={Boolean(reveal)}
        signalPulseNonce={signalPulseNonce}
      />

      {/* Full-Screen 10s Urgent Red Countdown Overlay */}
      <GeoUrgentCountdownOverlay
        active={urgentCountdownState.active}
        secondsLeft={urgentCountdownState.secondsLeft}
      />

      {/* Centered Movement Rule Notice at Match Start */}
      <GeoMovementRuleNotice
        visible={moveRuleNoticeOpen}
        canMove={canMoveInStage}
        is360Stage={is360Stage}
        isMysteryZoom={Boolean(rc?.isMysteryZoom)}
        isHistoricalMode={Boolean(rc?.isHistoricalMode)}
        durationMs={moveNoticeDurationMs}
        onDismiss={handleDismissMoveRuleNotice}
      />

      {/* Mobile-only top status bar scrim (keeps clock/5G/battery crisp over bright sky panoramas) */}
      <div
        aria-hidden="true"
        className={`sm:hidden pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(var(--geo-hud-top)+58px)] bg-gradient-to-b ${
          is360Stage
            ? 'from-slate-950/75 via-slate-950/35 to-transparent'
            : 'from-slate-950/35 via-slate-950/12 to-transparent'
        }`}
      />

      {/* 2. TOP FLOATING HUD */}
      <header
        style={{ top: 'var(--geo-hud-top)' }}
        className="absolute inset-x-2.5 sm:inset-x-3 z-20 flex flex-col gap-2 pointer-events-none"
      >
        {/* Main 3-Zone Top Bar (collision-free grid with centered clock aligned to compass caret) */}
        <div className="relative min-h-[42px] sm:min-h-[48px] grid grid-cols-[minmax(2.25rem,1fr)_auto_1fr] sm:grid-cols-[minmax(0,1fr)_auto_1fr] items-center gap-1.5 sm:gap-2">
          {/* Top-Left: Exit + Mode + Verification */}
          <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto min-w-0 justify-self-start">
            <button
              type="button"
              onClick={handleRequestExit}
              className="w-9 h-9 rounded-xl bg-slate-950/85 hover:bg-slate-900 border border-white/15 text-white flex items-center justify-center shadow-xl backdrop-blur-md cursor-pointer shrink-0"
              aria-label="Voltar ao lobby"
            >
              <ArrowLeft size={16} />
            </button>

            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/82 border border-white/15 text-xs font-black text-white backdrop-blur-md shadow-xl min-w-0 max-w-full overflow-hidden">
              <span className="shrink-0">{room.modeDef?.emoji}</span>
              <span className="truncate">{room.modeDef?.name}</span>
              {room.teacherThemeLabel && (
                <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-100 text-[9px] font-black truncate max-w-[140px]">
                  🎓 {room.teacherThemeLabel}
                </span>
              )}
            </div>

            {isPostGuessSpectating && (
              <span className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-cyan-950/88 border border-cyan-400/50 text-cyan-100 text-[10px] font-black backdrop-blur-md shadow-xl">
                <Eye size={11} className="text-cyan-300 shrink-0" />
                <span className="truncate max-w-[160px] sm:max-w-none">
                  🔒 Palpite travado · Assistindo {activeSpectateHuman ? activeSpectateHuman.playerName.split(' ')[0] : 'ao vivo'}
                </span>
              </span>
            )}

            {isSpectator && !isPostGuessSpectating && room.status === 'playing' && !reveal && (
              <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-950/85 border border-amber-400/45 text-amber-200 text-[10px] font-black backdrop-blur-md shadow-xl">
                <Eye size={11} />
                {isStaffSpectator ? 'Modo Espectador' : 'Somente Leitura'}
              </span>
            )}

            {connectedSpectators.length > 0 && !isSpectator && room.status === 'playing' && !reveal && (
              <span
                title={`Espectadores ao vivo: ${connectedSpectators.map(s => s.playerName).join(', ')}`}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950/80 border border-amber-400/35 text-amber-200 text-[10px] font-bold backdrop-blur-md shadow-xl tabular-nums"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                <Eye size={11} aria-hidden="true" />
                <span>{connectedSpectators.length}</span>
              </span>
            )}

            {rc && (
              <span className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-950/80 border border-cyan-400/40 text-cyan-200 text-[10px] font-black backdrop-blur-md shadow-xl">
                <ShieldCheck size={11} />
                {rc.isPanorama360 && !rc.isHistoricalMode && !rc.isMysteryZoom
                  ? `360° • ${rc.sourceProvider === 'mapillary' ? 'Mapillary' : 'Panoramax'}`
                  : 'Foto Real'}
                {rc.isPanorama360 && !rc.isHistoricalMode && !rc.isMysteryZoom ? (
                  panoQualityState === 'hd' ? (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[9px] leading-none">
                      {imageQuality === 'ultra' ? 'Ultra' : 'HD'}
                    </span>
                  ) : panoQualityState === 'upgrading' ? (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[9px] leading-none animate-pulse">
                      HD…
                    </span>
                  ) : imageQuality === 'eco' ? (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-md bg-slate-500/25 border border-slate-400/40 text-slate-300 text-[9px] leading-none">
                      SD
                    </span>
                  ) : null
                ) : null}
              </span>
            )}
          </div>

          {/* Top-Center: True-Centered Ultra-Modern Animated Chronometer Capsule */}
          <div className="pointer-events-auto relative z-10 justify-self-center flex flex-col items-center shrink-0">
          {urgentCountdownState.active ? (
            <GeoUrgentClockReplacement
              secondsLeft={urgentCountdownState.secondsLeft}
              isRaceMode={room.mode === 'corrida_global'}
            />
          ) : room.mode === 'corrida_global' ? (() => {
            const raceSecVal = raceRemainingSec ?? Number(room.raceTotalTimeSec || 180)
            const racePct = Math.max(
              0,
              Math.min(100, Math.round((raceSecVal / Math.max(1, Number(room.raceTotalTimeSec || 180))) * 100))
            )
            const isRaceUrgent = !isRaceClockPausedForUi && raceSecVal <= 20
            const isRaceWarn = !isRaceClockPausedForUi && !isRaceUrgent && raceSecVal <= 45
            const stateKey = isRaceClockPausedForUi ? 'paused' : isRaceUrgent ? 'urgent' : isRaceWarn ? 'warning' : 'normal'
            return (
              <div
                data-state={stateKey}
                title={
                  isRaceClockPausedForUi
                    ? submitting
                      ? 'Relógio pausado enquanto salva seu palpite'
                      : 'Relógio pausado até carregar o cenário'
                    : undefined
                }
                className={`geo-clock-capsule min-w-[112px] sm:min-w-[182px] rounded-2xl border backdrop-blur-xl overflow-hidden transition-colors duration-300 ${
                  isRaceClockPausedForUi
                    ? 'bg-slate-950/90 border-amber-400/55'
                    : isRaceUrgent
                      ? 'bg-gradient-to-b from-rose-950/95 via-slate-950/95 to-rose-950/90 border-rose-400/80'
                      : isRaceWarn
                        ? 'bg-gradient-to-b from-amber-950/80 via-slate-950/92 to-slate-950/95 border-amber-400/60'
                        : 'bg-gradient-to-b from-slate-900/92 via-slate-950/90 to-sky-950/85 border-sky-400/55'
                }`}
              >
                <div className="px-2.5 sm:px-4 pt-1 pb-1.5 flex flex-col items-center">
                  <span
                    className={`text-[7px] sm:text-[8px] font-black uppercase tracking-[0.18em] sm:tracking-[0.22em] leading-none ${
                      isRaceClockPausedForUi
                        ? 'text-amber-300'
                        : isRaceUrgent
                          ? 'text-rose-300'
                          : isRaceWarn
                            ? 'text-amber-300'
                            : 'text-sky-300'
                    }`}
                  >
                    {isRaceClockPausedForUi ? 'Tempo Pausado' : 'Tempo Total'}
                  </span>
                  <div className="flex items-center justify-center gap-1.5 sm:gap-2 mt-0.5">
                    {isRaceClockPausedForUi ? (
                      <Pause size={14} className="text-amber-300 shrink-0" />
                    ) : (
                      <GeoLiveClockDial
                        tone={isRaceUrgent ? 'rose' : isRaceWarn ? 'amber' : 'sky'}
                        urgent={isRaceUrgent}
                      />
                    )}
                    <span
                      key={isRaceUrgent ? Math.ceil(raceSecVal) : 'race-steady'}
                      className={`text-lg sm:text-2xl font-black font-mono tabular-nums leading-none tracking-tight ${
                        isRaceUrgent ? 'geo-clock-digit-tick text-rose-100 drop-shadow-[0_0_12px_rgba(244,63,94,0.8)]' :
                        isRaceClockPausedForUi
                          ? 'text-amber-100'
                          : isRaceWarn
                            ? 'text-amber-100'
                            : 'text-white drop-shadow-[0_0_10px_rgba(56,189,248,0.4)]'
                      }`}
                    >
                      {formatClockMMSS(raceSecVal)}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 bg-white/10 w-full relative overflow-hidden">
                  <div
                    className={`geo-clock-bar-sheen h-full transition-all duration-300 relative ${
                      isRaceClockPausedForUi
                        ? 'bg-gradient-to-r from-amber-500/80 to-amber-300/90'
                        : isRaceUrgent
                          ? 'bg-gradient-to-r from-rose-600 via-rose-400 to-orange-300 shadow-[0_0_12px_rgba(244,63,94,0.85)]'
                          : isRaceWarn
                            ? 'bg-gradient-to-r from-amber-500 to-yellow-300'
                            : 'bg-gradient-to-r from-sky-500 via-cyan-400 to-emerald-400 shadow-[0_0_12px_rgba(34,211,238,0.75)]'
                    }`}
                    style={{ width: `${racePct}%` }}
                  >
                    {!isRaceClockPausedForUi && racePct > 4 && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                      />
                    )}
                  </div>
                </div>
              </div>
            )
          })() : (() => {
            const displayRemSec = isPostGuessSpectating
              ? (typeof activeSpectatePov?.remainingSec === 'number'
                  ? activeSpectatePov.remainingSec
                  : remainingSec)
              : remainingSec
            const isTimerPausedUI = !isPostGuessSpectating && (!isRoundClockActive || submitting)
            const isUrgent = !isTimerPausedUI && displayRemSec <= 10
            const isWarn = !isTimerPausedUI && !isUrgent && displayRemSec <= 20
            const pct = isTimerPausedUI
              ? 100
              : Math.max(
                  0,
                  Math.min(
                    100,
                    Math.round(
                      (displayRemSec / Math.max(1, Number(room.roundDurationSec || 60) + extraSeconds)) * 100
                    )
                  )
                )
            const stateKey = isTimerPausedUI ? 'paused' : isUrgent ? 'urgent' : isWarn ? 'warning' : 'normal'
            return (
            <div
              data-state={stateKey}
              title={isTimerPausedUI ? 'Aguardando carregar cenário para iniciar o relógio' : undefined}
              className={`geo-clock-capsule min-w-[100px] sm:min-w-[160px] rounded-2xl border backdrop-blur-xl overflow-hidden transition-colors duration-300 ${
                isTimerPausedUI
                  ? 'bg-slate-950/88 border-cyan-400/45'
                  : isUrgent
                    ? 'bg-gradient-to-b from-rose-950/95 via-slate-950/95 to-rose-950/90 border-rose-400/80'
                    : isWarn
                      ? 'bg-gradient-to-b from-amber-950/80 via-slate-950/92 to-slate-950/95 border-amber-400/60'
                      : 'bg-gradient-to-b from-slate-900/92 via-slate-950/90 to-cyan-950/75 border-cyan-400/45'
              }`}
            >
              <div className="px-2.5 sm:px-4 py-1.5 sm:py-2 flex items-center justify-center gap-1.5 sm:gap-2">
                {isTimerPausedUI ? (
                  <Loader2 size={15} className="animate-spin text-cyan-300 shrink-0" />
                ) : (
                  <GeoLiveClockDial
                    tone={isUrgent ? 'rose' : isWarn ? 'amber' : 'cyan'}
                    urgent={isUrgent}
                  />
                )}
                <span
                  key={isUrgent ? Math.ceil(displayRemSec) : 'std-steady'}
                  className={`text-lg sm:text-2xl font-black font-mono tabular-nums leading-none tracking-tight ${
                    isUrgent
                      ? 'geo-clock-digit-tick text-rose-100 drop-shadow-[0_0_12px_rgba(244,63,94,0.85)]'
                      : isTimerPausedUI
                        ? 'text-cyan-100'
                        : isWarn
                          ? 'text-amber-100 drop-shadow-[0_0_10px_rgba(251,191,36,0.45)]'
                          : 'text-white drop-shadow-[0_0_10px_rgba(34,211,238,0.45)]'
                  }`}
                >
                  {formatClockMMSS(displayRemSec)}
                </span>
              </div>
              <div className="h-1.5 bg-white/10 w-full relative overflow-hidden">
                <div
                  className={`geo-clock-bar-sheen h-full transition-all duration-300 relative ${
                    isTimerPausedUI
                      ? 'bg-gradient-to-r from-cyan-500/75 to-sky-300/80'
                      : isUrgent
                        ? 'bg-gradient-to-r from-rose-600 via-rose-400 to-orange-300 shadow-[0_0_12px_rgba(244,63,94,0.85)]'
                        : isWarn
                          ? 'bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 shadow-[0_0_10px_rgba(245,158,11,0.7)]'
                          : 'bg-gradient-to-r from-cyan-400 via-teal-400 to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.75)]'
                  }`}
                  style={{ width: `${pct}%` }}
                >
                  {!isTimerPausedUI && pct > 4 && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                    />
                  )}
                </div>
              </div>
            </div>
            )
          })()}

          {timeBoostFlash && (
            <span className="absolute top-full left-1/2 -translate-x-1/2 mt-1 whitespace-nowrap z-30 px-2.5 py-0.5 rounded-full bg-sky-500/90 text-slate-950 text-[10px] font-black shadow-lg animate-bounce">
              ⏳ +15s ADICIONADOS!
            </span>
          )}
          </div>

          {/* Top-Right: Iconic GeoGuessr Scoreboard Card + Audio */}
          <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto justify-self-end shrink-0">
            <div className="min-h-[36px] sm:min-h-[44px] rounded-2xl bg-slate-950/85 border border-white/15 backdrop-blur-md shadow-2xl px-2 py-1 sm:px-4 sm:py-2 flex items-center gap-1.5 sm:gap-4">
              {room.unlimitedRounds ? (
                <div className="hidden md:block text-right">
                  <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Destinos</div>
                  <div className="flex items-center gap-1 justify-end mt-1">
                    {roundHistory.filter(rh => rh.completed).slice(-5).map(rh => (
                      <span
                        key={rh.roundIndex}
                        title={`Destino ${rh.roundIndex + 1}: ${rh.roundScore} pts`}
                        className={`w-2 h-2 rounded-full ${rh.timedOut ? 'bg-rose-400' : 'bg-emerald-400'}`}
                      />
                    ))}
                    <span className="text-[10px] font-black text-cyan-200 tabular-nums ml-0.5">
                      {roundHistory.filter(rh => rh.completed).length}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="hidden md:block text-right">
                  <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Rodadas</div>
                  <div className="flex items-center gap-1 justify-end mt-1">
                    {roundHistory.map(rh => (
                      <span
                        key={rh.roundIndex}
                        title={`Rodada ${rh.roundIndex + 1}: ${rh.completed ? `${rh.roundScore} pts` : 'Pendente'}`}
                        className={`w-2 h-2 rounded-full ${
                          rh.roundIndex === room.currentRound
                            ? 'bg-cyan-300 ring-2 ring-cyan-300/40'
                            : rh.completed
                              ? rh.timedOut
                                ? 'bg-rose-400'
                                : 'bg-emerald-400'
                              : 'bg-white/20'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="text-right">
                <div className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400">
                  {room.mode === 'corrida_global' ? 'Dest' : 'Rod'}
                </div>
                <div className="text-[11px] sm:text-sm font-black text-white tabular-nums leading-tight">
                  {room.mode === 'corrida_global'
                    ? `#${room.currentRound + 1}`
                    : room.unlimitedRounds
                      ? `${room.currentRound + 1}∞`
                      : `${room.currentRound + 1}/${room.roundCount}`}
                </div>
              </div>

              <div className="w-px h-6 sm:h-7 bg-white/15" />

              {room.mode === 'corrida_global' && room.raceScoreHidden ? (
                <div className="text-right">
                  <div className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400">Feitos</div>
                  <div className="text-[11px] sm:text-sm font-black text-sky-300 tabular-nums leading-tight flex items-center justify-end gap-1">
                    <span>✓ {roundHistory.filter(rh => rh.completed).length}</span>
                    <span className="hidden sm:inline text-[9px] text-slate-400 font-bold">· 🔒 Fim</span>
                  </div>
                </div>
              ) : (
                <div className="text-right">
                  <div className="text-[8px] sm:text-[9px] font-black uppercase tracking-wider text-slate-400">Pts</div>
                  <div className="text-[11px] sm:text-sm font-black text-emerald-300 tabular-nums leading-tight flex items-center justify-end gap-1">
                    {rc?.eventId && getGeoEventScoreMultiplier(rc.eventId, room.eventEffects) > 1 && (
                      <span className="px-1 py-0.5 rounded bg-amber-400/25 border border-amber-300/70 text-[8px] sm:text-[9px] font-black text-amber-200">
                        {String(getGeoEventScoreMultiplier(rc.eventId, room.eventEffects)).replace('.', ',')}×
                      </span>
                    )}
                    <span>
                      {myScore.toLocaleString('pt-BR')}
                      {!room.unlimitedRounds && (
                        <span className="hidden sm:inline text-[10px] text-slate-400 font-bold">
                          {' '}/ {maxPossibleScore.toLocaleString('pt-BR')}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              )}

              {room.mode === 'corrida_global' && Array.isArray(room.liveRaceBoard) ? (() => {
                const myBoardIdx = room.liveRaceBoard.findIndex((r: any) => r.playerId === effectiveMyPlayerId)
                if (myBoardIdx < 0) return null
                return (
                  <>
                    <div className="w-px h-7 bg-white/15 hidden sm:block" />
                    <div className="hidden sm:flex items-center gap-1 text-xs font-black text-amber-200 tabular-nums">
                      <Trophy size={13} className="text-amber-300" /> #{myBoardIdx + 1}
                    </div>
                  </>
                )
              })() : !isSolo && (
                <>
                  <div className="w-px h-7 bg-white/15 hidden sm:block" />
                  <div className="hidden sm:flex items-center gap-1 text-xs font-black text-cyan-200 tabular-nums">
                    <Users size={13} /> {room.participants?.length}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (musicTrack === 'silencio') {
                  toast.info('A música de fundo foi desativada pelo administrador.')
                  return
                }
                const next = !musicMuted
                setMusicMuted(next)
                setGeoMusicMuted(next)
                if (!next) startGeoMusic('explore', musicTrack)
              }}
              className="w-9 h-9 rounded-xl bg-slate-950/85 hover:bg-slate-900 border border-white/15 flex items-center justify-center cursor-pointer backdrop-blur-md shadow-xl shrink-0"
              aria-label={musicTrack === 'silencio' ? 'Trilha sonora desativada nas configurações' : 'Alternar música'}
              title={musicTrack === 'silencio' ? 'Trilha sonora desativada nas configurações' : undefined}
            >
              {musicMuted || musicTrack === 'silencio' ? (
                <VolumeX size={15} className="text-slate-400" />
              ) : (
                <Volume2 size={15} className="text-cyan-300" />
              )}
            </button>
          </div>
        </div>

        {/* Sub-HUD Row: Event Banner, Live Race Board, Second Chance Feedback & Clues (never collides with timer or compass) */}
        <div
          className={`flex flex-col items-start gap-2 pointer-events-none max-w-[calc(100vw-20px)] lg:max-w-[min(300px,calc(50vw-235px))] ${
            room.mode === 'corrida_global'
              ? 'mt-[64px] sm:mt-[66px] lg:mt-0'
              : 'mt-[56px] sm:mt-[58px] lg:mt-0'
          }`}
        >
          {isPostGuessSpectating && (
            <span className="lg:hidden pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-cyan-950/88 border border-cyan-400/50 text-cyan-100 text-[10px] font-black backdrop-blur-md shadow-xl">
              <Eye size={11} className="text-cyan-300 shrink-0" />
              <span className="truncate max-w-[220px]">
                🔒 Palpite travado · Assistindo {activeSpectateHuman ? activeSpectateHuman.playerName.split(' ')[0] : 'ao vivo'}
              </span>
            </span>
          )}

          {room.mode === 'sobrevivencia' && (
            <span className="pointer-events-auto px-2.5 py-0.5 rounded-full bg-orange-500/25 border border-orange-400/55 text-orange-100 text-[10px] font-black inline-flex items-center gap-1 shadow-lg backdrop-blur-md">
              <Flame size={10} /> {room.aliveTotalCount ?? (room.participants || []).length} Vivos
            </span>
          )}

          {rc?.eventId && (
            <div className="pointer-events-auto scale-[0.82] sm:scale-90 origin-top-left">
              <GeoEventBanner eventId={rc.eventId} />
            </div>
          )}

          {/* Expedição Continental revealed badge */}
          {rc?.eventId === 'expedicao_continental' && rc?.eventContinent && (
            <div className="pointer-events-auto px-3 py-1 rounded-2xl bg-emerald-950/90 border border-emerald-400/60 text-[11px] font-black text-emerald-100 shadow-lg backdrop-blur-md">
              🧩 Continente: {rc.eventContinent}
            </div>
          )}

          {/* Progressive Timed Clues (Sinal Intermitente 10/20/30s & Chefão Geográfico) */}
          {(rc?.eventId === 'sinal_intermitente' || rc?.eventId === 'chefao_geografico') &&
            eventTimedCluesList.length > 0 && (
              <div
                className={`pointer-events-auto rounded-2xl border p-2.5 backdrop-blur-xl shadow-xl space-y-2 max-w-[calc(100vw-24px)] sm:max-w-xs ${
                  rc.eventId === 'chefao_geografico'
                    ? 'bg-slate-950/92 border-amber-400/60'
                    : 'bg-slate-950/92 border-sky-400/55'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider">
                  <span
                    className={
                      rc.eventId === 'chefao_geografico' ? 'text-amber-300' : 'text-sky-300'
                    }
                  >
                    {rc.eventId === 'chefao_geografico' ? '👑 Dossiês do Chefão' : '📡 Sinais'}
                  </span>
                  {nextTimedClue ? (
                    <span className="text-slate-300 tabular-nums font-bold normal-case">
                      Próx. em {Math.max(1, nextTimedClue.atSec - roundElapsedSec)}s
                    </span>
                  ) : (
                    <span className="text-emerald-300 font-bold normal-case">Completos</span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {eventTimedCluesList.map((tc, i) => {
                    const unlocked = roundElapsedSec >= tc.atSec
                    return (
                      <span
                        key={tc.atSec}
                        className={`flex-1 text-center px-1.5 py-0.5 rounded-lg text-[9px] font-black tabular-nums border ${
                          unlocked
                            ? rc.eventId === 'chefao_geografico'
                              ? 'bg-amber-500/25 border-amber-300/65 text-amber-100'
                              : 'bg-sky-500/25 border-sky-300/65 text-sky-100'
                            : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        {unlocked ? '●' : '○'} {rc.eventId === 'chefao_geografico' ? `I`.repeat(i + 1) : `${tc.atSec}s`}
                      </span>
                    )
                  })}
                </div>

                {unlockedTimedClues.length > 0 && (
                  <div className="space-y-1.5 max-h-[24dvh] overflow-y-auto pr-0.5">
                    {unlockedTimedClues.map(tc => (
                      <div
                        key={`unlocked-${tc.atSec}`}
                        className="px-2 py-1.5 rounded-xl bg-white/[0.06] border border-white/10 text-[10px] leading-snug text-slate-100"
                      >
                        <div className="font-black text-[9px] uppercase tracking-wider text-slate-300 mb-0.5">
                          {tc.emoji} {tc.phaseLabel}
                        </div>
                        <p className="font-semibold">{tc.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

          {/* Global Race Collapsible Live Scoreboard */}
          {room.mode === 'corrida_global' && Array.isArray(room.liveRaceBoard) && (
            <div className="pointer-events-auto w-[168px] sm:w-[208px]">
              <button
                type="button"
                onClick={() => setRaceBoardOpen(v => !v)}
                className={`w-full px-3 py-1.5 bg-slate-950/88 border border-sky-400/40 text-[10px] font-black uppercase tracking-wider text-sky-200 flex items-center justify-between gap-2 backdrop-blur-md cursor-pointer ${
                  raceBoardOpen ? 'rounded-t-2xl' : 'rounded-2xl'
                }`}
              >
                <span className="flex items-center gap-1"><Trophy size={11} /> Ao Vivo</span>
                <span>{raceBoardOpen ? '−' : '+'}</span>
              </button>
              {raceBoardOpen && (
                <div className="rounded-b-2xl bg-slate-950/88 border-x border-b border-sky-400/35 p-2 space-y-1 backdrop-blur-md max-h-40 sm:max-h-48 overflow-y-auto">
                  {room.liveRaceBoard.slice(0, 6).map((row: any, idx: number) => (
                    <div
                      key={row.playerId}
                      className={`px-2 py-1 rounded-lg text-[10px] flex items-center justify-between gap-2 ${
                        row.playerId === effectiveMyPlayerId
                          ? 'bg-sky-500/25 text-white font-black'
                          : 'text-slate-300 font-bold'
                      }`}
                    >
                      <span className="truncate">
                        {idx + 1}º {row.playerName.split(' ')[0]}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        {room.raceScoreHidden || row.scoreHidden ? (
                          <span className="text-[10px] font-black text-sky-300">
                            {Number(row.roundsCompleted || 0)} dest.
                          </span>
                        ) : (
                          <>
                            <span className="text-[9px] font-semibold text-slate-400">
                              {Number(row.roundsCompleted || 0)}r
                            </span>
                            <span className="text-emerald-300">
                              {Number(row.totalScore || 0).toLocaleString('pt-BR')}
                            </span>
                          </>
                        )}
                      </span>
                    </div>
                  ))}
                  {room.raceScoreHidden && (
                    <div className="pt-1 border-t border-white/10 text-[9px] font-bold text-slate-400 text-center">
                      🔒 Pontos revelados ao fim do tempo
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Stacked Tactical Power Clue Cards */}
          {revealedClues.length > 0 && (
            <div className="pointer-events-auto flex flex-col gap-1.5 max-w-[calc(100vw-24px)] sm:max-w-xs max-h-[34dvh] sm:max-h-none overflow-y-auto">
              {revealedClues.map((clue, idx) => {
                const pDef = GEOGUESS_POWERS[clue.powerId]
                return (
                  <div
                    key={`${clue.powerId}-${idx}`}
                    className="px-3 py-2 rounded-2xl bg-slate-950/90 border text-[11px] text-slate-100 leading-snug backdrop-blur-xl shadow-xl space-y-1"
                    style={{ borderColor: `${pDef?.color || '#22d3ee'}66` }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-[10px] uppercase tracking-wider inline-flex items-center gap-1" style={{ color: pDef?.color || '#22d3ee' }}>
                        <span>{pDef?.emoji}</span>
                        <span>{pDef?.shortName}</span>
                      </span>
                    </div>
                    {clue.climateClue ? (
                      <div className="flex flex-wrap gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-100 text-[10px] font-bold">
                          🌡️ {clue.climateClue.climate}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-100 text-[10px] font-bold">
                          🌿 {clue.climateClue.biome}
                        </span>
                      </div>
                    ) : clue.dnaClue ? (
                      <div className="flex flex-wrap gap-1">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-100 text-[10px] font-bold">
                          ⛰️ {clue.dnaClue.relief}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-100 text-[10px] font-bold">
                          👥 {clue.dnaClue.populationDensity}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-100 text-[10px] font-bold">
                          🌿 {clue.dnaClue.vegetation}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-100 text-[10px] font-bold">
                          🗣️ {clue.dnaClue.language}
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-100 text-[10px] font-bold">
                          💰 {clue.dnaClue.currency}
                        </span>
                      </div>
                    ) : clue.ghostDistance ? (
                      <div className="space-y-0.5">
                        <div className="font-black text-violet-200 text-xs tabular-nums">
                          👻 {clue.ghostDistance.label}
                        </div>
                        <div className="text-[10px] text-slate-300 font-semibold">
                          Faixa aproximada — sem indicação de direção.
                        </div>
                      </div>
                    ) : clue.solarClue ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 rounded-xl bg-amber-950/45 border border-amber-400/35 px-2 py-1.5">
                          <svg width="64" height="36" viewBox="0 0 64 36" className="shrink-0" aria-hidden="true">
                            <path
                              d="M 6 29 A 26 26 0 0 1 58 29"
                              fill="none"
                              stroke="rgba(253,224,71,0.5)"
                              strokeWidth="1.6"
                              strokeDasharray="3 2"
                            />
                            <line x1="2" y1="29" x2="62" y2="29" stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" />
                            <text x="4" y="35" fill="#cbd5e1" fontSize="6" fontWeight="900">
                              {clue.solarClue.skyArcMode === 'north' ? 'S' : clue.solarClue.skyArcMode === 'south' ? 'N' : 'L'}
                            </text>
                            <text x="55" y="35" fill="#fbbf24" fontSize="6" fontWeight="900">
                              {clue.solarClue.skyArcMode === 'north' ? 'N' : clue.solarClue.skyArcMode === 'south' ? 'S' : 'O'}
                            </text>
                            {(() => {
                              const n = clue.solarClue.elevationNorm
                              const sx = clue.solarClue.skyArcMode === 'zenith' ? 32 : 32 + (1 - n * 0.55) * 18
                              const sy = 29 - Math.max(7, n * 22)
                              return (
                                <>
                                  <line x1={sx} y1={sy} x2="32" y2="29" stroke="rgba(251,191,36,0.45)" strokeWidth="1" strokeDasharray="2 2" />
                                  <circle cx={sx} cy={sy} r="5.5" fill="rgba(251,191,36,0.32)" />
                                  <circle cx={sx} cy={sy} r="3.4" fill="#fde047" />
                                </>
                              )
                            })()}
                          </svg>
                          <div className="min-w-0 leading-tight space-y-0.5">
                            <div className="text-[10.5px] font-black text-amber-200 truncate">
                              ☀️ {clue.solarClue.dominantDirection}
                            </div>
                            <div className="text-[9.5px] font-bold text-slate-300 truncate">
                              🕶️ Sombra: {clue.solarClue.shadowDirection}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <span className="px-1.5 py-0.5 rounded bg-yellow-500/20 text-yellow-100 text-[9.5px] font-bold">
                            📐 {clue.solarClue.elevationBand}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-100 text-[9.5px] font-bold">
                            🌍 {clue.solarClue.thermalZone}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-100 text-[9.5px] font-bold">
                            {clue.solarClue.livePhaseEmoji} {clue.solarClue.livePhaseLabel}
                            {!clue.solarClue.isNightNow ? ` (${clue.solarClue.liveDirectionPt})` : ''}
                          </span>
                        </div>
                        <p className="text-[9.5px] text-amber-100/85 font-semibold leading-snug">
                          {clue.solarClue.detectiveTip}
                        </p>
                      </div>
                    ) : clue.trafficClue ? (
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-black border ${
                            clue.trafficClue.drivingSide === 'left'
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                              : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-100'
                          }`}
                        >
                          🚗 {clue.trafficClue.drivingSideLabel}
                        </span>
                        <p className="text-[10px] text-slate-100 font-semibold leading-snug">
                          🛑 {clue.trafficClue.signFeature}
                        </p>
                      </div>
                    ) : (
                      <div className="font-semibold text-cyan-100">{clue.message}</div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </header>

      {/* 3. BOTTOM-LEFT: Floating Powers Popover (next to Stage Zoom pill) + Coop Chat */}
      <div
        className={`absolute bottom-[calc(var(--geo-hud-bottom)+52px)] left-3 sm:bottom-[var(--geo-hud-bottom)] z-30 flex items-end gap-2 ${
          (() => {
            const is360Active = Boolean(
              rc && rc.isPanorama360 && !rc.isHistoricalMode && !rc.isMysteryZoom
            )
            if (is360Active) {
              const hasWalkControls =
                room.allowStreetWalk !== false &&
                Boolean(
                  (activeStreetGraph && Object.keys(activeStreetGraph.nodes).length > 1) ||
                    loadingStreetGraph ||
                    rc?.hasPrevStep ||
                    rc?.hasNextStep
                )
              if (hasWalkControls) return 'sm:left-[344px]'
              if (room.allowStreetWalk === false) return 'sm:left-[252px]'
              return 'sm:left-[184px]'
            }
            if (rc?.hasSecondaryImage && secondaryUnlocked) return 'sm:left-[256px]'
            return 'sm:left-[184px]'
          })()
        }`}
      >
        {!isEffectiveSpectator && !isPostGuessSpectating && room.powersEnabled && (() => {
          const effectiveAllowedPowers: GeoPowerId[] = Array.isArray(room.allowedPowers)
            ? allowedPowers.length > 0
              ? (room.allowedPowers as GeoPowerId[]).filter(p => allowedPowers.includes(p))
              : (room.allowedPowers as GeoPowerId[])
            : allowedPowers
          return effectiveAllowedPowers.length > 0 || !Array.isArray(room.allowedPowers) ? (
            <GeoPowersBar
              energy={room.myEnergy ?? 6}
              maxEnergy={room.maxEnergy}
              powerEffects={room.powerEffects}
              allowedPowers={effectiveAllowedPowers}
              usedCounts={room.myPowersUsedCount || {}}
              activePowers={activePowers}
              loadingPowerId={loadingPower}
              disabled={submitting}
              floating
              hasPin={Boolean(selectedPin)}
              isGlobalRace={room.mode === 'corrida_global'}
              activeEventId={rc?.eventId || null}
              onActivate={handleActivatePower}
            />
          ) : null
        })()}

        {room.modeDef?.isCooperative && (
          <div className="relative">
            {coopOpen && (
              <div className="absolute bottom-full left-0 mb-2 w-72 rounded-2xl bg-slate-950/95 border border-teal-400/40 p-3 shadow-2xl space-y-2 backdrop-blur-xl">
                <div className="flex items-center justify-between text-[10px] font-black uppercase text-teal-300">
                  <span className="flex items-center gap-1"><MessageSquare size={11} /> {room.myTeam || 'Equipe Azul'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      coopOpenRef.current = false
                      setCoopOpen(false)
                    }}
                    className="cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                </div>
                {Object.values(teamPinProposals).length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {Object.values(teamPinProposals).map(tp => (
                      <button
                        key={tp.playerId}
                        type="button"
                        onClick={() => {
                          setSelectedPin({ lat: tp.lat, lng: tp.lng })
                          geoSfx.pinDrop()
                          toast.success(`Pin de ${tp.playerName} copiado!`)
                        }}
                        className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 text-[10px] font-black text-amber-100 cursor-pointer transition"
                      >
                        📍 Copiar pin de {tp.playerName.split(' ')[0]}
                      </button>
                    ))}
                  </div>
                )}
                <div className="max-h-28 overflow-y-auto space-y-1 text-[11px]">
                  {coopMessages.map(m => (
                    <div key={m.id} className="text-slate-200">
                      <strong className="text-teal-300">{m.playerName}:</strong> {m.text}
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendCoopMsg} className="flex gap-1.5">
                  <input
                    type="text"
                    value={coopText}
                    onChange={e => setCoopText(e.target.value)}
                    placeholder="Discuta pistas..."
                    className="flex-1 rounded-xl bg-slate-900 border border-white/15 text-white placeholder:text-slate-400 px-2.5 py-1.5 text-xs focus:border-teal-400 focus:outline-none"
                  />
                  <button type="submit" className="px-2.5 rounded-xl bg-teal-500 text-slate-950 font-black cursor-pointer">
                    <Send size={13} />
                  </button>
                </form>
              </div>
            )}
            <button
              type="button"
              onClick={() =>
                setCoopOpen(v => {
                  const next = !v
                  coopOpenRef.current = next
                  if (next) setCoopUnread(0)
                  return next
                })
              }
              className="relative px-3 py-2 rounded-2xl bg-slate-950/88 border border-teal-400/45 text-teal-200 text-xs font-black flex items-center gap-1.5 shadow-xl backdrop-blur-md cursor-pointer"
            >
              <MessageSquare size={13} /> Equipe
              {coopUnread > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-black leading-none tabular-nums">
                  {coopUnread}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {/* 4. DESKTOP BOTTOM-RIGHT: ICONIC EXPANDABLE GEOGUESSR MINIMAP (unmounted on mobile or while raceReveal map is open to free WebGL context) */}
      {!raceReveal && isDesktopViewport && (
      <div
        onMouseEnter={() => setMapHovered(true)}
        onMouseLeave={() => setMapHovered(false)}
        className="hidden lg:flex flex-col gap-2 absolute bottom-4 right-4 z-30"
      >
        <div
          style={{ contain: 'layout style paint' }}
          className={`relative transition-[width,height,opacity] duration-150 ease-out rounded-2xl overflow-hidden shadow-[0_18px_50px_rgba(0,0,0,0.65)] ring-1 ring-white/20 ${minimapSizeCls}`}
        >
          {isLiveSpectatorMirror && activeSpectateHuman && (
            <div className="pointer-events-none absolute top-2 left-2 z-20 px-2 py-0.5 rounded-lg bg-[#070b14]/88 border border-amber-300/40 text-[9.5px] font-bold text-amber-100 backdrop-blur-md shadow-lg inline-flex items-center gap-1">
              <Eye size={10} className="text-amber-300" aria-hidden="true" />
              <span>Mapa de {activeSpectateHuman.playerName.split(' ')[0]}</span>
            </div>
          )}
          <GeoInteractiveMap
            key={`play-map-${room.id}`}
            mapScope={rc?.mapScope || 'world'}
            provider={mapProvider}
            selectedPin={effectiveSelectedPin}
            secondPin={effectiveSecondPin}
            doubleGuessActive={doubleActive}
            onSelectPin={handleSelectPin}
            disabled={isEffectiveSpectator || submitting || waitingForOthers}
            eventId={rc?.eventId || null}
            hintCircle={hintCircle}
            ghostDistance={ghostDistance}
            radarContinent={effectiveContinent}
            radarBounds={radarBounds}
            compassDirection={compassDir}
            eliminatedContinents={EMPTY_CONTINENTS}
            eliminatedBounds={EMPTY_ELIM_BOUNDS}
            eliminatedBrazilRegions={EMPTY_STRINGS}
            mapPowerPulse={mapPowerPulse}
            teamPinProposals={teamPinProposalsList}
            markerEmoji={markerEmoji}
            scopeBounds={rc?.scopeBounds || null}
            onReadyChange={setDesktopMapReady}
            onCameraChange={handleLocalMapCamChange}
            povRequestNonce={povRequestNonce}
            remoteCamera={remoteMapCamera}
            spectatorFollowLocked={Boolean(isLiveSpectatorMirror && spectatorFollowLocked)}
            compact
            headerControls={desktopMapHeaderControls}
            className="w-full h-full rounded-none border-0"
          />
        </div>

        {/* Iconic GeoGuessr Confirm Button */}
        {!isEffectiveSpectator && !isPostGuessSpectating && (
          <GeoGuessSubmitButton
            variant="desktop"
            submitting={submitting}
            hasPin={Boolean(selectedPin)}
            isRaceMode={room.mode === 'corrida_global'}
            secondChanceRepositionMode={false}
            confirmLabel={
              room.mode === 'corrida_global'
                ? '⚡ Confirmar e Avançar'
                : 'Confirmar Palpite'
            }
            onClick={handleConfirmGuess}
          />
        )}
      </div>
      )}

      {/* 5. MOBILE/TABLET: Floating Map Toggle Button + Slide-up Drawer */}
      {(() => {
        const isMobileFloatingSaving = submitting && !isEffectiveSpectator && !isPostGuessSpectating
        return (
          <button
            type="button"
            disabled={isMobileFloatingSaving}
            aria-busy={isMobileFloatingSaving || undefined}
            data-variant="default"
            onClick={() => setMobileMapOpen(true)}
            style={{ bottom: 'var(--geo-hud-bottom)' }}
            className={`lg:hidden absolute right-3 z-30 min-h-[44px] px-3.5 py-2.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-2xl flex items-center gap-2 transition ${
              isMobileFloatingSaving
                ? 'geo-guess-saving-btn cursor-wait text-emerald-50 focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2'
                : isPostGuessSpectating && activeSpectatePov?.selectedPin
                  ? 'bg-amber-400 text-slate-950 ring-4 ring-amber-300/60 animate-pulse cursor-pointer'
                  : mapPowerPulse
                    ? 'bg-cyan-400 text-slate-950 ring-4 ring-cyan-300/60 animate-pulse cursor-pointer'
                    : selectedPin
                      ? 'bg-emerald-400 hover:bg-emerald-300 text-slate-950 ring-2 ring-white/50 cursor-pointer'
                      : isPostGuessSpectating
                        ? 'bg-slate-900/92 border border-amber-400/50 text-amber-100 cursor-pointer'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
            }`}
          >
            {isMobileFloatingSaving ? (
              <GeoSavingButtonDecor compact />
            ) : (
              <>
                {isPostGuessSpectating ? <Eye size={16} /> : <MapIcon size={16} />}
                <span>
                  {isPostGuessSpectating
                    ? activeSpectatePov?.selectedPin
                      ? `📍 ${activeSpectateHuman ? activeSpectateHuman.playerName.split(' ')[0] : 'Alguém'} marcou pin · Ver Mapa`
                      : `👁️ Ver Mapa de ${activeSpectateHuman ? activeSpectateHuman.playerName.split(' ')[0] : 'ao vivo'}`
                    : mapPowerPulse
                      ? 'Ver Pista!'
                      : selectedPin
                        ? 'Palpite Marcado'
                        : 'Abrir Mapa'}
                </span>
              </>
            )}
          </button>
        )
      })()}

      {mobileMapOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex flex-col justify-end"
          onClick={() => {
            if (submitting) return
            setMobileMapOpen(false)
            setMobileMapExpanded(false)
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            className={`${
              mobileMapExpanded ? 'h-[92dvh]' : 'h-[72dvh]'
            } transition-[height] duration-200 ease-out bg-slate-950 border-t border-white/20 rounded-t-3xl overflow-hidden flex flex-col`}
          >
            {/* Drag Handle + Header with live Timer, Expand & Close */}
            <div className="px-3.5 pt-2 pb-2.5 border-b border-white/10 shrink-0 space-y-1.5">
              <div aria-hidden="true" className="mx-auto w-10 h-1 rounded-full bg-white/25" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-xs font-black text-white truncate">
                    Marque no mapa
                  </span>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-lg font-mono text-[11px] font-black tabular-nums border ${
                      room.mode === 'corrida_global'
                        ? isRaceClockPausedForUi
                          ? 'bg-slate-900 border-amber-400/55 text-amber-200'
                          : (raceRemainingSec ?? 99) <= 20
                            ? 'bg-rose-950/90 border-rose-400/60 text-rose-200 animate-pulse'
                            : 'bg-slate-900 border-sky-400/40 text-sky-200'
                        : remainingSec <= 10
                          ? 'bg-rose-950/90 border-rose-400/60 text-rose-200 animate-pulse'
                          : 'bg-slate-900 border-white/15 text-cyan-200'
                    }`}
                  >
                    {room.mode === 'corrida_global' && isRaceClockPausedForUi ? (
                      <Pause size={10} className="inline mr-1 -mt-0.5 text-amber-300" />
                    ) : (
                      <Clock size={10} className="inline mr-1 -mt-0.5" />
                    )}
                    {room.mode === 'corrida_global'
                      ? `${formatClockMMSS(raceRemainingSec ?? Number(room.raceTotalTimeSec || 180))}${isRaceClockPausedForUi ? ' · Pausado' : ''}`
                      : formatClockMMSS(remainingSec)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileMapExpanded(v => !v)}
                    aria-label={mobileMapExpanded ? 'Reduzir mapa' : 'Expandir mapa'}
                    className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center cursor-pointer"
                  >
                    {mobileMapExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      if (submitting) return
                      setMobileMapOpen(false)
                      setMobileMapExpanded(false)
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-slate-100 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    ✕ Ver Foto
                  </button>
                </div>
              </div>
            </div>

            <div className="relative flex-1 min-h-0">
              {isLiveSpectatorMirror && activeSpectateHuman && (
                <div className="pointer-events-none absolute top-2 left-2 z-20 px-2 py-0.5 rounded-lg bg-[#070b14]/88 border border-amber-300/40 text-[9.5px] font-bold text-amber-100 backdrop-blur-md shadow-lg inline-flex items-center gap-1">
                  <Eye size={10} className="text-amber-300" aria-hidden="true" />
                  <span>Mapa de {activeSpectateHuman.playerName.split(' ')[0]}</span>
                </div>
              )}
              <GeoInteractiveMap
                key={`mobile-map-${room.id}`}
                mapScope={rc?.mapScope || 'world'}
                provider={mapProvider}
                selectedPin={effectiveSelectedPin}
                secondPin={effectiveSecondPin}
                doubleGuessActive={doubleActive}
                onSelectPin={handleSelectPin}
                disabled={isEffectiveSpectator || submitting || waitingForOthers}
                eventId={rc?.eventId || null}
                hintCircle={hintCircle}
                ghostDistance={ghostDistance}
                radarContinent={effectiveContinent}
                radarBounds={radarBounds}
                compassDirection={compassDir}
                eliminatedContinents={EMPTY_CONTINENTS}
                eliminatedBounds={EMPTY_ELIM_BOUNDS}
                eliminatedBrazilRegions={EMPTY_STRINGS}
                mapPowerPulse={mapPowerPulse}
                teamPinProposals={teamPinProposalsList}
                markerEmoji={markerEmoji}
                scopeBounds={rc?.scopeBounds || null}
                remoteCamera={remoteMapCamera}
                spectatorFollowLocked={Boolean(isLiveSpectatorMirror && spectatorFollowLocked)}
                compact
                className="w-full h-full rounded-none border-0"
              />
            </div>

            {!isEffectiveSpectator && !isPostGuessSpectating && (
              <div
                style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
                className="px-3 pt-3 bg-slate-950 border-t border-white/10 shrink-0"
              >
                <GeoGuessSubmitButton
                  variant="mobile"
                  submitting={submitting}
                  hasPin={Boolean(selectedPin)}
                  isRaceMode={room.mode === 'corrida_global'}
                  secondChanceRepositionMode={false}
                  confirmLabel={
                    room.mode === 'corrida_global'
                      ? '⚡ Confirmar e Avançar'
                      : 'Confirmar Palpite'
                  }
                  onClick={handleConfirmGuess}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Live Broadcast Spectator Director Bar (switch between human participants in real time) */}
      {isLiveSpectatorMirror && room.status === 'playing' && !reveal && !raceReveal && watchableHumans.length > 0 && (
        <GeoSpectatorDirectorBar
          humans={watchableHumans}
          selectedPlayerId={spectateTargetId}
          activePov={activeSpectatePov}
          followLocked={spectatorFollowLocked}
          isGlobalRace={room.mode === 'corrida_global'}
          hideScores={Boolean(room.raceScoreHidden)}
          postGuessMeta={
            isPostGuessSpectating
              ? {
                  lockedCount: Number(room.lockedHumansCount ?? 1),
                  totalAlive: Math.max(1, Number(room.aliveHumansCount ?? 2)),
                  remainingSec:
                    typeof activeSpectatePov?.remainingSec === 'number'
                      ? activeSpectatePov.remainingSec
                      : remainingSec,
                }
              : null
          }
          showReturnToWaiting={Boolean(
            (isEliminatedInSurvival || hasLeftMatch || room.myRaceFinished) &&
              wantsLiveSpectateFromWait
          )}
          spectatorsCount={connectedSpectators.length}
          onSelectPlayer={id => setSpectateTargetId(id)}
          onToggleFollowLocked={() => setSpectatorFollowLocked(v => !v)}
          onReturnToWaiting={() => setWantsLiveSpectateFromWait(false)}
        />
      )}

      {/* Live spectator banner for eliminated survival players or leavers watching ongoing room */}
      {(isEliminatedInSurvival || hasLeftMatch) && room.status === 'playing' && !reveal && !isLiveSpectatorMirror && (
        <div
          style={{ bottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
          className="fixed left-1/2 -translate-x-1/2 z-40 max-w-[94vw] rounded-2xl bg-rose-950/92 border border-rose-400/60 px-4 py-3 shadow-2xl backdrop-blur-xl flex flex-wrap items-center justify-center gap-3"
        >
          <span className="text-xs font-black text-rose-100">
            {isEliminatedInSurvival
              ? `💀 Eliminado na Rodada ${(room.myEliminatedRound ?? 0) + 1} • Assistindo ao vivo (Restam ${room.aliveTotalCount ?? 0} vivos)`
              : '👁️ Acompanhando ao vivo • Sua pontuação está congelada até o encerramento'}
          </span>
          {hasLeftMatch ? (
            <button
              type="button"
              onClick={() => {
                explicitlyLeftRef.current = true
                router.push(withPlayContext('/impacto-play/geo'))
              }}
              className="px-3.5 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black cursor-pointer transition"
            >
              ← Voltar ao Lobby
            </button>
          ) : (
            <button
              type="button"
              disabled={leavingRoom}
              onClick={() => void handleLeaveRoom('leave')}
              className="px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black cursor-pointer transition disabled:opacity-50"
            >
              {leavingRoom ? 'Saindo...' : '🚪 Sair e Ver Resultado Depois'}
            </button>
          )}
        </div>
      )}

      {/* Brief fallback card only when waitingForOthers has no watchable human (instant right before reveal) */}
      {waitingForOthers && watchableHumans.length === 0 && (() => {
        const lockedCount = Number(room.lockedHumansCount ?? 1)
        const totalAlive = Math.max(1, Number(room.aliveHumansCount ?? 2))
        return (
          <div className="fixed inset-0 z-40 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
            <div className="play-card rounded-3xl p-6 max-w-sm w-full border border-cyan-400/45 text-center space-y-3 shadow-2xl">
              <div className="w-14 h-14 mx-auto rounded-full bg-cyan-500/20 border-2 border-cyan-300/60 flex items-center justify-center">
                <Loader2 size={24} className="animate-spin text-cyan-200" aria-hidden="true" />
              </div>
              <h2 className="text-lg font-black text-white play-display">
                Revelando resultado...
              </h2>
              <p className="text-xs text-slate-300 tabular-nums">
                {lockedCount} / {totalAlive} prontos na rodada {room.currentRound + 1}
              </p>
            </div>
          </div>
        )
      })()}

      {/* Rapid-fire floating pill for Corrida Global */}
      {raceFlashPill && room.mode === 'corrida_global' && (
        <div
          style={{ top: 'var(--geo-below-compass-top)' }}
          className="fixed left-1/2 -translate-x-1/2 z-40 pointer-events-none px-4 py-2 rounded-full bg-emerald-500/95 border border-emerald-200/80 text-slate-950 text-xs sm:text-sm font-black shadow-[0_10px_30px_rgba(16,185,129,0.5)] backdrop-blur-md animate-bounce whitespace-nowrap"
        >
          {raceFlashPill}
        </div>
      )}
    </div>
      )}

      {/* Native Survival Elimination Choice Dialog */}
      <dialog
        ref={survivalChoiceDialogRef}
        aria-labelledby="geo-survival-elim-title"
        className="play-dialog w-full max-w-sm p-0"
        onCancel={e => {
          if (leavingRoom) {
            e.preventDefault()
            return
          }
          setSurvivalElimChoiceOpen(false)
        }}
        onClose={() => {
          if (leavingRoom) return
          setSurvivalElimChoiceOpen(false)
        }}
        onPointerDown={e => {
          const dlg = survivalChoiceDialogRef.current
          if (dlg) dialogOutsidePressRef.current.set(dlg, isPointerOutsideDialog(e, dlg))
        }}
        onPointerUp={e => {
          const dlg = survivalChoiceDialogRef.current
          if (!leavingRoom && dlg && dialogOutsidePressRef.current.get(dlg) && isPointerOutsideDialog(e, dlg)) {
            setSurvivalElimChoiceOpen(false)
          }
          if (dlg) dialogOutsidePressRef.current.set(dlg, false)
        }}
      >
        <div className="play-card rounded-3xl p-5 sm:p-6 w-full border border-rose-400/50 space-y-4 text-center shadow-2xl">
          <div className="text-4xl leading-none">💀</div>
          <div className="space-y-1.5">
            <h1 id="geo-survival-elim-title" className="text-xl font-black text-white play-display">
              Você foi eliminado!
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Você sobreviveu até a rodada{' '}
              <strong className="text-white">{(room?.myEliminatedRound ?? 0) + 1}</strong> com{' '}
              <strong className="text-cyan-300 tabular-nums">{myScore.toLocaleString('pt-BR')} pts</strong>.
              Ainda restam{' '}
              <strong className="text-amber-300">{room?.aliveTotalCount ?? 0}</strong> participante(s) na arena!
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {room?.survivalBotAutoplay
                ? 'A disputa entre os bots sobreviventes continua automaticamente até restar 1 campeão oficial!'
                : 'Se sair agora, a sala continua aberta e seu resultado completo (pódio, XP e moedas) será finalizado assim que a partida terminar.'}
            </p>
          </div>
          <div className="flex flex-col gap-2">
            {room?.survivalBotAutoplay ? (
              <>
                <button
                  type="button"
                  autoFocus
                  disabled={leavingRoom}
                  onClick={() => {
                    setSurvivalElimChoiceOpen(false)
                    setSurvivalWaitingView(true)
                    setReveal(null)
                  }}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-orange-400 to-amber-400 hover:brightness-110 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50 transition"
                >
                  👀 Acompanhar Disputa Final ({room?.aliveTotalCount ?? 2} vivos)
                </button>
                <button
                  type="button"
                  disabled={leavingRoom || fastForwardingBots}
                  onClick={() => void handleFastForwardSurvivalBots()}
                  className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-60 transition"
                >
                  {fastForwardingBots ? 'Simulando rodadas finais...' : '⚡ Ver Resultado Final Agora'}
                </button>
              </>
            ) : (
              <button
                type="button"
                autoFocus
                disabled={leavingRoom}
                onClick={() => {
                  setSurvivalElimChoiceOpen(false)
                  setSurvivalWaitingView(true)
                  setReveal(null)
                }}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-orange-400 to-amber-400 hover:brightness-110 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50 transition"
              >
                ⏳ Aguardar Resultado Final ({room?.survivalFinishedCount ?? 1}/{room?.survivalTotalCount ?? 2})
              </button>
            )}
            <button
              type="button"
              disabled={leavingRoom || fastForwardingBots}
              onClick={() => void handleLeaveRoom('leave')}
              className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/20 text-white text-xs font-black cursor-pointer disabled:opacity-50 transition inline-flex items-center justify-center gap-2"
            >
              {leavingRoom ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Saindo...
                </>
              ) : (
                '🚪 Sair Agora (Resultado ao Encerrar)'
              )}
            </button>
          </div>
        </div>
      </dialog>

      {/* Native Mode-Specific Leave / Exit Confirmation Dialog */}
      <dialog
        ref={leaveConfirmDialogRef}
        aria-labelledby="geo-leave-confirm-title"
        className="play-dialog w-full max-w-sm p-0"
        onCancel={e => {
          if (leavingRoom) {
            e.preventDefault()
            return
          }
          setLeaveConfirmOpen(false)
        }}
        onClose={() => {
          if (leavingRoom) return
          setLeaveConfirmOpen(false)
        }}
        onPointerDown={e => {
          const dlg = leaveConfirmDialogRef.current
          if (dlg) dialogOutsidePressRef.current.set(dlg, isPointerOutsideDialog(e, dlg))
        }}
        onPointerUp={e => {
          const dlg = leaveConfirmDialogRef.current
          if (!leavingRoom && dlg && dialogOutsidePressRef.current.get(dlg) && isPointerOutsideDialog(e, dlg)) {
            setLeaveConfirmOpen(false)
          }
          if (dlg) dialogOutsidePressRef.current.set(dlg, false)
        }}
      >
        {room && (() => {
          const isSoloMode = Boolean(room.isSolo)
          const title = isSoloMode
            ? 'Sair da expedição?'
            : room.mode === 'corrida_global'
              ? 'Sair da Corrida Global?'
              : room.mode === 'sobrevivencia'
                ? 'Sair do modo Sobrevivência?'
                : room.mode === 'duelo_geografico'
                  ? 'Abandonar o Duelo 1×1?'
                  : 'Sair da partida?'
          const description = isSoloMode
            ? 'Você pode pausar e continuar depois em até 10 minutos pelo lobby, ou abandonar esta expedição agora.'
            : room.mode === 'corrida_global'
              ? 'A sala continuará aberta com os demais jogadores pontuando até o cronômetro zerar. Sua pontuação ficará congelada e o resultado final sairá quando a corrida encerrar.'
              : room.mode === 'sobrevivencia'
                ? isEliminatedInSurvival
                  ? 'A partida continuará até restar apenas 1 sobrevivente. Seu resultado oficial será liberado e salvo assim que a sala encerrar.'
                  : 'Ao sair agora, você será eliminado da arena. Os outros jogadores continuarão normalmente e seu resultado sairá ao encerrar a partida.'
                : room.mode === 'duelo_geografico'
                  ? 'O seu oponente continuará jogando normalmente até o final. Sua pontuação até aqui será salva, mas sair antes conta como desistência.'
                  : 'Os outros jogadores continuarão na sala normalmente. Seu resultado final e recompensas serão consolidados quando a partida terminar. Se você for o host, a liderança será transferida.'
          const keepLabel = isSoloMode
            ? 'Continuar Expedição'
            : room.mode === 'corrida_global'
              ? 'Continuar Corrida'
              : room.mode === 'sobrevivencia' && isEliminatedInSurvival
                ? 'Continuar Assistindo'
                : room.mode === 'duelo_geografico'
                  ? 'Continuar Duelo'
                  : 'Continuar Jogando'
          const leaveLabel = isSoloMode
            ? 'Abandonar Expedição'
            : room.mode === 'corrida_global'
              ? 'Sair Agora (Resultado ao Fim)'
              : room.mode === 'sobrevivencia'
                ? 'Sair Agora (Resultado ao Encerrar)'
                : room.mode === 'duelo_geografico'
                  ? 'Desistir e Sair'
                  : 'Sair da Partida'
          return (
            <div className="play-card rounded-3xl p-5 sm:p-6 w-full border border-white/15 space-y-4 text-center shadow-2xl">
              <div className="space-y-1.5">
                <h1 id="geo-leave-confirm-title" className="text-lg font-black text-white play-display">
                  {title}
                </h1>
                <p className="text-xs text-slate-300 leading-relaxed">{description}</p>
              </div>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  autoFocus
                  disabled={leavingRoom}
                  onClick={() => setLeaveConfirmOpen(false)}
                  className="w-full py-2.5 rounded-2xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {keepLabel}
                </button>
                {isSoloMode && (
                  <button
                    type="button"
                    disabled={leavingRoom}
                    onClick={handlePauseSoloAndExit}
                    className="w-full py-2.5 rounded-2xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 text-xs font-black cursor-pointer disabled:opacity-50"
                  >
                    ⏸️ Pausar e Voltar Depois
                  </button>
                )}
                <button
                  type="button"
                  disabled={leavingRoom}
                  onClick={() => void handleLeaveRoom('leave')}
                  className="w-full py-2.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white text-xs font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
                >
                  {leavingRoom ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Saindo...
                    </>
                  ) : (
                    leaveLabel
                  )}
                </button>
                {isStaffSpectator && !isSoloMode && (
                  <button
                    type="button"
                    disabled={leavingRoom}
                    onClick={() => void handleLeaveRoom('close')}
                    className="w-full py-2.5 rounded-2xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-xs font-black cursor-pointer disabled:opacity-50"
                  >
                    Encerrar Sala para Todos
                  </button>
                )}
              </div>
            </div>
          )
        })()}
      </dialog>
    </>
  )
}



function GeoMatchSuspenseFallback() {
  const router = useRouter()
  const meta = typeof window !== 'undefined' ? readActiveTakeoffMeta() : null
  return (
    <GeoTakeoffCinematic
      visible
      instantEnter
      continueFromLobby
      isStageReady={false}
      modeName={meta?.modeName || 'Impacto - Geo'}
      modeEmoji={meta?.modeEmoji}
      is360Mode={Boolean(meta?.is360Mode)}
      isGlobalRace={Boolean(meta?.isGlobalRace)}
      roundNumber={meta?.roundNumber || 1}
      totalRounds={meta?.totalRounds || 5}
      statusLabel={meta?.statusLabel || 'Sincronizando satélite e carregando expedição...'}
      exitLabel="Cancelar"
      onExit={() => {
        clearActiveTakeoffMeta()
        const search = typeof window !== 'undefined' ? window.location.search : ''
        router.push(`/impacto-play/geo${search}`)
      }}
    />
  )
}

function GeoGuessArenaKeyed() {
  const params = useParams<{ roomId: string }>()
  const routeKey = String(params?.roomId || '')
  return <GeoGuessArenaInner key={routeKey} />
}

export default function ImpactoGeoGuessMatchPage() {
  return (
    <Suspense fallback={<GeoMatchSuspenseFallback />}>
      <GeoGuessArenaKeyed />
    </Suspense>
  )
}

'use client'

import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flame,
  Gift,
  KeyRound,
  LayoutGrid,
  Loader2,
  Lock,
  Palette,
  Pause,
  Play,
  Sparkles,
  Target,
  Trophy,
  Tv,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { usePlayContextParams, GUARDIAN_MODE_CHANGE_EVENT } from '@/lib/impacto-play/guardianModeClient'
import {
  ALL_SNAKE_POWER_IDS,
  ALL_SNAKE_SKILL_COMBO_IDS,
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  DEFAULT_SNAKE_COSMETICS,
  SNAKE_HATS,
  SNAKE_HEADS,
  SNAKE_MODES,
  SNAKE_POWERS,
  SNAKE_SKINS,
  SNAKE_SKILL_COMBOS,
  SNAKE_TRAILS,
  normalizeSnakeBotDifficulty,
  type SnakeBotDifficulty,
  type SnakeCosmeticCategory,
  type SnakeCosmeticsSelection,
  type SnakeGameMode,
  type SnakePowerId,
  type SnakeSkillComboId,
} from '@/lib/impacto-play/snake/types'
import {
  getSnakeWidthRadius,
  getSnakeWidthScale,
} from '@/lib/impacto-play/snake/physics'
import {
  drawCustomParticleShape,
  drawUltraModernSnake,
  getTrailParticleSpec,
} from '@/lib/impacto-play/snake/renderer'
import type { SnakeTrailParticleShape } from '@/lib/impacto-play/snake/physics'
import {
  notifyPlayHudRefresh,
  triggerLevelUpCinematic,
  useImpactoPlayRefresh,
  type LevelUpCelebrationPayload,
} from '@/lib/impacto-play/hudEvents'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'
import { MissionCard } from '@/components/impacto-play/missions/MissionCard'
import { snakeSfx } from '@/lib/impacto-play/snake/soundEffects'
import {
  SnakeArenaEventCinematic,
  type SnakeArenaEventCinematicState,
} from '@/components/impacto-play/snake/SnakeArenaEventCinematic'
import {
  SnakeComboMasterCinematic,
  type SnakeComboMasterCinematicState,
} from '@/components/impacto-play/snake/SnakeComboMasterCinematic'
import type { SnakeArenaCinematicKind } from '@/lib/impacto-play/snake/arenaEvents'
import {
  getSnakeArenaElementDynamicCopy,
  getSnakeSpecialEventDynamicCopy,
  normalizeSnakeArenaElements,
  normalizeSnakeSpecialEvents,
  type SnakeArenaElementId,
  type SnakeSpecialEventId,
} from '@/lib/impacto-play/snake/snakeArenaConfig'
import {
  getMissionCycleInfo,
  groupAndSortMissions,
} from '@/lib/impacto-play/missionUtils'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { getTotalCompetitiveWins } from '@/lib/impacto-play/types'
import { SnakeHubHero } from '@/components/impacto-play/snake/SnakeHubHero'
import { SnakeGameIcon } from '@/components/impacto-play/hub/GamePortalIcons'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  SNAKE_CREATE_ROOM_OPEN_EVENT,
  SNAKE_LOBBY_TABS,
  SNAKE_QUICK_PLAY_EVENT,
  SNAKE_TAB_SELECT_EVENT,
  dispatchSnakeLobbySync,
  getSnakeLobbyTabSubtitle,
  getSnakePowersTabMeta,
  normalizeSnakeLobbyTab,
  type SnakeLobbyTab,
  type SnakeTabSelectPayload,
} from '@/lib/impacto-play/snake/lobbyTabs'
import { SnakeTabIcon } from '@/components/impacto-play/snake/SnakeTabIcon'
import { SnakeGarageSection } from '@/components/impacto-play/snake/SnakeGarageSection'
import { SnakeRoomsTabPanel } from '@/components/impacto-play/snake/SnakeRoomsTabPanel'
import { SnakePowersShowcaseGrid } from '@/components/impacto-play/snake/SnakePowersShowcaseGrid'
import {
  SnakeCreateRoomDialog,
  type SnakeCreateRoomPayload,
} from '@/components/impacto-play/snake/SnakeCreateRoomDialog'
import { cn } from '@/lib/utils'

type LobbyTab = SnakeLobbyTab
type CosmeticTab = SnakeCosmeticCategory

function computeRoomEndsAtMs(room: any): number | null {
  if (!room || room.status === 'finished' || room.mode === 'sobrevivencia') return null
  if (room.ended_at) {
    const explicitEnded = Date.parse(String(room.ended_at))
    if (Number.isFinite(explicitEnded)) return explicitEnded
  }
  if (room.ends_at) {
    const parsedEnds = Date.parse(String(room.ends_at))
    if (Number.isFinite(parsedEnds)) return parsedEnds
  }
  if (room.started_at && Number(room.duration_seconds) > 0) {
    const parsedStart = Date.parse(String(room.started_at))
    if (Number.isFinite(parsedStart)) {
      return parsedStart + Number(room.duration_seconds) * 1000
    }
  }
  return null
}

interface ArenaGuideElement {
  id: SnakeArenaElementId
  icon: string
  title: string
  desc?: string
  badge?: string
  accentColor?: string
  cinematic?: {
    kind: SnakeArenaCinematicKind
    headline: string
    subline: string
    color: string
    secondaryColor: string
    sfx: 'train_horn' | 'volcano_erupt' | 'chamber_open' | 'ufo_spawn' | 'meteor_fall'
  }
}

interface SpecialEventGuideElement {
  id: SnakeSpecialEventId
  icon: string
  title: string
  badge?: string
  accentColor?: string
  cinematic?: ArenaGuideElement['cinematic']
}

const ARENA_ELEMENTS: ArenaGuideElement[] = [
  {
    id: 'gem_train',
    icon: '🚂',
    title: 'Trem de Gemas',
    badge: 'NOVO',
    accentColor: '#38bdf8',
    cinematic: {
      kind: 'gem_train',
      headline: '🚂 TREM DE GEMAS À VISTA!',
      subline: 'Siga os trilhos holográficos e dispute a carga de energia!',
      color: '#38bdf8',
      secondaryColor: '#facc15',
      sfx: 'train_horn',
    },
  },
  {
    id: 'energy_volcanoes',
    icon: '🌋',
    title: 'Vulcões de Energia',
    badge: 'NOVO',
    accentColor: '#fb923c',
    cinematic: {
      kind: 'volcano_eruption',
      headline: '🌋 VULCÃO EM ERUPÇÃO!',
      subline: 'Cristais de energia 2.5D estão sendo lançados por toda a arena!',
      color: '#fb923c',
      secondaryColor: '#facc15',
      sfx: 'volcano_erupt',
    },
  },
  {
    id: 'cosmic_chamber',
    icon: '🗝️',
    title: 'Chaves Cósmicas & Câmara de Tesouros',
    badge: 'NOVO',
    accentColor: '#e879f9',
    cinematic: {
      kind: 'cosmic_chamber_open',
      headline: '🔓 CÂMARA CÓSMICA ABERTA!',
      subline: 'As 3 Chaves destravaram uma chuva lendária de tesouros!',
      color: '#facc15',
      secondaryColor: '#e879f9',
      sfx: 'chamber_open',
    },
  },
  {
    id: 'energy_butterflies',
    icon: '🦋',
    title: 'Borboletas Energéticas',
    badge: 'NOVO',
    accentColor: '#34d399',
  },
  {
    id: 'mystery_shells',
    icon: '🐚',
    title: 'Conchas Misteriosas',
    badge: 'NOVO',
    accentColor: '#2dd4bf',
  },
  {
    id: 'abductor_ufo',
    icon: '🛸',
    title: 'Nave Abdutora',
    badge: 'NOVO',
    accentColor: '#c084fc',
  },
  { id: 'mega_core', icon: '👾', title: 'Mega Núcleo Errante' },
  { id: 'armored_vaults', icon: '🏦', title: 'Cofres Blindados' },
  { id: 'hyper_lanes', icon: '⚡', title: 'Esteiras Hiper-Turbo' },
  { id: 'bumper_pillars', icon: '🪩', title: 'Pilares Rebatedores' },
  { id: 'acid_clouds', icon: '☣️', title: 'Nuvens Ácidas Móveis' },
  { id: 'armored_boss', icon: '👑', title: 'Chefão Blindado' },
  { id: 'snake_hearts', icon: '❤️‍🔥', title: 'Núcleos de Cobra' },
  { id: 'cosmic_weathers', icon: '🌌', title: 'Mutadores Cósmicos' },
  { id: 'golden_comet', icon: '☄️', title: 'Cometa Dourado' },
  { id: 'mystery_boxes', icon: '🎁', title: 'Caixas Bônus' },
  { id: 'crown_nearmiss_streak', icon: '👑', title: 'Coroa, Raspão & Sequência' },
]

const SPECIAL_MATCH_EVENTS: SpecialEventGuideElement[] = [
  {
    id: 'alien_invasion',
    icon: '🛸',
    title: 'Invasão Alienígena',
    badge: 'EVENTO',
    accentColor: '#34d399',
    cinematic: {
      kind: 'alien_invasion',
      headline: '🛸 INVASÃO ALIENÍGENA!',
      subline: 'Naves largam recursos raros — use Turbo no feixe para abatê-las!',
      color: '#34d399',
      secondaryColor: '#a855f7',
      sfx: 'ufo_spawn',
    },
  },
  {
    id: 'meteor_shower',
    icon: '☄️',
    title: 'Chuva de Meteoros',
    badge: 'EVENTO',
    accentColor: '#fb923c',
    cinematic: {
      kind: 'meteor_shower',
      headline: '☄️ CHUVA DE METEOROS!',
      subline: 'Desvie das miras vermelhas e dispute os Cristais Estelares!',
      color: '#fb923c',
      secondaryColor: '#f43f5e',
      sfx: 'meteor_fall',
    },
  },
]

function SnakeLobbyInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { withPlayContext } = usePlayContextParams()

  const initialTabParam = searchParams?.get('tab')
  const [activeTab, setActiveTab] = useState<LobbyTab>(() => normalizeSnakeLobbyTab(initialTabParam))
  const [requestedCosmeticTab, setRequestedCosmeticTab] = useState<CosmeticTab | null>(null)

  const [loading, setLoading] = useState(true)
  const [meData, setMeData] = useState<any>(null)
  const [rooms, setRooms] = useState<any[]>([])
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0)
  const lastLoadAtRef = useRef(0)
  const roomsReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [cosmetics, setCosmetics] = useState<SnakeCosmeticsSelection>(DEFAULT_SNAKE_COSMETICS)
  const [unlockedSet, setUnlockedSet] = useState<Set<string>>(
    () => new Set(['aurora_cyber', 'pearl_lunar', 'classic', 'capybara', 'none', 'neon_sparks'])
  )
  const [previewMass, setPreviewMass] = useState(260)
  const [previewPaused, setPreviewPaused] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState<string | null>(null)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [quickBotDifficulty, setQuickBotDifficulty] = useState<SnakeBotDifficulty>(
    DEFAULT_SNAKE_BOT_DIFFICULTY
  )
  const [showTiersModal, setShowTiersModal] = useState(false)
  const [busyAction, setBusyAction] = useState<string | null>(null)
  const [refreshingRooms, setRefreshingRooms] = useState(false)
  const [celebrationQueue, setCelebrationQueue] = useState<RewardCelebrationPayload[]>([])
  const [snakeMissionFilter, setSnakeMissionFilter] = useState<'all' | 'claimable' | 'daily' | 'weekly' | 'epic' | 'claimed'>('all')
  const [showClaimedSnakeMissions, setShowClaimedSnakeMissions] = useState(false)
  const [snakeAchFilter, setSnakeAchFilter] = useState<'all' | 'unlocked' | 'locked'>('all')
  const [eventPreviewCinematic, setEventPreviewCinematic] = useState<SnakeArenaEventCinematicState | null>(null)
  const eventPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [comboPreviewCinematic, setComboPreviewCinematic] = useState<SnakeComboMasterCinematicState | null>(null)
  const comboPreviewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const triggerGuideComboPreview = useCallback((comboId: SnakeSkillComboId) => {
    if (comboPreviewTimerRef.current) clearTimeout(comboPreviewTimerRef.current)
    snakeSfx.comboMaster(comboId)
    const def = SNAKE_SKILL_COMBOS[comboId]
    setComboPreviewCinematic({
      id: `${Date.now()}-${Math.random()}`,
      comboId,
      bonusScore: def.bonusScore,
      comboCountInMatch: 1,
    })
    comboPreviewTimerRef.current = setTimeout(() => {
      setComboPreviewCinematic(null)
    }, 2200)
  }, [])

  const triggerGuideEventPreview = useCallback((el: { icon: string; cinematic?: ArenaGuideElement['cinematic'] }) => {
    if (!el.cinematic) return
    if (eventPreviewTimerRef.current) clearTimeout(eventPreviewTimerRef.current)
    const c = el.cinematic
    if (c.sfx === 'train_horn') snakeSfx.trainHorn()
    else if (c.sfx === 'volcano_erupt') snakeSfx.volcanoErupt()
    else if (c.sfx === 'chamber_open') snakeSfx.chamberOpen()
    else if (c.sfx === 'ufo_spawn') snakeSfx.ufoSpawn()
    else if (c.sfx === 'meteor_fall') {
      snakeSfx.meteorFall()
      setTimeout(() => snakeSfx.meteorImpact(), 420)
    }
    setEventPreviewCinematic({
      id: `${Date.now()}-${Math.random()}`,
      kind: c.kind,
      headline: c.headline,
      subline: c.subline,
      icon: el.icon,
      color: c.color,
      secondaryColor: c.secondaryColor,
    })
    eventPreviewTimerRef.current = setTimeout(() => {
      setEventPreviewCinematic(null)
    }, 2200)
  }, [])

  useEffect(() => {
    return () => {
      if (eventPreviewTimerRef.current) clearTimeout(eventPreviewTimerRef.current)
      if (comboPreviewTimerRef.current) clearTimeout(comboPreviewTimerRef.current)
    }
  }, [])
  const pendingLevelUpRef = useRef<{
    levelUp: LevelUpCelebrationPayload
    achievements: CelebratedAchievement[]
  } | null>(null)

  const handleQuickPlayRef = useRef<(mode: SnakeGameMode) => Promise<void>>(async () => {})
  const quickParamTriggeredRef = useRef(false)
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewSimTimeRef = useRef(0)
  const tabsSectionRef = useRef<HTMLDivElement | null>(null)
  const tabPanelAnchorRef = useRef<HTMLDivElement | null>(null)
  const pendingScrollRef = useRef(
    initialTabParam === 'personalizar' ||
      initialTabParam === 'poderes' ||
      initialTabParam === 'missoes'
  )
  const pinInputRef = useRef<HTMLInputElement | null>(null)
  const tabRefs = useRef<Record<LobbyTab, HTMLButtonElement | null>>({
    jogar: null,
    salas: null,
    personalizar: null,
    poderes: null,
    missoes: null,
  })
  const reducedMotion = useReducedMotion()
  const tablistId = useId()
  const sizeSliderId = useId()
  const staffPinInputId = useId()

  const loadRoomsOnly = useCallback(async (opts?: { manual?: boolean }) => {
    if (opts?.manual) setRefreshingRooms(true)
    try {
      const roomsRes = await apiFetch(withPlayContext('/api/impacto-play/snake/rooms'), { cache: 'no-store' })
      if (!roomsRes.ok) return
      const rJson = await roomsRes.json()
      const list = Array.isArray(rJson?.rooms) ? rJson.rooms : []
      const sampleServerNow = list.find((item: any) =>
        Number.isFinite(Number(item?.server_now_ms))
      )?.server_now_ms
      if (Number.isFinite(Number(sampleServerNow))) {
        setServerOffsetMs(Number(sampleServerNow) - Date.now())
      }
      setRooms(list)
    } catch {
      if (opts?.manual) {
        toast.error('Não foi possível atualizar as salas abertas.')
      }
    } finally {
      if (opts?.manual) setRefreshingRooms(false)
    }
  }, [withPlayContext])

  const loadData = useCallback(async () => {
    lastLoadAtRef.current = Date.now()
    try {
      const [meRes, roomsRes] = await Promise.all([
        apiFetch(withPlayContext('/api/impacto-play/me'), { cache: 'no-store' }),
        apiFetch(withPlayContext('/api/impacto-play/snake/rooms'), { cache: 'no-store' }),
      ])
      if (meRes.ok) {
        const json = await meRes.json()
        setMeData(json)
        if (json?.snakeCosmetics) setCosmetics(json.snakeCosmetics)
        if (Array.isArray(json?.snakeUnlockedCosmetics)) {
          setUnlockedSet(new Set(json.snakeUnlockedCosmetics.map(String)))
        }
      }
      if (roomsRes.ok) {
        const rJson = await roomsRes.json()
        const list = Array.isArray(rJson?.rooms) ? rJson.rooms : []
        const sampleServerNow = list.find((item: any) =>
          Number.isFinite(Number(item?.server_now_ms))
        )?.server_now_ms
        if (Number.isFinite(Number(sampleServerNow))) {
          setServerOffsetMs(Number(sampleServerNow) - Date.now())
        }
        setRooms(list)
      }
    } catch {
      toast.error('Não foi possível carregar os dados do IMPACTO - Snake.')
    } finally {
      setLoading(false)
    }
  }, [withPlayContext])

  useEffect(() => {
    void loadData()
    const onChange = () => void loadData()
    const onFocusOrVisible = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastLoadAtRef.current < 2000) return
      void loadData()
    }
    const scheduleRoomsRefresh = () => {
      if (roomsReloadTimerRef.current) clearTimeout(roomsReloadTimerRef.current)
      roomsReloadTimerRef.current = setTimeout(() => {
        void loadRoomsOnly()
      }, 350)
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onChange)
    window.addEventListener('focus', onFocusOrVisible)
    document.addEventListener('visibilitychange', onFocusOrVisible)

    const channel = supabase
      .channel('snake_lobby_rooms_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'play_snake_rooms' },
        scheduleRoomsRefresh
      )
      .subscribe()

    return () => {
      if (roomsReloadTimerRef.current) clearTimeout(roomsReloadTimerRef.current)
      window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onChange)
      window.removeEventListener('focus', onFocusOrVisible)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
      void supabase.removeChannel(channel)
    }
  }, [loadData, loadRoomsOnly])

  useImpactoPlayRefresh(() => {
    void loadData()
  })

  const visibleRooms = useMemo(() => {
    const adjustedNowMs = Date.now() + serverOffsetMs
    return rooms
      .map(r => {
        if (!r || r.status === 'finished') return null
        const endsAtMs = computeRoomEndsAtMs(r)
        if (endsAtMs !== null && endsAtMs <= adjustedNowMs) {
          return null
        }
        const remainingSeconds =
          endsAtMs !== null ? Math.max(0, Math.ceil((endsAtMs - adjustedNowMs) / 1000)) : null
        return { ...r, _endsAtMs: endsAtMs, _remainingSeconds: remainingSeconds }
      })
      .filter((r): r is any => r !== null)
  }, [rooms, serverOffsetMs])

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setPreviewPaused(true)
    }
  }, [])

  // Calm, frame-rate independent Snake Preview Canvas in Lobby
  useEffect(() => {
    const canvas = previewCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let lastTs = performance.now()
    let particleAccum = 0
    let inView = true
    const trailParticles: Array<{
      x: number
      y: number
      vx: number
      vy: number
      life: number
      color: string
      shape: SnakeTrailParticleShape
      rot: number
    }> = []

    const drawFrame = (dtSec: number, animate: boolean) => {
      if (animate) {
        previewSimTimeRef.current += dtSec
      }
      const simTime = previewSimTimeRef.current
      const simFrame = Math.floor(simTime * 28)

      const W = canvas.width
      const H = canvas.height
      ctx.clearRect(0, 0, W, H)

      const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 20, W * 0.5, H * 0.5, W * 0.65)
      bg.addColorStop(0, '#0f254f')
      bg.addColorStop(1, '#050b1a')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, W, H)

      const skin = SNAKE_SKINS.find(s => s.id === cosmetics.skinId) || SNAKE_SKINS[0]
      const r = Math.min(34, Math.max(11, getSnakeWidthRadius(previewMass) * 0.52))
      const segsCount = 24
      const cx = W * 0.5
      const cy = H * 0.52
      const segSpacing = r * 0.62

      const pointAt = (u: number) => ({
        x: cx + Math.sin(u) * (W * 0.31),
        y: cy + Math.sin(u * 2) * (H * 0.2),
      })

      let u = simTime * 0.42 + 0.85
      let prevPt = pointAt(u)
      const segs: Array<{ x: number; y: number }> = [prevPt]
      for (let i = 1; i < segsCount; i++) {
        let dist = 0
        let guard = 0
        while (dist < segSpacing && guard < 40) {
          u -= 0.032
          const nextPt = pointAt(u)
          dist += Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y)
          prevPt = nextPt
          guard += 1
        }
        segs.push(prevPt)
      }

      if (animate) {
        particleAccum += dtSec
        if (particleAccum >= 0.075 && segs[segs.length - 1]) {
          particleAccum = 0
          const tail = segs[segs.length - 1]
          const spec = getTrailParticleSpec(cosmetics.trailId, simFrame)
          trailParticles.push({
            x: tail.x,
            y: tail.y,
            vx: (Math.random() - 0.5) * 24,
            vy: (Math.random() - 0.5) * 24,
            life: 1,
            color: spec.color,
            shape: spec.shape,
            rot: Math.random() * Math.PI * 2,
          })
          if (trailParticles.length > 28) trailParticles.shift()
        }
      }

      for (let i = trailParticles.length - 1; i >= 0; i--) {
        const p = trailParticles[i]
        if (animate) {
          p.x += p.vx * dtSec
          p.y += p.vy * dtSec
          p.rot += dtSec * 2.2
          p.life -= dtSec * 1.15
        }
        if (p.life <= 0) {
          trailParticles.splice(i, 1)
          continue
        }
        ctx.globalAlpha = Math.max(0, p.life)
        drawCustomParticleShape(ctx, p.x, p.y, 3.2, p.color, p.shape, p.rot)
      }
      ctx.globalAlpha = 1

      const head = segs[0]
      const neck = segs[1] || head
      const angle = Math.atan2(head.y - neck.y, head.x - neck.x)

      drawUltraModernSnake(
        ctx,
        {
          x: head.x,
          y: head.y,
          angle,
          targetAngle: angle,
          mass: previewMass,
          path: segs,
          skin,
          cosmetics,
          avatarUrl: meData?.profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
          gulpWave: animate && simTime % 7.5 < 0.7 ? 0.55 : 0,
          blinkSeed: 12,
          activePower: null,
          frozenTicks: 0,
          spawnShieldTicks: 0,
          isCrownedLeader: cosmetics.hatId === 'crown',
        },
        simFrame,
        animate && simTime % 8 > 6.2,
        { overrideSegs: segs, overrideRadius: r }
      )
    }

    const effectivePreviewPaused =
      previewPaused || activeTab !== 'jogar' || createDialogOpen || showTiersModal

    const tick = (nowTs: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (nowTs - lastTs) / 1000))
      lastTs = nowTs
      drawFrame(dtSec, true)
      if (!effectivePreviewPaused && inView && !document.hidden) {
        raf = requestAnimationFrame(tick)
      }
    }

    const startLoop = () => {
      cancelAnimationFrame(raf)
      lastTs = performance.now()
      if (effectivePreviewPaused) {
        drawFrame(0, false)
        return
      }
      if (inView && !document.hidden) {
        raf = requestAnimationFrame(tick)
      } else {
        drawFrame(0, false)
      }
    }

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            entries => {
              inView = entries.some(e => e.isIntersecting)
              if (inView && !effectivePreviewPaused && !document.hidden) {
                startLoop()
              } else {
                cancelAnimationFrame(raf)
              }
            },
            { rootMargin: '120px' }
          )
        : null
    observer?.observe(canvas)

    const onVisibility = () => {
      if (!document.hidden && inView && !effectivePreviewPaused) {
        startLoop()
      } else {
        cancelAnimationFrame(raf)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    startLoop()
    return () => {
      cancelAnimationFrame(raf)
      observer?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [cosmetics, meData?.profile?.selected_avatar_url, previewMass, previewPaused, activeTab, createDialogOpen, showTiersModal])

  const handleCosmeticsUpdated = useCallback(
    (next: {
      cosmetics: SnakeCosmeticsSelection
      unlockedCosmetics: string[]
      coins: number
    }) => {
      setCosmetics(next.cosmetics)
      setUnlockedSet(new Set(next.unlockedCosmetics))
      setMeData((prev: any) =>
        prev
          ? {
              ...prev,
              profile: prev.profile
                ? { ...prev.profile, coins: next.coins }
                : prev.profile,
            }
          : prev
      )
    },
    []
  )

  const handleQuickPlay = async (mode: SnakeGameMode) => {
    if (meData?.actor?.isMirrorSession || meData?.actor?.isGuardianReadOnly) {
      toast.info('Modo somente leitura: não é possível entrar em partidas pela conta do aluno.')
      return
    }
    setBusyAction(`play:${mode}`)
    try {
      const res = await apiFetch('/api/impacto-play/snake/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, quickMatch: true, botDifficulty: quickBotDifficulty }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json?.room?.id) {
        toast.error(json?.error || 'Não foi possível entrar na arena.')
        return
      }
      try {
        sessionStorage.setItem(
          `impacto_snake_preboot_${json.room.id}`,
          JSON.stringify({ ts: Date.now(), data: json })
        )
      } catch {}
      const targetUrl = withPlayContext(
        `/impacto-play/snake/${encodeURIComponent(json.room.id)}?mode=${encodeURIComponent(mode)}&token=${encodeURIComponent(json.sessionToken || '')}`
      )
      router.push(targetUrl)
    } catch {
      toast.error('Erro ao iniciar partida Snake.')
    } finally {
      setBusyAction(null)
    }
  }
  handleQuickPlayRef.current = handleQuickPlay

  const handleJoinByPin = async (codeArg?: string): Promise<string | null> => {
    if (meData?.actor?.isMirrorSession) {
      const msg = 'Modo Espelhar (somente leitura): não é possível entrar em salas pela conta do aluno.'
      toast.info(msg)
      return msg
    }
    const clean = (codeArg ?? pinInput).trim()
    if (!clean) {
      const msg = 'Digite o PIN da sala para entrar.'
      toast.error(msg)
      return msg
    }
    setBusyAction('pin')
    try {
      const res = await apiFetch('/api/impacto-play/snake/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json?.room?.id) {
        const msg = json?.error || 'Sala não encontrada com este PIN.'
        toast.error(msg)
        return msg
      }
      try {
        sessionStorage.setItem(
          `impacto_snake_preboot_${json.room.id}`,
          JSON.stringify({ ts: Date.now(), data: json })
        )
      } catch {}
      router.push(
        withPlayContext(
          `/impacto-play/snake/${encodeURIComponent(json.room.id)}?mode=${encodeURIComponent(json.room.mode)}&token=${encodeURIComponent(json.sessionToken || '')}`
        )
      )
      return null
    } catch {
      const msg = 'Erro ao entrar via PIN.'
      toast.error(msg)
      return msg
    } finally {
      setBusyAction(null)
    }
  }

  const cleanPin = pinInput.replace(/\D/g, '').slice(0, 6)

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busyAction !== null) return
    if (meData?.actor?.isMirrorSession || meData?.actor?.isGuardianReadOnly) {
      const msg = 'Modo somente leitura: não é possível entrar em salas pela conta do aluno.'
      setPinError(msg)
      toast.info(msg)
      return
    }
    if (!cleanPin) {
      setPinError('Digite o PIN de 6 dígitos da sala para entrar.')
      pinInputRef.current?.focus()
      return
    }
    if (cleanPin.length < 6) {
      setPinError('O PIN da sala precisa ter 6 dígitos.')
      pinInputRef.current?.focus()
      return
    }
    setPinError(null)
    const err = await handleJoinByPin(cleanPin)
    if (err) {
      setPinError(err)
      pinInputRef.current?.focus()
    }
  }

  const handleCreateRoom = async (payload: SnakeCreateRoomPayload) => {
    setBusyAction('create')
    try {
      const res = await apiFetch('/api/impacto-play/snake/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json?.room?.id) {
        toast.error(json?.error || 'Não foi possível criar a sala.')
        return
      }
      setCreateDialogOpen(false)
      toast.success(`Sala criada! PIN: ${json.room.code}`)
      router.push(
        withPlayContext(
          `/impacto-play/snake/${encodeURIComponent(json.room.id)}?mode=${encodeURIComponent(json.room.mode)}&token=${encodeURIComponent(json.sessionToken || '')}`
        )
      )
    } catch {
      toast.error('Erro ao criar sala Snake.')
    } finally {
      setBusyAction(null)
    }
  }

  const handleClaimMission = async (missionId?: string) => {
    const claimTag = missionId || `batch-snake-${Date.now()}`
    const missionSnapshot = missionId
      ? (meData?.missions || []).find((m: any) => m.id === missionId)
      : null
    const estXp = missionId
      ? Number(missionSnapshot?.reward_xp || 0)
      : claimableSnakeMissions.reduce((acc: number, m: any) => acc + Number(m.reward_xp || 0), 0)
    const estCoins = missionId
      ? Number(missionSnapshot?.reward_coins || 0)
      : claimableSnakeMissions.reduce((acc: number, m: any) => acc + Number(m.reward_coins || 0), 0)
    const estCount = Math.max(1, claimableSnakeMissions.length)

    setBusyAction(missionId ? `claim:${missionId}` : 'claim_all')
    setCelebrationQueue(prev => [
      ...prev,
      {
        pending: true,
        missionClaim: {
          id: claimTag,
          type: missionId ? missionSnapshot?.type || 'daily' : 'epic',
          title: missionId ? missionSnapshot?.title || 'Missão Concluída!' : `${estCount} Missões Resgatadas!`,
          description: missionSnapshot?.description,
          rewardXp: estXp,
          rewardCoins: estCoins,
        },
      },
    ])
    try {
      const res = await apiFetch('/api/impacto-play/missions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          missionId ? { missionId } : { action: 'claim_all', gameFilter: 'snake' }
        ),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setCelebrationQueue(prev => prev.filter(item => item.missionClaim?.id !== claimTag))
        toast.error(json?.error || 'Não foi possível resgatar recompensa.')
        return
      }

      const details: CelebratedAchievement[] = Array.isArray(json?.newlyUnlockedAchievementDetails)
        ? json.newlyUnlockedAchievementDetails
        : []

      const prof = json?.profile || meData?.profile
      if (json?.leveledUp && json?.newLevel) {
        pendingLevelUpRef.current = {
          levelUp: {
            playerId: prof?.player_id,
            oldLevel: Number(json.oldLevel || 1),
            newLevel: Number(json.newLevel || 2),
            totalXp: typeof prof?.xp === 'number' ? prof.xp : undefined,
            xpEarned: Number(json?.rewardXp || 0),
            coinsEarned: Number(json?.rewardCoins || 0),
            duelWins: prof?.duel_wins,
            displayName: prof?.display_name,
            avatar: prof
              ? {
                  avatarUrl: prof.selected_avatar_url,
                  backgroundUrl: prof.selected_background_url,
                  borderUrl: prof.selected_border_url,
                  stickerUrls: prof.equipped_sticker_urls,
                  passivePowers: prof.equipped_passive_powers || [],
                }
              : null,
            source: 'mission',
          },
          achievements: details,
        }
      } else {
        pendingLevelUpRef.current = null
      }

      const claimedAtIso = new Date().toISOString()
      const serverClaimedSet = new Set(
        Array.isArray(json?.claimedMissions) ? json.claimedMissions.map((c: any) => c.id) : []
      )
      setMeData((prev: any) =>
        prev
          ? {
              ...prev,
              profile: json?.profile ? { ...prev.profile, ...json.profile } : prev.profile,
              missions: Array.isArray(prev.missions)
                ? prev.missions.map((m: any) =>
                    (missionId && m.id === missionId) || serverClaimedSet.has(m.id)
                      ? { ...m, claimed_at: m.claimed_at || claimedAtIso }
                      : m
                  )
                : prev.missions,
            }
          : prev
      )

      const resolvedPayload: RewardCelebrationPayload = {
        pending: false,
        missionClaim: {
          id: claimTag,
          type: json?.batchClaimed ? 'epic' : json?.mission?.type || missionSnapshot?.type || 'daily',
          title: json?.batchClaimed
            ? `${json.claimedCount} Missões Resgatadas!`
            : json?.mission?.title || missionSnapshot?.title || 'Missão Concluída!',
          description: json?.mission?.description || missionSnapshot?.description,
          rewardXp: Number(json?.rewardXp || 0),
          rewardCoins: Number(json?.rewardCoins || 0),
          leveledUp: Boolean(json?.leveledUp),
          oldLevel: Number(json?.oldLevel || 1),
          newLevel: Number(json?.newLevel || 1),
        },
        achievements: json?.leveledUp ? [] : details,
      }

      setCelebrationQueue(prev =>
        prev.map(item =>
          item.missionClaim?.id === claimTag && item.pending ? resolvedPayload : item
        )
      )
      notifyPlayHudRefresh()
      void loadData()
    } catch {
      setCelebrationQueue(prev => prev.filter(item => item.missionClaim?.id !== claimTag))
      toast.error('Erro ao resgatar missão.')
    } finally {
      setBusyAction(null)
    }
  }

  const profile = meData?.profile
  const levelProgress = meData?.levelProgress
  const snakeStats = meData?.snakeStats
  const actor = meData?.actor
  const isReadOnly = Boolean(actor?.isGuardianReadOnly || actor?.isMirrorSession)
  const coins = Number(profile?.coins || 0)
  const playRules = meData?.playConfigSummary?.rules || {}
  const snakeEnabledForStudent = Boolean(actor?.isStaff) || playRules.snakeEnabled !== false
  const snakeCanCreateRoom = Boolean(actor?.isStaff) || playRules.snakeAllowStudentCreateRoom !== false
  const snakeAllowedModes: SnakeGameMode[] = Array.isArray(playRules.snakeAllowedModes)
    ? playRules.snakeAllowedModes
    : SNAKE_MODES.map(m => m.id)
  const snakeBotsAllowed = Boolean(actor?.isStaff) || playRules.snakeBotsEnabled !== false
  const isStaffActor = Boolean(actor?.isStaff)
  const snakePowersGloballyEnabled = playRules.snakePowersEnabled !== false
  const snakePowersAllowed = isStaffActor || snakePowersGloballyEnabled
  const snakeAllowedPowers: SnakePowerId[] = Array.isArray(playRules.snakeAllowedPowers)
    ? playRules.snakeAllowedPowers
    : ALL_SNAKE_POWER_IDS
  const snakeShopEnabled = playRules.snakeShopEnabled !== false
  const snakeShopPriceAdjustPct = Number(playRules.snakeShopPriceAdjustPct || 0)
  const snakeArenaElementsCfg = useMemo(
    () => normalizeSnakeArenaElements(playRules.snakeArenaElements, playRules.snakeWeathersEnabled),
    [playRules.snakeArenaElements, playRules.snakeWeathersEnabled]
  )
  const snakeSpecialEventsCfg = useMemo(
    () => normalizeSnakeSpecialEvents(playRules.snakeSpecialEvents),
    [playRules.snakeSpecialEvents]
  )
  const visibleSnakePowers = useMemo(
    () =>
      isStaffActor
        ? ALL_SNAKE_POWER_IDS
        : snakePowersGloballyEnabled
          ? ALL_SNAKE_POWER_IDS.filter(pid => snakeAllowedPowers.includes(pid))
          : [],
    [isStaffActor, snakePowersGloballyEnabled, snakeAllowedPowers]
  )
  const visibleArenaElements = useMemo(
    () =>
      isStaffActor
        ? ARENA_ELEMENTS
        : snakeArenaElementsCfg.enabled
          ? ARENA_ELEMENTS.filter(el => snakeArenaElementsCfg.enabledElements.includes(el.id))
          : [],
    [isStaffActor, snakeArenaElementsCfg]
  )
  const visibleSpecialEvents = useMemo(
    () =>
      isStaffActor
        ? SPECIAL_MATCH_EVENTS
        : snakeSpecialEventsCfg.enabled
          ? SPECIAL_MATCH_EVENTS.filter(ev => snakeSpecialEventsCfg.allowedEvents.includes(ev.id))
          : [],
    [isStaffActor, snakeSpecialEventsCfg]
  )
  const snakePowerDurationSec = Math.max(
    1,
    Math.round(Number(playRules.snakePowerDurationMs || 10_000) / 1000)
  )
  const hasPowersGuideContent =
    isStaffActor ||
    visibleSnakePowers.length > 0 ||
    visibleArenaElements.length > 0 ||
    visibleSpecialEvents.length > 0

  const snakeMissions = useMemo(
    () =>
      (meData?.missions || []).filter(
        (m: any) => m.game_id === 'snake' || m.game_id === 'global'
      ),
    [meData?.missions]
  )
  const {
    claimable: claimableSnakeMissions,
    inProgress: inProgressSnakeMissions,
    claimed: claimedSnakeMissions,
  } = useMemo(() => groupAndSortMissions(snakeMissions), [snakeMissions])

  const filteredSnakeMissions = useMemo(() => {
    if (snakeMissionFilter === 'all') return snakeMissions
    if (snakeMissionFilter === 'claimable') return claimableSnakeMissions
    if (snakeMissionFilter === 'claimed') return claimedSnakeMissions
    return [...claimableSnakeMissions, ...inProgressSnakeMissions, ...claimedSnakeMissions].filter(
      (m: any) => m.type === snakeMissionFilter
    )
  }, [claimableSnakeMissions, claimedSnakeMissions, inProgressSnakeMissions, snakeMissionFilter, snakeMissions])

  const snakeAchievements = useMemo(
    () =>
      (meData?.achievements || []).filter(
        (a: any) => a.game_id === 'snake' || a.category === 'cross_game'
      ),
    [meData?.achievements]
  )

  const filteredSnakeAchievements = useMemo(() => {
    const base = snakeAchievements.filter((a: any) => {
      if (snakeAchFilter === 'unlocked') return Boolean(a.unlocked)
      if (snakeAchFilter === 'locked') return !a.unlocked
      return true
    })
    return [...base].sort((a: any, b: any) => {
      if (Boolean(a.unlocked) !== Boolean(b.unlocked)) return a.unlocked ? -1 : 1
      return Number(b.progress_pct || 0) - Number(a.progress_pct || 0)
    })
  }, [snakeAchFilter, snakeAchievements])

  const unlockedSnakeAchievementsCount = useMemo(
    () => snakeAchievements.filter((a: any) => Boolean(a.unlocked)).length,
    [snakeAchievements]
  )

  const equippedSkin = useMemo(
    () => SNAKE_SKINS.find(s => s.id === cosmetics.skinId) || SNAKE_SKINS[0],
    [cosmetics.skinId]
  )
  const equippedHead = useMemo(
    () => SNAKE_HEADS.find(h => h.id === cosmetics.headId) || SNAKE_HEADS[0],
    [cosmetics.headId]
  )
  const equippedHat = useMemo(
    () => SNAKE_HATS.find(h => h.id === cosmetics.hatId) || SNAKE_HATS[0],
    [cosmetics.hatId]
  )
  const equippedTrail = useMemo(
    () => SNAKE_TRAILS.find(t => t.id === cosmetics.trailId) || SNAKE_TRAILS[0],
    [cosmetics.trailId]
  )

  const scrollToTabArea = useCallback(() => {
    const target =
      tabsSectionRef.current && tabsSectionRef.current.offsetParent !== null
        ? tabsSectionRef.current
        : tabPanelAnchorRef.current
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [])

  const selectTab = useCallback(
    (tab: LobbyTab, opts?: { subCosmetic?: CosmeticTab; scroll?: boolean }) => {
      setActiveTab(tab)
      if (opts?.subCosmetic) {
        setRequestedCosmeticTab(opts.subCosmetic)
      }
      dispatchSnakeLobbySync({ activeTab: tab })
      if (typeof window !== 'undefined') {
        try {
          const url = new URL(window.location.href)
          if (url.searchParams.get('tab') !== tab) {
            url.searchParams.set('tab', tab)
            window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
          }
        } catch {}
      }
      if (opts?.scroll) {
        if (loading) {
          pendingScrollRef.current = true
        } else {
          requestAnimationFrame(() => {
            window.setTimeout(scrollToTabArea, 60)
          })
        }
      }
    },
    [loading, scrollToTabArea]
  )

  const jumpToTab = useCallback(
    (tab: LobbyTab, subCosmetic?: CosmeticTab) => {
      selectTab(tab, { subCosmetic, scroll: true })
    },
    [selectTab]
  )

  const urlTabParam = searchParams?.get('tab')
  const urlCreateParam = searchParams?.get('create')
  const urlQuickParam = searchParams?.get('quick')
  useEffect(() => {
    if (!urlTabParam) return
    setActiveTab(normalizeSnakeLobbyTab(urlTabParam))
  }, [urlTabParam])

  useEffect(() => {
    if (loading || (urlCreateParam !== '1' && urlCreateParam !== 'true')) return
    setCreateDialogOpen(true)
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href)
        if (url.searchParams.has('create')) {
          url.searchParams.delete('create')
          window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
        }
      } catch {}
    }
  }, [loading, urlCreateParam])

  useEffect(() => {
    if (urlQuickParam !== '1' && urlQuickParam !== 'true') {
      quickParamTriggeredRef.current = false
      return
    }
    if (loading || quickParamTriggeredRef.current) return
    quickParamTriggeredRef.current = true
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href)
        if (url.searchParams.has('quick')) {
          url.searchParams.delete('quick')
          window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
        }
      } catch {}
    }
    void handleQuickPlayRef.current('arena_global')
  }, [loading, urlQuickParam])

  useEffect(() => {
    dispatchSnakeLobbySync({
      activeTab,
      openRoomsCount: visibleRooms.length,
      claimableMissionsCount: claimableSnakeMissions.length,
      quickPlayLoading: busyAction === 'play:arena_global',
      activePowersCount: isStaffActor
        ? snakePowersGloballyEnabled
          ? snakeAllowedPowers.length
          : 0
        : visibleSnakePowers.length,
      powerDurationSec: snakePowerDurationSec,
      hasPowersGuideContent,
    })
  }, [
    activeTab,
    visibleRooms.length,
    claimableSnakeMissions.length,
    busyAction,
    isStaffActor,
    snakePowersGloballyEnabled,
    snakeAllowedPowers.length,
    visibleSnakePowers.length,
    snakePowerDurationSec,
    hasPowersGuideContent,
  ])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onSelect = (ev: Event) => {
      const detail = (ev as CustomEvent<SnakeTabSelectPayload>).detail
      if (!detail?.tab) return
      selectTab(normalizeSnakeLobbyTab(detail.tab), { scroll: detail.scroll })
    }
    const onOpenCreate = () => {
      setCreateDialogOpen(true)
    }
    const onQuickPlay = () => {
      void handleQuickPlayRef.current('arena_global')
    }
    window.addEventListener(SNAKE_TAB_SELECT_EVENT, onSelect)
    window.addEventListener(SNAKE_CREATE_ROOM_OPEN_EVENT, onOpenCreate)
    window.addEventListener(SNAKE_QUICK_PLAY_EVENT, onQuickPlay)
    return () => {
      window.removeEventListener(SNAKE_TAB_SELECT_EVENT, onSelect)
      window.removeEventListener(SNAKE_CREATE_ROOM_OPEN_EVENT, onOpenCreate)
      window.removeEventListener(SNAKE_QUICK_PLAY_EVENT, onQuickPlay)
    }
  }, [selectTab])

  useEffect(() => {
    if (loading || !pendingScrollRef.current) return
    pendingScrollRef.current = false
    requestAnimationFrame(() => {
      window.setTimeout(scrollToTabArea, 60)
    })
  }, [loading, scrollToTabArea])

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-3 text-slate-300">
        <div className="w-11 h-11 rounded-full border-4 border-cyan-400/25 border-t-cyan-400 animate-spin" />
        <p className="text-sm font-bold">Preparando Hangar IMPACTO - Snake...</p>
      </div>
    )
  }

  if (!snakeEnabledForStudent) {
    return (
      <div className="max-w-lg mx-auto my-12 play-card rounded-3xl p-8 text-center space-y-4 border border-white/15">
        <div className="text-4xl">🐍</div>
        <h1 className="text-2xl font-black text-white play-display">IMPACTO - Snake Pausado</h1>
        <p className="text-sm text-slate-300 leading-relaxed">
          O jogo IMPACTO - Snake foi temporariamente pausado pela coordenação da escola. Você continua podendo jogar o Impacto - Quiz e personalizar seu perfil normalmente!
        </p>
        <Link
          href={withPlayContext('/impacto-play')}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-cyan-500 px-5 py-3 text-sm font-black text-white"
        >
          <ArrowLeft size={16} /> Voltar ao Hub dos Jogos
        </Link>
      </div>
    )
  }

  const snakeRoomsPanelProps = {
    isStaff: Boolean(actor?.isStaff),
    hasProfile: Boolean(profile),
    canCreateRoom: snakeCanCreateRoom,
    onQuickPlay: () => void handleQuickPlay('arena_global'),
    onOpenCreateRoom: () => setCreateDialogOpen(true),
    pinInput,
    onPinChange: setPinInput,
    pinError,
    onClearPinError: () => setPinError(null),
    onValidatePinBlur: () => {
      if (cleanPin.length > 0 && cleanPin.length < 6) {
        setPinError('Código incompleto — digite os 6 dígitos do PIN.')
      }
    },
    onSubmitPin: handlePinSubmit,
    pinInputRef,
    busyAction,
    visibleRooms,
    serverOffsetMs,
    refreshingRooms,
    onRefreshRooms: () => void loadRoomsOnly({ manual: true }),
    withPlayContext,
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6">
      {/* Top Bar: Título limpo à esquerda + navegação organizada à direita */}
      <header className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
          <SnakeGameIcon size="md" className="w-11 h-11 sm:w-14 sm:h-14" />
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
              <Sparkles size={11} aria-hidden="true" /> Arena Arcade Multiplayer
            </div>
            <h1 className="text-xl sm:text-3xl font-black text-white play-display tracking-tight truncate">
              IMPACTO <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-emerald-300 to-violet-400">- Snake</span>
            </h1>
          </div>
        </div>

        <nav aria-label="Navegação do jogo" className="flex items-center gap-2 shrink-0">
          <Link
            href={withPlayContext('/impacto-play')}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl sm:rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 hover:border-cyan-400/40 px-3 sm:px-4 py-2 sm:py-2.5 text-[11px] sm:text-xs font-black text-slate-200 hover:text-white transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <LayoutGrid size={13} className="text-cyan-300 shrink-0" aria-hidden="true" />
            <span>Hub dos Jogos</span>
            <ArrowLeft size={12} className="text-slate-400 shrink-0" aria-hidden="true" />
          </Link>
        </nav>
      </header>

      {/* Hero Principal do Jogador ou Banner Professor/Lousa */}
      {profile ? (
        activeTab !== 'personalizar' &&
        activeTab !== 'poderes' && (
          <SnakeHubHero
            profile={profile}
            isStaffMode={isStaffActor}
            levelProgress={levelProgress}
            snakeStats={snakeStats}
            totalWins={getTotalCompetitiveWins(profile.duel_wins, snakeStats?.wins)}
            unlockedAchievementsCount={unlockedSnakeAchievementsCount}
            totalAchievementsCount={snakeAchievements.length}
            onOpenTiersModal={() => setShowTiersModal(true)}
            onOpenSnakeShop={() => jumpToTab('personalizar')}
            onOpenCareerStats={() => jumpToTab('jogar')}
            onOpenMissions={() => jumpToTab('missoes')}
            withAlunoParam={withPlayContext}
          />
        )
      ) : (
        <section
          aria-label="Painel do professor na arena Snake"
          className="play-card play-hub-hero rounded-2xl sm:rounded-[2rem] p-5 sm:p-6 border border-cyan-400/25 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-300">
              <Tv size={12} aria-hidden="true" /> Modo Lousa & Espectador
            </span>
            <h2 className="text-xl font-black text-white play-display">
              Painel da Arena Snake — {actor?.displayName || 'Professor'}
            </h2>
            <p className="text-xs text-slate-300">
              Abra salas personalizadas para projetar na lousa ou entre com o PIN para acompanhar uma partida ao vivo.
            </p>
          </div>
          {activeTab !== 'salas' && (
          <form
            onSubmit={e => {
              e.preventDefault()
              void handleJoinByPin()
            }}
            className="flex items-center gap-2 w-full md:w-auto"
          >
            <div className="flex items-center gap-1.5 rounded-2xl bg-slate-950/75 border border-white/14 p-1.5 flex-1 md:w-64">
              <KeyRound size={15} className="ml-2 text-cyan-300 shrink-0" aria-hidden="true" />
              <label htmlFor={staffPinInputId} className="sr-only">
                PIN da sala Snake
              </label>
              <input
                id={staffPinInputId}
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={e => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="PIN da sala (6 dígitos)"
                className="play-input-bare flex-1 min-w-0 px-2 py-2 text-base sm:text-sm font-bold text-white placeholder:text-slate-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction === 'pin'}
                className="min-h-[38px] rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-3.5 text-xs font-black cursor-pointer transition shrink-0"
              >
                {busyAction === 'pin' ? '...' : 'Assistir'}
              </button>
            </div>
          </form>
          )}
        </section>
      )}

      {/* Stage (apenas na aba Início): Pré-Visualização ao Vivo + Acesso Rápido */}
      {activeTab === 'jogar' && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5 items-stretch">
        <article
          aria-labelledby="snake-preview-title"
          className="snake-preview-card lg:col-span-7 play-card rounded-2xl sm:rounded-3xl p-3 sm:p-4 border border-cyan-400/20 flex flex-col justify-between gap-2.5 sm:gap-3 relative overflow-hidden"
        >
          <header className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-cyan-300/90 leading-none">
                <span
                  aria-hidden="true"
                  className={
                    previewPaused
                      ? 'w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0'
                      : 'w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] shrink-0'
                  }
                />
                <span>Prévia ao Vivo</span>
              </div>
              <h2
                id="snake-preview-title"
                className="mt-1 text-sm sm:text-[15px] font-black text-white leading-tight flex flex-wrap items-center gap-x-1.5 gap-y-0.5 [text-wrap:balance]"
              >
                <span>{equippedSkin.name}</span>
                <span className="text-white/30" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-slate-200 font-bold text-xs sm:text-sm">
                  <span aria-hidden="true">{equippedHead.emoji}</span>
                  <span>{equippedHead.name}</span>
                </span>
              </h2>
            </div>
            <button
              type="button"
              aria-label="Trocar skin e cabeça da cobra"
              onClick={() => {
                playSfx.click()
                jumpToTab('personalizar', 'skin')
              }}
              className="shrink-0 inline-flex items-center gap-1.5 min-h-[36px] rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/35 hover:border-cyan-300/60 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-black text-cyan-200 hover:text-white cursor-pointer transition active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
            >
              <Palette size={13} className="text-cyan-300 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Visual</span>
              <span className="hidden sm:inline">Trocar Skin</span>
            </button>
          </header>

          <div className="relative rounded-xl sm:rounded-2xl overflow-hidden border border-white/10 bg-slate-950/90 flex-1 min-h-0 flex">
            <canvas
              ref={previewCanvasRef}
              width={640}
              height={240}
              aria-label="Pré-visualização animada da cobra com a skin, cabeça e rastro selecionados"
              className="w-full h-[128px] sm:h-44 lg:h-full lg:min-h-[200px] lg:max-h-[240px] object-cover block"
            />
            <button
              type="button"
              onClick={() => setPreviewPaused(prev => !prev)}
              aria-label={previewPaused ? 'Reproduzir pré-visualização da cobra' : 'Pausar pré-visualização da cobra'}
              className="snake-preview-pause-btn absolute bottom-2 right-2 min-h-[28px] rounded-lg bg-slate-950/75 hover:bg-slate-900/90 border border-white/15 px-2 py-1 text-[10.5px] font-bold text-slate-200 inline-flex items-center gap-1 backdrop-blur-md cursor-pointer transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
            >
              {previewPaused ? <Play size={11} aria-hidden="true" /> : <Pause size={11} aria-hidden="true" />}
              <span>{previewPaused ? 'Reproduzir' : 'Pausar'}</span>
            </button>
          </div>

          {(() => {
            const previewWidthScale = getSnakeWidthScale(previewMass).toFixed(1)
            const previewMassPct = Math.min(100, Math.max(0, ((previewMass - 140) / (4800 - 140)) * 100))
            return (
              <footer className="snake-preview-controls rounded-xl bg-white/[0.035] border border-white/[0.08] px-2.5 py-2 sm:px-3 sm:py-2">
                <label
                  htmlFor={sizeSliderId}
                  className="snake-preview-label inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-300 whitespace-nowrap"
                >
                  <span>Tamanho</span>
                  <span className="rounded-md bg-cyan-500/15 border border-cyan-400/30 px-1.5 py-0.5 text-[10.5px] font-black text-cyan-200 tabular-nums leading-none">
                    {previewWidthScale}×
                  </span>
                </label>
                <div className="snake-preview-slider-wrap flex items-center">
                  <input
                    id={sizeSliderId}
                    type="range"
                    min={140}
                    max={4800}
                    step={40}
                    value={previewMass}
                    aria-valuetext={`${previewWidthScale} vezes a largura base (${previewMass.toLocaleString('pt-BR')} massa)`}
                    onChange={e => setPreviewMass(Number(e.target.value))}
                    style={{ '--slider-progress': `${previewMassPct}%` } as React.CSSProperties}
                    className="play-range-slider snake-preview-slider"
                  />
                </div>
                <div
                  className="snake-preview-record inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 whitespace-nowrap tabular-nums"
                  title="Recorde pessoal de massa"
                >
                  <Trophy size={11} className="text-amber-300 shrink-0" aria-hidden="true" />
                  <span>Recorde</span>
                  <span className="font-black text-slate-200">
                    {Number(snakeStats?.bestMass || 0).toLocaleString('pt-BR')}
                  </span>
                  <span className="hidden sm:inline text-slate-500 font-semibold">massa</span>
                </div>
              </footer>
            )
          })()}
        </article>

        {/* Right Card (Desktop/Tablet): Acesso rápido limpo (Arena Global + Salas + Loadout) */}
        <section
          aria-labelledby="snake-instant-entry-title"
          className="hidden md:flex lg:col-span-5 play-card rounded-3xl p-5 sm:p-6 border border-white/12 flex-col justify-between gap-4"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-0.5">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  Acesso Rápido
                </span>
                <h2 id="snake-instant-entry-title" className="text-lg font-black text-white play-display">
                  Começar Partida
                </h2>
              </div>
              {visibleRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => jumpToTab('salas')}
                  className="rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 px-2.5 py-1 text-[11px] font-black text-emerald-200 tabular-nums shrink-0 cursor-pointer transition"
                >
                  {visibleRooms.length} {visibleRooms.length === 1 ? 'sala aberta' : 'salas abertas'}
                </button>
              )}
            </div>

            {/* 1. Partida Rápida */}
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleQuickPlay('arena_global')}
              className="group w-full min-h-[60px] rounded-2xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400 hover:brightness-105 text-slate-950 font-black py-3.5 px-4 flex items-center justify-between gap-3 shadow-[0_12px_32px_-8px_rgba(34,211,238,0.45)] cursor-pointer transition active:scale-[0.99] disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-slate-950/15 flex items-center justify-center shrink-0">
                  <Play size={19} fill="currentColor" aria-hidden="true" />
                </span>
                <span className="text-left leading-tight">
                  <span className="block text-sm sm:text-base font-black">
                    {busyAction === 'play:arena_global' ? 'Conectando à Arena...' : 'Jogar Arena Global'}
                  </span>
                  <span className="block text-[11px] font-bold text-slate-900/80">
                    Partida rápida com jogadores e bots
                  </span>
                </span>
              </span>
              <ArrowRight
                size={18}
                className="shrink-0 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </button>

            {/* 2. Atalho direto para a aba Salas (PIN, Criar Sala e Salas Ao Vivo) */}
            <button
              type="button"
              onClick={() => {
                playSfx.click()
                jumpToTab('salas')
              }}
              className="group w-full min-h-[60px] rounded-2xl bg-white/[0.045] hover:bg-white/[0.09] border border-white/12 hover:border-fuchsia-400/45 px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-300"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-fuchsia-500/18 border border-fuchsia-400/35 text-fuchsia-300 flex items-center justify-center shrink-0">
                  <Users size={18} aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-black text-white truncate">
                    Salas & Partidas
                  </span>
                  <span className="block text-[11px] font-medium text-slate-400 truncate">
                    Entrar com PIN, criar sala ou ver salas ao vivo
                  </span>
                </span>
              </span>
              <span className="inline-flex items-center gap-1 rounded-xl bg-fuchsia-500/18 border border-fuchsia-400/30 px-2.5 py-1.5 text-[11px] font-black text-fuchsia-200 group-hover:bg-fuchsia-500/28 shrink-0 transition">
                {visibleRooms.length > 0 ? `${visibleRooms.length} ao vivo` : 'Abrir'}
                <ChevronRight size={13} aria-hidden="true" />
              </span>
            </button>
          </div>

          {/* 3. Resumo Compacto do Equipamento da Cobra */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-slate-400">
              <span>Equipado na Arena</span>
              <button
                type="button"
                onClick={() => jumpToTab('personalizar', 'hat')}
                className="text-cyan-300 hover:text-cyan-200 cursor-pointer transition"
              >
                Garagem →
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => jumpToTab('personalizar', 'hat')}
                className="rounded-xl bg-slate-950/60 hover:bg-slate-900/90 border border-white/10 hover:border-cyan-400/35 px-3 py-2 text-left flex items-center gap-2 cursor-pointer transition min-w-0"
              >
                <span className="text-base shrink-0">{equippedHat.emoji}</span>
                <span className="min-w-0">
                  <span className="block text-[9px] font-bold uppercase text-slate-400">Acessório</span>
                  <span className="block text-[11px] font-black text-white truncate">{equippedHat.name}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => jumpToTab('personalizar', 'trail')}
                className="rounded-xl bg-slate-950/60 hover:bg-slate-900/90 border border-white/10 hover:border-cyan-400/35 px-3 py-2 text-left flex items-center gap-2 cursor-pointer transition min-w-0"
              >
                <span className="text-base shrink-0">{equippedTrail.emoji}</span>
                <span className="min-w-0">
                  <span className="block text-[9px] font-bold uppercase text-slate-400">Rastro Turbo</span>
                  <span className="block text-[11px] font-black text-white truncate">{equippedTrail.name}</span>
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Mobile Home Card: Salas Ao Vivo Abertas (Criar Sala, Entrar com PIN, Partida Rápida) */}
        <div className="md:hidden">
          <SnakeRoomsTabPanel {...snakeRoomsPanelProps} />
        </div>
      </div>
      )}

      {/* Navigation Tabs — Modern Animated Command Dock (Desktop/Tablet; on Mobile lives in the Sidebar) */}
      {(() => {
        const lobbyMeta = {
          openRoomsCount: visibleRooms.length,
          claimableMissionsCount: claimableSnakeMissions.length,
          activePowersCount: isStaffActor
            ? snakePowersGloballyEnabled
              ? snakeAllowedPowers.length
              : 0
            : visibleSnakePowers.length,
          powerDurationSec: snakePowerDurationSec,
        }
        const lobbyTabs = SNAKE_LOBBY_TABS.filter(
          tab =>
            (tab.id !== 'poderes' || hasPowersGuideContent) &&
            (tab.id !== 'missoes' || !isStaffActor)
        ).map(tab => {
          const powersMeta = tab.id === 'poderes' ? getSnakePowersTabMeta(lobbyMeta) : null
          return {
            ...tab,
            title: powersMeta ? powersMeta.title : tab.title,
            shortLabel: powersMeta ? powersMeta.shortLabel : tab.shortLabel,
            subtitle: getSnakeLobbyTabSubtitle(tab, lobbyMeta),
            icon: <SnakeTabIcon tabId={tab.id} size={18} />,
            badge:
              tab.id === 'salas' && visibleRooms.length > 0
                ? ({ count: visibleRooms.length, tone: 'live' } as const)
                : tab.id === 'missoes' && claimableSnakeMissions.length > 0
                  ? ({ count: claimableSnakeMissions.length, tone: 'reward' } as const)
                  : undefined,
          }
        })

        const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
          let nextIndex: number | null = null
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            nextIndex = (currentIndex + 1) % lobbyTabs.length
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            nextIndex = (currentIndex - 1 + lobbyTabs.length) % lobbyTabs.length
          } else if (e.key === 'Home') {
            nextIndex = 0
          } else if (e.key === 'End') {
            nextIndex = lobbyTabs.length - 1
          }
          if (nextIndex === null) return
          e.preventDefault()
          const nextTab = lobbyTabs[nextIndex]
          playSfx.click()
          selectTab(nextTab.id)
          tabRefs.current[nextTab.id]?.focus()
        }

        return (
          <div
            ref={tabsSectionRef}
            role="tablist"
            aria-label="Seções do IMPACTO - Snake"
            className={cn(
              'hidden md:grid md:grid-cols-3 gap-2.5 p-2 rounded-3xl bg-slate-950/75 border border-white/14 shadow-[0_16px_40px_-18px_rgba(0,0,0,0.85)] backdrop-blur-xl scroll-mt-4',
              lobbyTabs.length === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
            )}
          >
            {lobbyTabs.map((tab, idx) => {
              const isActive = activeTab === tab.id
              return (
                <motion.button
                  key={tab.id}
                  ref={el => {
                    tabRefs.current[tab.id] = el
                  }}
                  id={`${tablistId}-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isActive}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => {
                    playSfx.click()
                    selectTab(tab.id)
                  }}
                  onKeyDown={e => handleTabKeyDown(e, idx)}
                  whileHover={reducedMotion ? undefined : { y: -2, scale: 1.012 }}
                  whileTap={reducedMotion ? undefined : { scale: 0.985 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 28 }}
                  className={cn(
                    'group relative overflow-hidden rounded-2xl px-3.5 py-3 min-h-[62px] border text-left flex items-center justify-between gap-2.5 cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300',
                    isActive
                      ? cn('play-power-sheen text-white', tab.activeBorder, tab.activeGlow)
                      : 'bg-white/[0.045] hover:bg-white/[0.09] border-white/12 hover:border-white/28 text-slate-100'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="snake-lobby-active-tab-bg"
                      aria-hidden="true"
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 380, damping: 32 }
                      }
                      className={cn('pointer-events-none absolute inset-0 rounded-2xl', tab.activeBg)}
                    />
                  )}

                  {isActive && (
                    <motion.span
                      layoutId="snake-lobby-active-tab-bar"
                      aria-hidden="true"
                      transition={
                        reducedMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 32 }
                      }
                      className={cn(
                        'pointer-events-none absolute inset-x-4 bottom-0 h-[3px] rounded-full',
                        tab.activeBar
                      )}
                    />
                  )}

                  <span className="relative z-10 flex items-center gap-3 min-w-0 flex-1">
                    <span
                      className={cn(
                        'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 shadow-inner',
                        isActive ? tab.iconWrapActive : tab.iconWrapIdle
                      )}
                    >
                      {tab.icon}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs sm:text-[13px] font-black text-white leading-tight truncate">
                        {tab.title}
                      </span>
                      <span
                        className={cn(
                          'block text-[11px] font-semibold leading-tight truncate mt-0.5',
                          tab.badge?.tone === 'reward'
                            ? 'text-amber-300'
                            : isActive
                              ? 'text-slate-200'
                              : 'text-slate-400 group-hover:text-slate-300'
                        )}
                      >
                        {tab.subtitle}
                      </span>
                    </span>
                  </span>

                  {tab.badge && (
                    <span
                      className={cn(
                        'relative z-10 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black tabular-nums shrink-0',
                        tab.badge.tone === 'reward'
                          ? 'bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-[0_0_16px_rgba(245,158,11,0.55)]'
                          : 'bg-emerald-500/20 border border-emerald-400/45 text-emerald-200'
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'play-arena-beacon w-1.5 h-1.5 rounded-full shrink-0',
                          tab.badge.tone === 'reward' ? 'bg-slate-950 text-amber-200' : 'bg-emerald-400 text-emerald-400'
                        )}
                      />
                      <span>{tab.badge.count}</span>
                    </span>
                  )}
                </motion.button>
              )
            })}
          </div>
        )
      })()}

      <div ref={tabPanelAnchorRef} className="scroll-mt-4" />

      {/* TAB 1: Início & Resumo de Carreira */}
      {activeTab === 'jogar' && (
        <motion.div
          key="snake-panel-jogar"
          role="tabpanel"
          id={`${tablistId}-panel-jogar`}
          aria-labelledby={`${tablistId}-tab-jogar`}
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="space-y-6"
        >
          {/* Career Summary Bar */}
          {snakeStats ? (
            <div className="play-card rounded-3xl p-5 border border-white/12 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Trophy size={15} className="text-amber-300" /> Seu Desempenho no IMPACTO - Snake
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    jumpToTab('salas')
                  }}
                  className="text-xs font-black text-fuchsia-300 hover:text-fuchsia-200 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  Ver salas & PIN <ChevronRight size={13} aria-hidden="true" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="play-subcard rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-400">Partidas</div>
                  <div className="text-base font-black text-white tabular-nums">{snakeStats.matchesPlayed || 0}</div>
                </div>
                <div className="play-subcard rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-400">Vitórias</div>
                  <div className="text-base font-black text-emerald-300 tabular-nums">{snakeStats.wins || 0}</div>
                </div>
                <div className="play-subcard rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-400">Abates Totais</div>
                  <div className="text-base font-black text-rose-300 tabular-nums">{snakeStats.eliminationsTotal || 0}</div>
                </div>
                <div className="play-subcard rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-400">Recorde Abates</div>
                  <div className="text-base font-black text-orange-300 tabular-nums">{snakeStats.bestEliminationsMatch || 0}</div>
                </div>
                <div className="play-subcard rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-400">Maior Massa</div>
                  <div className="text-base font-black text-cyan-300 tabular-nums">{snakeStats.bestMass || 0}</div>
                </div>
                <div className="play-subcard rounded-2xl p-3 text-center">
                  <div className="text-[10px] font-bold text-slate-400">Largura Máx.</div>
                  <div className="text-base font-black text-violet-300 tabular-nums">{Number(snakeStats.bestWidthScale || 1).toFixed(1)}×</div>
                </div>
              </div>
              {(() => {
                const comboCounts =
                  snakeStats?.extraStats?.comboMasterCounts &&
                  typeof snakeStats.extraStats.comboMasterCounts === 'object'
                    ? snakeStats.extraStats.comboMasterCounts
                    : {}
                const comboTotal = Number(snakeStats?.extraStats?.comboMasterTotal || 0)
                const comboBonus = Number(snakeStats?.extraStats?.comboMasterBonusScore || 0)
                return (
                  <div className="rounded-2xl bg-slate-950/60 border border-amber-400/20 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                        ⚡ COMBO MASTER · Registros de Habilidade
                      </div>
                      <span className="text-[11px] font-black text-emerald-300 tabular-nums">
                        {comboTotal} executados · +{comboBonus.toLocaleString('pt-BR')} pts bônus
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                      {ALL_SNAKE_SKILL_COMBO_IDS.map(cid => {
                        const def = SNAKE_SKILL_COMBOS[cid]
                        const count = Number(comboCounts[cid] || 0)
                        return (
                          <div
                            key={cid}
                            title={def.description}
                            className="rounded-xl px-2.5 py-2 border flex items-center gap-2 bg-slate-900/70"
                            style={{
                              borderColor: count > 0 ? `${def.color}55` : 'rgba(255,255,255,0.08)',
                            }}
                          >
                            <span className="text-lg shrink-0">{def.icon}</span>
                            <div className="min-w-0">
                              <div className="text-[10px] font-black text-white truncate">{def.name}</div>
                              <div className="text-xs font-black tabular-nums" style={{ color: count > 0 ? def.color : '#64748b' }}>
                                {count}×
                              </div>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })()}
            </div>
          ) : (
            <div className="play-card rounded-3xl p-5 border border-white/12 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-sm font-black text-white">Pronto para comandar a arena?</h3>
                <p className="text-xs text-slate-400">
                  Abra a aba Salas para criar partidas personalizadas, entrar por PIN ou acompanhar salas ao vivo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  jumpToTab('salas')
                }}
                className="rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/32 border border-fuchsia-400/45 px-4 py-2 text-xs font-black text-fuchsia-100 cursor-pointer transition"
              >
                Abrir Salas →
              </button>
            </div>
          )}
        </motion.div>
      )}

      {/* TAB 2: Salas (Arena Global + Dificuldade + PIN + Criar Sala + Salas Ao Vivo Abertas) */}
      {activeTab === 'salas' && (
        <motion.div
          key="snake-panel-salas"
          role="tabpanel"
          id={`${tablistId}-panel-salas`}
          aria-labelledby={`${tablistId}-tab-salas`}
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
        >
          <SnakeRoomsTabPanel {...snakeRoomsPanelProps} />
        </motion.div>
      )}

      {/* TAB 2: Garagem & Loja Ultra Moderna de Skins, Cabeças, Acessórios & Rastros */}
      {activeTab === 'personalizar' && (
        <motion.div
          key="snake-panel-personalizar"
          role="tabpanel"
          id={`${tablistId}-panel-personalizar`}
          aria-labelledby={`${tablistId}-tab-personalizar`}
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
        >
          <SnakeGarageSection
            cosmetics={cosmetics}
            unlockedSet={unlockedSet}
            requestedCategory={requestedCosmeticTab}
            coins={coins}
            displayName={profile?.display_name || actor?.displayName || 'Jogador'}
            level={Number(levelProgress?.level || profile?.level || 1)}
            duelWins={Number(profile?.duel_wins || 0)}
            snakeWins={Number(snakeStats?.wins || 0)}
            bestMass={Number(snakeStats?.bestMass || 0)}
            avatarUrl={profile?.selected_avatar_url || '/play/avatars/default-impacto.png'}
            isReadOnly={isReadOnly}
            shopEnabled={isStaffActor ? true : snakeShopEnabled}
            shopPriceAdjustPct={snakeShopPriceAdjustPct}
            onCosmeticsUpdated={handleCosmeticsUpdated}
            onGoToMissions={() => jumpToTab(isStaffActor ? 'jogar' : 'missoes')}
          />
        </motion.div>
      )}

      {/* TAB 3: Poderes & Arena Elements */}
      {activeTab === 'poderes' && (
        <motion.div
          key="snake-panel-poderes"
          role="tabpanel"
          id={`${tablistId}-panel-poderes`}
          aria-labelledby={`${tablistId}-tab-poderes`}
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="space-y-6"
        >
          <SnakePowersShowcaseGrid
            powerEffects={playRules.snakePowerEffects}
            powerDurationMs={playRules.snakePowerDurationMs}
            allowedPowers={snakeAllowedPowers}
            powersEnabled={snakePowersGloballyEnabled}
            isStaff={isStaffActor}
          />

          {/* COMBO MASTER — Sistema de combos por habilidade */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  ⚡ COMBO MASTER — Combos por Habilidade
                  <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-400/15 border border-amber-400/45 text-amber-200">
                    CINEMATIC + PONTOS + PERFIL
                  </span>
                </h3>
                <p className="text-[11px] text-slate-300">
                  Jogadas de alto nível ativam animações cinematográficas, efeitos sonoros únicos, bônus na arena e contam para conquistas.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {ALL_SNAKE_SKILL_COMBO_IDS.map(cid => {
                const def = SNAKE_SKILL_COMBOS[cid]
                const careerCount = Number(snakeStats?.extraStats?.comboMasterCounts?.[cid] || 0)
                return (
                  <div
                    key={cid}
                    className="play-subcard rounded-2xl p-3.5 border flex flex-col justify-between gap-2.5"
                    style={{
                      borderColor: `${def.color}48`,
                      background: `linear-gradient(145deg, ${def.color}14 0%, rgba(15,23,42,0.82) 100%)`,
                    }}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-2xl">{def.icon}</span>
                        <span
                          className="text-[10px] font-black px-2 py-0.5 rounded-full border tabular-nums"
                          style={{
                            color: def.color,
                            borderColor: `${def.color}55`,
                            backgroundColor: `${def.color}1c`,
                          }}
                        >
                          +{def.bonusScore} pts
                        </span>
                      </div>
                      <h4 className="text-xs font-black text-white">{def.name}</h4>
                      <p className="text-[11px] text-slate-300 leading-snug">{def.description}</p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
                      <span className="text-[10px] font-bold text-slate-400 tabular-nums">
                        Seu histórico: <strong className="text-white">{careerCount}×</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => triggerGuideComboPreview(cid)}
                        className="inline-flex items-center gap-1 text-[10px] font-black px-2.5 py-1 rounded-lg border transition cursor-pointer hover:brightness-110"
                        style={{
                          background: `${def.color}24`,
                          borderColor: `${def.color}66`,
                          color: '#ffffff',
                        }}
                      >
                        <Play size={10} className="fill-current" /> Testar
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {visibleArenaElements.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-white">Novos Elementos Interativos na Arena</h3>
                <span className="text-[11px] font-bold text-slate-300">
                  {isStaffActor
                    ? snakeArenaElementsCfg.enabled
                      ? `${snakeArenaElementsCfg.enabledElements.length}/${ARENA_ELEMENTS.length} ativos`
                      : 'Elementos desativados pela coordenação'
                    : `${visibleArenaElements.length} ${visibleArenaElements.length === 1 ? 'ativo' : 'ativos'}`}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {visibleArenaElements.map(el => {
                  const isActive =
                    snakeArenaElementsCfg.enabled &&
                    snakeArenaElementsCfg.enabledElements.includes(el.id)
                  const dynamicDesc = getSnakeArenaElementDynamicCopy(el.id, snakeArenaElementsCfg)
                  return (
                    <div
                      key={el.title}
                      className={cn(
                        'play-subcard rounded-2xl p-3.5 border space-y-1.5 flex flex-col justify-between transition-opacity',
                        !isActive && 'opacity-55'
                      )}
                      style={{
                        borderColor: el.accentColor ? `${el.accentColor}44` : 'rgba(255,255,255,0.1)',
                      }}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xl">{el.icon}</span>
                          <div className="flex items-center gap-1.5">
                            {el.badge && (
                              <span
                                className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border"
                                style={{
                                  color: el.accentColor || '#38bdf8',
                                  borderColor: `${el.accentColor || '#38bdf8'}66`,
                                  background: `${el.accentColor || '#38bdf8'}1f`,
                                }}
                              >
                                {el.badge}
                              </span>
                            )}
                            {isStaffActor && !isActive && (
                              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200">
                                Desativado
                              </span>
                            )}
                          </div>
                        </div>
                        <h4 className="text-xs font-black text-white">{el.title}</h4>
                        <p className="text-[11px] text-slate-300 leading-snug">{dynamicDesc}</p>
                      </div>
                      {el.cinematic && (
                        <button
                          type="button"
                          onClick={() => triggerGuideEventPreview(el)}
                          className="mt-2 inline-flex items-center gap-1 self-start text-[10px] font-black px-2.5 py-1 rounded-lg border transition cursor-pointer hover:brightness-110"
                          style={{
                            background: `${el.accentColor || '#38bdf8'}22`,
                            borderColor: `${el.accentColor || '#38bdf8'}55`,
                            color: '#ffffff',
                          }}
                        >
                          <Play size={10} className="fill-current" /> Testar Animação
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {visibleSpecialEvents.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-black text-white">Eventos Especiais Durante as Partidas</h3>
                <span className="text-[11px] font-bold text-slate-300">
                  {isStaffActor
                    ? snakeSpecialEventsCfg.enabled
                      ? `${snakeSpecialEventsCfg.allowedEvents.length}/${SPECIAL_MATCH_EVENTS.length} ativos • a cada ${snakeSpecialEventsCfg.effects.eventIntervalSec}s`
                      : 'Eventos desativados pela coordenação'
                    : `${visibleSpecialEvents.length} ${visibleSpecialEvents.length === 1 ? 'ativo' : 'ativos'} • a cada ${snakeSpecialEventsCfg.effects.eventIntervalSec}s`}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {visibleSpecialEvents.map(ev => {
                  const isActive =
                    snakeSpecialEventsCfg.enabled &&
                    snakeSpecialEventsCfg.allowedEvents.includes(ev.id)
                  const dynamicDesc = getSnakeSpecialEventDynamicCopy(ev.id, snakeSpecialEventsCfg)
                  return (
                    <div
                      key={ev.title}
                      className={cn(
                        'play-subcard rounded-2xl p-4 border space-y-2 flex flex-col justify-between transition-opacity',
                        !isActive && 'opacity-55'
                      )}
                      style={{
                        borderColor: `${ev.accentColor || '#fb923c'}55`,
                        background: `linear-gradient(135deg, ${ev.accentColor || '#fb923c'}14 0%, rgba(15,23,42,0.75) 100%)`,
                      }}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-2xl">{ev.icon}</span>
                            <h4 className="text-sm font-black text-white">{ev.title}</h4>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border"
                              style={{
                                color: ev.accentColor,
                                borderColor: `${ev.accentColor}66`,
                                background: `${ev.accentColor}1f`,
                              }}
                            >
                              {ev.badge}
                            </span>
                            {isStaffActor && !isActive && (
                              <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200">
                                Desativado
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-200 leading-relaxed">{dynamicDesc}</p>
                      </div>
                      {ev.cinematic && (
                        <button
                          type="button"
                          onClick={() => triggerGuideEventPreview(ev)}
                          className="inline-flex items-center gap-1.5 self-start text-[11px] font-black px-3 py-1.5 rounded-xl border transition cursor-pointer hover:brightness-110"
                          style={{
                            background: `${ev.accentColor}26`,
                            borderColor: `${ev.accentColor}66`,
                            color: '#ffffff',
                          }}
                        >
                          <Play size={11} className="fill-current" /> Testar Cinematic
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {!isStaffActor &&
            visibleSnakePowers.length === 0 &&
            visibleArenaElements.length === 0 &&
            visibleSpecialEvents.length === 0 && (
              <div className="play-card rounded-2xl p-6 border border-white/10 text-center text-xs font-bold text-slate-300">
                Nenhum poder ou elemento especial está ativo na arena neste momento.
              </div>
            )}

          {eventPreviewCinematic &&
            typeof document !== 'undefined' &&
            createPortal(
              <div className="fixed inset-0 z-[75] pointer-events-none">
                <SnakeArenaEventCinematic cinematic={eventPreviewCinematic} />
              </div>,
              document.body
            )}
          {comboPreviewCinematic &&
            typeof document !== 'undefined' &&
            createPortal(
              <div className="fixed inset-0 z-[76] pointer-events-none">
                <SnakeComboMasterCinematic combo={comboPreviewCinematic} />
              </div>,
              document.body
            )}
        </motion.div>
      )}

      {/* TAB 4: Missões & Conquistas do Snake */}
      {activeTab === 'missoes' && (
        <motion.div
          key="snake-panel-missoes"
          role="tabpanel"
          id={`${tablistId}-panel-missoes`}
          aria-labelledby={`${tablistId}-tab-missoes`}
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="space-y-6"
        >
          {/* Header & Batch Claim */}
          <div className="play-card rounded-3xl p-4 sm:p-5 border border-white/12 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                  <Target size={18} className="text-emerald-300" /> Missões IMPACTO - Snake & Multi-Jogos
                </h3>
                <p className="text-xs text-slate-400">
                  {claimableSnakeMissions.length + claimedSnakeMissions.length}/{snakeMissions.length} concluídas neste ciclo •{' '}
                  {getMissionCycleInfo('daily').label} (diárias) • {getMissionCycleInfo('weekly').label} (semanais)
                </p>
              </div>
              {claimableSnakeMissions.length > 0 && !isReadOnly && (
                <button
                  type="button"
                  disabled={busyAction === 'claim_all'}
                  onClick={() => void handleClaimMission()}
                  className="play-power-sheen inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-black px-4 py-2.5 text-xs cursor-pointer shadow-lg transition disabled:opacity-60"
                >
                  <Gift size={15} />
                  {busyAction === 'claim_all'
                    ? 'Resgatando...'
                    : claimableSnakeMissions.length > 1
                      ? `Resgatar Tudo (${claimableSnakeMissions.length})`
                      : 'Resgatar Recompensa'}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: `Todas (${snakeMissions.length})` },
                  ...(claimableSnakeMissions.length > 0
                    ? [{ id: 'claimable' as const, label: `🎁 Prontas (${claimableSnakeMissions.length})` }]
                    : []),
                  { id: 'daily', label: '⚡ Diárias' },
                  { id: 'weekly', label: '🔥 Semanais' },
                  { id: 'epic', label: '👑 Épicas' },
                  { id: 'claimed', label: `✅ Resgatadas (${claimedSnakeMissions.length})` },
                ] as Array<{ id: 'all' | 'claimable' | 'daily' | 'weekly' | 'epic' | 'claimed'; label: string }>
              ).map(f => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSnakeMissionFilter(f.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer',
                    snakeMissionFilter === f.id
                      ? f.id === 'claimable'
                        ? 'bg-emerald-400 border-emerald-300 text-slate-950 shadow'
                        : 'bg-cyan-500/25 border-cyan-400/50 text-white'
                      : 'bg-slate-900/75 border-white/10 text-slate-300 hover:text-white'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {snakeMissionFilter === 'all' ? (
            <div className="space-y-5">
              {claimableSnakeMissions.length > 0 && (
                <section className="space-y-3">
                  <h4 className="text-sm font-black text-emerald-300 flex items-center gap-2">
                    <Gift size={16} /> Prontas para Resgatar ({claimableSnakeMissions.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {claimableSnakeMissions.map((m: any) => (
                      <MissionCard
                        key={m.id}
                        mission={m}
                        isReadOnly={isReadOnly}
                        claiming={busyAction === `claim:${m.id}`}
                        showActionLink={m.game_id !== 'snake'}
                        withAlunoParam={withPlayContext}
                        onClaim={id => void handleClaimMission(id)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {inProgressSnakeMissions.length > 0 && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-black text-white flex items-center gap-2">
                      <Flame size={16} className="text-cyan-300" /> Em Andamento ({inProgressSnakeMissions.length})
                    </h4>
                    <span className="text-[11px] font-semibold text-slate-400">Mais próximas do objetivo primeiro</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {inProgressSnakeMissions.map((m: any) => (
                      <MissionCard
                        key={m.id}
                        mission={m}
                        isReadOnly={isReadOnly}
                        claiming={busyAction === `claim:${m.id}`}
                        showActionLink={m.game_id !== 'snake'}
                        withAlunoParam={withPlayContext}
                        onClaim={id => void handleClaimMission(id)}
                      />
                    ))}
                  </div>
                </section>
              )}

              {claimedSnakeMissions.length > 0 && (
                <section className="space-y-3">
                  <button
                    type="button"
                    aria-expanded={
                      showClaimedSnakeMissions ||
                      claimableSnakeMissions.length + inProgressSnakeMissions.length === 0
                    }
                    onClick={() => setShowClaimedSnakeMissions(prev => !prev)}
                    className="w-full play-subcard hover:border-emerald-400/35 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 transition-all cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-black text-emerald-300">
                      <CheckCircle2 size={16} />
                      <span>Missões já resgatadas neste ciclo ({claimedSnakeMissions.length})</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300">
                      <span>
                        {showClaimedSnakeMissions ||
                        claimableSnakeMissions.length + inProgressSnakeMissions.length === 0
                          ? 'Ocultar'
                          : 'Mostrar'}
                      </span>
                      {showClaimedSnakeMissions ||
                      claimableSnakeMissions.length + inProgressSnakeMissions.length === 0 ? (
                        <ChevronUp size={15} />
                      ) : (
                        <ChevronDown size={15} />
                      )}
                    </span>
                  </button>

                  {(showClaimedSnakeMissions ||
                    claimableSnakeMissions.length + inProgressSnakeMissions.length === 0) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {claimedSnakeMissions.map((m: any) => (
                        <MissionCard
                          key={m.id}
                          mission={m}
                          isReadOnly={isReadOnly}
                          claiming={busyAction === `claim:${m.id}`}
                          showActionLink={false}
                          withAlunoParam={withPlayContext}
                          onClaim={id => void handleClaimMission(id)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          ) : filteredSnakeMissions.length === 0 ? (
            <div className="play-card rounded-2xl p-8 text-center space-y-2 border border-white/10">
              <p className="text-sm font-bold text-slate-200">Nenhuma missão encontrada neste filtro.</p>
              <button
                type="button"
                onClick={() => setSnakeMissionFilter('all')}
                className="text-xs font-black text-cyan-300 hover:underline cursor-pointer"
              >
                Ver todas as missões
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {filteredSnakeMissions.map((m: any) => (
                <MissionCard
                  key={m.id}
                  mission={m}
                  isReadOnly={isReadOnly}
                  claiming={busyAction === `claim:${m.id}`}
                  showActionLink={m.game_id !== 'snake'}
                  withAlunoParam={withPlayContext}
                  onClaim={id => void handleClaimMission(id)}
                />
              ))}
            </div>
          )}

          {/* Conquistas Snake & Multi-Jogos */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                <Trophy size={16} className="text-amber-300" /> Conquistas IMPACTO - Snake & Multi-Jogos (
                {unlockedSnakeAchievementsCount}/{snakeAchievements.length})
              </h3>
              <div className="flex gap-1 bg-slate-950/85 p-1 rounded-xl border border-white/12">
                {(
                  [
                    { id: 'all', label: `Todas (${snakeAchievements.length})` },
                    { id: 'unlocked', label: `Conquistadas (${unlockedSnakeAchievementsCount})` },
                    {
                      id: 'locked',
                      label: `Faltam (${Math.max(0, snakeAchievements.length - unlockedSnakeAchievementsCount)})`,
                    },
                  ] as const
                ).map(af => (
                  <button
                    key={af.id}
                    type="button"
                    onClick={() => setSnakeAchFilter(af.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer',
                      snakeAchFilter === af.id
                        ? 'bg-amber-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    )}
                  >
                    {af.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredSnakeAchievements.map((a: any) => {
                const pct = Number(a.progress_pct ?? (a.unlocked ? 100 : 0))
                return (
                  <div
                    key={a.id}
                    className={cn(
                      'play-subcard rounded-2xl p-3.5 border flex flex-col justify-between gap-2.5',
                      a.unlocked ? 'border-amber-400/45 bg-amber-500/10' : 'border-white/10 opacity-90'
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div className="text-2xl shrink-0">{a.icon}</div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-xs font-black text-white truncate">{a.title}</h4>
                          {a.unlocked ? (
                            <span className="text-[10px] font-black text-emerald-300 shrink-0">✓ Desbloq.</span>
                          ) : (
                            <Lock size={12} className="text-slate-400 shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-300 leading-snug">{a.description}</p>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 tabular-nums">
                        <span>+{a.reward_xp} XP · +{a.reward_coins} 🪙</span>
                        <span className={a.unlocked ? 'text-emerald-300' : 'text-slate-200'}>
                          {Number(a.current_count || 0).toLocaleString('pt-BR')}/
                          {Number(a.required_count || 1).toLocaleString('pt-BR')} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-950/90 overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            a.unlocked
                              ? 'bg-gradient-to-r from-amber-400 to-emerald-400'
                              : 'bg-gradient-to-r from-cyan-400 to-violet-400'
                          )}
                          style={{ width: `${Math.max(pct > 0 ? 4 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </motion.div>
      )}

      <SnakeCreateRoomDialog
        open={createDialogOpen}
        creating={busyAction === 'create'}
        isStaff={Boolean(actor?.isStaff)}
        defaultTurma={actor?.turma || profile?.turma || ''}
        defaultBotsEnabled={snakeBotsAllowed}
        defaultBotDifficulty={DEFAULT_SNAKE_BOT_DIFFICULTY}
        defaultBotCount={Number(playRules.snakeDefaultBotCount ?? 10)}
        defaultDurationSec={Number(playRules.snakeDefaultDurationSec ?? 240)}
        defaultStartingMass={
          playRules.snakeDefaultStartingMass === 320 || playRules.snakeDefaultStartingMass === 550
            ? playRules.snakeDefaultStartingMass
            : 160
        }
        defaultMinesEnabled={playRules.snakeMinesEnabledByDefault !== false}
        powersAllowed={snakePowersAllowed}
        allowedModes={snakeAllowedModes}
        allowedPowerIds={snakeAllowedPowers}
        powerEffects={playRules.snakePowerEffects}
        powerDurationMs={playRules.snakePowerDurationMs}
        onClose={() => setCreateDialogOpen(false)}
        onSubmit={handleCreateRoom}
      />

      {profile && (
        <TiersAndLevelsModal
          open={showTiersModal}
          wins={getTotalCompetitiveWins(profile.duel_wins, snakeStats?.wins)}
          quizWins={profile.duel_wins || 0}
          snakeWins={snakeStats?.wins || 0}
          xp={profile.xp || 0}
          level={levelProgress?.level || profile.level || 1}
          streak={profile.streak || 0}
          rewardsInfo={meData?.playConfigSummary?.rewardsInfo}
          onClose={() => setShowTiersModal(false)}
        />
      )}

      <RewardAchievementCinematic
        payload={celebrationQueue[0] || null}
        onDismiss={() => {
          setCelebrationQueue(prev => prev.slice(1))
          const pending = pendingLevelUpRef.current
          if (pending) {
            pendingLevelUpRef.current = null
            triggerLevelUpCinematic({
              ...pending.levelUp,
              onAfterDismiss: () => {
                if (pending.achievements.length > 0) {
                  setCelebrationQueue(prev => [...prev, { achievements: pending.achievements }])
                }
              },
            })
          }
        }}
      />
    </div>
  )
}

export default function ImpactoSnakeLobbyPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[70vh] flex items-center justify-center text-slate-300 text-sm font-bold">
          Carregando IMPACTO - Snake...
        </div>
      }
    >
      <SnakeLobbyInner />
    </Suspense>
  )
}

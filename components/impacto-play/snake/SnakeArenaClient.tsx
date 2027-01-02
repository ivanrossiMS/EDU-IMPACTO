'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Bot,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Crown,
  Eye,
  LogOut,
  Music,
  Swords,
  User,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'
import {
  ALL_SNAKE_POWER_IDS,
  SNAKE_ARENA_WEATHERS,
  SNAKE_BOT_DIFFICULTIES,
  SNAKE_MODES,
  SNAKE_POWERS,
  SNAKE_POWER_BANNER_MS,
  SNAKE_POWER_DURATION_MS,
  SNAKE_SKILL_COMBOS,
  SNAKE_SKINS,
  SNAKE_TEAM_META,
  normalizeSnakeBotDifficulty,
  normalizeSnakeMusicTrackId,
  type SnakeArenaWeatherId,
  type SnakeCosmeticsSelection,
  type SnakeGameMode,
  type SnakeMatchResultSummary,
  type SnakeMovementSpeedConfig,
  type SnakeMusicTrackId,
  type SnakePowerId,
  type SnakeRoomConfig,
  type SnakeSkillComboId,
  type SnakeTeamColor,
  type SnakeTeamStanding,
} from '@/lib/impacto-play/snake/types'
import {
  getSnakePowerDurationMs,
  normalizeSnakeArenaElements,
  normalizeSnakePowerEffects,
  normalizeSnakeSpecialEvents,
  type SnakeArenaElementId,
  type SnakeArenaElementsConfig,
  type SnakePowerEffectsConfig,
  type SnakeSpecialEventsConfig,
} from '@/lib/impacto-play/snake/snakeArenaConfig'
import {
  GOLDEN_PINATA_MAX_HP,
  SNAKE_BOSS_SKILL_META,
  SNAKE_BOSS_SKILL_RADII,
  SNAKE_POWER_RADII,
  SNAKE_WORLD_RADIUS,
  SpatialHashGrid,
  TURBO_GEM_RECHARGE,
  TURBO_ORB_RECHARGE,
  applyBlackHolePull,
  applyBossSeismicPulse,
  applyBossSiphon,
  applyChronoFieldSlow,
  applyFreezeWave,
  applyHurricanePush,
  applyLightningWhipStrike,
  applyReversePolarityRepel,
  applyVampireSiphon,
  buildSnakeTailPath,
  LIGHTNING_WHIP_SURGE_DURATION_TICKS,
  shouldTriggerLightningWhipSurge,
  computeCalibratedMassGain,
  createInitialBots,
  distanceToLineSegment,
  findSafeTeleportSpot,
  getBossArmorTier,
  getSnakeAttractRadius,
  getSnakeCameraZoom,
  getSnakeSegments,
  pushSnakePathPoint,
  getSnakeWidthRadius,
  getSnakeWidthScale,
  getWorldRadiusForMode,
  isFriendlySnakePair,
  normalizeSnakeAngle,
  pickRandomPower,
  resolveArenaWallBounce,
  resolveCircularBumperBounce,
  resolvePinataRamBounce,
  resolveSnakeMovementPhysics,
  stepTurboState,
  type SnakeAcidCloud,
  type SnakeBossSkillId,
  type SnakeBossThunderZone,
  type SnakeArmoredVault,
  type SnakeBonusGem,
  type SnakeBoostPad,
  type SnakeBumperPillar,
  type SnakeElectricMine,
  type SnakeEntity,
  type SnakeFloatingText,
  type SnakeFoodOrb,
  type SnakeFrenzyZone,
  type SnakeHeartLoot,
  type SnakeHyperLane,
  type SnakeMegaCore,
  type SnakeMysteryBox,
  type SnakeParticle,
  type SnakePolarityRepelZone,
  type SnakePowerCapsule,
  type SnakePrismSegment,
  type SnakeShockwaveRing,
  type SnakeTrailBomb,
  type SnakeVampireBeam,
  type SnakeWormhole,
} from '@/lib/impacto-play/snake/physics'
import {
  createBotAiState,
  getBotAiDifficultyProfile,
  stepBotAi,
  type BotAiState,
  type SnakeLayoutSnapshot,
} from '@/lib/impacto-play/snake/botAi'
import {
  createInitialArenaEventsState,
  dropSnakeCosmicKeys,
  getSnakeCarriedKeyCount,
  stepArenaEvents,
  type SnakeArenaCinematicEvent,
  type SnakeArenaEventsState,
  type SnakeSpecialMatchEventKind,
} from '@/lib/impacto-play/snake/arenaEvents'
import {
  SnakeArenaEventCinematic,
  type SnakeArenaEventCinematicState,
} from '@/components/impacto-play/snake/SnakeArenaEventCinematic'
import {
  createFadedHexFloorPattern,
  getTrailParticleSpec,
  renderSnakeArena,
} from '@/lib/impacto-play/snake/renderer'
import {
  beginTouchSteer,
  computeDirectSteerAngle,
  createTouchSteerState,
  endTouchSteer,
  stepTouchSteerVisual,
  updateTouchSteer,
  type TouchSteerState,
} from '@/lib/impacto-play/snake/touchSteer'
import { SnakeRealtimeBridge, type SnakeRemoteStatePacket } from '@/lib/impacto-play/snake/realtime'
import { snakeSfx } from '@/lib/impacto-play/snake/soundEffects'
import {
  duckSnakeMusicBriefly,
  isSnakeMusicMuted,
  resolveSnakeMusicIntensity,
  setSnakeMusicDucked,
  setSnakeMusicIntensity,
  setSnakeMusicMuted,
  startSnakeMusic,
  stopSnakeMusic,
  unlockSnakeMusicAudio,
} from '@/lib/impacto-play/snake/musicEngine'
import { isPlayMuted, setPlayMuted } from '@/lib/impacto-play/soundEffects'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { notifyPlayHudRefresh, triggerLevelUpCinematic } from '@/lib/impacto-play/hudEvents'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'
import { RewardCrateModal, type CrateApiPayload } from '@/components/impacto-play/RewardCrateModal'
import type { CrateTier } from '@/lib/impacto-play/rewardCrate'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import {
  SnakePowerCinematicOverlay,
  type SnakeCinematicEventFlash,
  type SnakePowerToastState,
} from '@/components/impacto-play/snake/SnakePowerCinematicOverlay'
import type { SnakePhoenixExplosionState } from '@/components/impacto-play/snake/SnakePhoenixExplosionCinematic'
import type { SnakeMidasCinematicState } from '@/components/impacto-play/snake/SnakeMidasCinematic'
import type {
  SnakeBossCinematicKind,
  SnakeBossCinematicState,
} from '@/components/impacto-play/snake/SnakeBossCinematic'
import type { SnakeLightningWhipCinematicState } from '@/components/impacto-play/snake/SnakeLightningWhipCinematic'
import type {
  SnakeUniversalCinematicPowerId,
  SnakeUniversalPowerCinematicState,
} from '@/components/impacto-play/snake/SnakeUniversalPowerCinematic'
import type { SnakeComboMasterCinematicState } from '@/components/impacto-play/snake/SnakeComboMasterCinematic'
import {
  SnakeMatchFinishCinematic,
  type SnakeFinalLeaderboardEntry,
} from '@/components/impacto-play/snake/SnakeMatchFinishCinematic'
import {
  buildSnakeFinalLeaderboard,
  sortSnakeRacers,
  toDepartedSnakeEntity,
  type SnakeDepartedParticipant,
} from '@/lib/impacto-play/snake/leaderboard'
import {
  formatSnakeShortName,
  formatSnakeShortTurma,
  resolveSnakeShortNames,
} from '@/lib/impacto-play/snake/nameFormat'
import { SnakeStartCountdownCinematic } from '@/components/impacto-play/snake/SnakeStartCountdownCinematic'
import {
  pickAdjacentSpectateTargetId,
  resolveSpectateTarget,
  type SpectatableSnakeSummary,
} from '@/lib/impacto-play/snake/spectator'
import {
  resolveCanvasViewportMetrics,
  syncCanvasToViewport,
  type SnakeViewportMetrics,
} from '@/lib/impacto-play/snake/viewport'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { cn } from '@/lib/utils'

interface KillFeedEntry {
  id: string
  text: string
  color: string
}

interface SnakeArenaClientProps {
  room: {
    id: string
    code?: string
    mode: SnakeGameMode
    title?: string
    duration_seconds?: number
    started_at?: string | null
    ends_at?: string | null
    remaining_seconds?: number
    server_now_ms?: number
    allow_bots?: boolean
    turma_nome?: string
    room_config?: Partial<SnakeRoomConfig>
  }
  sessionToken?: string | null
  player: {
    playerId: string
    displayName: string
    level: number
    xp?: number
    turma?: string
    team?: string | null
    avatarUrl?: string
    backgroundUrl?: string | null
    borderUrl?: string | null
    stickerUrls?: string[]
    passivePowers?: PassivePowerId[]
    isStaffSpectator?: boolean
    isStaffPlayer?: boolean
    isGuardianReadOnly?: boolean
  }
  cosmetics: SnakeCosmeticsSelection
  allowedPowers?: SnakePowerId[]
  runtimeRules?: {
    powerDurationMs?: number
    powerBannerDurationMs?: number
    weathersEnabled?: boolean
    powersEnabled?: boolean
    movementSpeeds?: Partial<SnakeMovementSpeedConfig>
    powerEffects?: Partial<SnakePowerEffectsConfig>
    arenaElements?: Partial<SnakeArenaElementsConfig>
    specialEvents?: Partial<SnakeSpecialEventsConfig>
    musicEnabled?: boolean
    musicTrack?: SnakeMusicTrackId
  }
  lobbyHref?: string
}

const ORB_COLORS = ['#22d3ee', '#a78bfa', '#f472b6', '#fbbf24', '#34d399', '#38bdf8', '#fb7185', '#a3e635']
const GEM_TEMPLATES = [
  { icon: '💎', label: '+18', mass: 18, score: 35, multi: 1 },
  { icon: '💰', label: '+20', mass: 20, score: 40, multi: 1 },
  { icon: '🍎', label: '+15', mass: 15, score: 30, multi: 1 },
  { icon: '⭐', label: '+24', mass: 24, score: 48, multi: 2 },
  { icon: '⚡', label: '+28', mass: 28, score: 55, multi: 2 },
]

function normalizeSnakeTurma(raw?: string | null): string {
  return String(raw || '')
    .split('•')[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

const TURMA_PALETTE = ['#a78bfa', '#22d3ee', '#f472b6', '#fbbf24', '#34d399', '#fb7185']

function getTurmaDisplayColor(turmaLabel: string): string {
  let hash = 0
  for (let i = 0; i < turmaLabel.length; i++) {
    hash = (hash * 31 + turmaLabel.charCodeAt(i)) | 0
  }
  return TURMA_PALETTE[Math.abs(hash) % TURMA_PALETTE.length]
}

function buildTeamStandings(
  mode: SnakeGameMode,
  racers: SnakeEntity[],
  localSnake: Pick<SnakeEntity, 'team' | 'turma'>
): SnakeTeamStanding[] {
  if (mode !== 'equipes' && mode !== 'batalha_turmas') return []
  const map = new Map<string, { id: string; label: string; color: string; score: number; kills: number; isMyTeam: boolean }>()
  const myTurmaNorm = normalizeSnakeTurma(localSnake.turma)
  for (const r of racers) {
    if (mode === 'equipes') {
      const tId = (r.team || 'azul') as SnakeTeamColor
      const meta = tId in SNAKE_TEAM_META ? SNAKE_TEAM_META[tId] : null
      const label = meta ? `${meta.emoji} ${meta.name}` : String(tId)
      const color = meta ? meta.color : r.skin.c1
      const prev = map.get(tId) || {
        id: tId,
        label,
        color,
        score: 0,
        kills: 0,
        isMyTeam: Boolean(localSnake.team && localSnake.team === tId),
      }
      prev.score += Math.round(r.mass)
      prev.kills += r.kills
      map.set(tId, prev)
    } else {
      const rawTurma = String(r.turma || 'Geral').split('•')[0].trim() || 'Geral'
      const normKey = normalizeSnakeTurma(rawTurma) || 'geral'
      const prev = map.get(normKey) || {
        id: normKey,
        label: rawTurma,
        color: getTurmaDisplayColor(normKey),
        score: 0,
        kills: 0,
        isMyTeam: Boolean(myTurmaNorm && myTurmaNorm === normKey),
      }
      prev.score += Math.round(r.mass)
      prev.kills += r.kills
      map.set(normKey, prev)
    }
  }
  return Array.from(map.values()).sort((a, b) => b.score - a.score)
}

function randomArenaPoint(maxR = SNAKE_WORLD_RADIUS - 220): { x: number; y: number } {
  const a = Math.random() * Math.PI * 2
  const d = Math.sqrt(Math.random()) * maxR
  return { x: Math.cos(a) * d, y: Math.sin(a) * d }
}

export const SnakeArenaClient: React.FC<SnakeArenaClientProps> = ({
  room,
  sessionToken,
  player,
  cosmetics,
  allowedPowers,
  runtimeRules,
  lobbyHref = '/impacto-play/snake',
}) => {
  const router = useRouter()
  const { withPlayContext } = usePlayContextParams()
  const arenaRootRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const viewportRef = useRef<SnakeViewportMetrics>(
    resolveCanvasViewportMetrics({
      windowInnerWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
      windowInnerHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
    })
  )

  const modeMeta = useMemo(
    () => SNAKE_MODES.find(m => m.id === room.mode) || SNAKE_MODES[0],
    [room.mode]
  )
  const arenaWorldRadius = useMemo(() => getWorldRadiusForMode(room.mode), [room.mode])
  const matchDurationSec = room.mode === 'sobrevivencia' ? 0 : Number(room.duration_seconds || modeMeta.defaultDurationSec || 180)
  const initialRemainingSec =
    room.mode === 'sobrevivencia'
      ? 0
      : typeof room.remaining_seconds === 'number'
        ? Math.max(0, room.remaining_seconds)
        : matchDurationSec
  const roomCfg = room.room_config
  const botDifficulty = useMemo(
    () => normalizeSnakeBotDifficulty(roomCfg?.botDifficulty),
    [roomCfg?.botDifficulty]
  )
  const botProfile = useMemo(() => getBotAiDifficultyProfile(botDifficulty), [botDifficulty])
  const effectiveBotCount = useMemo(() => {
    if (room.allow_bots === false) return 0
    if (typeof roomCfg?.botCount === 'number') {
      return Math.max(0, Math.min(18, roomCfg.botCount))
    }
    if (room.mode === 'duelo_1v1') return roomCfg?.invitedPlayerId ? 0 : 1
    return 10
  }, [room.allow_bots, room.mode, roomCfg?.botCount, roomCfg?.invitedPlayerId])
  const startingMass =
    roomCfg?.startingMass === 320 || roomCfg?.startingMass === 550 ? roomCfg.startingMass : 160
  const movementPhysics = useMemo(
    () => resolveSnakeMovementPhysics(roomCfg?.movementSpeeds ?? runtimeRules?.movementSpeeds),
    [roomCfg?.movementSpeeds, runtimeRules?.movementSpeeds]
  )
  const powerDurationMs = Math.max(
    4000,
    Math.min(20000, Number(runtimeRules?.powerDurationMs || SNAKE_POWER_DURATION_MS))
  )
  const powerBannerDurationMs = Math.max(
    1500,
    Math.min(8000, Number(runtimeRules?.powerBannerDurationMs || SNAKE_POWER_BANNER_MS))
  )
  const snakePowerEffects = useMemo(
    () => normalizeSnakePowerEffects(runtimeRules?.powerEffects, powerDurationMs),
    [runtimeRules?.powerEffects, powerDurationMs]
  )
  const snakeArenaElements = useMemo(
    () =>
      normalizeSnakeArenaElements(
        runtimeRules?.arenaElements,
        typeof runtimeRules?.weathersEnabled === 'boolean' ? runtimeRules.weathersEnabled : undefined
      ),
    [runtimeRules?.arenaElements, runtimeRules?.weathersEnabled]
  )
  const snakeSpecialEvents = useMemo(
    () => normalizeSnakeSpecialEvents(runtimeRules?.specialEvents),
    [runtimeRules?.specialEvents]
  )
  const isArenaElementEnabled = useCallback(
    (id: SnakeArenaElementId) =>
      snakeArenaElements.enabled && snakeArenaElements.enabledElements.includes(id),
    [snakeArenaElements]
  )
  const weathersEnabled =
    runtimeRules?.weathersEnabled !== false && isArenaElementEnabled('cosmic_weathers')
  const powersEnabledInRoom =
    (player.isStaffSpectator || runtimeRules?.powersEnabled !== false) &&
    roomCfg?.powersEnabled !== false &&
    (!Array.isArray(allowedPowers) || allowedPowers.length > 0)
  const powerPool = useMemo(
    () => (allowedPowers && allowedPowers.length > 0 ? allowedPowers : ALL_SNAKE_POWER_IDS),
    [allowedPowers]
  )

  const snakeMusicEnabled = runtimeRules?.musicEnabled !== false
  const snakeMusicTrack = useMemo(
    () => normalizeSnakeMusicTrackId(runtimeRules?.musicTrack),
    [runtimeRules?.musicTrack]
  )

  const [muted, setMuted] = useState(false)
  const [musicMuted, setMusicMuted] = useState(false)
  const [hudState, setHudState] = useState({
    mass: startingMass,
    score: startingMass,
    widthScale: getSnakeWidthScale(startingMass),
    kills: 0,
    regicides: 0,
    timeLeftSec: initialRemainingSec,
    elapsedSec: 0,
    stormPct: 100,
    rank: 1,
    totalRacers: 1,
    turboEnergy: 100,
    turboCooldownSec: 0,
    isBoosting: false,
    activePower: null as SnakePowerId | null,
    powerRemainingMs: 0,
    alive: true,
    spectatingId: '' as string,
    spectatingName: '' as string,
    spectatingLevel: 1,
    spectatingMass: startingMass,
    spectatingWidthScale: getSnakeWidthScale(startingMass),
    spectatingKills: 0,
    spectatingRank: 1,
    spectatingIsBot: false,
    spectatingTurma: '' as string,
    spectatingTeam: '' as string,
    spectatingTurretColor: '#22d3ee',
    onlinePeers: 1,
    weatherId: 'normal' as SnakeArenaWeatherId,
    weatherRemainingSec: 0,
    killStreak: 0,
    goldenPinataActive: false,
    goldenPinataHp: 0,
    goldenPinataMaxHp: GOLDEN_PINATA_MAX_HP,
    goldenPinataSkill: null as SnakeBossSkillId | null,
    goldenPinataSkillPhase: null as 'telegraph' | 'active' | 'recover' | null,
    goldenPinataTreasury: 0,
    goldenPinataStunned: false,
    goldenPinataArmorPlates: 0,
    goldenPinataMaxArmorPlates: 0,
    goldenPinataTier: 0 as 0 | 1 | 2 | 3,
    carriedKeys: 0,
    chamberUnlocked: 0,
    chamberOpen: false,
    trainActive: false,
    specialEvent: null as SnakeSpecialMatchEventKind | null,
  })
  const [powerActivationSeq, setPowerActivationSeq] = useState(0)
  const [whipSurgeSeq, setWhipSurgeSeq] = useState(0)
  const [weatherSeq, setWeatherSeq] = useState(0)
  const [eventFlash, setEventFlash] = useState<SnakeCinematicEventFlash | null>(null)
  const [arenaEventCinematic, setArenaEventCinematic] = useState<SnakeArenaEventCinematicState | null>(null)
  const [phoenixExplosion, setPhoenixExplosion] = useState<SnakePhoenixExplosionState | null>(null)
  const [midasCinematic, setMidasCinematic] = useState<SnakeMidasCinematicState | null>(null)
  const [bossCinematic, setBossCinematic] = useState<SnakeBossCinematicState | null>(null)
  const [lightningWhipCinematic, setLightningWhipCinematic] = useState<SnakeLightningWhipCinematicState | null>(null)
  const [universalPowerCinematic, setUniversalPowerCinematic] = useState<SnakeUniversalPowerCinematicState | null>(null)
  const [comboMasterCinematic, setComboMasterCinematic] = useState<SnakeComboMasterCinematicState | null>(null)
  const [leaderboard, setLeaderboard] = useState<
    Array<{
      id: string
      name: string
      level: number
      mass: number
      score: number
      kills: number
      isLocal: boolean
      isBot: boolean
      alive: boolean
      leftMatch?: boolean
      turma?: string
      team?: string
      turretColor: string
    }>
  >([])
  const [spectatePlayers, setSpectatePlayers] = useState<SpectatableSnakeSummary[]>([])
  const [spectateMenuOpen, setSpectateMenuOpen] = useState(false)
  const spectateMenuOpenRef = useRef(false)
  spectateMenuOpenRef.current = spectateMenuOpen
  const spectateBarRef = useRef<HTMLDivElement | null>(null)
  const spectateTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [teamBoard, setTeamBoard] = useState<Array<{ label: string; score: number; kills: number; color: string }>>([])
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([])
  const [powerToast, setPowerToast] = useState<SnakePowerToastState | null>(null)
  const [matchFinished, setMatchFinished] = useState(false)
  const [submittingFinish, setSubmittingFinish] = useState(false)
  const [startingPlayAgain, setStartingPlayAgain] = useState(false)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)
  const leaveConfirmRef = useRef(false)
  const [showTouchHint, setShowTouchHint] = useState(false)
  const touchHintShownRef = useRef(false)
  const touchHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const turboPointerIdRef = useRef<number | null>(null)
  const [mobileLeaderboardExpanded, setMobileLeaderboardExpanded] = useState(false)
  const [finalLeaderboard, setFinalLeaderboard] = useState<SnakeFinalLeaderboardEntry[]>([])
  const [finalTeamStandings, setFinalTeamStandings] = useState<SnakeTeamStanding[]>([])
  const [survivalEliminatedRank, setSurvivalEliminatedRank] = useState<number | null>(null)
  const survivalEliminatedRankRef = useRef<number | null>(null)
  const [draftSummary, setDraftSummary] = useState<SnakeMatchResultSummary | null>(null)
  const [finishResult, setFinishResult] = useState<{
    xpAwarded: number
    coinsAwarded: number
    isStaffNoXp?: boolean
    leveledUp?: boolean
    oldLevel?: number
    newLevel?: number
    summary: SnakeMatchResultSummary
    unlockedAchievements: CelebratedAchievement[]
    crateEligible?: boolean
    crateChancePct?: number | null
    crateTier?: CrateTier | null
    crateMatchId?: string
  } | null>(null)
  const [celebrationPayload, setCelebrationPayload] = useState<RewardCelebrationPayload | null>(null)
  const [showCrateModal, setShowCrateModal] = useState(false)
  const [crateClaimedPayload, setCrateClaimedPayload] = useState<CrateApiPayload | null>(null)
  const [introCountdownActive, setIntroCountdownActive] = useState(true)
  const introCountdownRef = useRef(true)

  const handleIntroCountdownComplete = useCallback(() => {
    introCountdownRef.current = false
    setIntroCountdownActive(false)
    const w = worldRef.current
    if (w) {
      w.frame = 0
      w.localSnake.spawnShieldTicks = 210
      const nowMs = Date.now()
      if (!room.ends_at) {
        w.startedAt = nowMs
        if (room.mode !== 'sobrevivencia' && matchDurationSec > 0) {
          w.endsAtMs = nowMs + matchDurationSec * 1000
        }
      } else {
        w.startedAt = Math.min(w.startedAt, nowMs)
      }
    }
  }, [matchDurationSec, room.ends_at, room.mode])

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const phoenixTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const midasTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bossCinematicTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const arenaEventCinematicTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lightningWhipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const universalPowerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const comboMasterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const comboMasterQueueRef = useRef<SnakeComboMasterCinematicState[]>([])
  const crateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const crateAutoOpenedRef = useRef(false)

  const dismissTouchHint = useCallback(() => {
    if (touchHintTimerRef.current) {
      clearTimeout(touchHintTimerRef.current)
      touchHintTimerRef.current = null
    }
    setShowTouchHint(false)
  }, [])

  useEffect(() => {
    leaveConfirmRef.current = leaveConfirmOpen
    if (leaveConfirmOpen && worldRef.current) {
      endTouchSteer(worldRef.current.touchSteer)
      worldRef.current.turboRequested = false
      turboPointerIdRef.current = null
    }
  }, [leaveConfirmOpen])

  useEffect(() => {
    if (introCountdownActive || matchFinished || player.isStaffSpectator || touchHintShownRef.current) {
      return
    }
    const isTouchCapable =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)')?.matches || navigator.maxTouchPoints > 0)
    if (!isTouchCapable) return
    touchHintShownRef.current = true
    setShowTouchHint(true)
    touchHintTimerRef.current = setTimeout(() => {
      setShowTouchHint(false)
      touchHintTimerRef.current = null
    }, 4200)
    return () => {
      if (touchHintTimerRef.current) {
        clearTimeout(touchHintTimerRef.current)
        touchHintTimerRef.current = null
      }
    }
  }, [introCountdownActive, matchFinished, player.isStaffSpectator])

  const currentMusicIntensityRef = useRef<'chill' | 'normal' | 'hype' | 'boss' | 'final_rush' | 'off'>('chill')

  const mutedToggle = useCallback(() => {
    const next = !isPlayMuted()
    setPlayMuted(next)
    setMuted(next)
    if (next) {
      stopSnakeMusic(0.1)
    } else if (
      snakeMusicEnabled &&
      !isSnakeMusicMuted() &&
      !matchFinished &&
      !player.isGuardianReadOnly &&
      currentMusicIntensityRef.current !== 'off'
    ) {
      unlockSnakeMusicAudio()
      startSnakeMusic({
        enabled: true,
        track: snakeMusicTrack,
        intensity: currentMusicIntensityRef.current,
      })
    }
  }, [matchFinished, player.isGuardianReadOnly, snakeMusicEnabled, snakeMusicTrack])

  const musicMutedToggle = useCallback(() => {
    const next = !isSnakeMusicMuted()
    setSnakeMusicMuted(next)
    setMusicMuted(next)
    if (
      !next &&
      snakeMusicEnabled &&
      !isPlayMuted() &&
      !matchFinished &&
      !player.isGuardianReadOnly &&
      currentMusicIntensityRef.current !== 'off'
    ) {
      unlockSnakeMusicAudio()
      startSnakeMusic({
        enabled: true,
        track: snakeMusicTrack,
        intensity: currentMusicIntensityRef.current,
      })
    }
  }, [matchFinished, player.isGuardianReadOnly, snakeMusicEnabled, snakeMusicTrack])

  useEffect(() => {
    setMuted(isPlayMuted())
    setMusicMuted(isSnakeMusicMuted())
  }, [])

  // Unlock Web Audio on first user gesture (Safari/iOS/Chrome autoplay policies) & clean up on unmount
  useEffect(() => {
    const handleUnlock = () => {
      unlockSnakeMusicAudio()
    }
    window.addEventListener('pointerdown', handleUnlock, { passive: true })
    window.addEventListener('keydown', handleUnlock, { passive: true })
    window.addEventListener('touchstart', handleUnlock, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', handleUnlock)
      window.removeEventListener('keydown', handleUnlock)
      window.removeEventListener('touchstart', handleUnlock)
      stopSnakeMusic(0.15)
    }
  }, [])

  // Adaptive background soundtrack synced to live game state
  useEffect(() => {
    const desiredIntensity = resolveSnakeMusicIntensity({
      introCountdownActive,
      matchFinished,
      isTimedMode: room.mode !== 'sobrevivencia',
      timeLeftSec: hudState.timeLeftSec,
      stormPct: hudState.stormPct,
      goldenPinataActive: hudState.goldenPinataActive,
      hasActivePower: Boolean(hudState.activePower),
      killStreak: hudState.killStreak,
      weatherId: hudState.weatherId,
      hasSpecialEvent: Boolean(hudState.specialEvent),
    })
    currentMusicIntensityRef.current = desiredIntensity

    if (
      !snakeMusicEnabled ||
      player.isGuardianReadOnly ||
      muted ||
      musicMuted ||
      desiredIntensity === 'off'
    ) {
      stopSnakeMusic(matchFinished ? 0.5 : 0.15)
      return
    }

    startSnakeMusic({
      enabled: true,
      track: snakeMusicTrack,
      intensity: desiredIntensity,
    })
    setSnakeMusicIntensity(desiredIntensity)
  }, [
    hudState.activePower,
    hudState.goldenPinataActive,
    hudState.killStreak,
    hudState.specialEvent,
    hudState.stormPct,
    hudState.timeLeftSec,
    hudState.weatherId,
    introCountdownActive,
    matchFinished,
    musicMuted,
    muted,
    player.isGuardianReadOnly,
    room.mode,
    snakeMusicEnabled,
    snakeMusicTrack,
  ])

  // Duck music softly when leave confirmation dialog is open
  useEffect(() => {
    setSnakeMusicDucked(leaveConfirmOpen)
  }, [leaveConfirmOpen])

  // Notify Play layout that we are inside an immersive full-screen match
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('impacto-play:immersive', { detail: { active: true } }))
    return () => {
      window.dispatchEvent(new CustomEvent('impacto-play:immersive', { detail: { active: false } }))
    }
  }, [])

  // Shared mutable game world ref (60fps zero React allocations)
  const worldRef = useRef<{
    localSnake: SnakeEntity
    bots: SnakeEntity[]
    remotePlayers: Map<
      string,
      {
        packet: SnakeRemoteStatePacket
        x: number
        y: number
        angle: number
        path: Array<{ x: number; y: number }>
        wasAlive: boolean
        lastSeen: number
        eliminationSeq?: number
      }
    >
    departedParticipants: Map<string, SnakeDepartedParticipant>
    eliminationCounter: number
    orbs: SnakeFoodOrb[]
    bonusGems: SnakeBonusGem[]
    powerCapsules: SnakePowerCapsule[]
    mysteryBoxes: SnakeMysteryBox[]
    boostPads: SnakeBoostPad[]
    mines: SnakeElectricMine[]
    megaCore: SnakeMegaCore
    megaCores: SnakeMegaCore[]
    baseGemCount: number
    frenzyZone: SnakeFrenzyZone
    hyperLanes: SnakeHyperLane[]
    bumperPillars: SnakeBumperPillar[]
    acidClouds: SnakeAcidCloud[]
    armoredVaults: SnakeArmoredVault[]
    trailBombs: SnakeTrailBomb[]
    prismSegments: SnakePrismSegment[]
    heartLoots: SnakeHeartLoot[]
    thunderZones: SnakeBossThunderZone[]
    vampireBeams: SnakeVampireBeam[]
    wormholes: SnakeWormhole[]
    polarityRepelZones: SnakePolarityRepelZone[]
    shockwaveRings: SnakeShockwaveRing[]
    floatingTexts: SnakeFloatingText[]
    arenaEvents: SnakeArenaEventsState
    weatherId: SnakeArenaWeatherId
    weatherEndFrame: number
    nextWeatherFrame: number
    nextPinataSpawnFrame: number
    nearMissCooldownTicks: number
    consecutiveKillWindowTicks: number
    portalManeuverTicks: number
    perfectDodgeCooldownTicks: number
    teamLegendCooldownTicks: number
    bossContributors: Set<string>
    comboMasterCounts: Partial<Record<SnakeSkillComboId, number>>
    comboMasterTotal: number
    comboMasterBonusScore: number
    seenRemoteFreezeIds: Set<string>
    particles: SnakeParticle[]
    screenParticles: SnakeParticle[]
    orbGrid: SpatialHashGrid<SnakeFoodOrb>
    botAiStates: Map<string, BotAiState>
    nextId: number
    frame: number
    startedAt: number
    endsAtMs: number | null
    stormRadius: number
    camX: number
    camY: number
    camZoom: number
    camShakeTicks: number
    camShakeIntensity: number
    pointerActive: boolean
    pointerScreenX: number
    pointerScreenY: number
    touchSteer: TouchSteerState
    turboRequested: boolean
    turboEnergy: number
    turboCooldownTicks: number
    wallBumpSfxCooldown: number
    gemsEaten: number
    megaCoresEaten: number
    mysteryBoxesOpened: number
    powersUsedCount: number
    powersUsedSet: Set<SnakePowerId>
    butterfliesCaught: number
    cosmicKeysCollected: number
    chambersOpened: number
    ufosIntercepted: number
    trainGemsEaten: number
    finished: boolean
    spectateTargetId: string | null
    contraTempoFrenzyAnnounced: boolean
    lastStormWarnStep: number
  } | null>(null)

  const realtimeRef = useRef<SnakeRealtimeBridge | null>(null)
  const finishSubmittedRef = useRef(false)
  const roomClosedPromiseRef = useRef<Promise<void> | null>(null)
  const rafIdRef = useRef<number>(0)
  const latestRemoteSnakesRef = useRef<SnakeEntity[]>([])

  const pushToast = useCallback(
    (payload: { powerId?: SnakePowerId; headline: string; detail: string; icon: string; color: string }) => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      setPowerToast({ id: `${Date.now()}-${Math.random()}`, ...payload })
      toastTimerRef.current = setTimeout(() => {
        setPowerToast(null)
      }, powerBannerDurationMs)
    },
    [powerBannerDurationMs]
  )

  const triggerEventFlash = useCallback(
    (payload: { headline: string; subline?: string; icon: string; color: string; secondaryColor?: string }) => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
      setEventFlash({ id: `${Date.now()}-${Math.random()}`, ...payload })
      flashTimerRef.current = setTimeout(() => {
        setEventFlash(null)
      }, 1550)
    },
    []
  )

  const triggerPhoenixExplosion = useCallback(
    (payload: { keptMass: number; massPct: number; knockedBackCount: number }) => {
      if (phoenixTimerRef.current) clearTimeout(phoenixTimerRef.current)
      setPhoenixExplosion({ id: `${Date.now()}-${Math.random()}`, ...payload })
      phoenixTimerRef.current = setTimeout(() => {
        setPhoenixExplosion(null)
      }, 2250)
    },
    []
  )

  const triggerMidasCinematic = useCallback(() => {
    if (midasTimerRef.current) clearTimeout(midasTimerRef.current)
    setMidasCinematic({ id: `${Date.now()}-${Math.random()}` })
    midasTimerRef.current = setTimeout(() => {
      setMidasCinematic(null)
    }, 2200)
  }, [])

  const triggerLightningWhipCinematic = useCallback(() => {
    if (lightningWhipTimerRef.current) clearTimeout(lightningWhipTimerRef.current)
    setLightningWhipCinematic({ id: `${Date.now()}-${Math.random()}` })
    lightningWhipTimerRef.current = setTimeout(() => {
      setLightningWhipCinematic(null)
    }, 2200)
  }, [])

  const triggerUniversalPowerCinematic = useCallback(
    (
      powerId: SnakeUniversalCinematicPowerId,
      opts?: { variant?: 'activate' | 'revive'; keptMass?: number; massPct?: number }
    ) => {
      if (universalPowerTimerRef.current) clearTimeout(universalPowerTimerRef.current)
      setUniversalPowerCinematic({
        id: `${Date.now()}-${Math.random()}`,
        powerId,
        variant: opts?.variant,
        keptMass: opts?.keptMass,
        massPct: opts?.massPct,
      })
      const durationMs = opts?.variant === 'revive' ? 2300 : 2200
      universalPowerTimerRef.current = setTimeout(() => {
        setUniversalPowerCinematic(null)
      }, durationMs)
    },
    []
  )

  const triggerBossCinematic = useCallback(
    (payload: {
      kind: SnakeBossCinematicKind
      headline: string
      subline: string
      accentValue?: string
    }) => {
      if (bossCinematicTimerRef.current) clearTimeout(bossCinematicTimerRef.current)
      duckSnakeMusicBriefly(0.45)
      setBossCinematic({ id: `${Date.now()}-${Math.random()}`, ...payload })
      bossCinematicTimerRef.current = setTimeout(() => {
        setBossCinematic(null)
      }, 2300)
    },
    []
  )

  const triggerArenaEventCinematic = useCallback((payload: SnakeArenaCinematicEvent) => {
    if (arenaEventCinematicTimerRef.current) clearTimeout(arenaEventCinematicTimerRef.current)
    setArenaEventCinematic({ id: `${Date.now()}-${Math.random()}`, ...payload })
    arenaEventCinematicTimerRef.current = setTimeout(() => {
      setArenaEventCinematic(null)
    }, 2200)
  }, [])

  const showNextComboMasterFromQueue = useCallback(() => {
    const nextItem = comboMasterQueueRef.current.shift() || null
    if (!nextItem) {
      setComboMasterCinematic(null)
      comboMasterTimerRef.current = null
      return
    }
    setComboMasterCinematic(nextItem)
    snakeSfx.comboMaster(nextItem.comboId)
    const waitMs = comboMasterQueueRef.current.length > 0 ? 1550 : 2200
    comboMasterTimerRef.current = setTimeout(() => {
      showNextComboMasterFromQueue()
    }, waitMs)
  }, [])

  const triggerComboMaster = useCallback(
    (comboId: SnakeSkillComboId) => {
      const w = worldRef.current
      if (!w || w.finished || player.isStaffSpectator) return
      const def = SNAKE_SKILL_COMBOS[comboId]
      const bonusScore = def.bonusScore
      w.comboMasterCounts[comboId] = (w.comboMasterCounts[comboId] || 0) + 1
      w.comboMasterTotal += 1
      w.comboMasterBonusScore += bonusScore
      w.localSnake.score += bonusScore

      const ft = w.floatingTexts.find(item => !item.active) || w.floatingTexts[0]
      if (ft) {
        ft.active = true
        ft.x = w.localSnake.x
        ft.y = w.localSnake.y - 34
        ft.vy = -1.55
        ft.text = `${def.icon} ${def.name.toUpperCase()} +${bonusScore}`
        ft.color = def.color
        ft.life = 1
        ft.decay = 0.018
        ft.scale = 1.2
      }
      const sw = w.shockwaveRings.find(r => !r.active)
      if (sw) {
        sw.active = true
        sw.x = w.localSnake.x
        sw.y = w.localSnake.y
        sw.r = 26
        sw.maxR = 230
        sw.color = def.color
        sw.life = 1
        sw.lineWidth = 4.5
      }

      const item: SnakeComboMasterCinematicState = {
        id: `${Date.now()}-${Math.random()}`,
        comboId,
        bonusScore,
        comboCountInMatch: w.comboMasterTotal,
      }
      comboMasterQueueRef.current.push(item)
      if (!comboMasterTimerRef.current) {
        showNextComboMasterFromQueue()
      }
    },
    [player.isStaffSpectator, showNextComboMasterFromQueue]
  )

  const pushKillFeed = useCallback((text: string, color = '#22d3ee') => {
    setKillFeed(prev => [{ id: `${Date.now()}-${Math.random()}`, text, color }, ...prev].slice(0, 4))
  }, [])

  const finalizeMatch = useCallback(
    async (explicitResult?: {
      isWinner?: boolean
      finalRank?: number
      snapshotMass?: number
      closeRoom?: boolean
      reason?: 'time_up' | 'survival_end' | 'closed'
    }) => {
      const world = worldRef.current
      if (!world || finishSubmittedRef.current) return
      finishSubmittedRef.current = true
      world.finished = true
      world.turboRequested = false
      world.pointerActive = false
      if (world.touchSteer.pointerId !== null) {
        try {
          if (arenaRootRef.current?.hasPointerCapture?.(world.touchSteer.pointerId)) {
            arenaRootRef.current.releasePointerCapture(world.touchSteer.pointerId)
          }
        } catch {
          // Ignore release errors when pointer already ended
        }
      }
      endTouchSteer(world.touchSteer)
      turboPointerIdRef.current = null
      world.localSnake.boost = false
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = 0
      }
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current)
        toastTimerRef.current = null
      }
      setPowerToast(null)
      setLeaveConfirmOpen(false)
      setMatchFinished(true)
      setSubmittingFinish(true)

      const ls = world.localSnake
      const metricValue = (r: SnakeEntity) =>
        room.mode === 'contra_tempo' ? Math.round(r.score) : Math.round(r.mass)

      const activeRemoteIds = new Set(latestRemoteSnakesRef.current.map(r => r.id))
      const departedSnakes =
        room.mode === 'sobrevivencia'
          ? Array.from(world.departedParticipants.values())
              .filter(d => d.id !== ls.id && !activeRemoteIds.has(d.id))
              .map(toDepartedSnakeEntity)
          : []

      const racersSnapshot = sortSnakeRacers(
        [
          ...(player.isStaffSpectator ? [] : [ls]),
          ...world.bots.filter(b => !b.isClone && !b.isGoldenPinata),
          ...latestRemoteSnakesRef.current,
          ...departedSnakes,
        ],
        room.mode
      )

      const computedTeamStandings = modeMeta.teamBased
        ? buildTeamStandings(room.mode, racersSnapshot, ls)
        : []
      setFinalTeamStandings(computedTeamStandings)

      setFinalLeaderboard(buildSnakeFinalLeaderboard(racersSnapshot, ls.id))

      const eliminatedInSurvival =
        room.mode === 'sobrevivencia' && (!ls.alive || survivalEliminatedRankRef.current !== null)
      const rank = eliminatedInSurvival
        ? explicitResult?.finalRank ||
          survivalEliminatedRankRef.current ||
          Math.max(2, racersSnapshot.findIndex(s => s.id === ls.id) + 1)
        : explicitResult?.finalRank ||
          Math.max(1, racersSnapshot.findIndex(s => s.id === ls.id) + 1)

      const hasTeamDraw =
        modeMeta.teamBased &&
        computedTeamStandings.length >= 2 &&
        computedTeamStandings[0].score === computedTeamStandings[1].score
      const teamWon =
        modeMeta.teamBased &&
        computedTeamStandings.length >= 2 &&
        !hasTeamDraw &&
        Boolean(computedTeamStandings[0]?.isMyTeam)

      const hasIndividualTopTie =
        !modeMeta.teamBased &&
        racersSnapshot.length >= 2 &&
        metricValue(racersSnapshot[0]) === metricValue(racersSnapshot[1])
      const individualWon =
        !modeMeta.teamBased &&
        racersSnapshot.length >= 2 &&
        rank === 1 &&
        !hasIndividualTopTie &&
        metricValue(ls) > 0

      const isWinner =
        player.isStaffSpectator || player.isGuardianReadOnly || eliminatedInSurvival
          ? false
          : explicitResult?.isWinner !== undefined
            ? explicitResult.isWinner
            : modeMeta.teamBased
              ? teamWon
              : individualWon
      const myTeamIndex = modeMeta.teamBased
        ? computedTeamStandings.findIndex(t => t.isMyTeam)
        : -1
      const teamRank = myTeamIndex >= 0 ? myTeamIndex + 1 : undefined
      const totalTeams = modeMeta.teamBased ? computedTeamStandings.length : undefined
      const myTeamScore = myTeamIndex >= 0 ? computedTeamStandings[myTeamIndex]?.score : undefined
      const isDraw =
        !isWinner &&
        !eliminatedInSurvival &&
        (modeMeta.teamBased
          ? hasTeamDraw &&
            computedTeamStandings.length > 0 &&
            myTeamScore !== undefined &&
            myTeamScore === computedTeamStandings[0]?.score
          : hasIndividualTopTie && rank === 1 && metricValue(ls) > 0)
      const totalParticipants = Math.max(rank, racersSnapshot.length)
      const durationSeconds = Math.max(10, Math.round((Date.now() - world.startedAt) / 1000))
      const finalMass = Math.round(explicitResult?.snapshotMass ?? ls.maxMass)

      // Fade out background music cleanly, play celebration fanfare once
      stopSnakeMusic(0.45)
      snakeSfx.matchFinish(isWinner, rank <= 3)

      // Notify connected peers if this client closed the room, then disconnect realtime cleanly
      const activeBridge = realtimeRef.current
      realtimeRef.current = null
      if (explicitResult?.closeRoom && activeBridge) {
        activeBridge.broadcastRoomFinished({
          roomId: room.id,
          endedBy: player.playerId,
          reason: explicitResult.reason || 'time_up',
        })
        setTimeout(() => {
          activeBridge.disconnect()
        }, 180)
      } else {
        activeBridge?.disconnect()
      }

      const summary: SnakeMatchResultSummary = {
        roomId: room.id,
        mode: room.mode,
        finalScore: Math.round(ls.score),
        maxMass: finalMass,
        maxWidthScale: Number(ls.maxWidthScale.toFixed(2)),
        eliminations: ls.kills,
        regicides: ls.regicides,
        deaths: ls.deaths,
        bonusGemsEaten: world.gemsEaten,
        megaCoresEaten: world.megaCoresEaten,
        mysteryBoxesOpened: world.mysteryBoxesOpened,
        powersUsedCount: world.powersUsedCount,
        powersUsed: Array.from(world.powersUsedSet),
        butterfliesCaught: world.butterfliesCaught,
        cosmicKeysCollected: world.cosmicKeysCollected,
        chambersOpened: world.chambersOpened,
        ufosIntercepted: world.ufosIntercepted,
        trainGemsEaten: world.trainGemsEaten,
        comboMasterCounts: { ...world.comboMasterCounts },
        comboMasterTotal: world.comboMasterTotal,
        comboMasterBonusScore: world.comboMasterBonusScore,
        durationSeconds,
        finalRank: rank,
        totalParticipants,
        teamRank,
        totalTeams,
        isWinner,
        isDraw,
      }
      setDraftSummary(summary)

      if (player.isStaffSpectator || player.isGuardianReadOnly) {
        if (explicitResult?.closeRoom) {
          roomClosedPromiseRef.current = apiFetch('/api/impacto-play/snake/rooms/close', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ roomId: room.id }),
          })
            .then(() => undefined)
            .catch(() => undefined)
        }
        setFinishResult({
          xpAwarded: 0,
          coinsAwarded: 0,
          summary,
          unlockedAchievements: [],
        })
        setSubmittingFinish(false)
        return
      }

      const submitPromise = (async () => {
        try {
          const res = await apiFetch('/api/impacto-play/snake/matches/finish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionToken,
              summary,
              cosmetics,
              closeRoom: Boolean(explicitResult?.closeRoom),
              wasSpectator: Boolean(player.isStaffSpectator),
            }),
          })
          const json = await res.json().catch(() => ({}))
          if (explicitResult?.closeRoom && !res.ok) {
            await apiFetch('/api/impacto-play/snake/rooms/close', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ roomId: room.id }),
            }).catch(() => {})
          }
          const details: CelebratedAchievement[] = Array.isArray(json?.newlyUnlockedAchievementDetails)
            ? json.newlyUnlockedAchievementDetails
            : []
          const isCrateEligible = Boolean(json?.crateEligible)
          const resolvedCrateChancePct =
            typeof json?.crateChancePct === 'number' ? json.crateChancePct : null
          const resolvedCrateTier = (json?.crateTier as CrateTier | null) || null
          const resolvedCrateMatchId = String(json?.crateMatchId || room.id)

          const effectiveSummary = res.ok
            ? {
                ...summary,
                isWinner: typeof json?.isWinner === 'boolean' ? json.isWinner : summary.isWinner,
              }
            : summary

          const isStaffNoXpResult = Boolean(json?.isStaffNoXp || player.isStaffPlayer)
          setFinishResult({
            xpAwarded: isStaffNoXpResult ? 0 : Number(json?.xpAwarded || 0),
            coinsAwarded: Number(json?.coinsAwarded || 0),
            isStaffNoXp: isStaffNoXpResult,
            leveledUp: isStaffNoXpResult ? false : Boolean(json?.leveledUp),
            oldLevel: Number(json?.oldLevel || player.level),
            newLevel: Number(json?.newLevel || player.level),
            summary: effectiveSummary,
            unlockedAchievements: details,
            crateEligible: isCrateEligible,
            crateChancePct: resolvedCrateChancePct,
            crateTier: resolvedCrateTier,
            crateMatchId: resolvedCrateMatchId,
          })
          notifyPlayHudRefresh()

          const openSnakeCrateIfPending = () => {
            if (
              isCrateEligible &&
              !player.isStaffSpectator &&
              !player.isGuardianReadOnly &&
              !crateAutoOpenedRef.current
            ) {
              crateAutoOpenedRef.current = true
              setShowCrateModal(true)
            }
          }

          if (!isStaffNoXpResult && json?.leveledUp && Number(json.newLevel) > Number(json.oldLevel || player.level)) {
            triggerLevelUpCinematic({
              playerId: player.playerId,
              oldLevel: Number(json.oldLevel || player.level),
              newLevel: Number(json.newLevel),
              xpEarned: Number(json.xpAwarded || 0),
              coinsEarned: Number(json.coinsAwarded || 0),
              displayName: player.displayName,
              avatar: {
                avatarUrl: player.avatarUrl,
                backgroundUrl: player.backgroundUrl,
                borderUrl: player.borderUrl,
              },
              source: 'snake',
              onAfterDismiss: () => {
                if (details.length > 0) {
                  setCelebrationPayload({ achievements: details })
                } else {
                  openSnakeCrateIfPending()
                }
              },
            })
          } else if (details.length > 0) {
            setCelebrationPayload({ achievements: details })
          } else if (isCrateEligible) {
            if (crateTimerRef.current) clearTimeout(crateTimerRef.current)
            crateTimerRef.current = setTimeout(() => {
              crateTimerRef.current = null
              openSnakeCrateIfPending()
            }, 650)
          }
        } catch {
          if (explicitResult?.closeRoom) {
            await apiFetch('/api/impacto-play/snake/rooms/close', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ roomId: room.id }),
            }).catch(() => {})
          }
          setFinishResult({
            xpAwarded: 0,
            coinsAwarded: 0,
            summary,
            unlockedAchievements: [],
            crateEligible: false,
          })
        } finally {
          setSubmittingFinish(false)
        }
      })()
      roomClosedPromiseRef.current = submitPromise
      await submitPromise
    },
    [cosmetics, player, room.id, room.mode, sessionToken]
  )

  const handleLeaveRoomOnly = useCallback(() => {
    const world = worldRef.current
    if (world) {
      world.finished = true
      world.turboRequested = false
      world.pointerActive = false
      if (world.touchSteer.pointerId !== null) {
        try {
          if (arenaRootRef.current?.hasPointerCapture?.(world.touchSteer.pointerId)) {
            arenaRootRef.current.releasePointerCapture(world.touchSteer.pointerId)
          }
        } catch {
          // Ignore release errors when pointer already ended
        }
      }
      endTouchSteer(world.touchSteer)
      turboPointerIdRef.current = null
    }
    if (rafIdRef.current) {
      cancelAnimationFrame(rafIdRef.current)
      rafIdRef.current = 0
    }
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current)
      toastTimerRef.current = null
    }
    // Deliberately keep room open on server so timer and other players continue!
    realtimeRef.current?.disconnect()
    realtimeRef.current = null
    router.push(lobbyHref)
  }, [lobbyHref, router])

  const handlePlayAgain = useCallback(async () => {
    if (startingPlayAgain) return
    setStartingPlayAgain(true)
    try {
      if (roomClosedPromiseRef.current) {
        await roomClosedPromiseRef.current.catch(() => {})
      }
      const res = await apiFetch('/api/impacto-play/snake/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: room.mode,
          quickMatch: true,
          forceNewRoom: true,
          excludeRoomId: room.id,
          botDifficulty,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json?.room?.id && String(json.room.id) !== String(room.id)) {
        try {
          sessionStorage.setItem(
            `impacto_snake_preboot_${json.room.id}`,
            JSON.stringify({ ts: Date.now(), data: json })
          )
        } catch {}
        router.push(
          withPlayContext(
            `/impacto-play/snake/${encodeURIComponent(json.room.id)}?mode=${encodeURIComponent(room.mode)}&token=${encodeURIComponent(json.sessionToken || '')}`
          )
        )
        return
      }
      router.push(lobbyHref)
    } catch {
      router.push(lobbyHref)
    } finally {
      setStartingPlayAgain(false)
    }
  }, [botDifficulty, lobbyHref, room.id, room.mode, router, startingPlayAgain, withPlayContext])

  const activatePowerNow = useCallback(
    (powerId: SnakePowerId) => {
      const world = worldRef.current
      if (!world || !world.localSnake.alive || world.finished) return
      const ls = world.localSnake
      // Never activate a new power while another power is still active!
      if (ls.activePower && ls.powerTicks > 0) return

      const effPowerDurationMs = getSnakePowerDurationMs(powerId, snakePowerEffects, powerDurationMs)
      const frames = Math.round(effPowerDurationMs / (1000 / 60))

      snakeSfx.power(powerId)
      world.powersUsedCount += 1
      world.powersUsedSet.add(powerId)
      setPowerActivationSeq(seq => seq + 1)

      const spawnScreenBursts = (count: number, colors: string[], kind: 'dot' | 'streak' = 'dot') => {
        const capped = Math.min(18, Math.max(8, Math.round(count * 0.35)))
        const W = viewportRef.current.width || window.innerWidth
        const H = viewportRef.current.height || window.innerHeight
        for (let i = 0; i < capped; i++) {
          const sp = world.screenParticles.find(p => !p.active)
          if (!sp) break
          sp.active = true
          sp.x = Math.random() * W
          sp.y = kind === 'dot' ? -10 : Math.random() * H
          sp.vx = kind === 'streak' ? (Math.random() - 0.5) * 10 : (Math.random() - 0.5) * 1.6
          sp.vy = kind === 'streak' ? (Math.random() - 0.5) * 10 : 1.8 + Math.random() * 3.2
          sp.r = 2 + Math.random() * 2.5
          sp.color = colors[i % colors.length]
          sp.life = 0.85
          sp.decay = 0.022
          sp.kind = kind
        }
      }

      if (powerId === 'teleport') {
        const prevX = ls.x
        const prevY = ls.y
        const allSnakes = [ls, ...world.bots]
        const hadCloseThreat = allSnakes.some(
          other =>
            other.alive &&
            other.id !== ls.id &&
            !other.isClone &&
            !isFriendlySnakePair(
              ls,
              other,
              modeMeta.friendlyFireOff,
              room.mode === 'batalha_turmas',
              normalizeSnakeTurma
            ) &&
            Math.hypot(other.x - prevX, other.y - prevY) < 250
        )
        const safe = findSafeTeleportSpot(arenaWorldRadius, allSnakes, world.stormRadius)
        const teleportInvincibilityTicks = Math.max(1, snakePowerEffects.teleportInvincibilitySec) * 60
        ls.x = safe.x
        ls.y = safe.y
        ls.path = buildSnakeTailPath(ls.x, ls.y, ls.angle, ls.mass)
        ls.spawnShieldTicks = Math.max(ls.spawnShieldTicks, teleportInvincibilityTicks)
        ls.activePower = 'teleport'
        ls.powerTicks = teleportInvincibilityTicks
        world.portalManeuverTicks = 330
        if (hadCloseThreat) {
          world.portalManeuverTicks = 0
          triggerComboMaster('portal_master')
        }
        for (const pt of [
          { x: prevX, y: prevY },
          { x: ls.x, y: ls.y },
        ]) {
          const sw = world.shockwaveRings.find(r => !r.active)
          if (sw) {
            sw.active = true
            sw.x = pt.x
            sw.y = pt.y
            sw.r = 24
            sw.maxR = 260
            sw.color = '#e879f9'
            sw.life = 1
            sw.lineWidth = 4.5
          }
        }
        spawnScreenBursts(48, ['#e879f9', '#38bdf8', '#ffffff'], 'streak')
      } else if (powerId === 'split') {
        // Spawns a decoy holographic clone running parallel!
        const cloneX = ls.x + Math.cos(ls.angle + 1.1) * 55
        const cloneY = ls.y + Math.sin(ls.angle + 1.1) * 55
        const cloneMass = Math.max(
          140,
          Math.round(ls.mass * (snakePowerEffects.splitCloneMassPct / 100))
        )
        const clone: SnakeEntity = {
          ...ls,
          id: `clone-${Date.now()}`,
          name: `${ls.name} (Clone)`,
          isBot: true,
          isLocal: false,
          isClone: true,
          cloneOwnerId: ls.id,
          x: cloneX,
          y: cloneY,
          angle: ls.angle + 0.32,
          targetAngle: ls.angle + 0.32,
          mass: cloneMass,
          path: buildSnakeTailPath(cloneX, cloneY, ls.angle + 0.32, cloneMass, 260),
          activePower: 'ghost',
          powerTicks: frames,
          respawnTicks: 0,
        }
        world.bots.push(clone)
        ls.activePower = 'split'
        ls.powerTicks = frames
        spawnScreenBursts(40, ['#34d399', '#22d3ee', '#ffffff'], 'streak')
      } else {
        ls.activePower = powerId
        ls.powerTicks = frames
        if (powerId === 'shield') ls.shieldCharges = snakePowerEffects.shieldCollisions
        if (powerId === 'second_chance') ls.secondChanceArmed = true
        if (powerId === 'phoenix') ls.phoenixArmed = true
        if (powerId === 'freeze') {
          applyFreezeWave({
            caster: ls,
            targets: world.bots,
            radius: snakePowerEffects.freezeRadius,
            durationTicks: frames,
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
          })
          if ((modeMeta.teamBased || room.mode === 'batalha_turmas') && world.teamLegendCooldownTicks === 0) {
            const freezeRadius = snakePowerEffects.freezeRadius
            const allySnakes = [...world.bots, ...latestRemoteSnakesRef.current].filter(
              a =>
                a.alive &&
                a.id !== ls.id &&
                !a.isClone &&
                !a.isGoldenPinata &&
                isFriendlySnakePair(ls, a, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma)
            )
            const savedByFreeze = world.bots.some(
              enemy =>
                enemy.alive &&
                !enemy.isClone &&
                !enemy.isGoldenPinata &&
                !isFriendlySnakePair(ls, enemy, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma) &&
                Math.hypot(enemy.x - ls.x, enemy.y - ls.y) <= freezeRadius + 24 &&
                allySnakes.some(ally => Math.hypot(ally.x - enemy.x, ally.y - enemy.y) < 300)
            )
            if (savedByFreeze) {
              world.teamLegendCooldownTicks = 240
              triggerComboMaster('team_legend')
            }
          }
          const sw = world.shockwaveRings.find(r => !r.active)
          if (sw) {
            sw.active = true
            sw.x = ls.x
            sw.y = ls.y
            sw.r = 36
            sw.maxR = snakePowerEffects.freezeRadius
            sw.color = '#7dd3fc'
            sw.life = 1
            sw.lineWidth = 6
          }
          spawnScreenBursts(48, ['#e0f2fe', '#7dd3fc', '#38bdf8'], 'dot')
        } else if (powerId === 'turbo' || powerId === 'lightning_dash') {
          world.turboEnergy = 100
          world.turboCooldownTicks = 0
          if (powerId === 'lightning_dash') {
            ls.dashTicks = LIGHTNING_WHIP_SURGE_DURATION_TICKS
            setWhipSurgeSeq(seq => seq + 1)
            const sw = world.shockwaveRings.find(r => !r.active)
            if (sw) {
              sw.active = true
              sw.x = ls.x
              sw.y = ls.y
              sw.r = 28
              sw.maxR = 290
              sw.color = '#fde047'
              sw.life = 1
              sw.lineWidth = 5.5
            }
            const swInner = world.shockwaveRings.find(r => !r.active)
            if (swInner) {
              swInner.active = true
              swInner.x = ls.x
              swInner.y = ls.y
              swInner.r = 18
              swInner.maxR = 210
              swInner.color = '#38bdf8'
              swInner.life = 1
              swInner.lineWidth = 4
            }
            for (let li = 0; li < 20; li++) {
              const p = world.particles.find(pt => !pt.active)
              if (!p) break
              const ang = (li / 20) * Math.PI * 2 + Math.random() * 0.2
              const spd = 2.6 + Math.random() * 5.6
              p.active = true
              p.x = ls.x
              p.y = ls.y
              p.vx = Math.cos(ang) * spd
              p.vy = Math.sin(ang) * spd
              p.r = 3.2 + Math.random() * 3.6
              p.color = li % 3 === 0 ? '#ffffff' : li % 2 === 0 ? '#fde047' : '#38bdf8'
              p.shape = li % 2 === 0 ? 'bolt' : 'star'
              p.rot = ang
              p.life = 1
              p.decay = 0.024
            }
            const ft = world.floatingTexts.find(item => !item.active) || world.floatingTexts[0]
            if (ft) {
              ft.active = true
              ft.x = ls.x
              ft.y = ls.y - 24
              ft.vy = -1.45
              ft.text = '⚡ CHICOTE ELÉTRICO!'
              ft.color = '#fde047'
              ft.life = 1
              ft.decay = 0.02
              ft.scale = 1.24
            }
            world.camShakeTicks = Math.max(world.camShakeTicks, 8)
            world.camShakeIntensity = Math.max(world.camShakeIntensity, 4.5)
            triggerLightningWhipCinematic()
          }
          spawnScreenBursts(
            powerId === 'lightning_dash' ? 56 : 44,
            powerId === 'lightning_dash' ? ['#ffffff', '#fde047', '#38bdf8', '#22d3ee'] : ['#38bdf8', '#f472b6', '#ffffff'],
            'streak'
          )
        } else if (powerId === 'phoenix' || powerId === 'dominance' || powerId === 'midas_touch') {
          if (powerId === 'midas_touch' || powerId === 'phoenix') {
            const sw = world.shockwaveRings.find(r => !r.active)
            if (sw) {
              sw.active = true
              sw.x = ls.x
              sw.y = ls.y
              sw.r = 30
              sw.maxR = powerId === 'phoenix' ? 260 : SNAKE_POWER_RADII.midasTouch
              sw.color = powerId === 'phoenix' ? '#fb923c' : '#facc15'
              sw.life = 1
              sw.lineWidth = powerId === 'midas_touch' ? 6.5 : 5.5
            }
          }
          if (powerId === 'midas_touch') {
            const swInner = world.shockwaveRings.find(r => !r.active)
            if (swInner) {
              swInner.active = true
              swInner.x = ls.x
              swInner.y = ls.y
              swInner.r = 18
              swInner.maxR = 240
              swInner.color = '#fef08a'
              swInner.life = 1
              swInner.lineWidth = 4.5
            }
            for (let mi = 0; mi < 26; mi++) {
              const p = world.particles.find(pt => !pt.active)
              if (!p) break
              const ang = (mi / 26) * Math.PI * 2 + Math.random() * 0.25
              const spd = 2.4 + Math.random() * 5.2
              p.active = true
              p.x = ls.x
              p.y = ls.y
              p.vx = Math.cos(ang) * spd
              p.vy = Math.sin(ang) * spd
              p.r = 3.2 + Math.random() * 3.8
              p.color = mi % 3 === 0 ? '#ffffff' : mi % 2 === 0 ? '#fef08a' : '#facc15'
              p.shape = mi % 2 === 0 ? 'star' : 'coin'
              p.rot = Math.random() * Math.PI * 2
              p.life = 1
              p.decay = 0.022
            }
            const ft = world.floatingTexts.find(item => !item.active) || world.floatingTexts[0]
            if (ft) {
              ft.active = true
              ft.x = ls.x
              ft.y = ls.y - 24
              ft.vy = -1.45
              ft.text = '✨ TOQUE DE MIDAS!'
              ft.color = '#fef08a'
              ft.life = 1
              ft.decay = 0.02
              ft.scale = 1.24
            }
            world.camShakeTicks = Math.max(world.camShakeTicks, 10)
            world.camShakeIntensity = Math.max(world.camShakeIntensity, 5)
            triggerMidasCinematic()
          }
          spawnScreenBursts(
            powerId === 'phoenix' || powerId === 'midas_touch' ? 56 : 44,
            powerId === 'midas_touch'
              ? ['#ffffff', '#fef08a', '#facc15', '#f59e0b']
              : powerId === 'phoenix'
                ? ['#ffffff', '#fde047', '#fb923c', '#f43f5e']
                : ['#facc15', '#fb923c', '#f43f5e'],
            powerId === 'phoenix' || powerId === 'midas_touch' ? 'streak' : 'dot'
          )
        } else if (
          powerId === 'black_hole' ||
          powerId === 'chrono_field' ||
          powerId === 'hurricane' ||
          powerId === 'magnet' ||
          powerId === 'vampire_bite' ||
          powerId === 'reverse_polarity'
        ) {
          const meta = SNAKE_POWERS[powerId]
          const sw = world.shockwaveRings.find(r => !r.active)
          if (sw) {
            sw.active = true
            sw.x = ls.x
            sw.y = ls.y
            sw.r = 35
            sw.maxR =
              powerId === 'black_hole'
                ? snakePowerEffects.blackHoleRadius
                : powerId === 'hurricane'
                  ? snakePowerEffects.hurricaneRadius
                  : powerId === 'chrono_field'
                    ? snakePowerEffects.chronoRadius
                    : powerId === 'vampire_bite'
                      ? snakePowerEffects.vampireRadius
                      : powerId === 'reverse_polarity'
                        ? snakePowerEffects.reversePolarityRadius
                        : snakePowerEffects.magnetRadius
            sw.color = meta.color
            sw.life = 1
            sw.lineWidth = 5
          }
          if (powerId === 'hurricane') {
            const innerSw = world.shockwaveRings.find(r => !r.active)
            if (innerSw) {
              innerSw.active = true
              innerSw.x = ls.x
              innerSw.y = ls.y
              innerSw.r = 24
              innerSw.maxR = Math.round(snakePowerEffects.hurricaneRadius * 0.65)
              innerSw.color = '#e0f2fe'
              innerSw.life = 1
              innerSw.lineWidth = 6
            }
            for (let pi = 0; pi < 16; pi++) {
              const ang = (pi / 16) * Math.PI * 2
              const p = world.particles.find(pt => !pt.active)
              if (p) {
                p.active = true
                p.x = ls.x + Math.cos(ang) * 28
                p.y = ls.y + Math.sin(ang) * 28
                p.vx = Math.cos(ang + 0.35) * 9.5
                p.vy = Math.sin(ang + 0.35) * 9.5
                p.r = 5
                p.color = pi % 2 === 0 ? '#7dd3fc' : '#c4b5fd'
                p.life = 1
                p.decay = 0.032
                p.shape = 'ring'
              }
            }
            applyHurricanePush({
              caster: ls,
              targets: [ls, ...world.bots],
              stormRadius: world.stormRadius,
              friendlyFireOff: modeMeta.friendlyFireOff,
              isTurmaMode: room.mode === 'batalha_turmas',
              normalizeTurma: normalizeSnakeTurma,
              radiusOverride: snakePowerEffects.hurricaneRadius,
              burstMult: 2.3,
              frame: world.frame,
              trailBombs: world.trailBombs,
            })
          } else if (powerId === 'reverse_polarity') {
            const innerSw = world.shockwaveRings.find(r => !r.active)
            if (innerSw) {
              innerSw.active = true
              innerSw.x = ls.x
              innerSw.y = ls.y
              innerSw.r = 26
              innerSw.maxR = Math.round(snakePowerEffects.reversePolarityRadius * 0.6)
              innerSw.color = '#38bdf8'
              innerSw.life = 1
              innerSw.lineWidth = 5.5
            }
            for (let pi = 0; pi < 14; pi++) {
              const ang = (pi / 14) * Math.PI * 2
              const p = world.particles.find(pt => !pt.active)
              if (p) {
                p.active = true
                p.x = ls.x + Math.cos(ang) * 24
                p.y = ls.y + Math.sin(ang) * 24
                p.vx = Math.cos(ang) * 8.5
                p.vy = Math.sin(ang) * 8.5
                p.r = 4.5
                p.color = pi % 2 === 0 ? '#fb7185' : '#38bdf8'
                p.life = 1
                p.decay = 0.035
                p.shape = pi % 2 === 0 ? 'ring' : 'bolt'
              }
            }
          } else if (powerId === 'vampire_bite') {
            const innerSw = world.shockwaveRings.find(r => !r.active)
            if (innerSw) {
              innerSw.active = true
              innerSw.x = ls.x
              innerSw.y = ls.y
              innerSw.r = 22
              innerSw.maxR = Math.round(snakePowerEffects.vampireRadius * 0.68)
              innerSw.color = '#c084fc'
              innerSw.life = 1
              innerSw.lineWidth = 5
            }
            for (let pi = 0; pi < 14; pi++) {
              const ang = (pi / 14) * Math.PI * 2
              const p = world.particles.find(pt => !pt.active)
              if (p) {
                p.active = true
                p.x = ls.x + Math.cos(ang) * 26
                p.y = ls.y + Math.sin(ang) * 26
                p.vx = Math.cos(ang) * 7.2
                p.vy = Math.sin(ang) * 7.2
                p.r = 4.8
                p.color = pi % 2 === 0 ? '#fb7185' : '#c084fc'
                p.life = 1
                p.decay = 0.032
                p.shape = pi % 2 === 0 ? 'heart' : 'star'
              }
            }
          }
          spawnScreenBursts(48, [meta.color, meta.secondaryColor, '#ffffff'], 'streak')
        } else {
          const meta = SNAKE_POWERS[powerId]
          spawnScreenBursts(36, [meta.color, meta.secondaryColor, '#ffffff'], 'dot')
        }
      }

      if (powerId !== 'midas_touch' && powerId !== 'lightning_dash') {
        if (
          powerId === 'dominance' ||
          powerId === 'black_hole' ||
          powerId === 'hurricane' ||
          powerId === 'bomb_trail' ||
          powerId === 'freeze' ||
          powerId === 'phoenix' ||
          powerId === 'reverse_polarity'
        ) {
          world.camShakeTicks = Math.max(world.camShakeTicks, 7)
          world.camShakeIntensity = Math.max(world.camShakeIntensity, 4)
        }
        triggerUniversalPowerCinematic(powerId)
      }

      setHudState(prev => ({
        ...prev,
        activePower: ls.activePower,
        powerRemainingMs: Math.round((ls.powerTicks / 60) * 1000),
      }))
    },
    [arenaWorldRadius, powerDurationMs, snakePowerEffects, triggerLightningWhipCinematic, triggerMidasCinematic, triggerUniversalPowerCinematic]
  )

  // Initialize arena world + 60fps loop + Realtime
  useEffect(() => {
    if (finishSubmittedRef.current) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const miniCtx = miniCanvasRef.current?.getContext('2d') || null

    const arenaRoot = arenaRootRef.current
    const rotationTimers = new Set<ReturnType<typeof setTimeout>>()
    let orientationRafId = 0
    let viewportSyncUntilTs = typeof performance !== 'undefined' ? performance.now() + 800 : 0

    const syncCanvasViewport = (forceTransform = false): SnakeViewportMetrics => {
      const prev = viewportRef.current
      const result = syncCanvasToViewport(canvas, ctx, prev, arenaRoot, forceTransform)
      viewportRef.current = result.metrics

      if (result.resized) {
        if (window.scrollX !== 0 || window.scrollY !== 0) {
          window.scrollTo(0, 0)
        }
        const activeWorld = worldRef.current
        if (activeWorld) {
          if (result.orientationFlipped) {
            activeWorld.touchSteer.pendingX = null
            activeWorld.touchSteer.pendingY = null
          }
          if (!activeWorld.pointerActive) {
            activeWorld.pointerScreenX = result.metrics.offsetLeft + result.metrics.width * 0.7
            activeWorld.pointerScreenY = result.metrics.offsetTop + result.metrics.height * 0.5
          }
        }
      }
      return result.metrics
    }

    const handleViewportChange = () => {
      viewportSyncUntilTs = performance.now() + 700
      syncCanvasViewport(true)
    }

    const handleOrientationChange = () => {
      viewportSyncUntilTs = performance.now() + 800
      syncCanvasViewport(true)
      if (orientationRafId) cancelAnimationFrame(orientationRafId)
      orientationRafId = requestAnimationFrame(() => {
        orientationRafId = 0
        syncCanvasViewport(true)
      })
      for (const delayMs of [60, 180, 380]) {
        const timerId = setTimeout(() => {
          rotationTimers.delete(timerId)
          syncCanvasViewport(true)
        }, delayMs)
        rotationTimers.add(timerId)
      }
    }

    const handleVisibilityViewportSync = () => {
      if (document.visibilityState === 'visible') {
        handleOrientationChange()
      }
    }

    syncCanvasViewport(true)

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            viewportSyncUntilTs = performance.now() + 500
            syncCanvasViewport(true)
          })
        : null
    resizeObserver?.observe(canvas)
    if (arenaRoot) {
      resizeObserver?.observe(arenaRoot)
    }

    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('orientationchange', handleOrientationChange)
    window.addEventListener('pageshow', handleOrientationChange)
    window.visualViewport?.addEventListener('resize', handleViewportChange)
    document.addEventListener('visibilitychange', handleVisibilityViewportSync)

    const hexPattern = createFadedHexFloorPattern(ctx)
    const assignedTeam =
      room.mode === 'equipes'
        ? ((player.team ||
            roomCfg?.teamAssignments?.[player.playerId] ||
            roomCfg?.activeTeams?.[0] ||
            'azul') as SnakeTeamColor)
        : player.team || undefined
    const teamSkinOverride =
      room.mode === 'equipes' && assignedTeam && assignedTeam in SNAKE_TEAM_META
        ? SNAKE_SKINS.find(s => s.id === SNAKE_TEAM_META[assignedTeam as SnakeTeamColor].preferredSkinId)
        : null
    const localSkin =
      teamSkinOverride || SNAKE_SKINS.find(s => s.id === cosmetics.skinId) || SNAKE_SKINS[0]
    const startAngle = Math.random() * Math.PI * 2
    const startPos = player.isStaffSpectator
      ? { x: 0, y: 0 }
      : randomArenaPoint(Math.min(arenaWorldRadius - 320, 900))
    const initPath = buildSnakeTailPath(startPos.x, startPos.y, startAngle, startingMass, 140)

    const localSnake: SnakeEntity = {
      id: player.playerId,
      name: player.displayName,
      level: Math.max(1, Number(player.level || 1)),
      turma: player.turma,
      team: assignedTeam || undefined,
      isBot: false,
      isLocal: true,
      skin: localSkin,
      cosmetics,
      avatarUrl: player.avatarUrl,
      x: startPos.x,
      y: startPos.y,
      angle: startAngle,
      targetAngle: startAngle,
      mass: startingMass,
      alive: !player.isStaffSpectator,
      respawnTicks: 0,
      spawnShieldTicks: 210,
      boost: false,
      padBoostTicks: 0,
      path: initPath,
      gulpWave: 0,
      blinkSeed: 19,
      kills: 0,
      regicides: 0,
      deaths: 0,
      score: startingMass,
      maxMass: startingMass,
      maxWidthScale: getSnakeWidthScale(startingMass),
      multi: 1,
      multiTicks: 0,
      heldPower: null,
      activePower: null,
      powerTicks: 0,
      shieldCharges: 0,
      secondChanceArmed: false,
      phoenixArmed: false,
      frozenTicks: 0,
      wallBounceTicks: 0,
    }

    const botCount =
      room.allow_bots === false
        ? 0
        : typeof roomCfg?.botCount === 'number'
          ? Math.max(0, Math.min(18, roomCfg.botCount))
          : room.mode === 'duelo_1v1'
            ? roomCfg?.invitedPlayerId
              ? 0
              : 1
            : room.mode === 'sobrevivencia'
              ? 10
              : 10
    const bots = createInitialBots(botCount, room.mode, arenaWorldRadius, {
      excludedTurma: room.mode === 'batalha_turmas' && !player.isStaffSpectator ? player.turma : undefined,
      allowedTurmas: Array.isArray(roomCfg?.allowedTurmas) ? roomCfg.allowedTurmas : undefined,
      activeTeams: Array.isArray(roomCfg?.activeTeams) ? roomCfg.activeTeams : undefined,
      botDifficulty,
    })

    let idCounter = 1
    const orbGrid = new SpatialHashGrid<SnakeFoodOrb>(260)
    const makeOrb = (x: number, y: number, isLoot = false, val?: number, color?: string): SnakeFoodOrb => {
      const isRichNormal = !isLoot && Math.random() < 0.16
      return {
        id: idCounter++,
        x,
        y,
        r: isLoot
          ? 10.5 + Math.random() * 4
          : isRichNormal
            ? 9.2 + Math.random() * 2.5
            : 5.8 + Math.random() * 3.4,
        color: color || ORB_COLORS[Math.floor(Math.random() * ORB_COLORS.length)],
        value: val ?? (isLoot ? 9.5 : isRichNormal ? 5.5 : 2.8),
        isLoot,
        phase: Math.random() * Math.PI * 2,
      }
    }

    const isChuvaBonus = room.mode === 'chuva_bonus'
    const isFrenzy = roomCfg?.bonusDensity === 'frenzy' || isChuvaBonus
    const initialOrbCount =
      room.mode === 'duelo_1v1' ? 360 : isChuvaBonus ? 1050 : isFrenzy ? 880 : 720
    const orbs: SnakeFoodOrb[] = Array.from({ length: initialOrbCount }, () => {
      const p = randomArenaPoint(arenaWorldRadius - 140)
      return makeOrb(p.x, p.y, false)
    })

    const gemCount = isChuvaBonus ? 96 : isFrenzy ? 64 : room.mode === 'duelo_1v1' ? 22 : 42
    const bonusGems: SnakeBonusGem[] = Array.from({ length: gemCount }, () => {
      const p = randomArenaPoint(arenaWorldRadius - 240)
      const tpl = GEM_TEMPLATES[Math.floor(Math.random() * GEM_TEMPLATES.length)]
      return {
        id: idCounter++,
        x: p.x,
        y: p.y,
        r: 34,
        icon: tpl.icon,
        label: tpl.label,
        massValue: tpl.mass,
        scoreValue: tpl.score,
        multiBonus: tpl.multi,
        phase: Math.random() * Math.PI * 2,
      }
    })

    const capsuleCount = !powersEnabledInRoom
      ? 0
      : isChuvaBonus
        ? 45
        : isFrenzy
          ? 30
          : room.mode === 'duelo_1v1'
            ? 12
            : 22
    const powerCapsules: SnakePowerCapsule[] = Array.from({ length: capsuleCount }, () => {
      const p = randomArenaPoint(arenaWorldRadius - 260)
      return {
        id: idCounter++,
        powerId: pickRandomPower(powerPool),
        x: p.x,
        y: p.y,
        r: 40,
        phase: Math.random() * Math.PI * 2,
      }
    })

    const elEff = snakeArenaElements.effects
    const mysteryBoxCount = !isArenaElementEnabled('mystery_boxes')
      ? 0
      : isChuvaBonus
        ? Math.min(40, Math.round(elEff.mysteryBoxCount * 1.8))
        : isFrenzy
          ? Math.min(36, Math.round(elEff.mysteryBoxCount * 1.35))
          : room.mode === 'duelo_1v1'
            ? Math.max(3, Math.round(elEff.mysteryBoxCount * 0.45))
            : elEff.mysteryBoxCount
    const mysteryBoxes: SnakeMysteryBox[] = Array.from({ length: mysteryBoxCount }, () => {
      const p = randomArenaPoint(arenaWorldRadius - 280)
      return { id: idCounter++, x: p.x, y: p.y, r: 36, phase: Math.random() * Math.PI * 2 }
    })

    const boostPadCount = !isArenaElementEnabled('hyper_lanes')
      ? 0
      : room.mode === 'duelo_1v1'
        ? Math.min(8, elEff.boostPadCount)
        : elEff.boostPadCount
    const boostPads: SnakeBoostPad[] = Array.from({ length: boostPadCount }, (_, idx) => {
      const isInner = idx < 4
      const ringCount = isInner ? Math.min(4, boostPadCount) : Math.max(1, boostPadCount - 4)
      const ringIdx = isInner ? idx : idx - 4
      const a = (ringIdx / Math.max(1, ringCount)) * Math.PI * 2 + (isInner ? 0.35 : 0.15)
      const dist =
        room.mode === 'duelo_1v1'
          ? isInner
            ? 680
            : 1280
          : isInner
            ? 950
            : 1980
      return { x: Math.cos(a) * dist, y: Math.sin(a) * dist, angle: a + Math.PI / 2, r: 64 }
    })

    const mineCount = roomCfg?.minesEnabled === false ? 0 : room.mode === 'duelo_1v1' ? 5 : 10
    const mines: SnakeElectricMine[] = Array.from({ length: mineCount }, (_, idx) => {
      const p = randomArenaPoint(arenaWorldRadius - 360)
      return { id: idCounter++, x: p.x, y: p.y, r: 28, phase: idx * 0.7 }
    })

    const megaCoreCount = !isArenaElementEnabled('mega_core')
      ? 0
      : room.mode === 'duelo_1v1'
        ? Math.min(2, elEff.megaCoreCount)
        : isChuvaBonus
          ? Math.min(6, elEff.megaCoreCount + 1)
          : elEff.megaCoreCount
    const megaCores: SnakeMegaCore[] = Array.from({ length: megaCoreCount }, (_, idx) => {
      const a = (idx / Math.max(1, megaCoreCount)) * Math.PI * 2 + 0.7
      const dist = room.mode === 'duelo_1v1' ? 520 : 880
      return {
        x: Math.cos(a) * dist,
        y: Math.sin(a) * dist,
        angle: a + 1.2,
        r: 44,
        phase: idx * 1.9,
      }
    })
    const megaCore: SnakeMegaCore = megaCores[0] ?? {
      x: 0,
      y: 0,
      angle: 0,
      r: 0,
      phase: 0,
    }

    const frenzyZone: SnakeFrenzyZone = {
      x: 0,
      y: 0,
      r: room.mode === 'duelo_1v1' ? 420 : 560,
      multiplier: 2,
      phase: 0,
    }

    const laneScale = arenaWorldRadius / SNAKE_WORLD_RADIUS
    const allHyperLanes: SnakeHyperLane[] =
      room.mode === 'duelo_1v1'
        ? [
            { id: 1, x1: -1100 * laneScale, y1: -850 * laneScale, x2: 1100 * laneScale, y2: -850 * laneScale, width: 76, color: '#22d3ee', phase: 0 },
            { id: 2, x1: 1100 * laneScale, y1: 850 * laneScale, x2: -1100 * laneScale, y2: 850 * laneScale, width: 76, color: '#a855f7', phase: 1.5 },
          ]
        : [
            { id: 1, x1: -1950 * laneScale, y1: -1250 * laneScale, x2: 1950 * laneScale, y2: -1250 * laneScale, width: 84, color: '#22d3ee', phase: 0 },
            { id: 2, x1: 1950 * laneScale, y1: 1250 * laneScale, x2: -1950 * laneScale, y2: 1250 * laneScale, width: 84, color: '#a855f7', phase: 1.5 },
            { id: 3, x1: -1450 * laneScale, y1: 1700 * laneScale, x2: -1450 * laneScale, y2: -1700 * laneScale, width: 80, color: '#34d399', phase: 3.1 },
            { id: 4, x1: 1450 * laneScale, y1: -1700 * laneScale, x2: 1450 * laneScale, y2: 1700 * laneScale, width: 80, color: '#f472b6', phase: 4.5 },
          ]
    const hyperLanes: SnakeHyperLane[] = isArenaElementEnabled('hyper_lanes')
      ? allHyperLanes.slice(0, elEff.hyperLaneCount)
      : []

    const bumperCount = !isArenaElementEnabled('bumper_pillars')
      ? 0
      : room.mode === 'duelo_1v1'
        ? Math.min(4, elEff.bumperCount)
        : elEff.bumperCount
    const BUMPER_COLORS = ['#38bdf8', '#e879f9', '#34d399', '#facc15', '#fb7185', '#a78bfa']
    const bumperPillars: SnakeBumperPillar[] = Array.from({ length: bumperCount }, (_, idx) => {
      const a = (idx / Math.max(1, bumperCount)) * Math.PI * 2 + 0.45
      const d = room.mode === 'duelo_1v1' ? 860 : 1480
      return {
        id: idCounter++,
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        r: 44,
        color: BUMPER_COLORS[idx % BUMPER_COLORS.length],
        pulseTicks: 0,
        phase: idx * 1.1,
      }
    })

    const acidCloudCount = !isArenaElementEnabled('acid_clouds')
      ? 0
      : room.mode === 'duelo_1v1'
        ? Math.min(2, elEff.acidCloudCount)
        : elEff.acidCloudCount
    const acidClouds: SnakeAcidCloud[] = Array.from({ length: acidCloudCount }, (_, idx) => {
      const p = randomArenaPoint(arenaWorldRadius - 520)
      const a = Math.random() * Math.PI * 2
      return {
        id: idCounter++,
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * 0.65,
        vy: Math.sin(a) * 0.65,
        r: room.mode === 'duelo_1v1' ? 130 : 160,
        phase: idx * 2.1,
      }
    })

    const vaultCount = !isArenaElementEnabled('armored_vaults')
      ? 0
      : room.mode === 'duelo_1v1'
        ? Math.min(2, elEff.vaultCount)
        : elEff.vaultCount
    const armoredVaults: SnakeArmoredVault[] = Array.from({ length: vaultCount }, (_, idx) => {
      const a = (idx / Math.max(1, vaultCount)) * Math.PI * 2 + 0.8
      const d = room.mode === 'duelo_1v1' ? 480 : 1080
      return {
        id: idCounter++,
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        r: 48,
        hp: elEff.vaultHp,
        maxHp: elEff.vaultHp,
        hitFlashTicks: 0,
        phase: idx * 1.7,
      }
    })

    const shockwaveRings: SnakeShockwaveRing[] = Array.from({ length: 24 }, () => ({
      active: false,
      x: 0,
      y: 0,
      r: 20,
      maxR: 200,
      color: '#22d3ee',
      life: 0,
      lineWidth: 4,
    }))

    const floatingTexts: SnakeFloatingText[] = Array.from({ length: 24 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vy: -1.4,
      text: '',
      color: '#fde047',
      life: 0,
      decay: 0.024,
      scale: 1,
    }))

    const botAiStates = new Map<string, BotAiState>()
    for (const b of bots) {
      botAiStates.set(b.id, createBotAiState(b.angle, b.blinkSeed))
    }

    const particles: SnakeParticle[] = Array.from({ length: 240 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: 3,
      color: '#22d3ee',
      life: 0,
      decay: 0.03,
    }))
    const screenParticles: SnakeParticle[] = Array.from({ length: 80 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      r: 3,
      color: '#38bdf8',
      life: 0,
      decay: 0.02,
      kind: 'dot',
    }))

    const serverOffsetMs =
      typeof room.server_now_ms === 'number' && room.server_now_ms > 0
        ? room.server_now_ms - Date.now()
        : 0
    const computedStartedAt = room.started_at
      ? new Date(room.started_at).getTime() - serverOffsetMs
      : Date.now()
    const computedEndsAt =
      room.mode === 'sobrevivencia'
        ? null
        : room.ends_at
          ? new Date(room.ends_at).getTime() - serverOffsetMs
          : room.started_at
            ? computedStartedAt + matchDurationSec * 1000
            : typeof room.remaining_seconds === 'number'
              ? Date.now() + Math.max(0, room.remaining_seconds) * 1000
              : computedStartedAt + matchDurationSec * 1000

    const resolveRemoteSkin = (team?: string, remoteCosmetics?: SnakeCosmeticsSelection) => {
      const remoteTeam = team as SnakeTeamColor | undefined
      const teamSkin =
        room.mode === 'equipes' && remoteTeam && remoteTeam in SNAKE_TEAM_META
          ? SNAKE_SKINS.find(s => s.id === SNAKE_TEAM_META[remoteTeam].preferredSkinId)
          : null
      return teamSkin || SNAKE_SKINS.find(s => s.id === remoteCosmetics?.skinId) || SNAKE_SKINS[0]
    }

    const archiveDepartedSurvivalPlayer = (
      w: NonNullable<typeof worldRef.current>,
      pid: string,
      data: {
        name: string
        level: number
        turma?: string
        team?: string
        avatarUrl?: string
        cosmetics?: SnakeCosmeticsSelection
        mass: number
        kills: number
        score: number
        eliminationSeq?: number
      }
    ) => {
      if (room.mode !== 'sobrevivencia' || pid === w.localSnake.id) return
      const existingDeparted = w.departedParticipants.get(pid)
      const seq =
        data.eliminationSeq ?? existingDeparted?.eliminationSeq ?? ++w.eliminationCounter
      const resolvedCosmetics = data.cosmetics || cosmetics
      w.departedParticipants.set(pid, {
        id: pid,
        name: data.name,
        level: Math.max(1, Number(data.level || 1)),
        turma: data.turma,
        team: data.team,
        skin: resolveRemoteSkin(data.team, resolvedCosmetics),
        cosmetics: resolvedCosmetics,
        avatarUrl: data.avatarUrl,
        mass: Math.round(data.mass),
        kills: Math.max(0, Number(data.kills || 0)),
        score: Math.round(data.score),
        alive: false,
        leftMatch: true,
        eliminationSeq: seq,
      })
    }

    worldRef.current = {
      localSnake,
      bots,
      remotePlayers: new Map(),
      departedParticipants: new Map(),
      eliminationCounter: 0,
      orbs,
      bonusGems,
      powerCapsules,
      mysteryBoxes,
      boostPads,
      mines,
      megaCore,
      megaCores,
      baseGemCount: gemCount,
      frenzyZone,
      hyperLanes,
      bumperPillars,
      acidClouds,
      armoredVaults,
      trailBombs: [],
      prismSegments: [],
      heartLoots: [],
      thunderZones: [],
      vampireBeams: [],
      wormholes: (() => {
        const wd = Math.round(arenaWorldRadius * 0.44)
        const wy = Math.round(wd * 0.48)
        return [
          { id: idCounter++, pairId: 1, x: -wd, y: -wy, r: 54, color: '#22d3ee', phase: 0 },
          { id: idCounter++, pairId: 1, x: wd, y: wy, r: 54, color: '#22d3ee', phase: Math.PI },
          { id: idCounter++, pairId: 2, x: -wy, y: wd, r: 54, color: '#e879f9', phase: 1.2 },
          { id: idCounter++, pairId: 2, x: wy, y: -wd, r: 54, color: '#e879f9', phase: 4.3 },
        ]
      })(),
      polarityRepelZones: [],
      shockwaveRings,
      floatingTexts,
      arenaEvents: createInitialArenaEventsState({
        roomId: room.id,
        mode: room.mode,
        worldRadius: arenaWorldRadius,
        arenaElements: snakeArenaElements,
        specialEvents: snakeSpecialEvents,
      }),
      weatherId: 'normal',
      weatherEndFrame: 0,
      nextWeatherFrame: elEff.weatherIntervalSec * 60,
      nextPinataSpawnFrame: 60 * 60,
      nearMissCooldownTicks: 0,
      consecutiveKillWindowTicks: 0,
      portalManeuverTicks: 0,
      perfectDodgeCooldownTicks: 0,
      teamLegendCooldownTicks: 0,
      bossContributors: new Set(),
      comboMasterCounts: {},
      comboMasterTotal: 0,
      comboMasterBonusScore: 0,
      seenRemoteFreezeIds: new Set(),
      particles,
      screenParticles,
      orbGrid,
      botAiStates,
      nextId: idCounter,
      frame: 0,
      startedAt: computedStartedAt,
      endsAtMs: computedEndsAt,
      stormRadius: arenaWorldRadius,
      camX: startPos.x,
      camY: startPos.y,
      camZoom: 0.78,
      camShakeTicks: 0,
      camShakeIntensity: 0,
      pointerActive: false,
      pointerScreenX: viewportRef.current.offsetLeft + viewportRef.current.width * 0.7,
      pointerScreenY: viewportRef.current.offsetTop + viewportRef.current.height * 0.5,
      touchSteer: createTouchSteerState(),
      turboRequested: false,
      turboEnergy: 100,
      turboCooldownTicks: 0,
      wallBumpSfxCooldown: 0,
      gemsEaten: 0,
      megaCoresEaten: 0,
      mysteryBoxesOpened: 0,
      powersUsedCount: 0,
      powersUsedSet: new Set(),
      butterfliesCaught: 0,
      cosmicKeysCollected: 0,
      chambersOpened: 0,
      ufosIntercepted: 0,
      trainGemsEaten: 0,
      finished: false,
      spectateTargetId: bots[0]?.id || null,
      contraTempoFrenzyAnnounced: false,
      lastStormWarnStep: 0,
    }
    worldRef.current.nextPinataSpawnFrame = isArenaElementEnabled('armored_boss')
      ? elEff.bossSpawnDelaySec * 60
      : Number.MAX_SAFE_INTEGER

    const bridge = new SnakeRealtimeBridge({
      roomId: room.id,
      playerId: player.playerId,
      playerMeta: {
        name: player.displayName,
        level: player.level,
        turma: player.turma,
        team: assignedTeam || undefined,
        avatarUrl: player.avatarUrl,
        cosmetics,
      },
      onRemoteState: packet => {
        const w = worldRef.current
        if (!w || w.finished) return
        const existing = w.remotePlayers.get(packet.id)
        const prevDeparted = w.departedParticipants.get(packet.id)
        if (prevDeparted) {
          if (packet.alive) {
            w.departedParticipants.delete(packet.id)
          } else {
            w.departedParticipants.delete(packet.id)
          }
        }
        if (!existing) {
          const path = buildSnakeTailPath(packet.x, packet.y, packet.angle, packet.mass, 140)
          const initialSeq =
            room.mode === 'sobrevivencia' && !packet.alive
              ? prevDeparted?.eliminationSeq ?? ++w.eliminationCounter
              : prevDeparted?.eliminationSeq
          w.remotePlayers.set(packet.id, {
            packet,
            x: packet.x,
            y: packet.y,
            angle: packet.angle,
            path,
            wasAlive: packet.alive,
            lastSeen: Date.now(),
            eliminationSeq: initialSeq,
          })
        } else {
          const respawned = !existing.wasAlive && packet.alive
          const jumpedFar = Math.hypot(packet.x - existing.x, packet.y - existing.y) > 280
          if (packet.alive && (respawned || jumpedFar)) {
            existing.x = packet.x
            existing.y = packet.y
            existing.angle = packet.angle
            existing.path = buildSnakeTailPath(packet.x, packet.y, packet.angle, packet.mass, 140)
          }
          if (room.mode === 'sobrevivencia' && existing.wasAlive && !packet.alive && !existing.eliminationSeq) {
            existing.eliminationSeq = ++w.eliminationCounter
          } else if (packet.alive) {
            existing.eliminationSeq = undefined
          }
          existing.wasAlive = packet.alive
          existing.packet = packet
          existing.lastSeen = Date.now()
        }
      },
      onKillEvent: ev => {
        const w = worldRef.current
        const kName = formatSnakeShortName(ev.killerName, { maxLength: 13 })
        const vName = formatSnakeShortName(ev.victimName, { maxLength: 13 })
        pushKillFeed(
          ev.isRegicide
            ? `👑 ${kName} DESTRONOU ${vName}!`
            : `⚔️ ${kName} eliminou ${vName}`,
          ev.isRegicide ? '#facc15' : '#38bdf8'
        )
        if (!w || w.finished) return
        if (ev.killerId === w.localSnake.id && ev.victimId !== w.localSnake.id) {
          const bonusMass = Math.round(
            computeCalibratedMassGain(w.localSnake.mass, ev.isRegicide ? 50 : 24, 1)
          )
          w.localSnake.kills += 1
          if (ev.isRegicide) w.localSnake.regicides += 1
          w.localSnake.mass += bonusMass
          w.localSnake.score += ev.isRegicide ? 240 : 120
          w.localSnake.maxMass = Math.max(w.localSnake.maxMass, w.localSnake.mass)
          w.localSnake.maxWidthScale = Math.max(
            w.localSnake.maxWidthScale,
            getSnakeWidthScale(w.localSnake.mass)
          )
          snakeSfx.kill(Boolean(ev.isRegicide))
          pushToast({
            headline: ev.isRegicide
              ? `👑 REGICÍDIO! +${bonusMass} massa`
              : `⚔️ Abate PvP! +${bonusMass} massa`,
            detail: `Você eliminou ${ev.victimName}! Total: ${w.localSnake.kills}`,
            icon: ev.isRegicide ? '👑' : '💥',
            color: ev.isRegicide ? '#facc15' : '#38bdf8',
          })
        }
        // Check Survival victory if remote human opponent just died and only we remain
        if (room.mode === 'sobrevivencia') {
          const remoteEntry = w.remotePlayers.get(ev.victimId)
          if (remoteEntry) {
            remoteEntry.packet = { ...remoteEntry.packet, alive: false }
            remoteEntry.wasAlive = false
            if (!remoteEntry.eliminationSeq) {
              remoteEntry.eliminationSeq = ++w.eliminationCounter
            }
          }
          if (w.localSnake.alive && !player.isStaffSpectator) {
            const aliveBots = w.bots.filter(b => b.alive && !b.isClone && !b.isGoldenPinata).length
            const aliveRemotes = Array.from(w.remotePlayers.values()).filter(
              r => r.packet.alive && r.packet.id !== ev.victimId
            ).length
            if (aliveBots === 0 && aliveRemotes === 0) {
              void finalizeMatch({
                isWinner: true,
                finalRank: 1,
                snapshotMass: Math.max(w.localSnake.maxMass, w.localSnake.mass),
                closeRoom: true,
                reason: 'survival_end',
              })
            }
          }
        }
      },
      onRoomFinished: () => {
        void finalizeMatch({ closeRoom: false, reason: 'closed' })
      },
      onPresenceCountChange: count => {
        setHudState(prev => ({ ...prev, onlinePeers: Math.max(1, count) }))
      },
      onLeavePlayer: (pid, cachedMeta) => {
        const w = worldRef.current
        if (!w || w.finished) return
        if (room.mode === 'sobrevivencia') {
          const departing = w.remotePlayers.get(pid)
          if (departing) {
            archiveDepartedSurvivalPlayer(w, pid, {
              name: departing.packet.name,
              level: departing.packet.level,
              turma: departing.packet.turma,
              team: departing.packet.team,
              avatarUrl: departing.packet.avatarUrl,
              cosmetics: departing.packet.cosmetics,
              mass: departing.packet.mass,
              kills: departing.packet.kills,
              score: departing.packet.score,
              eliminationSeq: departing.eliminationSeq,
            })
          } else if (cachedMeta && !w.departedParticipants.has(pid) && w.frame > 0) {
            archiveDepartedSurvivalPlayer(w, pid, {
              name: cachedMeta.name,
              level: cachedMeta.level,
              turma: cachedMeta.turma,
              team: cachedMeta.team,
              avatarUrl: cachedMeta.avatarUrl,
              cosmetics: cachedMeta.cosmetics,
              mass: startingMass,
              kills: 0,
              score: startingMass,
            })
          }
        }
        w.remotePlayers.delete(pid)
      },
    })
    bridge.connect()
    realtimeRef.current = bridge

    const emitShockwave = (x: number, y: number, maxR = 220, color = '#22d3ee', lineWidth = 4) => {
      const w = worldRef.current
      if (!w) return
      let sw = w.shockwaveRings.find(r => !r.active)
      if (!sw) {
        // Recycle the oldest/faintest ring so critical explosions (like Phoenix) never drop a shockwave
        sw = w.shockwaveRings.reduce((best, curr) => (curr.life < best.life ? curr : best), w.shockwaveRings[0])
      }
      if (!sw) return
      sw.active = true
      sw.x = x
      sw.y = y
      sw.r = 24
      sw.maxR = maxR
      sw.color = color
      sw.life = 1
      sw.lineWidth = lineWidth
    }

    const emitScreenExplosion = (cx: number, cy: number, colors: string[], count = 56) => {
      const w = worldRef.current
      if (!w) return
      for (let i = 0; i < count; i++) {
        let sp = w.screenParticles.find(p => !p.active)
        if (!sp) {
          sp = w.screenParticles.reduce((best, curr) => (curr.life < best.life ? curr : best), w.screenParticles[0])
        }
        if (!sp) break
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25
        const speed = i % 3 === 0 ? 11 + Math.random() * 11 : 5 + Math.random() * 9
        sp.active = true
        sp.x = cx + Math.cos(ang) * 14
        sp.y = cy + Math.sin(ang) * 14
        sp.vx = Math.cos(ang) * speed
        sp.vy = Math.sin(ang) * speed
        sp.r = 2.6 + Math.random() * 3.8
        sp.color = colors[i % colors.length]
        sp.life = 1
        sp.decay = i % 3 === 0 ? 0.018 : 0.014
        sp.kind = i % 4 === 0 ? 'dot' : 'streak'
      }
    }

    const emitWorldParticles = (
      x: number,
      y: number,
      color: string,
      count = 10,
      shape: import('@/lib/impacto-play/snake/physics').SnakeTrailParticleShape = 'orb'
    ) => {
      const w = worldRef.current
      if (!w) return
      let spawned = 0
      for (const p of w.particles) {
        if (p.active) continue
        const a = Math.random() * Math.PI * 2
        const spd = 1.6 + Math.random() * 4.8
        p.active = true
        p.x = x
        p.y = y
        p.vx = Math.cos(a) * spd
        p.vy = Math.sin(a) * spd
        p.r = 2.8 + Math.random() * 4
        p.color = color
        p.shape = shape
        p.rot = Math.random() * Math.PI * 2
        p.life = 1
        p.decay = 0.025 + Math.random() * 0.025
        spawned++
        if (spawned >= count) break
      }
    }

    const emitFloatingText = (
      x: number,
      y: number,
      text: string,
      color = '#fde047',
      scale = 1
    ) => {
      const w = worldRef.current
      if (!w) return
      const ft = w.floatingTexts.find(item => !item.active) || w.floatingTexts[0]
      if (!ft) return
      ft.active = true
      ft.x = x
      ft.y = y - 16
      ft.vy = -1.35
      ft.text = text
      ft.color = color
      ft.life = 1
      ft.decay = 0.022
      ft.scale = scale
    }

    const dropSnakeLoot = (victim: SnakeEntity) => {
      const w = worldRef.current
      if (!w) return
      const { segs } = getSnakeSegments(victim)
      const step = Math.max(1, Math.floor(segs.length / 26))
      const valPerOrb = Math.max(
        6,
        Math.min(22, Math.round((victim.mass * 0.42) / Math.max(8, Math.floor(segs.length / step))))
      )
      for (let i = 0; i < segs.length; i += step) {
        if (w.orbs.length >= 1500) {
          const oldLootIdx = w.orbs.findIndex(o => o.isLoot)
          if (oldLootIdx >= 0) w.orbs.splice(oldLootIdx, 1)
          else break
        }
        w.orbs.push({
          id: w.nextId++,
          x: segs[i].x + (Math.random() - 0.5) * 18,
          y: segs[i].y + (Math.random() - 0.5) * 18,
          r: 12.5,
          color: i % 2 === 0 ? victim.skin.c1 : victim.skin.c3,
          value: valPerOrb,
          isLoot: true,
          phase: Math.random() * Math.PI * 2,
        })
      }
    }

    const applyBotPowerPickup = (bot: SnakeEntity, picked: SnakePowerId) => {
      const w = worldRef.current
      if (!w) return
      bot.activePower = picked
      const customPowerTicks = Math.round(
        getSnakePowerDurationMs(picked, snakePowerEffects, powerDurationMs) / (1000 / 60)
      )
      bot.powerTicks = bot.isClone
        ? 600
        : botDifficulty === 'hard'
          ? customPowerTicks
          : Math.min(botProfile.powerDurationTicks, customPowerTicks)
      if (picked === 'shield') {
        bot.shieldCharges = snakePowerEffects.shieldCollisions
      } else if (picked === 'second_chance') {
        bot.secondChanceArmed = true
      } else if (picked === 'phoenix') {
        bot.phoenixArmed = true
      } else if (picked === 'teleport') {
        const prevX = bot.x
        const prevY = bot.y
        const safePt = findSafeTeleportSpot(arenaWorldRadius, [w.localSnake, ...w.bots], w.stormRadius)
        const teleportInvincibilityTicks = Math.max(1, snakePowerEffects.teleportInvincibilitySec) * 60
        bot.x = safePt.x
        bot.y = safePt.y
        bot.spawnShieldTicks = Math.max(bot.spawnShieldTicks, teleportInvincibilityTicks)
        bot.powerTicks = teleportInvincibilityTicks
        bot.path = buildSnakeTailPath(bot.x, bot.y, bot.angle, bot.mass)
        emitShockwave(prevX, prevY, 200, '#e879f9', 4)
        emitShockwave(bot.x, bot.y, 200, '#e879f9', 4)
      } else if (picked === 'freeze') {
        applyFreezeWave({
          caster: bot,
          targets: [w.localSnake, ...w.bots],
          radius: Math.min(botProfile.freezeRadius, snakePowerEffects.freezeRadius),
          durationTicks: botDifficulty === 'easy' ? 120 : 180,
          friendlyFireOff: modeMeta.friendlyFireOff,
          isTurmaMode: room.mode === 'batalha_turmas',
          normalizeTurma: normalizeSnakeTurma,
        })
        emitShockwave(
          bot.x,
          bot.y,
          Math.min(botProfile.freezeRadius, snakePowerEffects.freezeRadius),
          '#7dd3fc',
          4.5
        )
      } else if (picked === 'turbo' || picked === 'lightning_dash') {
        const aiState = w.botAiStates.get(bot.id)
        if (aiState) {
          aiState.turboEnergy = 100
          aiState.turboCooldownTicks = 0
        }
        if (picked === 'lightning_dash') {
          bot.dashTicks = LIGHTNING_WHIP_SURGE_DURATION_TICKS
          emitShockwave(bot.x, bot.y, 220, '#fde047', 4.5)
          emitWorldParticles(bot.x, bot.y, '#38bdf8', 10, 'bolt')
        }
      } else if (picked === 'hurricane') {
        emitShockwave(bot.x, bot.y, snakePowerEffects.hurricaneRadius, '#38bdf8', 5)
        applyHurricanePush({
          caster: bot,
          targets: [w.localSnake, ...w.bots],
          stormRadius: w.stormRadius,
          friendlyFireOff: modeMeta.friendlyFireOff,
          isTurmaMode: room.mode === 'batalha_turmas',
          normalizeTurma: normalizeSnakeTurma,
          radiusOverride: snakePowerEffects.hurricaneRadius,
          burstMult: 2.1,
          frame: w.frame,
          trailBombs: w.trailBombs,
        })
      }
    }

    const handleElimination = (victim: SnakeEntity, killer: SnakeEntity | null, reasonLabel?: string) => {
      const w = worldRef.current
      if (!w || !victim.alive) return

      // Check Second Chance / Phoenix / Shield / Dominance
      if (victim.shieldCharges > 0 || victim.activePower === 'dominance') {
        const wasDominance = victim.activePower === 'dominance'
        if (victim.shieldCharges > 0) {
          victim.shieldCharges -= 1
          if (victim.shieldCharges === 0 && victim.activePower === 'shield') {
            victim.activePower = null
            victim.powerTicks = 0
          }
        }
        victim.spawnShieldTicks = 90
        if (killer) {
          const bounceAng = Math.atan2(victim.y - killer.y, victim.x - killer.x)
          victim.angle = bounceAng
          victim.targetAngle = bounceAng
          victim.wallBounceTicks = 8
          if (!killer.isClone && !killer.isGoldenPinata && killer.id !== victim.id) {
            const pushAng = bounceAng + Math.PI
            killer.x += Math.cos(pushAng) * 52
            killer.y += Math.sin(pushAng) * 52
            killer.angle = pushAng
            killer.targetAngle = pushAng
            killer.wallBounceTicks = Math.max(killer.wallBounceTicks || 0, 10)
            pushSnakePathPoint(killer.path, killer.x, killer.y, killer.mass)
          }
        }
        if (victim.isLocal) {
          snakeSfx.shieldBlock()
          pushToast({
            powerId: wasDominance ? 'dominance' : 'shield',
            headline: wasDominance
              ? '👑 Dominância Real bloqueou a colisão!'
              : 'Escudo Quantum absorveu o golpe!',
            detail: 'Você sobreviveu à colisão com invulnerabilidade breve.',
            icon: wasDominance ? '👑' : '🛡️',
            color: wasDominance ? '#facc15' : '#22d3ee',
          })
        }
        emitWorldParticles(victim.x, victim.y, wasDominance ? '#facc15' : '#22d3ee', 16)
        return
      }

      if (victim.phoenixArmed || victim.secondChanceArmed) {
        const wasPhoenix = victim.phoenixArmed
        const fallX = victim.x
        const fallY = victim.y
        victim.phoenixArmed = false
        victim.secondChanceArmed = false
        victim.activePower = null
        victim.powerTicks = 0
        let knockedBackCount = 0

        if (wasPhoenix) {
          // Multi-layered fiery supernova explosion at the crash site
          emitWorldParticles(fallX, fallY, '#ffffff', 16, 'star')
          emitWorldParticles(fallX, fallY, '#fde047', 18, 'bolt')
          emitWorldParticles(fallX, fallY, '#fb923c', 22, 'orb')
          emitWorldParticles(fallX, fallY, '#f43f5e', 14, 'star')
          emitShockwave(fallX, fallY, 440, '#fef08a', 7.5)
          emitShockwave(fallX, fallY, 340, '#fb923c', 6.5)
          emitShockwave(fallX, fallY, 240, '#f43f5e', 5)
          emitFloatingText(fallX, fallY, '💥 EXPLOSÃO FÊNIX!', '#fde047', 1.32)

          for (const other of [w.localSnake, ...w.bots]) {
            if (!other.alive || other.id === victim.id || other.isClone) continue
            if (isFriendlySnakePair(victim, other, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma)) continue
            const dx = other.x - fallX
            const dy = other.y - fallY
            const d = Math.hypot(dx, dy)
            if (d > 1 && d < snakePowerEffects.phoenixBlastRadius) {
              knockedBackCount += 1
              other.shockedTicks = Math.max(other.shockedTicks || 0, 55)
              other.x += (dx / d) * 48
              other.y += (dy / d) * 48
              pushSnakePathPoint(other.path, other.x, other.y, other.mass)
              emitWorldParticles(other.x, other.y, '#fb923c', 10, 'bolt')
            }
          }
        } else {
          emitWorldParticles(fallX, fallY, '#fb7185', 24)
          emitShockwave(fallX, fallY, 200, '#fb7185', 5.5)
        }

        const safePt = findSafeTeleportSpot(arenaWorldRadius, [w.localSnake, ...w.bots], w.stormRadius)
        const keptPct = wasPhoenix
          ? snakePowerEffects.phoenixKeepMassPct
          : snakePowerEffects.secondChanceKeepMassPct
        victim.x = safePt.x
        victim.y = safePt.y
        victim.mass = Math.max(150, Math.round(victim.mass * (keptPct / 100)))
        victim.spawnShieldTicks = 130
        victim.path = buildSnakeTailPath(victim.x, victim.y, victim.angle, victim.mass)

        if (wasPhoenix) {
          emitWorldParticles(victim.x, victim.y, '#fef08a', 18, 'star')
          emitWorldParticles(victim.x, victim.y, '#fb923c', 20, 'orb')
          emitShockwave(victim.x, victim.y, 320, '#facc15', 6)
          emitShockwave(victim.x, victim.y, 220, '#fb923c', 4.5)
          emitFloatingText(victim.x, victim.y, '🔥 RENASCEU!', '#fb923c', 1.22)
        } else {
          emitWorldParticles(victim.x, victim.y, '#fb7185', 22)
          emitShockwave(victim.x, victim.y, 220, '#fb7185', 4.5)
        }

        if (victim.isLocal) {
          duckSnakeMusicBriefly(0.45)
          snakeSfx.phoenixRevive()
          if (wasPhoenix) {
            w.camShakeTicks = 20
            w.camShakeIntensity = 11
            const vpW = viewportRef.current.width || window.innerWidth
            const vpH = viewportRef.current.height || window.innerHeight
            emitScreenExplosion(
              vpW * 0.5,
              vpH * 0.5,
              ['#ffffff', '#fef08a', '#fb923c', '#f97316', '#f43f5e'],
              60
            )
            triggerPhoenixExplosion({
              keptMass: victim.mass,
              massPct: keptPct,
              knockedBackCount,
            })
            pushKillFeed(
              `🔥 ${formatSnakeShortName(victim.name, { maxLength: 13 })} renasceu das cinzas com Explosão Fênix!`,
              '#fb923c'
            )
          } else {
            w.camShakeTicks = Math.max(w.camShakeTicks, 14)
            w.camShakeIntensity = Math.max(w.camShakeIntensity, 8)
            triggerUniversalPowerCinematic('second_chance', {
              variant: 'revive',
              keptMass: victim.mass,
              massPct: keptPct,
            })
            pushToast({
              powerId: 'second_chance',
              headline: 'Segunda Chance Ativada!',
              detail: `Renascido em zona segura mantendo ${keptPct}% da massa!`,
              icon: '❤️',
              color: '#fb7185',
            })
          }
        } else if (wasPhoenix) {
          if (Math.hypot(fallX - w.camX, fallY - w.camY) < 850) {
            w.camShakeTicks = Math.max(w.camShakeTicks, 8)
            w.camShakeIntensity = Math.max(w.camShakeIntensity, 5)
          }
          pushKillFeed(`🔥 ${formatSnakeShortName(victim.name, { maxLength: 13 })} ativou Fênix e explodiu!`, '#fb923c')
        }
        return
      }

      const wasCrowned = Boolean(victim.isCrownedLeader)
      const wasPinata = Boolean(victim.isGoldenPinata)
      const victimPreDeathMass = victim.mass
      const victimStreak = victim.killStreak || 0
      victim.alive = false
      victim.deaths += 1
      victim.killStreak = 0
      if (room.mode === 'sobrevivencia' && !victim.isClone && !victim.isGoldenPinata && !victim.eliminationSeq) {
        w.eliminationCounter += 1
        victim.eliminationSeq = w.eliminationCounter
      }
      victim.activePower = null
      victim.powerTicks = 0
      dropSnakeLoot(victim)
      const droppedKeys = dropSnakeCosmicKeys(victim, w.arenaEvents, w.stormRadius)
      if (droppedKeys > 0) {
        emitShockwave(victim.x, victim.y, 180, '#e879f9', 3.6)
        pushKillFeed(
          `🗝️ ${formatSnakeShortName(victim.name, { maxLength: 13 })} derrubou ${droppedKeys} Chave(s) Cósmica(s)!`,
          '#e879f9'
        )
      }
      // Drop giant Snake Heart on medium/large eliminations!
      if (!victim.isClone && isArenaElementEnabled('snake_hearts') && victim.mass >= elEff.heartMinVictimMass) {
        const heartMass = Math.min(120, Math.max(38, Math.round(victim.mass * 0.14)))
        w.heartLoots.push({
          id: w.nextId++,
          x: victim.x,
          y: victim.y,
          r: 34,
          massValue: heartMass,
          scoreValue: Math.round(heartMass * 2.5),
          color: wasPinata ? '#facc15' : '#fb7185',
          ttlTicks: 720,
          phase: Math.random() * Math.PI * 2,
        })
      }
      emitWorldParticles(victim.x, victim.y, victim.skin.c1, 24)
      emitShockwave(victim.x, victim.y, wasCrowned || wasPinata ? 340 : 210, wasPinata ? '#facc15' : victim.skin.c1, 5)

      if (killer && killer.id !== victim.id && !killer.isClone) {
        killer.kills += 1
        killer.killStreak = (killer.killStreak || 0) + 1
        if (wasCrowned) killer.regicides += 1
        const isMidasKill = killer.activePower === 'midas_touch'
        const bountyExtra =
          isArenaElementEnabled('crown_nearmiss_streak') && victimStreak >= 3
            ? elEff.bountyScore
            : 0
        const pinataExtra = wasPinata ? elEff.bossDefeatScore : 0
        const baseKillMass = wasPinata ? elEff.bossDefeatMass : wasCrowned ? 50 : 22
        const bonusMass = Math.round(computeCalibratedMassGain(killer.mass, baseKillMass, isMidasKill ? 1.5 : 1))
        const midasBonusPts = isMidasKill ? snakePowerEffects.midasKillBonusPts : 0
        killer.mass += bonusMass
        killer.score += (wasCrowned ? 240 : 120) + bountyExtra + pinataExtra + midasBonusPts
        killer.maxMass = Math.max(killer.maxMass, killer.mass)
        killer.maxWidthScale = Math.max(killer.maxWidthScale, getSnakeWidthScale(killer.mass))
        if (isMidasKill) {
          emitShockwave(victim.x, victim.y, 340, '#facc15', 6)
          emitWorldParticles(victim.x, victim.y, '#fef08a', 16, 'star')
          emitWorldParticles(victim.x, victim.y, '#facc15', 14, 'coin')
          emitFloatingText(victim.x, victim.y, `✨ JACKPOT MIDAS! +${midasBonusPts}`, '#fef08a', 1.24)
          for (let mo = 0; mo < 14; mo++) {
            const ang = (mo / 14) * Math.PI * 2
            w.orbs.push({
              id: w.nextId++,
              x: victim.x + Math.cos(ang) * 48,
              y: victim.y + Math.sin(ang) * 48,
              r: 13,
              color: '#facc15',
              value: 14,
              isLoot: true,
              phase: mo * 0.4,
            })
          }
        }
        if (killer.isLocal) {
          snakeSfx.kill(wasCrowned || wasPinata)
          // COMBO MASTER Skill Combos on elimination!
          if (wasCrowned) {
            triggerComboMaster('king_slayer')
          }
          if (!wasPinata && victimPreDeathMass >= killer.mass * 1.25 && victimPreDeathMass >= 240) {
            triggerComboMaster('big_brain')
          }
          if (!wasPinata) {
            if (w.consecutiveKillWindowTicks > 0) {
              triggerComboMaster('double_impact')
            }
            w.consecutiveKillWindowTicks = 600 // 10s window for consecutive eliminations
          }
          if (w.portalManeuverTicks > 0) {
            w.portalManeuverTicks = 0
            triggerComboMaster('portal_master')
          }
          if (
            (modeMeta.teamBased || room.mode === 'batalha_turmas') &&
            w.teamLegendCooldownTicks === 0
          ) {
            const savedTeammate = [
              ...w.bots.filter(b => b.alive && !b.isClone && !b.isGoldenPinata),
              ...latestRemoteSnakes.filter(rs => rs.alive),
            ].some(ally => {
              if (ally.id === killer.id) return false
              const sameTeam =
                (modeMeta.friendlyFireOff && killer.team && ally.team && killer.team === ally.team) ||
                (room.mode === 'batalha_turmas' &&
                  normalizeSnakeTurma(killer.turma) &&
                  normalizeSnakeTurma(killer.turma) === normalizeSnakeTurma(ally.turma))
              return sameTeam && Math.hypot(ally.x - victim.x, ally.y - victim.y) < 310
            })
            if (savedTeammate) {
              w.teamLegendCooldownTicks = 240
              triggerComboMaster('team_legend')
            }
          }
          if (wasPinata) {
            triggerEventFlash({
              headline: '👑 CHEFÃO DERROTADO!',
              subline: `+${bonusMass} massa & +${pinataExtra} pontos Jackpot!`,
              icon: '👑',
              color: '#facc15',
            })
          } else if (isMidasKill) {
            triggerEventFlash({
              headline: '✨ JACKPOT DE MIDAS!',
              subline: `${victim.name} virou chuva de ouro! +${midasBonusPts} pts`,
              icon: '✨',
              color: '#facc15',
            })
          } else if (bountyExtra > 0) {
            triggerEventFlash({
              headline: '🎯 RECOMPENSA COLETADA!',
              subline: `Você parou a sequência de ${victim.name}! +${bountyExtra} pts`,
              icon: '🎯',
              color: '#fb923c',
            })
          }
          pushToast({
            headline: wasPinata
              ? `👑 CHEFÃO JACKPOT! +${bonusMass} massa`
              : wasCrowned
                ? `👑 REGICÍDIO! +${bonusMass} massa`
                : `⚔️ Abate +${bonusMass} massa`,
            detail: `Você eliminou ${formatSnakeShortName(victim.name, { maxLength: 16 })}! Sequência: ${killer.killStreak}×`,
            icon: wasPinata || wasCrowned ? '👑' : '💥',
            color: wasPinata || wasCrowned ? '#facc15' : '#38bdf8',
          })
        }
        const kShort = formatSnakeShortName(killer.name, { maxLength: 13 })
        const vShort = formatSnakeShortName(victim.name, { maxLength: 13 })
        pushKillFeed(
          wasPinata
            ? `👑 ${kShort} estourou o Chefão na trombada!`
            : wasCrowned
              ? `👑 ${kShort} destronou ${vShort}!`
              : `⚔️ ${kShort} eliminou ${vShort}`,
          wasPinata || wasCrowned ? '#facc15' : '#22d3ee'
        )
        if (!killer.isBot || victim.isLocal) {
          realtimeRef.current?.broadcastKill({
            killerId: killer.id,
            killerName: killer.name,
            victimId: victim.id,
            victimName: victim.name,
            isRegicide: wasCrowned,
            x: victim.x,
            y: victim.y,
            massDropped: Math.round(victim.mass * 0.5),
          })
        }
      } else if (reasonLabel) {
        pushKillFeed(`💥 ${formatSnakeShortName(victim.name, { maxLength: 14 })} ${reasonLabel}`, '#fb7185')
      }

      if (victim.isClone || victim.isGoldenPinata) {
        // Only start the Boss respawn countdown AFTER the Boss is defeated!
        if (victim.isGoldenPinata) {
          w.nextPinataSpawnFrame = w.frame + 60 * 60
          if (!isArenaElementEnabled('armored_boss')) {
            w.nextPinataSpawnFrame = Number.MAX_SAFE_INTEGER
          } else if (elEff.bossSpawnDelaySec !== 60) {
            w.nextPinataSpawnFrame = w.frame + elEff.bossSpawnDelaySec * 60
          }
        }
        // Clones & Golden Piñatas do not auto-respawn into regular roster
        victim.respawnTicks = 999_999
        return
      }

      if (room.mode === 'sobrevivencia') {
        const aliveRemotes = latestRemoteSnakesRef.current.filter(
          r => r.alive && r.id !== victim.id
        ).length
        const aliveBots = w.bots.filter(b => b.alive && !b.isClone && !b.isGoldenPinata && b.id !== victim.id).length
        const totalAliveRemaining = aliveBots + aliveRemotes
        const hasOtherHumans = aliveRemotes > 0

        if (victim.isLocal) {
          snakeSfx.die()
          if (hasOtherHumans) {
            // Modo espectador ao cair enquanto humanos reais continuam na disputa
            const elimRank = totalAliveRemaining + 1
            survivalEliminatedRankRef.current = elimRank
            setSurvivalEliminatedRank(elimRank)
            pushToast({
              headline: `💀 Eliminado em #${totalAliveRemaining + 1}!`,
              detail: 'Modo Espectador ativado — acompanhe o final ou saia quando quiser.',
              icon: '👁️',
              color: '#f59e0b',
            })
          } else {
            void finalizeMatch({
              isWinner: false,
              finalRank: totalAliveRemaining + 1,
              snapshotMass: w.localSnake.maxMass,
              closeRoom: true,
              reason: 'survival_end',
            })
          }
        } else if (totalAliveRemaining === 0 && w.localSnake.alive && !player.isStaffSpectator) {
          void finalizeMatch({
            isWinner: true,
            finalRank: 1,
            snapshotMass: Math.max(w.localSnake.maxMass, w.localSnake.mass),
            closeRoom: true,
            reason: 'survival_end',
          })
        }
        return
      }

      victim.respawnTicks =
        room.mode === 'contra_tempo' ? (victim.isLocal ? 90 : 110) : victim.isLocal ? 120 : 150
      if (victim.isLocal) {
        snakeSfx.die()
        pushToast({
          headline: 'Você foi eliminado!',
          detail:
            room.mode === 'contra_tempo'
              ? 'Respawn rápido em 1,5s mantendo 35% da massa!'
              : 'Respawnando com escudo temporário em 2 segundos...',
          icon: '💫',
          color: '#fb7185',
        })
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      const w = worldRef.current
      if (!w || w.finished || introCountdownRef.current || leaveConfirmRef.current) return
      const targetEl = e.target instanceof Element ? e.target : null
      if (targetEl?.closest('button, a, input, select, textarea, dialog, [role="dialog"], [role="button"]')) {
        return
      }

      if (e.pointerType === 'mouse') {
        w.pointerActive = true
        w.pointerScreenX = e.clientX
        w.pointerScreenY = e.clientY
        if (!player.isStaffSpectator && (e.button === 0 || e.button === 2)) {
          w.turboRequested = true
        }
        return
      }

      if (player.isStaffSpectator) return
      // Keep primary steering finger uninterrupted if a second stray touch hits the arena
      if (w.touchSteer.active && w.touchSteer.pointerId !== null && w.touchSteer.pointerId !== e.pointerId) {
        return
      }
      w.pointerActive = false
      beginTouchSteer(w.touchSteer, e.pointerId, e.clientX, e.clientY)
      dismissTouchHint()
      try {
        arenaRoot?.setPointerCapture(e.pointerId)
      } catch {
        // Ignore synthetic/unsupported pointer capture errors
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const w = worldRef.current
      if (!w || w.finished) return

      if (e.pointerType === 'mouse') {
        if (w.touchSteer.active || leaveConfirmRef.current) return
        w.pointerActive = true
        w.pointerScreenX = e.clientX
        w.pointerScreenY = e.clientY
        return
      }

      if (!w.touchSteer.active || w.touchSteer.pointerId !== e.pointerId) return
      updateTouchSteer(w.touchSteer, e.clientX, e.clientY)
    }

    const onPointerUpOrCancel = (e: PointerEvent) => {
      const w = worldRef.current
      if (turboPointerIdRef.current !== null && e.pointerId === turboPointerIdRef.current) {
        turboPointerIdRef.current = null
        if (w) w.turboRequested = false
      }
      if (!w) return
      if (e.pointerType === 'mouse') {
        w.turboRequested = false
        return
      }
      if (w.touchSteer.pointerId === e.pointerId) {
        endTouchSteer(w.touchSteer)
        try {
          if (arenaRoot?.hasPointerCapture?.(e.pointerId)) {
            arenaRoot.releasePointerCapture(e.pointerId)
          }
        } catch {
          // Ignore release errors when pointer already ended
        }
      }
    }

    const onWindowBlurOrHidden = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) return
      const w = worldRef.current
      turboPointerIdRef.current = null
      if (!w) return
      w.turboRequested = false
      endTouchSteer(w.touchSteer)
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const w = worldRef.current
      if (!w || w.finished || introCountdownRef.current || leaveConfirmRef.current) return
      if (e.code === 'Space' || e.key === 'Shift' || e.key === 'w' || e.key === 'W') {
        w.turboRequested = true
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      const w = worldRef.current
      if (!w || w.finished) return
      if (e.code === 'Space' || e.key === 'Shift' || e.key === 'w' || e.key === 'W') {
        w.turboRequested = false
      }
    }

    const pointerDownTarget: HTMLElement = arenaRoot || canvas
    pointerDownTarget.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerUpOrCancel)
    window.addEventListener('pointercancel', onPointerUpOrCancel)
    window.addEventListener('blur', onWindowBlurOrHidden)
    document.addEventListener('visibilitychange', onWindowBlurOrHidden)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)

    const nearbyOrbsBuf: SnakeFoodOrb[] = []
    let latestRemoteSnakes: SnakeEntity[] = []
    const allSimSnakesBuf: SnakeEntity[] = []
    const allAiVisibleBuf: SnakeEntity[] = []
    const simAndRemoteBodiesBuf: SnakeEntity[] = []
    const remoteSnakeEntitiesBuf: SnakeEntity[] = []
    const renderRemoteSnakesBuf: SnakeEntity[] = []
    const snakeLayoutsMap = new Map<string, SnakeLayoutSnapshot>()
    const snakeLayoutPool = new Map<string, SnakeLayoutSnapshot>()
    let introRenderedOnce = false
    let lastHudSignature = ''
    const FIXED_STEP_MS = 1000 / 60
    let lastFrameTime = performance.now() - FIXED_STEP_MS
    let accumulator = 0

    const simulateTick = () => {
      const w = worldRef.current
      if (!w || w.finished) return
      w.frame += 1

      const nowMs = Date.now()
      const elapsedSec = Math.max(0, Math.floor((nowMs - w.startedAt) / 1000))
      const timeLeftSec =
        w.endsAtMs !== null
          ? Math.max(0, Math.ceil((w.endsAtMs - nowMs) / 1000))
          : Math.max(0, matchDurationSec - elapsedSec)

      // Check timed match completion — stops simulation & closes room completely
      if (matchDurationSec > 0 && timeLeftSec <= 0 && room.mode !== 'sobrevivencia') {
        void finalizeMatch({ closeRoom: true, reason: 'time_up' })
        return
      }

      if (w.wallBumpSfxCooldown > 0) w.wallBumpSfxCooldown -= 1
      if (w.nearMissCooldownTicks > 0) w.nearMissCooldownTicks -= 1
      if (w.consecutiveKillWindowTicks > 0) w.consecutiveKillWindowTicks -= 1
      if (w.portalManeuverTicks > 0) w.portalManeuverTicks -= 1
      if (w.perfectDodgeCooldownTicks > 0) w.perfectDodgeCooldownTicks -= 1
      if (w.teamLegendCooldownTicks > 0) w.teamLegendCooldownTicks -= 1

      // Cosmic Weather Mutators
      if (w.weatherId !== 'normal' && w.frame >= w.weatherEndFrame) {
        w.weatherId = 'normal'
      }
      if (weathersEnabled && w.frame >= w.nextWeatherFrame && w.weatherId === 'normal') {
        const weatherPool: SnakeArenaWeatherId[] = ['blackout_neon', 'zero_gravity', 'super_turbo', 'gem_fever']
        const nextW = weatherPool[Math.floor(Math.random() * weatherPool.length)]
        w.weatherId = nextW
        w.weatherEndFrame = w.frame + elEff.weatherDurationSec * 60
        w.nextWeatherFrame = w.frame + elEff.weatherIntervalSec * 60
        const wMeta = SNAKE_ARENA_WEATHERS[nextW]
        setWeatherSeq(seq => seq + 1)
        snakeSfx.weatherShift()
        triggerEventFlash({
          headline: `${wMeta.icon} ${wMeta.name}`,
          subline: wMeta.description,
          icon: wMeta.icon,
          color: wMeta.color,
          secondaryColor: wMeta.secondaryColor,
        })
        pushKillFeed(`${wMeta.icon} Evento Cósmico: ${wMeta.name}!`, wMeta.color)
      }

      // Golden Piñata Boss Spawn
      if (
        isArenaElementEnabled('armored_boss') &&
        w.frame >= w.nextPinataSpawnFrame &&
        !w.bots.some(b => b.alive && b.isGoldenPinata)
      ) {
        w.bossContributors.clear()
        w.nextPinataSpawnFrame = Number.MAX_SAFE_INTEGER
        const pPt = findSafeTeleportSpot(arenaWorldRadius, [w.localSnake, ...w.bots], w.stormRadius)
        const pAngle = Math.random() * Math.PI * 2
        const goldSkin = SNAKE_SKINS.find(s => s.id === 'imperial_crown') || SNAKE_SKINS[0]
        const bossHp = elEff.bossBaseHp
        const pinataBot: SnakeEntity = {
          id: `pinata-${w.nextId++}`,
          name: 'Chefão',
          level: 30,
          isBot: true,
          isLocal: false,
          isGoldenPinata: true,
          pinataHp: bossHp,
          pinataMaxHp: bossHp,
          pinataHitFlashTicks: 0,
          pinataBumpCooldownTicks: 0,
          bossPhase: 1,
          bossSkill: null,
          bossSkillPhase: null,
          bossSkillTicks: 0,
          bossSkillTotalTicks: 0,
          bossSkillCooldownTicks: 42,
          bossTreasuryMass: 0,
          bossSiphonCycleMass: 0,
          bossStunTicks: 0,
          bossArmorTier: 0,
          bossArmorPlates: 0,
          bossMaxArmorPlates: 0,
          bossPhase2Triggered: false,
          bossPhase3Triggered: false,
          skin: goldSkin,
          cosmetics: { skinId: goldSkin.id, headId: 'capybara', hatId: 'crown', trailId: 'gold_coins' },
          x: pPt.x,
          y: pPt.y,
          angle: pAngle,
          targetAngle: pAngle,
          mass: 420,
          alive: true,
          respawnTicks: 0,
          spawnShieldTicks: 30,
          boost: false,
          padBoostTicks: 0,
          path: buildSnakeTailPath(pPt.x, pPt.y, pAngle, 420),
          gulpWave: 0,
          blinkSeed: 77,
          kills: 0,
          killStreak: 0,
          regicides: 0,
          deaths: 0,
          score: 420,
          maxMass: 420,
          maxWidthScale: getSnakeWidthScale(420),
          multi: 1,
          multiTicks: 0,
          heldPower: null,
          activePower: null,
          powerTicks: 0,
          shieldCharges: 0,
          secondChanceArmed: false,
          phoenixArmed: false,
          frozenTicks: 0,
          wallBounceTicks: 0,
        }
        w.bots.push(pinataBot)
        w.botAiStates.set(pinataBot.id, createBotAiState(pAngle, 77))
        snakeSfx.pinataSpawn()
        emitShockwave(pPt.x, pPt.y, 280, '#facc15', 4.8)
        emitWorldParticles(pPt.x, pPt.y, '#facc15', 18, 'coin')
        triggerBossCinematic({
          kind: 'boss_spawn',
          headline: 'CHEFÃO BLINDADO CHEGOU!',
          subline: 'Trombe para derrubar moedas • Turbo dá dano 2× e quebra poderes!',
          accentValue: `${bossHp} HP`,
        })
        pushKillFeed('👑 O Chefão blindado entrou na arena — trombe para derrotar!', '#facc15')
      }

      // Drifting Acid Clouds + Legendary Toxic Gems inside them
      for (const ac of w.acidClouds) {
        ac.x += ac.vx
        ac.y += ac.vy
        if (Math.hypot(ac.x, ac.y) > w.stormRadius - ac.r - 120) {
          const angIn = Math.atan2(-ac.y, -ac.x)
          ac.vx = Math.cos(angIn) * 0.7
          ac.vy = Math.sin(angIn) * 0.7
        }
      }
      if (w.frame % (14 * 60) === 0 && w.acidClouds.length > 0 && w.bonusGems.length < w.baseGemCount + 20) {
        const cloud = w.acidClouds[Math.floor(Math.random() * w.acidClouds.length)]
        w.bonusGems.push({
          id: w.nextId++,
          x: cloud.x + (Math.random() - 0.5) * (cloud.r * 0.65),
          y: cloud.y + (Math.random() - 0.5) * (cloud.r * 0.65),
          r: 36,
          icon: '☢️',
          label: `+${elEff.acidGemMass} GEMA TÓXICA`,
          massValue: elEff.acidGemMass,
          scoreValue: elEff.acidGemScore,
          multiBonus: 2,
          phase: Math.random() * Math.PI * 2,
        })
      }

      // Update Bumper Pillars, Armored Vaults, Trail Bombs, Prism Walls, Heart Loots & Shockwaves
      for (const bp of w.bumperPillars) {
        if (bp.pulseTicks > 0) bp.pulseTicks -= 1
      }
      for (const av of w.armoredVaults) {
        if (av.hitFlashTicks > 0) av.hitFlashTicks -= 1
      }
      for (let i = w.trailBombs.length - 1; i >= 0; i--) {
        const tb = w.trailBombs[i]
        tb.ttlTicks -= 1
        if (tb.ttlTicks <= 0) {
          w.trailBombs.splice(i, 1)
          continue
        }
        // Magnetic micro-bomb homing toward pursuing non-friendly snakes within 115px
        let nearestTarget: SnakeEntity | null = null
        let nearestDist = 115
        for (const cand of [w.localSnake, ...w.bots]) {
          if (!cand.alive || cand.isClone || cand.id === tb.ownerId) continue
          if (
            isFriendlySnakePair(
              { team: tb.ownerTeam, turma: tb.ownerTurma },
              cand,
              modeMeta.friendlyFireOff,
              room.mode === 'batalha_turmas',
              normalizeSnakeTurma
            )
          ) {
            continue
          }
          const d = Math.hypot(cand.x - tb.x, cand.y - tb.y)
          if (d < nearestDist) {
            nearestDist = d
            nearestTarget = cand
          }
        }
        if (nearestTarget && nearestDist > 4) {
          tb.x += ((nearestTarget.x - tb.x) / nearestDist) * 0.95
          tb.y += ((nearestTarget.y - tb.y) / nearestDist) * 0.95
        }
      }
      for (let i = w.prismSegments.length - 1; i >= 0; i--) {
        w.prismSegments[i].ttlTicks -= 1
        if (w.prismSegments[i].ttlTicks <= 0) w.prismSegments.splice(i, 1)
      }
      for (let i = w.heartLoots.length - 1; i >= 0; i--) {
        w.heartLoots[i].ttlTicks -= 1
        if (w.heartLoots[i].ttlTicks <= 0) w.heartLoots.splice(i, 1)
      }
      // Step Boss Thunder Vortex Ground Zones (telegraph -> lightning strike!)
      for (let i = w.thunderZones.length - 1; i >= 0; i--) {
        const tz = w.thunderZones[i]
        if ((tz.detonatedTicks || 0) > 0) {
          tz.detonatedTicks = (tz.detonatedTicks || 0) - 1
          if (tz.detonatedTicks <= 0) w.thunderZones.splice(i, 1)
          continue
        }
        tz.ttlTicks -= 1
        if (tz.ttlTicks <= 0) {
          tz.detonatedTicks = 16
          emitShockwave(tz.x, tz.y, tz.r * 1.45, '#fde047', 4.5)
          emitWorldParticles(tz.x, tz.y, '#38bdf8', 14, 'bolt')
          emitWorldParticles(tz.x, tz.y, '#fde047', 10, 'star')
          if (Math.hypot(tz.x - w.localSnake.x, tz.y - w.localSnake.y) < 900) {
            snakeSfx.bossThunderStrike()
          }
          // Reward dodging with 2 coins at strike point
          for (let ci = 0; ci < 2 && w.orbs.length < 1565; ci++) {
            const ang = ci * Math.PI + Math.random() * 0.5
            w.orbs.push({
              id: w.nextId++,
              x: tz.x + Math.cos(ang) * 28,
              y: tz.y + Math.sin(ang) * 28,
              r: 11.5,
              color: '#facc15',
              value: 11,
              isLoot: true,
              phase: ci,
            })
          }
          // Apply negative shock + mass/turbo drain to anyone caught inside the zone!
          const bossOwner = w.bots.find(b => b.id === tz.bossId && b.alive)
          for (const target of [w.localSnake, ...w.bots]) {
            if (!target.alive || target.isClone || target.isGoldenPinata) continue
            if (target.spawnShieldTicks > 0 || target.activePower === 'dominance' || target.activePower === 'ghost') {
              continue
            }
            if (Math.hypot(target.x - tz.x, target.y - tz.y) < tz.r + getSnakeWidthRadius(target.mass) * 0.6) {
              if (target.shieldCharges > 0) {
                target.shieldCharges -= 1
                if (target.shieldCharges === 0 && target.activePower === 'shield') {
                  target.activePower = null
                  target.powerTicks = 0
                }
                if (target.isLocal) snakeSfx.shieldBlock()
                continue
              }
              const lostMass = Math.min(22, Math.max(0, target.mass - 102))
              target.mass -= lostMass
              target.frozenTicks = Math.max(target.frozenTicks, 60)
              target.shockedTicks = Math.max(target.shockedTicks || 0, 85)
              if (bossOwner) {
                bossOwner.mass = Math.min(2600, bossOwner.mass + lostMass * 0.5)
                bossOwner.bossTreasuryMass = (bossOwner.bossTreasuryMass || 0) + lostMass * 0.5
              }
              if (target.isLocal) {
                w.turboEnergy = Math.max(0, w.turboEnergy - 35)
                w.camShakeTicks = Math.max(w.camShakeTicks, 8)
                w.camShakeIntensity = Math.max(w.camShakeIntensity, 7)
                emitFloatingText(target.x, target.y, `🌩️ RAIO! -${Math.round(lostMass)}`, '#fde047', 1.1)
              } else {
                const ai = w.botAiStates.get(target.id)
                if (ai) ai.turboEnergy = Math.max(0, ai.turboEnergy - 35)
              }
            } else if (target.isLocal && w.perfectDodgeCooldownTicks === 0) {
              const dStrike = Math.hypot(target.x - tz.x, target.y - tz.y)
              if (dStrike < tz.r + getSnakeWidthRadius(target.mass) + 52) {
                w.perfectDodgeCooldownTicks = 180
                triggerComboMaster('perfect_dodge')
              }
            }
          }
        }
      }
      for (const sw of w.shockwaveRings) {
        if (!sw.active) continue
        sw.r += (sw.maxR - sw.r) * 0.16 + 4
        sw.life -= 0.045
        if (sw.life <= 0 || sw.r >= sw.maxR) sw.active = false
      }
      for (const ft of w.floatingTexts) {
        if (!ft.active) continue
        ft.y += ft.vy
        ft.vy *= 0.96
        ft.life -= ft.decay
        if (ft.life <= 0) ft.active = false
      }
      if (w.camShakeTicks > 0) w.camShakeTicks -= 1
      w.vampireBeams.length = 0
      w.polarityRepelZones.length = 0

      // Storm contraction in Sobrevivência (gentler shrink + wider final safe zone)
      if (room.mode === 'sobrevivencia' && !w.finished) {
        w.stormRadius = Math.max(850, arenaWorldRadius - elapsedSec * 9.5)
        const warnStep = Math.floor(elapsedSec / 25)
        if (warnStep > w.lastStormWarnStep && w.stormRadius > 900) {
          w.lastStormWarnStep = warnStep
          pushToast({
            headline: '⚠️ Tempestade Elétrica fechando!',
            detail: `Zona segura reduzida para ${Math.round((w.stormRadius / arenaWorldRadius) * 100)}%.`,
            icon: '⛈️',
            color: '#f59e0b',
          })
        }
      }

      // Contra o Tempo: Announce 2x Frenzy in the final 30s!
      if (room.mode === 'contra_tempo' && timeLeftSec <= 30 && !w.contraTempoFrenzyAnnounced) {
        w.contraTempoFrenzyAnnounced = true
        pushToast({
          headline: '🔥 FRENESI 2× ATIVADO!',
          detail: 'Últimos 30 segundos — toda a arena vale o DOBRO!',
          icon: '⏱️',
          color: '#ec4899',
        })
      }

      // Dynamic Frenzy Zone shift every 28s
      if (w.frame % (28 * 60) === 0) {
        const pt = randomArenaPoint(Math.max(400, w.stormRadius - 650))
        w.frenzyZone.x = pt.x
        w.frenzyZone.y = pt.y
        w.frenzyZone.multiplier = room.mode === 'contra_tempo' && timeLeftSec <= 30 ? 3 : 2
      }

      // Gold Comet shower
      const cometInterval = isChuvaBonus
        ? Math.max(4, Math.round(elEff.cometIntervalSec * 0.5)) * 60
        : isFrenzy
          ? Math.max(5, Math.round(elEff.cometIntervalSec * 0.75)) * 60
          : elEff.cometIntervalSec * 60
      if (isArenaElementEnabled('golden_comet') && w.frame % cometInterval === 0 && w.bonusGems.length < w.baseGemCount + 16) {
        const cometDropCount = isChuvaBonus ? 2 : 1
        for (let cd = 0; cd < cometDropCount; cd++) {
          const pt = randomArenaPoint(Math.max(320, w.stormRadius - 320))
          w.bonusGems.push({
            id: w.nextId++,
            x: pt.x,
            y: pt.y,
            r: 36,
            icon: '☄️',
            label: `+${elEff.cometMass} COMETA`,
            massValue: elEff.cometMass,
            scoreValue: elEff.cometScore,
            multiBonus: 2,
            phase: 0,
          })
        }
      }

      // Mega Cores orbital movement
      for (const mc of w.megaCores) {
        mc.angle += Math.sin(w.frame * 0.02 + mc.phase) * 0.03
        mc.x += Math.cos(mc.angle) * 2.4
        mc.y += Math.sin(mc.angle) * 2.4
        if (Math.hypot(mc.x, mc.y) > w.stormRadius - 280) {
          mc.angle = Math.atan2(-mc.y, -mc.x)
        }
      }

      // Interactive Arena Elements & Special Events (Train, Volcanoes, Cosmic Keys, Butterflies, UFOs, Meteors)
      stepArenaEvents({
        state: w.arenaEvents,
        snakes: [w.localSnake, ...w.bots],
        orbs: w.orbs,
        bonusGems: w.bonusGems,
        powerCapsules: w.powerCapsules,
        mysteryBoxes: w.mysteryBoxes,
        megaCores: w.megaCores,
        cb: {
          allocateWorldId: () => w.nextId++,
          mode: room.mode,
          worldRadius: arenaWorldRadius,
          stormRadius: w.stormRadius,
          frame: w.frame,
          baseGemCount: w.baseGemCount,
          powersEnabled: powersEnabledInRoom,
          powerPool,
          arenaElements: snakeArenaElements,
          specialEvents: snakeSpecialEvents,
          localSnakeId: w.localSnake.id,
          camX: w.camX,
          camY: w.camY,
          emitShockwave,
          emitParticles: emitWorldParticles,
          emitFloatingText,
          addCameraShake: (ticks, intensity) => {
            w.camShakeTicks = Math.max(w.camShakeTicks, ticks)
            w.camShakeIntensity = Math.max(w.camShakeIntensity, intensity)
          },
          rechargeLocalTurbo: amount => {
            w.turboCooldownTicks = 0
            w.turboEnergy = Math.min(100, w.turboEnergy + amount)
          },
          grantLocalSpeedBoost: ticks => {
            w.localSnake.padBoostTicks = Math.max(w.localSnake.padBoostTicks, ticks)
          },
          grantLocalPower: powerId => {
            activatePowerNow(powerId)
          },
          pushToast,
          pushKillFeed,
          triggerCinematic: triggerArenaEventCinematic,
          playSfx: kind => {
            if (kind === 'train_horn') snakeSfx.trainHorn()
            else if (kind === 'volcano_warn') snakeSfx.volcanoWarn()
            else if (kind === 'volcano_erupt') snakeSfx.volcanoErupt()
            else if (kind === 'key_pickup') snakeSfx.cosmicKeyPickup()
            else if (kind === 'chamber_open') snakeSfx.chamberOpen()
            else if (kind === 'butterfly_catch') snakeSfx.butterflyCatch()
            else if (kind === 'ufo_spawn') snakeSfx.ufoSpawn()
            else if (kind === 'ufo_hit') snakeSfx.ufoHit()
            else if (kind === 'ufo_down') snakeSfx.ufoDown()
            else if (kind === 'meteor_fall') snakeSfx.meteorFall()
            else if (kind === 'meteor_impact') snakeSfx.meteorImpact()
            else if (kind === 'gem') snakeSfx.eatGem()
            else if (kind === 'shell_open') snakeSfx.shellOpen()
            else if (kind === 'shell_pearl') snakeSfx.shellPearl()
            else if (kind === 'shell_snap') snakeSfx.shellSnap()
            else if (kind === 'abductor_drop') snakeSfx.abductorDrop()
          },
          onStatIncrement: (snake, stat) => {
            if (!snake.isLocal) return
            if (stat === 'butterfly') w.butterfliesCaught += 1
            else if (stat === 'cosmic_key') w.cosmicKeysCollected += 1
            else if (stat === 'chamber_open') w.chambersOpened += 1
            else if (stat === 'ufo_down') w.ufosIntercepted += 1
            else if (stat === 'train_gem') w.trainGemsEaten += 1
            else if (stat === 'shell_pearl') {
              w.gemsEaten += 1
              if (w.portalManeuverTicks > 0) {
                w.portalManeuverTicks = 0
                triggerComboMaster('portal_master')
              }
            }
          },
          onLocalDodgeShell: () => {
            if (w.perfectDodgeCooldownTicks === 0) {
              w.perfectDodgeCooldownTicks = 180
              triggerComboMaster('perfect_dodge')
            }
          },
          onLocalNearMissMeteor: () => {
            if (w.perfectDodgeCooldownTicks === 0) {
              w.perfectDodgeCooldownTicks = 180
              triggerComboMaster('perfect_dodge')
            }
          },
        },
      })

      // Keep Linked Spatial Wormhole Portals inside shrinking storm
      const safePortalMaxR = Math.max(220, w.stormRadius - 150)
      for (const wh of w.wormholes) {
        const wd = Math.hypot(wh.x, wh.y)
        if (wd > safePortalMaxR && wd > 0) {
          wh.x = (wh.x / wd) * safePortalMaxR
          wh.y = (wh.y / wd) * safePortalMaxR
        }
      }

      // Determine current #1 crowned leader across ALL real snakes (local + bots + remote humans)
      const realSnakes = [
        w.localSnake,
        ...w.bots.filter(b => !b.isClone),
        ...latestRemoteSnakes,
      ]
      let maxLeaderId = ''
      let maxLeaderMass = -1
      for (const s of realSnakes) {
        s.isCrownedLeader = false
        if (s.alive && s.mass > maxLeaderMass) {
          maxLeaderMass = s.mass
          maxLeaderId = s.id
        }
      }
      w.localSnake.isCrownedLeader = w.localSnake.id === maxLeaderId
      for (const b of w.bots) {
        b.isCrownedLeader = !b.isClone && b.id === maxLeaderId
      }

      // Build Spatial Hash Grid for O(1) orb queries
      w.orbGrid.clear()
      for (let i = 0; i < w.orbs.length; i++) {
        const orb = w.orbs[i]
        if (!orb) continue
        if (orb.sourceIgnoreTicks && orb.sourceIgnoreTicks > 0) {
          orb.sourceIgnoreTicks -= 1
        }
        w.orbGrid.insert(orb)
      }

      // Local turbo energy & cooldown update
      const turboRes = stepTurboState({
        turboRequested: w.turboRequested,
        energy: w.turboEnergy,
        cooldownTicks: w.turboCooldownTicks,
        infiniteTurbo:
          w.localSnake.activePower === 'turbo' ||
          w.localSnake.activePower === 'lightning_dash' ||
          w.weatherId === 'super_turbo',
        padBoostTicks: w.localSnake.padBoostTicks,
        drainMultiplier: movementPhysics.turboDrainMultiplier,
      })
      w.turboEnergy = turboRes.energy
      w.turboCooldownTicks = turboRes.cooldownTicks
      w.localSnake.boost = turboRes.isBoosting

      // Local steering angle toward touch/mouse position relative to the snake head on screen
      // (skipped briefly during wall rebound so bounce completes cleanly)
      if (w.localSnake.alive && (w.localSnake.wallBounceTicks || 0) === 0) {
        const vp = viewportRef.current
        const snakeScreenX = vp.offsetLeft + vp.width / 2 + (w.localSnake.x - w.camX) * w.camZoom
        const snakeScreenY = vp.offsetTop + vp.height / 2 + (w.localSnake.y - w.camY) * w.camZoom
        if (w.touchSteer.active) {
          const ang = computeDirectSteerAngle(
            w.touchSteer.knobX,
            w.touchSteer.knobY,
            snakeScreenX,
            snakeScreenY
          )
          if (ang !== null) w.localSnake.targetAngle = ang
          w.touchSteer.pendingX = null
          w.touchSteer.pendingY = null
        } else if (w.touchSteer.pendingX !== null && w.touchSteer.pendingY !== null) {
          const ang = computeDirectSteerAngle(
            w.touchSteer.pendingX,
            w.touchSteer.pendingY,
            snakeScreenX,
            snakeScreenY
          )
          if (ang !== null) w.localSnake.targetAngle = ang
          w.touchSteer.pendingX = null
          w.touchSteer.pendingY = null
        } else if (w.pointerActive) {
          const ang = computeDirectSteerAngle(
            w.pointerScreenX,
            w.pointerScreenY,
            snakeScreenX,
            snakeScreenY,
            12
          )
          if (ang !== null) w.localSnake.targetAngle = ang
        }
      }

      // Step all snakes (local + bots) reusing persistent buffers
      allSimSnakesBuf.length = 0
      allSimSnakesBuf.push(w.localSnake)
      for (let bi = 0; bi < w.bots.length; bi++) allSimSnakesBuf.push(w.bots[bi])
      const allSimSnakes = allSimSnakesBuf

      allAiVisibleBuf.length = 0
      for (let i = 0; i < allSimSnakes.length; i++) allAiVisibleBuf.push(allSimSnakes[i])
      for (let i = 0; i < latestRemoteSnakes.length; i++) allAiVisibleBuf.push(latestRemoteSnakes[i])
      const allAiVisibleSnakes = allAiVisibleBuf

      snakeLayoutsMap.clear()
      const snakeLayouts = snakeLayoutsMap
      for (let i = 0; i < allAiVisibleSnakes.length; i++) {
        const sn = allAiVisibleSnakes[i]
        if (sn.alive) {
          let pooled = snakeLayoutPool.get(sn.id)
          if (!pooled) {
            pooled = { segs: [], r: 18 }
            snakeLayoutPool.set(sn.id, pooled)
          }
          getSnakeSegments(sn, pooled)
          snakeLayouts.set(sn.id, pooled)
        }
      }

      for (const s of allSimSnakes) {
        if (!s.alive) {
          if (s.respawnTicks > 0 && s.respawnTicks < 500_000) {
            s.respawnTicks -= 1
            if (s.respawnTicks <= 0) {
              const pt = findSafeTeleportSpot(arenaWorldRadius, allSimSnakes, w.stormRadius)
              s.x = pt.x
              s.y = pt.y
              s.mass =
                room.mode === 'contra_tempo'
                  ? Math.max(s.isBot ? botProfile.respawnMass : 160, Math.round(s.mass * 0.5))
                  : s.isBot
                    ? botProfile.respawnMass
                    : 160
              s.alive = true
              s.spawnShieldTicks = s.isBot ? 75 : 180
              s.boost = false
              s.path = buildSnakeTailPath(s.x, s.y, s.angle, s.mass, 400)
              if (s.isBot && !s.isClone) {
                w.botAiStates.set(s.id, createBotAiState(s.angle, s.blinkSeed))
              }
            }
          }
          continue
        }

        if (s.spawnShieldTicks > 0) s.spawnShieldTicks -= 1
        if (s.padBoostTicks > 0) s.padBoostTicks -= 1
        if ((s.dashTicks || 0) > 0) s.dashTicks = (s.dashTicks || 0) - 1
        if (s.frozenTicks > 0) s.frozenTicks -= 1
        if ((s.chronoSlowTicks || 0) > 0) s.chronoSlowTicks = (s.chronoSlowTicks || 0) - 1
        if ((s.shockedTicks || 0) > 0) s.shockedTicks = (s.shockedTicks || 0) - 1
        if ((s.wallBounceTicks || 0) > 0) s.wallBounceTicks = (s.wallBounceTicks || 0) - 1
        if ((s.pinataHitFlashTicks || 0) > 0) s.pinataHitFlashTicks = (s.pinataHitFlashTicks || 0) - 1
        if ((s.pinataBumpCooldownTicks || 0) > 0) s.pinataBumpCooldownTicks = (s.pinataBumpCooldownTicks || 0) - 1
        if (s.gulpWave > 0) s.gulpWave = Math.max(0, s.gulpWave - 0.045)
        if (s.powerTicks > 0) {
          s.powerTicks -= 1
          if (s.activePower === 'shield' && s.shieldCharges > 0 && w.frame % 4 === 0) {
            const shieldHeadR = getSnakeWidthRadius(s.mass)
            for (const other of allSimSnakes) {
              if (!other.alive || other.id === s.id || other.isClone || other.isGoldenPinata) continue
              if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') continue
              if (isFriendlySnakePair(s, other, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma)) continue
              const dx = other.x - s.x
              const dy = other.y - s.y
              const d = Math.hypot(dx, dy)
              const repelRange = shieldHeadR + getSnakeWidthRadius(other.mass) + 34
              if (d > 0.5 && d < repelRange) {
                const ux = dx / d
                const uy = dy / d
                other.x += ux * 10
                other.y += uy * 10
                other.angle = Math.atan2(uy, ux)
                other.targetAngle = other.angle
                other.wallBounceTicks = Math.max(other.wallBounceTicks || 0, 6)
                pushSnakePathPoint(other.path, other.x, other.y, other.mass)
                emitWorldParticles(s.x + ux * shieldHeadR, s.y + uy * shieldHeadR, '#22d3ee', 3, 'star')
                if (
                  s.isLocal &&
                  (modeMeta.teamBased || room.mode === 'batalha_turmas') &&
                  w.teamLegendCooldownTicks === 0
                ) {
                  const rescuedAlly = allSimSnakes.some(
                    ally =>
                      ally.alive &&
                      ally.id !== s.id &&
                      !ally.isClone &&
                      !ally.isGoldenPinata &&
                      isFriendlySnakePair(s, ally, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma) &&
                      Math.hypot(ally.x - other.x, ally.y - other.y) < 280
                  )
                  if (rescuedAlly) {
                    w.teamLegendCooldownTicks = 240
                    triggerComboMaster('team_legend')
                  }
                }
              }
            }
          }
          if (s.activePower === 'dominance') {
            s.mass += computeCalibratedMassGain(
              s.mass,
              0.11 * (snakePowerEffects.dominanceGrowthPct / 100),
              1
            )
            s.score += 0.35 * (snakePowerEffects.dominanceGrowthPct / 100)
            s.maxMass = Math.max(s.maxMass, s.mass)
            s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
          } else if (s.activePower === 'lightning_dash') {
            const totalPowerTicks =
              s.isBot && !s.isClone
                ? Math.min(
                    botProfile.powerDurationTicks,
                    Math.round(
                      getSnakePowerDurationMs('lightning_dash', snakePowerEffects, powerDurationMs) /
                        (1000 / 60)
                    )
                  )
                : Math.round(
                    getSnakePowerDurationMs('lightning_dash', snakePowerEffects, powerDurationMs) /
                      (1000 / 60)
                  )
            const whipIntervalTicks = Math.max(30, snakePowerEffects.lightningIntervalSec * 60)
            if (shouldTriggerLightningWhipSurge(s.powerTicks, totalPowerTicks, whipIntervalTicks)) {
              s.dashTicks = LIGHTNING_WHIP_SURGE_DURATION_TICKS
              emitShockwave(s.x, s.y, 260, '#fde047', 4.5)
              emitShockwave(s.x, s.y, 180, '#38bdf8', 3.2)
              if (s.isLocal) {
                snakeSfx.power('lightning_dash')
                setWhipSurgeSeq(seq => seq + 1)
                emitScreenExplosion(
                  (viewportRef.current.width || window.innerWidth) * 0.5,
                  (viewportRef.current.height || window.innerHeight) * 0.5,
                  ['#fde047', '#38bdf8'],
                  10
                )
                w.camShakeTicks = Math.max(w.camShakeTicks, 6)
                w.camShakeIntensity = Math.max(w.camShakeIntensity, 3.8)
              }
            }
            if ((s.dashTicks || 0) > 0 && w.frame % 2 === 0) {
              emitWorldParticles(s.x, s.y, '#fde047', 2, 'bolt')
              const layout = snakeLayouts.get(s.id)
              const tailAnchor =
                layout && layout.segs.length > 6
                  ? layout.segs[Math.min(layout.segs.length - 1, Math.floor(layout.segs.length * 0.72))]
                  : null
              if (tailAnchor) {
                emitWorldParticles(tailAnchor.x, tailAnchor.y, '#38bdf8', 2, 'bolt')
              }
            } else if (w.frame % 6 === 0) {
              const layout = snakeLayouts.get(s.id)
              const tailAnchor =
                layout && layout.segs.length > 4
                  ? layout.segs[layout.segs.length - 1]
                  : null
              if (tailAnchor) {
                emitWorldParticles(tailAnchor.x, tailAnchor.y, '#fde047', 1, 'bolt')
              }
            }
            if ((s.dashTicks || 0) > 0) {
              const strikeRes = applyLightningWhipStrike({
                caster: s,
                targets: s.isLocal ? allAiVisibleSnakes : allSimSnakes,
                friendlyFireOff: modeMeta.friendlyFireOff,
                isTurmaMode: room.mode === 'batalha_turmas',
                normalizeTurma: normalizeSnakeTurma,
                snakeLayouts,
                frame: w.frame,
                outOrbs: w.orbs,
                orbGrid: w.orbGrid,
                allocateOrbId: () => w.nextId++,
                outBeams: w.vampireBeams,
                whipReachOverride: snakePowerEffects.lightningReachPx,
              })
              for (const hit of strikeRes.hitTargets) {
                emitWorldParticles(hit.hitX, hit.hitY, '#fde047', 12, 'bolt')
                emitWorldParticles(hit.hitX, hit.hitY, '#38bdf8', 8, 'star')
                emitShockwave(hit.hitX, hit.hitY, 155, '#fde047', 4.2)
                if (s.isLocal) {
                  snakeSfx.lightningWhipZap()
                  emitFloatingText(
                    hit.hitX,
                    hit.hitY,
                    hit.isBoss
                      ? '⚡ CHOQUE NO CHEFÃO!'
                      : hit.stolenMass > 0
                        ? `⚡ CHICOTE! +${hit.stolenMass}`
                        : '⚡ ELETROCUTADO!',
                    '#fde047',
                    1.15
                  )
                  w.camShakeTicks = Math.max(w.camShakeTicks, 7)
                  w.camShakeIntensity = Math.max(w.camShakeIntensity, 4.5)
                  if (
                    !hit.isBoss &&
                    (modeMeta.teamBased || room.mode === 'batalha_turmas') &&
                    w.teamLegendCooldownTicks === 0
                  ) {
                    const savedAlly = allAiVisibleSnakes.some(
                      ally =>
                        ally.alive &&
                        ally.id !== s.id &&
                        !ally.isClone &&
                        !ally.isGoldenPinata &&
                        isFriendlySnakePair(s, ally, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma) &&
                        Math.hypot(ally.x - hit.target.x, ally.y - hit.target.y) < 290
                    )
                    if (savedAlly) {
                      w.teamLegendCooldownTicks = 240
                      triggerComboMaster('team_legend')
                    }
                  }
                } else if (hit.target.isLocal) {
                  snakeSfx.lightningWhipZap()
                  emitFloatingText(hit.hitX, hit.hitY, '⚡ ELETROCUTADO!', '#fde047', 1.05)
                  w.camShakeTicks = Math.max(w.camShakeTicks, 6)
                  w.camShakeIntensity = Math.max(w.camShakeIntensity, 4)
                }
              }
            }
          } else if (s.activePower === 'bomb_trail' && s.powerTicks % 75 === 0 && s.path.length > 24 && w.trailBombs.length < 24) {
            const layout = snakeLayouts.get(s.id)
            const tailPt =
              layout && layout.segs.length > 4
                ? layout.segs[layout.segs.length - 1]
                : s.path[Math.min(s.path.length - 1, Math.max(28, Math.floor(s.path.length * 0.65)))]
            w.trailBombs.push({
              id: w.nextId++,
              ownerId: s.id,
              ownerTeam: s.team,
              ownerTurma: s.turma,
              x: tailPt.x,
              y: tailPt.y,
              r: 22,
              ttlTicks: 360,
              color: '#fb7185',
              phase: Math.random() * Math.PI * 2,
            })
          } else if (s.activePower === 'prism_wall' && w.frame % 6 === 0 && s.path.length > 18 && w.prismSegments.length < 200) {
            const headClearIdx = Math.min(
              s.path.length - 1,
              Math.max(18, Math.round(getSnakeWidthRadius(s.mass) * 1.2))
            )
            const pt = s.path[headClearIdx]
            const basePrismTicks = Math.max(60, Math.round(snakePowerEffects.prismWallLifeSec * 60))
            const prismTtl = s.isBot ? Math.round(basePrismTicks * 0.65) : basePrismTicks
            w.prismSegments.push({
              id: w.nextId++,
              ownerId: s.id,
              ownerTeam: s.team,
              ownerTurma: s.turma,
              x: pt.x,
              y: pt.y,
              r: Math.max(14, getSnakeWidthRadius(s.mass) * 0.78),
              ttlTicks: prismTtl,
              maxTtlTicks: prismTtl,
              color: '#2dd4bf',
            })
          } else if (s.activePower === 'vampire_bite') {
            if (s.isLocal && w.frame % 48 === 0) {
              emitShockwave(s.x, s.y, snakePowerEffects.vampireRadius, '#e11d48', 3.2)
            }
            applyVampireSiphon({
              caster: s,
              targets: allSimSnakes,
              friendlyFireOff: modeMeta.friendlyFireOff,
              isTurmaMode: room.mode === 'batalha_turmas',
              normalizeTurma: normalizeSnakeTurma,
              outBeams: w.vampireBeams,
              snakeLayouts,
              radiusOverride: snakePowerEffects.vampireRadius,
              drainMultiplier: snakePowerEffects.vampireDrainPct / 100,
            })
          } else if (s.activePower === 'black_hole') {
            applyBlackHolePull({
              caster: s,
              targets: s.isLocal ? allAiVisibleSnakes : allSimSnakes,
              friendlyFireOff: modeMeta.friendlyFireOff,
              isTurmaMode: room.mode === 'batalha_turmas',
              normalizeTurma: normalizeSnakeTurma,
              snakeLayouts,
              frame: w.frame,
              outOrbs: w.orbs,
              orbGrid: w.orbGrid,
              allocateOrbId: () => w.nextId++,
              outBeams: w.vampireBeams,
              radiusOverride: snakePowerEffects.blackHoleRadius,
              onOrbExtracted: (ox, oy, color) => {
                emitWorldParticles(ox, oy, '#c084fc', 2, 'star')
                emitWorldParticles(ox, oy, color, 1, 'orb')
              },
            })
          } else if (s.activePower === 'chrono_field') {
            applyChronoFieldSlow({
              caster: s,
              targets: allSimSnakes,
              friendlyFireOff: modeMeta.friendlyFireOff,
              isTurmaMode: room.mode === 'batalha_turmas',
              normalizeTurma: normalizeSnakeTurma,
              radiusOverride: snakePowerEffects.chronoRadius,
            })
          } else if (s.activePower === 'hurricane') {
            if (s.isLocal && w.frame % 42 === 0) {
              emitShockwave(s.x, s.y, snakePowerEffects.hurricaneRadius, '#38bdf8', 3.4)
            }
            applyHurricanePush({
              caster: s,
              targets: s.isLocal ? allAiVisibleSnakes : allSimSnakes,
              stormRadius: w.stormRadius,
              friendlyFireOff: modeMeta.friendlyFireOff,
              isTurmaMode: room.mode === 'batalha_turmas',
              normalizeTurma: normalizeSnakeTurma,
              radiusOverride: snakePowerEffects.hurricaneRadius,
              frame: w.frame,
              snakeLayouts,
              trailBombs: w.trailBombs,
              onEnemyRepelled: (enemy, ux, uy) => {
                emitWorldParticles(enemy.x, enemy.y, '#7dd3fc', 2, 'ring')
                if (w.frame % 8 === 0) {
                  emitWorldParticles(enemy.x + ux * 16, enemy.y + uy * 16, '#e0f2fe', 1, 'bolt')
                }
                if (
                  s.isLocal &&
                  (modeMeta.teamBased || room.mode === 'batalha_turmas') &&
                  w.teamLegendCooldownTicks === 0 &&
                  !enemy.isGoldenPinata
                ) {
                  const savedAlly = allAiVisibleSnakes.some(
                    ally =>
                      ally.alive &&
                      ally.id !== s.id &&
                      !ally.isClone &&
                      !ally.isGoldenPinata &&
                      isFriendlySnakePair(s, ally, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma) &&
                      Math.hypot(ally.x - enemy.x, ally.y - enemy.y) < 280
                  )
                  if (savedAlly) {
                    w.teamLegendCooldownTicks = 240
                    triggerComboMaster('team_legend')
                  }
                }
              },
            })
          } else if (s.activePower === 'reverse_polarity') {
            if (s.isLocal && w.frame % 48 === 0) {
              emitShockwave(s.x, s.y, snakePowerEffects.reversePolarityRadius, '#38bdf8', 3.2)
            }
            applyReversePolarityRepel({
              caster: s,
              targets: s.isLocal ? allAiVisibleSnakes : allSimSnakes,
              orbs: w.orbs,
              orbGrid: w.orbGrid,
              bonusGems: w.bonusGems,
              stormRadius: w.stormRadius,
              friendlyFireOff: modeMeta.friendlyFireOff,
              isTurmaMode: room.mode === 'batalha_turmas',
              normalizeTurma: normalizeSnakeTurma,
              fieldRadiusOverride: snakePowerEffects.reversePolarityRadius,
              repelRadiusOverride: snakePowerEffects.reversePolarityRepelRadius,
              outRepelZones: w.polarityRepelZones,
              frame: w.frame,
              onRepelSpark: (rx, ry, color) => {
                emitWorldParticles(rx, ry, color, 2, 'bolt')
              },
            })
          }
          if (s.isLocal && w.frame % 16 === 0) {
            const pMeta = s.activePower ? SNAKE_POWERS[s.activePower] : null
            const sp = w.screenParticles.find(p => !p.active)
            if (sp && pMeta) {
              const W = viewportRef.current.width
              const H = viewportRef.current.height
              const isStreak =
                s.activePower === 'turbo' ||
                s.activePower === 'teleport' ||
                s.activePower === 'hurricane' ||
                s.activePower === 'lightning_dash' ||
                s.activePower === 'black_hole'
              sp.active = true
              sp.x = Math.random() < 0.5 ? Math.random() * (W * 0.14) : W - Math.random() * (W * 0.14)
              sp.y = isStreak
                ? Math.random() * H
                : s.activePower === 'phoenix' ||
                    s.activePower === 'dominance' ||
                    s.activePower === 'midas_touch' ||
                    s.activePower === 'vampire_bite'
                  ? H + 8
                  : -8
              sp.vx = isStreak ? (Math.random() - 0.5) * 6 : (Math.random() - 0.5) * 1.1
              sp.vy = isStreak
                ? (Math.random() - 0.5) * 6
                : s.activePower === 'phoenix' ||
                    s.activePower === 'dominance' ||
                    s.activePower === 'midas_touch' ||
                    s.activePower === 'vampire_bite'
                  ? -(1.8 + Math.random() * 2.0)
                  : 1.5 + Math.random() * 1.8
              sp.r = 2.0 + Math.random() * 2.2
              sp.color = Math.random() < 0.5 ? pMeta.color : pMeta.secondaryColor
              sp.life = 0.8
              sp.decay = 0.018
              sp.kind = isStreak ? 'streak' : 'dot'
            }
          }
          if (s.powerTicks === 0) {
            s.activePower = null
            s.shieldCharges = 0
            s.secondChanceArmed = false
            s.phoenixArmed = false
          }
        }

        // Despawn holographic clone when its 10s duration expires or its owner is eliminated
        if (s.isClone && (s.powerTicks <= 0 || !w.localSnake.alive)) {
          s.alive = false
          s.respawnTicks = 999_999
          emitWorldParticles(s.x, s.y, '#34d399', 16)
          continue
        }

        // Golden Piñata Boss drops sparkling bonus orbs behind it, EVOLVES armor by size, AND executes fast Boss Skills!
        if (s.isGoldenPinata) {
          if (w.frame % 18 === 0 && w.orbs.length < 1520) {
            w.orbs.push({
              id: w.nextId++,
              x: s.x + (Math.random() - 0.5) * 20,
              y: s.y + (Math.random() - 0.5) * 20,
              r: 11.5,
              color: '#facc15',
              value: 10,
              isLoot: true,
              phase: Math.random() * Math.PI * 2,
            })
          }

          // Size -> Resistance Evolution check!
          const curTier = getBossArmorTier(s.mass)
          if (curTier.tier > (s.bossArmorTier || 0)) {
            s.bossArmorTier = curTier.tier
            s.bossMaxArmorPlates = curTier.maxPlates
            s.bossArmorPlates = curTier.maxPlates
            s.pinataMaxHp = (s.pinataMaxHp ?? GOLDEN_PINATA_MAX_HP) + curTier.hpBonus
            s.pinataHp = Math.min(s.pinataMaxHp, (s.pinataHp ?? GOLDEN_PINATA_MAX_HP) + curTier.hpBonus)
            emitShockwave(s.x, s.y, 340, '#38bdf8', 5.5)
            emitWorldParticles(s.x, s.y, '#38bdf8', 20, 'crystal')
            emitWorldParticles(s.x, s.y, '#facc15', 16, 'coin')
            if (Math.hypot(s.x - w.localSnake.x, s.y - w.localSnake.y) < 1400) {
              snakeSfx.bossEvolve()
            }
            triggerBossCinematic({
              kind: 'boss_evolve',
              headline: `CHEFÃO EVOLUIU: ${curTier.label.toUpperCase()}!`,
              subline: `Cresceu para ${Math.round(s.mass)} massa! +${curTier.hpBonus} HP e ${curTier.maxPlates} Placa(s) de Blindagem!`,
              accentValue: curTier.badge || `TIER ${curTier.tier}`,
            })
            pushKillFeed(
              `🔱 O Chefão cresceu e evoluiu para ${curTier.label} (+${curTier.hpBonus} HP, ${curTier.maxPlates}🛡️)!`,
              '#38bdf8'
            )
          }

          const bossTierInfo = getBossArmorTier(s.mass)

          if ((s.bossStunTicks || 0) > 0) {
            s.bossStunTicks = (s.bossStunTicks || 0) - 1
            if (w.frame % 10 === 0) {
              emitWorldParticles(s.x, s.y, '#38bdf8', 2, 'star')
            }
          } else if (s.bossSkill && s.bossSkillPhase) {
            s.bossSkillTicks = Math.max(0, (s.bossSkillTicks || 0) - 1)

            // Active continuous skill effects
            if (s.bossSkill === 'siphon' && s.bossSkillPhase === 'active') {
              const siphonRes = applyBossSiphon({
                boss: s,
                targets: allSimSnakes,
                snakeLayouts,
                frame: w.frame,
                phaseMultiplier: s.bossPhase === 3 ? 1.45 : s.bossPhase === 2 ? 1.22 : 1.05,
                radiusMultiplier: bossTierInfo.radiusMult,
                stormRadius: w.stormRadius,
                outOrbs: w.orbs,
                orbGrid: w.orbGrid,
                allocateOrbId: () => w.nextId++,
                outBeams: w.vampireBeams,
                onOrbExtracted: (ox, oy, color) => {
                  emitWorldParticles(ox, oy, '#facc15', 1, 'coin')
                  emitWorldParticles(ox, oy, color, 1, 'star')
                },
              })
              if (siphonRes.extractedMass > 0) {
                s.bossTreasuryMass = (s.bossTreasuryMass || 0) + siphonRes.extractedMass
                s.bossSiphonCycleMass = (s.bossSiphonCycleMass || 0) + siphonRes.extractedMass
              }
              // Drain Turbo energy from all snakes caught inside the Siphon vortex!
              for (let ai = 0; ai < siphonRes.affectedTargets.length; ai++) {
                const target = siphonRes.affectedTargets[ai]
                if (target.isLocal) {
                  w.turboEnergy = Math.max(0, w.turboEnergy - 0.65)
                } else if (target.isBot) {
                  const tAi = w.botAiStates.get(target.id)
                  if (tAi) tAi.turboEnergy = Math.max(0, tAi.turboEnergy - 0.65)
                }
              }
              // Pull nearby loose orbs into the Boss's WHOLE body vortex & grow Boss mass!
              const bossLayout = snakeLayouts.get(s.id) ?? getSnakeSegments(s)
              const bossSegs = bossLayout.segs.length > 0 ? bossLayout.segs : [{ x: s.x, y: s.y }]
              const bossR = bossLayout.r
              const bStep = bossSegs.length > 36 ? 3 : bossSegs.length > 18 ? 2 : 1
              const vortexOrbR = SNAKE_BOSS_SKILL_RADII.siphon * bossTierInfo.radiusMult * 0.72
              const queryR = vortexOrbR + bossSegs.length * bossR * 0.65
              const bossNearOrbs = w.orbGrid.queryRadius(s.x, s.y, queryR, nearbyOrbsBuf)
              for (let oi = 0; oi < bossNearOrbs.length; oi++) {
                const orb = bossNearOrbs[oi]
                let nearestSeg = bossSegs[0]
                let d = Math.hypot(nearestSeg.x - orb.x, nearestSeg.y - orb.y)
                for (let bsi = bStep; bsi < bossSegs.length; bsi += bStep) {
                  const cand = bossSegs[bsi]
                  const cd = Math.hypot(cand.x - orb.x, cand.y - orb.y)
                  if (cd < d) {
                    d = cd
                    nearestSeg = cand
                  }
                }
                if (d < bossR + 16) {
                  if (orb.isLoot) {
                    const absorbed = Math.min(10, orb.value * 0.45)
                    s.mass = Math.min(2600, s.mass + absorbed)
                    s.maxMass = Math.max(s.maxMass, s.mass)
                    s.bossTreasuryMass = (s.bossTreasuryMass || 0) + absorbed
                    s.bossSiphonCycleMass = (s.bossSiphonCycleMass || 0) + absorbed
                    const idx = w.orbs.indexOf(orb)
                    if (idx >= 0) w.orbs.splice(idx, 1)
                  } else {
                    const pt = randomArenaPoint(Math.max(300, w.stormRadius - 160))
                    orb.x = pt.x
                    orb.y = pt.y
                  }
                } else if (d < vortexOrbR) {
                  orb.x += (nearestSeg.x - orb.x) * 0.19
                  orb.y += (nearestSeg.y - orb.y) * 0.19
                }
              }
              if (siphonRes.extractedCount > 0 && w.frame % 16 === 0) {
                if (Math.hypot(s.x - w.localSnake.x, s.y - w.localSnake.y) < 850) {
                  snakeSfx.bossSiphonPulse()
                }
                if (siphonRes.drainedTargets.some(t => t.isLocal) && w.frame % 32 === 0) {
                  emitFloatingText(w.localSnake.x, w.localSnake.y, '🧲 SUGADO! -MASSA & TURBO', '#c084fc', 0.96)
                }
              }
            } else if (s.bossSkill === 'meteor_dash' && s.bossSkillPhase === 'active') {
              if (w.frame % 6 === 0 && w.orbs.length < 1550) {
                w.orbs.push({
                  id: w.nextId++,
                  x: s.x + (Math.random() - 0.5) * 16,
                  y: s.y + (Math.random() - 0.5) * 16,
                  r: 12.5,
                  color: '#facc15',
                  value: 12,
                  isLoot: true,
                  phase: Math.random() * Math.PI * 2,
                })
                emitWorldParticles(s.x, s.y, '#fb923c', 2, 'coin')
              }
              // Supersonic ramming knockback if any snake tries to block the Meteor head-on!
              const bossHeadR = getSnakeWidthRadius(s.mass)
              for (const other of allSimSnakes) {
                if (!other.alive || other.id === s.id || other.isClone || other.isGoldenPinata) continue
                if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') continue
                if ((other.pinataBumpCooldownTicks || 0) > 0) continue
                const d = Math.hypot(other.x - s.x, other.y - s.y)
                if (d < bossHeadR + getSnakeWidthRadius(other.mass) + 22) {
                  const awayAng = Math.atan2(other.y - s.y, other.x - s.x)
                  other.x += Math.cos(awayAng) * 75
                  other.y += Math.sin(awayAng) * 75
                  other.angle = awayAng
                  other.targetAngle = awayAng
                  other.wallBounceTicks = 10
                  other.shockedTicks = Math.max(other.shockedTicks || 0, 50)
                  other.pinataBumpCooldownTicks = 24
                  const mLoss = Math.min(14, Math.max(0, other.mass - 102))
                  other.mass -= mLoss
                  s.mass = Math.min(2600, s.mass + mLoss * 0.6)
                  pushSnakePathPoint(other.path, other.x, other.y, other.mass)
                  emitShockwave(other.x, other.y, 140, '#fb923c', 3.5)
                  if (other.isLocal) {
                    w.turboEnergy = Math.max(0, w.turboEnergy - 25)
                    emitFloatingText(other.x, other.y, '🚀 ATROPELADO!', '#fb923c', 1.05)
                  }
                }
              }
            } else if (
              s.bossSkill === 'pinata_mines' &&
              s.bossSkillPhase === 'active' &&
              s.bossSkillTicks % 24 === 0 &&
              s.path.length > 16 &&
              w.trailBombs.length < 32
            ) {
              const layout = snakeLayouts.get(s.id)
              const tailPt =
                layout && layout.segs.length > 4
                  ? layout.segs[layout.segs.length - 1]
                  : s.path[Math.min(s.path.length - 1, Math.max(20, Math.floor(s.path.length * 0.7)))]
              w.trailBombs.push({
                id: w.nextId++,
                ownerId: s.id,
                x: tailPt.x,
                y: tailPt.y,
                r: 23,
                ttlTicks: 400,
                color: '#facc15',
                phase: Math.random() * Math.PI * 2,
                isBossBomb: true,
              })
              emitWorldParticles(tailPt.x, tailPt.y, '#fb7185', 6, 'star')
            }

            // Phase transition inside current skill
            if ((s.bossSkillTicks || 0) === 0) {
              const rawCd =
                (s.bossPhase === 3 ? 58 : s.bossPhase === 2 ? 82 : 108) * bossTierInfo.cooldownMult +
                (room.mode === 'duelo_1v1' ? 45 : 0)
              const baseCd = Math.max(42, Math.round(rawCd))

              if (s.bossSkillPhase === 'telegraph') {
                if (s.bossSkill === 'siphon') {
                  s.bossSkillPhase = 'active'
                  s.bossSkillTicks = 165
                  s.bossSkillTotalTicks = 165
                  s.bossSiphonCycleMass = 0
                  emitFloatingText(s.x, s.y, '🧲 SUGANDO PONTOS!', '#c084fc', 1.15)
                } else if (s.bossSkill === 'seismic_pulse') {
                  const pulseRes = applyBossSeismicPulse({
                    boss: s,
                    targets: allSimSnakes,
                    stormRadius: w.stormRadius,
                    radiusMultiplier: bossTierInfo.radiusMult,
                  })
                  // Drain Turbo energy and spawn spilled orbs from pushed snakes!
                  for (const pushed of pulseRes.pushedSnakes) {
                    if (pushed.isLocal) {
                      w.turboEnergy = Math.max(0, w.turboEnergy - 30)
                      emitFloatingText(pushed.x, pushed.y, '⚡ REPELIDO! -TURBO', '#38bdf8', 1.05)
                    } else if (pushed.isBot) {
                      const pAi = w.botAiStates.get(pushed.id)
                      if (pAi) pAi.turboEnergy = Math.max(0, pAi.turboEnergy - 30)
                    }
                    for (let so = 0; so < 2 && w.orbs.length < 1565; so++) {
                      w.orbs.push({
                        id: w.nextId++,
                        x: pushed.x + (Math.random() - 0.5) * 40,
                        y: pushed.y + (Math.random() - 0.5) * 40,
                        r: 11.5,
                        color: '#38bdf8',
                        value: 8,
                        isLoot: true,
                        phase: so,
                      })
                    }
                  }
                  const pulseR = SNAKE_BOSS_SKILL_RADII.seismicPulse * bossTierInfo.radiusMult
                  emitShockwave(s.x, s.y, pulseR, '#38bdf8', 5.8)
                  emitShockwave(s.x, s.y, pulseR * 0.72, '#facc15', 4.2)
                  emitWorldParticles(s.x, s.y, '#38bdf8', 20, 'bolt')
                  emitWorldParticles(s.x, s.y, '#facc15', 16, 'star')
                  for (let ci = 0; ci < 4 && w.orbs.length < 1560; ci++) {
                    const ang = (ci / 4) * Math.PI * 2 + Math.random() * 0.5
                    w.orbs.push({
                      id: w.nextId++,
                      x: s.x + Math.cos(ang) * (pulseR * 0.75),
                      y: s.y + Math.sin(ang) * (pulseR * 0.75),
                      r: 12,
                      color: '#facc15',
                      value: 12,
                      isLoot: true,
                      phase: ci,
                    })
                  }
                  if (Math.hypot(s.x - w.localSnake.x, s.y - w.localSnake.y) < 680) {
                    snakeSfx.bossSeismicBoom()
                    w.camShakeTicks = Math.max(w.camShakeTicks, 12)
                    w.camShakeIntensity = Math.max(w.camShakeIntensity, 9)
                  }
                  emitFloatingText(
                    s.x,
                    s.y,
                    pulseRes.pushedSnakes.length > 0 ? '⚡ ONDA REPULSORA!' : '⚡ ONDA SÍSMICA!',
                    '#38bdf8',
                    1.15
                  )
                  s.bossSkillPhase = 'recover'
                  s.bossSkillTicks = 28
                  s.bossSkillTotalTicks = 28
                } else if (s.bossSkill === 'meteor_dash') {
                  s.bossSkillPhase = 'active'
                  s.bossSkillTicks = 74
                  s.bossSkillTotalTicks = 74
                  emitShockwave(s.x, s.y, 210, '#fb923c', 4.5)
                  if (Math.hypot(s.x - w.localSnake.x, s.y - w.localSnake.y) < 950) {
                    snakeSfx.bossMeteorDash()
                  }
                  emitFloatingText(s.x, s.y, '🚀 METEORO!', '#fb923c', 1.12)
                } else if (s.bossSkill === 'prism_shell') {
                  s.bossSkillPhase = 'active'
                  s.bossSkillTicks = 195
                  s.bossSkillTotalTicks = 195
                  const nextMaxPlates = Math.max(2, s.bossMaxArmorPlates || 0)
                  s.bossMaxArmorPlates = nextMaxPlates
                  s.bossArmorPlates = Math.min(nextMaxPlates, (s.bossArmorPlates || 0) + 2)
                  emitShockwave(s.x, s.y, 210, '#2dd4bf', 4.5)
                  emitWorldParticles(s.x, s.y, '#5eead4', 14, 'crystal')
                  emitFloatingText(s.x, s.y, '🛡️ BLINDAGEM +2 PLACAS!', '#5eead4', 1.15)
                } else if (s.bossSkill === 'pinata_mines') {
                  // Throw an explosive 360° ring of 6 Piñata Mines AROUND the Boss immediately!
                  const ringMines = s.bossPhase === 3 ? 7 : 6
                  const ringDist = 155 + (s.bossArmorTier || 0) * 18
                  for (let mi = 0; mi < ringMines && w.trailBombs.length < 34; mi++) {
                    const ang = (mi / ringMines) * Math.PI * 2 + (w.frame % 10) * 0.1
                    const mx = s.x + Math.cos(ang) * ringDist
                    const my = s.y + Math.sin(ang) * ringDist
                    if (Math.hypot(mx, my) < w.stormRadius - 60) {
                      w.trailBombs.push({
                        id: w.nextId++,
                        ownerId: s.id,
                        x: mx,
                        y: my,
                        r: 24,
                        ttlTicks: 420,
                        color: '#facc15',
                        phase: mi * 0.6,
                        isBossBomb: true,
                      })
                      emitWorldParticles(mx, my, '#fb7185', 5, 'star')
                    }
                  }
                  s.bossSkillPhase = 'active'
                  s.bossSkillTicks = 48
                  s.bossSkillTotalTicks = 48
                  emitShockwave(s.x, s.y, 230, '#fb7185', 4.2)
                  emitFloatingText(s.x, s.y, '💣 ANEL DE MINAS!', '#fb7185', 1.12)
                } else if (s.bossSkill === 'thunder_vortex') {
                  // Spawn 3-5 targeted ground lightning zones on/near nearby snakes!
                  const nearbyTargets = allSimSnakes
                    .filter(
                      other =>
                        other.alive &&
                        other.id !== s.id &&
                        !other.isClone &&
                        !other.isGoldenPinata &&
                        Math.hypot(other.x - s.x, other.y - s.y) < 620
                    )
                    .slice(0, 4)
                  const maxZones = Math.min(5, Math.max(3, nearbyTargets.length + 1))
                  for (let zi = 0; zi < maxZones && w.thunderZones.length < 10; zi++) {
                    const tSnake = nearbyTargets[zi]
                    let zx: number
                    let zy: number
                    if (tSnake) {
                      // Lead slightly ahead of moving snake so it's fair to dodge!
                      zx = tSnake.x + Math.cos(tSnake.angle) * 58
                      zy = tSnake.y + Math.sin(tSnake.angle) * 58
                    } else {
                      const ang = (zi / maxZones) * Math.PI * 2 + Math.random() * 0.5
                      const dist = 160 + Math.random() * 140
                      zx = s.x + Math.cos(ang) * dist
                      zy = s.y + Math.sin(ang) * dist
                    }
                    w.thunderZones.push({
                      id: w.nextId++,
                      bossId: s.id,
                      x: zx,
                      y: zy,
                      r: SNAKE_BOSS_SKILL_RADII.thunderStrike * bossTierInfo.radiusMult,
                      ttlTicks: 42,
                      maxTtlTicks: 42,
                    })
                  }
                  s.bossSkillPhase = 'active'
                  s.bossSkillTicks = 44
                  s.bossSkillTotalTicks = 44
                  emitFloatingText(s.x, s.y, '🌩️ RAIOS CHEGANDO!', '#fde047', 1.12)
                }
              } else if (s.bossSkillPhase === 'active') {
                if (s.bossSkill === 'meteor_dash') {
                  s.bossSkillPhase = 'recover'
                  s.bossSkillTicks = 38
                  s.bossSkillTotalTicks = 38
                  emitFloatingText(s.x, s.y, '😮‍💨 OFEGANTE! TROMBE!', '#34d399', 1.05)
                } else {
                  if (s.bossSkill === 'siphon') {
                    const cycleGain = Math.round(s.bossSiphonCycleMass || 0)
                    if (cycleGain >= 20) {
                      // Siphon reward for Boss: regenerates 1 Armor Plate (and +1 HP if drained >= 45!)
                      const capPlates = Math.max(1, s.bossMaxArmorPlates || 1)
                      s.bossMaxArmorPlates = capPlates
                      s.bossArmorPlates = Math.min(capPlates, (s.bossArmorPlates || 0) + 1)
                      let healTag = '+1🛡️'
                      if (cycleGain >= 45 && (s.pinataHp || 1) < (s.pinataMaxHp || GOLDEN_PINATA_MAX_HP)) {
                        s.pinataHp = Math.min(s.pinataMaxHp || GOLDEN_PINATA_MAX_HP, (s.pinataHp || 1) + 1)
                        healTag = '+1 HP & +1🛡️'
                      }
                      emitShockwave(s.x, s.y, 210, '#facc15', 4)
                      emitFloatingText(
                        s.x,
                        s.y,
                        `🪙 SIFÃO COMPLETO! ${healTag}`,
                        '#facc15',
                        1.1
                      )
                    }
                    s.bossSiphonCycleMass = 0
                  }
                  s.bossSkill = null
                  s.bossSkillPhase = null
                  s.bossSkillCooldownTicks = baseCd
                }
              } else {
                s.bossSkill = null
                s.bossSkillPhase = null
                s.bossSkillCooldownTicks = baseCd
              }
            }
          } else if ((s.bossSkillCooldownTicks || 0) > 0) {
            s.bossSkillCooldownTicks = (s.bossSkillCooldownTicks || 0) - 1
          } else if (s.spawnShieldTicks === 0) {
            // Pick next contextual Boss skill fast based on nearby chasers around WHOLE body & phase
            let closeCount = 0
            let midCount = 0
            let nearestChaser: SnakeEntity | null = null
            let nearestDist = Infinity
            const siphonRange = SNAKE_BOSS_SKILL_RADII.siphon * bossTierInfo.radiusMult
            const bossBodySegs = snakeLayouts.get(s.id)?.segs
            const bodySampleStep =
              bossBodySegs && bossBodySegs.length > 36 ? 3 : bossBodySegs && bossBodySegs.length > 18 ? 2 : 1
            for (let si = 0; si < allSimSnakes.length; si++) {
              const other = allSimSnakes[si]
              if (!other.alive || other.id === s.id || other.isClone || other.isGoldenPinata) continue
              const dHead = Math.hypot(other.x - s.x, other.y - s.y)
              let dBody = dHead
              if (bossBodySegs && bossBodySegs.length > 0) {
                for (let bsi = 0; bsi < bossBodySegs.length; bsi += bodySampleStep) {
                  const db = Math.hypot(other.x - bossBodySegs[bsi].x, other.y - bossBodySegs[bsi].y)
                  if (db < dBody) dBody = db
                }
              }
              if (dHead < 380) closeCount += 1
              if (dBody < siphonRange) midCount += 1
              if (dHead < nearestDist) {
                nearestDist = dHead
                nearestChaser = other
              }
            }

            if (closeCount === 0 && midCount === 0) {
              s.bossSkillCooldownTicks = 18
            } else {
              const roll = Math.random()
              const lowHp = (s.pinataHp ?? GOLDEN_PINATA_MAX_HP) <= Math.ceil((s.pinataMaxHp ?? GOLDEN_PINATA_MAX_HP) * 0.75)
              let chosen: SnakeBossSkillId
              if (closeCount >= 2 && roll < 0.42) {
                chosen = 'seismic_pulse'
              } else if (lowHp && (s.bossArmorPlates || 0) === 0 && roll < 0.34) {
                chosen = 'prism_shell'
              } else if (midCount >= 1 && roll < 0.46) {
                chosen = 'siphon'
              } else if (roll < 0.66) {
                chosen = 'pinata_mines'
              } else if (roll < 0.84) {
                chosen = 'thunder_vortex'
              } else {
                chosen = 'meteor_dash'
              }

              if (chosen === 'meteor_dash') {
                const awayFromChaser = nearestChaser
                  ? Math.atan2(s.y - nearestChaser.y, s.x - nearestChaser.x)
                  : s.angle
                const distC = Math.hypot(s.x, s.y)
                const dashAng =
                  distC > w.stormRadius * 0.62
                    ? Math.atan2(-s.y, -s.x) + (Math.random() - 0.5) * 0.7
                    : awayFromChaser + (Math.random() - 0.5) * 0.5
                s.bossDashAngle = normalizeSnakeAngle(dashAng)
              }

              const telegraphTicks =
                chosen === 'siphon'
                  ? 28
                  : chosen === 'seismic_pulse'
                    ? 30
                    : chosen === 'thunder_vortex'
                      ? 28
                      : chosen === 'meteor_dash'
                        ? 28
                        : chosen === 'prism_shell'
                          ? 22
                          : 24
              s.bossSkill = chosen
              s.bossSkillPhase = 'telegraph'
              s.bossSkillTicks = telegraphTicks
              s.bossSkillTotalTicks = telegraphTicks
              if (Math.hypot(s.x - w.localSnake.x, s.y - w.localSnake.y) < 1200) {
                snakeSfx.bossTelegraph(chosen)
              }
            }
          }
        }

        // Bot AI Steering (paused briefly during wall rebound)
        if (s.isBot && (s.wallBounceTicks || 0) === 0) {
          if (s.isClone && s.cloneOwnerId === w.localSnake.id) {
            s.targetAngle = w.localSnake.angle + Math.sin(w.frame * 0.05) * 0.35
            s.boost = w.localSnake.boost
          } else {
            let aiState = w.botAiStates.get(s.id)
            if (!aiState) {
              aiState = createBotAiState(s.angle, s.blinkSeed)
              w.botAiStates.set(s.id, aiState)
            }
            const aiRes = stepBotAi({
              bot: s,
              state: aiState,
              frame: w.frame,
              difficulty: s.isGoldenPinata ? 'hard' : botDifficulty,
              worldRadius: arenaWorldRadius,
              stormRadius: w.stormRadius,
              allSnakes: allAiVisibleSnakes,
              snakeLayouts,
              orbGrid: w.orbGrid,
              nearbyOrbsBuf,
              bonusGems: w.bonusGems,
              powerCapsules: w.powerCapsules,
              mysteryBoxes: w.mysteryBoxes,
              boostPads: w.boostPads,
              mines: w.mines,
              megaCores: w.megaCores,
              frenzyZone: w.frenzyZone,
              bumperPillars: w.bumperPillars,
              acidClouds: w.acidClouds,
              armoredVaults: w.armoredVaults,
              trailBombs: w.trailBombs,
              prismSegments: w.prismSegments,
              heartLoots: w.heartLoots,
              thunderZones: w.thunderZones,
              arenaEvents: w.arenaEvents,
              friendlyFireOff: modeMeta.friendlyFireOff,
              isTurmaMode: room.mode === 'batalha_turmas',
              normalizeTurma: normalizeSnakeTurma,
              baseSpeed: movementPhysics.baseSpeed,
              turboSpeed: movementPhysics.turboSpeed,
              turnRate: movementPhysics.turnRate,
              turboDrainMultiplier: movementPhysics.turboDrainMultiplier,
            })
            s.targetAngle = aiRes.targetAngle
            s.boost = aiRes.isBoosting
          }
        }

        // Smooth angle turn
        let diff = s.targetAngle - s.angle
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        const isRegularBot = s.isBot && !s.isClone && !s.isGoldenPinata
        const baseTurnRate =
          s.activePower === 'chrono_field' || w.weatherId === 'zero_gravity'
            ? movementPhysics.turnRate * 1.18
            : movementPhysics.turnRate
        const effectiveTurnRate = isRegularBot
          ? baseTurnRate * botProfile.turnRateMult
          : s.isGoldenPinata
            ? s.bossSkill === 'meteor_dash' && s.bossSkillPhase === 'active'
              ? baseTurnRate * 0.25
              : baseTurnRate * 1.18
            : baseTurnRate
        if (!(s.isGoldenPinata && (s.bossStunTicks || 0) > 0)) {
          s.angle += Math.max(-effectiveTurnRate, Math.min(effectiveTurnRate, diff))
        }

        let speed =
          (s.dashTicks || 0) > 0
            ? movementPhysics.padBoostSpeed * 1.24
            : s.padBoostTicks > 0
              ? movementPhysics.padBoostSpeed
              : s.boost || s.activePower === 'turbo' || s.activePower === 'lightning_dash'
                ? movementPhysics.turboSpeed
                : movementPhysics.baseSpeed
        if (isRegularBot) speed *= botProfile.speedMult
        if (s.frozenTicks > 0) speed *= Math.max(0.15, 1 - snakePowerEffects.freezeSlowPct / 100)
        if ((s.chronoSlowTicks || 0) > 0) speed *= Math.max(0.15, 1 - snakePowerEffects.chronoSlowPct / 100)
        if ((s.shockedTicks || 0) > 0) speed *= 0.6
        if (s.activePower === 'dominance') speed *= 1 + snakePowerEffects.dominanceSpeedBonusPct / 100
        if (s.activePower === 'stealth_cloak') speed *= 1 + snakePowerEffects.stealthSpeedBonusPct / 100
        if (s.activePower === 'ghost' && snakePowerEffects.ghostSpeedBonusPct > 0) {
          speed *= 1 + snakePowerEffects.ghostSpeedBonusPct / 100
        }
        if (s.activePower === 'turbo' && snakePowerEffects.turboSpeedBonusPct > 0) {
          speed *= 1 + snakePowerEffects.turboSpeedBonusPct / 100
        }
        if (s.activePower === 'chrono_field') speed *= 1.1
        if (s.isGoldenPinata) {
          if ((s.bossStunTicks || 0) > 0) {
            speed = 0
          } else {
            speed *= 1.18
            if (s.bossSkill === 'prism_shell' && s.bossSkillPhase === 'active') speed *= 1.12
            if (s.bossSkill === 'meteor_dash') {
              if (s.bossSkillPhase === 'telegraph') speed *= 0.45
              else if (s.bossSkillPhase === 'active') speed *= 1.62
              else if (s.bossSkillPhase === 'recover') speed *= 0.68
            } else if (s.bossSkill === 'siphon' && s.bossSkillPhase === 'active') {
              speed *= 0.88
            }
          }
        }
        if (w.weatherId === 'zero_gravity') speed *= 1.18

        s.x += Math.cos(s.angle) * speed
        s.y += Math.sin(s.angle) * speed

        // Elastic Wall Collision: snake bumps and rebounds cleanly at the exact contact spot without dying!
        const headR = getSnakeWidthRadius(s.mass)
        const wallRes = resolveArenaWallBounce({
          x: s.x,
          y: s.y,
          angle: s.angle,
          boundaryRadius: w.stormRadius,
          headRadius: headR,
        })
        if (wallRes.bounced) {
          s.x = wallRes.x
          s.y = wallRes.y
          s.angle = wallRes.angle
          s.targetAngle = wallRes.angle
          if (s.isGoldenPinata && s.bossSkill === 'meteor_dash') {
            s.bossDashAngle = wallRes.angle
          }
          s.wallBounceTicks = 14
          s.gulpWave = Math.max(s.gulpWave, 0.55)
          emitWorldParticles(wallRes.impactX, wallRes.impactY, '#38bdf8', 12)
          if (s.isLocal && w.wallBumpSfxCooldown === 0) {
            w.wallBumpSfxCooldown = 18
            snakeSfx.wallBump()
            w.camX += (s.x - wallRes.impactX) * 0.08
            w.camY += (s.y - wallRes.impactY) * 0.08
          }
        }

        if ((s.portalCooldownTicks || 0) > 0) s.portalCooldownTicks = (s.portalCooldownTicks || 0) - 1
        if (!s.isGoldenPinata && !s.isClone && (s.portalCooldownTicks || 0) === 0 && w.wormholes.length >= 2) {
          for (const wh of w.wormholes) {
            if (Math.hypot(s.x - wh.x, s.y - wh.y) < wh.r + headR * 0.55) {
              const dest = w.wormholes.find(d => d.pairId === wh.pairId && d.id !== wh.id)
              if (dest) {
                const entryX = s.x
                const entryY = s.y
                emitWorldParticles(entryX, entryY, wh.color, 14, 'ring')
                emitShockwave(entryX, entryY, 130, wh.color, 3)
                const safeExitDist = dest.r + headR + 22
                s.x = dest.x + Math.cos(s.angle) * safeExitDist
                s.y = dest.y + Math.sin(s.angle) * safeExitDist
                s.portalCooldownTicks = 150
                s.lastPortalExitFrame = w.frame
                s.spawnShieldTicks = Math.max(s.spawnShieldTicks, 55)
                emitWorldParticles(s.x, s.y, dest.color, 18, 'star')
                emitShockwave(s.x, s.y, 170, dest.color, 3.8)
                if (s.isLocal) {
                  snakeSfx.wormhole()
                  w.portalManeuverTicks = 330
                  const hadCloseThreat = allAiVisibleSnakes.some(
                    other =>
                      other.alive &&
                      other.id !== s.id &&
                      !other.isClone &&
                      !isFriendlySnakePair(s, other, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma) &&
                      Math.hypot(other.x - entryX, other.y - entryY) < 280
                  )
                  if (hadCloseThreat) {
                    w.portalManeuverTicks = 0
                    triggerComboMaster('portal_master')
                  }
                }
              }
              break
            }
          }
        }

        pushSnakePathPoint(s.path, s.x, s.y, s.mass)

        // Trail sparks when boosting
        if ((s.boost || s.padBoostTicks > 0) && w.frame % 2 === 0 && s.path.length > 8) {
          const tail = s.path[Math.min(s.path.length - 1, 18)]
          const spec = getTrailParticleSpec(s.cosmetics.trailId, w.frame)
          emitWorldParticles(tail.x, tail.y, spec.color, 1, spec.shape)
        }

        // Frenzy multiplier & mode growth boost (Chuva de Bônus = 1.65× growth + 3× gems/boxes)
        const inFrenzyZone =
          Math.hypot(s.x - w.frenzyZone.x, s.y - w.frenzyZone.y) < w.frenzyZone.r
        const last30Bonus = room.mode === 'contra_tempo' && timeLeftSec <= 30 ? 2 : 1
        const frenzyMult = Math.max(inFrenzyZone ? w.frenzyZone.multiplier : 1, last30Bonus)
        const modeGrowthMult = isChuvaBonus ? 1.65 : 1
        const gemFeverMassMult = w.weatherId === 'gem_fever' ? 2 : 1

        const attractR = getSnakeAttractRadius(s.activePower, headR, {
          blackHoleRadius: snakePowerEffects.blackHoleRadius,
          hurricaneRadius: snakePowerEffects.hurricaneRadius,
          magnetRadius: snakePowerEffects.magnetRadius,
        })
        const orbQueryR =
          s.activePower === 'midas_touch'
            ? Math.max(attractR + 20, SNAKE_POWER_RADII.midasTouch + 20)
            : attractR + 20

        // Orbs pickup
        const nearOrbs = w.orbGrid.queryRadius(s.x, s.y, orbQueryR, nearbyOrbsBuf)
        const isMidas = s.activePower === 'midas_touch'
        for (let oi = 0; oi < nearOrbs.length; oi++) {
          const orb = nearOrbs[oi]
          if (orb.sourceIgnoreTicks && orb.sourceIgnoreTicks > 0 && orb.sourceSnakeId === s.id) {
            continue
          }
          if (
            isMidas &&
            !orb.isLoot &&
            orb.color !== '#facc15' &&
            Math.hypot(orb.x - s.x, orb.y - s.y) < SNAKE_POWER_RADII.midasTouch
          ) {
            orb.color = '#facc15'
            if (s.isLocal && w.frame % 2 === 0) {
              emitWorldParticles(orb.x, orb.y, '#fef08a', 2, 'star')
            }
          }
          const dist = Math.hypot(orb.x - s.x, orb.y - s.y)
          if (dist < headR + orb.r + 12) {
            const midasMult = isMidas ? 1.55 : 1
            const midasScoreFactor = isMidas ? snakePowerEffects.midasScoreMultPct / 100 : 1.6
            const gain = computeCalibratedMassGain(s.mass, orb.value * modeGrowthMult * midasMult, frenzyMult)
            s.mass += gain
            s.score += Math.round(orb.value * frenzyMult * modeGrowthMult * midasScoreFactor)
            s.maxMass = Math.max(s.maxMass, s.mass)
            s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
            s.gulpWave = Math.min(1, s.gulpWave + 0.45)
            if (s.isLocal) {
              if (isMidas && w.frame % 2 === 0) {
                emitWorldParticles(orb.x, orb.y, '#facc15', 2, 'coin')
              }
              if (w.turboCooldownTicks === 0) {
                w.turboEnergy = Math.min(100, w.turboEnergy + TURBO_ORB_RECHARGE * (isMidas ? 1.4 : 1))
              }
              if (w.frame % 3 === 0) snakeSfx.eatOrb(orb.isLoot)
            } else if (s.isBot && !s.isClone) {
              const botAi = w.botAiStates.get(s.id)
              if (botAi && botAi.turboCooldownTicks === 0) {
                botAi.turboEnergy = Math.min(
                  100,
                  botAi.turboEnergy + TURBO_ORB_RECHARGE * botProfile.turboRechargeMult
                )
              }
            }
            if (orb.isLoot) {
              const idx = w.orbs.indexOf(orb)
              if (idx >= 0) w.orbs.splice(idx, 1)
            } else {
              const p = randomArenaPoint(Math.max(300, w.stormRadius - 160))
              orb.x = p.x
              orb.y = p.y
            }
          } else if (
            dist < attractR &&
            (s.activePower === 'magnet' ||
              s.activePower === 'black_hole' ||
              s.activePower === 'dominance')
          ) {
            const pullRate = s.activePower === 'black_hole' ? 0.24 : 0.17
            const dx = s.x - orb.x
            const dy = s.y - orb.y
            orb.x += dx * pullRate
            orb.y += dy * pullRate
            if (s.activePower === 'magnet' && dist > headR + 28) {
              orb.x += (-dy / dist) * 2.2
              orb.y += (dx / dist) * 2.2
            } else if (s.activePower === 'black_hole' && dist > headR + 34) {
              const swirl = Math.min(8.5, dist * 0.025)
              orb.x += (-dy / dist) * swirl
              orb.y += (dx / dist) * swirl
            }
          }
        }

        // Holographic clones act as visual decoys without stealing arena objectives or hazards
        if (s.isClone) continue

        // Bonus Gems pickup (worth 2x mass during Gem Fever weather!)
        for (let gi = w.bonusGems.length - 1; gi >= 0; gi--) {
          const gem = w.bonusGems[gi]
          const dist = Math.hypot(gem.x - s.x, gem.y - s.y)
          if (dist < headR + gem.r + 10) {
            s.mass += computeCalibratedMassGain(s.mass, gem.massValue * modeGrowthMult * gemFeverMassMult, frenzyMult)
            s.score += Math.round(gem.scoreValue * frenzyMult * modeGrowthMult * gemFeverMassMult)
            s.maxMass = Math.max(s.maxMass, s.mass)
            s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
            s.gulpWave = 1
            if (s.isLocal) {
              w.gemsEaten += 1
              if (w.turboCooldownTicks === 0) {
                w.turboEnergy = Math.min(100, w.turboEnergy + TURBO_GEM_RECHARGE)
              }
              snakeSfx.eatGem()
              if (w.portalManeuverTicks > 0) {
                w.portalManeuverTicks = 0
                triggerComboMaster('portal_master')
              }
            } else if (s.isBot) {
              const botAi = w.botAiStates.get(s.id)
              if (botAi && botAi.turboCooldownTicks === 0) {
                botAi.turboEnergy = Math.min(
                  100,
                  botAi.turboEnergy + TURBO_GEM_RECHARGE * botProfile.turboRechargeMult
                )
              }
            }
            emitWorldParticles(gem.x, gem.y, '#facc15', 14)
            const pt = randomArenaPoint(Math.max(320, w.stormRadius - 260))
            const tpl = GEM_TEMPLATES[Math.floor(Math.random() * GEM_TEMPLATES.length)]
            w.bonusGems[gi] = {
              ...gem,
              x: pt.x,
              y: pt.y,
              icon: tpl.icon,
              label: tpl.label,
              massValue: tpl.mass,
              scoreValue: tpl.score,
              multiBonus: tpl.multi,
            }
          } else if (
            dist < attractR &&
            (s.activePower === 'magnet' ||
              s.activePower === 'black_hole' ||
              s.activePower === 'dominance')
          ) {
            const pullRate = s.activePower === 'black_hole' ? 0.2 : 0.13
            gem.x += (s.x - gem.x) * pullRate
            gem.y += (s.y - gem.y) * pullRate
          }
        }

        // Heart Loots pickup (concentrated giant core!)
        for (let hi = w.heartLoots.length - 1; hi >= 0; hi--) {
          const hl = w.heartLoots[hi]
          const dist = Math.hypot(hl.x - s.x, hl.y - s.y)
          if (dist < headR + hl.r + 10) {
            const hGain = Math.round(computeCalibratedMassGain(s.mass, hl.massValue * modeGrowthMult, frenzyMult))
            s.mass += hGain
            s.score += Math.round(hl.scoreValue * frenzyMult)
            s.maxMass = Math.max(s.maxMass, s.mass)
            s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
            s.gulpWave = 1
            if (s.isLocal) {
              snakeSfx.heartEat()
              if (w.turboCooldownTicks === 0) {
                w.turboEnergy = Math.min(100, w.turboEnergy + elEff.heartTurboPct)
              }
              pushToast({
                headline: `❤️‍🔥 Núcleo da Cobra! +${hGain} massa`,
                detail: `+${Math.round(hl.scoreValue * frenzyMult)} pts e +${elEff.heartTurboPct}% de Turbo!`,
                icon: '❤️‍🔥',
                color: '#fb7185',
              })
            }
            emitWorldParticles(hl.x, hl.y, hl.color, 20, 'heart')
            w.heartLoots.splice(hi, 1)
          } else if (
            dist < attractR &&
            (s.activePower === 'magnet' ||
              s.activePower === 'black_hole' ||
              s.activePower === 'dominance')
          ) {
            const pullRate = s.activePower === 'black_hole' ? 0.22 : 0.15
            hl.x += (s.x - hl.x) * pullRate
            hl.y += (s.y - hl.y) * pullRate
          }
        }

        // Mega Cores pickup
        for (const mc of w.megaCores) {
          if (Math.hypot(mc.x - s.x, mc.y - s.y) < headR + mc.r) {
            const megaGain = Math.round(
              computeCalibratedMassGain(s.mass, elEff.megaCoreMass * modeGrowthMult, frenzyMult)
            )
            s.mass += megaGain
            s.score += Math.round(elEff.megaCoreScore * frenzyMult * modeGrowthMult)
            s.maxMass = Math.max(s.maxMass, s.mass)
            s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
            s.gulpWave = 1
            if (s.isLocal) {
              w.megaCoresEaten += 1
              w.turboEnergy = 100
              w.turboCooldownTicks = 0
              snakeSfx.eatMegaCore()
              pushToast({
                headline: '👾 MEGA NÚCLEO DEVORADO!',
                detail: `+${megaGain} de massa, largura ampliada e Turbo 100% recarregado!`,
                icon: '👾',
                color: '#34d399',
              })
            } else if (s.isBot) {
              const botAi = w.botAiStates.get(s.id)
              if (botAi) {
                botAi.turboEnergy = 100
                botAi.turboCooldownTicks = 0
              }
            }
            emitWorldParticles(mc.x, mc.y, '#34d399', 24)
            const pt = randomArenaPoint(Math.max(400, w.stormRadius - 350))
            mc.x = pt.x
            mc.y = pt.y
          }
        }

        // Power Capsules pickup (40px!) — Auto-activate on pickup; NEVER overwrite or pick up while a power is active!
        for (let ci = 0; ci < w.powerCapsules.length; ci++) {
          const cap = w.powerCapsules[ci]
          const hasActivePower = Boolean(s.activePower && s.powerTicks > 0)
          if (hasActivePower) continue
          if (Math.hypot(cap.x - s.x, cap.y - s.y) < headR + cap.r + 6) {
            const picked = cap.powerId
            emitWorldParticles(cap.x, cap.y, SNAKE_POWERS[picked].color, 16)
            const pt = randomArenaPoint(Math.max(360, w.stormRadius - 280))
            w.powerCapsules[ci] = {
              ...cap,
              powerId: pickRandomPower(powerPool),
              x: pt.x,
              y: pt.y,
            }
            if (s.isLocal) {
              activatePowerNow(picked)
            } else {
              applyBotPowerPickup(s, picked)
            }
          }
        }

        // Mystery Box pickup — grants mass/score and auto-activates bonus power ONLY if powersEnabledInRoom and no power is currently active!
        for (let mi = 0; mi < w.mysteryBoxes.length; mi++) {
          const mb = w.mysteryBoxes[mi]
          if (Math.hypot(mb.x - s.x, mb.y - s.y) < headR + mb.r + 8) {
            const bonusP = pickRandomPower(powerPool)
            const boxMassGain = Math.round(
              computeCalibratedMassGain(s.mass, elEff.mysteryBoxMass, frenzyMult)
            )
            s.mass += boxMassGain
            s.score += elEff.mysteryBoxScore
            s.maxMass = Math.max(s.maxMass, s.mass)
            s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
            if (s.isLocal) {
              w.mysteryBoxesOpened += 1
              if (powersEnabledInRoom && (!s.activePower || s.powerTicks <= 0)) {
                activatePowerNow(bonusP)
              } else {
                snakeSfx.eatGem()
                if (w.turboCooldownTicks === 0) {
                  w.turboEnergy = Math.min(100, w.turboEnergy + 30)
                }
                pushToast({
                  headline: `🎁 Caixa Bônus! +${boxMassGain} massa & +${elEff.mysteryBoxScore} pts`,
                  detail: powersEnabledInRoom
                    ? 'Seu poder atual segue ativo até finalizar.'
                    : 'Energia de Turbo recarregada em +30%!',
                  icon: '🎁',
                  color: '#e879f9',
                })
              }
            } else if (powersEnabledInRoom && (!s.activePower || s.powerTicks <= 0)) {
              applyBotPowerPickup(s, bonusP)
            }
            emitWorldParticles(mb.x, mb.y, '#e879f9', 20)
            const pt = randomArenaPoint(Math.max(360, w.stormRadius - 320))
            w.mysteryBoxes[mi] = { ...mb, x: pt.x, y: pt.y }
          }
        }

        // Boost Pads
        for (const bp of w.boostPads) {
          if (Math.hypot(bp.x - s.x, bp.y - s.y) < headR + bp.r - 12 && s.padBoostTicks < 24) {
            s.padBoostTicks = 48
            if (s.isLocal) snakeSfx.boostPad()
          }
        }

        // Electric Mines (neutralized during Gem Fever weather!)
        if (w.weatherId !== 'gem_fever') {
          for (let mIdx = 0; mIdx < w.mines.length; mIdx++) {
            const mine = w.mines[mIdx]
            if (Math.hypot(mine.x - s.x, mine.y - s.y) < headR + mine.r - 10) {
              const pt = randomArenaPoint(Math.max(400, w.stormRadius - 420))
              w.mines[mIdx] = { ...mine, x: pt.x, y: pt.y }
              if (s.spawnShieldTicks > 0 || s.shieldCharges > 0 || s.activePower === 'dominance' || s.activePower === 'ghost') {
                const mineBonusMass =
                  s.activePower === 'shield' || s.shieldCharges > 0
                    ? snakePowerEffects.shieldMineBonusMass
                    : 50
                s.mass += mineBonusMass
                s.score += Math.round(mineBonusMass * 1.6)
                s.maxMass = Math.max(s.maxMass, s.mass)
                s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
                if (s.isLocal) snakeSfx.eatGem()
                emitWorldParticles(mine.x, mine.y, '#22d3ee', 16)
              } else {
                const mineLoss = s.isLocal ? 28 : 45
                s.mass = Math.max(95, s.mass - mineLoss)
                s.frozenTicks = Math.max(s.frozenTicks, s.isLocal ? 35 : 55)
                if (s.isLocal) {
                  snakeSfx.mineHit()
                  pushToast({
                    headline: '⚡ Mina Elétrica atingida!',
                    detail: `-${mineLoss} de massa e desaceleração breve.`,
                    icon: '💥',
                    color: '#fb7185',
                  })
                }
                emitWorldParticles(mine.x, mine.y, '#f43f5e', 18)
              }
            }
          }
        }

        // Hyper-Turbo Energy Lanes
        for (const lane of w.hyperLanes) {
          const { dist } = distanceToLineSegment(s.x, s.y, lane.x1, lane.y1, lane.x2, lane.y2)
          if (dist < lane.width * 0.5 + headR * 0.4) {
            s.padBoostTicks = Math.max(s.padBoostTicks, 8)
            if (s.isLocal && w.frame % 6 === 0) {
              emitWorldParticles(s.x, s.y, lane.color, 1, 'bolt')
            }
          }
        }

        // Pinball Bumper Pillars (elastic bounce + Turbo refill!)
        for (const bp of w.bumperPillars) {
          const bRes = resolveCircularBumperBounce({
            x: s.x,
            y: s.y,
            angle: s.angle,
            centerX: bp.x,
            centerY: bp.y,
            obstacleRadius: bp.r,
            headRadius: headR,
          })
          if (bRes.bounced) {
            s.x = bRes.x
            s.y = bRes.y
            s.angle = bRes.angle
            s.targetAngle = bRes.angle
            s.wallBounceTicks = 10
            s.padBoostTicks = Math.max(s.padBoostTicks, 24)
            s.score += elEff.bumperScore
            bp.pulseTicks = 12
            if ((s.portalCooldownTicks || 0) > 0) s.portalCooldownTicks = (s.portalCooldownTicks || 0) - 1
        if (!s.isGoldenPinata && !s.isClone && (s.portalCooldownTicks || 0) === 0 && w.wormholes.length >= 2) {
          for (const wh of w.wormholes) {
            if (Math.hypot(s.x - wh.x, s.y - wh.y) < wh.r + headR * 0.55) {
              const dest = w.wormholes.find(d => d.pairId === wh.pairId && d.id !== wh.id)
              if (dest) {
                const entryX = s.x
                const entryY = s.y
                emitWorldParticles(entryX, entryY, wh.color, 14, 'ring')
                emitShockwave(entryX, entryY, 130, wh.color, 3)
                const safeExitDist = dest.r + headR + 22
                s.x = dest.x + Math.cos(s.angle) * safeExitDist
                s.y = dest.y + Math.sin(s.angle) * safeExitDist
                s.portalCooldownTicks = 150
                s.lastPortalExitFrame = w.frame
                s.spawnShieldTicks = Math.max(s.spawnShieldTicks, 55)
                emitWorldParticles(s.x, s.y, dest.color, 18, 'star')
                emitShockwave(s.x, s.y, 170, dest.color, 3.8)
                if (s.isLocal) {
                  snakeSfx.wormhole()
                  w.portalManeuverTicks = 330
                  const hadCloseThreat = allAiVisibleSnakes.some(
                    other =>
                      other.alive &&
                      other.id !== s.id &&
                      !other.isClone &&
                      !isFriendlySnakePair(s, other, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma) &&
                      Math.hypot(other.x - entryX, other.y - entryY) < 280
                  )
                  if (hadCloseThreat) {
                    w.portalManeuverTicks = 0
                    triggerComboMaster('portal_master')
                  }
                }
              }
              break
            }
          }
        }

        pushSnakePathPoint(s.path, s.x, s.y, s.mass)
            emitWorldParticles(bRes.impactX, bRes.impactY, bp.color, 14, 'star')
            emitShockwave(bp.x, bp.y, bp.r + 95, bp.color, 3.5)
            if (s.isLocal) {
              if (w.turboCooldownTicks === 0) {
                w.turboEnergy = Math.min(100, w.turboEnergy + elEff.bumperTurboPct)
              }
              snakeSfx.bumperBounce()
            }
          }
        }

        // Drifting Acid Clouds (risky drain unless shielded/dominance/ghost)
        if (s.spawnShieldTicks === 0 && s.shieldCharges === 0 && s.activePower !== 'dominance' && s.activePower !== 'ghost') {
          for (const ac of w.acidClouds) {
            if (Math.hypot(s.x - ac.x, s.y - ac.y) < ac.r) {
              s.mass = Math.max(100, s.mass - 0.15)
              if (w.frame % 10 === 0) {
                emitWorldParticles(s.x, s.y, '#a3e635', 1)
              }
              break
            }
          }
        }

        // Armored Vaults (hit to crack -> jackpot explosion!)
        for (let vi = 0; vi < w.armoredVaults.length; vi++) {
          const av = w.armoredVaults[vi]
          const vRes = resolveCircularBumperBounce({
            x: s.x,
            y: s.y,
            angle: s.angle,
            centerX: av.x,
            centerY: av.y,
            obstacleRadius: av.r,
            headRadius: headR,
          })
          if (vRes.bounced) {
            s.x = vRes.x
            s.y = vRes.y
            s.angle = vRes.angle
            s.targetAngle = vRes.angle
            s.wallBounceTicks = 10
            if ((s.portalCooldownTicks || 0) > 0) s.portalCooldownTicks = (s.portalCooldownTicks || 0) - 1
        if (!s.isGoldenPinata && !s.isClone && (s.portalCooldownTicks || 0) === 0 && w.wormholes.length >= 2) {
          for (const wh of w.wormholes) {
            if (Math.hypot(s.x - wh.x, s.y - wh.y) < wh.r + headR * 0.55) {
              const dest = w.wormholes.find(d => d.pairId === wh.pairId && d.id !== wh.id)
              if (dest) {
                const entryX = s.x
                const entryY = s.y
                emitWorldParticles(entryX, entryY, wh.color, 14, 'ring')
                emitShockwave(entryX, entryY, 130, wh.color, 3)
                const safeExitDist = dest.r + headR + 22
                s.x = dest.x + Math.cos(s.angle) * safeExitDist
                s.y = dest.y + Math.sin(s.angle) * safeExitDist
                s.portalCooldownTicks = 150
                s.lastPortalExitFrame = w.frame
                s.spawnShieldTicks = Math.max(s.spawnShieldTicks, 55)
                emitWorldParticles(s.x, s.y, dest.color, 18, 'star')
                emitShockwave(s.x, s.y, 170, dest.color, 3.8)
                if (s.isLocal) {
                  snakeSfx.wormhole()
                  w.portalManeuverTicks = 330
                  const hadCloseThreat = allAiVisibleSnakes.some(
                    other =>
                      other.alive &&
                      other.id !== s.id &&
                      !other.isClone &&
                      !isFriendlySnakePair(s, other, modeMeta.friendlyFireOff, room.mode === 'batalha_turmas', normalizeSnakeTurma) &&
                      Math.hypot(other.x - entryX, other.y - entryY) < 280
                  )
                  if (hadCloseThreat) {
                    w.portalManeuverTicks = 0
                    triggerComboMaster('portal_master')
                  }
                }
              }
              break
            }
          }
        }

        pushSnakePathPoint(s.path, s.x, s.y, s.mass)
            const dmg = s.boost || s.activePower === 'dominance' || s.shieldCharges > 0 ? 2 : 1
            av.hp -= dmg
            av.hitFlashTicks = 10
            emitWorldParticles(vRes.impactX, vRes.impactY, '#fbbf24', 12, 'star')
            if (av.hp <= 0) {
              snakeSfx.vaultBreak()
              emitShockwave(av.x, av.y, 340, '#fbbf24', 6)
              emitWorldParticles(av.x, av.y, '#facc15', 28, 'coin')
              s.score += elEff.vaultBreakScore
              for (let gj = 0; gj < 4; gj++) {
                const ang = (gj / 4) * Math.PI * 2 + 0.3
                w.bonusGems.push({
                  id: w.nextId++,
                  x: av.x + Math.cos(ang) * 72,
                  y: av.y + Math.sin(ang) * 72,
                  r: 36,
                  icon: '💎',
                  label: `+${elEff.vaultGemMass} COFRE`,
                  massValue: elEff.vaultGemMass,
                  scoreValue: 140,
                  multiBonus: 2,
                  phase: gj,
                })
              }
              if (powersEnabledInRoom) {
                w.powerCapsules.push({
                  id: w.nextId++,
                  powerId: pickRandomPower(powerPool),
                  x: av.x,
                  y: av.y,
                  r: 40,
                  phase: 0,
                })
              }
              if (s.isLocal) {
                triggerEventFlash({
                  headline: '🏦 COFRE BLINDADO ARROMBADO!',
                  subline: 'Chuva de Gemas Mega e Cápsula de Poder liberada!',
                  icon: '🏦',
                  color: '#fbbf24',
                })
              }
              pushKillFeed(`🏦 ${formatSnakeShortName(s.name, { maxLength: 14 })} arrombou um Cofre Blindado!`, '#fbbf24')
              const nextPt = randomArenaPoint(Math.max(420, w.stormRadius - 360))
              w.armoredVaults[vi] = {
                ...av,
                x: nextPt.x,
                y: nextPt.y,
                hp: av.maxHp,
                hitFlashTicks: 0,
              }
            } else if (s.isLocal) {
              snakeSfx.vaultHit()
            }
          }
        }

        // Trail Bombs collision (including non-lethal Boss Piñata Spark Bombs!)
        for (let bi = w.trailBombs.length - 1; bi >= 0; bi--) {
          const tb = w.trailBombs[bi]
          if (tb.ownerId === s.id) continue
          if (modeMeta.friendlyFireOff && s.team && tb.ownerTeam && s.team === tb.ownerTeam) continue
          if (
            room.mode === 'batalha_turmas' &&
            normalizeSnakeTurma(s.turma) &&
            normalizeSnakeTurma(s.turma) === normalizeSnakeTurma(tb.ownerTurma)
          ) {
            continue
          }
          if (Math.hypot(tb.x - s.x, tb.y - s.y) < headR + tb.r) {
            w.trailBombs.splice(bi, 1)
            const blastColor = tb.isBossBomb ? '#facc15' : '#fb7185'
            emitShockwave(tb.x, tb.y, tb.isBossBomb ? 195 : 180, blastColor, 4.5)
            emitWorldParticles(tb.x, tb.y, blastColor, 20, tb.isBossBomb ? 'coin' : 'orb')
            if (s.spawnShieldTicks > 0 || s.shieldCharges > 0 || s.activePower === 'dominance' || s.activePower === 'ghost') {
              if (s.shieldCharges > 0) {
                s.shieldCharges -= 1
                if (s.shieldCharges === 0 && s.activePower === 'shield') {
                  s.activePower = null
                  s.powerTicks = 0
                }
              }
              if (s.isLocal) snakeSfx.shieldBlock()
            } else {
              const bombOwner = allSimSnakes.find(sn => sn.id === tb.ownerId)
              if (bombOwner && !bombOwner.isGoldenPinata) bombOwner.score += 40
              const baseBlastLoss = tb.isBossBomb ? 28 : snakePowerEffects.bombDamageMass
              const blastLoss = Math.min(baseBlastLoss, Math.max(0, s.mass - 102))
              s.mass -= blastLoss
              s.shockedTicks = tb.isBossBomb ? 85 : 35
              if (tb.isBossBomb) {
                const pushAng = Math.atan2(s.y - tb.y, s.x - tb.x)
                s.angle = pushAng
                s.targetAngle = pushAng
                s.wallBounceTicks = Math.max(s.wallBounceTicks || 0, 10)
                if (s.isLocal) {
                  w.turboEnergy = Math.max(0, w.turboEnergy - 35)
                  w.camShakeTicks = Math.max(w.camShakeTicks, 7)
                  w.camShakeIntensity = Math.max(w.camShakeIntensity, 6)
                } else if (s.isBot) {
                  const sAi = w.botAiStates.get(s.id)
                  if (sAi) sAi.turboEnergy = Math.max(0, sAi.turboEnergy - 35)
                }
                if (bombOwner?.isGoldenPinata) {
                  bombOwner.mass = Math.min(2600, bombOwner.mass + 12)
                  bombOwner.bossTreasuryMass = (bombOwner.bossTreasuryMass || 0) + blastLoss * 0.6
                }
              }
              for (let lo = 0; lo < 4; lo++) {
                const ang = (lo / 4) * Math.PI * 2
                w.orbs.push({
                  id: w.nextId++,
                  x: tb.x + Math.cos(ang) * 32,
                  y: tb.y + Math.sin(ang) * 32,
                  r: 12,
                  color: blastColor,
                  value: tb.isBossBomb ? 12 : 11,
                  isLoot: true,
                  phase: lo,
                })
              }
              if (s.isLocal) {
                snakeSfx.bombDetonate()
                pushToast({
                  headline: tb.isBossBomb ? '💣 Bomba de Piñata!' : '💣 Micro-bomba detonada!',
                  detail: `-${Math.round(blastLoss)} massa e atordoamento breve.`,
                  icon: '💣',
                  color: blastColor,
                })
              }
            }
          }
        }
      }

      // Prune despawned holographic clones so they don't accumulate across uses
      for (let bi = w.bots.length - 1; bi >= 0; bi--) {
        const b = w.bots[bi]
        if (b.isClone && !b.alive) {
          w.bots.splice(bi, 1)
        }
      }

      // Prune expired remote players (>4.5s) and interpolate smoothly at 60fps
      const now = Date.now()
      remoteSnakeEntitiesBuf.length = 0
      const remoteSnakeEntities = remoteSnakeEntitiesBuf
      for (const [rid, rState] of w.remotePlayers.entries()) {
        if (now - rState.lastSeen > 4500) {
          if (room.mode === 'sobrevivencia') {
            archiveDepartedSurvivalPlayer(w, rid, {
              name: rState.packet.name,
              level: rState.packet.level,
              turma: rState.packet.turma,
              team: rState.packet.team,
              avatarUrl: rState.packet.avatarUrl,
              cosmetics: rState.packet.cosmetics,
              mass: rState.packet.mass,
              kills: rState.packet.kills,
              score: rState.packet.score,
              eliminationSeq: rState.eliminationSeq,
            })
          }
          w.remotePlayers.delete(rid)
          continue
        }
        const pk = rState.packet
        if (pk.alive) {
          const distToPacket = Math.hypot(pk.x - rState.x, pk.y - rState.y)
          if (!rState.wasAlive || distToPacket > 280) {
            rState.x = pk.x
            rState.y = pk.y
            rState.angle = pk.angle
            rState.path = buildSnakeTailPath(pk.x, pk.y, pk.angle, pk.mass, 140)
          } else {
            rState.x += (pk.x - rState.x) * 0.38
            rState.y += (pk.y - rState.y) * 0.38
            rState.angle = normalizeSnakeAngle(
              rState.angle + normalizeSnakeAngle(pk.angle - rState.angle) * 0.45
            )
            pushSnakePathPoint(rState.path, rState.x, rState.y, pk.mass)
          }
          rState.wasAlive = true
        } else {
          rState.wasAlive = false
        }
        const rSkin = resolveRemoteSkin(pk.team, pk.cosmetics)
        remoteSnakeEntities.push({
          id: pk.id,
          name: pk.name,
          level: pk.level || 1,
          turma: pk.turma,
          team: pk.team,
          isBot: false,
          isLocal: false,
          isCrownedLeader: pk.id === maxLeaderId,
          skin: rSkin,
          cosmetics: pk.cosmetics || cosmetics,
          avatarUrl: pk.avatarUrl,
          x: rState.x,
          y: rState.y,
          angle: rState.angle,
          targetAngle: rState.angle,
          mass: pk.mass,
          alive: pk.alive,
          respawnTicks: 0,
          spawnShieldTicks: 0,
          boost: pk.boost,
          padBoostTicks: 0,
          path: rState.path,
          gulpWave: 0,
          blinkSeed: 5,
          kills: pk.kills,
          regicides: 0,
          deaths: 0,
          score: pk.score,
          maxMass: pk.mass,
          maxWidthScale: getSnakeWidthScale(pk.mass),
          multi: 1,
          multiTicks: 0,
          heldPower: null,
          activePower: pk.activePower,
          powerTicks: 0,
          shieldCharges: 0,
          secondChanceArmed: false,
          phoenixArmed: false,
          frozenTicks: pk.frozen ? 10 : 0,
          eliminationSeq: rState.eliminationSeq,
        })
      }

      // Snake-to-Snake Collisions (local+bots AND local against real remote players!)
      const isFriendlyPair = (a: SnakeEntity, b: SnakeEntity) => {
        if (modeMeta.friendlyFireOff && a.team && b.team && a.team === b.team) return true
        if (room.mode === 'batalha_turmas') {
          const tA = normalizeSnakeTurma(a.turma)
          const tB = normalizeSnakeTurma(b.turma)
          if (tA && tB && tA === tB) return true
        }
        return false
      }

      simAndRemoteBodiesBuf.length = 0
      for (let i = 0; i < allSimSnakes.length; i++) simAndRemoteBodiesBuf.push(allSimSnakes[i])
      for (let i = 0; i < remoteSnakeEntities.length; i++) simAndRemoteBodiesBuf.push(remoteSnakeEntities[i])
      const simAndRemoteBodies = simAndRemoteBodiesBuf
      for (let i = 0; i < simAndRemoteBodies.length; i++) {
        const sn = simAndRemoteBodies[i]
        if (!sn.alive) continue
        let pooled = snakeLayoutPool.get(sn.id)
        if (!pooled) {
          pooled = { segs: [], r: 18 }
          snakeLayoutPool.set(sn.id, pooled)
        }
        getSnakeSegments(sn, pooled)
        snakeLayouts.set(sn.id, pooled)
      }

      // Apply active remote PvP power fields onto localSnake so multiplayer opponents' powers work in real time
      for (const rs of remoteSnakeEntities) {
        if (!rs.alive) {
          w.seenRemoteFreezeIds.delete(rs.id)
          continue
        }
        if (rs.activePower !== 'freeze') {
          w.seenRemoteFreezeIds.delete(rs.id)
        }
        if (!w.localSnake.alive || !rs.activePower) continue
        if (rs.activePower === 'freeze' && !w.seenRemoteFreezeIds.has(rs.id)) {
          w.seenRemoteFreezeIds.add(rs.id)
          const frozen = applyFreezeWave({
            caster: rs,
            targets: [w.localSnake],
            radius: SNAKE_POWER_RADII.freezeLocal,
            durationTicks: 360,
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
          })
          emitShockwave(rs.x, rs.y, SNAKE_POWER_RADII.freezeLocal, '#7dd3fc', 5)
          if (frozen > 0) {
            emitWorldParticles(w.localSnake.x, w.localSnake.y, '#7dd3fc', 14, 'crystal')
          }
        } else if (rs.activePower === 'black_hole') {
          applyBlackHolePull({
            caster: rs,
            targets: [w.localSnake],
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
            snakeLayouts,
            frame: w.frame,
            outOrbs: w.orbs,
            orbGrid: w.orbGrid,
            allocateOrbId: () => w.nextId++,
            outBeams: w.vampireBeams,
            onOrbExtracted: (ox, oy, color) => {
              emitWorldParticles(ox, oy, '#c084fc', 2, 'star')
              emitWorldParticles(ox, oy, color, 1, 'orb')
            },
          })
          // Visually attract nearby orbs (including extracted points) into the remote player's Black Hole
          const rsHeadR = getSnakeWidthRadius(rs.mass)
          const rsNearOrbs = w.orbGrid.queryRadius(rs.x, rs.y, SNAKE_POWER_RADII.blackHoleAttract, nearbyOrbsBuf)
          for (let oi = 0; oi < rsNearOrbs.length; oi++) {
            const orb = rsNearOrbs[oi]
            if (orb.sourceIgnoreTicks && orb.sourceIgnoreTicks > 0 && orb.sourceSnakeId === rs.id) {
              continue
            }
            const dx = rs.x - orb.x
            const dy = rs.y - orb.y
            const dist = Math.hypot(dx, dy)
            if (dist < rsHeadR + orb.r + 12) {
              if (orb.isLoot) {
                const idx = w.orbs.indexOf(orb)
                if (idx >= 0) w.orbs.splice(idx, 1)
              } else {
                const p = randomArenaPoint(Math.max(300, w.stormRadius - 160))
                orb.x = p.x
                orb.y = p.y
              }
            } else if (dist < SNAKE_POWER_RADII.blackHoleAttract) {
              orb.x += dx * 0.24
              orb.y += dy * 0.24
              if (dist > rsHeadR + 34) {
                const swirl = Math.min(8.5, dist * 0.025)
                orb.x += (-dy / dist) * swirl
                orb.y += (dx / dist) * swirl
              }
            }
          }
        } else if (rs.activePower === 'chrono_field') {
          applyChronoFieldSlow({
            caster: rs,
            targets: [w.localSnake],
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
          })
        } else if (rs.activePower === 'hurricane') {
          applyHurricanePush({
            caster: rs,
            targets: [w.localSnake],
            stormRadius: w.stormRadius,
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
            radiusOverride: snakePowerEffects.hurricaneRadius,
            frame: w.frame,
            snakeLayouts,
            onEnemyRepelled: enemy => {
              emitWorldParticles(enemy.x, enemy.y, '#7dd3fc', 2, 'ring')
            },
          })
        } else if (rs.activePower === 'reverse_polarity') {
          applyReversePolarityRepel({
            caster: rs,
            targets: [w.localSnake],
            orbs: w.orbs,
            orbGrid: w.orbGrid,
            bonusGems: w.bonusGems,
            stormRadius: w.stormRadius,
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
            fieldRadiusOverride: snakePowerEffects.reversePolarityRadius,
            repelRadiusOverride: snakePowerEffects.reversePolarityRepelRadius,
            outRepelZones: w.polarityRepelZones,
            frame: w.frame,
          })
        } else if (rs.activePower === 'vampire_bite') {
          applyVampireSiphon({
            caster: rs,
            targets: [w.localSnake],
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
            outBeams: w.vampireBeams,
            snakeLayouts,
          })
        } else if (rs.activePower === 'prism_wall' && w.frame % 6 === 0 && rs.path.length > 18 && w.prismSegments.length < 200) {
          const headClearIdx = Math.min(
            rs.path.length - 1,
            Math.max(18, Math.round(getSnakeWidthRadius(rs.mass) * 1.2))
          )
          const pt = rs.path[headClearIdx]
          w.prismSegments.push({
            id: w.nextId++,
            ownerId: rs.id,
            ownerTeam: rs.team,
            ownerTurma: rs.turma,
            x: pt.x,
            y: pt.y,
            r: Math.max(14, getSnakeWidthRadius(rs.mass) * 0.78),
            ttlTicks: 210,
            maxTtlTicks: 210,
            color: '#2dd4bf',
          })
        } else if (rs.activePower === 'bomb_trail' && w.frame % 75 === 0 && rs.path.length > 24 && w.trailBombs.length < 24) {
          const layout = snakeLayouts.get(rs.id)
          const tailPt =
            layout && layout.segs.length > 4
              ? layout.segs[layout.segs.length - 1]
              : rs.path[Math.min(rs.path.length - 1, Math.max(28, Math.floor(rs.path.length * 0.65)))]
          w.trailBombs.push({
            id: w.nextId++,
            ownerId: rs.id,
            ownerTeam: rs.team,
            ownerTurma: rs.turma,
            x: tailPt.x,
            y: tailPt.y,
            r: 22,
            ttlTicks: 360,
            color: '#fb7185',
            phase: Math.random() * Math.PI * 2,
          })
        } else if (
          rs.activePower === 'lightning_dash' &&
          w.frame % 120 < LIGHTNING_WHIP_SURGE_DURATION_TICKS
        ) {
          rs.dashTicks = LIGHTNING_WHIP_SURGE_DURATION_TICKS - (w.frame % 120)
          const remoteWhipHits = applyLightningWhipStrike({
            caster: rs,
            targets: [w.localSnake],
            friendlyFireOff: modeMeta.friendlyFireOff,
            isTurmaMode: room.mode === 'batalha_turmas',
            normalizeTurma: normalizeSnakeTurma,
            snakeLayouts,
            frame: w.frame,
            outOrbs: w.orbs,
            orbGrid: w.orbGrid,
            allocateOrbId: () => w.nextId++,
            outBeams: w.vampireBeams,
          })
          for (const hit of remoteWhipHits.hitTargets) {
            snakeSfx.lightningWhipZap()
            emitWorldParticles(hit.hitX, hit.hitY, '#fde047', 12, 'bolt')
            emitShockwave(hit.hitX, hit.hitY, 150, '#fde047', 4)
            emitFloatingText(hit.hitX, hit.hitY, '⚡ ELETROCUTADO!', '#fde047', 1.05)
            w.camShakeTicks = Math.max(w.camShakeTicks, 6)
            w.camShakeIntensity = Math.max(w.camShakeIntensity, 4)
          }
        }
      }
      const applyPinataBump = (
        attacker: SnakeEntity,
        pinata: SnakeEntity,
        segX: number,
        segY: number,
        segR: number
      ) => {
        if (!attacker.alive || !pinata.alive) return
        const attackerHeadR = getSnakeWidthRadius(attacker.mass) * (attacker.isLocal ? 0.72 : 0.86)

        if (pinata.spawnShieldTicks > 0) {
          const bounceOnly = resolveCircularBumperBounce({
            x: attacker.x,
            y: attacker.y,
            angle: attacker.angle,
            centerX: segX,
            centerY: segY,
            obstacleRadius: segR,
            headRadius: attackerHeadR,
          })
          if (bounceOnly.bounced) {
            attacker.x = bounceOnly.x
            attacker.y = bounceOnly.y
            attacker.angle = bounceOnly.angle
            attacker.targetAngle = bounceOnly.angle
            attacker.wallBounceTicks = 8
            attacker.pinataBumpCooldownTicks = 12
            pushSnakePathPoint(attacker.path, attacker.x, attacker.y, attacker.mass)
            emitWorldParticles(bounceOnly.impactX, bounceOnly.impactY, '#fde047', 6, 'star')
            if (attacker.isLocal) {
              emitFloatingText(bounceOnly.impactX, bounceOnly.impactY, '🛡️ AGUARDE!', '#fef08a', 0.9)
            }
          }
          return
        }

        if ((attacker.pinataBumpCooldownTicks || 0) > 0) {
          const sep = resolveCircularBumperBounce({
            x: attacker.x,
            y: attacker.y,
            angle: attacker.angle,
            centerX: segX,
            centerY: segY,
            obstacleRadius: segR,
            headRadius: attackerHeadR,
          })
          if (sep.bounced) {
            attacker.x = sep.x
            attacker.y = sep.y
            attacker.angle = sep.angle
            attacker.targetAngle = sep.angle
            attacker.wallBounceTicks = Math.max(attacker.wallBounceTicks || 0, 6)
            pushSnakePathPoint(attacker.path, attacker.x, attacker.y, attacker.mass)
          }
          return
        }

        const isHeavy = Boolean(
          attacker.boost ||
            attacker.padBoostTicks > 0 ||
            (attacker.dashTicks || 0) > 0 ||
            attacker.activePower === 'dominance'
        )

        // Carapaça Prisma: bloqueia golpes normais, mas quebra com Turbo/Dash causando 3 de dano + atordoamento!
        const hasActivePrismShell =
          pinata.bossSkill === 'prism_shell' && pinata.bossSkillPhase === 'active'
        if (hasActivePrismShell && !isHeavy) {
          const bounceShell = resolveCircularBumperBounce({
            x: attacker.x,
            y: attacker.y,
            angle: attacker.angle,
            centerX: segX,
            centerY: segY,
            obstacleRadius: segR,
            headRadius: attackerHeadR,
          })
          if (bounceShell.bounced) {
            attacker.x = bounceShell.x
            attacker.y = bounceShell.y
            attacker.angle = bounceShell.angle
            attacker.targetAngle = bounceShell.angle
            attacker.wallBounceTicks = 9
            attacker.pinataBumpCooldownTicks = 16
            pushSnakePathPoint(attacker.path, attacker.x, attacker.y, attacker.mass)
            emitShockwave(bounceShell.impactX, bounceShell.impactY, 145, '#5eead4', 3.5)
            emitWorldParticles(bounceShell.impactX, bounceShell.impactY, '#5eead4', 10, 'crystal')
            if (attacker.isLocal) {
              snakeSfx.shieldBlock()
              emitFloatingText(bounceShell.impactX, bounceShell.impactY, '🛡️ USE TURBO!', '#5eead4', 1.05)
            }
          }
          return
        }

        const maxHp = Math.max(1, pinata.pinataMaxHp ?? GOLDEN_PINATA_MAX_HP)
        const curHp = Math.max(1, pinata.pinataHp ?? maxHp)

        const ram = resolvePinataRamBounce({
          attackerX: attacker.x,
          attackerY: attacker.y,
          attackerAngle: attacker.angle,
          attackerHeadRadius: attackerHeadR,
          attackerIsHeavy: isHeavy,
          pinataX: pinata.x,
          pinataY: pinata.y,
          pinataAngle: pinata.angle,
          pinataHp: curHp,
          pinataMaxHp: maxHp,
          impactSegX: segX,
          impactSegY: segY,
          impactSegRadius: segR,
          stormRadius: w.stormRadius,
        })
        if (!ram.bounced) return
        if (!attacker.isClone) {
          w.bossContributors.add(attacker.id)
        }

        // Counterplay & Armor Plates system!
        let actualDamage = ram.damage
        let actualNextHp = ram.nextHp
        let actualDefeated = ram.defeated

        // Taking hits forces Boss powers to react faster!
        if ((pinata.bossSkillCooldownTicks || 0) > 0) {
          pinata.bossSkillCooldownTicks = Math.max(0, (pinata.bossSkillCooldownTicks || 0) - 30)
        }

        if (hasActivePrismShell && isHeavy) {
          // If armor plates remain, heavy hit strips 1 plate & deals 1 damage; breaking last plate shatters for 3 dmg + stun!
          if ((pinata.bossArmorPlates || 0) > 1) {
            pinata.bossArmorPlates = (pinata.bossArmorPlates || 0) - 1
            actualDamage = 1
            actualNextHp = Math.max(0, curHp - 1)
            actualDefeated = actualNextHp <= 0
            emitShockwave(ram.impactX, ram.impactY, 210, '#2dd4bf', 4)
            emitWorldParticles(ram.impactX, ram.impactY, '#5eead4', 12, 'crystal')
            if (attacker.isLocal) {
              emitFloatingText(ram.impactX, ram.impactY, '🛡️ -1 PLACA & -1 HP!', '#5eead4', 1.08)
            }
          } else {
            pinata.bossArmorPlates = 0
            actualDamage = 3
            actualNextHp = Math.max(0, curHp - 3)
            actualDefeated = actualNextHp <= 0
            pinata.bossSkill = null
            pinata.bossSkillPhase = null
            pinata.bossSkillTicks = 0
            pinata.bossSkillCooldownTicks = 135
            pinata.bossStunTicks = 85
            attacker.score += 140
            emitShockwave(ram.impactX, ram.impactY, 310, '#2dd4bf', 5.5)
            emitWorldParticles(ram.impactX, ram.impactY, '#5eead4', 18, 'crystal')
            if (attacker.isLocal || Math.hypot(pinata.x - w.localSnake.x, pinata.y - w.localSnake.y) < 1100) {
              snakeSfx.bossShellBreak()
              triggerBossCinematic({
                kind: 'shell_break',
                headline: 'CARAPAÇA QUEBRADA!',
                subline: `${formatSnakeShortName(attacker.name, { maxLength: 14 })} acertou de Turbo: dano 3× e Chefão atordoado!`,
                accentValue: '-3 HP',
              })
            }
            pushKillFeed(`💎 ${formatSnakeShortName(attacker.name, { maxLength: 13 })} quebrou a Carapaça Prisma do Chefão!`, '#2dd4bf')
          }
        } else if ((pinata.bossArmorPlates || 0) > 0) {
          // Passive Armor Plates gained from growing larger!
          pinata.bossArmorPlates = (pinata.bossArmorPlates || 0) - 1
          if (isHeavy) {
            // Turbo pierces armor plate and deals 1 HP damage!
            actualDamage = 1
            actualNextHp = Math.max(0, curHp - 1)
            actualDefeated = actualNextHp <= 0
            emitWorldParticles(ram.impactX, ram.impactY, '#38bdf8', 10, 'crystal')
            if (attacker.isLocal) {
              emitFloatingText(ram.impactX, ram.impactY, '⚡ PERFUROU PLACA! -1 HP', '#38bdf8', 1.05)
            }
          } else {
            // Normal bump is absorbed by the armor plate (0 HP damage)!
            actualDamage = 0
            actualNextHp = curHp
            actualDefeated = false
            emitWorldParticles(ram.impactX, ram.impactY, '#38bdf8', 10, 'crystal')
            if (attacker.isLocal) {
              snakeSfx.shieldBlock()
              emitFloatingText(ram.impactX, ram.impactY, '🛡️ PLACA ABSORVEU! (USE TURBO)', '#38bdf8', 1.02)
            }
          }
        } else if (
          isHeavy &&
          pinata.bossSkill === 'siphon' &&
          (pinata.bossSkillPhase === 'telegraph' || pinata.bossSkillPhase === 'active')
        ) {
          // Interrupt Siphon with Turbo -> double treasury coin spill!
          const treasury = Math.round(pinata.bossTreasuryMass || 0)
          const spillCount = Math.min(14, Math.max(6, Math.round(treasury * 0.28)))
          pinata.bossSkill = null
          pinata.bossSkillPhase = null
          pinata.bossSkillTicks = 0
          pinata.bossSiphonCycleMass = 0
          pinata.bossSkillCooldownTicks = 135
          pinata.bossTreasuryMass = Math.max(0, Math.round(treasury * 0.35))
          attacker.score += 120
          for (let si = 0; si < spillCount && w.orbs.length < 1570; si++) {
            const ang = (si / spillCount) * Math.PI * 2 + Math.random() * 0.35
            const dist = 42 + Math.random() * 58
            w.orbs.push({
              id: w.nextId++,
              x: pinata.x + Math.cos(ang) * dist,
              y: pinata.y + Math.sin(ang) * dist,
              r: 13.5,
              color: '#facc15',
              value: 15,
              isLoot: true,
              phase: si * 0.5,
            })
          }
          emitShockwave(pinata.x, pinata.y, 290, '#c084fc', 5)
          emitWorldParticles(pinata.x, pinata.y, '#facc15', 18, 'coin')
          if (attacker.isLocal || Math.hypot(pinata.x - w.localSnake.x, pinata.y - w.localSnake.y) < 1100) {
            snakeSfx.bossShellBreak()
            triggerBossCinematic({
              kind: 'siphon_interrupt',
              headline: 'SIFÃO INTERROMPIDO!',
              subline: `${formatSnakeShortName(attacker.name, { maxLength: 14 })} cancelou o Sifão com Turbo e derrubou o cofre!`,
              accentValue: `+${spillCount} 🪙`,
            })
          }
          pushKillFeed(`🧲 ${formatSnakeShortName(attacker.name, { maxLength: 13 })} interrompeu o Sifão do Chefão e liberou moedas!`, '#c084fc')
        }

        // Rebound attacker cleanly with juicy squash/stretch wave
        attacker.x = ram.attackerX
        attacker.y = ram.attackerY
        attacker.angle = ram.attackerAngle
        attacker.targetAngle = ram.attackerAngle
        attacker.wallBounceTicks = 9
        attacker.pinataBumpCooldownTicks = 18
        attacker.gulpWave = Math.min(1, attacker.gulpWave + 0.7)
        pushSnakePathPoint(attacker.path, attacker.x, attacker.y, attacker.mass)

        // Knockback & hit flash on Capy Dourada
        pinata.x = ram.pinataX
        pinata.y = ram.pinataY
        pinata.angle = ram.pinataAngle
        pinata.targetAngle = ram.pinataAngle
        pinata.wallBounceTicks = 7
        pinata.pinataHitFlashTicks = 16
        pinata.gulpWave = 1
        pinata.pinataHp = actualNextHp
        pushSnakePathPoint(pinata.path, pinata.x, pinata.y, pinata.mass)

        // Boss Phase Transitions (8 HP -> Phase 2; 4 HP -> Phase 3)
        if (!actualDefeated) {
          if (actualNextHp <= Math.ceil(maxHp * 0.67) && !pinata.bossPhase2Triggered) {
            pinata.bossPhase2Triggered = true
            pinata.bossPhase = 2
            if (powersEnabledInRoom) {
              w.powerCapsules.push({
                id: w.nextId++,
                powerId: pickRandomPower(powerPool),
                x: pinata.x,
                y: pinata.y,
                r: 40,
                phase: 0,
              })
            }
            if (Math.hypot(pinata.x - w.localSnake.x, pinata.y - w.localSnake.y) < 1300) {
              snakeSfx.bossPhaseShift(2)
            }
            triggerBossCinematic({
              kind: 'phase_2',
              headline: 'CHEFÃO FASE 2: MODO BLINDADO!',
              subline: 'Cápsula de Poder liberada • Minas & Pulso Sísmico ativos!',
              accentValue: `${actualNextHp}/${maxHp} HP`,
            })
            pushKillFeed('🔥 O Chefão entrou na Fase 2 e liberou uma Cápsula de Poder!', '#fb923c')
          } else if (actualNextHp <= Math.ceil(maxHp * 0.34) && !pinata.bossPhase3Triggered) {
            pinata.bossPhase3Triggered = true
            pinata.bossPhase = 3
            if (Math.hypot(pinata.x - w.localSnake.x, pinata.y - w.localSnake.y) < 1300) {
              snakeSfx.bossPhaseShift(3)
            }
            triggerBossCinematic({
              kind: 'phase_3',
              headline: 'CHEFÃO FASE FINAL: SOBRECARGA!',
              subline: 'Carapaça Prisma desbloqueada • Poderes acelerados!',
              accentValue: `${actualNextHp}/${maxHp} HP`,
            })
            pushKillFeed('⚡ O Chefão entrou em SOBRECARGA FINAL!', '#fb7185')
          }
        }

        // Reward attacker for the ram + scatter piñata golden orbs!
        const hitMassGain = computeCalibratedMassGain(attacker.mass, ram.heavy ? 16 : 10, 1)
        attacker.mass += hitMassGain
        attacker.score += ram.heavy ? 75 : 45
        attacker.maxMass = Math.max(attacker.maxMass, attacker.mass)
        attacker.maxWidthScale = Math.max(attacker.maxWidthScale, getSnakeWidthScale(attacker.mass))

        const burstCoins = ram.heavy ? 6 : 4
        for (let ci = 0; ci < burstCoins && w.orbs.length < 1560; ci++) {
          const ang = (ci / burstCoins) * Math.PI * 2 + Math.random() * 0.5
          const dist = 34 + Math.random() * 34
          w.orbs.push({
            id: w.nextId++,
            x: ram.impactX + Math.cos(ang) * dist,
            y: ram.impactY + Math.sin(ang) * dist,
            r: ram.heavy ? 13 : 11.5,
            color: '#facc15',
            value: ram.heavy ? 15 : 11,
            isLoot: true,
            phase: ci * 0.7,
          })
        }

        emitShockwave(
          ram.impactX,
          ram.impactY,
          ram.heavy ? 225 : 165,
          ram.heavy ? '#fb923c' : '#facc15',
          ram.heavy ? 4.8 : 3.6
        )
        emitWorldParticles(ram.impactX, ram.impactY, '#facc15', ram.heavy ? 16 : 10, 'coin')
        emitWorldParticles(ram.impactX, ram.impactY, '#ffffff', ram.heavy ? 9 : 5, 'star')

        if (attacker.isLocal) {
          if (w.turboCooldownTicks === 0) {
            w.turboEnergy = Math.min(100, w.turboEnergy + 18)
          }
          w.camShakeTicks = ram.heavy ? 10 : 6
          w.camShakeIntensity = ram.heavy ? 9 : 5
          snakeSfx.pinataBump(ram.heavy, actualNextHp / maxHp)
          emitFloatingText(
            ram.impactX,
            ram.impactY,
            actualDefeated
              ? '👑 CHEFÃO ESTOUROU!!'
              : ram.heavy
                ? `⚡ SUPER TROMBADA! -${actualDamage}`
                : `💥 TROMBADA! -${actualDamage}`,
            actualDefeated ? '#facc15' : ram.heavy ? '#fb923c' : '#fef08a',
            actualDefeated ? 1.35 : ram.heavy ? 1.18 : 1.0
          )
        } else {
          emitFloatingText(
            ram.impactX,
            ram.impactY,
            actualDefeated ? '💰 ESTOUROU!!' : `💥 -${actualDamage}`,
            '#fde047',
            actualDefeated ? 1.2 : 0.92
          )
        }

        if (actualDefeated) {
          if (attacker.isLocal || Math.hypot(pinata.x - w.localSnake.x, pinata.y - w.localSnake.y) < 1200) {
            snakeSfx.pinataBreak()
          }
          w.camShakeTicks = Math.max(w.camShakeTicks, 14)
          w.camShakeIntensity = Math.max(w.camShakeIntensity, 12)
          const treasuryBonus = Math.round(pinata.bossTreasuryMass || 0)
          const extraOrbs = Math.min(16, Math.floor(treasuryBonus / 8))
          if (treasuryBonus > 0) {
            attacker.score += Math.round(treasuryBonus * 3)
          }
          for (let eo = 0; eo < extraOrbs && w.orbs.length < 1575; eo++) {
            const ang = (eo / Math.max(1, extraOrbs)) * Math.PI * 2
            const dist = 54 + Math.random() * 68
            w.orbs.push({
              id: w.nextId++,
              x: pinata.x + Math.cos(ang) * dist,
              y: pinata.y + Math.sin(ang) * dist,
              r: 13.5,
              color: '#facc15',
              value: 16,
              isLoot: true,
              phase: eo * 0.4,
            })
          }
          // Piñata explosion bonus golden gems around the crash site!
          for (let gj = 0; gj < 3; gj++) {
            const ang = (gj / 3) * Math.PI * 2 + 0.4
            w.bonusGems.push({
              id: w.nextId++,
              x: pinata.x + Math.cos(ang) * 76,
              y: pinata.y + Math.sin(ang) * 76,
              r: 34,
              icon: '👑',
              label: '+30 CHEFÃO',
              massValue: 30,
              scoreValue: 90,
              multiBonus: 1,
              phase: gj,
            })
          }
          triggerBossCinematic({
            kind: 'boss_defeat',
            headline: 'CHEFÃO ESTOUROU! JACKPOT!',
            subline:
              treasuryBonus >= 10
                ? `${attacker.name} abriu o cofre de +${treasuryBonus} massa em chuva de ouro!`
                : `${attacker.name} detonou o Chefão em chuva de gemas douradas!`,
            accentValue: treasuryBonus >= 10 ? `+${treasuryBonus} 🪙` : 'JACKPOT',
          })
          if (attacker.isLocal || w.bossContributors.has(w.localSnake.id)) {
            triggerComboMaster('titan_hunter')
          }
          handleElimination(pinata, attacker)
        }
      }

      // Non-lethal Golden Capybara Piñata Ramming Loop (even snakes with spawn shield can ram her!)
      for (const a of allSimSnakes) {
        if (!a.alive || a.isClone || a.isGoldenPinata || a.activePower === 'ghost') continue
        const aLayout = snakeLayouts.get(a.id) || getSnakeSegments(a)
        const aHeadR = a.isLocal ? aLayout.r * 0.72 : aLayout.r * 0.86
        for (const b of w.bots) {
          if (!b.alive || !b.isGoldenPinata) continue
          const bLayout = snakeLayouts.get(b.id) || getSnakeSegments(b)
          if (Math.hypot(a.x - b.x, a.y - b.y) > bLayout.segs.length * bLayout.r * 0.7 + 160) continue
          const bumpDist = aHeadR + bLayout.r * 0.86
          for (let si = 0; si < bLayout.segs.length; si++) {
            const seg = bLayout.segs[si]
            if (Math.hypot(a.x - seg.x, a.y - seg.y) < bumpDist) {
              applyPinataBump(a, b, seg.x, seg.y, bLayout.r)
              break
            }
          }
        }
      }

      for (const a of allSimSnakes) {
        if (!a.alive || a.activePower === 'ghost' || a.isClone) continue
        if (!a.isGoldenPinata && a.spawnShieldTicks > 0) continue
        const aLayout = snakeLayouts.get(a.id) || getSnakeSegments(a)
        const aHeadR = a.isLocal ? aLayout.r * 0.68 : aLayout.r * 0.86

        // Capy Dourada never dies to snake bodies — she bounces off them harmlessly if her head bumps a body
        if (a.isGoldenPinata) {
          for (const b of allSimSnakes) {
            if (!b.alive || a.id === b.id || b.isClone || b.activePower === 'ghost' || b.isGoldenPinata) continue
            const bLayout = snakeLayouts.get(b.id) || getSnakeSegments(b)
            if (Math.hypot(a.x - b.x, a.y - b.y) > bLayout.segs.length * bLayout.r * 0.7 + 160) continue
            const hitDist = aHeadR + bLayout.r * 0.82
            for (let si = 1; si < bLayout.segs.length; si += 2) {
              const seg = bLayout.segs[si]
              if (Math.hypot(a.x - seg.x, a.y - seg.y) < hitDist) {
                const bRes = resolveCircularBumperBounce({
                  x: a.x,
                  y: a.y,
                  angle: a.angle,
                  centerX: seg.x,
                  centerY: seg.y,
                  obstacleRadius: bLayout.r,
                  headRadius: aHeadR,
                })
                if (bRes.bounced) {
                  a.x = bRes.x
                  a.y = bRes.y
                  a.angle = bRes.angle
                  a.targetAngle = bRes.angle
                  a.wallBounceTicks = 8
                  a.gulpWave = Math.min(1, a.gulpWave + 0.5)
                  pushSnakePathPoint(a.path, a.x, a.y, a.mass)
                  emitWorldParticles(bRes.impactX, bRes.impactY, '#fde047', 6, 'star')
                }
                break
              }
            }
          }
          // Bounce off Prism Walls cleanly instead of dying
          if (w.prismSegments.length > 0) {
            for (let pi = 0; pi < w.prismSegments.length; pi++) {
              const ps = w.prismSegments[pi]
              if (Math.hypot(a.x - ps.x, a.y - ps.y) < aHeadR + ps.r * 0.8) {
                const pRes = resolveCircularBumperBounce({
                  x: a.x,
                  y: a.y,
                  angle: a.angle,
                  centerX: ps.x,
                  centerY: ps.y,
                  obstacleRadius: ps.r,
                  headRadius: aHeadR,
                })
                if (pRes.bounced) {
                  a.x = pRes.x
                  a.y = pRes.y
                  a.angle = pRes.angle
                  a.targetAngle = pRes.angle
                  a.wallBounceTicks = 8
                  pushSnakePathPoint(a.path, a.x, a.y, a.mass)
                  emitWorldParticles(pRes.impactX, pRes.impactY, '#2dd4bf', 8, 'crystal')
                }
                break
              }
            }
          }
          continue
        }

        // Bots collide against local+bots; Local snake ALSO collides against real remote players!
        const candidateTargets = a.isLocal ? simAndRemoteBodies : allSimSnakes
        for (const b of candidateTargets) {
          if (!b.alive || a.id === b.id) continue
          if (b.activePower === 'ghost' || b.isClone || b.isGoldenPinata) continue
          if (isFriendlyPair(a, b)) continue

          const bLayout = snakeLayouts.get(b.id) || getSnakeSegments(b)
          // Quick bounding reject
          if (Math.hypot(a.x - b.x, a.y - b.y) > bLayout.segs.length * bLayout.r * 0.7 + 160) continue

          const hitDist = a.isLocal ? aHeadR + bLayout.r * 0.72 : aHeadR + bLayout.r * 0.84
          let hit = false
          for (let si = 1; si < bLayout.segs.length; si += 2) {
            const seg = bLayout.segs[si]
            if (Math.hypot(a.x - seg.x, a.y - seg.y) < hitDist) {
              hit = true
              break
            }
          }
          // Head-to-head tiebreaker (fair towards human player vs bots!)
          if (!hit && Math.hypot(a.x - b.x, a.y - b.y) < aHeadR + bLayout.r * 0.76) {
            if (a.isLocal && b.isBot) {
              if (a.mass < b.mass * 0.78) hit = true
            } else if (a.isBot && b.isLocal) {
              if (a.mass <= b.mass * 1.15) hit = true
            } else if (
              a.mass < b.mass * 0.92 ||
              (Math.abs(a.mass - b.mass) <= b.mass * 0.08 && a.id < b.id)
            ) {
              hit = true
            }
          }
          // Near-Miss dopamine reward! Boosting close to enemy body without colliding
          if (
            !hit &&
            isArenaElementEnabled('crown_nearmiss_streak') &&
            a.isLocal &&
            a.boost &&
            w.nearMissCooldownTicks === 0
          ) {
            const nearDist = hitDist + 30
            for (let si = 1; si < bLayout.segs.length; si += 4) {
              const seg = bLayout.segs[si]
              const d = Math.hypot(a.x - seg.x, a.y - seg.y)
              if (d >= hitDist && d < nearDist) {
                w.nearMissCooldownTicks = 270
                a.score += elEff.nearMissScore
                if (w.turboCooldownTicks === 0) {
                  w.turboEnergy = Math.min(100, w.turboEnergy + elEff.nearMissTurboPct)
                }
                snakeSfx.nearMiss()
                emitWorldParticles(a.x, a.y, '#38bdf8', 10, 'bolt')
                triggerEventFlash({
                  headline: '⚡ RASPÃO ÉPICO!',
                  subline: `+${elEff.nearMissScore} pts & +${elEff.nearMissTurboPct}% de Turbo recuperado`,
                  icon: '⚡',
                  color: '#38bdf8',
                })
                if (w.perfectDodgeCooldownTicks === 0) {
                  w.perfectDodgeCooldownTicks = 210
                  triggerComboMaster('perfect_dodge')
                }
                break
              }
            }
          }
          if (hit) {
            handleElimination(a, b)
            break
          }
        }

        // Prism Wall barrier collisions
        if (a.alive && a.spawnShieldTicks === 0 && w.prismSegments.length > 0) {
          for (let pi = 0; pi < w.prismSegments.length; pi++) {
            const ps = w.prismSegments[pi]
            if (ps.ownerId === a.id) continue
            if (modeMeta.friendlyFireOff && a.team && ps.ownerTeam && a.team === ps.ownerTeam) continue
            if (
              room.mode === 'batalha_turmas' &&
              normalizeSnakeTurma(a.turma) &&
              normalizeSnakeTurma(a.turma) === normalizeSnakeTurma(ps.ownerTurma)
            ) {
              continue
            }
            if (Math.hypot(a.x - ps.x, a.y - ps.y) < aHeadR + ps.r * 0.8) {
              const ownerSnake = allSimSnakes.find(sn => sn.id === ps.ownerId) || null
              handleElimination(a, ownerSnake, 'colidiu na Barreira Prisma!')
              break
            }
          }
        }
      }

      // Broadcast local state at 20Hz (compact deltas; full cosmetics every ~2s / 60 frames)
      if (w.frame % 3 === 0 && !player.isStaffSpectator) {
        const includeMeta = w.frame % 60 === 0 || w.frame <= 6
        realtimeRef.current?.broadcastState({
          id: w.localSnake.id,
          ...(includeMeta
            ? {
                name: w.localSnake.name,
                level: w.localSnake.level,
                turma: w.localSnake.turma,
                team: w.localSnake.team,
                avatarUrl: w.localSnake.avatarUrl,
                cosmetics,
              }
            : {}),
          x: Math.round(w.localSnake.x),
          y: Math.round(w.localSnake.y),
          angle: Number(w.localSnake.angle.toFixed(2)),
          mass: Math.round(w.localSnake.mass),
          boost: w.localSnake.boost,
          alive: w.localSnake.alive,
          kills: w.localSnake.kills,
          score: Math.round(w.localSnake.score),
          activePower: w.localSnake.activePower,
          frozen: w.localSnake.frozenTicks > 0,
          ts: Date.now(),
        })
      }

      // Update world + screen-space particles
      for (const p of w.particles) {
        if (!p.active) continue
        p.x += p.vx
        p.y += p.vy
        p.life -= p.decay
        if (p.life <= 0) p.active = false
      }
      for (const sp of w.screenParticles) {
        if (!sp.active) continue
        sp.x += sp.vx
        sp.y += sp.vy
        sp.life -= sp.decay
        if (sp.life <= 0) sp.active = false
      }

      // Smooth camera tracking (follows local snake or selected/fallback alive rival/bot when spectating)
      const followSnake = resolveSpectateTarget({
        localSnake: w.localSnake,
        spectateTargetId: w.spectateTargetId,
        remoteSnakes: remoteSnakeEntities,
        bots: w.bots,
      })
      if (!w.localSnake.alive && followSnake.id !== w.localSnake.id) {
        const selectedTarget =
          remoteSnakeEntities.find(r => r.id === w.spectateTargetId) ||
          w.bots.find(b => b.id === w.spectateTargetId)
        const targetGoneOrEliminated =
          !w.spectateTargetId ||
          !selectedTarget ||
          (room.mode === 'sobrevivencia' && !selectedTarget.alive)
        if (targetGoneOrEliminated) {
          w.spectateTargetId = followSnake.id
        }
      }
      w.camX += (followSnake.x - w.camX) * 0.14
      w.camY += (followSnake.y - w.camY) * 0.14
      const desiredZoom = getSnakeCameraZoom(followSnake.mass, Boolean(followSnake.boost))
      w.camZoom += (desiredZoom - w.camZoom) * 0.05
      latestRemoteSnakes = [...remoteSnakeEntities]
      latestRemoteSnakesRef.current = latestRemoteSnakes

      // Update React HUD selectively (~10Hz only when values change; leaderboard at ~3.3Hz)
      if (w.frame % 6 === 0) {
        const activeRemoteIds = new Set(remoteSnakeEntities.map(r => r.id))
        const departedSnakes =
          room.mode === 'sobrevivencia'
            ? Array.from(w.departedParticipants.values())
                .filter(d => d.id !== w.localSnake.id && !activeRemoteIds.has(d.id))
                .map(toDepartedSnakeEntity)
            : []
        const racers = sortSnakeRacers(
          [
            ...(player.isStaffSpectator ? [] : [w.localSnake]),
            ...w.bots.filter(b => !b.isClone && !b.isGoldenPinata),
            ...remoteSnakeEntities,
            ...departedSnakes,
          ],
          room.mode
        )
        const myRank = Math.max(1, racers.findIndex(r => r.id === w.localSnake.id) + 1)
        const spectatingId = !w.localSnake.alive && followSnake.id !== w.localSnake.id ? followSnake.id : ''
        const spectatedRank = spectatingId
          ? Math.max(1, racers.findIndex(r => r.id === spectatingId) + 1)
          : myRank

        if (w.frame % 18 === 0) {
          setLeaderboard(
            racers.slice(0, 5).map(r => ({
              id: r.id,
              name: r.name,
              level: r.level,
              mass: Math.round(r.mass),
              score: Math.round(r.score),
              kills: r.kills,
              isLocal: r.id === w.localSnake.id,
              isBot: r.isBot,
              alive: r.alive,
              leftMatch: Boolean(r.leftMatch),
              turma: r.turma,
              team: r.team,
              turretColor: r.skin.c1,
            }))
          )
          if (modeMeta.teamBased) {
            const standings = buildTeamStandings(room.mode, racers, w.localSnake)
            setTeamBoard(
              standings.slice(0, 4).map(st => ({
                label: st.label,
                score: st.score,
                kills: st.kills,
                color: st.color,
              }))
            )
          }
        }

        if (player.isStaffSpectator || !w.localSnake.alive || spectateMenuOpenRef.current) {
          if (w.frame % 18 === 0 || spectateMenuOpenRef.current) {
            setSpectatePlayers(
              racers
                .filter(r => r.id !== w.localSnake.id)
                .map(r => ({
                  id: r.id,
                  name: r.name,
                  level: r.level,
                  mass: Math.round(r.mass),
                  score: Math.round(r.score),
                  kills: r.kills,
                  isLocal: false,
                  isBot: r.isBot,
                  alive: r.alive,
                  leftMatch: Boolean(r.leftMatch),
                  turma: r.turma,
                  team: r.team,
                  turretColor: r.skin.c1,
                }))
            )
          }
        }

        const nextMass = Math.round(w.localSnake.mass)
        const nextScore = Math.round(w.localSnake.score)
        const nextTurbo = Math.round(w.turboEnergy)
        const nextTurboCd = Number((w.turboCooldownTicks / 60).toFixed(1))
        const nextPowerMs = Math.round((w.localSnake.powerTicks / 60) * 1000)
        const nextWeatherSec =
          w.weatherId !== 'normal' ? Math.max(0, Math.ceil((w.weatherEndFrame - w.frame) / 60)) : 0
        const nextStormPct = Math.max(18, Math.round((w.stormRadius / arenaWorldRadius) * 100))
        const activePinata = w.bots.find(b => b.alive && b.isGoldenPinata)
        const goldenPinataActive = Boolean(activePinata)
        const goldenPinataHp = activePinata ? Math.max(0, activePinata.pinataHp ?? GOLDEN_PINATA_MAX_HP) : 0
        const goldenPinataMaxHp = activePinata ? Math.max(1, activePinata.pinataMaxHp ?? GOLDEN_PINATA_MAX_HP) : GOLDEN_PINATA_MAX_HP
        const goldenPinataSkill = activePinata?.bossSkill ?? null
        const goldenPinataSkillPhase = activePinata?.bossSkillPhase ?? null
        const goldenPinataTreasury = activePinata ? Math.round(activePinata.bossTreasuryMass || 0) : 0
        const goldenPinataStunned = Boolean(activePinata && (activePinata.bossStunTicks || 0) > 0)
        const goldenPinataArmorPlates = activePinata ? Math.max(0, activePinata.bossArmorPlates || 0) : 0
        const goldenPinataMaxArmorPlates = activePinata ? Math.max(0, activePinata.bossMaxArmorPlates || 0) : 0
        const goldenPinataTier = activePinata ? (activePinata.bossArmorTier || 0) : 0
        const carriedKeys = getSnakeCarriedKeyCount(w.localSnake.id, w.arenaEvents)
        const chamberUnlocked = w.arenaEvents.cosmicChamber.socketedVariants.length
        const chamberOpen = w.arenaEvents.cosmicChamber.state === 'open'
        const trainActive = w.arenaEvents.gemTrains.length > 0
        const specialEvent = w.arenaEvents.activeSpecialEvent
        const hudSig = `${nextMass}:${nextScore}:${w.localSnake.kills}:${timeLeftSec}:${elapsedSec}:${nextStormPct}:${myRank}:${racers.length}:${nextTurbo}:${nextTurboCd}:${w.localSnake.boost ? 1 : 0}:${w.localSnake.activePower || ''}:${Math.ceil(nextPowerMs / 250)}:${w.localSnake.alive ? 1 : 0}:${spectatingId}:${Math.round(followSnake.mass)}:${followSnake.kills}:${w.weatherId}:${nextWeatherSec}:${w.localSnake.killStreak || 0}:${goldenPinataActive ? 1 : 0}:${goldenPinataHp}:${goldenPinataSkill || ''}:${goldenPinataSkillPhase || ''}:${goldenPinataTreasury}:${goldenPinataStunned ? 1 : 0}:${goldenPinataArmorPlates}:${goldenPinataTier}:${carriedKeys}:${chamberUnlocked}:${chamberOpen ? 1 : 0}:${trainActive ? 1 : 0}:${specialEvent || ''}`

        if (hudSig !== lastHudSignature) {
          lastHudSignature = hudSig
          setHudState(prev => ({
            ...prev,
            mass: nextMass,
            score: nextScore,
            widthScale: getSnakeWidthScale(w.localSnake.mass),
            kills: w.localSnake.kills,
            regicides: w.localSnake.regicides,
            timeLeftSec,
            elapsedSec,
            stormPct: nextStormPct,
            rank: player.isStaffSpectator ? spectatedRank : myRank,
            totalRacers: racers.length,
            turboEnergy: nextTurbo,
            turboCooldownSec: nextTurboCd,
            isBoosting: w.localSnake.boost,
            activePower: w.localSnake.activePower,
            powerRemainingMs: nextPowerMs,
            alive: w.localSnake.alive,
            spectatingId,
            spectatingName: !w.localSnake.alive ? followSnake.name : '',
            spectatingLevel: Math.max(1, Number(followSnake.level || 1)),
            spectatingMass: Math.round(followSnake.mass),
            spectatingWidthScale: getSnakeWidthScale(followSnake.mass),
            spectatingKills: followSnake.kills,
            spectatingRank: spectatedRank,
            spectatingIsBot: followSnake.isBot,
            spectatingTurma: followSnake.turma || '',
            spectatingTeam: followSnake.team || '',
            spectatingTurretColor: followSnake.skin.c1,
            weatherId: w.weatherId,
            weatherRemainingSec: nextWeatherSec,
            killStreak: w.localSnake.killStreak || 0,
            goldenPinataActive,
            goldenPinataHp,
            goldenPinataMaxHp,
            goldenPinataSkill,
            goldenPinataSkillPhase,
            goldenPinataTreasury,
            goldenPinataStunned,
            goldenPinataArmorPlates,
            goldenPinataMaxArmorPlates,
            goldenPinataTier,
            carriedKeys,
            chamberUnlocked,
            chamberOpen,
            trainActive,
            specialEvent,
          }))
        }
      }
    }

    const rafLoop = (nowTs: number) => {
      const wBefore = worldRef.current
      if (!wBefore || wBefore.finished) {
        rafIdRef.current = 0
        return
      }

      const elapsed = Math.min(80, Math.max(0, nowTs - lastFrameTime))
      lastFrameTime = nowTs

      if (introCountdownRef.current) {
        accumulator = 0
        wBefore.frame += 1
      } else {
        accumulator += elapsed

        let substeps = 0
        while (accumulator >= FIXED_STEP_MS && substeps < 4) {
          simulateTick()
          if (worldRef.current?.finished) break
          accumulator -= FIXED_STEP_MS
          substeps += 1
        }
        if (substeps === 4 && accumulator > FIXED_STEP_MS) {
          accumulator = 0
        }
      }

      const w = worldRef.current
      if (w) {
        const shouldRenderFrame =
          !document.hidden && (!introCountdownRef.current || !introRenderedOnce)
        if (shouldRenderFrame) {
          if (introCountdownRef.current) introRenderedOnce = true
          const activeVp =
            nowTs < viewportSyncUntilTs || w.frame % 60 === 0
              ? syncCanvasViewport()
              : viewportRef.current
          stepTouchSteerVisual(w.touchSteer, elapsed / FIXED_STEP_MS)
          renderRemoteSnakesBuf.length = 0
          for (let i = 0; i < w.bots.length; i++) renderRemoteSnakesBuf.push(w.bots[i])
          for (let i = 0; i < latestRemoteSnakes.length; i++) renderRemoteSnakesBuf.push(latestRemoteSnakes[i])
          const shakeFactor = w.camShakeTicks > 0 ? (w.camShakeTicks / 10) * w.camShakeIntensity : 0
          const shakeX = shakeFactor > 0 ? (Math.random() - 0.5) * 2 * shakeFactor : 0
          const shakeY = shakeFactor > 0 ? (Math.random() - 0.5) * 2 * shakeFactor : 0
          renderSnakeArena({
            ctx,
            miniCtx,
            hexPattern,
            width: activeVp.width,
            height: activeVp.height,
            camX: w.camX + shakeX,
            camY: w.camY + shakeY,
            camZoom: w.camZoom,
            worldRadius: arenaWorldRadius,
            stormRadius: w.stormRadius,
            frame: w.frame,
            localSnake: w.localSnake,
            remoteSnakes: renderRemoteSnakesBuf,
            orbs: w.orbs,
            bonusGems: w.bonusGems,
            powerCapsules: w.powerCapsules,
            mysteryBoxes: w.mysteryBoxes,
            boostPads: w.boostPads,
            mines: w.mines,
            megaCore: w.megaCore,
            megaCores: w.megaCores,
            frenzyZone: w.frenzyZone,
            hyperLanes: w.hyperLanes,
            bumperPillars: w.bumperPillars,
            acidClouds: w.acidClouds,
            armoredVaults: w.armoredVaults,
            trailBombs: w.trailBombs,
            prismSegments: w.prismSegments,
            heartLoots: w.heartLoots,
            thunderZones: w.thunderZones,
            vampireBeams: w.vampireBeams,
            wormholes: w.wormholes,
            polarityRepelZones: w.polarityRepelZones,
            shockwaveRings: w.shockwaveRings,
            floatingTexts: w.floatingTexts,
            weatherId: w.weatherId,
            arenaEvents: w.arenaEvents,
            particles: w.particles,
            screenParticles: w.screenParticles,
            localBoosting: w.localSnake.boost,
            showRivalCompass: room.mode === 'duelo_1v1',
            touchSteer: w.touchSteer,
            powerEffects: snakePowerEffects,
            megaCoreMassValue: elEff.megaCoreMass,
          })
        }
      }

      if (w && !w.finished) {
        rafIdRef.current = requestAnimationFrame(rafLoop)
      } else {
        rafIdRef.current = 0
      }
    }

    rafIdRef.current = requestAnimationFrame(rafLoop)

    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
        rafIdRef.current = 0
      }
      pointerDownTarget.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUpOrCancel)
      window.removeEventListener('pointercancel', onPointerUpOrCancel)
      window.removeEventListener('blur', onWindowBlurOrHidden)
      document.removeEventListener('visibilitychange', onWindowBlurOrHidden)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('orientationchange', handleOrientationChange)
      window.removeEventListener('pageshow', handleOrientationChange)
      window.visualViewport?.removeEventListener('resize', handleViewportChange)
      document.removeEventListener('visibilitychange', handleVisibilityViewportSync)
      if (orientationRafId) cancelAnimationFrame(orientationRafId)
      rotationTimers.forEach(clearTimeout)
      rotationTimers.clear()
      realtimeRef.current?.disconnect()
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
      if (phoenixTimerRef.current) clearTimeout(phoenixTimerRef.current)
      if (midasTimerRef.current) clearTimeout(midasTimerRef.current)
      if (bossCinematicTimerRef.current) clearTimeout(bossCinematicTimerRef.current)
      if (arenaEventCinematicTimerRef.current) clearTimeout(arenaEventCinematicTimerRef.current)
      if (lightningWhipTimerRef.current) clearTimeout(lightningWhipTimerRef.current)
      if (universalPowerTimerRef.current) clearTimeout(universalPowerTimerRef.current)
      if (comboMasterTimerRef.current) clearTimeout(comboMasterTimerRef.current)
      comboMasterQueueRef.current = []
      if (crateTimerRef.current) clearTimeout(crateTimerRef.current)
      if (touchHintTimerRef.current) clearTimeout(touchHintTimerRef.current)
    }
  }, [activatePowerNow, botDifficulty, botProfile, cosmetics, dismissTouchHint, finalizeMatch, matchDurationSec, modeMeta.friendlyFireOff, modeMeta.teamBased, player, powerPool, pushKillFeed, pushToast, room, triggerArenaEventCinematic, triggerBossCinematic, triggerEventFlash, triggerPhoenixExplosion, triggerUniversalPowerCinematic])

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }

  const turboOverheated = hudState.turboCooldownSec > 0
  const turboRingPct = turboOverheated
    ? Math.max(0, 100 - (hudState.turboCooldownSec / 6) * 100)
    : hudState.turboEnergy
  const turboCircumference = 2 * Math.PI * 30
  const turboDashOffset = turboCircumference * (1 - turboRingPct / 100)

  const isTimedMode = room.mode !== 'sobrevivencia'
  const clockSeconds = isTimedMode ? hudState.timeLeftSec : hudState.elapsedSec
  const isFinalCountdown = isTimedMode && hudState.timeLeftSec <= 30
  const isWarningCountdown = isTimedMode && hudState.timeLeftSec <= 60 && hudState.timeLeftSec > 30
  const timerProgressPct = isTimedMode
    ? Math.max(0, Math.min(100, (hudState.timeLeftSec / Math.max(1, matchDurationSec)) * 100))
    : hudState.stormPct

  const clockAccentBorder = isFinalCountdown
    ? 'border-rose-400/65 shadow-[0_14px_38px_-10px_rgba(244,63,94,0.6),inset_0_1px_0_rgba(255,255,255,0.16)]'
    : isWarningCountdown
      ? 'border-amber-400/50 shadow-[0_14px_38px_-10px_rgba(245,158,11,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]'
      : 'border-cyan-400/35 shadow-[0_14px_38px_-10px_rgba(6,182,212,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]'
  const clockDotClass = isFinalCountdown
    ? 'bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)] motion-safe:animate-pulse'
    : isWarningCountdown
      ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.85)]'
      : 'bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.85)]'
  const clockTextClass = isFinalCountdown
    ? 'text-rose-100 drop-shadow-[0_0_14px_rgba(244,63,94,0.6)]'
    : isWarningCountdown
      ? 'text-amber-100 drop-shadow-[0_0_14px_rgba(245,158,11,0.5)]'
      : 'text-white drop-shadow-[0_0_14px_rgba(34,211,238,0.5)]'
  const clockBarClass = isFinalCountdown
    ? 'bg-gradient-to-r from-rose-500 via-orange-400 to-amber-300'
    : isWarningCountdown
      ? 'bg-gradient-to-r from-amber-400 to-yellow-300'
      : 'bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400'

  const isSpectating = Boolean((player.isStaffSpectator || !hudState.alive) && !matchFinished)
  const aliveSpectatePlayers = useMemo(
    () => spectatePlayers.filter(p => p.alive),
    [spectatePlayers]
  )
  const leaderboardShortNames = useMemo(
    () => resolveSnakeShortNames(leaderboard, 13),
    [leaderboard]
  )
  const spectateShortNames = useMemo(
    () => resolveSnakeShortNames(spectatePlayers, 17),
    [spectatePlayers]
  )
  const shortPlayerDesktopName = useMemo(
    () => formatSnakeShortName(player.displayName, { maxLength: 18 }),
    [player.displayName]
  )
  const shortPlayerMobileName = useMemo(
    () => formatSnakeShortName(player.displayName, { maxLength: 14 }),
    [player.displayName]
  )
  const shortPlayerTurma = useMemo(
    () => formatSnakeShortTurma(player.turma, 12),
    [player.turma]
  )

  const selectSpectateTarget = useCallback(
    (targetId: string) => {
      const w = worldRef.current
      if (!w || !targetId) return
      w.spectateTargetId = targetId
      const matchedSummary = spectatePlayers.find(p => p.id === targetId)
      const matchedRemote = w.remotePlayers.get(targetId)?.packet
      const matchedBot = w.bots.find(b => b.id === targetId)
      const targetName = matchedSummary?.name || matchedRemote?.name || matchedBot?.name
      if (targetName) {
        const mass = matchedSummary?.mass ?? Math.round(matchedRemote?.mass ?? matchedBot?.mass ?? startingMass)
        const kills = matchedSummary?.kills ?? matchedRemote?.kills ?? matchedBot?.kills ?? 0
        const level = matchedSummary?.level ?? matchedRemote?.level ?? matchedBot?.level ?? 1
        const matchedRank = spectatePlayers.findIndex(p => p.id === targetId)
        setHudState(prev => ({
          ...prev,
          rank: player.isStaffSpectator && matchedRank >= 0 ? matchedRank + 1 : prev.rank,
          spectatingId: targetId,
          spectatingName: targetName,
          spectatingLevel: Math.max(1, Number(level || 1)),
          spectatingMass: mass,
          spectatingWidthScale: getSnakeWidthScale(mass),
          spectatingKills: kills,
          spectatingRank: matchedRank >= 0 ? matchedRank + 1 : prev.spectatingRank,
          spectatingIsBot: matchedSummary?.isBot ?? Boolean(matchedBot),
          spectatingTurma: matchedSummary?.turma || matchedRemote?.turma || matchedBot?.turma || '',
          spectatingTeam: matchedSummary?.team || matchedRemote?.team || matchedBot?.team || '',
          spectatingTurretColor:
            matchedSummary?.turretColor || matchedBot?.skin.c1 || prev.spectatingTurretColor,
        }))
      }
      setSpectateMenuOpen(false)
    },
    [player.isStaffSpectator, spectatePlayers, startingMass]
  )

  const cycleSpectateTarget = useCallback(
    (direction: 1 | -1) => {
      const w = worldRef.current
      const currentId = hudState.spectatingId || w?.spectateTargetId || null
      let candidates: Array<{ id: string; alive: boolean; isLocal?: boolean }> = spectatePlayers
      if (candidates.length === 0 && w) {
        const remotes = Array.from(w.remotePlayers.values()).map(r => ({
          id: r.packet.id,
          alive: r.packet.alive,
          isLocal: false,
        }))
        const bots = w.bots
          .filter(b => !b.isClone && !b.isGoldenPinata)
          .map(b => ({ id: b.id, alive: b.alive, isLocal: false }))
        candidates = [...remotes, ...bots]
      }
      const nextId = pickAdjacentSpectateTargetId(candidates, currentId, direction)
      if (nextId) {
        selectSpectateTarget(nextId)
      }
    },
    [hudState.spectatingId, selectSpectateTarget, spectatePlayers]
  )

  useEffect(() => {
    if (matchFinished || !isSpectating) {
      setSpectateMenuOpen(false)
    }
  }, [isSpectating, matchFinished])

  useEffect(() => {
    if (!isSpectating || introCountdownActive || matchFinished) return

    const onSpectatorPointerDown = (e: PointerEvent) => {
      if (!spectateMenuOpen) return
      const target = e.target instanceof Node ? e.target : null
      if (target && spectateBarRef.current?.contains(target)) return
      setSpectateMenuOpen(false)
    }

    const onSpectatorKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && spectateMenuOpen) {
        e.preventDefault()
        setSpectateMenuOpen(false)
        spectateTriggerRef.current?.focus()
        return
      }
      if (leaveConfirmRef.current || spectateMenuOpen) return
      const activeTag = document.activeElement?.tagName?.toLowerCase()
      if (activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select') return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        cycleSpectateTarget(-1)
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        cycleSpectateTarget(1)
      }
    }

    document.addEventListener('pointerdown', onSpectatorPointerDown)
    window.addEventListener('keydown', onSpectatorKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onSpectatorPointerDown)
      window.removeEventListener('keydown', onSpectatorKeyDown)
    }
  }, [cycleSpectateTarget, introCountdownActive, isSpectating, matchFinished, spectateMenuOpen])

  const handleLeaveClick = () => {
    if (player.isStaffSpectator) {
      handleLeaveRoomOnly()
    } else {
      setLeaveConfirmOpen(true)
    }
  }

  return (
    <div
      ref={arenaRootRef}
      style={!matchFinished ? { WebkitUserSelect: 'none', WebkitTouchCallout: 'none' } : undefined}
      className={cn(
        'relative w-full h-[100dvh] overflow-hidden bg-slate-950 select-none',
        matchFinished ? 'touch-auto' : 'touch-none overscroll-none'
      )}
    >
      {/* Main 60FPS Arena Canvas */}
      <canvas
        ref={canvasRef}
        onContextMenu={e => e.preventDefault()}
        className="absolute inset-0 block w-full h-full cursor-crosshair touch-none"
      />

      {/* Full-screen Power Cinematics + Modern Simplified Power HUD */}
      <SnakePowerCinematicOverlay
        activePower={hudState.activePower}
        powerRemainingMs={hudState.powerRemainingMs}
        powerActivationSeq={powerActivationSeq}
        whipSurgeSeq={whipSurgeSeq}
        toast={powerToast}
        localBoosting={hudState.isBoosting}
        weatherId={hudState.weatherId}
        weatherRemainingSec={hudState.weatherRemainingSec}
        weatherSeq={weatherSeq}
        killStreak={hudState.killStreak}
        eventFlash={eventFlash}
        phoenixExplosion={phoenixExplosion}
        midasCinematic={midasCinematic}
        bossCinematic={bossCinematic}
        lightningWhipCinematic={lightningWhipCinematic}
        universalPowerCinematic={universalPowerCinematic}
        comboMasterCinematic={comboMasterCinematic}
        powerEffects={snakePowerEffects}
      />

      {/* Full-Screen Cinematic Overlay for Arena Events (Train, Cosmic Chamber, UFOs, Meteors) */}
      <SnakeArenaEventCinematic cinematic={arenaEventCinematic} />

      {/* Full-Screen Cinematic Pre-Match Countdown (3 · 2 · 1 · VAI!) */}
      {introCountdownActive && !matchFinished && (
        <SnakeStartCountdownCinematic
          active
          modeMeta={modeMeta}
          roomTitle={room.title}
          roomCode={room.code}
          botCount={effectiveBotCount}
          botDifficultyLabel={SNAKE_BOT_DIFFICULTIES[botDifficulty]?.label}
          powersEnabled={powersEnabledInRoom}
          powerPool={powerPool}
          player={player}
          cosmetics={cosmetics}
          onComplete={handleIntroCountdownComplete}
        />
      )}

      {/* Unified Non-Overlapping Responsive Top HUD */}
      <div
        className={cn(
          'fixed inset-x-0 top-0 z-30 pointer-events-none pl-[max(0.625rem,env(safe-area-inset-left,0px))] pr-[max(0.625rem,env(safe-area-inset-right,0px))] pt-[max(0.625rem,env(safe-area-inset-top,0px))] md:pl-[max(1rem,env(safe-area-inset-left,0px))] md:pr-[max(1rem,env(safe-area-inset-right,0px))] md:pt-3.5 [@media(max-height:520px)]:pt-[max(0.45rem,env(safe-area-inset-top,0px))] transition-opacity duration-300',
          introCountdownActive && 'opacity-0'
        )}
      >
        <div className="mx-auto w-full grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,264px)_1fr_minmax(0,238px)] lg:grid-cols-[minmax(0,340px)_1fr_minmax(0,268px)] items-start gap-2 md:gap-3">
          {/* MOBILE ROW 1 (< md): Unified Command Bar (Identity + Clock + Controls) */}
          <div className="col-span-full md:hidden pointer-events-auto relative overflow-hidden rounded-2xl bg-slate-950/92 border border-white/15 px-2.5 py-2 shadow-[0_14px_34px_-10px_rgba(2,6,23,0.92),inset_0_1px_0_rgba(255,255,255,0.14)]">
            <div
              aria-hidden="true"
              className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-cyan-400/80 via-violet-400/70 to-fuchsia-400/70"
            />
            <div className="flex items-center justify-between gap-2">
              {/* Left: Avatar + Name + Level/Rank Badges */}
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="shrink-0 rounded-full p-0.5 bg-gradient-to-br from-cyan-400/70 via-sky-500/45 to-violet-500/70 shadow-[0_0_12px_rgba(34,211,238,0.25)]">
                  <AvatarComposer
                    avatarUrl={player.avatarUrl || '/play/avatars/default-impacto.png'}
                    backgroundUrl={player.backgroundUrl}
                    borderUrl={player.borderUrl}
                    size="sm"
                    className="w-8 h-8"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <h2
                    title={player.displayName}
                    className="text-xs font-black text-white truncate tracking-tight leading-tight"
                  >
                    {shortPlayerMobileName}
                  </h2>
                  <div className="mt-0.5 flex items-center gap-1 flex-wrap">
                    {player.isStaffSpectator ? (
                      <>
                        <span className="inline-flex items-center rounded-md bg-amber-400/20 border border-amber-300/45 text-amber-200 text-[9px] font-black px-1.5 py-0.5 leading-none">
                          Espectador
                        </span>
                        {hudState.spectatingId && (
                          <span className="inline-flex items-center rounded-md bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-[9px] font-black px-1.5 py-0.5 leading-none tabular-nums">
                            #{hudState.spectatingRank}/{hudState.totalRacers}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="inline-flex items-center rounded-md bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-[9px] font-black px-1.5 py-0.5 leading-none">
                          Nv.{player.level}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-md px-1.5 py-0.5 text-[9px] font-black tabular-nums leading-none border',
                            hudState.rank === 1
                              ? 'bg-amber-400/20 text-amber-200 border-amber-300/45'
                              : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35'
                          )}
                        >
                          #{hudState.rank}/{hudState.totalRacers}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Center: Compact Match Clock (or Survival Zone Pill without clock) */}
              {isTimedMode ? (
                <div
                  role="timer"
                  aria-live="off"
                  aria-label={`Tempo restante ${formatTimer(clockSeconds)}`}
                  className={cn(
                    'relative shrink-0 overflow-hidden rounded-xl bg-slate-900/90 border px-2.5 py-1.5 transition-colors duration-300',
                    clockAccentBorder
                  )}
                >
                  <div className="flex items-center gap-1.5">
                    <span aria-hidden="true" className={cn('w-1.5 h-1.5 rounded-full shrink-0', clockDotClass)} />
                    <Clock
                      size={13}
                      aria-hidden="true"
                      className={cn(
                        'hidden min-[380px]:block shrink-0',
                        isFinalCountdown ? 'text-rose-300' : isWarningCountdown ? 'text-amber-300' : 'text-cyan-300'
                      )}
                    />
                    <span className={cn('text-sm min-[400px]:text-base font-black tracking-[0.04em] tabular-nums leading-none', clockTextClass)}>
                      {formatTimer(clockSeconds)}
                    </span>
                  </div>
                  <div aria-hidden="true" className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10">
                    <div className={cn('h-full transition-[width] duration-300 ease-linear', clockBarClass)} style={{ width: `${timerProgressPct}%` }} />
                  </div>
                </div>
              ) : (
                <div className="relative shrink-0 overflow-hidden rounded-xl bg-amber-500/15 border border-amber-400/40 px-2.5 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="text-xs">👑</span>
                    <span className="text-[11px] font-black text-amber-200 tabular-nums leading-none">
                      ZONA {hudState.stormPct}%
                    </span>
                  </div>
                  <div aria-hidden="true" className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10">
                    <div className="h-full bg-amber-400 transition-[width] duration-300 ease-linear" style={{ width: `${hudState.stormPct}%` }} />
                  </div>
                </div>
              )}

              {/* Right: Audio & Exit Controls */}
              <div className="flex items-center gap-1.5 shrink-0">
                {snakeMusicEnabled && (
                  <button
                    type="button"
                    onClick={musicMutedToggle}
                    aria-label={musicMuted || muted ? 'Ativar música de fundo' : 'Silenciar música de fundo'}
                    title={musicMuted || muted ? 'Ativar música de fundo' : 'Silenciar apenas a música'}
                    className={cn(
                      "relative w-9 h-9 min-[375px]:w-10 min-[375px]:h-10 rounded-xl border flex items-center justify-center cursor-pointer transition after:content-[''] after:absolute after:-inset-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300",
                      musicMuted || muted
                        ? 'bg-white/[0.04] hover:bg-white/[0.1] border-white/10 text-slate-500'
                        : 'bg-cyan-500/18 hover:bg-cyan-500/28 border-cyan-400/35 text-cyan-200'
                    )}
                  >
                    <Music size={15} />
                    {(musicMuted || muted) && (
                      <span aria-hidden="true" className="absolute w-5 h-[1.5px] bg-slate-400 rotate-45 rounded-full" />
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={mutedToggle}
                  aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                  className="relative w-9 h-9 min-[375px]:w-10 min-[375px]:h-10 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer transition after:content-[''] after:absolute after:-inset-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                >
                  {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>
                <button
                  type="button"
                  onClick={handleLeaveClick}
                  aria-label="Sair da sala"
                  title="Sair da sala (a sala e o tempo continuam ativos)"
                  className="relative w-9 h-9 min-[375px]:w-10 min-[375px]:h-10 rounded-xl bg-rose-500/18 hover:bg-rose-500/32 border border-rose-400/35 text-rose-200 flex items-center justify-center cursor-pointer transition after:content-[''] after:absolute after:-inset-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
                >
                  <LogOut size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* LEFT COLUMN (Mobile Row 2 Left | Desktop Col 1 Row 1): Player Telemetry + Kill Feed */}
          <div className="col-start-1 row-start-2 md:row-start-1 flex flex-col gap-1.5 md:gap-2 min-w-0">
            <article
              aria-label="Painel de status do jogador"
              className="pointer-events-auto relative overflow-hidden rounded-2xl bg-slate-950/90 border border-white/15 p-2 md:p-3 [@media(max-height:520px)]:p-2 shadow-[0_18px_42px_-12px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(255,255,255,0.14)]"
            >
              {/* Subtle luminous top accent edge */}
              <div
                aria-hidden="true"
                className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-cyan-400/80 via-violet-400/70 to-fuchsia-400/70"
              />

              {/* Desktop Identity Header (hidden on mobile because Row 1 Command Bar displays it) */}
              <header className="hidden md:flex items-center gap-2.5 mb-2.5 pb-2.5 [@media(max-height:520px)]:mb-1.5 [@media(max-height:520px)]:pb-1.5 border-b border-white/10">
                <div className="shrink-0 rounded-full p-0.5 bg-gradient-to-br from-cyan-400/70 via-sky-500/45 to-violet-500/70 shadow-[0_0_16px_rgba(34,211,238,0.28)]">
                  <AvatarComposer
                    avatarUrl={player.avatarUrl || '/play/avatars/default-impacto.png'}
                    backgroundUrl={player.backgroundUrl}
                    borderUrl={player.borderUrl}
                    size="sm"
                    className="w-11 h-11 [@media(max-height:520px)]:w-8 [@media(max-height:520px)]:h-8"
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <h2
                    title={player.displayName}
                    className="text-sm font-black text-white truncate tracking-tight leading-tight"
                  >
                    {shortPlayerDesktopName}
                  </h2>
                  <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                    {player.isStaffSpectator ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-400/20 border border-amber-300/45 text-amber-200 text-[10px] font-black px-1.5 py-0.5 leading-none">
                          <Eye size={10} aria-hidden="true" />
                          Docente / Espectador
                        </span>
                        {hudState.spectatingId && (
                          <span
                            className={cn(
                              'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none border',
                              hudState.spectatingRank === 1
                                ? 'bg-amber-400/20 text-amber-200 border-amber-300/45'
                                : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35'
                            )}
                          >
                            #{hudState.spectatingRank}/{hudState.totalRacers}
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="inline-flex items-center rounded-md bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 leading-none shadow-sm">
                          Nv.{player.level}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-black tabular-nums leading-none border',
                            hudState.rank === 1
                              ? 'bg-amber-400/20 text-amber-200 border-amber-300/45'
                              : 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35'
                          )}
                        >
                          #{hudState.rank}/{hudState.totalRacers}
                        </span>
                        {shortPlayerTurma && (
                          <span
                            title={player.turma}
                            className="hidden lg:inline-flex items-center rounded-md bg-white/[0.06] border border-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-300 leading-none truncate max-w-[108px]"
                          >
                            {shortPlayerTurma}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {snakeMusicEnabled && (
                    <button
                      type="button"
                      onClick={musicMutedToggle}
                      aria-label={musicMuted || muted ? 'Ativar música de fundo' : 'Silenciar música de fundo'}
                      title={musicMuted || muted ? 'Ativar música de fundo' : 'Silenciar apenas a música'}
                      className={cn(
                        'relative w-8 h-8 rounded-xl border flex items-center justify-center cursor-pointer transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300',
                        musicMuted || muted
                          ? 'bg-white/[0.04] hover:bg-white/[0.1] border-white/10 text-slate-500'
                          : 'bg-cyan-500/18 hover:bg-cyan-500/28 border-cyan-400/35 text-cyan-200'
                      )}
                    >
                      <Music size={14} />
                      {(musicMuted || muted) && (
                        <span aria-hidden="true" className="absolute w-4 h-[1.5px] bg-slate-400 rotate-45 rounded-full" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={mutedToggle}
                    aria-label={muted ? 'Ativar som' : 'Silenciar som'}
                    className="w-8 h-8 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/12 text-slate-200 flex items-center justify-center cursor-pointer transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                  >
                    {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>

                  <button
                    type="button"
                    onClick={handleLeaveClick}
                    aria-label="Sair da sala"
                    title="Sair da sala (a sala e o tempo continuam ativos)"
                    className="w-8 h-8 rounded-xl bg-rose-500/18 hover:bg-rose-500/32 border border-rose-400/35 text-rose-200 flex items-center justify-center cursor-pointer transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
                  >
                    <LogOut size={15} />
                  </button>
                </div>
              </header>

              {/* Mobile Compact Mode & Status Row */}
              <div className="flex md:hidden items-center justify-between gap-1.5 mb-1.5 pb-1.5 border-b border-white/10">
                <span className="inline-flex items-center gap-1 text-[10px] font-black text-slate-200 truncate min-w-0">
                  <span aria-hidden="true">{modeMeta.emoji}</span>
                  <span className="truncate">{modeMeta.name}</span>
                </span>
                {room.mode === 'sobrevivencia' ? (
                  <span className="inline-flex items-center rounded-md bg-amber-500/18 border border-amber-400/35 px-1.5 py-0.5 text-[9px] font-black text-amber-200 tabular-nums shrink-0">
                    ZONA {hudState.stormPct}%
                  </span>
                ) : room.mode === 'contra_tempo' && isFinalCountdown ? (
                  <span className="inline-flex items-center rounded-md bg-rose-500/25 border border-rose-400/50 px-1.5 py-0.5 text-[9px] font-black text-rose-100 tracking-wider shrink-0">
                    FRENESI 2×
                  </span>
                ) : room.code ? (
                  <span className="inline-flex items-center rounded-md bg-amber-400/12 border border-amber-300/30 px-1.5 py-0.5 text-[9px] font-black text-amber-200 tabular-nums shrink-0">
                    PIN {room.code}
                  </span>
                ) : null}
              </div>

              {player.isStaffSpectator && hudState.spectatingName && (
                <div className="hidden md:flex items-center justify-between gap-1.5 mb-1.5 text-[10px] font-bold text-amber-200/95">
                  <span className="flex items-center gap-1.5 min-w-0 truncate">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: hudState.spectatingTurretColor }}
                    />
                    <span className="truncate">
                      {formatSnakeShortName(hudState.spectatingName, { maxLength: 16 })}
                    </span>
                  </span>
                  <span className="text-[9px] font-black text-amber-300 shrink-0">
                    Nv.{hudState.spectatingLevel}
                  </span>
                </div>
              )}

              {/* 3-Metric Telemetry Grid */}
              <dl className="grid grid-cols-3 gap-1 md:gap-1.5">
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-1.5 py-1 md:px-2.5 md:py-1.5 min-w-0">
                  <dt className="text-[8px] min-[400px]:text-[9px] font-black uppercase tracking-wider md:tracking-widest text-slate-400 truncate">
                    Massa
                  </dt>
                  <dd className="mt-0.5 text-xs min-[400px]:text-sm font-black text-cyan-300 tabular-nums leading-tight truncate">
                    {player.isStaffSpectator && hudState.spectatingId ? hudState.spectatingMass : hudState.mass}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-1.5 py-1 md:px-2.5 md:py-1.5 min-w-0">
                  <dt className="text-[8px] min-[400px]:text-[9px] font-black uppercase tracking-wider md:tracking-widest text-slate-400 truncate">
                    Largura
                  </dt>
                  <dd className="mt-0.5 text-xs min-[400px]:text-sm font-black text-violet-300 tabular-nums leading-tight truncate">
                    {(player.isStaffSpectator && hudState.spectatingId
                      ? hudState.spectatingWidthScale
                      : hudState.widthScale
                    ).toFixed(1)}×
                  </dd>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/[0.07] px-1.5 py-1 md:px-2.5 md:py-1.5 min-w-0">
                  <dt className="text-[8px] min-[400px]:text-[9px] font-black uppercase tracking-wider md:tracking-widest text-slate-400 truncate">
                    Abates
                  </dt>
                  <dd className="mt-0.5 text-xs min-[400px]:text-sm font-black text-rose-300 tabular-nums leading-tight flex items-center gap-1 truncate">
                    <Swords size={11} aria-hidden="true" className="shrink-0" />
                    <span>
                      {player.isStaffSpectator && hudState.spectatingId ? hudState.spectatingKills : hudState.kills}
                    </span>
                  </dd>
                </div>
              </dl>
            </article>

            {/* Kill-Feed (strictly bounded inside left column so it never overlaps leaderboard) */}
            {killFeed.length > 0 && (
              <div className="flex flex-col gap-1 pointer-events-none min-w-0">
                {killFeed.map((kf, idx) => (
                  <div
                    key={kf.id}
                    className={cn(
                      'rounded-xl bg-slate-950/88 border border-white/10 px-2 py-1 md:px-2.5 md:py-1.5 text-[10px] font-bold text-slate-100 w-full truncate shadow-lg',
                      idx >= 2 && 'hidden [@media(min-width:768px)_and_(min-height:521px)]:block'
                    )}
                    style={{ borderLeft: `3px solid ${kf.color}` }}
                  >
                    {kf.text}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* DESKTOP ONLY CENTER CLOCK (or Survival Status Banner without clock) */}
          <div
            role={isTimedMode ? 'timer' : undefined}
            aria-live="off"
            aria-label={isTimedMode ? `Tempo restante ${formatTimer(clockSeconds)}` : 'Modo Sobrevivência sem limite de tempo'}
            className="hidden md:flex md:col-start-2 md:row-start-1 md:justify-self-center pointer-events-none flex-col items-center"
          >
            <div
              className={cn(
                'relative overflow-hidden rounded-2xl bg-slate-950/92 border px-4 py-2 [@media(max-height:520px)]:px-3 [@media(max-height:520px)]:py-1.5 shadow-2xl transition-colors duration-300',
                isTimedMode
                  ? clockAccentBorder
                  : 'border-amber-400/45 shadow-[0_14px_38px_-10px_rgba(245,158,11,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]'
              )}
            >
              <div className="flex items-center gap-3 [@media(max-height:520px)]:gap-2">
                <span className="hidden lg:inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] border border-white/10 px-2.5 py-1 text-[11px] font-black text-slate-100 shrink-0">
                  <span aria-hidden="true">{modeMeta.emoji}</span>
                  <span>{modeMeta.name}</span>
                </span>

                {isTimedMode ? (
                  <div className="flex items-center gap-2 px-0.5">
                    <span aria-hidden="true" className={cn('w-2 h-2 rounded-full shrink-0', clockDotClass)} />
                    <Clock
                      size={16}
                      aria-hidden="true"
                      className={cn(
                        'shrink-0',
                        isFinalCountdown ? 'text-rose-300' : isWarningCountdown ? 'text-amber-300' : 'text-cyan-300'
                      )}
                    />
                    <span className={cn('text-2xl [@media(max-height:520px)]:text-lg font-black tracking-[0.06em] tabular-nums leading-none', clockTextClass)}>
                      {formatTimer(clockSeconds)}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-0.5">
                    <span aria-hidden="true" className="w-2 h-2 rounded-full shrink-0 bg-amber-400 animate-pulse" />
                    <span className="text-sm [@media(max-height:520px)]:text-xs font-black tracking-wide text-amber-200 leading-none">
                      Sem limite de tempo
                    </span>
                  </div>
                )}

                {room.mode === 'sobrevivencia' ? (
                  <span className="inline-flex items-center rounded-xl bg-amber-500/15 border border-amber-400/35 px-2 py-1 text-[10px] font-black text-amber-200 tabular-nums shrink-0">
                    ZONA {hudState.stormPct}%
                  </span>
                ) : room.mode === 'contra_tempo' && isFinalCountdown ? (
                  <span className="inline-flex items-center rounded-xl bg-rose-500/25 border border-rose-400/50 px-2 py-1 text-[10px] font-black text-rose-100 tracking-wider shrink-0">
                    FRENESI 2×
                  </span>
                ) : room.code ? (
                  <span className="inline-flex items-center rounded-xl bg-amber-400/12 border border-amber-300/30 px-2 py-1 text-[10px] font-black text-amber-200 tabular-nums shrink-0">
                    PIN {room.code}
                  </span>
                ) : null}
              </div>

              <div aria-hidden="true" className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-white/10">
                <div className={cn('h-full transition-[width] duration-300 ease-linear', clockBarClass)} style={{ width: `${timerProgressPct}%` }} />
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN (Mobile Row 2 Right | Desktop Col 3 Row 1): Leaderboard + Minimap */}
          <div className="col-start-2 row-start-2 md:col-start-3 md:row-start-1 md:justify-self-end flex flex-col items-end gap-2 md:gap-2.5 [@media(max-height:520px)]:gap-1.5 min-w-0">
            <div className="pointer-events-auto w-[166px] min-[390px]:w-[186px] min-[430px]:w-[202px] md:w-full rounded-2xl bg-slate-950/90 border border-white/15 p-2 md:p-3 [@media(max-height:520px)]:p-2 shadow-[0_18px_42px_-12px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(255,255,255,0.14)] space-y-1.5 [@media(max-height:520px)]:space-y-1">
              <div className="flex items-center justify-between gap-1 text-[10px] font-black uppercase tracking-wider text-slate-400">
                <span className="flex items-center gap-1 min-w-0 truncate">
                  <Crown size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="truncate md:hidden">Ranking</span>
                  <span className="hidden md:inline truncate">Ranking Arena</span>
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-emerald-300 tabular-nums">
                    {hudState.onlinePeers} <span className="hidden md:inline">online</span>
                    <span className="md:hidden">on</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileLeaderboardExpanded(v => !v)}
                    aria-expanded={mobileLeaderboardExpanded}
                    aria-label={mobileLeaderboardExpanded ? 'Mostrar menos posições no ranking' : 'Expandir top 5 do ranking'}
                    className="relative flex [@media(min-width:768px)_and_(min-height:521px)]:hidden w-7 h-7 -my-1 -mr-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] border border-white/12 text-slate-200 items-center justify-center cursor-pointer transition after:content-[''] after:absolute after:-inset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                  >
                    {mobileLeaderboardExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                {leaderboard.map((entry, idx) => {
                  const isFollowed = isSpectating && entry.id === hudState.spectatingId
                  const canSelectEntry = isSpectating && !entry.isLocal && entry.alive
                  const isSurvivalEliminated = room.mode === 'sobrevivencia' && !entry.alive
                  const resolvedName = leaderboardShortNames.get(entry.id)
                  const shortName = resolvedName?.shortName ?? formatSnakeShortName(entry.name, { maxLength: 13 })
                  const isBotEntry = resolvedName?.isBot ?? entry.isBot
                  const rowContent = (
                    <>
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="w-4 md:w-5 text-[10px] font-black text-slate-400 tabular-nums shrink-0">
                          {idx === 0 ? '👑' : `${idx + 1}.`}
                        </span>
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ background: entry.turretColor }}
                        />
                        <span title={entry.name} className="truncate">
                          {shortName}
                        </span>
                        {isBotEntry && (
                          <span
                            aria-label="Bot"
                            className="shrink-0 rounded bg-slate-800/95 border border-white/12 px-1 py-[1px] text-[7.5px] font-black uppercase tracking-wider text-slate-300 leading-none"
                          >
                            BOT
                          </span>
                        )}
                        {isSurvivalEliminated && (
                          <span
                            title={entry.leftMatch ? 'Morto e saiu da partida' : 'Eliminado'}
                            className="shrink-0 rounded bg-rose-500/20 border border-rose-400/35 px-1 py-[1px] text-[8px] font-black text-rose-200 leading-none"
                          >
                            {entry.leftMatch ? 'Saiu' : '💀'}
                          </span>
                        )}
                        <span className="hidden md:inline text-[9px] font-black text-amber-300/90 shrink-0 tabular-nums">
                          Nv.{entry.level}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 md:gap-1.5 shrink-0 tabular-nums text-[10px]">
                        {isFollowed && (
                          <Eye size={11} aria-hidden="true" className="text-amber-300 shrink-0" />
                        )}
                        <span
                          className={cn(
                            'text-rose-300 font-bold',
                            mobileLeaderboardExpanded ? 'inline' : 'hidden md:inline'
                          )}
                        >
                          {entry.kills}⚔
                        </span>
                        <span className="font-black text-cyan-200">
                          {room.mode === 'contra_tempo' ? entry.score : entry.mass}
                        </span>
                      </div>
                    </>
                  )

                  if (isSpectating && !entry.isLocal) {
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        disabled={!canSelectEntry}
                        aria-pressed={isFollowed}
                        aria-label={`Acompanhar ${entry.name}`}
                        onClick={() => canSelectEntry && selectSpectateTarget(entry.id)}
                        className={cn(
                          'w-full min-h-[28px] [@media(max-height:520px)]:min-h-[22px] items-center justify-between gap-1.5 md:gap-2 rounded-lg px-1.5 py-0.5 md:px-2 md:py-1 [@media(max-height:520px)]:py-0.5 text-[11px] text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-300',
                          idx >= 3 && !mobileLeaderboardExpanded
                            ? 'hidden [@media(min-width:768px)_and_(min-height:521px)]:flex'
                            : 'flex',
                          isFollowed
                            ? 'bg-amber-400/20 border border-amber-300/50 text-white font-black shadow-[0_0_16px_rgba(251,191,36,0.2)]'
                            : canSelectEntry
                              ? 'text-slate-200 hover:bg-white/[0.1] border border-transparent cursor-pointer'
                              : 'text-slate-400 opacity-65 border border-transparent cursor-not-allowed'
                        )}
                      >
                        {rowContent}
                      </button>
                    )
                  }

                  return (
                    <div
                      key={entry.id}
                      className={cn(
                        'items-center justify-between gap-1.5 md:gap-2 rounded-lg px-1.5 py-0.5 md:px-2 md:py-1 [@media(max-height:520px)]:py-0.5 text-[11px]',
                        idx >= 3 && !mobileLeaderboardExpanded
                          ? 'hidden [@media(min-width:768px)_and_(min-height:521px)]:flex'
                          : 'flex',
                        entry.isLocal
                          ? 'bg-cyan-500/20 border border-cyan-400/40 text-white font-black'
                          : isSurvivalEliminated
                            ? 'text-slate-400 opacity-75'
                            : 'text-slate-200'
                      )}
                    >
                      {rowContent}
                    </div>
                  )
                })}
              </div>

              {teamBoard.length > 0 && (
                <div className="pt-1.5 border-t border-white/10 space-y-1">
                  <div className="text-[9px] font-black uppercase tracking-wider text-slate-400">Placar Coletivo</div>
                  <div className="grid grid-cols-2 gap-1">
                    {teamBoard.map(tb => (
                      <div
                        key={tb.label}
                        className="rounded-lg bg-white/5 border border-white/10 px-1.5 py-0.5 md:px-2 md:py-1 text-[9px] md:text-[10px] flex items-center justify-between gap-1"
                      >
                        <span className="font-bold text-slate-200 truncate">{tb.label}</span>
                        <span className="font-black text-cyan-300 tabular-nums shrink-0">{tb.score}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Circular Radar Minimap (single mounted canvas across all viewports) */}
            <div
              className={cn(
                'relative rounded-full p-1 bg-slate-950/90 border transition-all duration-300',
                hudState.goldenPinataActive
                  ? 'border-amber-300/95 shadow-[0_0_26px_rgba(250,204,21,0.68),0_12px_28px_-8px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(254,240,138,0.45)]'
                  : 'border-white/15 shadow-[0_12px_28px_-8px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(255,255,255,0.12)]'
              )}
            >
              {hudState.goldenPinataActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-0.5 rounded-full border border-amber-300/80 animate-pulse"
                />
              )}
              <canvas
                ref={miniCanvasRef}
                width={104}
                height={104}
                className="relative block rounded-full w-[76px] h-[76px] min-[400px]:w-[84px] min-[400px]:h-[84px] md:w-[104px] md:h-[104px] [@media(max-height:520px)]:w-[72px] [@media(max-height:520px)]:h-[72px]"
              />
              {hudState.goldenPinataActive && (
                <div className="pointer-events-none absolute -bottom-2.5 left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-0.5">
                  <span className="whitespace-nowrap rounded-full bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400 px-1.5 py-[1px] text-[8px] font-black uppercase tracking-wider text-slate-950 shadow-[0_0_12px_rgba(250,204,21,0.9)] animate-pulse">
                    👑 CHEFÃO {hudState.goldenPinataHp}/{hudState.goldenPinataMaxHp}
                    {hudState.goldenPinataArmorPlates > 0 ? ` • 🛡️${hudState.goldenPinataArmorPlates}` : ''}
                    {hudState.goldenPinataTreasury >= 6 ? ` • 🪙+${hudState.goldenPinataTreasury}` : ''}
                  </span>
                  {(hudState.goldenPinataStunned ||
                    (hudState.goldenPinataSkill &&
                      (hudState.goldenPinataSkillPhase === 'telegraph' ||
                        hudState.goldenPinataSkillPhase === 'active'))) && (
                    <span
                      className={cn(
                        'whitespace-nowrap rounded-full px-1.5 py-[1px] text-[7.5px] font-black uppercase tracking-wider text-white border shadow-md',
                        hudState.goldenPinataStunned
                          ? 'bg-sky-500/95 border-cyan-200'
                          : 'bg-slate-950/95 border-amber-300/80'
                      )}
                    >
                      {hudState.goldenPinataStunned
                        ? '💫 ATORDOADO!'
                        : hudState.goldenPinataSkill
                          ? `${SNAKE_BOSS_SKILL_META[hudState.goldenPinataSkill].icon} ${
                              hudState.goldenPinataSkillPhase === 'telegraph'
                                ? 'PREPARANDO'
                                : SNAKE_BOSS_SKILL_META[hudState.goldenPinataSkill].label
                            }`
                          : ''}
                    </span>
                  )}
                </div>
              )}
            </div>
            {(hudState.carriedKeys > 0 ||
              hudState.chamberUnlocked > 0 ||
              hudState.chamberOpen ||
              hudState.trainActive ||
              hudState.specialEvent) && (
              <div className="mt-1.5 flex flex-col items-end gap-1 pointer-events-none">
                {(hudState.carriedKeys > 0 || hudState.chamberUnlocked > 0 || hudState.chamberOpen) && (
                  <span className="whitespace-nowrap rounded-full bg-slate-950/90 border border-fuchsia-400/50 px-2 py-0.5 text-[9px] font-black text-fuchsia-200 shadow-md">
                    {hudState.chamberOpen
                      ? '👑 CÂMARA ABERTA!'
                      : `🗝️ Câmara ${hudState.chamberUnlocked}/3${hudState.carriedKeys > 0 ? ` • Você: ${hudState.carriedKeys}` : ''}`}
                  </span>
                )}
                {hudState.trainActive && (
                  <span className="whitespace-nowrap rounded-full bg-slate-950/90 border border-sky-400/55 px-2 py-0.5 text-[9px] font-black text-sky-200 shadow-md animate-pulse">
                    🚂 Trem de Gemas
                  </span>
                )}
                {hudState.specialEvent && (
                  <span
                    className={cn(
                      'whitespace-nowrap rounded-full bg-slate-950/90 px-2 py-0.5 text-[9px] font-black shadow-md animate-pulse border',
                      hudState.specialEvent === 'alien_invasion'
                        ? 'border-emerald-400/55 text-emerald-200'
                        : 'border-orange-400/55 text-orange-200'
                    )}
                  >
                    {hudState.specialEvent === 'alien_invasion' ? '🛸 Invasão Alien' : '☄️ Meteoros'}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ephemeral First-Touch Slide Hint (auto-dismisses on first touch or after 4.2s) */}
      <AnimatePresence>
        {showTouchHint && !player.isStaffSpectator && !introCountdownActive && !matchFinished && hudState.alive && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.22 }}
            className="pointer-events-none fixed bottom-[max(1.5rem,calc(env(safe-area-inset-bottom,0px)+0.85rem))] left-1/2 -translate-x-1/2 z-20 rounded-full bg-slate-950/90 border border-cyan-400/35 px-3.5 py-1.5 text-[11px] font-bold text-cyan-100 shadow-[0_8px_24px_rgba(2,6,23,0.75)] whitespace-nowrap"
          >
            👆 Toque ou deslize na tela para guiar
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom-Right: Strategic Turbo Button with 6s Cooldown Ring */}
      {!player.isStaffSpectator && !matchFinished && !introCountdownActive && (
        <div className="fixed bottom-[max(1rem,calc(env(safe-area-inset-bottom,0px)+0.5rem))] right-[max(1rem,env(safe-area-inset-right,0px))] md:bottom-5 md:right-[max(1.25rem,env(safe-area-inset-right,0px))] [@media(max-height:520px)]:bottom-[max(0.65rem,env(safe-area-inset-bottom,0px))] z-30 flex items-end gap-3">
          <button
            type="button"
            aria-label={
              turboOverheated && hudState.activePower !== 'turbo' && hudState.activePower !== 'lightning_dash'
                ? `Turbo em recarga (${hudState.turboCooldownSec} segundos)`
                : 'Ativar turbo'
            }
            aria-disabled={
              turboOverheated && hudState.activePower !== 'turbo' && hudState.activePower !== 'lightning_dash'
            }
            onClick={e => {
              if (
                turboOverheated &&
                hudState.activePower !== 'turbo' &&
                hudState.activePower !== 'lightning_dash'
              ) {
                e.preventDefault()
              }
            }}
            onPointerDown={e => {
              e.stopPropagation()
              if (
                turboOverheated &&
                hudState.activePower !== 'turbo' &&
                hudState.activePower !== 'lightning_dash'
              ) {
                return
              }
              turboPointerIdRef.current = e.pointerId
              try {
                e.currentTarget.setPointerCapture(e.pointerId)
              } catch {
                // Ignore unsupported pointer capture
              }
              if (worldRef.current) worldRef.current.turboRequested = true
            }}
            onPointerUp={e => {
              e.stopPropagation()
              if (turboPointerIdRef.current === null || turboPointerIdRef.current === e.pointerId) {
                turboPointerIdRef.current = null
                if (worldRef.current) worldRef.current.turboRequested = false
              }
            }}
            onPointerCancel={e => {
              if (turboPointerIdRef.current === null || turboPointerIdRef.current === e.pointerId) {
                turboPointerIdRef.current = null
                if (worldRef.current) worldRef.current.turboRequested = false
              }
            }}
            onLostPointerCapture={e => {
              if (turboPointerIdRef.current === e.pointerId) {
                turboPointerIdRef.current = null
                if (worldRef.current) worldRef.current.turboRequested = false
              }
            }}
            className={cn(
              'relative w-20 h-20 [@media(max-height:520px)]:w-16 [@media(max-height:520px)]:h-16 rounded-full flex flex-col items-center justify-center shadow-2xl cursor-pointer touch-none select-none transition-transform active:scale-95',
              turboOverheated && hudState.activePower !== 'turbo' && hudState.activePower !== 'lightning_dash'
                ? 'bg-slate-900/90 border border-rose-400/50 cursor-not-allowed opacity-85'
                : hudState.activePower === 'lightning_dash'
                  ? 'bg-amber-500/25 border border-yellow-300 shadow-[0_0_32px_rgba(253,224,71,0.6)] scale-105'
                  : hudState.isBoosting
                    ? 'bg-cyan-500/35 border border-cyan-300 shadow-[0_0_32px_rgba(34,211,238,0.65)] scale-105'
                    : 'bg-slate-950/82 border border-cyan-400/45 hover:bg-slate-900'
            )}
          >
            <svg aria-hidden="true" className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 72 72">
              <circle cx="36" cy="36" r="30" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="4.5" />
              <circle
                cx="36"
                cy="36"
                r="30"
                fill="none"
                stroke={
                  turboOverheated
                    ? '#fb7185'
                    : hudState.activePower === 'turbo'
                      ? '#f472b6'
                      : hudState.activePower === 'lightning_dash'
                        ? '#fde047'
                        : '#22d3ee'
                }
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={turboCircumference}
                strokeDashoffset={turboDashOffset}
              />
            </svg>
            <Zap
              size={22}
              aria-hidden="true"
              className={cn(
                turboOverheated
                  ? 'text-rose-300'
                  : hudState.activePower === 'lightning_dash'
                    ? 'text-yellow-300'
                    : 'text-cyan-300',
                hudState.isBoosting && 'animate-pulse'
              )}
            />
            <span className="text-[10px] font-black text-white tabular-nums mt-0.5">
              {hudState.activePower === 'turbo' || hudState.activePower === 'lightning_dash'
                ? 'INFINITO'
                : turboOverheated
                  ? `${hudState.turboCooldownSec}s`
                  : `${hudState.turboEnergy}%`}
            </span>
          </button>
        </div>
      )}

      {/* Spectator / Staff Camera Switcher Bar */}
      {isSpectating && !introCountdownActive && (
        <div
          ref={spectateBarRef}
          onPointerDown={e => e.stopPropagation()}
          className="fixed bottom-[max(1.25rem,calc(env(safe-area-inset-bottom,0px)+0.65rem))] left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[calc(100vw-1.5rem)]"
        >
          <AnimatePresence>
            {spectateMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                className="mb-2.5 w-[min(23rem,calc(100vw-1.5rem))] rounded-2xl bg-slate-950/95 backdrop-blur-2xl border border-amber-400/40 shadow-[0_20px_50px_-10px_rgba(2,6,23,0.95)] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-white/10">
                  <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-200">
                    <Eye size={13} aria-hidden="true" className="text-amber-300" />
                    <span>Selecionar jogador</span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-300 tabular-nums">
                    {aliveSpectatePlayers.length} ativos
                  </span>
                </div>

                <div
                  role="listbox"
                  aria-label="Jogadores disponíveis para acompanhar"
                  className="max-h-[min(50dvh,20rem)] overflow-y-auto p-1.5 space-y-1"
                >
                  {spectatePlayers.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs font-semibold text-slate-400">
                      Aguardando jogadores na arena...
                    </div>
                  ) : (
                    spectatePlayers.map((entry, idx) => {
                      const isFollowed = entry.id === hudState.spectatingId
                      const resolvedSpecName = spectateShortNames.get(entry.id)
                      const shortSpecName =
                        resolvedSpecName?.shortName ?? formatSnakeShortName(entry.name, { maxLength: 17 })
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          role="option"
                          aria-selected={isFollowed}
                          aria-label={`Acompanhar ${entry.name}`}
                          disabled={!entry.alive}
                          onClick={() => entry.alive && selectSpectateTarget(entry.id)}
                          className={cn(
                            'w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-300',
                            isFollowed
                              ? 'bg-amber-400/20 border border-amber-300/55 text-white'
                              : entry.alive
                                ? 'hover:bg-white/[0.08] border border-transparent text-slate-100 cursor-pointer'
                                : 'opacity-45 border border-transparent text-slate-400 cursor-not-allowed'
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="w-5 text-[10px] font-black text-slate-400 tabular-nums shrink-0">
                              #{idx + 1}
                            </span>
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ background: entry.turretColor }}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span title={entry.name} className="text-xs font-black truncate">
                                  {shortSpecName}
                                </span>
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-black uppercase leading-none shrink-0',
                                    entry.isBot
                                      ? 'bg-slate-800 text-slate-300 border border-white/10'
                                      : 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/35'
                                  )}
                                >
                                  {entry.isBot ? (
                                    <Bot size={9} aria-hidden="true" />
                                  ) : (
                                    <User size={9} aria-hidden="true" />
                                  )}
                                  {entry.isBot ? 'Bot' : 'Aluno'}
                                </span>
                              </div>
                              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-slate-400 tabular-nums">
                                <span>Nv.{entry.level}</span>
                                {entry.turma && <span className="truncate max-w-[110px]">{entry.turma}</span>}
                                {!entry.alive && (
                                  <span className="text-rose-300 font-bold">
                                    {room.mode === 'sobrevivencia'
                                      ? entry.leftMatch
                                        ? 'Morto • Saiu'
                                        : 'Eliminado'
                                      : 'Renascendo...'}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 tabular-nums text-[11px]">
                            <span className="text-rose-300 font-bold">{entry.kills}⚔</span>
                            <span className="font-black text-cyan-200">{entry.mass}</span>
                            {isFollowed && (
                              <Check size={14} aria-hidden="true" className="text-amber-300 shrink-0" />
                            )}
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-center gap-1 rounded-full bg-slate-950/94 border border-amber-400/45 p-1 text-xs font-black text-amber-200 shadow-2xl max-w-full">
            <button
              type="button"
              disabled={aliveSpectatePlayers.length <= 1}
              onClick={() => cycleSpectateTarget(-1)}
              aria-label="Acompanhar jogador anterior"
              title="Jogador anterior (seta esquerda)"
              className="w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 rounded-full flex items-center justify-center text-amber-200 hover:bg-amber-400/20 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-300"
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>

            <button
              ref={spectateTriggerRef}
              type="button"
              aria-expanded={spectateMenuOpen}
              aria-haspopup="listbox"
              aria-label={`Acompanhando: ${hudState.spectatingName || 'Arena ao Vivo'} — selecionar outro jogador`}
              onClick={() => setSpectateMenuOpen(v => !v)}
              className="min-h-[36px] [@media(pointer:coarse)]:min-h-[44px] flex items-center gap-1.5 rounded-full px-2.5 py-1 hover:bg-amber-400/15 cursor-pointer transition min-w-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-300"
            >
              <Eye size={14} aria-hidden="true" className="text-amber-300 shrink-0" />
              <span className="truncate">
                Acompanhando:{' '}
                {hudState.spectatingName
                  ? formatSnakeShortName(hudState.spectatingName, { maxLength: 16 })
                  : 'Arena ao Vivo'}
              </span>
              {hudState.spectatingId && (
                <span className="hidden sm:inline-flex items-center rounded-full bg-amber-400/20 border border-amber-300/35 px-1.5 py-0.5 text-[10px] font-black text-amber-100 tabular-nums shrink-0">
                  #{hudState.spectatingRank}/{hudState.totalRacers}
                </span>
              )}
              {spectateMenuOpen ? (
                <ChevronDown size={14} aria-hidden="true" className="text-amber-300 shrink-0" />
              ) : (
                <ChevronUp size={14} aria-hidden="true" className="text-amber-300 shrink-0" />
              )}
            </button>

            <button
              type="button"
              disabled={aliveSpectatePlayers.length <= 1}
              onClick={() => cycleSpectateTarget(1)}
              aria-label="Acompanhar próximo jogador"
              title="Próximo jogador (seta direita)"
              className="w-9 h-9 [@media(pointer:coarse)]:w-11 [@media(pointer:coarse)]:h-11 rounded-full flex items-center justify-center text-amber-200 hover:bg-amber-400/20 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-300"
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>

            {survivalEliminatedRank !== null && !player.isStaffSpectator && (
              <button
                type="button"
                onClick={() =>
                  void finalizeMatch({
                    isWinner: false,
                    finalRank: survivalEliminatedRank,
                    closeRoom: false,
                    reason: 'survival_end',
                  })
                }
                className="rounded-full bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-[11px] font-black cursor-pointer shrink-0 mr-1"
              >
                Ver Resultado
              </button>
            )}
          </div>
        </div>
      )}

      {/* Leave Early Confirmation Overlay (keeps room & timer running on server!) */}
      <AnimatePresence>
        {leaveConfirmOpen && !matchFinished && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.95, y: 10 }}
              className="w-full max-w-sm rounded-3xl bg-slate-950/95 border border-white/15 p-5 shadow-2xl space-y-4 text-center"
            >
              <div className="w-12 h-12 rounded-2xl bg-amber-500/18 border border-amber-400/40 text-amber-300 flex items-center justify-center mx-auto">
                <LogOut size={22} />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-black text-white play-display">Sair da sala agora?</h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  A sala continuará aberta com o cronômetro rodando para os demais jogadores até o tempo encerrar.
                </p>
              </div>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setLeaveConfirmOpen(false)}
                  className="flex-1 rounded-2xl bg-white/10 hover:bg-white/18 border border-white/15 py-2.5 px-3 text-xs font-black text-white cursor-pointer transition"
                >
                  Continuar Jogando
                </button>
                <button
                  type="button"
                  onClick={handleLeaveRoomOnly}
                  className="flex-1 rounded-2xl bg-rose-500 hover:bg-rose-400 py-2.5 px-3 text-xs font-black text-white cursor-pointer transition"
                >
                  Sair p/ Lobby
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ultra-Modern Full-Screen Match Finish Cinematic & Final Debrief */}
      {matchFinished && (
        <SnakeMatchFinishCinematic
          open={matchFinished}
          modeMeta={modeMeta}
          player={player}
          cosmetics={cosmetics}
          summary={
            finishResult?.summary ||
            draftSummary || {
              roomId: room.id,
              mode: room.mode,
              finalScore: hudState.score,
              maxMass: hudState.mass,
              maxWidthScale: hudState.widthScale,
              eliminations: hudState.kills,
              regicides: hudState.regicides,
              deaths: 0,
              bonusGemsEaten: 0,
              megaCoresEaten: 0,
              mysteryBoxesOpened: 0,
              powersUsedCount: 0,
              powersUsed: [],
              durationSeconds: matchDurationSec,
              finalRank: hudState.rank,
              isWinner: false,
            }
          }
          xpAwarded={finishResult?.xpAwarded || 0}
          coinsAwarded={finishResult?.coinsAwarded || 0}
          isStaffNoXp={Boolean(player.isStaffPlayer || finishResult?.isStaffNoXp)}
          leveledUp={finishResult?.leveledUp}
          oldLevel={finishResult?.oldLevel}
          newLevel={finishResult?.newLevel}
          submittingFinish={submittingFinish}
          rewardsLoaded={Boolean(finishResult) || Boolean(player.isStaffSpectator || player.isGuardianReadOnly)}
          startingPlayAgain={startingPlayAgain}
          finalLeaderboard={finalLeaderboard}
          teamStandings={finalTeamStandings}
          crateEligible={Boolean(finishResult?.crateEligible)}
          crateChancePct={finishResult?.crateChancePct ?? null}
          crateTier={finishResult?.crateTier || null}
          crateClaimedReward={crateClaimedPayload}
          onOpenCrate={() => {
            crateAutoOpenedRef.current = true
            setShowCrateModal(true)
          }}
          onPlayAgain={() => void handlePlayAgain()}
          onBackToLobby={() => router.push(lobbyHref)}
        />
      )}

      {/* Snake End-of-Match Reward Crate Roulette Modal (same system as Quiz!) */}
      {matchFinished &&
        finishResult?.crateEligible &&
        !player.isStaffSpectator &&
        !player.isGuardianReadOnly && (
          <RewardCrateModal
            open={showCrateModal}
            source="snake"
            matchId={finishResult.crateMatchId || room.id}
            onClose={() => setShowCrateModal(false)}
            onRewardClaimed={payload => setCrateClaimedPayload(payload)}
          />
        )}

      {/* Achievement Celebration */}
      <RewardAchievementCinematic
        payload={celebrationPayload}
        onDismiss={() => {
          setCelebrationPayload(null)
          if (
            finishResult?.crateEligible &&
            !player.isStaffSpectator &&
            !player.isGuardianReadOnly &&
            !crateAutoOpenedRef.current
          ) {
            crateAutoOpenedRef.current = true
            setShowCrateModal(true)
          }
        }}
      />
    </div>
  )
}

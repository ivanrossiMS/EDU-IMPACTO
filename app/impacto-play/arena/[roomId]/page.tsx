'use client'

import React, { useEffect, useState, useCallback, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import QRCode from 'qrcode'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Gift,
  Loader2,
  Play,
  SkipForward,
  Sparkles,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { AnimatedNumber, DuelResultCinematic } from '@/components/impacto-play/DuelResultCinematic'
import { RewardCrateModal } from '@/components/impacto-play/RewardCrateModal'
import { CRATE_TIER_META, type CrateTier } from '@/lib/impacto-play/rewardCrate'
import { AnswerFeedbackOverlay, type FeedbackType } from '@/components/impacto-play/AnswerFeedbackOverlay'
import {
  ArenaAmbientBackdrop,
  ClassroomRevealStage,
  DoubleChoiceStatusBanner,
  KineticOptionTile,
  QUESTION_INTRO_DURATION_MS,
  QuestionIntroSplash,
  StudentLockedInStage,
  TimedOutOptionsStage,
} from '@/components/impacto-play/ArenaGameplayCinema'
import {
  QuestionOptionContent,
  QuestionStemWithImages,
} from '@/components/impacto-play/QuestionMediaContent'
import {
  ActiveBuffChips,
  AnimatedHourglass,
  ArenaKineticStage,
  HeroTimerBar,
  HintCallout,
  PowerEffectsOverlay,
  QuestionAuraLayer,
  TrapCallout,
  usePowerVfx,
} from '@/components/impacto-play/PowerEffectsOverlay'
import { PowerDeck } from '@/components/impacto-play/PowerDeck'
import {
  PassivePowerCinematicOverlay,
  usePassivePowerVfx,
} from '@/components/impacto-play/PassivePowerCinematicOverlay'
import { PassiveHudBar } from '@/components/impacto-play/PassivePowerBadges'
import {
  createInitialPassiveMatchState,
  getCronosExtraMs,
  getCronosTimePerQuestion,
  getEffectiveActivePowerCost,
  getZeroAbsolutoFreezeSeconds,
  shouldTriggerHorusOnQuestion,
  type PassiveMatchRuntimeState,
  type PassivePowerId,
  type PassiveTriggeredEvent,
} from '@/lib/impacto-play/passivePowers'
import {
  createInitialTimeBombState,
  type TimeBombState,
} from '@/lib/impacto-play/timeBomb'
import {
  createDefaultPassivePowerEffects,
  createDefaultPowerEffects,
  normalizePassivePowerEffects,
  normalizePowerEffects,
  type PassivePowerEffectsConfig,
  type PlayPowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import { PLAY_POWERS, PLAY_THEMES, type PlayAnswerData, type PlayPowerType } from '@/lib/impacto-play/types'
import { MAX_ENERGY, MAX_POWERS_PER_MATCH, computeRestorableFenixStreak } from '@/lib/impacto-play/scoring'
import {
  ALL_PLAY_POWER_IDS,
  CLASSROOM_POWER_IDS as FULL_CLASSROOM_POWER_IDS,
} from '@/lib/impacto-play/powerConfig'
import { computeRoomRemainingSeconds } from '@/lib/impacto-play/roomTiming'
import { resolveRoomWinners } from '@/lib/impacto-play/roomHistory'
import { notifyPlayHudRefresh, triggerLevelUpCinematic } from '@/lib/impacto-play/hudEvents'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  MIRROR_ALUNO_COOKIE,
  MIRROR_MODE_COOKIE,
  MIRROR_RESP_COOKIE,
  buildPlayRouteWithContext,
  readClientCookie,
  readPlayFamilyContextCookie,
} from '@/lib/impacto-play/guardianModeClient'

const SHAPES = ['▲', '◆', '●', '■', '★']

export default function LiveRoomPage() {
  const { roomId } = useParams<{ roomId: string }>()
  const router = useRouter()

  const getArenaReturnHref = useCallback(() => {
    if (typeof window === 'undefined') return '/impacto-play/arena'
    const sp = new URLSearchParams(window.location.search)
    const urlAluno = sp.get('alunoId') || readClientCookie(MIRROR_ALUNO_COOKIE) || readPlayFamilyContextCookie()
    const mirrorMode = sp.get('espelhar_aluno') === 'true'
      ? 'student'
      : sp.get('espelhar_responsavel')
        ? 'guardian'
        : (readClientCookie(MIRROR_MODE_COOKIE) as 'student' | 'guardian' | '') || null
    const espelharRespId = sp.get('espelhar_responsavel') || (mirrorMode === 'guardian' ? readClientCookie(MIRROR_RESP_COOKIE) : '')
    return buildPlayRouteWithContext('/impacto-play/arena', {
      alunoId: urlAluno,
      mirrorMode: mirrorMode || null,
      espelharResponsavelId: espelharRespId,
    })
  }, [])

  const [loading, setLoading] = useState(true)
  const [room, setRoom] = useState<any>(null)
  const [isHost, setIsHost] = useState(false)
  const [isStaffViewer, setIsStaffViewer] = useState(false)
  const [isPlayerInRoom, setIsPlayerInRoom] = useState(false)
  const [serverStaffObserver, setServerStaffObserver] = useState(false)
  const hudRefreshNotifiedRoomRef = useRef<string>('')
  const [myPlayerId, setMyPlayerId] = useState('')
  const [players, setPlayers] = useState<any[]>([])
  const [questions, setQuestions] = useState<any[]>([])
  const [hasReserve, setHasReserve] = useState(false)
  const [swappedQByIdx, setSwappedQByIdx] = useState<Record<number, any>>({})
  const [distribution, setDistribution] = useState<Record<string, number>>({})
  const [qrDataUrl, setQrDataUrl] = useState<string>('')

  const [timeLeft, setTimeLeft] = useState(30)
  const [maxTimerDisplay, setMaxTimerDisplay] = useState(30)
  const [serverTimedOut, setServerTimedOut] = useState(false)
  const [readyBusy, setReadyBusy] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [pendingOptionId, setPendingOptionId] = useState<string | null>(null)
  const [powerBusy, setPowerBusy] = useState(false)
  const [localEnergyOverride, setLocalEnergyOverride] = useState<number | null>(null)
  const [usedPowers, setUsedPowers] = useState<PlayPowerType[]>([])
  const [activePower, setActivePower] = useState<PlayPowerType | undefined>(undefined)
  const [shieldActive, setShieldActive] = useState(false)
  const [freezeActive, setFreezeActive] = useState(false)
  const [turboRemaining, setTurboRemaining] = useState(0)
  const [secondChanceAvailable, setSecondChanceAvailable] = useState(false)
  const [burnBonusPct, setBurnBonusPct] = useState(0)
  const [maxBetActive, setMaxBetActive] = useState(false)
  const [doubleChoiceActive, setDoubleChoiceActive] = useState(false)
  const [doubleChoicePicks, setDoubleChoicePicks] = useState<string[]>([])
  const [lightningReflexActive, setLightningReflexActive] = useState(false)
  const [fenixActive, setFenixActive] = useState(false)
  const [eliminatedIds, setEliminatedIds] = useState<string[]>([])
  const [trapOptionId, setTrapOptionId] = useState<string | null>(null)
  const [trapReason, setTrapReason] = useState<string | null>(null)
  const [hintText, setHintText] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{
    type: FeedbackType
    shieldAbsorbed?: boolean
    maxBetActive?: boolean
    maxBetLost?: boolean
    doubleChoiceActive?: boolean
    bombaRelogioBonusPoints?: number
    lightningReflexActive?: boolean
    fenixRestoredFrom?: number
    passivePctBonusTotal?: number
    quantumDuplicated?: boolean
    bigBangBonusPoints?: number
    correctText?: string
    correctImageUrl?: string
    explanation?: string
    points?: number
    speedBonus?: number
    streakBonus?: number
    comboMultiplier?: number
    burnBonusPct?: number
    streakCount?: number
    questionIndex?: number
  } | null>(null)

  const [activePassives, setActivePassives] = useState<PassivePowerId[]>([])
  const [passiveState, setPassiveState] = useState<PassiveMatchRuntimeState>(() =>
    createInitialPassiveMatchState()
  )
  const [zeroAbsolutoSecondsLeft, setZeroAbsolutoSecondsLeft] = useState(0)
  const zeroAbsolutoTriggeredKeyRef = useRef('')
  const horusTriggeredKeyRef = useRef('')
  const startMatchPassiveVfxRef = useRef(false)
  const dragaoVfxShownRef = useRef(false)

  const [powerAnimationDurationMs, setPowerAnimationDurationMs] = useState<number>(3000)
  const [passiveAnimationDurationMs, setPassiveAnimationDurationMs] = useState<number>(2500)
  const [maxPowersPerMatch, setMaxPowersPerMatch] = useState<number>(MAX_POWERS_PER_MATCH)
  const [powerCosts, setPowerCosts] = useState<Partial<Record<PlayPowerType, number>>>({})
  const [powerEffects, setPowerEffects] = useState<PlayPowerEffectsConfig>(() =>
    createDefaultPowerEffects()
  )
  const [passivePowerEffects, setPassivePowerEffects] = useState<PassivePowerEffectsConfig>(() =>
    createDefaultPassivePowerEffects()
  )
  const [showPirateCrateModal, setShowPirateCrateModal] = useState(false)
  const [pirateCrateClaimed, setPirateCrateClaimed] = useState(false)
  const handleCloseCrate = useCallback(() => setShowCrateModal(false), [])
  const handleClosePirateCrate = useCallback(() => setShowPirateCrateModal(false), [])
  const handlePirateCrateClaimed = useCallback(() => setPirateCrateClaimed(true), [])
  const [timeBombState, setTimeBombState] = useState<TimeBombState>(() =>
    createInitialTimeBombState()
  )
  const [timeBombDetonateBurstKey, setTimeBombDetonateBurstKey] = useState(0)
  const {
    burstPower,
    burstKey,
    burstDurationMs,
    isBurstAnimating,
    handleBurstExitComplete,
    flashPower,
    bannerMessage,
    triggerPowerVfx,
    showBanner,
    resetPowerVfx,
  } = usePowerVfx(powerAnimationDurationMs)
  const {
    activePassiveBurst,
    passiveBurstDurationMs,
    isPassiveAnimating,
    handlePassiveExitComplete,
    triggerPassiveVfx,
    resetPassiveVfx,
  } = usePassivePowerVfx(passiveAnimationDurationMs)
  const powerAnimationPaused = Boolean(burstPower || activePassiveBurst)
  const powerInteractionLocked = powerBusy || powerAnimationPaused || isBurstAnimating || isPassiveAnimating
  const [showRoomCinematic, setShowRoomCinematic] = useState(false)
  const roomCinematicPlayedRef = useRef(false)
  const [showCrateModal, setShowCrateModal] = useState(false)
  const crateAutoOpenedRef = useRef(false)
  const [roomCrateEligible, setRoomCrateEligible] = useState(false)
  const [roomCrateChancePct, setRoomCrateChancePct] = useState<number | null>(null)
  const [roomCrateTier, setRoomCrateTier] = useState<CrateTier | null>(null)
  const initialMyLevelRef = useRef<number | null>(null)
  const myLatestTelemetryRef = useRef<{ level: number; xp: number; coins: number; duelWins: number } | null>(null)
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false)
  const [cancellingRoom, setCancellingRoom] = useState(false)
  const cancelDialogRef = useRef<HTMLDialogElement | null>(null)
  const roomCancelledLocallyRef = useRef(false)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const freezeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pauseStartedAtRef = useRef<number | null>(null)
  const pausedMsRef = useRef(0)
  const bonusMsRef = useRef(0)
  const introOffsetByKeyRef = useRef<Record<string, number>>({})
  const prevRoundKeyRef = useRef<string>('')
  const timeoutSentKeyRef = useRef<string>('')
  const serverClockOffsetMsRef = useRef<number>(0)
  const hasServerClockSyncRef = useRef(false)
  const timeoutFeedbackDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const prevRevealKeyRef = useRef<string>('')
  const prevTickSecRef = useRef<number>(-1)
  const realtimeSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [completedIntroKey, setCompletedIntroKey] = useState<string | null>(null)

  const fetchRoomState = useCallback(async () => {
    if (!roomId || roomCancelledLocallyRef.current) return
    try {
      const res = await apiFetch(`/api/impacto-play/rooms/${roomId}`, { cache: 'no-store' })
      if (!res.ok) {
        if (res.status === 404 && !roomCancelledLocallyRef.current) {
          roomCancelledLocallyRef.current = true
          toast.info('Esta sala foi cancelada ou encerrada.')
          router.push(getArenaReturnHref())
        }
        return
      }
      const json = await res.json()
      if (json.serverNow) {
        const serverNowMs = new Date(json.serverNow).getTime()
        if (Number.isFinite(serverNowMs)) {
          const measuredOffset = serverNowMs - Date.now()
          if (
            !hasServerClockSyncRef.current ||
            Math.abs(measuredOffset - serverClockOffsetMsRef.current) > 350
          ) {
            hasServerClockSyncRef.current = true
            serverClockOffsetMsRef.current = measuredOffset
          }
        }
      }
      setRoom(json.room)
      setIsHost(Boolean(json.isHost))
      setIsStaffViewer(Boolean(json.isStaff))
      setIsPlayerInRoom(Boolean(json.isPlayerInRoom))
      setServerStaffObserver(Boolean(json.isStaffObserver))
      setMyPlayerId(json.myPlayerId || '')
      if (json.room?.status === 'finished' && hudRefreshNotifiedRoomRef.current !== String(json.room.id)) {
        hudRefreshNotifiedRoomRef.current = String(json.room.id)
        notifyPlayHudRefresh()
      }
      setPlayers(json.players || [])
      setQuestions(json.questions || [])
      setHasReserve(Boolean(json.hasReserve))
      setDistribution(json.answerDistribution || {})
      if (typeof json.myCrateEligible === 'boolean') {
        setRoomCrateEligible(json.myCrateEligible)
      }
      if (typeof json.myCrateChancePct === 'number') {
        setRoomCrateChancePct(json.myCrateChancePct)
      }
      if (json.myCrateTier) {
        setRoomCrateTier(json.myCrateTier as CrateTier)
      }
      const isClassroomMode = json.room?.mode === 'classroom'
      const nextActivePassives: PassivePowerId[] =
        !isClassroomMode && Array.isArray(json.myActivePassives) ? json.myActivePassives : []
      setActivePassives(nextActivePassives)
      if (!isClassroomMode && json.myPassiveState) {
        setPassiveState(json.myPassiveState)
      } else if (isClassroomMode) {
        setPassiveState(createInitialPassiveMatchState())
      }
      if (json.myTimeBombState) {
        setTimeBombState(json.myTimeBombState)
      }

      const animMs = Number(json.powerAnimationDurationMs)
      if (Number.isFinite(animMs) && animMs > 0) {
        setPowerAnimationDurationMs(animMs)
      }
      const passiveAnimMs = Number(json.passiveAnimationDurationMs)
      if (Number.isFinite(passiveAnimMs) && passiveAnimMs > 0) {
        setPassiveAnimationDurationMs(passiveAnimMs)
      }
      if (json.powerCosts && typeof json.powerCosts === 'object') {
        setPowerCosts(json.powerCosts)
      }
      if (json.powerEffects && typeof json.powerEffects === 'object') {
        setPowerEffects(normalizePowerEffects(json.powerEffects))
      }
      if (json.passivePowerEffects && typeof json.passivePowerEffects === 'object') {
        setPassivePowerEffects(normalizePassivePowerEffects(json.passivePowerEffects))
      }
      const maxPowersCfg = Number(json.maxPowersPerMatch)
      if (Number.isFinite(maxPowersCfg) && maxPowersCfg >= 1) {
        setMaxPowersPerMatch(Math.round(maxPowersCfg))
      }
      if (json.myProfileTelemetry) {
        const lvl = Number(json.myProfileTelemetry.level || 1)
        if (initialMyLevelRef.current === null && json.room?.status !== 'finished') {
          initialMyLevelRef.current = lvl
        }
        myLatestTelemetryRef.current = {
          level: lvl,
          xp: Number(json.myProfileTelemetry.xp || 0),
          coins: Number(json.myProfileTelemetry.coins || 0),
          duelWins: Number(json.myProfileTelemetry.duelWins || 0),
        }
      }

      const rStatus = json.room?.status || ''
      const isActiveStatus = rStatus === 'playing' || rStatus === 'question_open'
      const roundKey = isActiveStatus
        ? `${json.room?.current_question ?? -1}:${json.room?.question_started_at || ''}`
        : `status:${rStatus}:${json.room?.current_question ?? -1}`

      if (prevRoundKeyRef.current !== roundKey) {
        prevRoundKeyRef.current = roundKey
        timeoutSentKeyRef.current = ''
        prevTickSecRef.current = -1
        if (rStatus === 'waiting') {
          if (timeoutFeedbackDelayRef.current) {
            clearTimeout(timeoutFeedbackDelayRef.current)
            timeoutFeedbackDelayRef.current = null
          }
          setFeedback(null)
        }
        if (freezeTimeoutRef.current) {
          clearTimeout(freezeTimeoutRef.current)
          freezeTimeoutRef.current = null
        }
        pauseStartedAtRef.current = null
        pausedMsRef.current = 0
        bonusMsRef.current = 0
        setZeroAbsolutoSecondsLeft(0)
        setServerTimedOut(false)
        setFreezeActive(false)
        setShieldActive(false)
        setSecondChanceAvailable(false)
        setEliminatedIds([])
        setTrapOptionId(null)
        setTrapReason(null)
        setHintText(null)
        setBurnBonusPct(0)
        setMaxBetActive(false)
        setDoubleChoiceActive(false)
        setDoubleChoicePicks([])
        setLightningReflexActive(false)
        setFenixActive(false)
        setActivePower(undefined)
        setLocalEnergyOverride(null)
        setPendingOptionId(null)
        const baseT = json.room?.time_per_question || 30
        const cronosT = isClassroomMode
          ? baseT
          : getCronosTimePerQuestion(baseT, nextActivePassives, passivePowerEffects)
        const cronosExtraMs = isClassroomMode
          ? 0
          : getCronosExtraMs(baseT, nextActivePassives, passivePowerEffects)
        setMaxTimerDisplay(cronosT)
        setTimeLeft(
          isActiveStatus
            ? computeRoomRemainingSeconds({
                questionStartedAt: json.room?.question_started_at,
                timePerQuestion: baseT,
                nowMs: Date.now() + serverClockOffsetMsRef.current,
                bonusMs: cronosExtraMs,
              })
            : cronosT
        )
      }
    } finally {
      setLoading(false)
    }
  }, [roomId, router, getArenaReturnHref])

  useEffect(() => {
    fetchRoomState()
    const scheduleFetch = () => {
      if (realtimeSyncTimerRef.current) clearTimeout(realtimeSyncTimerRef.current)
      realtimeSyncTimerRef.current = setTimeout(() => {
        if (!document.hidden) void fetchRoomState()
      }, 350)
    }

    const ch = supabase
      .channel(`play_room_${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'play_live_rooms', filter: `id=eq.${roomId}` },
        payload => {
          if (payload.eventType === 'DELETE') {
            if (!roomCancelledLocallyRef.current) {
              roomCancelledLocallyRef.current = true
              toast.info('Esta sala foi cancelada pelo anfitrião.')
              router.push(getArenaReturnHref())
            }
            return
          }
          scheduleFetch()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'play_live_players', filter: `room_id=eq.${roomId}` },
        () => {
          scheduleFetch()
        }
      )
      .subscribe()

    const poll = setInterval(() => {
      if (!document.hidden) {
        void fetchRoomState()
      }
    }, 6000)

    const onVisibility = () => {
      if (!document.hidden) {
        void fetchRoomState()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      if (realtimeSyncTimerRef.current) clearTimeout(realtimeSyncTimerRef.current)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisibility)
      void supabase.removeChannel(ch)
    }
  }, [roomId, fetchRoomState])

  // Generate QR code for classroom host screen
  useEffect(() => {
    if (!room || room.mode !== 'classroom' || !isHost || typeof window === 'undefined') return
    const joinUrl = `${window.location.origin}/impacto-play/arena/${room.id}`
    QRCode.toDataURL(joinUrl, { width: 220, margin: 1 }).then(setQrDataUrl).catch(() => {})
  }, [room, isHost])

  const me = players.find(p => p.player_id === myPlayerId)
  const myAnswered = Boolean(me?.has_answered_current)
  const currentQIdx = room?.current_question ?? 0
  const currentQ = swappedQByIdx[currentQIdx] || questions[currentQIdx]
  const isStaffObserver = Boolean(
    isStaffViewer &&
      !isHost &&
      (serverStaffObserver || (!isPlayerInRoom && !players.some(p => p.player_id === myPlayerId)))
  )
  const isClassroomHostScreen = Boolean(room?.mode === 'classroom' && (isHost || isStaffObserver) && currentQ)
  const isClassroomRoom = room?.mode === 'classroom'
  const effectivePassives = isClassroomRoom ? [] : activePassives
  const baseRoomTime = room?.time_per_question || 30
  const effectiveBaseDuration = isClassroomRoom
    ? baseRoomTime
    : getCronosTimePerQuestion(baseRoomTime, effectivePassives, passivePowerEffects)
  const cronosBonusMs = isClassroomRoom
    ? 0
    : getCronosExtraMs(baseRoomTime, effectivePassives, passivePowerEffects)
  const zeroAbsolutoTotalMs = isClassroomRoom
    ? 0
    : getZeroAbsolutoFreezeSeconds(effectivePassives, passivePowerEffects) * 1000
  const isActiveQuestionPhase = Boolean(
    room && ['playing', 'question_open'].includes(room.status) && currentQ
  )
  const currentIntroKey = isActiveQuestionPhase ? `${room.id}-${currentQ.id}-${currentQIdx}` : ''
  const alreadyCompletedIntro = Boolean(currentIntroKey && completedIntroKey === currentIntroKey)
  const startedAtMs = room?.question_started_at ? new Date(room.question_started_at).getTime() : NaN
  const serverElapsedSinceStartMs = Number.isFinite(startedAtMs)
    ? Date.now() + serverClockOffsetMsRef.current - startedAtMs
    : 0
  const expiredBeforeIntro =
    !isClassroomHostScreen &&
    Number.isFinite(startedAtMs) &&
    serverElapsedSinceStartMs >=
      baseRoomTime * 1000 + cronosBonusMs + zeroAbsolutoTotalMs + QUESTION_INTRO_DURATION_MS
  const shouldShowIntro = Boolean(
    isActiveQuestionPhase && (isClassroomHostScreen || (!myAnswered && (alreadyCompletedIntro || !expiredBeforeIntro)))
  )
  const introActive = Boolean(shouldShowIntro && currentIntroKey && !alreadyCompletedIntro)

  const handleIntroComplete = useCallback(() => {
    if (!currentIntroKey) return
    const qStartMs = room?.question_started_at ? new Date(room.question_started_at).getTime() : NaN
    const rawElapsed = Number.isFinite(qStartMs)
      ? Math.max(0, Date.now() + serverClockOffsetMsRef.current - qStartMs)
      : 0
    introOffsetByKeyRef.current[currentIntroKey] = Math.min(QUESTION_INTRO_DURATION_MS, rawElapsed)
    setCompletedIntroKey(currentIntroKey)
  }, [currentIntroKey, room?.question_started_at])

  const computeRemainingAt = useCallback(
    (now: number) => {
      const maxT = baseRoomTime
      if (!room?.question_started_at) return effectiveBaseDuration
      const defaultIntroOffset = expiredBeforeIntro ? QUESTION_INTRO_DURATION_MS : 0
      const introOffsetMs = currentIntroKey
        ? (introOffsetByKeyRef.current[currentIntroKey] ?? defaultIntroOffset)
        : 0
      return computeRoomRemainingSeconds({
        questionStartedAt: room.question_started_at,
        timePerQuestion: effectiveBaseDuration,
        nowMs: now,
        introOffsetMs,
        pausedMs: pausedMsRef.current,
        bonusMs: bonusMsRef.current,
      })
    },
    [baseRoomTime, currentIntroKey, effectiveBaseDuration, expiredBeforeIntro, room?.question_started_at]
  )

  const isTimeExpired = Boolean(
    isActiveQuestionPhase &&
      !introActive &&
      !feedback &&
      !freezeActive &&
      zeroAbsolutoSecondsLeft <= 0 &&
      !powerAnimationPaused &&
      !powerBusy &&
      (timeLeft <= 0 || serverTimedOut)
  )
  const isClockPaused = Boolean(
    !isClassroomHostScreen &&
      isActiveQuestionPhase &&
      !introActive &&
      !myAnswered &&
      (Boolean(feedback) || freezeActive || zeroAbsolutoSecondsLeft > 0 || powerAnimationPaused)
  )
  const currentRoundActionKey =
    room && currentQ
      ? `${room.id}:${room.current_question}:${currentQ.id}:${room.question_started_at || ''}`
      : ''

  // Zero Absoluto (5s initial freeze in non-classroom modes) + Q1 passive intro cinematics + Hórus every 3rd question
  useEffect(() => {
    if (
      !isActiveQuestionPhase ||
      introActive ||
      Boolean(feedback) ||
      isClassroomHostScreen ||
      isClassroomRoom ||
      !currentQ?.id
    ) {
      return
    }

    if (!startMatchPassiveVfxRef.current && currentQIdx === 0 && effectivePassives.length > 0) {
      startMatchPassiveVfxRef.current = true
      const introOrder: PassivePowerId[] = ['cronos', 'zero_absoluto', 'midas', 'aquiles']
      for (const pid of introOrder) {
        if (effectivePassives.includes(pid)) {
          triggerPassiveVfx(pid)
        }
      }
    }

    if (effectivePassives.includes('zero_absoluto') && !myAnswered) {
      if (zeroAbsolutoTriggeredKeyRef.current !== currentRoundActionKey) {
        zeroAbsolutoTriggeredKeyRef.current = currentRoundActionKey
        if (pauseStartedAtRef.current === null) {
          pauseStartedAtRef.current = Date.now() + serverClockOffsetMsRef.current
        }
        setZeroAbsolutoSecondsLeft(passivePowerEffects.zeroAbsolutoSeconds)
      }
    } else if (!effectivePassives.includes('zero_absoluto') && zeroAbsolutoSecondsLeft > 0) {
      setZeroAbsolutoSecondsLeft(0)
    }

    const qNum = currentQIdx + 1
    if (
      shouldTriggerHorusOnQuestion(qNum, effectivePassives, passivePowerEffects) &&
      !myAnswered &&
      horusTriggeredKeyRef.current !== currentRoundActionKey
    ) {
      horusTriggeredKeyRef.current = currentRoundActionKey
      void apiFetch(`/api/impacto-play/rooms/${roomId}/answer`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'passive_horus',
          questionId: currentQ.id,
          excludeOptionIds: eliminatedIds,
        }),
      })
        .then(r => r.json())
        .then(json => {
          if (json?.triggered && json.eliminatedOptionId) {
            setEliminatedIds(prev =>
              prev.includes(json.eliminatedOptionId) ? prev : [...prev, json.eliminatedOptionId]
            )
            if (json.passiveState) setPassiveState(json.passiveState)
            triggerPassiveVfx('horus')
          }
        })
        .catch(() => {})
    }
  }, [
    isActiveQuestionPhase,
    introActive,
    isClassroomHostScreen,
    isClassroomRoom,
    currentQ?.id,
    currentQIdx,
    effectivePassives,
    myAnswered,
    currentRoundActionKey,
    roomId,
    eliminatedIds,
    triggerPassiveVfx,
    zeroAbsolutoSecondsLeft,
    feedback,
  ])

  useEffect(() => {
    if (!isActiveQuestionPhase || introActive || myAnswered || powerAnimationPaused || zeroAbsolutoSecondsLeft <= 0) {
      return
    }
    const t = setTimeout(() => {
      setZeroAbsolutoSecondsLeft(prev => Math.max(0, prev - 1))
    }, 1000)
    return () => clearTimeout(t)
  }, [isActiveQuestionPhase, introActive, myAnswered, powerAnimationPaused, zeroAbsolutoSecondsLeft])

  // Keep pauseStartedAtRef & pausedMsRef synchronized across Freeze, Zero Absoluto, and ALL power animations
  useEffect(() => {
    if (!isActiveQuestionPhase || introActive || isClassroomHostScreen || myAnswered) {
      return
    }
    const nowSynced = Date.now() + serverClockOffsetMsRef.current
    if (isClockPaused) {
      if (pauseStartedAtRef.current === null) {
        pauseStartedAtRef.current = nowSynced
      }
      setTimeLeft(computeRemainingAt(pauseStartedAtRef.current))
    } else if (pauseStartedAtRef.current !== null) {
      pausedMsRef.current += Math.max(0, nowSynced - pauseStartedAtRef.current)
      pauseStartedAtRef.current = null
      setTimeLeft(computeRemainingAt(nowSynced))
    }
  }, [isActiveQuestionPhase, introActive, isClassroomHostScreen, myAnswered, isClockPaused, computeRemainingAt])

  // Sync countdown from room.question_started_at (paused during intro, Freeze, Zero Absoluto, and power animations)
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    if (!room || !['playing', 'question_open'].includes(room.status)) return

    if (introActive) {
      setTimeLeft(effectiveBaseDuration)
      return
    }

    const computeNowRemaining = () =>
      computeRemainingAt(pauseStartedAtRef.current ?? Date.now() + serverClockOffsetMsRef.current)

    setTimeLeft(computeNowRemaining())
    if (isClockPaused) return

    timerRef.current = setInterval(() => {
      const next = computeNowRemaining()
      setTimeLeft(prev => (prev === next ? prev : next))
    }, 1000)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [
    computeRemainingAt,
    effectiveBaseDuration,
    introActive,
    isClockPaused,
    room?.status,
    room?.current_question,
    room?.question_started_at,
    room?.time_per_question,
  ])

  useEffect(() => {
    return () => {
      if (freezeTimeoutRef.current) clearTimeout(freezeTimeoutRef.current)
      if (timeoutFeedbackDelayRef.current) clearTimeout(timeoutFeedbackDelayRef.current)
      pauseStartedAtRef.current = null
      resetPowerVfx()
      resetPassiveVfx()
    }
  }, [resetPowerVfx, resetPassiveVfx])

  useEffect(() => {
    const dlg = cancelDialogRef.current
    if (!dlg) return
    if (cancelDialogOpen && !dlg.open) {
      dlg.showModal()
    } else if (!cancelDialogOpen && dlg.open) {
      dlg.close()
    }
  }, [cancelDialogOpen])

  useEffect(() => {
    if (room?.status === 'finished' && !feedback && !roomCinematicPlayedRef.current) {
      roomCinematicPlayedRef.current = true
      playSfx.victory()
      setShowRoomCinematic(true)
    }
  }, [room?.status, feedback])

  useEffect(() => {
    if (!room || room.mode !== 'classroom' || room.status !== 'question_reveal' || !currentQ?.id) return
    const revealKey = `${currentQ.id}:${room.current_question}:reveal`
    if (prevRevealKeyRef.current === revealKey) return
    prevRevealKeyRef.current = revealKey

    if (isHost) {
      const correctCount = currentQ.correctOptionId
        ? Number(distribution[currentQ.correctOptionId] || 0)
        : 0
      playSfx.reveal(correctCount > 0)
    } else {
      const ansArr: PlayAnswerData[] = Array.isArray(me?.answer_data) ? me.answer_data : []
      const myAns = ansArr.find(a => a.questionId === currentQ.id)
      if (myAns?.isCorrect) {
        playSfx.correct(Number(me?.streak || 1))
      } else if (myAns?.shieldActivated) {
        playSfx.power()
      } else {
        playSfx.wrong()
      }
    }
  }, [room?.mode, room?.status, room?.current_question, currentQ?.id, currentQ?.correctOptionId, isHost, distribution, me?.answer_data, me?.streak])

  useEffect(() => {
    if (
      !room ||
      isHost ||
      myAnswered ||
      Boolean(feedback) ||
      freezeActive ||
      zeroAbsolutoSecondsLeft > 0 ||
      powerAnimationPaused ||
      introActive ||
      !['playing', 'question_open'].includes(room.status)
    ) {
      return
    }
    if (timeLeft > 0 && timeLeft <= 10 && prevTickSecRef.current !== timeLeft) {
      prevTickSecRef.current = timeLeft
      playSfx.tick(timeLeft <= 5)
    }
  }, [room, isHost, myAnswered, feedback, freezeActive, zeroAbsolutoSecondsLeft, powerAnimationPaused, introActive, timeLeft])
  const effectiveEnergy = localEnergyOverride !== null ? localEnergyOverride : Number(me?.energy || 0)
  const fullPowerPool = room?.mode === 'classroom' ? FULL_CLASSROOM_POWER_IDS : ALL_PLAY_POWER_IDS
  const roomAllowedPowers: PlayPowerType[] =
    room?.powers_enabled === false
      ? []
      : Array.isArray(room?.allowed_powers)
        ? room.allowed_powers.filter((p: any) => fullPowerPool.includes(p))
        : fullPowerPool
  const fenixRestoreStreak = computeRestorableFenixStreak(
    Array.isArray(me?.answer_data) ? me.answer_data : [],
    Number(me?.streak || 0)
  )

  const handleReadyOrStart = async () => {
    if (readyBusy) return
    setReadyBusy(true)
    playSfx.click()
    try {
      const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/ready`, { method: 'POST' })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao iniciar')
      playSfx.countdown(true)
      await fetchRoomState()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao confirmar.')
    } finally {
      setReadyBusy(false)
    }
  }

  const handleAnswer = useCallback(
    async (selectedOptionId: string, overrideOptionIds?: string[]) => {
      const isTimeoutSkip = selectedOptionId === 'timeout_skip'
      if (!currentQ || introActive || myAnswered || submitting) return
      if (!isTimeoutSkip && (powerInteractionLocked || isTimeExpired)) return

      setSubmitting(true)
      if (!isTimeoutSkip) {
        setPendingOptionId(selectedOptionId)
        playSfx.lockIn()
      }
      const maxT = effectiveBaseDuration
      const timeUsed = isTimeoutSkip ? maxT : Math.max(1, maxT - Math.min(maxT, timeLeft))
      const effectiveDoubleChoice = !isTimeoutSkip && doubleChoiceActive
      const effectiveOptionIds = effectiveDoubleChoice
        ? (overrideOptionIds && overrideOptionIds.length > 0 ? overrideOptionIds : doubleChoicePicks)
        : undefined
      try {
        const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'answer',
            questionId: currentQ.id,
            selectedOptionId,
            selectedOptionIds: effectiveOptionIds,
            timeUsed,
            shieldActive: isTimeoutSkip ? false : shieldActive,
            secondChanceArmed: isTimeoutSkip ? false : secondChanceAvailable,
            turboActive: isTimeoutSkip ? false : turboRemaining > 0,
            burnBonusPct: isTimeoutSkip ? 0 : burnBonusPct,
            maxBetActive: isTimeoutSkip ? false : maxBetActive,
            doubleChoiceActive: effectiveDoubleChoice,
            lightningReflexActive: isTimeoutSkip ? false : lightningReflexActive,
            fenixActive: isTimeoutSkip ? false : fenixActive,
            excludeOptionIds: eliminatedIds,
            powerUsed: isTimeoutSkip ? undefined : activePower,
          }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          if (json?.timedOut) {
            if (freezeTimeoutRef.current) {
              clearTimeout(freezeTimeoutRef.current)
              freezeTimeoutRef.current = null
            }
            pauseStartedAtRef.current = null
            setZeroAbsolutoSecondsLeft(0)
            setFreezeActive(false)
            setServerTimedOut(true)
            setTimeLeft(0)
          }
          const err: any = new Error(json.error || 'Erro ao responder')
          err.timedOut = Boolean(json?.timedOut)
          throw err
        }

        if (!isClassroomRoom) {
          if (json.passiveState) setPassiveState(json.passiveState)
          if (Array.isArray(json.passiveEvents)) {
            for (const ev of json.passiveEvents as PassiveTriggeredEvent[]) {
              triggerPassiveVfx(ev.passiveId, { headline: ev.headline, detail: ev.detail })
            }
          }
        }

        if (json.retryWithSecondChance) {
          setPendingOptionId(null)
          if (json.retrySource === 'segunda_chance') {
            setSecondChanceAvailable(false)
          }
          const elId = json.eliminatedOptionId || selectedOptionId
          if (elId) {
            setEliminatedIds(prev => (prev.includes(elId) ? prev : [...prev, elId]))
          }
          playSfx.power()
          if (json.retrySource === 'milagre') {
            showBanner('🦄 MILAGRE! 2ª tentativa automática liberada!')
          } else if (json.retrySource === 'fenix_passiva') {
            showBanner('🐦‍🔥 FÊNIX! Você renasceu das cinzas — tente outra alternativa!')
          } else {
            if (pauseStartedAtRef.current === null) {
              pauseStartedAtRef.current = Date.now() + serverClockOffsetMsRef.current
            }
            triggerPowerVfx('segunda_chance', '⏳ REBOBINAR! 2ª Chance salvou sua jogada — escolha outra!')
          }
          setSubmitting(false)
          return
        }

        if (freezeTimeoutRef.current) {
          clearTimeout(freezeTimeoutRef.current)
          freezeTimeoutRef.current = null
        }
        pauseStartedAtRef.current = null
        setZeroAbsolutoSecondsLeft(0)
        setFreezeActive(false)
        setShieldActive(false)
        setSecondChanceAvailable(false)
        setBurnBonusPct(0)
        setMaxBetActive(false)
        setDoubleChoiceActive(false)
        setDoubleChoicePicks([])
        setLightningReflexActive(false)
        setFenixActive(false)
        setLocalEnergyOverride(typeof json.energy === 'number' ? json.energy : null)
        if (
          !isClassroomRoom &&
          typeof json.energy === 'number' &&
          json.energy >= MAX_ENERGY &&
          effectivePassives.includes('dragao_ancestral') &&
          !dragaoVfxShownRef.current
        ) {
          dragaoVfxShownRef.current = true
          triggerPassiveVfx('dragao_ancestral')
        }
        if ((json.isCorrect || json.shieldAbsorbed) && turboRemaining > 0) {
          setTurboRemaining(t => Math.max(0, t - 1))
        }

        if (json.pirateProgress?.unlocked) {
          showBanner(
            `🏴‍☠️ ${passivePowerEffects.tesouroPirataTarget}/${passivePowerEffects.tesouroPirataTarget} ACERTOS! Baú do Tesouro Pirata desbloqueado!`
          )
        } else if (typeof json.pirateProgress?.hits === 'number' && json.pirateProgress.hits > 0) {
          playSfx.pirateTreasureStep(json.pirateProgress.hits)
          showBanner(
            `🏴‍☠️ Tesouro Pirata: ${json.pirateProgress.hits}/${passivePowerEffects.tesouroPirataTarget} acertos!`
          )
        } else if (json.pirateProgress?.failed) {
          playSfx.pirateTreasureFailed()
          showBanner('🏴‍☠️ Mapa perdido! Tesouro Pirata encerrado nesta partida.')
        }

        if (json.timeBomb?.nextState) {
          const nextBomb = json.timeBomb.nextState
          setTimeBombState(nextBomb)
          if (json.timeBomb.justDetonated) {
            playSfx.timeBombDetonate()
            setTimeBombDetonateBurstKey(k => k + 1)
            showBanner(
              `💣💥 ${nextBomb.target} ACERTOS CONSECUTIVOS! Bomba Relógio detonada: +${nextBomb.bonusPoints} pontos extras!`
            )
          } else if (json.timeBomb.justProgressed) {
            playSfx.timeBombTick(nextBomb.hits)
            showBanner(`💣 Bomba Relógio: ${nextBomb.hits}/${nextBomb.target} acertos seguidos!`)
          } else if (json.timeBomb.justFailed) {
            playSfx.timeBombFailed()
            showBanner('💣 Bomba desarmada! A sequência consecutiva foi interrompida.')
          }
        }

        if (room?.mode !== 'classroom') {
          if (json.maxBetLost) playSfx.maxBetLost()
          else if (isTimeoutSkip) playSfx.wrong()
          else if (json.isCorrect) playSfx.correct(json.newStreak)
          else if (json.shieldAbsorbed) playSfx.power()
          else playSfx.wrong()

          const nextFeedbackPayload = {
            type: (isTimeoutSkip ? 'timeout' : json.isCorrect ? 'correct' : 'wrong') as FeedbackType,
            shieldAbsorbed: Boolean(json.shieldAbsorbed),
            maxBetActive: Boolean(json.maxBetActive),
            maxBetLost: Boolean(json.maxBetLost),
            doubleChoiceActive: Boolean(json.doubleChoiceActive),
            bombaRelogioBonusPoints: Number(json.bombaRelogioBonusPoints || 0),
            lightningReflexActive: Boolean(json.lightningReflexActive),
            fenixRestoredFrom: Number(json.fenixRestoredFrom || 0),
            passivePctBonusTotal: Number(json.passivePctBonusTotal || 0),
            quantumDuplicated: Boolean(json.quantumDuplicated),
            bigBangBonusPoints: Number(json.bigBangBonusPoints || 0),
            correctText: json.correctOptionText,
            correctImageUrl: json.correctOptionImageUrl,
            explanation: json.explanation,
            points: json.pointsEarned,
            speedBonus: json.speedBonus,
            streakBonus: json.streakBonus,
            comboMultiplier: json.comboMultiplier,
            burnBonusPct: json.energyBurnBonus,
            streakCount: json.newStreak,
            questionIndex: currentQIdx,
          }

          if (isTimeoutSkip && !json.autoAdvanced) {
            if (timeoutFeedbackDelayRef.current) clearTimeout(timeoutFeedbackDelayRef.current)
            timeoutFeedbackDelayRef.current = setTimeout(() => {
              setFeedback(nextFeedbackPayload)
            }, 1150)
          } else {
            setFeedback(nextFeedbackPayload)
          }
        } else if (!isTimeoutSkip) {
          showBanner(
            json.shieldAbsorbed
              ? '🛡️ Escudo armado! Aguarde o professor revelar o resultado 👀'
              : '🔒 Resposta travada! Aguarde o professor revelar o gráfico 👀',
            2200
          )
        }
        await fetchRoomState()
      } catch (err: any) {
        if (isTimeoutSkip) {
          await fetchRoomState()
        } else {
          setPendingOptionId(null)
          if (err?.timedOut) {
            toast.warning(err?.message || 'O tempo desta pergunta já esgotou.')
            await fetchRoomState()
          } else {
            toast.error(err?.message || 'Falha ao enviar resposta.')
          }
        }
      } finally {
        setSubmitting(false)
      }
    },
    [
      currentQ,
      currentQIdx,
      introActive,
      myAnswered,
      submitting,
      powerInteractionLocked,
      isTimeExpired,
      effectiveBaseDuration,
      isClassroomRoom,
      effectivePassives,
      eliminatedIds,
      room?.time_per_question,
      room?.mode,
      timeLeft,
      roomId,
      shieldActive,
      secondChanceAvailable,
      turboRemaining,
      burnBonusPct,
      maxBetActive,
      doubleChoiceActive,
      doubleChoicePicks,
      lightningReflexActive,
      fenixActive,
      activePower,
      triggerPowerVfx,
      triggerPassiveVfx,
      showBanner,
      fetchRoomState,
    ]
  )

  useEffect(() => {
    if (
      !room ||
      !currentQ ||
      !me ||
      isClassroomHostScreen ||
      Boolean(feedback) ||
      !isTimeExpired ||
      myAnswered ||
      submitting ||
      Boolean(pendingOptionId) ||
      powerInteractionLocked ||
      !currentRoundActionKey ||
      timeoutSentKeyRef.current === currentRoundActionKey
    ) {
      return
    }
    timeoutSentKeyRef.current = currentRoundActionKey
    void handleAnswer('timeout_skip')
  }, [
    room,
    currentQ,
    me,
    isClassroomHostScreen,
    feedback,
    isTimeExpired,
    myAnswered,
    submitting,
    pendingOptionId,
    powerInteractionLocked,
    currentRoundActionKey,
    handleAnswer,
  ])

  const handleAdvance = async (action: 'reveal' | 'next' | 'force_abandoned' | 'finish') => {
    playSfx.click()
    try {
      const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/advance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao avançar')
      await fetchRoomState()
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível avançar.')
    }
  }

  const handlePower = async (pid: PlayPowerType) => {
    const info = PLAY_POWERS[pid]
    const configuredCost =
      typeof powerCosts?.[pid] === 'number' && Number.isFinite(powerCosts[pid])
        ? Math.max(0, Math.round(powerCosts[pid]!))
        : info.cost
    const pricing = isClassroomRoom
      ? { cost: configuredCost, source: 'normal' as const }
      : getEffectiveActivePowerCost({
          powerId: pid,
          state: passiveState,
          powerCosts,
          passiveEffects: passivePowerEffects,
        })
    const isFreeGrant = pricing.source === 'free_grant'
    if (
      !currentQ ||
      introActive ||
      !roomAllowedPowers.includes(pid) ||
      myAnswered ||
      isTimeExpired ||
      powerInteractionLocked ||
      (!isFreeGrant && (usedPowers.includes(pid) || usedPowers.length >= maxPowersPerMatch))
    ) {
      return
    }
    if (effectiveEnergy < pricing.cost) {
      showBanner(`⚡ Energia insuficiente (${pricing.cost}⚡ necessários)`)
      return
    }
    if (pid === 'swap' && !hasReserve) {
      showBanner('Sem questão reserva disponível nesta sala.')
      return
    }
    if (pid === 'fenix' && fenixRestoreStreak < 2) {
      showBanner('🐦‍🔥 Fênix disponível apenas após perder um combo ≥ 2')
      return
    }
    if (pid === 'aposta_maxima' && (shieldActive || secondChanceAvailable || doubleChoiceActive)) {
      showBanner('🎯 Aposta Máxima não pode ser combinada com Escudo, 2ª Chance ou Dupla Escolha!')
      return
    }
    if ((pid === 'shield' || pid === 'segunda_chance' || pid === 'dupla_escolha') && maxBetActive) {
      showBanner('🎯 Aposta Máxima ativa: defesas bloqueadas nesta questão!')
      return
    }
    if (pid === 'dupla_escolha' && secondChanceAvailable) {
      showBanner('🎯 Dupla Escolha não pode ser combinada com 2ª Chance na mesma questão!')
      return
    }
    if (pid === 'segunda_chance' && doubleChoiceActive) {
      showBanner('⏳ 2ª Chance não pode ser combinada com Dupla Escolha na mesma questão!')
      return
    }
    const availableOptsForDouble = (currentQ.options || []).filter(
      (o: any) => !eliminatedIds.includes(o.id) && trapOptionId !== o.id
    ).length
    if (pid === 'dupla_escolha' && availableOptsForDouble < 2) {
      showBanner('🎯 São necessárias pelo menos 2 alternativas livres para Dupla Escolha!')
      return
    }

    setPowerBusy(true)
    try {
      let json: any = null
      if (pid === 'dica') {
        const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'power_hint', questionId: currentQ.id }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao ativar dica.')
        setHintText(json.hint || 'Observe os termos principais do enunciado.')
      } else if (pid === 'detector_pegadinha') {
        const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'power_trap',
            questionId: currentQ.id,
            excludeOptionIds: eliminatedIds,
          }),
        })
        json = await res.json()
        if (!res.ok || !json.trapOptionId) throw new Error(json.error || 'Erro ao detectar pegadinha.')
        setTrapOptionId(json.trapOptionId)
        setTrapReason(json.trapReason || 'Cuidado: essa alternativa é uma pegadinha comum.')
      } else if (pid === 'eliminate') {
        const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'power_eliminate',
            questionId: currentQ.id,
            excludeOptionIds: Array.from(new Set([...eliminatedIds, ...(trapOptionId ? [trapOptionId] : [])])),
          }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao eliminar alternativas.')
        const removed = Array.isArray(json.eliminatedOptionIds) ? json.eliminatedOptionIds : []
        setEliminatedIds(prev => Array.from(new Set([...prev, ...removed])))
      } else if (pid === 'swap') {
        const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'power_swap', questionId: currentQ.id }),
        })
        json = await res.json()
        if (!res.ok || !json.replacementQuestion) {
          throw new Error(json.error || 'Erro ao trocar questão.')
        }
        setSwappedQByIdx(prev => ({ ...prev, [currentQIdx]: json.replacementQuestion }))
        setHasReserve(false)
        setEliminatedIds([])
        setTrapOptionId(null)
        setTrapReason(null)
        setHintText(null)
        setDoubleChoicePicks([])
      } else {
        const res = await apiFetch(`/api/impacto-play/rooms/${roomId}/answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'power_activate', powerId: pid, questionId: currentQ.id }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao ativar poder.')

        if (pid === 'shield') {
          setShieldActive(true)
        } else if (pid === 'turbo') {
          setTurboRemaining(powerEffects.turboHits)
        } else if (pid === 'segunda_chance') {
          setSecondChanceAvailable(true)
        } else if (pid === 'queima') {
          setBurnBonusPct(powerEffects.supernovaBonusPct)
        } else if (pid === 'aposta_maxima') {
          setMaxBetActive(true)
        } else if (pid === 'dupla_escolha') {
          setDoubleChoiceActive(true)
          setDoubleChoicePicks([])
        } else if (pid === 'reflexo_relampago') {
          setLightningReflexActive(true)
        } else if (pid === 'fenix') {
          setFenixActive(true)
        } else if (pid === 'freeze') {
          if (freezeTimeoutRef.current) clearTimeout(freezeTimeoutRef.current)
          const syncedNow = Date.now() + serverClockOffsetMsRef.current
          if (pauseStartedAtRef.current === null) {
            pauseStartedAtRef.current = syncedNow
          }
          const freezeMs = powerEffects.freezeSeconds * 1000
          bonusMsRef.current += freezeMs
          setFreezeActive(true)
          const nextRem = computeRemainingAt(pauseStartedAtRef.current)
          setTimeLeft(nextRem)
          setMaxTimerDisplay(m => Math.max(m, nextRem))

          freezeTimeoutRef.current = setTimeout(() => {
            setFreezeActive(false)
          }, freezeMs)
        }
      }

      if (pid === 'aposta_maxima') playSfx.powerMaxBet()
      else if (pid === 'reflexo_relampago') playSfx.powerBulletTime()
      else if (pid === 'fenix') playSfx.powerPhoenix()
      else if (pid === 'detector_pegadinha') playSfx.powerTrapRadar()
      else if (pid === 'dupla_escolha') playSfx.doubleChoiceActivate()
      else if (pid === 'bomba_relogio') playSfx.timeBombActivate()
      else playSfx.power()

      if (json?.timeBombState) setTimeBombState(json.timeBombState)
      if (!isClassroomRoom) {
        if (json?.passiveState) setPassiveState(json.passiveState)
        if (Array.isArray(json?.passiveEvents)) {
          for (const ev of json.passiveEvents as PassiveTriggeredEvent[]) {
            triggerPassiveVfx(ev.passiveId, { headline: ev.headline, detail: ev.detail })
          }
        }
      }

      if (typeof json?.remainingEnergy === 'number') {
        setLocalEnergyOverride(json.remainingEnergy)
      }
      if (json?.consumesNormalSlot !== false) {
        setUsedPowers(prev => [...prev, pid])
      }
      setActivePower(pid)
      if (pauseStartedAtRef.current === null) {
        pauseStartedAtRef.current = Date.now() + serverClockOffsetMsRef.current
      }
      triggerPowerVfx(pid)
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível ativar o poder.')
    } finally {
      setPowerBusy(false)
    }
  }

  const handleLeave = async () => {
    if (isHost && room?.status !== 'finished') {
      playSfx.click()
      setCancelDialogOpen(true)
      return
    }
    if (isStaffObserver) {
      router.push(getArenaReturnHref())
      return
    }
    await apiFetch(`/api/impacto-play/rooms/${roomId}`, { method: 'DELETE' }).catch(() => {})
    router.push(getArenaReturnHref())
  }

  const handleConfirmCancelRoom = async () => {
    if (cancellingRoom) return
    setCancellingRoom(true)
    roomCancelledLocallyRef.current = true
    playSfx.click()
    try {
      const res = await apiFetch(`/api/impacto-play/rooms/${roomId}`, { method: 'DELETE' })
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        throw new Error(json.error || 'Não foi possível cancelar a sala.')
      }
      setCancelDialogOpen(false)
      toast.success('Sala cancelada e encerrada para todos os participantes.')
      router.push(room?.mode === 'classroom' ? '/impacto-play/professor' : getArenaReturnHref())
    } catch (err: any) {
      roomCancelledLocallyRef.current = false
      toast.error(err?.message || 'Erro ao cancelar a sala.')
    } finally {
      setCancellingRoom(false)
    }
  }

  if (loading || !room) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin text-violet-400" size={40} />
      </div>
    )
  }

  const cancelDialog = (
    <dialog
      ref={cancelDialogRef}
      onCancel={() => !cancellingRoom && setCancelDialogOpen(false)}
      onClick={e => {
        if (e.target === cancelDialogRef.current && !cancellingRoom) setCancelDialogOpen(false)
      }}
      className="play-dialog w-full max-w-md"
    >
      <div className="play-card rounded-3xl p-6 space-y-5 border border-rose-400/35 shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center shrink-0">
            <AlertTriangle className="text-rose-300" size={22} />
          </div>
          <div>
            <h3 className="text-lg font-black text-white">Cancelar esta sala?</h3>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Todos os participantes conectados serão desconectados imediatamente e a partida em andamento não computará pontos ou XP.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={cancellingRoom}
            onClick={() => setCancelDialogOpen(false)}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50"
          >
            Continuar Sala
          </button>
          <button
            type="button"
            disabled={cancellingRoom}
            onClick={handleConfirmCancelRoom}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-lg"
          >
            {cancellingRoom ? <Loader2 size={14} className="animate-spin" /> : <Ban size={14} />}
            {cancellingRoom ? 'Cancelando...' : 'Sim, Cancelar Sala'}
          </button>
        </div>
      </div>
    </dialog>
  )

  const renderRoomContent = () => {
    // ══════════════════════════════════════════════════════════════════════════
    // 1. FINISHED — PÓDIO OLÍMPICO & RANKING DA SALA
    // ══════════════════════════════════════════════════════════════════════════
    if (room.status === 'finished' && !feedback) {
    const {
      sorted: resolvedSorted,
      winners: resolvedWinners,
      isDraw: resolvedIsDraw,
      teamSummary: resolvedTeamSummary,
    } = resolveRoomWinners(players, room.mode)
    const sorted = resolvedSorted.map(entry => entry.raw)
    const champ = sorted[0]
    const meRowFinished = players.find(p => p.player_id === myPlayerId)
    const hasTeamOpposition =
      room.mode === '2v2' &&
      players.some(p => (p.team || 'A') === 'A') &&
      players.some(p => (p.team || 'A') === 'B')
    const isTeamDraw = hasTeamOpposition && resolvedTeamSummary?.winningTeam === 'draw'
    const isMatchDraw = hasTeamOpposition ? isTeamDraw : resolvedIsDraw
    const iWon = Boolean(
      meRowFinished &&
        !meRowFinished.has_forfeit &&
        players.length > 1 &&
        (hasTeamOpposition
          ? resolvedTeamSummary?.winningTeam &&
            resolvedTeamSummary.winningTeam !== 'draw' &&
            resolvedTeamSummary.winningTeam === (meRowFinished.team || 'A')
          : !resolvedIsDraw && resolvedWinners.some(w => w.playerId === myPlayerId))
    )
    const isClassroomHost = room.mode === 'classroom' && isHost
    const isStaffPlayingThisRoom = Boolean(isStaffViewer && !isClassroomHost && !isStaffObserver)
    const canClaimArenaCrate = Boolean(
      !isClassroomHost && !isStaffObserver && meRowFinished && !meRowFinished.has_forfeit && roomCrateEligible
    )
    return (
      <div className="min-h-screen flex items-center justify-center p-4 sm:p-8">
        <DuelResultCinematic
          open={showRoomCinematic}
          outcome={isMatchDraw ? 'draw' : iWon ? 'victory' : 'podium'}
          isStaffNoXp={isStaffPlayingThisRoom}
          headline={
            isMatchDraw
              ? 'Empate na Arena!'
              : iWon
                ? room.mode === '2v2'
                  ? 'Equipe Campeã!'
                  : 'Campeão da Arena!'
                : 'Pódio da Arena!'
          }
          subtitle={`${room.title || `Tema: ${room.theme}`} • ${room.total_questions} questões`}
          primaryName={champ?.player_name || 'Campeão'}
          primaryAvatar={champ?.avatar_compose || null}
          primaryScore={Number(champ?.detailed_score || 0)}
          primaryCorrect={champ?.score}
          totalQuestions={room.total_questions}
          secondaryName={sorted[1]?.player_name}
          secondaryAvatar={sorted[1]?.avatar_compose || null}
          secondaryScore={sorted[1] ? Number(sorted[1].detailed_score || 0) : undefined}
          onDismiss={() => {
            setShowRoomCinematic(false)
            const latest = myLatestTelemetryRef.current
            const initial = initialMyLevelRef.current
            const meRow = players.find(p => p.player_id === myPlayerId)
            const openArenaCrateIfPending = () => {
              if (canClaimArenaCrate && !crateAutoOpenedRef.current) {
                crateAutoOpenedRef.current = true
                setShowCrateModal(true)
              }
            }
            if (!isClassroomHost && !isStaffViewer && latest && initial !== null && latest.level > initial) {
              triggerLevelUpCinematic({
                playerId: myPlayerId,
                oldLevel: initial,
                newLevel: latest.level,
                totalXp: latest.xp,
                duelWins: latest.duelWins,
                displayName: meRow?.player_name,
                avatar: meRow?.avatar_compose || null,
                source: 'arena',
                onAfterDismiss: openArenaCrateIfPending,
              })
            } else {
              openArenaCrateIfPending()
            }
          }}
        />
        {canClaimArenaCrate && (
          <RewardCrateModal
            open={showCrateModal}
            source="arena"
            matchId={room.id}
            onClose={handleCloseCrate}
          />
        )}
        {!isClassroomHost &&
          !isStaffObserver &&
          !isClassroomRoom &&
          passiveState.pirateTreasureStatus === 'unlocked' &&
          room?.id && (
            <RewardCrateModal
              open={showPirateCrateModal}
              source="pirate"
              matchId={`match:${room.id}`}
              onClose={handleClosePirateCrate}
              onRewardClaimed={handlePirateCrateClaimed}
            />
          )}
        <motion.div
          initial={{ opacity: 0, y: 16, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="play-card rounded-[2.5rem] p-6 sm:p-10 max-w-4xl w-full space-y-7 text-center relative overflow-hidden border border-amber-400/35 shadow-[0_0_80px_rgba(251,191,36,0.16)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-[11px] font-black text-amber-200">
              🏆 Arena Finalizada
            </span>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {!isClassroomHost &&
                !isStaffObserver &&
                !isClassroomRoom &&
                passiveState.pirateTreasureStatus === 'unlocked' &&
                room?.id &&
                !pirateCrateClaimed && (
                  <button
                    type="button"
                    onClick={() => setShowPirateCrateModal(true)}
                    className="play-power-sheen px-3 py-1 rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer shadow-lg hover:brightness-110 transition-all"
                  >
                    🏴‍☠️ Abrir Baú Pirata
                  </button>
                )}
              {canClaimArenaCrate && (
                <button
                  type="button"
                  onClick={() => setShowCrateModal(true)}
                  className="play-power-sheen px-3 py-1 rounded-full bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 text-[11px] font-black text-amber-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Gift size={12} className="text-amber-300" />{' '}
                  {roomCrateTier && CRATE_TIER_META[roomCrateTier]
                    ? `${CRATE_TIER_META[roomCrateTier].emoji} ${CRATE_TIER_META[roomCrateTier].label}`
                    : 'Caixa da Arena'}
                </button>
              )}
              {!isClassroomHost &&
                !isStaffObserver &&
                meRowFinished &&
                !meRowFinished.has_forfeit &&
                !canClaimArenaCrate &&
                roomCrateChancePct !== null && (
                  <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] font-bold text-slate-400 inline-flex items-center gap-1">
                    🎲 Caixa não sorteada ({roomCrateChancePct}% de chance)
                  </span>
                )}
              <button
                type="button"
                onClick={() => setShowRoomCinematic(true)}
                className="play-power-sheen px-3 py-1 rounded-full bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-[11px] font-black text-violet-100 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Sparkles size={12} className="text-amber-300" /> Rever Animação
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-5xl mb-1">🏆</div>
            <h1 className="text-3xl sm:text-4xl font-black text-white play-display play-text-gradient">
              Pódio da Arena!
            </h1>
            <p className="text-sm text-slate-300">
              {room.title || `Tema: ${room.theme}`} • {room.total_questions} questões
            </p>
          </div>

          {/* Top 3 Podium */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            {sorted.slice(0, 3).map((p, idx) => (
              <motion.div
                key={p.id}
                initial={{ y: 24, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: idx * 0.14, duration: 0.4, ease: 'easeOut' }}
                className={`rounded-3xl p-5 border flex flex-col items-center gap-3 ${
                  idx === 0
                    ? 'bg-gradient-to-b from-amber-500/20 via-amber-900/15 to-slate-950/90 border-amber-400/60 shadow-[0_0_32px_rgba(251,191,36,0.22)] sm:order-2 sm:pb-7'
                    : idx === 1
                      ? 'play-subcard border-slate-300/35 sm:order-1'
                      : 'play-subcard border-orange-400/35 sm:order-3'
                }`}
              >
                <span className="text-3xl">{idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}</span>
                <AvatarComposer
                  avatarUrl={p.avatar_compose?.avatarUrl}
                  backgroundUrl={p.avatar_compose?.backgroundUrl}
                  borderUrl={p.avatar_compose?.borderUrl}
                  stickerUrls={p.avatar_compose?.stickerUrls}
                  passivePowerIds={room.mode === 'classroom' ? [] : (p.avatar_compose?.passivePowers || [])}
                  size={idx === 0 ? 'lg' : 'md'}
                  isFloating={idx === 0}
                />
                <div>
                  <div className="text-base font-black text-white">{p.player_name}</div>
                  <div className="text-xs text-slate-300">{p.score} acertos</div>
                </div>
                <div className="text-xl font-black text-amber-300 tabular-nums">
                  <AnimatedNumber to={p.detailed_score || 0} suffix=" pts" />
                </div>
              </motion.div>
            ))}
          </div>

          {/* Remaining players */}
          {sorted.length > 3 && (
            <div className="rounded-2xl bg-slate-950/60 border border-white/10 divide-y divide-white/8 text-left">
              {sorted.slice(3).map((p, i) => (
                <div key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <span className="font-bold text-white">
                    #{i + 4} {p.player_name}
                  </span>
                  <span className="font-black text-cyan-300">{p.detailed_score} pts</span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                const urlAluno = typeof window !== 'undefined'
                  ? (new URLSearchParams(window.location.search).get('alunoId') || readPlayFamilyContextCookie())
                  : ''
                const base = `/impacto-play/historico/${room.id}?from=${isHost && room.mode === 'classroom' ? 'professor' : 'arena'}`
                router.push(urlAluno && !isHost ? `${base}&alunoId=${encodeURIComponent(urlAluno)}` : base)
              }}
              className="px-6 py-4 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/45 text-cyan-200 font-black text-sm cursor-pointer transition-colors"
            >
              📋 Ver Participantes, Pontuação e Q&amp;A
            </button>
            <button
              type="button"
              onClick={() => router.push(isHost && room.mode === 'classroom' ? '/impacto-play/professor' : getArenaReturnHref())}
              className="play-power-sheen px-8 py-4 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 text-white font-black text-sm cursor-pointer shadow-xl shadow-violet-950/50"
            >
              Voltar ao Lobby
            </button>
          </div>
        </motion.div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 2. WAITING LOBBY (KAHOOT TELÃO OU 1v1/2v2 ESPERA)
  // ══════════════════════════════════════════════════════════════════════════
  if (room.status === 'waiting') {
    const isClassroomHost = room.mode === 'classroom' && isHost

    return (
      <div className="min-h-screen max-w-5xl mx-auto p-4 sm:p-8 flex flex-col justify-between gap-6">
        <div className="flex items-center justify-between gap-3">
          {isHost ? (
            <button
              type="button"
              onClick={handleLeave}
              className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-xs font-black text-rose-200 flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Ban size={14} /> Cancelar Sala
            </button>
          ) : (
            <button
              type="button"
              onClick={handleLeave}
              className="px-4 py-2 rounded-xl bg-white/8 text-xs font-bold text-slate-300 hover:text-white flex items-center gap-2 cursor-pointer"
            >
              <ArrowLeft size={15} /> Sair da Sala
            </button>
          )}
          <span className="px-3.5 py-1.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-xs font-black text-violet-200 uppercase">
            {room.mode === 'classroom' ? '📺 Arena Kahoot da Turma' : `⚔️ Modo ${room.mode}`}
          </span>
        </div>

        <div className="play-card rounded-[2.5rem] p-6 sm:p-10 text-center space-y-6">
          {isClassroomHost ? (
            <div className="flex flex-col md:flex-row items-center justify-center gap-8">
              {qrDataUrl && (
                <div className="p-4 rounded-3xl bg-white shadow-2xl">
                  <img src={qrDataUrl} alt="QR Code da Arena" className="w-44 h-44" />
                </div>
              )}
              <div className="space-y-3 text-center md:text-left">
                <span className="text-xs font-black uppercase tracking-widest text-cyan-300">
                  Peça aos alunos para entrarem no Impacto Play com o PIN:
                </span>
                <div className="text-6xl sm:text-7xl font-black tracking-[0.18em] text-white play-display">
                  {room.code}
                </div>
                <p className="text-sm text-slate-400 font-semibold">
                  {room.title || room.theme} • {room.turma_nome || 'Turma livre'} • {room.total_questions} questões
                  {room.powers_enabled === false
                    ? ' • 🚫 Sem Poderes'
                    : roomAllowedPowers.length < fullPowerPool.length
                      ? ` • ⚡ ${roomAllowedPowers.length} Poderes`
                      : ''}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {room.is_private && room.code ? (
                <>
                  <span className="text-xs font-black uppercase tracking-widest text-violet-300 block">
                    🔒 PIN DA SALA PRIVADA
                  </span>
                  <div className="text-5xl font-black tracking-[0.2em] text-white play-display">{room.code}</div>
                  <p className="text-xs text-slate-300">
                    Compartilhe este PIN com quem vai duelar com você.
                  </p>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-xs font-black uppercase tracking-wider text-emerald-200">
                    🌐 Sala Pública • Entrada Livre (Sem PIN)
                  </span>
                  <p className="text-xs text-slate-300">
                    Qualquer colega pode entrar direto pelo Lobby da Arena sem precisar de código PIN.
                  </p>
                </>
              )}

              <p className="text-sm font-bold text-slate-200">
                {room.title ||
                  `Tema: ${PLAY_THEMES.find(t => t.id === room.theme)?.label || room.theme}`}{' '}
                • {room.total_questions} questões
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2">
                {room.auto_balance ? (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-xs font-black text-cyan-200">
                    🤖 Balanceamento IA por série ativo
                    {room.auto_balance_grade ? ` • Ajustado para ${room.auto_balance_grade}` : ''}
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-800/80 border border-white/15 text-xs font-black text-slate-300">
                    🎯 Nível fixo{room.serie_nome ? ` • ${room.serie_nome}` : ''} (sem equilibrar)
                  </div>
                )}
                {room.powers_enabled === false ? (
                  <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-rose-500/15 border border-rose-400/35 text-xs font-black text-rose-200">
                    🚫 Modo Clássico (Sem Poderes)
                  </div>
                ) : (
                  roomAllowedPowers.length < fullPowerPool.length && (
                    <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-xs font-black text-amber-200">
                      ⚡ {roomAllowedPowers.length} Poderes Selecionados
                    </div>
                  )
                )}
              </div>
            </div>
          )}

          {/* Players Grid */}
          <div className="space-y-3">
            <div className="text-xs font-black uppercase tracking-widest text-slate-300 flex items-center justify-center gap-2">
              <Users size={14} /> Jogadores Conectados ({players.length})
            </div>

            {players.length === 0 ? (
              <p className="text-sm text-slate-300 py-6">Aguardando alunos entrarem na sala...</p>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-4 py-2">
                {players.map(p => (
                  <motion.div
                    key={p.id}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    className="play-subcard p-3.5 rounded-2xl flex flex-col items-center gap-1.5 min-w-[120px]"
                  >
                    <AvatarComposer
                      avatarUrl={p.avatar_compose?.avatarUrl}
                      backgroundUrl={p.avatar_compose?.backgroundUrl}
                      borderUrl={p.avatar_compose?.borderUrl}
                      stickerUrls={p.avatar_compose?.stickerUrls}
                      passivePowerIds={room.mode === 'classroom' ? [] : (p.avatar_compose?.passivePowers || [])}
                      size="sm"
                    />
                    <div className="text-xs font-black text-white truncate max-w-[110px]">{p.player_name}</div>
                    {(p.player_serie || p.avatar_compose?.serie) && (
                      <span className="text-[10px] font-bold text-cyan-300">
                        {p.player_serie || p.avatar_compose?.serie}
                      </span>
                    )}
                    {room.mode !== 'classroom' && (
                      <span
                        className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                          p.is_ready ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {p.is_ready ? '✓ Pronto' : 'Aguardando'}
                      </span>
                    )}
                  </motion.div>
                ))}
              </div>
            )}
          </div>

          {/* CTA */}
          {isClassroomHost ? (
            <button
              type="button"
              disabled={players.length === 0 || readyBusy}
              onClick={handleReadyOrStart}
              className="px-10 py-4 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-white font-black text-base shadow-xl disabled:opacity-40 inline-flex items-center gap-2 cursor-pointer"
            >
              <Play size={18} /> {readyBusy ? 'Iniciando...' : `INICIAR ARENA (${players.length} alunos)`}
            </button>
          ) : isStaffObserver ? (
            <div className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-violet-500/15 border border-violet-400/35 text-violet-200 text-sm font-black">
              👁️ Visualização Docente • Aguardando o início da sala...
            </div>
          ) : room.mode === 'classroom' ? (
            <div className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-sm font-black">
              <CheckCircle2 size={18} /> Você está dentro! Aguardando o professor iniciar...
            </div>
          ) : (
            <button
              type="button"
              disabled={Boolean(me?.is_ready) || readyBusy}
              onClick={handleReadyOrStart}
              className="px-10 py-4 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 text-white font-black text-base disabled:opacity-50 cursor-pointer"
            >
              {readyBusy
                ? '⚖️ Balanceando e iniciando...'
                : me?.is_ready
                  ? '✓ Pronto! Aguardando oponente...'
                  : '⚡ ESTOU PRONTO!'}
            </button>
          )}
        </div>
        <div />
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 3. CLASSROOM HOST / STAFF OBSERVER TELÃO (MODO KAHOOT AO VIVO)
  // ══════════════════════════════════════════════════════════════════════════
  if (room.mode === 'classroom' && (isHost || isStaffObserver) && currentQ) {
    const answeredCount = players.filter(p => p.has_answered_current).length
    const answeredPct = Math.min(100, Math.round((answeredCount / Math.max(1, players.length)) * 100))
    const isReveal = room.status === 'question_reveal'
    const hostUrgentTime = !isReveal && !introActive && timeLeft > 0 && timeLeft <= 10 ? timeLeft : 0
    const hostTimedOut = Boolean(!isReveal && !introActive && timeLeft <= 0)
    const hasCorrectVotes = Boolean(
      currentQ.correctOptionId && Number(distribution[currentQ.correctOptionId] || 0) > 0
    )

    return (
      <div className="min-h-screen max-w-6xl mx-auto p-4 sm:p-8 flex flex-col gap-5 relative">
        <ArenaAmbientBackdrop
          danger={hostUrgentTime > 0}
          urgentTimeLeft={hostUrgentTime}
          revealed={isReveal}
          correctReveal={isReveal && hasCorrectVotes}
        />

        {!isReveal && currentIntroKey && (
          <QuestionIntroSplash
            key={currentIntroKey}
            questionKey={currentIntroKey}
            questionNumber={(room.current_question || 0) + 1}
            totalQuestions={room.total_questions}
            subtitle={room.title || PLAY_THEMES.find(t => t.id === room.theme)?.label || room.theme}
            modeLabel="📺 Telão Ao Vivo"
            onComplete={handleIntroComplete}
          />
        )}

        {/* Top Host Broadcast Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="px-3.5 py-1.5 rounded-xl bg-violet-500/25 border border-violet-400/45 text-violet-100 font-black text-xs tracking-wider">
              PIN {room.code}
            </span>
            <span className="px-3.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-white font-black text-xs">
              Questão {(room.current_question || 0) + 1}/{room.total_questions}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
            {/* Live Class Participation Pill with Mini Fill */}
            <div className="px-3.5 py-2 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center gap-2.5">
              <span className="text-cyan-200 text-xs sm:text-sm font-black tabular-nums">
                {answeredCount}/{players.length} responderam
              </span>
              <div className="w-16 h-2 rounded-full bg-slate-950/90 overflow-hidden border border-white/10">
                <motion.div
                  animate={{ scaleX: answeredPct / 100 }}
                  initial={false}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                  className="h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                />
              </div>
            </div>

            <motion.span
              key={hostUrgentTime > 0 ? `host-tick-${timeLeft}` : hostTimedOut ? 'host-expired' : 'host-steady'}
              initial={hostUrgentTime > 0 ? { scale: hostUrgentTime <= 5 ? 1.32 : 1.2, rotate: timeLeft % 2 === 0 ? -4 : 4 } : false}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 16 }}
              className={`rounded-2xl border font-black flex items-center gap-2 tabular-nums transition-all ${
                isReveal
                  ? 'px-4 py-2 bg-emerald-500/20 border-emerald-400/45 text-emerald-200 text-base sm:text-lg'
                  : hostTimedOut
                    ? 'px-4 py-2 bg-rose-500/30 border-rose-400/75 text-rose-100 text-base sm:text-lg shadow-[0_0_24px_rgba(244,63,94,0.45)]'
                    : hostUrgentTime > 0
                      ? 'px-5 py-2.5 bg-gradient-to-r from-rose-600/40 via-amber-500/25 to-pink-600/35 border-2 border-rose-300/80 text-white text-2xl sm:text-3xl shadow-[0_0_32px_rgba(244,63,94,0.55)]'
                      : 'px-4 py-2 bg-amber-500/20 border-amber-400/45 text-amber-200 text-base sm:text-lg'
              }`}
            >
              <AnimatedHourglass
                mode={
                  isReveal
                    ? 'revealed'
                    : hostTimedOut
                      ? 'expired'
                      : hostUrgentTime > 0
                        ? hostUrgentTime <= 5
                          ? 'critical'
                          : 'urgent'
                        : 'normal'
                }
                timeLeft={isReveal ? 0 : timeLeft}
                maxTime={maxTimerDisplay}
                className={hostUrgentTime > 0 ? 'w-8 h-8 sm:w-9 sm:h-9' : 'w-6 h-6'}
              />
              <span>
                {isReveal ? 'REVELADO' : timeLeft <= 0 ? '00s • TEMPO ESGOTADO' : `${String(timeLeft).padStart(2, '0')}s`}
              </span>
            </motion.span>

            <button
              type="button"
              onClick={handleLeave}
              className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {isHost ? (
                <>
                  <Ban size={14} /> Cancelar Sala
                </>
              ) : (
                <>
                  <ArrowLeft size={14} /> Voltar
                </>
              )}
            </button>
          </div>
        </div>

        {/* Question or Reveal Stage on Projector */}
        <AnimatePresence mode="wait">
          {isReveal ? (
            <motion.div
              key={`host-reveal-${currentQ.id}`}
              initial={{ opacity: 0, y: 14, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="play-card rounded-[2rem] p-6 sm:p-8 text-center space-y-6 border border-emerald-400/35 shadow-[0_0_65px_rgba(16,185,129,0.16)]"
            >
              <ClassroomRevealStage
                variant="host"
                question={currentQ}
                distribution={distribution}
                totalPlayers={players.length}
                questionNumber={(room.current_question || 0) + 1}
                totalQuestions={room.total_questions}
              />
            </motion.div>
          ) : (
            <motion.div
              key={`host-open-${currentQ.id}`}
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ type: 'spring', stiffness: 280, damping: 24 }}
              className="play-card rounded-[2rem] p-6 sm:p-8 text-center space-y-6 relative overflow-hidden border border-white/15"
            >
              {/* Live Projector Timer Strip */}
              <div className="h-2.5 w-full rounded-full bg-slate-950/90 overflow-hidden border border-white/10">
                <motion.div
                  animate={{ scaleX: Math.min(1, Math.max(0, timeLeft / Math.max(1, maxTimerDisplay))) }}
                  initial={false}
                  transition={{ duration: 0.35, ease: 'linear' }}
                  className={`h-full w-full origin-left rounded-full ${
                    hostUrgentTime > 0 || hostTimedOut
                      ? 'bg-gradient-to-r from-rose-600 via-amber-400 to-pink-500'
                      : 'bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-500'
                  }`}
                />
              </div>

              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.08, duration: 0.32 }}
              >
                <QuestionStemWithImages
                  questionText={currentQ.questionText}
                  questionImages={currentQ.questionImages}
                  variant="room-host"
                  centered
                  textClassName="text-2xl sm:text-4xl font-black text-white leading-tight play-display"
                />
              </motion.div>

              <TimedOutOptionsStage
                timedOut={hostTimedOut}
                title="Tempo esgotado!"
                subtitle="A areia do telão acabou! Clique em Revelar Resposta para mostrar o gráfico da turma."
                badgeLabel="Telão Travado • 00s"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {currentQ.options.map((opt: any, idx: number) => {
                    const spanOdd =
                      currentQ.options.length % 2 === 1 && idx === currentQ.options.length - 1
                        ? 'sm:col-span-2'
                        : ''
                    return (
                      <motion.div
                        key={opt.id}
                        initial={{ opacity: 0, y: 16, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{
                          delay: 0.14 + idx * 0.06,
                          type: 'spring',
                          stiffness: 320,
                          damping: 22,
                        }}
                        className={`play-opt-${idx % 5} play-power-sheen ${spanOdd} rounded-2xl p-5 text-left text-white font-black flex items-center gap-4`}
                      >
                        <span className="w-10 h-10 rounded-xl bg-black/25 border border-white/20 flex items-center justify-center text-lg shrink-0">
                          {SHAPES[idx % 5]}
                        </span>
                        <QuestionOptionContent
                          opt={opt}
                          textClassName="text-base sm:text-lg"
                          imageClassName="max-h-28"
                        />
                      </motion.div>
                    )
                  })}
                </div>
              </TimedOutOptionsStage>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Host Controls + Top 6 Leaderboard */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full">
            {[...players]
              .sort((a, b) => (b.detailed_score || 0) - (a.detailed_score || 0))
              .slice(0, 6)
              .map((p, idx) => {
                const ansList: any[] = Array.isArray(p.answer_data) ? p.answer_data : []
                const qAns = ansList.find((a: any) => a.questionId === currentQ?.id)
                const powerEmoji = qAns?.powerUsed ? PLAY_POWERS[qAns.powerUsed as PlayPowerType]?.emoji : null
                return (
                  <motion.div
                    key={p.id}
                    layout
                    className={`px-3.5 py-2 rounded-xl border text-xs font-bold text-white whitespace-nowrap flex items-center gap-1.5 ${
                      idx === 0
                        ? 'bg-amber-500/15 border-amber-400/45 shadow-[0_0_18px_rgba(251,191,36,0.18)]'
                        : 'bg-white/10 border-white/10'
                    }`}
                  >
                    {idx === 0 && <Crown size={12} className="text-amber-400" />}
                    <span>{p.player_name.split(' ')[0]}:</span>
                    <span className="text-cyan-300 font-black tabular-nums">
                      <AnimatedNumber to={Number(p.detailed_score || 0)} durationMs={550} />
                    </span>
                    {Number(p.streak || 0) >= 2 && (
                      <span className="text-orange-300 font-black">🔥{p.streak}x</span>
                    )}
                    {powerEmoji && <span title="Poder utilizado">{powerEmoji}</span>}
                  </motion.div>
                )
              })}
          </div>

          {isHost && (
            <div className="flex flex-wrap items-center gap-3">
              {players.some(p => Array.isArray(p.answer_data) && p.answer_data.length > 0) && (
                <button
                  type="button"
                  onClick={() => handleAdvance('finish')}
                  className="px-4 py-3.5 rounded-2xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-black text-xs cursor-pointer transition-colors"
                >
                  Encerrar e Salvar Pódio
                </button>
              )}
              {!isReveal ? (
                <button
                  type="button"
                  onClick={() => handleAdvance('reveal')}
                  className="play-power-sheen px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-110 text-slate-950 font-black text-sm cursor-pointer shadow-lg shadow-amber-950/40 transition-all active:scale-95"
                >
                  Revelar Resposta
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAdvance('next')}
                  className="play-power-sheen px-6 py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 hover:brightness-110 text-white font-black text-sm flex items-center gap-2 cursor-pointer shadow-lg shadow-violet-950/50 transition-all active:scale-95"
                >
                  <span>{(room.current_question || 0) + 1 >= room.total_questions ? 'Ver Pódio Final' : 'Próxima Pergunta'}</span>
                  <SkipForward size={16} />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 3B. STAFF OBSERVER PARA SALAS 1v1 / 2v2 AO VIVO (SOMENTE VISUALIZAÇÃO)
  // ══════════════════════════════════════════════════════════════════════════
  if (isStaffObserver && currentQ) {
    return (
      <div className="min-h-screen max-w-5xl mx-auto p-4 sm:p-8 flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={handleLeave}
            className="px-3.5 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft size={14} /> Voltar às Salas
          </button>
          <span className="px-3.5 py-1.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-xs font-black text-violet-200 uppercase">
            👁️ Visualização Docente • Modo {room.mode}
          </span>
        </div>

        <HeroTimerBar
          timeLeft={timeLeft}
          maxTime={maxTimerDisplay}
          bonusMaxTime={room.time_per_question || 30}
          freezeActive={false}
          isRevealed={false}
        />

        <div className="play-card rounded-3xl p-5 sm:p-8 space-y-6 border border-white/15">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-xs font-black uppercase tracking-wider text-violet-200">
              Questão {(room.current_question || 0) + 1} de {room.total_questions}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {players.map(p => (
                <span
                  key={p.id}
                  className="px-3 py-1 rounded-xl play-subcard border border-white/12 text-xs font-bold text-white"
                >
                  {p.player_name.split(' ')[0]}: <strong className="text-cyan-300">{p.detailed_score || 0} pts</strong>
                  {p.has_answered_current ? ' ✓' : ''}
                </span>
              ))}
            </div>
          </div>

          <QuestionStemWithImages
            questionText={currentQ.questionText}
            questionImages={currentQ.questionImages}
            variant="room-player"
            textClassName="text-xl sm:text-2xl font-extrabold text-white leading-snug"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {currentQ.options.map((opt: any, idx: number) => (
              <div
                key={opt.id}
                className={`play-opt-${idx % 5} rounded-2xl p-4 text-left text-white font-black flex items-center gap-3 opacity-90`}
              >
                <span className="w-8 h-8 rounded-xl bg-black/25 border border-white/20 flex items-center justify-center text-sm shrink-0">
                  {SHAPES[idx % 5]}
                </span>
                <QuestionOptionContent opt={opt} textClassName="text-sm sm:text-base" />
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 4. PLAYER GAMEPLAY SCREEN (KAHOOT CONTROLLER OR 1v1/2v2 REALTIME)
  // ══════════════════════════════════════════════════════════════════════════
  if (!currentQ) return null

  const isClassroomReveal = room.mode === 'classroom' && room.status === 'question_reveal'
  const myAnswerEntry: PlayAnswerData | undefined = Array.isArray(me?.answer_data)
    ? me.answer_data.find((a: any) => a.questionId === currentQ.id)
    : undefined
  const sortedPlayers = [...players].sort((a, b) => (b.detailed_score || 0) - (a.detailed_score || 0))
  const myRank = sortedPlayers.findIndex(p => p.player_id === myPlayerId) + 1
  const answeredCount = players.filter(p => p.has_answered_current).length

  const selectedOptionId = myAnswerEntry?.selectedOptionId || pendingOptionId || ''
  const selectedOptIdx = selectedOptionId
    ? currentQ.options.findIndex((o: any) => o.id === selectedOptionId)
    : -1
  const selectedOpt = selectedOptIdx >= 0 ? currentQ.options[selectedOptIdx] : undefined

  const activePowerList: PlayPowerType[] = [
    ...(shieldActive ? (['shield'] as PlayPowerType[]) : []),
    ...(freezeActive ? (['freeze'] as PlayPowerType[]) : []),
    ...(turboRemaining > 0 ? (['turbo'] as PlayPowerType[]) : []),
    ...(secondChanceAvailable ? (['segunda_chance'] as PlayPowerType[]) : []),
    ...(burnBonusPct > 0 ? (['queima'] as PlayPowerType[]) : []),
    ...(maxBetActive ? (['aposta_maxima'] as PlayPowerType[]) : []),
    ...(doubleChoiceActive ? (['dupla_escolha'] as PlayPowerType[]) : []),
    ...(lightningReflexActive ? (['reflexo_relampago'] as PlayPowerType[]) : []),
    ...(fenixActive ? (['fenix'] as PlayPowerType[]) : []),
    ...(timeBombState.status === 'active' ? (['bomba_relogio'] as PlayPowerType[]) : []),
  ]
  const mySelectedOptionIds: string[] = Array.isArray(myAnswerEntry?.selectedOptionIds)
    ? myAnswerEntry.selectedOptionIds
    : selectedOptionId
      ? [selectedOptionId]
      : []
  const mySelectedOptionsForStage = mySelectedOptionIds
    .map(oid => {
      const idx = currentQ.options.findIndex((o: any) => o.id === oid)
      return idx >= 0 ? { opt: currentQ.options[idx], idx } : null
    })
    .filter((item): item is { opt: any; idx: number } => Boolean(item))
  const currentAvailableOptionsCount = (currentQ.options || []).filter(
    (o: any) => !eliminatedIds.includes(o.id) && trapOptionId !== o.id
  ).length
  const handleOptionSelect = (optionId: string) => {
    if (introActive || submitting || Boolean(pendingOptionId) || powerInteractionLocked || isTimedOutView) return
    if (!doubleChoiceActive) {
      void handleAnswer(optionId)
      return
    }
    if (doubleChoicePicks.includes(optionId)) {
      playSfx.click()
      setDoubleChoicePicks(prev => prev.filter(id => id !== optionId))
      return
    }
    if (doubleChoicePicks.length === 0) {
      playSfx.doubleChoicePick(1)
      setDoubleChoicePicks([optionId])
      return
    }
    const pair = [doubleChoicePicks[0], optionId]
    playSfx.doubleChoicePick(2)
    setDoubleChoicePicks(pair)
    void handleAnswer(pair[0], pair)
  }
  const effectiveTimeLeft = serverTimedOut ? 0 : timeLeft
  const isTimedOutView = Boolean(
    isTimeExpired || myAnswerEntry?.selectedOptionId === 'timeout_skip'
  )
  const playerUrgentTime =
    !myAnswered &&
    !isClassroomReveal &&
    !freezeActive &&
    !powerAnimationPaused &&
    zeroAbsolutoSecondsLeft <= 0 &&
    !introActive &&
    !isTimedOutView &&
    effectiveTimeLeft > 0 &&
    effectiveTimeLeft <= 10
      ? effectiveTimeLeft
      : 0

  return (
    <div className="min-h-screen max-w-5xl mx-auto p-3.5 sm:p-6 relative">
      <ArenaAmbientBackdrop
        danger={playerUrgentTime > 0}
        urgentTimeLeft={playerUrgentTime}
        revealed={isClassroomReveal}
        correctReveal={Boolean(myAnswerEntry?.isCorrect || myAnswerEntry?.shieldActivated)}
        frozen={freezeActive || zeroAbsolutoSecondsLeft > 0}
      />

      {!isClassroomReveal && !myAnswered && !feedback && shouldShowIntro && currentIntroKey && (
        <QuestionIntroSplash
          key={currentIntroKey}
          questionKey={currentIntroKey}
          questionNumber={(room.current_question || 0) + 1}
          totalQuestions={room.total_questions}
          subtitle={room.title || PLAY_THEMES.find(t => t.id === room.theme)?.label || undefined}
          modeLabel={room.mode === 'classroom' ? '📺 Arena da Turma' : `⚔️ Modo ${room.mode}`}
          onComplete={handleIntroComplete}
        />
      )}

      <PowerEffectsOverlay
        burstPower={burstPower}
        burstKey={burstKey}
        burstDurationMs={burstDurationMs}
        onBurstExitComplete={handleBurstExitComplete}
        flashPower={flashPower}
        bannerMessage={bannerMessage}
        freezeActive={freezeActive || zeroAbsolutoSecondsLeft > 0}
        shieldActive={shieldActive}
        turboRemaining={turboRemaining}
        burnBonusPct={burnBonusPct}
        secondChanceArmed={secondChanceAvailable}
        maxBetActive={maxBetActive}
        doubleChoiceActive={doubleChoiceActive}
        lightningReflexActive={lightningReflexActive}
        fenixActive={fenixActive}
        pirateHuntActive={!isClassroomRoom && effectivePassives.includes('tesouro_pirata') && passiveState.pirateTreasureStatus === 'active'}
        timeBombState={timeBombState}
        timeBombDetonateBurstKey={timeBombDetonateBurstKey}
        powerEffects={powerEffects}
      />

      {!isClassroomRoom && passiveState.pirateTreasureStatus === 'unlocked' && room?.id && (
        <RewardCrateModal
          open={showPirateCrateModal}
          source="pirate"
          matchId={`match:${room.id}`}
          onClose={handleClosePirateCrate}
          onRewardClaimed={handlePirateCrateClaimed}
        />
      )}

      {!isClassroomRoom && (
        <PassivePowerCinematicOverlay
          burst={activePassiveBurst}
          durationMs={passiveBurstDurationMs}
          passivePowerEffects={passivePowerEffects}
          onExitComplete={handlePassiveExitComplete}
        />
      )}

      <ArenaKineticStage impactKey={burstKey} locked={powerInteractionLocked} className="flex flex-col gap-4">
      {/* Top Scoreboard */}
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <button
          type="button"
          onClick={handleLeave}
          className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 ${
            isHost
              ? 'bg-rose-500/15 hover:bg-rose-500/30 border-rose-400/40 text-rose-200 font-black'
              : 'bg-slate-900/90 hover:bg-slate-800 border-white/15 text-slate-200'
          }`}
        >
          {isHost ? (
            <>
              <Ban size={13} /> Cancelar Sala
            </>
          ) : (
            '← Sair'
          )}
        </button>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {sortedPlayers.slice(0, 4).map(p => (
            <div
              key={p.id}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                p.player_id === myPlayerId
                  ? 'bg-violet-500/25 border-violet-400/60 text-white shadow-[0_0_18px_rgba(139,92,246,0.22)]'
                  : 'play-subcard border-white/12 text-slate-200'
              }`}
            >
              <span>{p.player_name.split(' ')[0]}</span>
              <span className="text-cyan-300 font-black tabular-nums">
                <AnimatedNumber to={Number(p.detailed_score || 0)} durationMs={550} />
              </span>
              {p.has_answered_current && <span className="text-emerald-300">✓</span>}
            </div>
          ))}
        </div>

        {(me?.streak || 0) >= 2 && (
          <motion.div
            key={`streak-${me?.streak}`}
            initial={{ scale: 0.85 }}
            animate={{ scale: 1 }}
            className="px-3 py-1.5 rounded-xl bg-orange-500/20 border border-orange-400/45 text-orange-200 text-xs font-black flex items-center gap-1 shadow-[0_0_18px_rgba(249,115,22,0.25)]"
          >
            <Flame size={13} className="text-orange-300" /> {me?.streak}x
          </motion.div>
        )}
      </div>

      <HeroTimerBar
        timeLeft={effectiveTimeLeft}
        maxTime={maxTimerDisplay}
        bonusMaxTime={effectiveBaseDuration}
        freezeActive={freezeActive || zeroAbsolutoSecondsLeft > 0}
        freezeSeconds={powerEffects.freezeSeconds}
        reflexoPoints={powerEffects.reflexoPoints}
        powerAnimationPaused={powerAnimationPaused}
        lightningReflexActive={lightningReflexActive}
        isRevealed={isClassroomReveal}
      />

      {(isClassroomRoom ||
        effectivePassives.length > 0 ||
        (!isClassroomRoom && passiveState.pirateTreasureStatus === 'unlocked' && room?.id && !pirateCrateClaimed)) &&
        !isHost &&
        !isStaffObserver && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <PassiveHudBar
              activePassives={effectivePassives}
              state={passiveState}
              energy={effectiveEnergy}
              maxEnergy={MAX_ENERGY}
              zeroAbsolutoSecondsLeft={zeroAbsolutoSecondsLeft}
              disabledInKahoot={isClassroomRoom}
              passivePowerEffects={passivePowerEffects}
            />
            {!isClassroomRoom &&
              passiveState.pirateTreasureStatus === 'unlocked' &&
              room?.id &&
              !pirateCrateClaimed && (
                <button
                  type="button"
                  onClick={() => setShowPirateCrateModal(true)}
                  className="play-power-sheen px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer shadow-[0_0_24px_rgba(250,204,21,0.5)] hover:brightness-110 transition-all"
                >
                  🏴‍☠️ Abrir Baú Pirata Extra!
                </button>
              )}
          </div>
        )}

      {/* Energy & Animated Powers */}
      <div className="play-card play-power-bar-neon rounded-2xl p-3.5">
        <PowerDeck
          energy={effectiveEnergy}
          usedPowers={usedPowers}
          activePowers={activePowerList}
          passiveState={isClassroomRoom ? null : passiveState}
          disabledAll={introActive || myAnswered || isClassroomReveal || Boolean(pendingOptionId) || powerInteractionLocked || isTimedOutView}
          hasReserve={hasReserve}
          remainingQuestions={Math.max(0, Number(room.total_questions || questions.length || 0) - currentQIdx)}
          availableOptionsCount={currentAvailableOptionsCount}
          fenixEligible={fenixRestoreStreak >= 2}
          fenixRestoreStreak={fenixRestoreStreak}
          allowedPowerIds={roomAllowedPowers}
          maxPowersPerMatch={maxPowersPerMatch}
          powerCosts={powerCosts}
          powerEffects={powerEffects}
          passivePowerEffects={isClassroomRoom ? undefined : passivePowerEffects}
          variant="bar"
          onActivate={handlePower}
        />
      </div>

      {/* Main Question / Answer / Reveal Card */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`${currentQ.id}-${isClassroomReveal ? 'reveal' : myAnswered && !isTimedOutView ? 'locked' : 'open'}`}
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.28, ease: 'easeOut' }}
          className={`play-card rounded-3xl p-5 sm:p-8 relative overflow-hidden space-y-6 border ${
            isClassroomReveal
              ? myAnswerEntry?.isCorrect
                ? 'border-emerald-400/45 shadow-[0_0_55px_rgba(16,185,129,0.2)]'
                : 'border-violet-400/35'
              : isTimedOutView
                ? 'border-rose-500/45 shadow-[0_0_45px_rgba(244,63,94,0.18)]'
                : 'border-white/15'
          }`}
        >
          <QuestionAuraLayer
            freezeActive={freezeActive}
            shieldActive={shieldActive}
            burnBonusPct={burnBonusPct}
            turboRemaining={turboRemaining}
            secondChanceAvailable={secondChanceAvailable}
            maxBetActive={maxBetActive}
            doubleChoiceActive={doubleChoiceActive}
            lightningReflexActive={lightningReflexActive}
            fenixActive={fenixActive}
            pirateHuntActive={!isClassroomRoom && effectivePassives.includes('tesouro_pirata') && passiveState.pirateTreasureStatus === 'active'}
            timeBombState={timeBombState}
          />

          <div className="absolute top-3 right-6 text-7xl font-black text-white/[0.045] play-display select-none pointer-events-none">
            {String((room.current_question || 0) + 1).padStart(2, '0')}
          </div>

          <div className="relative z-20 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-xs font-black uppercase tracking-wider text-violet-200">
                <Sparkles size={12} className="text-cyan-300" />
                Questão {(room.current_question || 0) + 1} de {room.total_questions}
              </span>

              <ActiveBuffChips
                freezeActive={freezeActive}
                shieldActive={shieldActive}
                burnBonusPct={burnBonusPct}
                turboRemaining={turboRemaining}
                secondChanceAvailable={secondChanceAvailable}
                maxBetActive={maxBetActive}
                doubleChoiceActive={doubleChoiceActive}
                doubleChoicePickedCount={doubleChoicePicks.length}
                lightningReflexActive={lightningReflexActive}
                fenixActive={fenixActive}
                fenixRestoreStreak={fenixRestoreStreak}
                timeBombState={timeBombState}
                powerEffects={powerEffects}
              />
            </div>

            <QuestionStemWithImages
              questionText={currentQ.questionText}
              questionImages={currentQ.questionImages}
              variant="room-player"
              textClassName="text-xl sm:text-2xl font-extrabold text-white leading-snug pr-8"
            />

            {hintText && !isClassroomReveal && <HintCallout hintText={hintText} />}
            {trapReason && !isClassroomReveal && <TrapCallout trapReason={trapReason} />}
          </div>

          {isClassroomReveal ? (
            <ClassroomRevealStage
              variant="student"
              question={currentQ}
              distribution={distribution}
              totalPlayers={players.length}
              myAnswer={myAnswerEntry}
              myRank={myRank > 0 ? myRank : undefined}
              myTotalScore={Number(me?.detailed_score || 0)}
              myStreak={Number(me?.streak || 0)}
              questionNumber={(room.current_question || 0) + 1}
              totalQuestions={room.total_questions}
            />
          ) : myAnswered && !isTimedOutView && room.mode === 'classroom' ? (
            <StudentLockedInStage
              selectedOption={selectedOpt}
              selectedOptionIndex={selectedOptIdx}
              selectedOptions={mySelectedOptionsForStage}
              answeredCount={answeredCount}
              totalPlayers={players.length}
              timeLeft={effectiveTimeLeft}
              myStreak={Number(me?.streak || 0)}
              timedOut={false}
            />
          ) : myAnswered && !isTimedOutView ? (
            <div className="relative z-20 py-10 text-center space-y-4">
              <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
                <div className="play-radar-spin absolute inset-0 rounded-full border-2 border-dashed border-violet-400/70" />
                <span className="text-3xl">⚔️</span>
              </div>
              <h3 className="text-xl font-black text-white play-display">Resposta registrada!</h3>
              <p className="text-sm text-slate-300">
                Aguardando o oponente responder esta questão...
              </p>
              {isHost && (
                <button
                  type="button"
                  onClick={() => handleAdvance('force_abandoned')}
                  className="px-5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-white/15 text-xs font-bold text-slate-100 cursor-pointer"
                >
                  Forçar Avanço (se oponente desconectou)
                </button>
              )}
            </div>
          ) : (
            <TimedOutOptionsStage
              timedOut={myAnswerEntry?.selectedOptionId === 'timeout_skip' || (!myAnswered && isTimeExpired)}
              title="Tempo esgotado!"
              subtitle={
                room.mode === 'classroom'
                  ? 'A areia acabou! Não é mais possível selecionar. Olhe para o telão e aguarde o professor revelar.'
                  : 'O tempo desta questão acabou e não é mais possível responder. Aguardando o oponente ou a próxima questão...'
              }
              badgeLabel="Tempo Esgotado • Alternativas Travadas"
              footer={
                room.mode === 'classroom' ? (
                  <div className="rounded-xl bg-slate-900/85 border border-white/10 p-3 space-y-1.5 text-left">
                    <div className="flex items-center justify-between text-[11px] font-black">
                      <span className="text-slate-300 uppercase tracking-wider">Respostas da Turma</span>
                      <span className="text-cyan-300 tabular-nums">
                        {answeredCount}/{Math.max(1, players.length)} responderam
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-950 overflow-hidden border border-white/10">
                      <motion.div
                        animate={{ scaleX: Math.min(1, answeredCount / Math.max(1, players.length)) }}
                        initial={false}
                        transition={{ duration: 0.4, ease: 'easeOut' }}
                        className="h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-400 via-violet-400 to-pink-400"
                      />
                    </div>
                  </div>
                ) : isHost ? (
                  <button
                    type="button"
                    onClick={() => handleAdvance('force_abandoned')}
                    className="px-4 py-2 rounded-xl bg-slate-800/95 hover:bg-slate-700 border border-white/15 text-xs font-bold text-slate-100 cursor-pointer"
                  >
                    Forçar Avanço (se oponente desconectou)
                  </button>
                ) : null
              }
            >
              {doubleChoiceActive && !isTimedOutView && (
                <DoubleChoiceStatusBanner
                  pickedCount={doubleChoicePicks.length}
                  doubleChoicePct={powerEffects.duplaEscolhaPct}
                />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {currentQ.options.map((opt: any, idx: number) => {
                  const isElim = eliminatedIds.includes(opt.id)
                  const spanOdd =
                    currentQ.options.length % 2 === 1 && idx === currentQ.options.length - 1
                      ? 'sm:col-span-2'
                      : ''
                  const pickIdx = doubleChoiceActive ? doubleChoicePicks.indexOf(opt.id) : -1
                  const doublePickOrder: 1 | 2 | null = pickIdx === 0 ? 1 : pickIdx === 1 ? 2 : null
                  return (
                    <KineticOptionTile
                      key={opt.id}
                      opt={opt}
                      idx={idx}
                      shape={SHAPES[idx % 5]}
                      disabled={introActive || submitting || Boolean(pendingOptionId) || powerInteractionLocked || isTimedOutView}
                      isEliminated={isElim}
                      isTrapDetected={trapOptionId === opt.id}
                      isSelected={pendingOptionId === opt.id || doublePickOrder === 2}
                      doublePickOrder={doublePickOrder}
                      spanOdd={Boolean(spanOdd)}
                      onSelect={handleOptionSelect}
                    />
                  )
                })}
              </div>
            </TimedOutOptionsStage>
          )}
        </motion.div>
      </AnimatePresence>

      </ArenaKineticStage>

      <AnswerFeedbackOverlay
        feedback={feedback?.type || null}
        shieldAbsorbed={feedback?.shieldAbsorbed}
        maxBetActive={feedback?.maxBetActive}
        maxBetBonusPct={powerEffects.apostaMaximaBonusPct}
        maxBetLost={feedback?.maxBetLost}
        doubleChoiceActive={feedback?.doubleChoiceActive}
        doubleChoicePct={powerEffects.duplaEscolhaPct}
        bombaRelogioBonusPoints={feedback?.bombaRelogioBonusPoints}
        lightningReflexActive={feedback?.lightningReflexActive}
        fenixRestoredFrom={feedback?.fenixRestoredFrom}
        passivePctBonusTotal={feedback?.passivePctBonusTotal}
        quantumDuplicated={feedback?.quantumDuplicated}
        bigBangBonusPoints={feedback?.bigBangBonusPoints}
        correctAnswerText={feedback?.correctText}
        correctAnswerImageUrl={feedback?.correctImageUrl}
        explanation={feedback?.explanation}
        points={feedback?.points}
        speedBonus={feedback?.speedBonus}
        streakBonus={feedback?.streakBonus}
        comboMultiplier={feedback?.comboMultiplier}
        burnBonusPct={feedback?.burnBonusPct}
        streakCount={feedback?.streakCount}
        manualAdvance={true}
        nextLabel={
          room.status === 'finished' || (room.current_question || 0) + 1 >= room.total_questions
            ? 'Ver Resultado Final'
            : 'Próxima Questão'
        }
        statusNote={
          room.status !== 'finished' &&
          typeof feedback?.questionIndex === 'number' &&
          (room.current_question || 0) > feedback.questionIndex
            ? '⚡ Próxima questão já começou na arena — clique para entrar!'
            : undefined
        }
        onDismiss={() => setFeedback(null)}
      />
    </div>
  )
  }

  return (
    <>
      {renderRoomContent()}
      {cancelDialog}
    </>
  )
}

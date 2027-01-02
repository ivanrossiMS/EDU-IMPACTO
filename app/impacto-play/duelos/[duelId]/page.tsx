'use client'

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  Crown,
  Flame,
  Gift,
  Hourglass,
  Loader2,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trophy,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { DuelMatchHeader } from '@/components/impacto-play/DuelMatchHeader'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import {
  AnimatedNumber,
  DuelResultCinematic,
  type DuelResultOutcome,
} from '@/components/impacto-play/DuelResultCinematic'
import { RewardCrateModal } from '@/components/impacto-play/RewardCrateModal'
import { CRATE_TIER_META, type CrateTier } from '@/lib/impacto-play/rewardCrate'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'
import { PowerDeck } from '@/components/impacto-play/PowerDeck'
import { AnswerFeedbackOverlay, type FeedbackType } from '@/components/impacto-play/AnswerFeedbackOverlay'
import { ScoreFormulaNote } from '@/components/impacto-play/ScoreCalculationBreakdown'
import {
  ArenaAmbientBackdrop,
  DoubleChoiceStatusBanner,
  KineticOptionTile,
  QuestionIntroSplash,
  TimedOutOptionsStage,
} from '@/components/impacto-play/ArenaGameplayCinema'
import {
  QuestionOptionContent,
  QuestionStemWithImages,
} from '@/components/impacto-play/QuestionMediaContent'
import {
  ActiveBuffChips,
  ArenaKineticStage,
  HeroTimerBar,
  HintCallout,
  PowerEffectsOverlay,
  QuestionAuraLayer,
  TrapCallout,
  usePowerVfx,
} from '@/components/impacto-play/PowerEffectsOverlay'
import {
  PassivePowerCinematicOverlay,
  usePassivePowerVfx,
} from '@/components/impacto-play/PassivePowerCinematicOverlay'
import { PassiveHudBar } from '@/components/impacto-play/PassivePowerBadges'
import {
  createInitialPassiveMatchState,
  getEffectiveActivePowerCost,
  shouldTriggerHorusOnQuestion,
  type PassiveMatchRuntimeState,
  type PassivePowerId,
  type PassiveTriggeredEvent,
} from '@/lib/impacto-play/passivePowers'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { notifyPlayHudRefresh, triggerLevelUpCinematic } from '@/lib/impacto-play/hudEvents'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import {
  createDefaultPassivePowerEffects,
  createDefaultPowerEffects,
  normalizePassivePowerEffects,
  normalizePowerEffects,
  type PassivePowerEffectsConfig,
  type PlayPowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import { ALL_PLAY_POWER_IDS } from '@/lib/impacto-play/powerConfig'
import {
  createInitialTimeBombState,
  type TimeBombState,
} from '@/lib/impacto-play/timeBomb'
import {
  MAX_ENERGY,
  MAX_POWERS_PER_MATCH,
  TIME_PER_QUESTION,
  calcComboMultiplier,
  calcEnergyGain,
  calcTotalDetailed,
  computeRestorableFenixStreak,
} from '@/lib/impacto-play/scoring'
import { PLAY_POWERS, PLAY_THEMES, type PlayAnswerData, type PlayPowerType } from '@/lib/impacto-play/types'

const SHAPES = ['▲', '◆', '●', '■', '★']
const DIFFICULTY_LABELS: Record<string, { label: string; cls: string }> = {
  easy: { label: 'Fácil', cls: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200' },
  medium: { label: 'Médio', cls: 'bg-amber-500/20 border-amber-400/40 text-amber-200' },
  hard: { label: 'Difícil', cls: 'bg-rose-500/20 border-rose-400/40 text-rose-200' },
}

type QuestionDotStatus = 'pending' | 'correct' | 'wrong' | 'shield'

interface DuelPlayerProfile {
  player_id: string
  display_name: string
  level: number
  xp: number
  duel_wins: number
  duels_played: number
  serie?: string
  turma?: string
  selected_avatar_url?: string | null
  selected_background_url?: string | null
  selected_border_url?: string | null
  equipped_sticker_urls?: string[]
  equipped_passive_powers?: PassivePowerId[]
}

function getTrailingStreak(answers: PlayAnswerData[]): number {
  let streak = 0
  for (let i = answers.length - 1; i >= 0; i--) {
    if (answers[i].isCorrect || answers[i].shieldActivated) streak++
    else break
  }
  return streak
}

function TurnDuelGameInner() {
  const { duelId } = useParams<{ duelId: string }>()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { alunoId: ctxAlunoId, withPlayContext } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''
  const backUrl = withPlayContext('/impacto-play/duelos', alunoId)
  const soloUrl = withPlayContext('/impacto-play/solo', alunoId)

  const [loading, setLoading] = useState(true)
  const [duel, setDuel] = useState<any>(null)
  const [questions, setQuestions] = useState<any[]>([])
  const [reserveQuestion, setReserveQuestion] = useState<any>(null)
  const [hasReserve, setHasReserve] = useState(false)
  const [myPlayerId, setMyPlayerId] = useState('')
  const [isReadOnly, setIsReadOnly] = useState(false)
  const [isMirrorSession, setIsMirrorSession] = useState(false)
  const [isStaffNoXp, setIsStaffNoXp] = useState(false)
  const [challengerProfile, setChallengerProfile] = useState<DuelPlayerProfile | null>(null)
  const [challengedProfile, setChallengedProfile] = useState<DuelPlayerProfile | null>(null)
  const [rewardsConfig, setRewardsConfig] = useState<any>(null)
  const [myRewardSummary, setMyRewardSummary] = useState<{
    xpEarned: number
    coinsEarned: number
    isStaffNoXp?: boolean
    leveledUp?: boolean
    oldLevel?: number
    newLevel?: number
    totalXp?: number
    newlyUnlockedAchievementDetails?: CelebratedAchievement[]
    crateEligible?: boolean
    crateChancePct?: number
    crateTier?: CrateTier | null
  } | null>(null)
  const [duelCrateEligible, setDuelCrateEligible] = useState(false)
  const [duelCrateChancePct, setDuelCrateChancePct] = useState<number | null>(null)
  const [duelCrateTier, setDuelCrateTier] = useState<CrateTier | null>(null)
  const [achievementCelebration, setAchievementCelebration] = useState<RewardCelebrationPayload | null>(null)
  const achievementsShownRef = useRef(false)
  const [showCrateModal, setShowCrateModal] = useState(false)
  const crateAutoOpenedRef = useRef(false)

  // Live Cockpit Match States
  const [qIdx, setQIdx] = useState(0)
  const [questionDuration, setQuestionDuration] = useState(TIME_PER_QUESTION)
  const [timeLeft, setTimeLeft] = useState(TIME_PER_QUESTION)
  const timeLeftRef = useRef(timeLeft)
  timeLeftRef.current = timeLeft
  const [maxTimeForQ, setMaxTimeForQ] = useState(TIME_PER_QUESTION)
  const [locked, setLocked] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [revealedCorrectId, setRevealedCorrectId] = useState<string | null>(null)
  const [questionStatuses, setQuestionStatuses] = useState<QuestionDotStatus[]>([])

  // Score, Combo & Energy
  const [totalPoints, setTotalPoints] = useState(0)
  const [totalCorrect, setTotalCorrect] = useState(0)
  const [streak, setStreak] = useState(0)
  const [energy, setEnergy] = useState(1)
  const [usedPowers, setUsedPowers] = useState<PlayPowerType[]>([])
  const [lastUsedPower, setLastUsedPower] = useState<PlayPowerType | undefined>(undefined)

  // Active Per-Question Buffs
  const [shieldActive, setShieldActive] = useState(false)
  const [freezePaused, setFreezePaused] = useState(false)
  const [turboRemaining, setTurboRemaining] = useState(0)
  const [secondChanceArmed, setSecondChanceArmed] = useState(false)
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
  const [reserveUsed, setReserveUsed] = useState(false)
  const [powerBusy, setPowerBusy] = useState(false)

  // Passive Legendary Powers state
  const [activePassives, setActivePassives] = useState<PassivePowerId[]>([])
  const [passiveState, setPassiveState] = useState<PassiveMatchRuntimeState>(() =>
    createInitialPassiveMatchState()
  )
  const [zeroAbsolutoSecondsLeft, setZeroAbsolutoSecondsLeft] = useState(0)
  const zeroAbsolutoTriggeredKeyRef = useRef('')
  const horusTriggeredKeyRef = useRef('')
  const startMatchPassiveVfxRef = useRef(false)
  const dragaoVfxShownRef = useRef(false)

  // Overlay Feedback
  const [feedbackState, setFeedbackState] = useState<{
    type: FeedbackType
    shieldAbsorbed: boolean
    maxBetActive?: boolean
    maxBetLost?: boolean
    doubleChoiceActive?: boolean
    bombaRelogioBonusPoints?: number
    lightningReflexActive?: boolean
    fenixRestoredFrom?: number
    passivePctBonusTotal?: number
    quantumDuplicated?: boolean
    bigBangBonusPoints?: number
    correctAnswerText: string
    correctAnswerImageUrl?: string
    explanation: string
    points: number
    speedBonus?: number
    streakBonus?: number
    comboMultiplier?: number
    burnBonusPct?: number
    streakCount?: number
  } | null>(null)

  const [showReview, setShowReview] = useState(true)
  const [resultCinematic, setResultCinematic] = useState<{ outcome: DuelResultOutcome } | null>(null)
  const lastCinematicKeyRef = useRef('')
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const freezeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const duelTimeoutSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const duelTimeoutSentKeyRef = useRef<string>('')
  const [completedIntroKey, setCompletedIntroKey] = useState<string | null>(null)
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

  const clearFreezeTimer = useCallback(() => {
    if (freezeTimeoutRef.current) {
      clearTimeout(freezeTimeoutRef.current)
      freezeTimeoutRef.current = null
    }
  }, [])

  const clearTimeoutSubmitDelay = useCallback(() => {
    if (duelTimeoutSubmitTimerRef.current) {
      clearTimeout(duelTimeoutSubmitTimerRef.current)
      duelTimeoutSubmitTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      clearFreezeTimer()
      clearTimeoutSubmitDelay()
      resetPowerVfx()
      resetPassiveVfx()
    }
  }, [clearFreezeTimer, clearTimeoutSubmitDelay, resetPowerVfx, resetPassiveVfx])

  const applyLoadedPayload = useCallback((json: any, preserveActiveMatch: boolean) => {
    const d = json.duel
    const qs: any[] = json.questions || []
    const pid: string = json.myPlayerId || ''
    setDuel(d)
    setQuestions(qs)
    setReserveQuestion(json.reserveQuestion || null)
    setHasReserve(Boolean(json.hasReserve))
    setMyPlayerId(pid)
    setIsReadOnly(Boolean(json.isReadOnly) || Boolean(json.isMirrorSession))
    setIsMirrorSession(Boolean(json.isMirrorSession))
    setIsStaffNoXp(Boolean(json.isStaffNoXp))
    setChallengerProfile(json.challengerProfile || null)
    setChallengedProfile(json.challengedProfile || null)
    setRewardsConfig(json.rewards || null)
    if (typeof json.crateEligible === 'boolean') {
      setDuelCrateEligible(json.crateEligible)
    }
    if (typeof json.crateChancePct === 'number') {
      setDuelCrateChancePct(json.crateChancePct)
    }
    if (json.crateTier) {
      setDuelCrateTier(json.crateTier as CrateTier)
    }
    if (Array.isArray(json.activePassives)) {
      setActivePassives(json.activePassives)
    }
    if (json.passiveState) {
      setPassiveState(json.passiveState)
    }
    if (json.timeBombState) {
      setTimeBombState(json.timeBombState)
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
    const tPerQ = Math.max(10, Math.min(90, Number(json.timePerQuestion || TIME_PER_QUESTION)))
    setQuestionDuration(tPerQ)

    if (!preserveActiveMatch && d && qs.length > 0) {
      setTimeLeft(tPerQ)
      setMaxTimeForQ(tPerQ)
      const amChallenger = d.challenger_id === pid
      const myAns: PlayAnswerData[] = (amChallenger ? d.challenger_answer_data : d.challenged_answer_data) || []
      const doneCount = myAns.length

      setQIdx(Math.min(doneCount, qs.length - 1))
      setTotalPoints(myAns.reduce((sum, a) => sum + (a.pointsEarned || 0), 0))
      setTotalCorrect(myAns.filter(a => a.isCorrect).length)
      setStreak(getTrailingStreak(myAns))
      setEnergy(Math.min(MAX_ENERGY, 1 + myAns.filter(a => a.isCorrect).length))

      const restoredPowers = Array.from(
        new Set(myAns.map(a => a.powerUsed).filter((p): p is PlayPowerType => Boolean(p)))
      )
      setUsedPowers(restoredPowers)
      if (!json.hasReserve || myAns.some(a => !qs.some(q => q.id === a.questionId))) {
        setReserveUsed(true)
      }

      const dots: QuestionDotStatus[] = qs.map((_, idx) => {
        const a = myAns[idx]
        if (!a) return 'pending'
        if (a.isCorrect) return 'correct'
        if (a.shieldActivated) return 'shield'
        return 'wrong'
      })
      setQuestionStatuses(dots)
    }
  }, [])

  const loadDuel = useCallback(
    async (silent = false, preserveActiveMatch = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), { cache: 'no-store' })
        if (!res.ok) {
          toast.error('Duelo não encontrado.')
          router.push(backUrl)
          return
        }
        const json = await res.json()
        applyLoadedPayload(json, preserveActiveMatch)
      } catch {
        if (!silent) toast.error('Erro ao carregar duelo.')
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [applyLoadedPayload, backUrl, duelId, alunoId, withPlayContext, router]
  )

  useEffect(() => {
    void loadDuel(false, false)
  }, [loadDuel])

  const isChallenger = duel?.challenger_id === myPlayerId
  const myTurnDone = isChallenger ? Boolean(duel?.challenger_turn_completed) : Boolean(duel?.challenged_turn_completed)
  const oppTurnDone = isChallenger ? Boolean(duel?.challenged_turn_completed) : Boolean(duel?.challenger_turn_completed)

  const myProfile = isChallenger ? challengerProfile : challengedProfile
  const oppProfile = isChallenger ? challengedProfile : challengerProfile

  // Trigger dramatic full-screen result cinematic when turn completes or duel resolves
  useEffect(() => {
    if (loading || !duel || feedbackState) return
    if (duel.status === 'completed') {
      const key = `completed:${duel.id}`
      if (lastCinematicKeyRef.current !== key) {
        lastCinematicKeyRef.current = key
        const outcome: DuelResultOutcome =
          duel.winner_id === myPlayerId
            ? 'victory'
            : duel.winner_id === 'draw'
              ? 'draw'
              : 'defeat'
        playSfx.victory()
        setResultCinematic({ outcome })
      }
      return
    }
    if (myTurnDone && !isReadOnly && duel.status !== 'declined') {
      const key = `turn_done:${duel.id}`
      if (!lastCinematicKeyRef.current) {
        lastCinematicKeyRef.current = key
        setResultCinematic({ outcome: 'turn_done' })
      }
    }
  }, [duel, feedbackState, isReadOnly, loading, myPlayerId, myTurnDone])

  // Poll every 5s when waiting for opponent turn so winner reveal appears automatically!
  useEffect(() => {
    if (!duel || duel.status === 'completed' || duel.status === 'declined') return
    if (!myTurnDone && !isReadOnly) return
    const poll = setInterval(() => {
      if (!document.hidden) {
        void loadDuel(true, true)
      }
    }, 5000)
    return () => clearInterval(poll)
  }, [duel, isReadOnly, loadDuel, myTurnDone])

  const activeDuelQuestion = questions[qIdx]
  const currentIntroKey =
    !loading &&
    duel &&
    !myTurnDone &&
    duel.status !== 'completed' &&
    duel.status !== 'declined' &&
    !isReadOnly &&
    activeDuelQuestion?.id
      ? `${duel.id}-${activeDuelQuestion.id}-${qIdx}`
      : ''
  const introActive = Boolean(currentIntroKey && completedIntroKey !== currentIntroKey)
  const isTimeExpired =
    !loading &&
    Boolean(duel) &&
    !myTurnDone &&
    duel.status !== 'completed' &&
    duel.status !== 'declined' &&
    !isReadOnly &&
    !introActive &&
    !feedbackState &&
    !freezePaused &&
    !powerAnimationPaused &&
    !powerBusy &&
    !showPirateCrateModal &&
    zeroAbsolutoSecondsLeft <= 0 &&
    timeLeft <= 0
  const handleIntroComplete = useCallback(() => {
    if (currentIntroKey) setCompletedIntroKey(currentIntroKey)
  }, [currentIntroKey])

  // Zero Absoluto: congela os 5s iniciais de cada questão após a intro
  useEffect(() => {
    if (loading || !duel || myTurnDone || duel.status === 'completed' || duel.status === 'declined' || isReadOnly || introActive || !activeDuelQuestion?.id) {
      return
    }
    if (!activePassives.includes('zero_absoluto')) {
      setZeroAbsolutoSecondsLeft(0)
      return
    }
    const key = `${duel.id}:${qIdx}:${activeDuelQuestion.id}`
    if (zeroAbsolutoTriggeredKeyRef.current !== key) {
      zeroAbsolutoTriggeredKeyRef.current = key
      setZeroAbsolutoSecondsLeft(passivePowerEffects.zeroAbsolutoSeconds)
    }
  }, [loading, duel, myTurnDone, isReadOnly, introActive, activeDuelQuestion?.id, qIdx, activePassives, passivePowerEffects.zeroAbsolutoSeconds])

  useEffect(() => {
    if (
      loading ||
      !duel ||
      myTurnDone ||
      isReadOnly ||
      introActive ||
      locked ||
      feedbackState ||
      powerAnimationPaused ||
      zeroAbsolutoSecondsLeft <= 0
    ) {
      return
    }
    const t = setTimeout(() => {
      setZeroAbsolutoSecondsLeft(prev => Math.max(0, prev - 1))
    }, 1000)
    return () => clearTimeout(t)
  }, [
    loading,
    duel,
    myTurnDone,
    isReadOnly,
    introActive,
    locked,
    feedbackState,
    powerAnimationPaused,
    zeroAbsolutoSecondsLeft,
  ])

  // Q1 intro cinematics for continuous passives + Hórus every 3rd question
  useEffect(() => {
    if (loading || !duel || myTurnDone || duel.status === 'completed' || duel.status === 'declined' || isReadOnly || introActive || !activeDuelQuestion?.id) {
      return
    }
    if (!startMatchPassiveVfxRef.current && qIdx === 0 && activePassives.length > 0) {
      startMatchPassiveVfxRef.current = true
      const introOrder: PassivePowerId[] = ['cronos', 'zero_absoluto', 'midas', 'aquiles']
      for (const pid of introOrder) {
        if (activePassives.includes(pid)) {
          triggerPassiveVfx(pid)
        }
      }
    }

    const qNum = qIdx + 1
    const hKey = `${duel.id}:${qIdx}:${activeDuelQuestion.id}`
    if (shouldTriggerHorusOnQuestion(qNum, activePassives) && horusTriggeredKeyRef.current !== hKey) {
      horusTriggeredKeyRef.current = hKey
      void apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'passive_horus',
          questionId: activeDuelQuestion.id,
          questionNumber: qNum,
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
    loading,
    duel,
    myTurnDone,
    isReadOnly,
    introActive,
    activeDuelQuestion?.id,
    qIdx,
    activePassives,
    duelId,
    alunoId,
    withPlayContext,
    eliminatedIds,
    triggerPassiveVfx,
  ])

  // Question countdown timer (pauses on 5s intro, freeze, Zero Absoluto, power animations, feedback overlay, or lock)
  const hasTimeLeft = timeLeft > 0
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current)
    const canTick =
      !loading &&
      duel &&
      !myTurnDone &&
      duel.status !== 'completed' &&
      duel.status !== 'declined' &&
      !isReadOnly &&
      !introActive &&
      !locked &&
      !feedbackState &&
      !freezePaused &&
      !powerAnimationPaused &&
      !powerBusy &&
      !showPirateCrateModal &&
      zeroAbsolutoSecondsLeft <= 0 &&
      hasTimeLeft

    if (!canTick) return

    timerRef.current = setInterval(() => {
      setTimeLeft(t => {
        const next = Math.max(0, t - 1)
        if (next === 0 && timerRef.current) {
          clearInterval(timerRef.current)
          timerRef.current = null
        }
        if (next > 0 && next <= 10) playSfx.tick(next <= 5)
        return next
      })
    }, 1000)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [
    duel,
    feedbackState,
    freezePaused,
    powerAnimationPaused,
    powerBusy,
    showPirateCrateModal,
    zeroAbsolutoSecondsLeft,
    introActive,
    isReadOnly,
    loading,
    locked,
    myTurnDone,
    qIdx,
    hasTimeLeft,
  ])

  const resetQuestionBuffs = useCallback(() => {
    clearFreezeTimer()
    clearTimeoutSubmitDelay()
    duelTimeoutSentKeyRef.current = ''
    setHintText(null)
    setEliminatedIds([])
    setTrapOptionId(null)
    setTrapReason(null)
    setShieldActive(false)
    setSecondChanceArmed(false)
    setBurnBonusPct(0)
    setMaxBetActive(false)
    setDoubleChoiceActive(false)
    setDoubleChoicePicks([])
    setLightningReflexActive(false)
    setFenixActive(false)
    setFreezePaused(false)
    setSelectedId(null)
    setRevealedCorrectId(null)
    setFeedbackState(null)
    setLastUsedPower(undefined)
    setTimeLeft(questionDuration)
    setMaxTimeForQ(questionDuration)
  }, [clearFreezeTimer, clearTimeoutSubmitDelay, questionDuration])

  const handleAnswer = useCallback(
    async (optionId: string, overrideOptionIds?: string[]) => {
      const isTimeoutSkip = optionId === 'timeout_skip'
      const q = questions[qIdx]
      if (!q || introActive || locked || isReadOnly || myTurnDone) return
      if (!isTimeoutSkip && (powerInteractionLocked || isTimeExpired)) return
      if (!isTimeoutSkip && eliminatedIds.includes(optionId)) return

      setLocked(true)
      if (timerRef.current) clearInterval(timerRef.current)
      if (optionId !== 'timeout_skip') {
        setSelectedId(optionId)
        playSfx.lockIn()
      }

      const timeUsed =
        optionId === 'timeout_skip'
          ? questionDuration
          : Math.max(1, Math.min(questionDuration, maxTimeForQ - timeLeftRef.current))
      const effectiveDoubleChoice = !isTimeoutSkip && doubleChoiceActive
      const effectiveOptionIds = effectiveDoubleChoice
        ? (overrideOptionIds && overrideOptionIds.length > 0 ? overrideOptionIds : doubleChoicePicks)
        : undefined

      try {
        const res = await apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'answer_question',
            questionId: q.id,
            selectedOptionId: optionId,
            selectedOptionIds: effectiveOptionIds,
            timeUsed,
            streakBefore: streak,
            energyBefore: energy,
            shieldActive,
            secondChanceArmed,
            turboActive: turboRemaining > 0,
            burnBonusPct,
            maxBetActive,
            doubleChoiceActive: effectiveDoubleChoice,
            lightningReflexActive,
            fenixActive,
            excludeOptionIds: eliminatedIds,
            powerUsed: lastUsedPower,
          }),
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao registrar resposta')

        if (json.passiveState) setPassiveState(json.passiveState)
        if (Array.isArray(json.passiveEvents)) {
          for (const ev of json.passiveEvents as PassiveTriggeredEvent[]) {
            triggerPassiveVfx(ev.passiveId, { headline: ev.headline, detail: ev.detail })
          }
        }

        if (json.retryWithSecondChance) {
          playSfx.power()
          if (json.retrySource === 'segunda_chance') {
            setSecondChanceArmed(false)
          }
          setSelectedId(null)
          setLocked(false)
          setTimeLeft(t => Math.max(t, 6))
          const elId = json.eliminatedOptionId || optionId
          if (elId && elId !== 'timeout_skip') {
            setEliminatedIds(prev => (prev.includes(elId) ? prev : [...prev, elId]))
          }
          if (json.retrySource === 'milagre') {
            toast.success('🦄 MILAGRE! 2ª tentativa automática liberada!')
          } else if (json.retrySource === 'fenix_passiva') {
            toast.success('🐦‍🔥 FÊNIX PASSIVA! Você renasceu das cinzas — tente outra alternativa!')
          } else {
            triggerPowerVfx('segunda_chance', '⏳ REBOBINAR! 2ª Chance salvou sua jogada — escolha outra!')
          }
          return
        }

        const nextEnergyVal =
          typeof json.energy === 'number'
            ? json.energy
            : json.maxBetLost
              ? 0
              : json.isCorrect || json.shieldAbsorbed
                ? Math.min(MAX_ENERGY, energy + calcEnergyGain(json.newStreak, turboRemaining > 0))
                : energy
        setEnergy(nextEnergyVal)
        if (nextEnergyVal >= MAX_ENERGY && activePassives.includes('dragao_ancestral') && !dragaoVfxShownRef.current) {
          dragaoVfxShownRef.current = true
          triggerPassiveVfx('dragao_ancestral')
        }

        if (json.maxBetLost) {
          playSfx.maxBetLost()
        } else if (json.isCorrect) {
          playSfx.correct(json.newStreak || 1)
          if (turboRemaining > 0) setTurboRemaining(t => Math.max(0, t - 1))
        } else if (json.shieldAbsorbed) {
          playSfx.power()
          if (turboRemaining > 0) setTurboRemaining(t => Math.max(0, t - 1))
        } else if (!isTimeoutSkip) {
          playSfx.wrong()
        }

        setRevealedCorrectId(json.correctOptionId || null)
        setTotalPoints(json.totalDetailed ?? totalPoints)
        setTotalCorrect(json.totalCorrect ?? totalCorrect)
        setStreak(json.newStreak ?? 0)
        if (json.duel) {
          setDuel((prev: any) => ({
            ...json.duel,
            powers_enabled: json.duel.powers_enabled ?? prev?.powers_enabled,
            allowed_powers: json.duel.allowed_powers ?? prev?.allowed_powers,
            auto_balance: json.duel.auto_balance ?? prev?.auto_balance,
            auto_balance_grade: json.duel.auto_balance_grade ?? prev?.auto_balance_grade,
          }))
        }
        if (json.myRewardSummary) {
          setMyRewardSummary(json.myRewardSummary)
          notifyPlayHudRefresh()
          if (typeof json.myRewardSummary.crateEligible === 'boolean') {
            setDuelCrateEligible(json.myRewardSummary.crateEligible)
          }
          if (typeof json.myRewardSummary.crateChancePct === 'number') {
            setDuelCrateChancePct(json.myRewardSummary.crateChancePct)
          }
          if (json.myRewardSummary.crateTier) {
            setDuelCrateTier(json.myRewardSummary.crateTier as CrateTier)
          }
        }

        setQuestionStatuses(prev => {
          const next = [...prev]
          next[qIdx] = json.isCorrect ? 'correct' : json.shieldAbsorbed ? 'shield' : 'wrong'
          return next
        })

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

        setFeedbackState({
          type: optionId === 'timeout_skip' ? 'timeout' : json.isCorrect ? 'correct' : 'wrong',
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
          correctAnswerText: json.correctOptionText || '',
          correctAnswerImageUrl: json.correctOptionImageUrl,
          explanation: json.explanation || '',
          points: json.pointsEarned || 0,
          speedBonus: json.speedBonus,
          streakBonus: json.streakBonus,
          comboMultiplier: json.comboMultiplier,
          burnBonusPct: json.energyBurnBonus,
          streakCount: json.newStreak,
        })
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao enviar resposta.')
        setLocked(false)
      }
    },
    [
      activePassives,
      burnBonusPct,
      energy,
      maxBetActive,
      doubleChoiceActive,
      doubleChoicePicks,
      lightningReflexActive,
      fenixActive,
      duelId,
      eliminatedIds,
      introActive,
      isReadOnly,
      isTimeExpired,
      lastUsedPower,
      locked,
      maxTimeForQ,
      myTurnDone,
      powerInteractionLocked,
      qIdx,
      questionDuration,
      alunoId,
      withPlayContext,
      questions,
      secondChanceArmed,
      shieldActive,
      streak,
      totalCorrect,
      totalPoints,
      triggerPowerVfx,
      triggerPassiveVfx,
      turboRemaining,
    ]
  )

  // Fire timeout automatically after a brief visual beat when timer hits 0
  useEffect(() => {
    const activeQ = questions[qIdx]
    const timeoutKey = activeQ ? `${duelId}:${qIdx}:${activeQ.id}` : ''
    if (timeLeft !== 0) return
    if (
      loading ||
      !duel ||
      myTurnDone ||
      duel.status === 'completed' ||
      duel.status === 'declined' ||
      isReadOnly ||
      introActive ||
      locked ||
      feedbackState ||
      freezePaused ||
      powerAnimationPaused ||
      powerInteractionLocked ||
      showPirateCrateModal ||
      zeroAbsolutoSecondsLeft > 0 ||
      !timeoutKey ||
      duelTimeoutSentKeyRef.current === timeoutKey
    ) {
      return
    }
    duelTimeoutSentKeyRef.current = timeoutKey
    playSfx.wrong()
    clearTimeoutSubmitDelay()
    duelTimeoutSubmitTimerRef.current = setTimeout(() => {
      duelTimeoutSubmitTimerRef.current = null
      void handleAnswer('timeout_skip')
    }, 1250)
  }, [
    clearTimeoutSubmitDelay,
    duel,
    duelId,
    feedbackState,
    freezePaused,
    powerAnimationPaused,
    powerInteractionLocked,
    showPirateCrateModal,
    zeroAbsolutoSecondsLeft,
    handleAnswer,
    introActive,
    isReadOnly,
    loading,
    locked,
    myTurnDone,
    qIdx,
    questions,
    timeLeft,
  ])

  const advanceAfterFeedback = useCallback(() => {
    const turnFinished = qIdx + 1 >= questions.length || myTurnDone
    if (turnFinished) {
      resetQuestionBuffs()
      setLocked(false)
      playSfx.victory()
      void loadDuel(true, true)
      return
    }
    resetQuestionBuffs()
    setLocked(false)
    setQIdx(i => i + 1)
  }, [loadDuel, myTurnDone, qIdx, questions.length, resetQuestionBuffs])

  const duelAllowedPowers: PlayPowerType[] = useMemo(() => {
    if (duel?.powers_enabled === false) return []
    if (Array.isArray(duel?.allowed_powers)) {
      return duel.allowed_powers.filter((p: any) => ALL_PLAY_POWER_IDS.includes(p))
    }
    return ALL_PLAY_POWER_IDS
  }, [duel])

  const myRecordedAnswers: PlayAnswerData[] = useMemo(() => {
    const raw = isChallenger ? duel?.challenger_answer_data : duel?.challenged_answer_data
    return Array.isArray(raw) ? raw : []
  }, [duel?.challenged_answer_data, duel?.challenger_answer_data, isChallenger])

  const fenixRestoreStreak = useMemo(
    () => computeRestorableFenixStreak(myRecordedAnswers, streak),
    [myRecordedAnswers, streak]
  )

  const activatePower = async (powerId: PlayPowerType) => {
    const q = questions[qIdx]
    const pricing = getEffectiveActivePowerCost({
      powerId,
      state: passiveState,
      powerCosts,
      passiveEffects: passivePowerEffects,
    })
    const isFreeGrant = pricing.source === 'free_grant'
    if (
      !q ||
      !duelAllowedPowers.includes(powerId) ||
      introActive ||
      locked ||
      powerInteractionLocked ||
      feedbackState ||
      myTurnDone ||
      isReadOnly ||
      isTimeExpired
    ) {
      return
    }
    if (!isFreeGrant && (usedPowers.includes(powerId) || usedPowers.length >= maxPowersPerMatch)) return

    if (powerId === 'fenix' && fenixRestoreStreak < 2) {
      toast.info('🐦‍🔥 Fênix disponível apenas após perder um combo ≥ 2.')
      return
    }
    if (powerId === 'aposta_maxima' && (shieldActive || secondChanceArmed || doubleChoiceActive)) {
      toast.info('🎯 Aposta Máxima não pode ser combinada com Escudo, 2ª Chance ou Dupla Escolha!')
      return
    }
    if ((powerId === 'shield' || powerId === 'segunda_chance' || powerId === 'dupla_escolha') && maxBetActive) {
      toast.info('🎯 Aposta Máxima ativa: defesas bloqueadas nesta questão!')
      return
    }
    if (powerId === 'dupla_escolha' && secondChanceArmed) {
      toast.info('🎯 Dupla Escolha não pode ser combinada com 2ª Chance na mesma questão!')
      return
    }
    if (powerId === 'segunda_chance' && doubleChoiceActive) {
      toast.info('⏳ 2ª Chance não pode ser combinada com Dupla Escolha na mesma questão!')
      return
    }
    const availableOptsForDouble = (q.options || []).filter(
      (o: any) => !eliminatedIds.includes(o.id) && trapOptionId !== o.id
    ).length
    if (powerId === 'dupla_escolha' && availableOptsForDouble < 2) {
      toast.info('🎯 São necessárias pelo menos 2 alternativas livres para Dupla Escolha!')
      return
    }

    if (energy < pricing.cost) {
      toast.error(`Energia insuficiente (${energy}/${pricing.cost} ⚡)`)
      return
    }

    setPowerBusy(true)
    try {
      let json: any = null
      if (powerId === 'detector_pegadinha') {
        const res = await apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'power_trap',
            questionId: q.id,
            excludeOptionIds: eliminatedIds,
          }),
        })
        json = await res.json()
        if (!res.ok || !json.trapOptionId) throw new Error(json.error || 'Erro ao analisar pegadinha')
        setTrapOptionId(json.trapOptionId)
        setTrapReason(json.trapReason || 'Cuidado: essa alternativa é uma pegadinha comum.')
      } else if (powerId === 'dica') {
        const res = await apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'power_hint', questionId: q.id }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao carregar dica')
        setHintText(json.hint)
      } else if (powerId === 'eliminate') {
        const res = await apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'power_eliminate',
            questionId: q.id,
            excludeOptionIds: Array.from(new Set([...eliminatedIds, ...(trapOptionId ? [trapOptionId] : [])])),
          }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao eliminar alternativas')
        setEliminatedIds(prev => [...prev, ...(json.eliminatedOptionIds || [])])
      } else if (powerId === 'swap') {
        if (!hasReserve || reserveUsed) {
          toast.error('Sem questão reserva disponível neste duelo.')
          return
        }
        const res = await apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'power_swap' }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao trocar questão')
        setReserveUsed(true)
        setQuestions(prev => prev.map((item, idx) => (idx === qIdx ? json.replacementQuestion : item)))
        setHintText(null)
        setEliminatedIds([])
        setTrapOptionId(null)
        setTrapReason(null)
        setDoubleChoicePicks([])
        setTimeLeft(questionDuration)
        setMaxTimeForQ(questionDuration)
        setFreezePaused(false)
      } else {
        const res = await apiFetch(withPlayContext(`/api/impacto-play/duels/${duelId}`, alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'power_activate', powerId, questionId: q.id }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao ativar poder')

        if (powerId === 'shield') {
          setShieldActive(true)
        } else if (powerId === 'freeze') {
          clearFreezeTimer()
          setFreezePaused(true)
          const freezeSecs = powerEffects.freezeSeconds
          const boosted = timeLeft + freezeSecs
          setTimeLeft(boosted)
          setMaxTimeForQ(m => Math.max(m, boosted))
          freezeTimeoutRef.current = setTimeout(() => {
            setFreezePaused(false)
          }, freezeSecs * 1000)
        } else if (powerId === 'turbo') {
          setTurboRemaining(powerEffects.turboHits)
        } else if (powerId === 'segunda_chance') {
          setSecondChanceArmed(true)
        } else if (powerId === 'queima') {
          setBurnBonusPct(powerEffects.supernovaBonusPct)
        } else if (powerId === 'aposta_maxima') {
          setMaxBetActive(true)
        } else if (powerId === 'dupla_escolha') {
          setDoubleChoiceActive(true)
          setDoubleChoicePicks([])
        } else if (powerId === 'reflexo_relampago') {
          setLightningReflexActive(true)
        } else if (powerId === 'fenix') {
          setFenixActive(true)
        }
      }

      if (powerId === 'aposta_maxima') playSfx.powerMaxBet()
      else if (powerId === 'reflexo_relampago') playSfx.powerBulletTime()
      else if (powerId === 'fenix') playSfx.powerPhoenix()
      else if (powerId === 'detector_pegadinha') playSfx.powerTrapRadar()
      else if (powerId === 'dupla_escolha') playSfx.doubleChoiceActivate()
      else if (powerId === 'bomba_relogio') playSfx.timeBombActivate()
      else playSfx.power()

      if (json?.timeBombState) setTimeBombState(json.timeBombState)

      if (json?.passiveState) setPassiveState(json.passiveState)
      if (Array.isArray(json?.passiveEvents)) {
        for (const ev of json.passiveEvents as PassiveTriggeredEvent[]) {
          triggerPassiveVfx(ev.passiveId, { headline: ev.headline, detail: ev.detail })
        }
      }

      const paid = typeof json?.costPaid === 'number' ? json.costPaid : pricing.cost
      setEnergy(e => Math.max(0, e - paid))
      if (json?.consumesNormalSlot !== false) {
        setUsedPowers(p => [...p, powerId])
      }
      setLastUsedPower(powerId)
      triggerPowerVfx(powerId)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao ativar poder.')
    } finally {
      setPowerBusy(false)
    }
  }

  const activePowersList: PlayPowerType[] = useMemo(() => {
    const list: PlayPowerType[] = []
    if (shieldActive) list.push('shield')
    if (freezePaused) list.push('freeze')
    if (turboRemaining > 0) list.push('turbo')
    if (secondChanceArmed) list.push('segunda_chance')
    if (burnBonusPct > 0) list.push('queima')
    if (maxBetActive) list.push('aposta_maxima')
    if (doubleChoiceActive) list.push('dupla_escolha')
    if (lightningReflexActive) list.push('reflexo_relampago')
    if (fenixActive) list.push('fenix')
    if (timeBombState.status === 'active') list.push('bomba_relogio')
    return list
  }, [
    burnBonusPct,
    doubleChoiceActive,
    fenixActive,
    freezePaused,
    lightningReflexActive,
    maxBetActive,
    secondChanceArmed,
    shieldActive,
    timeBombState.status,
    turboRemaining,
  ])

  const handleOptionSelect = useCallback(
    (optionId: string) => {
      const q = questions[qIdx]
      if (!q || introActive || locked || isReadOnly || myTurnDone || powerInteractionLocked || isTimeExpired) return
      if (eliminatedIds.includes(optionId) || trapOptionId === optionId) return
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
    },
    [doubleChoiceActive, doubleChoicePicks, eliminatedIds, handleAnswer, introActive, isReadOnly, isTimeExpired, locked, myTurnDone, powerInteractionLocked, qIdx, questions, trapOptionId]
  )

  const themeObj = PLAY_THEMES.find(t => t.id === duel?.theme) || PLAY_THEMES[0]
  const diffMeta = DIFFICULTY_LABELS[duel?.difficulty || 'medium'] || DIFFICULTY_LABELS.medium

  if (loading || !duel) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="animate-spin text-violet-400" size={40} />
      </div>
    )
  }

  // Declined view
  if (duel.status === 'declined') {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="play-card rounded-3xl p-8 max-w-md w-full text-center space-y-5">
          <div className="text-5xl">🏳️</div>
          <h1 className="text-2xl font-black text-white play-display">Desafio Recusado</h1>
          <p className="text-sm text-slate-300">
            Este desafio foi recusado antes de começar. Você pode escolher outro colega nos Duelos.
          </p>
          <button
            type="button"
            onClick={() => router.push(backUrl)}
            className="w-full py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-500 text-white font-black text-sm cursor-pointer transition-colors"
          >
            Voltar aos Duelos
          </button>
        </div>
      </div>
    )
  }

  // Completed / Turn-Submitted / Guardian Read-Only Result View (wait for final question feedback dismissal first)
  if ((duel.status === 'completed' || myTurnDone || isReadOnly) && !feedbackState) {
    const isCompleted = duel.status === 'completed'
    const won = duel.winner_id === myPlayerId
    const draw = duel.winner_id === 'draw'
    const canClaimDuelCrate = Boolean(
      isCompleted && !isReadOnly && (myRewardSummary?.crateEligible ?? duelCrateEligible)
    )
    const effectiveCrateChancePct = myRewardSummary?.crateChancePct ?? duelCrateChancePct
    const effectiveCrateTier = myRewardSummary?.crateTier ?? duelCrateTier

    const cAns: PlayAnswerData[] = Array.isArray(duel.challenger_answer_data) ? duel.challenger_answer_data : []
    const dAns: PlayAnswerData[] = Array.isArray(duel.challenged_answer_data) ? duel.challenged_answer_data : []
    const myAns = isChallenger ? cAns : dAns
    const myStats = calcTotalDetailed(myAns)

    const cProfile = challengerProfile
    const dProfile = challengedProfile
    const qLookup = new Map<string, any>(
      [...questions, ...(reserveQuestion ? [reserveQuestion] : [])].map(item => [item.id, item])
    )

    const effectiveStaffNoXp = Boolean(isStaffNoXp || myRewardSummary?.isStaffNoXp)
    const estimatedRewards = (() => {
      if (myRewardSummary) {
        return effectiveStaffNoXp ? { ...myRewardSummary, xpEarned: 0 } : myRewardSummary
      }
      if (!isCompleted || !rewardsConfig) return null
      const myScore = isChallenger ? duel.challenger_score || 0 : duel.challenged_score || 0
      const baseXp = won ? rewardsConfig.winXP : draw ? rewardsConfig.drawXP : rewardsConfig.loseXP
      const baseCoins = won ? rewardsConfig.winCoins : draw ? rewardsConfig.drawCoins : rewardsConfig.loseCoins
      return {
        xpEarned: effectiveStaffNoXp ? 0 : baseXp + myScore * rewardsConfig.xpPerCorrect,
        coinsEarned: baseCoins + myScore * rewardsConfig.coinsPerCorrect,
      }
    })()

    const cScore = Number(duel.challenger_detailed_score || 0)
    const dScore = Number(duel.challenged_detailed_score || 0)
    const totalBar = Math.max(1, cScore + dScore)
    const cPct = isCompleted ? Math.round((cScore / totalBar) * 100) : 50

    const primaryIsChallenger = isChallenger
    const cinPrimaryScore = primaryIsChallenger ? cScore : dScore
    const cinPrimaryCorrect = primaryIsChallenger ? duel.challenger_score || 0 : duel.challenged_score || 0
    const cinSecondaryScore = isCompleted ? (primaryIsChallenger ? dScore : cScore) : undefined
    const replayOutcome: DuelResultOutcome = !isCompleted
      ? 'turn_done'
      : won
        ? 'victory'
        : draw
          ? 'draw'
          : 'defeat'

    const potentialWinXp = rewardsConfig
      ? rewardsConfig.winXP + (isChallenger ? duel.challenger_score || 0 : duel.challenged_score || 0) * rewardsConfig.xpPerCorrect
      : 0

    const sideCards = [
      {
        key: 'challenger',
        roleLabel: 'Desafiante',
        name: duel.challenger_name,
        profile: cProfile,
        score: Number(duel.challenger_detailed_score || 0),
        correct: Number(duel.challenger_score || 0),
        turnDone: Boolean(duel.challenger_turn_completed),
        isMe: duel.challenger_id === myPlayerId,
        isWinner: isCompleted && duel.winner_id === duel.challenger_id,
        revealScore: isCompleted || duel.challenger_id === myPlayerId,
        accent: 'cyan' as const,
      },
      {
        key: 'challenged',
        roleLabel: 'Desafiado',
        name: duel.challenged_name,
        profile: dProfile,
        score: Number(duel.challenged_detailed_score || 0),
        correct: Number(duel.challenged_score || 0),
        turnDone: Boolean(duel.challenged_turn_completed),
        isMe: duel.challenged_id === myPlayerId,
        isWinner: isCompleted && duel.winner_id === duel.challenged_id,
        revealScore: isCompleted || duel.challenged_id === myPlayerId,
        accent: 'pink' as const,
      },
    ]

    return (
      <div className="min-h-screen max-w-5xl mx-auto p-4 sm:p-8 space-y-5 relative">
        {/* Ambient Volumetric Cinema Spotlights */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10">
          <div
            className="absolute -top-36 -left-36 w-[560px] h-[560px] rounded-full opacity-35"
            style={{
              background: won
                ? 'radial-gradient(circle, rgba(250,204,21,0.38) 0%, rgba(250,204,21,0.12) 42%, transparent 70%)'
                : 'radial-gradient(circle, rgba(34,211,238,0.34) 0%, rgba(34,211,238,0.1) 42%, transparent 70%)',
            }}
          />
          <div
            className="absolute -bottom-36 -right-36 w-[580px] h-[580px] rounded-full opacity-35"
            style={{
              background: won
                ? 'radial-gradient(circle, rgba(168,85,247,0.36) 0%, rgba(168,85,247,0.1) 42%, transparent 70%)'
                : 'radial-gradient(circle, rgba(236,72,153,0.32) 0%, rgba(236,72,153,0.09) 42%, transparent 70%)',
            }}
          />
        </div>

        <DuelResultCinematic
          open={Boolean(resultCinematic)}
          outcome={resultCinematic?.outcome || replayOutcome}
          headline={
            !isCompleted
              ? 'Turno Concluído!'
              : won
                ? 'Vitória Épica!'
                : draw
                  ? 'Empate Equilibrado!'
                  : 'Duelo Finalizado!'
          }
          subtitle={
            !isCompleted
              ? `Aguardando ${
                  duel.challenger_turn_completed ? duel.challenged_name : duel.challenger_name
                } jogar para revelar o vencedor.`
              : won
                ? 'Você superou seu adversário e conquistou as recompensas da arena!'
                : draw
                  ? 'Placar acirrado! Ambos garantiram XP e moedas pela batalha.'
                  : 'Ótimo desempenho! Veja os pontos, recompensas e explicações da partida.'
          }
          primaryName={myProfile?.display_name || (isChallenger ? duel.challenger_name : duel.challenged_name)}
          primaryAvatar={
            myProfile
              ? {
                  avatarUrl: myProfile.selected_avatar_url,
                  backgroundUrl: myProfile.selected_background_url,
                  borderUrl: myProfile.selected_border_url,
                  stickerUrls: myProfile.equipped_sticker_urls,
                  passivePowers: myProfile.equipped_passive_powers || activePassives,
                }
              : null
          }
          primaryScore={cinPrimaryScore}
          primaryCorrect={cinPrimaryCorrect}
          totalQuestions={duel.question_count}
          secondaryName={oppProfile?.display_name || (isChallenger ? duel.challenged_name : duel.challenger_name)}
          secondaryAvatar={
            oppProfile
              ? {
                  avatarUrl: oppProfile.selected_avatar_url,
                  backgroundUrl: oppProfile.selected_background_url,
                  borderUrl: oppProfile.selected_border_url,
                  stickerUrls: oppProfile.equipped_sticker_urls,
                  passivePowers: oppProfile.equipped_passive_powers || [],
                }
              : null
          }
          secondaryScore={cinSecondaryScore}
          xpEarned={effectiveStaffNoXp ? 0 : estimatedRewards?.xpEarned}
          coinsEarned={estimatedRewards?.coinsEarned}
          isStaffNoXp={effectiveStaffNoXp}
          accuracy={myAns.length > 0 ? myStats.accuracy : undefined}
          onDismiss={() => {
            setResultCinematic(null)
            const openDuelCrateIfPending = () => {
              if (canClaimDuelCrate && !crateAutoOpenedRef.current) {
                crateAutoOpenedRef.current = true
                setShowCrateModal(true)
              }
            }
            const showAchievementsOrCrate = () => {
              if (
                !effectiveStaffNoXp &&
                !achievementsShownRef.current &&
                myRewardSummary?.newlyUnlockedAchievementDetails &&
                myRewardSummary.newlyUnlockedAchievementDetails.length > 0
              ) {
                achievementsShownRef.current = true
                setAchievementCelebration({ achievements: myRewardSummary.newlyUnlockedAchievementDetails })
              } else {
                openDuelCrateIfPending()
              }
            }
            if (!effectiveStaffNoXp && myRewardSummary?.leveledUp && myRewardSummary.newLevel) {
              triggerLevelUpCinematic({
                playerId: myProfile?.player_id || myPlayerId,
                oldLevel: myRewardSummary.oldLevel ?? Math.max(1, myRewardSummary.newLevel - 1),
                newLevel: myRewardSummary.newLevel,
                totalXp: myRewardSummary.totalXp ?? myProfile?.xp,
                xpEarned: myRewardSummary.xpEarned,
                coinsEarned: myRewardSummary.coinsEarned,
                duelWins: myProfile?.duel_wins,
                displayName: myProfile?.display_name,
                avatar: myProfile
                  ? {
                      avatarUrl: myProfile.selected_avatar_url,
                      backgroundUrl: myProfile.selected_background_url,
                      borderUrl: myProfile.selected_border_url,
                      stickerUrls: myProfile.equipped_sticker_urls,
                      passivePowers: myProfile.equipped_passive_powers || activePassives,
                    }
                  : null,
                source: 'duel',
                onAfterDismiss: showAchievementsOrCrate,
              })
            } else {
              showAchievementsOrCrate()
            }
          }}
        />
        {canClaimDuelCrate && (
          <RewardCrateModal
            open={showCrateModal}
            source="duel"
            matchId={duel.id}
            onClose={handleCloseCrate}
          />
        )}
        {!isReadOnly && passiveState.pirateTreasureStatus === 'unlocked' && duel?.id && (
          <RewardCrateModal
            open={showPirateCrateModal}
            source="pirate"
            matchId={`match:${duel.id}`}
            onClose={handleClosePirateCrate}
            onRewardClaimed={handlePirateCrateClaimed}
          />
        )}
        <RewardAchievementCinematic
          payload={achievementCelebration}
          onDismiss={() => {
            setAchievementCelebration(null)
            if (canClaimDuelCrate && !crateAutoOpenedRef.current) {
              crateAutoOpenedRef.current = true
              setShowCrateModal(true)
            }
          }}
        />

        {/* Clean Top Navigation & Match Meta Bar */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="play-card rounded-2xl px-3.5 py-2.5 space-y-2.5 border border-white/15"
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => router.push(backUrl)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-[12px] bg-white/12 hover:bg-white/20 border border-white/25 text-xs font-extrabold text-white flex items-center gap-1.5 cursor-pointer transition-all shadow-[0_4px_14px_rgba(0,0,0,0.28)]"
            >
              <ArrowLeft size={15} strokeWidth={2.5} />
              <span>Voltar</span>
            </button>

            <div className="hidden sm:flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-[10px] bg-slate-950/60 border border-white/10 text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <span>{themeObj.emoji}</span>
                <span>{themeObj.label}</span>
                <span className="opacity-35">•</span>
                <span className="text-slate-300">{diffMeta.label}</span>
                <span className="opacity-35">•</span>
                <span className="text-cyan-300 font-black">{duel.question_count} questões</span>
                {duel.auto_balance === true && duel.auto_balance_grade && (
                  <>
                    <span className="opacity-35">•</span>
                    <span className="text-cyan-200 font-bold">⚖️ {duel.auto_balance_grade}</span>
                  </>
                )}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap justify-end">
              {!isReadOnly &&
                passiveState.pirateTreasureStatus === 'unlocked' &&
                duel?.id &&
                !pirateCrateClaimed && (
                  <button
                    type="button"
                    onClick={() => setShowPirateCrateModal(true)}
                    className="play-power-sheen px-2.5 py-1 rounded-[10px] bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer shadow-lg hover:brightness-110 transition-all"
                  >
                    🏴‍☠️ Abrir Baú Pirata
                  </button>
                )}
              {canClaimDuelCrate && (
                <button
                  type="button"
                  onClick={() => setShowCrateModal(true)}
                  className="play-power-sheen px-2.5 py-1 rounded-[10px] bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 text-[11px] font-black text-amber-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Gift size={12} className="text-amber-300" />{' '}
                  {effectiveCrateTier && CRATE_TIER_META[effectiveCrateTier]
                    ? `${CRATE_TIER_META[effectiveCrateTier].emoji} ${CRATE_TIER_META[effectiveCrateTier].label}`
                    : 'Caixa do Duelo'}
                </button>
              )}
              {isCompleted && !isReadOnly && !canClaimDuelCrate && effectiveCrateChancePct !== null && (
                <span className="px-2.5 py-1 rounded-[10px] bg-white/5 border border-white/10 text-[10px] font-bold text-slate-400 inline-flex items-center gap-1">
                  🎲 Caixa não sorteada ({effectiveCrateChancePct}% de chance)
                </span>
              )}
              <span
                className={`px-2.5 py-1 rounded-[10px] border text-[11px] font-black flex items-center gap-1.5 ${
                  isCompleted
                    ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                    : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    isCompleted ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                  }`}
                />
                {isCompleted ? 'Concluído' : 'Aguardando Rival'}
              </span>

              <button
                type="button"
                onClick={() => router.push(backUrl)}
                aria-label="Fechar duelo"
                title="Fechar"
                className="h-9 w-9 rounded-[12px] bg-white/10 hover:bg-rose-500/25 border border-white/20 hover:border-rose-400/50 text-white hover:text-rose-200 flex items-center justify-center cursor-pointer transition-all shrink-0 shadow-[0_4px_14px_rgba(0,0,0,0.22)]"
              >
                <X size={16} strokeWidth={2.5} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 border-t border-white/8">
            <span className="sm:hidden px-2.5 py-1 rounded-[10px] bg-slate-950/60 border border-white/10 text-[11px] font-bold text-slate-200 flex items-center gap-1.5">
              <span>{themeObj.emoji}</span>
              <span>{themeObj.label}</span>
              <span className="opacity-35">•</span>
              <span className="text-slate-300">{diffMeta.label}</span>
              <span className="opacity-35">•</span>
              <span className="text-cyan-300 font-black">{duel.question_count} questões</span>
              {duel.auto_balance === true && duel.auto_balance_grade && (
                <>
                  <span className="opacity-35">•</span>
                  <span className="text-cyan-200 font-bold">⚖️ {duel.auto_balance_grade}</span>
                </>
              )}
            </span>

            <button
              type="button"
              onClick={() => setResultCinematic({ outcome: replayOutcome })}
              className="play-power-sheen ml-auto px-3.5 py-1.5 rounded-[12px] bg-gradient-to-r from-violet-600/35 to-fuchsia-600/35 hover:from-violet-600/50 hover:to-fuchsia-600/50 border border-violet-400/50 text-xs font-black text-violet-100 flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <Sparkles size={13} className="text-amber-300" /> Rever Animação
            </button>
          </div>
        </motion.div>

        {/* Main Cinema Stage Card */}
        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.42, ease: 'easeOut' }}
          className={`play-card rounded-[2rem] p-5 sm:p-8 space-y-7 relative overflow-hidden border ${
            isCompleted
              ? won
                ? 'border-amber-400/55 shadow-[0_0_65px_rgba(251,191,36,0.22)]'
                : draw
                  ? 'border-cyan-400/50 shadow-[0_0_55px_rgba(34,211,238,0.18)]'
                  : 'border-violet-400/45 shadow-[0_0_55px_rgba(139,92,246,0.16)]'
              : 'border-indigo-400/40 shadow-[0_0_55px_rgba(99,102,241,0.18)]'
          }`}
        >
          {/* Decorative Corner Radial Sheen inside Stage */}
          <div
            className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[560px] h-[280px] opacity-35"
            style={{
              background: isCompleted
                ? won
                  ? 'radial-gradient(ellipse at center, rgba(250,204,21,0.55) 0%, rgba(250,204,21,0.14) 45%, transparent 72%)'
                  : draw
                    ? 'radial-gradient(ellipse at center, rgba(34,211,238,0.5) 0%, rgba(34,211,238,0.14) 45%, transparent 72%)'
                    : 'radial-gradient(ellipse at center, rgba(167,139,250,0.48) 0%, rgba(167,139,250,0.12) 45%, transparent 72%)'
                : 'radial-gradient(ellipse at center, rgba(56,189,248,0.45) 0%, rgba(56,189,248,0.12) 45%, transparent 72%)',
            }}
          />

          {/* Hero Outcome Header */}
          <div className="relative z-10 text-center space-y-2.5 pt-1">
            <div className="relative inline-flex items-center justify-center">
              <div
                className="play-spin-slow absolute w-24 h-24 rounded-full opacity-45"
                style={{
                  background: isCompleted
                    ? won
                      ? 'conic-gradient(from 0deg, transparent, #facc15, transparent, #f97316, transparent)'
                      : 'conic-gradient(from 0deg, transparent, #22d3ee, transparent, #a78bfa, transparent)'
                    : 'conic-gradient(from 0deg, transparent, #38bdf8, transparent, #c084fc, transparent)',
                }}
              />
              <motion.div
                initial={{ scale: 0.75, rotate: -8 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 280, damping: 18 }}
                className="relative w-16 h-16 rounded-2xl bg-slate-950/90 border border-white/20 flex items-center justify-center text-4xl shadow-2xl"
              >
                {!isCompleted ? '⏳' : won ? '🏆' : draw ? '🤝' : '⚔️'}
              </motion.div>
            </div>

            <div>
              <span className="inline-block px-3 py-0.5 rounded-full bg-white/8 border border-white/12 text-[10px] font-black uppercase tracking-[0.22em] text-cyan-300 mb-2">
                {!isCompleted
                  ? isMirrorSession
                    ? 'Duelo 1v1 • Modo Espelhar'
                    : isReadOnly
                      ? 'Duelo 1v1 • Acompanhamento'
                      : 'Duelo 1v1 • Turno Enviado'
                  : won
                    ? 'Campeão do Duelo'
                    : draw
                      ? 'Empate Técnico'
                      : 'Resultado Final'}
              </span>
              <h1
                className={`text-2xl sm:text-4xl font-black play-display bg-gradient-to-r bg-clip-text text-transparent ${
                  isCompleted && won
                    ? 'from-amber-200 via-yellow-300 to-orange-300'
                    : isCompleted && draw
                      ? 'from-cyan-200 via-sky-200 to-pink-300'
                      : 'from-white via-cyan-100 to-violet-200'
                }`}
              >
                {!isCompleted
                  ? isReadOnly
                    ? 'Duelo em Andamento'
                    : 'Seu Turno foi Concluído!'
                  : won
                    ? 'Vitória Épica no Duelo!'
                    : draw
                      ? 'Empate Equilibrado!'
                      : 'Duelo Finalizado'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto mt-1.5 leading-relaxed">
                {!isCompleted
                  ? !myTurnDone && (isReadOnly || isMirrorSession)
                    ? 'Este duelo aguarda a jogada do aluno. No modo de visualização, o envio de respostas está desativado.'
                    : `Sua pontuação já está travada no placar. Assim que ${
                        duel.challenger_turn_completed ? duel.challenged_name : duel.challenger_name
                      } completar o turno, o vencedor será revelado automaticamente!`
                  : won
                    ? 'Você superou seu adversário em pontuação! Confira o comparativo detalhado e a revisão das questões abaixo.'
                    : draw
                      ? 'Batalha equilibrada até a última questão! Ambos receberam recompensas na arena.'
                      : 'Ótimo treino! Analise cada explicação abaixo para virar o placar na revanche.'}
              </p>
            </div>
          </div>

          {/* Symmetrical Side-by-Side Esports VS Showcase Cards */}
          <div className="relative z-10 grid grid-cols-2 gap-2.5 sm:gap-5 items-stretch">
            {/* Floating Center VS Emblem */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-20 flex items-center justify-center"
            >
              <div className="relative flex items-center justify-center">
                <div className="play-spin-reverse absolute w-11 h-11 sm:w-14 sm:h-14 rounded-full border border-dashed border-violet-400/50" />
                <div className="relative w-8 h-8 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-pink-600 border border-white/30 flex items-center justify-center shadow-[0_0_24px_rgba(168,85,247,0.55)]">
                  <Swords size={15} className="text-white sm:hidden" />
                  <Swords size={20} className="text-white hidden sm:block" />
                </div>
              </div>
            </div>

            {sideCards.map((side, sIdx) => {
              const isCyan = side.accent === 'cyan'
              return (
                <motion.article
                  key={side.key}
                  initial={{ opacity: 0, x: sIdx === 0 ? -14 : 14 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.38, delay: 0.06 + sIdx * 0.06, ease: 'easeOut' }}
                  className={`play-subcard rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col items-center justify-between gap-2.5 sm:gap-3.5 border h-full relative overflow-hidden text-center transition-all ${
                    side.isWinner
                      ? 'border-amber-400/70 bg-gradient-to-b from-amber-500/15 via-slate-900/75 to-slate-950/90 shadow-[0_0_28px_rgba(251,191,36,0.2)]'
                      : side.turnDone
                        ? isCyan
                          ? 'border-cyan-400/35 bg-gradient-to-b from-cyan-500/10 to-slate-950/80'
                          : 'border-pink-400/35 bg-gradient-to-b from-pink-500/10 to-slate-950/80'
                        : 'border-white/10 bg-slate-950/65'
                  }`}
                >
                  {/* Single Minimalist Role / Status Pill */}
                  <div className="w-full flex items-center justify-center">
                    {side.isWinner ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-black text-[10px] uppercase tracking-wider flex items-center gap-1 shadow-md">
                        <Crown size={10} /> {side.isMe ? 'Você • Venceu' : 'Vencedor'}
                      </span>
                    ) : side.turnDone ? (
                      <span
                        className={`px-2.5 py-0.5 rounded-full border font-black text-[10px] uppercase tracking-wider flex items-center gap-1 ${
                          isCyan
                            ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
                            : 'bg-pink-500/15 border-pink-400/35 text-pink-200'
                        }`}
                      >
                        <CheckCircle2 size={10} className="text-emerald-300" />
                        {side.isMe ? 'Você' : side.roleLabel}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-200 font-black text-[10px] uppercase tracking-wider flex items-center gap-1 animate-pulse">
                        <Hourglass size={10} /> Aguardando
                      </span>
                    )}
                  </div>

                  {/* Avatar + Identity */}
                  <div className="flex flex-col items-center gap-2 w-full min-w-0">
                    <div className="relative">
                      <div
                        className={`absolute -inset-1 rounded-3xl blur-md opacity-40 ${
                          side.isWinner
                            ? 'bg-amber-400'
                            : side.turnDone
                              ? isCyan
                                ? 'bg-cyan-400'
                                : 'bg-pink-400'
                              : 'bg-slate-600'
                        }`}
                      />
                      <AvatarComposer
                        avatarUrl={side.profile?.selected_avatar_url}
                        backgroundUrl={side.profile?.selected_background_url}
                        borderUrl={side.profile?.selected_border_url}
                        stickerUrls={side.profile?.equipped_sticker_urls}
                        passivePowerIds={side.profile?.equipped_passive_powers || []}
                        size="md"
                        isFloating={side.isWinner || (!isCompleted && side.turnDone)}
                      />
                    </div>

                    <div className="w-full min-w-0 space-y-1">
                      <h2
                        title={side.name}
                        className="font-black text-white text-xs sm:text-base leading-tight truncate sm:whitespace-normal"
                      >
                        {side.name}
                      </h2>
                      <div className="flex items-center justify-center gap-1.5 flex-wrap">
                        <span
                          className={`text-[10px] sm:text-[11px] font-bold ${isCyan ? 'text-cyan-300' : 'text-pink-300'}`}
                        >
                          Nív. {side.profile?.level || 1}
                        </span>
                        <TierBadge wins={side.profile?.duel_wins || 0} size="xs" />
                      </div>
                    </div>
                  </div>

                  {/* Clean Flat Telemetry (No Nested Boxes) */}
                  <div className="w-full pt-2 sm:pt-3 border-t border-white/10">
                    <div
                      className={`text-2xl sm:text-3xl font-black tabular-nums leading-none ${
                        side.revealScore
                          ? side.isWinner
                            ? 'text-amber-300'
                            : isCyan
                              ? 'text-cyan-300'
                              : 'text-pink-300'
                          : 'text-slate-500'
                      }`}
                    >
                      {side.revealScore ? <AnimatedNumber to={side.score} /> : '—'}
                    </div>
                    <div className="mt-1 flex items-center justify-center gap-1.5 text-[10px] sm:text-xs font-bold">
                      <span className="uppercase tracking-wider text-slate-400">pts</span>
                      <span className="text-slate-600">•</span>
                      <span className={side.revealScore ? 'text-emerald-300 font-extrabold' : 'text-slate-500'}>
                        {side.revealScore ? `${side.correct}/${duel.question_count} acertos` : `?/${duel.question_count}`}
                      </span>
                    </div>
                  </div>
                </motion.article>
              )
            })}
          </div>

          {/* Duel Score Dominance Gauge when completed */}
          {isCompleted && (
            <div className="relative z-10 max-w-2xl mx-auto space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px] font-black">
                <span className="text-cyan-300">
                  {duel.challenger_name.split(' ')[0]} ({cPct}%)
                </span>
                <span className="text-slate-400 uppercase tracking-widest text-[10px]">Domínio de Pontos</span>
                <span className="text-pink-300">
                  {duel.challenged_name.split(' ')[0]} ({100 - cPct}%)
                </span>
              </div>
              <div className="h-3 w-full rounded-full bg-pink-500/45 overflow-hidden border border-white/12 p-0.5">
                <motion.div
                  initial={{ width: '50%' }}
                  animate={{ width: `${cPct}%` }}
                  transition={{ duration: 0.9, ease: 'easeOut' }}
                  className="h-full bg-gradient-to-r from-cyan-400 via-indigo-400 to-violet-500 rounded-full shadow-[0_0_12px_rgba(34,211,238,0.5)]"
                />
              </div>
            </div>
          )}

          {/* 4-Column Telemetry & Reward Bento Strip */}
          {myAns.length > 0 && (
            <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 text-center space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
                  <Target size={12} className="text-cyan-400" /> Precisão
                </div>
                <div className="text-xl font-black text-cyan-200 tabular-nums">{myStats.accuracy}%</div>
              </div>
              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 text-center space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
                  <Flame size={12} className="text-orange-400" /> Melhor Combo
                </div>
                <div className="text-xl font-black text-orange-200 tabular-nums">{myStats.maxStreak}x</div>
              </div>
              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 text-center space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
                  <Clock size={12} className="text-emerald-400" /> Tempo Médio
                </div>
                <div className="text-xl font-black text-emerald-200 tabular-nums">{myStats.avgTimeUsed}s</div>
              </div>
              <div className="rounded-2xl bg-gradient-to-br from-violet-500/20 to-amber-500/15 border border-violet-400/35 p-3.5 text-center space-y-1">
                <div className="text-[10px] font-black uppercase tracking-wider text-violet-200 flex items-center justify-center gap-1">
                  <Sparkles size={12} className="text-amber-300" /> {isCompleted ? 'Recompensas' : 'Prêmio Vitória'}
                </div>
                {isCompleted && estimatedRewards ? (
                  <div className="text-sm sm:text-base font-black text-amber-200 tabular-nums">
                    +<AnimatedNumber to={estimatedRewards.xpEarned} /> XP • +
                    <AnimatedNumber to={estimatedRewards.coinsEarned} /> 🪙
                  </div>
                ) : (
                  <div className="text-sm sm:text-base font-black text-amber-200 tabular-nums">
                    Até +{potentialWinXp || 180} XP 🏆
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Per-Question Tactical Strip (Visible immediately, even before rival plays — zero spoilers!) */}
          {myAns.length > 0 && (
            <div className="relative z-10 rounded-2xl bg-slate-950/55 border border-white/10 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-300">
                <span>Mapa das Suas {myAns.length} Questões</span>
                <span className="text-emerald-300">{myStats.correctCount} acertos</span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {myAns.map((a, idx) => (
                  <div
                    key={`${a.questionId}-${idx}`}
                    className={`rounded-xl px-2 py-2 border text-center transition-all ${
                      a.isCorrect
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : a.shieldActivated
                          ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                          : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                    }`}
                  >
                    <div className="text-[10px] font-black uppercase opacity-80">Q{idx + 1}</div>
                    <div className="text-xs font-black mt-0.5">
                      {a.isCorrect ? `+${a.pointsEarned}` : a.shieldActivated ? '🛡️' : '0 pts'}
                    </div>
                    <div className="text-[9px] opacity-75">{a.timeUsed}s</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Unified Action CTA Row */}
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto pt-1">
            <button
              type="button"
              onClick={() => router.push(backUrl)}
              className="play-power-sheen py-3.5 px-6 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:brightness-110 text-white font-black text-sm flex items-center justify-center gap-2 shadow-xl shadow-violet-950/50 cursor-pointer transition-all"
            >
              <Trophy size={16} /> Ver Meus Duelos
            </button>
            {!isReadOnly && (
              <button
                type="button"
                onClick={() => router.push(soloUrl)}
                className="py-3.5 px-6 rounded-2xl bg-slate-900/90 border border-white/15 hover:border-cyan-400/50 text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer transition-all"
              >
                <Zap size={16} className="text-cyan-400" />
                {isCompleted ? 'Jogar Treino Solo' : 'Treinar Solo Enquanto Espera'}
              </button>
            )}
          </div>
        </motion.div>

        {/* Completed Question-by-Question Breakdown */}
        {isCompleted && myAns.length > 0 && (
          <div className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
            <button
              type="button"
              onClick={() => setShowReview(v => !v)}
              className="w-full flex items-center justify-between text-left cursor-pointer"
            >
              <div>
                <h2 className="text-base sm:text-lg font-black text-white play-display">
                  Revisão Pedagógica & Comparativo
                </h2>
                <p className="text-xs text-slate-400">
                  Confira suas respostas, pontuação detalhada, poderes usados e explicações da IA.
                </p>
              </div>
              <span className="p-2 rounded-xl bg-white/5 text-slate-300">
                {showReview ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </span>
            </button>

            {showReview && (
              <div className="space-y-3 pt-2">
                {myAns.map((ans, idx) => {
                  const qObj = qLookup.get(ans.questionId)
                  const oppEntry = (isChallenger ? dAns : cAns).find(o => o.questionId === ans.questionId)
                  const correctOpt = qObj?.options?.find((o: any) => o.id === qObj.correctOptionId)
                  const chosenOpt = qObj?.options?.find((o: any) => o.id === ans.selectedOptionId)

                  return (
                    <div
                      key={`${ans.questionId}-${idx}`}
                      className="play-subcard rounded-2xl p-4 space-y-2.5 border border-white/10"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-300">
                          Questão {idx + 1} • {ans.timeUsed}s
                        </span>
                        <div className="flex items-center gap-2 flex-wrap">
                          {ans.shieldActivated && (
                            <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-black text-cyan-200">
                              🛡️ Escudo salvou combo
                            </span>
                          )}
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-black flex items-center gap-1 ${
                              ans.isCorrect
                                ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200'
                                : 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                            }`}
                          >
                            {ans.isCorrect ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                            Você: {ans.pointsEarned} pts
                          </span>
                          {oppEntry && (
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                oppEntry.isCorrect
                                  ? 'bg-emerald-500/10 border-emerald-400/25 text-emerald-300'
                                  : 'bg-slate-900 border-white/10 text-slate-400'
                              }`}
                            >
                              Rival: {oppEntry.pointsEarned} pts
                            </span>
                          )}
                        </div>
                      </div>

                      <QuestionStemWithImages
                        questionText={qObj?.questionText || 'Questão do duelo'}
                        questionImages={qObj?.questionImages}
                        variant="preview"
                        textClassName="text-sm font-bold text-white leading-snug"
                      />

                      {ans.isCorrect && ans.pointsEarned > 0 && (
                        <ScoreFormulaNote
                          compact
                          pointsEarned={ans.pointsEarned}
                          speedBonus={ans.speedBonus}
                          streakBonus={ans.streakBonus}
                          comboMultiplier={ans.comboMultiplier}
                          burnBonusPct={ans.energyBurnBonus}
                          maxBetActive={ans.maxBetActive}
                          doubleChoiceActive={ans.doubleChoiceActive}
                          bombaRelogioBonusPoints={ans.bombaRelogioBonusPoints}
                        />
                      )}

                      {!ans.isCorrect && chosenOpt && (
                        <div className="text-xs text-rose-300 space-y-1">
                          <span>Sua escolha:</span>
                          <QuestionOptionContent opt={chosenOpt} textClassName="font-bold inline" imageClassName="max-h-20" />
                        </div>
                      )}
                      {correctOpt && (
                        <div className="text-xs text-emerald-300 space-y-1">
                          <span>Resposta correta:</span>
                          <QuestionOptionContent opt={correctOpt} textClassName="font-bold inline" imageClassName="max-h-20" />
                        </div>
                      )}
                      {qObj?.explanation && (
                        <p className="text-xs text-slate-300 bg-slate-950/60 rounded-xl p-2.5 border border-white/10">
                          💡 {qObj.explanation}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  const q = questions[qIdx]
  if (!q) return null

  const comboMult = calcComboMultiplier(streak)
  const urgentTimeLeft =
    !locked &&
    !freezePaused &&
    !powerAnimationPaused &&
    zeroAbsolutoSecondsLeft <= 0 &&
    !introActive &&
    !feedbackState &&
    timeLeft > 0 &&
    timeLeft <= 10
      ? timeLeft
      : 0

  return (
    <div className="min-h-screen max-w-7xl mx-auto p-3 sm:p-6 relative">
      <ArenaAmbientBackdrop
        danger={urgentTimeLeft > 0}
        urgentTimeLeft={urgentTimeLeft}
        frozen={freezePaused || zeroAbsolutoSecondsLeft > 0}
      />

      {currentIntroKey && (
        <QuestionIntroSplash
          key={currentIntroKey}
          questionKey={currentIntroKey}
          questionNumber={qIdx + 1}
          totalQuestions={questions.length}
          subtitle={themeObj.label}
          modeLabel="⚔️ Duelo 1x1"
          onComplete={handleIntroComplete}
        />
      )}

      {/* Screen-wide animated VFX & feedback */}
      <PowerEffectsOverlay
        burstPower={burstPower}
        burstKey={burstKey}
        burstDurationMs={burstDurationMs}
        onBurstExitComplete={handleBurstExitComplete}
        flashPower={flashPower}
        bannerMessage={bannerMessage}
        freezeActive={freezePaused || zeroAbsolutoSecondsLeft > 0}
        shieldActive={shieldActive}
        turboRemaining={turboRemaining}
        burnBonusPct={burnBonusPct}
        secondChanceArmed={secondChanceArmed}
        maxBetActive={maxBetActive}
        doubleChoiceActive={doubleChoiceActive}
        lightningReflexActive={lightningReflexActive}
        fenixActive={fenixActive}
        pirateHuntActive={activePassives.includes('tesouro_pirata') && passiveState.pirateTreasureStatus === 'active'}
        timeBombState={timeBombState}
        timeBombDetonateBurstKey={timeBombDetonateBurstKey}
        powerEffects={powerEffects}
      />

      {!isReadOnly && passiveState.pirateTreasureStatus === 'unlocked' && duel?.id && (
        <RewardCrateModal
          open={showPirateCrateModal}
          source="pirate"
          matchId={`match:${duel.id}`}
          onClose={handleClosePirateCrate}
          onRewardClaimed={handlePirateCrateClaimed}
        />
      )}

      <PassivePowerCinematicOverlay
        burst={activePassiveBurst}
        durationMs={passiveBurstDurationMs}
        passivePowerEffects={passivePowerEffects}
        onExitComplete={handlePassiveExitComplete}
      />

      <AnswerFeedbackOverlay
        feedback={feedbackState?.type || null}
        shieldAbsorbed={feedbackState?.shieldAbsorbed}
        maxBetActive={feedbackState?.maxBetActive}
        maxBetBonusPct={powerEffects.apostaMaximaBonusPct}
        maxBetLost={feedbackState?.maxBetLost}
        doubleChoiceActive={feedbackState?.doubleChoiceActive}
        doubleChoicePct={powerEffects.duplaEscolhaPct}
        bombaRelogioBonusPoints={feedbackState?.bombaRelogioBonusPoints}
        lightningReflexActive={feedbackState?.lightningReflexActive}
        fenixRestoredFrom={feedbackState?.fenixRestoredFrom}
        passivePctBonusTotal={feedbackState?.passivePctBonusTotal}
        quantumDuplicated={feedbackState?.quantumDuplicated}
        bigBangBonusPoints={feedbackState?.bigBangBonusPoints}
        correctAnswerText={feedbackState?.correctAnswerText}
        correctAnswerImageUrl={feedbackState?.correctAnswerImageUrl}
        explanation={feedbackState?.explanation}
        points={feedbackState?.points}
        speedBonus={feedbackState?.speedBonus}
        streakBonus={feedbackState?.streakBonus}
        comboMultiplier={feedbackState?.comboMultiplier}
        burnBonusPct={feedbackState?.burnBonusPct}
        streakCount={feedbackState?.streakCount}
        manualAdvance={true}
        nextLabel={qIdx + 1 >= questions.length ? 'Ver Resultado Final' : 'Próxima Questão'}
        onDismiss={advanceAfterFeedback}
      />

      <ArenaKineticStage impactKey={burstKey} locked={powerInteractionLocked} className="flex flex-col gap-4">
      {/* Top Navigation & Centralized Cinematic VS Arena Header */}
      <DuelMatchHeader
        onBack={() => router.push(backUrl)}
        themeEmoji={themeObj.emoji}
        themeLabel={themeObj.label}
        difficultyLabel={diffMeta.label}
        difficultyClass={diffMeta.cls}
        myProfile={myProfile}
        oppProfile={oppProfile}
        fallbackMyName={isChallenger ? duel.challenger_name : duel.challenged_name}
        fallbackOppName={isChallenger ? duel.challenged_name : duel.challenger_name}
        totalPoints={totalPoints}
        streak={streak}
        oppTurnDone={oppTurnDone}
        questionIndex={qIdx}
        totalQuestions={questions.length}
        questionStatuses={questionStatuses}
      />

      {/* Main 2-Column Cockpit */}
      <div className="grid grid-cols-1 lg:grid-cols-[295px_1fr] gap-4 items-start">
        {/* Left Tactical Rail */}
        <aside className="hidden lg:flex flex-col gap-4 sticky top-4">
          <div className="play-card rounded-3xl p-4 space-y-4 border border-white/12">
            <div className="flex items-center gap-3">
              <AvatarComposer
                avatarUrl={myProfile?.selected_avatar_url}
                backgroundUrl={myProfile?.selected_background_url}
                borderUrl={myProfile?.selected_border_url}
                stickerUrls={myProfile?.equipped_sticker_urls}
                passivePowerIds={myProfile?.equipped_passive_powers || activePassives}
                size="md"
                isFloating
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-black text-white truncate">
                  {myProfile?.display_name || 'Competidor'}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-bold text-cyan-300">Nív. {myProfile?.level || 1}</span>
                  <TierBadge wins={myProfile?.duel_wins || 0} size="xs" />
                </div>
                {myProfile?.serie && (
                  <div className="text-[10px] font-semibold text-slate-400 truncate">{myProfile.serie}</div>
                )}
              </div>
            </div>

            {/* Segmented Duel Question Progress */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                <span>Progresso do Turno</span>
                <span>
                  {qIdx + 1}/{questions.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {questions.map((_, i) => {
                  const st = questionStatuses[i] || 'pending'
                  const isCur = i === qIdx
                  return (
                    <div
                      key={i}
                      className={`h-2 flex-1 rounded-full transition-all ${
                        st === 'correct'
                          ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]'
                          : st === 'shield'
                            ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.6)]'
                            : st === 'wrong'
                              ? 'bg-rose-500'
                              : isCur
                                ? 'bg-violet-400 animate-pulse'
                                : 'bg-slate-800'
                      }`}
                    />
                  )
                })}
              </div>
            </div>

            {/* Telemetry Boxes */}
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Pontos</div>
                <div className="text-base font-black text-cyan-300 tabular-nums">{totalPoints}</div>
              </div>
              <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Combo</div>
                <div className="text-base font-black text-orange-300 tabular-nums flex items-center justify-center gap-0.5">
                  <Flame size={13} /> {streak}x
                </div>
              </div>
              <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Acertos</div>
                <div className="text-base font-black text-emerald-300 tabular-nums">{totalCorrect}</div>
              </div>
            </div>

            {comboMult > 1 && (
              <div className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-orange-500/20 to-amber-500/15 border border-orange-400/40 text-[11px] font-black text-orange-200 text-center">
                Multiplicador ativo: {comboMult.toFixed(1)}x pontos!
              </div>
            )}
          </div>

          {/* 8 Tactical Powers Rail */}
          <div className="play-card rounded-3xl p-4 border border-white/12">
            <div className="text-xs font-black uppercase tracking-wider text-slate-300 mb-3 flex items-center gap-1.5">
              <Sparkles size={14} className="text-amber-300" /> Arsenal de Poderes
            </div>
            <PowerDeck
              energy={energy}
              usedPowers={usedPowers}
              activePowers={activePowersList}
              passiveState={passiveState}
              disabledAll={introActive || locked || powerInteractionLocked || Boolean(feedbackState) || isTimeExpired}
              hasReserve={hasReserve && !reserveUsed}
              remainingQuestions={Math.max(0, questions.length - qIdx)}
              availableOptionsCount={(q.options || []).filter((o: any) => !eliminatedIds.includes(o.id) && trapOptionId !== o.id).length}
              fenixEligible={fenixRestoreStreak >= 2}
              fenixRestoreStreak={fenixRestoreStreak}
              allowedPowerIds={duelAllowedPowers}
              powerCosts={powerCosts}
              powerEffects={powerEffects}
              passivePowerEffects={passivePowerEffects}
              variant="rail"
              onActivate={activatePower}
            />
          </div>
        </aside>

        {/* Right Battle Stage */}
        <main className="flex flex-col gap-4">
          <HeroTimerBar
            timeLeft={timeLeft}
            maxTime={maxTimeForQ}
            bonusMaxTime={questionDuration}
            freezeActive={freezePaused || zeroAbsolutoSecondsLeft > 0}
            freezeSeconds={powerEffects.freezeSeconds}
            reflexoPoints={powerEffects.reflexoPoints}
            powerAnimationPaused={powerAnimationPaused}
            lightningReflexActive={lightningReflexActive}
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <PassiveHudBar
              activePassives={activePassives}
              state={passiveState}
              energy={energy}
              maxEnergy={MAX_ENERGY}
              zeroAbsolutoSecondsLeft={zeroAbsolutoSecondsLeft}
              passivePowerEffects={passivePowerEffects}
            />
            {!isReadOnly &&
              passiveState.pirateTreasureStatus === 'unlocked' &&
              duel?.id &&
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

          {/* Mobile Power Bar */}
          <div className="lg:hidden play-card play-power-bar-neon rounded-2xl p-3.5 border border-white/12">
            <div className="flex items-center justify-between gap-2 mb-2.5 text-xs font-bold text-slate-200">
              <span className="flex items-center gap-1.5 text-cyan-300 font-black">
                <Trophy size={13} /> {totalPoints} pts
              </span>
              <span className="flex items-center gap-1 text-orange-300 font-black">
                <Flame size={13} /> Combo {streak}x
              </span>
              <span className="text-emerald-300 font-black">
                {totalCorrect}/{questions.length} acertos
              </span>
            </div>
            <PowerDeck
              energy={energy}
              usedPowers={usedPowers}
              activePowers={activePowersList}
              passiveState={passiveState}
              disabledAll={introActive || locked || powerInteractionLocked || Boolean(feedbackState) || isTimeExpired}
              hasReserve={hasReserve && !reserveUsed}
              remainingQuestions={Math.max(0, questions.length - qIdx)}
              availableOptionsCount={(q.options || []).filter((o: any) => !eliminatedIds.includes(o.id) && trapOptionId !== o.id).length}
              fenixEligible={fenixRestoreStreak >= 2}
              fenixRestoreStreak={fenixRestoreStreak}
              allowedPowerIds={duelAllowedPowers}
              powerCosts={powerCosts}
              powerEffects={powerEffects}
              passivePowerEffects={passivePowerEffects}
              variant="bar"
              onActivate={activatePower}
            />
          </div>

          {/* Question Card */}
          <AnimatePresence mode="wait">
            <motion.div
              key={q.id}
              initial={{ opacity: 0, y: 12, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.24 }}
              className="play-card rounded-3xl p-5 sm:p-8 space-y-5 relative overflow-hidden border border-white/15"
            >
              <QuestionAuraLayer
                freezeActive={freezePaused}
                shieldActive={shieldActive}
                burnBonusPct={burnBonusPct}
                turboRemaining={turboRemaining}
                secondChanceAvailable={secondChanceArmed}
                maxBetActive={maxBetActive}
                doubleChoiceActive={doubleChoiceActive}
                lightningReflexActive={lightningReflexActive}
                fenixActive={fenixActive}
                pirateHuntActive={activePassives.includes('tesouro_pirata') && passiveState.pirateTreasureStatus === 'active'}
                timeBombState={timeBombState}
              />

              {/* Watermark Index */}
              <div className="absolute top-3 right-6 text-7xl sm:text-8xl font-black text-white/[0.04] play-display select-none pointer-events-none">
                {String(qIdx + 1).padStart(2, '0')}
              </div>

              {/* Active Buff Chips + Question Header */}
              <div className="relative z-20 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-xs font-black text-violet-200">
                    Questão {qIdx + 1} de {questions.length}
                  </span>
                  <div className="flex items-center gap-2">
                    {secondChanceArmed && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-orange-500/20 border border-orange-400/45 text-[11px] font-black text-orange-200">
                        <Hourglass size={12} /> 2ª Chance Armada
                      </span>
                    )}
                    {shieldActive && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/45 text-[11px] font-black text-cyan-200">
                        <Shield size={12} /> Escudo Ativo
                      </span>
                    )}
                  </div>
                </div>

                <ActiveBuffChips
                  freezeActive={freezePaused}
                  shieldActive={shieldActive}
                  burnBonusPct={burnBonusPct}
                  turboRemaining={turboRemaining}
                  secondChanceAvailable={secondChanceArmed}
                  maxBetActive={maxBetActive}
                  doubleChoiceActive={doubleChoiceActive}
                  doubleChoicePickedCount={doubleChoicePicks.length}
                  lightningReflexActive={lightningReflexActive}
                  fenixActive={fenixActive}
                  fenixRestoreStreak={fenixRestoreStreak}
                  timeBombState={timeBombState}
                  powerEffects={powerEffects}
                />

                <QuestionStemWithImages
                  questionText={q.questionText}
                  questionImages={q.questionImages}
                  variant="room-player"
                  textClassName="text-xl sm:text-2xl font-extrabold text-white leading-snug pr-8"
                />
              </div>

              {/* Pedagogical Hint if activated */}
              {hintText && (
                <div className="relative z-20">
                  <HintCallout hintText={hintText} />
                </div>
              )}

              {/* Trap Detector Callout if activated */}
              {trapReason && (
                <div className="relative z-20">
                  <TrapCallout trapReason={trapReason} />
                </div>
              )}

              {/* Double Choice Active Status Banner */}
              {doubleChoiceActive && !isTimeExpired && !locked && !feedbackState && (
                <DoubleChoiceStatusBanner
                  pickedCount={doubleChoicePicks.length}
                  doubleChoicePct={powerEffects.duplaEscolhaPct}
                />
              )}

              {/* Tactile Answer Options Grid */}
              <TimedOutOptionsStage
                timedOut={Boolean(isTimeExpired && !feedbackState)}
                title="Tempo esgotado!"
                subtitle="A areia acabou! Não é mais possível selecionar as alternativas."
                badgeLabel="Tempo Esgotado • Alternativas Travadas"
                footer={
                  !locked ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearTimeoutSubmitDelay()
                        void handleAnswer('timeout_skip')
                      }}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 hover:brightness-110 text-white text-xs font-black cursor-pointer shadow-lg"
                    >
                      Ver Gabarito e Explicação →
                    </button>
                  ) : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {q.options.map((opt: any, idx: number) => {
                    const isEliminated = eliminatedIds.includes(opt.id)
                    const isSelected = selectedId === opt.id
                    const isCorrectOpt = revealedCorrectId === opt.id
                    const showResult = Boolean(revealedCorrectId)
                    const spanOdd = q.options.length % 2 === 1 && idx === q.options.length - 1 ? 'sm:col-span-2' : ''
                    const pickIdx = doubleChoiceActive ? doubleChoicePicks.indexOf(opt.id) : -1
                    const doublePickOrder: 1 | 2 | null = pickIdx === 0 ? 1 : pickIdx === 1 ? 2 : null
                    return (
                      <KineticOptionTile
                        key={opt.id}
                        opt={opt}
                        idx={idx}
                        shape={SHAPES[idx % 5]}
                        disabled={introActive || locked || powerInteractionLocked || isTimeExpired}
                        isEliminated={isEliminated}
                        isTrapDetected={trapOptionId === opt.id}
                        isSelected={isSelected || doublePickOrder === 2}
                        doublePickOrder={doublePickOrder}
                        isCorrect={isCorrectOpt}
                        showResult={showResult}
                        spanOdd={Boolean(spanOdd)}
                        onSelect={handleOptionSelect}
                      />
                    )
                  })}
                </div>
              </TimedOutOptionsStage>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      </ArenaKineticStage>
    </div>
  )
}

export default function TurnDuelGamePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="animate-spin text-violet-400" size={40} />
        </div>
      }
    >
      <TurnDuelGameInner />
    </Suspense>
  )
}

'use client'

import React, { Suspense, useState, useEffect, useRef, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, Check, Flame, Gamepad2, Gift, Loader2, LogOut, Sparkles, Trophy, Users, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GUARDIAN_MODE_CHANGE_EVENT, setGuardianPlayMode, usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import {
  PLAY_POWERS,
  PLAY_THEMES,
  type PlayAnswerData,
  type PlayDifficulty,
  type PlayPowerType,
  type PlayProfile,
  type PlayQuestionClient,
  type PlayTheme,
} from '@/lib/impacto-play/types'
import { MAX_ENERGY, MAX_POWERS_PER_MATCH, TIME_PER_QUESTION, computeRestorableFenixStreak } from '@/lib/impacto-play/scoring'
import {
  createDefaultPassivePowerEffects,
  createDefaultPowerEffects,
  normalizePassivePowerEffects,
  normalizePowerEffects,
  type PassivePowerEffectsConfig,
  type PlayPowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import { AnswerFeedbackOverlay, type FeedbackType } from '@/components/impacto-play/AnswerFeedbackOverlay'
import {
  ArenaAmbientBackdrop,
  DoubleChoiceStatusBanner,
  KineticOptionTile,
  QuestionIntroSplash,
  TimedOutOptionsStage,
} from '@/components/impacto-play/ArenaGameplayCinema'
import {
  QuestionStemWithImages,
} from '@/components/impacto-play/QuestionMediaContent'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { AnimatedNumber, DuelResultCinematic } from '@/components/impacto-play/DuelResultCinematic'
import { RewardCrateModal } from '@/components/impacto-play/RewardCrateModal'
import { CRATE_TIER_META, isSoloCrateVictory, type CrateTier } from '@/lib/impacto-play/rewardCrate'
import {
  RewardAchievementCinematic,
  type CelebratedAchievement,
  type RewardCelebrationPayload,
} from '@/components/impacto-play/RewardAchievementCinematic'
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
import { PowerDeck } from '@/components/impacto-play/PowerDeck'
import { PowerConfigSelector } from '@/components/impacto-play/PowerConfigSelector'
import { PlayThemeSelect } from '@/components/impacto-play/PlayThemeSelect'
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
import { ALL_PLAY_POWER_IDS } from '@/lib/impacto-play/powerConfig'
import {
  createInitialTimeBombState,
  type TimeBombState,
} from '@/lib/impacto-play/timeBomb'
import { notifyPlayHudRefresh, triggerLevelUpCinematic } from '@/lib/impacto-play/hudEvents'
import { playSfx } from '@/lib/impacto-play/soundEffects'

type Phase = 'setup' | 'loading' | 'game' | 'result'

const SHAPE_ICONS = ['▲', '◆', '●', '■', '★']
const DIFFS: { id: PlayDifficulty; label: string; desc: string; color: string }[] = [
  { id: 'easy', label: 'Iniciante', desc: 'Aquecimento leve', color: '#4ade80' },
  { id: 'medium', label: 'Médio', desc: 'Equilíbrio ideal', color: '#fbbf24' },
  { id: 'hard', label: 'Mestre', desc: 'Alto desafio', color: '#f87171' },
]

function SoloPlayPageInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { alunoId: ctxAlunoId, mirrorResponsavelId, withPlayContext } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''
  const [isGuardianReadOnly, setIsGuardianReadOnly] = useState(false)
  const [isStaffActor, setIsStaffActor] = useState(false)
  const backUrl = withPlayContext(isGuardianReadOnly ? '/impacto-play' : '/impacto-play/quiz', alunoId)

  const [phase, setPhase] = useState<Phase>('setup')
  const [theme, setTheme] = useState<PlayTheme | ''>('')
  const [themeInvalid, setThemeInvalid] = useState(false)
  const themeTriggerRef = useRef<HTMLButtonElement | null>(null)
  const [difficulty, setDifficulty] = useState<PlayDifficulty>('medium')
  const [questionCount, setQuestionCount] = useState<5 | 8 | 10>(8)
  const [powersEnabled, setPowersEnabled] = useState(true)
  const [allowedPowers, setAllowedPowers] = useState<PlayPowerType[]>(() => [...ALL_PLAY_POWER_IDS])
  const [matchAllowedPowers, setMatchAllowedPowers] = useState<PlayPowerType[]>(ALL_PLAY_POWER_IDS)
  const [availablePowerPool, setAvailablePowerPool] = useState<PlayPowerType[]>(ALL_PLAY_POWER_IDS)
  const [maxPowersPerMatch, setMaxPowersPerMatch] = useState<number>(MAX_POWERS_PER_MATCH)
  const [studentPowersAllowed, setStudentPowersAllowed] = useState(true)
  const [soloDisabledByAdmin, setSoloDisabledByAdmin] = useState(false)
  const [isMirrorSession, setIsMirrorSession] = useState(false)
  const [activatingPlayMode, setActivatingPlayMode] = useState(false)
  const [soloRateBadge, setSoloRateBadge] = useState<{ xpNetPct: number; coinsNetPct: number; eventName?: string } | null>(null)
  const [profile, setProfile] = useState<PlayProfile | null>(null)

  const [duelId, setDuelId] = useState('')
  const [questions, setQuestions] = useState<PlayQuestionClient[]>([])
  const [qIdx, setQIdx] = useState(0)
  const [questionDuration, setQuestionDuration] = useState(TIME_PER_QUESTION)
  const [timeLeft, setTimeLeft] = useState(TIME_PER_QUESTION)
  const timeLeftRef = useRef(timeLeft)
  timeLeftRef.current = timeLeft
  const [maxTimerDisplay, setMaxTimerDisplay] = useState(TIME_PER_QUESTION)
  const [answered, setAnswered] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [pendingOptionId, setPendingOptionId] = useState<string | null>(null)
  const [powerBusy, setPowerBusy] = useState(false)

  // Powers & streak
  const [energy, setEnergy] = useState(0)
  const [streak, setStreak] = useState(0)
  const [maxStreak, setMaxStreak] = useState(0)
  const [totalPoints, setTotalPoints] = useState(0)
  const [totalCorrect, setTotalCorrect] = useState(0)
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
  const [answerHistory, setAnswerHistory] = useState<PlayAnswerData[]>([])
  const [eliminatedIds, setEliminatedIds] = useState<string[]>([])
  const [trapOptionId, setTrapOptionId] = useState<string | null>(null)
  const [trapReason, setTrapReason] = useState<string | null>(null)
  const [hintText, setHintText] = useState<string | null>(null)
  const [hasReserve, setHasReserve] = useState(false)
  const [powerAnimationDurationMs, setPowerAnimationDurationMs] = useState<number>(3000)
  const [passiveAnimationDurationMs, setPassiveAnimationDurationMs] = useState<number>(2500)
  const [powerCosts, setPowerCosts] = useState<Partial<Record<PlayPowerType, number>>>({})
  const [powerEffects, setPowerEffects] = useState<PlayPowerEffectsConfig>(() =>
    createDefaultPowerEffects()
  )
  const [passivePowerEffects, setPassivePowerEffects] = useState<PassivePowerEffectsConfig>(() =>
    createDefaultPassivePowerEffects()
  )
  const [showPirateCrateModal, setShowPirateCrateModal] = useState(false)
  const [pirateCrateClaimed, setPirateCrateClaimed] = useState(false)
  const [timeBombState, setTimeBombState] = useState<TimeBombState>(() =>
    createInitialTimeBombState()
  )
  const [timeBombDetonateBurstKey, setTimeBombDetonateBurstKey] = useState(0)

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

  const {
    activePassiveBurst,
    passiveBurstDurationMs,
    isPassiveAnimating,
    handlePassiveExitComplete,
    triggerPassiveVfx,
    resetPassiveVfx,
  } = usePassivePowerVfx(passiveAnimationDurationMs)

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

  const powerAnimationPaused = Boolean(burstPower || activePassiveBurst)
  const powerInteractionLocked = powerBusy || powerAnimationPaused || isBurstAnimating || isPassiveAnimating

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
  } | null>(null)

  const [finalSummary, setFinalSummary] = useState<{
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
  const [showSoloCinematic, setShowSoloCinematic] = useState(false)
  const [showCrateModal, setShowCrateModal] = useState(false)
  const crateAutoOpenedRef = useRef(false)
  const handleCloseCrate = useCallback(() => setShowCrateModal(false), [])
  const handleClosePirateCrate = useCallback(() => setShowPirateCrateModal(false), [])
  const handlePirateCrateClaimed = useCallback(() => setPirateCrateClaimed(true), [])
  const [achievementCelebration, setAchievementCelebration] = useState<RewardCelebrationPayload | null>(null)
  const achievementsShownRef = useRef(false)

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const freezeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const soloTimeoutSubmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const soloTimeoutSentKeyRef = useRef<string>('')
  const [completedIntroKey, setCompletedIntroKey] = useState<string | null>(null)

  const currentSoloQuestion = questions[qIdx]
  const currentIntroKey =
    phase === 'game' && currentSoloQuestion?.id ? `${duelId}-${currentSoloQuestion.id}-${qIdx}` : ''
  const introActive = Boolean(currentIntroKey && completedIntroKey !== currentIntroKey)
  const isTimeExpired =
    phase === 'game' &&
    !introActive &&
    !answered &&
    !freezeActive &&
    zeroAbsolutoSecondsLeft <= 0 &&
    !powerAnimationPaused &&
    !powerBusy &&
    !showPirateCrateModal &&
    timeLeft <= 0
  const handleIntroComplete = useCallback(() => {
    if (currentIntroKey) setCompletedIntroKey(currentIntroKey)
  }, [currentIntroKey])

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const clearFreezeTimer = useCallback(() => {
    if (freezeTimeoutRef.current) {
      clearTimeout(freezeTimeoutRef.current)
      freezeTimeoutRef.current = null
    }
  }, [])

  const clearTimeoutSubmitDelay = useCallback(() => {
    if (soloTimeoutSubmitTimerRef.current) {
      clearTimeout(soloTimeoutSubmitTimerRef.current)
      soloTimeoutSubmitTimerRef.current = null
    }
  }, [])

  // Oculta a sidebar/bottom-bar durante a partida solo ativa (loading, game e result)
  useEffect(() => {
    if (typeof window === 'undefined') return
    window.dispatchEvent(
      new CustomEvent('impacto-play:immersive', { detail: { active: phase !== 'setup' } })
    )
  }, [phase])

  useEffect(() => {
    return () => {
      if (typeof window === 'undefined') return
      window.dispatchEvent(new CustomEvent('impacto-play:immersive', { detail: { active: false } }))
    }
  }, [])

  const loadMe = useCallback(async () => {
    const meUrl = withPlayContext('/api/impacto-play/me', alunoId)
    try {
      const r = await apiFetch(meUrl, { cache: 'no-store' })
      if (!r.ok) return
      const json = await r.json()
      if (!json) return
      if (json.profile) setProfile(json.profile)
      setIsGuardianReadOnly(Boolean(json.actor?.isGuardianReadOnly))
      setIsMirrorSession(Boolean(json.actor?.isMirrorSession))
      setIsStaffActor(Boolean(json.actor?.isStaff))
      const cfgSum = json.playConfigSummary
      if (cfgSum) {
        const isStaffUser = Boolean(json.actor?.isStaff)
        if (!isStaffUser && cfgSum.rules?.soloEnabled === false) {
          setSoloDisabledByAdmin(true)
        }
        const qDef = cfgSum.rules?.defaultQuestionCount
        if (qDef === 5 || qDef === 8 || qDef === 10) setQuestionCount(qDef)
        const tDef = Number(cfgSum.rules?.defaultTimePerQuestion)
        if (tDef === 15 || tDef === 20 || tDef === 30 || tDef === 45 || tDef === 60) {
          setQuestionDuration(tDef)
          setTimeLeft(tDef)
          setMaxTimerDisplay(tDef)
        }
        const animMs = Number(cfgSum.rules?.powerAnimationDurationMs)
        if (Number.isFinite(animMs) && animMs > 0) {
          setPowerAnimationDurationMs(animMs)
        }
        const passiveAnimMs = Number(cfgSum.rules?.passiveAnimationDurationMs)
        if (Number.isFinite(passiveAnimMs) && passiveAnimMs > 0) {
          setPassiveAnimationDurationMs(passiveAnimMs)
        }
        if (cfgSum.rules?.powerCosts && typeof cfgSum.rules.powerCosts === 'object') {
          setPowerCosts(cfgSum.rules.powerCosts)
        }
        if (cfgSum.rules?.powerEffects && typeof cfgSum.rules.powerEffects === 'object') {
          setPowerEffects(normalizePowerEffects(cfgSum.rules.powerEffects))
        }
        if (cfgSum.rules?.passivePowerEffects && typeof cfgSum.rules.passivePowerEffects === 'object') {
          setPassivePowerEffects(normalizePassivePowerEffects(cfgSum.rules.passivePowerEffects))
        }
        const maxPowersCfg = Number(cfgSum.rules?.maxPowersPerMatch)
        if (Number.isFinite(maxPowersCfg) && maxPowersCfg >= 1) {
          setMaxPowersPerMatch(Math.round(maxPowersCfg))
        }
        if (!isStaffUser && cfgSum.rules?.allowStudentPowers === false) {
          setStudentPowersAllowed(false)
          setPowersEnabled(false)
          setAllowedPowers([])
          setAvailablePowerPool([])
        } else if (!isStaffUser && Array.isArray(cfgSum.rules?.allowedPowers)) {
          const pool = cfgSum.rules.allowedPowers as PlayPowerType[]
          setAvailablePowerPool(pool)
          if (pool.length === 0) {
            setStudentPowersAllowed(false)
            setPowersEnabled(false)
            setAllowedPowers([])
          } else {
            setAllowedPowers(prev => prev.filter(p => pool.includes(p)))
          }
        }
        const soloMult = cfgSum.multipliers?.solo
        if (soloMult && (soloMult.xpNetPct !== 0 || soloMult.coinsNetPct !== 0 || cfgSum.event?.active)) {
          setSoloRateBadge({
            xpNetPct: soloMult.xpNetPct,
            coinsNetPct: soloMult.coinsNetPct,
            eventName: cfgSum.event?.active ? cfgSum.event.name : undefined,
          })
        }
      }
    } catch {}
  }, [alunoId, withPlayContext])

  useEffect(() => {
    void loadMe()
    const onModeChange = (ev: Event) => {
      const detail = (ev as CustomEvent<{ enabled?: boolean }>).detail
      if (detail && detail.enabled === false) {
        clearTimer()
        clearFreezeTimer()
        clearTimeoutSubmitDelay()
        setPhase('setup')
        setIsGuardianReadOnly(true)
      }
      void loadMe()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onModeChange)
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onModeChange)
      }
      clearTimer()
      clearFreezeTimer()
      clearTimeoutSubmitDelay()
    }
  }, [loadMe, clearTimer, clearFreezeTimer, clearTimeoutSubmitDelay])

  const handleStart = async () => {
    if (isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível iniciar partidas pela conta do aluno.')
      return
    }
    if (!theme) {
      setThemeInvalid(true)
      toast.error('Escolha um tema para começar o Desafio Solo.')
      themeTriggerRef.current?.focus()
      return
    }
    playSfx.click()
    setPhase('loading')
    try {
      const res = await apiFetch('/api/impacto-play/solo/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme, difficulty, questionCount, powersEnabled, allowedPowers }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao iniciar treino solo')

      clearFreezeTimer()
      clearTimeoutSubmitDelay()
      resetPowerVfx()
      resetPassiveVfx()
      setDuelId(json.duelId)
      setQuestions(json.questions || [])
      setHasReserve(Boolean(json.hasReserve))
      setActivePassives(Array.isArray(json.activePassives) ? json.activePassives : [])
      setPassiveState(json.passiveState || createInitialPassiveMatchState())
      setShowPirateCrateModal(false)
      setPirateCrateClaimed(false)
      setTimeBombState(
        json.timeBombState ||
          createInitialTimeBombState(
            json.powerEffects && typeof json.powerEffects === 'object'
              ? json.powerEffects
              : powerEffects
          )
      )
      setTimeBombDetonateBurstKey(0)
      setZeroAbsolutoSecondsLeft(0)
      zeroAbsolutoTriggeredKeyRef.current = ''
      horusTriggeredKeyRef.current = ''
      startMatchPassiveVfxRef.current = false
      dragaoVfxShownRef.current = false
      setMatchAllowedPowers(
        json.powersEnabled === false
          ? []
          : Array.isArray(json.allowedPowers)
            ? json.allowedPowers
            : ALL_PLAY_POWER_IDS
      )
      if (json.powerCosts && typeof json.powerCosts === 'object') {
        setPowerCosts(json.powerCosts)
      }
      if (json.powerEffects && typeof json.powerEffects === 'object') {
        setPowerEffects(normalizePowerEffects(json.powerEffects))
      }
      if (json.passivePowerEffects && typeof json.passivePowerEffects === 'object') {
        setPassivePowerEffects(normalizePassivePowerEffects(json.passivePowerEffects))
      }
      const matchMaxPowers = Number(json.maxPowersPerMatch)
      if (Number.isFinite(matchMaxPowers) && matchMaxPowers >= 1) {
        setMaxPowersPerMatch(Math.round(matchMaxPowers))
      }
      const passiveAnimMs = Number(json.passiveAnimationDurationMs)
      if (Number.isFinite(passiveAnimMs) && passiveAnimMs > 0) {
        setPassiveAnimationDurationMs(passiveAnimMs)
      }
      setQIdx(0)
      setEnergy(0)
      setStreak(0)
      setMaxStreak(0)
      setTotalPoints(0)
      setTotalCorrect(0)
      setUsedPowers([])
      setShieldActive(false)
      setFreezeActive(false)
      setTurboRemaining(0)
      setSecondChanceAvailable(false)
      setBurnBonusPct(0)
      setMaxBetActive(false)
      setDoubleChoiceActive(false)
      setDoubleChoicePicks([])
      setLightningReflexActive(false)
      setFenixActive(false)
      setAnswerHistory([])
      setEliminatedIds([])
      setTrapOptionId(null)
      setTrapReason(null)
      setHintText(null)
      setAnswered(false)
      setPendingOptionId(null)
      const tPerQ = Math.max(10, Math.min(60, Number(json.timePerQuestion || questionDuration || TIME_PER_QUESTION)))
      setQuestionDuration(tPerQ)
      setTimeLeft(tPerQ)
      setMaxTimerDisplay(tPerQ)
      setFinalSummary(null)
      setShowSoloCinematic(false)
      setShowCrateModal(false)
      setAchievementCelebration(null)
      crateAutoOpenedRef.current = false
      achievementsShownRef.current = false
      setCompletedIntroKey(null)
      soloTimeoutSentKeyRef.current = ''
      setPhase('game')
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível iniciar a partida.')
      setPhase('setup')
    }
  }

  const submitAnswer = useCallback(
    async (selectedOptionId: string, overrideOptionIds?: string[]) => {
      const isTimeoutSkip = selectedOptionId === 'timeout_skip'
      if (introActive || answered || submitting) return
      if (!isTimeoutSkip && (powerInteractionLocked || isTimeExpired)) return
      const q = questions[qIdx]
      if (!q) return

      clearTimer()
      clearFreezeTimer()
      setSubmitting(true)
      if (selectedOptionId !== 'timeout_skip') {
        setPendingOptionId(selectedOptionId)
        playSfx.lockIn()
      }
      const timeUsed = isTimeoutSkip
        ? questionDuration
        : Math.max(1, Math.min(questionDuration, maxTimerDisplay - timeLeftRef.current))
      const effectiveDoubleChoice = !isTimeoutSkip && doubleChoiceActive
      const effectiveOptionIds = effectiveDoubleChoice
        ? (overrideOptionIds && overrideOptionIds.length > 0 ? overrideOptionIds : doubleChoicePicks)
        : undefined

      try {
        const res = await apiFetch(withPlayContext('/api/impacto-play/solo/answer', alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            duelId,
            action: 'answer',
            questionId: q.id,
            questionNumber: qIdx + 1,
            selectedOptionId,
            selectedOptionIds: effectiveOptionIds,
            timeUsed,
            streakBefore: streak,
            energyBefore: energy,
            shieldActive,
            secondChanceArmed: secondChanceAvailable,
            turboActive: turboRemaining > 0,
            burnBonusPct,
            maxBetActive,
            doubleChoiceActive: effectiveDoubleChoice,
            lightningReflexActive,
            fenixActive,
            excludeOptionIds: eliminatedIds,
            powerUsed: activePower,
          }),
        })
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao validar resposta')

        if (json.passiveState) setPassiveState(json.passiveState)
        if (Array.isArray(json.passiveEvents)) {
          for (const ev of json.passiveEvents as PassiveTriggeredEvent[]) {
            triggerPassiveVfx(ev.passiveId, { headline: ev.headline, detail: ev.detail })
          }
        }

        if (json.retryWithSecondChance) {
          setPendingOptionId(null)
          if (json.retrySource === 'segunda_chance') {
            setSecondChanceAvailable(false)
          }
          setEliminatedIds(prev => (prev.includes(selectedOptionId) ? prev : [...prev, selectedOptionId]))
          setTimeLeft(t => Math.max(t, 6))
          if (json.retrySource === 'milagre') {
            showBanner('🦄 MILAGRE! 2ª tentativa automática liberada!')
          } else if (json.retrySource === 'fenix_passiva') {
            showBanner('🐦‍🔥 FÊNIX! Você renasceu das cinzas — tente outra alternativa!')
          } else {
            playSfx.power()
            triggerPowerVfx('segunda_chance', '⏳ REBOBINAR! 2ª Chance salvou sua jogada — escolha outra!')
          }
          setSubmitting(false)
          return
        }

        setAnswered(true)
        setFreezeActive(false)
        setShieldActive(false)
        setSecondChanceAvailable(false)
        setBurnBonusPct(0)
        setMaxBetActive(false)
        setDoubleChoiceActive(false)
        setDoubleChoicePicks([])
        setLightningReflexActive(false)
        setFenixActive(false)
        setActivePower(undefined)
        setStreak(json.newStreak)
        setMaxStreak(m => Math.max(m, json.newStreak))
        setTotalPoints(json.totalDetailed || 0)
        setTotalCorrect(json.totalCorrect || 0)
        setAnswerHistory(prev => [
          ...prev,
          {
            questionId: q.id,
            selectedOptionId,
            isCorrect: Boolean(json.isCorrect),
            timeUsed,
            timeMax: questionDuration,
            pointsEarned: json.pointsEarned || 0,
            speedBonus: json.speedBonus || 0,
            streakBonus: json.streakBonus || 0,
            comboMultiplier: json.comboMultiplier || 1,
            streakAtAnswer: streak,
            shieldActivated: Boolean(json.shieldAbsorbed),
          },
        ])

        const nextEnergyVal =
          typeof json.energy === 'number'
            ? json.energy
            : json.maxBetLost
              ? 0
              : json.isCorrect || json.shieldAbsorbed
                ? Math.min(MAX_ENERGY, energy + (turboRemaining > 0 ? 2 : json.newStreak >= 2 ? 2 : 1))
                : energy
        setEnergy(nextEnergyVal)
        if (nextEnergyVal >= MAX_ENERGY && activePassives.includes('dragao_ancestral') && !dragaoVfxShownRef.current) {
          dragaoVfxShownRef.current = true
          triggerPassiveVfx('dragao_ancestral')
        }
        if (json.maxBetLost) {
          playSfx.maxBetLost()
        } else if (json.isCorrect || json.shieldAbsorbed) {
          if (turboRemaining > 0) setTurboRemaining(t => t - 1)
        }

        if (json.isCorrect) {
          playSfx.correct(json.newStreak)
        } else if (json.shieldAbsorbed) {
          playSfx.power()
        } else if (!isTimeoutSkip && !json.maxBetLost) {
          playSfx.wrong()
        }

        if (json.rewardSummary) {
          setFinalSummary(json.rewardSummary)
          notifyPlayHudRefresh()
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

        setFeedback({
          type: selectedOptionId === 'timeout_skip' ? 'timeout' : json.isCorrect ? 'correct' : 'wrong',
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
        })
      } catch (err: any) {
        setPendingOptionId(null)
        toast.error(err?.message || 'Erro ao enviar resposta.')
      } finally {
        setSubmitting(false)
      }
    },
    [
      introActive,
      answered,
      submitting,
      isTimeExpired,
      questions,
      qIdx,
      alunoId,
      withPlayContext,
      duelId,
      streak,
      energy,
      eliminatedIds,
      activePassives,
      shieldActive,
      secondChanceAvailable,
      burnBonusPct,
      maxBetActive,
      doubleChoiceActive,
      doubleChoicePicks,
      lightningReflexActive,
      fenixActive,
      activePower,
      turboRemaining,
      clearTimer,
      clearFreezeTimer,
      maxTimerDisplay,
      powerInteractionLocked,
      questionDuration,
      triggerPowerVfx,
      triggerPassiveVfx,
      showBanner,
    ]
  )

  const handleOptionSelect = useCallback(
    (optionId: string) => {
      if (introActive || answered || submitting || Boolean(pendingOptionId) || powerInteractionLocked || isTimeExpired) return
      if (!doubleChoiceActive) {
        void submitAnswer(optionId)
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
      void submitAnswer(pair[0], pair)
    },
    [answered, doubleChoiceActive, doubleChoicePicks, introActive, isTimeExpired, pendingOptionId, powerInteractionLocked, submitAnswer, submitting]
  )

  // Zero Absoluto: congela os 5s iniciais de cada questão após a intro
  useEffect(() => {
    if (phase !== 'game' || introActive || !currentSoloQuestion?.id) return
    if (!activePassives.includes('zero_absoluto')) {
      setZeroAbsolutoSecondsLeft(0)
      return
    }
    const key = `${duelId}:${qIdx}:${currentSoloQuestion.id}`
    if (zeroAbsolutoTriggeredKeyRef.current !== key) {
      zeroAbsolutoTriggeredKeyRef.current = key
      setZeroAbsolutoSecondsLeft(passivePowerEffects.zeroAbsolutoSeconds)
    }
  }, [phase, introActive, currentSoloQuestion?.id, duelId, qIdx, activePassives, passivePowerEffects.zeroAbsolutoSeconds])

  useEffect(() => {
    if (phase !== 'game' || introActive || answered || powerAnimationPaused || zeroAbsolutoSecondsLeft <= 0) return
    const t = setTimeout(() => {
      setZeroAbsolutoSecondsLeft(prev => Math.max(0, prev - 1))
    }, 1000)
    return () => clearTimeout(t)
  }, [phase, introActive, answered, powerAnimationPaused, zeroAbsolutoSecondsLeft])

  // Intro start-of-match cinematics for continuous passives (Q1) + Hórus every 3rd question
  useEffect(() => {
    if (phase !== 'game' || introActive || !currentSoloQuestion?.id) return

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
    const hKey = `${duelId}:${qIdx}:${currentSoloQuestion.id}`
    if (shouldTriggerHorusOnQuestion(qNum, activePassives) && horusTriggeredKeyRef.current !== hKey) {
      horusTriggeredKeyRef.current = hKey
      void apiFetch(withPlayContext('/api/impacto-play/solo/answer', alunoId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          duelId,
          action: 'passive_horus',
          questionId: currentSoloQuestion.id,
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
    phase,
    introActive,
    currentSoloQuestion?.id,
    qIdx,
    duelId,
    activePassives,
    alunoId,
    withPlayContext,
    eliminatedIds,
    triggerPassiveVfx,
  ])

  const hasTimeRemaining = timeLeft > 0
  useEffect(() => {
    if (
      phase !== 'game' ||
      introActive ||
      answered ||
      freezeActive ||
      zeroAbsolutoSecondsLeft > 0 ||
      powerAnimationPaused ||
      powerBusy ||
      submitting ||
      showPirateCrateModal ||
      !hasTimeRemaining
    ) {
      return
    }
    clearTimer()
    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearTimer()
          return 0
        }
        if (prev <= 11) playSfx.tick(prev <= 6)
        return prev - 1
      })
    }, 1000)
    return clearTimer
  }, [
    phase,
    introActive,
    qIdx,
    answered,
    freezeActive,
    zeroAbsolutoSecondsLeft,
    powerAnimationPaused,
    powerBusy,
    submitting,
    showPirateCrateModal,
    hasTimeRemaining,
    clearTimer,
  ])

  useEffect(() => {
    const activeQ = questions[qIdx]
    const timeoutKey = activeQ ? `${duelId}:${qIdx}:${activeQ.id}` : ''
    if (!isTimeExpired || submitting || powerInteractionLocked || !timeoutKey || soloTimeoutSentKeyRef.current === timeoutKey) {
      return
    }
    soloTimeoutSentKeyRef.current = timeoutKey
    playSfx.wrong()
    clearTimeoutSubmitDelay()
    soloTimeoutSubmitTimerRef.current = setTimeout(() => {
      soloTimeoutSubmitTimerRef.current = null
      void submitAnswer('timeout_skip')
    }, 1250)
  }, [isTimeExpired, submitting, powerInteractionLocked, questions, qIdx, duelId, submitAnswer, clearTimeoutSubmitDelay])

  const handlePower = async (powerId: PlayPowerType) => {
    const info = PLAY_POWERS[powerId]
    const pricing = getEffectiveActivePowerCost({
      powerId,
      state: passiveState,
      powerCosts,
      passiveEffects: passivePowerEffects,
    })
    const isFreeGrant = pricing.source === 'free_grant'
    if (
      !info ||
      !matchAllowedPowers.includes(powerId) ||
      introActive ||
      answered ||
      submitting ||
      Boolean(pendingOptionId) ||
      isTimeExpired ||
      powerInteractionLocked ||
      (!isFreeGrant && (usedPowers.includes(powerId) || usedPowers.length >= maxPowersPerMatch))
    ) {
      return
    }
    if (energy < pricing.cost) {
      showBanner(`⚡ Energia insuficiente (${pricing.cost}⚡ necessários)`)
      return
    }
    const q = questions[qIdx]
    if (!q) return

    const restorableStreak = computeRestorableFenixStreak(answerHistory, streak)
    if (powerId === 'fenix' && restorableStreak < 2) {
      showBanner('🐦‍🔥 Fênix disponível apenas após perder um combo ≥ 2')
      return
    }
    if (powerId === 'aposta_maxima' && (shieldActive || secondChanceAvailable || doubleChoiceActive)) {
      showBanner('🎯 Aposta Máxima não pode ser combinada com Escudo, 2ª Chance ou Dupla Escolha!')
      return
    }
    if ((powerId === 'shield' || powerId === 'segunda_chance' || powerId === 'dupla_escolha') && maxBetActive) {
      showBanner('🎯 Aposta Máxima ativa: defesas bloqueadas nesta questão!')
      return
    }
    if (powerId === 'dupla_escolha' && secondChanceAvailable) {
      showBanner('🎯 Dupla Escolha não pode ser combinada com 2ª Chance na mesma questão!')
      return
    }
    if (powerId === 'segunda_chance' && doubleChoiceActive) {
      showBanner('⏳ 2ª Chance não pode ser combinada com Dupla Escolha na mesma questão!')
      return
    }
    const availableOptsForDouble = (q.options || []).filter(
      (o: any) => !eliminatedIds.includes(o.id) && trapOptionId !== o.id
    ).length
    if (powerId === 'dupla_escolha' && availableOptsForDouble < 2) {
      showBanner('🎯 São necessárias pelo menos 2 alternativas livres para Dupla Escolha!')
      return
    }

    setPowerBusy(true)
    try {
      let json: any = null
      if (powerId === 'dica') {
        const res = await apiFetch(withPlayContext('/api/impacto-play/solo/answer', alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ duelId, action: 'power_hint', questionId: q.id }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao obter dica.')
        setHintText(json.hint || 'Observe os termos principais do enunciado.')
      } else if (powerId === 'detector_pegadinha') {
        const res = await apiFetch(withPlayContext('/api/impacto-play/solo/answer', alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            duelId,
            action: 'power_trap',
            questionId: q.id,
            excludeOptionIds: eliminatedIds,
          }),
        })
        json = await res.json()
        if (!res.ok || !json.trapOptionId) throw new Error(json.error || 'Erro ao analisar pegadinha.')
        setTrapOptionId(json.trapOptionId)
        setTrapReason(json.trapReason || 'Cuidado: essa alternativa é uma pegadinha comum.')
      } else if (powerId === 'eliminate') {
        const res = await apiFetch(withPlayContext('/api/impacto-play/solo/answer', alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            duelId,
            action: 'power_eliminate',
            questionId: q.id,
            excludeOptionIds: Array.from(new Set([...eliminatedIds, ...(trapOptionId ? [trapOptionId] : [])])),
          }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao eliminar opções.')
        const nextRemoved = Array.isArray(json.eliminatedOptionIds) ? json.eliminatedOptionIds : []
        setEliminatedIds(prev => Array.from(new Set([...prev, ...nextRemoved])))
      } else if (powerId === 'swap') {
        if (!hasReserve) {
          showBanner('Sem questão reserva disponível nesta partida.')
          return
        }
        const res = await apiFetch(withPlayContext('/api/impacto-play/solo/answer', alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ duelId, action: 'power_swap', questionId: q.id }),
        })
        json = await res.json()
        if (!res.ok || !json.replacementQuestion) {
          throw new Error(json.error || 'Erro ao trocar questão.')
        }
        setQuestions(prev => prev.map((item, idx) => (idx === qIdx ? json.replacementQuestion : item)))
        setHasReserve(false)
        setEliminatedIds([])
        setTrapOptionId(null)
        setTrapReason(null)
        setHintText(null)
        setDoubleChoicePicks([])
        setTimeLeft(questionDuration)
        setMaxTimerDisplay(questionDuration)
      } else {
        const res = await apiFetch(withPlayContext('/api/impacto-play/solo/answer', alunoId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ duelId, action: 'power_activate', powerId, questionId: q.id }),
        })
        json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao ativar poder.')

        if (powerId === 'shield') {
          setShieldActive(true)
        } else if (powerId === 'freeze') {
          clearFreezeTimer()
          setFreezeActive(true)
          const freezeSecs = powerEffects.freezeSeconds
          setTimeLeft(t => {
            const next = t + freezeSecs
            setMaxTimerDisplay(m => Math.max(m, next))
            return next
          })
          freezeTimeoutRef.current = setTimeout(() => {
            setFreezeActive(false)
          }, freezeSecs * 1000)
        } else if (powerId === 'turbo') {
          setTurboRemaining(powerEffects.turboHits)
        } else if (powerId === 'segunda_chance') {
          setSecondChanceAvailable(true)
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
        setUsedPowers(prev => [...prev, powerId])
      }
      setActivePower(powerId)
      triggerPowerVfx(powerId)
    } catch (err: any) {
      toast.error(err?.message || 'Não foi possível ativar o poder.')
    } finally {
      setPowerBusy(false)
    }
  }

  const handleNextQuestion = () => {
    clearFreezeTimer()
    clearTimeoutSubmitDelay()
    setFreezeActive(false)
    setFeedback(null)
    if (qIdx + 1 >= questions.length) {
      playSfx.victory()
      setShowSoloCinematic(true)
      setPhase('result')
      return
    }
    setQIdx(i => i + 1)
    setAnswered(false)
    setPendingOptionId(null)
    setEliminatedIds([])
    setTrapOptionId(null)
    setTrapReason(null)
    setHintText(null)
    setSecondChanceAvailable(false)
    setBurnBonusPct(0)
    setMaxBetActive(false)
    setDoubleChoiceActive(false)
    setDoubleChoicePicks([])
    setLightningReflexActive(false)
    setFenixActive(false)
    setTimeLeft(questionDuration)
    setMaxTimerDisplay(questionDuration)
  }

  // ── SETUP PHASE ─────────────────────────────────────────────────────────────
  if (phase === 'setup') {
    if (isGuardianReadOnly) {
      const studentFirstName = String(profile?.display_name || 'o aluno').split(' ')[0]
      return (
        <div className="max-w-lg mx-auto p-6 my-14">
          <div className="play-card rounded-3xl p-8 text-center space-y-5 border border-violet-400/30">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-500 text-white flex items-center justify-center mx-auto shadow-lg shadow-violet-600/35">
              <Users size={26} aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-black text-white play-display">Modo Família (Somente Leitura)</h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Ative a visão de aluno para jogar o Desafio Solo junto com {studentFirstName}.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={activatingPlayMode}
                onClick={async () => {
                  setActivatingPlayMode(true)
                  playSfx.click()
                  try {
                    await setGuardianPlayMode({
                      enabled: true,
                      alunoId: alunoId || profile?.player_id,
                      espelharResponsavelId: mirrorResponsavelId || undefined,
                    })
                    playSfx.power()
                    toast.success(`Visão de aluno ativada para jogar com ${studentFirstName}!`)
                    await loadMe()
                  } catch (err: any) {
                    toast.error(err?.message || 'Não foi possível ativar o modo de jogo.')
                  } finally {
                    setActivatingPlayMode(false)
                  }
                }}
                className="play-power-sheen w-full sm:w-auto min-h-[46px] px-6 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-500 hover:brightness-110 text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer disabled:opacity-65"
              >
                {activatingPlayMode ? <Loader2 size={17} className="animate-spin" /> : <Gamepad2 size={18} />}
                <span>Jogar com o aluno</span>
              </button>
              <button
                type="button"
                onClick={() => router.push(backUrl)}
                className="w-full sm:w-auto min-h-[46px] px-5 py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-sm font-bold cursor-pointer"
              >
                ← Voltar
              </button>
            </div>
          </div>
        </div>
      )
    }

    if (soloDisabledByAdmin) {
      return (
        <div className="max-w-lg mx-auto p-6 my-14">
          <div className="play-card rounded-3xl p-8 text-center space-y-4">
            <h1 className="text-2xl font-black text-white play-display">Treino Solo Pausado</h1>
            <p className="text-sm text-slate-300">
              A coordenação escolar pausou temporariamente o Treino Solo para os estudantes.
            </p>
            <button
              type="button"
              onClick={() => router.push(backUrl)}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-sm font-black cursor-pointer"
            >
              ← Voltar ao Impacto - Quiz
            </button>
          </div>
        </div>
      )
    }

    return (
      <div className="max-w-2xl mx-auto py-2 sm:p-4 flex flex-col justify-center min-h-[calc(100dvh-9rem)]">
        <div className="play-card rounded-3xl p-5 sm:p-7 space-y-5 border border-white/12">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-black uppercase tracking-widest text-cyan-300">
                Treino Adaptativo IA
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white play-display mt-1 text-balance">
                ⚡ Desafio Solo
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 text-pretty leading-relaxed">
                O sistema adapta a dificuldade ao seu desempenho e nunca repete questões vistas recentemente.
              </p>
            </div>
            {soloRateBadge && (
              <div className="self-start shrink-0 px-3 py-1.5 rounded-xl bg-amber-500/12 border border-amber-400/35 text-[11px] font-black text-amber-200 space-y-0.5 tabular-nums">
                {soloRateBadge.eventName && <div>✨ {soloRateBadge.eventName}</div>}
                <div>
                  {soloRateBadge.xpNetPct >= 0 ? `+${soloRateBadge.xpNetPct}%` : `${soloRateBadge.xpNetPct}%`} XP •{' '}
                  {soloRateBadge.coinsNetPct >= 0 ? `+${soloRateBadge.coinsNetPct}%` : `${soloRateBadge.coinsNetPct}%`} Moedas
                </div>
              </div>
            )}
          </div>

          <PlayThemeSelect
            value={theme}
            onChange={nextTheme => {
              setTheme(nextTheme)
              setThemeInvalid(false)
            }}
            invalid={themeInvalid}
            triggerRef={themeTriggerRef}
            label="1. Escolha o Tema"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <fieldset className="min-w-0">
              <legend className="text-xs font-black uppercase tracking-widest text-slate-200 block mb-2">
                2. Dificuldade
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {DIFFS.map(d => {
                  const selected = difficulty === d.id
                  return (
                    <label
                      key={d.id}
                      className={`relative flex flex-col items-center justify-center rounded-2xl border px-2 py-2.5 min-h-[64px] text-center transition-all cursor-pointer select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-400 has-[:focus-visible]:outline-offset-2 ${
                        selected
                          ? 'bg-slate-800/95 border-2 text-white'
                          : 'play-subcard border-white/12 hover:border-white/25 text-slate-200'
                      }`}
                      style={
                        selected
                          ? {
                              borderColor: d.color,
                              background: `linear-gradient(160deg, ${d.color}20 0%, rgba(15, 23, 42, 0.96) 80%)`,
                            }
                          : undefined
                      }
                    >
                      <input
                        type="radio"
                        name="solo-difficulty"
                        value={d.id}
                        checked={selected}
                        onChange={() => {
                          playSfx.click()
                          setDifficulty(d.id)
                        }}
                        className="sr-only"
                      />
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full flex items-center justify-center text-slate-950"
                          style={{ backgroundColor: d.color }}
                        >
                          <Check size={9} strokeWidth={3.5} />
                        </span>
                      )}
                      <span className="text-xs sm:text-sm font-black leading-tight">{d.label}</span>
                      <span className="text-[10px] text-slate-300 mt-0.5 leading-tight">{d.desc}</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>

            <fieldset className="min-w-0">
              <legend className="text-xs font-black uppercase tracking-widest text-slate-200 block mb-2">
                3. Quantidade
              </legend>
              <div className="grid grid-cols-3 gap-2">
                {([5, 8, 10] as const).map(cnt => {
                  const selected = questionCount === cnt
                  return (
                    <label
                      key={cnt}
                      className={`relative flex flex-col items-center justify-center rounded-2xl border px-2 py-2.5 min-h-[64px] text-center transition-all cursor-pointer select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-violet-400 has-[:focus-visible]:outline-offset-2 ${
                        selected
                          ? 'bg-gradient-to-br from-violet-600/30 via-fuchsia-600/15 to-slate-900/95 border-2 border-violet-400 text-white shadow-[0_8px_20px_-10px_rgba(139,92,246,0.55)]'
                          : 'play-subcard border-white/12 hover:border-white/25 text-slate-200'
                      }`}
                    >
                      <input
                        type="radio"
                        name="solo-question-count"
                        value={cnt}
                        checked={selected}
                        onChange={() => {
                          playSfx.click()
                          setQuestionCount(cnt)
                        }}
                        className="sr-only"
                      />
                      {selected && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 w-3.5 h-3.5 rounded-full bg-violet-400 text-slate-950 flex items-center justify-center"
                        >
                          <Check size={9} strokeWidth={3.5} />
                        </span>
                      )}
                      <span className="text-base sm:text-lg font-black leading-none tabular-nums">{cnt}</span>
                      <span className="text-[10px] font-bold text-slate-300 mt-1 leading-tight">Questões</span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          </div>

          {studentPowersAllowed ? (
            <PowerConfigSelector
              powersEnabled={powersEnabled}
              allowedPowers={allowedPowers}
              availablePowers={availablePowerPool}
              maxPowersPerMatch={maxPowersPerMatch}
              powerCosts={powerCosts}
              powerEffects={powerEffects}
              compact
              onChange={next => {
                setPowersEnabled(next.powersEnabled)
                setAllowedPowers(next.allowedPowers)
              }}
            />
          ) : (
            <div className="play-subcard rounded-2xl p-4 text-xs font-bold text-slate-300 border border-white/10">
              ⚡ Poderes especiais estão desativados pela coordenação para este modo.
            </div>
          )}

          <div className="flex flex-row items-stretch gap-3 pt-1">
            <button
              type="button"
              onClick={() => {
                playSfx.click()
                router.push(backUrl)
              }}
              className="min-h-[48px] px-4 sm:px-6 py-3.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 hover:border-white/30 text-slate-200 hover:text-white font-black text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
            >
              <ArrowLeft size={17} aria-hidden="true" />
              <span className="hidden sm:inline">Voltar ao Impacto - Quiz</span>
              <span className="sm:hidden">Voltar</span>
            </button>
            <button
              type="button"
              onClick={handleStart}
              className="flex-1 min-h-[48px] py-3.5 px-5 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-pink-600 text-white font-black text-sm sm:text-base shadow-xl shadow-violet-900/40 hover:opacity-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
            >
              🚀 COMEÇAR DESAFIO SOLO
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── LOADING PHASE ───────────────────────────────────────────────────────────
  if (phase === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-4">
        <Loader2 className="animate-spin text-violet-400" size={48} />
        <h2 className="text-2xl font-black text-white play-display">Preparando Questões BNCC...</h2>
        <p className="text-sm text-slate-300 max-w-sm">
          Selecionando desafios inéditos para sua série e calibrando a energia da arena.
        </p>
      </div>
    )
  }

  // ── RESULT PHASE ────────────────────────────────────────────────────────────
  if (phase === 'result') {
    const accuracy = questions.length > 0 ? Math.round((totalCorrect / questions.length) * 100) : 0
    const wonSolo = isSoloCrateVictory(totalCorrect, questions.length)
    const canClaimSoloCrate = Boolean(duelId && finalSummary?.crateEligible)
    const effectiveStaffNoXp = Boolean(finalSummary?.isStaffNoXp || isStaffActor)
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <DuelResultCinematic
          open={showSoloCinematic}
          outcome={wonSolo ? 'victory' : 'solo'}
          headline={wonSolo ? 'Treino Espetacular!' : 'Desafio Solo Concluído!'}
          subtitle={`Você acertou ${totalCorrect} de ${questions.length} questões com precisão de ${accuracy}%.`}
          primaryName={profile?.display_name || 'Jogador Solo'}
          primaryAvatar={
            profile
              ? {
                  avatarUrl: profile.selected_avatar_url,
                  backgroundUrl: profile.selected_background_url,
                  borderUrl: profile.selected_border_url,
                  stickerUrls: profile.equipped_sticker_urls,
                  passivePowers: profile.equipped_passive_powers || activePassives,
                }
              : null
          }
          primaryScore={totalPoints}
          primaryCorrect={totalCorrect}
          totalQuestions={questions.length}
          accuracy={accuracy}
          xpEarned={effectiveStaffNoXp ? 0 : finalSummary?.xpEarned}
          coinsEarned={finalSummary?.coinsEarned}
          isStaffNoXp={effectiveStaffNoXp}
          onDismiss={() => {
            setShowSoloCinematic(false)
            const openSoloCrateIfPending = () => {
              if (canClaimSoloCrate && !crateAutoOpenedRef.current) {
                crateAutoOpenedRef.current = true
                setShowCrateModal(true)
              }
            }
            const showAchievementsOrCrate = () => {
              if (
                !effectiveStaffNoXp &&
                !achievementsShownRef.current &&
                finalSummary?.newlyUnlockedAchievementDetails &&
                finalSummary.newlyUnlockedAchievementDetails.length > 0
              ) {
                achievementsShownRef.current = true
                setAchievementCelebration({ achievements: finalSummary.newlyUnlockedAchievementDetails })
              } else {
                openSoloCrateIfPending()
              }
            }
            if (!effectiveStaffNoXp && finalSummary?.leveledUp && finalSummary.newLevel) {
              triggerLevelUpCinematic({
                playerId: profile?.player_id,
                oldLevel: finalSummary.oldLevel ?? Math.max(1, finalSummary.newLevel - 1),
                newLevel: finalSummary.newLevel,
                totalXp: finalSummary.totalXp ?? profile?.xp,
                xpEarned: finalSummary.xpEarned,
                coinsEarned: finalSummary.coinsEarned,
                duelWins: profile?.duel_wins,
                displayName: profile?.display_name,
                avatar: profile
                  ? {
                      avatarUrl: profile.selected_avatar_url,
                      backgroundUrl: profile.selected_background_url,
                      borderUrl: profile.selected_border_url,
                      stickerUrls: profile.equipped_sticker_urls,
                      passivePowers: profile.equipped_passive_powers || activePassives,
                    }
                  : null,
                source: 'solo',
                onAfterDismiss: showAchievementsOrCrate,
              })
            } else {
              showAchievementsOrCrate()
            }
          }}
        />
        {canClaimSoloCrate && duelId && (
          <RewardCrateModal
            open={showCrateModal}
            source="solo"
            matchId={duelId}
            onClose={handleCloseCrate}
          />
        )}
        {duelId && passiveState.pirateTreasureStatus === 'unlocked' && (
          <RewardCrateModal
            open={showPirateCrateModal}
            source="pirate"
            matchId={`match:${duelId}`}
            onClose={handleClosePirateCrate}
            onRewardClaimed={handlePirateCrateClaimed}
          />
        )}
        <RewardAchievementCinematic
          payload={achievementCelebration}
          onDismiss={() => {
            setAchievementCelebration(null)
            if (canClaimSoloCrate && !crateAutoOpenedRef.current) {
              crateAutoOpenedRef.current = true
              setShowCrateModal(true)
            }
          }}
        />
        <motion.div
          initial={{ scale: 0.94, y: 16, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
          className="play-card rounded-[2.25rem] p-6 sm:p-9 max-w-2xl w-full text-center space-y-6 relative overflow-hidden border border-white/15 shadow-[0_0_70px_rgba(139,92,246,0.2)]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-[11px] font-black text-emerald-200">
              {wonSolo ? '🏆 Alta Performance' : '⚡ Treino Finalizado'}
            </span>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {duelId &&
                passiveState.pirateTreasureStatus === 'unlocked' &&
                !pirateCrateClaimed && (
                  <button
                    type="button"
                    onClick={() => setShowPirateCrateModal(true)}
                    className="play-power-sheen px-3 py-1 rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 text-slate-950 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer shadow-lg hover:brightness-110 transition-all"
                  >
                    🏴‍☠️ Abrir Baú Pirata
                  </button>
                )}
              {canClaimSoloCrate && (
                <button
                  type="button"
                  onClick={() => setShowCrateModal(true)}
                  className="play-power-sheen px-3 py-1 rounded-full bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 text-[11px] font-black text-amber-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Gift size={12} className="text-amber-300" />{' '}
                  {finalSummary?.crateTier && CRATE_TIER_META[finalSummary.crateTier]
                    ? `${CRATE_TIER_META[finalSummary.crateTier].emoji} ${CRATE_TIER_META[finalSummary.crateTier].label}`
                    : 'Caixa da Partida'}
                </button>
              )}
              {duelId && finalSummary && !canClaimSoloCrate && (
                <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[10px] font-bold text-slate-400 inline-flex items-center gap-1">
                  🎲 Caixa não sorteada ({finalSummary.crateChancePct ?? 20}% de chance)
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowSoloCinematic(true)}
                className="play-power-sheen px-3 py-1 rounded-full bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/40 text-[11px] font-black text-violet-100 inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Sparkles size={12} className="text-amber-300" /> Rever Animação
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center gap-3">
            <div className="relative flex items-center justify-center">
              <div
                className="play-spin-slow absolute w-36 h-36 rounded-full opacity-45"
                style={{
                  background:
                    accuracy >= 70
                      ? 'conic-gradient(from 0deg, transparent, #facc15, transparent, #34d399, transparent)'
                      : 'conic-gradient(from 0deg, transparent, #38bdf8, transparent, #a78bfa, transparent)',
                }}
              />
              <AvatarComposer
                avatarUrl={profile?.selected_avatar_url}
                backgroundUrl={profile?.selected_background_url}
                borderUrl={profile?.selected_border_url}
                stickerUrls={profile?.equipped_sticker_urls}
                passivePowerIds={profile?.equipped_passive_powers || activePassives}
                size="md"
                isFloating
              />
            </div>
            <div>
              <h1 className="text-3xl font-black text-white play-display play-text-gradient">
                Desafio Concluído!
              </h1>
              <p className="text-sm text-slate-300 mt-1">
                Você acertou <strong className="text-white">{totalCorrect} de {questions.length}</strong> questões ({accuracy}% de precisão)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="play-subcard rounded-2xl p-4 border border-white/10">
              <div className="text-[10px] text-slate-400 font-black uppercase tracking-wider">Pontos</div>
              <div className="text-2xl font-black text-violet-300 tabular-nums mt-0.5">
                <AnimatedNumber to={totalPoints} />
              </div>
            </div>
            <div className="play-subcard rounded-2xl p-4 border border-white/10">
              <div className="text-[10px] text-slate-400 font-black uppercase tracking-wider">Acertos</div>
              <div className="text-2xl font-black text-cyan-300 tabular-nums mt-0.5">
                {totalCorrect}/{questions.length}
              </div>
            </div>
            <div className="play-subcard rounded-2xl p-4 border border-white/10">
              <div className="text-[10px] text-slate-400 font-black uppercase tracking-wider">Combo Máx</div>
              <div className="text-2xl font-black text-orange-300 tabular-nums mt-0.5">{maxStreak}x</div>
            </div>
            <div className="play-subcard rounded-2xl p-4 border border-white/10">
              <div className="text-[10px] text-slate-400 font-black uppercase tracking-wider">Precisão</div>
              <div className="text-2xl font-black text-emerald-300 tabular-nums mt-0.5">{accuracy}%</div>
            </div>
          </div>

          {finalSummary && (
            <div className="rounded-2xl bg-gradient-to-r from-violet-500/20 via-indigo-500/15 to-amber-500/20 border border-violet-400/40 p-4 flex items-center justify-around">
              {effectiveStaffNoXp ? (
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                    Modo Colaborador
                  </span>
                  <span className="text-sm font-black text-slate-200">
                    Sem XP • Fora do Ranking
                  </span>
                </div>
              ) : (
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 block">XP Ganho</span>
                  <span className="text-xl font-black text-cyan-300">
                    +<AnimatedNumber to={finalSummary.xpEarned} /> XP
                  </span>
                </div>
              )}
              <div className="h-8 w-px bg-white/10" />
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-300 block">Moedas</span>
                <span className="text-xl font-black text-amber-300">
                  +<AnimatedNumber to={finalSummary.coinsEarned} /> 🪙
                </span>
              </div>
              {!effectiveStaffNoXp && finalSummary.leveledUp && finalSummary.newLevel && (
                <>
                  <div className="h-8 w-px bg-white/10" />
                  <button
                    type="button"
                    onClick={() =>
                      triggerLevelUpCinematic({
                        playerId: profile?.player_id,
                        oldLevel: finalSummary.oldLevel ?? Math.max(1, finalSummary.newLevel! - 1),
                        newLevel: finalSummary.newLevel!,
                        totalXp: finalSummary.totalXp ?? profile?.xp,
                        xpEarned: finalSummary.xpEarned,
                        coinsEarned: finalSummary.coinsEarned,
                        duelWins: profile?.duel_wins,
                        displayName: profile?.display_name,
                        avatar: profile
                          ? {
                              avatarUrl: profile.selected_avatar_url,
                              backgroundUrl: profile.selected_background_url,
                              borderUrl: profile.selected_border_url,
                              stickerUrls: profile.equipped_sticker_urls,
                              passivePowers: profile.equipped_passive_powers || activePassives,
                            }
                          : null,
                        source: 'solo',
                        forceReplay: true,
                      })
                    }
                    className="group cursor-pointer rounded-xl px-2.5 py-1 hover:bg-emerald-500/15 transition-colors"
                    title="Rever animação de subida de nível"
                  >
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-300 block">
                      Level Up! ✨
                    </span>
                    <span className="text-xl font-black text-emerald-300 group-hover:text-emerald-200">
                      Nív. {finalSummary.newLevel} 🚀
                    </span>
                  </button>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setPhase('setup')}
              className="py-3.5 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 hover:border-cyan-400/40 text-white font-black text-sm cursor-pointer transition-all"
            >
              ⚡ Jogar Novamente
            </button>
            <button
              type="button"
              onClick={() => router.push(backUrl)}
              className="play-power-sheen py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 text-white font-black text-sm cursor-pointer transition-all"
            >
              Voltar ao Impacto - Quiz
            </button>
          </div>
        </motion.div>
      </div>
    )
  }

  // ── ACTIVE GAME PHASE (ULTRA-MODERN COCKPIT) ────────────────────────────────
  const q = questions[qIdx]
  if (!q) return null

  const currentAvailableOptionsCount = (q.options || []).filter(
    o => !eliminatedIds.includes(o.id) && trapOptionId !== o.id
  ).length

  const fenixRestoreStreak = computeRestorableFenixStreak(answerHistory, streak)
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
  const themeObj = PLAY_THEMES.find(t => t.id === theme)
  const diffObj = DIFFS.find(d => d.id === difficulty) || DIFFS[1]
  const progressPct = Math.round(((qIdx + 1) / Math.max(1, questions.length)) * 100)
  const handleExitSolo = () => {
    playSfx.click()
    clearTimer()
    clearFreezeTimer()
    clearTimeoutSubmitDelay()
    router.push(backUrl)
  }
  const urgentTimeLeft =
    phase === 'game' &&
    !introActive &&
    !answered &&
    !freezeActive &&
    zeroAbsolutoSecondsLeft <= 0 &&
    !powerAnimationPaused &&
    timeLeft > 0 &&
    timeLeft <= 10
      ? timeLeft
      : 0

  return (
    <div className="min-h-screen max-w-6xl mx-auto p-3.5 sm:p-6 lg:py-8 relative">
      <ArenaAmbientBackdrop
        danger={urgentTimeLeft > 0}
        urgentTimeLeft={urgentTimeLeft}
        frozen={freezeActive}
      />

      {currentIntroKey && (
        <QuestionIntroSplash
          key={currentIntroKey}
          questionKey={currentIntroKey}
          questionNumber={qIdx + 1}
          totalQuestions={questions.length}
          subtitle={themeObj?.label}
          modeLabel="🎯 Treino Solo"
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
        pirateHuntActive={activePassives.includes('tesouro_pirata') && passiveState.pirateTreasureStatus === 'active'}
        timeBombState={timeBombState}
        timeBombDetonateBurstKey={timeBombDetonateBurstKey}
        powerEffects={powerEffects}
      />

      {duelId && passiveState.pirateTreasureStatus === 'unlocked' && (
        <RewardCrateModal
          open={showPirateCrateModal}
          source="pirate"
          matchId={`match:${duelId}`}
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

      <ArenaKineticStage impactKey={burstKey} locked={powerInteractionLocked} className="flex flex-col gap-4">
      {/* Top Action Strip: Mode Kicker + Prominent Exit Button (Desktop & Mobile) */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900/85 border border-white/12 text-[11px] font-black uppercase tracking-[0.14em] text-slate-200 shadow-sm min-w-0">
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
            <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
          </span>
          <span className="truncate">Treino Solo • Modo Adaptativo</span>
        </div>

        <button
          type="button"
          onClick={handleExitSolo}
          className="play-power-sheen px-4 py-2 sm:px-5 rounded-xl bg-gradient-to-r from-rose-600 via-rose-500 to-orange-500 hover:from-rose-500 hover:via-rose-400 hover:to-orange-400 border border-rose-300/65 text-xs sm:text-[13px] font-black text-white inline-flex items-center gap-2 cursor-pointer shadow-[0_0_24px_rgba(244,63,94,0.45)] hover:shadow-[0_0_32px_rgba(244,63,94,0.7)] hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-2 focus-visible:outline-rose-300 focus-visible:outline-offset-2 transition-all shrink-0"
        >
          <LogOut size={15} aria-hidden="true" />
          <span>Sair do Treino</span>
        </button>
      </div>

      {/* Mobile Compact Telemetry Strip (< lg) */}
      <div className="flex lg:hidden items-center justify-between gap-2">
        <span className="px-2.5 py-1.5 rounded-xl bg-violet-500/20 border border-violet-400/35 text-[11px] font-black text-violet-200 truncate">
          {themeObj?.emoji} {themeObj?.label}
        </span>

        <div className="flex items-center gap-2 shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/12 text-xs font-black text-white tabular-nums">
            {qIdx + 1}/{questions.length}
          </div>
          {streak >= 2 && (
            <div className="px-2.5 py-1.5 rounded-xl bg-orange-500/20 border border-orange-400/45 text-orange-200 text-xs font-black flex items-center gap-1 tabular-nums">
              <Flame size={13} /> {streak}x
            </div>
          )}
          <div className="px-3 py-1.5 rounded-xl bg-violet-500/25 border border-violet-400/45 text-violet-100 text-xs font-black tabular-nums">
            {totalPoints} pts
          </div>
        </div>
      </div>

      {/* Main Responsive Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT TACTICAL COCKPIT (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-4 flex-col gap-4 play-card rounded-3xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900/90 border border-white/12 text-[11px] font-black text-slate-200">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: diffObj.color }}
                aria-hidden="true"
              />
              {diffObj.label}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-[11px] font-black text-violet-200 truncate">
              {themeObj?.emoji} {themeObj?.label}
            </span>
          </div>

          {/* Player Identity Mini-Card */}
          <div className="play-subcard rounded-2xl p-3.5 flex items-center gap-3">
            <AvatarComposer
              avatarUrl={profile?.selected_avatar_url}
              backgroundUrl={profile?.selected_background_url}
              borderUrl={profile?.selected_border_url}
              stickerUrls={profile?.equipped_sticker_urls}
              passivePowerIds={activePassives}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-white truncate">
                {profile?.display_name || 'Jogador Solo'}
              </div>
              <div className="text-xs font-bold text-cyan-300 mt-0.5 flex items-center gap-1.5">
                <Sparkles size={12} /> Nív. {profile?.level || 1}
                {profile?.serie ? ` • ${profile.serie}` : ''}
              </div>
            </div>
          </div>

          {/* Match Progress & Stats */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-xs font-black">
              <span className="text-slate-300 uppercase tracking-wider">Progresso</span>
              <span className="text-white">
                {qIdx + 1} / {questions.length}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-950/90 overflow-hidden border border-white/10">
              <motion.div
                animate={{ width: `${progressPct}%` }}
                transition={{ type: 'spring', stiffness: 200, damping: 24 }}
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="play-subcard rounded-2xl p-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-slate-300 block">Pontos</span>
                  <span className="text-xl font-black text-violet-200 tabular-nums">{totalPoints}</span>
                </div>
                <Trophy size={18} className="text-violet-300/80" />
              </div>
              <div className="play-subcard rounded-2xl p-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase text-slate-300 block">Combo</span>
                  <span className="text-xl font-black text-orange-300 tabular-nums">{streak}x</span>
                </div>
                <Flame size={18} className={streak >= 2 ? 'text-orange-400 animate-pulse' : 'text-slate-400'} />
              </div>
            </div>
          </div>

          <div className="h-px bg-white/10" />

          {/* Tactical 2x4 Power Deck */}
          <PowerDeck
            energy={energy}
            usedPowers={usedPowers}
            activePowers={activePowerList}
            passiveState={passiveState}
            disabledAll={introActive || answered || submitting || Boolean(pendingOptionId) || powerInteractionLocked || isTimeExpired}
            hasReserve={hasReserve}
            remainingQuestions={Math.max(0, questions.length - qIdx)}
            availableOptionsCount={currentAvailableOptionsCount}
            fenixEligible={fenixRestoreStreak >= 2}
            fenixRestoreStreak={fenixRestoreStreak}
            allowedPowerIds={matchAllowedPowers}
            powerCosts={powerCosts}
            powerEffects={powerEffects}
            passivePowerEffects={passivePowerEffects}
            variant="rail"
            onActivate={handlePower}
          />
        </aside>

        {/* RIGHT ARENA STAGE */}
        <section className="lg:col-span-8 flex flex-col gap-4">
          <HeroTimerBar
            timeLeft={timeLeft}
            maxTime={maxTimerDisplay}
            bonusMaxTime={questionDuration}
            freezeActive={freezeActive || zeroAbsolutoSecondsLeft > 0}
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
            {duelId &&
              passiveState.pirateTreasureStatus === 'unlocked' &&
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
          <div className="lg:hidden play-card play-power-bar-neon rounded-2xl p-3.5">
            <PowerDeck
              energy={energy}
              usedPowers={usedPowers}
              activePowers={activePowerList}
              passiveState={passiveState}
              disabledAll={introActive || answered || submitting || Boolean(pendingOptionId) || powerInteractionLocked || isTimeExpired}
              hasReserve={hasReserve}
              remainingQuestions={Math.max(0, questions.length - qIdx)}
              availableOptionsCount={currentAvailableOptionsCount}
              fenixEligible={fenixRestoreStreak >= 2}
              fenixRestoreStreak={fenixRestoreStreak}
              allowedPowerIds={matchAllowedPowers}
              powerCosts={powerCosts}
              powerEffects={powerEffects}
              passivePowerEffects={passivePowerEffects}
              variant="bar"
              onActivate={handlePower}
            />
          </div>

          {/* Question & Tactile 2x2 Options Card */}
          <AnimatePresence mode="wait">
            <motion.div
              key={q.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.22 }}
              className="play-card rounded-3xl p-5 sm:p-8 relative overflow-hidden space-y-6"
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
                pirateHuntActive={activePassives.includes('tesouro_pirata') && passiveState.pirateTreasureStatus === 'active'}
                timeBombState={timeBombState}
              />

              {/* Subtle Watermark Number */}
              <div className="absolute top-3 right-6 text-7xl font-black text-white/[0.04] play-display select-none pointer-events-none">
                {String(qIdx + 1).padStart(2, '0')}
              </div>

              <div className="relative z-20 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-xs font-black uppercase tracking-wider text-violet-200">
                    Questão {qIdx + 1} de {questions.length}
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
                  questionText={q.questionText}
                  questionImages={q.questionImages}
                  variant="room-player"
                  textClassName="text-xl sm:text-2xl lg:text-[1.65rem] font-extrabold text-white leading-snug pr-8"
                />

                {hintText && <HintCallout hintText={hintText} />}
                {trapReason && <TrapCallout trapReason={trapReason} />}
              </div>

              {doubleChoiceActive && !isTimeExpired && !answered && (
                <DoubleChoiceStatusBanner
                  pickedCount={doubleChoicePicks.length}
                  doubleChoicePct={powerEffects.duplaEscolhaPct}
                />
              )}

              <TimedOutOptionsStage
                timedOut={isTimeExpired}
                title="Tempo esgotado!"
                subtitle="A areia acabou! Não é mais possível selecionar as alternativas."
                badgeLabel="Tempo Esgotado • Alternativas Travadas"
                footer={
                  !submitting ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearTimeoutSubmitDelay()
                        void submitAnswer('timeout_skip')
                      }}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 hover:brightness-110 text-white text-xs font-black cursor-pointer shadow-lg"
                    >
                      Ver Gabarito e Explicação →
                    </button>
                  ) : null
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {q.options.map((opt, idx) => {
                    const isEliminated = eliminatedIds.includes(opt.id)
                    const spanOdd = q.options.length % 2 === 1 && idx === q.options.length - 1 ? 'sm:col-span-2' : ''
                    const pickIdx = doubleChoiceActive ? doubleChoicePicks.indexOf(opt.id) : -1
                    const doublePickOrder: 1 | 2 | null = pickIdx === 0 ? 1 : pickIdx === 1 ? 2 : null
                    return (
                      <KineticOptionTile
                        key={opt.id}
                        opt={opt}
                        idx={idx}
                        shape={SHAPE_ICONS[idx % 5]}
                        disabled={introActive || answered || submitting || Boolean(pendingOptionId) || powerInteractionLocked || isTimeExpired}
                        isEliminated={isEliminated}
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
            </motion.div>
          </AnimatePresence>
        </section>
      </div>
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
        manualAdvance
        nextLabel={qIdx + 1 >= questions.length ? 'Ver Resultado Final' : 'Próxima Questão'}
        onDismiss={handleNextQuestion}
      />
    </div>
  )
}

export default function SoloPlayPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="animate-spin text-violet-400" size={40} />
        </div>
      }
    >
      <SoloPlayPageInner />
    </Suspense>
  )
}

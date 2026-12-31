'use client'

import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft, Check, Compass, Loader2, Plane, Radar, Satellite, Sparkles } from 'lucide-react'
import { geoSfx } from '@/lib/impacto-play/geoguess/soundEngine'
import {
  GEOGUESS_EVENTS,
  GEOGUESS_MOMENTS,
  type GeoEventId,
  type GeoMomentId,
} from '@/lib/impacto-play/geoguess/types'

const CALC_PHASES_NORMAL = [
  { emoji: '📡', label: 'Travando sinal de satélite...' },
  { emoji: '🛰️', label: 'Triangulando coordenadas reais...' },
  { emoji: '📏', label: 'Medindo distância geodésica...' },
  { emoji: '✨', label: 'Revelando o destino secreto!' },
]

const CALC_PHASES_TIMEOUT = [
  { emoji: '⏱️', label: 'Tempo esgotado — fechando rodada...' },
  { emoji: '🛰️', label: 'Localizando destino real no globo...' },
  { emoji: '🌍', label: 'Revelando onde você estava!' },
]

const ROUND_TAGLINES = [
  'Prepare o radar — cada placa, sombra e paisagem é uma pista!',
  'Cruze continentes e crave seu pin com precisão lendária!',
  'Olho vivo na arquitetura, no idioma e no relevo ao redor!',
  'Reta decisiva! Cada quilômetro vale ouro no placar!',
  'Valendo tudo! Hora de brilhar no placar final!',
]

const ICONIC_COORDS = [
  '22.95° S · 43.21° O',
  '35.68° N · 139.69° L',
  '48.86° N · 2.35° L',
  '40.71° N · 74.01° O',
  '33.86° S · 151.21° L',
  '30.04° N · 31.23° L',
  '13.16° S · 72.55° O',
  '41.90° N · 12.49° L',
]

const WARP_STREAKS = Array.from({ length: 16 }, (_, i) => {
  const angle = i * (360 / 16)
  const delay = (i % 5) * 0.16
  const width = 88 + (i % 4) * 36
  const radius = 58 + (i % 3) * 18
  const opacity = 0.45 + (i % 3) * 0.2
  return { id: i, angle, delay, width, radius, opacity }
})

const TELEMETRY_DOTS = [
  { id: 0, left: '14%', top: '24%', delay: '0s', tx: '12px', ty: '-48px' },
  { id: 1, left: '84%', top: '22%', delay: '0.4s', tx: '-14px', ty: '-52px' },
  { id: 2, left: '18%', top: '74%', delay: '0.8s', tx: '16px', ty: '-60px' },
  { id: 3, left: '82%', top: '72%', delay: '0.2s', tx: '-12px', ty: '-44px' },
  { id: 4, left: '34%', top: '18%', delay: '0.6s', tx: '8px', ty: '-56px' },
  { id: 5, left: '66%', top: '80%', delay: '1.0s', tx: '-10px', ty: '-50px' },
]

function formatCoord(val: number, pos: string, neg: string): string {
  return `${val >= 0 ? pos : neg} ${Math.abs(val).toFixed(2)}°`
}

export const GeoCalculatingCinematic: React.FC<{
  visible: boolean
  pin: { lat: number; lng: number } | null
  timedOut?: boolean
  roundNumber: number
  totalRounds: number
  isUnlimited?: boolean
  markerEmoji?: string
}> = ({ visible, pin, timedOut = false, roundNumber, totalRounds, isUnlimited = false, markerEmoji = '📍' }) => {
  const reduceMotion = useReducedMotion()
  const [phaseIdx, setPhaseIdx] = useState(0)
  const phases = timedOut && !pin ? CALC_PHASES_TIMEOUT : CALC_PHASES_NORMAL

  useEffect(() => {
    if (!visible) {
      setPhaseIdx(0)
      return
    }
    setPhaseIdx(0)
    const id = setInterval(() => {
      setPhaseIdx(prev => (prev + 1) % phases.length)
    }, 380)
    return () => clearInterval(id)
  }, [visible, phases.length])

  const activePhase = phases[phaseIdx % phases.length]

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.25 }}
          className="fixed inset-0 z-[95] flex items-center justify-center overflow-hidden bg-[#020617] bg-[radial-gradient(circle_at_50%_42%,rgba(6,182,212,0.32),rgba(15,23,42,0.95)_48%,rgba(2,6,23,0.985)_86%)]"
        >
          <progress aria-label="Calculando resultado do palpite" className="sr-only" />

          {/* Ambient Perspective Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.16]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(34,211,238,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.4) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
              maskImage: 'radial-gradient(circle at 50% 48%, black 20%, transparent 75%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 48%, black 20%, transparent 75%)',
            }}
          />

          {/* Aurora Glow Layer (zero GPU filter blur pass) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(circle at 28% 28%, rgba(6,182,212,0.18), transparent 34%), radial-gradient(circle at 72% 72%, rgba(16,185,129,0.18), transparent 36%), radial-gradient(circle at 50% 50%, rgba(139,92,246,0.12), transparent 42%)',
            }}
          />

          {/* Floating Telemetry Dots */}
          {!reduceMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {TELEMETRY_DOTS.map(dot => (
                <span
                  key={dot.id}
                  className="geo-float-spark absolute w-2 h-2 rounded-full bg-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.9)]"
                  style={
                    {
                      left: dot.left,
                      top: dot.top,
                      animationDelay: dot.delay,
                      '--tx': dot.tx,
                      '--ty': dot.ty,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          {/* Centered Holographic Scanner Card */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scale: 0.86, y: 18, opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { scale: 1, y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scale: 1.08, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 flex flex-col items-center text-center px-6 max-w-lg w-full gap-6"
          >
            {/* Round Pill */}
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-950/75 border border-cyan-400/40 shadow-[0_0_24px_rgba(34,211,238,0.22)]">
              <Satellite size={13} className="text-cyan-300" />
              <span className="text-[11px] font-black uppercase tracking-[0.26em] text-cyan-200">
                {isUnlimited
                  ? `Rodada ${roundNumber} ∞ · Análise Orbital`
                  : `Rodada ${roundNumber} de ${totalRounds} · Análise Orbital`}
              </span>
            </div>

            {/* Centerpiece Holographic Satellite Scanner */}
            <div className="relative w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center">
              {/* Expanding Sonar Shockwaves */}
              <div
                aria-hidden="true"
                className="geo-pulse-ring absolute inset-2 rounded-full border-2 border-cyan-400/55"
              />
              <div
                aria-hidden="true"
                className="geo-pulse-ring absolute inset-2 rounded-full border border-emerald-400/45"
                style={{ animationDelay: '0.9s' }}
              />

              {/* Outer Dashed Orbital Compass Ring */}
              <div
                aria-hidden="true"
                className="geo-orbit-spin absolute inset-0 rounded-full border-2 border-dashed border-cyan-300/45"
              >
                <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.95)]" />
                <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.95)]" />
              </div>

              {/* Counter-Rotating Inner Neon Ring */}
              <div
                aria-hidden="true"
                className="geo-orbit-spin-reverse absolute inset-5 rounded-full border-2 border-transparent border-t-emerald-400 border-r-cyan-400/80 border-b-violet-400/60"
              />

              {/* Radar Sweep Sector */}
              <div
                aria-hidden="true"
                className="geo-radar-sweep absolute inset-7 rounded-full overflow-hidden"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(34,211,238,0.45) 0deg, rgba(52,211,153,0.18) 55deg, transparent 90deg, transparent 360deg)',
                }}
              />

              {/* Radar Grid Crosshairs */}
              <div aria-hidden="true" className="absolute inset-7 rounded-full border border-cyan-400/35 bg-slate-950/65 backdrop-blur-md">
                <div className="absolute inset-x-0 top-1/2 h-px bg-cyan-400/20" />
                <div className="absolute inset-y-0 left-1/2 w-px bg-cyan-400/20" />
                <div className="absolute inset-4 rounded-full border border-cyan-400/20" />
              </div>

              {/* Reticle Corner Brackets */}
              <span aria-hidden="true" className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-cyan-300 rounded-tl-md" />
              <span aria-hidden="true" className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-cyan-300 rounded-tr-md" />
              <span aria-hidden="true" className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-emerald-300 rounded-bl-md" />
              <span aria-hidden="true" className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-emerald-300 rounded-br-md" />

              {/* Center Glowing Core */}
              <div className="relative z-10 w-20 h-20 rounded-full bg-gradient-to-br from-cyan-400/25 via-slate-900/90 to-emerald-400/25 border border-white/30 flex items-center justify-center shadow-[0_0_40px_rgba(34,211,238,0.55)]">
                {pin ? (
                  <span className="text-4xl leading-none drop-shadow-[0_0_12px_rgba(34,211,238,0.75)]">{markerEmoji}</span>
                ) : (
                  <Radar size={34} className="text-rose-300" />
                )}
              </div>
            </div>

            {/* Dynamic Status Headline */}
            <div className="space-y-2 min-h-[78px] flex flex-col items-center justify-center">
              <h2 className="text-3xl sm:text-4xl font-black play-display tracking-tight bg-gradient-to-r from-cyan-200 via-white to-emerald-200 bg-clip-text text-transparent">
                {timedOut && !pin ? 'Encerrando Rodada' : 'Calculando Palpite'}
              </h2>
              <AnimatePresence mode="wait">
                <motion.p
                  key={activePhase.label}
                  initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
                  transition={{ duration: reduceMotion ? 0.08 : 0.2 }}
                  className="text-sm sm:text-base font-bold text-cyan-100 inline-flex items-center gap-2"
                >
                  <span className="text-lg">{activePhase.emoji}</span>
                  <span>{activePhase.label}</span>
                </motion.p>
              </AnimatePresence>
            </div>

            {/* Coordinates / Timeout Telemetry Pill */}
            <div className="inline-flex items-center gap-2.5 px-4 py-2 rounded-2xl bg-slate-950/80 border border-white/15 backdrop-blur-md shadow-xl font-mono text-xs font-black">
              {pin ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                  <span className="text-cyan-200">
                    {formatCoord(pin.lat, 'N', 'S')} · {formatCoord(pin.lng, 'L', 'O')}
                  </span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  <span className="text-rose-200 tracking-wider">SEM PIN MARCADO</span>
                </>
              )}
            </div>

            {/* Holographic Scan Bar with Comet Sweep */}
            <div className="relative w-full max-w-xs h-2.5 rounded-full bg-slate-900/90 border border-cyan-400/30 overflow-hidden shadow-inner">
              <div className="h-full w-full bg-gradient-to-r from-cyan-500/35 via-emerald-400/60 to-violet-500/35" />
              <div
                aria-hidden="true"
                className="geo-beam-sweep absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/80 to-transparent"
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const COUNTDOWN_STEP_THEMES = {
  normal: {
    3: {
      accent: '#22d3ee',
      secondary: '#34d399',
      glow: 'rgba(34,211,238,0.65)',
      badgeCls: 'bg-cyan-950/80 border-cyan-400/55 text-cyan-100',
      hype: 'Prepare o radar!',
    },
    2: {
      accent: '#38bdf8',
      secondary: '#818cf8',
      glow: 'rgba(56,189,248,0.68)',
      badgeCls: 'bg-sky-950/80 border-sky-400/55 text-sky-100',
      hype: 'Foco nas pistas!',
    },
    1: {
      accent: '#fbbf24',
      secondary: '#f97316',
      glow: 'rgba(251,191,36,0.72)',
      badgeCls: 'bg-amber-950/80 border-amber-400/60 text-amber-100',
      hype: 'Atenção total!',
    },
    GO: {
      accent: '#34d399',
      secondary: '#22d3ee',
      glow: 'rgba(52,211,153,0.78)',
      badgeCls: 'bg-emerald-950/85 border-emerald-300/70 text-emerald-100',
      hype: 'Boa viagem!',
    },
  },
  final: {
    3: {
      accent: '#fbbf24',
      secondary: '#e879f9',
      glow: 'rgba(251,191,36,0.68)',
      badgeCls: 'bg-amber-950/80 border-amber-400/60 text-amber-100',
      hype: 'Prepare o radar!',
    },
    2: {
      accent: '#f59e0b',
      secondary: '#fb7185',
      glow: 'rgba(245,158,11,0.72)',
      badgeCls: 'bg-orange-950/80 border-orange-400/60 text-orange-100',
      hype: 'Foco nas pistas!',
    },
    1: {
      accent: '#fde047',
      secondary: '#f59e0b',
      glow: 'rgba(253,224,71,0.78)',
      badgeCls: 'bg-yellow-950/80 border-yellow-300/70 text-yellow-100',
      hype: 'Atenção total!',
    },
    GO: {
      accent: '#34d399',
      secondary: '#fde047',
      glow: 'rgba(52,211,153,0.82)',
      badgeCls: 'bg-emerald-950/85 border-amber-300/70 text-emerald-100',
      hype: 'Boa viagem!',
    },
  },
} as const

const COUNTDOWN_RING_RADIUS = 84
const COUNTDOWN_RING_CIRCUMFERENCE = 2 * Math.PI * COUNTDOWN_RING_RADIUS

function computeCountdownTiming(
  targetGoAtMs: number | null,
  countdownStepMs: number,
  goHoldMs: number,
  reduceMotion: boolean
): { stepMs: number; holdMs: number } {
  if (targetGoAtMs === null || !Number.isFinite(targetGoAtMs)) {
    return { stepMs: countdownStepMs, holdMs: goHoldMs }
  }
  const minStepMs = reduceMotion ? 430 : 540
  const maxStepMs = reduceMotion ? 480 : 620
  const minHoldMs = reduceMotion ? 250 : 340
  const remainingMs = targetGoAtMs - Date.now()
  const clampedRemaining = Math.max(
    minStepMs * 3 + minHoldMs,
    Math.min(maxStepMs * 3 + goHoldMs, remainingMs)
  )
  const stepMs = Math.max(
    minStepMs,
    Math.min(maxStepMs, Math.round((clampedRemaining - goHoldMs) / 3))
  )
  const holdMs = Math.max(
    minHoldMs,
    Math.min(goHoldMs, clampedRemaining - stepMs * 3)
  )
  return { stepMs, holdMs }
}

export const GeoTakeoffCinematic: React.FC<{
  visible: boolean
  modeName: string
  modeEmoji?: string
  is360Mode?: boolean
  isUnlimited?: boolean
  isGlobalRace?: boolean
  totalTimeSec?: number | null
  participantsCount?: number
  isStageReady?: boolean
  mediaReady?: boolean
  mapReady?: boolean
  showMapReadiness?: boolean
  syncBarrier?: {
    active: boolean
    released: boolean
    readyCount: number
    totalExpected: number
    myReady: boolean
    myPlayerId?: string
    barrierOpenedAt?: string | null
    timeoutMs?: number
    realtimeStatus?: 'connecting' | 'connected' | 'reconnecting'
    targetGoAtMs?: number | null
    players: Array<{
      playerId: string
      playerName: string
      avatarUrl?: string | null
      ready: boolean
    }>
  } | null
  roundKey?: string
  roundNumber: number
  totalRounds: number
  eventId?: GeoEventId | null
  totalScore?: number
  isNextRound?: boolean
  isFinalRound?: boolean
  statusLabel?: string
  instantEnter?: boolean
  continueFromLobby?: boolean
  onSkip?: () => void
  onExit?: () => void
  exitLabel?: string
  exiting?: boolean
  onCountdownComplete?: () => void
}> = ({
  visible,
  modeName,
  modeEmoji,
  is360Mode = false,
  isUnlimited = false,
  isGlobalRace = false,
  totalTimeSec = null,
  participantsCount = 0,
  isStageReady = true,
  mediaReady,
  mapReady,
  showMapReadiness = false,
  syncBarrier = null,
  roundKey,
  roundNumber,
  totalRounds,
  eventId,
  totalScore = 0,
  isNextRound = false,
  isFinalRound = false,
  statusLabel,
  instantEnter = false,
  continueFromLobby = false,
  onSkip,
  onExit,
  exitLabel,
  exiting = false,
  onCountdownComplete,
}) => {
  const reduceMotion = useReducedMotion()
  const ev = eventId ? GEOGUESS_EVENTS[eventId] : null
  const finalFlag = !isUnlimited && !isGlobalRace && (isFinalRound || (totalRounds > 1 && roundNumber === totalRounds))
  const tagline = isGlobalRace
    ? 'Corrida contra o relógio! Seu tempo começa assim que a contagem acabar!'
    : finalFlag
      ? ROUND_TAGLINES[4]
      : ROUND_TAGLINES[(Math.max(1, roundNumber) - 1) % 4]

  const cycleKey = `${roundKey || ''}:${roundNumber}`
  const [phase, setPhase] = useState<'loading' | 'countdown'>('loading')
  const [countdownStep, setCountdownStep] = useState<3 | 2 | 1 | 'GO'>(3)
  const [coordIdx, setCoordIdx] = useState(0)
  const [lateGoOnly, setLateGoOnly] = useState(false)
  const [autoStartSecLeft, setAutoStartSecLeft] = useState<number | null>(null)
  const barrierSeenAtRef = useRef<{ key: string; openedLocalMs: number } | null>(null)
  const mountedAtRef = useRef<number>(Date.now())
  const countdownSfxKeyRef = useRef<string>('')
  const onCountdownCompleteRef = useRef(onCountdownComplete)
  onCountdownCompleteRef.current = onCountdownComplete

  const countdownStepMs = reduceMotion ? 450 : 600
  const goHoldMs = reduceMotion ? 260 : 380
  const targetGoAtMs =
    syncBarrier?.released && typeof syncBarrier.targetGoAtMs === 'number'
      ? syncBarrier.targetGoAtMs
      : null
  const targetGoAtMsRef = useRef<number | null>(targetGoAtMs)
  targetGoAtMsRef.current = targetGoAtMs
  const [syncedTiming, setSyncedTiming] = useState<{ stepMs: number; holdMs: number } | null>(null)
  const effectiveStepMs = syncedTiming?.stepMs ?? countdownStepMs
  const effectiveGoHoldMs = syncedTiming?.holdMs ?? goHoldMs

  const formatMMSS = (sec: number) => {
    const s = Math.max(0, Math.round(sec))
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
  }

  // Effect 1: Reset state machine on hide or new round cycle
  useEffect(() => {
    if (!visible) {
      setPhase('loading')
      setCountdownStep(3)
      setCoordIdx(0)
      setLateGoOnly(false)
      setAutoStartSecLeft(null)
      setSyncedTiming(null)
      countdownSfxKeyRef.current = ''
      barrierSeenAtRef.current = null
      mountedAtRef.current = Date.now()
      return
    }
    setPhase('loading')
    setCountdownStep(3)
    setCoordIdx(0)
    setLateGoOnly(false)
    setAutoStartSecLeft(null)
    setSyncedTiming(null)
    countdownSfxKeyRef.current = ''
    mountedAtRef.current = Date.now()
  }, [visible, cycleKey])

  // Effect 1b: Monotonic auto-start safety hint while waiting for other players
  useEffect(() => {
    const waitingNow = Boolean(
      visible && phase === 'loading' && isStageReady && syncBarrier?.active && !syncBarrier.released
    )
    if (!waitingNow) {
      setAutoStartSecLeft(null)
      return
    }
    const timeoutMs = Number(syncBarrier?.timeoutMs || 15_000)
    if (!barrierSeenAtRef.current || barrierSeenAtRef.current.key !== cycleKey) {
      const parsedOpened = syncBarrier?.barrierOpenedAt
        ? new Date(syncBarrier.barrierOpenedAt).getTime()
        : NaN
      const saneOpened =
        Number.isFinite(parsedOpened) &&
        Math.abs(Date.now() - parsedOpened) < timeoutMs + 5_000
          ? parsedOpened
          : Date.now()
      barrierSeenAtRef.current = { key: cycleKey, openedLocalMs: saneOpened }
    }
    const updateSec = () => {
      const base = barrierSeenAtRef.current?.openedLocalMs ?? Date.now()
      const elapsedMs = Math.max(0, Date.now() - base)
      const leftSec = Math.ceil(Math.max(0, timeoutMs - elapsedMs) / 1000)
      if (elapsedMs >= 4_000 && leftSec <= 11 && leftSec > 0) {
        setAutoStartSecLeft(leftSec)
      } else {
        setAutoStartSecLeft(null)
      }
    }
    updateSec()
    const id = setInterval(updateSec, 500)
    return () => clearInterval(id)
  }, [visible, phase, isStageReady, syncBarrier?.active, syncBarrier?.released, syncBarrier?.barrierOpenedAt, syncBarrier?.timeoutMs, cycleKey])

  // Effect 2: Cycle iconic coordinates ticker during Phase 1 loading
  useEffect(() => {
    if (!visible || phase !== 'loading' || reduceMotion) return
    const coordTimer = setInterval(() => {
      setCoordIdx(prev => (prev + 1) % ICONIC_COORDS.length)
    }, 140)
    return () => clearInterval(coordTimer)
  }, [visible, phase, reduceMotion])

  // Effect 3: Gate transition from Phase 1 ('loading') -> Phase 2 ('countdown') strictly after isStageReady
  useEffect(() => {
    if (!visible || phase !== 'loading' || !isStageReady) return
    if (syncBarrier?.active && !syncBarrier.released) return
    const minLoadingMs = syncBarrier?.released ? 0 : continueFromLobby || reduceMotion ? 100 : 220
    const elapsed = Date.now() - mountedAtRef.current
    const waitMs = Math.max(0, minLoadingMs - elapsed)
    const gateTimer = setTimeout(() => {
      const goTarget = targetGoAtMsRef.current
      if (
        syncBarrier?.released &&
        typeof goTarget === 'number' &&
        Number.isFinite(goTarget) &&
        goTarget - Date.now() < 450
      ) {
        setLateGoOnly(true)
        setSyncedTiming({ stepMs: countdownStepMs, holdMs: 360 })
        setPhase('countdown')
        return
      }
      setLateGoOnly(false)
      const timing = computeCountdownTiming(
        goTarget,
        countdownStepMs,
        goHoldMs,
        Boolean(reduceMotion)
      )
      setSyncedTiming(timing)
      setPhase('countdown')
    }, waitMs)
    return () => clearTimeout(gateTimer)
  }, [visible, phase, isStageReady, syncBarrier?.active, syncBarrier?.released, continueFromLobby, reduceMotion, countdownStepMs, goHoldMs])

  // Effect 4: Run 3 -> 2 -> 1 -> GO countdown (or instant GO hold on late release) and invoke onCountdownComplete
  useEffect(() => {
    if (!visible || phase !== 'countdown') return
    const playTick = (stepKey: string, isGo: boolean) => {
      const sfxKey = `${cycleKey}:${stepKey}`
      if (countdownSfxKeyRef.current === sfxKey) return
      countdownSfxKeyRef.current = sfxKey
      geoSfx.raceCountdownTick(isGo)
    }

    if (lateGoOnly) {
      setCountdownStep('GO')
      playTick('GO', true)
      const lateTimer = setTimeout(() => {
        onCountdownCompleteRef.current?.()
      }, 360)
      return () => clearTimeout(lateTimer)
    }

    const stepMs = effectiveStepMs
    const holdMs = effectiveGoHoldMs

    setCountdownStep(3)
    playTick('3', false)

    const timers: Array<ReturnType<typeof setTimeout>> = [
      setTimeout(() => {
        setCountdownStep(2)
        playTick('2', false)
      }, stepMs),
      setTimeout(() => {
        setCountdownStep(1)
        playTick('1', false)
      }, stepMs * 2),
      setTimeout(() => {
        setCountdownStep('GO')
        playTick('GO', true)
      }, stepMs * 3),
      setTimeout(() => {
        onCountdownCompleteRef.current?.()
      }, stepMs * 3 + holdMs),
    ]

    return () => {
      timers.forEach(t => clearTimeout(t))
    }
  }, [visible, phase, cycleKey, lateGoOnly, effectiveStepMs, effectiveGoHoldMs])

  const isCountdown = phase === 'countdown'
  const isWaitingForPlayers = Boolean(isStageReady && syncBarrier?.active && !syncBarrier.released)
  const missingPlayersCount = syncBarrier
    ? Math.max(0, syncBarrier.totalExpected - syncBarrier.readyCount)
    : 0
  const readyProgressPct =
    syncBarrier && syncBarrier.totalExpected > 0
      ? Math.max(0, Math.min(100, Math.round((syncBarrier.readyCount / syncBarrier.totalExpected) * 100)))
      : 0
  const sortedSyncPlayers = syncBarrier?.players
    ? [...syncBarrier.players].sort((a, b) => {
        if (a.ready !== b.ready) return a.ready ? -1 : 1
        const aMe = Boolean(syncBarrier.myPlayerId && a.playerId === syncBarrier.myPlayerId)
        const bMe = Boolean(syncBarrier.myPlayerId && b.playerId === syncBarrier.myPlayerId)
        if (aMe !== bMe) return aMe ? -1 : 1
        return String(a.playerName || '').localeCompare(String(b.playerName || ''), 'pt-BR')
      })
    : []
  const resolvedExitLabel = exitLabel || (isCountdown ? 'Sair' : 'Cancelar')
  const stepTheme = (finalFlag ? COUNTDOWN_STEP_THEMES.final : COUNTDOWN_STEP_THEMES.normal)[countdownStep]
  const stepHype = countdownStep === 'GO' && isGlobalRace ? 'Boa corrida!' : stepTheme.hype

  const backdropStyle = isGlobalRace
    ? 'bg-[radial-gradient(circle_at_50%_42%,rgba(14,165,233,0.36),rgba(16,185,129,0.22)_40%,rgba(2,6,23,0.985)_84%)]'
    : finalFlag
      ? 'bg-[radial-gradient(circle_at_50%_42%,rgba(245,158,11,0.34),rgba(134,25,143,0.3)_38%,rgba(2,6,23,0.985)_82%)]'
      : 'bg-[radial-gradient(circle_at_50%_42%,rgba(6,182,212,0.34),rgba(16,185,129,0.2)_38%,rgba(2,6,23,0.985)_82%)]'

  const loadingEyebrowIcon = isWaitingForPlayers ? '👥' : modeEmoji || '🛰️'
  const loadingEyebrowLabel = isWaitingForPlayers
    ? `Sincronizando · ${modeName}`
    : `Carregando · ${modeName}`
  const countdownEyebrowIcon = isGlobalRace ? '🏁' : finalFlag ? '🔥' : modeEmoji || (isNextRound ? '✈️' : '🚀')
  const countdownEyebrowLabel = isGlobalRace
    ? `Largada · ${modeName}`
    : finalFlag
      ? `Rodada Final · ${modeName}`
      : `Prepare-se · ${modeName}`

  const roundWatermark = countdownStep === 'GO' ? 'GO' : String(Math.max(1, roundNumber)).padStart(2, '0')
  const displayLoadingStatus = isWaitingForPlayers
    ? 'Seu cenário está pronto! A rodada começará junta para todos assim que os demais carregarem.'
    : statusLabel ||
      (is360Mode
        ? 'Sincronizando cenário 360° — a contagem começa assim que tudo carregar!'
        : 'Sincronizando cenário e mapa — a contagem começa assim que tudo carregar!')

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={instantEnter ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.1 }}
          transition={{ duration: reduceMotion ? 0.14 : 0.3, ease: [0.22, 1, 0.36, 1] }}
          className={`fixed inset-0 z-[95] flex items-center justify-center overflow-hidden bg-[#020617] ${backdropStyle}`}
        >
          {isCountdown ? (
            <span className="sr-only">
              {`Rodada ${roundNumber}${isUnlimited ? '' : ` de ${totalRounds}`}. ${
                countdownStep === 'GO' ? 'Vai!' : `Começando em ${countdownStep}`
              }`}
            </span>
          ) : (
            <progress aria-label="Carregando cenário e mapa da rodada" className="sr-only" />
          )}

          {/* Perspective Coordinate Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.14]"
            style={{
              contain: 'strict',
              backgroundImage: finalFlag
                ? 'linear-gradient(to right, rgba(251,191,36,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(232,121,249,0.38) 1px, transparent 1px)'
                : 'linear-gradient(to right, rgba(34,211,238,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.4) 1px, transparent 1px)',
              backgroundSize: '56px 56px',
              maskImage: 'radial-gradient(circle at 50% 48%, black 18%, transparent 76%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 48%, black 18%, transparent 76%)',
            }}
          />

          {/* Ambient Aurora Glow Layer (zero GPU filter blur pass) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              contain: 'strict',
              backgroundImage: finalFlag
                ? 'radial-gradient(circle at 12% 12%, rgba(245,158,11,0.22), transparent 36%), radial-gradient(circle at 88% 88%, rgba(217,70,239,0.2), transparent 38%), radial-gradient(circle at 50% 50%, rgba(234,179,8,0.14), transparent 44%)'
                : 'radial-gradient(circle at 12% 12%, rgba(6,182,212,0.22), transparent 36%), radial-gradient(circle at 88% 88%, rgba(16,185,129,0.2), transparent 38%), radial-gradient(circle at 50% 50%, rgba(139,92,246,0.14), transparent 44%)',
            }}
          />

          {/* 16-Streak Hyperspace Warp Tunnel */}
          {!reduceMotion && (
            <div
              aria-hidden="true"
              style={{ contain: 'strict' }}
              className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              {WARP_STREAKS.map(s => (
                <div
                  key={s.id}
                  className="absolute origin-left"
                  style={{
                    transform: `rotate(${s.angle}deg) translateX(${s.radius}px)`,
                    opacity: s.opacity,
                  }}
                >
                  <div
                    className={`geo-warp-streak h-[2px] rounded-full ${
                      finalFlag
                        ? s.id % 3 === 0
                          ? 'bg-gradient-to-r from-transparent via-yellow-200 to-amber-400'
                          : 'bg-gradient-to-r from-transparent via-amber-300 to-fuchsia-400'
                        : s.id % 3 === 0
                          ? 'bg-gradient-to-r from-transparent via-violet-300 to-cyan-300'
                          : 'bg-gradient-to-r from-transparent via-cyan-300 to-emerald-300'
                    }`}
                    style={{
                      width: `${s.width}px`,
                      animationDelay: `${s.delay}s`,
                    }}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Top Cinema Letterbox HUD */}
          <motion.div
            initial={reduceMotion || instantEnter ? { scaleY: 1, opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'top' }}
            className="absolute top-0 inset-x-0 z-20 pt-[max(46px,calc(env(safe-area-inset-top,0px)+8px))] sm:pt-0 bg-slate-950/92 border-b border-white/10"
          >
            <div className="h-10 sm:h-11 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {onExit && (
                <>
                  <button
                    type="button"
                    onClick={onExit}
                    disabled={exiting}
                    aria-label={exiting ? 'Saindo...' : `${resolvedExitLabel} e voltar ao lobby`}
                    className="inline-flex items-center gap-1.5 min-h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] active:bg-white/[0.18] border border-white/12 hover:border-white/25 font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400"
                  >
                    {exiting ? (
                      <Loader2 size={12} aria-hidden="true" className="animate-spin" />
                    ) : (
                      <ArrowLeft size={12} aria-hidden="true" />
                    )}
                    <span>{exiting ? 'Saindo' : resolvedExitLabel}</span>
                  </button>
                  <span aria-hidden="true" className="h-3.5 w-px bg-white/15 shrink-0" />
                </>
              )}
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    finalFlag
                      ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.9)]'
                      : 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]'
                  }`}
                />
                <span className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-slate-200 truncate">
                  {is360Mode ? 'SAT-LINK 360° // IMPACTO - GEO' : 'SAT-LINK // IMPACTO - GEO'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 font-mono text-[10px] sm:text-[11px] font-black tabular-nums shrink-0">
              {isCountdown ? (
                <span className={finalFlag ? 'text-amber-300' : 'text-emerald-300'}>
                  🎯 ALVO TRAVADO
                </span>
              ) : isWaitingForPlayers && syncBarrier ? (
                <span className="text-amber-300">
                  {syncBarrier.readyCount}/{syncBarrier.totalExpected} PRONTOS
                </span>
              ) : (
                <span className={finalFlag ? 'text-amber-200/90' : 'text-cyan-200/90'}>
                  {reduceMotion ? 'SINCRONIZANDO...' : ICONIC_COORDS[coordIdx]}
                </span>
              )}
            </div>
            </div>
          </motion.div>

          {/* Bottom Cinema Letterbox HUD */}
          <motion.div
            initial={reduceMotion || instantEnter ? { scaleY: 1, opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'bottom' }}
            className="absolute bottom-0 inset-x-0 z-20 pb-[max(10px,env(safe-area-inset-bottom,0px))] sm:pb-0 bg-slate-950/92 border-t border-white/10"
          >
            <div className="h-10 sm:h-11 px-3.5 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2.5 font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em] text-slate-300 min-w-0 truncate">
              <span className="truncate">MODO · {modeName.toUpperCase()}</span>
              <span className="text-slate-600">|</span>
              <span className={finalFlag ? 'text-amber-300' : 'text-cyan-300'}>
                {!isCountdown
                  ? 'PREPARANDO'
                  : isUnlimited
                    ? `R${roundNumber} · ∞`
                    : `R${roundNumber}/${totalRounds}`}
              </span>
            </div>

            {onSkip && isCountdown ? (
              <button
                type="button"
                onClick={onSkip}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 font-mono text-[10px] font-black uppercase tracking-wider text-slate-200 hover:text-white transition cursor-pointer shrink-0"
              >
                Pular (Esc)
              </button>
            ) : (
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400 shrink-0">
                {!isCountdown
                  ? isWaitingForPlayers
                    ? 'AGUARDANDO...'
                    : 'CARREGANDO...'
                  : countdownStep === 'GO'
                    ? 'VAI!'
                    : 'PREPARE-SE'}
              </span>
            )}
            </div>
          </motion.div>

          {/* Oversized Kinetic Round Numeral Watermark — revealed dramatically in Phase 2 */}
          {isCountdown && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              <span
                className={`font-black play-display text-[13rem] sm:text-[21rem] leading-none tracking-tighter opacity-[0.065] ${
                  finalFlag ? 'text-amber-200' : 'text-cyan-200'
                }`}
              >
                {roundWatermark}
              </span>
            </div>
          )}

          {/* Per-step Expanding Shockwave Ring during Phase 2 Countdown */}
          {isCountdown && !reduceMotion && (
            <div
              key={`shock-${cycleKey}-${countdownStep}`}
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 flex items-center justify-center z-[5]"
            >
              <motion.div
                initial={{ scale: 0.35, opacity: 0.78 }}
                animate={{ scale: countdownStep === 'GO' ? 3.2 : 2.5, opacity: 0 }}
                transition={{ duration: 0.72, ease: 'easeOut' }}
                className="w-52 h-52 rounded-full border-2"
                style={{
                  borderColor: stepTheme.accent,
                  boxShadow: `0 0 56px ${stepTheme.glow}`,
                }}
              />
            </div>
          )}

          {/* Floating Telemetry Sparks */}
          {!reduceMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              {TELEMETRY_DOTS.map(dot => (
                <span
                  key={dot.id}
                  className={`geo-float-spark absolute w-1.5 h-1.5 rounded-full ${
                    finalFlag
                      ? 'bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.9)]'
                      : 'bg-cyan-300 shadow-[0_0_10px_rgba(34,211,238,0.9)]'
                  }`}
                  style={
                    {
                      left: dot.left,
                      top: dot.top,
                      animationDelay: dot.delay,
                      '--tx': dot.tx,
                      '--ty': dot.ty,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          {/* Main Centerpiece Content — Smooth 2-Phase Transition */}
          <AnimatePresence mode="wait">
            {!isCountdown ? (
              <motion.div
                key="loading"
                initial={reduceMotion || instantEnter ? { scale: 1, y: 0, opacity: 1 } : { scale: 0.9, y: 18, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { scale: 0.94, y: -14, opacity: 0 }}
                transition={{ duration: reduceMotion ? 0.12 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="relative z-10 text-center flex flex-col items-center gap-4 sm:gap-5 px-6 max-w-2xl w-full pt-[92px] pb-[64px] sm:py-14"
              >
                {/* Glowing Loading Eyebrow Pill with Sheen */}
                <div
                  className={`relative overflow-hidden inline-flex items-center gap-2 px-4 py-1.5 rounded-full border backdrop-blur-md shadow-xl text-[11px] font-black uppercase tracking-[0.22em] ${
                    finalFlag
                      ? 'bg-amber-950/70 border-amber-400/60 text-amber-200 shadow-[0_0_28px_rgba(245,158,11,0.3)]'
                      : 'bg-slate-950/75 border-cyan-400/50 text-cyan-200 shadow-[0_0_28px_rgba(34,211,238,0.28)]'
                  }`}
                >
                  <span>{loadingEyebrowIcon}</span>
                  <span>{loadingEyebrowLabel}</span>
                  <span
                    aria-hidden="true"
                    className="geo-text-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                  />
                </div>

                {/* 3D Holographic Wireframe Globe + Dual Gyroscope + Banking Jet */}
                <div
                  className="relative w-40 h-40 sm:w-48 sm:h-48 flex items-center justify-center"
                  style={{ perspective: '800px' }}
                >
                  <div
                    aria-hidden="true"
                    className={`geo-pulse-ring absolute inset-2 rounded-full border-2 ${
                      finalFlag ? 'border-amber-400/60' : 'border-cyan-400/60'
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className={`geo-pulse-ring absolute inset-2 rounded-full border ${
                      finalFlag ? 'border-fuchsia-400/45' : 'border-emerald-400/45'
                    }`}
                    style={{ animationDelay: '0.85s' }}
                  />
                  <div
                    aria-hidden="true"
                    className={`geo-gyro-ring-a absolute inset-1 rounded-full border-2 ${
                      finalFlag ? 'border-amber-300/60' : 'border-cyan-300/60'
                    }`}
                    style={{ transformStyle: 'preserve-3d' }}
                  >
                    <span
                      className={`absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full ${
                        finalFlag
                          ? 'bg-yellow-200 shadow-[0_0_16px_rgba(253,224,71,0.95)]'
                          : 'bg-cyan-200 shadow-[0_0_16px_rgba(165,243,252,0.95)]'
                      }`}
                    />
                  </div>
                  <div
                    aria-hidden="true"
                    className={`geo-gyro-ring-b absolute inset-4 rounded-full border-2 border-dashed ${
                      finalFlag ? 'border-fuchsia-300/60' : 'border-emerald-300/60'
                    }`}
                    style={{ transformStyle: 'preserve-3d' }}
                  >
                    <span
                      className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full ${
                        finalFlag
                          ? 'bg-fuchsia-300 shadow-[0_0_14px_rgba(240,171,252,0.95)]'
                          : 'bg-emerald-300 shadow-[0_0_14px_rgba(110,231,183,0.95)]'
                      }`}
                    />
                  </div>

                  <svg
                    aria-hidden="true"
                    viewBox="0 0 160 160"
                    className="relative z-[2] w-28 h-28 sm:w-32 sm:h-32 overflow-visible drop-shadow-[0_0_24px_rgba(34,211,238,0.45)]"
                  >
                    <defs>
                      <radialGradient id="geo-holo-fill" cx="38%" cy="32%" r="68%">
                        <stop offset="0%" stopColor={finalFlag ? '#fbbf24' : '#22d3ee'} stopOpacity="0.32" />
                        <stop offset="60%" stopColor={finalFlag ? '#701a75' : '#0f172a'} stopOpacity="0.7" />
                        <stop offset="100%" stopColor="#020617" stopOpacity="0.92" />
                      </radialGradient>
                      <linearGradient id="geo-contrail-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor={finalFlag ? '#f59e0b' : '#22d3ee'} stopOpacity="0" />
                        <stop offset="100%" stopColor={finalFlag ? '#fde047' : '#6ee7b7'} stopOpacity="0.9" />
                      </linearGradient>
                      <clipPath id="geo-globe-clip">
                        <circle cx="80" cy="80" r="62" />
                      </clipPath>
                    </defs>

                    <circle
                      cx="80"
                      cy="80"
                      r="62"
                      fill="url(#geo-holo-fill)"
                      stroke={finalFlag ? 'rgba(251,191,36,0.75)' : 'rgba(34,211,238,0.75)'}
                      strokeWidth="1.5"
                    />

                    <g clipPath="url(#geo-globe-clip)" opacity="0.55">
                      <ellipse cx="80" cy="80" rx="62" ry="18" fill="none" stroke={finalFlag ? '#fde68a' : '#67e8f9'} strokeWidth="1" />
                      <ellipse cx="80" cy="52" rx="54" ry="10" fill="none" stroke={finalFlag ? '#fcd34d' : '#38bdf8'} strokeWidth="0.8" />
                      <ellipse cx="80" cy="108" rx="54" ry="10" fill="none" stroke={finalFlag ? '#fcd34d' : '#38bdf8'} strokeWidth="0.8" />
                      <g className="geo-globe-drift">
                        <ellipse cx="80" cy="80" rx="18" ry="62" fill="none" stroke={finalFlag ? '#f0abfc' : '#6ee7b7'} strokeWidth="0.9" />
                        <ellipse cx="80" cy="80" rx="40" ry="62" fill="none" stroke={finalFlag ? '#fbbf24' : '#22d3ee'} strokeWidth="0.9" />
                        <line x1="80" y1="18" x2="80" y2="142" stroke={finalFlag ? '#fde68a' : '#67e8f9'} strokeWidth="0.8" />
                      </g>
                    </g>

                    <path
                      d="M 32 112 Q 52 56 108 42"
                      fill="none"
                      stroke="url(#geo-contrail-grad)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeDasharray="4 4"
                    />

                    <circle
                      cx="108"
                      cy="42"
                      r="6"
                      fill="none"
                      stroke={finalFlag ? '#fde047' : '#34d399'}
                      strokeWidth="2"
                      className="geo-beacon-ping"
                    />
                    <circle
                      cx="108"
                      cy="42"
                      r="3.8"
                      fill={finalFlag ? '#fde047' : '#6ee7b7'}
                      stroke="#020617"
                      strokeWidth="1.2"
                    />
                  </svg>

                  <div
                    className={`absolute z-10 w-14 h-14 sm:w-18 sm:h-18 rounded-full border-2 flex items-center justify-center backdrop-blur-md ${
                      finalFlag
                        ? 'bg-amber-500/20 border-amber-300/80 shadow-[0_0_48px_rgba(245,158,11,0.7)]'
                        : 'bg-cyan-500/20 border-cyan-300/80 shadow-[0_0_48px_rgba(34,211,238,0.65)]'
                    }`}
                  >
                    <Plane
                      size={30}
                      className={`geo-jet-orbit ${finalFlag ? 'text-amber-100' : 'text-cyan-50'}`}
                    />
                  </div>
                </div>

                {/* Loading / Waiting Headline */}
                <h2
                  className={`text-3xl sm:text-5xl font-black play-display tracking-tight bg-clip-text text-transparent drop-shadow-[0_6px_28px_rgba(34,211,238,0.28)] ${
                    isWaitingForPlayers
                      ? 'bg-gradient-to-r from-amber-200 via-white to-cyan-200'
                      : finalFlag
                        ? 'bg-gradient-to-r from-yellow-200 via-amber-300 to-fuchsia-300'
                        : 'bg-gradient-to-r from-cyan-200 via-white to-emerald-200'
                  }`}
                >
                  {isWaitingForPlayers
                    ? missingPlayersCount === 1
                      ? 'Aguardando jogador...'
                      : 'Aguardando jogadores...'
                    : 'Carregando...'}
                </h2>

                {/* Progress Bar (proportional during player sync barrier) & Live Status Label */}
                <div className="w-full max-w-xs space-y-2.5">
                  <div className="relative h-2 rounded-full bg-slate-900/90 border border-white/15 overflow-hidden shadow-inner">
                    {isWaitingForPlayers && syncBarrier ? (
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-cyan-300 to-emerald-300 transition-[width] duration-300 ease-out"
                        style={{ width: `${Math.max(8, readyProgressPct)}%` }}
                      />
                    ) : (
                      <div
                        className={`h-full w-full ${
                          finalFlag
                            ? 'bg-gradient-to-r from-amber-500/45 via-yellow-300/75 to-fuchsia-500/45'
                            : 'bg-gradient-to-r from-cyan-500/45 via-emerald-300/75 to-indigo-500/45'
                        }`}
                      />
                    )}
                    <div
                      aria-hidden="true"
                      className="geo-beam-sweep absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent"
                    />
                  </div>
                  <p className="text-xs font-bold text-slate-300 tracking-wide leading-relaxed">
                    {displayLoadingStatus}
                  </p>
                  {isWaitingForPlayers && autoStartSecLeft !== null && (
                    <p className="text-[11px] font-bold text-amber-200/90 tabular-nums">
                      Início automático em {autoStartSecLeft}s
                    </p>
                  )}
                  {isWaitingForPlayers && syncBarrier?.realtimeStatus === 'reconnecting' && (
                    <p className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200">
                      <Loader2 size={10} className="animate-spin" />
                      Reconectando tempo real...
                    </p>
                  )}
                </div>

                {/* Compact Readiness Pills + Per-Player Sync Strip */}
                {(mediaReady !== undefined || syncBarrier?.active) && (
                  <div className="flex flex-col items-center gap-2.5 pt-0.5 w-full max-w-md">
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {mediaReady !== undefined && (
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black transition-colors ${
                            mediaReady
                              ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                              : 'bg-slate-950/75 border-white/15 text-slate-300'
                          }`}
                        >
                          {mediaReady ? (
                            <Check size={12} className="text-emerald-300" />
                          ) : (
                            <Loader2 size={12} className="animate-spin text-cyan-300" />
                          )}
                          <span>{is360Mode ? 'Street View 360°' : 'Cenário'}</span>
                        </span>
                      )}
                      {mediaReady !== undefined && showMapReadiness && (
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black transition-colors ${
                            mapReady
                              ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                              : 'bg-slate-950/75 border-white/15 text-slate-300'
                          }`}
                        >
                          {mapReady ? (
                            <Check size={12} className="text-emerald-300" />
                          ) : (
                            <Loader2 size={12} className="animate-spin text-cyan-300" />
                          )}
                          <span>Mapa</span>
                        </span>
                      )}
                      {syncBarrier?.active && (
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black tabular-nums transition-colors ${
                            syncBarrier.released
                              ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100'
                              : 'bg-amber-500/18 border-amber-400/50 text-amber-100'
                          }`}
                        >
                          <span>👥 {syncBarrier.readyCount}/{syncBarrier.totalExpected} prontos</span>
                        </span>
                      )}
                    </div>

                    {syncBarrier?.active && sortedSyncPlayers.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        {sortedSyncPlayers.map(p => {
                          const isMe = Boolean(syncBarrier.myPlayerId && p.playerId === syncBarrier.myPlayerId)
                          return (
                            <span
                              key={p.playerId}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10.5px] font-bold transition-colors ${
                                p.ready
                                  ? 'bg-emerald-500/18 border-emerald-400/55 text-emerald-100'
                                  : 'bg-slate-950/85 border-amber-400/35 text-amber-100'
                              }`}
                            >
                              {p.ready ? (
                                <Check size={11} className="text-emerald-300 shrink-0" />
                              ) : (
                                <Loader2 size={11} className="animate-spin text-amber-300 shrink-0" />
                              )}
                              <span className="truncate max-w-[110px]">
                                {String(p.playerName || 'Jogador').split(' ')[0]}
                              </span>
                              {isMe && (
                                <span className="text-[9px] font-black uppercase tracking-wider opacity-85">
                                  (Você)
                                </span>
                              )}
                            </span>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.div
                key="countdown"
                initial={reduceMotion ? { opacity: 0 } : { scale: 0.9, y: 18, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { scale: 1.06, opacity: 0 }}
                transition={
                  reduceMotion
                    ? { duration: 0.12 }
                    : { type: 'spring', stiffness: 320, damping: 24, mass: 0.9 }
                }
                className="relative z-10 text-center flex flex-col items-center gap-3 sm:gap-4 px-6 max-w-2xl w-full py-12"
              >
                {/* Eyebrow Pill */}
                <div
                  className={`relative overflow-hidden inline-flex items-center gap-2 px-4 py-1.5 rounded-full border backdrop-blur-md shadow-xl text-[11px] font-black uppercase tracking-[0.22em] ${
                    finalFlag
                      ? 'bg-amber-950/70 border-amber-400/60 text-amber-200 shadow-[0_0_28px_rgba(245,158,11,0.3)]'
                      : 'bg-slate-950/75 border-cyan-400/50 text-cyan-200 shadow-[0_0_28px_rgba(34,211,238,0.28)]'
                  }`}
                >
                  <span>{countdownEyebrowIcon}</span>
                  <span>{countdownEyebrowLabel}</span>
                  <span
                    aria-hidden="true"
                    className="geo-text-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                  />
                </div>

                {/* Prominent Round / Question Number Headline */}
                <div className={`space-y-1.5 ${reduceMotion ? '' : 'geo-title-pop'}`}>
                  <h2
                    className={`text-3xl sm:text-5xl font-black play-display tracking-tight bg-clip-text text-transparent drop-shadow-[0_6px_28px_rgba(34,211,238,0.28)] ${
                      isGlobalRace
                        ? 'bg-gradient-to-r from-sky-200 via-white to-emerald-200'
                        : finalFlag
                          ? 'bg-gradient-to-r from-yellow-200 via-amber-300 to-fuchsia-300'
                          : 'bg-gradient-to-r from-cyan-200 via-white to-emerald-200'
                    }`}
                  >
                    {isUnlimited
                      ? `Rodada ${roundNumber}`
                      : `Rodada ${roundNumber} de ${totalRounds}`}
                  </h2>
                  {finalFlag && (
                    <p className="text-[11px] font-black uppercase tracking-[0.28em] text-amber-300">
                      ★ Última Chance · Valendo Tudo ★
                    </p>
                  )}
                </div>

                {/* Visual Expedition Flight Path Tracker */}
                {!isUnlimited && totalRounds > 1 && totalRounds <= 12 && (
                  <div className="flex items-center justify-center gap-0">
                    {Array.from({ length: totalRounds }, (_, i) => {
                      const num = i + 1
                      const isPast = num < roundNumber
                      const isCurrent = num === roundNumber
                      return (
                        <React.Fragment key={num}>
                          {i > 0 && (
                            <div
                              className={`h-0.5 w-6 sm:w-8 transition-colors ${
                                isPast || isCurrent
                                  ? finalFlag && isCurrent
                                    ? 'bg-gradient-to-r from-emerald-400 to-amber-300'
                                    : 'bg-gradient-to-r from-emerald-400 to-cyan-300'
                                  : 'bg-white/15'
                              }`}
                            />
                          )}
                          <div
                            className={`relative w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-[11px] font-black tabular-nums border transition-all ${
                              isCurrent
                                ? finalFlag
                                  ? 'bg-amber-400 text-slate-950 border-white scale-110 shadow-[0_0_24px_rgba(251,191,36,0.9)]'
                                  : 'bg-cyan-300 text-slate-950 border-white scale-110 shadow-[0_0_24px_rgba(34,211,238,0.9)]'
                                : isPast
                                  ? 'bg-emerald-500/30 border-emerald-400/70 text-emerald-200'
                                  : 'bg-white/8 border-white/20 text-slate-400'
                            }`}
                          >
                            {isCurrent ? <Compass size={13} /> : num}
                          </div>
                        </React.Fragment>
                      )
                    })}
                  </div>
                )}

                {/* Orbital Countdown Reactor (3 -> 2 -> 1 -> VAI!) */}
                <div className="relative w-36 h-36 sm:w-44 sm:h-44 flex items-center justify-center my-0.5">
                  {!reduceMotion && (
                    <div
                      aria-hidden="true"
                      className="geo-orbit-spin absolute inset-0 rounded-full border-2 border-dashed opacity-70 transition-colors duration-300"
                      style={{ borderColor: stepTheme.accent }}
                    />
                  )}

                  <svg
                    aria-hidden="true"
                    viewBox="0 0 200 200"
                    className="absolute inset-1.5 w-[calc(100%-0.75rem)] h-[calc(100%-0.75rem)] -rotate-90"
                  >
                    <circle
                      cx="100"
                      cy="100"
                      r={COUNTDOWN_RING_RADIUS}
                      fill="rgba(8, 13, 33, 0.85)"
                      stroke="rgba(255, 255, 255, 0.12)"
                      strokeWidth="8"
                    />
                    <motion.circle
                      key={`geo-cd-ring-${cycleKey}`}
                      cx="100"
                      cy="100"
                      r={COUNTDOWN_RING_RADIUS}
                      fill="none"
                      stroke={stepTheme.accent}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={COUNTDOWN_RING_CIRCUMFERENCE}
                      initial={{ strokeDashoffset: 0 }}
                      animate={{ strokeDashoffset: COUNTDOWN_RING_CIRCUMFERENCE }}
                      transition={{
                        duration: (effectiveStepMs * 3) / 1000,
                        ease: 'linear',
                      }}
                      style={{
                        filter: `drop-shadow(0 0 12px ${stepTheme.glow})`,
                      }}
                    />
                  </svg>

                  <div className="relative z-10 flex items-center justify-center w-full h-full">
                    <div
                      aria-hidden="true"
                      className="absolute w-24 h-24 rounded-full blur-2xl opacity-45 transition-colors duration-300"
                      style={{ backgroundColor: stepTheme.accent }}
                    />
                    <AnimatePresence mode="popLayout">
                      {countdownStep !== 'GO' ? (
                        <motion.span
                          key={`geo-cd-digit-${cycleKey}-${countdownStep}`}
                          initial={reduceMotion ? { opacity: 0.7 } : { scale: 1.24, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          exit={reduceMotion ? { opacity: 0 } : { scale: 0.84, opacity: 0, transition: { duration: 0.08 } }}
                          transition={
                            reduceMotion
                              ? { duration: 0.12 }
                              : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
                          }
                          className="relative text-7xl sm:text-8xl font-black play-display tabular-nums leading-none text-white"
                          style={{
                            textShadow: `0 0 26px ${stepTheme.glow}, 0 0 10px ${stepTheme.accent}, 0 4px 14px rgba(0,0,0,0.75)`,
                          }}
                        >
                          {countdownStep}
                        </motion.span>
                      ) : (
                        <motion.span
                          key={`geo-cd-go-${cycleKey}`}
                          initial={reduceMotion ? { opacity: 0.7 } : { scale: 0.72, opacity: 0 }}
                          animate={{ scale: 1.04, opacity: 1 }}
                          exit={{ opacity: 0, transition: { duration: 0.1 } }}
                          transition={
                            reduceMotion
                              ? { duration: 0.12 }
                              : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                          }
                          className="relative text-4xl sm:text-5xl font-black play-display tracking-wide text-emerald-100"
                          style={{
                            textShadow: `0 0 26px ${stepTheme.glow}, 0 0 12px ${stepTheme.accent}, 0 4px 14px rgba(0,0,0,0.8)`,
                          }}
                        >
                          VAI!
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Hype Badge + Tagline */}
                <div className="space-y-1.5 flex flex-col items-center">
                  <motion.div
                    key={`geo-cd-hype-${countdownStep}`}
                    initial={reduceMotion ? { opacity: 0.7 } : { opacity: 0.4, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: 'easeOut' }}
                    className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-2xl border text-xs sm:text-sm font-black shadow-lg ${stepTheme.badgeCls}`}
                  >
                    <span>{stepHype}</span>
                  </motion.div>
                  <p className="text-xs sm:text-sm font-medium text-slate-200 max-w-md mx-auto leading-relaxed">
                    {tagline}
                  </p>
                </div>

                {/* Global Race Telemetry Pills */}
                {isGlobalRace && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {typeof totalTimeSec === 'number' && totalTimeSec > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/78 border border-sky-400/45 text-[11px] font-black text-sky-100 tabular-nums shadow-lg">
                        ⏱️ {formatMMSS(totalTimeSec)} Total
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/78 border border-emerald-400/45 text-[11px] font-black text-emerald-100 shadow-lg">
                      ♾️ Rodadas Ilimitadas
                    </span>
                    {participantsCount > 0 && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/78 border border-amber-400/45 text-[11px] font-black text-amber-100 tabular-nums shadow-lg">
                        👥 {participantsCount} Competidores
                      </span>
                    )}
                  </div>
                )}

                {/* Score & Special Event Badges */}
                {(totalScore > 0 || ev) && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {totalScore > 0 && (
                      <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-2xl bg-slate-950/75 border border-emerald-400/40 text-xs font-black text-emerald-200 tabular-nums shadow-lg">
                        <span>🏆 Placar atual:</span>
                        <span className="text-white">{totalScore.toLocaleString('pt-BR')} pts</span>
                      </div>
                    )}
                    {ev && (
                      <div className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-2xl border text-xs font-black shadow-lg ${ev.badgeClass}`}>
                        <span className="text-sm">{ev.emoji}</span>
                        <span>Evento: {ev.name} — {ev.tagline}</span>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export const GeoEventBanner: React.FC<{ eventId: GeoEventId | null }> = ({ eventId }) => {
  if (!eventId) return null
  const ev = GEOGUESS_EVENTS[eventId]
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`rounded-2xl border px-3.5 py-2 flex items-center justify-between gap-2 ${ev.badgeClass}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="text-lg shrink-0">{ev.emoji}</span>
        <div className="min-w-0">
          <p className="text-xs font-black leading-tight truncate">{ev.name}</p>
          <p className="text-[10px] opacity-85 truncate">{ev.tagline}</p>
        </div>
      </div>
      <Sparkles size={14} className="shrink-0 opacity-80" />
    </motion.div>
  )
}

export const GeoMomentOverlay: React.FC<{
  moments: GeoMomentId[]
  onDismiss: () => void
}> = ({ moments, onDismiss }) => {
  if (!moments || moments.length === 0) return null
  const primary = GEOGUESS_MOMENTS[moments[0]]
  if (!primary) return null
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, scale: 0.72, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: -16 }}
        transition={{ type: 'spring', stiffness: 260, damping: 20 }}
        onClick={onDismiss}
        className="fixed top-16 left-1/2 -translate-x-1/2 z-[85] cursor-pointer"
      >
        <div
          className="px-6 py-3.5 rounded-3xl bg-slate-950/92 border border-white/25 text-center backdrop-blur-xl shadow-2xl"
          style={{ boxShadow: `0 0 42px ${primary.glow}` }}
        >
          <div className="text-3xl mb-0.5">{primary.emoji}</div>
          <div
            className={`text-xl sm:text-2xl font-black tracking-wider bg-gradient-to-r ${primary.gradient} bg-clip-text text-transparent play-display`}
          >
            {primary.label}
          </div>
          <p className="text-[11px] font-bold text-slate-200">{primary.subtitle}</p>
          {moments.length > 1 && (
            <div className="mt-1.5 flex flex-wrap justify-center gap-1">
              {moments.slice(1).map(mId => (
                <span key={mId} className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-white font-bold">
                  {GEOGUESS_MOMENTS[mId]?.emoji} {GEOGUESS_MOMENTS[mId]?.label}
                </span>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  )
}

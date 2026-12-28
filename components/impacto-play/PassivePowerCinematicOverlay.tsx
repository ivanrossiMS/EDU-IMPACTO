'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import {
  PASSIVE_POWERS_CATALOG,
  type PassivePowerDefinition,
  type PassivePowerId,
} from '@/lib/impacto-play/passivePowers'
import {
  getPassivePowerDynamicCopy,
  type PassivePowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import {
  DEFAULT_PASSIVE_ANIMATION_MS,
  MAX_PASSIVE_ANIMATION_MS,
  MIN_PASSIVE_ANIMATION_MS,
} from '@/lib/impacto-play/playConfig'
import { playSfx } from '@/lib/impacto-play/soundEffects'

export interface PassiveVfxPayload {
  id: string
  passiveId: PassivePowerId
  headline?: string
  detail?: string
}

const DEFAULT_PASSIVE_BURST_MS = DEFAULT_PASSIVE_ANIMATION_MS

export function clampPassiveBurstDurationMs(value?: number | null): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return DEFAULT_PASSIVE_BURST_MS
  return Math.min(MAX_PASSIVE_ANIMATION_MS, Math.max(MIN_PASSIVE_ANIMATION_MS, Math.round(num)))
}

export function usePassivePowerVfx(configuredDurationMs?: number | null) {
  const effectiveDurationMs = clampPassiveBurstDurationMs(configuredDurationMs)

  const durationRef = useRef(effectiveDurationMs)
  durationRef.current = effectiveDurationMs

  const [queue, setQueue] = useState<PassiveVfxPayload[]>([])
  const [activeBurst, setActiveBurst] = useState<PassiveVfxPayload | null>(null)
  const [isPassiveAnimating, setIsPassiveAnimating] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const exitSafetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeBurstRef = useRef<PassiveVfxPayload | null>(null)
  const queueLengthRef = useRef(0)
  activeBurstRef.current = activeBurst
  queueLengthRef.current = queue.length

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    if (exitSafetyTimerRef.current) {
      clearTimeout(exitSafetyTimerRef.current)
      exitSafetyTimerRef.current = null
    }
  }, [])

  const resetPassiveVfx = useCallback(() => {
    clearTimer()
    activeBurstRef.current = null
    queueLengthRef.current = 0
    setQueue([])
    setActiveBurst(null)
    setIsPassiveAnimating(false)
  }, [clearTimer])

  useEffect(() => resetPassiveVfx, [resetPassiveVfx])

  const handlePassiveExitComplete = useCallback(() => {
    if (activeBurstRef.current || queueLengthRef.current > 0) return
    if (exitSafetyTimerRef.current) {
      clearTimeout(exitSafetyTimerRef.current)
      exitSafetyTimerRef.current = null
    }
    setIsPassiveAnimating(false)
  }, [])

  useEffect(() => {
    if (activeBurst || queue.length === 0) return
    const [next, ...rest] = queue
    activeBurstRef.current = next
    queueLengthRef.current = rest.length
    setQueue(rest)
    setActiveBurst(next)
    setIsPassiveAnimating(true)
    playSfx.passiveLegend(next.passiveId)
    clearTimer()
    const burstMs = durationRef.current
    timerRef.current = setTimeout(() => {
      activeBurstRef.current = null
      setActiveBurst(null)
    }, burstMs)
    exitSafetyTimerRef.current = setTimeout(() => {
      if (!activeBurstRef.current && queueLengthRef.current === 0) {
        setIsPassiveAnimating(false)
      }
    }, burstMs + 450)
  }, [activeBurst, queue, clearTimer])

  const triggerPassiveVfx = useCallback(
    (passiveId: PassivePowerId, options?: { headline?: string; detail?: string }) => {
      const uid = `${passiveId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setIsPassiveAnimating(true)
      setQueue(prev => {
        const nextQueue = [
          ...prev.slice(-3),
          {
            id: uid,
            passiveId,
            headline: options?.headline,
            detail: options?.detail,
          },
        ]
        queueLengthRef.current = nextQueue.length
        return nextQueue
      })
    },
    []
  )

  return {
    activePassiveBurst: activeBurst,
    passiveBurstDurationMs: effectiveDurationMs,
    isPassiveAnimating,
    handlePassiveExitComplete,
    triggerPassiveVfx,
    resetPassiveVfx,
  }
}

const RADIAL_RAYS = Array.from({ length: 14 }, (_, idx) => {
  const angle = ((idx * (360 / 14)) * Math.PI) / 180
  return {
    id: idx,
    dx: Math.round(Math.cos(angle) * 48),
    dy: Math.round(Math.sin(angle) * 48),
    deg: Math.round(idx * (360 / 14)),
  }
})

const COLUMN_PCTS = [6, 14, 23, 33, 44, 56, 67, 77, 86, 94]

const PassiveSignatureBackdrop: React.FC<{
  def: PassivePowerDefinition
  durationScale: number
}> = ({ def, durationScale }) => {
  const d = (s: number) => Number(Math.max(0.45, s * durationScale).toFixed(2))

  switch (def.id) {
    case 'zeus':
    case 'thor':
      return (
        <>
          <motion.div
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: [0, 0.85, 0], scale: 1.4 }}
            transition={{ duration: d(2.3), ease: 'easeOut' }}
            className="absolute inset-0"
            style={{
              background:
                'repeating-conic-gradient(from 0deg at 50% 50%, rgba(250,204,21,0.34) 0deg 4deg, transparent 4deg 16deg)',
              maskImage: 'radial-gradient(circle at center, transparent 14%, black 64%)',
              WebkitMaskImage: 'radial-gradient(circle at center, transparent 14%, black 64%)',
            }}
          />
          {['left-[6vw] sm:left-[12vw]', 'right-[6vw] sm:right-[12vw] -scale-x-100'].map((cls, i) => (
            <motion.svg
              key={i}
              viewBox="0 0 160 640"
              initial={{ opacity: 0, scaleY: 0.25 }}
              animate={{ opacity: [0, 1, 0.3, 0], scaleY: 1 }}
              transition={{ duration: d(1.35), delay: i * 0.09, ease: 'easeOut' }}
              className={`absolute inset-y-0 h-full w-32 sm:w-48 ${cls}`}
            >
              <polyline
                points="110,0 52,180 108,200 32,390 95,410 18,640"
                fill="none"
                stroke={def.id === 'thor' ? '#93c5fd' : '#fde047'}
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ filter: `drop-shadow(0 0 24px ${def.color})` }}
              />
            </motion.svg>
          ))}
          {def.id === 'thor' &&
            [0, 1, 2, 3, 4].map(orbIdx => (
              <motion.div
                key={orbIdx}
                initial={{ scale: 0.2, x: 0, y: 0, opacity: 0 }}
                animate={{
                  scale: [0.4, 1.35, 0.8],
                  x: `${(orbIdx - 2) * 16}vw`,
                  y: '-28vh',
                  opacity: [0, 1, 0],
                }}
                transition={{ duration: d(1.8), delay: orbIdx * 0.07, ease: 'easeOut' }}
                className="absolute text-3xl sm:text-4xl select-none"
                style={{ textShadow: '0 0 24px rgba(96,165,250,0.95)' }}
              >
                ⚡
              </motion.div>
            ))}
        </>
      )

    case 'poseidon':
    case 'kraken':
      return (
        <>
          {/* Oceanic / Abyssal surging rings */}
          {[0, 0.2, 0.4].map((delay, i) => (
            <motion.div
              key={i}
              initial={{ scale: 0.25, opacity: 0 }}
              animate={{ scale: 3.6, opacity: [0, 0.85, 0] }}
              transition={{ duration: d(2.1), delay: d(delay), ease: 'easeOut' }}
              className="absolute w-72 h-72 rounded-full border-4"
              style={{
                borderColor: i % 2 === 0 ? def.color : def.secondaryColor,
                boxShadow: `0 0 60px ${def.glowRgba}`,
              }}
            />
          ))}
          {/* Rising wave bands */}
          {[0, 1].map(idx => (
            <motion.div
              key={idx}
              initial={{ y: '40vh', opacity: 0 }}
              animate={{ y: '-25vh', opacity: [0, 0.65, 0] }}
              transition={{ duration: d(2.0), delay: idx * 0.16, ease: 'easeOut' }}
              className="absolute inset-x-0 bottom-0 h-52 blur-2xl"
              style={{
                background: `linear-gradient(180deg, transparent 0%, ${def.color}66 45%, ${def.secondaryColor}88 100%)`,
              }}
            />
          ))}
          {COLUMN_PCTS.map((leftPct, i) => (
            <motion.div
              key={i}
              initial={{ y: '105vh', opacity: 0, scale: 0.5 }}
              animate={{ y: '-12vh', opacity: [0, 1, 0], scale: 1.3 }}
              transition={{ duration: d(1.9 + (i % 3) * 0.2), delay: i * 0.05, ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ left: `${leftPct}%`, textShadow: `0 0 18px ${def.glowRgba}` }}
            >
              {def.id === 'kraken' ? (i % 2 === 0 ? '🐙' : '🟣') : i % 2 === 0 ? '🔱' : '🌊'}
            </motion.div>
          ))}
        </>
      )

    case 'fenix_passiva':
    case 'dragao_ancestral':
      return (
        <>
          <motion.svg
            viewBox="0 0 1000 600"
            initial={{ y: 120, scale: 0.6, opacity: 0 }}
            animate={{ y: -30, scale: 1.2, opacity: [0, 0.9, 0] }}
            transition={{ duration: d(2.35), ease: 'easeOut' }}
            className="absolute w-[96vw] max-w-5xl"
          >
            <path
              d="M500,360 C400,305 240,230 70,90 C125,215 215,305 340,350 C240,395 180,455 150,530 C275,475 385,435 500,400 C615,435 725,475 850,530 C820,455 760,395 660,350 C785,305 875,215 930,90 C760,230 600,305 500,360 Z"
              fill={`${def.color}33`}
              stroke={def.color}
              strokeWidth="4.5"
              style={{ filter: `drop-shadow(0 0 32px ${def.glowRgba})` }}
            />
          </motion.svg>
          {COLUMN_PCTS.map((leftPct, i) => (
            <motion.div
              key={i}
              initial={{ y: '108vh', opacity: 0, scale: 0.6 }}
              animate={{ y: '-12vh', opacity: [0, 1, 0], scale: 1.45 }}
              transition={{ duration: d(1.9 + (i % 3) * 0.2), delay: i * 0.05, ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ left: `${leftPct}%`, textShadow: `0 0 20px ${def.glowRgba}` }}
            >
              {def.id === 'dragao_ancestral' ? (i % 2 === 0 ? '🔥' : '🐲') : i % 2 === 0 ? '🔥' : '✨'}
            </motion.div>
          ))}
        </>
      )

    case 'cronos':
    case 'zero_absoluto':
      return (
        <>
          <motion.div
            initial={{ opacity: 0, scale: 1.15 }}
            animate={{ opacity: [0, 0.9, 0.25], scale: 1 }}
            transition={{ duration: d(2.3), ease: 'easeOut' }}
            className="absolute inset-0"
            style={{
              boxShadow: `inset 0 0 180px ${def.glowRgba}`,
              background: `radial-gradient(circle at center, transparent 40%, ${def.color}30 100%)`,
            }}
          />
          <motion.svg
            viewBox="0 0 400 400"
            initial={{ rotate: -60, scale: 0.55, opacity: 0 }}
            animate={{ rotate: 90, scale: 1.35, opacity: [0, 0.85, 0] }}
            transition={{ duration: d(2.4), ease: 'easeOut' }}
            className="absolute w-[78vmin] h-[78vmin]"
          >
            <circle cx="200" cy="200" r="180" fill="none" stroke={def.color} strokeWidth="4" strokeDasharray="16 10" />
            <circle cx="200" cy="200" r="134" fill="none" stroke={def.secondaryColor} strokeWidth="3" strokeDasharray="24 8" />
            <line x1="200" y1="200" x2="200" y2="66" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" />
            <line x1="200" y1="200" x2="292" y2="200" stroke={def.color} strokeWidth="4" strokeLinecap="round" />
          </motion.svg>
          {COLUMN_PCTS.map((leftPct, i) => (
            <motion.div
              key={i}
              initial={{ y: '-12vh', opacity: 0, rotate: 0 }}
              animate={{ y: '112vh', opacity: [0, 1, 0], rotate: i % 2 === 0 ? 180 : -180 }}
              transition={{ duration: d(2.0), delay: i * 0.05, ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ left: `${leftPct}%`, textShadow: `0 0 18px ${def.glowRgba}` }}
            >
              {def.id === 'zero_absoluto' ? (i % 2 === 0 ? '❄️' : '🧊') : i % 2 === 0 ? '⏳' : '✨'}
            </motion.div>
          ))}
        </>
      )

    case 'big_bang':
    case 'entidade_quantica':
      return (
        <>
          {/* Prismatic multi-spectrum rotating galaxy burst */}
          <motion.div
            initial={{ opacity: 0, scale: 0.2, rotate: 0 }}
            animate={{ opacity: [0, 0.95, 0], scale: 1.85, rotate: 120 }}
            transition={{ duration: d(2.4), ease: 'easeOut' }}
            className="absolute w-[145vmax] h-[145vmax]"
            style={{
              background:
                'repeating-conic-gradient(from 0deg, rgba(244,114,182,0.38) 0deg 8deg, rgba(34,211,238,0.32) 8deg 16deg, rgba(250,204,21,0.3) 16deg 24deg, transparent 24deg 36deg)',
              maskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
              WebkitMaskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
            }}
          />
          {RADIAL_RAYS.map((r, i) => (
            <motion.div
              key={r.id}
              initial={{ x: 0, y: 0, scale: 0.35, opacity: 0, rotate: 0 }}
              animate={{
                x: `${r.dx}vw`,
                y: `${r.dy}vh`,
                scale: 1.55,
                opacity: [0, 1, 0],
                rotate: r.deg + 160,
              }}
              transition={{ duration: d(2.0), delay: d((i % 3) * 0.06), ease: 'easeOut' }}
              className="absolute text-2xl sm:text-4xl select-none"
              style={{ textShadow: `0 0 24px ${def.glowRgba}` }}
            >
              {def.id === 'big_bang'
                ? i % 3 === 0
                  ? '🎇'
                  : i % 3 === 1
                    ? '💥'
                    : '🌟'
                : i % 2 === 0
                  ? '🦋'
                  : '✨'}
            </motion.div>
          ))}
        </>
      )

    case 'tesouro_pirata':
      return (
        <>
          {/* Rotating Golden Nautical Compass Rose */}
          <motion.svg
            viewBox="0 0 600 600"
            initial={{ scale: 0.4, opacity: 0, rotate: -35 }}
            animate={{ scale: 1.28, opacity: [0, 0.8, 0], rotate: 55 }}
            transition={{ duration: d(2.45), ease: 'easeOut' }}
            className="absolute w-[112vmin] h-[112vmin] pointer-events-none"
          >
            <circle cx="300" cy="300" r="245" fill="none" stroke="#facc15" strokeWidth="3.5" strokeDasharray="16 12" />
            <circle cx="300" cy="300" r="175" fill="none" stroke="#34d399" strokeWidth="2.5" strokeDasharray="8 14" />
            <polygon
              points="300,36 334,258 564,300 334,342 300,564 266,342 36,300 266,258"
              fill="rgba(250,204,21,0.18)"
              stroke="#fde047"
              strokeWidth="3.5"
              style={{ filter: 'drop-shadow(0 0 30px rgba(250,204,21,0.8))' }}
            />
          </motion.svg>

          {/* Animated Treasure Trail Curve */}
          <motion.svg
            viewBox="0 0 1000 500"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.92, 0] }}
            transition={{ duration: d(2.4), ease: 'easeInOut' }}
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <motion.path
              d="M90,390 C240,290 360,370 500,250 C640,130 760,210 890,115"
              fill="none"
              stroke="#fde047"
              strokeWidth="5"
              strokeDasharray="18 16"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: d(1.75), ease: 'easeInOut' }}
            />
          </motion.svg>

          {/* Shower of Gold Doubloons, Diamonds & Pirate Crowns */}
          {COLUMN_PCTS.map((leftPct, i) => (
            <motion.div
              key={i}
              initial={{ y: '-10vh', opacity: 0, rotate: -45, scale: 0.7 }}
              animate={{
                y: '108vh',
                opacity: [0, 1, 1, 0],
                rotate: i % 2 === 0 ? 320 : -320,
                scale: 1.4,
              }}
              transition={{ duration: d(2.0 + (i % 4) * 0.2), delay: d(i * 0.05), ease: 'easeIn' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ left: `${leftPct}%`, textShadow: '0 0 22px rgba(250,204,21,0.92)' }}
            >
              {i % 4 === 0 ? '🪙' : i % 4 === 1 ? '💎' : i % 4 === 2 ? '💰' : '🏴‍☠️'}
            </motion.div>
          ))}
        </>
      )

    default:
      // midas, horus, aquiles, merlin, milagre
      return (
        <>
          <motion.div
            initial={{ opacity: 0, scale: 0.5, rotate: -30 }}
            animate={{ opacity: [0, 0.85, 0], scale: 1.5, rotate: 65 }}
            transition={{ duration: d(2.35), ease: 'easeOut' }}
            className="absolute w-[135vmax] h-[135vmax]"
            style={{
              background: `repeating-conic-gradient(from 0deg, ${def.color}44 0deg 9deg, ${def.secondaryColor}22 9deg 18deg, transparent 18deg 32deg)`,
              maskImage: 'radial-gradient(circle, black 12%, transparent 64%)',
              WebkitMaskImage: 'radial-gradient(circle, black 12%, transparent 64%)',
            }}
          />
          {RADIAL_RAYS.map((r, i) => (
            <motion.div
              key={r.id}
              initial={{ x: 0, y: 0, scale: 0.4, opacity: 0, rotate: 0 }}
              animate={{
                x: `${r.dx}vw`,
                y: `${r.dy}vh`,
                scale: 1.45,
                opacity: [0, 1, 0],
                rotate: r.deg + 90,
              }}
              transition={{ duration: d(2.0), delay: d((i % 4) * 0.06), ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ textShadow: `0 0 20px ${def.glowRgba}` }}
            >
              {i % 2 === 0 ? def.emoji : '✨'}
            </motion.div>
          ))}
        </>
      )
  }
}

export const PassivePowerCinematicOverlay: React.FC<{
  burst: PassiveVfxPayload | null
  durationMs?: number
  passivePowerEffects?: Partial<PassivePowerEffectsConfig>
  onExitComplete?: () => void
}> = ({ burst, durationMs = DEFAULT_PASSIVE_BURST_MS, passivePowerEffects, onExitComplete }) => {
  const reducedMotion = Boolean(useReducedMotion())
  const def = burst ? PASSIVE_POWERS_CATALOG[burst.passiveId] : null
  const dynamicCopy = burst
    ? getPassivePowerDynamicCopy(burst.passiveId, passivePowerEffects)
    : null
  const durationScale = durationMs / DEFAULT_PASSIVE_BURST_MS
  const fuseS = Number(Math.max(0.75, (durationMs - 180) / 1000).toFixed(2))
  const overlayRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!burst) return
    overlayRef.current?.focus({ preventScroll: true })
  }, [burst])

  const blockOverlayEvent = useCallback((e: React.SyntheticEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  return (
    <AnimatePresence onExitComplete={onExitComplete}>
      {burst && def && (
        <motion.div
          ref={overlayRef}
          key={burst.id}
          role="alertdialog"
          aria-modal="true"
          aria-label={`Poder passivo ativado: ${burst.headline || def.heroTitle}`}
          tabIndex={-1}
          onClick={blockOverlayEvent}
          onPointerDown={blockOverlayEvent}
          onMouseDown={blockOverlayEvent}
          onTouchStart={blockOverlayEvent}
          onKeyDown={blockOverlayEvent}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
          aria-live="polite"
          className="fixed inset-0 z-[97] flex items-center justify-center pointer-events-auto cursor-wait select-none outline-none overflow-hidden p-4"
          style={{
            background: `radial-gradient(circle at 50% 48%, ${def.color}2e 0%, rgba(2,6,23,0.72) 78%)`,
          }}
        >
          {/* Widescreen Letterbox Cinema Bars */}
          {!reducedMotion && (
            <>
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                className="fixed top-0 inset-x-0 h-5 sm:h-9 bg-black/85 origin-top border-b border-amber-300/20"
              />
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.24, ease: 'easeOut' }}
                className="fixed bottom-0 inset-x-0 h-5 sm:h-9 bg-black/85 origin-bottom border-t border-amber-300/20"
              />
            </>
          )}

          {/* Edge-to-Edge Shockwave */}
          {!reducedMotion && (
            <motion.div
              initial={{ scale: 0.2, opacity: 0.92 }}
              animate={{ scale: 4.3, opacity: 0 }}
              transition={{ duration: 1.75 * durationScale, ease: 'easeOut' }}
              className="absolute w-72 h-72 rounded-full border-2"
              style={{
                borderColor: def.color,
                boxShadow: `0 0 90px 22px ${def.glowRgba}`,
              }}
            />
          )}

          {/* Bespoke Per-God / Per-Power Fullscreen Choreography */}
          {!reducedMotion && <PassiveSignatureBackdrop def={def} durationScale={durationScale} />}

          {/* Legendary Glassmorphic Emblem Card */}
          <motion.div
            initial={{ scale: reducedMotion ? 0.96 : 0.42, y: reducedMotion ? 0 : 48, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.88, y: reducedMotion ? 0 : -24, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 20 }}
            className="relative flex flex-col items-center gap-3 px-7 py-6 sm:px-11 sm:py-8 rounded-[2.25rem] border-2 bg-slate-950/92 backdrop-blur-2xl max-w-md w-full text-center overflow-hidden"
            style={{
              borderColor: def.color,
              boxShadow: `0 0 95px 18px ${def.glowRgba}, 0 30px 70px rgba(0, 0, 0, 0.88)`,
            }}
          >
            {/* Rotating legendary aura ring inside card */}
            {!reducedMotion && (
              <div
                aria-hidden="true"
                className="play-spin-slow absolute -top-24 w-80 h-80 rounded-full opacity-25 blur-xl pointer-events-none"
                style={{
                  background: `conic-gradient(from 0deg, ${def.color}, transparent, ${def.secondaryColor}, transparent, ${def.color})`,
                }}
              />
            )}

            <span
              className="relative z-10 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[10px] sm:text-[11px] font-black uppercase tracking-[0.24em] border bg-black/55"
              style={{ borderColor: `${def.color}aa`, color: def.color }}
            >
              <Sparkles size={11} />
              <span>Passivo Lendário • {def.kicker}</span>
            </span>

            <div className="relative z-10 flex items-center justify-center my-1">
              {!reducedMotion && (
                <div
                  className="play-spin-slow absolute w-28 h-28 rounded-full opacity-60"
                  style={{
                    background: `conic-gradient(from 0deg, transparent, ${def.color}, transparent, ${def.secondaryColor}, transparent)`,
                  }}
                />
              )}
              <motion.span
                className="relative z-10 text-7xl sm:text-8xl leading-none drop-shadow-2xl select-none"
                animate={
                  reducedMotion
                    ? undefined
                    : { y: [0, -14, 0, -5, 0], scale: [1, 1.18, 1, 1.06, 1], rotate: [0, -7, 6, 0] }
                }
                transition={{ duration: 1.05, ease: 'easeInOut' }}
              >
                {def.emoji}
              </motion.span>
            </div>

            <div
              className="relative z-10 text-2xl sm:text-3xl font-black uppercase tracking-wider play-display bg-clip-text text-transparent"
              style={{
                backgroundImage: `linear-gradient(135deg, #ffffff 0%, ${def.color} 55%, ${def.secondaryColor} 100%)`,
              }}
            >
              {burst.headline || def.heroTitle}
            </div>

            <p className="relative z-10 text-xs sm:text-sm font-bold text-slate-100 leading-snug max-w-xs">
              {burst.detail || dynamicCopy?.badgeText || def.badgeText}
            </p>

            {!reducedMotion && (
              <div className="relative z-10 w-44 h-1 rounded-full bg-white/15 overflow-hidden mt-1">
                <motion.div
                  initial={{ scaleX: 1 }}
                  animate={{ scaleX: 0 }}
                  transition={{ duration: fuseS, ease: 'linear' }}
                  className="h-full w-full origin-left rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${def.color}, ${def.secondaryColor})`,
                  }}
                />
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

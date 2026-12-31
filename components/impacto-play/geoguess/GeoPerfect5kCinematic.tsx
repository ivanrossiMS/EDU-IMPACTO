'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Crown, Sparkles, Target } from 'lucide-react'
import {
  CinematicRewardCanvas,
  type RewardBurstRequest,
} from '@/components/impacto-play/CinematicRewardCanvas'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import {
  GEOGUESS_MOMENTS,
  countryCodeToFlagEmoji,
  type GeoMomentId,
} from '@/lib/impacto-play/geoguess/types'

export interface GeoPerfect5kData {
  id: string
  score: number
  maxScore: number
  distanceKm: number
  destinationName: string
  city: string
  country: string
  countryCode: string
  roundNumber: number
  totalRounds: number
  isDoublePoints?: boolean
  isGlobalRace?: boolean
  isUnlimited?: boolean
  moments?: GeoMomentId[]
}

const PERFECT_PALETTE = [
  '#fef08a',
  '#facc15',
  '#f59e0b',
  '#34d399',
  '#22d3ee',
  '#ffffff',
]

export const GeoPerfect5kCinematic: React.FC<{
  data: GeoPerfect5kData | null
  onDone: () => void
}> = ({ data, onDone }) => {
  const reduceMotion = useReducedMotion()
  const [displayScore, setDisplayScore] = useState(0)
  const [bursts, setBursts] = useState<RewardBurstRequest[]>([])
  const canDismissRef = useRef(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  const holdMs = data
    ? reduceMotion
      ? 1900
      : data.isGlobalRace
        ? 2700
        : 3900
    : 0

  useEffect(() => {
    if (!data) {
      setDisplayScore(0)
      setBursts([])
      canDismissRef.current = false
      return
    }

    canDismissRef.current = false
    const guardDelay = reduceMotion || data.isGlobalRace ? 200 : 450
    const guardTimer = window.setTimeout(() => {
      canDismissRef.current = true
    }, guardDelay)

    const autoDismissTimer = window.setTimeout(() => {
      onDoneRef.current()
    }, holdMs)

    const burstTimers: number[] = []
    let rafId: number | null = null
    let odometerStartTimer: number | null = null

    if (reduceMotion) {
      setDisplayScore(data.score)
      setBursts([])
    } else {
      setDisplayScore(0)
      setBursts([])

      let seq = Date.now()
      const pushBursts = (items: Omit<RewardBurstRequest, 'id'>[]) => {
        setBursts(prev => [
          ...prev,
          ...items.map(item => ({ ...item, id: ++seq })),
        ])
      }

      // Choreographed multi-wave particle & firework show
      burstTimers.push(
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'radial',
              xRatio: 0.5,
              yRatio: 0.46,
              count: 95,
              colors: PERFECT_PALETTE,
              power: 1.38,
            },
          ])
        }, 80),
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'cannon',
              xRatio: 0.06,
              yRatio: 0.92,
              angleRad: -Math.PI / 3.1,
              spreadRad: 0.65,
              count: 48,
              colors: PERFECT_PALETTE,
              power: 1.25,
            },
            {
              kind: 'cannon',
              xRatio: 0.94,
              yRatio: 0.92,
              angleRad: -Math.PI + Math.PI / 3.1,
              spreadRad: 0.65,
              count: 48,
              colors: PERFECT_PALETTE,
              power: 1.25,
            },
          ])
        }, 240),
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'firework',
              xRatio: 0.22,
              yRatio: 0.24,
              count: 36,
              colors: PERFECT_PALETTE,
              power: 1.1,
            },
            {
              kind: 'firework',
              xRatio: 0.78,
              yRatio: 0.22,
              count: 36,
              colors: PERFECT_PALETTE,
              power: 1.1,
            },
          ])
        }, 680),
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'firework',
              xRatio: 0.5,
              yRatio: 0.18,
              count: 40,
              colors: PERFECT_PALETTE,
              power: 1.15,
            },
            {
              kind: 'radial',
              xRatio: 0.5,
              yRatio: 0.48,
              count: 44,
              colors: PERFECT_PALETTE,
              power: 0.95,
            },
          ])
        }, 1150)
      )

      // Kinetic odometer roll-up after initial 110ms slam beat
      odometerStartTimer = window.setTimeout(() => {
        const startTime = performance.now()
        const duration = 560
        const target = data.score
        const tick = (now: number) => {
          const t = Math.min(1, (now - startTime) / duration)
          const eased = 1 - Math.pow(1 - t, 3)
          setDisplayScore(Math.round(target * eased))
          if (t < 1) {
            rafId = window.requestAnimationFrame(tick)
          }
        }
        rafId = window.requestAnimationFrame(tick)
      }, 110)
    }

    return () => {
      window.clearTimeout(guardTimer)
      window.clearTimeout(autoDismissTimer)
      burstTimers.forEach(t => window.clearTimeout(t))
      if (odometerStartTimer !== null) window.clearTimeout(odometerStartTimer)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
    }
  }, [data, holdMs, reduceMotion])

  const handleBackdropClick = useCallback(() => {
    if (!canDismissRef.current) return
    onDoneRef.current()
  }, [])

  const handleManualDismiss = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    onDoneRef.current()
  }, [])

  const momentBadges = (data?.moments || [])
    .filter(id => Boolean(GEOGUESS_MOMENTS[id]))
    .slice(0, 4)

  const flag = data ? countryCodeToFlagEmoji(data.countryCode) : ''
  const watermarkText = data?.isDoublePoints ? '10K' : '5000'
  const roundLabel = data
    ? data.isGlobalRace
      ? 'CORRIDA GLOBAL'
      : data.isUnlimited
        ? `RODADA ${data.roundNumber}`
        : `RODADA ${data.roundNumber}/${data.totalRounds}`
    : ''

  return (
    <AnimatePresence>
      {data && (
        <motion.div
          key={data.id}
          role="status"
          aria-live="assertive"
          aria-label={`Pontuação perfeita! Você fez ${data.score.toLocaleString('pt-BR')} pontos!`}
          onClick={handleBackdropClick}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
          transition={{ duration: reduceMotion ? 0.16 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[110] flex items-center justify-center overflow-hidden select-none cursor-pointer"
        >
          {/* Layer 0: Deep Obsidian-Gold Backdrop */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[#020617]"
            style={{
              backgroundColor: '#020617',
              backgroundImage:
                'radial-gradient(circle at 50% 46%, rgba(250,204,21,0.30) 0%, rgba(16,185,129,0.20) 28%, rgba(2,6,23,0.96) 64%, #020617 100%)',
            }}
          />

          {/* Layer 1: Perspective Grid + Rotating Conic God Rays + Edge Aura + Impact Bloom */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.16]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(250,204,21,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(52,211,153,0.38) 1px, transparent 1px)',
              backgroundSize: '58px 58px',
              maskImage: 'radial-gradient(circle at 50% 48%, black 18%, transparent 78%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 48%, black 18%, transparent 78%)',
            }}
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div
              className="geo-5k-rays w-[160vmax] h-[160vmax] opacity-30"
              style={{
                background:
                  'repeating-conic-gradient(from 0deg, rgba(250,204,21,0.34) 0deg 9deg, transparent 9deg 24deg)',
                maskImage: 'radial-gradient(circle, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.35) 36%, transparent 66%)',
                WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.35) 36%, transparent 66%)',
              }}
            />
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div
              className="geo-5k-rays-reverse w-[150vmax] h-[150vmax] opacity-20"
              style={{
                background:
                  'repeating-conic-gradient(from 12deg, rgba(52,211,153,0.38) 0deg 7deg, transparent 7deg 30deg)',
                maskImage: 'radial-gradient(circle, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.28) 38%, transparent 68%)',
                WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.28) 38%, transparent 68%)',
              }}
            />
          </div>

          {/* Single gentle radial impact bloom (WCAG 2.3.1 safe: max 1 pulse) */}
          {!reduceMotion && (
            <div
              aria-hidden="true"
              className="geo-5k-impact-flash pointer-events-none absolute w-[78vmax] h-[78vmax] rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(254,249,195,0.68) 0%, rgba(250,204,21,0.28) 28%, rgba(52,211,153,0.12) 48%, transparent 70%)',
              }}
            />
          )}

          {/* Full-viewport breathing golden-emerald energy frame */}
          <div
            aria-hidden="true"
            className="geo-5k-edge-aura pointer-events-none absolute inset-0 border-2 border-amber-300/35 shadow-[inset_0_0_120px_rgba(250,204,21,0.26)]"
          />

          {/* Oversized kinetic watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <span className="text-[11rem] sm:text-[18rem] md:text-[24rem] font-black play-display tracking-tighter leading-none text-amber-200/[0.06]">
              {watermarkText}
            </span>
          </div>

          {/* Layer 2: Canvas Fireworks & Confetti */}
          {!reduceMotion && (
            <CinematicRewardCanvas
              active={Boolean(data)}
              bursts={bursts}
              ambientColors={PERFECT_PALETTE}
              enableAmbient
            />
          )}

          {/* Layer 3: Top Cinema Letterbox HUD Bar */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'top' }}
            className="absolute top-0 inset-x-0 z-30 h-10 sm:h-11 bg-slate-950/88 border-b border-amber-400/25 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.95)] shrink-0" />
              <span className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-amber-100 truncate">
                SAT-LOCK // PRECISÃO ABSOLUTA 100%
              </span>
            </div>
            <div className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.14em] text-emerald-300 tabular-nums shrink-0">
              ALVO CRAVADO · {formatDistanceKm(data.distanceKm)}
            </div>
          </motion.div>

          {/* Layer 3: Bottom Cinema Letterbox HUD Bar */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.26, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'bottom' }}
            className="absolute bottom-0 inset-x-0 z-30 h-11 sm:h-12 bg-slate-950/88 border-t border-amber-400/25 backdrop-blur-md px-4 sm:px-6 flex items-center justify-between gap-3"
          >
            {/* GPU-composited progress drain strip along top edge */}
            <div
              aria-hidden="true"
              className="geo-5k-progress-drain absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-400"
              style={{ '--geo-5k-dur': `${holdMs}ms` } as React.CSSProperties}
            />
            <div className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em] text-slate-300 truncate">
              IMPACTO - GEO · <span className="text-amber-300">{roundLabel}</span>
            </div>
            <button
              type="button"
              onClick={handleManualDismiss}
              className="px-3 py-1.5 rounded-lg bg-amber-400/18 hover:bg-amber-400/30 border border-amber-300/45 font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-100 hover:text-white transition cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              Continuar (Espaço)
            </button>
          </motion.div>

          {/* Layer 4: Centerpiece Stage */}
          <div className="relative z-30 flex items-center justify-center w-full max-w-3xl px-4 py-14">
            {/* Holographic Orbital Sniper Reticle Behind Score */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute w-64 h-64 sm:w-80 sm:h-80 md:w-[24rem] md:h-[24rem] flex items-center justify-center"
              style={{ perspective: '900px' }}
            >
              {/* 3 Staggered Expanding Shockwaves */}
              {!reduceMotion && (
                <>
                  <div
                    className="geo-5k-shockwave absolute inset-4 rounded-full border-2 border-amber-300/80 shadow-[0_0_24px_rgba(250,204,21,0.55)]"
                    style={{ animationDelay: '0s' }}
                  />
                  <div
                    className="geo-5k-shockwave absolute inset-4 rounded-full border-2 border-emerald-300/70"
                    style={{ animationDelay: '0.18s' }}
                  />
                  <div
                    className="geo-5k-shockwave absolute inset-4 rounded-full border border-cyan-300/65"
                    style={{ animationDelay: '0.36s' }}
                  />
                </>
              )}

              {/* Outer Dashed Gold Orbital Ring */}
              <div className="geo-orbit-spin absolute inset-0 rounded-full border-2 border-dashed border-amber-300/50">
                <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-yellow-200 shadow-[0_0_16px_rgba(254,240,138,0.95)]" />
                <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.95)]" />
              </div>

              {/* Inner Counter-Rotating Emerald/Cyan Arc */}
              <div className="geo-orbit-spin-reverse absolute inset-7 rounded-full border-2 border-transparent border-t-emerald-300/80 border-r-cyan-300/70 border-b-amber-300/60" />

              {/* 3D Tilted Gyroscope Ring */}
              <div
                className="geo-gyro-ring-a absolute inset-3 rounded-full border border-amber-200/45"
                style={{ transformStyle: 'preserve-3d' }}
              />

              {/* 4 Luminous Crosshair Ticks (N/S/E/W) */}
              <span className="absolute top-2 left-1/2 -translate-x-1/2 w-[2px] h-5 bg-gradient-to-b from-amber-200 to-transparent rounded-full" />
              <span className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[2px] h-5 bg-gradient-to-t from-amber-200 to-transparent rounded-full" />
              <span className="absolute left-2 top-1/2 -translate-y-1/2 h-[2px] w-5 bg-gradient-to-r from-emerald-200 to-transparent rounded-full" />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 h-[2px] w-5 bg-gradient-to-l from-emerald-200 to-transparent rounded-full" />
            </div>

            {/* Foreground Hero Stack */}
            <div className="relative z-10 flex flex-col items-center text-center px-5 max-w-2xl w-full gap-3.5 sm:gap-5">
              {/* Golden Crest Eyebrow Pill */}
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { y: -16, scale: 0.85, opacity: 0 }}
                animate={{ y: 0, scale: 1, opacity: 1 }}
                transition={
                  reduceMotion
                    ? { duration: 0.1 }
                    : { type: 'spring', stiffness: 320, damping: 22, delay: 0.04 }
                }
                className="relative overflow-hidden inline-flex items-center gap-2 px-4 sm:px-5 py-1.5 rounded-full bg-slate-950/80 border border-amber-300/65 text-amber-100 shadow-[0_0_32px_rgba(250,204,21,0.38)] backdrop-blur-md"
              >
                {data.isDoublePoints ? (
                  <Sparkles size={14} className="text-yellow-300 shrink-0" />
                ) : (
                  <Crown size={14} className="text-amber-300 shrink-0" />
                )}
                <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.22em]">
                  {data.isDoublePoints
                    ? '2× PERFEIÇÃO LENDÁRIA · 5.000 BASE'
                    : 'NA MOSCA · PERFEIÇÃO LENDÁRIA'}
                </span>
                <span
                  aria-hidden="true"
                  className="geo-text-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                />
              </motion.div>

              {/* Monumental Score Hero */}
              <div className="relative overflow-hidden px-3 py-1 geo-5k-digit-slam">
                <div className="text-6xl sm:text-8xl md:text-[7.5rem] font-black play-display tabular-nums tracking-tighter leading-none bg-gradient-to-b from-white via-yellow-200 via-45% to-amber-400 bg-clip-text text-transparent drop-shadow-[0_10px_40px_rgba(250,204,21,0.55)]">
                  +{displayScore.toLocaleString('pt-BR')}
                </div>
                {!reduceMotion && (
                  <span
                    aria-hidden="true"
                    className="geo-5k-digit-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/70 to-transparent mix-blend-overlay"
                  />
                )}
              </div>

              {/* Laser Divider + Subtitle Pill */}
              <div className="flex flex-col items-center gap-2.5 w-full max-w-md">
                <motion.div
                  aria-hidden="true"
                  initial={{ scaleX: reduceMotion ? 1 : 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.48, delay: reduceMotion ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="h-[2px] w-full origin-center bg-gradient-to-r from-transparent via-amber-300 to-transparent shadow-[0_0_16px_rgba(250,204,21,0.75)]"
                />
                <motion.div
                  initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.32, delay: reduceMotion ? 0 : 0.22 }}
                  className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-emerald-500/18 border border-emerald-300/50 text-emerald-100 text-[11px] sm:text-xs font-black uppercase tracking-[0.2em] shadow-[0_0_24px_rgba(52,211,153,0.28)]"
                >
                  <span>PONTUAÇÃO MÁXIMA</span>
                  <span className="text-amber-300">·</span>
                  <span className="text-yellow-200">100% PRECISÃO</span>
                </motion.div>
              </div>

              {/* Destination Glory Pill */}
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.35, delay: reduceMotion ? 0 : 0.3 }}
                className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-2xl bg-slate-950/82 border border-white/18 backdrop-blur-xl shadow-2xl max-w-[92vw]"
              >
                <span className="text-xl leading-none shrink-0">{flag}</span>
                <span className="text-xs sm:text-sm font-black text-white truncate max-w-[220px] sm:max-w-xs">
                  {data.destinationName}
                </span>
                <span className="text-[11px] font-bold text-slate-300 truncate">
                  {data.city}, {data.country}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/55 text-[10px] font-black text-amber-100 tabular-nums shrink-0">
                  <Target size={11} className="text-amber-300" />
                  {formatDistanceKm(data.distanceKm)}
                </span>
              </motion.div>

              {/* Holographic Moment Badges */}
              {momentBadges.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                  {momentBadges.map((mId, idx) => {
                    const m = GEOGUESS_MOMENTS[mId]
                    if (!m) return null
                    return (
                      <motion.span
                        key={mId}
                        initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.68, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={
                          reduceMotion
                            ? { duration: 0.08 }
                            : {
                                type: 'spring',
                                stiffness: 320,
                                damping: 20,
                                delay: 0.38 + idx * 0.07,
                              }
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/88 border border-white/20 text-[11px] font-black text-white shadow-lg"
                        style={{ boxShadow: `0 0 20px -4px ${m.glow}` }}
                      >
                        <span>{m.emoji}</span>
                        <span
                          className={`bg-gradient-to-r ${m.gradient} bg-clip-text text-transparent tracking-wide`}
                        >
                          {m.label}
                        </span>
                      </motion.span>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

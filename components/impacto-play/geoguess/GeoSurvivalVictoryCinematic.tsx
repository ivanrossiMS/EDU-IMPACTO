'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Crown,
  Flame,
  MapPin,
  PartyPopper,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import {
  CinematicRewardCanvas,
  type RewardBurstRequest,
} from '@/components/impacto-play/CinematicRewardCanvas'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import { geoSfx } from '@/lib/impacto-play/geoguess/soundEngine'
import { countryCodeToFlagEmoji } from '@/lib/impacto-play/geoguess/types'

export interface GeoSurvivalVictoryData {
  id: string
  playerName: string
  avatarUrl?: string | null
  roundsSurvived: number
  totalScore: number
  roundScore: number | null
  distanceKm: number | null
  totalParticipants: number
  defeatedCount: number
  lastEliminatedNames: string[]
  isPerfectRound?: boolean
  perfectScore?: number
  destinationName?: string | null
  city?: string | null
  country?: string | null
  countryCode?: string | null
}

const VICTORY_PALETTE = [
  '#fef08a',
  '#facc15',
  '#fb923c',
  '#34d399',
  '#22d3ee',
  '#e879f9',
  '#ffffff',
]

const STAMPS = ['INVICTO!', 'REI DA ARENA!', 'LENDA VIVA!', 'ÚLTIMO DE PÉ!']

const SPARK_ICONS = [
  { id: 'tl', glyph: '✨', className: '-top-2 -left-10 sm:-left-14 text-2xl sm:text-3xl', delay: '0s' },
  { id: 'tr', glyph: '🏆', className: '-top-3 -right-11 sm:-right-14 text-xl sm:text-2xl', delay: '0.5s' },
  { id: 'bl', glyph: '⭐', className: 'bottom-2 -left-12 sm:-left-16 text-xl sm:text-2xl', delay: '1.1s' },
  { id: 'br', glyph: '🔥', className: 'bottom-8 -right-12 sm:-right-16 text-xl sm:text-2xl', delay: '1.6s' },
]

function hashString(str: string): number {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h + str.charCodeAt(i)) | 0
  }
  return Math.abs(h)
}

export const GeoSurvivalVictoryCinematic: React.FC<{
  data: GeoSurvivalVictoryData | null
  onDone: () => void
}> = ({ data, onDone }) => {
  const reduceMotion = useReducedMotion()
  const [displayScore, setDisplayScore] = useState(0)
  const [bursts, setBursts] = useState<RewardBurstRequest[]>([])
  const [timerCycle, setTimerCycle] = useState(0)
  const [encoreCount, setEncoreCount] = useState(0)
  const canDismissRef = useRef(false)
  const burstSeqRef = useRef(Date.now())
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  const baseHoldMs = reduceMotion ? 2400 : 5200
  const holdMs = timerCycle > 0 ? (reduceMotion ? 2400 : 4200) : baseHoldMs

  // Auto-dismiss timer resets when the player triggers encore fireworks
  useEffect(() => {
    if (!data) {
      canDismissRef.current = false
      return
    }

    const autoDismissTimer = window.setTimeout(() => {
      onDoneRef.current()
    }, holdMs)

    return () => {
      window.clearTimeout(autoDismissTimer)
    }
  }, [data, holdMs, timerCycle])

  // Initial choreography, odometer roll-up, and backdrop dismiss guard
  useEffect(() => {
    if (!data) {
      setDisplayScore(0)
      setBursts([])
      setTimerCycle(0)
      setEncoreCount(0)
      canDismissRef.current = false
      return
    }

    setTimerCycle(0)
    setEncoreCount(0)
    canDismissRef.current = false
    const guardDelay = reduceMotion ? 200 : 450
    const guardTimer = window.setTimeout(() => {
      canDismissRef.current = true
    }, guardDelay)

    const burstTimers: number[] = []
    let rafId: number | null = null
    let odometerStartTimer: number | null = null

    if (reduceMotion) {
      setDisplayScore(data.totalScore)
      setBursts([])
    } else {
      setDisplayScore(0)
      setBursts([])

      const pushBursts = (items: Omit<RewardBurstRequest, 'id'>[]) => {
        setBursts(prev => [
          ...prev,
          ...items.map(item => ({ ...item, id: ++burstSeqRef.current })),
        ])
      }

      // Choreographed 5-wave Victory Royale fireworks & coin shower
      burstTimers.push(
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'radial',
              xRatio: 0.5,
              yRatio: 0.45,
              count: 95,
              colors: VICTORY_PALETTE,
              power: 1.4,
              includeCoins: true,
            },
          ])
        }, 60),
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'cannon',
              xRatio: 0.05,
              yRatio: 0.92,
              angleRad: -Math.PI / 3.1,
              spreadRad: 0.68,
              count: 48,
              colors: VICTORY_PALETTE,
              power: 1.28,
              includeCoins: true,
            },
            {
              kind: 'cannon',
              xRatio: 0.95,
              yRatio: 0.92,
              angleRad: -Math.PI + Math.PI / 3.1,
              spreadRad: 0.68,
              count: 48,
              colors: VICTORY_PALETTE,
              power: 1.28,
              includeCoins: true,
            },
          ])
        }, 240),
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'firework',
              xRatio: 0.2,
              yRatio: 0.22,
              count: 40,
              colors: VICTORY_PALETTE,
              power: 1.15,
            },
            {
              kind: 'firework',
              xRatio: 0.8,
              yRatio: 0.2,
              count: 40,
              colors: VICTORY_PALETTE,
              power: 1.15,
            },
          ])
        }, 620),
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'firework',
              xRatio: 0.5,
              yRatio: 0.16,
              count: 46,
              colors: VICTORY_PALETTE,
              power: 1.22,
            },
            {
              kind: 'cannon',
              xRatio: 0.08,
              yRatio: 0.62,
              angleRad: -Math.PI / 5,
              spreadRad: 0.58,
              count: 34,
              colors: VICTORY_PALETTE,
              power: 1.12,
              includeCoins: true,
            },
            {
              kind: 'cannon',
              xRatio: 0.92,
              yRatio: 0.62,
              angleRad: -Math.PI + Math.PI / 5,
              spreadRad: 0.58,
              count: 34,
              colors: VICTORY_PALETTE,
              power: 1.12,
              includeCoins: true,
            },
          ])
        }, 1080),
        window.setTimeout(() => {
          pushBursts([
            {
              kind: 'firework',
              xRatio: 0.26,
              yRatio: 0.24,
              count: 36,
              colors: VICTORY_PALETTE,
              power: 1.12,
            },
            {
              kind: 'firework',
              xRatio: 0.5,
              yRatio: 0.18,
              count: 42,
              colors: VICTORY_PALETTE,
              power: 1.18,
            },
            {
              kind: 'firework',
              xRatio: 0.74,
              yRatio: 0.24,
              count: 36,
              colors: VICTORY_PALETTE,
              power: 1.12,
            },
          ])
        }, 1620)
      )

      // Kinetic odometer roll-up after initial slam beat
      odometerStartTimer = window.setTimeout(() => {
        const startTime = performance.now()
        const duration = 720
        const target = Math.max(0, data.totalScore)
        const tick = (now: number) => {
          const t = Math.min(1, (now - startTime) / duration)
          const eased = 1 - Math.pow(1 - t, 3)
          setDisplayScore(Math.round(target * eased))
          if (t < 1) {
            rafId = window.requestAnimationFrame(tick)
          }
        }
        rafId = window.requestAnimationFrame(tick)
      }, 140)
    }

    return () => {
      window.clearTimeout(guardTimer)
      burstTimers.forEach(t => window.clearTimeout(t))
      if (odometerStartTimer !== null) window.clearTimeout(odometerStartTimer)
      if (rafId !== null) window.cancelAnimationFrame(rafId)
    }
  }, [data, reduceMotion])

  const handleBackdropClick = useCallback(() => {
    if (!canDismissRef.current) return
    onDoneRef.current()
  }, [])

  const handleManualDismiss = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    onDoneRef.current()
  }, [])

  const handleEncoreFireworks = useCallback((e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (reduceMotion) return
    geoSfx.victoryEncoreBurst()
    setBursts(prev => [
      ...prev,
      {
        id: ++burstSeqRef.current,
        kind: 'cannon',
        xRatio: 0.08,
        yRatio: 0.9,
        angleRad: -Math.PI / 3.0,
        spreadRad: 0.65,
        count: 42,
        colors: VICTORY_PALETTE,
        power: 1.25,
        includeCoins: true,
      },
      {
        id: ++burstSeqRef.current,
        kind: 'cannon',
        xRatio: 0.92,
        yRatio: 0.9,
        angleRad: -Math.PI + Math.PI / 3.0,
        spreadRad: 0.65,
        count: 42,
        colors: VICTORY_PALETTE,
        power: 1.25,
        includeCoins: true,
      },
      {
        id: ++burstSeqRef.current,
        kind: 'firework',
        xRatio: 0.25 + Math.random() * 0.5,
        yRatio: 0.16 + Math.random() * 0.14,
        count: 42,
        colors: VICTORY_PALETTE,
        power: 1.2,
      },
    ])
    setEncoreCount(c => c + 1)
    setTimerCycle(c => c + 1)
  }, [reduceMotion])

  const copy = useMemo(() => {
    if (!data) {
      return { stamp: 'INVICTO!', tagline: '' }
    }
    const stamp = data.isPerfectRound
      ? 'PERFEITO!'
      : STAMPS[hashString(data.id) % STAMPS.length]

    const eliminated = (data.lastEliminatedNames || []).filter(Boolean)
    if (eliminated.length === 1) {
      return {
        stamp,
        tagline: `${eliminated[0]} caiu na final — a coroa da arena é sua!`,
      }
    }
    if (eliminated.length >= 2) {
      const joined = eliminated.slice(0, 2).join(' e ')
      return {
        stamp,
        tagline: `${joined} caíram na final — a coroa da arena é sua!`,
      }
    }

    const rivals = Math.max(0, data.defeatedCount)
    const fallbackLines =
      rivals > 0
        ? [
            `Você superou ${rivals} ${rivals === 1 ? 'rival' : 'rivais'} e dominou a arena!`,
            `Último de pé após derrotar ${rivals} ${rivals === 1 ? 'adversário' : 'adversários'}!`,
            `${rivals} ${rivals === 1 ? 'rival ficou' : 'rivais ficaram'} para trás — vitória histórica!`,
          ]
        : [
            'Sobrevivência impecável — ninguém segurou seu ritmo!',
            'A coroa da arena é toda sua. Que vitória espetacular!',
          ]
    return {
      stamp,
      tagline: fallbackLines[hashString(data.id) % fallbackLines.length],
    }
  }, [data])

  const flag = data?.countryCode ? countryCodeToFlagEmoji(data.countryCode) : ''
  const firstName = data?.playerName ? data.playerName.split(' ')[0] : 'Campeão'

  return (
    <AnimatePresence>
      {data && (
        <motion.div
          key={data.id}
          role="status"
          aria-live="assertive"
          aria-label={`Vitória Royale! Você venceu o modo Sobrevivência em 1º lugar de ${data.totalParticipants} jogadores com ${data.totalScore.toLocaleString('pt-BR')} pontos!`}
          onClick={handleBackdropClick}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.035 }}
          transition={{ duration: reduceMotion ? 0.16 : 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[110] flex items-center justify-center overflow-hidden select-none cursor-pointer"
        >
          {/* Layer 0: Deep Obsidian-Solar-Emerald-Cyan Aurora Backdrop */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[#020617]"
            style={{
              backgroundColor: '#020617',
              backgroundImage:
                'radial-gradient(circle at 50% 42%, rgba(250,204,21,0.34) 0%, rgba(251,146,60,0.22) 20%, rgba(16,185,129,0.22) 38%, rgba(34,211,238,0.14) 56%, rgba(2,6,23,0.97) 78%, #020617 100%)',
            }}
          />

          {/* Layer 1: Perspective Grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.17]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(250,204,21,0.42) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.38) 1px, transparent 1px)',
              backgroundSize: '58px 58px',
              maskImage: 'radial-gradient(circle at 50% 46%, black 18%, transparent 78%)',
              WebkitMaskImage: 'radial-gradient(circle at 50% 46%, black 18%, transparent 78%)',
            }}
          />

          {/* Dual Counter-Rotating Conic God Rays */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <div
              className="geo-5k-rays w-[160vmax] h-[160vmax] opacity-35"
              style={{
                background:
                  'repeating-conic-gradient(from 0deg, rgba(250,204,21,0.38) 0deg 9deg, transparent 9deg 24deg)',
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
              className="geo-5k-rays-reverse w-[150vmax] h-[150vmax] opacity-24"
              style={{
                background:
                  'repeating-conic-gradient(from 12deg, rgba(52,211,153,0.38) 0deg 7deg, transparent 7deg 28deg)',
                maskImage: 'radial-gradient(circle, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.28) 38%, transparent 68%)',
                WebkitMaskImage: 'radial-gradient(circle, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.28) 38%, transparent 68%)',
              }}
            />
          </div>

          {/* Single WCAG 2.3.1-safe Golden Nova Bloom */}
          {!reduceMotion && (
            <div
              aria-hidden="true"
              className="geo-5k-impact-flash pointer-events-none absolute w-[82vmax] h-[82vmax] rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(254,249,195,0.72) 0%, rgba(250,204,21,0.32) 26%, rgba(52,211,153,0.14) 46%, transparent 70%)',
              }}
            />
          )}

          {/* Full-viewport Breathing Golden-Emerald Energy Frame */}
          <div
            aria-hidden="true"
            className="geo-5k-edge-aura pointer-events-none absolute inset-0 border-2 border-amber-300/40 shadow-[inset_0_0_130px_rgba(250,204,21,0.28)]"
          />

          {/* Oversized #1 Watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            <span className="text-[13rem] sm:text-[20rem] md:text-[26rem] font-black play-display tracking-tighter leading-none text-amber-200/[0.065]">
              #1
            </span>
          </div>

          {/* Layer 2: Canvas Fireworks, Coins & Confetti */}
          {!reduceMotion && (
            <CinematicRewardCanvas
              active={Boolean(data)}
              bursts={bursts}
              ambientColors={VICTORY_PALETTE}
              enableAmbient
            />
          )}

          {/* Layer 3: Top Cinema Letterbox HUD Bar */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'top' }}
            className="absolute top-0 inset-x-0 z-30 h-10 sm:h-11 bg-slate-950/88 border-b border-amber-300/30 backdrop-blur-md px-3.5 sm:px-6 flex items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-amber-300 shadow-[0_0_12px_rgba(250,204,21,0.95)] shrink-0" />
              <span className="font-mono text-[9.5px] sm:text-[11px] font-black uppercase tracking-[0.16em] sm:tracking-[0.2em] text-amber-100 truncate">
                ARENA CONQUISTADA // SOBREVIVÊNCIA · VITÓRIA ROYALE
              </span>
            </div>
            <div className="font-mono text-[9.5px] sm:text-[11px] font-black uppercase tracking-[0.12em] sm:tracking-[0.14em] text-emerald-300 tabular-nums shrink-0">
              ÚLTIMO SOBREVIVENTE · 1/{data.totalParticipants}
            </div>
          </motion.div>

          {/* Layer 3: Bottom Cinema Letterbox HUD Bar */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scaleY: 0, opacity: 0 }}
            animate={{ scaleY: 1, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scaleY: 0, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.1 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'bottom' }}
            className="absolute bottom-0 inset-x-0 z-30 h-12 sm:h-13 bg-slate-950/90 border-t border-amber-300/30 backdrop-blur-md px-3.5 sm:px-6 flex items-center justify-between gap-2.5"
          >
            <div
              key={timerCycle}
              aria-hidden="true"
              className="geo-5k-progress-drain absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-amber-300 via-emerald-300 to-cyan-400"
              style={{ '--geo-5k-dur': `${holdMs}ms` } as React.CSSProperties}
            />
            <div className="font-mono text-[9.5px] sm:text-[11px] font-black uppercase tracking-[0.15em] sm:tracking-[0.18em] text-slate-300 truncate">
              IMPACTO - GEO · <span className="text-amber-300">CAMPEÃO DA ARENA</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!reduceMotion && (
                <button
                  type="button"
                  onClick={handleEncoreFireworks}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-400/22 via-orange-400/22 to-fuchsia-400/22 hover:from-amber-400/35 hover:to-fuchsia-400/35 border border-amber-300/50 font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-100 hover:text-white transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
                >
                  <PartyPopper size={12} aria-hidden="true" />
                  <span>+Fogos</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleManualDismiss}
                className="px-3 py-1.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/35 border border-amber-300/50 font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-amber-100 hover:text-white transition cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
              >
                Continuar (Espaço)
              </button>
            </div>
          </motion.div>

          {/* Layer 4: Centerpiece Champion Stage */}
          <div className="relative z-30 flex items-center justify-center w-full max-w-4xl px-4 py-14">
            {/* Shockwaves + Counter-Rotating Orbital Rings */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute w-72 h-72 sm:w-96 sm:h-96 md:w-[27rem] md:h-[27rem] flex items-center justify-center"
            >
              {!reduceMotion && (
                <>
                  <div
                    className="geo-5k-shockwave absolute inset-4 rounded-full border-2 border-amber-300/85 shadow-[0_0_26px_rgba(250,204,21,0.6)]"
                    style={{ animationDelay: '0s' }}
                  />
                  <div
                    className="geo-5k-shockwave absolute inset-4 rounded-full border-2 border-emerald-300/75"
                    style={{ animationDelay: '0.18s' }}
                  />
                  <div
                    className="geo-5k-shockwave absolute inset-4 rounded-full border-2 border-cyan-300/75"
                    style={{ animationDelay: '0.36s' }}
                  />
                </>
              )}
              <div className="geo-orbit-spin absolute inset-0 rounded-full border border-dashed border-amber-300/35" />
              <div className="geo-orbit-spin-reverse absolute inset-7 rounded-full border border-dashed border-cyan-300/30" />
            </div>

            {/* Foreground Champion Stack */}
            <div className="relative z-10 flex flex-col items-center text-center px-2 sm:px-5 max-w-2xl w-full gap-2.5 sm:gap-3.5">
              {/* Eyebrow Pills */}
              <div className="flex flex-wrap items-center justify-center gap-2">
                <motion.div
                  initial={reduceMotion ? { opacity: 1 } : { y: -14, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-950/84 border border-amber-300/55 text-amber-100 shadow-[0_0_24px_-6px_rgba(250,204,21,0.65)] backdrop-blur-md"
                >
                  <Crown size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.18em]">
                    VITÓRIA ROYALE · {data.roundsSurvived}{' '}
                    {data.roundsSurvived === 1 ? 'RODADA' : 'RODADAS'} NA ARENA
                  </span>
                </motion.div>

                {data.isPerfectRound && (
                  <motion.div
                    initial={reduceMotion ? { opacity: 1 } : { scale: 0.75, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: reduceMotion ? 0.1 : 0.42, delay: reduceMotion ? 0 : 0.16 }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-400/25 to-cyan-400/25 border border-cyan-300/60 text-cyan-100 shadow-lg backdrop-blur-md"
                  >
                    <Zap size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
                    <span className="text-[10px] sm:text-xs font-black uppercase tracking-[0.14em] tabular-nums">
                      {(data.perfectScore ?? 5000).toLocaleString('pt-BR')} PERFEITO NA FINAL!
                    </span>
                  </motion.div>
                )}
              </div>

              {/* Champion Medallion with Bouncy Crown, Stamp & Floating Sparkles */}
              <div className="relative flex items-center justify-center my-1.5 sm:my-2">
                {!reduceMotion &&
                  SPARK_ICONS.map(sp => (
                    <span
                      key={sp.id}
                      aria-hidden="true"
                      className={`geo-win-spark-float pointer-events-none absolute leading-none select-none ${sp.className}`}
                      style={{ animationDelay: sp.delay }}
                    >
                      {sp.glyph}
                    </span>
                  ))}

                {/* Golden Crown */}
                <div
                  key={encoreCount}
                  aria-hidden="true"
                  className="geo-win-crown-drop absolute -top-7 sm:-top-8 z-20 flex items-center justify-center"
                >
                  <div className="p-1.5 sm:p-2 rounded-full bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-500 border-2 border-white/80 shadow-[0_0_26px_rgba(250,204,21,0.9)]">
                    <Crown size={22} className="text-slate-950 fill-amber-100" />
                  </div>
                </div>

                {/* Prismatic Gold-Cyan Avatar / Trophy Frame */}
                <div className="geo-win-medallion-float relative p-[3px] rounded-full bg-gradient-to-br from-yellow-200 via-amber-400 to-cyan-400 shadow-[0_14px_48px_rgba(2,6,23,0.92),0_0_42px_rgba(250,204,21,0.52),0_0_72px_rgba(34,211,238,0.28)]">
                  <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full overflow-hidden bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950 border-2 border-slate-950/90 flex items-center justify-center">
                    {data.avatarUrl ? (
                      <AvatarComposer
                        avatarUrl={data.avatarUrl}
                        size="md"
                        animate={!reduceMotion}
                        className="w-full h-full rounded-full border-0"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-0.5">
                        <Trophy
                          size={44}
                          className="text-amber-300 drop-shadow-[0_0_16px_rgba(250,204,21,0.85)]"
                          aria-hidden="true"
                        />
                        <span className="text-[9px] font-black uppercase tracking-wider text-amber-200/90 max-w-[72px] truncate">
                          {firstName}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Tilted Fun Champion Stamp */}
                <span
                  aria-hidden="true"
                  className="geo-win-stamp absolute -right-6 sm:-right-10 -bottom-1 z-20 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-md bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300 border border-white/80 text-slate-950 font-black text-[9.5px] sm:text-[10.5px] uppercase tracking-[0.12em] shadow-[0_6px_22px_rgba(250,204,21,0.6)]"
                >
                  {copy.stamp}
                </span>
              </div>

              {/* Headline with Specular Diagonal Sheen */}
              <div className="relative inline-block overflow-hidden px-3 py-0.5 geo-win-title-slam">
                <h2 className="text-5xl sm:text-7xl md:text-8xl font-black play-display tracking-tight leading-[1.0] bg-gradient-to-b from-yellow-100 via-amber-300 to-emerald-300 bg-clip-text text-transparent drop-shadow-[0_10px_34px_rgba(250,204,21,0.45)]">
                  VOCÊ VENCEU!
                </h2>
                {!reduceMotion && (
                  <span
                    aria-hidden="true"
                    className="geo-5k-digit-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/55 to-transparent mix-blend-screen"
                  />
                )}
              </div>

              {/* Dynamic Fun Tagline */}
              <div className="flex flex-col items-center gap-2 w-full max-w-xl">
                <motion.div
                  aria-hidden="true"
                  initial={{ scaleX: reduceMotion ? 1 : 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.55, delay: reduceMotion ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="h-px w-full origin-center bg-gradient-to-r from-transparent via-amber-300/65 to-transparent"
                />
                <motion.p
                  initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.42, delay: reduceMotion ? 0 : 0.24 }}
                  className="text-sm sm:text-base font-bold text-amber-50/95 leading-snug max-w-lg drop-shadow"
                >
                  {copy.tagline}
                </motion.p>
              </div>

              {/* Odometer Score Hero Pill */}
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { scale: 0.86, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.48, delay: reduceMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="relative overflow-hidden inline-flex items-baseline gap-2 px-6 sm:px-8 py-2.5 sm:py-3 rounded-3xl bg-slate-950/86 border border-amber-300/55 shadow-[0_14px_40px_rgba(2,6,23,0.8),0_0_32px_rgba(250,204,21,0.3)] backdrop-blur-xl"
              >
                <Sparkles size={16} className="text-amber-300 self-center shrink-0" aria-hidden="true" />
                <span className="text-3xl sm:text-4xl font-black tabular-nums bg-gradient-to-r from-yellow-200 via-amber-300 to-cyan-300 bg-clip-text text-transparent">
                  {displayScore.toLocaleString('pt-BR')}
                </span>
                <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-slate-300">
                  pts
                </span>
              </motion.div>

              {/* Telemetry Chips */}
              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduceMotion ? 0.1 : 0.4, delay: reduceMotion ? 0 : 0.36 }}
                className="flex flex-wrap items-center justify-center gap-2 pt-0.5"
              >
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl bg-slate-950/85 border border-amber-300/40 text-xs font-black text-amber-100 tabular-nums shadow-lg">
                  <Crown size={13} className="text-amber-300" aria-hidden="true" />
                  <span>1º de {data.totalParticipants}</span>
                </div>

                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl bg-slate-950/85 border border-orange-300/40 text-xs font-black text-orange-100 tabular-nums shadow-lg">
                  <Flame size={13} className="text-orange-400" aria-hidden="true" />
                  <span>
                    {data.roundsSurvived} {data.roundsSurvived === 1 ? 'rodada' : 'rodadas'}
                  </span>
                </div>

                {data.distanceKm !== null && Number.isFinite(data.distanceKm) && (
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl bg-slate-950/85 border border-cyan-300/40 text-xs font-black text-cyan-100 tabular-nums shadow-lg">
                    <Target size={13} className="text-cyan-300" aria-hidden="true" />
                    <span>{formatDistanceKm(data.distanceKm)} na final</span>
                  </div>
                )}

                {data.roundScore !== null && Number.isFinite(data.roundScore) && (
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-2xl bg-slate-950/85 border border-emerald-300/40 text-xs font-black text-emerald-200 tabular-nums shadow-lg">
                    <Zap size={13} className="text-emerald-300" aria-hidden="true" />
                    <span>+{data.roundScore.toLocaleString('pt-BR')} pts</span>
                  </div>
                )}
              </motion.div>

              {/* Winning Destination Pill */}
              {data.destinationName && (
                <motion.div
                  initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: reduceMotion ? 0.1 : 0.4, delay: reduceMotion ? 0 : 0.44 }}
                  className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-1.5 rounded-2xl bg-slate-950/85 border border-white/15 backdrop-blur-xl shadow-xl max-w-[92vw]"
                >
                  {flag && <span className="text-lg leading-none shrink-0">{flag}</span>}
                  <MapPin size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-bold text-slate-100 truncate max-w-[200px] sm:max-w-xs">
                    {data.destinationName}
                  </span>
                  {(data.city || data.country) && (
                    <span className="text-[11px] font-medium text-slate-400 truncate">
                      {data.city ? `${data.city}, ` : ''}
                      {data.country || ''}
                    </span>
                  )}
                </motion.div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

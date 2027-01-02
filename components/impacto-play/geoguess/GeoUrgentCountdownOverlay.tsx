'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

export interface GeoUrgentCountdownOverlayProps {
  secondsLeft: number
  active: boolean
}

export interface GeoUrgentClockReplacementProps {
  secondsLeft: number
  isRaceMode?: boolean
}

function getUrgentKicker(sec: number, isRaceMode: boolean): string {
  if (sec <= 1) return '💥 ÚLTIMO SEGUNDO!'
  if (sec <= 3) return '🔥 MARCA AGORA!'
  if (sec <= 5) return '⚡ ACELERA!'
  return isRaceMode ? '⏱️ RETA FINAL!' : '⏱️ TEMPO ACABANDO!'
}

const EDGE_SPARKS: ReadonlyArray<{
  id: string
  className: string
  style: React.CSSProperties
}> = [
  {
    id: 't1',
    className: 'top-0 left-[22%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '90deg',
      '--spark-tx': '42px',
      '--spark-ty': '0px',
      '--spark-delay': '0ms',
    } as React.CSSProperties,
  },
  {
    id: 't2',
    className: 'top-0 right-[24%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '90deg',
      '--spark-tx': '46px',
      '--spark-ty': '0px',
      '--spark-delay': '45ms',
    } as React.CSSProperties,
  },
  {
    id: 'b1',
    className: 'bottom-0 left-[28%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '-90deg',
      '--spark-tx': '44px',
      '--spark-ty': '0px',
      '--spark-delay': '90ms',
    } as React.CSSProperties,
  },
  {
    id: 'b2',
    className: 'bottom-0 right-[22%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '-90deg',
      '--spark-tx': '40px',
      '--spark-ty': '0px',
      '--spark-delay': '0ms',
    } as React.CSSProperties,
  },
  {
    id: 'l1',
    className: 'left-0 top-[28%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '0deg',
      '--spark-tx': '46px',
      '--spark-ty': '0px',
      '--spark-delay': '45ms',
    } as React.CSSProperties,
  },
  {
    id: 'l2',
    className: 'left-0 bottom-[30%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '0deg',
      '--spark-tx': '42px',
      '--spark-ty': '0px',
      '--spark-delay': '90ms',
    } as React.CSSProperties,
  },
  {
    id: 'r1',
    className: 'right-0 top-[30%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '180deg',
      '--spark-tx': '44px',
      '--spark-ty': '0px',
      '--spark-delay': '45ms',
    } as React.CSSProperties,
  },
  {
    id: 'r2',
    className: 'right-0 bottom-[28%] w-10 sm:w-14 h-[2px]',
    style: {
      '--spark-rot': '180deg',
      '--spark-tx': '48px',
      '--spark-ty': '0px',
      '--spark-delay': '0ms',
    } as React.CSSProperties,
  },
]

export const GeoUrgentCountdownOverlay: React.FC<GeoUrgentCountdownOverlayProps> = React.memo(
  ({ secondsLeft, active }) => {
    const reduceMotion = useReducedMotion()
    const clampedSec = Math.max(0, Math.min(10, Math.ceil(secondsLeft)))
    const visible = active && clampedSec >= 1 && clampedSec <= 10
    const isCritical = clampedSec <= 5
    const isFinalThree = clampedSec <= 3
    const intensity = visible ? (11 - clampedSec) / 10 : 0

    return (
      <AnimatePresence>
        {visible && (
          <motion.div
            key="geo-urgent-countdown-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0.14 : 0.22 }}
            aria-hidden="true"
            data-critical={isCritical ? 'true' : 'false'}
            data-final={isFinalThree ? 'true' : 'false'}
            style={{ '--geo-urgent-intensity': intensity.toFixed(2) } as React.CSSProperties}
            className="geo-urgent-overlay fixed inset-0 z-[55] pointer-events-none select-none overflow-hidden"
          >
            {/* 1. Base crimson perimeter vignette (clear center for street view & map legibility) */}
            <div className="geo-urgent-vignette absolute inset-0" />

            {/* 2. Continuous breathing neon red edge frame (opacity-only animation) */}
            <div className="geo-urgent-edge-glow absolute inset-0" />

            {/* 3. Full-screen red heartbeat flash veil (1 Hz synced to integer second ticks) */}
            {!reduceMotion && (
              <div
                key={`flash-${clampedSec}`}
                className="geo-urgent-screen-flash absolute inset-0"
              />
            )}

            {/* 4. Top & bottom neon hazard laser scan strips */}
            <div className="geo-urgent-laser-track absolute inset-x-0 top-0 h-[3px] sm:h-[4px] overflow-hidden">
              <div className="geo-urgent-laser-beam-top h-full w-[42%]" />
            </div>
            <div className="geo-urgent-laser-track absolute inset-x-0 bottom-0 h-[3px] sm:h-[4px] overflow-hidden">
              <div className="geo-urgent-laser-beam-bottom h-full w-[42%]" />
            </div>

            {/* 5. Four futuristic glowing corner reticle brackets */}
            <div key={reduceMotion ? 'corners-static' : `corners-${clampedSec}`}>
              <div className="geo-urgent-corner absolute top-[max(8px,env(safe-area-inset-top,0px))] left-2 sm:left-3 w-7 h-7 sm:w-10 sm:h-10 border-t-[3px] border-l-[3px] border-rose-400 rounded-tl-xl origin-top-left">
                <span className="absolute -top-1 -left-1 w-2 h-2 rounded-full bg-rose-200 shadow-[0_0_10px_rgba(255,228,230,0.95)]" />
              </div>
              <div className="geo-urgent-corner absolute top-[max(8px,env(safe-area-inset-top,0px))] right-2 sm:right-3 w-7 h-7 sm:w-10 sm:h-10 border-t-[3px] border-r-[3px] border-rose-400 rounded-tr-xl origin-top-right">
                <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-rose-200 shadow-[0_0_10px_rgba(255,228,230,0.95)]" />
              </div>
              <div className="geo-urgent-corner absolute bottom-[max(8px,env(safe-area-inset-bottom,0px))] left-2 sm:left-3 w-7 h-7 sm:w-10 sm:h-10 border-b-[3px] border-l-[3px] border-rose-400 rounded-bl-xl origin-bottom-left">
                <span className="absolute -bottom-1 -left-1 w-2 h-2 rounded-full bg-rose-200 shadow-[0_0_10px_rgba(255,228,230,0.95)]" />
              </div>
              <div className="geo-urgent-corner absolute bottom-[max(8px,env(safe-area-inset-bottom,0px))] right-2 sm:right-3 w-7 h-7 sm:w-10 sm:h-10 border-b-[3px] border-r-[3px] border-rose-400 rounded-br-xl origin-bottom-right">
                <span className="absolute -bottom-1 -right-1 w-2 h-2 rounded-full bg-rose-200 shadow-[0_0_10px_rgba(255,228,230,0.95)]" />
              </div>
            </div>

            {/* 6. Critical perimeter energy sparks (5s -> 1s) */}
            {isCritical && !reduceMotion && (
              <div key={`sparks-${clampedSec}`} className="absolute inset-0 overflow-hidden">
                {EDGE_SPARKS.map(sp => (
                  <span
                    key={sp.id}
                    className={`geo-urgent-spark absolute rounded-full bg-gradient-to-r from-rose-400 via-amber-200 to-white shadow-[0_0_10px_rgba(251,113,133,0.95)] ${sp.className}`}
                    style={sp.style}
                  />
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    )
  }
)

GeoUrgentCountdownOverlay.displayName = 'GeoUrgentCountdownOverlay'

export const GeoUrgentClockReplacement: React.FC<GeoUrgentClockReplacementProps> = React.memo(
  ({ secondsLeft, isRaceMode = false }) => {
    const reduceMotion = useReducedMotion()
    const clampedSec = Math.max(1, Math.min(10, Math.ceil(secondsLeft)))
    const isCritical = clampedSec <= 5
    const isFinalThree = clampedSec <= 3
    const pct = Math.max(0, Math.min(100, Math.round((clampedSec / 10) * 100)))

    return (
      <div
        data-critical={isCritical ? 'true' : 'false'}
        data-final={isFinalThree ? 'true' : 'false'}
        aria-label={`Tempo restante: ${clampedSec} segundos`}
        className="geo-urgent-clock-wrap relative flex items-center justify-center overflow-visible"
      >
        {/* Dark-crimson ambient halo behind the capsule */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-2 rounded-2xl"
          style={{
            background:
              'radial-gradient(circle, rgba(244, 63, 94, 0.42) 0%, rgba(136, 19, 55, 0.24) 48%, transparent 74%)',
          }}
        />

        {/* Rotating orbital HUD reticle SVG ring behind the capsule */}
        <svg
          aria-hidden="true"
          viewBox="0 0 200 200"
          fill="none"
          className="geo-urgent-hud-ring pointer-events-none absolute w-20 h-20 sm:w-24 sm:h-24"
        >
          <circle
            cx="100"
            cy="100"
            r="88"
            stroke="rgba(255, 228, 230, 0.35)"
            strokeWidth="1.5"
            strokeDasharray="6 10"
          />
          <circle
            cx="100"
            cy="100"
            r="82"
            stroke="rgba(251, 113, 133, 0.9)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="64 64 26 42 52 28"
          />
          <circle
            cx="100"
            cy="100"
            r="72"
            stroke="rgba(255, 241, 242, 0.55)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="36 88 24 88"
          />
        </svg>

        {/* Per-second radiating shockwave rings */}
        {!reduceMotion && (
          <div
            key={`clock-wave-${clampedSec}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="geo-urgent-clock-shockwave absolute w-24 h-24 sm:w-32 sm:h-32 rounded-full border-[2.5px] sm:border-[3px] border-rose-200 shadow-[0_0_28px_rgba(244,63,94,0.95),0_0_10px_rgba(255,255,255,0.8)]" />
            <div className="geo-urgent-clock-shockwave-echo absolute w-20 h-20 sm:w-28 sm:h-28 rounded-full border-2 border-red-400 shadow-[0_0_20px_rgba(239,68,68,0.85)]" />
          </div>
        )}

        {/* Slightly larger urgent countdown capsule (unkeyed so progress bar transitions smoothly) */}
        <div className="geo-urgent-clock-shell relative z-10 min-w-[116px] sm:min-w-[184px] rounded-2xl border-2 border-rose-300/95 bg-gradient-to-b from-rose-950/96 via-red-950/96 to-slate-950/96 backdrop-blur-xl overflow-hidden shadow-[0_12px_36px_rgba(244,63,94,0.62),0_0_24px_rgba(239,68,68,0.58),inset_0_1px_0_rgba(255,255,255,0.3)]">
          <div className="px-2.5 sm:px-3.5 pt-1 pb-0.5 sm:pb-1 flex flex-col items-center gap-[1px] sm:gap-0.5">
            <span
              className={`text-[7.5px] sm:text-[9px] font-black uppercase tracking-[0.14em] sm:tracking-[0.16em] leading-none whitespace-nowrap ${
                isFinalThree ? 'text-amber-200' : 'text-rose-200'
              }`}
            >
              {getUrgentKicker(clampedSec, isRaceMode)}
            </span>
            <div
              key={reduceMotion ? 'digit-static' : `digit-${clampedSec}`}
              className="geo-urgent-clock-digit-pop flex items-baseline justify-center gap-0.5"
            >
              <span className="geo-urgent-num-text play-display text-[22px] sm:text-[28px] font-black tabular-nums leading-none text-white">
                {clampedSec}
              </span>
              <span className="text-[10px] sm:text-xs font-black uppercase text-rose-200/95 leading-none">
                s
              </span>
            </div>
          </div>
          <div className="h-1.5 bg-white/15 w-full relative overflow-hidden">
            <div
              className="geo-clock-bar-sheen h-full transition-all duration-300 relative bg-gradient-to-r from-red-600 via-rose-400 to-amber-300 shadow-[0_0_14px_rgba(244,63,94,0.95)]"
              style={{ width: `${pct}%` }}
            >
              {pct > 4 && (
                <span
                  aria-hidden="true"
                  className="absolute right-0 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }
)

GeoUrgentClockReplacement.displayName = 'GeoUrgentClockReplacement'

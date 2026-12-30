'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { SnakeArenaCinematicKind } from '@/lib/impacto-play/snake/arenaEvents'

export interface SnakeArenaEventCinematicState {
  id: string
  kind: SnakeArenaCinematicKind
  headline: string
  subline: string
  icon: string
  color: string
  secondaryColor: string
}

interface SnakeArenaEventCinematicProps {
  cinematic: SnakeArenaEventCinematicState | null
}

const EVENT_SHARDS = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2 + (i % 2) * 0.14
  const distVw = 20 + (i % 4) * 7.5
  const distVh = 14 + (i % 3) * 6.5
  return {
    id: i,
    txVw: Math.cos(angle) * distVw,
    tyVh: Math.sin(angle) * distVh,
    rot: (i % 2 === 0 ? 1 : -1) * (110 + (i % 3) * 55),
    delay: (i % 5) * 0.024,
    dur: 0.78 + (i % 3) * 0.14,
  }
})

const KIND_EMOJIS: Record<SnakeArenaCinematicKind, [string, string, string]> = {
  gem_train: ['🚂', '💠', '⚡'],
  volcano_eruption: ['🌋', '🔥', '💎'],
  cosmic_chamber_open: ['🗝️', '👑', '✨'],
  alien_invasion: ['🛸', '👽', '⚡'],
  meteor_shower: ['☄️', '🌠', '💥'],
}

/**
 * Full-screen GPU-composited cinematic banner for special arena events
 * (Gem Train, Cosmic Chamber Unlock, Alien Invasion, Meteor Shower).
 * Pointer events are disabled so players retain full steering & turbo control.
 */
export const SnakeArenaEventCinematic: React.FC<SnakeArenaEventCinematicProps> = React.memo(
  ({ cinematic }) => {
    const prefersReduced = useReducedMotion()
    const emojis = cinematic ? KIND_EMOJIS[cinematic.kind] : ['✨', '⚡', '💎']

    return (
      <div className="pointer-events-none fixed inset-0 z-[36] overflow-hidden select-none">
        <AnimatePresence>
          {cinematic && (
            <motion.div
              key={cinematic.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="absolute inset-0 flex items-start justify-center pt-[16vh] md:pt-[14vh] px-4"
            >
              {/* Subtle radial screen vignette */}
              {!prefersReduced && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: [0, 0.75, 0.35, 0] }}
                  transition={{ duration: 1.95, ease: 'easeOut' }}
                  className="absolute inset-0"
                  style={{
                    background: `radial-gradient(circle at 50% 24%, ${cinematic.color}2e 0%, ${cinematic.secondaryColor}14 38%, transparent 72%)`,
                  }}
                />
              )}

              {/* Burst shards around banner */}
              {!prefersReduced &&
                EVENT_SHARDS.map(sh => (
                  <motion.span
                    key={sh.id}
                    initial={{ opacity: 0, x: 0, y: 0, scale: 0.4, rotate: 0 }}
                    animate={{
                      opacity: [0, 1, 0],
                      x: `${sh.txVw}vw`,
                      y: `${sh.tyVh}vh`,
                      scale: [0.5, 1.15, 0.35],
                      rotate: sh.rot,
                    }}
                    transition={{ duration: sh.dur, delay: sh.delay, ease: 'easeOut' }}
                    className="absolute top-[22vh] text-lg md:text-2xl drop-shadow-[0_0_10px_rgba(255,255,255,0.45)]"
                  >
                    {emojis[sh.id % emojis.length]}
                  </motion.span>
                ))}

              {/* Main Glassmorphic Banner */}
              <motion.div
                initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.88 }}
                animate={
                  prefersReduced
                    ? { opacity: 1 }
                    : { opacity: [0, 1, 1, 0], y: [-24, 0, 0, -12], scale: [0.88, 1.03, 1, 0.96] }
                }
                transition={{ duration: 2.15, times: [0, 0.14, 0.82, 1], ease: 'easeOut' }}
                className="relative max-w-md w-full rounded-3xl bg-slate-950/88 backdrop-blur-xl border px-5 py-3.5 text-center shadow-[0_24px_64px_-12px_rgba(2,6,23,0.95)]"
                style={{
                  borderColor: `${cinematic.color}88`,
                  boxShadow: `0 0 42px -8px ${cinematic.color}66, 0 20px 50px -12px rgba(2,6,23,0.92)`,
                }}
              >
                <div
                  aria-hidden="true"
                  className="absolute inset-x-8 top-0 h-[2px] rounded-full"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${cinematic.color}, ${cinematic.secondaryColor}, transparent)`,
                  }}
                />
                <div className="flex items-center justify-center gap-2.5">
                  <span className="text-2xl md:text-3xl drop-shadow">{cinematic.icon}</span>
                  <span
                    className="text-sm md:text-base font-black tracking-wide uppercase play-display"
                    style={{ color: cinematic.color }}
                  >
                    {cinematic.headline}
                  </span>
                </div>
                <p className="mt-1 text-[11px] md:text-xs font-semibold text-slate-200/95 leading-snug">
                  {cinematic.subline}
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }
)

SnakeArenaEventCinematic.displayName = 'SnakeArenaEventCinematic'

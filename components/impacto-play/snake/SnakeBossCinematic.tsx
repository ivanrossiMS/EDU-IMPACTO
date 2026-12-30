'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

export type SnakeBossCinematicKind =
  | 'boss_spawn'
  | 'phase_2'
  | 'phase_3'
  | 'boss_evolve'
  | 'shell_break'
  | 'siphon_interrupt'
  | 'boss_defeat'

export interface SnakeBossCinematicState {
  id: string
  kind: SnakeBossCinematicKind
  headline: string
  subline: string
  accentValue?: string
}

interface SnakeBossCinematicProps {
  cinematic: SnakeBossCinematicState | null
}

const KIND_THEMES: Record<
  SnakeBossCinematicKind,
  {
    icon: string
    primary: string
    secondary: string
    vignette: string
    emojis: [string, string, string, string]
  }
> = {
  boss_spawn: {
    icon: '👑',
    primary: '#facc15',
    secondary: '#38bdf8',
    vignette: 'rgba(250, 204, 21, 0.52)',
    emojis: ['👑', '🪙', '✨', '⚡'],
  },
  phase_2: {
    icon: '🔥',
    primary: '#fb923c',
    secondary: '#facc15',
    vignette: 'rgba(251, 146, 60, 0.54)',
    emojis: ['🔥', '💣', '⚡', '✨'],
  },
  phase_3: {
    icon: '⚡',
    primary: '#fb7185',
    secondary: '#facc15',
    vignette: 'rgba(244, 63, 94, 0.58)',
    emojis: ['⚡', '🔥', '👑', '💥'],
  },
  boss_evolve: {
    icon: '🔱',
    primary: '#38bdf8',
    secondary: '#facc15',
    vignette: 'rgba(56, 189, 248, 0.56)',
    emojis: ['🔱', '🛡️', '👑', '⚡'],
  },
  shell_break: {
    icon: '💎',
    primary: '#2dd4bf',
    secondary: '#facc15',
    vignette: 'rgba(45, 212, 191, 0.54)',
    emojis: ['💎', '💥', '✨', '🪙'],
  },
  siphon_interrupt: {
    icon: '🧲',
    primary: '#c084fc',
    secondary: '#facc15',
    vignette: 'rgba(192, 132, 252, 0.55)',
    emojis: ['🪙', '✨', '⚡', '🧲'],
  },
  boss_defeat: {
    icon: '🏆',
    primary: '#facc15',
    secondary: '#34d399',
    vignette: 'rgba(250, 204, 21, 0.68)',
    emojis: ['👑', '🪙', '💎', '🎉'],
  },
}

const BURST_SHARDS = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * Math.PI * 2 + (i % 3) * 0.12
  const distVw = 24 + (i % 5) * 8.2
  const distVh = 22 + (i % 4) * 8.2
  return {
    id: i,
    txVw: Math.cos(angle) * distVw,
    tyVh: Math.sin(angle) * distVh,
    rotStart: (angle * 180) / Math.PI,
    rotDelta: (i % 2 === 0 ? 1 : -1) * (120 + (i % 4) * 45),
    delay: (i % 6) * 0.022,
    dur: 0.85 + (i % 4) * 0.15,
    size: 16 + (i % 3) * 6,
  }
})

const RADIAL_RAYS = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  angle: i * 30,
  delay: (i % 3) * 0.025,
  isPrimary: i % 2 === 0,
}))

/**
 * Full-screen GPU-composited Boss event cinematic overlay.
 * Pointer events remain disabled so players keep full steering and turbo control.
 */
export const SnakeBossCinematic: React.FC<SnakeBossCinematicProps> = React.memo(({ cinematic }) => {
  const prefersReduced = useReducedMotion()
  const theme = cinematic ? KIND_THEMES[cinematic.kind] : null

  return (
    <div className="pointer-events-none fixed inset-0 z-[37] overflow-hidden select-none">
      <AnimatePresence>
        {cinematic && theme && (
          <motion.div
            key={cinematic.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="absolute inset-0"
        >
          {/* 1. Smooth Chromatic Radial Flash */}
          <motion.div
            initial={{ opacity: 0, scale: 0.65 }}
            animate={
              prefersReduced
                ? { opacity: [0, 0.34, 0.12, 0], scale: 1 }
                : { opacity: [0, 0.78, 0.34, 0], scale: [0.65, 1.12, 1.32, 1.46] }
            }
            transition={{ duration: prefersReduced ? 0.75 : 0.78, times: [0, 0.16, 0.5, 1], ease: 'easeOut' }}
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at 50% 42%, ${theme.primary}66 0%, ${theme.secondary}33 44%, transparent 82%)`,
            }}
          />

          {/* 2. Screen-Edge Vignette */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 1, 0.68, 0] }}
            transition={{ duration: 1.65, times: [0, 0.14, 0.62, 1], ease: 'easeOut' }}
            className="absolute inset-0"
            style={{
              boxShadow: `inset 0 0 155px ${theme.vignette}, inset 0 0 58px ${theme.secondary}66`,
            }}
          />

          {!prefersReduced && (
            <>
              {/* 3. Expanding Twin Shockwave Rings */}
              <motion.div
                initial={{ opacity: 0.92, scale: 0.22 }}
                animate={{ opacity: 0, scale: 2.35 }}
                transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                className="absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 w-[34vmax] h-[34vmax] rounded-full border-4"
                style={{
                  borderColor: theme.primary,
                  boxShadow: `0 0 70px ${theme.primary}99, inset 0 0 40px ${theme.secondary}66`,
                }}
              />
              <motion.div
                initial={{ opacity: 0.85, scale: 0.32 }}
                animate={{ opacity: 0, scale: 1.9 }}
                transition={{ duration: 0.68, delay: 0.06, ease: 'easeOut' }}
                className="absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 w-[24vmax] h-[24vmax] rounded-full border-2"
                style={{
                  borderColor: '#ffffff',
                  boxShadow: `0 0 42px ${theme.secondary}`,
                }}
              />

              {/* 4. Radial Speed Beams */}
              {RADIAL_RAYS.map(ray => (
                <motion.div
                  key={`boss-ray-${ray.id}`}
                  initial={{ opacity: 0, scaleX: 0.18 }}
                  animate={{ opacity: [0, ray.isPrimary ? 0.85 : 0.55, 0], scaleX: [0.18, 1.28, 1.65] }}
                  transition={{ duration: 0.72, delay: ray.delay, ease: 'easeOut' }}
                  style={{
                    transform: `rotate(${ray.angle}deg)`,
                    background: `linear-gradient(90deg, transparent 0%, ${
                      ray.isPrimary ? theme.primary : theme.secondary
                    }99 48%, #ffffffcc 78%, transparent 100%)`,
                  }}
                  className="absolute left-1/2 top-[42%] w-[52vmax] h-[2.5px] -translate-y-1/2 origin-left rounded-full"
                />
              ))}

              {/* 5. 360° Confetti / Coin / Crystal Shards */}
              {BURST_SHARDS.map(shard => (
                <motion.div
                  key={`boss-shard-${shard.id}`}
                  initial={{ opacity: 0, x: 0, y: 0, scale: 0.35, rotate: shard.rotStart }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    x: [`0vw`, `${shard.txVw}vw`],
                    y: [`0vh`, `${shard.tyVh}vh`],
                    scale: [0.35, 1.15, 0.7],
                    rotate: shard.rotStart + shard.rotDelta,
                  }}
                  transition={{
                    duration: shard.dur,
                    delay: shard.delay,
                    times: [0, 0.18, 0.65, 1],
                    ease: 'easeOut',
                  }}
                  style={{ fontSize: shard.size }}
                  className="absolute left-1/2 top-[42%] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_10px_rgba(250,204,21,0.75)]"
                >
                  {theme.emojis[shard.id % theme.emojis.length]}
                </motion.div>
              ))}
            </>
          )}

          {/* 6. Sleek Floating Hologram Banner */}
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.84 }}
            animate={{ opacity: [0, 1, 1, 0], y: [20, 0, 0, -14], scale: [0.84, 1.04, 1, 0.96] }}
            transition={{ duration: 2.15, times: [0, 0.14, 0.8, 1], ease: 'easeOut' }}
            className="absolute inset-x-0 top-[24%] flex justify-center px-4"
          >
            <div
              className="relative overflow-hidden rounded-3xl border-2 px-5 py-3 sm:px-7 sm:py-3.5 shadow-2xl flex items-center gap-3.5 max-w-md"
              style={{
                background: `linear-gradient(135deg, rgba(2,6,23,0.96) 0%, ${theme.primary}2b 65%, ${theme.secondary}26 100%)`,
                borderColor: `${theme.primary}dd`,
                boxShadow: `0 18px 50px -10px ${theme.primary}88, inset 0 1px 0 rgba(255,255,255,0.28)`,
              }}
            >
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl sm:text-3xl shrink-0 border shadow-lg"
                style={{
                  background: `linear-gradient(135deg, ${theme.primary}44, ${theme.secondary}36)`,
                  borderColor: `${theme.primary}aa`,
                  boxShadow: `0 0 22px ${theme.primary}77`,
                }}
              >
                {theme.icon}
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm sm:text-base font-black tracking-wide text-white uppercase drop-shadow">
                    {cinematic.headline}
                  </p>
                  {cinematic.accentValue && (
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-black text-slate-950 shadow"
                      style={{ background: theme.primary }}
                    >
                      {cinematic.accentValue}
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold text-slate-200 mt-0.5">{cinematic.subline}</p>
              </div>
            </div>
          </motion.div>
        </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})

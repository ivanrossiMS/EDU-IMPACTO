'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

export interface SnakePhoenixExplosionState {
  id: string
  keptMass: number
  massPct: number
  knockedBackCount: number
}

interface SnakePhoenixExplosionCinematicProps {
  explosion: SnakePhoenixExplosionState | null
}

const EXPLOSION_SHARDS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.11
  const distVw = 28 + (i % 4) * 7.5
  const distVh = 24 + (i % 3) * 7.5
  const palette = ['#ffffff', '#fef08a', '#fde047', '#fb923c', '#f97316', '#f43f5e']
  const kinds = ['feather', 'diamond', 'spark', 'emoji'] as const
  const emojis = ['🔥', '💥', '✨', '⚡']
  return {
    id: i,
    txVw: Math.cos(angle) * distVw,
    tyVh: Math.sin(angle) * distVh,
    rotStart: (angle * 180) / Math.PI + 90,
    rotDelta: (i % 2 === 0 ? 1 : -1) * (95 + (i % 3) * 35),
    scalePeak: 0.95 + (i % 3) * 0.2,
    delay: 0.08 + (i % 4) * 0.06,
    dur: 1.4 + (i % 3) * 0.18,
    color: palette[i % palette.length],
    kind: kinds[i % kinds.length],
    emoji: emojis[i % emojis.length],
    size: 16 + (i % 3) * 5,
  }
})

const SUNBURST_BEAMS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  angle: i * 36,
  delay: 0.05 + (i % 3) * 0.05,
  isPrimary: i % 2 === 0,
}))

const PERIMETER_EMBERS = Array.from({ length: 8 }, (_, i) => ({
  id: i,
  leftPct: i < 4 ? 4 + i * 5 : 80 + (i - 4) * 5,
  delay: 0.1 + (i % 4) * 0.15,
  dur: 1.55 + (i % 3) * 0.22,
  size: 15 + (i % 2) * 4,
  glyph: i % 3 === 0 ? '🔥' : i % 3 === 1 ? '✨' : '💥',
}))

/**
 * Full-screen GPU-composited Phoenix Supernova & Rebirth cinematic overlay.
 * Leaves pointer events disabled so the player keeps full steering control after rebirth.
 */
export const SnakePhoenixExplosionCinematic: React.FC<SnakePhoenixExplosionCinematicProps> = React.memo(
  ({ explosion }) => {
    const prefersReduced = useReducedMotion()

    return (
      <div className="pointer-events-none fixed inset-0 z-[38] overflow-hidden select-none">
        <AnimatePresence>
          {explosion && (
            <motion.div
              key={explosion.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22 }}
              className="absolute inset-0"
            >
              {/* 1. Rich Edge-Only Phoenix Aura */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={prefersReduced ? { opacity: [0, 0.35, 0] } : { opacity: [0, 0.64, 0.44, 0] }}
                transition={{ duration: 1.55, times: [0, 0.25, 0.62, 1], ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, transparent 32%, rgba(251,146,60,0.54) 68%, rgba(225,29,72,0.64) 100%)',
                }}
              />

              {/* 2. Molten Inferno Screen-Edge Vignette */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.96, 0.72, 0] }}
                transition={{ duration: 2.15, times: [0, 0.22, 0.66, 1], ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
                style={{
                  boxShadow:
                    'inset 0 0 165px rgba(249, 115, 22, 0.72), inset 0 0 60px rgba(250, 204, 21, 0.56)',
                }}
              />

              {/* 3. Rich Outer Sunburst & Radial Fire Beams */}
              {!prefersReduced && (
                <>
                  <motion.div
                    initial={{ opacity: 0, scale: 0.55, rotate: -8 }}
                    animate={{ opacity: [0, 0.72, 0.45, 0], scale: [0.55, 1.12, 1.38, 1.55], rotate: 14 }}
                    transition={{ duration: 1.7, times: [0, 0.24, 0.62, 1], ease: [0.22, 1, 0.36, 1] }}
                    className="absolute -inset-16"
                    style={{
                      background:
                        'repeating-conic-gradient(from 0deg at 50% 50%, rgba(254,240,138,0.45) 0deg 3deg, rgba(251,146,60,0.28) 3deg 8deg, transparent 8deg 22.5deg)',
                      maskImage: 'radial-gradient(circle at center, transparent 34%, black 72%, transparent 98%)',
                      WebkitMaskImage: 'radial-gradient(circle at center, transparent 34%, black 72%, transparent 98%)',
                    }}
                  />

                  {SUNBURST_BEAMS.map(beam => (
                    <motion.div
                      key={`phx-beam-${beam.id}`}
                      initial={{ opacity: 0, scaleX: 0.28 }}
                      animate={{ opacity: [0, beam.isPrimary ? 0.85 : 0.62, 0], scaleX: [0.28, 1.24, 1.6] }}
                      transition={{ duration: 1.28, delay: beam.delay, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        transform: `rotate(${beam.angle}deg)`,
                      }}
                      className={
                        beam.isPrimary
                          ? 'absolute left-1/2 top-1/2 w-[66vmax] h-[3px] origin-left bg-gradient-to-r from-transparent via-amber-300 to-transparent rounded-full'
                          : 'absolute left-1/2 top-1/2 w-[58vmax] h-[2px] origin-left bg-gradient-to-r from-transparent via-orange-500 to-transparent rounded-full'
                      }
                    />
                  ))}

                  {/* 4. Crisp Plasma Shockwave Ring */}
                  <motion.div
                    initial={{ opacity: 0, scale: 0.22 }}
                    animate={{ opacity: [0, 0.92, 0.6, 0], scale: [0.22, 1.55, 2.75] }}
                    transition={{ duration: 1.48, times: [0, 0.2, 0.6, 1], ease: [0.22, 1, 0.36, 1] }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[42vmax] h-[42vmax] rounded-full border-[4.5px] border-amber-300"
                    style={{
                      boxShadow: '0 0 60px rgba(251,146,60,0.9)',
                    }}
                  />

                  {/* 5. Vector Phoenix Wings */}
                  <motion.div
                    initial={{ opacity: 0, scale: 0.45, y: 14 }}
                    animate={{
                      opacity: [0, 0.88, 0.72, 0],
                      scale: [0.45, 1.04, 1.14, 1.24],
                      y: [14, -6, -16, -28],
                    }}
                    transition={{ duration: 1.85, times: [0, 0.26, 0.68, 1], ease: [0.22, 1, 0.36, 1] }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(86vw,680px)] max-h-[54vh] flex items-center justify-center"
                  >
                    <svg
                      viewBox="0 0 600 280"
                      className="w-full h-auto drop-shadow-[0_0_38px_rgba(251,146,60,0.85)]"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="phx-wing-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
                          <stop offset="28%" stopColor="#fde047" stopOpacity="0.92" />
                          <stop offset="65%" stopColor="#fb923c" stopOpacity="0.85" />
                          <stop offset="100%" stopColor="#e11d48" stopOpacity="0.72" />
                        </linearGradient>
                        <linearGradient id="phx-core-grad" x1="50%" y1="0%" x2="50%" y2="100%">
                          <stop offset="0%" stopColor="#ffffff" />
                          <stop offset="45%" stopColor="#fde047" />
                          <stop offset="100%" stopColor="#f97316" />
                        </linearGradient>
                      </defs>

                      {/* Left Wing Layers */}
                      <path
                        d="M286 156 C220 120, 118 42, 18 28 C64 78, 128 118, 224 148 Z"
                        fill="url(#phx-wing-grad)"
                      />
                      <path
                        d="M284 166 C210 144, 122 98, 42 96 C92 134, 158 158, 240 170 Z"
                        fill="url(#phx-wing-grad)"
                        opacity="0.88"
                      />
                      <path
                        d="M286 178 C222 174, 150 156, 86 164 C132 192, 192 200, 260 192 Z"
                        fill="url(#phx-wing-grad)"
                        opacity="0.75"
                      />

                      {/* Right Wing Layers */}
                      <path
                        d="M314 156 C380 120, 482 42, 582 28 C536 78, 472 118, 376 148 Z"
                        fill="url(#phx-wing-grad)"
                      />
                      <path
                        d="M316 166 C390 144, 478 98, 558 96 C508 134, 442 158, 360 170 Z"
                        fill="url(#phx-wing-grad)"
                        opacity="0.88"
                      />
                      <path
                        d="M314 178 C378 174, 450 156, 514 164 C468 192, 408 200, 340 192 Z"
                        fill="url(#phx-wing-grad)"
                        opacity="0.75"
                      />

                      {/* Phoenix Solar Crest & Tail Plume */}
                      <path
                        d="M300 54 L322 126 L300 182 L278 126 Z"
                        fill="url(#phx-core-grad)"
                      />
                      <path
                        d="M286 184 L300 256 L314 184 L300 202 Z"
                        fill="url(#phx-wing-grad)"
                        opacity="0.85"
                      />
                    </svg>
                  </motion.div>

                  {/* 6. 360° Full-Screen Shards, Flame Feathers & Arcade Sparks */}
                  {EXPLOSION_SHARDS.map(shard => (
                    <motion.div
                      key={`phx-shard-${shard.id}`}
                      initial={{ opacity: 0, x: 0, y: 0, scale: 0.3, rotate: shard.rotStart }}
                      animate={{
                        opacity: [0, 1, 0.95, 0],
                        x: `${shard.txVw}vw`,
                        y: `${shard.tyVh}vh`,
                        scale: [0.3, shard.scalePeak, 0.55],
                        rotate: shard.rotStart + shard.rotDelta,
                      }}
                      transition={{
                        duration: shard.dur,
                        delay: shard.delay,
                        times: [0, 0.18, 0.65, 1],
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                    >
                      {shard.kind === 'emoji' ? (
                        <span
                          style={{
                            fontSize: shard.size,
                            filter: `drop-shadow(0 0 12px ${shard.color})`,
                          }}
                        >
                          {shard.emoji}
                        </span>
                      ) : shard.kind === 'feather' ? (
                        <div
                          className="rounded-full"
                          style={{
                            width: shard.size * 1.45,
                            height: shard.size * 0.42,
                            background: `linear-gradient(90deg, #ffffff, ${shard.color}, transparent)`,
                            boxShadow: `0 0 18px ${shard.color}`,
                          }}
                        />
                      ) : shard.kind === 'diamond' ? (
                        <div
                          className="rotate-45 rounded-[3px]"
                          style={{
                            width: shard.size * 0.72,
                            height: shard.size * 0.72,
                            background: shard.color,
                            boxShadow: `0 0 16px ${shard.color}`,
                          }}
                        />
                      ) : (
                        <div
                          className="rounded-full"
                          style={{
                            width: shard.size * 0.52,
                            height: shard.size * 0.52,
                            background: shard.color,
                            boxShadow: `0 0 16px ${shard.color}`,
                          }}
                        />
                      )}
                    </motion.div>
                  ))}

                  {/* 7. Rising Edge Embers */}
                  {PERIMETER_EMBERS.map(em => (
                    <motion.span
                      key={`phx-rise-${em.id}`}
                      initial={{ y: '104vh', opacity: 0, scale: 0.75 }}
                      animate={{
                        y: ['102vh', '12vh'],
                        opacity: [0, 0.95, 0.85, 0],
                        scale: [0.75, 1.15, 0.85],
                      }}
                      transition={{ duration: em.dur, delay: em.delay, ease: 'easeOut' }}
                      style={{ left: `${em.leftPct}%`, fontSize: em.size }}
                      className="absolute top-0 drop-shadow-[0_0_12px_rgba(251,146,60,0.9)]"
                    >
                      {em.glyph}
                    </motion.span>
                  ))}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }
)

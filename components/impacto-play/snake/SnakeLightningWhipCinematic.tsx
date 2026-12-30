'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

export interface SnakeLightningWhipCinematicState {
  id: string
}

interface SnakeLightningWhipCinematicProps {
  cinematic: SnakeLightningWhipCinematicState | null
}

const ELECTRIC_SHARDS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.12
  const distVw = 28 + (i % 4) * 7.5
  const distVh = 24 + (i % 3) * 7.5
  const palette = ['#ffffff', '#fef08a', '#fde047', '#38bdf8', '#22d3ee', '#a5f3fc']
  const kinds = ['bolt', 'diamond', 'spark', 'emoji'] as const
  const emojis = ['⚡', '🌩️', '💥', '✨']
  return {
    id: i,
    txVw: Math.cos(angle) * distVw,
    tyVh: Math.sin(angle) * distVh,
    rotStart: (angle * 180) / Math.PI,
    rotDelta: (i % 2 === 0 ? 1 : -1) * (105 + (i % 3) * 35),
    scalePeak: 0.95 + (i % 3) * 0.2,
    delay: 0.08 + (i % 4) * 0.06,
    dur: 1.35 + (i % 3) * 0.18,
    color: palette[i % palette.length],
    kind: kinds[i % kinds.length],
    emoji: emojis[i % emojis.length],
    size: 16 + (i % 3) * 5,
  }
})

const VOLT_RAYS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  angle: i * 36,
  delay: 0.05 + (i % 3) * 0.05,
  isPrimary: i % 2 === 0,
}))

const CORNER_ARCS = [
  { id: 'tl', className: 'left-0 top-0', path: 'M 0 120 L 44 76 L 32 54 L 88 26 L 128 0' },
  { id: 'tr', className: 'right-0 top-0 -scale-x-100', path: 'M 0 120 L 44 76 L 32 54 L 88 26 L 128 0' },
  { id: 'bl', className: 'left-0 bottom-0 -scale-y-100', path: 'M 0 120 L 44 76 L 32 54 L 88 26 L 128 0' },
  { id: 'br', className: 'right-0 bottom-0 -scale-x-100 -scale-y-100', path: 'M 0 120 L 44 76 L 32 54 L 88 26 L 128 0' },
] as const

/**
 * Full-screen GPU-composited Chicote Elétrico (lightning_dash) activation cinematic.
 * Pointer events stay disabled so players maintain full steering & turbo control.
 */
export const SnakeLightningWhipCinematic: React.FC<SnakeLightningWhipCinematicProps> = React.memo(
  ({ cinematic }) => {
    const prefersReduced = useReducedMotion()

    return (
      <div className="pointer-events-none fixed inset-0 z-[38] overflow-hidden select-none">
        <AnimatePresence>
          {cinematic && (
            <motion.div
              key={cinematic.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0"
            >
              {/* 1. Rich Edge-Only Electric Cyan/Gold Aura */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={prefersReduced ? { opacity: [0, 0.35, 0] } : { opacity: [0, 0.62, 0.42, 0] }}
                transition={{
                  duration: 1.55,
                  times: [0, 0.25, 0.62, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, transparent 32%, rgba(56,189,248,0.52) 68%, rgba(253,224,71,0.56) 100%)',
                }}
              />

              {/* 2. High-Voltage Screen-Edge Frame */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.96, 0.72, 0] }}
                transition={{ duration: 2.15, times: [0, 0.22, 0.66, 1], ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
                style={{
                  boxShadow:
                    'inset 0 0 165px rgba(56, 189, 248, 0.68), inset 0 0 60px rgba(253, 224, 71, 0.54)',
                }}
              />

              {!prefersReduced && (
                <>
                  {/* 3. Rich Outer Electric Rays */}
                  {VOLT_RAYS.map(ray => (
                    <motion.div
                      key={`whip-ray-${ray.id}`}
                      initial={{ opacity: 0, scaleX: 0.28 }}
                      animate={{ opacity: [0, ray.isPrimary ? 0.85 : 0.62, 0], scaleX: [0.28, 1.24, 1.6] }}
                      transition={{ duration: 1.28, delay: ray.delay, ease: [0.22, 1, 0.36, 1] }}
                      style={{ transform: `rotate(${ray.angle}deg)` }}
                      className={
                        ray.isPrimary
                          ? 'absolute left-1/2 top-1/2 w-[66vmax] h-[3px] origin-left bg-gradient-to-r from-transparent via-yellow-300 to-transparent rounded-full'
                          : 'absolute left-1/2 top-1/2 w-[58vmax] h-[2px] origin-left bg-gradient-to-r from-transparent via-sky-400 to-transparent rounded-full'
                      }
                    />
                  ))}

                  {/* 4. Crisp Electromagnetic Shockwave */}
                  <motion.div
                    initial={{ opacity: 0, scale: 0.22 }}
                    animate={{ opacity: [0, 0.92, 0.6, 0], scale: [0.22, 1.55, 2.75] }}
                    transition={{ duration: 1.48, times: [0, 0.2, 0.6, 1], ease: [0.22, 1, 0.36, 1] }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[42vmax] h-[42vmax] rounded-full border-[4.5px] border-sky-300"
                    style={{
                      boxShadow: '0 0 60px rgba(56,189,248,0.88)',
                    }}
                  />

                  {/* 5. Sweeping SVG Electric Whip Lash (vivid & deliberate) */}
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: [0, 0.92, 0.78, 0], scale: [0.9, 1.02, 1.04, 1.06] }}
                    transition={{ duration: 1.78, times: [0, 0.24, 0.66, 1], ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 flex items-center justify-center"
                  >
                    <svg
                      viewBox="0 0 1200 600"
                      preserveAspectRatio="none"
                      className="w-full h-full drop-shadow-[0_0_24px_rgba(56,189,248,0.85)]"
                      aria-hidden="true"
                    >
                      {/* Primary S-Curve Whip Outer Cyan Plasma */}
                      <motion.path
                        d="M 40 500 C 260 540, 390 190, 610 290 C 810 380, 920 150, 1135 95"
                        fill="none"
                        stroke="#38bdf8"
                        strokeOpacity="0.55"
                        strokeWidth="20"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.36, ease: [0.12, 0.95, 0.25, 1] }}
                      />
                      {/* Primary S-Curve Whip Electric Gold Aura */}
                      <motion.path
                        d="M 40 500 C 260 540, 390 190, 610 290 C 810 380, 920 150, 1135 95"
                        fill="none"
                        stroke="#fde047"
                        strokeWidth="8.5"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.34, ease: [0.12, 0.95, 0.25, 1] }}
                      />
                      {/* Primary Whip White-Hot Core */}
                      <motion.path
                        d="M 40 500 C 260 540, 390 190, 610 290 C 810 380, 920 150, 1135 95"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.32, ease: [0.12, 0.95, 0.25, 1] }}
                      />

                      {/* Counter-Sweep Jagged Whip Arc */}
                      <motion.path
                        d="M 70 115 L 265 185 L 238 228 L 485 268 L 460 320 L 745 335 L 720 385 L 980 420 L 1125 490"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="5"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.42, delay: 0.08, ease: 'easeOut' }}
                      />
                      <motion.path
                        d="M 70 115 L 265 185 L 238 228 L 485 268 L 460 320 L 745 335 L 720 385 L 980 420 L 1125 490"
                        fill="none"
                        stroke="#ffffff"
                        strokeWidth="2"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.4, delay: 0.08, ease: 'easeOut' }}
                      />

                      {/* Whip Tip Crackling Fork Bolts */}
                      <motion.path
                        d="M 1030 140 L 1095 65 M 1075 112 L 1165 128 M 1090 105 L 1140 35"
                        fill="none"
                        stroke="#fef08a"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        initial={{ pathLength: 0, opacity: 0 }}
                        animate={{ pathLength: 1, opacity: [0, 1, 0] }}
                        transition={{ duration: 0.45, delay: 0.22, ease: 'easeOut' }}
                      />
                    </svg>
                  </motion.div>

                  {/* 7. Corner Tesla Coil Arcs (smooth fade, zero flicker) */}
                  {CORNER_ARCS.map(arc => (
                    <motion.svg
                      key={arc.id}
                      viewBox="0 0 140 140"
                      className={`absolute ${arc.className} w-28 h-28 sm:w-36 sm:h-36`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: [0, 0.88, 0.65, 0] }}
                      transition={{ duration: 1.65, times: [0, 0.24, 0.65, 1], ease: [0.22, 1, 0.36, 1] }}
                      aria-hidden="true"
                    >
                      <path
                        d={arc.path}
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={arc.path}
                        fill="none"
                        stroke="#fef08a"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </motion.svg>
                  ))}

                  {/* 8. 360° Electric Shards, Lightning Bolts & Plasma Diamonds */}
                  {ELECTRIC_SHARDS.map(shard => (
                    <motion.div
                      key={`whip-shard-${shard.id}`}
                      initial={{ opacity: 0, x: 0, y: 0, scale: 0.3, rotate: shard.rotStart }}
                      animate={{
                        opacity: [0, 1, 0.95, 0],
                        x: `${shard.txVw}vw`,
                        y: `${shard.tyVh}vh`,
                        scale: [0.3, shard.scalePeak, 0.52],
                        rotate: shard.rotStart + shard.rotDelta,
                      }}
                      transition={{
                        duration: shard.dur,
                        delay: shard.delay,
                        times: [0, 0.22, 0.68, 1],
                        ease: [0.22, 1, 0.36, 1],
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
                      ) : shard.kind === 'bolt' ? (
                        <div
                          className="rounded-full"
                          style={{
                            width: shard.size * 1.65,
                            height: shard.size * 0.28,
                            background: `linear-gradient(90deg, #ffffff, ${shard.color}, transparent)`,
                            boxShadow: `0 0 18px ${shard.color}`,
                          }}
                        />
                      ) : shard.kind === 'diamond' ? (
                        <div
                          className="rotate-45 rounded-[3px]"
                          style={{
                            width: shard.size * 0.7,
                            height: shard.size * 0.7,
                            background: shard.color,
                            boxShadow: `0 0 16px ${shard.color}`,
                          }}
                        />
                      ) : (
                        <div
                          className="rounded-full"
                          style={{
                            width: shard.size * 0.5,
                            height: shard.size * 0.5,
                            background: shard.color,
                            boxShadow: `0 0 16px ${shard.color}`,
                          }}
                        />
                      )}
                    </motion.div>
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

'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

export interface SnakeMidasCinematicState {
  id: string
}

interface SnakeMidasCinematicProps {
  cinematic: SnakeMidasCinematicState | null
}

const GOLD_SHARDS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.1
  const distVw = 28 + (i % 4) * 7.5
  const distVh = 24 + (i % 3) * 7.5
  const palette = ['#ffffff', '#fefce8', '#fef08a', '#facc15', '#f59e0b', '#fbbf24']
  const kinds = ['coin', 'diamond', 'glint', 'emoji'] as const
  const emojis = ['✨', '🌟', '🪙', '💫']
  return {
    id: i,
    txVw: Math.cos(angle) * distVw,
    tyVh: Math.sin(angle) * distVh,
    rotStart: (angle * 180) / Math.PI,
    rotDelta: (i % 2 === 0 ? 1 : -1) * (110 + (i % 3) * 40),
    scalePeak: 0.95 + (i % 3) * 0.2,
    delay: 0.08 + (i % 4) * 0.06,
    dur: 1.38 + (i % 3) * 0.18,
    color: palette[i % palette.length],
    kind: kinds[i % kinds.length],
    emoji: emojis[i % emojis.length],
    size: 16 + (i % 3) * 5,
  }
})

const PRISM_RAYS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  angle: i * 36,
  delay: 0.05 + (i % 3) * 0.05,
  isPrimary: i % 2 === 0,
}))

const GOLD_CASCADE = Array.from({ length: 8 }, (_, i) => ({
  id: i,
  leftPct: i < 4 ? 4 + i * 5 : 80 + (i - 4) * 5,
  delay: 0.1 + (i % 4) * 0.15,
  dur: 1.55 + (i % 3) * 0.22,
  size: 15 + (i % 2) * 4,
  glyph: i % 3 === 0 ? '✨' : i % 3 === 1 ? '🌟' : '🪙',
}))

/**
 * Full-screen GPU-composited Midas 24K Gold Alchemy activation cinematic.
 * Pointer-events remain disabled so the player keeps full steering control.
 */
export const SnakeMidasCinematic: React.FC<SnakeMidasCinematicProps> = React.memo(({ cinematic }) => {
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
            transition={{ duration: 0.22 }}
            className="absolute inset-0"
          >
            {/* 1. Rich Edge-Only 24K Gold Radial Aura */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={prefersReduced ? { opacity: [0, 0.35, 0] } : { opacity: [0, 0.62, 0.42, 0] }}
              transition={{ duration: 1.55, times: [0, 0.25, 0.62, 1], ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(circle at 50% 50%, transparent 32%, rgba(250,204,21,0.52) 68%, rgba(245,158,11,0.64) 100%)',
              }}
            />

            {/* 2. Luxury 24K Gold Screen-Edge Frame */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0, 0.96, 0.72, 0] }}
              transition={{ duration: 2.15, times: [0, 0.22, 0.66, 1], ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-0"
              style={{
                boxShadow:
                  'inset 0 0 165px rgba(250, 204, 21, 0.68), inset 0 0 60px rgba(254, 240, 138, 0.52)',
              }}
            />

            {!prefersReduced && (
              <>
                {/* 3. Rich Radial Golden Sunburst & Beams */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.55, rotate: -8 }}
                  animate={{ opacity: [0, 0.72, 0.45, 0], scale: [0.55, 1.12, 1.38, 1.55], rotate: 14 }}
                  transition={{ duration: 1.7, times: [0, 0.24, 0.62, 1], ease: [0.22, 1, 0.36, 1] }}
                  className="absolute -inset-16"
                  style={{
                    background:
                      'repeating-conic-gradient(from 0deg at 50% 50%, rgba(254,249,195,0.45) 0deg 3deg, rgba(250,204,21,0.28) 3deg 8deg, transparent 8deg 22.5deg)',
                    maskImage: 'radial-gradient(circle at center, transparent 34%, black 72%, transparent 98%)',
                    WebkitMaskImage: 'radial-gradient(circle at center, transparent 34%, black 72%, transparent 98%)',
                  }}
                />

                {PRISM_RAYS.map(ray => (
                  <motion.div
                    key={`midas-ray-${ray.id}`}
                    initial={{ opacity: 0, scaleX: 0.28 }}
                    animate={{ opacity: [0, ray.isPrimary ? 0.85 : 0.62, 0], scaleX: [0.28, 1.24, 1.6] }}
                    transition={{ duration: 1.28, delay: ray.delay, ease: [0.22, 1, 0.36, 1] }}
                    style={{ transform: `rotate(${ray.angle}deg)` }}
                    className={
                      ray.isPrimary
                        ? 'absolute left-1/2 top-1/2 w-[66vmax] h-[3px] origin-left bg-gradient-to-r from-transparent via-yellow-300 to-transparent rounded-full'
                        : 'absolute left-1/2 top-1/2 w-[58vmax] h-[2px] origin-left bg-gradient-to-r from-transparent via-amber-400 to-transparent rounded-full'
                    }
                  />
                ))}

                {/* 4. Crisp Liquid-Gold Shockwave Ring */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.22 }}
                  animate={{ opacity: [0, 0.92, 0.6, 0], scale: [0.22, 1.55, 2.75] }}
                  transition={{ duration: 1.48, times: [0, 0.2, 0.6, 1], ease: [0.22, 1, 0.36, 1] }}
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[42vmax] h-[42vmax] rounded-full border-[4.5px] border-yellow-200"
                  style={{
                    boxShadow: '0 0 60px rgba(250,204,21,0.88)',
                  }}
                />

                {/* 5. Vector Midas Star-Crown Emblem */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.45, rotate: -10 }}
                  animate={{
                    opacity: [0, 0.88, 0.72, 0],
                    scale: [0.45, 1.02, 1.12, 1.22],
                    rotate: [-10, 0, 5, 10],
                  }}
                  transition={{ duration: 1.85, times: [0, 0.26, 0.68, 1], ease: [0.22, 1, 0.36, 1] }}
                  className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(70vw,390px)] max-h-[46vh] flex items-center justify-center"
                >
                  <svg
                    viewBox="0 0 320 320"
                    className="w-full h-auto drop-shadow-[0_0_38px_rgba(250,204,21,0.88)]"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="midas-gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="32%" stopColor="#fef08a" />
                        <stop offset="70%" stopColor="#facc15" />
                        <stop offset="100%" stopColor="#d97706" />
                      </linearGradient>
                    </defs>
                    <circle
                      cx="160"
                      cy="160"
                      r="116"
                      fill="none"
                      stroke="url(#midas-gold-grad)"
                      strokeWidth="3"
                      strokeDasharray="16 10"
                      opacity="0.72"
                    />
                    {/* 4-Point Alchemical Gold Starburst */}
                    <path
                      d="M160 18 L184 136 L302 160 L184 184 L160 302 L136 184 L18 160 L136 136 Z"
                      fill="url(#midas-gold-grad)"
                      opacity="0.88"
                    />
                    {/* Secondary Diagonal Diamond Glint */}
                    <path
                      d="M160 72 L176 144 L248 160 L176 176 L160 248 L144 176 L72 160 L144 144 Z"
                      fill="#ffffff"
                      opacity="0.78"
                    />
                  </svg>
                </motion.div>

                {/* 6. 360° Golden Confetti, Coins & Diamond Facets */}
                {GOLD_SHARDS.map(shard => (
                  <motion.div
                    key={`midas-shard-${shard.id}`}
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
                    ) : shard.kind === 'coin' ? (
                      <div
                        className="rounded-full border-2 border-white/90"
                        style={{
                          width: shard.size * 0.86,
                          height: shard.size * 0.86,
                          background: 'linear-gradient(135deg, #ffffff 0%, #fde047 45%, #d97706 100%)',
                          boxShadow: `0 0 16px ${shard.color}`,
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
                          width: shard.size * 1.4,
                          height: shard.size * 0.34,
                          background: `linear-gradient(90deg, #ffffff, ${shard.color}, transparent)`,
                          boxShadow: `0 0 14px ${shard.color}`,
                        }}
                      />
                    )}
                  </motion.div>
                ))}

                  {/* 7. Golden Sparkle Cascade */}
                {GOLD_CASCADE.map(g => (
                  <motion.span
                    key={`midas-fall-${g.id}`}
                    initial={{ y: '-8vh', opacity: 0, scale: 0.75 }}
                    animate={{
                      y: ['-6vh', '104vh'],
                      opacity: [0, 0.95, 0.85, 0],
                      scale: [0.75, 1.15, 0.85],
                    }}
                    transition={{ duration: g.dur, delay: g.delay, ease: 'easeInOut' }}
                    style={{ left: `${g.leftPct}%`, fontSize: g.size }}
                    className="absolute top-0 drop-shadow-[0_0_12px_rgba(250,204,21,0.9)]"
                  >
                    {g.glyph}
                  </motion.span>
                ))}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
})

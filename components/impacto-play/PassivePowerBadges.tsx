'use client'

import React from 'react'
import { motion, useReducedMotion, type TargetAndTransition, type Transition } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import {
  PASSIVE_POWERS_CATALOG,
  type PassiveMatchRuntimeState,
  type PassivePowerId,
} from '@/lib/impacto-play/passivePowers'
import {
  getPassivePowerDynamicCopy,
  normalizePassivePowerEffects,
  type PassivePowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import { cn } from '@/lib/utils'

export type AvatarCrestSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl'
export type EmblemVisualSize = 'micro' | 'sm' | 'md' | 'lg' | 'shop'

type AuraEffectKind =
  | 'lightning'
  | 'wave'
  | 'embers'
  | 'dragon_breath'
  | 'clockwork'
  | 'gold_sheen'
  | 'radar_eye'
  | 'shockwave'
  | 'laurel_thrust'
  | 'quantum_ghost'
  | 'supernova'
  | 'cryo_crystal'
  | 'abyss_wave'
  | 'arcane_orbit'
  | 'prism_halo'
  | 'pirate_compass'

interface PassiveEmblemChoreography {
  auraEffect: AuraEffectKind
  emojiAnimate: TargetAndTransition
  emojiTransition: Transition
  badgePulseAnimate: TargetAndTransition
  badgePulseTransition: Transition
}

/**
 * Every single one of the 15 Legendary Passive Powers has a completely distinct,
 * GPU-composited (transform + opacity) signature animation and aura choreography.
 */
export const PASSIVE_EMBLEM_CHOREOGRAPHIES: Record<PassivePowerId, PassiveEmblemChoreography> = {
  zeus: {
    auraEffect: 'lightning',
    emojiAnimate: {
      scale: [1, 1.24, 0.94, 1.2, 1],
      rotate: [0, -14, 12, -8, 0],
      y: [0, -2, 1, -2, 0],
    },
    emojiTransition: {
      duration: 1.5,
      repeat: Infinity,
      repeatDelay: 0.65,
      times: [0, 0.14, 0.28, 0.42, 1],
      ease: 'easeOut',
    },
    badgePulseAnimate: { opacity: [0.55, 1, 0.4, 1, 0.55], scale: [1, 1.07, 1, 1.05, 1] },
    badgePulseTransition: { duration: 1.5, repeat: Infinity, repeatDelay: 0.65 },
  },
  poseidon: {
    auraEffect: 'wave',
    emojiAnimate: {
      y: [0, -4, 1, -2.5, 0],
      rotate: [-9, 9, -6, 6, -9],
      scale: [1, 1.1, 0.97, 1.08, 1],
    },
    emojiTransition: { duration: 2.6, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { rotate: [0, 360] },
    badgePulseTransition: { duration: 5.5, repeat: Infinity, ease: 'linear' },
  },
  fenix_passiva: {
    auraEffect: 'embers',
    emojiAnimate: {
      y: [2, -4.5, -1.5, -5, 2],
      scale: [0.95, 1.22, 1.04, 1.25, 0.95],
      rotate: [-6, 8, -4, 6, -6],
    },
    emojiTransition: { duration: 1.9, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { scale: [0.96, 1.14, 0.98, 1.12, 0.96], opacity: [0.7, 1, 0.78, 1, 0.7] },
    badgePulseTransition: { duration: 1.9, repeat: Infinity, ease: 'easeInOut' },
  },
  dragao_ancestral: {
    auraEffect: 'dragon_breath',
    emojiAnimate: {
      scale: [1, 1.08, 1.26, 1.18, 1],
      rotate: [0, -5, 6, -4, 0],
    },
    emojiTransition: { duration: 2.1, repeat: Infinity, times: [0, 0.35, 0.55, 0.75, 1], ease: 'easeInOut' },
    badgePulseAnimate: { scale: [1, 1.12, 1], opacity: [0.72, 1, 0.72] },
    badgePulseTransition: { duration: 2.1, repeat: Infinity, ease: 'easeInOut' },
  },
  cronos: {
    auraEffect: 'clockwork',
    emojiAnimate: {
      rotate: [0, 18, 18, 180, 180, 360],
      scale: [1, 1.12, 1, 1.14, 1, 1],
    },
    emojiTransition: {
      duration: 3.4,
      repeat: Infinity,
      times: [0, 0.14, 0.35, 0.55, 0.8, 1],
      ease: 'easeInOut',
    },
    badgePulseAnimate: { rotate: [0, -360] },
    badgePulseTransition: { duration: 8, repeat: Infinity, ease: 'linear' },
  },
  midas: {
    auraEffect: 'gold_sheen',
    emojiAnimate: {
      y: [0, -3.5, 0],
      rotate: [-7, 7, -7],
      scale: [1, 1.16, 1],
    },
    emojiTransition: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { opacity: [0.75, 1, 0.75], scale: [1, 1.08, 1] },
    badgePulseTransition: { duration: 1.8, repeat: Infinity, ease: 'easeInOut' },
  },
  horus: {
    auraEffect: 'radar_eye',
    emojiAnimate: {
      scale: [1, 1.18, 1.05, 1.15, 1],
      x: [0, 2, -2, 0, 0],
      rotate: [0, -6, 6, 0, 0],
    },
    emojiTransition: { duration: 2.4, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { rotate: [0, 360] },
    badgePulseTransition: { duration: 3.2, repeat: Infinity, ease: 'linear' },
  },
  thor: {
    auraEffect: 'shockwave',
    emojiAnimate: {
      rotate: [0, -34, 16, 0, 0],
      scale: [1, 1.12, 1.28, 0.96, 1],
      y: [0, -3.5, 2, 0, 0],
    },
    emojiTransition: {
      duration: 2.0,
      repeat: Infinity,
      times: [0, 0.25, 0.42, 0.6, 1],
      ease: 'easeOut',
    },
    badgePulseAnimate: { scale: [0.98, 1.15, 0.98], opacity: [0.65, 1, 0.65] },
    badgePulseTransition: { duration: 2.0, repeat: Infinity, ease: 'easeOut' },
  },
  aquiles: {
    auraEffect: 'laurel_thrust',
    emojiAnimate: {
      x: [-1.5, 3, -1.5],
      y: [1.5, -3, 1.5],
      rotate: [-10, 12, -10],
      scale: [1, 1.18, 1],
    },
    emojiTransition: { duration: 1.75, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { scale: [1, 1.09, 1], opacity: [0.7, 1, 0.7] },
    badgePulseTransition: { duration: 1.75, repeat: Infinity, ease: 'easeInOut' },
  },
  entidade_quantica: {
    auraEffect: 'quantum_ghost',
    emojiAnimate: {
      scaleX: [1, 0.42, 1.12, 0.48, 1],
      scaleY: [1, 1.14, 0.96, 1.12, 1],
      opacity: [1, 0.68, 1, 0.72, 1],
      rotate: [0, -8, 8, -4, 0],
    },
    emojiTransition: { duration: 1.9, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { rotate: [0, 180, 360], scale: [1, 1.1, 1] },
    badgePulseTransition: { duration: 3.8, repeat: Infinity, ease: 'linear' },
  },
  big_bang: {
    auraEffect: 'supernova',
    emojiAnimate: {
      scale: [1, 0.72, 1.32, 1.04, 1],
      rotate: [0, -20, 24, 0, 0],
    },
    emojiTransition: {
      duration: 2.3,
      repeat: Infinity,
      times: [0, 0.2, 0.42, 0.7, 1],
      ease: 'easeOut',
    },
    badgePulseAnimate: { rotate: [0, 360], scale: [0.95, 1.14, 0.95] },
    badgePulseTransition: { duration: 3.0, repeat: Infinity, ease: 'linear' },
  },
  zero_absoluto: {
    auraEffect: 'cryo_crystal',
    emojiAnimate: {
      x: [0, -1.6, 1.6, -1.2, 1.2, 0, 0],
      rotate: [0, -5, 5, -3, 3, 0, 0],
      scale: [1, 1.14, 1.12, 1.14, 1.08, 1, 1],
    },
    emojiTransition: {
      duration: 2.5,
      repeat: Infinity,
      times: [0, 0.1, 0.2, 0.3, 0.4, 0.55, 1],
      ease: 'easeInOut',
    },
    badgePulseAnimate: { rotate: [0, 60, 120, 180, 240, 300, 360] },
    badgePulseTransition: { duration: 9, repeat: Infinity, ease: 'linear' },
  },
  kraken: {
    auraEffect: 'abyss_wave',
    emojiAnimate: {
      x: [-2.2, 2.2, -1.6, 1.6, -2.2],
      y: [0, -3, 1.5, -2.5, 0],
      rotate: [-12, 10, -8, 12, -12],
      scale: [1, 1.12, 0.96, 1.15, 1],
    },
    emojiTransition: { duration: 2.5, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { scale: [1, 1.1, 0.97, 1.08, 1] },
    badgePulseTransition: { duration: 2.5, repeat: Infinity, ease: 'easeInOut' },
  },
  merlin: {
    auraEffect: 'arcane_orbit',
    emojiAnimate: {
      rotate: [-14, 16, -10, 12, -14],
      y: [0, -4, -1, -3, 0],
      scale: [1, 1.18, 1.04, 1.16, 1],
    },
    emojiTransition: { duration: 2.2, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { rotate: [0, 360] },
    badgePulseTransition: { duration: 4.5, repeat: Infinity, ease: 'linear' },
  },
  milagre: {
    auraEffect: 'prism_halo',
    emojiAnimate: {
      y: [0, -4.5, 0],
      rotate: [-6, 8, -6],
      scale: [1, 1.2, 1.05, 1],
    },
    emojiTransition: { duration: 2.0, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { rotate: [0, -360], scale: [1, 1.1, 1] },
    badgePulseTransition: { duration: 4.2, repeat: Infinity, ease: 'linear' },
  },
  tesouro_pirata: {
    auraEffect: 'pirate_compass',
    emojiAnimate: {
      y: [0, -4, 0, -2.5, 0],
      rotate: [-12, 12, -8, 10, -12],
      scale: [1, 1.22, 0.98, 1.18, 1],
    },
    emojiTransition: { duration: 2.1, repeat: Infinity, ease: 'easeInOut' },
    badgePulseAnimate: { rotate: [0, 360], scale: [0.96, 1.14, 0.96] },
    badgePulseTransition: { duration: 3.4, repeat: Infinity, ease: 'linear' },
  },
}

interface PassiveSignatureEmblemProps {
  passiveId: PassivePowerId
  size?: EmblemVisualSize
  shape?: 'rounded' | 'circle'
  className?: string
}

/**
 * Renders an individual passive crest emblem with its own flashy, signature
 * looping animation & elemental aura layers.
 */
export const PassiveSignatureEmblem: React.FC<PassiveSignatureEmblemProps> = ({
  passiveId,
  size = 'md',
  shape = 'rounded',
  className,
}) => {
  const reducedMotion = useReducedMotion()
  const def = PASSIVE_POWERS_CATALOG[passiveId]
  const choreo = PASSIVE_EMBLEM_CHOREOGRAPHIES[passiveId]
  if (!def || !choreo) return null

  const sizeMap: Record<EmblemVisualSize, { box: string; emoji: string; radius: string }> = {
    micro: { box: 'w-5 h-5', emoji: 'text-[12px]', radius: 'rounded-full' },
    sm: { box: 'w-7 h-7', emoji: 'text-sm', radius: 'rounded-xl' },
    md: { box: 'w-8 h-8 sm:w-9 sm:h-9', emoji: 'text-base sm:text-lg', radius: 'rounded-xl' },
    lg: { box: 'w-10 h-10 sm:w-11 sm:h-11', emoji: 'text-lg sm:text-xl', radius: 'rounded-2xl' },
    shop: { box: 'w-16 h-16 sm:w-20 sm:h-20', emoji: 'text-4xl sm:text-5xl', radius: 'rounded-2xl' },
  }
  const sz = sizeMap[size]
  const radiusCls = shape === 'circle' ? 'rounded-full' : sz.radius
  const isMini = size === 'micro'

  return (
    <div
      className={cn(
        'relative flex items-center justify-center shrink-0 select-none',
        sz.box,
        radiusCls,
        className
      )}
    >
      {/* Signature Outer Rotating / Pulsing Aura Halo */}
      {!reducedMotion && (
        <motion.div
          aria-hidden="true"
          animate={choreo.badgePulseAnimate}
          transition={choreo.badgePulseTransition}
          className={cn('absolute -inset-[3px] pointer-events-none', radiusCls)}
          style={{
            background:
              choreo.auraEffect === 'prism_halo'
                ? 'conic-gradient(from 0deg, #f472b6, #facc15, #34d399, #38bdf8, #a78bfa, #f472b6)'
                : `conic-gradient(from 0deg, ${def.color}cc, transparent 42%, ${def.secondaryColor}cc, transparent 85%, ${def.color}cc)`,
            filter: isMini ? 'blur(2px)' : 'blur(3.5px)',
            opacity: 0.85,
          }}
        />
      )}

      {/* Main Emblem Medallion Shell */}
      <div
        className={cn(
          'relative z-10 w-full h-full flex items-center justify-center border border-white/45 overflow-hidden shadow-inner',
          radiusCls
        )}
        style={{
          background: `radial-gradient(circle at 35% 28%, ${def.color}55 0%, rgba(15,23,42,0.92) 62%, ${def.secondaryColor}52 100%)`,
          boxShadow: `0 0 ${isMini ? 10 : 18}px ${def.glowRgba}, inset 0 0 8px rgba(255,255,255,0.2)`,
        }}
      >
        {/* Unique Internal Elemental Layer per Passive Power */}
        {!reducedMotion && choreo.auraEffect === 'lightning' && (
          <motion.div
            aria-hidden="true"
            animate={{ opacity: [0, 0.95, 0, 0.8, 0] }}
            transition={{ duration: 1.5, repeat: Infinity, repeatDelay: 0.65, times: [0, 0.14, 0.3, 0.45, 1] }}
            className="absolute inset-0 bg-gradient-to-tr from-yellow-300/65 via-white/75 to-sky-300/65 pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'wave' && (
          <motion.div
            aria-hidden="true"
            animate={{ y: ['45%', '-10%', '45%'], rotate: [-8, 8, -8] }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute -inset-x-2 -bottom-2 h-[70%] rounded-[45%] bg-gradient-to-t from-cyan-400/55 to-blue-400/20 pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'embers' && (
          <>
            <motion.span
              aria-hidden="true"
              animate={{ y: [6, -12], x: [-2, 3], opacity: [0, 1, 0], scale: [0.6, 1.15, 0.4] }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
              className="absolute bottom-1 left-1/4 w-1.5 h-1.5 rounded-full bg-amber-300 pointer-events-none"
            />
            <motion.span
              aria-hidden="true"
              animate={{ y: [6, -14], x: [2, -3], opacity: [0, 1, 0], scale: [0.5, 1, 0.3] }}
              transition={{ duration: 1.6, delay: 0.55, repeat: Infinity, ease: 'easeOut' }}
              className="absolute bottom-1 right-1/4 w-1.5 h-1.5 rounded-full bg-orange-400 pointer-events-none"
            />
          </>
        )}

        {!reducedMotion && choreo.auraEffect === 'dragon_breath' && (
          <motion.div
            aria-hidden="true"
            animate={{ scale: [0.7, 1.45, 0.7], opacity: [0.25, 0.8, 0.25] }}
            transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 rounded-full bg-gradient-to-tr from-emerald-400/50 via-amber-400/40 to-rose-500/55 pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'clockwork' && (
          <motion.div
            aria-hidden="true"
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-0.5 rounded-full border border-dashed border-amber-300/75 pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'gold_sheen' && (
          <motion.div
            aria-hidden="true"
            animate={{ x: ['-130%', '140%'] }}
            transition={{ duration: 1.9, repeat: Infinity, repeatDelay: 0.7, ease: 'easeInOut' }}
            className="absolute inset-y-0 w-1/2 -skew-x-20 bg-gradient-to-r from-transparent via-amber-100/80 to-transparent pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'radar_eye' && (
          <motion.div
            aria-hidden="true"
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(56,189,248,0.72) 0deg, transparent 70deg, transparent 360deg)',
            }}
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'shockwave' && (
          <motion.div
            aria-hidden="true"
            animate={{ scale: [0.35, 1.5], opacity: [0.95, 0] }}
            transition={{ duration: 2.0, delay: 0.35, repeat: Infinity, ease: 'easeOut' }}
            className="absolute inset-0 rounded-full border-2 border-sky-300 pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'laurel_thrust' && (
          <motion.div
            aria-hidden="true"
            animate={{ x: ['-110%', '120%'], y: ['20%', '-20%'] }}
            transition={{ duration: 1.75, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 w-2/3 -rotate-45 bg-gradient-to-r from-transparent via-rose-200/70 to-transparent pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'quantum_ghost' && (
          <>
            <motion.span
              aria-hidden="true"
              animate={{ x: [-4, 4, -4], opacity: [0.6, 0.15, 0.6], scale: [0.95, 1.15, 0.95] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
              className={cn('absolute leading-none pointer-events-none text-cyan-300', sz.emoji)}
              style={{ filter: 'hue-rotate(150deg) blur(0.6px)' }}
            >
              {def.emoji}
            </motion.span>
            <motion.span
              aria-hidden="true"
              animate={{ x: [4, -4, 4], opacity: [0.15, 0.6, 0.15], scale: [1.15, 0.95, 1.15] }}
              transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
              className={cn('absolute leading-none pointer-events-none text-fuchsia-300', sz.emoji)}
              style={{ filter: 'hue-rotate(-70deg) blur(0.6px)' }}
            >
              {def.emoji}
            </motion.span>
          </>
        )}

        {!reducedMotion && choreo.auraEffect === 'supernova' && (
          <motion.div
            aria-hidden="true"
            animate={{ scale: [0.25, 1.45, 0.25], opacity: [0.95, 0.1, 0.95], rotate: [0, 180, 360] }}
            transition={{ duration: 2.3, repeat: Infinity, ease: 'easeOut' }}
            className="absolute inset-0 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(circle, rgba(255,255,255,0.9) 0%, rgba(244,114,182,0.55) 45%, rgba(99,102,241,0.35) 78%, transparent 100%)',
            }}
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'cryo_crystal' && (
          <>
            <motion.div
              aria-hidden="true"
              animate={{ rotate: [0, 90, 180] }}
              transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-1 border border-cyan-100/75 rotate-45 pointer-events-none"
            />
            <motion.div
              aria-hidden="true"
              animate={{ opacity: [0.25, 0.85, 0.25] }}
              transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-0 bg-gradient-to-b from-cyan-100/45 via-transparent to-sky-300/45 pointer-events-none"
            />
          </>
        )}

        {!reducedMotion && choreo.auraEffect === 'abyss_wave' && (
          <motion.div
            aria-hidden="true"
            animate={{ rotate: [0, -360], scale: [0.9, 1.2, 0.9] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            className="absolute inset-0 rounded-full border-2 border-dotted border-teal-300/75 pointer-events-none"
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'arcane_orbit' && (
          <>
            <motion.div
              aria-hidden="true"
              animate={{ rotate: [0, 360] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0 pointer-events-none"
            >
              <span className="absolute top-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_#fde047]" />
              <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-violet-200 shadow-[0_0_6px_#ddd6fe]" />
            </motion.div>
          </>
        )}

        {!reducedMotion && choreo.auraEffect === 'prism_halo' && (
          <motion.div
            aria-hidden="true"
            animate={{ rotate: [0, 360], opacity: [0.45, 0.9, 0.45] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(244,114,182,0.45), rgba(250,204,21,0.45), rgba(56,189,248,0.45), rgba(167,139,250,0.45), rgba(244,114,182,0.45))',
            }}
          />
        )}

        {!reducedMotion && choreo.auraEffect === 'pirate_compass' && (
          <>
            <motion.div
              aria-hidden="true"
              animate={{ rotate: [0, 360] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0.5 rounded-full border border-dashed border-amber-300/85 pointer-events-none"
            />
            <motion.div
              aria-hidden="true"
              animate={{ x: ['-125%', '135%'], opacity: [0.4, 1, 0.4] }}
              transition={{ duration: 1.85, repeat: Infinity, repeatDelay: 0.5, ease: 'easeInOut' }}
              className="absolute inset-y-0 w-1/2 -skew-x-20 bg-gradient-to-r from-transparent via-amber-200/85 to-transparent pointer-events-none"
            />
          </>
        )}

        {/* Animated Hero Emoji Core */}
        <motion.span
          animate={reducedMotion ? undefined : choreo.emojiAnimate}
          transition={reducedMotion ? undefined : choreo.emojiTransition}
          className={cn(
            'relative z-20 leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]',
            sz.emoji
          )}
        >
          {def.emoji}
        </motion.span>
      </div>
    </div>
  )
}

interface PassiveAvatarCrestDockProps {
  passivePowerIds?: PassivePowerId[]
  size: AvatarCrestSize
}

/**
 * Displays equipped Legendary Passive Power medallions cleanly on the avatar
 * without colliding with stickers (bottom-right, bottom-left, top-right)
 * or rank/player badges (outer top-left #rank, outer bottom-center).
 */
export const PassiveAvatarCrestDock: React.FC<PassiveAvatarCrestDockProps> = ({
  passivePowerIds = [],
  size,
}) => {
  const reducedMotion = useReducedMotion()
  const valid = passivePowerIds
    .map(id => PASSIVE_POWERS_CATALOG[id])
    .filter((d): d is NonNullable<typeof d> => Boolean(d))

  if (valid.length === 0) return null

  const tooltipText = valid.map(d => `${d.emoji} ${d.name}: ${d.shortDesc}`).join(' • ')

  // Micro badge for compact 40px–56px avatars (outside top-right rim so #rank at top-left and Nv at bottom-right stay clear)
  if (size === 'xs' || size === 'sm') {
    const primary = valid[0]
    const extraCount = valid.length - 1
    return (
      <div
        title={`Poderes Passivos: ${tooltipText}`}
        aria-label={`Poderes passivos ativos: ${valid.map(v => v.name).join(', ')}`}
        className="absolute -top-2.5 -right-2.5 z-40 inline-flex items-center gap-0.5 rounded-full bg-slate-950/95 border border-amber-300/85 p-0.5 shadow-[0_2px_14px_rgba(251,191,36,0.65)] pointer-events-auto select-none"
      >
        <PassiveSignatureEmblem passiveId={primary.id} size="micro" shape="circle" />
        {extraCount > 0 && (
          <span className="pr-1 pl-0.5 text-[9px] font-black text-amber-200 leading-none tabular-nums">
            +{extraCount}
          </span>
        )}
      </div>
    )
  }

  // Medium and Large/XL/2XL avatars: Floating jewel medallions mounted right ON the outer top-left border rim
  // (outside the frame/moldura so stickers and border artwork stay 100% unobstructed)
  const maxShown = size === 'md' ? 3 : 4
  const visible = valid.slice(0, maxShown)
  const overflow = valid.length - visible.length
  const emblemSize: EmblemVisualSize =
    size === 'md' ? 'sm' : size === 'lg' ? 'md' : 'lg'

  return (
    <div
      title={`Poderes Passivos Ativos: ${tooltipText}`}
      aria-label={`Poderes passivos ativos: ${valid.map(v => v.name).join(', ')}`}
      className={cn(
        'absolute z-40 flex items-center pointer-events-auto select-none',
        size === 'md'
          ? '-top-3 -left-2.5 gap-1'
          : size === 'lg'
            ? '-top-3.5 -left-3 gap-1.5'
            : '-top-4 -left-3.5 gap-1.5 sm:gap-2'
      )}
    >
      {visible.map((def, idx) => (
        <motion.div
          key={def.id}
          initial={reducedMotion ? false : { scale: 0.65, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 420, damping: 20, delay: idx * 0.05 }}
          title={`${def.emoji} ${def.name} — ${def.description}`}
          className="relative rounded-full ring-2 ring-slate-950/90 shadow-[0_6px_18px_rgba(0,0,0,0.78)] transition-transform hover:scale-115"
        >
          <PassiveSignatureEmblem passiveId={def.id} size={emblemSize} shape="circle" />
        </motion.div>
      ))}
      {overflow > 0 && (
        <span className="px-1.5 py-0.5 rounded-full bg-slate-950/95 border border-amber-300/75 text-[10px] font-black text-amber-200 tabular-nums shadow-md">
          +{overflow}
        </span>
      )}
    </div>
  )
}

interface PassiveHudBarProps {
  activePassives: PassivePowerId[]
  state: PassiveMatchRuntimeState
  energy: number
  maxEnergy: number
  zeroAbsolutoSecondsLeft?: number
  disabledInKahoot?: boolean
  passivePowerEffects?: Partial<PassivePowerEffectsConfig>
}

export const PassiveHudBar: React.FC<PassiveHudBarProps> = ({
  activePassives,
  state,
  energy,
  maxEnergy,
  zeroAbsolutoSecondsLeft = 0,
  disabledInKahoot = false,
  passivePowerEffects,
}) => {
  const eff = normalizePassivePowerEffects(passivePowerEffects)
  if (disabledInKahoot) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/75 border border-white/10 text-[11px] font-bold text-slate-300">
        <span>📺 Arena Kahoot: poderes passivos desativados neste modo</span>
      </div>
    )
  }

  if (!activePassives || activePassives.length === 0) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-amber-300/90 mr-0.5">
        <Sparkles size={11} /> Passivos:
      </span>
      {activePassives.map(pid => {
        const def = PASSIVE_POWERS_CATALOG[pid]
        if (!def) return null
        const dynamicCopy = getPassivePowerDynamicCopy(pid, eff)

        let statusTag = ''
        let activeHighlight = true

        if (pid === 'zeus') {
          statusTag =
            state.zeusFreeCharges > 0
              ? `0⚡ Pronto (${state.zeusFreeCharges}×)`
              : `${state.consecutiveCorrect % eff.zeusStreakTarget}/${eff.zeusStreakTarget}`
        } else if (pid === 'poseidon') {
          statusTag = `${state.totalCorrect % eff.poseidonCorrectTarget}/${eff.poseidonCorrectTarget}`
        } else if (pid === 'fenix_passiva') {
          statusTag = state.fenixPassiveUsed ? 'Usada' : 'Pronta'
          activeHighlight = !state.fenixPassiveUsed
        } else if (pid === 'dragao_ancestral') {
          const isMax = energy >= maxEnergy
          statusTag = isMax ? `+${eff.dragaoAncestralBonusPct}% ON` : `${energy}/${maxEnergy}⚡`
          activeHighlight = isMax
        } else if (pid === 'cronos') {
          statusTag = `+${eff.cronosTimeBonusPct}% Tempo`
        } else if (pid === 'midas') {
          statusTag = `+${eff.midasBonusPct}% Pts/🪙`
        } else if (pid === 'horus') {
          statusTag =
            eff.horusIntervalQuestions === 1
              ? 'Toda Q'
              : `A cada ${eff.horusIntervalQuestions}Q`
        } else if (pid === 'thor') {
          statusTag = `${state.totalCorrect % eff.thorCorrectTarget}/${eff.thorCorrectTarget} (+${eff.thorEnergyGain}⚡)`
        } else if (pid === 'aquiles') {
          statusTag = state.hasMadeAnyError ? 'Quebrado' : `+${eff.aquilesBonusPct}% ON`
          activeHighlight = !state.hasMadeAnyError
        } else if (pid === 'entidade_quantica') {
          statusTag = `${eff.entidadeQuanticaChancePct}% 2×`
        } else if (pid === 'big_bang') {
          statusTag = state.bigBangUsed ? 'Ativado!' : `Metade ≥${eff.bigBangMinAccuracyPct}%`
        } else if (pid === 'zero_absoluto') {
          statusTag =
            zeroAbsolutoSecondsLeft > 0
              ? `🧊 ${zeroAbsolutoSecondsLeft}s`
              : `${eff.zeroAbsolutoSeconds}s Gelo`
        } else if (pid === 'kraken') {
          statusTag =
            state.krakenDiscountCharges > 0
              ? `-${eff.krakenDiscountEnergy}⚡ (${state.krakenDiscountCharges}×)`
              : `${state.totalCorrect % eff.krakenCorrectTarget}/${eff.krakenCorrectTarget}`
        } else if (pid === 'merlin') {
          statusTag = `${state.distinctPowersUsed.length % eff.merlinDistinctPowersTarget}/${eff.merlinDistinctPowersTarget} poderes`
        } else if (pid === 'milagre') {
          statusTag = state.milagreUsed ? 'Usado' : 'Pronto'
          activeHighlight = !state.milagreUsed
        } else if (pid === 'tesouro_pirata') {
          const pirateTarget = eff.tesouroPirataTarget
          if (state.pirateTreasureStatus === 'unlocked') {
            statusTag = `💰 Baú ${pirateTarget}/${pirateTarget}!`
            activeHighlight = true
          } else if (state.pirateTreasureStatus === 'failed') {
            statusTag = 'Perdido'
            activeHighlight = false
          } else {
            statusTag = `${state.pirateTreasureHits}/${pirateTarget}`
            activeHighlight = true
          }
        }

        return (
          <span
            key={pid}
            title={`${def.emoji} ${def.name}: ${dynamicCopy?.description || def.description}`}
            className={cn(
              'inline-flex items-center gap-1.5 pl-1 pr-2.5 py-0.5 rounded-full border text-[11px] font-black transition-all',
              activeHighlight
                ? 'bg-amber-500/16 border-amber-300/50 text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.2)]'
                : 'bg-slate-900/75 border-white/10 text-slate-400 opacity-70'
            )}
          >
            <PassiveSignatureEmblem passiveId={pid} size="micro" />
            <span>{def.name}</span>
            {statusTag && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/40 text-[9.5px] font-extrabold text-cyan-200 tabular-nums">
                {statusTag}
              </span>
            )}
          </span>
        )
      })}
    </div>
  )
}

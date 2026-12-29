'use client'

import React, { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  CheckCircle2,
  Crown,
  Lightbulb,
  Lock,
  Shield,
  Sparkles,
  Target,
  Timer,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react'
import { AnimatedNumber } from './DuelResultCinematic'
import { AnimatedHourglass } from './PowerEffectsOverlay'
import { QuestionOptionContent, QuestionStemWithImages } from './QuestionMediaContent'
import { ScoreCalculationBreakdown, ScoreFormulaNote } from './ScoreCalculationBreakdown'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import type { PlayAnswerData, PlayOptionClient } from '@/lib/impacto-play/types'

const SHAPES = ['▲', '◆', '●', '■', '★']

const REVEAL_SPARKS = Array.from({ length: 18 }, (_, i) => {
  const angle = (i * 20 * Math.PI) / 180
  const dist = 24 + (i % 4) * 9
  const colors = ['#34d399', '#facc15', '#22d3ee', '#a78bfa', '#f472b6', '#fb923c']
  return {
    id: i,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist),
    rot: (i % 2 === 0 ? 1 : -1) * (90 + i * 24),
    color: colors[i % colors.length],
    delay: (i % 5) * 0.04,
  }
})

const URGENT_EDGE_SPARKS = [
  { side: 'left', topPct: 16, glyph: '⚡', delay: 0 },
  { side: 'right', topPct: 20, glyph: '⏳', delay: 0.25 },
  { side: 'left', topPct: 48, glyph: '🔥', delay: 0.5 },
  { side: 'right', topPct: 52, glyph: '⚡', delay: 0.15 },
  { side: 'left', topPct: 78, glyph: '⏳', delay: 0.4 },
  { side: 'right', topPct: 80, glyph: '🔥', delay: 0.65 },
]

const TIMEOUT_BURST_GLYPHS = [
  { x: '-42%', y: '-36%', glyph: '⌛', rot: -18, delay: 0.04 },
  { x: '44%', y: '-34%', glyph: '🔒', rot: 16, delay: 0.08 },
  { x: '-46%', y: '28%', glyph: '💨', rot: -12, delay: 0.1 },
  { x: '46%', y: '30%', glyph: '⚡', rot: 20, delay: 0.14 },
]

/**
 * Ambient atmospheric aurora + subtle cyber-grid + full-screen urgent last-10s cinema VFX.
 */
export const ArenaAmbientBackdrop: React.FC<{
  danger?: boolean
  urgentTimeLeft?: number
  revealed?: boolean
  correctReveal?: boolean
  frozen?: boolean
}> = ({ danger = false, urgentTimeLeft = 0, revealed = false, correctReveal = false, frozen = false }) => {
  const reducedMotion = useReducedMotion()
  const activeUrgentSec =
    !revealed && !frozen
      ? urgentTimeLeft > 0 && urgentTimeLeft <= 10
        ? urgentTimeLeft
        : danger
          ? 7
          : 0
      : 0
  const isUrgent = activeUrgentSec > 0
  const isCritical = activeUrgentSec > 0 && activeUrgentSec <= 5
  const intensity = isUrgent ? (11 - activeUrgentSec) / 10 : 0

  return (
    <>
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden -z-10">
        <div className="play-arena-grid-bg absolute inset-0 opacity-30" />

        <div
          className="play-aurora-orb absolute -top-40 -left-36 w-[560px] h-[560px] rounded-full transition-opacity duration-700"
          style={{
            background: frozen
              ? 'radial-gradient(circle, rgba(14,165,233,0.3) 0%, rgba(14,165,233,0.1) 42%, transparent 70%)'
              : revealed
                ? correctReveal
                  ? 'radial-gradient(circle, rgba(16,185,129,0.28) 0%, rgba(16,185,129,0.09) 42%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(124,58,237,0.28) 0%, rgba(124,58,237,0.09) 42%, transparent 70%)'
                : isUrgent
                  ? 'radial-gradient(circle, rgba(225,29,72,0.32) 0%, rgba(225,29,72,0.1) 42%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(124,58,237,0.24) 0%, rgba(124,58,237,0.08) 42%, transparent 70%)',
          }}
        />
        <div
          className="play-aurora-orb-delayed absolute -bottom-40 -right-32 w-[580px] h-[580px] rounded-full transition-opacity duration-700"
          style={{
            background: frozen
              ? 'radial-gradient(circle, rgba(34,211,238,0.26) 0%, rgba(34,211,238,0.08) 42%, transparent 70%)'
              : revealed
                ? correctReveal
                  ? 'radial-gradient(circle, rgba(34,211,238,0.24) 0%, rgba(34,211,238,0.08) 42%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(236,72,153,0.24) 0%, rgba(236,72,153,0.08) 42%, transparent 70%)'
                : isUrgent
                  ? 'radial-gradient(circle, rgba(245,158,11,0.26) 0%, rgba(245,158,11,0.08) 42%, transparent 70%)'
                  : 'radial-gradient(circle, rgba(6,182,212,0.2) 0%, rgba(6,182,212,0.06) 42%, transparent 70%)',
          }}
        />
      </div>

      {/* Full-viewport Urgent Countdown Cinema Layer (10 seconds -> 1 second) */}
      <AnimatePresence>
        {isUrgent && (
          <motion.div
            key="urgent-screen-cinema"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
            className="fixed inset-0 pointer-events-none z-[52] overflow-hidden"
          >
            {/* Dynamic perimeter neon vignette */}
            <div
              className={reducedMotion ? 'absolute inset-0' : 'play-urgent-edge-pulse absolute inset-0'}
              style={{
                boxShadow: isCritical
                  ? `inset 0 0 ${110 + intensity * 70}px rgba(244, 63, 94, ${0.42 + intensity * 0.22}), inset 0 0 36px rgba(251, 191, 36, 0.3)`
                  : `inset 0 0 ${90 + intensity * 50}px rgba(249, 115, 22, ${0.28 + intensity * 0.16}), inset 0 0 28px rgba(244, 63, 94, 0.24)`,
                background: isCritical
                  ? 'radial-gradient(ellipse at 50% 50%, transparent 48%, rgba(244, 63, 94, 0.16) 100%)'
                  : 'radial-gradient(ellipse at 50% 50%, transparent 52%, rgba(249, 115, 22, 0.12) 100%)',
              }}
            />

            {/* Top & bottom widescreen energy rails */}
            <div
              className="absolute top-0 inset-x-0 h-1 opacity-80"
              style={{
                background: isCritical
                  ? 'linear-gradient(90deg, transparent, #f43f5e, #fbbf24, #ec4899, transparent)'
                  : 'linear-gradient(90deg, transparent, #fb923c, #fbbf24, #f43f5e, transparent)',
                boxShadow: '0 0 20px rgba(244, 63, 94, 0.85)',
              }}
            />
            <div
              className="absolute bottom-0 inset-x-0 h-1 opacity-80"
              style={{
                background: isCritical
                  ? 'linear-gradient(90deg, transparent, #ec4899, #fbbf24, #f43f5e, transparent)'
                  : 'linear-gradient(90deg, transparent, #f43f5e, #fbbf24, #fb923c, transparent)',
                boxShadow: '0 0 20px rgba(244, 63, 94, 0.85)',
              }}
            />

            {/* Outer-edge volumetric rotating spotlight beams (masked clear in center) */}
            {!reducedMotion && (
              <div
                className="play-spin-slow absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(140vmax,1100px)] h-[min(140vmax,1100px)]"
                style={{
                  opacity: isCritical ? 0.42 : 0.28,
                  background: isCritical
                    ? 'repeating-conic-gradient(from 0deg, rgba(244,63,94,0.28) 0deg 6deg, transparent 6deg 26deg)'
                    : 'repeating-conic-gradient(from 0deg, rgba(249,115,22,0.24) 0deg 6deg, transparent 6deg 28deg)',
                  maskImage: 'radial-gradient(circle, transparent 36%, black 84%)',
                  WebkitMaskImage: 'radial-gradient(circle, transparent 36%, black 84%)',
                }}
              />
            )}

            {/* 4 Corner HUD targeting brackets pulsing inward on each second */}
            {[
              { pos: 'top-3 left-3 sm:top-5 sm:left-5 border-t-[3px] border-l-[3px] rounded-tl-2xl', ix: -8, iy: -8 },
              { pos: 'top-3 right-3 sm:top-5 sm:right-5 border-t-[3px] border-r-[3px] rounded-tr-2xl', ix: 8, iy: -8 },
              { pos: 'bottom-3 left-3 sm:bottom-5 sm:left-5 border-b-[3px] border-l-[3px] rounded-bl-2xl', ix: -8, iy: 8 },
              { pos: 'bottom-3 right-3 sm:bottom-5 sm:right-5 border-b-[3px] border-r-[3px] rounded-br-2xl', ix: 8, iy: 8 },
            ].map((c, idx) => (
              <motion.div
                key={`hud-${idx}-${activeUrgentSec}`}
                initial={reducedMotion ? false : { x: c.ix, y: c.iy, opacity: 0.45, scale: 1.08 }}
                animate={{ x: 0, y: 0, opacity: isCritical ? 0.95 : 0.72, scale: 1 }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
                className={`absolute w-8 h-8 sm:w-14 sm:h-14 ${c.pos} ${
                  isCritical ? 'border-rose-400' : 'border-amber-400'
                }`}
                style={{
                  boxShadow: isCritical
                    ? '0 0 24px rgba(244, 63, 94, 0.7)'
                    : '0 0 18px rgba(251, 191, 36, 0.5)',
                }}
              />
            ))}

            {/* Per-second full-screen shockwave ring & top/bottom light streaks */}
            {!reducedMotion && (
              <div key={`wave-${activeUrgentSec}`} className="absolute inset-0 flex items-center justify-center">
                <motion.div
                  initial={{ scale: 0.35, opacity: isCritical ? 0.68 : 0.46 }}
                  animate={{ scale: 3.4, opacity: 0 }}
                  transition={{ duration: 0.88, ease: 'easeOut' }}
                  className={`w-64 h-64 rounded-full border-2 ${
                    isCritical ? 'border-rose-400' : 'border-amber-400'
                  }`}
                  style={{
                    boxShadow: isCritical
                      ? '0 0 55px rgba(244, 63, 94, 0.65)'
                      : '0 0 42px rgba(249, 115, 22, 0.5)',
                  }}
                />
                <motion.div
                  initial={{ x: '-60vw', opacity: 0 }}
                  animate={{ x: '115vw', opacity: [0, 0.85, 0] }}
                  transition={{ duration: 0.78, ease: 'easeOut' }}
                  className="absolute top-[3.5vh] h-0.5 w-64 rounded-full bg-gradient-to-r from-transparent via-amber-300 to-rose-400"
                  style={{ boxShadow: '0 0 18px rgba(251, 191, 36, 0.8)' }}
                />
                <motion.div
                  initial={{ x: '115vw', opacity: 0 }}
                  animate={{ x: '-60vw', opacity: [0, 0.85, 0] }}
                  transition={{ duration: 0.78, ease: 'easeOut' }}
                  className="absolute bottom-[3.5vh] h-0.5 w-64 rounded-full bg-gradient-to-r from-transparent via-rose-400 to-amber-300"
                  style={{ boxShadow: '0 0 18px rgba(244, 63, 94, 0.8)' }}
                />
              </div>
            )}

            {/* Playful outer-margin floating sparks (never obstruct center card) */}
            {!reducedMotion &&
              URGENT_EDGE_SPARKS.map((sp, i) => (
                <motion.div
                  key={i}
                  initial={{ y: 18, opacity: 0, scale: 0.75 }}
                  animate={{
                    y: [-8, -32, -8],
                    opacity: [0.35, isCritical ? 0.9 : 0.7, 0.35],
                    scale: [0.9, 1.15, 0.9],
                    rotate: i % 2 === 0 ? [-8, 8, -8] : [8, -8, 8],
                  }}
                  transition={{
                    duration: isCritical ? 1.5 : 2.1,
                    delay: sp.delay,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  className={`hidden sm:flex absolute text-lg md:text-2xl select-none ${
                    sp.side === 'left' ? 'left-3 md:left-6' : 'right-3 md:right-6'
                  }`}
                  style={{
                    top: `${sp.topPct}vh`,
                    textShadow: '0 0 16px rgba(244, 63, 94, 0.85)',
                  }}
                >
                  {sp.glyph}
                </motion.div>
              ))}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

export const QUESTION_INTRO_SECONDS = 5
export const QUESTION_INTRO_STEP_MS = 1100
export const QUESTION_INTRO_GO_MS = 900
export const QUESTION_INTRO_DURATION_MS =
  QUESTION_INTRO_SECONDS * QUESTION_INTRO_STEP_MS + QUESTION_INTRO_GO_MS

interface CountdownStepTheme {
  accentHex: string
  secondaryHex: string
  glowRgba: string
  radialBg: string
  badgeBorder: string
  badgeText: string
  hype: string
}

const COUNTDOWN_STEP_THEMES: Record<number, CountdownStepTheme> = {
  5: {
    accentHex: '#a78bfa',
    secondaryHex: '#38bdf8',
    glowRgba: 'rgba(139, 92, 246, 0.58)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(139,92,246,0.34) 0%, rgba(56,189,248,0.14) 38%, transparent 72%)',
    badgeBorder: 'border-violet-400/55 bg-violet-500/18',
    badgeText: 'text-violet-100',
    hype: 'Prepare-se! Olho na tela 👀',
  },
  4: {
    accentHex: '#22d3ee',
    secondaryHex: '#818cf8',
    glowRgba: 'rgba(34, 211, 238, 0.6)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(6,182,212,0.34) 0%, rgba(99,102,241,0.14) 38%, transparent 72%)',
    badgeBorder: 'border-cyan-400/55 bg-cyan-500/18',
    badgeText: 'text-cyan-100',
    hype: 'Concentração máxima na arena ⚡',
  },
  3: {
    accentHex: '#34d399',
    secondaryHex: '#22d3ee',
    glowRgba: 'rgba(52, 211, 153, 0.58)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(16,185,129,0.34) 0%, rgba(34,211,238,0.14) 38%, transparent 72%)',
    badgeBorder: 'border-emerald-400/55 bg-emerald-500/18',
    badgeText: 'text-emerald-100',
    hype: 'Aquecendo os reflexos 🔥',
  },
  2: {
    accentHex: '#fbbf24',
    secondaryHex: '#fb923c',
    glowRgba: 'rgba(251, 191, 36, 0.62)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(245,158,11,0.36) 0%, rgba(249,115,22,0.16) 38%, transparent 72%)',
    badgeBorder: 'border-amber-400/60 bg-amber-500/20',
    badgeText: 'text-amber-100',
    hype: 'Dedos prontos no gatilho 🎯',
  },
  1: {
    accentHex: '#f472b6',
    secondaryHex: '#fb7185',
    glowRgba: 'rgba(244, 63, 94, 0.65)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(244,63,94,0.38) 0%, rgba(236,72,153,0.18) 38%, transparent 72%)',
    badgeBorder: 'border-rose-400/65 bg-rose-500/22',
    badgeText: 'text-rose-100',
    hype: 'Último instante... FOCO! 🚀',
  },
  0: {
    accentHex: '#fde047',
    secondaryHex: '#22d3ee',
    glowRgba: 'rgba(250, 204, 21, 0.72)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(250,204,21,0.4) 0%, rgba(34,211,238,0.2) 40%, transparent 72%)',
    badgeBorder: 'border-yellow-300/75 bg-yellow-400/25',
    badgeText: 'text-yellow-100',
    hype: 'VALENDO! Bora pontuar! ⚡',
  },
}

const INTRO_FLOATING_SHAPES = [
  { glyph: '▲', cls: 'top-12 left-3 sm:top-[15%] sm:left-[7%] text-rose-300 border-rose-400/40 bg-rose-500/15', dy: -14, rot: -12, delay: 0 },
  { glyph: '◆', cls: 'top-12 right-3 sm:top-[17%] sm:right-[8%] text-sky-300 border-sky-400/40 bg-sky-500/15', dy: 16, rot: 14, delay: 0.35 },
  { glyph: '●', cls: 'bottom-12 left-3 sm:bottom-[17%] sm:left-[8%] text-amber-300 border-amber-400/40 bg-amber-500/15', dy: 14, rot: 10, delay: 0.7 },
  { glyph: '■', cls: 'bottom-12 right-3 sm:bottom-[15%] sm:right-[8%] text-emerald-300 border-emerald-400/40 bg-emerald-500/15', dy: -16, rot: -10, delay: 1.0 },
  { glyph: '★', cls: 'top-[48%] left-[5%] text-violet-300 border-violet-400/40 bg-violet-500/15 hidden md:flex', dy: -12, rot: 18, delay: 0.5 },
  { glyph: '⚡', cls: 'top-[46%] right-[5%] text-cyan-300 border-cyan-400/40 bg-cyan-500/15 hidden md:flex', dy: 12, rot: -14, delay: 0.2 },
]

const REACTOR_RADIUS = 88
const REACTOR_CIRCUMFERENCE = 2 * Math.PI * REACTOR_RADIUS

/**
 * Full-screen 5-second ultra-modern, cinematic & playful countdown intro before each question.
 */
export const QuestionIntroSplash: React.FC<{
  questionKey: string | number
  questionNumber: number
  totalQuestions: number
  subtitle?: string
  modeLabel?: string
  onComplete?: () => void
}> = ({ questionKey, questionNumber, totalQuestions, subtitle, modeLabel, onComplete }) => {
  const reducedMotion = useReducedMotion()
  const [visible, setVisible] = useState(true)
  const [step, setStep] = useState<number>(QUESTION_INTRO_SECONDS)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete

  useEffect(() => {
    setVisible(true)
    setStep(QUESTION_INTRO_SECONDS)
    playSfx.introCountdownTick(QUESTION_INTRO_SECONDS)

    const timers: ReturnType<typeof setTimeout>[] = []
    for (let next = QUESTION_INTRO_SECONDS - 1; next >= 1; next--) {
      const delayMs = (QUESTION_INTRO_SECONDS - next) * QUESTION_INTRO_STEP_MS
      timers.push(
        setTimeout(() => {
          setStep(next)
          playSfx.introCountdownTick(next)
        }, delayMs)
      )
    }

    timers.push(
      setTimeout(() => {
        setStep(0)
        playSfx.introCountdownTick(0)
      }, QUESTION_INTRO_SECONDS * QUESTION_INTRO_STEP_MS)
    )

    timers.push(
      setTimeout(() => {
        setVisible(false)
        onCompleteRef.current?.()
      }, QUESTION_INTRO_DURATION_MS)
    )

    return () => {
      timers.forEach(clearTimeout)
    }
  }, [questionKey])

  const stepTheme = COUNTDOWN_STEP_THEMES[step] || COUNTDOWN_STEP_THEMES[5]
  const safeTotal = Math.max(1, totalQuestions)

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={`intro-${questionKey}`}
          role="dialog"
          aria-modal="true"
          aria-live="polite"
          aria-label={`Prepare-se! Questão ${questionNumber} de ${safeTotal}. Começando em ${step > 0 ? step : 'valendo'}.`}
          initial={{ opacity: 0.94 }}
          animate={{ opacity: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 1.04 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className={`fixed inset-0 z-[98] flex flex-col items-center justify-center overflow-hidden bg-[#040714]/[0.97] select-none p-4 sm:p-8 ${
            visible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          {/* Subtle Cyber-Grid & Reactive Radial Spotlight */}
          <div aria-hidden="true" className="play-arena-grid-bg absolute inset-0 opacity-35" />
          <motion.div
            aria-hidden="true"
            animate={{ opacity: 1 }}
            transition={{ duration: 0.35 }}
            className="absolute inset-0 transition-all duration-500"
            style={{ background: stepTheme.radialBg }}
          />

          {/* Volumetric Rotating Light Rays */}
          {!reducedMotion && (
            <div
              aria-hidden="true"
              className="play-spin-slow absolute w-[min(140vmax,1100px)] h-[min(140vmax,1100px)] pointer-events-none opacity-45"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${stepTheme.accentHex}24 0deg 7deg, transparent 7deg 24deg)`,
                maskImage: 'radial-gradient(circle, black 8%, transparent 62%)',
                WebkitMaskImage: 'radial-gradient(circle, black 8%, transparent 62%)',
              }}
            />
          )}

          {/* Widescreen Cinema Letterbox Bars */}
          {!reducedMotion && (
            <>
              <motion.div
                aria-hidden="true"
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="fixed top-0 inset-x-0 h-7 sm:h-11 bg-black/90 origin-top border-b border-white/10 pointer-events-none z-20"
              />
              <motion.div
                aria-hidden="true"
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.28, ease: 'easeOut' }}
                className="fixed bottom-0 inset-x-0 h-7 sm:h-11 bg-black/90 origin-bottom border-t border-white/10 pointer-events-none z-20"
              />
            </>
          )}

          {/* Corner HUD Targeting Brackets */}
          {[
            'top-9 sm:top-14 left-4 sm:left-8 border-t-2 border-l-2 rounded-tl-2xl',
            'top-9 sm:top-14 right-4 sm:right-8 border-t-2 border-r-2 rounded-tr-2xl',
            'bottom-9 sm:bottom-14 left-4 sm:left-8 border-b-2 border-l-2 rounded-bl-2xl',
            'bottom-9 sm:bottom-14 right-4 sm:right-8 border-b-2 border-r-2 rounded-br-2xl',
          ].map((pos, idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className={`fixed w-9 h-9 sm:w-14 sm:h-14 pointer-events-none transition-colors duration-300 ${pos}`}
              style={{ borderColor: `${stepTheme.accentHex}70` }}
            />
          ))}

          {/* Playful Floating Arena Geometric Badges */}
          {INTRO_FLOATING_SHAPES.map((item, idx) => (
            <motion.div
              key={idx}
              aria-hidden="true"
              initial={reducedMotion ? { opacity: 0.45 } : { opacity: 0, scale: 0.6 }}
              animate={
                reducedMotion
                  ? { opacity: 0.55 }
                  : {
                      opacity: [0.45, 0.85, 0.45],
                      scale: [0.96, 1.06, 0.96],
                      y: [0, item.dy, 0],
                      rotate: [0, item.rot, 0],
                    }
              }
              transition={
                reducedMotion
                  ? { duration: 0.2 }
                  : {
                      duration: 3.4 + idx * 0.35,
                      delay: item.delay,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }
              }
              className={`fixed w-10 h-10 sm:w-14 sm:h-14 rounded-2xl border flex items-center justify-center text-lg sm:text-2xl font-black shadow-lg pointer-events-none ${item.cls}`}
            >
              {item.glyph}
            </motion.div>
          ))}

          {/* Per-Second Kinetic Shockwave & Light Streaks */}
          {!reducedMotion && (
            <div
              key={`pulse-${questionKey}-${step}`}
              aria-hidden="true"
              className="fixed inset-0 pointer-events-none flex items-center justify-center"
            >
              <motion.div
                initial={{ scale: 0.25, opacity: 0.85 }}
                animate={{ scale: step === 0 ? 3.8 : 2.9, opacity: 0 }}
                transition={{ duration: 0.82, ease: 'easeOut' }}
                className="w-56 h-56 rounded-full border-2"
                style={{
                  borderColor: stepTheme.accentHex,
                  boxShadow: `0 0 65px ${stepTheme.glowRgba}`,
                }}
              />
                <motion.div
                  initial={{ x: '-75vw', opacity: 0 }}
                  animate={{ x: '115vw', opacity: [0, 0.55, 0] }}
                  transition={{ duration: 0.85, ease: 'easeOut' }}
                  className="absolute top-[22vh] h-0.5 w-72 rounded-full"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${stepTheme.accentHex}, #ffffff, transparent)`,
                    boxShadow: `0 0 22px ${stepTheme.glowRgba}`,
                  }}
                />
                <motion.div
                  initial={{ x: '115vw', opacity: 0 }}
                  animate={{ x: '-75vw', opacity: [0, 0.55, 0] }}
                  transition={{ duration: 0.85, ease: 'easeOut' }}
                  className="absolute bottom-[22vh] h-0.5 w-72 rounded-full"
                  style={{
                    background: `linear-gradient(90deg, transparent, ${stepTheme.secondaryHex}, #ffffff, transparent)`,
                    boxShadow: `0 0 22px ${stepTheme.glowRgba}`,
                  }}
                />
            </div>
          )}

          {/* Burst Sparks on VALENDO! */}
          {step === 0 && !reducedMotion && (
            <div aria-hidden="true" className="fixed inset-0 pointer-events-none flex items-center justify-center z-10">
              {REVEAL_SPARKS.map(sp => (
                <motion.div
                  key={sp.id}
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 0, rotate: 0 }}
                  animate={{
                    x: `${sp.tx * 1.15}vw`,
                    y: `${sp.ty * 1.15}vh`,
                    scale: 1.2,
                    opacity: [0, 1, 0.9, 0],
                    rotate: sp.rot,
                  }}
                  transition={{ duration: 0.72, delay: sp.delay * 0.4, ease: 'easeOut' }}
                  className="absolute w-3 h-4 rounded-sm"
                  style={{ backgroundColor: sp.color, boxShadow: `0 0 16px ${sp.color}` }}
                />
              ))}
            </div>
          )}

          {/* Top Telemetry Strip */}
          <div className="relative z-10 w-full max-w-3xl flex flex-wrap items-center justify-between gap-2 mb-4 sm:mb-6 pt-5 sm:pt-7">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/8 border border-white/15 text-[11px] font-black uppercase tracking-[0.22em] text-slate-200">
              <span
                className="w-2 h-2 rounded-full"
                style={{
                  backgroundColor: stepTheme.accentHex,
                  boxShadow: `0 0 10px ${stepTheme.accentHex}`,
                }}
              />
              {modeLabel || 'Impacto Play Arena'}
            </span>

            {safeTotal <= 16 ? (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/6 border border-white/12">
                {Array.from({ length: safeTotal }, (_, i) => {
                  const qNum = i + 1
                  const isCurrent = qNum === questionNumber
                  const isDone = qNum < questionNumber
                  return (
                    <span
                      key={qNum}
                      className={`h-2 rounded-full transition-all duration-300 ${
                        isCurrent
                          ? 'w-6 bg-white shadow-[0_0_12px_rgba(255,255,255,0.85)]'
                          : isDone
                            ? 'w-2 bg-emerald-400/80'
                            : 'w-2 bg-white/20'
                      }`}
                    />
                  )
                })}
              </div>
            ) : (
              <span className="px-3.5 py-1.5 rounded-full bg-white/8 border border-white/15 text-[11px] font-black text-slate-200 tabular-nums">
                {questionNumber} / {safeTotal}
              </span>
            )}
          </div>

          {/* Central Hero Stage */}
          <motion.div
            initial={reducedMotion ? { opacity: 0 } : { scale: 0.84, y: 22, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { scale: 1.06, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 24 }}
            className="relative z-10 flex flex-col items-center text-center max-w-2xl w-full space-y-5 sm:space-y-6 pb-5 sm:pb-7"
          >
            {/* Prepare-se Pill + Question Title */}
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-900/90 border border-cyan-400/50 text-xs font-black uppercase tracking-[0.28em] text-cyan-200 shadow-[0_0_24px_rgba(34,211,238,0.28)]">
                <Zap size={13} className="text-amber-300 fill-amber-300" />
                <span>Prepare-se</span>
              </div>

              <h2 className="text-4xl sm:text-6xl font-black play-display play-text-gradient tracking-tight leading-none">
                QUESTÃO {String(questionNumber).padStart(2, '0')}
                <span className="text-xl sm:text-3xl text-slate-300 font-bold ml-2">
                  / {String(safeTotal).padStart(2, '0')}
                </span>
              </h2>

              {subtitle && (
                <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/8 border border-white/15 text-xs sm:text-sm font-bold text-slate-200">
                  <Sparkles size={13} className="text-violet-300" />
                  <span>{subtitle}</span>
                </div>
              )}
            </div>

            {/* 5-Second Orbital Countdown Reactor */}
            <div className="relative w-44 h-44 sm:w-56 sm:h-56 flex items-center justify-center">
              {/* Outer spinning dashed cyber halo */}
              {!reducedMotion && (
                <div
                  aria-hidden="true"
                  className="play-spin-slow absolute inset-0 rounded-full border-2 border-dashed opacity-70 transition-colors duration-300"
                  style={{ borderColor: stepTheme.accentHex }}
                />
              )}

              {/* Counter-rotating dial tick marks */}
              {!reducedMotion && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 220 220"
                  className="play-spin-reverse absolute inset-2 w-[calc(100%-1rem)] h-[calc(100%-1rem)] opacity-55"
                >
                  <circle
                    cx="110"
                    cy="110"
                    r="98"
                    fill="none"
                    stroke={stepTheme.secondaryHex}
                    strokeWidth="2"
                    strokeDasharray="3 11"
                  />
                </svg>
              )}

              {/* Continuous 5s SVG Depletion Arc */}
              <svg
                aria-hidden="true"
                viewBox="0 0 200 200"
                className="absolute inset-1.5 w-[calc(100%-0.75rem)] h-[calc(100%-0.75rem)] -rotate-90"
              >
                <circle
                  cx="100"
                  cy="100"
                  r={REACTOR_RADIUS}
                  fill="rgba(8, 13, 33, 0.85)"
                  stroke="rgba(255, 255, 255, 0.1)"
                  strokeWidth="8"
                />
                <motion.circle
                  key={`ring-${questionKey}`}
                  cx="100"
                  cy="100"
                  r={REACTOR_RADIUS}
                  fill="none"
                  stroke={stepTheme.accentHex}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={REACTOR_CIRCUMFERENCE}
                  initial={{ strokeDashoffset: 0 }}
                  animate={{ strokeDashoffset: REACTOR_CIRCUMFERENCE }}
                  transition={{
                    duration: (QUESTION_INTRO_SECONDS * QUESTION_INTRO_STEP_MS) / 1000,
                    ease: 'linear',
                  }}
                  style={{
                    filter: `drop-shadow(0 0 12px ${stepTheme.glowRgba})`,
                  }}
                />
              </svg>

              {/* Center Kinetic Numeral / VALENDO Burst */}
              <div className="relative z-10 flex items-center justify-center w-full h-full">
                <div
                  aria-hidden="true"
                  className="absolute w-28 h-28 rounded-full blur-2xl opacity-45 transition-colors duration-300"
                  style={{ backgroundColor: stepTheme.accentHex }}
                />
                <AnimatePresence mode="popLayout">
                  {step > 0 ? (
                    <motion.span
                      key={`digit-${questionKey}-${step}`}
                      initial={reducedMotion ? { opacity: 0.65 } : { scale: 1.22, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={reducedMotion ? { opacity: 0 } : { scale: 0.86, opacity: 0, transition: { duration: 0.08, ease: 'easeIn' } }}
                      transition={
                        reducedMotion
                          ? { duration: 0.14 }
                          : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
                      }
                      className="relative text-7xl sm:text-8xl font-black play-display tabular-nums leading-none text-white"
                      style={{
                        textShadow: `0 0 26px ${stepTheme.glowRgba}, 0 0 10px ${stepTheme.accentHex}, 0 4px 14px rgba(0,0,0,0.75)`,
                      }}
                    >
                      {step}
                    </motion.span>
                  ) : (
                    <motion.div
                      key={`go-${questionKey}`}
                      initial={reducedMotion ? { opacity: 0.65 } : { scale: 0.76, opacity: 0 }}
                      animate={{ scale: 1.04, opacity: 1 }}
                      exit={{ opacity: 0, transition: { duration: 0.1 } }}
                      transition={
                        reducedMotion
                          ? { duration: 0.14 }
                          : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                      }
                      className="relative flex flex-col items-center gap-0.5"
                    >
                      <Zap
                        size={34}
                        className="text-yellow-300 fill-yellow-300 drop-shadow-[0_0_16px_rgba(250,204,21,0.9)]"
                      />
                      <span
                        className="text-2xl sm:text-3xl font-black play-display tracking-wide text-amber-100"
                        style={{
                          textShadow: '0 0 22px rgba(250,204,21,0.85), 0 3px 12px rgba(0,0,0,0.8)',
                        }}
                      >
                        VALENDO!
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Hype Callout + Tactical Speed Reminder */}
            <div className="space-y-2.5 flex flex-col items-center">
              <motion.div
                key={`hype-${step}`}
                initial={reducedMotion ? { opacity: 0.6 } : { opacity: 0.4, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className={`inline-flex items-center gap-2 px-5 py-2 rounded-2xl border text-sm sm:text-base font-black shadow-lg ${stepTheme.badgeBorder} ${stepTheme.badgeText}`}
              >
                <span>{stepTheme.hype}</span>
              </motion.div>

              <p className="text-xs sm:text-sm text-slate-300 font-semibold">
                ⚡ Responda rápido após a contagem para garantir até{' '}
                <span className="text-amber-300 font-black">+45 pts Bônus Relâmpago</span>!
              </p>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

interface KineticOptionTileProps {
  opt: PlayOptionClient
  idx: number
  shape?: string
  disabled?: boolean
  isEliminated?: boolean
  isTrapDetected?: boolean
  isSelected?: boolean
  doublePickOrder?: 1 | 2 | null
  isCorrect?: boolean
  showResult?: boolean
  spanOdd?: boolean
  onSelect: (optionId: string) => void
}

/**
 * Interactive HUD banner shown above the options grid when Dupla Escolha is active.
 */
export const DoubleChoiceStatusBanner: React.FC<{
  pickedCount: number
  doubleChoicePct?: number
}> = ({ pickedCount, doubleChoicePct = 60 }) => {
  const reducedMotion = useReducedMotion()
  const safeCount = Math.max(0, Math.min(2, pickedCount))
  return (
    <motion.div
      role="status"
      aria-live="polite"
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="relative z-20 rounded-2xl border border-purple-400/60 bg-gradient-to-r from-purple-950/90 via-fuchsia-950/85 to-cyan-950/85 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_0_28px_rgba(168,85,247,0.28)]"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-8 h-8 rounded-xl bg-purple-500/25 border border-purple-300/60 flex items-center justify-center text-base shrink-0">
          🎯
        </span>
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-black text-purple-100 leading-tight">
            Dupla Escolha Ativa — Marque 2 alternativas!
          </div>
          <p className="text-[11px] font-semibold text-purple-200/90 leading-snug">
            {safeCount === 0
              ? `Escolha sua 1ª alternativa. Se uma das duas estiver certa, você ganha ${doubleChoicePct}% dos pontos.`
              : safeCount === 1
                ? '1ª alternativa marcada! Clique em outra para confirmar (ou clique nela novamente para trocar).'
                : '2 alternativas travadas! Validando resposta...'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {[1, 2].map(slot => {
          const filled = safeCount >= slot
          return (
            <span
              key={slot}
              className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border transition-colors ${
                filled
                  ? 'bg-emerald-500/25 border-emerald-300/75 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.4)]'
                  : 'bg-slate-950/75 border-purple-300/40 text-purple-200'
              }`}
            >
              {filled ? `✓ ${slot}ª` : `${slot}ª Alvo`}
            </span>
          )
        })}
      </div>
    </motion.div>
  )
}

/**
 * Tactile, spring-animated option card with hover sheen and selection shockwave burst.
 */
export const KineticOptionTile: React.FC<KineticOptionTileProps> = ({
  opt,
  idx,
  shape,
  disabled = false,
  isEliminated = false,
  isTrapDetected = false,
  isSelected = false,
  doublePickOrder = null,
  isCorrect = false,
  showResult = false,
  spanOdd = false,
  onSelect,
}) => {
  const reducedMotion = useReducedMotion()
  const glyph = shape || SHAPES[idx % SHAPES.length]
  const blocked = isEliminated || isTrapDetected

  let stateOverlay = ''
  if (isEliminated) {
    stateOverlay = 'opacity-20 scale-[0.97] grayscale line-through cursor-not-allowed'
  } else if (isTrapDetected) {
    stateOverlay =
      'opacity-45 saturate-50 ring-2 ring-amber-400/75 border-dashed border-amber-300/80 cursor-not-allowed'
  } else if (showResult) {
    if (isCorrect) {
      stateOverlay = 'ring-4 ring-emerald-300 brightness-110 scale-[1.015] shadow-[0_0_32px_rgba(52,211,153,0.45)]'
    } else if (isSelected) {
      stateOverlay = 'ring-4 ring-rose-400 brightness-75'
    } else {
      stateOverlay = 'opacity-40'
    }
  } else if (doublePickOrder === 1) {
    stateOverlay =
      'ring-4 ring-purple-300 brightness-115 shadow-[0_0_34px_rgba(168,85,247,0.62)] scale-[1.018] cursor-pointer'
  } else if (isSelected) {
    stateOverlay =
      'ring-4 ring-cyan-300 brightness-115 shadow-[0_0_36px_rgba(34,211,238,0.6)] scale-[1.02]'
  } else if (disabled) {
    stateOverlay = 'opacity-65 cursor-not-allowed'
  } else {
    stateOverlay = 'hover:brightness-110 cursor-pointer'
  }

  const showSelectionPulse = (isSelected || doublePickOrder === 1) && !reducedMotion

  return (
    <motion.button
      type="button"
      disabled={disabled || blocked}
      aria-pressed={doublePickOrder ? true : undefined}
      onClick={() => onSelect(opt.id)}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.94 }}
      animate={
        (isSelected || doublePickOrder === 1) && !reducedMotion
          ? { opacity: 1, y: 0, scale: [1, 1.045, 0.985, 1.015] }
          : { opacity: 1, y: 0, scale: 1 }
      }
      transition={
        isSelected || doublePickOrder === 1
          ? { duration: 0.36, ease: 'easeOut' }
          : {
              delay: reducedMotion ? 0 : idx * 0.055,
              type: 'spring',
              stiffness: 340,
              damping: 24,
            }
      }
      whileHover={!disabled && !blocked && !reducedMotion ? { y: -3, scale: 1.015 } : undefined}
      whileTap={!disabled && !blocked && !reducedMotion ? { scale: 0.96, y: 2 } : undefined}
      className={`play-opt-${idx % 5} play-opt-tile ${spanOdd ? 'sm:col-span-2' : ''} ${stateOverlay} rounded-2xl p-4 sm:p-5 text-left text-white font-bold flex items-center gap-3.5`}
    >
      {/* Expanding shockwave burst when selected */}
      {showSelectionPulse && (
        <motion.span
          aria-hidden="true"
          initial={{ scale: 0.35, opacity: 0.9 }}
          animate={{ scale: 2.35, opacity: 0 }}
          transition={{ duration: 0.55, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-white/80"
        />
      )}

      <span className="play-opt-shape relative z-10 w-10 h-10 rounded-xl bg-black/25 border border-white/20 flex items-center justify-center font-black text-base shrink-0 shadow-inner">
        {isEliminated ? '✕' : isTrapDetected ? '🧲' : glyph}
      </span>

      <div className="relative z-10 flex-1 min-w-0">
        <QuestionOptionContent
          opt={opt}
          textClassName="text-sm sm:text-base leading-snug"
          imageClassName="max-h-24"
        />
      </div>

      {doublePickOrder === 1 && !showResult && (
        <motion.span
          initial={reducedMotion ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="relative z-10 px-2.5 py-1 rounded-full bg-purple-950/85 border border-purple-300/80 text-[10px] font-black uppercase tracking-wider text-purple-100 inline-flex items-center gap-1 shrink-0"
        >
          🎯 1ª Escolha
        </motion.span>
      )}

      {isSelected && doublePickOrder !== 1 && !showResult && (
        <motion.span
          initial={reducedMotion ? false : { scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="relative z-10 px-2.5 py-1 rounded-full bg-slate-950/75 border border-cyan-300/70 text-[10px] font-black uppercase tracking-wider text-cyan-200 inline-flex items-center gap-1 shrink-0"
        >
          <Lock size={10} /> {doublePickOrder === 2 ? '2ª Travada!' : 'Travado!'}
        </motion.span>
      )}

      {isEliminated && (
        <span className="relative z-10 text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-black/45 text-rose-200 shrink-0">
          Eliminada
        </span>
      )}

      {isTrapDetected && !isEliminated && (
        <span className="relative z-10 text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-amber-950/85 border border-amber-400/60 text-amber-200 shrink-0">
          ⚠️ Pegadinha
        </span>
      )}
    </motion.button>
  )
}

/**
 * Wraps the selectable options grid: when time expires, fades/dims and disables all options
 * (`inert` + `disabled` + `pointer-events-none`) and displays an animated, playful,
 * ultra-modern cinematic "Tempo Esgotado!" centerpiece right in the middle of them.
 */
export const TimedOutOptionsStage: React.FC<{
  timedOut: boolean
  title?: string
  subtitle?: string
  badgeLabel?: string
  footer?: React.ReactNode
  children: React.ReactNode
}> = ({
  timedOut,
  title = 'Tempo esgotado!',
  subtitle = 'A areia acabou! Não é mais possível selecionar as alternativas.',
  badgeLabel = 'Tempo Esgotado • Seleção Travada',
  footer,
  children,
}) => {
  const reducedMotion = useReducedMotion()

  return (
    <div
      className={`relative z-20 ${
        timedOut ? 'min-h-[260px] sm:min-h-[290px] flex flex-col justify-center' : ''
      }`}
    >
      {/* Options Grid — dimmed, desaturated, and completely non-interactive when timed out */}
      <div
        inert={timedOut || undefined}
        aria-hidden={timedOut || undefined}
        className={`transition-all duration-500 ease-out ${
          timedOut
            ? 'opacity-25 grayscale-[80%] saturate-50 blur-[1.5px] scale-[0.985] pointer-events-none select-none'
            : ''
        }`}
      >
        {children}
      </div>

      {/* Centered Animated Cinematic Timeout Overlay */}
      <AnimatePresence>
        {timedOut && (
          <motion.div
            key="options-timed-out-centerpiece"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="absolute inset-0 z-30 flex items-center justify-center p-2 sm:p-4"
          >
            {/* Expanding shockwave ring over the dimmed options */}
            {!reducedMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ scale: 0.25, opacity: 0.85 }}
                animate={{ scale: 2.35, opacity: 0 }}
                transition={{ duration: 0.95, ease: 'easeOut' }}
                className="pointer-events-none absolute w-56 h-56 rounded-full border-2 border-rose-400"
                style={{ boxShadow: '0 0 65px rgba(244, 63, 94, 0.7)' }}
              />
            )}

            <motion.div
              initial={
                reducedMotion
                  ? { opacity: 0 }
                  : { scale: 0.66, y: 20, opacity: 0, rotate: -3 }
              }
              animate={{ scale: 1, y: 0, opacity: 1, rotate: 0 }}
              exit={{ scale: 0.92, opacity: 0 }}
              transition={
                reducedMotion
                  ? { duration: 0.16 }
                  : { type: 'spring', stiffness: 360, damping: 18 }
              }
              className="play-power-sheen relative w-full max-w-md rounded-[1.85rem] border-2 border-rose-400/80 bg-slate-950/92 backdrop-blur-xl px-5 py-5 sm:px-7 sm:py-6 text-center space-y-3 overflow-hidden"
              style={{
                boxShadow:
                  '0 0 70px rgba(244, 63, 94, 0.42), 0 0 28px rgba(251, 191, 36, 0.2), 0 24px 54px rgba(0, 0, 0, 0.85)',
              }}
            >
              {/* Soft radial aura inside card */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-65"
                style={{
                  background:
                    'radial-gradient(circle at 50% 22%, rgba(244,63,94,0.28) 0%, rgba(249,115,22,0.12) 45%, transparent 75%)',
                }}
              />

              {/* Playful orbiting micro-particles on entry */}
              {!reducedMotion &&
                TIMEOUT_BURST_GLYPHS.map((item, idx) => (
                  <motion.span
                    key={idx}
                    aria-hidden="true"
                    initial={{ x: 0, y: 0, scale: 0.3, opacity: 0, rotate: 0 }}
                    animate={{
                      x: item.x,
                      y: [0, -10, 0],
                      scale: 1,
                      opacity: [0, 0.95, 0.65],
                      rotate: item.rot,
                    }}
                    transition={{ duration: 0.7, delay: item.delay, ease: 'easeOut' }}
                    className="pointer-events-none absolute left-1/2 top-10 text-lg sm:text-xl select-none"
                    style={{ textShadow: '0 0 14px rgba(251, 191, 36, 0.7)' }}
                  >
                    {item.glyph}
                  </motion.span>
                ))}

              {/* Hero Animated Hourglass Medallion */}
              <div className="relative z-10 flex justify-center">
                <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-rose-500/30 via-amber-500/20 to-pink-600/30 border-2 border-rose-300/75 flex items-center justify-center shadow-[0_0_32px_rgba(244,63,94,0.48)]">
                  {!reducedMotion && (
                    <div
                      aria-hidden="true"
                      className="play-spin-slow absolute -inset-1.5 rounded-3xl border border-dashed border-amber-300/55 pointer-events-none"
                    />
                  )}
                  <AnimatedHourglass
                    mode="expired"
                    timeLeft={0}
                    maxTime={30}
                    className="w-11 h-11 sm:w-14 sm:h-14"
                  />
                  <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-xl bg-slate-950 border border-rose-400/80 flex items-center justify-center text-rose-200 shadow-lg">
                    <Lock size={13} />
                  </span>
                </div>
              </div>

              {/* Status Pill */}
              <div className="relative z-10">
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-rose-500/25 border border-rose-400/65 text-[10px] sm:text-[11px] font-black uppercase tracking-[0.18em] text-rose-100">
                  <Timer size={12} className="text-amber-300" />
                  <span>{badgeLabel}</span>
                </span>
              </div>

              {/* Headline & Playful Explanation */}
              <div className="relative z-10 space-y-1">
                <h3 className="text-2xl sm:text-3xl font-black play-display bg-gradient-to-r from-amber-200 via-rose-200 to-pink-300 bg-clip-text text-transparent">
                  {title}
                </h3>
                <p className="text-xs sm:text-sm font-semibold text-slate-200 leading-relaxed max-w-sm mx-auto">
                  {subtitle}
                </p>
              </div>

              {/* Optional interactive/progress footer (stays outside inert options) */}
              {footer && <div className="relative z-10 pt-1">{footer}</div>}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/**
 * Animated waiting HUD shown to classroom students right after they lock in an alternative.
 */
export const StudentLockedInStage: React.FC<{
  selectedOption?: PlayOptionClient
  selectedOptionIndex: number
  selectedOptions?: Array<{ opt: PlayOptionClient; idx: number }>
  answeredCount: number
  totalPlayers: number
  timeLeft: number
  myStreak?: number
  timedOut?: boolean
}> = ({
  selectedOption,
  selectedOptionIndex,
  selectedOptions,
  answeredCount,
  totalPlayers,
  timeLeft,
  myStreak = 0,
  timedOut = false,
}) => {
  const reducedMotion = useReducedMotion()
  const safeIdx = Math.max(0, selectedOptionIndex)
  const pct = Math.min(100, Math.round((answeredCount / Math.max(1, totalPlayers)) * 100))
  const echoedOptions =
    selectedOptions && selectedOptions.length > 0
      ? selectedOptions
      : selectedOption
        ? [{ opt: selectedOption, idx: safeIdx }]
        : []

  return (
    <motion.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 24 }}
      className="relative z-20 py-5 sm:py-7 space-y-5 text-center"
    >
      {/* Cyber Radar / Timeout Emblem */}
      <div className="flex flex-col items-center gap-2.5">
        <div className="relative w-16 h-16 flex items-center justify-center">
          {!reducedMotion && !timedOut && (
            <div
              className="play-radar-spin absolute inset-0 rounded-full border-2 border-dashed border-cyan-400/70"
            />
          )}
          <div
            className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
              timedOut
                ? 'bg-gradient-to-br from-rose-500/30 to-amber-500/30 border border-rose-400/60 shadow-[0_0_28px_rgba(244,63,94,0.35)]'
                : 'bg-gradient-to-br from-cyan-500/30 to-violet-500/30 border border-cyan-300/60 shadow-[0_0_28px_rgba(34,211,238,0.35)]'
            }`}
          >
            {timedOut ? <Timer size={22} className="text-rose-200" /> : <Lock size={22} className="text-cyan-200" />}
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-black uppercase tracking-widest ${
            timedOut
              ? 'bg-rose-500/20 border border-rose-400/50 text-rose-200'
              : 'bg-cyan-500/20 border border-cyan-400/50 text-cyan-200'
          }`}
        >
          {timedOut ? '⏱️ Tempo Esgotado na Arena!' : '⚡ Resposta Travada na Arena!'}
        </span>

        <h3 className="text-xl sm:text-2xl font-black text-white play-display">
          {timedOut
            ? 'O tempo acabou! Não é mais possível responder.'
            : timeLeft <= 0
              ? 'Tempo encerrado! Olhe para o telão 👀'
              : 'Segure a emoção! Aguardando revelação...'}
        </h3>
        {timedOut && (
          <p className="text-xs sm:text-sm text-slate-300 font-semibold max-w-md mx-auto">
            Olhe para o telão! Aguarde o professor revelar a resposta correta e o gráfico da turma.
          </p>
        )}
      </div>

      {/* Echo the exact option(s) the student selected */}
      {!timedOut && echoedOptions.length > 0 && (
        <motion.div
          initial={reducedMotion ? false : { y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.1 }}
          className="max-w-lg mx-auto text-left space-y-1.5"
        >
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-300 block px-1">
            {echoedOptions.length > 1 ? 'Suas alternativas (Dupla Escolha)' : 'Sua alternativa escolhida'}
          </span>
          <div className="space-y-2">
            {echoedOptions.map(({ opt: pickedOpt, idx: pickedIdx }) => (
              <div
                key={pickedOpt.id}
                className={`play-opt-${Math.max(0, pickedIdx) % 5} rounded-2xl p-4 text-white font-bold flex items-center gap-3.5 ring-2 ring-cyan-300/75 shadow-xl`}
              >
                <span className="w-10 h-10 rounded-xl bg-black/25 border border-white/20 flex items-center justify-center font-black shrink-0">
                  {SHAPES[Math.max(0, pickedIdx) % 5]}
                </span>
                <QuestionOptionContent
                  opt={pickedOpt}
                  textClassName="text-sm sm:text-base leading-snug"
                  imageClassName="max-h-20"
                />
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Live Classmate Progress Meter */}
      <div className="max-w-md mx-auto rounded-2xl bg-slate-950/70 border border-white/12 p-4 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-black">
          <span className="text-slate-300 uppercase tracking-wider">Respostas da Turma</span>
          <span className="text-cyan-300 tabular-nums">
            {answeredCount}/{Math.max(1, totalPlayers)} responderam
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-white/10">
          <motion.div
            animate={{ scaleX: pct / 100 }}
            initial={false}
            transition={{ duration: 0.45, ease: 'easeOut' }}
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-400 via-violet-400 to-pink-400"
          />
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-300 font-semibold">
          <span>Assim que o professor revelar, você verá o gráfico de acertos e a explicação!</span>
          {myStreak >= 2 && (
            <span className="text-orange-300 font-black whitespace-nowrap ml-2">🔥 {myStreak}x</span>
          )}
        </div>
      </div>
    </motion.div>
  )
}

/**
 * Animated Class Answer Distribution Bar Chart ("Gráfico de Acertos") for Host & Student.
 */
export const AnswerDistributionChart: React.FC<{
  options: PlayOptionClient[]
  distribution: Record<string, number>
  correctOptionId?: string
  mySelectedOptionId?: string
  mySelectedOptionIds?: string[]
  variant?: 'host' | 'student'
}> = ({ options, distribution, correctOptionId, mySelectedOptionId, mySelectedOptionIds, variant = 'student' }) => {
  const reducedMotion = useReducedMotion()
  const counts = options.map(o => Math.max(0, Number(distribution[o.id] || 0)))
  const totalVotes = counts.reduce((acc, n) => acc + n, 0)
  const maxDist = Math.max(1, ...counts)
  const correctVotes = correctOptionId ? Math.max(0, Number(distribution[correctOptionId] || 0)) : 0
  const accuracyPct = totalVotes > 0 ? Math.round((correctVotes / totalVotes) * 100) : 0

  return (
    <motion.div
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="rounded-3xl bg-slate-950/70 border border-white/15 p-4 sm:p-6 space-y-5 shadow-inner"
    >
      {/* Header Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-violet-500/20 border border-violet-400/45 flex items-center justify-center text-violet-200">
            <Target size={16} />
          </span>
          <div className="text-left">
            <span className="text-xs sm:text-sm font-black text-white uppercase tracking-wider block leading-none">
              Gráfico de Acertos da Turma
            </span>
            <span className="text-[11px] text-slate-300 font-semibold">
              Distribuição das {totalVotes} {totalVotes === 1 ? 'resposta' : 'respostas'} nesta questão
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-xs font-black text-emerald-200 tabular-nums inline-flex items-center gap-1.5">
            <CheckCircle2 size={13} />
            {totalVotes > 0
              ? `${correctVotes}/${totalVotes} acertaram (${accuracyPct}%)`
              : 'Nenhum voto registrado'}
          </span>
        </div>
      </div>

      {/* Animated Vertical Columns */}
      <div
        className="grid gap-3 sm:gap-4 items-end pt-4"
        style={{ gridTemplateColumns: `repeat(${Math.max(1, options.length)}, minmax(0, 1fr))` }}
      >
        {options.map((opt, idx) => {
          const count = Math.max(0, Number(distribution[opt.id] || 0))
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0
          const heightPct = count === 0 ? 10 : Math.max(18, Math.round((count / maxDist) * 100))
          const isCorrect = Boolean(correctOptionId && opt.id === correctOptionId)
          const isMine = Boolean(
            (mySelectedOptionId && opt.id === mySelectedOptionId) ||
              (Array.isArray(mySelectedOptionIds) && mySelectedOptionIds.includes(opt.id))
          )

          return (
            <div key={opt.id} className="flex flex-col items-center gap-2 min-w-0">
              {/* Floating Vote Count + Crown / You Badge */}
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: reducedMotion ? 0 : 0.16 + idx * 0.08 }}
                className="flex flex-col items-center gap-1 text-center"
              >
                {isMine && variant === 'student' && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border ${
                      isCorrect
                        ? 'bg-emerald-400 text-slate-950 border-emerald-200 shadow-md'
                        : 'bg-cyan-500/25 text-cyan-200 border-cyan-300/60'
                    }`}
                  >
                    Você
                  </span>
                )}

                <div className="flex items-center gap-1 text-sm sm:text-base font-black text-white tabular-nums">
                  <AnimatedNumber to={count} durationMs={700} />
                  {isCorrect && (
                    <motion.span
                      initial={reducedMotion ? false : { scale: 0, rotate: -25 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ delay: 0.35 + idx * 0.06, type: 'spring', stiffness: 420, damping: 16 }}
                      className="text-emerald-300 inline-flex"
                    >
                      <CheckCircle2 size={15} className="fill-emerald-500/25" />
                    </motion.span>
                  )}
                </div>
                <span className="text-[10px] font-bold text-slate-300 tabular-nums">{pct}%</span>
              </motion.div>

              {/* Column Track + GPU-composited scaleY Bar */}
              <div className="w-full h-36 sm:h-44 flex items-end justify-center px-0.5 sm:px-1.5">
                <motion.div
                  initial={reducedMotion ? { scaleY: 1 } : { scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{
                    delay: reducedMotion ? 0 : 0.12 + idx * 0.09,
                    type: 'spring',
                    stiffness: 220,
                    damping: 20,
                  }}
                  style={{ height: `${heightPct}%` }}
                  className={`play-opt-${idx % 5} origin-bottom w-full rounded-t-2xl relative overflow-hidden ${
                    isCorrect
                      ? 'ring-4 ring-emerald-300 shadow-[0_0_32px_rgba(52,211,153,0.55)]'
                      : isMine
                        ? 'ring-2 ring-cyan-300/80 opacity-85'
                        : 'opacity-45'
                  }`}
                >
                  {isCorrect && !reducedMotion && (
                    <div className="play-power-sheen absolute inset-0" />
                  )}
                  {isCorrect && (
                    <div className="absolute top-1.5 inset-x-0 flex justify-center">
                      <Crown size={14} className="text-amber-200 drop-shadow" />
                    </div>
                  )}
                </motion.div>
              </div>

              {/* Shape & Compact Text Legend */}
              <div className="w-full flex flex-col items-center gap-1 text-center min-w-0">
                <span
                  className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black border ${
                    isCorrect
                      ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                      : isMine
                        ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                        : 'bg-white/8 border-white/15 text-slate-300'
                  }`}
                >
                  {SHAPES[idx % 5]}
                </span>
                {opt.text && (
                  <span
                    className={`text-[10px] sm:text-[11px] font-bold leading-tight line-clamp-2 px-0.5 ${
                      isCorrect ? 'text-emerald-200' : 'text-slate-300'
                    }`}
                    title={opt.text}
                  >
                    {opt.text}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </motion.div>
  )
}

/**
 * Complete animated Reveal Stage rendered when the teacher reveals the answer in Classroom mode.
 */
export const ClassroomRevealStage: React.FC<{
  variant: 'host' | 'student'
  question: {
    id: string
    questionText: string
    questionImages?: string[]
    options: PlayOptionClient[]
    correctOptionId?: string
    explanation?: string
  }
  distribution: Record<string, number>
  totalPlayers: number
  myAnswer?: PlayAnswerData
  myRank?: number
  myTotalScore?: number
  myStreak?: number
  questionNumber: number
  totalQuestions: number
}> = ({
  variant,
  question,
  distribution,
  totalPlayers,
  myAnswer,
  myRank,
  myTotalScore = 0,
  myStreak = 0,
  questionNumber,
  totalQuestions,
}) => {
  const reducedMotion = useReducedMotion()
  const options = Array.isArray(question.options) ? question.options : []
  const correctIdx = options.findIndex(o => o.id === question.correctOptionId)
  const correctOpt = correctIdx >= 0 ? options[correctIdx] : undefined
  const myOptIdx = myAnswer ? options.findIndex(o => o.id === myAnswer.selectedOptionId) : -1
  const myOpt = myOptIdx >= 0 ? options[myOptIdx] : undefined

  const isCorrect = Boolean(myAnswer?.isCorrect)
  const shieldSaved = Boolean(!isCorrect && myAnswer?.shieldActivated)
  const timedOut = !myAnswer || myAnswer.selectedOptionId === 'timeout_skip'

  const studentCelebrates = variant === 'student' && (isCorrect || shieldSaved)
  const hostHasWinners =
    variant === 'host' &&
    Boolean(question.correctOptionId && Number(distribution[question.correctOptionId] || 0) > 0)

  const verdictMeta = isCorrect
    ? {
        emoji: '🎯',
        badge: '✓ RESPOSTA CERTA!',
        title: 'Mandou muito bem!',
        sub: 'Seus pontos já foram somados no placar da arena.',
        accentClass: 'border-emerald-400/70 bg-gradient-to-br from-emerald-500/20 via-slate-950/90 to-cyan-500/15',
        badgeClass: 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200',
        glow: 'shadow-[0_0_55px_rgba(16,185,129,0.28)]',
      }
    : shieldSaved
      ? {
          emoji: '🛡️',
          badge: '🛡️ ESCUDO ATIVADO!',
          title: 'Combo Protegido!',
          sub: 'Seu Escudo absorveu o erro e salvou sua sequência.',
          accentClass: 'border-cyan-400/70 bg-gradient-to-br from-cyan-500/20 via-slate-950/90 to-blue-500/15',
          badgeClass: 'bg-cyan-500/25 border-cyan-400/60 text-cyan-200',
          glow: 'shadow-[0_0_55px_rgba(34,211,238,0.28)]',
        }
      : timedOut
        ? {
            emoji: '⏱️',
            badge: '⏱ TEMPO ESGOTADO',
            title: 'Passou batido nessa!',
            sub: 'Veja abaixo o gráfico da turma, a resposta correta e a explicação.',
            accentClass: 'border-amber-400/60 bg-gradient-to-br from-amber-500/18 via-slate-950/90 to-orange-500/12',
            badgeClass: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
            glow: 'shadow-[0_0_45px_rgba(251,191,36,0.22)]',
          }
        : {
            emoji: '💡',
            badge: '✗ QUASE LÁ!',
            title: 'Não foi dessa vez',
            sub: 'Confira a resposta correta e a explicação para pontuar na próxima!',
            accentClass: 'border-rose-400/60 bg-gradient-to-br from-rose-500/18 via-slate-950/90 to-violet-500/15',
            badgeClass: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
            glow: 'shadow-[0_0_45px_rgba(244,63,94,0.22)]',
          }

  return (
    <motion.div
      key={`reveal-${question.id}`}
      initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.38, ease: 'easeOut' }}
      className="relative space-y-5"
    >
      {/* Celebratory floating sparks */}
      {(studentCelebrates || hostHasWinners) && !reducedMotion && (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none flex items-center justify-center z-[85] overflow-hidden">
          {REVEAL_SPARKS.map(sp => (
            <motion.div
              key={sp.id}
              initial={{ x: 0, y: 0, scale: 0.3, opacity: 0, rotate: 0 }}
              animate={{
                x: `${sp.tx}vw`,
                y: `${sp.ty}vh`,
                scale: 1.15,
                opacity: [0, 1, 0.85, 0],
                rotate: sp.rot,
              }}
              transition={{ duration: 1.65, delay: sp.delay, ease: 'easeOut' }}
              className="absolute w-3 h-4 rounded-sm"
              style={{ backgroundColor: sp.color, boxShadow: `0 0 14px ${sp.color}` }}
            />
          ))}
        </div>
      )}

      {/* STUDENT PERSONAL VERDICT HERO */}
      {variant === 'student' && (
        <motion.div
          initial={reducedMotion ? { opacity: 0 } : { scale: 0.92, y: 14, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24 }}
          className={`play-power-sheen rounded-3xl border-2 p-5 sm:p-6 text-center space-y-4 ${verdictMeta.accentClass} ${verdictMeta.glow}`}
        >
          <div className="flex flex-col items-center gap-2">
            <motion.div
              initial={reducedMotion ? false : { scale: 0.4, rotate: -15 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 380, damping: 16 }}
              className="text-5xl leading-none select-none"
            >
              {verdictMeta.emoji}
            </motion.div>

            <span className={`px-3.5 py-1 rounded-full border text-xs font-black uppercase tracking-widest ${verdictMeta.badgeClass}`}>
              {verdictMeta.badge}
            </span>

            <h2 className="text-2xl sm:text-3xl font-black text-white play-display">
              {verdictMeta.title}
            </h2>
            <p className="text-xs sm:text-sm text-slate-200 font-semibold max-w-md mx-auto">
              {verdictMeta.sub}
            </p>
          </div>

          {/* Points & Breakdown Chips */}
          {isCorrect && myAnswer && (
            <div className="flex flex-col items-center gap-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <div className="px-5 py-2.5 rounded-2xl bg-emerald-500/20 border border-emerald-300/50 shadow-[0_0_24px_rgba(16,185,129,0.28)]">
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-200 block">
                    Pontos na Questão
                  </span>
                  <span className="text-3xl font-black text-emerald-300 tabular-nums">
                    +<AnimatedNumber to={myAnswer.pointsEarned || 0} durationMs={750} /> pts
                  </span>
                </div>

                <ScoreCalculationBreakdown
                  pointsEarned={myAnswer.pointsEarned || 0}
                  speedBonus={myAnswer.speedBonus}
                  streakBonus={myAnswer.streakBonus}
                  comboMultiplier={myAnswer.comboMultiplier}
                  burnBonusPct={myAnswer.energyBurnBonus}
                  maxBetActive={myAnswer.maxBetActive}
                  doubleChoiceActive={myAnswer.doubleChoiceActive}
                  bombaRelogioBonusPoints={myAnswer.bombaRelogioBonusPoints}
                  lightningReflexActive={myAnswer.lightningReflexActive}
                  streakCount={
                    myStreak >= 2
                      ? myStreak
                      : myAnswer.streakBonus > 0 && myAnswer.streakAtAnswer >= 1
                        ? myAnswer.streakAtAnswer + 1
                        : 0
                  }
                  showFormula={false}
                />
              </div>

              <ScoreFormulaNote
                pointsEarned={myAnswer.pointsEarned || 0}
                speedBonus={myAnswer.speedBonus}
                streakBonus={myAnswer.streakBonus}
                comboMultiplier={myAnswer.comboMultiplier}
                burnBonusPct={myAnswer.energyBurnBonus}
                maxBetActive={myAnswer.maxBetActive}
                doubleChoiceActive={myAnswer.doubleChoiceActive}
                bombaRelogioBonusPoints={myAnswer.bombaRelogioBonusPoints}
              />
            </div>
          )}

          {!isCorrect && myOpt && (
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs font-bold text-rose-200">
              <XCircle size={14} />
              <span>
                Sua resposta: {SHAPES[myOptIdx % 5]} {myOpt.text || 'Alternativa com imagem'}
              </span>
            </div>
          )}
        </motion.div>
      )}

      {/* HOST REVEAL HEADER */}
      {variant === 'host' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-xs font-black uppercase tracking-widest text-emerald-200">
            <Sparkles size={14} className="text-amber-300" />
            Resposta Revelada • Questão {questionNumber}/{totalQuestions}
          </span>
          <span className="text-xs font-bold text-slate-300">
            {totalPlayers} {totalPlayers === 1 ? 'aluno conectado' : 'alunos conectados'}
          </span>
        </div>
      )}

      {/* QUESTION STEM REMINDER */}
      {variant === 'host' && (
        <QuestionStemWithImages
          questionText={question.questionText}
          questionImages={question.questionImages}
          variant="room-host"
          centered
          textClassName="text-2xl sm:text-4xl font-black text-white leading-tight play-display"
        />
      )}

      {/* ANIMATED CLASS ACCURACY BAR CHART (BOTH HOST AND STUDENT) */}
      <AnswerDistributionChart
        options={options}
        distribution={distribution}
        correctOptionId={question.correctOptionId}
        mySelectedOptionId={myAnswer?.selectedOptionId}
        mySelectedOptionIds={myAnswer?.selectedOptionIds}
        variant={variant}
      />

      {/* CORRECT ANSWER + EXPLANATION SPOTLIGHT */}
      <div className={`grid grid-cols-1 ${question.explanation ? 'lg:grid-cols-2' : ''} gap-4 text-left`}>
        {correctOpt && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.2 }}
            className="rounded-2xl bg-emerald-500/14 border-2 border-emerald-400/55 p-4 sm:p-5 space-y-2.5 shadow-[0_0_28px_rgba(16,185,129,0.18)]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-widest text-emerald-300 inline-flex items-center gap-1.5">
                <CheckCircle2 size={14} /> Resposta Correta
              </span>
              <span className="w-7 h-7 rounded-lg bg-emerald-400 text-slate-950 font-black text-xs flex items-center justify-center">
                {SHAPES[correctIdx % 5]}
              </span>
            </div>
            <QuestionOptionContent
              opt={correctOpt}
              textClassName="text-base sm:text-lg font-black text-white leading-snug"
              imageClassName="max-h-28"
            />
          </motion.div>
        )}

        {question.explanation && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.26 }}
            className="rounded-2xl bg-gradient-to-br from-indigo-500/18 via-violet-500/12 to-cyan-500/12 border border-indigo-400/45 p-4 sm:p-5 space-y-2"
          >
            <span className="text-[11px] font-black uppercase tracking-widest text-cyan-300 inline-flex items-center gap-1.5">
              <Lightbulb size={14} className="text-amber-300" /> Por que essa é a resposta?
            </span>
            <p className="text-sm sm:text-base text-slate-100 font-semibold leading-relaxed">
              {question.explanation}
            </p>
          </motion.div>
        )}
      </div>

      {/* HOST FULL OPTIONS GRID (HIGHLIGHTING WINNER) */}
      {variant === 'host' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {options.map((opt, idx) => {
            const isCorrectOpt = question.correctOptionId === opt.id
            const spanOdd = options.length % 2 === 1 && idx === options.length - 1 ? 'sm:col-span-2' : ''
            return (
              <motion.div
                key={opt.id}
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.14 + idx * 0.05 }}
                className={`play-opt-${idx % 5} ${spanOdd} rounded-2xl p-5 text-left text-white font-black flex items-center gap-4 transition-all ${
                  isCorrectOpt
                    ? 'ring-4 ring-emerald-300 scale-[1.015] shadow-[0_0_32px_rgba(52,211,153,0.45)]'
                    : 'opacity-35'
                }`}
              >
                <span className="w-10 h-10 rounded-xl bg-black/25 border border-white/15 flex items-center justify-center text-lg shrink-0">
                  {isCorrectOpt ? '✓' : SHAPES[idx % 5]}
                </span>
                <QuestionOptionContent
                  opt={opt}
                  textClassName="text-base sm:text-lg"
                  imageClassName="max-h-28"
                />
              </motion.div>
            )
          })}
        </div>
      )}

      {/* STUDENT RANK & WAITING FOOTER */}
      {variant === 'student' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-950/75 border border-white/12 px-4 py-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-white">
            <Trophy size={16} className="text-amber-300" />
            <span>
              {myRank ? `Posição na Arena: #${myRank}` : 'Placar Atual'}
            </span>
            <span className="text-cyan-300 tabular-nums">
              • <AnimatedNumber to={myTotalScore} durationMs={700} suffix=" pts" />
            </span>
          </div>

          <div className="inline-flex items-center gap-2 text-xs font-bold text-slate-300">
            <Timer size={14} className="text-violet-300 animate-pulse" />
            <span>Aguardando o professor avançar para a próxima...</span>
          </div>
        </div>
      )}
    </motion.div>
  )
}

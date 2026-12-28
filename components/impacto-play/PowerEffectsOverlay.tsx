'use client'

import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { Flame, Hourglass, Magnet, Shield, Snowflake, Sparkles, Target, Timer, Zap } from 'lucide-react'
import {
  DEFAULT_POWER_ANIMATION_MS,
  MAX_POWER_ANIMATION_MS,
  MIN_POWER_ANIMATION_MS,
} from '@/lib/impacto-play/playConfig'
import { PLAY_POWERS, type PlayPowerType } from '@/lib/impacto-play/types'
import { type TimeBombState } from '@/lib/impacto-play/timeBomb'
import {
  formatBonusMultiplierLabel,
  getActivePowerDynamicCopy,
  normalizePowerEffects,
  type PlayPowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import { getSpeedBonusTier, type SpeedBonusTierId } from '@/lib/impacto-play/scoring'

export const POWER_BURST_DURATION_MS = DEFAULT_POWER_ANIMATION_MS

export function clampPowerBurstDurationMs(value?: number | null): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return DEFAULT_POWER_ANIMATION_MS
  return Math.min(MAX_POWER_ANIMATION_MS, Math.max(MIN_POWER_ANIMATION_MS, Math.round(num)))
}

export function usePowerVfx(configuredDurationMs?: number | null) {
  const effectiveDurationMs = clampPowerBurstDurationMs(configuredDurationMs)
  const durationMsRef = useRef(effectiveDurationMs)
  durationMsRef.current = effectiveDurationMs

  const [burstPower, setBurstPower] = useState<PlayPowerType | null>(null)
  const [burstKey, setBurstKey] = useState(0)
  const [isBurstAnimating, setIsBurstAnimating] = useState(false)
  const [flashPower, setFlashPower] = useState<PlayPowerType | null>(null)
  const [bannerMessage, setBannerMessage] = useState<string | null>(null)

  const burstPowerRef = useRef<PlayPowerType | null>(null)
  burstPowerRef.current = burstPower

  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const burstExitSafetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const resetPowerVfx = useCallback(() => {
    if (burstTimer.current) clearTimeout(burstTimer.current)
    if (burstExitSafetyTimer.current) clearTimeout(burstExitSafetyTimer.current)
    if (flashTimer.current) clearTimeout(flashTimer.current)
    if (bannerTimer.current) clearTimeout(bannerTimer.current)
    burstPowerRef.current = null
    setBurstPower(null)
    setIsBurstAnimating(false)
    setFlashPower(null)
    setBannerMessage(null)
  }, [])

  useEffect(() => resetPowerVfx, [resetPowerVfx])

  const handleBurstExitComplete = useCallback(() => {
    if (burstPowerRef.current) return
    if (burstExitSafetyTimer.current) {
      clearTimeout(burstExitSafetyTimer.current)
      burstExitSafetyTimer.current = null
    }
    setIsBurstAnimating(false)
  }, [])

  const showBanner = useCallback((msg: string, ms = 2600) => {
    if (bannerTimer.current) clearTimeout(bannerTimer.current)
    setBannerMessage(msg)
    bannerTimer.current = setTimeout(() => setBannerMessage(null), ms)
  }, [])

  const triggerPowerVfx = useCallback(
    (power: PlayPowerType, customBanner?: string) => {
      if (burstTimer.current) clearTimeout(burstTimer.current)
      if (burstExitSafetyTimer.current) clearTimeout(burstExitSafetyTimer.current)
      if (flashTimer.current) clearTimeout(flashTimer.current)
      const burstMs = durationMsRef.current
      const flashMs = Math.min(1800, Math.max(900, Math.round(burstMs * 0.46)))
      burstPowerRef.current = power
      setBurstKey(k => k + 1)
      setBurstPower(power)
      setIsBurstAnimating(true)
      setFlashPower(power)
      burstTimer.current = setTimeout(() => {
        burstPowerRef.current = null
        setBurstPower(null)
      }, burstMs)
      burstExitSafetyTimer.current = setTimeout(() => {
        if (!burstPowerRef.current) {
          setIsBurstAnimating(false)
        }
      }, burstMs + 450)
      flashTimer.current = setTimeout(() => setFlashPower(null), flashMs)
      if (customBanner) showBanner(customBanner, Math.max(2800, burstMs + 400))
    },
    [showBanner]
  )

  return {
    burstPower,
    burstKey,
    burstDurationMs: effectiveDurationMs,
    isBurstAnimating,
    handleBurstExitComplete,
    flashPower,
    bannerMessage,
    triggerPowerVfx,
    showBanner,
    resetPowerVfx,
  }
}

interface PowerStyleMeta {
  kicker: string
  heroTitle: string
  bgGradient: string
  borderClass: string
  textClass: string
  accentHex: string
  secondaryHex: string
  glowRgba: string
  badgeText: string
}

const POWER_STYLES: Record<PlayPowerType, PowerStyleMeta> = {
  shield: {
    kicker: 'BARREIRA AEGIS',
    heroTitle: 'ESCUDO ATIVADO',
    bgGradient: 'from-cyan-950/95 via-slate-950/95 to-blue-950/95',
    borderClass: 'border-cyan-400/85',
    textClass: 'text-cyan-200',
    accentHex: '#22d3ee',
    secondaryHex: '#3b82f6',
    glowRgba: 'rgba(34, 211, 238, 0.65)',
    badgeText: 'Armadura holográfica armada — seu combo está protegido contra 1 erro!',
  },
  dica: {
    kicker: 'VARREDURA NEURAL IA',
    heroTitle: 'DICA ESTRATÉGICA',
    bgGradient: 'from-amber-950/95 via-slate-950/95 to-yellow-950/95',
    borderClass: 'border-amber-400/85',
    textClass: 'text-amber-200',
    accentHex: '#fbbf24',
    secondaryHex: '#38bdf8',
    glowRgba: 'rgba(251, 191, 36, 0.65)',
    badgeText: 'Scanner inteligente revelou uma pista decisiva no enunciado!',
  },
  freeze: {
    kicker: 'CRIOGENIA ZERO ABSOLUTO',
    heroTitle: 'TEMPO CONGELADO',
    bgGradient: 'from-sky-950/95 via-slate-950/95 to-indigo-950/95',
    borderClass: 'border-sky-300/85',
    textClass: 'text-sky-100',
    accentHex: '#38bdf8',
    secondaryHex: '#a5f3fc',
    glowRgba: 'rgba(56, 189, 248, 0.68)',
    badgeText: '+10 segundos adicionados e cronômetro congelado na arena!',
  },
  turbo: {
    kicker: 'MODO OVERDRIVE 2X',
    heroTitle: 'TURBO ENERGIA',
    bgGradient: 'from-yellow-950/95 via-slate-950/95 to-amber-950/95',
    borderClass: 'border-yellow-400/90',
    textClass: 'text-yellow-200',
    accentHex: '#facc15',
    secondaryHex: '#fb923c',
    glowRgba: 'rgba(250, 204, 21, 0.72)',
    badgeText: 'Sobrecarga ativada — seus próximos 3 acertos geram energia em dobro!',
  },
  swap: {
    kicker: 'DOBRA QUÂNTICA',
    heroTitle: 'TROCA DE QUESTÃO',
    bgGradient: 'from-teal-950/95 via-slate-950/95 to-emerald-950/95',
    borderClass: 'border-teal-400/85',
    textClass: 'text-teal-200',
    accentHex: '#14b8a6',
    secondaryHex: '#34d399',
    glowRgba: 'rgba(20, 184, 166, 0.65)',
    badgeText: 'Portal aberto — nova pergunta reserva carregada com tempo zerado!',
  },
  eliminate: {
    kicker: 'CORTE DIMENSIONAL 50/50',
    heroTitle: 'ALVOS CORTADOS',
    bgGradient: 'from-purple-950/95 via-slate-950/95 to-fuchsia-950/95',
    borderClass: 'border-fuchsia-400/85',
    textClass: 'text-fuchsia-200',
    accentHex: '#e879f9',
    secondaryHex: '#a855f7',
    glowRgba: 'rgba(217, 70, 239, 0.68)',
    badgeText: 'Corte duplo eliminou 2 alternativas incorretas da arena!',
  },
  segunda_chance: {
    kicker: 'REBOBINAR TEMPORAL',
    heroTitle: '2ª CHANCE ARMADA',
    bgGradient: 'from-orange-950/95 via-slate-950/95 to-red-950/95',
    borderClass: 'border-orange-400/85',
    textClass: 'text-orange-200',
    accentHex: '#fb923c',
    secondaryHex: '#facc15',
    glowRgba: 'rgba(251, 146, 60, 0.65)',
    badgeText: 'Relógio temporal pronto — se errar, você ganha outra tentativa!',
  },
  queima: {
    kicker: 'IGNIÇÃO ESTELAR',
    heroTitle: 'SUPERNOVA +25%',
    bgGradient: 'from-orange-950/95 via-red-950/95 to-amber-950/95',
    borderClass: 'border-amber-400/90',
    textClass: 'text-amber-100',
    accentHex: '#f97316',
    secondaryHex: '#fde047',
    glowRgba: 'rgba(249, 115, 22, 0.75)',
    badgeText: 'Explosão solar — +25% de pontos bônus garantidos ao acertar!',
  },
  aposta_maxima: {
    kicker: 'DOBRO OU NADA • 4⚡',
    heroTitle: 'APOSTA MÁXIMA 2×',
    bgGradient: 'from-amber-950/95 via-rose-950/95 to-yellow-950/95',
    borderClass: 'border-amber-300/95',
    textClass: 'text-amber-100',
    accentHex: '#f59e0b',
    secondaryHex: '#f43f5e',
    glowRgba: 'rgba(245, 158, 11, 0.82)',
    badgeText: 'Risco total! Acerte para DOBRAR (+100%) os pontos — errar zera combo e energia!',
  },
  reflexo_relampago: {
    kicker: 'BULLET TIME ATIVADO',
    heroTitle: 'REFLEXO RELÂMPAGO',
    bgGradient: 'from-indigo-950/95 via-slate-950/95 to-cyan-950/95',
    borderClass: 'border-indigo-300/90',
    textClass: 'text-cyan-100',
    accentHex: '#818cf8',
    secondaryHex: '#22d3ee',
    glowRgba: 'rgba(129, 140, 248, 0.78)',
    badgeText: 'Tempo dilatado! Bônus máximo de rapidez (+45 pts) travado para esta questão!',
  },
  fenix: {
    kicker: 'RENASCIMENTO DE COMBO',
    heroTitle: 'CHAMA DA FÊNIX',
    bgGradient: 'from-rose-950/95 via-orange-950/95 to-amber-950/95',
    borderClass: 'border-rose-300/90',
    textClass: 'text-rose-100',
    accentHex: '#fb7185',
    secondaryHex: '#fbbf24',
    glowRgba: 'rgba(251, 113, 133, 0.8)',
    badgeText: 'Das cinzas ao topo — seu maior combo perdido será restaurado ao acertar!',
  },
  detector_pegadinha: {
    kicker: 'RADAR NEURAL DE ARMADILHAS',
    heroTitle: 'PEGADINHA ISOLADA',
    bgGradient: 'from-emerald-950/95 via-slate-950/95 to-teal-950/95',
    borderClass: 'border-emerald-400/90',
    textClass: 'text-emerald-100',
    accentHex: '#10b981',
    secondaryHex: '#fde047',
    glowRgba: 'rgba(16, 185, 129, 0.75)',
    badgeText: 'Campo magnético travado — 1 alternativa armadilha marcada e explicada!',
  },
  dupla_escolha: {
    kicker: 'MODO TÁTICO • 2 ALVOS',
    heroTitle: 'DUPLA ESCOLHA',
    bgGradient: 'from-fuchsia-950/95 via-slate-950/95 to-violet-950/95',
    borderClass: 'border-purple-400/90',
    textClass: 'text-purple-100',
    accentHex: '#a855f7',
    secondaryHex: '#22d3ee',
    glowRgba: 'rgba(168, 85, 247, 0.82)',
    badgeText: 'Marque duas alternativas! Se uma estiver correta, você garante 60% dos pontos!',
  },
  bomba_relogio: {
    kicker: 'DETONAÇÃO • 3 SEGUIDOS',
    heroTitle: 'BOMBA RELÓGIO ARMADA',
    bgGradient: 'from-rose-950/95 via-slate-950/95 to-amber-950/95',
    borderClass: 'border-rose-400/95',
    textClass: 'text-rose-100',
    accentHex: '#ef4444',
    secondaryHex: '#facc15',
    glowRgba: 'rgba(239, 68, 68, 0.84)',
    badgeText: 'Contagem armada! Acerte 3 questões consecutivas sem errar para detonar +300 pontos extras!',
  },
}

// 12 radial burst trajectories precomputed cleanly (no dynamic allocations in render)
const RADIAL_RAYS = Array.from({ length: 12 }, (_, idx) => {
  const angle = (idx * 30 * Math.PI) / 180
  return {
    id: idx,
    dx: Math.round(Math.cos(angle) * 46),
    dy: Math.round(Math.sin(angle) * 46),
    deg: idx * 30,
  }
})

const FROST_SNOW_POSITIONS = [6, 13, 21, 29, 38, 47, 56, 64, 73, 82, 91, 96]

/**
 * Full-screen per-power signature visual layer rendered across 100vw x 100vh during cinematic burst.
 */
const SignatureFullViewportVfx: React.FC<{
  power: PlayPowerType
  meta: PowerStyleMeta
  durationScale?: number
}> = ({ power, meta, durationScale = 1 }) => {
  const d = (seconds: number) => Number(Math.max(0.35, seconds * durationScale).toFixed(2))
  switch (power) {
    case 'shield':
      return (
        <>
          {/* Full-screen hexagonal energy lattice sweeping outward */}
          <motion.svg
            viewBox="0 0 1200 800"
            preserveAspectRatio="xMidYMid slice"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: [0, 0.55, 0], scale: 1.08 }}
            transition={{ duration: d(2.7), ease: 'easeOut' }}
            className="absolute inset-0 w-full h-full"
          >
            <defs>
              <pattern id="playHexGrid" width="84" height="72" patternUnits="userSpaceOnUse">
                <polygon
                  points="42,2 82,20 82,52 42,70 2,52 2,20"
                  fill="none"
                  stroke="#22d3ee"
                  strokeOpacity="0.48"
                  strokeWidth="1.8"
                />
              </pattern>
            </defs>
            <rect width="1200" height="800" fill="url(#playHexGrid)" />
          </motion.svg>

          {/* 4 glowing corner HUD armor locks slamming inward */}
          {[
            { pos: 'top-4 left-4 border-t-4 border-l-4 rounded-tl-3xl', ix: -40, iy: -40 },
            { pos: 'top-4 right-4 border-t-4 border-r-4 rounded-tr-3xl', ix: 40, iy: -40 },
            { pos: 'bottom-4 left-4 border-b-4 border-l-4 rounded-bl-3xl', ix: -40, iy: 40 },
            { pos: 'bottom-4 right-4 border-b-4 border-r-4 rounded-br-3xl', ix: 40, iy: 40 },
          ].map((c, idx) => (
            <motion.div
              key={idx}
              initial={{ x: c.ix, y: c.iy, opacity: 0 }}
              animate={{ x: 0, y: 0, opacity: [0, 1, 0.2] }}
              transition={{ duration: d(2.4), ease: 'easeOut' }}
              className={`absolute w-20 h-20 sm:w-28 sm:h-28 ${c.pos} border-cyan-300`}
              style={{ boxShadow: '0 0 32px rgba(34,211,238,0.65)' }}
            />
          ))}

          {/* Twin rotating holo-shield rings */}
          <motion.div
            initial={{ scale: 0.4, rotate: -45, opacity: 0 }}
            animate={{ scale: 1.65, rotate: 95, opacity: [0, 0.85, 0] }}
            transition={{ duration: d(2.65), ease: 'easeOut' }}
            className="absolute w-[62vmin] h-[62vmin] rounded-full border-2 border-dashed border-cyan-300/70"
          />
          <motion.div
            initial={{ scale: 0.3, rotate: 45, opacity: 0 }}
            animate={{ scale: 1.25, rotate: -75, opacity: [0, 0.9, 0] }}
            transition={{ duration: d(2.5), ease: 'easeOut' }}
            className="absolute w-[48vmin] h-[48vmin] rounded-full border-2 border-sky-400/80"
          />
        </>
      )

    case 'dica':
      return (
        <>
          {/* Neural cyber constellation lattice fading cleanly across viewport */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.55, 0] }}
            transition={{ duration: d(2.75), ease: 'easeInOut' }}
            className="absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(circle at center, rgba(251,191,36,0.28) 1px, transparent 1px), radial-gradient(circle at center, rgba(56,189,248,0.22) 1px, transparent 1px)',
              backgroundSize: '48px 48px',
              backgroundPosition: '0 0, 24px 24px',
            }}
          />

          {/* Top-to-bottom full-screen AI laser scanline */}
          <motion.div
            initial={{ y: '-15vh', opacity: 0 }}
            animate={{ y: '115vh', opacity: [0, 1, 1, 0] }}
            transition={{ duration: d(2.2), ease: 'easeInOut' }}
            className="absolute inset-x-0 h-28"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, rgba(251,191,36,0.18) 38%, rgba(253,224,71,0.92) 50%, rgba(56,189,248,0.22) 64%, transparent 100%)',
              boxShadow: '0 0 60px rgba(251,191,36,0.75)',
            }}
          />

          {/* Converging vertical spotlight cone */}
          <motion.div
            initial={{ opacity: 0, scaleX: 0.4 }}
            animate={{ opacity: [0, 0.45, 0], scaleX: 1.1 }}
            transition={{ duration: d(2.65), ease: 'easeOut' }}
            className="absolute inset-y-0 w-[68vw] max-w-3xl"
            style={{
              background:
                'radial-gradient(ellipse at 50% 45%, rgba(251,191,36,0.34) 0%, rgba(56,189,248,0.12) 45%, transparent 72%)',
            }}
          />
        </>
      )

    case 'freeze':
      return (
        <>
          {/* Full-screen sub-zero rim vignette creeping inward */}
          <motion.div
            initial={{ opacity: 0, scale: 1.18 }}
            animate={{ opacity: [0, 0.95, 0.35], scale: 1 }}
            transition={{ duration: d(2.7), ease: 'easeOut' }}
            className="absolute inset-0"
            style={{
              boxShadow: 'inset 0 0 180px rgba(56,189,248,0.75), inset 0 0 70px rgba(224,242,254,0.65)',
              background:
                'radial-gradient(circle at center, transparent 42%, rgba(14,165,233,0.35) 100%)',
            }}
          />

          {/* 4 spiky crystalline frost clusters freezing from screen corners */}
          {[
            'top-0 left-0 origin-top-left',
            'top-0 right-0 origin-top-right -scale-x-100',
            'bottom-0 left-0 origin-bottom-left -scale-y-100',
            'bottom-0 right-0 origin-bottom-right -scale-x-100 -scale-y-100',
          ].map((cls, idx) => (
            <motion.svg
              key={idx}
              viewBox="0 0 260 260"
              initial={{ opacity: 0, scale: 0.45 }}
              animate={{ opacity: [0, 0.9, 0.35], scale: 1 }}
              transition={{ duration: d(2.4), ease: 'easeOut' }}
              className={`absolute w-52 h-52 sm:w-72 sm:h-72 ${cls}`}
            >
              <path
                d="M0,0 L210,18 L128,48 L185,112 L92,82 L135,175 L58,108 L18,225 Z"
                fill="rgba(186,230,253,0.32)"
                stroke="rgba(224,242,254,0.85)"
                strokeWidth="2"
              />
            </motion.svg>
          ))}

          {/* Full-viewport diagonal blizzard crystals */}
          {FROST_SNOW_POSITIONS.map((leftPct, i) => (
            <motion.div
              key={i}
              initial={{ x: '-12vw', y: '-10vh', opacity: 0, rotate: 0 }}
              animate={{
                x: '18vw',
                y: '112vh',
                opacity: [0, 0.95, 0],
                rotate: i % 2 === 0 ? 220 : -220,
              }}
              transition={{ duration: d(2.25 + (i % 3) * 0.25), delay: d(i * 0.05), ease: 'easeOut' }}
              className="absolute text-sky-100 select-none"
              style={{
                left: `${leftPct}%`,
                fontSize: `${22 + (i % 4) * 9}px`,
                textShadow: '0 0 18px rgba(125,211,252,0.95)',
              }}
            >
              {i % 2 === 0 ? '❄️' : '💎'}
            </motion.div>
          ))}
        </>
      )

    case 'turbo':
      return (
        <>
          {/* Full-screen radial speedlines */}
          <motion.div
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: [0, 0.75, 0], scale: 1.35 }}
            transition={{ duration: d(2.55), ease: 'easeOut' }}
            className="absolute inset-0"
            style={{
              background:
                'repeating-conic-gradient(from 0deg at 50% 50%, rgba(250,204,21,0.32) 0deg 3deg, transparent 3deg 15deg)',
              maskImage: 'radial-gradient(circle at center, transparent 18%, black 58%)',
              WebkitMaskImage: 'radial-gradient(circle at center, transparent 18%, black 58%)',
            }}
          />

          {/* Twin full-height jagged SVG lightning bolts flanking viewport */}
          {[
            'left-[6vw] sm:left-[12vw]',
            'right-[6vw] sm:right-[12vw] -scale-x-100',
          ].map((pos, idx) => (
            <motion.svg
              key={idx}
              viewBox="0 0 140 600"
              initial={{ opacity: 0, scaleY: 0.3 }}
              animate={{ opacity: [0, 1, 0], scaleY: 1 }}
              transition={{ duration: 0.95, delay: idx * 0.1, ease: 'easeOut' }}
              className={`absolute inset-y-0 h-full w-28 sm:w-44 ${pos}`}
            >
              <polyline
                points="90,0 45,165 95,180 30,360 88,372 20,600"
                fill="none"
                stroke="#fde047"
                strokeWidth="7"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ filter: 'drop-shadow(0 0 18px #facc15)' }}
              />
            </motion.svg>
          ))}

          {/* High-velocity horizontal light streaks across viewport */}
          {[18, 34, 66, 82].map((topPct, i) => (
            <motion.div
              key={i}
              initial={{ x: '-45vw', opacity: 0 }}
              animate={{ x: '115vw', opacity: [0, 0.9, 0] }}
              transition={{ duration: 0.72, delay: i * 0.09, ease: 'easeIn' }}
              className="absolute h-1 w-72 rounded-full bg-gradient-to-r from-transparent via-yellow-300 to-white"
              style={{ top: `${topPct}vh`, boxShadow: '0 0 20px rgba(250,204,21,0.9)' }}
            />
          ))}
        </>
      )

    case 'swap':
      return (
        <>
          {/* Full-screen dimensional horizontal warp slices */}
          {[14, 28, 42, 58, 72, 86].map((topPct, idx) => (
            <motion.div
              key={idx}
              initial={{ x: idx % 2 === 0 ? '-100vw' : '100vw', opacity: 0 }}
              animate={{ x: idx % 2 === 0 ? '100vw' : '-100vw', opacity: [0, 0.85, 0] }}
              transition={{ duration: 1.05, delay: idx * 0.05, ease: 'easeInOut' }}
              className="absolute inset-x-0 h-5"
              style={{
                top: `${topPct}vh`,
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(20,184,166,0.75) 50%, transparent 100%)',
                boxShadow: '0 0 26px rgba(45,212,191,0.65)',
              }}
            />
          ))}

          {/* Spinning quantum portal vortex rings */}
          <motion.div
            initial={{ scale: 0.25, rotate: 0, opacity: 0 }}
            animate={{ scale: 1.8, rotate: 240, opacity: [0, 0.9, 0] }}
            transition={{ duration: d(2.6), ease: 'easeOut' }}
            className="absolute w-[65vmin] h-[65vmin] rounded-full border-4 border-teal-300/75"
            style={{
              background:
                'conic-gradient(from 0deg, transparent, rgba(20,184,166,0.45), transparent, rgba(52,211,153,0.45), transparent)',
            }}
          />
        </>
      )

    case 'eliminate':
      return (
        <>
          {/* Twin full-screen diagonal plasma slashes slicing corner to corner */}
          {[
            { rot: -26, delay: 0.02 },
            { rot: 26, delay: 0.14 },
          ].map((slash, i) => (
            <motion.div
              key={i}
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1.35, opacity: [0, 1, 0] }}
              transition={{ duration: 0.95, delay: slash.delay, ease: 'easeOut' }}
              className="absolute w-[150vmax] h-3 sm:h-4 rounded-full"
              style={{
                transformOrigin: 'center',
                rotate: `${slash.rot}deg`,
                background:
                  'linear-gradient(90deg, transparent 0%, #c084fc 20%, #ffffff 50%, #e879f9 80%, transparent 100%)',
                boxShadow: '0 0 42px 10px rgba(217,70,239,0.85)',
              }}
            />
          ))}

          {/* Crystal shards scattering radially from intersection */}
          {RADIAL_RAYS.map(r => (
            <motion.div
              key={r.id}
              initial={{ x: 0, y: 0, scale: 0.5, opacity: 0, rotate: 0 }}
              animate={{
                x: `${r.dx}vw`,
                y: `${r.dy}vh`,
                scale: 1.4,
                opacity: [0, 1, 0],
                rotate: r.deg + 90,
              }}
              transition={{ duration: d(2.1), delay: d(0.12), ease: 'easeOut' }}
              className="absolute w-3.5 h-3.5 bg-fuchsia-300"
              style={{
                clipPath: 'polygon(50% 0%, 100% 60%, 30% 100%, 0% 35%)',
                boxShadow: '0 0 18px rgba(232,121,249,0.9)',
              }}
            />
          ))}
        </>
      )

    case 'segunda_chance':
      return (
        <>
          {/* Giant counter-rotating Chronos temporal clock rings */}
          <motion.svg
            viewBox="0 0 400 400"
            initial={{ rotate: 180, scale: 0.55, opacity: 0 }}
            animate={{ rotate: -60, scale: 1.35, opacity: [0, 0.78, 0] }}
            transition={{ duration: d(2.75), ease: 'easeOut' }}
            className="absolute w-[78vmin] h-[78vmin]"
          >
            <circle
              cx="200"
              cy="200"
              r="182"
              fill="none"
              stroke="#fb923c"
              strokeWidth="4"
              strokeDasharray="14 10"
            />
            <circle
              cx="200"
              cy="200"
              r="138"
              fill="none"
              stroke="#facc15"
              strokeWidth="3"
              strokeDasharray="24 8"
            />
            <line x1="200" y1="200" x2="200" y2="68" stroke="#fed7aa" strokeWidth="6" strokeLinecap="round" />
            <line x1="200" y1="200" x2="286" y2="200" stroke="#fbbf24" strokeWidth="5" strokeLinecap="round" />
          </motion.svg>

          {/* Reverse rewind implosion rings */}
          {[0, 0.28].map((delay, i) => (
            <motion.div
              key={i}
              initial={{ scale: 2.6, opacity: 0 }}
              animate={{ scale: 0.25, opacity: [0, 0.75, 0] }}
              transition={{ duration: d(2.1), delay: d(delay), ease: 'easeInOut' }}
              className="absolute w-[62vmin] h-[62vmin] rounded-full border-2 border-orange-300"
              style={{ boxShadow: '0 0 32px rgba(251,146,60,0.65)' }}
            />
          ))}
        </>
      )

    case 'queima':
      return (
        <>
          {/* Full-screen rotating volumetric solar god rays */}
          <motion.div
            initial={{ opacity: 0, scale: 0.5, rotate: 0 }}
            animate={{ opacity: [0, 0.85, 0], scale: 1.45, rotate: 55 }}
            transition={{ duration: d(2.8), ease: 'easeOut' }}
            className="absolute w-[140vmax] h-[140vmax]"
            style={{
              background:
                'repeating-conic-gradient(from 0deg, rgba(249,115,22,0.42) 0deg 8deg, rgba(253,224,71,0.18) 8deg 14deg, transparent 14deg 28deg)',
              maskImage: 'radial-gradient(circle, black 12%, transparent 65%)',
              WebkitMaskImage: 'radial-gradient(circle, black 12%, transparent 65%)',
            }}
          />

          {/* Twin fiery supernova shockwaves */}
          {[0, 0.22].map((delay, i) => (
            <motion.div
              key={i}
              initial={{ scale: 0.15, opacity: 0 }}
              animate={{ scale: 3.4, opacity: [0, 0.95, 0] }}
              transition={{ duration: d(2.3), delay: d(delay), ease: 'easeOut' }}
              className="absolute w-72 h-72 rounded-full border-4 border-amber-300"
              style={{
                boxShadow: '0 0 65px 18px rgba(249,115,22,0.85)',
              }}
            />
          ))}

          {/* 360-degree comet embers blasting to screen borders */}
          {RADIAL_RAYS.map((r, i) => (
            <motion.div
              key={r.id}
              initial={{ x: 0, y: 0, scale: 0.4, opacity: 0 }}
              animate={{
                x: `${r.dx}vw`,
                y: `${r.dy}vh`,
                scale: 1.6,
                opacity: [0, 1, 0],
              }}
              transition={{ duration: d(2.2), delay: d((i % 3) * 0.08), ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ textShadow: `0 0 18px ${meta.glowRgba}` }}
            >
              {i % 2 === 0 ? '🔥' : '✨'}
            </motion.div>
          ))}
        </>
      )

    case 'aposta_maxima':
      return (
        <>
          {/* Rotating gold & crimson casino spotlight beams */}
          <motion.div
            initial={{ opacity: 0, scale: 0.65, rotate: -25 }}
            animate={{ opacity: [0, 0.85, 0], scale: 1.35, rotate: 45 }}
            transition={{ duration: d(2.75), ease: 'easeOut' }}
            className="absolute w-[140vmax] h-[140vmax]"
            style={{
              background:
                'repeating-conic-gradient(from 0deg, rgba(245,158,11,0.34) 0deg 7deg, rgba(244,63,94,0.16) 7deg 13deg, transparent 13deg 26deg)',
              maskImage: 'radial-gradient(circle, black 12%, transparent 64%)',
              WebkitMaskImage: 'radial-gradient(circle, black 12%, transparent 64%)',
            }}
          />

          {/* Giant crosshair target reticle snapping into lock */}
          <motion.svg
            viewBox="0 0 400 400"
            initial={{ scale: 2.1, rotate: -45, opacity: 0 }}
            animate={{ scale: 1.05, rotate: 0, opacity: [0, 0.92, 0] }}
            transition={{ duration: d(2.45), ease: 'easeOut' }}
            className="absolute w-[74vmin] h-[74vmin]"
          >
            <circle cx="200" cy="200" r="175" fill="none" stroke="#fbbf24" strokeWidth="3.5" strokeDasharray="18 10" />
            <circle cx="200" cy="200" r="115" fill="none" stroke="#f43f5e" strokeWidth="2.8" />
            <line x1="200" y1="8" x2="200" y2="75" stroke="#fde047" strokeWidth="4.5" strokeLinecap="round" />
            <line x1="200" y1="325" x2="200" y2="392" stroke="#fde047" strokeWidth="4.5" strokeLinecap="round" />
            <line x1="8" y1="200" x2="75" y2="200" stroke="#fde047" strokeWidth="4.5" strokeLinecap="round" />
            <line x1="325" y1="200" x2="392" y2="200" stroke="#fde047" strokeWidth="4.5" strokeLinecap="round" />
          </motion.svg>

          {/* Radial gold diamond burst */}
          {RADIAL_RAYS.map((r, i) => (
            <motion.div
              key={r.id}
              initial={{ x: 0, y: 0, scale: 0.4, opacity: 0, rotate: 0 }}
              animate={{
                x: `${r.dx}vw`,
                y: `${r.dy}vh`,
                scale: 1.45,
                opacity: [0, 1, 0],
                rotate: r.deg + 140,
              }}
              transition={{ duration: d(2.2), delay: d((i % 4) * 0.08), ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ textShadow: `0 0 18px ${meta.glowRgba}` }}
            >
              {i % 2 === 0 ? '🎯' : '💎'}
            </motion.div>
          ))}
        </>
      )

    case 'reflexo_relampago':
      return (
        <>
          {/* Bullet-time concentric time-dilation shock ripples */}
          {[0, 0.22, 0.44].map((delay, i) => (
            <motion.div
              key={i}
              initial={{ scale: 0.2, opacity: 0 }}
              animate={{ scale: 3.1, opacity: [0, 0.85, 0] }}
              transition={{ duration: d(2.2), delay: d(delay), ease: 'easeOut' }}
              className="absolute w-64 h-64 rounded-full border-2 border-indigo-300"
              style={{ boxShadow: '0 0 42px rgba(129,140,248,0.75)' }}
            />
          ))}

          {/* Giant precision chrono dial decelerating into Bullet Time */}
          <motion.svg
            viewBox="0 0 400 400"
            initial={{ rotate: -90, scale: 0.7, opacity: 0 }}
            animate={{ rotate: 18, scale: 1.25, opacity: [0, 0.8, 0] }}
            transition={{ duration: d(2.75), ease: [0.16, 1, 0.3, 1] }}
            className="absolute w-[76vmin] h-[76vmin]"
          >
            <circle cx="200" cy="200" r="180" fill="none" stroke="#818cf8" strokeWidth="3.5" strokeDasharray="6 14" />
            <circle cx="200" cy="200" r="142" fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeDasharray="28 12" />
            <polygon
              points="214,96 168,205 204,205 186,304 232,195 196,195"
              fill="rgba(103,232,249,0.22)"
              stroke="#67e8f9"
              strokeWidth="3"
              strokeLinejoin="round"
            />
          </motion.svg>

          {/* Warp speed streaks across viewport */}
          {[20, 38, 62, 80].map((topPct, i) => (
            <motion.div
              key={i}
              initial={{ x: i % 2 === 0 ? '-50vw' : '120vw', opacity: 0 }}
              animate={{ x: i % 2 === 0 ? '120vw' : '-50vw', opacity: [0, 0.95, 0] }}
              transition={{ duration: 0.85, delay: i * 0.08, ease: 'easeOut' }}
              className="absolute h-1 w-80 rounded-full bg-gradient-to-r from-transparent via-cyan-300 to-indigo-400"
              style={{ top: `${topPct}vh`, boxShadow: '0 0 24px rgba(103,232,249,0.85)' }}
            />
          ))}
        </>
      )

    case 'fenix':
      return (
        <>
          {/* Soaring Phoenix Wing Plumes */}
          <motion.svg
            viewBox="0 0 1000 600"
            initial={{ y: 120, scale: 0.65, opacity: 0 }}
            animate={{ y: -40, scale: 1.15, opacity: [0, 0.88, 0] }}
            transition={{ duration: d(2.7), ease: 'easeOut' }}
            className="absolute w-[95vw] max-w-5xl"
          >
            <path
              d="M500,360 C410,310 250,240 80,100 C130,220 220,305 340,350 C250,390 190,450 160,520 C275,470 385,435 500,400 C615,435 725,470 840,520 C810,450 750,390 660,350 C780,305 870,220 920,100 C750,240 590,310 500,360 Z"
              fill="rgba(251,113,133,0.22)"
              stroke="#fb7185"
              strokeWidth="4"
              style={{ filter: 'drop-shadow(0 0 28px rgba(251,113,133,0.85))' }}
            />
            <path
              d="M500,110 C545,195 545,275 500,360 C455,275 455,195 500,110 Z"
              fill="rgba(251,191,36,0.34)"
              stroke="#fde047"
              strokeWidth="3.5"
            />
          </motion.svg>

          {/* Ascending rebirth embers */}
          {FROST_SNOW_POSITIONS.map((leftPct, i) => (
            <motion.div
              key={i}
              initial={{ y: '108vh', opacity: 0, scale: 0.6 }}
              animate={{
                y: '-12vh',
                opacity: [0, 1, 0],
                scale: 1.4,
              }}
              transition={{ duration: d(2.15 + (i % 3) * 0.22), delay: d(i * 0.06), ease: 'easeOut' }}
              className="absolute text-xl sm:text-2xl select-none"
              style={{ left: `${leftPct}%`, textShadow: `0 0 18px ${meta.glowRgba}` }}
            >
              {i % 2 === 0 ? '🔥' : '✨'}
            </motion.div>
          ))}
        </>
      )

    case 'detector_pegadinha':
      return (
        <>
          {/* Full-screen rotating 360-degree emerald sonar beam */}
          <motion.div
            initial={{ opacity: 0, rotate: 0, scale: 0.85 }}
            animate={{ opacity: [0, 0.85, 0], rotate: 360, scale: 1.15 }}
            transition={{ duration: d(2.65), ease: 'easeInOut' }}
            className="absolute w-[125vmax] h-[125vmax] rounded-full"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(16,185,129,0.52) 0deg 38deg, rgba(52,211,153,0.12) 38deg 70deg, transparent 70deg 360deg)',
              maskImage: 'radial-gradient(circle, transparent 8%, black 30%, transparent 72%)',
              WebkitMaskImage: 'radial-gradient(circle, transparent 8%, black 30%, transparent 72%)',
            }}
          />

          {/* Concentric sonar range rings */}
          {[0.32, 0.52, 0.72].map((sc, i) => (
            <motion.div
              key={i}
              initial={{ scale: sc * 0.5, opacity: 0 }}
              animate={{ scale: sc * 1.4, opacity: [0, 0.72, 0] }}
              transition={{ duration: d(2.25), delay: d(i * 0.18), ease: 'easeOut' }}
              className="absolute w-[82vmin] h-[82vmin] rounded-full border-2 border-dashed border-emerald-300/75"
            />
          ))}

          {/* Snapping magnetic lock-on brackets */}
          {[
            { pos: 'top-8 left-8 border-t-4 border-l-4 rounded-tl-2xl', ix: -60, iy: -60 },
            { pos: 'top-8 right-8 border-t-4 border-r-4 rounded-tr-2xl', ix: 60, iy: -60 },
            { pos: 'bottom-8 left-8 border-b-4 border-l-4 rounded-bl-2xl', ix: -60, iy: 60 },
            { pos: 'bottom-8 right-8 border-b-4 border-r-4 rounded-br-2xl', ix: 60, iy: 60 },
          ].map((b, idx) => (
            <motion.div
              key={idx}
              initial={{ x: b.ix, y: b.iy, opacity: 0 }}
              animate={{ x: 0, y: 0, opacity: [0, 1, 0] }}
              transition={{ duration: d(2.4), ease: 'easeOut' }}
              className={`absolute w-16 h-16 sm:w-24 sm:h-24 ${b.pos} border-emerald-300`}
              style={{ boxShadow: '0 0 28px rgba(16,185,129,0.7)' }}
            />
          ))}
        </>
      )

    case 'dupla_escolha':
      return (
        <>
          {/* Full-screen central prism beam splitting outward to twin target horizons */}
          <motion.div
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: [0, 0.85, 0] }}
            transition={{ duration: d(2.5), ease: 'easeOut' }}
            className="absolute inset-y-0 w-[92vw] pointer-events-none"
            style={{
              background:
                'linear-gradient(90deg, rgba(34,211,238,0.28) 0%, transparent 32%, rgba(168,85,247,0.34) 50%, transparent 68%, rgba(232,121,249,0.28) 100%)',
            }}
          />

          {/* Twin synchronized holographic target reticles flanking left & right */}
          {[
            { sideClass: 'left-[8vw] sm:left-[15vw]', stroke: '#22d3ee', ix: '-12vw', rot: -65 },
            { sideClass: 'right-[8vw] sm:right-[15vw]', stroke: '#e879f9', ix: '12vw', rot: 65 },
          ].map((reticle, idx) => (
            <motion.svg
              key={idx}
              viewBox="0 0 220 220"
              initial={{ x: reticle.ix, scale: 0.45, rotate: reticle.rot, opacity: 0 }}
              animate={{ x: 0, scale: 1.15, rotate: 0, opacity: [0, 0.92, 0.25, 0] }}
              transition={{ duration: d(2.45), ease: 'easeOut' }}
              className={`absolute w-40 h-40 sm:w-56 sm:h-56 ${reticle.sideClass}`}
            >
              <circle cx="110" cy="110" r="92" fill="none" stroke={reticle.stroke} strokeWidth="3.2" strokeDasharray="16 10" />
              <circle cx="110" cy="110" r="56" fill="none" stroke="#fde047" strokeWidth="2.5" />
              <line x1="110" y1="6" x2="110" y2="42" stroke={reticle.stroke} strokeWidth="3.5" strokeLinecap="round" />
              <line x1="110" y1="178" x2="110" y2="214" stroke={reticle.stroke} strokeWidth="3.5" strokeLinecap="round" />
              <line x1="6" y1="110" x2="42" y2="110" stroke={reticle.stroke} strokeWidth="3.5" strokeLinecap="round" />
              <line x1="178" y1="110" x2="214" y2="110" stroke={reticle.stroke} strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="110" cy="110" r="10" fill={reticle.stroke} />
            </motion.svg>
          ))}

          {/* Radial neon dual-target sparks */}
          {RADIAL_RAYS.map((r, i) => (
            <motion.div
              key={r.id}
              initial={{ x: 0, y: 0, scale: 0.4, opacity: 0, rotate: 0 }}
              animate={{
                x: `${r.dx}vw`,
                y: `${r.dy}vh`,
                scale: 1.4,
                opacity: [0, 1, 0],
                rotate: r.deg + 110,
              }}
              transition={{ duration: d(2.15), delay: d((i % 4) * 0.06), ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ textShadow: `0 0 18px ${meta.glowRgba}` }}
            >
              {i % 3 === 0 ? '🎯' : i % 3 === 1 ? '✌️' : '✨'}
            </motion.div>
          ))}
        </>
      )

    case 'bomba_relogio':
      return (
        <>
          {/* Rotating crimson-amber tactical hazard sweep */}
          <motion.div
            initial={{ opacity: 0, scale: 0.6, rotate: -30 }}
            animate={{ opacity: [0, 0.85, 0], scale: 1.35, rotate: 60 }}
            transition={{ duration: d(2.65), ease: 'easeOut' }}
            className="absolute w-[140vmax] h-[140vmax]"
            style={{
              background:
                'repeating-conic-gradient(from 0deg, rgba(239,68,68,0.34) 0deg 8deg, rgba(250,204,21,0.16) 8deg 14deg, transparent 14deg 28deg)',
              maskImage: 'radial-gradient(circle, black 12%, transparent 65%)',
              WebkitMaskImage: 'radial-gradient(circle, black 12%, transparent 65%)',
            }}
          />

          {/* Giant precision detonator chrono dial */}
          <motion.svg
            viewBox="0 0 420 420"
            initial={{ scale: 1.85, rotate: -70, opacity: 0 }}
            animate={{ scale: 1.05, rotate: 15, opacity: [0, 0.9, 0] }}
            transition={{ duration: d(2.5), ease: 'easeOut' }}
            className="absolute w-[78vmin] h-[78vmin]"
          >
            <circle cx="210" cy="210" r="186" fill="none" stroke="#ef4444" strokeWidth="4" strokeDasharray="12 10" />
            <circle cx="210" cy="210" r="142" fill="none" stroke="#facc15" strokeWidth="3" strokeDasharray="26 12" />
            <line x1="210" y1="210" x2="210" y2="76" stroke="#fde047" strokeWidth="6" strokeLinecap="round" />
            <line x1="210" y1="210" x2="305" y2="210" stroke="#fb7185" strokeWidth="5" strokeLinecap="round" />
            <circle cx="210" cy="210" r="14" fill="#fde047" />
          </motion.svg>

          {/* Converging fuse streaks from screen edges toward the bomb core */}
          {[
            { ix: '-55vw', top: '26vh', bg: 'from-transparent via-amber-300 to-rose-500' },
            { ix: '55vw', top: '74vh', bg: 'from-rose-500 via-amber-300 to-transparent' },
          ].map((streak, i) => (
            <motion.div
              key={i}
              initial={{ x: streak.ix, opacity: 0 }}
              animate={{ x: 0, opacity: [0, 0.95, 0] }}
              transition={{ duration: d(1.15), delay: d(i * 0.1), ease: 'easeInOut' }}
              className={`absolute h-1.5 w-72 rounded-full bg-gradient-to-r ${streak.bg}`}
              style={{ top: streak.top, boxShadow: '0 0 24px rgba(239,68,68,0.85)' }}
            />
          ))}

          {/* Radial explosive sparks */}
          {RADIAL_RAYS.map((r, i) => (
            <motion.div
              key={r.id}
              initial={{ x: 0, y: 0, scale: 0.4, opacity: 0, rotate: 0 }}
              animate={{
                x: `${r.dx}vw`,
                y: `${r.dy}vh`,
                scale: 1.5,
                opacity: [0, 1, 0],
                rotate: r.deg + 130,
              }}
              transition={{ duration: d(2.15), delay: d((i % 4) * 0.06), ease: 'easeOut' }}
              className="absolute text-2xl sm:text-3xl select-none"
              style={{ textShadow: `0 0 20px ${meta.glowRgba}` }}
            >
              {i % 3 === 0 ? '💣' : i % 3 === 1 ? '🔥' : '⚡'}
            </motion.div>
          ))}
        </>
      )
  }
}

/**
 * Wraps the active game viewport so unleashing any power produces a subtle physical micro-recoil.
 */
export const ArenaKineticStage: React.FC<{
  impactKey: number
  className?: string
  locked?: boolean
  children: React.ReactNode
}> = ({ impactKey, className = '', locked = false, children }) => {
  const reducedMotion = useReducedMotion()
  return (
    <motion.div
      key={`stage-pulse-${impactKey}`}
      inert={locked || undefined}
      aria-busy={locked || undefined}
      initial={false}
      animate={
        impactKey > 0 && !reducedMotion
          ? { scale: [1, 0.988, 1.004, 1], y: [0, 3, -1, 0] }
          : undefined
      }
      transition={{ duration: 0.42, ease: 'easeOut' }}
      className={`${className}${locked ? ' select-none' : ''}`}
    >
      {children}
    </motion.div>
  )
}

interface PowerEffectsOverlayProps {
  burstPower: PlayPowerType | null
  burstKey?: number
  burstDurationMs?: number
  onBurstExitComplete?: () => void
  flashPower: PlayPowerType | null
  bannerMessage: string | null
  freezeActive?: boolean
  shieldActive?: boolean
  turboRemaining?: number
  burnBonusPct?: number
  secondChanceArmed?: boolean
  maxBetActive?: boolean
  doubleChoiceActive?: boolean
  lightningReflexActive?: boolean
  fenixActive?: boolean
  pirateHuntActive?: boolean
  timeBombState?: TimeBombState | null
  timeBombDetonateBurstKey?: number
  powerEffects?: Partial<PlayPowerEffectsConfig>
}

export const PowerEffectsOverlay: React.FC<PowerEffectsOverlayProps> = ({
  burstPower,
  burstKey = 0,
  burstDurationMs = DEFAULT_POWER_ANIMATION_MS,
  onBurstExitComplete,
  flashPower,
  bannerMessage,
  freezeActive = false,
  shieldActive = false,
  turboRemaining = 0,
  burnBonusPct = 0,
  secondChanceArmed = false,
  maxBetActive = false,
  doubleChoiceActive = false,
  lightningReflexActive = false,
  fenixActive = false,
  pirateHuntActive = false,
  timeBombState = null,
  timeBombDetonateBurstKey = 0,
  powerEffects,
}) => {
  const eff = normalizePowerEffects(powerEffects)
  const detonateTarget = timeBombState?.target ?? eff.bombaRelogioTarget
  const detonatePoints = timeBombState?.bonusPoints ?? eff.bombaRelogioPoints
  const timeBombQuestActive = timeBombState?.status === 'active'
  const [showTimeBombDetonate, setShowTimeBombDetonate] = useState(false)
  const burstOverlayRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!burstPower) return
    burstOverlayRef.current?.focus({ preventScroll: true })
  }, [burstPower, burstKey])

  const blockOverlayEvent = useCallback((e: React.SyntheticEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  useEffect(() => {
    if (!timeBombDetonateBurstKey) return
    setShowTimeBombDetonate(true)
    const t = setTimeout(() => setShowTimeBombDetonate(false), 3300)
    return () => clearTimeout(t)
  }, [timeBombDetonateBurstKey])
  const reducedMotion = useReducedMotion()
  const effectiveBurstMs = clampPowerBurstDurationMs(burstDurationMs)
  const durationScale = effectiveBurstMs / DEFAULT_POWER_ANIMATION_MS
  const fuseDurationS = Number(Math.max(0.65, (effectiveBurstMs - 200) / 1000).toFixed(2))
  const shockwaveDurationS = Number(Math.max(0.65, 2.1 * durationScale).toFixed(2))
  const flashDurationS = Number(Math.min(1.65, Math.max(0.8, 1.3 * durationScale)).toFixed(2))
  const burstInfo = burstPower ? PLAY_POWERS[burstPower] : null
  const burstDynamicCopy = burstPower ? getActivePowerDynamicCopy(burstPower, eff) : null
  const baseBurstStyle = burstPower ? POWER_STYLES[burstPower] : null
  const burstStyle = baseBurstStyle
    ? {
        ...baseBurstStyle,
        kicker: burstDynamicCopy?.kicker ?? baseBurstStyle.kicker,
        heroTitle: burstDynamicCopy?.heroTitle ?? baseBurstStyle.heroTitle,
        badgeText: burstDynamicCopy?.badgeText ?? baseBurstStyle.badgeText,
      }
    : null
  const flashStyle = flashPower ? POWER_STYLES[flashPower] : null

  return (
    <>
      {/* 1. PERSISTENT FULL-SCREEN ATMOSPHERIC EFFECTS WHILE POWERS ARE ACTIVE */}
      <div className="fixed inset-0 pointer-events-none z-[55] overflow-hidden">
        {/* Full-screen Frozen Viewport Atmosphere */}
        <AnimatePresence>
          {freezeActive && (
            <motion.div
              key="ambient-freeze"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.4 }}
              className="absolute inset-0"
              style={{
                boxShadow: 'inset 0 0 110px rgba(56, 189, 248, 0.35), inset 0 0 28px rgba(186, 230, 253, 0.3)',
                background:
                  'radial-gradient(circle at 50% 45%, transparent 58%, rgba(14, 165, 233, 0.14) 100%)',
              }}
            >
              {!reducedMotion &&
                [8, 19, 31, 44, 58, 71, 83, 93].map((leftPct, idx) => (
                  <motion.div
                    key={idx}
                    className="absolute text-sky-200/55 select-none"
                    style={{
                      left: `${leftPct}%`,
                      fontSize: `${15 + (idx % 3) * 6}px`,
                      textShadow: '0 0 10px rgba(125,211,252,0.8)',
                    }}
                    initial={{ y: '-6vh', opacity: 0, rotate: 0 }}
                    animate={{
                      y: '106vh',
                      opacity: [0, 0.85, 0.85, 0],
                      rotate: idx % 2 === 0 ? 180 : -180,
                    }}
                    transition={{
                      duration: 4.2 + (idx % 3) * 0.9,
                      delay: idx * 0.45,
                      repeat: Infinity,
                      ease: 'linear',
                    }}
                  >
                    ❄
                  </motion.div>
                ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Full-screen Aegis Shield HUD Edge Armor */}
        <AnimatePresence>
          {shieldActive && (
            <motion.div
              key="ambient-shield"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{ boxShadow: 'inset 0 0 70px rgba(34, 211, 238, 0.22)' }}
            >
              {[
                'top-3 left-3 border-t-2 border-l-2 rounded-tl-2xl',
                'top-3 right-3 border-t-2 border-r-2 rounded-tr-2xl',
                'bottom-3 left-3 border-b-2 border-l-2 rounded-bl-2xl',
                'bottom-3 right-3 border-b-2 border-r-2 rounded-br-2xl',
              ].map((cls, i) => (
                <motion.div
                  key={i}
                  animate={reducedMotion ? undefined : { opacity: [0.45, 0.95, 0.45] }}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                  className={`absolute w-12 h-12 sm:w-16 sm:h-16 ${cls} border-cyan-300/75`}
                />
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Full-screen Turbo Overdrive Flank Streaks */}
        <AnimatePresence>
          {turboRemaining > 0 && (
            <motion.div
              key="ambient-turbo"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{
                boxShadow: 'inset 0 0 80px rgba(250, 204, 21, 0.16)',
              }}
            >
              {!reducedMotion &&
                [0, 1].map(side => (
                  <motion.div
                    key={side}
                    animate={{ y: ['-30vh', '110vh'], opacity: [0, 0.7, 0] }}
                    transition={{ duration: 1.9, delay: side * 0.9, repeat: Infinity, ease: 'linear' }}
                    className={`absolute w-0.5 h-32 rounded-full bg-gradient-to-b from-transparent via-yellow-300 to-transparent ${
                      side === 0 ? 'left-3 sm:left-5' : 'right-3 sm:right-5'
                    }`}
                  />
                ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Full-screen Supernova Solar Corona & Margin Embers */}
        <AnimatePresence>
          {burnBonusPct > 0 && (
            <motion.div
              key="ambient-supernova"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{
                boxShadow: 'inset 0 -85px 120px -40px rgba(249, 115, 22, 0.34)',
                background:
                  'radial-gradient(ellipse at 50% 105%, rgba(249,115,22,0.22) 0%, transparent 55%)',
              }}
            >
              {!reducedMotion &&
                [5, 12, 24, 76, 88, 94].map((leftPct, i) => (
                  <motion.div
                    key={i}
                    className="absolute bottom-0 text-base sm:text-xl select-none"
                    style={{ left: `${leftPct}%` }}
                    initial={{ y: 20, opacity: 0 }}
                    animate={{ y: '-48vh', opacity: [0, 0.85, 0] }}
                    transition={{
                      duration: 2.6 + (i % 3) * 0.5,
                      delay: i * 0.35,
                      repeat: Infinity,
                      ease: 'easeOut',
                    }}
                  >
                    🔥
                  </motion.div>
                ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Full-screen 2nd Chance Temporal Halo */}
        <AnimatePresence>
          {secondChanceArmed && (
            <motion.div
              key="ambient-second-chance"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{ boxShadow: 'inset 0 0 75px rgba(251, 146, 60, 0.2)' }}
            />
          )}
        </AnimatePresence>

        {/* Full-screen Max Bet 2x Gold-Crimson Halo */}
        <AnimatePresence>
          {maxBetActive && (
            <motion.div
              key="ambient-max-bet"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{
                boxShadow:
                  'inset 0 0 95px rgba(245, 158, 11, 0.26), inset 0 0 36px rgba(244, 63, 94, 0.2)',
              }}
            />
          )}
        </AnimatePresence>

        {/* Full-screen Bullet Time Reflex Halo */}
        <AnimatePresence>
          {lightningReflexActive && (
            <motion.div
              key="ambient-lightning-reflex"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{ boxShadow: 'inset 0 0 85px rgba(129, 140, 248, 0.24)' }}
            />
          )}
        </AnimatePresence>

        {/* Full-screen Phoenix Rebirth Halo */}
        <AnimatePresence>
          {fenixActive && (
            <motion.div
              key="ambient-fenix"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{ boxShadow: 'inset 0 -75px 110px -30px rgba(251, 113, 133, 0.26)' }}
            />
          )}
        </AnimatePresence>

        {/* Full-screen Active Pirate Treasure Compass Edge Glow */}
        <AnimatePresence>
          {pirateHuntActive && (
            <motion.div
              key="ambient-pirate-quest"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{
                boxShadow:
                  'inset 0 0 85px rgba(250, 204, 21, 0.22), inset 0 0 28px rgba(52, 211, 153, 0.16)',
              }}
            />
          )}
        </AnimatePresence>

        {/* Full-screen Double Choice Neon Prism Edge Glow */}
        <AnimatePresence>
          {doubleChoiceActive && (
            <motion.div
              key="ambient-double-choice"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{
                boxShadow:
                  'inset 0 0 90px rgba(168, 85, 247, 0.28), inset 0 0 32px rgba(34, 211, 238, 0.18)',
              }}
            />
          )}
        </AnimatePresence>

        {/* Full-screen Active Time Bomb Crimson-Amber Edge Glow */}
        <AnimatePresence>
          {timeBombQuestActive && (
            <motion.div
              key="ambient-time-bomb"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35 }}
              className="absolute inset-0"
              style={{
                boxShadow:
                  'inset 0 0 90px rgba(239, 68, 68, 0.26), inset 0 0 30px rgba(250, 204, 21, 0.18)',
              }}
            />
          )}
        </AnimatePresence>
      </div>

      {/* FULLSCREEN BOMBA RELÓGIO 3/3 DETONATION CELEBRATION */}
      <AnimatePresence>
        {showTimeBombDetonate && (
          <motion.div
            key={`time-bomb-detonate-${timeBombDetonateBurstKey}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
            className="fixed inset-0 z-[98] flex items-center justify-center pointer-events-none overflow-hidden p-4 bg-slate-950/65 backdrop-blur-[3px]"
          >
            {!reducedMotion &&
              RADIAL_RAYS.map(ray => (
                <motion.div
                  key={ray.id}
                  initial={{ scaleX: 0, opacity: 0.9 }}
                  animate={{ scaleX: [0.2, 2.3, 0], opacity: [0.95, 0.85, 0] }}
                  transition={{ duration: 1.75, ease: 'easeOut' }}
                  className="absolute w-[78vmax] h-2 origin-left rounded-full"
                  style={{
                    left: '50%',
                    top: '50%',
                    transform: `rotate(${ray.deg}deg)`,
                    background: 'linear-gradient(90deg, rgba(239,68,68,0.95), rgba(250,204,21,0.75), transparent)',
                  }}
                />
              ))}

            {!reducedMotion &&
              FROST_SNOW_POSITIONS.map((leftPct, i) => (
                <motion.div
                  key={i}
                  initial={{ y: '50vh', x: '0px', opacity: 0, scale: 0.4 }}
                  animate={{
                    y: `${10 + ((i * 17) % 85)}vh`,
                    x: `${(i % 2 === 0 ? 1 : -1) * (70 + (i % 5) * 45)}px`,
                    opacity: [0, 1, 1, 0],
                    scale: [0.5, 1.55, 1.1],
                    rotate: i % 2 === 0 ? 320 : -320,
                  }}
                  transition={{ duration: 2.25, delay: i * 0.04, ease: 'easeOut' }}
                  className="absolute text-3xl sm:text-4xl select-none"
                  style={{ left: `${leftPct}%`, textShadow: '0 0 24px rgba(239,68,68,0.95)' }}
                >
                  {i % 4 === 0 ? '💥' : i % 4 === 1 ? '🔥' : i % 4 === 2 ? '⚡' : '🏆'}
                </motion.div>
              ))}

            <motion.div
              initial={{ scale: reducedMotion ? 0.95 : 0.4, y: 40, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.88, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 18 }}
              className="relative flex flex-col items-center gap-3 px-8 py-7 sm:px-12 sm:py-9 rounded-[2.25rem] border-2 border-rose-300/95 bg-gradient-to-br from-rose-950/95 via-slate-950/95 to-amber-950/95 backdrop-blur-2xl max-w-md w-full text-center shadow-[0_0_120px_28px_rgba(239,68,68,0.72)]"
            >
              <span className="px-4 py-1 rounded-full bg-rose-500/25 border border-rose-300/80 text-amber-200 text-[11px] font-black uppercase tracking-[0.26em]">
                💣 {detonateTarget}/{detonateTarget} ACERTOS CONSECUTIVOS!
              </span>
              <motion.div
                animate={
                  reducedMotion
                    ? undefined
                    : { scale: [1, 1.28, 0.95, 1.14, 1], rotate: [0, -10, 10, -4, 0] }
                }
                transition={{ duration: 1.1, ease: 'easeInOut' }}
                className="text-7xl sm:text-8xl leading-none drop-shadow-[0_10px_28px_rgba(239,68,68,0.85)] select-none"
              >
                💥
              </motion.div>
              <div className="text-2xl sm:text-3xl font-black uppercase tracking-wider text-amber-100 play-display">
                DETONAÇÃO +{detonatePoints} PTS!
              </div>
              <p className="text-xs sm:text-sm font-bold text-rose-100 leading-snug max-w-xs">
                Você cravou {detonateTarget} acertos consecutivos! +{detonatePoints} pontos extras somados ao seu placar!
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. FULL-SCREEN RADIAL COLOR WASH ON TRIGGER (SINGLE SMOOTH PULSE - WCAG SAFE) */}
      <AnimatePresence>
        {flashPower && flashStyle && (
          <motion.div
            key={`flash-${flashPower}-${burstKey}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.65, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: flashDurationS, ease: 'easeOut' }}
            className="fixed inset-0 pointer-events-none z-[88]"
            style={{
              background: `radial-gradient(circle at center, ${flashStyle.glowRgba} 0%, rgba(2,6,23,0.78) 85%)`,
            }}
          />
        )}
      </AnimatePresence>

      {/* 3. FULL-VIEWPORT SIGNATURE CINEMATIC BURST (fixed inset-0 z-[94]) */}
      <AnimatePresence onExitComplete={onBurstExitComplete}>
        {burstPower && burstInfo && burstStyle && (
          <motion.div
            ref={burstOverlayRef}
            key={`burst-${burstPower}-${burstKey}`}
            role="alertdialog"
            aria-modal="true"
            aria-label={`Poder ativado: ${burstInfo.label}`}
            tabIndex={-1}
            onClick={blockOverlayEvent}
            onPointerDown={blockOverlayEvent}
            onMouseDown={blockOverlayEvent}
            onTouchStart={blockOverlayEvent}
            onKeyDown={blockOverlayEvent}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            className="fixed inset-0 z-[94] flex items-center justify-center pointer-events-auto cursor-wait select-none outline-none overflow-hidden p-4"
          >
            {/* Widescreen cinematic top & bottom letterbox bars */}
            {!reducedMotion && (
              <>
                <motion.div
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  exit={{ scaleY: 0 }}
                  transition={{ duration: 0.26, ease: 'easeOut' }}
                  className="fixed top-0 inset-x-0 h-5 sm:h-9 bg-black/80 origin-top border-b border-white/10"
                />
                <motion.div
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  exit={{ scaleY: 0 }}
                  transition={{ duration: 0.26, ease: 'easeOut' }}
                  className="fixed bottom-0 inset-x-0 h-5 sm:h-9 bg-black/80 origin-bottom border-t border-white/10"
                />
              </>
            )}

            {/* Massive shockwave expanding edge-to-edge */}
            {!reducedMotion && (
              <motion.div
                initial={{ scale: 0.2, opacity: 0.9 }}
                animate={{ scale: 4.2, opacity: 0 }}
                transition={{ duration: shockwaveDurationS, ease: 'easeOut' }}
                className="absolute w-72 h-72 rounded-full border-2"
                style={{
                  borderColor: burstStyle.accentHex,
                  boxShadow: `0 0 80px 18px ${burstStyle.glowRgba}`,
                }}
              />
            )}

            {/* Bespoke full-viewport power visual layer */}
            {!reducedMotion && (
              <SignatureFullViewportVfx
                power={burstPower}
                meta={burstStyle}
                durationScale={durationScale}
              />
            )}

            {/* Center Glassmorphic Kinetic Emblem Card */}
            <motion.div
              initial={{ scale: reducedMotion ? 0.95 : 0.45, y: reducedMotion ? 0 : 48, opacity: 0 }}
              animate={{ scale: 1, y: 0, opacity: 1 }}
              exit={{ scale: 0.85, y: reducedMotion ? 0 : -28, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
              className={`relative flex flex-col items-center gap-3 px-8 py-7 sm:px-12 sm:py-8 rounded-[2.25rem] border-2 bg-gradient-to-br ${burstStyle.bgGradient} ${burstStyle.borderClass} backdrop-blur-2xl max-w-md w-full text-center`}
              style={{
                boxShadow: `0 0 90px 18px ${burstStyle.glowRgba}, 0 28px 65px rgba(0, 0, 0, 0.82)`,
              }}
            >
              {/* Expanding pulse outline */}
              {!reducedMotion && (
                <motion.div
                  initial={{ scale: 0.7, opacity: 0.9 }}
                  animate={{ scale: 1.65, opacity: 0 }}
                  transition={{ duration: 0.95, ease: 'easeOut' }}
                  className={`absolute inset-0 rounded-[2.25rem] border-2 ${burstStyle.borderClass}`}
                />
              )}

              <span
                className="px-3.5 py-1 rounded-full text-[10px] sm:text-[11px] font-black uppercase tracking-[0.28em] border bg-black/40"
                style={{ borderColor: burstStyle.accentHex, color: burstStyle.accentHex }}
              >
                ⚡ {burstStyle.kicker}
              </span>

              <div className="relative flex items-center justify-center my-1">
                {!reducedMotion && (
                  <div
                    className="play-spin-slow absolute w-28 h-28 rounded-full opacity-55"
                    style={{
                      background: `conic-gradient(from 0deg, transparent, ${burstStyle.accentHex}, transparent, ${burstStyle.secondaryHex}, transparent)`,
                    }}
                  />
                )}
                <motion.span
                  className="relative z-10 text-7xl sm:text-8xl leading-none drop-shadow-2xl select-none"
                  animate={
                    reducedMotion
                      ? undefined
                      : { y: [0, -14, 0, -5, 0], scale: [1, 1.16, 1, 1.05, 1], rotate: [0, -8, 6, 0] }
                  }
                  transition={{ duration: 1.05, ease: 'easeInOut' }}
                >
                  {burstInfo.emoji}
                </motion.span>
              </div>

              <div className={`text-2xl sm:text-3xl font-black uppercase tracking-wider play-display ${burstStyle.textClass}`}>
                {burstStyle.heroTitle}
              </div>

              <p className="text-xs sm:text-sm font-bold text-slate-100 leading-snug max-w-xs">
                {burstStyle.badgeText}
              </p>

              {/* Progress fuse bar across cinematic duration */}
              {!reducedMotion && (
                <div className="w-40 h-1 rounded-full bg-white/15 overflow-hidden mt-1">
                  <motion.div
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: fuseDurationS, ease: 'linear' }}
                    className="h-full w-full origin-left rounded-full"
                    style={{ background: burstStyle.accentHex }}
                  />
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. HIGH-CONTRAST TOP-CENTER EVENT BANNER */}
      <AnimatePresence>
        {bannerMessage && (
          <motion.div
            key={`banner-${bannerMessage}`}
            initial={{ opacity: 0, y: -24, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -18, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            style={{ top: 'max(1.25rem, calc(env(safe-area-inset-top, 0px) + 0.75rem))' }}
            className="fixed left-1/2 -translate-x-1/2 z-[96] pointer-events-none px-4 w-full max-w-md flex justify-center"
          >
            <div className="px-5 py-2.5 rounded-full bg-slate-950/95 border border-amber-400/70 shadow-[0_0_36px_rgba(251,191,36,0.5)] text-xs sm:text-sm font-black text-white text-center backdrop-blur-xl">
              {bannerMessage}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

interface QuestionAuraLayerProps {
  freezeActive?: boolean
  shieldActive?: boolean
  burnBonusPct?: number
  turboRemaining?: number
  secondChanceAvailable?: boolean
  maxBetActive?: boolean
  doubleChoiceActive?: boolean
  doubleChoicePickedCount?: number
  lightningReflexActive?: boolean
  fenixActive?: boolean
  fenixRestoreStreak?: number
  pirateHuntActive?: boolean
  timeBombState?: TimeBombState | null
  powerEffects?: Partial<PlayPowerEffectsConfig>
}

export const QuestionAuraLayer: React.FC<QuestionAuraLayerProps> = ({
  freezeActive = false,
  shieldActive = false,
  burnBonusPct = 0,
  turboRemaining = 0,
  secondChanceAvailable = false,
  maxBetActive = false,
  doubleChoiceActive = false,
  lightningReflexActive = false,
  fenixActive = false,
  pirateHuntActive = false,
  timeBombState = null,
}) => {
  const reducedMotion = useReducedMotion()
  return (
    <>
      {shieldActive && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.4, 0.85, 0.4] }}
          transition={{ duration: 1.8, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-cyan-400/75"
          style={{ boxShadow: 'inset 0 0 38px rgba(34, 211, 238, 0.22), 0 0 34px rgba(34, 211, 238, 0.2)' }}
        />
      )}

      {turboRemaining > 0 && !reducedMotion && (
        <div className="absolute top-0 inset-x-0 h-1 overflow-hidden pointer-events-none z-20">
          <motion.div
            animate={{ x: ['-100%', '200%'] }}
            transition={{ duration: 1.15, repeat: Infinity, ease: 'linear' }}
            className="h-full w-1/2 bg-gradient-to-r from-transparent via-amber-300 to-transparent"
          />
        </div>
      )}

      <AnimatePresence>
        {freezeActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 pointer-events-none z-10 overflow-hidden rounded-[inherit]"
            style={{
              background: 'linear-gradient(180deg, rgba(14, 165, 233, 0.16) 0%, rgba(30, 64, 175, 0.09) 100%)',
              boxShadow: 'inset 0 0 46px rgba(56, 189, 248, 0.28)',
            }}
          >
            {!reducedMotion &&
              [0, 1, 2, 3, 4, 5].map(i => (
                <motion.div
                  key={i}
                  className="absolute text-sky-200 select-none"
                  style={{
                    fontSize: `${18 + (i % 3) * 6}px`,
                    left: `${10 + i * 15}%`,
                    textShadow: '0 0 12px rgba(125, 211, 252, 0.9)',
                  }}
                  initial={{ y: '-24px', opacity: 0, rotate: 0 }}
                  animate={{
                    y: '115%',
                    opacity: [0, 0.95, 0.95, 0.65, 0],
                    rotate: 360 * (i % 2 === 0 ? 1 : -1),
                  }}
                  transition={{
                    duration: 1.8 + i * 0.25,
                    delay: i * 0.2,
                    repeat: Infinity,
                    ease: 'linear',
                  }}
                >
                  ❄
                </motion.div>
              ))}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {burnBonusPct > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 pointer-events-none z-10 overflow-hidden rounded-[inherit]"
            style={{
              background: 'linear-gradient(0deg, rgba(249, 115, 22, 0.16) 0%, rgba(251, 191, 36, 0.06) 100%)',
              boxShadow: 'inset 0 0 46px rgba(249, 115, 22, 0.25)',
            }}
          >
            {!reducedMotion &&
              [0, 1, 2, 3, 4, 5].map(i => (
                <motion.div
                  key={i}
                  className="absolute select-none"
                  style={{
                    fontSize: `${15 + (i % 3) * 4}px`,
                    left: `${7 + i * 16}%`,
                    bottom: 0,
                    textShadow: '0 0 12px rgba(251, 191, 36, 0.9)',
                  }}
                  initial={{ y: 20, opacity: 0 }}
                  animate={{ y: -230, opacity: [0, 1, 0.85, 0] }}
                  transition={{
                    duration: 1.35 + i * 0.18,
                    delay: i * 0.16,
                    repeat: Infinity,
                    ease: 'easeOut',
                  }}
                >
                  🔥
                </motion.div>
              ))}
          </motion.div>
        )}
      </AnimatePresence>

      {secondChanceAvailable && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.3, 0.7, 0.3] }}
          transition={{ duration: 1.4, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-orange-400/65"
        />
      )}

      {maxBetActive && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.45, 0.9, 0.45] }}
          transition={{ duration: 1.3, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-amber-300/80"
          style={{
            boxShadow: 'inset 0 0 42px rgba(245, 158, 11, 0.22), 0 0 32px rgba(244, 63, 94, 0.22)',
          }}
        />
      )}

      {lightningReflexActive && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.38, 0.8, 0.38] }}
          transition={{ duration: 1.6, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-indigo-400/75"
          style={{ boxShadow: 'inset 0 0 36px rgba(129, 140, 248, 0.22)' }}
        />
      )}

      {fenixActive && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.35, 0.8, 0.35] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-rose-400/75"
          style={{ boxShadow: 'inset 0 0 38px rgba(251, 113, 133, 0.22)' }}
        />
      )}

      {pirateHuntActive && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.42, 0.88, 0.42] }}
          transition={{ duration: 1.7, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-amber-300/75"
          style={{ boxShadow: 'inset 0 0 38px rgba(250, 204, 21, 0.2)' }}
        />
      )}

      {doubleChoiceActive && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.45, 0.9, 0.45] }}
          transition={{ duration: 1.4, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-purple-400/80"
          style={{
            boxShadow: 'inset 0 0 42px rgba(168, 85, 247, 0.24), 0 0 32px rgba(34, 211, 238, 0.2)',
          }}
        />
      )}

      {timeBombState?.status === 'active' && (
        <motion.div
          animate={reducedMotion ? undefined : { opacity: [0.42, 0.9, 0.42] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className="absolute inset-0 rounded-[inherit] pointer-events-none z-10 border-2 border-rose-400/80"
          style={{ boxShadow: 'inset 0 0 42px rgba(239, 68, 68, 0.22)' }}
        />
      )}
    </>
  )
}

export const ActiveBuffChips: React.FC<QuestionAuraLayerProps> = ({
  freezeActive = false,
  shieldActive = false,
  burnBonusPct = 0,
  turboRemaining = 0,
  secondChanceAvailable = false,
  maxBetActive = false,
  doubleChoiceActive = false,
  doubleChoicePickedCount = 0,
  lightningReflexActive = false,
  fenixActive = false,
  fenixRestoreStreak = 0,
  timeBombState = null,
  powerEffects,
}) => {
  const eff = normalizePowerEffects(powerEffects)
  const bombTarget = timeBombState?.target ?? eff.bombaRelogioTarget
  const bombPoints = timeBombState?.bonusPoints ?? eff.bombaRelogioPoints
  const showTimeBombChip =
    timeBombState?.status === 'active' || timeBombState?.status === 'detonated'
  if (
    !freezeActive &&
    !shieldActive &&
    burnBonusPct <= 0 &&
    turboRemaining <= 0 &&
    !secondChanceAvailable &&
    !maxBetActive &&
    !doubleChoiceActive &&
    !lightningReflexActive &&
    !fenixActive &&
    !showTimeBombChip
  ) {
    return null
  }

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {freezeActive && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 border border-sky-400/55 text-sky-200 text-xs font-black shadow-[0_0_16px_rgba(56,189,248,0.3)]"
        >
          <Snowflake size={13} className="play-spin-slow" />
          Tempo Congelado (+{eff.freezeSeconds}s)
        </motion.span>
      )}
      {shieldActive && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/55 text-cyan-200 text-xs font-black shadow-[0_0_16px_rgba(34,211,238,0.28)]"
        >
          <Shield size={13} /> Escudo Ativo
        </motion.span>
      )}
      {secondChanceAvailable && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-500/20 border border-orange-400/55 text-orange-200 text-xs font-black shadow-[0_0_16px_rgba(251,146,60,0.28)]"
        >
          <Hourglass size={13} /> 2ª Chance Armada
        </motion.span>
      )}
      {burnBonusPct > 0 && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/60 text-amber-200 text-xs font-black shadow-[0_0_16px_rgba(251,191,36,0.32)]"
        >
          <Flame size={13} /> Supernova +{burnBonusPct}% pts
        </motion.span>
      )}
      {turboRemaining > 0 && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-yellow-500/20 border border-yellow-400/60 text-yellow-200 text-xs font-black shadow-[0_0_16px_rgba(250,204,21,0.28)]"
        >
          <Zap size={13} /> Turbo 2x ({turboRemaining}/{eff.turboHits})
        </motion.span>
      )}
      {maxBetActive && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/25 border border-amber-300/70 text-amber-100 text-xs font-black shadow-[0_0_18px_rgba(245,158,11,0.36)]"
        >
          <Target size={13} /> Aposta Máxima {formatBonusMultiplierLabel(eff.apostaMaximaBonusPct)} (Dobro ou Nada)
        </motion.span>
      )}
      {lightningReflexActive && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/25 border border-indigo-300/65 text-indigo-100 text-xs font-black shadow-[0_0_16px_rgba(129,140,248,0.32)]"
        >
          <Timer size={13} /> Reflexo +{eff.reflexoPoints} Travado
        </motion.span>
      )}
      {fenixActive && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/25 border border-rose-300/65 text-rose-100 text-xs font-black shadow-[0_0_16px_rgba(251,113,133,0.32)]"
        >
          <span>🐦‍🔥</span> Fênix{fenixRestoreStreak >= 2 ? ` (Restaura ${fenixRestoreStreak}×)` : ' Ativa'}
        </motion.span>
      )}
      {doubleChoiceActive && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/25 border border-purple-300/75 text-purple-100 text-xs font-black shadow-[0_0_18px_rgba(168,85,247,0.42)]"
        >
          <span>🎯</span>
          <span>Dupla Escolha ({Math.min(2, doubleChoicePickedCount)}/2 • {eff.duplaEscolhaPct}% pts)</span>
        </motion.span>
      )}
      {showTimeBombChip && timeBombState && (
        <motion.span
          initial={{ scale: 0.85, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-black ${
            timeBombState.status === 'detonated'
              ? 'bg-amber-500/25 border-amber-300/75 text-amber-100 shadow-[0_0_18px_rgba(250,204,21,0.42)]'
              : 'bg-rose-500/25 border-rose-300/75 text-rose-100 shadow-[0_0_18px_rgba(239,68,68,0.42)]'
          }`}
        >
          <span>{timeBombState.status === 'detonated' ? '💥' : '💣'}</span>
          <span>
            {timeBombState.status === 'detonated'
              ? `Bomba Detonada! (+${bombPoints} pts)`
              : `Bomba Relógio ${timeBombState.hits}/${bombTarget} seguidos (+${bombPoints} pts)`}
          </span>
        </motion.span>
      )}
    </div>
  )
}

export type HourglassMode = 'normal' | 'warn' | 'urgent' | 'critical' | 'expired' | 'frozen' | 'revealed'

export interface AnimatedHourglassProps {
  mode?: HourglassMode
  timeLeft?: number
  maxTime?: number
  className?: string
}

const HOURGLASS_PALETTES: Record<
  HourglassMode,
  { frame: string; sandTop: string; sandBottom: string; stream: string; glow: string }
> = {
  normal: {
    frame: '#6ee7b7',
    sandTop: '#34d399',
    sandBottom: '#22d3ee',
    stream: '#a7f3d0',
    glow: 'rgba(52, 211, 153, 0.5)',
  },
  warn: {
    frame: '#fcd34d',
    sandTop: '#fbbf24',
    sandBottom: '#fb923c',
    stream: '#fde68a',
    glow: 'rgba(251, 191, 36, 0.55)',
  },
  urgent: {
    frame: '#fda4af',
    sandTop: '#fb7185',
    sandBottom: '#fbbf24',
    stream: '#fecdd3',
    glow: 'rgba(244, 63, 94, 0.78)',
  },
  critical: {
    frame: '#fecdd3',
    sandTop: '#f43f5e',
    sandBottom: '#facc15',
    stream: '#ffffff',
    glow: 'rgba(244, 63, 94, 0.95)',
  },
  expired: {
    frame: '#fda4af',
    sandTop: '#fb7185',
    sandBottom: '#f43f5e',
    stream: '#fecdd3',
    glow: 'rgba(244, 63, 94, 0.85)',
  },
  frozen: {
    frame: '#bae6fd',
    sandTop: '#38bdf8',
    sandBottom: '#67e8f9',
    stream: '#e0f2fe',
    glow: 'rgba(56, 189, 248, 0.75)',
  },
  revealed: {
    frame: '#6ee7b7',
    sandTop: '#34d399',
    sandBottom: '#10b981',
    stream: '#a7f3d0',
    glow: 'rgba(16, 185, 129, 0.5)',
  },
}

/**
 * Custom animated futuristic SVG hourglass whose sand drains dynamically
 * and reacts with spring-bounce ticks in the final 10 seconds or on timeout.
 */
export const AnimatedHourglass: React.FC<AnimatedHourglassProps> = ({
  mode = 'normal',
  timeLeft = 30,
  maxTime = 30,
  className = 'w-7 h-7',
}) => {
  const reducedMotion = useReducedMotion()
  const rawUid = useId()
  const clipId = `hg-glass-${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const pal = HOURGLASS_PALETTES[mode]

  const safeMax = Math.max(1, maxTime)
  const sandFraction =
    mode === 'expired' || mode === 'revealed'
      ? 0
      : Math.min(1, Math.max(0.04, timeLeft / safeMax))

  const topSandHeight = sandFraction * 20
  const topSandY = 31.5 - topSandHeight
  const bottomSandHeight = (1 - sandFraction) * 19.5 + (mode === 'expired' ? 1.5 : 0)
  const bottomSandY = 54 - bottomSandHeight
  const isPouring = !['expired', 'revealed', 'frozen'].includes(mode) && sandFraction > 0
  const isUrgentMode = mode === 'urgent' || mode === 'critical'

  return (
    <motion.div
      key={
        isUrgentMode
          ? `hg-tick-${timeLeft}`
          : mode === 'expired'
            ? 'hg-expired'
            : `hg-steady-${mode}`
      }
      initial={
        reducedMotion
          ? false
          : mode === 'expired'
            ? { scale: 0.72, rotate: -18 }
            : isUrgentMode
              ? {
                  scale: mode === 'critical' ? 1.28 : 1.18,
                  rotate: timeLeft % 2 === 0 ? -13 : 13,
                }
              : false
      }
      animate={
        reducedMotion
          ? { scale: 1, rotate: 0 }
          : mode === 'expired'
            ? { scale: [1.18, 0.94, 1.05, 1], rotate: [-14, 10, -5, 0] }
            : isUrgentMode
              ? { scale: 1, rotate: 0 }
              : mode === 'frozen'
                ? { scale: [1, 1.04, 1], rotate: 0 }
                : { scale: 1, rotate: 0 }
      }
      transition={
        mode === 'expired'
          ? { duration: 0.65, ease: 'easeOut' }
          : isUrgentMode
            ? { type: 'spring', stiffness: 380, damping: 14 }
            : { duration: 0.35 }
      }
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      style={{
        filter: `drop-shadow(0 0 ${isUrgentMode || mode === 'expired' ? '12px' : '6px'} ${pal.glow})`,
      }}
    >
      <svg viewBox="0 0 64 64" aria-hidden="true" className="w-full h-full overflow-visible">
        <defs>
          <clipPath id={clipId}>
            <path d="M17,10 H47 C47,20.5 35.5,27 33.8,31.2 C33.5,31.9 33.5,32.1 33.8,32.8 C35.5,37 47,43.5 47,54 H17 C17,43.5 28.5,37 30.2,32.8 C30.5,32.1 30.5,31.9 30.2,31.2 C28.5,27 17,20.5 17,10 Z" />
          </clipPath>
        </defs>

        {/* Glass interior fill */}
        <path
          d="M17,10 H47 C47,20.5 35.5,27 33.8,31.2 C33.5,31.9 33.5,32.1 33.8,32.8 C35.5,37 47,43.5 47,54 H17 C17,43.5 28.5,37 30.2,32.8 C30.5,32.1 30.5,31.9 30.2,31.2 C28.5,27 17,20.5 17,10 Z"
          fill="rgba(15, 23, 42, 0.72)"
        />

        {/* Sand & falling stream clipped cleanly inside the hourglass glass */}
        <g clipPath={`url(#${clipId})`}>
          {topSandHeight > 0.4 && (
            <path
              d={`M15,${topSandY + 1.5} Q32,${topSandY - 2} 49,${topSandY + 1.5} L49,33 L15,33 Z`}
              fill={pal.sandTop}
              opacity={0.95}
            />
          )}

          {bottomSandHeight > 0.4 && (
            <path
              d={`M15,55 L15,${bottomSandY + 3.5} Q32,${Math.max(33, bottomSandY - 4)} 49,${bottomSandY + 3.5} L49,55 Z`}
              fill={pal.sandBottom}
              opacity={0.98}
            />
          )}

          {isPouring && (
            <line
              x1="32"
              y1="31"
              x2="32"
              y2="54"
              stroke={pal.stream}
              strokeWidth={isUrgentMode ? '2.4' : '1.8'}
              strokeLinecap="round"
              strokeDasharray="3 3"
              className={reducedMotion ? undefined : 'play-sand-stream'}
            />
          )}
        </g>

        {/* Glass silhouette stroke + specular sheen */}
        <path
          d="M17,10 H47 C47,20.5 35.5,27 33.8,31.2 C33.5,31.9 33.5,32.1 33.8,32.8 C35.5,37 47,43.5 47,54 H17 C17,43.5 28.5,37 30.2,32.8 C30.5,32.1 30.5,31.9 30.2,31.2 C28.5,27 17,20.5 17,10 Z"
          fill="none"
          stroke={pal.frame}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path
          d="M21.5,13.5 C21.5,19 24.5,23.5 28.5,27.5"
          fill="none"
          stroke="rgba(255,255,255,0.48)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Metallic End Caps */}
        <rect x="13" y="5" width="38" height="5.5" rx="2.75" fill={pal.frame} />
        <rect x="13" y="53.5" width="38" height="5.5" rx="2.75" fill={pal.frame} />
        <rect x="17" y="6.3" width="30" height="1.4" rx="0.7" fill="rgba(255,255,255,0.55)" />
        <rect x="17" y="54.8" width="30" height="1.4" rx="0.7" fill="rgba(255,255,255,0.4)" />
      </svg>
    </motion.div>
  )
}

const SPEED_TIER_BADGE_MAP: Record<SpeedBonusTierId, { label: string; cls: string }> = {
  relampago: { label: '⚡ +45 Bônus Relâmpago', cls: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200' },
  veloz: { label: '⚡ +30 Bônus Veloz', cls: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200' },
  agil: { label: '⚡ +15 Bônus Ágil', cls: 'bg-amber-500/20 border-amber-400/45 text-amber-200' },
  precisao: { label: '🎯 Foco na Precisão', cls: 'bg-violet-500/20 border-violet-400/40 text-violet-200' },
}

interface HeroTimerBarProps {
  timeLeft: number
  maxTime: number
  bonusMaxTime?: number
  freezeActive?: boolean
  freezeSeconds?: number
  reflexoPoints?: number
  powerAnimationPaused?: boolean
  lightningReflexActive?: boolean
  isRevealed?: boolean
}

export const HeroTimerBar: React.FC<HeroTimerBarProps> = ({
  timeLeft,
  maxTime,
  bonusMaxTime,
  freezeActive = false,
  freezeSeconds = 10,
  reflexoPoints = 45,
  powerAnimationPaused = false,
  lightningReflexActive = false,
  isRevealed = false,
}) => {
  const reducedMotion = useReducedMotion()
  const safeMax = Math.max(1, maxTime)
  const bonusSafeMax = Math.max(1, bonusMaxTime ?? safeMax)
  const ratio = isRevealed ? 0 : Math.min(1, Math.max(0, timeLeft / safeMax))
  const pct = Math.round(ratio * 100)
  const isAnimPaused = !isRevealed && !freezeActive && powerAnimationPaused
  const isClockPaused = freezeActive || isAnimPaused
  const isExpired = !isRevealed && !isClockPaused && timeLeft <= 0
  const isUrgent = !isRevealed && !isClockPaused && !isExpired && timeLeft <= 10
  const isCritical = isUrgent && timeLeft <= 5
  const isWarn = !isRevealed && !isClockPaused && timeLeft <= 15 && timeLeft > 10
  const elapsedForBonus = Math.max(0, bonusSafeMax - timeLeft)
  const speedTier = getSpeedBonusTier(elapsedForBonus, bonusSafeMax)
  const speedBadge = SPEED_TIER_BADGE_MAP[speedTier.tier]

  const hourglassMode: HourglassMode = isRevealed
    ? 'revealed'
    : isClockPaused
      ? 'frozen'
      : isExpired
        ? 'expired'
        : isCritical
          ? 'critical'
          : isUrgent
            ? 'urgent'
            : isWarn
              ? 'warn'
              : 'normal'

  const momentumBadge = isRevealed
    ? { label: 'Resultado Revelado', cls: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200' }
    : freezeActive
      ? { label: '❄️ Tempo Congelado', cls: 'bg-sky-500/25 border-sky-300/60 text-sky-100' }
      : isAnimPaused
        ? { label: '⏸️ Relógio Pausado', cls: 'bg-violet-500/25 border-violet-300/60 text-violet-100' }
        : isExpired
          ? { label: '⏱️ Tempo Esgotado', cls: 'bg-rose-500/30 border-rose-400/70 text-rose-100' }
          : lightningReflexActive
            ? {
                label: `🌩️ +${reflexoPoints} Bônus Travado`,
                cls: 'bg-indigo-500/30 border-indigo-300/70 text-indigo-100 shadow-[0_0_16px_rgba(129,140,248,0.45)]',
              }
            : isCritical
              ? { label: '🚨 ÚLTIMOS SEGUNDOS!', cls: 'bg-rose-500/35 border-rose-300/75 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.45)]' }
              : isUrgent
                ? { label: '🔥 Reta Final! Acelere!', cls: 'bg-amber-500/25 border-rose-400/65 text-amber-100 shadow-[0_0_14px_rgba(249,115,22,0.35)]' }
                : speedBadge

  const showSecondarySpeedBadge =
    !isRevealed && !isClockPaused && !isExpired && !lightningReflexActive && isUrgent && speedTier.bonus > 0

  return (
    <motion.div
      animate={
        isUrgent && !reducedMotion
          ? { scale: isCritical ? [1, 1.012, 1] : 1 }
          : { scale: 1 }
      }
      transition={{ duration: 0.9, repeat: isCritical ? Infinity : 0, ease: 'easeInOut' }}
      className={`play-card rounded-2xl px-4 relative overflow-hidden transition-all duration-300 border ${
        isUrgent ? 'py-4 sm:py-4.5' : 'py-3.5'
      } ${
        isRevealed
          ? 'border-emerald-400/45 shadow-[0_0_24px_rgba(16,185,129,0.2)]'
          : freezeActive
            ? 'border-sky-400/70 shadow-[0_0_32px_rgba(56,189,248,0.36)]'
            : isAnimPaused
              ? 'border-violet-400/70 shadow-[0_0_32px_rgba(167,139,250,0.36)]'
              : isExpired
                ? 'border-rose-500/80 shadow-[0_0_34px_rgba(244,63,94,0.4)]'
                : isCritical
                  ? 'border-rose-400/90 shadow-[0_0_46px_rgba(244,63,94,0.52)]'
                  : isUrgent
                    ? 'border-rose-500/80 shadow-[0_0_36px_rgba(249,115,22,0.42)]'
                    : isWarn
                      ? 'border-amber-400/55 shadow-[0_0_22px_rgba(245,158,11,0.2)]'
                      : 'border-white/15'
      }`}
    >
      {isExpired && (
        <span className="sr-only" role="status">
          Tempo esgotado! Não é mais possível responder esta questão.
        </span>
      )}
      {isUrgent && !reducedMotion && (
        <div
          aria-hidden="true"
          className={`play-danger-breath pointer-events-none absolute inset-0 ${
            isCritical
              ? 'bg-gradient-to-r from-rose-600/28 via-amber-500/12 to-pink-600/28'
              : 'bg-gradient-to-r from-orange-600/20 via-transparent to-rose-600/20'
          }`}
        />
      )}

      <div className="relative z-10 flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-3 min-w-0">
          {/* Hourglass Stage — Dramatically enlarges & animates from 10s down */}
          <motion.div
            layout={!reducedMotion}
            transition={{ type: 'spring', stiffness: 320, damping: 20 }}
            className={`relative rounded-2xl flex items-center justify-center shrink-0 border transition-all duration-300 ${
              isUrgent
                ? 'w-14 h-14 sm:w-[4.25rem] sm:h-[4.25rem] bg-gradient-to-br from-rose-500/35 via-amber-500/25 to-pink-500/30 border-rose-300/75 shadow-[0_0_30px_rgba(244,63,94,0.55)]'
                : isExpired
                  ? 'w-11 h-11 sm:w-12 sm:h-12 bg-rose-500/25 border-rose-400/60 shadow-[0_0_20px_rgba(244,63,94,0.35)]'
                  : freezeActive
                    ? 'w-10 h-10 bg-sky-500/25 border-sky-300/50'
                    : isAnimPaused
                      ? 'w-10 h-10 bg-violet-500/25 border-violet-300/55'
                      : isRevealed
                        ? 'w-10 h-10 bg-emerald-500/20 border-emerald-400/45'
                        : isWarn
                          ? 'w-10 h-10 bg-amber-500/20 border-amber-400/45'
                          : 'w-10 h-10 bg-emerald-500/20 border-emerald-400/45'
            }`}
          >
            {isUrgent && !reducedMotion && (
              <div
                aria-hidden="true"
                className="play-spin-slow absolute -inset-1.5 rounded-[1.25rem] border-2 border-dashed border-amber-300/75 pointer-events-none"
              />
            )}

            {freezeActive ? (
              <motion.div
                animate={reducedMotion ? undefined : { rotate: [0, 180, 360] }}
                transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
                className="text-sky-200"
              >
                <Snowflake size={20} />
              </motion.div>
            ) : (
              <AnimatedHourglass
                mode={hourglassMode}
                timeLeft={isRevealed ? 0 : timeLeft}
                maxTime={safeMax}
                className={
                  isUrgent
                    ? 'w-10 h-10 sm:w-12 sm:h-12'
                    : isExpired
                      ? 'w-7 h-7 sm:w-8 sm:h-8'
                      : 'w-6 h-6'
                }
              />
            )}
          </motion.div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-300 leading-none">
                {isRevealed
                  ? 'Cronômetro Encerrado'
                  : freezeActive
                    ? 'Cronômetro Congelado'
                    : isAnimPaused
                      ? 'Animação em Curso'
                      : isExpired
                        ? 'Tempo Esgotado'
                        : isUrgent
                          ? 'Contagem Regressiva'
                          : 'Tempo Restante'}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black whitespace-nowrap ${momentumBadge.cls}`}>
                {momentumBadge.label}
              </span>
              {showSecondarySpeedBadge && (
                <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-black whitespace-nowrap ${speedBadge.cls}`}>
                  {speedBadge.label}
                </span>
              )}
            </div>
            <span className="text-xs font-bold text-slate-200 block mt-0.5 truncate">
              {isRevealed
                ? 'Confira o gráfico de acertos e a explicação abaixo'
                : freezeActive
                  ? `Pausa criogênica ativa (+${freezeSeconds}s extras)`
                  : isAnimPaused
                    ? 'Poder em animação — relógio pausado'
                    : isExpired
                      ? 'O tempo acabou — não é mais possível responder'
                      : isCritical
                        ? 'Corra! Últimos instantes antes de travar!'
                        : isUrgent
                          ? 'Reta final! Responda antes que a areia acabe!'
                          : 'Responda rápido para multiplicar sua pontuação'}
            </span>
          </div>
        </div>

        {/* Seconds Counter — Enlarges & animates cinematically from 10s down */}
        <div className="relative shrink-0 flex items-center justify-center">
          {isUrgent && !reducedMotion && (
            <motion.span
              key={`sec-ring-${timeLeft}`}
              aria-hidden="true"
              initial={{ scale: 0.7, opacity: 0.85 }}
              animate={{ scale: 1.65, opacity: 0 }}
              transition={{ duration: 0.75, ease: 'easeOut' }}
              className="absolute inset-0 rounded-2xl border-2 border-rose-400 pointer-events-none"
            />
          )}

          <motion.div
            key={isUrgent ? `urgent-${timeLeft}` : isExpired ? 'expired' : 'steady'}
            initial={
              isUrgent && !reducedMotion
                ? {
                    scale: isCritical ? 1.52 : 1.36,
                    rotate: timeLeft % 2 === 0 ? -7 : 7,
                    y: -3,
                  }
                : false
            }
            animate={{ scale: 1, rotate: 0, y: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 16 }}
            className={`tabular-nums play-display font-black leading-none transition-all ${
              isUrgent
                ? 'px-3.5 py-2 sm:px-5 sm:py-2.5 rounded-2xl border-2 border-rose-300/80 bg-gradient-to-br from-rose-600/40 via-amber-500/25 to-pink-600/35 shadow-[0_0_32px_rgba(244,63,94,0.58)] text-4xl sm:text-6xl'
                : 'text-2xl sm:text-3xl'
            } ${
              isRevealed
                ? 'text-emerald-300'
                : freezeActive
                  ? 'text-sky-300'
                  : isAnimPaused
                    ? 'text-violet-200'
                    : isExpired
                      ? 'text-rose-400'
                      : isUrgent
                        ? 'text-white'
                        : isWarn
                          ? 'text-amber-300'
                          : 'text-emerald-300'
            }`}
            style={
              isUrgent
                ? {
                    textShadow:
                      '0 0 24px rgba(244,63,94,0.9), 0 0 10px rgba(251,191,36,0.75), 0 3px 10px rgba(0,0,0,0.65)',
                  }
                : undefined
            }
          >
            <span
              className={
                isUrgent
                  ? 'bg-gradient-to-b from-white via-amber-200 to-rose-300 bg-clip-text text-transparent'
                  : undefined
              }
            >
              {String(isRevealed ? 0 : timeLeft).padStart(2, '0')}
            </span>
            <span className={`${isUrgent ? 'text-base sm:text-xl text-rose-200' : 'text-sm opacity-75'} ml-0.5`}>
              s
            </span>
          </motion.div>
        </div>
      </div>

      {/* GPU-composited scaleX track with moving energy sheen */}
      <div className={`relative z-10 ${isUrgent ? 'h-3' : 'h-2.5'} w-full rounded-full bg-slate-950/90 overflow-hidden border border-white/10 transition-all`}>
        <motion.div
          animate={{ scaleX: ratio }}
          initial={false}
          transition={{ duration: 0.35, ease: 'linear' }}
          className={`relative h-full w-full origin-left rounded-full overflow-hidden ${
            freezeActive
              ? 'bg-gradient-to-r from-sky-400 via-cyan-300 to-blue-400 shadow-[0_0_16px_rgba(56,189,248,0.8)]'
              : isAnimPaused
                ? 'bg-gradient-to-r from-violet-400 via-cyan-300 to-fuchsia-400 shadow-[0_0_16px_rgba(167,139,250,0.8)]'
                : isExpired || isUrgent
                  ? 'bg-gradient-to-r from-rose-600 via-amber-400 to-pink-500 shadow-[0_0_18px_rgba(244,63,94,0.9)]'
                  : isWarn
                    ? 'bg-gradient-to-r from-amber-500 via-yellow-400 to-orange-400 shadow-[0_0_14px_rgba(251,191,36,0.65)]'
                    : 'bg-gradient-to-r from-emerald-500 via-cyan-400 to-violet-500 shadow-[0_0_14px_rgba(34,211,238,0.55)]'
          }`}
        >
          {!reducedMotion && pct > 0 && (
            <div className="play-timer-beam absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/55 to-transparent" />
          )}
        </motion.div>
      </div>
    </motion.div>
  )
}

export const HintCallout: React.FC<{ hintText: string }> = ({ hintText }) => (
  <motion.div
    initial={{ opacity: 0, y: -8, scale: 0.98 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/20 via-yellow-500/12 to-amber-500/10 border border-amber-400/50 shadow-[0_0_28px_rgba(251,191,36,0.22)] flex items-start gap-3"
  >
    <div className="w-8 h-8 rounded-xl bg-amber-400/25 text-amber-200 flex items-center justify-center shrink-0 mt-0.5">
      <Sparkles size={16} />
    </div>
    <div>
      <span className="text-[10px] font-black uppercase tracking-widest text-amber-300 block mb-0.5">
        Dica Estratégica IA
      </span>
      <p className="text-xs sm:text-sm text-amber-100 font-semibold leading-relaxed">{hintText}</p>
    </div>
  </motion.div>
)

export const TrapCallout: React.FC<{ trapReason: string }> = ({ trapReason }) => (
  <motion.div
    initial={{ opacity: 0, y: -8, scale: 0.98 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/20 via-teal-500/12 to-amber-500/10 border border-emerald-400/55 shadow-[0_0_28px_rgba(16,185,129,0.24)] flex items-start gap-3"
  >
    <div className="w-8 h-8 rounded-xl bg-emerald-400/25 text-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
      <Magnet size={16} />
    </div>
    <div>
      <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300 block mb-0.5">
        Radar IA • Pegadinha Detectada
      </span>
      <p className="text-xs sm:text-sm text-emerald-100 font-semibold leading-relaxed">{trapReason}</p>
    </div>
  </motion.div>
)

'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  Gift,
  Rocket,
  Sparkles,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { AnimatedNumber } from '@/components/impacto-play/DuelResultCinematic'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

export interface CelebratedMissionClaim {
  id?: string
  type?: 'daily' | 'weekly' | 'epic' | string
  title: string
  description?: string
  rewardXp: number
  rewardCoins: number
  leveledUp?: boolean
  oldLevel?: number
  newLevel?: number
}

export interface CelebratedAchievement {
  id: string
  title: string
  description?: string
  icon?: string
  category?: string
  reward_xp?: number
  reward_coins?: number
}

export interface RewardCelebrationPayload {
  missionClaim?: CelebratedMissionClaim | null
  achievements?: CelebratedAchievement[]
}

const CATEGORY_META: Record<string, { label: string; pillClass: string }> = {
  questoes: {
    label: '🧠 Questões',
    pillClass: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200',
  },
  materias: {
    label: '📚 Matérias',
    pillClass: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
  },
  duelos: {
    label: '⚔️ Duelos',
    pillClass: 'bg-rose-500/20 border-rose-400/45 text-rose-200',
  },
  nivel: {
    label: '✨ Nível',
    pillClass: 'bg-violet-500/20 border-violet-400/45 text-violet-200',
  },
  xp: {
    label: '✨ XP',
    pillClass: 'bg-violet-500/20 border-violet-400/45 text-violet-200',
  },
  streak: {
    label: '🔥 Sequência',
    pillClass: 'bg-orange-500/20 border-orange-400/45 text-orange-200',
  },
  avatar: {
    label: '🎭 Avatar & Loja',
    pillClass: 'bg-pink-500/20 border-pink-400/45 text-pink-200',
  },
  missoes: {
    label: '🎯 Missões',
    pillClass: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
  },
  moedas: {
    label: '🪙 Moedas',
    pillClass: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
  },
  ranking: {
    label: '👑 Ranking',
    pillClass: 'bg-yellow-500/20 border-yellow-400/45 text-yellow-200',
  },
  geral: {
    label: '🚀 Geral',
    pillClass: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
  },
  supremo: {
    label: '🏆 Supremo',
    pillClass: 'bg-amber-500/25 border-amber-300/60 text-amber-100',
  },
}

const MISSION_THEMES: Record<
  string,
  {
    badge: string
    accentHex: string
    secondaryHex: string
    glowRgba: string
    titleGradient: string
    backdropRadial: string
    pillClass: string
  }
> = {
  daily: {
    badge: '⚡ Missão Diária',
    accentHex: '#22d3ee',
    secondaryHex: '#34d399',
    glowRgba: 'rgba(34, 211, 238, 0.58)',
    titleGradient: 'from-emerald-200 via-cyan-200 to-teal-300',
    backdropRadial:
      'radial-gradient(circle at 50% 44%, rgba(6,182,212,0.28) 0%, rgba(16,185,129,0.12) 34%, rgba(2,6,23,0.95) 74%)',
    pillClass: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200',
  },
  weekly: {
    badge: '🔥 Missão Semanal',
    accentHex: '#a78bfa',
    secondaryHex: '#f472b6',
    glowRgba: 'rgba(167, 139, 250, 0.62)',
    titleGradient: 'from-violet-200 via-fuchsia-200 to-cyan-300',
    backdropRadial:
      'radial-gradient(circle at 50% 44%, rgba(139,92,246,0.3) 0%, rgba(236,72,153,0.12) 35%, rgba(2,6,23,0.95) 74%)',
    pillClass: 'bg-violet-500/25 border-violet-400/50 text-violet-200',
  },
  epic: {
    badge: '👑 Missão Épica',
    accentHex: '#fbbf24',
    secondaryHex: '#fb923c',
    glowRgba: 'rgba(251, 191, 36, 0.66)',
    titleGradient: 'from-amber-200 via-yellow-200 to-orange-400',
    backdropRadial:
      'radial-gradient(circle at 50% 44%, rgba(245,158,11,0.3) 0%, rgba(168,85,247,0.14) 36%, rgba(2,6,23,0.95) 74%)',
    pillClass: 'bg-amber-500/25 border-amber-400/55 text-amber-200',
  },
}

const ACHIEVEMENT_THEME = {
  accentHex: '#fbbf24',
  secondaryHex: '#38bdf8',
  glowRgba: 'rgba(251, 191, 36, 0.68)',
  titleGradient: 'from-amber-200 via-yellow-200 to-cyan-300',
  backdropRadial:
    'radial-gradient(circle at 50% 42%, rgba(245,158,11,0.3) 0%, rgba(139,92,246,0.16) 36%, rgba(2,6,23,0.96) 74%)',
}

// Precomputed radial burst particles (compositor-only transform + opacity)
const BURST_PARTICLES = Array.from({ length: 24 }, (_, i) => {
  const angle = ((i * 15 - 172) * Math.PI) / 180
  const dist = 24 + (i % 5) * 9
  const colors = ['#facc15', '#22d3ee', '#f472b6', '#a78bfa', '#34d399', '#fb923c']
  const shapes = ['ribbon', 'orb', 'spark'] as const
  return {
    id: i,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist),
    rot: (i % 2 === 0 ? 1 : -1) * (150 + i * 28),
    color: colors[i % colors.length],
    shape: shapes[i % shapes.length],
    delay: (i % 6) * 0.035,
  }
})

export interface RewardAchievementCinematicProps {
  payload: RewardCelebrationPayload | null
  onDismiss: () => void
}

export const RewardAchievementCinematic: React.FC<RewardAchievementCinematicProps> = ({
  payload,
  onDismiss,
}) => {
  const reducedMotion = useReducedMotion()
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  const missionClaim = payload?.missionClaim ?? null
  const achievements = useMemo(() => payload?.achievements ?? [], [payload])
  const hasMission = Boolean(missionClaim)
  const hasAchievements = achievements.length > 0
  const isOpen = hasMission || hasAchievements

  const [stage, setStage] = useState<'mission' | 'achievement'>('mission')
  const [hovered, setHovered] = useState(false)

  // Reset stage whenever a new payload arrives
  useEffect(() => {
    if (!payload) return
    if (payload.missionClaim) {
      setStage('mission')
      playSfx.rewardClaim()
      if (payload.missionClaim.leveledUp) {
        setTimeout(() => playSfx.levelUp(), 220)
      }
    } else if (payload.achievements && payload.achievements.length > 0) {
      setStage('achievement')
      playSfx.achievementUnlock()
    }
  }, [payload])

  const handleAdvanceOrClose = useCallback(() => {
    if (stage === 'mission' && hasAchievements) {
      setStage('achievement')
      playSfx.achievementUnlock()
      return
    }
    playSfx.click()
    onDismiss()
  }, [hasAchievements, onDismiss, stage])

  // Keyboard Escape + focus primary CTA for screen-reader / keyboard accessibility
  useEffect(() => {
    if (!isOpen) return
    const t = setTimeout(() => {
      closeBtnRef.current?.focus({ preventScroll: true })
    }, 60)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onDismiss()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isOpen, onDismiss, stage])

  // Comfortable auto-advance / auto-dismiss timer (pauses while hovered)
  const autoDurationMs = useMemo(() => {
    if (stage === 'mission') return hasAchievements ? 4800 : 6200
    return achievements.length > 1 ? 8200 : 6600
  }, [achievements.length, hasAchievements, stage])

  useEffect(() => {
    if (!isOpen || hovered) return
    const timer = setTimeout(() => {
      if (stage === 'mission' && hasAchievements) {
        setStage('achievement')
        playSfx.achievementUnlock()
      } else {
        onDismiss()
      }
    }, autoDurationMs)
    return () => clearTimeout(timer)
  }, [autoDurationMs, hasAchievements, hovered, isOpen, onDismiss, stage])

  const missionTheme =
    MISSION_THEMES[missionClaim?.type || 'daily'] || MISSION_THEMES.daily
  const activeTheme = stage === 'mission' ? missionTheme : ACHIEVEMENT_THEME

  const totalAchievementXp = useMemo(
    () => achievements.reduce((sum, a) => sum + Number(a.reward_xp || 0), 0),
    [achievements]
  )
  const totalAchievementCoins = useMemo(
    () => achievements.reduce((sum, a) => sum + Number(a.reward_coins || 0), 0),
    [achievements]
  )

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reward-cinematic-title"
          onClick={handleAdvanceOrClose}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.14 : 0.28 }}
          className="fixed inset-0 z-[995] flex items-center justify-center p-3.5 sm:p-6 overflow-hidden select-none"
          style={{
            background: activeTheme.backdropRadial,
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
          }}
        >
          {/* Cinema Letterbox Framing Bars */}
          {!reducedMotion && (
            <>
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.34, ease: 'easeOut' }}
                className="fixed top-0 inset-x-0 h-7 sm:h-10 bg-slate-950/92 origin-top border-b border-white/10 pointer-events-none"
              />
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.34, ease: 'easeOut' }}
                className="fixed bottom-0 inset-x-0 h-7 sm:h-10 bg-slate-950/92 origin-bottom border-t border-white/10 pointer-events-none"
              />
            </>
          )}

          {/* Volumetric Rotating God-Rays */}
          {!reducedMotion && (
            <motion.div
              key={`rays-${stage}`}
              initial={{ opacity: 0, scale: 0.65, rotate: 0 }}
              animate={{ opacity: [0, 0.72, 0.38], scale: 1.35, rotate: 46 }}
              transition={{ duration: 2.6, ease: 'easeOut' }}
              className="absolute w-[145vmax] h-[145vmax] pointer-events-none"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${activeTheme.accentHex}34 0deg 8deg, transparent 8deg 24deg)`,
                maskImage: 'radial-gradient(circle, black 8%, transparent 64%)',
                WebkitMaskImage: 'radial-gradient(circle, black 8%, transparent 64%)',
              }}
            />
          )}

          {/* Dual Expanding Shockwave Rings */}
          {!reducedMotion &&
            [0, 0.2].map((delay, i) => (
              <motion.div
                key={`ring-${stage}-${i}`}
                initial={{ scale: 0.2, opacity: 0.88 }}
                animate={{ scale: 4.1, opacity: 0 }}
                transition={{ duration: 1.55, delay, ease: 'easeOut' }}
                className="absolute w-72 h-72 rounded-full border-2 pointer-events-none"
                style={{
                  borderColor: i === 0 ? activeTheme.accentHex : activeTheme.secondaryHex,
                  boxShadow: `0 0 70px 12px ${activeTheme.glowRgba}`,
                }}
              />
            ))}

          {/* Multi-Shape Festive Confetti & Energy Sparks */}
          {!reducedMotion &&
            BURST_PARTICLES.map(p => (
              <motion.div
                key={`spark-${stage}-${p.id}`}
                initial={{ x: 0, y: 0, scale: 0.3, opacity: 0, rotate: 0 }}
                animate={{
                  x: `${p.tx}vw`,
                  y: `${p.ty}vh`,
                  scale: 1.15,
                  opacity: [0, 1, 0.9, 0],
                  rotate: p.rot,
                }}
                transition={{ duration: 1.95, delay: p.delay, ease: 'easeOut' }}
                className={cn(
                  'absolute pointer-events-none',
                  p.shape === 'orb'
                    ? 'w-2.5 h-2.5 rounded-full'
                    : p.shape === 'spark'
                      ? 'w-3 h-3 rotate-45 rounded-[2px]'
                      : 'w-2.5 h-5 rounded-sm'
                )}
                style={{
                  backgroundColor: p.color,
                  boxShadow: `0 0 12px ${p.color}`,
                }}
              />
            ))}

          {/* Twin High-Velocity Horizontal Energy Beams */}
          {!reducedMotion &&
            [20, 80].map((topPct, i) => (
              <motion.div
                key={`beam-${stage}-${i}`}
                initial={{ x: i === 0 ? '-65vw' : '115vw', opacity: 0 }}
                animate={{ x: i === 0 ? '115vw' : '-65vw', opacity: [0, 0.82, 0] }}
                transition={{ duration: 1.2, delay: 0.08 * i, ease: 'easeOut' }}
                className="absolute h-0.5 w-80 pointer-events-none rounded-full"
                style={{
                  top: `${topPct}vh`,
                  background: `linear-gradient(90deg, transparent, ${activeTheme.accentHex}, #ffffff, ${activeTheme.secondaryHex}, transparent)`,
                  boxShadow: `0 0 22px ${activeTheme.glowRgba}`,
                }}
              />
            ))}

          {/* Central Organized Stage Card */}
          <AnimatePresence mode="wait">
            {stage === 'mission' && missionClaim ? (
              <motion.div
                key="stage-mission"
                onClick={e => e.stopPropagation()}
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                initial={{
                  scale: reducedMotion ? 1 : 0.76,
                  y: reducedMotion ? 0 : 28,
                  opacity: 0,
                }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: reducedMotion ? 1 : 0.92, opacity: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0.14 }
                    : { type: 'spring', stiffness: 280, damping: 22 }
                }
                className="play-power-sheen relative z-10 w-full max-w-xl rounded-[2rem] sm:rounded-[2.4rem] border-2 bg-slate-950/92 p-5 sm:p-8 text-center space-y-5 backdrop-blur-2xl overflow-hidden"
                style={{
                  borderColor: `${missionTheme.accentHex}99`,
                  boxShadow: `0 0 90px 14px ${missionTheme.glowRgba}, 0 32px 72px rgba(0,0,0,0.86)`,
                }}
              >
                {/* Top Bar: Mission Type + Close */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-wider',
                        missionTheme.pillClass
                      )}
                    >
                      {missionTheme.badge}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-black uppercase tracking-wider text-emerald-200">
                      <CheckCircle2 size={12} aria-hidden="true" /> Resgatada
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Fechar celebração"
                    className="p-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                {/* Kinetic Hero Gift Emblem */}
                <div className="flex justify-center py-1">
                  <div className="relative flex items-center justify-center">
                    {!reducedMotion && (
                      <>
                        <div
                          className="play-spin-slow absolute w-32 h-32 rounded-full opacity-55"
                          style={{
                            background: `conic-gradient(from 0deg, transparent, ${missionTheme.accentHex}, transparent, ${missionTheme.secondaryHex}, transparent)`,
                          }}
                        />
                        <div
                          className="play-spin-reverse absolute w-24 h-24 rounded-full opacity-40"
                          style={{
                            background: `conic-gradient(from 90deg, transparent, #ffffff, transparent, ${missionTheme.accentHex}, transparent)`,
                          }}
                        />
                      </>
                    )}
                    <motion.div
                      initial={{ scale: reducedMotion ? 1 : 0.4, rotate: reducedMotion ? 0 : -18 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={
                        reducedMotion
                          ? { duration: 0.1 }
                          : { type: 'spring', stiffness: 360, damping: 16, delay: 0.08 }
                      }
                      className="relative z-10 w-22 h-22 sm:w-24 sm:h-24 rounded-3xl border-2 bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 flex items-center justify-center shadow-2xl"
                      style={{
                        borderColor: missionTheme.accentHex,
                        boxShadow: `0 0 38px ${missionTheme.glowRgba}`,
                      }}
                    >
                      <Gift
                        size={42}
                        className="text-amber-300 drop-shadow-[0_4px_14px_rgba(251,191,36,0.55)]"
                        aria-hidden="true"
                      />
                    </motion.div>
                  </div>
                </div>

                {/* Headline & Mission Info */}
                <div className="space-y-2.5">
                  <h2
                    id="reward-cinematic-title"
                    className={cn(
                      'text-2xl sm:text-4xl font-black uppercase tracking-tight play-display bg-gradient-to-r bg-clip-text text-transparent',
                      missionTheme.titleGradient
                    )}
                  >
                    Recompensa Resgatada!
                  </h2>

                  <div className="rounded-2xl bg-white/[0.045] border border-white/12 px-4 py-3 space-y-1 text-center">
                    <div className="text-sm sm:text-base font-black text-white">
                      {missionClaim.title}
                    </div>
                    {missionClaim.description && (
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {missionClaim.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Reward Vault Grid */}
                <div className="grid grid-cols-2 gap-3">
                  <motion.div
                    initial={{ y: reducedMotion ? 0 : 14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: reducedMotion ? 0 : 0.16, duration: 0.35 }}
                    className="rounded-2xl bg-gradient-to-br from-cyan-500/20 via-violet-500/12 to-slate-900/90 border border-cyan-400/45 p-3.5 sm:p-4 flex flex-col items-center gap-1 shadow-[0_10px_28px_-12px_rgba(34,211,238,0.45)]"
                  >
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-cyan-200">
                      <Zap size={12} aria-hidden="true" /> Experiência
                    </span>
                    <span className="text-2xl sm:text-3xl font-black text-white tabular-nums play-display">
                      +<AnimatedNumber to={missionClaim.rewardXp} /> XP
                    </span>
                  </motion.div>

                  <motion.div
                    initial={{ y: reducedMotion ? 0 : 14, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ delay: reducedMotion ? 0 : 0.24, duration: 0.35 }}
                    className="rounded-2xl bg-gradient-to-br from-amber-500/22 via-orange-500/12 to-slate-900/90 border border-amber-400/50 p-3.5 sm:p-4 flex flex-col items-center gap-1 shadow-[0_10px_28px_-12px_rgba(251,191,36,0.45)]"
                  >
                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-200">
                      <Coins size={12} aria-hidden="true" /> Moedas
                    </span>
                    <span className="text-2xl sm:text-3xl font-black text-amber-300 tabular-nums play-display">
                      +<AnimatedNumber to={missionClaim.rewardCoins} /> 🪙
                    </span>
                  </motion.div>
                </div>

                {/* Level Up Callout */}
                {missionClaim.leveledUp && (
                  <motion.div
                    initial={{ scale: reducedMotion ? 1 : 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ delay: reducedMotion ? 0 : 0.32, type: 'spring', stiffness: 300, damping: 20 }}
                    className="rounded-2xl bg-gradient-to-r from-emerald-500/25 via-cyan-500/20 to-violet-500/25 border border-emerald-400/55 px-4 py-2.5 flex items-center justify-center gap-2.5"
                  >
                    <Rocket size={18} className="text-emerald-300 shrink-0" aria-hidden="true" />
                    <span className="text-xs sm:text-sm font-black text-white">
                      LEVEL UP!{' '}
                      <span className="text-emerald-300">
                        Nível {missionClaim.oldLevel ?? Math.max(1, (missionClaim.newLevel || 2) - 1)} → Nível{' '}
                        {missionClaim.newLevel}
                      </span>
                    </span>
                  </motion.div>
                )}

                {/* Linked Achievement Teaser */}
                {hasAchievements && (
                  <motion.div
                    initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: reducedMotion ? 0 : 0.36 }}
                    className="rounded-2xl bg-amber-500/18 border border-amber-400/45 px-4 py-2.5 flex items-center justify-center gap-2 text-xs font-black text-amber-200"
                  >
                    <Trophy size={15} className="text-amber-300 shrink-0" aria-hidden="true" />
                    <span>
                      +{achievements.length}{' '}
                      {achievements.length === 1
                        ? 'Conquista desbloqueada com este resgate!'
                        : 'Conquistas desbloqueadas com este resgate!'}
                    </span>
                  </motion.div>
                )}

                {/* Footer CTA */}
                <div className="pt-1 flex flex-col items-center gap-2">
                  <button
                    ref={closeBtnRef}
                    type="button"
                    onClick={handleAdvanceOrClose}
                    className="play-power-sheen w-full sm:w-auto min-w-[210px] px-7 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 via-cyan-500 to-violet-500 hover:brightness-110 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 shadow-xl cursor-pointer transition-all"
                  >
                    <span>
                      {hasAchievements
                        ? achievements.length === 1
                          ? 'Revelar Conquista!'
                          : `Revelar ${achievements.length} Conquistas!`
                        : 'Continuar'}
                    </span>
                    {hasAchievements ? (
                      <ArrowRight size={16} aria-hidden="true" />
                    ) : (
                      <Sparkles size={16} aria-hidden="true" />
                    )}
                  </button>
                  <span className="text-[11px] font-semibold text-slate-400">
                    Toque fora ou pressione Esc para fechar
                  </span>
                </div>

                {/* Subtle Timer Progress Bar */}
                {!reducedMotion && !hovered && (
                  <motion.div
                    key={`progress-mission-${autoDurationMs}`}
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: autoDurationMs / 1000, ease: 'linear' }}
                    className="absolute bottom-0 inset-x-0 h-1 origin-left opacity-70"
                    style={{
                      background: `linear-gradient(90deg, ${missionTheme.accentHex}, ${missionTheme.secondaryHex})`,
                    }}
                  />
                )}
              </motion.div>
            ) : (
              <motion.div
                key="stage-achievement"
                onClick={e => e.stopPropagation()}
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                initial={{
                  scale: reducedMotion ? 1 : 0.76,
                  y: reducedMotion ? 0 : 28,
                  opacity: 0,
                }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                exit={{ scale: reducedMotion ? 1 : 0.92, opacity: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0.14 }
                    : { type: 'spring', stiffness: 280, damping: 22 }
                }
                className={cn(
                  'play-power-sheen relative z-10 w-full rounded-[2rem] sm:rounded-[2.4rem] border-2 bg-slate-950/92 p-5 sm:p-8 text-center space-y-5 backdrop-blur-2xl overflow-hidden',
                  achievements.length > 1 ? 'max-w-2xl' : 'max-w-xl'
                )}
                style={{
                  borderColor: 'rgba(251, 191, 36, 0.72)',
                  boxShadow: `0 0 95px 16px ${ACHIEVEMENT_THEME.glowRgba}, 0 32px 72px rgba(0,0,0,0.88)`,
                }}
              >
                {/* Top Bar */}
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border border-amber-400/55 bg-amber-500/20 text-[11px] font-black uppercase tracking-[0.2em] text-amber-200">
                    <Trophy size={13} className="text-amber-300" aria-hidden="true" />
                    <span>
                      {achievements.length === 1
                        ? 'Conquista Desbloqueada!'
                        : `${achievements.length} Conquistas Desbloqueadas!`}
                    </span>
                  </span>

                  <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Fechar conquista"
                    className="p-2 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 text-slate-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                {achievements.length === 1 && achievements[0] ? (
                  /* ── SINGLE ACHIEVEMENT HERO SPOTLIGHT ── */
                  (() => {
                    const ach = achievements[0]
                    const catMeta =
                      CATEGORY_META[ach.category || 'geral'] || CATEGORY_META.geral
                    return (
                      <>
                        <div className="flex justify-center py-2">
                          <div className="relative flex items-center justify-center">
                            {!reducedMotion && (
                              <>
                                <div
                                  className="play-spin-slow absolute w-36 h-36 rounded-full opacity-60"
                                  style={{
                                    background:
                                      'conic-gradient(from 0deg, transparent, #fbbf24, transparent, #38bdf8, transparent)',
                                  }}
                                />
                                <div
                                  className="play-spin-reverse absolute w-28 h-28 rounded-full opacity-45"
                                  style={{
                                    background:
                                      'conic-gradient(from 120deg, transparent, #ffffff, transparent, #a78bfa, transparent)',
                                  }}
                                />
                              </>
                            )}
                            <motion.div
                              initial={{ scale: reducedMotion ? 1 : 0.35, rotate: reducedMotion ? 0 : -16 }}
                              animate={{ scale: 1, rotate: 0 }}
                              transition={
                                reducedMotion
                                  ? { duration: 0.1 }
                                  : { type: 'spring', stiffness: 340, damping: 16, delay: 0.08 }
                              }
                              className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-[1.75rem] border-2 border-amber-300/80 bg-gradient-to-br from-amber-500/25 via-slate-900 to-violet-900/50 flex items-center justify-center text-5xl sm:text-6xl shadow-[0_0_48px_rgba(251,191,36,0.5)]"
                            >
                              {ach.icon || '🏆'}
                            </motion.div>
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider',
                              catMeta.pillClass
                            )}
                          >
                            {catMeta.label}
                          </span>

                          <h2
                            id="reward-cinematic-title"
                            className={cn(
                              'text-2xl sm:text-4xl font-black tracking-tight play-display bg-gradient-to-r bg-clip-text text-transparent',
                              ACHIEVEMENT_THEME.titleGradient
                            )}
                          >
                            {ach.title}
                          </h2>

                          {ach.description && (
                            <p className="text-xs sm:text-sm text-slate-200 max-w-md mx-auto leading-relaxed font-medium">
                              {ach.description}
                            </p>
                          )}
                        </div>

                        {((ach.reward_xp || 0) > 0 || (ach.reward_coins || 0) > 0) && (
                          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                            {(ach.reward_xp || 0) > 0 && (
                              <span className="px-4 py-2 rounded-2xl bg-cyan-500/20 border border-cyan-400/50 text-sm font-black text-cyan-200 inline-flex items-center gap-1.5 shadow-lg">
                                <Zap size={15} aria-hidden="true" />
                                +<AnimatedNumber to={Number(ach.reward_xp)} /> XP
                              </span>
                            )}
                            {(ach.reward_coins || 0) > 0 && (
                              <span className="px-4 py-2 rounded-2xl bg-amber-500/22 border border-amber-400/55 text-sm font-black text-amber-200 inline-flex items-center gap-1.5 shadow-lg">
                                <Coins size={15} aria-hidden="true" />
                                +<AnimatedNumber to={Number(ach.reward_coins)} /> moedas
                              </span>
                            )}
                          </div>
                        )}
                      </>
                    )
                  })()
                ) : (
                  /* ── MULTI-ACHIEVEMENT ORGANIZED SHOWCASE GRID ── */
                  <>
                    <div className="space-y-2">
                      <h2
                        id="reward-cinematic-title"
                        className={cn(
                          'text-2xl sm:text-3xl font-black uppercase tracking-tight play-display bg-gradient-to-r bg-clip-text text-transparent',
                          ACHIEVEMENT_THEME.titleGradient
                        )}
                      >
                        Nova Coleção de Troféus!
                      </h2>
                      {(totalAchievementXp > 0 || totalAchievementCoins > 0) && (
                        <div className="inline-flex flex-wrap items-center justify-center gap-2.5 px-4 py-1.5 rounded-2xl bg-white/[0.06] border border-white/15 text-xs font-black">
                          <span className="text-slate-300">Bônus Total:</span>
                          {totalAchievementXp > 0 && (
                            <span className="text-cyan-300 inline-flex items-center gap-1">
                              <Zap size={13} aria-hidden="true" /> +
                              <AnimatedNumber to={totalAchievementXp} /> XP
                            </span>
                          )}
                          {totalAchievementCoins > 0 && (
                            <span className="text-amber-300 inline-flex items-center gap-1">
                              <Coins size={13} aria-hidden="true" /> +
                              <AnimatedNumber to={totalAchievementCoins} /> moedas
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[42vh] overflow-y-auto pr-1 text-left">
                      {achievements.map((ach, idx) => {
                        const catMeta =
                          CATEGORY_META[ach.category || 'geral'] || CATEGORY_META.geral
                        return (
                          <motion.div
                            key={ach.id}
                            initial={{
                              opacity: 0,
                              y: reducedMotion ? 0 : 16,
                              scale: reducedMotion ? 1 : 0.94,
                            }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            transition={{
                              delay: reducedMotion ? 0 : Math.min(idx * 0.08, 0.5),
                              duration: reducedMotion ? 0.1 : 0.35,
                              ease: 'easeOut',
                            }}
                            className="rounded-2xl bg-gradient-to-br from-amber-500/14 via-slate-900/90 to-violet-500/10 border border-amber-400/45 p-3.5 flex items-start gap-3"
                          >
                            <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-300/45 flex items-center justify-center text-2xl shrink-0">
                              {ach.icon || '🏆'}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <span
                                  className={cn(
                                    'px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-wider',
                                    catMeta.pillClass
                                  )}
                                >
                                  {catMeta.label}
                                </span>
                                <CheckCircle2
                                  size={13}
                                  className="text-emerald-400 shrink-0"
                                  aria-hidden="true"
                                />
                              </div>
                              <div className="text-xs sm:text-sm font-black text-white leading-snug">
                                {ach.title}
                              </div>
                              {ach.description && (
                                <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">
                                  {ach.description}
                                </p>
                              )}
                              <div className="flex items-center gap-2 pt-0.5 text-[10px] font-black">
                                {(ach.reward_xp || 0) > 0 && (
                                  <span className="text-cyan-300">+{ach.reward_xp} XP</span>
                                )}
                                {(ach.reward_coins || 0) > 0 && (
                                  <span className="text-amber-300">+{ach.reward_coins} 🪙</span>
                                )}
                              </div>
                            </div>
                          </motion.div>
                        )
                      })}
                    </div>
                  </>
                )}

                {/* Footer CTA */}
                <div className="pt-1 flex flex-col items-center gap-2">
                  <button
                    ref={closeBtnRef}
                    type="button"
                    onClick={handleAdvanceOrClose}
                    className="play-power-sheen w-full sm:w-auto min-w-[210px] px-7 py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-400 to-yellow-300 hover:brightness-110 text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 shadow-xl cursor-pointer transition-all"
                  >
                    <span>Sensacional!</span>
                    <Sparkles size={16} aria-hidden="true" />
                  </button>
                  <span className="text-[11px] font-semibold text-slate-400">
                    Toque fora ou pressione Esc para fechar
                  </span>
                </div>

                {/* Subtle Timer Progress Bar */}
                {!reducedMotion && !hovered && (
                  <motion.div
                    key={`progress-ach-${autoDurationMs}-${achievements.length}`}
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{ duration: autoDurationMs / 1000, ease: 'linear' }}
                    className="absolute bottom-0 inset-x-0 h-1 origin-left opacity-75"
                    style={{
                      background: 'linear-gradient(90deg, #fbbf24, #38bdf8, #a78bfa)',
                    }}
                  />
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

'use client'

import React, { useEffect, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { ArrowRight, Coins, Crown, Sparkles, Swords, Target } from 'lucide-react'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { AvatarComposer } from './AvatarComposer'

export type DuelResultOutcome = 'victory' | 'draw' | 'defeat' | 'turn_done' | 'podium' | 'solo'

export interface DuelCinematicAvatar {
  avatarUrl?: string | null
  backgroundUrl?: string | null
  borderUrl?: string | null
  stickerUrls?: string[]
  passivePowers?: PassivePowerId[]
}

export const AnimatedNumber: React.FC<{
  to: number
  durationMs?: number
  prefix?: string
  suffix?: string
}> = ({ to, durationMs = 950, prefix = '', suffix = '' }) => {
  const reducedMotion = useReducedMotion()
  const [val, setVal] = useState(0)

  useEffect(() => {
    if (reducedMotion || to <= 0) {
      setVal(to)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3)
      setVal(Math.round(to * eased))
      if (progress < 1) {
        raf = requestAnimationFrame(tick)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, durationMs, reducedMotion])

  return (
    <>
      {prefix}
      {val}
      {suffix}
    </>
  )
}

interface OutcomeStyle {
  kicker: string
  title: string
  emoji: string
  accentHex: string
  secondaryHex: string
  glowRgba: string
  titleGradient: string
  backdropRadial: string
  confetti: boolean
}

const OUTCOME_STYLES: Record<DuelResultOutcome, OutcomeStyle> = {
  victory: {
    kicker: 'VITÓRIA NO DUELO',
    title: 'VOCÊ VENCEU!',
    emoji: '🏆',
    accentHex: '#facc15',
    secondaryHex: '#38bdf8',
    glowRgba: 'rgba(250, 204, 21, 0.72)',
    titleGradient: 'from-amber-200 via-yellow-300 to-orange-400',
    backdropRadial: 'radial-gradient(circle at 50% 45%, rgba(234,179,8,0.28) 0%, rgba(2,6,23,0.94) 72%)',
    confetti: true,
  },
  podium: {
    kicker: 'ARENA FINALIZADA',
    title: 'PÓDIO DE CAMPEÕES!',
    emoji: '🥇',
    accentHex: '#fbbf24',
    secondaryHex: '#c084fc',
    glowRgba: 'rgba(251, 191, 36, 0.72)',
    titleGradient: 'from-yellow-200 via-amber-300 to-pink-400',
    backdropRadial: 'radial-gradient(circle at 50% 45%, rgba(168,85,247,0.28) 0%, rgba(2,6,23,0.94) 72%)',
    confetti: true,
  },
  draw: {
    kicker: 'DISPUTA EQUILIBRADA',
    title: 'EMPATE ÉPICO!',
    emoji: '🤝',
    accentHex: '#22d3ee',
    secondaryHex: '#f472b6',
    glowRgba: 'rgba(34, 211, 238, 0.65)',
    titleGradient: 'from-cyan-200 via-sky-300 to-pink-300',
    backdropRadial: 'radial-gradient(circle at 50% 45%, rgba(34,211,238,0.24) 0%, rgba(2,6,23,0.94) 72%)',
    confetti: false,
  },
  defeat: {
    kicker: 'DUELO FINALIZADO',
    title: 'GRANDE BATALHA!',
    emoji: '⚔️',
    accentHex: '#a78bfa',
    secondaryHex: '#38bdf8',
    glowRgba: 'rgba(139, 92, 246, 0.65)',
    titleGradient: 'from-violet-200 via-indigo-300 to-cyan-300',
    backdropRadial: 'radial-gradient(circle at 50% 45%, rgba(139,92,246,0.26) 0%, rgba(2,6,23,0.94) 72%)',
    confetti: false,
  },
  turn_done: {
    kicker: 'PLACAR REGISTRADO',
    title: 'TURNO CONCLUÍDO!',
    emoji: '⚡',
    accentHex: '#38bdf8',
    secondaryHex: '#c084fc',
    glowRgba: 'rgba(56, 189, 248, 0.68)',
    titleGradient: 'from-cyan-200 via-violet-200 to-fuchsia-300',
    backdropRadial: 'radial-gradient(circle at 50% 45%, rgba(99,102,241,0.26) 0%, rgba(2,6,23,0.94) 72%)',
    confetti: false,
  },
  solo: {
    kicker: 'TREINO FINALIZADO',
    title: 'DESAFIO CONCLUÍDO!',
    emoji: '🌟',
    accentHex: '#34d399',
    secondaryHex: '#38bdf8',
    glowRgba: 'rgba(52, 211, 153, 0.68)',
    titleGradient: 'from-emerald-200 via-cyan-200 to-violet-300',
    backdropRadial: 'radial-gradient(circle at 50% 45%, rgba(16,185,129,0.26) 0%, rgba(2,6,23,0.94) 72%)',
    confetti: true,
  },
}

const CONFETTI_BURST = Array.from({ length: 18 }, (_, i) => {
  const angle = ((i * 20 - 170) * Math.PI) / 180
  const dist = 26 + (i % 4) * 11
  const colors = ['#facc15', '#22d3ee', '#f472b6', '#a78bfa', '#34d399', '#fb923c']
  return {
    id: i,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist),
    rot: (i % 2 === 0 ? 1 : -1) * (140 + i * 25),
    color: colors[i % colors.length],
    delay: (i % 5) * 0.04,
  }
})

export interface DuelResultCinematicProps {
  open: boolean
  outcome: DuelResultOutcome
  headline?: string
  subtitle?: string
  primaryName: string
  primaryAvatar?: DuelCinematicAvatar | null
  primaryScore: number
  primaryCorrect?: number
  totalQuestions?: number
  secondaryName?: string
  secondaryAvatar?: DuelCinematicAvatar | null
  secondaryScore?: number
  xpEarned?: number
  coinsEarned?: number
  isStaffNoXp?: boolean
  accuracy?: number
  durationMs?: number
  continueLabel?: string
  onDismiss: () => void
}

export const DuelResultCinematic: React.FC<DuelResultCinematicProps> = ({
  open,
  outcome,
  headline,
  subtitle,
  primaryName,
  primaryAvatar,
  primaryScore,
  primaryCorrect,
  totalQuestions,
  secondaryName,
  secondaryAvatar,
  secondaryScore,
  xpEarned,
  coinsEarned,
  isStaffNoXp = false,
  accuracy,
  continueLabel = 'Continuar',
  onDismiss,
}) => {
  const reducedMotion = useReducedMotion()
  const style = OUTCOME_STYLES[outcome]

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label={headline || style.title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.28 }}
          className="fixed inset-0 z-[990] flex items-center justify-center p-4 overflow-hidden select-none"
          style={{
            background: style.backdropRadial,
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
          }}
        >
          {/* Top & bottom cinema letterbox bars */}
          {!reducedMotion && (
            <>
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.32, ease: 'easeOut' }}
                className="fixed top-0 inset-x-0 h-8 sm:h-12 bg-black/90 origin-top border-b border-white/10 pointer-events-none"
              />
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.32, ease: 'easeOut' }}
                className="fixed bottom-0 inset-x-0 h-8 sm:h-12 bg-black/90 origin-bottom border-t border-white/10 pointer-events-none"
              />
            </>
          )}

          {/* Full-screen volumetric rotating rays */}
          {!reducedMotion && (
            <motion.div
              initial={{ opacity: 0, scale: 0.65, rotate: 0 }}
              animate={{ opacity: [0, 0.72, 0.35], scale: 1.35, rotate: 42 }}
              transition={{ duration: 2.3, ease: 'easeOut' }}
              className="absolute w-[140vmax] h-[140vmax] pointer-events-none"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${style.accentHex}33 0deg 8deg, transparent 8deg 24deg)`,
                maskImage: 'radial-gradient(circle, black 8%, transparent 64%)',
                WebkitMaskImage: 'radial-gradient(circle, black 8%, transparent 64%)',
              }}
            />
          )}

          {/* Expanding shockwave rings */}
          {!reducedMotion &&
            [0, 0.18].map((delay, i) => (
              <motion.div
                key={i}
                initial={{ scale: 0.18, opacity: 0.9 }}
                animate={{ scale: 3.8, opacity: 0 }}
                transition={{ duration: 1.5, delay, ease: 'easeOut' }}
                className="absolute w-72 h-72 rounded-full border-2 pointer-events-none"
                style={{
                  borderColor: i === 0 ? style.accentHex : style.secondaryHex,
                  boxShadow: `0 0 70px 14px ${style.glowRgba}`,
                }}
              />
            ))}

          {/* Signature full-viewport particle burst for victories & solo completions */}
          {!reducedMotion &&
            style.confetti &&
            CONFETTI_BURST.map(p => (
              <motion.div
                key={p.id}
                initial={{ x: 0, y: 0, scale: 0.3, opacity: 0, rotate: 0 }}
                animate={{
                  x: `${p.tx}vw`,
                  y: `${p.ty}vh`,
                  scale: 1.15,
                  opacity: [0, 1, 0.9, 0],
                  rotate: p.rot,
                }}
                transition={{ duration: 1.9, delay: p.delay, ease: 'easeOut' }}
                className="absolute w-3 h-5 rounded-sm pointer-events-none"
                style={{
                  backgroundColor: p.color,
                  boxShadow: `0 0 12px ${p.color}`,
                }}
              />
            ))}

          {/* High-velocity horizontal energy beams slicing behind stage */}
          {!reducedMotion &&
            [22, 78].map((topPct, i) => (
              <motion.div
                key={i}
                initial={{ x: i === 0 ? '-60vw' : '110vw', opacity: 0 }}
                animate={{ x: i === 0 ? '110vw' : '-60vw', opacity: [0, 0.8, 0] }}
                transition={{ duration: 1.15, delay: 0.08 * i, ease: 'easeOut' }}
                className="absolute h-0.5 w-80 pointer-events-none rounded-full"
                style={{
                  top: `${topPct}vh`,
                  background: `linear-gradient(90deg, transparent, ${style.accentHex}, #ffffff, ${style.secondaryHex}, transparent)`,
                  boxShadow: `0 0 22px ${style.glowRgba}`,
                }}
              />
            ))}

          {/* Central Kinetic Hero Stage */}
          <motion.div
            initial={{ scale: reducedMotion ? 0.96 : 0.72, y: reducedMotion ? 0 : 28, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 280, damping: 22 }}
            className="play-power-sheen relative z-10 max-w-xl w-full max-h-[92dvh] overflow-y-auto rounded-[2.25rem] border-2 bg-slate-950/92 p-6 sm:p-9 text-center space-y-5 backdrop-blur-2xl"
            style={{
              borderColor: `${style.accentHex}99`,
              boxShadow: `0 0 90px 16px ${style.glowRgba}, 0 32px 72px rgba(0,0,0,0.85)`,
            }}
          >
            {/* Kicker Badge */}
            <span
              className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full text-[11px] font-black uppercase tracking-[0.26em] border bg-black/50"
              style={{ borderColor: style.accentHex, color: style.accentHex }}
            >
              <span>{style.emoji}</span>
              <span>{style.kicker}</span>
            </span>

            {/* Hero Avatar(s) Showcase */}
            {secondaryName ? (
              <div className="flex items-center justify-center gap-4 sm:gap-8 py-1">
                <motion.div
                  initial={{ x: reducedMotion ? 0 : -36, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="flex flex-col items-center gap-2"
                >
                  <div className="relative">
                    {outcome === 'victory' && (
                      <span className="absolute -top-3 -right-2 z-20 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black flex items-center gap-1 shadow-lg">
                        <Crown size={10} /> #1
                      </span>
                    )}
                    <AvatarComposer
                      avatarUrl={primaryAvatar?.avatarUrl}
                      backgroundUrl={primaryAvatar?.backgroundUrl}
                      borderUrl={primaryAvatar?.borderUrl}
                      stickerUrls={primaryAvatar?.stickerUrls}
                      passivePowerIds={primaryAvatar?.passivePowers || []}
                      size="lg"
                      isFloating={!reducedMotion}
                    />
                  </div>
                  <div className="text-xs font-black text-white max-w-[130px] truncate">{primaryName}</div>
                  <div className="text-2xl font-black text-cyan-300 tabular-nums">
                    <AnimatedNumber to={primaryScore} suffix=" pts" />
                  </div>
                </motion.div>

                <div className="flex flex-col items-center gap-1">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 border border-white/30 flex items-center justify-center shadow-[0_0_28px_rgba(168,85,247,0.55)]">
                    <Swords size={22} className="text-white" />
                  </div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">VS</span>
                </div>

                <motion.div
                  initial={{ x: reducedMotion ? 0 : 36, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  transition={{ duration: 0.45, ease: 'easeOut' }}
                  className="flex flex-col items-center gap-2"
                >
                  <AvatarComposer
                    avatarUrl={secondaryAvatar?.avatarUrl}
                    backgroundUrl={secondaryAvatar?.backgroundUrl}
                    borderUrl={secondaryAvatar?.borderUrl}
                    stickerUrls={secondaryAvatar?.stickerUrls}
                    passivePowerIds={secondaryAvatar?.passivePowers || []}
                    size="lg"
                  />
                  <div className="text-xs font-black text-white max-w-[130px] truncate">{secondaryName}</div>
                  {typeof secondaryScore === 'number' ? (
                    <div className="text-2xl font-black text-pink-300 tabular-nums">
                      <AnimatedNumber to={secondaryScore} suffix=" pts" />
                    </div>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-white/15 text-[11px] font-bold text-slate-300">
                      ⏳ Aguardando
                    </span>
                  )}
                </motion.div>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-3 py-1">
                <div className="relative flex items-center justify-center">
                  {!reducedMotion && (
                    <div
                      className="play-spin-slow absolute w-44 h-44 rounded-full opacity-45"
                      style={{
                        background: `conic-gradient(from 0deg, transparent, ${style.accentHex}, transparent, ${style.secondaryHex}, transparent)`,
                      }}
                    />
                  )}
                  <AvatarComposer
                    avatarUrl={primaryAvatar?.avatarUrl}
                    backgroundUrl={primaryAvatar?.backgroundUrl}
                    borderUrl={primaryAvatar?.borderUrl}
                    stickerUrls={primaryAvatar?.stickerUrls}
                    passivePowerIds={primaryAvatar?.passivePowers || []}
                    size="lg"
                    isFloating={!reducedMotion}
                  />
                </div>
                <div className="text-sm font-black text-white">{primaryName}</div>
                <div className="text-3xl sm:text-4xl font-black text-cyan-300 tabular-nums play-display">
                  <AnimatedNumber to={primaryScore} suffix=" pts" />
                </div>
              </div>
            )}

            {/* Giant Gradient Headline */}
            <div className="space-y-1.5">
              <h2
                className={`text-3xl sm:text-4xl font-black uppercase tracking-tight play-display bg-gradient-to-r ${style.titleGradient} bg-clip-text text-transparent`}
              >
                {headline || style.title}
              </h2>
              {subtitle && <p className="text-xs sm:text-sm text-slate-300 font-semibold max-w-md mx-auto">{subtitle}</p>}
            </div>

            {/* Stats & Rewards Pills */}
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {typeof primaryCorrect === 'number' && typeof totalQuestions === 'number' && (
                <span className="px-3.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-xs font-black text-emerald-200">
                  ✓ {primaryCorrect}/{totalQuestions} acertos
                </span>
              )}
              {typeof accuracy === 'number' && (
                <span className="px-3.5 py-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/45 text-xs font-black text-cyan-200 inline-flex items-center gap-1.5">
                  <Target size={13} /> Precisão: {accuracy}%
                </span>
              )}
              {isStaffNoXp ? (
                <span className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/45 text-xs font-black text-amber-100 inline-flex items-center gap-1.5">
                  <Sparkles size={13} className="text-amber-300" /> Modo Colaborador • Sem XP / Fora do Ranking
                </span>
              ) : (
                typeof xpEarned === 'number' && xpEarned > 0 && (
                  <span className="px-3.5 py-1.5 rounded-xl bg-violet-500/25 border border-violet-400/50 text-xs font-black text-violet-100 inline-flex items-center gap-1.5">
                    <Sparkles size={13} /> +<AnimatedNumber to={xpEarned} /> XP
                  </span>
                )
              )}
              {typeof coinsEarned === 'number' && coinsEarned > 0 && (
                <span className="px-3.5 py-1.5 rounded-xl bg-amber-500/25 border border-amber-400/50 text-xs font-black text-amber-100 inline-flex items-center gap-1.5">
                  <Coins size={13} /> +<AnimatedNumber to={coinsEarned} /> moedas
                </span>
              )}
            </div>

            <div className="pt-2">
              <button
                type="button"
                autoFocus
                onClick={onDismiss}
                className="play-power-sheen w-full sm:w-auto min-w-[220px] px-8 py-3.5 rounded-2xl font-black text-sm sm:text-base text-slate-950 inline-flex items-center justify-center gap-2 shadow-2xl cursor-pointer transition-transform active:scale-95 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                style={{
                  background: `linear-gradient(135deg, ${style.accentHex}, ${style.secondaryHex})`,
                }}
              >
                <span>{continueLabel}</span>
                <ArrowRight size={18} aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

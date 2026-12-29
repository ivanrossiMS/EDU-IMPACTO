'use client'

import React, { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import { ArrowRight, Sparkles } from 'lucide-react'
import { ScoreCalculationBreakdown } from './ScoreCalculationBreakdown'

export type FeedbackType = 'correct' | 'wrong' | 'timeout'

interface AnswerFeedbackOverlayProps {
  feedback: FeedbackType | null
  shieldAbsorbed?: boolean
  maxBetActive?: boolean
  maxBetBonusPct?: number
  maxBetLost?: boolean
  doubleChoiceActive?: boolean
  doubleChoicePct?: number
  bombaRelogioBonusPoints?: number
  lightningReflexActive?: boolean
  fenixRestoredFrom?: number
  passivePctBonusTotal?: number
  quantumDuplicated?: boolean
  bigBangBonusPoints?: number
  correctAnswerText?: string
  correctAnswerImageUrl?: string
  explanation?: string
  points?: number
  speedBonus?: number
  streakBonus?: number
  comboMultiplier?: number
  burnBonusPct?: number
  streakCount?: number
  duration?: number
  manualAdvance?: boolean
  nextLabel?: string
  statusNote?: string
  onDismiss: () => void
}

const CELEBRATION_SPARKS = Array.from({ length: 16 }, (_, i) => {
  const angle = ((i * 22.5) * Math.PI) / 180
  const dist = 22 + (i % 3) * 10
  const colors = ['#34d399', '#facc15', '#22d3ee', '#a78bfa', '#f472b6']
  return {
    id: i,
    tx: Math.round(Math.cos(angle) * dist),
    ty: Math.round(Math.sin(angle) * dist),
    rot: (i % 2 === 0 ? 1 : -1) * (110 + i * 22),
    color: colors[i % colors.length],
    delay: (i % 4) * 0.035,
  }
})

const CountUp: React.FC<{ to: number }> = ({ to }) => {
  const reducedMotion = useReducedMotion()
  const spanRef = useRef<HTMLSpanElement | null>(null)
  useEffect(() => {
    const el = spanRef.current
    if (!el) return
    if (reducedMotion || to <= 0) {
      el.textContent = String(to)
      return
    }
    const DURATION_MS = 500
    const start = performance.now()
    let rafId = 0
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / DURATION_MS)
      const ease = 1 - Math.pow(1 - progress, 3)
      el.textContent = String(Math.round(to * ease))
      if (progress < 1) {
        rafId = requestAnimationFrame(step)
      }
    }
    el.textContent = '0'
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [to, reducedMotion])
  return <span ref={spanRef}>{reducedMotion || to <= 0 ? to : 0}</span>
}

const CONFIGS = {
  correct: {
    backdrop: 'radial-gradient(ellipse at 50% 40%, rgba(16,185,129,0.4) 0%, rgba(4,7,18,0.94) 70%)',
    accent: '#10b981',
    secondary: '#22d3ee',
    emoji: '🎯',
    badge: '✓ ACERTOU!',
    headline: 'Mandou bem!',
    sub: 'Pontos somados com sucesso 🎯',
    btnBg: 'linear-gradient(135deg, #10b981, #059669)',
  },
  wrong: {
    backdrop: 'radial-gradient(ellipse at 50% 40%, rgba(239,68,68,0.38) 0%, rgba(4,7,18,0.94) 70%)',
    accent: '#ef4444',
    secondary: '#fb7185',
    emoji: '💥',
    badge: '✗ QUASE!',
    headline: 'Ops, não foi dessa vez',
    sub: 'Aprender com o erro também dá XP 💪',
    btnBg: 'linear-gradient(135deg, #ef4444, #b91c1c)',
  },
  timeout: {
    backdrop: 'radial-gradient(ellipse at 50% 40%, rgba(234,179,8,0.38) 0%, rgba(4,7,18,0.94) 70%)',
    accent: '#eab308',
    secondary: '#fb923c',
    emoji: '⏰',
    badge: '⏱ TEMPO ESGOTADO',
    headline: 'Acabou o tempo!',
    sub: 'Fique ligado no cronômetro na próxima ⏰',
    btnBg: 'linear-gradient(135deg, #eab308, #a16207)',
  },
}

export const AnswerFeedbackOverlay: React.FC<AnswerFeedbackOverlayProps> = ({
  feedback,
  shieldAbsorbed = false,
  maxBetActive = false,
  maxBetBonusPct = 100,
  maxBetLost = false,
  doubleChoiceActive = false,
  doubleChoicePct = 60,
  bombaRelogioBonusPoints = 0,
  lightningReflexActive = false,
  fenixRestoredFrom = 0,
  passivePctBonusTotal = 0,
  quantumDuplicated = false,
  bigBangBonusPoints = 0,
  correctAnswerText,
  correctAnswerImageUrl,
  explanation,
  points,
  speedBonus,
  streakBonus,
  comboMultiplier,
  burnBonusPct,
  streakCount,
  duration = 2200,
  manualAdvance = true,
  nextLabel = 'Próxima Questão',
  statusNote,
  onDismiss,
}) => {
  const reducedMotion = useReducedMotion()
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!feedback || manualAdvance) return
    timerRef.current = setTimeout(onDismiss, duration)
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [feedback, duration, manualAdvance, onDismiss])

  const cfg =
    feedback === 'wrong' && shieldAbsorbed
      ? {
          backdrop: 'radial-gradient(ellipse at 50% 40%, rgba(34,211,238,0.35) 0%, rgba(4,7,18,0.94) 70%)',
          accent: '#22d3ee',
          secondary: '#38bdf8',
          emoji: '🛡️',
          badge: '🛡️ ESCUDO ATIVADO!',
          headline: 'Combo Protegido!',
          sub: 'Seu Escudo absorveu o erro e salvou sua sequência 💪',
          btnBg: 'linear-gradient(135deg, #06b6d4, #2563eb)',
        }
      : maxBetLost && (feedback === 'wrong' || feedback === 'timeout')
        ? {
            backdrop: 'radial-gradient(ellipse at 50% 40%, rgba(245,158,11,0.32) 0%, rgba(4,7,18,0.96) 70%)',
            accent: '#f59e0b',
            secondary: '#ef4444',
            emoji: '🎯',
            badge: '💥 APOSTA PERDIDA',
            headline: 'Dobro ou Nada!',
            sub: 'A aposta máxima falhou: combo zerado e energia drenada!',
            btnBg: 'linear-gradient(135deg, #f59e0b, #dc2626)',
          }
        : feedback
          ? CONFIGS[feedback]
          : CONFIGS.correct

  const showCelebration = (feedback === 'correct' || (feedback === 'wrong' && shieldAbsorbed)) && !reducedMotion

  return (
    <AnimatePresence>
      {feedback && (
        <motion.div
          className="fixed inset-0 z-[999] flex items-center justify-center p-4 overflow-hidden"
          style={{ background: cfg.backdrop, backdropFilter: 'blur(8px)' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          {/* Rotating volumetric celebration rays */}
          {!reducedMotion && (
            <motion.div
              initial={{ opacity: 0, scale: 0.65, rotate: 0 }}
              animate={{ opacity: [0, 0.55, 0.25], scale: 1.3, rotate: 35 }}
              transition={{ duration: 1.8, ease: 'easeOut' }}
              className="absolute w-[125vmax] h-[125vmax] pointer-events-none"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${cfg.accent}2e 0deg 8deg, transparent 8deg 24deg)`,
                maskImage: 'radial-gradient(circle, black 8%, transparent 62%)',
                WebkitMaskImage: 'radial-gradient(circle, black 8%, transparent 62%)',
              }}
            />
          )}

          {/* Full-screen radial shockwave on answer reveal */}
          {!reducedMotion && (
            <motion.div
              initial={{ scale: 0.2, opacity: 0.88 }}
              animate={{ scale: 3.8, opacity: 0 }}
              transition={{ duration: 1.05, ease: 'easeOut' }}
              className="absolute w-72 h-72 rounded-full border-2 pointer-events-none"
              style={{
                borderColor: cfg.accent,
                boxShadow: `0 0 85px 20px ${cfg.accent}88`,
              }}
            />
          )}

          {/* Confetti / Energy sparks on correct or shield block */}
          {showCelebration &&
            CELEBRATION_SPARKS.map(sp => (
              <motion.div
                key={sp.id}
                initial={{ x: 0, y: 0, scale: 0.3, opacity: 0, rotate: 0 }}
                animate={{
                  x: `${sp.tx}vw`,
                  y: `${sp.ty}vh`,
                  scale: 1.1,
                  opacity: [0, 1, 0.85, 0],
                  rotate: sp.rot,
                }}
                transition={{ duration: 1.45, delay: sp.delay, ease: 'easeOut' }}
                className="absolute w-2.5 h-4 rounded-sm pointer-events-none"
                style={{
                  backgroundColor: sp.color,
                  boxShadow: `0 0 12px ${sp.color}`,
                }}
              />
            ))}

          <motion.div
            initial={
              reducedMotion
                ? { opacity: 0 }
                : feedback === 'wrong' && !shieldAbsorbed
                  ? { scale: 0.88, x: 0, opacity: 0 }
                  : { scale: 0.78, y: 26, opacity: 0 }
            }
            animate={
              reducedMotion
                ? { opacity: 1 }
                : feedback === 'wrong' && !shieldAbsorbed
                  ? { scale: 1, x: [0, -8, 7, -4, 2, 0], opacity: 1 }
                  : { scale: 1, y: 0, opacity: 1 }
            }
            exit={{ scale: 0.92, opacity: 0 }}
            transition={{
              type: 'spring',
              stiffness: 320,
              damping: 22,
              x: { type: 'tween', duration: 0.42, ease: 'easeInOut' },
            }}
            className="play-power-sheen relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-[2rem] p-6 sm:p-8 text-center border-2 bg-slate-950/95 shadow-2xl space-y-5"
            style={{
              borderColor: `${cfg.accent}88`,
              boxShadow: `0 0 75px 12px ${cfg.accent}44, 0 28px 65px rgba(0,0,0,0.85)`,
            }}
          >
            <div className="flex flex-col items-center gap-2.5">
              <motion.div
                initial={reducedMotion ? false : { scale: 0.4, rotate: -18 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 380, damping: 16, delay: 0.05 }}
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-4xl border shadow-xl"
                style={{
                  background: `${cfg.accent}22`,
                  borderColor: `${cfg.accent}66`,
                  boxShadow: `0 0 32px ${cfg.accent}44`,
                }}
              >
                {cfg.emoji}
              </motion.div>

              <div
                className="inline-flex items-center px-4 py-1.5 rounded-full text-xs font-black tracking-widest uppercase"
                style={{
                  background: `${cfg.accent}24`,
                  border: `1px solid ${cfg.accent}70`,
                  color: cfg.accent,
                }}
              >
                {cfg.badge}
              </div>
            </div>

            <div>
              <h2 className="text-3xl font-black text-white play-display">{cfg.headline}</h2>
              <p className="text-sm text-slate-300 font-semibold mt-1">{cfg.sub}</p>
            </div>

            {feedback === 'correct' && typeof points === 'number' && points > 0 && (
              <motion.div
                initial={reducedMotion ? false : { scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.12, type: 'spring', stiffness: 340, damping: 20 }}
                className="flex flex-col items-center gap-3"
              >
                <div className="py-3 px-6 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 inline-block shadow-[0_0_28px_rgba(16,185,129,0.28)]">
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300 flex items-center justify-center gap-1">
                    <Sparkles size={11} aria-hidden="true" /> Pontuação Ganha
                  </span>
                  <span className="text-4xl font-black text-emerald-300 tabular-nums">
                    +<CountUp to={points} /> pts
                  </span>
                </div>

                {fenixRestoredFrom >= 2 && (
                  <div className="px-3 py-1 rounded-full bg-rose-500/20 border border-rose-400/50 text-[11px] font-black text-rose-200">
                    🐦‍🔥 Fênix resgatou seu combo {fenixRestoredFrom}×!
                  </div>
                )}

                {(passivePctBonusTotal > 0 || quantumDuplicated || bigBangBonusPoints > 0 || bombaRelogioBonusPoints > 0 || doubleChoiceActive) && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {doubleChoiceActive && (
                      <span className="px-2.5 py-0.5 rounded-full bg-purple-500/25 border border-purple-300/65 text-[10.5px] font-black text-purple-100">
                        🎯 Dupla Escolha • {doubleChoicePct}% dos pontos
                      </span>
                    )}
                    {bombaRelogioBonusPoints > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-500/25 border border-rose-300/70 text-[10.5px] font-black text-amber-100">
                        💣 Bomba Relógio +{bombaRelogioBonusPoints} pts extras!
                      </span>
                    )}
                    {passivePctBonusTotal > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/55 text-[10.5px] font-black text-amber-200">
                        ✨ Passivos +{passivePctBonusTotal}%
                      </span>
                    )}
                    {quantumDuplicated && (
                      <span className="px-2.5 py-0.5 rounded-full bg-fuchsia-500/25 border border-fuchsia-300/65 text-[10.5px] font-black text-fuchsia-100">
                        🦋 Entidade Quântica 2×!
                      </span>
                    )}
                    {bigBangBonusPoints > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-pink-500/25 border border-pink-300/65 text-[10.5px] font-black text-pink-100">
                        🎇 Big Bang +{bigBangBonusPoints} pts
                      </span>
                    )}
                  </div>
                )}

                <ScoreCalculationBreakdown
                  pointsEarned={points}
                  speedBonus={speedBonus}
                  streakBonus={streakBonus}
                  comboMultiplier={comboMultiplier}
                  burnBonusPct={burnBonusPct}
                  maxBetActive={maxBetActive}
                  maxBetBonusPct={maxBetBonusPct}
                  doubleChoiceActive={doubleChoiceActive}
                  doubleChoicePct={doubleChoicePct}
                  bombaRelogioBonusPoints={bombaRelogioBonusPoints}
                  lightningReflexActive={lightningReflexActive}
                  streakCount={streakCount}
                  compact
                />
              </motion.div>
            )}

            {(feedback === 'wrong' || feedback === 'timeout') && (correctAnswerText || correctAnswerImageUrl) && (
              <motion.div
                initial={reducedMotion ? false : { y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.12 }}
                className="rounded-2xl bg-emerald-500/12 border border-emerald-400/40 p-4 text-left space-y-2"
              >
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 block">
                  ✓ Resposta Correta
                </span>
                {correctAnswerImageUrl && (
                  <div className="inline-flex rounded-xl bg-white p-1.5 border border-white/25">
                    <img
                      src={correctAnswerImageUrl}
                      alt={correctAnswerText || 'Alternativa correta'}
                      className="max-h-28 w-auto max-w-full object-contain rounded-md"
                    />
                  </div>
                )}
                {correctAnswerText && <p className="text-sm font-bold text-white">{correctAnswerText}</p>}
              </motion.div>
            )}

            {explanation && (
              <motion.div
                initial={reducedMotion ? false : { y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.18 }}
                className="rounded-2xl bg-white/[0.06] border border-indigo-400/25 p-4 text-left"
              >
                <span className="text-[10px] font-black uppercase tracking-widest text-indigo-300 block mb-1">
                  💡 Por que essa é a resposta?
                </span>
                <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{explanation}</p>
              </motion.div>
            )}

            {statusNote && (
              <p className="text-[11px] font-bold text-cyan-200 bg-cyan-500/15 border border-cyan-400/35 rounded-xl px-3 py-2">
                {statusNote}
              </p>
            )}

            {manualAdvance && (
              <button
                type="button"
                autoFocus
                onClick={onDismiss}
                className="play-power-sheen w-full py-3.5 px-6 rounded-2xl font-black text-white text-sm flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-95 cursor-pointer"
                style={{ background: cfg.btnBg }}
              >
                <span>{nextLabel}</span>
                <ArrowRight size={18} />
              </button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

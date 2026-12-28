'use client'

import React, { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { CheckCircle2, Flame, Hourglass, LogOut, Swords, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { cn } from '@/lib/utils'

export type DuelHeaderQuestionStatus = 'pending' | 'correct' | 'wrong' | 'shield'

export interface DuelHeaderProfile {
  display_name?: string | null
  level?: number | null
  selected_avatar_url?: string | null
  selected_background_url?: string | null
  selected_border_url?: string | null
  equipped_sticker_urls?: string[]
  equipped_passive_powers?: PassivePowerId[]
}

export interface DuelMatchHeaderProps {
  onBack: () => void
  themeEmoji: string
  themeLabel: string
  difficultyLabel: string
  difficultyClass: string
  myProfile: DuelHeaderProfile | null
  oppProfile: DuelHeaderProfile | null
  fallbackMyName?: string | null
  fallbackOppName?: string | null
  totalPoints: number
  streak: number
  oppTurnDone: boolean
  questionIndex: number
  totalQuestions: number
  questionStatuses: DuelHeaderQuestionStatus[]
}

/** Smoothly counts from the currently displayed value to the new live score. */
const LiveScoreCounter: React.FC<{ to: number; durationMs?: number }> = ({
  to,
  durationMs = 460,
}) => {
  const reducedMotion = useReducedMotion()
  const [val, setVal] = useState(to)
  const displayRef = useRef(to)

  useEffect(() => {
    const from = displayRef.current
    if (reducedMotion || from === to) {
      displayRef.current = to
      setVal(to)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = Math.round(from + (to - from) * eased)
      displayRef.current = next
      setVal(next)
      if (progress < 1) {
        raf = requestAnimationFrame(tick)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [to, durationMs, reducedMotion])

  return <>{val}</>
}

export const DuelMatchHeader: React.FC<DuelMatchHeaderProps> = ({
  onBack,
  themeEmoji,
  themeLabel,
  difficultyLabel,
  difficultyClass,
  myProfile,
  oppProfile,
  fallbackMyName,
  fallbackOppName,
  totalPoints,
  streak,
  oppTurnDone,
  questionIndex,
  totalQuestions,
  questionStatuses,
}) => {
  const reducedMotion = useReducedMotion()
  const myName = myProfile?.display_name || fallbackMyName || 'Você'
  const oppName = oppProfile?.display_name || fallbackOppName || 'Colega'
  const safeTotal = Math.max(1, totalQuestions)

  return (
    <motion.header
      initial={reducedMotion ? false : { opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col gap-2.5 w-full"
    >
      {/* Top Action Strip: Arena Live Kicker (Left) + Prominent Exit Button (Right) */}
      <div className="flex items-center justify-between gap-3 px-1">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/80 border border-white/12 text-[11px] font-black uppercase tracking-[0.16em] text-slate-200 shadow-sm">
          <span className="relative flex h-2 w-2" aria-hidden="true">
            {!reducedMotion && (
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
            )}
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-400" />
          </span>
          <span>Duelo 1×1 • Arena Ao Vivo</span>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="play-power-sheen px-4 py-1.5 sm:px-5 sm:py-2 rounded-xl bg-gradient-to-r from-rose-600 via-rose-500 to-orange-500 hover:from-rose-500 hover:via-rose-400 hover:to-orange-400 border border-rose-300/65 text-xs sm:text-[13px] font-black text-white inline-flex items-center gap-2 cursor-pointer shadow-[0_0_24px_rgba(244,63,94,0.45)] hover:shadow-[0_0_32px_rgba(244,63,94,0.7)] hover:-translate-y-0.5 active:translate-y-0 transition-all shrink-0"
        >
          <LogOut size={14} aria-hidden="true" />
          <span>Sair do Duelo</span>
        </button>
      </div>

      {/* Full-Width Centralized Cinematic VS Duelists Stage */}
      <div className="w-full relative rounded-2xl sm:rounded-3xl border border-white/18 bg-gradient-to-b from-[#152044]/95 via-[#0b1128]/96 to-[#070b1a]/98 shadow-[0_22px_56px_-18px_rgba(0,0,0,0.9),0_0_52px_-20px_rgba(139,92,246,0.48)] overflow-hidden">
        {/* Atmospheric Volumetric Glows & Stadium Grid */}
        <div
          aria-hidden="true"
          className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-12 -top-12 w-72 h-52 rounded-full bg-cyan-500/22 blur-3xl"
        />
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -right-12 -top-12 w-72 h-52 rounded-full blur-3xl transition-colors duration-500',
            oppTurnDone ? 'bg-emerald-500/20' : 'bg-fuchsia-500/22'
          )}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 -top-10 w-64 h-36 rounded-full bg-violet-500/18 blur-2xl"
        />

        {/* Top & Bottom Neon Energy Rails */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-cyan-400/85 via-violet-400/95 to-fuchsia-400/85"
        />
        <div
          aria-hidden="true"
          className="play-duel-header-beam pointer-events-none absolute top-0 left-0 h-[2px] w-1/3 bg-gradient-to-r from-transparent via-white to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 inset-x-0 h-px bg-gradient-to-r from-cyan-400/35 via-violet-400/50 to-fuchsia-400/35"
        />

        {/* Mobile Theme & Difficulty Dock inside top of card */}
        <div className="relative z-10 flex md:hidden items-center justify-center gap-2 px-3 pt-2.5 pb-2 border-b border-white/10">
          <span className="px-2.5 py-0.5 rounded-lg bg-slate-950/70 border border-white/15 text-[11px] font-black text-white inline-flex items-center gap-1">
            <span aria-hidden="true">{themeEmoji}</span>
            <span>{themeLabel}</span>
          </span>
          <span className={cn('px-2.5 py-0.5 rounded-lg border text-[11px] font-black', difficultyClass)}>
            {difficultyLabel}
          </span>
        </div>

        {/* Symmetric 3-Zone Face-Off Grid Covering Full Width */}
        <div className="relative z-10 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-5 px-3.5 py-3 sm:px-6 sm:py-4">
          {/* LEFT POD — CURRENT PLAYER (CYAN) */}
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="relative shrink-0">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-1.5 rounded-[1.35rem] bg-cyan-400/30 blur-md"
              />
              <AvatarComposer
                avatarUrl={myProfile?.selected_avatar_url}
                backgroundUrl={myProfile?.selected_background_url}
                borderUrl={myProfile?.selected_border_url}
                stickerUrls={myProfile?.equipped_sticker_urls}
                passivePowerIds={myProfile?.equipped_passive_powers || []}
                size="md"
                animate={!reducedMotion}
                interactiveGlow
                className="w-14 h-14 sm:w-[72px] sm:h-[72px] lg:w-20 lg:h-20 rounded-2xl sm:rounded-[1.25rem] ring-2 ring-cyan-400/80"
              />
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 z-40 px-2 py-[1.5px] rounded-full bg-cyan-400 text-slate-950 text-[9px] sm:text-[10px] font-black uppercase tracking-wider shadow-[0_2px_12px_rgba(34,211,238,0.7)] whitespace-nowrap">
                Você
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div
                className="text-sm sm:text-base lg:text-lg font-black text-white leading-tight truncate"
                title={myName}
              >
                {myName}
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 mt-1.5 flex-wrap">
                <motion.span
                  key={totalPoints}
                  initial={reducedMotion ? false : { scale: 1.14 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/50 text-xs sm:text-sm font-black text-cyan-200 tabular-nums shadow-[0_0_18px_rgba(34,211,238,0.22)]"
                >
                  <Zap size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                  <span>
                    <LiveScoreCounter to={totalPoints} /> pts
                  </span>
                </motion.span>

                <span className="hidden sm:inline-flex items-center px-2 py-0.5 sm:py-1 rounded-xl bg-white/5 border border-white/12 text-[11px] sm:text-xs font-bold text-slate-300">
                  Nív. {myProfile?.level || 1}
                </span>

                {streak >= 2 && (
                  <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 sm:py-1 rounded-xl bg-orange-500/22 border border-orange-400/50 text-[11px] sm:text-xs font-black text-orange-200 tabular-nums shadow-[0_0_14px_rgba(249,115,22,0.22)]">
                    <Flame size={12} className="text-orange-300" aria-hidden="true" />
                    {streak}x
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* CENTER — THEME/DIFFICULTY PILLS + ANIMATED VS CLASH + PROGRESS */}
          <div className="flex flex-col items-center justify-center px-1 sm:px-4 shrink-0">
            {/* Desktop Theme & Difficulty inside the avatars card */}
            <div className="hidden md:flex items-center justify-center gap-1.5 mb-2">
              <span className="px-2.5 py-0.5 rounded-full bg-slate-950/80 border border-white/15 text-[11px] font-black text-white inline-flex items-center gap-1 whitespace-nowrap shadow-sm">
                <span aria-hidden="true">{themeEmoji}</span>
                <span>{themeLabel}</span>
              </span>
              <span className={cn('px-2.5 py-0.5 rounded-full border text-[11px] font-black whitespace-nowrap', difficultyClass)}>
                {difficultyLabel}
              </span>
            </div>

            <div className="relative flex items-center justify-center">
              <div
                aria-hidden="true"
                className="play-spin-slow pointer-events-none absolute w-14 h-14 sm:w-16 sm:h-16 rounded-full border border-dashed border-violet-400/55"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute w-11 h-11 rounded-full bg-violet-500/40 blur-lg"
              />
              <motion.div
                key={questionIndex}
                initial={reducedMotion ? false : { scale: 0.84, rotate: -6 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 360, damping: 20 }}
                className="relative w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-cyan-400 via-violet-500 to-fuchsia-500 p-[1.5px] shadow-[0_0_26px_rgba(168,85,247,0.58)]"
              >
                <div className="w-full h-full rounded-[14px] bg-slate-950/92 flex flex-col items-center justify-center leading-none">
                  <Swords size={15} className="text-violet-200" aria-hidden="true" />
                  <span className="text-[9px] sm:text-[10px] font-black tracking-widest text-white mt-0.5">
                    VS
                  </span>
                </div>
              </motion.div>
            </div>

            <div className="mt-1.5 flex flex-col items-center gap-1">
              <span className="text-[11px] sm:text-xs font-black tracking-wider text-slate-100 tabular-nums">
                Q{questionIndex + 1}/{safeTotal}
              </span>
              <div
                aria-label={`Progresso: questão ${questionIndex + 1} de ${safeTotal}`}
                className="w-16 sm:w-28 flex items-center gap-1"
              >
                {Array.from({ length: safeTotal }, (_, i) => {
                  const st = questionStatuses[i] || 'pending'
                  const isCur = i === questionIndex
                  return (
                    <span
                      key={i}
                      className={cn(
                        'h-1.5 flex-1 rounded-full transition-colors duration-300',
                        st === 'correct'
                          ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]'
                          : st === 'shield'
                            ? 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.7)]'
                            : st === 'wrong'
                              ? 'bg-rose-500'
                              : isCur
                                ? 'bg-violet-400 animate-pulse'
                                : 'bg-slate-700/80'
                      )}
                    />
                  )
                })}
              </div>
            </div>
          </div>

          {/* RIGHT POD — RIVAL (FUCHSIA / EMERALD) */}
          <div className="flex items-center justify-end gap-3 sm:gap-4 min-w-0 text-right">
            <div className="min-w-0 flex-1">
              <div
                className="text-sm sm:text-base lg:text-lg font-black text-white leading-tight truncate"
                title={oppName}
              >
                {oppName}
              </div>
              <div className="flex items-center justify-end gap-1.5 sm:gap-2 mt-1.5 flex-wrap">
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 sm:py-1 rounded-xl bg-white/5 border border-white/12 text-[11px] sm:text-xs font-bold text-slate-300">
                  Nív. {oppProfile?.level || 1}
                </span>

                {oppTurnDone ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-xs sm:text-sm font-black text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.24)] whitespace-nowrap">
                    <CheckCircle2 size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />
                    <span>Já jogou</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-xl bg-fuchsia-500/18 border border-fuchsia-400/45 text-xs sm:text-sm font-black text-fuchsia-200 whitespace-nowrap">
                    <Hourglass
                      size={12}
                      className={cn('text-fuchsia-300 shrink-0', !reducedMotion && 'animate-pulse')}
                      aria-hidden="true"
                    />
                    <span>Aguardando</span>
                  </span>
                )}
              </div>
            </div>

            <div className="relative shrink-0">
              <div
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute -inset-1.5 rounded-[1.35rem] blur-md transition-colors duration-500',
                  oppTurnDone ? 'bg-emerald-400/30' : 'bg-fuchsia-400/30'
                )}
              />
              <AvatarComposer
                avatarUrl={oppProfile?.selected_avatar_url}
                backgroundUrl={oppProfile?.selected_background_url}
                borderUrl={oppProfile?.selected_border_url}
                stickerUrls={oppProfile?.equipped_sticker_urls}
                passivePowerIds={oppProfile?.equipped_passive_powers || []}
                size="md"
                animate={!reducedMotion}
                interactiveGlow
                className={cn(
                  'w-14 h-14 sm:w-[72px] sm:h-[72px] lg:w-20 lg:h-20 rounded-2xl sm:rounded-[1.25rem] ring-2 transition-colors duration-500',
                  oppTurnDone ? 'ring-emerald-400/80' : 'ring-fuchsia-400/80'
                )}
              />
              <span
                className={cn(
                  'absolute -bottom-1.5 left-1/2 -translate-x-1/2 z-40 px-2 py-[1.5px] rounded-full text-[9px] sm:text-[10px] font-black uppercase tracking-wider shadow-md whitespace-nowrap',
                  oppTurnDone
                    ? 'bg-emerald-400 text-slate-950 shadow-[0_2px_12px_rgba(52,211,153,0.6)]'
                    : 'bg-fuchsia-500 text-white shadow-[0_2px_12px_rgba(217,70,239,0.6)]'
                )}
              >
                Rival
              </span>
            </div>
          </div>
        </div>
      </div>
    </motion.header>
  )
}

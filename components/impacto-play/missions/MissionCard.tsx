'use client'

import React from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Clock, Coins, Gift, Zap } from 'lucide-react'
import {
  getMissionActionTarget,
  getMissionCycleInfo,
  getMissionDifficultyMeta,
  getMissionGameMeta,
  getMissionProgressState,
  getMissionTypeMeta,
  type MissionLike,
} from '@/lib/impacto-play/missionUtils'
import { cn } from '@/lib/utils'

interface MissionCardProps {
  mission: MissionLike
  isReadOnly?: boolean
  isMirrorSession?: boolean
  claiming?: boolean
  showGameBadge?: boolean
  showActionLink?: boolean
  withAlunoParam?: (href: string) => string
  onClaim: (missionId: string) => void
}

export const MissionCard: React.FC<MissionCardProps> = ({
  mission,
  isReadOnly = false,
  isMirrorSession = false,
  claiming = false,
  showGameBadge = true,
  showActionLink = true,
  withAlunoParam = href => href,
  onClaim,
}) => {
  const reducedMotion = useReducedMotion()
  const state = getMissionProgressState(mission)
  const typeMeta = getMissionTypeMeta(mission.type)
  const gameMeta = getMissionGameMeta(mission.game_id)
  const diffMeta = getMissionDifficultyMeta(mission.difficulty_tier, mission.type)
  const cycleInfo = getMissionCycleInfo(mission.type)
  const actionTarget = getMissionActionTarget(mission)

  const variant: 'claimable' | 'active' | 'claimed' = state.claimed
    ? 'claimed'
    : state.claimable
      ? 'claimable'
      : 'active'
  const canClaim = variant === 'claimable' && !isReadOnly && !isMirrorSession

  return (
    <motion.article
      layout={!reducedMotion}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className={cn(
        'rounded-2xl sm:rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 border transition-all relative overflow-hidden',
        variant === 'claimable'
          ? 'bg-gradient-to-br from-emerald-500/20 via-cyan-500/12 to-slate-950/92 border-emerald-400/60 shadow-[0_14px_38px_-14px_rgba(16,185,129,0.55)]'
          : variant === 'claimed'
            ? 'play-subcard border-emerald-400/18 opacity-80'
            : 'play-card play-card-hover border-white/12'
      )}
    >
      <div className="space-y-2.5">
        {/* Header: Type + Game + Rewards */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={cn(
                'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wider',
                typeMeta.badgeClass
              )}
            >
              <span aria-hidden="true">{typeMeta.emoji}</span>
              <span>{typeMeta.label}</span>
            </span>

            {showGameBadge && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-black',
                  gameMeta.badgeClass
                )}
              >
                <span aria-hidden="true">{gameMeta.emoji}</span>
                <span>{gameMeta.shortLabel}</span>
              </span>
            )}

            {mission.type !== 'epic' && (
              <span
                className={cn(
                  'inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-black',
                  diffMeta.badgeClass
                )}
              >
                {diffMeta.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-[11px] font-black tabular-nums">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
              <Zap size={11} aria-hidden="true" /> +{Number(mission.reward_xp || 0).toLocaleString('pt-BR')} XP
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200">
              <Coins size={11} aria-hidden="true" /> +{Number(mission.reward_coins || 0).toLocaleString('pt-BR')}
            </span>
          </div>
        </div>

        {/* Title & Description */}
        <div className="space-y-1">
          <h3 className="text-[15px] sm:text-base font-black text-white play-card-title leading-snug">
            {mission.title}
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed play-card-desc">{mission.description}</p>
        </div>
      </div>

      {/* Progress + Action */}
      <div className="space-y-3 pt-1">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <div className="flex-1 h-2.5 bg-slate-950/85 border border-white/10 rounded-full overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-500',
                  variant === 'claimable'
                    ? 'bg-gradient-to-r from-emerald-400 via-cyan-300 to-teal-400'
                    : variant === 'claimed'
                      ? 'bg-emerald-500/70'
                      : state.pct >= 50
                        ? 'bg-gradient-to-r from-cyan-400 to-violet-400'
                        : 'bg-gradient-to-r from-violet-500 to-fuchsia-400'
                )}
                style={{ width: `${Math.max(state.pct > 0 ? 5 : 0, state.pct)}%` }}
              />
            </div>
            <span
              className={cn(
                'text-xs font-black tabular-nums shrink-0',
                variant === 'claimable'
                  ? 'text-emerald-300'
                  : variant === 'claimed'
                    ? 'text-emerald-300/80'
                    : 'text-slate-100'
              )}
            >
              {state.current.toLocaleString('pt-BR')}/{state.target.toLocaleString('pt-BR')}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-400">
            <span className="inline-flex items-center gap-1" title={cycleInfo.label}>
              <Clock size={10} aria-hidden="true" />
              <span>{cycleInfo.shortLabel}</span>
            </span>
            <span className="tabular-nums">{state.pct}%</span>
          </div>
        </div>

        {variant === 'claimed' ? (
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-300/90">
            <CheckCircle2 size={14} aria-hidden="true" />
            <span>Recompensa Resgatada</span>
          </div>
        ) : canClaim ? (
          <button
            type="button"
            disabled={claiming}
            onClick={() => onClaim(mission.id)}
            className="play-power-sheen w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-teal-300 hover:brightness-110 text-slate-950 font-black text-xs inline-flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 cursor-pointer disabled:opacity-60 transition-all"
          >
            <Gift size={15} aria-hidden="true" />
            <span>{claiming ? 'Resgatando...' : 'RESGATAR RECOMPENSA'}</span>
          </button>
        ) : variant === 'claimable' && (isReadOnly || isMirrorSession) ? (
          <div className="text-[11px] font-bold text-emerald-200/80">
            Pronta para o aluno resgatar
          </div>
        ) : showActionLink && !isReadOnly && !isMirrorSession ? (
          <Link
            href={withAlunoParam(actionTarget.path)}
            className="inline-flex items-center justify-between w-full px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-cyan-400/35 text-[11px] font-black text-slate-200 hover:text-white transition-colors"
          >
            <span>{actionTarget.label}</span>
            <ArrowRight size={13} className="text-cyan-300" aria-hidden="true" />
          </Link>
        ) : null}
      </div>
    </motion.article>
  )
}

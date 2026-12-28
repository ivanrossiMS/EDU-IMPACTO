'use client'

import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Crown, Flame, Shield, Swords, Users, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { FormattedCounter } from './FormattedCounter'
import type { ClassRankingEntry, RankingSort } from './types'
import { cn } from '@/lib/utils'

interface ClassBattleViewProps {
  classRankings: ClassRankingEntry[]
  sortBy: RankingSort
}

export const ClassBattleView: React.FC<ClassBattleViewProps> = ({ classRankings, sortBy }) => {
  const reducedMotion = useReducedMotion()

  if (classRankings.length === 0) {
    return (
      <section aria-labelledby="class-battle-title" className="play-card rounded-3xl p-12 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center mx-auto text-violet-300">
          <Shield size={28} aria-hidden="true" />
        </div>
        <h2 id="class-battle-title" className="text-lg font-black text-white play-display">
          Batalha das Turmas
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
          Assim que os estudantes pontuarem com suas turmas vinculadas, o placar coletivo entre salas aparecerá aqui!
        </p>
      </section>
    )
  }

  const maxMetric = Math.max(
    1,
    ...classRankings.map(c =>
      sortBy === 'wins' ? c.totalWins : sortBy === 'streak' ? c.bestStreak : c.totalXp
    )
  )

  return (
    <section aria-labelledby="class-battle-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="class-battle-title" className="text-lg font-black text-white play-display flex items-center gap-2">
          <Shield size={18} className="text-violet-400" aria-hidden="true" />
          <span>Batalha das Turmas ({classRankings.length})</span>
        </h2>
        <span className="text-xs font-semibold text-slate-300">
          Pontuação somada de todos os estudantes ativos da turma
        </span>
      </div>

      <ol aria-label="Ranking das turmas da escola" className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
        {classRankings.map((c, idx) => {
          const metricVal =
            sortBy === 'wins' ? c.totalWins : sortBy === 'streak' ? c.bestStreak : c.totalXp
          const metricLabel =
            sortBy === 'wins'
              ? `${c.totalWins} ${c.totalWins === 1 ? 'vitória' : 'vitórias'}`
              : sortBy === 'streak'
                ? `${c.bestStreak} dias (recorde)`
                : `${c.totalXp.toLocaleString('pt-BR')} XP`
          const pct = Math.max(6, Math.round((metricVal / maxMetric) * 100))

          const medal = c.position === 1 ? '🥇' : c.position === 2 ? '🥈' : c.position === 3 ? '🥉' : `#${c.position}`

          return (
            <motion.li
              key={c.turma}
              initial={reducedMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: Math.min(idx * 0.05, 0.3) }}
              className={cn(
                'play-card rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 border space-y-3 sm:space-y-4 relative overflow-hidden',
                c.position === 1
                  ? 'border-amber-400/50 bg-gradient-to-br from-amber-500/12 to-slate-950/90'
                  : c.isMyTurma
                    ? 'border-violet-400/50'
                    : 'border-white/12'
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      'w-11 h-11 rounded-2xl border flex items-center justify-center font-black text-base shrink-0',
                      c.position <= 3
                        ? 'bg-slate-950/85 border-amber-400/35 text-xl'
                        : 'bg-white/5 border-white/12 text-slate-300 text-sm'
                    )}
                  >
                    {medal}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-black text-white play-display truncate">{c.turma}</h3>
                      {c.isMyTurma && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-500/25 border border-violet-300/50 text-violet-100 text-[10px] font-black uppercase">
                          Sua Turma
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-slate-300 mt-0.5 flex items-center gap-2">
                      {c.serie && <span>{c.serie} •</span>}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Users size={11} className="text-cyan-300" aria-hidden="true" />
                        {c.playerCount} {c.playerCount === 1 ? 'jogador' : 'jogadores'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-base sm:text-lg font-black text-cyan-300 tabular-nums">
                    {metricLabel}
                  </div>
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    Média: <FormattedCounter value={c.avgXp} suffix=" XP" />
                  </div>
                </div>
              </div>

              {/* Relative Power Bar */}
              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-slate-950/85 border border-white/10 overflow-hidden">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all',
                      c.position === 1
                        ? 'bg-gradient-to-r from-amber-400 via-orange-400 to-pink-500'
                        : 'bg-gradient-to-r from-violet-500 to-cyan-400'
                    )}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              {/* Class Telemetry + MVP */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/10">
                <div className="flex items-center gap-3 text-xs font-bold text-slate-300 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Zap size={12} className="text-cyan-300" aria-hidden="true" />
                    {c.totalXp.toLocaleString('pt-BR')} XP
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Swords size={12} className="text-rose-300" aria-hidden="true" />
                    {c.totalWins}V
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Flame size={12} className="text-orange-400" aria-hidden="true" />
                    {c.bestStreak}d
                  </span>
                </div>

                {c.mvp && (
                  <div className="flex items-center gap-2 bg-slate-950/75 border border-white/12 rounded-xl px-2.5 py-1.5 max-w-full">
                    <AvatarComposer
                      avatarUrl={c.mvp.selected_avatar_url}
                      backgroundUrl={c.mvp.selected_background_url}
                      borderUrl={c.mvp.selected_border_url}
                      stickerUrls={c.mvp.equipped_sticker_urls}
                      passivePowerIds={c.mvp.equipped_passive_powers || []}
                      size="xs"
                      animate={false}
                      className="w-7 h-7 rounded-lg"
                    />
                    <div className="min-w-0">
                      <div className="text-[9px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                        <Crown size={9} aria-hidden="true" /> MVP da Turma
                      </div>
                      <div className="text-[11px] font-bold text-white truncate max-w-[140px]">
                        {c.mvp.display_name}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </motion.li>
          )
        })}
      </ol>
    </section>
  )
}

'use client'

import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { CheckCircle2, Crown, Flame, Shield, Sparkles, Swords, Trophy, Users, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { FormattedCounter } from './FormattedCounter'
import {
  abbreviatePlayerName,
  getFirstName,
  type ClassRankingEntry,
  type RankingGameFilter,
  type RankingSort,
} from './types'
import { cn } from '@/lib/utils'

interface ClassBattleViewProps {
  classRankings: ClassRankingEntry[]
  sortBy: RankingSort
  gameFilter?: RankingGameFilter
  searchQuery?: string
}

const CLASS_PODIUM_SLOTS = [
  {
    rank: 2,
    sourceIndex: 1,
    medal: '🥈',
    shortLabel: '2º',
    fullLabel: '2º LUGAR',
    pedestalHeight: 'min-h-[96px] sm:min-h-[128px]',
    pedestalSurface:
      'bg-gradient-to-b from-slate-300/16 via-cyan-500/[0.06] to-slate-950/90 border-t-2 border-x border-b border-t-slate-300/60 border-x-slate-300/20 border-b-white/10',
    rankPillClass: 'bg-gradient-to-br from-slate-100 to-cyan-300 text-slate-950 border-white/60',
    metricClass: 'text-cyan-300',
    glowClass: 'bg-cyan-400/18',
    ringClass: 'ring-slate-300/40',
    avatarSizeClass: 'w-14 h-14 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-2xl sm:rounded-3xl',
    delay: 0.06,
  },
  {
    rank: 1,
    sourceIndex: 0,
    medal: '🥇',
    shortLabel: '1º',
    fullLabel: '1º LUGAR',
    pedestalHeight: 'min-h-[120px] sm:min-h-[158px]',
    pedestalSurface:
      'bg-gradient-to-b from-amber-400/22 via-amber-500/[0.08] to-slate-950/95 border-t-2 border-x border-b border-t-amber-300/80 border-x-amber-400/25 border-b-white/12 shadow-[0_0_48px_-16px_rgba(251,191,36,0.45)]',
    rankPillClass: 'bg-gradient-to-br from-amber-300 via-yellow-300 to-orange-500 text-slate-950 border-amber-100/70',
    metricClass: 'text-amber-300',
    glowClass: 'bg-amber-400/24',
    ringClass: 'ring-amber-400/60',
    avatarSizeClass: 'w-[70px] h-[70px] sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-2xl sm:rounded-[1.75rem]',
    delay: 0,
  },
  {
    rank: 3,
    sourceIndex: 2,
    medal: '🥉',
    shortLabel: '3º',
    fullLabel: '3º LUGAR',
    pedestalHeight: 'min-h-[82px] sm:min-h-[108px]',
    pedestalSurface:
      'bg-gradient-to-b from-orange-400/16 via-amber-700/[0.07] to-slate-950/90 border-t-2 border-x border-b border-t-orange-400/60 border-x-orange-400/20 border-b-white/10',
    rankPillClass: 'bg-gradient-to-br from-orange-300 to-amber-600 text-slate-950 border-orange-200/50',
    metricClass: 'text-orange-300',
    glowClass: 'bg-orange-400/18',
    ringClass: 'ring-orange-400/40',
    avatarSizeClass: 'w-14 h-14 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-2xl sm:rounded-3xl',
    delay: 0.12,
  },
] as const

function getClassMetricNumericValue(c: ClassRankingEntry, sortBy: RankingSort): number {
  if (sortBy === 'wins') return c.totalWins
  if (sortBy === 'kills') return c.totalEliminations || 0
  if (sortBy === 'mass') return c.bestMass || 0
  if (sortBy === 'correct') return c.totalCorrect || 0
  if (sortBy === 'matches') return c.totalMatches || 0
  if (sortBy === 'streak') return c.bestStreak
  return c.totalXp
}

function getClassPrimaryMetric(c: ClassRankingEntry, sortBy: RankingSort) {
  if (sortBy === 'wins') {
    return {
      value: c.totalWins,
      unit: c.totalWins === 1 ? 'vitória' : 'vitórias',
      label: `${c.totalWins.toLocaleString('pt-BR')} ${c.totalWins === 1 ? 'vitória' : 'vitórias'}`,
    }
  }
  if (sortBy === 'kills') {
    const k = c.totalEliminations || 0
    return {
      value: k,
      unit: k === 1 ? 'abate' : 'abates',
      label: `${k.toLocaleString('pt-BR')} ${k === 1 ? 'abate' : 'abates'}`,
    }
  }
  if (sortBy === 'mass') {
    const m = c.bestMass || 0
    return {
      value: m,
      unit: 'massa máx',
      label: `${m.toLocaleString('pt-BR')} massa`,
    }
  }
  if (sortBy === 'correct') {
    const cor = c.totalCorrect || 0
    return {
      value: cor,
      unit: cor === 1 ? 'acerto' : 'acertos',
      label: `${cor.toLocaleString('pt-BR')} ${cor === 1 ? 'acerto' : 'acertos'}`,
    }
  }
  if (sortBy === 'matches') {
    const mt = c.totalMatches || 0
    return {
      value: mt,
      unit: mt === 1 ? 'partida' : 'partidas',
      label: `${mt.toLocaleString('pt-BR')} ${mt === 1 ? 'partida' : 'partidas'}`,
    }
  }
  if (sortBy === 'streak') {
    return {
      value: c.bestStreak,
      unit: c.bestStreak === 1 ? 'dia' : 'dias',
      label: `${c.bestStreak} ${c.bestStreak === 1 ? 'dia' : 'dias'} (recorde)`,
    }
  }
  return {
    value: c.totalXp,
    unit: 'XP',
    label: `${c.totalXp.toLocaleString('pt-BR')} XP`,
  }
}

export const ClassBattleView: React.FC<ClassBattleViewProps> = ({
  classRankings,
  sortBy,
  gameFilter = 'all',
  searchQuery = '',
}) => {
  const reducedMotion = useReducedMotion()

  if (classRankings.length === 0) {
    return (
      <section aria-labelledby="class-battle-title" className="play-card rounded-3xl p-10 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center mx-auto text-violet-300">
          <Shield size={28} aria-hidden="true" />
        </div>
        <h2 id="class-battle-title" className="text-lg font-black text-white play-display">
          Batalha das Turmas
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
          {searchQuery.trim()
            ? `Nenhuma turma encontrada para "${searchQuery}".`
            : gameFilter === 'snake'
              ? 'Assim que os estudantes participarem de partidas no IMPACTO - Snake com suas turmas vinculadas, o placar coletivo aparecerá aqui!'
              : 'Assim que os estudantes pontuarem com suas turmas vinculadas, o placar coletivo entre salas aparecerá aqui!'}
        </p>
      </section>
    )
  }

  const maxMetric = Math.max(
    1,
    ...classRankings.map(c => getClassMetricNumericValue(c, sortBy))
  )

  const top3 = classRankings.slice(0, 3)

  return (
    <div className="space-y-6">
      {/* Top 3 Podium das Turmas (hidden when searching) */}
      {!searchQuery.trim() && (
        <section aria-labelledby="class-podium-title" className="space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2
              id="class-podium-title"
              className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2 text-balance"
            >
              <Trophy size={17} className="text-amber-400 shrink-0" aria-hidden="true" />
              <span>Pódio das Turmas</span>
            </h2>
            <span className="text-[11px] sm:text-xs font-medium text-slate-400">
              {gameFilter === 'snake'
                ? 'Soma dos alunos no Snake'
                : gameFilter === 'quiz'
                  ? 'Soma dos alunos no Quiz'
                  : 'Soma dos alunos ativos'}
            </span>
          </div>

          <div className="play-card rounded-2xl sm:rounded-3xl p-2.5 pt-4 sm:p-6 sm:pt-7 border border-white/12 relative overflow-hidden">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-12 top-0 h-32 bg-gradient-to-b from-cyan-400/[0.06] via-amber-400/[0.05] to-transparent blur-2xl"
            />

            <div className="relative z-10 grid grid-cols-3 gap-1.5 sm:gap-4 lg:gap-5 items-end">
              {CLASS_PODIUM_SLOTS.map(slot => {
                const entry = top3[slot.sourceIndex]
                const isChampion = slot.rank === 1

                if (!entry) {
                  return (
                    <div
                      key={`empty-class-slot-${slot.rank}`}
                      className="flex flex-col items-center justify-end min-w-0"
                    >
                      <div className="flex flex-col items-center pb-2 sm:pb-3 px-1 text-center">
                        <div
                          className={cn(
                            'border border-dashed border-white/20 bg-white/[0.025] flex items-center justify-center text-slate-500',
                            slot.avatarSizeClass
                          )}
                        >
                          <Sparkles size={18} className="text-slate-500/70" aria-hidden="true" />
                        </div>
                        <span className="-mt-2.5 relative z-10 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-slate-900 border border-white/20 text-[10px] sm:text-xs font-black text-slate-300 flex items-center justify-center tabular-nums">
                          {slot.rank}
                        </span>
                        <div className="mt-1.5 text-[11px] sm:text-xs font-bold text-slate-400">
                          Sem turma
                        </div>
                      </div>
                      <div
                        className={cn(
                          'w-full rounded-t-xl sm:rounded-t-2xl rounded-b-lg sm:rounded-b-xl border border-dashed border-white/14 bg-white/[0.02] flex flex-col items-center justify-center p-2 text-center',
                          slot.pedestalHeight
                        )}
                      >
                        <span className="text-[10px] font-black uppercase text-slate-500">
                          {slot.shortLabel} lugar
                        </span>
                      </div>
                    </div>
                  )
                }

                const metric = getClassPrimaryMetric(entry, sortBy)

                return (
                  <motion.div
                    key={entry.turma}
                    initial={reducedMotion ? false : { opacity: 0, y: 16, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.4, delay: slot.delay, ease: 'easeOut' }}
                    className="flex flex-col items-center justify-end text-center min-w-0"
                  >
                    {/* Upper MVP/Class Crest Stage */}
                    <div className="relative w-full flex flex-col items-center pb-2 sm:pb-3 px-0.5 sm:px-2">
                      <div
                        aria-hidden="true"
                        className={cn(
                          'pointer-events-none absolute top-2 rounded-full blur-xl opacity-75',
                          isChampion ? 'w-20 h-20 sm:w-32 sm:h-32' : 'w-16 h-16 sm:w-24 sm:h-24',
                          slot.glowClass
                        )}
                      />

                      {isChampion && (
                        <div
                          aria-hidden="true"
                          className={cn(
                            'relative z-20 -mb-2 w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-slate-950 flex items-center justify-center shadow-[0_0_18px_rgba(251,191,36,0.75)]',
                            !reducedMotion && 'play-crown-float'
                          )}
                        >
                          <Crown size={12} className="text-slate-950 sm:w-4 sm:h-4" strokeWidth={2.6} />
                        </div>
                      )}

                      <div className="relative z-10">
                        {entry.mvp ? (
                          <AvatarComposer
                            avatarUrl={entry.mvp.selected_avatar_url}
                            backgroundUrl={entry.mvp.selected_background_url}
                            borderUrl={entry.mvp.selected_border_url}
                            stickerUrls={entry.mvp.equipped_sticker_urls}
                            passivePowerIds={entry.mvp.equipped_passive_powers || []}
                            size="sm"
                            isFloating={isChampion}
                            interactiveGlow
                            className={cn('ring-2', slot.ringClass, slot.avatarSizeClass)}
                          />
                        ) : (
                          <div
                            className={cn(
                              'bg-slate-900/90 border border-white/15 ring-2 flex items-center justify-center',
                              slot.ringClass,
                              slot.avatarSizeClass
                            )}
                          >
                            <Shield size={24} className="text-cyan-300" aria-hidden="true" />
                          </div>
                        )}
                      </div>

                      {/* Rank Medallion */}
                      <span
                        className={cn(
                          '-mt-2.5 sm:-mt-3 relative z-20 rounded-full border-2 font-black flex items-center justify-center shadow-md tabular-nums',
                          isChampion ? 'w-6 h-6 sm:w-7 sm:h-7 text-[11px] sm:text-xs' : 'w-5 h-5 sm:w-6 sm:h-6 text-[10px] sm:text-[11px]',
                          slot.rankPillClass
                        )}
                      >
                        {slot.rank}
                      </span>

                      {/* Turma Identity */}
                      <div className="mt-1.5 sm:mt-2 w-full min-w-0 space-y-0.5 px-0.5">
                        <div
                          className={cn(
                            'font-black text-white play-display leading-tight line-clamp-2 sm:line-clamp-1',
                            isChampion ? 'text-[11px] sm:text-sm md:text-base' : 'text-[11px] sm:text-xs md:text-sm'
                          )}
                          title={entry.turma}
                        >
                          {entry.turma}
                        </div>
                        <p className="text-[9px] sm:text-[11px] font-medium text-slate-400 truncate tabular-nums">
                          {entry.playerCount} {entry.playerCount === 1 ? 'aluno' : 'alunos'}
                        </p>
                        {entry.isMyTurma && (
                          <span className="inline-block px-1.5 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/45 text-violet-200 text-[9px] font-black uppercase">
                            Sua Turma
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Stepped Pedestal */}
                    <div
                      className={cn(
                        'w-full rounded-t-xl sm:rounded-t-2xl rounded-b-lg sm:rounded-b-xl px-1.5 py-2.5 sm:px-3.5 sm:py-3.5 flex flex-col items-center justify-between gap-1.5',
                        slot.pedestalHeight,
                        slot.pedestalSurface,
                        isChampion && 'play-power-sheen'
                      )}
                    >
                      <div className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300">
                        <span aria-hidden="true">{slot.medal}</span>
                        <span className="sm:hidden">{slot.shortLabel}</span>
                        <span className="hidden sm:inline">{slot.fullLabel}</span>
                      </div>

                      <div className="my-auto py-0.5 flex flex-wrap items-baseline justify-center gap-x-1 gap-y-0.5">
                        <span
                          className={cn(
                            'font-black play-display leading-none tabular-nums',
                            isChampion ? 'text-sm sm:text-xl md:text-2xl' : 'text-[13px] sm:text-lg md:text-xl',
                            slot.metricClass
                          )}
                        >
                          <FormattedCounter value={metric.value} />
                        </span>
                        <span className="text-[9px] sm:text-[11px] font-bold text-slate-300/80 uppercase tracking-wide leading-none">
                          {metric.unit}
                        </span>
                      </div>

                      <div className="w-full pt-1.5 border-t border-white/[0.07]">
                        {/* Mobile compact info */}
                        <div className="flex sm:hidden items-center justify-center gap-1 text-[9px] font-bold text-slate-300 truncate tabular-nums">
                          {entry.mvp ? (
                            <span className="truncate">MVP: {getFirstName(entry.mvp.display_name)}</span>
                          ) : (
                            <span>Méd. {entry.avgXp.toLocaleString('pt-BR')}</span>
                          )}
                        </div>

                        {/* Desktop info */}
                        <div className="hidden sm:flex items-center justify-center gap-1.5 flex-wrap text-[10px] font-bold text-slate-300 tabular-nums">
                          <span className="px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/10">
                            Méd. {entry.avgXp.toLocaleString('pt-BR')} XP
                          </span>
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/10">
                            <Swords size={10} className="text-rose-300" aria-hidden="true" />
                            {entry.totalWins}V
                          </span>
                          {entry.mvp && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-amber-500/12 border border-amber-400/25 text-amber-200">
                              <Crown size={10} aria-hidden="true" />
                              {getFirstName(entry.mvp.display_name)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Full Class Battle List */}
      <section aria-labelledby="class-battle-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="class-battle-title" className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
            <Shield size={17} className="text-violet-400 shrink-0" aria-hidden="true" />
            <span>Classificação das Turmas ({classRankings.length})</span>
          </h2>
          <span className="text-xs font-medium text-slate-400">
            Comparativo completo com MVP de cada sala
          </span>
        </div>

        <ol aria-label="Ranking das turmas da escola" className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {classRankings.map((c, idx) => {
            const metric = getClassPrimaryMetric(c, sortBy)
            const metricVal = getClassMetricNumericValue(c, sortBy)
            const pct = Math.max(6, Math.round((metricVal / maxMetric) * 100))
            const medal = c.position === 1 ? '🥇' : c.position === 2 ? '🥈' : c.position === 3 ? '🥉' : `#${c.position}`

            return (
              <motion.li
                key={c.turma}
                initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(idx * 0.04, 0.25) }}
                className={cn(
                  'play-card rounded-2xl p-3.5 sm:p-4 border space-y-3 relative overflow-hidden',
                  c.position === 1
                    ? 'border-amber-400/45 bg-gradient-to-br from-amber-500/10 to-slate-950/90'
                    : c.isMyTurma
                      ? 'border-violet-400/45'
                      : 'border-white/12'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl border flex items-center justify-center font-black shrink-0',
                        c.position <= 3
                          ? 'bg-slate-950/85 border-amber-400/35 text-lg'
                          : 'bg-white/5 border-white/12 text-slate-300 text-xs'
                      )}
                    >
                      {medal}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-sm sm:text-base font-black text-white play-display truncate">{c.turma}</h3>
                        {c.isMyTurma && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-500/25 border border-violet-300/45 text-violet-100 text-[9px] font-black uppercase">
                            Sua Turma
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-medium text-slate-400 mt-0.5 flex items-center gap-1.5">
                        {c.serie && <span>{c.serie} •</span>}
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Users size={11} className="text-cyan-300" aria-hidden="true" />
                          {c.playerCount} {c.playerCount === 1 ? 'jogador' : 'jogadores'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm sm:text-base font-black text-cyan-300 tabular-nums">
                      {metric.label}
                    </div>
                    <div className="text-[10px] text-slate-400 tabular-nums">
                      Média: <FormattedCounter value={c.avgXp} suffix=" XP" />
                    </div>
                  </div>
                </div>

                {/* Relative Power Bar */}
                <div className="h-2 w-full rounded-full bg-slate-950/85 border border-white/10 overflow-hidden">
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

                {/* Class Telemetry + MVP */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/8">
                  <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-bold text-slate-300 tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Zap size={11} className="text-cyan-300" aria-hidden="true" />
                      {c.totalXp.toLocaleString('pt-BR')} XP
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Swords size={11} className="text-rose-300" aria-hidden="true" />
                      {c.totalWins}V
                    </span>
                    {gameFilter === 'snake' ? (
                      <span className="inline-flex items-center gap-1 text-orange-300">
                        <Flame size={11} className="text-orange-400" aria-hidden="true" />
                        {(c.totalEliminations || 0).toLocaleString('pt-BR')} abates
                      </span>
                    ) : gameFilter === 'quiz' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300">
                        <CheckCircle2 size={11} className="text-emerald-400" aria-hidden="true" />
                        {(c.totalCorrect || 0).toLocaleString('pt-BR')} acertos
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Flame size={11} className="text-orange-400" aria-hidden="true" />
                        {c.bestStreak}d
                      </span>
                    )}
                  </div>

                  {c.mvp && (
                    <div className="flex items-center gap-2 bg-slate-950/75 border border-white/10 rounded-xl px-2 py-1 max-w-full">
                      <AvatarComposer
                        avatarUrl={c.mvp.selected_avatar_url}
                        backgroundUrl={c.mvp.selected_background_url}
                        borderUrl={c.mvp.selected_border_url}
                        stickerUrls={c.mvp.equipped_sticker_urls}
                        passivePowerIds={c.mvp.equipped_passive_powers || []}
                        size="xs"
                        animate={false}
                        className="w-6 h-6 rounded-md"
                      />
                      <div className="min-w-0">
                        <div className="text-[9px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-0.5 leading-none">
                          <Crown size={8} aria-hidden="true" /> MVP
                        </div>
                        <div
                          className="text-[11px] font-bold text-white truncate max-w-[130px] leading-tight mt-0.5"
                          title={c.mvp.display_name}
                        >
                          {abbreviatePlayerName(c.mvp.display_name, 18)}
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
    </div>
  )
}

'use client'

import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Award,
  BarChart3,
  Clock,
  Flame,
  Shield,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Tv,
  Users,
  Zap,
} from 'lucide-react'
import type {
  UnifiedHistoryMode,
  UnifiedHistoryStats,
} from '@/lib/impacto-play/unifiedHistory'
import { PLAY_POWERS, PLAY_THEMES } from '@/lib/impacto-play/types'

interface HistoryStatsDashboardProps {
  stats: UnifiedHistoryStats
  isStaff?: boolean
  onFilterMode?: (mode: UnifiedHistoryMode) => void
}

const MODE_CARDS: Array<{
  mode: UnifiedHistoryMode
  label: string
  short: string
  icon: React.ReactNode
  accent: string
  bar: string
}> = [
  {
    mode: 'solo',
    label: 'Treino Solo',
    short: 'Solo',
    icon: <Zap size={16} aria-hidden="true" />,
    accent: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/12',
    bar: 'from-cyan-400 to-sky-500',
  },
  {
    mode: 'challenge',
    label: 'Duelos 1v1 (Turnos)',
    short: 'Duelos 1v1',
    icon: <Swords size={16} aria-hidden="true" />,
    accent: 'text-rose-300 border-rose-400/35 bg-rose-500/12',
    bar: 'from-rose-400 to-orange-500',
  },
  {
    mode: '1v1',
    label: 'Salas Ao Vivo 1v1',
    short: 'Sala 1v1',
    icon: <Swords size={16} aria-hidden="true" />,
    accent: 'text-fuchsia-300 border-fuchsia-400/35 bg-fuchsia-500/12',
    bar: 'from-fuchsia-400 to-pink-500',
  },
  {
    mode: '2v2',
    label: 'Salas Ao Vivo 2v2',
    short: 'Sala 2v2',
    icon: <Users size={16} aria-hidden="true" />,
    accent: 'text-indigo-300 border-indigo-400/35 bg-indigo-500/12',
    bar: 'from-indigo-400 to-violet-500',
  },
  {
    mode: 'classroom',
    label: 'Arena Kahoot (Turma)',
    short: 'Arena Turma',
    icon: <Tv size={16} aria-hidden="true" />,
    accent: 'text-violet-300 border-violet-400/35 bg-violet-500/12',
    bar: 'from-violet-400 to-purple-500',
  },
]

export function HistoryStatsDashboard({
  stats,
  isStaff = false,
  onFilterMode,
}: HistoryStatsDashboardProps) {
  const reducedMotion = useReducedMotion()

  const competitiveTotal = stats.winsCount + stats.drawsCount + stats.lossesCount
  const winBarPct =
    competitiveTotal > 0 ? Math.round((stats.winsCount / competitiveTotal) * 100) : 0
  const drawBarPct =
    competitiveTotal > 0 ? Math.round((stats.drawsCount / competitiveTotal) * 100) : 0
  const lossBarPct = Math.max(0, 100 - winBarPct - drawBarPct)

  const maxPowerCount = Math.max(1, ...stats.powersUsage.map(p => p.count))

  if (stats.totalMatches === 0) {
    return (
      <div className="play-card rounded-3xl p-12 text-center space-y-3 border border-white/12">
        <div className="text-4xl">📊</div>
        <h2 className="text-lg font-black text-white play-display">
          Ainda não há estatísticas suficientes
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
          Assim que partidas forem concluídas em qualquer modo (Solo, Duelos ou Salas Ao Vivo), o painel completo de desempenho aparecerá aqui.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {/* Row 1: Trend + Competitive Ratio */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent Performance Trend */}
        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="lg:col-span-2 play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-white/12"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
                <TrendingUp size={18} className="text-cyan-400" aria-hidden="true" />
                Evolução de Precisão (Últimas Partidas)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Percentual de acertos em cada partida concluída recentemente
              </p>
            </div>
            <span className="px-3 py-1 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-xs font-black text-cyan-200 tabular-nums">
              Média geral: {stats.overallAccuracyPct}%
            </span>
          </div>

          {stats.recentTrend.length === 0 ? (
            <div className="h-40 rounded-2xl play-subcard flex items-center justify-center text-xs text-slate-400">
              Sem partidas concluídas com respostas registradas ainda.
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 pt-5 space-y-3">
              <div className="grid grid-flow-col auto-cols-fr items-end gap-2 sm:gap-3 h-40">
                {stats.recentTrend.map((pt, idx) => {
                  const barHeight = Math.max(12, pt.accuracyPct)
                  const barColor =
                    pt.outcome === 'victory'
                      ? 'from-amber-400 to-emerald-400'
                      : pt.outcome === 'draw'
                        ? 'from-cyan-400 to-sky-500'
                        : pt.accuracyPct >= 70
                          ? 'from-emerald-400 to-teal-500'
                          : pt.accuracyPct >= 45
                            ? 'from-violet-400 to-indigo-500'
                            : 'from-rose-400 to-orange-500'

                  return (
                    <div
                      key={`${pt.sourceType}-${pt.id}`}
                      className="flex flex-col items-center justify-end h-full gap-1.5 group"
                      title={`${pt.label} (${pt.mode}) • ${pt.accuracyPct}% acertos • ${pt.score} pts`}
                    >
                      <span className="text-[10px] font-black text-slate-200 tabular-nums">
                        {pt.accuracyPct}%
                      </span>
                      <div className="w-full max-w-[34px] flex-1 flex items-end justify-center bg-white/5 rounded-xl overflow-hidden p-0.5">
                        <motion.div
                          initial={reducedMotion ? false : { height: 0 }}
                          animate={{ height: `${barHeight}%` }}
                          transition={{
                            duration: 0.45,
                            delay: Math.min(idx * 0.04, 0.35),
                            ease: 'easeOut',
                          }}
                          className={`w-full rounded-lg bg-gradient-to-t ${barColor} shadow-sm`}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-slate-400 truncate max-w-full">
                        {PLAY_THEMES.find(t => t.id === pt.theme)?.emoji || '🎯'}
                      </span>
                    </div>
                  )
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/8 text-[11px] text-slate-400">
                <span>Mais antigas → Mais recentes</span>
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-amber-400" /> Vitória
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" /> ≥70%
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-rose-400" /> &lt;45%
                  </span>
                </div>
              </div>
            </div>
          )}
        </motion.section>

        {/* Competitive & Telemetry Summary */}
        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.06 }}
          className="play-card rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 border border-white/12"
        >
          <div>
            <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
              <Trophy size={18} className="text-amber-400" aria-hidden="true" />
              Resumo Competitivo
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isStaff ? 'Consolidado de salas e partidas' : 'Balanço geral de resultados'}
            </p>
          </div>

          {competitiveTotal > 0 ? (
            <div className="space-y-3">
              <div className="flex h-3.5 rounded-full overflow-hidden bg-slate-900 border border-white/10 p-0.5 gap-0.5">
                {winBarPct > 0 && (
                  <div
                    className="h-full rounded-l-full bg-gradient-to-r from-emerald-400 to-teal-400"
                    style={{ width: `${winBarPct}%` }}
                  />
                )}
                {drawBarPct > 0 && (
                  <div
                    className="h-full bg-cyan-400"
                    style={{ width: `${drawBarPct}%` }}
                  />
                )}
                {lossBarPct > 0 && (
                  <div
                    className="h-full rounded-r-full bg-rose-500/75"
                    style={{ width: `${lossBarPct}%` }}
                  />
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl play-subcard p-2.5">
                  <div className="text-base font-black text-emerald-300 tabular-nums">
                    {stats.winsCount}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Vitórias</div>
                </div>
                <div className="rounded-2xl play-subcard p-2.5">
                  <div className="text-base font-black text-cyan-300 tabular-nums">
                    {stats.drawsCount}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Empates</div>
                </div>
                <div className="rounded-2xl play-subcard p-2.5">
                  <div className="text-base font-black text-rose-300 tabular-nums">
                    {stats.lossesCount}
                  </div>
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Derrotas</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl play-subcard p-4 text-xs text-slate-300 text-center">
              Participe de duelos ou salas 1v1/2v2 para gerar taxa de vitórias competitivas.
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
            <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3">
              <div className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                <Flame size={11} className="text-orange-400" aria-hidden="true" /> Maior Combo
              </div>
              <div className="text-lg font-black text-orange-300 tabular-nums mt-0.5">
                {stats.bestStreak}x
              </div>
            </div>
            <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3">
              <div className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                <Clock size={11} className="text-cyan-400" aria-hidden="true" /> Tempo Médio
              </div>
              <div className="text-lg font-black text-cyan-300 tabular-nums mt-0.5">
                {stats.avgTimeUsed > 0 ? `${stats.avgTimeUsed}s` : '—'}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 col-span-2">
              <div className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1">
                <Sparkles size={11} className="text-amber-300" aria-hidden="true" /> Pontuação Acumulada
              </div>
              <div className="text-lg font-black text-amber-300 tabular-nums mt-0.5">
                {stats.totalDetailedScore.toLocaleString('pt-BR')} pts
              </div>
            </div>
          </div>
        </motion.section>
      </div>

      {/* Row 2: Breakdown by Mode */}
      <motion.section
        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.1 }}
        className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-white/12"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
              <BarChart3 size={18} className="text-violet-400" aria-hidden="true" />
              Desempenho por Modo de Jogo
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Clique em um modo para filtrar diretamente as partidas correspondentes
            </p>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            isStaff ? 'lg:grid-cols-3' : 'lg:grid-cols-5'
          } gap-3`}
        >
          {(isStaff
            ? MODE_CARDS.filter(mc => mc.mode === 'classroom' || mc.mode === '1v1' || mc.mode === '2v2')
            : MODE_CARDS
          ).map(mc => {
            const data = stats.modeBreakdown[mc.mode]
            return (
              <button
                key={mc.mode}
                type="button"
                onClick={() => onFilterMode?.(mc.mode)}
                className="text-left rounded-2xl play-subcard p-4 border border-white/10 hover:border-violet-400/50 transition-all cursor-pointer space-y-3 group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-xl border text-[11px] font-black inline-flex items-center gap-1.5 ${mc.accent}`}
                  >
                    {mc.icon}
                    <span>{mc.short}</span>
                  </span>
                  <span className="text-xs font-black text-white tabular-nums">
                    {data.count}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-400">Precisão</span>
                    <span className="text-white tabular-nums">{data.accuracyPct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${mc.bar}`}
                      style={{ width: `${data.accuracyPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-300 pt-1 border-t border-white/8 tabular-nums">
                  <span>
                    {mc.mode === 'solo'
                      ? `${data.completedCount} concl.`
                      : `${data.winsCount} vit.`}
                  </span>
                  <span className="font-black text-amber-300">
                    {data.bestScore > 0 ? `Rec: ${data.bestScore}` : '—'}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </motion.section>

      {/* Row 3: Subject/Theme Mastery + Tactical Powers Usage */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Theme Mastery */}
        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.14 }}
          className="lg:col-span-2 play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-white/12"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
                <Target size={18} className="text-emerald-400" aria-hidden="true" />
                Domínio por Matéria & Tema
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Ordenado da maior para a menor precisão nas questões respondidas
              </p>
            </div>
          </div>

          {stats.themeBreakdown.length === 0 ? (
            <div className="rounded-2xl play-subcard p-8 text-center text-xs text-slate-400">
              Responda questões em qualquer modo para acompanhar seu domínio por matéria.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {stats.themeBreakdown.map((tm, idx) => {
                const themeObj = PLAY_THEMES.find(t => t.id === tm.theme)
                return (
                  <div
                    key={tm.theme}
                    className="rounded-2xl play-subcard p-3.5 border border-white/10 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-lg shrink-0">{themeObj?.emoji || '🎯'}</span>
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate flex items-center gap-1.5">
                            <span>{themeObj?.label || tm.theme}</span>
                            {idx === 0 && tm.accuracyPct >= 60 && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-black text-emerald-200">
                                Destaque
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {tm.count} {tm.count === 1 ? 'partida' : 'partidas'} • {tm.correctCount}/
                            {tm.answeredCount} acertos
                          </div>
                        </div>
                      </div>
                      <span className="text-sm font-black text-emerald-300 tabular-nums shrink-0">
                        {tm.accuracyPct}%
                      </span>
                    </div>

                    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                      <motion.div
                        initial={reducedMotion ? false : { width: 0 }}
                        animate={{ width: `${tm.accuracyPct}%` }}
                        transition={{ duration: 0.45, delay: Math.min(idx * 0.04, 0.3) }}
                        className="h-full rounded-full"
                        style={{
                          background: themeObj?.color || '#34d399',
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </motion.section>

        {/* Powers Usage */}
        <motion.section
          initial={reducedMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.18 }}
          className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-white/12"
        >
          <div>
            <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
              <Shield size={18} className="text-amber-400" aria-hidden="true" />
              Poderes Táticos Usados
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Frequência de ativação nas partidas
            </p>
          </div>

          {stats.powersUsage.length === 0 ? (
            <div className="rounded-2xl play-subcard p-8 text-center text-xs text-slate-400 space-y-2">
              <Award size={24} className="mx-auto text-slate-500" aria-hidden="true" />
              <p>Nenhum poder tático utilizado ainda nas partidas registradas.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {stats.powersUsage.map(pu => {
                const info = PLAY_POWERS[pu.power]
                const pct = Math.round((pu.count / maxPowerCount) * 100)
                return (
                  <div key={pu.power} className="rounded-2xl play-subcard p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-white inline-flex items-center gap-1.5">
                        <span>{info?.emoji || '⚡'}</span>
                        <span>{info?.label || pu.power}</span>
                      </span>
                      <span className="text-amber-300 font-black tabular-nums">{pu.count}×</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: info?.color || '#fbbf24',
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </motion.section>
      </div>
    </div>
  )
}

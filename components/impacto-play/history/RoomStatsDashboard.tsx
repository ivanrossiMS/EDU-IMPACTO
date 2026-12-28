'use client'

import React, { useMemo } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  Shield,
  Sparkles,
  Target,
  TimerOff,
  TrendingUp,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import type { RoomHistoryDetail } from '@/lib/impacto-play/roomHistory'
import { PLAY_POWERS, type PlayPowerType } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface RoomStatsDashboardProps {
  detail: RoomHistoryDetail
  onInspectStudentAnswers: (playerId: string) => void
  onOpenQuestionsTab: (filter?: 'all' | 'hard') => void
}

export const RoomStatsDashboard: React.FC<RoomStatsDashboardProps> = ({
  detail,
  onInspectStudentAnswers,
  onOpenQuestionsTab,
}) => {
  const { room, participants, questions, stats } = detail

  const computed = useMemo(() => {
    const totalParticipants = participants.length
    const totalQuestions = Math.max(1, room.totalQuestions || questions.length || 1)
    const totalExpectedAnswers = totalParticipants * totalQuestions

    const totalCorrect = participants.reduce((sum, p) => sum + p.score, 0)
    const totalAnswered = participants.reduce((sum, p) => sum + p.answeredCount, 0)
    const totalTimeouts = questions.reduce((sum, q) => sum + q.timeoutCount, 0)
    const forfeitCount = participants.filter(p => p.hasForfeit).length
    const concludedCount = Math.max(0, totalParticipants - forfeitCount)

    const completionPct =
      totalExpectedAnswers > 0
        ? Math.min(100, Math.round((totalAnswered / totalExpectedAnswers) * 100))
        : 0

    let bestStreak = 0
    let bestStreakPlayer = ''
    let lowestScore = totalParticipants > 0 ? Number.POSITIVE_INFINITY : 0
    let timeSum = 0
    let timeCount = 0
    for (const p of participants) {
      if (p.maxStreak > bestStreak) {
        bestStreak = p.maxStreak
        bestStreakPlayer = p.playerName
      }
      if (p.detailedScore < lowestScore) {
        lowestScore = p.detailedScore
      }
      if (p.avgTimeUsed > 0) {
        timeSum += p.avgTimeUsed
        timeCount += 1
      }
    }
    if (!Number.isFinite(lowestScore)) lowestScore = 0
    const avgTimeUsed = timeCount > 0 ? Number((timeSum / timeCount).toFixed(1)) : 0

    // Power usage across participants & questions
    const powerCounts = new Map<PlayPowerType, number>()
    let totalShields = 0
    for (const p of participants) {
      totalShields += p.shieldsActivated
    }
    for (const q of questions) {
      for (const ans of q.participantAnswers) {
        if (ans.powerUsed) {
          powerCounts.set(ans.powerUsed, (powerCounts.get(ans.powerUsed) || 0) + 1)
        }
      }
    }
    const powersBreakdown = Array.from(powerCounts.entries())
      .map(([power, count]) => ({ power, count }))
      .sort((a, b) => b.count - a.count)
    const totalPowerUses = powersBreakdown.reduce((s, p) => s + p.count, 0)

    // Performance buckets
    const activeParticipants = participants.filter(p => p.answeredCount > 0 || !p.hasForfeit)
    const buckets = {
      excellent: activeParticipants.filter(p => p.accuracyPct >= 80),
      good: activeParticipants.filter(p => p.accuracyPct >= 60 && p.accuracyPct < 80),
      attention: activeParticipants.filter(p => p.accuracyPct >= 40 && p.accuracyPct < 60),
      reinforcement: activeParticipants.filter(p => p.accuracyPct < 40),
    }

    // Hardest questions (< 65% accuracy or lowest accuracy) with most chosen wrong distractor
    const challengingQuestions = questions
      .filter(q => q.answeredCount > 0 && q.accuracyPct < 70)
      .sort((a, b) => a.accuracyPct - b.accuracyPct || b.timeoutCount - a.timeoutCount)
      .slice(0, 4)
      .map(q => {
        const topDistractor = q.options
          .filter(o => !o.isCorrect && o.selectedCount > 0)
          .sort((a, b) => b.selectedCount - a.selectedCount)[0]
        return {
          ...q,
          topDistractor,
        }
      })

    // Fastest / most accurate vs needs support
    const topPerformers = [...participants]
      .filter(p => p.answeredCount > 0)
      .sort((a, b) => b.accuracyPct - a.accuracyPct || b.detailedScore - a.detailedScore)
      .slice(0, 4)

    const needsSupport = [...participants]
      .filter(p => p.accuracyPct < 60 || p.hasForfeit)
      .sort((a, b) => a.accuracyPct - b.accuracyPct || a.detailedScore - b.detailedScore)
      .slice(0, 5)

    // Breakdown by turma/serie when multiple classes participated
    const classMap = new Map<
      string,
      { label: string; count: number; sumAcc: number; sumScore: number }
    >()
    for (const p of participants) {
      const label = (p.className || p.serie || '').trim() || 'Turma não informada'
      const cur = classMap.get(label) || { label, count: 0, sumAcc: 0, sumScore: 0 }
      cur.count += 1
      cur.sumAcc += p.accuracyPct
      cur.sumScore += p.detailedScore
      classMap.set(label, cur)
    }
    const classBreakdown = Array.from(classMap.values())
      .map(c => ({
        label: c.label,
        count: c.count,
        avgAccuracy: c.count > 0 ? Math.round(c.sumAcc / c.count) : 0,
        avgScore: c.count > 0 ? Math.round(c.sumScore / c.count) : 0,
      }))
      .sort((a, b) => b.avgAccuracy - a.avgAccuracy || b.count - a.count)

    return {
      totalParticipants,
      totalCorrect,
      totalAnswered,
      totalExpectedAnswers,
      totalTimeouts,
      forfeitCount,
      concludedCount,
      completionPct,
      bestStreak,
      bestStreakPlayer,
      lowestScore,
      avgTimeUsed,
      powersBreakdown,
      totalPowerUses,
      totalShields,
      buckets,
      challengingQuestions,
      topPerformers,
      needsSupport,
      classBreakdown,
    }
  }, [participants, questions, room.totalQuestions])

  if (participants.length === 0) {
    return (
      <div className="play-card rounded-3xl p-8 sm:p-10 text-center space-y-3 border border-white/12">
        <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 flex items-center justify-center mx-auto">
          <BarChart3 size={24} aria-hidden="true" />
        </div>
        <h2 className="text-lg font-black text-white play-display">
          Sala encerrada sem participações
        </h2>
        <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
          Nenhum aluno respondeu nesta partida, portanto ainda não há métricas de aproveitamento, tempo ou acertos por questão para exibir.
        </p>
        <button
          type="button"
          onClick={() => {
            playSfx.click()
            onOpenQuestionsTab('all')
          }}
          className="px-4 py-2 rounded-xl bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/40 text-xs font-black text-violet-100 cursor-pointer transition-colors"
        >
          Ver questões aplicadas ({questions.length})
        </button>
      </div>
    )
  }

  const bucketTotal = Math.max(
    1,
    computed.buckets.excellent.length +
      computed.buckets.good.length +
      computed.buckets.attention.length +
      computed.buckets.reinforcement.length
  )

  const bucketDefs = [
    {
      key: 'excellent',
      label: 'Excelente (≥ 80%)',
      items: computed.buckets.excellent,
      barCls: 'bg-emerald-400',
      cardCls: 'border-emerald-400/35 bg-emerald-500/10',
      textCls: 'text-emerald-200',
    },
    {
      key: 'good',
      label: 'Bom (60% – 79%)',
      items: computed.buckets.good,
      barCls: 'bg-cyan-400',
      cardCls: 'border-cyan-400/35 bg-cyan-500/10',
      textCls: 'text-cyan-200',
    },
    {
      key: 'attention',
      label: 'Atenção (40% – 59%)',
      items: computed.buckets.attention,
      barCls: 'bg-amber-400',
      cardCls: 'border-amber-400/35 bg-amber-500/10',
      textCls: 'text-amber-200',
    },
    {
      key: 'reinforcement',
      label: 'Reforço (< 40%)',
      items: computed.buckets.reinforcement,
      barCls: 'bg-rose-400',
      cardCls: 'border-rose-400/35 bg-rose-500/10',
      textCls: 'text-rose-200',
    },
  ]

  return (
    <div className="space-y-5">
      {/* 1. Executive 6-KPI Strip */}
      <section aria-label="Indicadores gerais da sala" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
        <div className="play-card rounded-2xl p-3.5 border border-white/12">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Users size={12} className="text-violet-300 shrink-0" aria-hidden="true" /> Participantes
          </div>
          <div className="text-xl font-black text-white play-display mt-1 tabular-nums">
            {computed.totalParticipants}
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums">
            {computed.concludedCount} concluíram{computed.forfeitCount > 0 ? ` • ${computed.forfeitCount} saída` : ''}
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-emerald-400/25">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Target size={12} className="text-emerald-300 shrink-0" aria-hidden="true" /> Aproveitamento
          </div>
          <div className="text-xl font-black text-emerald-300 play-display mt-1 tabular-nums">
            {stats.avgAccuracy}%
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums">
            {computed.totalCorrect}/{computed.totalAnswered || computed.totalExpectedAnswers} acertos
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-amber-400/25">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Trophy size={12} className="text-amber-300 shrink-0" aria-hidden="true" /> Média Pontos
          </div>
          <div className="text-xl font-black text-amber-300 play-display mt-1 tabular-nums">
            {stats.avgScore.toLocaleString('pt-BR')}
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums">
            Máx {stats.highestScore} • Mín {computed.lowestScore}
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-cyan-400/25">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Clock size={12} className="text-cyan-300 shrink-0" aria-hidden="true" /> Tempo Médio
          </div>
          <div className="text-xl font-black text-cyan-300 play-display mt-1 tabular-nums">
            {computed.avgTimeUsed > 0 ? `${computed.avgTimeUsed}s` : '—'}
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums">
            de {room.timePerQuestion}s disponíveis
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-pink-400/25">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <TimerOff size={12} className="text-pink-300 shrink-0" aria-hidden="true" /> Engajamento
          </div>
          <div className="text-xl font-black text-pink-200 play-display mt-1 tabular-nums">
            {computed.completionPct}%
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums">
            {computed.totalTimeouts} {computed.totalTimeouts === 1 ? 'timeout' : 'timeouts'}
          </div>
        </div>

        <div className="play-card rounded-2xl p-3.5 border border-orange-400/25">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Flame size={12} className="text-orange-400 shrink-0" aria-hidden="true" /> Maior Combo
          </div>
          <div className="text-xl font-black text-orange-300 play-display mt-1 tabular-nums">
            {computed.bestStreak}x
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 truncate">
            {computed.bestStreakPlayer ? computed.bestStreakPlayer.split(' ')[0] : 'Sem sequência'}
          </div>
        </div>
      </section>

      {/* 2. Distribution of Student Mastery Tiers */}
      <section className="play-card rounded-3xl p-4 sm:p-6 space-y-4 border border-white/12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
              <TrendingUp size={18} className="text-cyan-300" aria-hidden="true" />
              <span>Distribuição de Desempenho dos Alunos</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Visão rápida de quantos estudantes dominaram o conteúdo e quantos precisam de revisão.
            </p>
          </div>
        </div>

        {/* Stacked Distribution Bar */}
        <div className="h-3 w-full rounded-full bg-white/10 overflow-hidden flex">
          {bucketDefs.map(b => {
            const pct = (b.items.length / bucketTotal) * 100
            if (pct <= 0) return null
            return (
              <div
                key={b.key}
                title={`${b.label}: ${b.items.length} aluno(s)`}
                style={{ width: `${pct}%` }}
                className={cn('h-full transition-all', b.barCls)}
              />
            )
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
          {bucketDefs.map(b => {
            const pct = Math.round((b.items.length / bucketTotal) * 100)
            return (
              <div key={b.key} className={cn('rounded-2xl p-3.5 border space-y-2', b.cardCls)}>
                <div className="flex items-center justify-between gap-2">
                  <span className={cn('text-xs font-black', b.textCls)}>{b.label}</span>
                  <span className="text-xs font-black text-white tabular-nums">
                    {b.items.length} ({pct}%)
                  </span>
                </div>
                {b.items.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {b.items.slice(0, 4).map(p => (
                      <button
                        key={p.playerId}
                        type="button"
                        onClick={() => onInspectStudentAnswers(p.playerId)}
                        className="px-2 py-0.5 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-white/12 text-[11px] font-bold text-slate-100 cursor-pointer transition-colors truncate max-w-[130px]"
                      >
                        {p.playerName.split(' ')[0]} ({p.accuracyPct}%)
                      </button>
                    ))}
                    {b.items.length > 4 && (
                      <span className="px-2 py-0.5 rounded-lg bg-black/35 text-[11px] font-bold text-slate-300">
                        +{b.items.length - 4}
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">Nenhum aluno nesta faixa.</p>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* 3. Question-by-Question Performance + Critical Review Insights */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left: Accuracy & Time per Question */}
        <section className="lg:col-span-7 play-card rounded-3xl p-4 sm:p-6 space-y-4 border border-white/12">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
                <BarChart3 size={18} className="text-violet-300" aria-hidden="true" />
                <span>Mapa de Acertos por Questão</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Percentual de acertos e tempo médio gasto em cada pergunta.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                playSfx.click()
                onOpenQuestionsTab('all')
              }}
              className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/12 text-xs font-bold text-cyan-200 inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <span>Abrir Gabarito</span>
              <ArrowRight size={13} aria-hidden="true" />
            </button>
          </div>

          <div className="space-y-2.5">
            {questions.map(q => {
              const barColor =
                q.accuracyPct >= 70
                  ? 'from-emerald-500 to-cyan-400'
                  : q.accuracyPct >= 45
                    ? 'from-amber-500 to-yellow-400'
                    : 'from-rose-500 to-orange-400'

              const badgeColor =
                q.accuracyPct >= 70
                  ? 'text-emerald-300'
                  : q.accuracyPct >= 45
                    ? 'text-amber-300'
                    : 'text-rose-300'

              return (
                <div key={q.id} className="rounded-2xl play-subcard p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="px-2 py-0.5 rounded-lg bg-violet-500/20 border border-violet-400/35 text-violet-200 font-black tabular-nums shrink-0">
                        Q{q.order}
                      </span>
                      <span className="text-slate-200 font-semibold truncate">
                        {q.questionText}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 tabular-nums font-bold">
                      {q.timeoutCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-500/18 text-rose-200 text-[10px]">
                          ⏱️ {q.timeoutCount}
                        </span>
                      )}
                      {q.avgTimeUsed > 0 && (
                        <span className="text-slate-400 text-[11px]">{q.avgTimeUsed}s</span>
                      )}
                      <span className={cn('font-black text-xs', badgeColor)}>
                        {q.correctCount}/{q.answeredCount} ({q.accuracyPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={cn('h-full rounded-full bg-gradient-to-r transition-all', barColor)}
                      style={{ width: `${Math.max(q.answeredCount > 0 ? 4 : 0, q.accuracyPct)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Right: Critical Questions & Most Marked Distractors */}
        <section className="lg:col-span-5 play-card rounded-3xl p-4 sm:p-6 space-y-4 border border-white/12 flex flex-col justify-between">
          <div className="space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
                <AlertTriangle size={18} className="text-amber-300" aria-hidden="true" />
                <span>Questões para Revisar em Sala</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Perguntas com acerto abaixo de 70% e as alternativas erradas mais escolhidas.
              </p>
            </div>

            {computed.challengingQuestions.length === 0 ? (
              <div className="rounded-2xl bg-emerald-500/12 border border-emerald-400/35 p-5 text-center space-y-2">
                <CheckCircle2 size={26} className="text-emerald-300 mx-auto" aria-hidden="true" />
                <div className="text-sm font-black text-white">Excelente domínio da turma!</div>
                <p className="text-xs text-emerald-100/90 leading-relaxed">
                  Todas as questões tiveram aproveitamento igual ou superior a 70% nesta sala.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {computed.challengingQuestions.map(q => (
                  <div
                    key={q.id}
                    className="rounded-2xl bg-rose-500/[0.07] border border-rose-400/25 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[11px] font-black">
                        Questão {q.order} • {q.accuracyPct}% de acerto
                      </span>
                      {q.avgTimeUsed > 0 && (
                        <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                          ⏱️ {q.avgTimeUsed}s média
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-white line-clamp-2 leading-snug">
                      {q.questionText}
                    </p>
                    {q.topDistractor && (
                      <div className="rounded-xl bg-slate-950/75 border border-white/10 px-2.5 py-1.5 text-[11px] text-amber-200 leading-snug">
                        <strong>Erro mais comum ({q.topDistractor.selectedPct}%):</strong>{' '}
                        {q.topDistractor.text || 'Alternativa com imagem'}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {computed.challengingQuestions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                playSfx.click()
                onOpenQuestionsTab('hard')
              }}
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-rose-500/18 hover:bg-rose-500/28 border border-rose-400/40 text-rose-100 text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <span>Revisar questões críticas no Q&amp;A</span>
              <ArrowRight size={14} aria-hidden="true" />
            </button>
          )}
        </section>
      </div>

      {/* 4. Top Performers vs Students Needing Support */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        <section className="play-card rounded-3xl p-4 sm:p-6 space-y-3.5 border border-white/12">
          <h2 className="text-base font-black text-white play-display flex items-center gap-2">
            <Award size={18} className="text-amber-300" aria-hidden="true" />
            <span>Destaques da Sala</span>
          </h2>
          <div className="space-y-2">
            {computed.topPerformers.map(p => (
              <div
                key={p.playerId}
                className="rounded-2xl play-subcard p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarComposer
                    avatarUrl={p.avatarCompose?.avatarUrl}
                    backgroundUrl={p.avatarCompose?.backgroundUrl}
                    borderUrl={p.avatarCompose?.borderUrl}
                    passivePowerIds={p.avatarCompose?.passivePowers || []}
                    size="xs"
                    animate={false}
                  />
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-black text-white truncate">
                      {p.playerName}
                    </div>
                    <div className="text-[11px] text-slate-300 tabular-nums">
                      {p.score}/{room.totalQuestions} acertos ({p.accuracyPct}%) • {p.avgTimeUsed > 0 ? `${p.avgTimeUsed}s` : '—'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onInspectStudentAnswers(p.playerId)}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/12 text-[11px] font-black text-cyan-200 cursor-pointer transition-colors shrink-0"
                >
                  Ver Q&amp;A
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="play-card rounded-3xl p-4 sm:p-6 space-y-3.5 border border-white/12">
          <h2 className="text-base font-black text-white play-display flex items-center gap-2">
            <Sparkles size={18} className="text-rose-300" aria-hidden="true" />
            <span>Alunos para Acompanhamento (&lt; 60%)</span>
          </h2>
          {computed.needsSupport.length === 0 ? (
            <div className="rounded-2xl play-subcard p-5 text-center text-xs text-emerald-200 font-semibold">
              Todos os alunos atingiram pelo menos 60% de aproveitamento nesta sala!
            </div>
          ) : (
            <div className="space-y-2">
              {computed.needsSupport.map(p => (
                <div
                  key={p.playerId}
                  className="rounded-2xl bg-rose-500/[0.06] border border-rose-400/20 p-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarComposer
                      avatarUrl={p.avatarCompose?.avatarUrl}
                      backgroundUrl={p.avatarCompose?.backgroundUrl}
                      borderUrl={p.avatarCompose?.borderUrl}
                      passivePowerIds={p.avatarCompose?.passivePowers || []}
                      size="xs"
                      animate={false}
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-black text-white truncate">
                        {p.playerName}
                      </div>
                      <div className="text-[11px] text-rose-200 tabular-nums">
                        {p.hasForfeit
                          ? 'Saiu antes do fim'
                          : `${p.score}/${room.totalQuestions} acertos (${p.accuracyPct}%)`}
                        {p.className ? ` • ${p.className}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onInspectStudentAnswers(p.playerId)}
                    className="px-3 py-1.5 rounded-xl bg-rose-500/18 hover:bg-rose-500/28 border border-rose-400/35 text-[11px] font-black text-rose-100 cursor-pointer transition-colors shrink-0"
                  >
                    Ver erros
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 5. Class Breakdown & Powers Usage (conditional) */}
      {(computed.classBreakdown.length > 1 || (room.powersEnabled && computed.totalPowerUses > 0)) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          {computed.classBreakdown.length > 1 && (
            <section className="play-card rounded-3xl p-4 sm:p-6 space-y-3.5 border border-white/12">
              <h2 className="text-base font-black text-white play-display flex items-center gap-2">
                <GraduationCap size={18} className="text-cyan-300" aria-hidden="true" />
                <span>Desempenho por Turma</span>
              </h2>
              <div className="space-y-2.5">
                {computed.classBreakdown.map(c => (
                  <div key={c.label} className="rounded-2xl play-subcard p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-white truncate">{c.label} ({c.count})</span>
                      <span className="text-cyan-300 tabular-nums">
                        {c.avgAccuracy}% acerto • {c.avgScore} pts méd.
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-500"
                        style={{ width: `${c.avgAccuracy}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {room.powersEnabled && computed.totalPowerUses > 0 && (
            <section className="play-card rounded-3xl p-4 sm:p-6 space-y-3.5 border border-white/12">
              <h2 className="text-base font-black text-white play-display flex items-center gap-2">
                <Zap size={18} className="text-amber-300" aria-hidden="true" />
                <span>Poderes Ativados na Partida ({computed.totalPowerUses})</span>
              </h2>
              <div className="flex flex-wrap gap-2">
                {computed.powersBreakdown.map(({ power, count }) => {
                  const meta = PLAY_POWERS[power]
                  return (
                    <div
                      key={power}
                      className="px-3 py-2 rounded-2xl play-subcard border border-amber-400/25 flex items-center gap-2 text-xs font-bold text-white"
                    >
                      <span className="text-base" aria-hidden="true">{meta?.emoji || '⚡'}</span>
                      <span>{meta?.label || power}</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 text-[11px] font-black tabular-nums">
                        {count}x
                      </span>
                    </div>
                  )
                })}
                {computed.totalShields > 0 && (
                  <div className="px-3 py-2 rounded-2xl play-subcard border border-cyan-400/25 flex items-center gap-2 text-xs font-bold text-cyan-200">
                    <Shield size={14} aria-hidden="true" />
                    <span>{computed.totalShields} escudos ativados</span>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}

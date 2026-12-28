'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Flame,
  Hourglass,
  Loader2,
  Search,
  Shield,
  Sparkles,
  Swords,
  Target,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { AnimatedNumber } from '@/components/impacto-play/DuelResultCinematic'
import {
  QuestionOptionContent,
  QuestionStemWithImages,
} from '@/components/impacto-play/QuestionMediaContent'
import { ScoreCalculationBreakdown } from '@/components/impacto-play/ScoreCalculationBreakdown'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import type { UnifiedDuelDetail } from '@/lib/impacto-play/unifiedHistory'
import { PLAY_POWERS, PLAY_THEMES, type PlayPowerType } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface DuelHistoryDetailViewProps {
  duelId: string
  alunoId?: string
  backHref: string
  backLabel: string
}

type QuestionFilter = 'all' | 'correct' | 'wrong' | 'powers'

const SHAPES = ['▲', '◆', '●', '■', '★']

const DIFF_LABELS: Record<string, { label: string; cls: string }> = {
  easy: { label: 'Fácil', cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' },
  medium: { label: 'Médio', cls: 'bg-amber-500/15 border-amber-400/35 text-amber-200' },
  hard: { label: 'Difícil', cls: 'bg-rose-500/15 border-rose-400/35 text-rose-200' },
}

function formatDateTimePt(iso: string): string {
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Sao_Paulo',
    }).format(d)
  } catch {
    return ''
  }
}

export function DuelHistoryDetailView({
  duelId,
  alunoId = '',
  backHref,
  backLabel,
}: DuelHistoryDetailViewProps) {
  const reducedMotion = useReducedMotion()

  const { withPlayContext } = usePlayContextParams()
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [inProgressSummary, setInProgressSummary] = useState<any>(null)
  const [detail, setDetail] = useState<UnifiedDuelDetail | null>(null)
  const [actorInfo, setActorInfo] = useState<{
    playerId: string
    isStaff: boolean
    isGuardianReadOnly: boolean
    displayName: string
  } | null>(null)

  const [qFilter, setQFilter] = useState<QuestionFilter>('all')
  const [qSearch, setQSearch] = useState('')

  const loadDetail = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const res = await apiFetch(
        withPlayContext(`/api/impacto-play/history/${duelId}?kind=duel`, alunoId),
        { cache: 'no-store' }
      )
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao carregar detalhes da partida.')

      setActorInfo(json.actor || null)
      if (json.inProgress) {
        setInProgressSummary(json.duelSummary || {})
        setDetail(null)
      } else {
        setInProgressSummary(null)
        setDetail(json.detail || null)
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível carregar os detalhes desta partida.')
    } finally {
      setLoading(false)
    }
  }, [duelId, alunoId, withPlayContext])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  const filteredQuestions = useMemo(() => {
    if (!detail) return []
    const searchClean = qSearch.trim().toLowerCase()
    return detail.questions.filter(q => {
      if (qFilter === 'correct' && !q.myAnswer?.isCorrect) return false
      if (qFilter === 'wrong' && q.myAnswer?.isCorrect !== false) return false
      if (qFilter === 'powers' && !q.myAnswer?.powerUsed && !q.myAnswer?.shieldActivated) return false
      if (searchClean) {
        const hay = `${q.questionText} ${q.correctOptionText} ${q.explanation}`.toLowerCase()
        if (!hay.includes(searchClean)) return false
      }
      return true
    })
  }, [detail, qFilter, qSearch])

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="animate-spin text-violet-400" size={40} />
        <p className="text-sm font-bold text-slate-300">Carregando relatório da partida...</p>
      </div>
    )
  }

  if (inProgressSummary) {
    const themeObj = PLAY_THEMES.find(t => t.id === inProgressSummary.theme) || PLAY_THEMES[0]
    const duelHref =
      inProgressSummary.mode === 'solo'
        ? withPlayContext('/impacto-play/solo', alunoId)
        : withPlayContext(`/impacto-play/duelos/${duelId}`, alunoId)

    return (
      <div className="play-card rounded-3xl p-8 sm:p-10 text-center space-y-5 max-w-lg mx-auto mt-8 border border-amber-400/35">
        <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center mx-auto">
          <Hourglass size={30} aria-hidden="true" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-black text-white play-display">Partida Ainda em Andamento</h1>
          <p className="text-sm text-slate-300">
            Para manter a competição justa, o gabarito, as alternativas marcadas e as explicações só são revelados quando a partida for concluída.
          </p>
          <p className="text-xs font-bold text-cyan-200">
            {themeObj.emoji} {themeObj.label} • {inProgressSummary.questionCount} questões
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href={backHref}
            className="px-4 py-2.5 rounded-xl bg-slate-900 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5"
          >
            <ArrowLeft size={14} /> {backLabel}
          </Link>
          <Link
            href={duelHref}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-black inline-flex items-center gap-1.5"
          >
            <Zap size={14} /> Ir para a Partida
          </Link>
        </div>
      </div>
    )
  }

  if (errorMsg || !detail) {
    return (
      <div className="play-card rounded-3xl p-10 text-center space-y-4 max-w-lg mx-auto mt-8 border border-rose-400/35">
        <div className="text-4xl">⚠️</div>
        <h1 className="text-xl font-black text-white play-display">Não foi possível abrir o relatório</h1>
        <p className="text-sm text-slate-300">{errorMsg || 'Partida não encontrada.'}</p>
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-black"
        >
          <ArrowLeft size={14} /> {backLabel}
        </Link>
      </div>
    )
  }

  const { duel, mySide, opponentSide, questions } = detail
  const isSolo = duel.mode === 'solo'
  const isGuardian = Boolean(actorInfo?.isGuardianReadOnly)
  const themeObj = PLAY_THEMES.find(t => t.id === duel.theme) || PLAY_THEMES[0]
  const diffMeta = DIFF_LABELS[duel.difficulty] || DIFF_LABELS.medium

  const totalBar = Math.max(1, mySide.detailedScore + (opponentSide?.detailedScore || 0))
  const myDomPct = Math.round((mySide.detailedScore / totalBar) * 100)

  const correctQuestionsCount = questions.filter(q => q.myAnswer?.isCorrect).length
  const wrongQuestionsCount = questions.filter(q => q.myAnswer && !q.myAnswer.isCorrect).length
  const powersQuestionsCount = questions.filter(
    q => Boolean(q.myAnswer?.powerUsed) || Boolean(q.myAnswer?.shieldActivated)
  ).length

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="play-card rounded-2xl px-4 py-3 flex items-start justify-between gap-3 border border-white/12">
        <div className="space-y-2 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-black uppercase ${
                isSolo
                  ? 'bg-cyan-500/18 border-cyan-400/40 text-cyan-200'
                  : 'bg-rose-500/18 border-rose-400/40 text-rose-200'
              }`}
            >
              {isSolo ? '⚡ Treino Solo' : '⚔️ Duelo 1v1'}
            </span>

            <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 border border-white/12 text-xs font-bold text-slate-200">
              {themeObj.emoji} {themeObj.label}
            </span>

            <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-black ${diffMeta.cls}`}>
              {diffMeta.label}
            </span>
          </div>

          <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
            <Calendar size={13} className="text-cyan-300" aria-hidden="true" />
            {formatDateTimePt(duel.completedAt || duel.createdAt)}
          </span>
        </div>

        <Link
          href={backHref}
          onClick={() => playSfx.click()}
          aria-label={backLabel || 'Fechar'}
          title="Fechar"
          className="h-9 w-9 sm:h-10 sm:w-10 rounded-[12px] bg-white/14 hover:bg-rose-500/30 border border-white/30 hover:border-rose-400/60 text-white hover:text-rose-100 inline-flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(0,0,0,0.3)] transition-all"
        >
          <X size={18} strokeWidth={2.75} aria-hidden="true" />
        </Link>
      </div>

      {/* Hero Overview Card */}
      <motion.section
        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className={`play-card rounded-[2rem] p-5 sm:p-8 space-y-6 relative overflow-hidden border ${
          duel.outcome === 'victory'
            ? 'border-amber-400/45 shadow-[0_0_45px_rgba(251,191,36,0.14)]'
            : 'border-white/15'
        }`}
      >
        {/* Title & Outcome */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-wider ${
                duel.outcome === 'victory'
                  ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                  : duel.outcome === 'draw'
                    ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                    : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
              }`}
            >
              {duel.outcome === 'victory'
                ? '🏆 Vitória'
                : duel.outcome === 'draw'
                  ? '🤝 Empate Técnico'
                  : isSolo
                    ? '✅ Treino Concluído'
                    : '⚔️ Duelo Finalizado'}
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-white play-display">
              {isSolo
                ? `Treino Solo • ${themeObj.label}`
                : `${mySide.playerName.split(' ')[0]} vs ${opponentSide?.playerName.split(' ')[0] || 'Colega'}`}
            </h1>
            <p className="text-xs text-slate-300">
              {duel.questionCount} questões •{' '}
              {duel.powersEnabled
                ? `⚡ ${duel.allowedPowers.length} poderes habilitados`
                : '🚫 Sem poderes'}
            </p>
          </div>

          <div className="px-4 py-3 rounded-2xl bg-slate-950/75 border border-white/12 text-center shrink-0">
            <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
              {isGuardian ? `Placar de ${mySide.playerName.split(' ')[0]}` : 'Sua Pontuação'}
            </div>
            <div className="text-2xl sm:text-3xl font-black text-amber-300 tabular-nums">
              <AnimatedNumber to={mySide.detailedScore} suffix=" pts" />
            </div>
          </div>
        </div>

        {/* Challenge VS Showcase OR Solo Showcase */}
        {!isSolo && opponentSide ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-stretch gap-4">
              {[
                { side: mySide, accent: 'cyan' as const, roleLabel: isGuardian ? 'Aluno' : 'Você' },
                { side: opponentSide, accent: 'pink' as const, roleLabel: 'Adversário' },
              ].map((entry, idx) => {
                const isCyan = entry.accent === 'cyan'
                return (
                  <React.Fragment key={entry.side.playerId}>
                    {idx === 1 && (
                      <div className="flex flex-col items-center justify-center gap-1 py-1">
                        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-rose-500 border border-white/25 flex items-center justify-center shadow-lg">
                          <Swords size={18} className="text-white" aria-hidden="true" />
                        </div>
                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">VS</span>
                      </div>
                    )}

                    <div
                      className={`play-subcard rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-4 border ${
                        entry.side.isWinner
                          ? 'border-amber-400/60 bg-amber-500/10'
                          : isCyan
                            ? 'border-cyan-400/30'
                            : 'border-pink-400/30'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarComposer
                          avatarUrl={entry.side.avatarCompose?.avatarUrl}
                          backgroundUrl={entry.side.avatarCompose?.backgroundUrl}
                          borderUrl={entry.side.avatarCompose?.borderUrl}
                          stickerUrls={entry.side.avatarCompose?.stickerUrls}
                          passivePowerIds={entry.side.avatarCompose?.passivePowers || []}
                          size="md"
                          isFloating={entry.side.isWinner}
                          animate={false}
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                                isCyan
                                  ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
                                  : 'bg-pink-500/15 border-pink-400/35 text-pink-200'
                              }`}
                            >
                              {entry.roleLabel}
                            </span>
                            {entry.side.isWinner && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black inline-flex items-center gap-1">
                                <Crown size={10} aria-hidden="true" /> Vencedor
                              </span>
                            )}
                          </div>
                          <div className="text-sm sm:text-base font-black text-white truncate">
                            {entry.side.playerName}
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                            <span className={isCyan ? 'text-cyan-300 font-bold' : 'text-pink-300 font-bold'}>
                              Nív. {entry.side.level}
                            </span>
                            <TierBadge wins={entry.side.duelWins} size="xs" showLabel={false} />
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-xl font-black tabular-nums ${
                            isCyan ? 'text-cyan-300' : 'text-pink-300'
                          }`}
                        >
                          {entry.side.detailedScore.toLocaleString('pt-BR')} pts
                        </div>
                        <div className="text-xs font-bold text-emerald-300 tabular-nums">
                          {entry.side.correctCount}/{duel.questionCount} ({entry.side.accuracyPct}%)
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                )
              })}
            </div>

            {/* Dominance Gauge */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-black">
                <span className="text-cyan-300">
                  {mySide.playerName.split(' ')[0]} ({myDomPct}%)
                </span>
                <span className="text-slate-400 uppercase tracking-widest text-[10px]">
                  Comparativo de Pontuação
                </span>
                <span className="text-pink-300">
                  {opponentSide.playerName.split(' ')[0]} ({100 - myDomPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-pink-500/40 overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-violet-500 rounded-full"
                  style={{ width: `${myDomPct}%` }}
                />
              </div>
            </div>
          </div>
        ) : (
          /* Solo Hero Profile Strip */
          <div className="rounded-2xl play-subcard p-4 flex flex-wrap items-center justify-between gap-4 border border-cyan-400/25">
            <div className="flex items-center gap-3">
              <AvatarComposer
                avatarUrl={mySide.avatarCompose?.avatarUrl}
                backgroundUrl={mySide.avatarCompose?.backgroundUrl}
                borderUrl={mySide.avatarCompose?.borderUrl}
                stickerUrls={mySide.avatarCompose?.stickerUrls}
                passivePowerIds={mySide.avatarCompose?.passivePowers || []}
                size="md"
                animate={false}
              />
              <div>
                <div className="text-base font-black text-white">{mySide.playerName}</div>
                <div className="flex items-center gap-2 text-xs text-slate-300">
                  <span className="text-cyan-300 font-bold">Nível {mySide.level}</span>
                  <TierBadge wins={mySide.duelWins} size="xs" />
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-xs font-bold text-slate-400 uppercase">Precisão Final</div>
              <div className="text-2xl font-black text-emerald-300 tabular-nums">
                {mySide.correctCount}/{duel.questionCount} ({mySide.accuracyPct}%)
              </div>
            </div>
          </div>
        )}

        {/* Complete 6-Stat Telemetry Bento */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[10px] font-black uppercase text-slate-400">Precisão</div>
            <div className="text-lg font-black text-cyan-300 tabular-nums mt-0.5">
              {mySide.accuracyPct}%
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[10px] font-black uppercase text-slate-400">Acertos</div>
            <div className="text-lg font-black text-emerald-300 tabular-nums mt-0.5">
              {mySide.correctCount}/{duel.questionCount}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[10px] font-black uppercase text-slate-400">Melhor Combo</div>
            <div className="text-lg font-black text-orange-300 tabular-nums mt-0.5">
              {mySide.maxStreak}x
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[10px] font-black uppercase text-slate-400">Tempo Médio</div>
            <div className="text-lg font-black text-violet-200 tabular-nums mt-0.5">
              {mySide.avgTimeUsed > 0 ? `${mySide.avgTimeUsed}s` : '—'}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[10px] font-black uppercase text-slate-400">Bônus Rapidez</div>
            <div className="text-lg font-black text-sky-300 tabular-nums mt-0.5">
              +{mySide.totalSpeedBonus}
            </div>
          </div>
          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 text-center">
            <div className="text-[10px] font-black uppercase text-slate-400">Bônus Combo</div>
            <div className="text-lg font-black text-amber-300 tabular-nums mt-0.5">
              +{mySide.totalStreakBonus}
            </div>
          </div>
        </div>
      </motion.section>

      {/* Questions & Marked Answers Section */}
      <section className="space-y-4">
        <div className="play-card rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border border-white/12">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Target size={18} className="text-cyan-400" aria-hidden="true" />
              Perguntas e Respostas Assinaladas
            </h2>
            <p className="text-xs text-slate-400">
              Veja cada enunciado, a alternativa marcada, o gabarito oficial e a explicação
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-wrap">
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { id: 'all' as const, label: `Todas (${questions.length})` },
                { id: 'correct' as const, label: `Acertos (${correctQuestionsCount})` },
                { id: 'wrong' as const, label: `Erros (${wrongQuestionsCount})` },
                ...(powersQuestionsCount > 0
                  ? [{ id: 'powers' as const, label: `⚡ Poderes (${powersQuestionsCount})` }]
                  : []),
              ].map(f => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={qFilter === f.id}
                  onClick={() => {
                    playSfx.click()
                    setQFilter(f.id)
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition-colors ${
                    qFilter === f.id
                      ? 'bg-cyan-600 border-cyan-400 text-white'
                      : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-52">
              <label htmlFor="duel-qa-search" className="sr-only">
                Buscar nas questões
              </label>
              <Search
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="duel-qa-search"
                type="search"
                value={qSearch}
                onChange={e => setQSearch(e.target.value)}
                placeholder="Buscar enunciado..."
                className="w-full rounded-xl pl-8 pr-7 py-1.5 text-xs text-white"
              />
              {qSearch && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => setQSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {filteredQuestions.length === 0 ? (
          <div className="play-card rounded-3xl p-10 text-center text-sm text-slate-300">
            Nenhuma questão corresponde ao filtro selecionado.
          </div>
        ) : (
          <ol className="space-y-4">
            {filteredQuestions.map((q, idx) => {
              const myAns = q.myAnswer
              const oppAns = q.opponentAnswer

              return (
                <motion.li
                  key={q.id}
                  initial={reducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.24) }}
                  className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-white/12"
                >
                  {/* Question Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-xs font-black text-violet-200">
                        Questão {q.order}
                      </h3>
                      {q.isReserveSwap && (
                        <span className="px-2.5 py-1 rounded-full bg-teal-500/20 border border-teal-400/35 text-[11px] font-black text-teal-200">
                          🔄 Questão Reserva (Troca)
                        </span>
                      )}
                      {myAns?.powerUsed && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-[11px] font-black text-amber-200">
                          {PLAY_POWERS[myAns.powerUsed as PlayPowerType]?.emoji}{' '}
                          {PLAY_POWERS[myAns.powerUsed as PlayPowerType]?.label}
                        </span>
                      )}
                    </div>

                    {myAns && !myAns.notAnswered && (
                      <div className="flex items-center gap-2 text-xs font-black tabular-nums">
                        {!myAns.isTimeout && (
                          <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 border border-white/10 text-slate-200 inline-flex items-center gap-1">
                            <Clock size={12} aria-hidden="true" /> {myAns.timeUsed}s
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-1 rounded-lg border ${
                            myAns.isCorrect
                              ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                              : myAns.shieldActivated
                                ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                                : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                          }`}
                        >
                          {myAns.isCorrect
                            ? `+${myAns.pointsEarned} pts`
                            : myAns.shieldActivated
                              ? '🛡️ Escudo'
                              : '0 pts'}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Question Text & Images */}
                  <QuestionStemWithImages
                    questionText={q.questionText}
                    questionImages={q.questionImages}
                    variant="preview"
                    textClassName="text-base sm:text-lg font-extrabold text-white leading-snug"
                  />

                  {/* Options Grid */}
                  <div
                    className={`grid grid-cols-1 ${q.options.length > 1 ? 'sm:grid-cols-2' : ''} gap-2.5`}
                  >
                    {q.options.map((opt, oIdx) => {
                      const isPickedByMe =
                        Boolean(myAns && !myAns.notAnswered && myAns.selectedOptionId === opt.id)
                      const isPickedByOpp =
                        Boolean(oppAns && !oppAns.notAnswered && oppAns.selectedOptionId === opt.id)
                      const isCorrect = opt.isCorrect

                      return (
                        <div
                          key={opt.id}
                          className={`rounded-2xl p-3.5 border space-y-2 transition-all ${
                            isCorrect
                              ? 'bg-emerald-500/15 border-emerald-400/55'
                              : isPickedByMe
                                ? 'bg-rose-500/15 border-rose-400/55'
                                : 'bg-slate-950/65 border-white/10'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <span
                                className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                                  isCorrect
                                    ? 'bg-emerald-500 text-slate-950'
                                    : isPickedByMe
                                      ? 'bg-rose-500 text-white'
                                      : 'bg-white/10 text-slate-200'
                                }`}
                              >
                                {SHAPES[oIdx % SHAPES.length]}
                              </span>
                              <QuestionOptionContent
                                opt={{ text: opt.text, imageUrl: opt.imageUrl }}
                                textClassName="text-sm font-bold text-white leading-snug"
                                imageClassName="max-h-24"
                              />
                            </div>

                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {isCorrect && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-[10px] font-black text-emerald-200 inline-flex items-center gap-1">
                                  <CheckCircle2 size={10} aria-hidden="true" /> Correta
                                </span>
                              )}
                              {isPickedByMe && (
                                <span
                                  className={`px-2 py-0.5 rounded-full border text-[10px] font-black inline-flex items-center gap-1 ${
                                    isCorrect
                                      ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                                      : 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                                  }`}
                                >
                                  {!isCorrect && <XCircle size={10} aria-hidden="true" />}
                                  {isGuardian ? 'Assinalada' : 'Sua escolha'}
                                </span>
                              )}
                              {isPickedByOpp && (
                                <span className="px-2 py-0.5 rounded-full bg-pink-500/20 border border-pink-400/45 text-[10px] font-black text-pink-200">
                                  ⚔️ Rival
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Answer Telemetry & Score Breakdown */}
                  {myAns && (
                    <div
                      className={`rounded-2xl p-3.5 border space-y-2 text-xs ${
                        myAns.notAnswered
                          ? 'bg-slate-900/80 border-white/10 text-slate-300'
                          : myAns.isCorrect
                            ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-100'
                            : myAns.shieldActivated
                              ? 'bg-cyan-500/12 border-cyan-400/35 text-cyan-100'
                              : 'bg-rose-500/12 border-rose-400/35 text-rose-100'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                        <div className="flex items-center gap-2 flex-wrap">
                          {myAns.notAnswered ? (
                            <span>— Não respondeu esta questão</span>
                          ) : myAns.isTimeout ? (
                            <span>⏱️ Tempo esgotado (nenhuma alternativa assinalada)</span>
                          ) : myAns.isCorrect ? (
                            <span className="inline-flex items-center gap-1 font-black">
                              <CheckCircle2 size={14} className="text-emerald-300" aria-hidden="true" />
                              {isGuardian
                                ? `${mySide.playerName.split(' ')[0]} acertou!`
                                : 'Você acertou!'}
                            </span>
                          ) : myAns.shieldActivated ? (
                            <span className="inline-flex items-center gap-1 font-black">
                              <Shield size={14} className="text-cyan-300" aria-hidden="true" />
                              Errou, mas o Escudo protegeu o combo!
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-black">
                              <XCircle size={14} className="text-rose-300" aria-hidden="true" />
                              Resposta incorreta
                            </span>
                          )}
                        </div>

                        {oppAns && !oppAns.notAnswered && (
                          <span
                            className={`px-2.5 py-0.5 rounded-xl border text-[11px] font-bold ${
                              oppAns.isCorrect
                                ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                                : 'bg-slate-900/70 border-white/10 text-slate-300'
                            }`}
                          >
                            Rival ({oppAns.playerName.split(' ')[0]}):{' '}
                            {oppAns.isTimeout
                              ? 'Tempo esgotado'
                              : `${oppAns.isCorrect ? '✓' : '✕'} ${oppAns.pointsEarned} pts (${oppAns.timeUsed}s)`}
                          </span>
                        )}
                      </div>

                      {myAns.isCorrect && myAns.pointsEarned > 0 && (
                        <div className="pt-1.5 border-t border-white/10 flex justify-start">
                          <ScoreCalculationBreakdown
                            compact
                            pointsEarned={myAns.pointsEarned}
                            speedBonus={myAns.speedBonus}
                            streakBonus={myAns.streakBonus}
                            comboMultiplier={myAns.comboMultiplier}
                            burnBonusPct={myAns.energyBurnBonus}
                            maxBetActive={myAns.maxBetActive}
                            doubleChoiceActive={myAns.doubleChoiceActive}
                            bombaRelogioBonusPoints={myAns.bombaRelogioBonusPoints}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Pedagogical Explanation */}
                  {q.explanation && (
                    <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3.5 text-xs text-slate-200 leading-relaxed">
                      <strong className="text-amber-300">💡 Explicação:</strong> {q.explanation}
                    </div>
                  )}
                </motion.li>
              )
            })}
          </ol>
        )}
      </section>
    </div>
  )
}

'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowDownUp,
  ArrowLeft,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Crown,
  Flame,
  Globe,
  HelpCircle,
  Loader2,
  Lock,
  Search,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Users,
  X,
  XCircle,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { AnimatedNumber } from '@/components/impacto-play/DuelResultCinematic'
import { RoomStatsDashboard } from '@/components/impacto-play/history/RoomStatsDashboard'
import {
  QuestionOptionContent,
  QuestionStemWithImages,
} from '@/components/impacto-play/QuestionMediaContent'
import { ScoreFormulaNote } from '@/components/impacto-play/ScoreCalculationBreakdown'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import type {
  RoomHistoryDetail,
  RoomParticipantReport,
} from '@/lib/impacto-play/roomHistory'
import { PLAY_POWERS, PLAY_THEMES, type PlayPowerType } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface RoomHistoryDetailViewProps {
  roomId: string
  alunoId?: string
  backHref: string
  backLabel: string
  initialTab?: DetailTab
}

type DetailTab = 'participants' | 'stats' | 'questions'
type ParticipantSort = 'rank' | 'score' | 'accuracy' | 'time'
type QuestionFilter = 'all' | 'correct' | 'wrong' | 'hard'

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

export function RoomHistoryDetailView({
  roomId,
  alunoId = '',
  backHref,
  backLabel,
  initialTab = 'participants',
}: RoomHistoryDetailViewProps) {
  const { withPlayContext } = usePlayContextParams()
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [detail, setDetail] = useState<RoomHistoryDetail | null>(null)
  const [actorInfo, setActorInfo] = useState<{
    playerId: string
    isStaff: boolean
    isGuardianReadOnly: boolean
    displayName: string
  } | null>(null)

  const [tab, setTab] = useState<DetailTab>(initialTab)
  const [participantSearch, setParticipantSearch] = useState('')
  const [participantSort, setParticipantSort] = useState<ParticipantSort>('rank')
  const [questionFilter, setQuestionFilter] = useState<QuestionFilter>('all')
  const [selectedStudentId, setSelectedStudentId] = useState<string>('all')

  const tabRefs = useRef<Record<DetailTab, HTMLButtonElement | null>>({
    participants: null,
    stats: null,
    questions: null,
  })

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const loadDetail = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const res = await apiFetch(withPlayContext(`/api/impacto-play/rooms/${roomId}/history`, alunoId), {
        cache: 'no-store',
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Erro ao carregar detalhes da sala.')
      setDetail(json.history)
      setActorInfo(json.actor || null)
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível carregar o histórico desta sala.')
    } finally {
      setLoading(false)
    }
  }, [roomId, alunoId, withPlayContext])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const order: DetailTab[] = ['participants', 'stats', 'questions']
    const idx = order.indexOf(tab)
    let next: DetailTab | null = null
    if (e.key === 'ArrowRight') next = order[(idx + 1) % order.length]
    else if (e.key === 'ArrowLeft') next = order[(idx - 1 + order.length) % order.length]
    else if (e.key === 'Home') next = order[0]
    else if (e.key === 'End') next = order[order.length - 1]
    if (next) {
      e.preventDefault()
      playSfx.click()
      setTab(next)
      tabRefs.current[next]?.focus()
    }
  }

  const filteredParticipants = useMemo(() => {
    if (!detail) return []
    const q = participantSearch.trim().toLowerCase()
    const list = q
      ? detail.participants.filter(
          p =>
            p.playerName.toLowerCase().includes(q) ||
            p.className.toLowerCase().includes(q) ||
            p.serie.toLowerCase().includes(q)
        )
      : detail.participants

    return [...list].sort((a, b) => {
      if (participantSort === 'score') return b.detailedScore - a.detailedScore || a.rank - b.rank
      if (participantSort === 'accuracy') return b.accuracyPct - a.accuracyPct || b.score - a.score
      if (participantSort === 'time') {
        const at = a.avgTimeUsed || 999
        const bt = b.avgTimeUsed || 999
        return at - bt || a.rank - b.rank
      }
      return a.rank - b.rank
    })
  }, [detail, participantSearch, participantSort])

  const focusedParticipant: RoomParticipantReport | null = useMemo(() => {
    if (!detail) return null
    if (detail.canViewAllParticipantAnswers && selectedStudentId !== 'all') {
      return detail.participants.find(p => p.playerId === selectedStudentId) || null
    }
    return detail.myResult
  }, [detail, selectedStudentId])

  const filteredQuestions = useMemo(() => {
    if (!detail) return []
    return detail.questions.filter(q => {
      if (questionFilter === 'all') return true
      const focusedAns =
        detail.canViewAllParticipantAnswers && selectedStudentId !== 'all'
          ? q.participantAnswers.find(pa => pa.playerId === selectedStudentId) || null
          : q.myAnswer

      if (questionFilter === 'correct') {
        return focusedAns ? focusedAns.isCorrect : q.accuracyPct >= 70
      }
      if (questionFilter === 'wrong') {
        return focusedAns ? !focusedAns.isCorrect : q.accuracyPct < 70
      }
      if (questionFilter === 'hard') {
        return q.answeredCount > 0 && q.accuracyPct < 50
      }
      return true
    })
  }, [detail, questionFilter, selectedStudentId])

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
        <Loader2 className="animate-spin text-violet-400" size={40} />
        <p className="text-sm font-bold text-slate-300">Carregando relatório da sala...</p>
      </div>
    )
  }

  if (errorMsg || !detail) {
    return (
      <div className="play-card rounded-3xl p-10 text-center space-y-4 max-w-lg mx-auto mt-8 border border-rose-400/35">
        <div className="text-4xl">⚠️</div>
        <h1 className="text-xl font-black text-white play-display">Não foi possível abrir o relatório</h1>
        <p className="text-sm text-slate-300">{errorMsg || 'Sala não encontrada.'}</p>
        <Link
          href={backHref}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-black"
        >
          <ArrowLeft size={14} /> {backLabel}
        </Link>
      </div>
    )
  }

  const { room, winners, isDraw, teamSummary, participants, myResult, questions, stats } = detail
  const themeObj = PLAY_THEMES.find(t => t.id === room.theme) || PLAY_THEMES[0]
  const diffMeta = DIFF_LABELS[room.difficulty] || DIFF_LABELS.medium
  const isGuardian = Boolean(actorInfo?.isGuardianReadOnly)

  const handleInspectStudentAnswers = (playerId: string) => {
    playSfx.click()
    setSelectedStudentId(playerId)
    setQuestionFilter('all')
    setTab('questions')
  }

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="play-card rounded-2xl px-4 py-3 flex items-start justify-between gap-3 border border-white/12">
        <div className="space-y-2 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-black uppercase ${
                room.mode === 'classroom'
                  ? 'bg-violet-500/20 border-violet-400/40 text-violet-200'
                  : room.mode === '2v2'
                    ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                    : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
              }`}
            >
              {room.mode === 'classroom'
                ? '📺 Arena Turma'
                : room.mode === '2v2'
                  ? '🛡️ 2v2 Equipes'
                  : '⚔️ Sala 1v1'}
            </span>

            <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 border border-white/12 text-xs font-bold text-slate-200">
              {themeObj.emoji} {themeObj.label}
            </span>

            <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-black ${diffMeta.cls}`}>
              {diffMeta.label}
            </span>

            {room.code ? (
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-white/12 text-[11px] font-black text-slate-200 inline-flex items-center gap-1">
                <Lock size={11} aria-hidden="true" /> PIN {room.code}
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-black text-emerald-200 inline-flex items-center gap-1">
                <Globe size={11} aria-hidden="true" /> Sala Pública
              </span>
            )}
          </div>

          <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
            <Calendar size={13} className="text-cyan-300" aria-hidden="true" />
            {formatDateTimePt(room.createdAt)}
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

      {/* Hero: Room Overview & Winners Podium */}
      <section className="play-card rounded-[2rem] p-6 sm:p-8 space-y-6 relative overflow-hidden border border-amber-400/25">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-black text-emerald-200 uppercase tracking-wider">
              <CheckCircle2 size={12} aria-hidden="true" /> Sala Finalizada
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-white play-display">
              {room.title || `${themeObj.emoji} ${themeObj.label}`}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-300 font-medium">
              <span>
                Anfitrião: <strong className="text-white">{room.hostName}</strong>
              </span>
              {room.turmaNome && (
                <span>
                  Turma: <strong className="text-cyan-200">{room.turmaNome}</strong>
                </span>
              )}
              {room.autoBalance && room.autoBalanceGrade && (
                <span>
                  Balanceamento IA: <strong className="text-violet-200">{room.autoBalanceGrade}</strong>
                </span>
              )}
              <span>
                {room.totalQuestions} questões • {room.timePerQuestion}s/questão
              </span>
              <span>
                {room.powersEnabled ? `⚡ ${room.allowedPowers.length} poderes ativos` : '🚫 Sem poderes'}
              </span>
            </div>
          </div>

          {/* Room Stats Mini Bento */}
          <div className="grid grid-cols-3 gap-2 sm:gap-2.5 w-full lg:w-auto shrink-0">
            <div className="rounded-2xl bg-slate-950/75 border border-white/10 px-2.5 sm:px-4 py-2.5 text-center">
              <div className="text-[9px] sm:text-[10px] font-black uppercase text-slate-400">Participantes</div>
              <div className="text-base sm:text-lg font-black text-white tabular-nums">{stats.participantCount}</div>
            </div>
            <div className="rounded-2xl bg-slate-950/75 border border-white/10 px-2.5 sm:px-4 py-2.5 text-center">
              <div className="text-[9px] sm:text-[10px] font-black uppercase text-slate-400">Média Acertos</div>
              <div className="text-base sm:text-lg font-black text-emerald-300 tabular-nums">{stats.avgAccuracy}%</div>
            </div>
            <div className="rounded-2xl bg-slate-950/75 border border-white/10 px-2.5 sm:px-4 py-2.5 text-center">
              <div className="text-[9px] sm:text-[10px] font-black uppercase text-slate-400">Maior Placar</div>
              <div className="text-base sm:text-lg font-black text-amber-300 tabular-nums">{stats.highestScore}</div>
            </div>
          </div>
        </div>

        {/* 2v2 Team Scoreboard */}
        {room.mode === '2v2' && teamSummary && (
          <div className="rounded-2xl bg-slate-950/70 border border-white/12 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span
                className={`px-3 py-1.5 rounded-xl border text-xs font-black ${
                  teamSummary.winningTeam === 'A'
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200'
                }`}
              >
                {teamSummary.winningTeam === 'A' ? '🏆 Equipe A Venceu' : 'Equipe A'}
              </span>
              <span className="text-lg font-black text-cyan-300 tabular-nums">
                {teamSummary.teamAScore} pts ({teamSummary.teamACorrect} acertos)
              </span>
            </div>

            <span className="text-xs font-black uppercase tracking-widest text-slate-400">
              {teamSummary.winningTeam === 'draw' ? '🤝 EMPATE' : 'VS'}
            </span>

            <div className="flex items-center gap-3">
              <span className="text-lg font-black text-pink-300 tabular-nums">
                {teamSummary.teamBScore} pts ({teamSummary.teamBCorrect} acertos)
              </span>
              <span
                className={`px-3 py-1.5 rounded-xl border text-xs font-black ${
                  teamSummary.winningTeam === 'B'
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-pink-500/15 border-pink-400/35 text-pink-200'
                }`}
              >
                {teamSummary.winningTeam === 'B' ? '🏆 Equipe B Venceu' : 'Equipe B'}
              </span>
            </div>
          </div>
        )}

        {/* Winners Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-violet-500/12 to-cyan-500/12 border border-amber-400/35 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/45 text-amber-300 flex items-center justify-center shrink-0">
              <Crown size={20} aria-hidden="true" />
            </div>
            <div>
              <div className="text-[11px] font-black uppercase tracking-wider text-amber-200">
                {winners.length === 0
                  ? 'Sem Vencedor Definido'
                  : isDraw
                    ? `Empate em 1º Lugar (${winners.length} vencedores)`
                    : 'Vencedor da Sala'}
              </div>
              <div className="text-base font-black text-white">
                {winners.length === 0
                  ? 'Nenhum participante concluiu com pontuação positiva.'
                  : winners.map(w => w.playerName).join(' • ')}
              </div>
            </div>
          </div>
          {winners.length > 0 && (
            <div className="px-4 py-2 rounded-xl bg-slate-950/75 border border-amber-400/40 text-amber-300 font-black text-sm tabular-nums">
              {winners[0].detailedScore} pts • {winners[0].correctCount}/{room.totalQuestions} acertos
            </div>
          )}
        </div>

        {/* Top 3 Podium Cards */}
        {participants.length > 0 && (() => {
          const podiumList = participants.slice(0, 3)
          const podiumGridCls =
            podiumList.length === 1
              ? 'grid grid-cols-1 max-w-sm mx-auto gap-4'
              : podiumList.length === 2
                ? 'grid grid-cols-1 sm:grid-cols-2 max-w-2xl mx-auto gap-4 items-end'
                : 'grid grid-cols-1 sm:grid-cols-3 gap-4 items-end'

          return (
            <div className={podiumGridCls}>
              {podiumList.map((p, idx) => (
                <div
                  key={p.playerId}
                  className={`rounded-3xl p-5 border flex flex-col items-center text-center gap-2.5 ${
                    idx === 0
                      ? `bg-gradient-to-b from-amber-500/18 via-amber-950/20 to-slate-950/85 border-amber-400/55 shadow-[0_0_28px_rgba(251,191,36,0.18)] ${
                          podiumList.length >= 3 ? 'sm:order-2 sm:pb-6' : ''
                        }`
                      : idx === 1
                        ? `play-subcard border-slate-300/35 ${podiumList.length >= 3 ? 'sm:order-1' : ''}`
                        : 'play-subcard border-orange-400/35 sm:order-3'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-2xl">{idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}</span>
                    {p.isWinner && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                        Vencedor
                      </span>
                    )}
                  </div>
                  <AvatarComposer
                    avatarUrl={p.avatarCompose?.avatarUrl}
                    backgroundUrl={p.avatarCompose?.backgroundUrl}
                    borderUrl={p.avatarCompose?.borderUrl}
                    stickerUrls={p.avatarCompose?.stickerUrls}
                    passivePowerIds={p.avatarCompose?.passivePowers || []}
                    size={idx === 0 ? 'lg' : 'md'}
                    isFloating={idx === 0}
                    animate={false}
                  />
                  <div className="space-y-0.5 min-w-0 max-w-full">
                    <div className="text-sm font-black text-white break-words">
                      {p.playerName} {p.isCurrentPlayer ? '(Você)' : ''}
                    </div>
                    {(p.className || p.serie) && (
                      <div className="text-[11px] font-semibold text-slate-300 truncate">
                        {p.className || p.serie}
                      </div>
                    )}
                  </div>
                  <div className="text-xl font-black text-amber-300 tabular-nums">
                    <AnimatedNumber to={p.detailedScore} suffix=" pts" />
                  </div>
                  <div className="text-xs font-bold text-emerald-300">
                    {p.score}/{room.totalQuestions} acertos ({p.accuracyPct}%)
                  </div>
                </div>
              ))}
            </div>
          )
        })()}

        {/* Personal Performance Summary Strip (when student/guardian participated) */}
        {myResult && (
          <div className="rounded-2xl bg-cyan-500/10 border border-cyan-400/35 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-black uppercase tracking-wider text-cyan-200 flex items-center gap-1.5">
                <Sparkles size={14} className="text-amber-300" aria-hidden="true" />
                {isGuardian ? `Desempenho de ${myResult.playerName}` : 'Seu Desempenho nesta Sala'}
              </span>
              <span className="text-xs font-black text-white">
                #{myResult.rank} de {participants.length} participantes
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Pontuação</div>
                <div className="text-base font-black text-cyan-300 tabular-nums">{myResult.detailedScore} pts</div>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Acertos</div>
                <div className="text-base font-black text-emerald-300 tabular-nums">
                  {myResult.score}/{room.totalQuestions}
                </div>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Precisão</div>
                <div className="text-base font-black text-white tabular-nums">{myResult.accuracyPct}%</div>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-center">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Melhor Combo</div>
                <div className="text-base font-black text-orange-300 tabular-nums">{myResult.maxStreak}x</div>
              </div>
              <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-center col-span-2 sm:col-span-1">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Tempo Médio</div>
                <div className="text-base font-black text-violet-200 tabular-nums">
                  {myResult.avgTimeUsed > 0 ? `${myResult.avgTimeUsed}s` : '—'}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Accessible Tabs: Participantes e Pontuação | Estatísticas Completas | Perguntas e Respostas */}
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label="Seções do histórico da sala"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-3 sm:inline-flex bg-slate-900/90 p-1.5 rounded-2xl border border-white/15 gap-1 w-full sm:w-fit"
        >
          <button
            ref={el => {
              tabRefs.current.participants = el
            }}
            type="button"
            role="tab"
            id="room-tab-participants"
            aria-selected={tab === 'participants'}
            tabIndex={tab === 'participants' ? 0 : -1}
            onClick={() => {
              playSfx.click()
              setTab('participants')
            }}
            className={`px-2.5 sm:px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer transition-colors border-b-2 ${
              tab === 'participants'
                ? 'bg-violet-600/35 text-white border-b-violet-400'
                : 'text-slate-300 hover:text-white border-b-transparent'
            }`}
          >
            <Users size={15} className="shrink-0" aria-hidden="true" />
            <span className="sm:hidden truncate">Alunos ({participants.length})</span>
            <span className="hidden sm:inline whitespace-nowrap">Participantes e Pontuação ({participants.length})</span>
          </button>

          <button
            ref={el => {
              tabRefs.current.stats = el
            }}
            type="button"
            role="tab"
            id="room-tab-stats"
            aria-selected={tab === 'stats'}
            tabIndex={tab === 'stats' ? 0 : -1}
            onClick={() => {
              playSfx.click()
              setTab('stats')
            }}
            className={`px-2.5 sm:px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer transition-colors border-b-2 ${
              tab === 'stats'
                ? 'bg-emerald-600/35 text-white border-b-emerald-400'
                : 'text-slate-300 hover:text-white border-b-transparent'
            }`}
          >
            <BarChart3 size={15} className="shrink-0" aria-hidden="true" />
            <span className="sm:hidden truncate">Estatísticas</span>
            <span className="hidden sm:inline whitespace-nowrap">Estatísticas Completas</span>
          </button>

          <button
            ref={el => {
              tabRefs.current.questions = el
            }}
            type="button"
            role="tab"
            id="room-tab-questions"
            aria-selected={tab === 'questions'}
            tabIndex={tab === 'questions' ? 0 : -1}
            onClick={() => {
              playSfx.click()
              setTab('questions')
            }}
            className={`px-2.5 sm:px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 sm:gap-2 cursor-pointer transition-colors border-b-2 ${
              tab === 'questions'
                ? 'bg-cyan-600/35 text-white border-b-cyan-400'
                : 'text-slate-300 hover:text-white border-b-transparent'
            }`}
          >
            <HelpCircle size={15} className="shrink-0" aria-hidden="true" />
            <span className="sm:hidden truncate">Q&amp;A ({questions.length})</span>
            <span className="hidden sm:inline whitespace-nowrap">Perguntas e Respostas ({questions.length})</span>
          </button>
        </div>

        {/* TAB: ESTATÍSTICAS COMPLETAS DA SALA */}
        <div role="tabpanel" aria-labelledby="room-tab-stats" hidden={tab !== 'stats'}>
          {tab === 'stats' && (
            <RoomStatsDashboard
              detail={detail}
              onInspectStudentAnswers={handleInspectStudentAnswers}
              onOpenQuestionsTab={filter => {
                setSelectedStudentId('all')
                setQuestionFilter(filter || 'all')
                setTab('questions')
              }}
            />
          )}
        </div>

        {/* TAB 1: PARTICIPANTES E PONTUAÇÃO */}
        <div role="tabpanel" aria-labelledby="room-tab-participants" hidden={tab !== 'participants'}>
          {tab === 'participants' && (
            <div className="play-card rounded-3xl p-4 sm:p-6 space-y-4">
              <h2 className="sr-only">Participantes e Pontuação</h2>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="relative w-full md:max-w-xs">
                  <label htmlFor="participants-search" className="sr-only">
                    Buscar participante
                  </label>
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="participants-search"
                    type="search"
                    value={participantSearch}
                    onChange={e => setParticipantSearch(e.target.value)}
                    placeholder="Filtrar participante ou turma..."
                    className="w-full rounded-xl pl-9 pr-8 py-2 text-xs text-white"
                  />
                  {participantSearch && (
                    <button
                      type="button"
                      aria-label="Limpar filtro"
                      onClick={() => setParticipantSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 mr-1 inline-flex items-center gap-1">
                    <ArrowDownUp size={12} aria-hidden="true" /> Ordenar:
                  </span>
                  {[
                    { id: 'rank' as const, label: 'Classificação' },
                    { id: 'score' as const, label: 'Pontuação' },
                    { id: 'accuracy' as const, label: 'Acertos' },
                    { id: 'time' as const, label: 'Velocidade' },
                  ].map(s => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={participantSort === s.id}
                      onClick={() => setParticipantSort(s.id)}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
                        participantSort === s.id
                          ? 'bg-violet-600 border-violet-400 text-white'
                          : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredParticipants.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-300">
                  Nenhum participante encontrado.
                </div>
              ) : (
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="participants-table-caption"
                  className="play-table-wrapper border border-white/12"
                >
                  <table>
                    <caption id="participants-table-caption" className="sr-only">
                      Participantes, pontuação, acertos e desempenho na sala
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col" className="w-11 text-center">#</th>
                        <th scope="col">Participante</th>
                        <th scope="col">Acertos</th>
                        <th scope="col" className="text-center">Combo</th>
                        <th scope="col" className="text-center">Tempo</th>
                        <th scope="col" className="text-center">Poderes</th>
                        <th scope="col" className="text-right">Pontuação</th>
                        <th scope="col" className="text-center">Status</th>
                        {detail.canViewAllParticipantAnswers && (
                          <th scope="col" className="text-right">Q&amp;A</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredParticipants.map(p => (
                        <tr
                          key={p.playerId}
                          data-current-player={p.isCurrentPlayer ? 'true' : undefined}
                          data-winner={p.isWinner ? 'true' : undefined}
                        >
                          <td data-col="rank" data-label="Posição" className="text-center font-black text-white whitespace-nowrap">
                            {p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank === 3 ? '🥉' : `#${p.rank}`}
                          </td>

                          <th scope="row" className="text-left font-normal">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="play-mobile-rank-pill items-center justify-center w-8 h-8 rounded-xl bg-slate-900 border border-white/15 font-black text-xs text-white shrink-0">
                                {p.rank === 1 ? '🥇' : p.rank === 2 ? '🥈' : p.rank === 3 ? '🥉' : `#${p.rank}`}
                              </span>
                              <AvatarComposer
                                avatarUrl={p.avatarCompose?.avatarUrl}
                                backgroundUrl={p.avatarCompose?.backgroundUrl}
                                borderUrl={p.avatarCompose?.borderUrl}
                                passivePowerIds={p.avatarCompose?.passivePowers || []}
                                size="xs"
                                animate={false}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="font-black text-white text-sm flex items-center gap-1.5 flex-wrap leading-snug">
                                  <span className="break-words">{p.playerName}</span>
                                  {p.isCurrentPlayer && (
                                    <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/45 text-[10px] font-black text-cyan-200 shrink-0">
                                      Você
                                    </span>
                                  )}
                                  {room.mode === '2v2' && (
                                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-bold text-slate-200 shrink-0">
                                      Eq. {p.team}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px] text-slate-300 mt-0.5 flex-wrap">
                                  <span className="text-cyan-300 font-bold">Nív. {p.level}</span>
                                  {(p.className || p.serie) && (
                                    <span className="truncate">• {p.className || p.serie}</span>
                                  )}
                                  <TierBadge wins={p.duelWins} size="xs" showLabel={false} />
                                </div>
                              </div>
                            </div>
                          </th>

                          <td data-label="Acertos">
                            <div className="flex flex-col items-end sm:items-start gap-1">
                              <div className="flex items-center gap-1.5 whitespace-nowrap">
                                <span className="font-black text-emerald-300 tabular-nums text-xs sm:text-sm">
                                  {p.score}/{room.totalQuestions}
                                </span>
                                <span className="text-[11px] font-bold text-slate-300 tabular-nums">
                                  ({p.accuracyPct}%)
                                </span>
                              </div>
                              <div className="w-16 h-1.5 rounded-full bg-white/10 overflow-hidden hidden sm:block">
                                <div
                                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 rounded-full"
                                  style={{ width: `${p.accuracyPct}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          <td data-label="Melhor Combo" className="text-center font-bold text-orange-300 tabular-nums whitespace-nowrap">
                            {p.maxStreak > 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs sm:text-sm">
                                <Flame size={13} className="text-orange-400" aria-hidden="true" /> {p.maxStreak}x
                              </span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>

                          <td data-label="Tempo Médio" className="text-center text-xs font-bold text-slate-200 tabular-nums whitespace-nowrap">
                            {p.avgTimeUsed > 0 ? `${p.avgTimeUsed}s` : '—'}
                          </td>

                          <td data-label="Poderes" className="text-center">
                            {p.powersUsed.length > 0 ? (
                              <span className="inline-flex items-center justify-end sm:justify-center flex-wrap gap-1">
                                {p.powersUsed.map(pid => (
                                  <span key={pid} title={PLAY_POWERS[pid]?.label || pid}>
                                    {PLAY_POWERS[pid]?.emoji || '⚡'}
                                  </span>
                                ))}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>

                          <td data-label="Pontuação" className="text-right font-black text-amber-300 tabular-nums whitespace-nowrap text-sm">
                            {p.detailedScore.toLocaleString('pt-BR')} pts
                          </td>

                          <td data-label="Status" className="text-center whitespace-nowrap">
                            {p.hasForfeit ? (
                              <span className="px-2.5 py-1 rounded-full bg-rose-500/18 border border-rose-400/40 text-[11px] font-black text-rose-200">
                                Desistiu
                              </span>
                            ) : p.isWinner ? (
                              <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/45 text-[11px] font-black text-amber-200">
                                🏆 {isDraw ? 'Empate' : 'Vencedor'}
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-full bg-emerald-500/18 border border-emerald-400/40 text-[11px] font-black text-emerald-200">
                                Concluiu
                              </span>
                            )}
                          </td>

                          {detail.canViewAllParticipantAnswers && (
                            <td data-col="actions" data-label="Respostas" className="text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => handleInspectStudentAnswers(p.playerId)}
                                className="w-full sm:w-auto px-3 py-1.5 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/40 text-xs font-black text-cyan-200 cursor-pointer transition-colors"
                              >
                                Ver Q&amp;A
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* TAB 2: PERGUNTAS E RESPOSTAS */}
        <div role="tabpanel" aria-labelledby="room-tab-questions" hidden={tab !== 'questions'}>
          {tab === 'questions' && (
            <div className="space-y-4">
              <h2 className="sr-only">Perguntas e Respostas</h2>
              {/* Filter Bar */}
              <div className="play-card rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 border border-white/12">
                <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
                  {detail.canViewAllParticipantAnswers && participants.length > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                      <label htmlFor="qa-student-filter" className="text-xs font-black text-slate-300 shrink-0">
                        Participante:
                      </label>
                      <select
                        id="qa-student-filter"
                        value={selectedStudentId}
                        onChange={e => setSelectedStudentId(e.target.value)}
                        className="w-full sm:w-auto max-w-full rounded-xl px-3 py-2 text-xs font-bold"
                      >
                        <option value="all">Visão Geral da Sala (Todos)</option>
                        {participants.map(p => (
                          <option key={p.playerId} value={p.playerId}>
                            #{p.rank} {p.playerName} ({p.score}/{room.totalQuestions} • {p.detailedScore} pts)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {focusedParticipant && (
                    <span className="px-3 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-400/35 text-xs font-bold text-cyan-100">
                      Mostrando respostas de <strong>{focusedParticipant.playerName}</strong>
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { id: 'all' as const, label: `Todas (${questions.length})` },
                    ...(focusedParticipant
                      ? [
                          { id: 'correct' as const, label: 'Acertos' },
                          { id: 'wrong' as const, label: 'Erros' },
                        ]
                      : [{ id: 'hard' as const, label: 'Mais Erradas (<50%)' }]),
                  ].map(f => (
                    <button
                      key={f.id}
                      type="button"
                      aria-pressed={questionFilter === f.id}
                      onClick={() => setQuestionFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                        questionFilter === f.id
                          ? 'bg-cyan-600 border-cyan-400 text-white'
                          : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredQuestions.length === 0 ? (
                <div className="play-card rounded-3xl p-10 text-center text-sm text-slate-300">
                  Nenhuma questão corresponde ao filtro selecionado.
                </div>
              ) : (
                <ol className="space-y-4">
                  {filteredQuestions.map(q => {
                    const focusedAnswer =
                      detail.canViewAllParticipantAnswers && selectedStudentId !== 'all'
                        ? q.participantAnswers.find(pa => pa.playerId === selectedStudentId) || null
                        : q.myAnswer

                    return (
                      <li
                        key={q.id}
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
                          </div>

                          <div className="flex items-center gap-2 flex-wrap text-xs font-bold">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 border border-white/10 text-emerald-300 inline-flex items-center gap-1">
                              <Target size={12} aria-hidden="true" />
                              {q.correctCount}/{q.answeredCount} acertaram ({q.accuracyPct}%)
                            </span>
                            {q.avgTimeUsed > 0 && (
                              <span className="px-2.5 py-1 rounded-lg bg-slate-950/75 border border-white/10 text-slate-200 inline-flex items-center gap-1">
                                <Clock size={12} aria-hidden="true" /> {q.avgTimeUsed}s média
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Question Text & Images */}
                        <QuestionStemWithImages
                          questionText={q.questionText}
                          questionImages={q.questionImages}
                          variant="preview"
                          textClassName="text-base sm:text-lg font-extrabold text-white leading-snug"
                        />

                        {/* Options Grid with Gabarito + Selection + Distribution */}
                        <div
                          className={`grid grid-cols-1 ${
                            q.options.length > 1 ? 'sm:grid-cols-2' : ''
                          } gap-2.5`}
                        >
                          {q.options.map((opt, oIdx) => {
                            const isPickedByFocused =
                              focusedAnswer && !focusedAnswer.notAnswered && focusedAnswer.selectedOptionId === opt.id
                            const isCorrect = opt.isCorrect
                            return (
                              <div
                                key={opt.id}
                                className={`rounded-2xl p-3.5 border space-y-2 transition-all ${
                                  isCorrect
                                    ? 'bg-emerald-500/15 border-emerald-400/55'
                                    : isPickedByFocused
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
                                          : isPickedByFocused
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
                                    {isPickedByFocused && (
                                      <span
                                        className={`px-2 py-0.5 rounded-full border text-[10px] font-black inline-flex items-center gap-1 ${
                                          isCorrect
                                            ? 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
                                            : 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                                        }`}
                                      >
                                        {!isCorrect && <XCircle size={10} aria-hidden="true" />}
                                        {selectedStudentId !== 'all' && detail.canViewAllParticipantAnswers
                                          ? 'Marcada'
                                          : isGuardian
                                            ? 'Escolha do aluno'
                                            : 'Sua escolha'}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Distribution bar */}
                                <div className="flex items-center gap-2 text-[11px] font-bold text-slate-300">
                                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        isCorrect ? 'bg-emerald-400' : 'bg-violet-400/70'
                                      }`}
                                      style={{ width: `${opt.selectedPct}%` }}
                                    />
                                  </div>
                                  <span className="tabular-nums">
                                    {opt.selectedCount} ({opt.selectedPct}%)
                                  </span>
                                </div>
                              </div>
                            )
                          })}
                        </div>

                        {/* Focused Participant Answer Telemetry */}
                        {focusedAnswer && (
                          <div
                            className={`rounded-2xl p-3.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
                              focusedAnswer.notAnswered
                                ? 'bg-slate-900/80 border-white/10 text-slate-300'
                                : focusedAnswer.isCorrect
                                  ? 'bg-emerald-500/12 border-emerald-400/35 text-emerald-100'
                                  : focusedAnswer.shieldActivated
                                    ? 'bg-cyan-500/12 border-cyan-400/35 text-cyan-100'
                                    : 'bg-rose-500/12 border-rose-400/35 text-rose-100'
                            }`}
                          >
                            <div className="flex items-center gap-2 flex-wrap font-bold">
                              {focusedAnswer.notAnswered ? (
                                <span>— Não respondeu esta questão</span>
                              ) : focusedAnswer.isTimeout ? (
                                <span>⏱️ Tempo esgotado (sem alternativa marcada)</span>
                              ) : focusedAnswer.isCorrect ? (
                                <span className="inline-flex items-center gap-1 font-black">
                                  <CheckCircle2 size={14} className="text-emerald-300" aria-hidden="true" />
                                  Resposta correta!
                                </span>
                              ) : focusedAnswer.shieldActivated ? (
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

                              {focusedAnswer.powerUsed && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-black text-amber-200">
                                  {PLAY_POWERS[focusedAnswer.powerUsed as PlayPowerType]?.emoji}{' '}
                                  {PLAY_POWERS[focusedAnswer.powerUsed as PlayPowerType]?.label}
                                </span>
                              )}
                            </div>

                            {!focusedAnswer.notAnswered && (
                              <div className="flex items-center gap-3 font-black tabular-nums">
                                {!focusedAnswer.isTimeout && <span>⏱️ {focusedAnswer.timeUsed}s</span>}
                                <span className="text-amber-300">+{focusedAnswer.pointsEarned} pts</span>
                              </div>
                            )}

                            {focusedAnswer.isCorrect && focusedAnswer.pointsEarned > 0 && (
                              <div className="w-full pt-1.5 border-t border-white/10">
                                <ScoreFormulaNote
                                  compact
                                  pointsEarned={focusedAnswer.pointsEarned}
                                  speedBonus={focusedAnswer.speedBonus}
                                  streakBonus={focusedAnswer.streakBonus}
                                  comboMultiplier={focusedAnswer.comboMultiplier}
                                  burnBonusPct={focusedAnswer.energyBurnBonus}
                                  maxBetActive={focusedAnswer.maxBetActive}
                                  doubleChoiceActive={focusedAnswer.doubleChoiceActive}
                                  bombaRelogioBonusPoints={focusedAnswer.bombaRelogioBonusPoints}
                                />
                              </div>
                            )}
                          </div>
                        )}

                        {/* Explanation */}
                        {q.explanation && (
                          <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3.5 text-xs text-slate-200 leading-relaxed">
                            <strong className="text-amber-300">💡 Explicação:</strong> {q.explanation}
                          </div>
                        )}

                        {/* Opponent summary in 1v1 / 2v2 for students */}
                        {!detail.canViewAllParticipantAnswers && q.participantAnswers.length > 0 && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {q.participantAnswers.map(opp => (
                              <span
                                key={opp.playerId}
                                className={`px-3 py-1 rounded-xl border text-[11px] font-bold ${
                                  opp.notAnswered
                                    ? 'bg-slate-900/70 border-white/10 text-slate-400'
                                    : opp.isCorrect
                                      ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                                      : 'bg-rose-500/10 border-rose-400/25 text-rose-200'
                                }`}
                              >
                                {opp.playerName.split(' ')[0]}:{' '}
                                {opp.notAnswered
                                  ? 'Não respondeu'
                                  : opp.isTimeout
                                    ? 'Tempo esgotado'
                                    : `${opp.isCorrect ? '✓' : '✕'} ${opp.pointsEarned} pts (${opp.timeUsed}s)`}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Full Per-Participant Answers Breakdown for Teachers / Admin */}
                        {detail.canViewAllParticipantAnswers &&
                          selectedStudentId === 'all' &&
                          q.participantAnswers.length > 0 && (
                            <details className="group rounded-2xl bg-slate-950/60 border border-white/10">
                              <summary className="px-4 py-3 text-xs font-black text-cyan-200 cursor-pointer list-none flex items-center justify-between gap-2">
                                <span>
                                  👥 Ver respostas individuais dos participantes ({q.participantAnswers.length})
                                </span>
                                <ChevronDown
                                  size={16}
                                  className="transition-transform group-open:rotate-180 text-slate-300"
                                  aria-hidden="true"
                                />
                              </summary>
                              <div className="px-4 pb-3 pt-1 divide-y divide-white/8">
                                {q.participantAnswers.map(pa => (
                                  <div
                                    key={pa.playerId}
                                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      {pa.notAnswered ? (
                                        <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center text-[10px] font-black shrink-0">
                                          —
                                        </span>
                                      ) : pa.isCorrect ? (
                                        <CheckCircle2 size={15} className="text-emerald-400 shrink-0" />
                                      ) : pa.shieldActivated ? (
                                        <Shield size={15} className="text-cyan-400 shrink-0" />
                                      ) : (
                                        <XCircle size={15} className="text-rose-400 shrink-0" />
                                      )}
                                      <span className="font-bold text-white truncate">{pa.playerName}</span>
                                      {pa.className && (
                                        <span className="text-[11px] text-slate-400 truncate">
                                          ({pa.className})
                                        </span>
                                      )}
                                    </div>

                                    <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                                      <span
                                        className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                                          pa.notAnswered
                                            ? 'bg-slate-900 border-white/10 text-slate-400'
                                            : pa.isTimeout
                                              ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                                              : pa.isCorrect
                                                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                                                : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                                        }`}
                                      >
                                        {pa.notAnswered
                                          ? 'Não respondeu'
                                          : pa.isTimeout
                                            ? 'Tempo esgotado'
                                            : pa.selectedOptionText || `Opção ${pa.selectedOptionId}`}
                                      </span>

                                      {pa.powerUsed && (
                                        <span
                                          title={PLAY_POWERS[pa.powerUsed as PlayPowerType]?.label}
                                          className="text-xs"
                                        >
                                          {PLAY_POWERS[pa.powerUsed as PlayPowerType]?.emoji}
                                        </span>
                                      )}

                                      {!pa.notAnswered && (
                                        <span className="text-slate-300 font-bold tabular-nums">
                                          {pa.isTimeout ? '—' : `${pa.timeUsed}s`} •{' '}
                                          <strong className="text-amber-300">{pa.pointsEarned} pts</strong>
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </details>
                          )}
                      </li>
                    )
                  })}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

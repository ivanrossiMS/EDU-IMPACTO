'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  BarChart3,
  Calendar,
  Clock,
  Crown,
  Flame,
  Gift,
  Globe,
  History,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  Sparkles,
  Target,
  Trophy,
  Users,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { HistoryStatsDashboard } from '@/components/impacto-play/history/HistoryStatsDashboard'
import { RewardCratesHistoryView } from '@/components/impacto-play/history/RewardCratesHistoryView'
import type {
  UnifiedHistoryListItem,
  UnifiedHistoryMode,
  UnifiedHistoryStats,
} from '@/lib/impacto-play/unifiedHistory'
import { PLAY_POWERS, PLAY_THEMES } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface UnifiedHistoryPanelProps {
  alunoId?: string
}

type HistoryTopTab = 'matches' | 'stats' | 'crates'

const MODE_FILTERS: Array<{ id: 'all' | UnifiedHistoryMode; label: string; emoji: string }> = [
  { id: 'all', label: 'Todos os Modos', emoji: '✨' },
  { id: 'solo', label: 'Treino Solo', emoji: '⚡' },
  { id: 'challenge', label: 'Duelos 1v1', emoji: '⚔️' },
  { id: '1v1', label: 'Sala 1v1', emoji: '🎮' },
  { id: '2v2', label: 'Sala 2v2', emoji: '🛡️' },
  { id: 'classroom', label: 'Arena Turma', emoji: '📺' },
]

const DIFF_LABELS: Record<string, { label: string; cls: string }> = {
  easy: { label: 'Fácil', cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200' },
  medium: { label: 'Médio', cls: 'bg-amber-500/15 border-amber-400/35 text-amber-200' },
  hard: { label: 'Difícil', cls: 'bg-rose-500/15 border-rose-400/35 text-rose-200' },
}

const MODE_BADGE_META: Record<UnifiedHistoryMode, { label: string; cls: string }> = {
  solo: {
    label: '⚡ Treino Solo',
    cls: 'bg-cyan-500/18 border-cyan-400/40 text-cyan-200',
  },
  challenge: {
    label: '⚔️ Duelo 1v1',
    cls: 'bg-rose-500/18 border-rose-400/40 text-rose-200',
  },
  '1v1': {
    label: '🎮 Sala 1v1',
    cls: 'bg-fuchsia-500/18 border-fuchsia-400/40 text-fuchsia-200',
  },
  '2v2': {
    label: '🛡️ Sala 2v2',
    cls: 'bg-indigo-500/18 border-indigo-400/40 text-indigo-200',
  },
  classroom: {
    label: '📺 Arena Turma',
    cls: 'bg-violet-500/20 border-violet-400/40 text-violet-200',
  },
}

const EMPTY_STATS: UnifiedHistoryStats = {
  totalMatches: 0,
  participatedMatches: 0,
  completedMatches: 0,
  inProgressMatches: 0,
  winsCount: 0,
  drawsCount: 0,
  lossesCount: 0,
  winRatePct: 0,
  totalQuestionsAnswered: 0,
  totalCorrect: 0,
  overallAccuracyPct: 0,
  totalDetailedScore: 0,
  bestScore: 0,
  bestStreak: 0,
  avgTimeUsed: 0,
  modeBreakdown: {
    solo: { mode: 'solo', count: 0, completedCount: 0, winsCount: 0, accuracyPct: 0, totalScore: 0, bestScore: 0 },
    challenge: { mode: 'challenge', count: 0, completedCount: 0, winsCount: 0, accuracyPct: 0, totalScore: 0, bestScore: 0 },
    '1v1': { mode: '1v1', count: 0, completedCount: 0, winsCount: 0, accuracyPct: 0, totalScore: 0, bestScore: 0 },
    '2v2': { mode: '2v2', count: 0, completedCount: 0, winsCount: 0, accuracyPct: 0, totalScore: 0, bestScore: 0 },
    classroom: { mode: 'classroom', count: 0, completedCount: 0, winsCount: 0, accuracyPct: 0, totalScore: 0, bestScore: 0 },
  },
  themeBreakdown: [],
  powersUsage: [],
  recentTrend: [],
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

function getOutcomeBadge(item: UnifiedHistoryListItem, isGuardian: boolean) {
  if (item.isStaffRoomView) {
    return {
      label: '✅ Sala Encerrada',
      cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
    }
  }
  switch (item.outcome) {
    case 'victory':
      return {
        label: '🏆 Vitória',
        cls: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
      }
    case 'draw':
      return {
        label: '🤝 Empate',
        cls: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200',
      }
    case 'defeat':
      return {
        label: '⚔️ Concluído',
        cls: 'bg-violet-500/18 border-violet-400/40 text-violet-200',
      }
    case 'forfeit':
      return {
        label: '🏳️ Desistência',
        cls: 'bg-rose-500/18 border-rose-400/40 text-rose-200',
      }
    case 'declined':
      return {
        label: '🚫 Recusado',
        cls: 'bg-slate-800 border-white/15 text-slate-300',
      }
    case 'in_progress':
      if (item.mode === 'challenge') {
        if (item.myTurnDone) {
          return {
            label: '⏳ Aguardando Rival',
            cls: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
          }
        }
        return {
          label: isGuardian ? '⏳ Pendente' : '🎯 Sua Vez!',
          cls: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
        }
      }
      return {
        label: '⏳ Em Andamento',
        cls: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
      }
    default:
      return {
        label: '✅ Concluído',
        cls: 'bg-emerald-500/18 border-emerald-400/40 text-emerald-200',
      }
  }
}

export function UnifiedHistoryPanel({ alunoId = '' }: UnifiedHistoryPanelProps) {
  const router = useRouter()
  const reducedMotion = useReducedMotion()
  const { withPlayContext } = usePlayContextParams()

  const [items, setItems] = useState<UnifiedHistoryListItem[]>([])
  const [stats, setStats] = useState<UnifiedHistoryStats>(EMPTY_STATS)
  const [actorInfo, setActorInfo] = useState<{
    playerId: string
    actorRole: 'student' | 'guardian' | 'teacher' | 'admin'
    isStaff: boolean
    isGuardianReadOnly: boolean
    displayName: string
    linkedStudents?: Array<{ id: string; nome: string; turma: string; serie: string }>
  } | null>(null)

  const [activeTab, setActiveTab] = useState<HistoryTopTab>('matches')
  const [modeFilter, setModeFilter] = useState<'all' | UnifiedHistoryMode>('all')
  const [staffScope, setStaffScope] = useState<'all' | 'mine'>('mine')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const tabRefs = useRef<Record<HistoryTopTab, HTMLButtonElement | null>>({
    matches: null,
    stats: null,
    crates: null,
  })

  const loadHistory = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent) setRefreshing(true)
      else setLoading(true)
      setErrorMsg(null)

      try {
        const params = new URLSearchParams()
        if (modeFilter !== 'all') params.set('mode', modeFilter)
        if (staffScope === 'mine') params.set('scope', 'mine')

        const res = await apiFetch(
          withPlayContext(`/api/impacto-play/history?${params.toString()}`, alunoId),
          { cache: 'no-store' }
        )
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao carregar histórico.')

        setItems(Array.isArray(json.items) ? json.items : [])
        if (json.stats) setStats(json.stats)
        if (json.actor) setActorInfo(json.actor)
      } catch (err: any) {
        setErrorMsg(err?.message || 'Não foi possível carregar o histórico.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [alunoId, modeFilter, staffScope, withPlayContext]
  )

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  const isStaff = Boolean(actorInfo?.isStaff)
  const isGuardian = Boolean(actorInfo?.isGuardianReadOnly)
  const linkedStudents = actorInfo?.linkedStudents || []
  const visibleModeFilters = useMemo(
    () =>
      isStaff
        ? MODE_FILTERS.filter(f => f.id === 'all' || f.id === 'classroom' || f.id === '1v1' || f.id === '2v2').map(
            f => (f.id === 'all' ? { ...f, label: 'Todas as Salas' } : f)
          )
        : MODE_FILTERS,
    [isStaff]
  )

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const order: HistoryTopTab[] = ['matches', 'stats', 'crates']
    const idx = order.indexOf(activeTab)
    let next: HistoryTopTab | null = null
    if (e.key === 'ArrowRight') next = order[(idx + 1) % order.length]
    else if (e.key === 'ArrowLeft') next = order[(idx - 1 + order.length) % order.length]
    else if (e.key === 'Home') next = order[0]
    else if (e.key === 'End') next = order[order.length - 1]
    if (next) {
      e.preventDefault()
      playSfx.click()
      setActiveTab(next)
      tabRefs.current[next]?.focus()
    }
  }

  const buildItemHref = (item: UnifiedHistoryListItem): string => {
    const qs = new URLSearchParams()
    qs.set('from', 'historico')

    if (item.hasDetailsAvailable) {
      if (item.sourceType === 'duel') qs.set('kind', 'duel')
      return withPlayContext(`/impacto-play/historico/${item.id}?${qs.toString()}`, alunoId)
    }

    if (item.sourceType === 'duel') {
      if (item.mode === 'solo') {
        return withPlayContext('/impacto-play/solo', alunoId)
      }
      return withPlayContext(`/impacto-play/duelos/${item.id}`, alunoId)
    }

    return withPlayContext(`/impacto-play/historico/${item.id}?${qs.toString()}`, alunoId)
  }

  const hasActiveFilters = modeFilter !== 'all'

  const clearFilters = () => {
    playSfx.click()
    setModeFilter('all')
  }

  const modeCounts = useMemo(
    () => ({
      all: stats.totalMatches,
      solo: stats.modeBreakdown.solo.count,
      challenge: stats.modeBreakdown.challenge.count,
      '1v1': stats.modeBreakdown['1v1'].count,
      '2v2': stats.modeBreakdown['2v2'].count,
      classroom: stats.modeBreakdown.classroom.count,
    }),
    [stats]
  )

  const staffSummary = useMemo(() => {
    const roomsWithStudents = items.filter(i => Number(i.participantCount || 0) > 0)
    const totalParticipants = items.reduce((sum, i) => sum + Number(i.participantCount || 0), 0)
    const weightedAccSum = roomsWithStudents.reduce(
      (sum, i) => sum + Number(i.avgRoomAccuracy ?? 0) * Number(i.participantCount || 0),
      0
    )
    const avgAccuracyPct =
      totalParticipants > 0 ? Math.round(weightedAccSum / totalParticipants) : 0
    const avgParticipantsPerRoom =
      roomsWithStudents.length > 0
        ? Number((totalParticipants / roomsWithStudents.length).toFixed(1))
        : 0

    let topScore = 0
    let topWinnerName = ''
    let topRoomTitle = ''
    for (const item of roomsWithStudents) {
      const w = item.winners[0]
      const sc = Number(w?.detailedScore ?? item.detailedScore ?? 0)
      if (sc > topScore) {
        topScore = sc
        topWinnerName = w?.playerName || ''
        topRoomTitle = item.title
      }
    }

    return {
      totalRooms: items.length,
      classroomCount: items.filter(i => i.mode === 'classroom').length,
      duelsCount: items.filter(i => i.mode === '1v1' || i.mode === '2v2').length,
      roomsWithStudentsCount: roomsWithStudents.length,
      totalParticipants,
      avgParticipantsPerRoom,
      avgAccuracyPct,
      topScore,
      topWinnerName,
      topRoomTitle,
    }
  }, [items])

  const effectiveTab: HistoryTopTab = isStaff ? 'matches' : activeTab

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-white play-display flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500/25 via-violet-500/25 to-pink-500/25 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
              <History size={22} aria-hidden="true" />
            </span>
            <span>{isStaff ? 'Histórico das Salas' : 'Histórico Completo'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1.5 max-w-2xl">
            {isStaff
              ? 'Consulte salas encerradas (Arena Kahoot da Turma, 1v1 e 2v2), participantes, pontuações, estatísticas completas e revisão integral de perguntas e respostas.'
              : isGuardian
                ? `Resultados de todos os modos, estatísticas detalhadas e perguntas e respostas assinaladas de ${actorInfo?.displayName || 'seu filho(a)'}.`
                : 'Todos os seus resultados do Treino Solo, Duelos 1v1, Salas Ao Vivo e Arena da Turma com estatísticas e revisão de respostas.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isGuardian && linkedStudents.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="unified-history-student" className="text-xs font-bold text-slate-300">
                Aluno:
              </label>
              <select
                id="unified-history-student"
                value={actorInfo?.playerId || ''}
                onChange={e => {
                  const nextId = e.target.value
                  router.push(withPlayContext('/impacto-play/historico', nextId))
                }}
                className="rounded-xl px-3 py-2 text-xs font-bold"
              >
                {linkedStudents.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.nome}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => {
              playSfx.click()
              void loadHistory({ silent: true })
            }}
            className="px-4 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-bold text-slate-100 inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
          >
            <RefreshCw
              size={14}
              className={refreshing ? 'animate-spin text-cyan-300' : ''}
              aria-hidden="true"
            />
            <span>Atualizar</span>
          </button>
        </div>
      </header>

      {/* 4 Crisp Summary KPI Cards */}
      <section aria-label="Resumo de desempenho" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="play-card rounded-2xl p-3.5 sm:p-4 border-t-2 border-t-cyan-400/65"
        >
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <History size={13} className="text-cyan-300 shrink-0" aria-hidden="true" />{' '}
            {isStaff ? 'Salas Encerradas' : 'Partidas Totais'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-white play-display mt-1 tabular-nums">
            {isStaff ? staffSummary.totalRooms : stats.totalMatches}
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums">
            {isStaff
              ? `${staffSummary.classroomCount} Arenas • ${staffSummary.duelsCount} 1v1/2v2`
              : `${stats.completedMatches} concluídas${stats.inProgressMatches > 0 ? ` • ${stats.inProgressMatches} em aberto` : ''}`}
          </div>
        </motion.div>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.04 }}
          className="play-card rounded-2xl p-3.5 sm:p-4 border-t-2 border-t-emerald-400/65"
        >
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Target size={13} className="text-emerald-300 shrink-0" aria-hidden="true" />{' '}
            {isStaff ? 'Média da Turma' : 'Taxa de Acerto'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-300 play-display mt-1 tabular-nums">
            {isStaff ? staffSummary.avgAccuracyPct : stats.overallAccuracyPct}%
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums truncate">
            {isStaff
              ? staffSummary.roomsWithStudentsCount > 0
                ? `Em ${staffSummary.roomsWithStudentsCount} ${staffSummary.roomsWithStudentsCount === 1 ? 'sala com alunos' : 'salas com alunos'}`
                : 'Sem respostas registradas'
              : `${stats.totalCorrect}/${stats.totalQuestionsAnswered} questões certas`}
          </div>
        </motion.div>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.08 }}
          className="play-card rounded-2xl p-3.5 sm:p-4 border-t-2 border-t-amber-400/65"
        >
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            {isStaff ? (
              <>
                <Users size={13} className="text-amber-300 shrink-0" aria-hidden="true" /> Participações
              </>
            ) : (
              <>
                <Trophy size={13} className="text-amber-300 shrink-0" aria-hidden="true" /> Vitórias
              </>
            )}
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-300 play-display mt-1 tabular-nums">
            {isStaff ? staffSummary.totalParticipants : stats.winsCount}
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums truncate">
            {isStaff
              ? staffSummary.roomsWithStudentsCount > 0
                ? `Média de ${staffSummary.avgParticipantsPerRoom} por sala`
                : 'Nenhum aluno nas salas'
              : stats.winRatePct > 0
                ? `${stats.winRatePct}% aproveitamento`
                : `${stats.drawsCount} empates`}
          </div>
        </motion.div>

        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.12 }}
          className="play-card rounded-2xl p-3.5 sm:p-4 border-t-2 border-t-violet-400/65"
        >
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Sparkles size={13} className="text-violet-300 shrink-0" aria-hidden="true" />{' '}
            {isStaff ? 'Recorde em Sala' : 'Recorde & Combo'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-violet-200 play-display mt-1 tabular-nums">
            {(isStaff ? staffSummary.topScore : stats.bestScore).toLocaleString('pt-BR')}{' '}
            <span className="text-xs font-bold text-slate-400">pts</span>
          </div>
          <div className="text-[11px] text-slate-400 font-semibold mt-0.5 tabular-nums truncate">
            {isStaff
              ? staffSummary.topWinnerName
                ? `🏆 ${staffSummary.topWinnerName.split(' ')[0]} • ${staffSummary.topRoomTitle}`
                : 'Sem pontuações ainda'
              : `🔥 ${stats.bestStreak}x combo • ⏱️ ${stats.avgTimeUsed > 0 ? `${stats.avgTimeUsed}s` : '—'}`}
          </div>
        </motion.div>
      </section>

      {/* Clean Top-Level View Tabs (Students & Guardians only; teachers get per-room stats on each card) */}
      {!isStaff && (
        <div
          role="tablist"
          aria-label="Visualização do Histórico"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-3 sm:inline-flex bg-slate-900/90 p-1.5 rounded-2xl border border-white/15 gap-1 w-full sm:w-fit"
        >
          <button
            ref={el => {
              tabRefs.current.matches = el
            }}
            type="button"
            role="tab"
            id="history-tab-matches"
            aria-selected={activeTab === 'matches'}
            tabIndex={activeTab === 'matches' ? 0 : -1}
            onClick={() => {
              playSfx.click()
              setActiveTab('matches')
            }}
            className={`play-arena-tab px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'matches'
                ? 'bg-violet-600/35 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <History size={15} aria-hidden="true" />
            <span>Partidas &amp; Resultados ({items.length})</span>
          </button>

          <button
            ref={el => {
              tabRefs.current.stats = el
            }}
            type="button"
            role="tab"
            id="history-tab-stats"
            aria-selected={activeTab === 'stats'}
            tabIndex={activeTab === 'stats' ? 0 : -1}
            onClick={() => {
              playSfx.click()
              setActiveTab('stats')
            }}
            className={`play-arena-tab px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'stats'
                ? 'bg-cyan-600/35 text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <BarChart3 size={15} aria-hidden="true" />
            <span>Estatísticas Completas</span>
          </button>

          <button
            ref={el => {
              tabRefs.current.crates = el
            }}
            type="button"
            role="tab"
            id="history-tab-crates"
            aria-selected={activeTab === 'crates'}
            tabIndex={activeTab === 'crates' ? 0 : -1}
            onClick={() => {
              playSfx.click()
              setActiveTab('crates')
            }}
            className={`play-arena-tab px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
              activeTab === 'crates'
                ? 'bg-amber-500/30 text-amber-100 border border-amber-400/35'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Gift size={15} className="text-amber-300" aria-hidden="true" />
            <span>Caixas &amp; Prêmios</span>
          </button>
        </div>
      )}

      {/* TAB 1: MATCHES LIST */}
      <div role="tabpanel" aria-labelledby="history-tab-matches" hidden={effectiveTab !== 'matches'}>
        {effectiveTab === 'matches' && (
          <div className="space-y-4">
            {/* Sleek Mode Filter Card */}
            <div className="play-card rounded-2xl p-1.5 sm:p-2 border border-white/12">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Filtrar partidas por modo"
                  className="play-scroll-fade flex items-center gap-1 overflow-x-auto no-scrollbar snap-x snap-proximity flex-1 min-w-0"
                >
                  {visibleModeFilters.map(opt => {
                    const active = modeFilter === opt.id
                    const cnt = modeCounts[opt.id]
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={e => {
                          playSfx.click()
                          setModeFilter(opt.id)
                          e.currentTarget.scrollIntoView({
                            block: 'nearest',
                            inline: 'nearest',
                            behavior: reducedMotion ? 'auto' : 'smooth',
                          })
                        }}
                        className={`relative shrink-0 snap-start px-3 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap border cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                          active
                            ? 'bg-gradient-to-r from-violet-600/90 to-indigo-600/90 border-violet-400/55 text-white shadow-[0_6px_18px_-6px_rgba(139,92,246,0.75)] after:content-[\'\'] after:absolute after:inset-x-3 after:bottom-0.5 after:h-[2px] after:rounded-full after:bg-cyan-300'
                            : 'bg-transparent border-transparent text-slate-300 hover:text-white hover:bg-white/[0.06]'
                        }`}
                      >
                        <span aria-hidden="true">{opt.emoji}</span>
                        <span>{opt.label}</span>
                        {cnt > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                              active ? 'bg-white/20 text-white' : 'bg-white/8 text-slate-300'
                            }`}
                          >
                            {cnt}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>

                {isStaff && (
                  <div className="inline-flex bg-slate-950/80 p-1 rounded-xl border border-white/10 shrink-0 self-end sm:self-auto">
                    <button
                      type="button"
                      aria-pressed={staffScope === 'all'}
                      onClick={() => {
                        playSfx.click()
                        setStaffScope('all')
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        staffScope === 'all' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Todas da Escola
                    </button>
                    <button
                      type="button"
                      aria-pressed={staffScope === 'mine'}
                      onClick={() => {
                        playSfx.click()
                        setStaffScope('mine')
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        staffScope === 'mine' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Criadas por Mim
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Results Grid */}
            {loading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <Loader2 className="animate-spin text-violet-400" size={34} />
                <p className="text-xs font-bold text-slate-300">Carregando histórico completo...</p>
              </div>
            ) : errorMsg ? (
              <div className="play-card rounded-3xl p-8 text-center space-y-3 border border-rose-400/30">
                <p className="text-sm font-bold text-rose-200">{errorMsg}</p>
                <button
                  type="button"
                  onClick={() => void loadHistory()}
                  className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-black cursor-pointer"
                >
                  Tentar Novamente
                </button>
              </div>
            ) : items.length === 0 ? (
              <div className="play-card rounded-3xl p-12 text-center space-y-3">
                <div className="text-4xl">📜</div>
                <h2 className="text-lg font-black text-white play-display">
                  Nenhuma partida encontrada
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                  {hasActiveFilters
                    ? 'Nenhuma partida encontrada neste modo. Experimente voltar para Todos os Modos.'
                    : isStaff
                      ? 'As arenas Kahoot e salas encerradas aparecerão aqui com placar, estatísticas e gabarito completo.'
                      : 'Jogue um Treino Solo, desafie colegas em Duelos 1v1 ou participe de uma Sala Ao Vivo para construir seu histórico!'}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-black cursor-pointer"
                  >
                    Ver Todos os Modos
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
                {items.map((item, idx) => {
                  const modeMeta = MODE_BADGE_META[item.mode]
                  const themeObj = PLAY_THEMES.find(t => t.id === item.theme) || PLAY_THEMES[0]
                  const diffMeta = DIFF_LABELS[item.difficulty] || DIFF_LABELS.medium
                  const outcomeBadge = getOutcomeBadge(item, isGuardian)
                  const detailHref = buildItemHref(item)
                  const mainWinner = item.winners[0] || null

                  return (
                    <motion.article
                      key={`${item.sourceType}-${item.id}`}
                      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        duration: 0.28,
                        delay: Math.min(idx * 0.035, 0.25),
                        ease: 'easeOut',
                      }}
                      className={`play-card play-card-hover rounded-2xl sm:rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3.5 border ${
                        item.outcome === 'victory'
                          ? 'border-amber-400/40'
                          : 'border-white/14'
                      }`}
                    >
                      <div className="space-y-3">
                        {/* Top Badges & Outcome */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`px-2.5 py-1 rounded-lg border text-[11px] font-black ${modeMeta.cls}`}>
                              {modeMeta.label}
                            </span>
                            <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-white/12 text-[11px] font-bold text-slate-200">
                              {themeObj.emoji} {themeObj.label}
                            </span>
                            <span className={`px-2 py-1 rounded-lg border text-[10px] font-black ${diffMeta.cls}`}>
                              {diffMeta.label}
                            </span>
                          </div>

                          <span className={`px-2.5 py-1 rounded-full border text-[10px] font-black ${outcomeBadge.cls}`}>
                            {outcomeBadge.label}
                          </span>
                        </div>

                        {/* Title & Meta */}
                        <div>
                          <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                            {item.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300 mt-1">
                            <span className="inline-flex items-center gap-1">
                              <Calendar size={11} className="text-slate-400" aria-hidden="true" />
                              {formatDateTimePt(item.completedAt || item.createdAt)}
                            </span>
                            <span>{item.totalQuestions}Q</span>
                            {item.turmaNome && (
                              <span className="text-cyan-200 font-bold">{item.turmaNome}</span>
                            )}
                            {item.sourceType === 'room' && (
                              item.code ? (
                                <span className="inline-flex items-center gap-1 font-bold">
                                  <Lock size={10} aria-hidden="true" /> PIN {item.code}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                                  <Globe size={10} aria-hidden="true" /> Pública
                                </span>
                              )
                            )}
                          </div>
                        </div>

                        {/* Mode-Specific Visual Body */}
                        {(item.mode === 'challenge' || (item.mode === '1v1' && !item.isStaffRoomView && item.opponentName)) ? (
                          <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <AvatarComposer
                                avatarUrl={item.myAvatar?.avatarUrl}
                                backgroundUrl={item.myAvatar?.backgroundUrl}
                                borderUrl={item.myAvatar?.borderUrl}
                                passivePowerIds={item.myAvatar?.passivePowers || []}
                                size="xs"
                                animate={false}
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-black text-white truncate">
                                  {isGuardian ? actorInfo?.displayName.split(' ')[0] : 'Você'}
                                </div>
                                <div className="text-[11px] font-black text-cyan-300 tabular-nums">
                                  {item.myTurnDone || item.sourceType === 'room'
                                    ? `${item.detailedScore} pts • ${item.correctCount}/${item.totalQuestions}`
                                    : 'Pendente'}
                                </div>
                              </div>
                            </div>

                            <span className="text-[10px] font-black text-slate-400 px-1.5">VS</span>

                            <div className="flex items-center justify-end gap-2 min-w-0 text-right">
                              <div className="min-w-0">
                                <div className="text-xs font-black text-white truncate">
                                  {item.opponentName}
                                </div>
                                <div className="text-[11px] font-black text-pink-300 tabular-nums">
                                  {item.outcome === 'in_progress' && !item.oppTurnDone
                                    ? 'Aguardando'
                                    : item.outcome === 'in_progress' && !item.myTurnDone
                                      ? 'Turno oculto'
                                      : `${item.opponentScore ?? 0} pts • ${item.opponentCorrect ?? 0}/${item.totalQuestions}`}
                                </div>
                              </div>
                              <AvatarComposer
                                avatarUrl={item.opponentAvatar?.avatarUrl}
                                backgroundUrl={item.opponentAvatar?.backgroundUrl}
                                borderUrl={item.opponentAvatar?.borderUrl}
                                passivePowerIds={item.opponentAvatar?.passivePowers || []}
                                size="xs"
                                animate={false}
                              />
                            </div>
                          </div>
                        ) : item.sourceType === 'room' ? (
                          <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3 space-y-2">
                            {item.mode === '2v2' && item.teamSummary && (
                              <div className="flex items-center justify-between text-[11px] font-black pb-1.5 border-b border-white/10">
                                <span className={item.teamSummary.winningTeam === 'A' ? 'text-amber-300' : 'text-cyan-300'}>
                                  {item.teamSummary.winningTeam === 'A' ? '🏆 ' : ''}Eq. A: {item.teamSummary.teamAScore} pts
                                </span>
                                <span className="text-slate-500">VS</span>
                                <span className={item.teamSummary.winningTeam === 'B' ? 'text-amber-300' : 'text-pink-300'}>
                                  {item.teamSummary.winningTeam === 'B' ? '🏆 ' : ''}Eq. B: {item.teamSummary.teamBScore} pts
                                </span>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {mainWinner ? (
                                  <>
                                    <AvatarComposer
                                      avatarUrl={mainWinner.avatarCompose?.avatarUrl}
                                      backgroundUrl={mainWinner.avatarCompose?.backgroundUrl}
                                      borderUrl={mainWinner.avatarCompose?.borderUrl}
                                      passivePowerIds={mainWinner.avatarCompose?.passivePowers || []}
                                      size="xs"
                                      animate={false}
                                    />
                                    <div className="min-w-0">
                                      <div className="text-[10px] font-black uppercase text-amber-300 flex items-center gap-1">
                                        <Crown size={10} aria-hidden="true" />
                                        {item.isDraw ? 'Empate no Topo' : 'Vencedor'}
                                      </div>
                                      <div className="text-xs font-black text-white truncate">
                                        {item.isDraw
                                          ? item.winners.map(w => w.playerName).join(' • ')
                                          : mainWinner.playerName}
                                      </div>
                                    </div>
                                  </>
                                ) : (
                                  <span className="text-xs text-slate-300 font-semibold">
                                    {item.participantCount} participantes
                                  </span>
                                )}
                              </div>

                              {item.myRank && !item.isStaffRoomView ? (
                                <div className="text-right shrink-0">
                                  <div className="text-xs font-black text-cyan-200 tabular-nums">
                                    #{item.myRank}º • {item.detailedScore} pts
                                  </div>
                                  <div className="text-[11px] font-bold text-emerald-300 tabular-nums">
                                    {item.correctCount}/{item.totalQuestions} ({item.accuracyPct}%)
                                  </div>
                                </div>
                              ) : (
                                mainWinner && (
                                  <div className="text-right shrink-0">
                                    <div className="text-xs font-black text-amber-300 tabular-nums">
                                      {mainWinner.detailedScore} pts
                                    </div>
                                    <div className="text-[11px] font-bold text-slate-300">
                                      Média: {item.avgRoomAccuracy ?? 0}%
                                    </div>
                                  </div>
                                )
                              )}
                            </div>
                          </div>
                        ) : (
                          /* Treino Solo Telemetry Strip */
                          <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-xs font-bold">
                              <span className="text-emerald-300 tabular-nums">
                                {item.correctCount}/{item.totalQuestions} acertos ({item.accuracyPct}%)
                              </span>
                              <span className="text-amber-300 font-black tabular-nums">
                                {item.detailedScore.toLocaleString('pt-BR')} pts
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                                style={{ width: `${item.accuracyPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {/* Compact Micro-Telemetry Row */}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-300">
                          {item.maxStreak > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-orange-500/12 border border-orange-400/25 text-orange-200 tabular-nums">
                              <Flame size={11} aria-hidden="true" /> {item.maxStreak}x
                            </span>
                          )}
                          {item.avgTimeUsed > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-slate-200 tabular-nums">
                              <Clock size={11} aria-hidden="true" /> {item.avgTimeUsed}s
                            </span>
                          )}
                          {item.powersUsed.length > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/12 border border-amber-400/25 text-amber-200">
                              <Shield size={11} aria-hidden="true" />
                              {item.powersUsed.map(p => PLAY_POWERS[p]?.emoji || '⚡').join(' ')}
                            </span>
                          )}
                          {item.sourceType === 'room' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-emerald-200 tabular-nums">
                              <Users size={11} aria-hidden="true" /> {item.participantCount}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Footer CTA */}
                      <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400 truncate">
                          {item.hasDetailsAvailable
                            ? 'Gabarito, pontuação e respostas disponíveis'
                            : item.outcome === 'declined'
                              ? 'Convite recusado'
                              : 'Aguardando conclusão'}
                        </span>

                        {item.outcome !== 'declined' && (
                          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                            {isStaff && item.sourceType === 'room' && item.hasDetailsAvailable && (
                              <Link
                                href={`${detailHref}&tab=stats`}
                                onClick={() => playSfx.click()}
                                className="flex-1 sm:flex-initial min-h-[38px] px-3 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-emerald-100 text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap"
                              >
                                <BarChart3 size={13} aria-hidden="true" />
                                <span>Estatísticas Completas</span>
                              </Link>
                            )}

                            <Link
                              href={detailHref}
                              onClick={() => playSfx.click()}
                              className={`flex-1 sm:flex-initial min-h-[38px] px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                                item.hasDetailsAvailable
                                  ? 'bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white shadow-md'
                                  : 'bg-slate-900 hover:bg-slate-800 border border-white/15 text-cyan-200'
                              }`}
                            >
                              <span>
                                {item.hasDetailsAvailable
                                  ? 'Resultados & Q&A'
                                  : item.mode === 'solo'
                                    ? 'Treino Solo'
                                    : 'Acompanhar'}
                              </span>
                              <ArrowRight size={13} aria-hidden="true" />
                            </Link>
                          </div>
                        )}
                      </div>
                    </motion.article>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* TAB 2: COMPLETE STATISTICS (Students & Guardians) */}
      {!isStaff && (
        <div role="tabpanel" aria-labelledby="history-tab-stats" hidden={effectiveTab !== 'stats'}>
          {effectiveTab === 'stats' && (
            <HistoryStatsDashboard
              stats={stats}
              isStaff={isStaff}
              onFilterMode={mode => {
                playSfx.click()
                setModeFilter(mode)
                setActiveTab('matches')
              }}
            />
          )}
        </div>
      )}
      {/* TAB 3: REWARD CRATES HISTORY (Students & Guardians) */}
      {!isStaff && (
        <div role="tabpanel" aria-labelledby="history-tab-crates" hidden={effectiveTab !== 'crates'}>
          {effectiveTab === 'crates' && (
            <RewardCratesHistoryView alunoId={alunoId} isReadOnly={isGuardian} />
          )}
        </div>
      )}
    </div>
  )
}

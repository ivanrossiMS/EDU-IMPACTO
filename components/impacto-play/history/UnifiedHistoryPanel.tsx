'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Gem,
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
  Zap,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { PlayPaginationBar } from '@/components/impacto-play/PlayPaginationBar'
import { HistoryStatsDashboard } from '@/components/impacto-play/history/HistoryStatsDashboard'
import { RewardCratesHistoryView } from '@/components/impacto-play/history/RewardCratesHistoryView'
import type {
  GeoGuessDetailedStats,
  SnakeDetailedStats,
  UnifiedHistoryListItem,
  UnifiedHistoryMode,
  UnifiedHistoryStats,
} from '@/lib/impacto-play/unifiedHistory'
import { SNAKE_MODES, SNAKE_POWERS, type SnakePowerId } from '@/lib/impacto-play/snake/types'
import { GEOGUESS_MODES, GEOGUESS_MOMENTS, type GeoMomentId } from '@/lib/impacto-play/geoguess/types'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import { PLAY_POWERS, PLAY_THEMES } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface UnifiedHistoryPanelProps {
  alunoId?: string
  initialGame?: string
}

type HistoryTopTab = 'matches' | 'stats' | 'crates'
type HistoryGameFilter = 'all' | 'quiz' | 'snake' | 'geoguess'

function normalizeHistoryGameFilter(raw?: string | null): HistoryGameFilter {
  const v = String(raw || '').trim().toLowerCase()
  if (v === 'quiz' || v === 'snake') return v
  if (v === 'geo' || v === 'geoguess') return 'geoguess'
  return 'all'
}

const HISTORY_PAGE_SIZE = 15

const QUIZ_MODE_FILTERS: Array<{ id: UnifiedHistoryMode; label: string; emoji: string }> = [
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

function formatSnakeDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s % 60
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`
}

function getSnakeOutcomeBadge(item: UnifiedHistoryListItem) {
  const rank = Math.max(1, item.snakeMeta?.finalRank || 1)
  if (item.outcome === 'victory' || rank === 1) {
    return {
      label: '🏆 1º Lugar • Vitória',
      cls: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
    }
  }
  if (rank === 2) {
    return {
      label: '🥈 2º Lugar • Pódio',
      cls: 'bg-cyan-500/18 border-cyan-400/45 text-cyan-200',
    }
  }
  if (rank === 3) {
    return {
      label: '🥉 3º Lugar • Pódio',
      cls: 'bg-orange-500/18 border-orange-400/45 text-orange-200',
    }
  }
  return {
    label: `🐍 #${rank} na Arena`,
    cls: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
  }
}

function getSnakePlacementMeta(finalRank: number) {
  const rank = Math.max(1, Math.round(finalRank || 1))
  if (rank === 1) {
    return {
      rank,
      subtitle: 'Campeão da Arena',
      rankLabel: '1º Lugar',
      emoji: '🏆',
      containerCls:
        'bg-gradient-to-r from-amber-500/20 via-yellow-500/10 to-emerald-500/12 border-amber-400/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_28px_-14px_rgba(245,158,11,0.55)]',
      iconBoxCls:
        'bg-amber-400/20 border-amber-300/50 text-amber-200 shadow-[0_0_16px_-4px_rgba(251,191,36,0.55)]',
      statusDotCls: 'bg-amber-300',
      titleCls: 'text-amber-50',
      subtitleCls: 'text-amber-200/85',
      rankBadgeCls:
        'bg-gradient-to-r from-amber-400/30 to-yellow-400/20 border-amber-300/60 text-amber-100 shadow-[0_0_18px_-6px_rgba(251,191,36,0.65)]',
    }
  }
  if (rank === 2) {
    return {
      rank,
      subtitle: 'Pódio da Arena',
      rankLabel: '2º Lugar',
      emoji: '🥈',
      containerCls:
        'bg-gradient-to-r from-cyan-500/18 via-sky-500/10 to-indigo-500/10 border-cyan-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_28px_-14px_rgba(34,211,238,0.45)]',
      iconBoxCls:
        'bg-cyan-400/20 border-cyan-300/45 text-cyan-200 shadow-[0_0_14px_-4px_rgba(34,211,238,0.5)]',
      statusDotCls: 'bg-cyan-300',
      titleCls: 'text-cyan-50',
      subtitleCls: 'text-cyan-200/85',
      rankBadgeCls:
        'bg-gradient-to-r from-cyan-400/25 to-sky-400/15 border-cyan-300/55 text-cyan-100 shadow-[0_0_16px_-6px_rgba(34,211,238,0.55)]',
    }
  }
  if (rank === 3) {
    return {
      rank,
      subtitle: 'Pódio da Arena',
      rankLabel: '3º Lugar',
      emoji: '🥉',
      containerCls:
        'bg-gradient-to-r from-orange-500/18 via-amber-500/10 to-rose-500/10 border-orange-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_10px_28px_-14px_rgba(251,146,60,0.45)]',
      iconBoxCls:
        'bg-orange-400/20 border-orange-300/45 text-orange-200 shadow-[0_0_14px_-4px_rgba(251,146,60,0.5)]',
      statusDotCls: 'bg-orange-300',
      titleCls: 'text-orange-50',
      subtitleCls: 'text-orange-200/85',
      rankBadgeCls:
        'bg-gradient-to-r from-orange-400/25 to-amber-400/15 border-orange-300/55 text-orange-100 shadow-[0_0_16px_-6px_rgba(251,146,60,0.55)]',
    }
  }
  return {
    rank,
    subtitle: 'Colocação final',
    rankLabel: `${rank}º Lugar`,
    emoji: '🏅',
    containerCls:
      'bg-gradient-to-r from-emerald-500/16 via-teal-500/10 to-slate-900/75 border-emerald-400/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_10px_26px_-14px_rgba(16,185,129,0.45)]',
    iconBoxCls:
      'bg-emerald-400/18 border-emerald-300/40 text-emerald-200 shadow-[0_0_14px_-4px_rgba(16,185,129,0.45)]',
    statusDotCls: 'bg-emerald-400',
    titleCls: 'text-white',
    subtitleCls: 'text-emerald-200/80',
    rankBadgeCls:
      'bg-gradient-to-r from-emerald-400/22 to-teal-400/15 border-emerald-300/45 text-emerald-100 shadow-[0_0_16px_-6px_rgba(16,185,129,0.5)]',
  }
}

function getOutcomeBadge(item: UnifiedHistoryListItem, isGuardian: boolean) {
  if (item.gameId === 'snake' && item.snakeMeta) {
    return getSnakeOutcomeBadge(item)
  }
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

export function UnifiedHistoryPanel({ alunoId = '', initialGame = '' }: UnifiedHistoryPanelProps) {
  const router = useRouter()
  const reducedMotion = useReducedMotion()
  const { withPlayContext } = usePlayContextParams()

  const [items, setItems] = useState<UnifiedHistoryListItem[]>([])
  const [totalUnfiltered, setTotalUnfiltered] = useState(0)
  const [stats, setStats] = useState<UnifiedHistoryStats>(EMPTY_STATS)
  const [snakeDetailedStats, setSnakeDetailedStats] = useState<SnakeDetailedStats | null>(null)
  const [geoguessDetailedStats, setGeoguessDetailedStats] = useState<GeoGuessDetailedStats | null>(null)
  const [actorInfo, setActorInfo] = useState<{
    playerId: string
    actorRole: 'student' | 'guardian' | 'teacher' | 'admin'
    isStaff: boolean
    isGuardianReadOnly: boolean
    displayName: string
    linkedStudents?: Array<{ id: string; nome: string; turma: string; serie: string }>
  } | null>(null)

  const [activeTab, setActiveTab] = useState<HistoryTopTab>('matches')
  const [gameFilter, setGameFilter] = useState<HistoryGameFilter>(() =>
    normalizeHistoryGameFilter(initialGame)
  )
  const [modeFilter, setModeFilter] = useState<string>('all')
  const [staffScope, setStaffScope] = useState<'all' | 'mine'>('mine')
  const [currentPage, setCurrentPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const listTopRef = useRef<HTMLDivElement | null>(null)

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
        if (gameFilter !== 'all') params.set('game', gameFilter)
        if (modeFilter !== 'all') params.set('mode', modeFilter)
        if (staffScope === 'mine') params.set('scope', 'mine')

        const res = await apiFetch(
          withPlayContext(`/api/impacto-play/history?${params.toString()}`, alunoId),
          { cache: 'no-store' }
        )
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao carregar histórico.')

        const nextItems = Array.isArray(json.items) ? json.items : []
        setItems(nextItems)
        setTotalUnfiltered(
          typeof json.totalUnfiltered === 'number' ? json.totalUnfiltered : nextItems.length
        )
        if (json.stats) setStats(json.stats)
        if (json.snakeDetailedStats) setSnakeDetailedStats(json.snakeDetailedStats)
        if (json.geoguessDetailedStats) setGeoguessDetailedStats(json.geoguessDetailedStats)
        if (json.actor) setActorInfo(json.actor)
      } catch (err: any) {
        setErrorMsg(err?.message || 'Não foi possível carregar o histórico.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [alunoId, gameFilter, modeFilter, staffScope, withPlayContext]
  )

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  useImpactoPlayRefresh(() => {
    void loadHistory({ silent: true })
  })

  useEffect(() => {
    setCurrentPage(1)
  }, [alunoId, gameFilter, modeFilter, staffScope])

  const totalPages = Math.max(1, Math.ceil(items.length / HISTORY_PAGE_SIZE))
  const safePage = Math.min(Math.max(1, currentPage), totalPages)
  const pageStartIdx = (safePage - 1) * HISTORY_PAGE_SIZE
  const paginatedItems = useMemo(
    () => items.slice(pageStartIdx, pageStartIdx + HISTORY_PAGE_SIZE),
    [items, pageStartIdx]
  )
  const rangeStart = items.length === 0 ? 0 : pageStartIdx + 1
  const rangeEnd = Math.min(items.length, pageStartIdx + HISTORY_PAGE_SIZE)

  const handlePageChange = useCallback(
    (nextPage: number, opts?: { scrollToTop?: boolean }) => {
      const clamped = Math.min(Math.max(1, nextPage), totalPages)
      setCurrentPage(clamped)
      if (opts?.scrollToTop !== false && listTopRef.current) {
        requestAnimationFrame(() => {
          listTopRef.current?.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'start',
          })
        })
      }
    },
    [totalPages, reducedMotion]
  )

  const isStaff = Boolean(actorInfo?.isStaff)
  const isGuardian = Boolean(actorInfo?.isGuardianReadOnly)
  const linkedStudents = actorInfo?.linkedStudents || []

  const snakeModeCountMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const sm of snakeDetailedStats?.modeBreakdown || []) {
      map.set(sm.mode, sm.matches)
    }
    return map
  }, [snakeDetailedStats])

  const snakeMatchesCount = snakeDetailedStats?.matchesPlayed || 0
  const geoMatchesCount = geoguessDetailedStats?.matchesPlayed || 0
  const combinedMatchesCount = stats.totalMatches + snakeMatchesCount + geoMatchesCount
  const combinedWinsCount = stats.winsCount + (snakeDetailedStats?.wins || 0) + (geoguessDetailedStats?.wins || 0)

  const geoModeCountMap = useMemo(() => {
    const map = new Map<string, number>()
    for (const gm of geoguessDetailedStats?.modeBreakdown || []) {
      map.set(gm.mode, gm.matches)
    }
    return map
  }, [geoguessDetailedStats])

  const modeFilterOptions = useMemo(() => {
    const quizList = (
      isStaff
        ? QUIZ_MODE_FILTERS.filter(f => f.id === 'classroom' || f.id === '1v1' || f.id === '2v2')
        : QUIZ_MODE_FILTERS
    ).map(f => ({
      id: f.id as string,
      label: f.label,
      emoji: f.emoji,
      count: stats.modeBreakdown[f.id]?.count || 0,
    }))

    if (gameFilter === 'quiz') {
      return [
        { id: 'all', label: isStaff ? 'Todas as Salas' : 'Todos do Quiz', emoji: '⚡', count: stats.totalMatches },
        ...quizList,
      ]
    }

    if (gameFilter === 'snake') {
      return [
        { id: 'all', label: 'Todos do Snake', emoji: '🐍', count: snakeMatchesCount },
        ...SNAKE_MODES.map(sm => ({
          id: sm.id,
          label: sm.name,
          emoji: sm.emoji,
          count: snakeModeCountMap.get(sm.id) || 0,
        })),
      ]
    }

    if (gameFilter === 'geoguess') {
      return [
        { id: 'all', label: 'Todos do Geo', emoji: '🌍', count: geoMatchesCount },
        ...GEOGUESS_MODES.filter(gm => (geoModeCountMap.get(gm.id) || 0) > 0 || gm.group === 'aventura').map(gm => ({
          id: gm.id,
          label: gm.name,
          emoji: gm.emoji,
          count: geoModeCountMap.get(gm.id) || 0,
        })),
      ]
    }

    // All games: show Quiz modes + played Snake modes
    const playedSnakeModes = SNAKE_MODES.filter(sm => (snakeModeCountMap.get(sm.id) || 0) > 0).map(sm => ({
      id: sm.id,
      label: `Snake ${sm.name}`,
      emoji: sm.emoji,
      count: snakeModeCountMap.get(sm.id) || 0,
    }))

    return [
      { id: 'all', label: isStaff ? 'Todas as Salas' : 'Todos os Modos', emoji: '✨', count: totalUnfiltered || combinedMatchesCount },
      ...quizList,
      ...playedSnakeModes,
    ]
  }, [
    combinedMatchesCount,
    gameFilter,
    geoMatchesCount,
    geoModeCountMap,
    isStaff,
    snakeMatchesCount,
    snakeModeCountMap,
    stats.modeBreakdown,
    stats.totalMatches,
    totalUnfiltered,
  ])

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

    if (item.sourceType === 'duel' && item.mode !== 'solo') {
      return withPlayContext(`/impacto-play/duelos/${item.id}`, alunoId)
    }

    return withPlayContext(`/impacto-play/historico/${item.id}?${qs.toString()}`, alunoId)
  }

  const hasActiveFilters = modeFilter !== 'all' || gameFilter !== 'all'

  const clearFilters = () => {
    playSfx.click()
    setGameFilter('all')
    setModeFilter('all')
  }

  const staffSummary = useMemo(() => {
    const roomsWithStudents = items.filter(i => Number(i.participantCount || 0) > 0)
    const totalParticipants = items.reduce((sum, i) => sum + Number(i.participantCount || 0), 0)
    const weightedAccSum = roomsWithStudents.reduce(
      (sum, i) => sum + Number(i.avgRoomAccuracy ?? 0) * Number(i.participantCount || 0),
      0
    )
    const avgAccuracyPct =
      totalParticipants > 0 ? Math.round(weightedAccSum / totalParticipants) : 0

    let topScore = 0
    for (const item of roomsWithStudents) {
      const w = item.winners[0]
      const sc = Number(w?.detailedScore ?? item.detailedScore ?? 0)
      if (sc > topScore) topScore = sc
    }

    return {
      totalRooms: items.length,
      totalParticipants,
      avgAccuracyPct,
      topScore,
    }
  }, [items])

  // Single-row top KPI items tailored to active game & role
  const topKpis = useMemo(() => {
    if (isStaff) {
      return [
        {
          label: 'Salas',
          value: staffSummary.totalRooms.toLocaleString('pt-BR'),
          icon: <History size={10} className="text-cyan-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-slate-100',
        },
        {
          label: 'Média',
          value: `${staffSummary.avgAccuracyPct}%`,
          icon: <Target size={10} className="text-emerald-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-emerald-300',
        },
        {
          label: 'Alunos',
          value: staffSummary.totalParticipants.toLocaleString('pt-BR'),
          icon: <Users size={10} className="text-amber-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-amber-300',
        },
        {
          label: 'Recorde',
          value: `${staffSummary.topScore.toLocaleString('pt-BR')}`,
          icon: <Sparkles size={10} className="text-violet-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-violet-200',
        },
      ]
    }

    if (gameFilter === 'geoguess') {
      const gCount = geoguessDetailedStats?.matchesPlayed || 0
      const gWins = geoguessDetailedStats?.wins || 0
      const gCountries = geoguessDetailedStats?.countriesCount || 0
      const gBestErr = geoguessDetailedStats?.bestErrorKm
      return [
        {
          label: 'Impacto - Geo',
          value: gCount.toLocaleString('pt-BR'),
          icon: <Globe size={10} className="text-sky-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-slate-100',
        },
        {
          label: 'Vitórias',
          value: gWins.toLocaleString('pt-BR'),
          icon: <Trophy size={10} className="text-amber-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-amber-300',
        },
        {
          label: 'Países',
          value: gCountries.toLocaleString('pt-BR'),
          icon: <Target size={10} className="text-emerald-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-emerald-300',
        },
        {
          label: 'Melhor Erro',
          value: gBestErr !== null && gBestErr !== undefined ? formatDistanceKm(gBestErr) : '—',
          icon: <Sparkles size={10} className="text-cyan-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-cyan-300',
        },
      ]
    }

    if (gameFilter === 'snake') {
      const sCount = snakeDetailedStats?.matchesPlayed || 0
      const sWins = snakeDetailedStats?.wins || 0
      const sElims = snakeDetailedStats?.eliminationsTotal || 0
      const sBestMass = snakeDetailedStats?.bestMass || 0
      return [
        {
          label: 'Snake',
          value: sCount.toLocaleString('pt-BR'),
          icon: <History size={10} className="text-emerald-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-slate-100',
        },
        {
          label: 'Vitórias',
          value: sWins.toLocaleString('pt-BR'),
          icon: <Trophy size={10} className="text-amber-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-amber-300',
        },
        {
          label: 'Abates',
          value: sElims.toLocaleString('pt-BR'),
          icon: <Flame size={10} className="text-rose-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-rose-300',
        },
        {
          label: 'Massa Máx.',
          value: sBestMass.toLocaleString('pt-BR'),
          icon: <Sparkles size={10} className="text-cyan-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-cyan-300',
        },
      ]
    }

    if (gameFilter === 'quiz') {
      return [
        {
          label: 'Quiz',
          value: stats.totalMatches.toLocaleString('pt-BR'),
          icon: <Zap size={10} className="text-cyan-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-slate-100',
        },
        {
          label: 'Acerto',
          value: `${stats.overallAccuracyPct}%`,
          icon: <Target size={10} className="text-emerald-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-emerald-300',
        },
        {
          label: 'Vitórias',
          value: stats.winsCount.toLocaleString('pt-BR'),
          icon: <Trophy size={10} className="text-amber-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-amber-300',
        },
        {
          label: 'Recorde',
          value: `${stats.bestScore.toLocaleString('pt-BR')}`,
          icon: <Sparkles size={10} className="text-violet-400/80 shrink-0" aria-hidden="true" />,
          valueCls: 'text-violet-200',
        },
      ]
    }

    // Combined All Games ('all')
    const bestRecordDisplay =
      stats.bestScore > 0
        ? `${stats.bestScore.toLocaleString('pt-BR')} pts`
        : snakeDetailedStats && snakeDetailedStats.bestMass > 0
          ? `${snakeDetailedStats.bestMass.toLocaleString('pt-BR')}m`
          : '0'

    return [
      {
        label: 'Partidas',
        value: combinedMatchesCount.toLocaleString('pt-BR'),
        icon: <History size={10} className="text-cyan-400/80 shrink-0" aria-hidden="true" />,
        valueCls: 'text-slate-100',
      },
      {
        label: 'Acerto Quiz',
        value: `${stats.overallAccuracyPct}%`,
        icon: <Target size={10} className="text-emerald-400/80 shrink-0" aria-hidden="true" />,
        valueCls: 'text-emerald-300',
      },
      {
        label: 'Vitórias',
        value: combinedWinsCount.toLocaleString('pt-BR'),
        icon: <Trophy size={10} className="text-amber-400/80 shrink-0" aria-hidden="true" />,
        valueCls: 'text-amber-300',
      },
      {
        label: 'Recorde',
        value: bestRecordDisplay,
        icon: <Sparkles size={10} className="text-violet-400/80 shrink-0" aria-hidden="true" />,
        valueCls: 'text-violet-200',
      },
    ]
  }, [
    combinedMatchesCount,
    combinedWinsCount,
    gameFilter,
    geoguessDetailedStats,
    isStaff,
    snakeDetailedStats,
    staffSummary,
    stats.bestScore,
    stats.overallAccuracyPct,
    stats.totalMatches,
    stats.winsCount,
  ])

  const effectiveTab: HistoryTopTab = isStaff ? 'matches' : activeTab

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <header className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-3xl font-black text-white play-display flex items-center gap-2.5">
              <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-br from-cyan-500/25 via-violet-500/25 to-pink-500/25 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
                <History size={19} aria-hidden="true" />
              </span>
              <span>{isStaff ? 'Histórico das Salas' : 'Histórico Completo'}</span>
            </h1>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              {isStaff
                ? 'Salas encerradas (Arena Turma, 1v1 e 2v2), participantes, estatísticas e revisão de gabaritos.'
                : isGuardian
                  ? `Resultados de todos os jogos e estatísticas detalhadas de ${actorInfo?.displayName || 'seu filho(a)'}.`
                  : 'Resultados do Quiz (Solo, Duelos, Salas) e IMPACTO - Snake em um só lugar.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isGuardian && linkedStudents.length > 1 && (
              <div className="flex items-center gap-1.5">
                <label htmlFor="unified-history-student" className="sr-only">
                  Selecionar estudante
                </label>
                <select
                  id="unified-history-student"
                  value={actorInfo?.playerId || ''}
                  onChange={e => {
                    const nextId = e.target.value
                    router.push(withPlayContext('/impacto-play/historico', nextId))
                  }}
                  className="rounded-xl px-2.5 py-1.5 text-xs font-bold"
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
              className="px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw
                size={13}
                className={refreshing ? 'animate-spin text-cyan-300' : ''}
                aria-hidden="true"
              />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {/* Discreet Single-Row 4-Column Telemetry Bar */}
        <section
          aria-label="Resumo de desempenho"
          className="grid grid-cols-4 divide-x divide-white/[0.07] rounded-xl bg-white/[0.025] border border-white/[0.06] py-2"
        >
          {topKpis.map(kpi => (
            <div
              key={kpi.label}
              className="px-1.5 sm:px-3 flex flex-col items-center justify-center text-center min-w-0"
            >
              <span
                className={`text-xs sm:text-base font-extrabold tabular-nums leading-tight truncate max-w-full ${kpi.valueCls}`}
              >
                {kpi.value}
              </span>
              <span className="text-[9px] sm:text-[10px] font-medium text-slate-400 inline-flex items-center gap-1 mt-0.5 max-w-full truncate">
                {kpi.icon}
                <span className="truncate">{kpi.label}</span>
              </span>
            </div>
          ))}
        </section>
      </header>

      {/* Top-Level View Tabs (Students & Guardians only) */}
      {!isStaff && (
        <div
          role="tablist"
          aria-label="Visualização do Histórico"
          onKeyDown={handleTabKeyDown}
          className="grid grid-cols-3 sm:inline-flex bg-slate-950/75 p-1 rounded-2xl border border-white/10 gap-1 w-full sm:w-fit"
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
            className={`px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap border ${
              activeTab === 'matches'
                ? 'bg-violet-600/30 border-violet-400/45 text-white'
                : 'border-transparent text-slate-300 hover:text-white'
            }`}
          >
            <History size={14} className="shrink-0" aria-hidden="true" />
            <span>
              Partidas<span className="hidden sm:inline"> &amp; Resultados</span> ({totalUnfiltered || combinedMatchesCount})
            </span>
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
            className={`px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap border ${
              activeTab === 'stats'
                ? 'bg-cyan-600/25 border-cyan-400/45 text-white'
                : 'border-transparent text-slate-300 hover:text-white'
            }`}
          >
            <BarChart3 size={14} className="shrink-0" aria-hidden="true" />
            <span>
              Estatísticas<span className="hidden sm:inline"> Completas</span>
            </span>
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
            className={`px-2.5 sm:px-4 py-2 rounded-xl text-[11px] sm:text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap border ${
              activeTab === 'crates'
                ? 'bg-amber-500/25 border-amber-400/45 text-amber-100'
                : 'border-transparent text-slate-300 hover:text-white'
            }`}
          >
            <Gift size={14} className="text-amber-300 shrink-0" aria-hidden="true" />
            <span>
              Caixas<span className="hidden sm:inline"> &amp; Prêmios</span>
            </span>
          </button>
        </div>
      )}

      {/* TAB 1: MATCHES LIST */}
      <div role="tabpanel" aria-labelledby="history-tab-matches" hidden={effectiveTab !== 'matches'}>
        {effectiveTab === 'matches' && (
          <div className="space-y-4">
            {/* Unified Game + Mode Filter Card */}
            <div className="play-card rounded-2xl p-2.5 sm:p-3 border border-white/12 space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                {/* Game Selector */}
                <div
                  role="group"
                  aria-label="Filtrar por jogo"
                  className="grid grid-cols-2 sm:inline-flex items-center bg-slate-950/80 p-1 rounded-xl border border-white/[0.08] w-full sm:w-auto gap-0.5"
                >
                  {(
                    [
                      { id: 'all', label: 'Todos Jogos', short: '🎮 Todos' },
                      { id: 'quiz', label: '⚡ Impacto - Quiz', short: '⚡ Quiz' },
                      { id: 'snake', label: '🐍 IMPACTO - Snake', short: '🐍 Snake' },
                      { id: 'geoguess', label: '🌍 Impacto - Geo', short: '🌍 Geo' },
                    ] as const
                  ).map(gf => {
                    const active = gameFilter === gf.id
                    return (
                      <button
                        key={gf.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          playSfx.click()
                          setGameFilter(gf.id)
                          setModeFilter('all')
                        }}
                        className={`h-8 px-2.5 sm:px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center cursor-pointer transition-all whitespace-nowrap border ${
                          active
                            ? gf.id === 'snake'
                              ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-100'
                              : gf.id === 'geoguess'
                                ? 'bg-sky-500/20 border-sky-400/45 text-sky-100'
                                : 'bg-cyan-500/20 border-cyan-400/45 text-cyan-100'
                            : 'border-transparent text-slate-400 hover:text-white'
                        }`}
                      >
                        <span className="sm:hidden">{gf.short}</span>
                        <span className="hidden sm:inline">{gf.label}</span>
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
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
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
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                        staffScope === 'mine' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      Criadas por Mim
                    </button>
                  </div>
                )}
              </div>

              {/* Mode Filter Strip (adapts to selected Game) */}
              <div
                role="group"
                aria-label="Filtrar partidas por modo"
                className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1 border-t border-white/[0.06]"
              >
                {modeFilterOptions.map(opt => {
                  const active = modeFilter === opt.id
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
                      className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap border cursor-pointer transition-all inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-violet-500/25 border-violet-400/50 text-white'
                          : 'bg-white/[0.025] border-white/[0.06] text-slate-300 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      <span aria-hidden="true">{opt.emoji}</span>
                      <span>{opt.label}</span>
                      {opt.count > 0 && (
                        <span
                          className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                            active ? 'bg-white/20 text-white' : 'bg-white/8 text-slate-400'
                          }`}
                        >
                          {opt.count}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Results Grid */}
            {loading ? (
              <div className="flex flex-col items-center justify-center py-14 gap-3">
                <Loader2 className="animate-spin text-violet-400" size={32} />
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
              <div className="play-card rounded-3xl p-10 text-center space-y-3">
                <div className="text-4xl">📜</div>
                <h2 className="text-lg font-black text-white play-display">
                  Nenhuma partida encontrada
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
                  {hasActiveFilters
                    ? 'Nenhuma partida encontrada neste filtro. Experimente voltar para Todos os Modos.'
                    : isStaff
                      ? 'As arenas Kahoot e salas encerradas aparecerão aqui com placar, estatísticas e gabarito completo.'
                      : 'Jogue Quiz (Solo, Duelos, Salas) ou IMPACTO - Snake para construir seu histórico!'}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-black cursor-pointer"
                  >
                    Limpar Filtros
                  </button>
                )}
              </div>
            ) : (
              <div ref={listTopRef} className="space-y-4 scroll-mt-4">
                {/* Organized Results Header & Quick Page Stepper */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-sm sm:text-base font-black text-white play-display flex items-center gap-2">
                      <History size={16} className="text-violet-300 shrink-0" aria-hidden="true" />
                      <span>{isStaff ? 'Salas Encerradas' : 'Partidas Registradas'}</span>
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/8 border border-white/12 text-[11px] font-extrabold text-slate-200 tabular-nums">
                      {items.length}
                      {hasActiveFilters && totalUnfiltered > items.length ? ` de ${totalUnfiltered}` : ''}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-300 tabular-nums px-2.5 py-1 rounded-xl bg-white/[0.04] border border-white/10">
                      <span className="text-white font-black">
                        {rangeStart}–{rangeEnd}
                      </span>{' '}
                      de <span className="text-white font-black">{items.length}</span>
                    </span>

                    {totalPages > 1 && (
                      <div
                        aria-label="Navegação rápida do histórico"
                        className="inline-flex items-center gap-0.5 p-0.5 rounded-xl bg-slate-950/80 border border-white/12"
                      >
                        <button
                          type="button"
                          disabled={safePage === 1}
                          onClick={() => {
                            playSfx.click()
                            handlePageChange(safePage - 1, { scrollToTop: false })
                          }}
                          aria-label="Página anterior do histórico"
                          className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                        >
                          <ChevronLeft size={14} aria-hidden="true" />
                        </button>
                        <span className="px-2 text-[11px] font-black text-violet-200 tabular-nums select-none">
                          {safePage}/{totalPages}
                        </span>
                        <button
                          type="button"
                          disabled={safePage === totalPages}
                          onClick={() => {
                            playSfx.click()
                            handlePageChange(safePage + 1, { scrollToTop: false })
                          }}
                          aria-label="Próxima página do histórico"
                          className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-colors"
                        >
                          <ChevronRight size={14} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <div
                  key={`history-page-${safePage}-${gameFilter}-${modeFilter}-${staffScope}`}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4"
                >
                  {paginatedItems.map((item, idx) => {
                  const isSnake = item.gameId === 'snake' && Boolean(item.snakeMeta)
                  const isGeo = item.gameId === 'geoguess' && Boolean(item.geoguessMeta)
                  const snakeMeta = item.snakeMeta
                  const geoMeta = item.geoguessMeta
                  const modeMeta = isSnake
                    ? {
                        label: `🐍 ${snakeMeta?.snakeModeLabel || 'Snake'}`,
                        cls: 'bg-emerald-500/18 border-emerald-400/40 text-emerald-200',
                      }
                    : isGeo
                      ? {
                          label: `🌍 ${geoMeta?.geoModeLabel || 'Impacto - Geo'}`,
                          cls: 'bg-sky-500/18 border-sky-400/40 text-sky-200',
                        }
                      : MODE_BADGE_META[item.mode]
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
                          : isSnake && snakeMeta && snakeMeta.finalRank <= 3
                            ? 'border-emerald-400/35'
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
                            {!isSnake && !isGeo && (
                              <>
                                <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-white/12 text-[11px] font-bold text-slate-200">
                                  {themeObj.emoji} {themeObj.label}
                                </span>
                                <span className={`px-2 py-1 rounded-lg border text-[10px] font-black ${diffMeta.cls}`}>
                                  {diffMeta.label}
                                </span>
                              </>
                            )}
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
                            {isSnake && snakeMeta ? (
                              <>
                                <span className="font-bold text-emerald-200 tabular-nums">
                                  #{snakeMeta.finalRank} na Arena
                                </span>
                                {snakeMeta.durationSeconds > 0 && (
                                  <span className="inline-flex items-center gap-1 tabular-nums">
                                    <Clock size={11} className="text-slate-400" aria-hidden="true" />
                                    {formatSnakeDuration(snakeMeta.durationSeconds)}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span>{item.totalQuestions}Q</span>
                            )}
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
                        {isGeo && geoMeta ? (
                          <div className="space-y-2.5">
                            {item.outcome === 'in_progress' && geoMeta.isPendingSettlement ? (
                              <div className="rounded-2xl bg-amber-950/35 border border-amber-400/35 p-3 grid grid-cols-3 gap-2 text-center">
                                <div>
                                  <div className="text-[10px] text-amber-200/80 font-bold">Pontos Parciais</div>
                                  <div className="text-xs sm:text-sm font-black text-cyan-300 tabular-nums">
                                    {geoMeta.totalScore.toLocaleString('pt-BR')}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-amber-200/80 font-bold">Status</div>
                                  <div className="text-[11px] font-black text-amber-200 leading-tight mt-0.5">
                                    {item.mode === 'solo' && !geoMeta.leftEarly
                                      ? '⏸️ Pausada'
                                      : geoMeta.geoMode === 'sobrevivencia' && geoMeta.aliveTotalCount
                                        ? `Restam ${geoMeta.aliveTotalCount} vivos`
                                        : geoMeta.geoMode === 'corrida_global' && typeof geoMeta.raceRemainingMs === 'number'
                                          ? `⏱️ ${Math.floor(geoMeta.raceRemainingMs / 60000)}:${String(Math.floor((geoMeta.raceRemainingMs % 60000) / 1000)).padStart(2, '0')}`
                                          : 'Aguardando fim'}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-amber-200/80 font-bold">Recompensa</div>
                                  <div className="text-[11px] font-black text-amber-300 leading-tight mt-0.5">
                                    Aguardando fim
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="rounded-2xl bg-slate-950/65 border border-sky-400/20 p-3 grid grid-cols-4 gap-2 text-center">
                                <div>
                                  <div className="text-[10px] text-slate-400 font-bold">Pontuação</div>
                                  <div className="text-xs sm:text-sm font-black text-cyan-300 tabular-nums">
                                    {geoMeta.totalScore.toLocaleString('pt-BR')}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-slate-400 font-bold">Erro Médio</div>
                                  <div className="text-xs sm:text-sm font-black text-emerald-300 tabular-nums">
                                    {formatDistanceKm(geoMeta.avgErrorKm)}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-slate-400 font-bold">Países</div>
                                  <div className="text-xs sm:text-sm font-black text-sky-200 tabular-nums">
                                    {geoMeta.countriesHit}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] text-slate-400 font-bold">Recompensa</div>
                                  <div className="text-xs sm:text-sm font-black text-amber-300 tabular-nums">
                                    +{geoMeta.xpAwarded} XP
                                  </div>
                                  {geoMeta.coinsAwarded > 0 && (
                                    <div className="text-[10px] font-bold text-yellow-300/90 tabular-nums">
                                      +{geoMeta.coinsAwarded} 🪙
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                            {geoMeta.moments.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                                {geoMeta.moments.slice(0, 4).map(m => (
                                  <span
                                    key={m}
                                    className="px-2 py-0.5 rounded-lg bg-violet-500/15 border border-violet-400/30 text-violet-200"
                                  >
                                    {GEOGUESS_MOMENTS[m as GeoMomentId]?.emoji || '✨'} {GEOGUESS_MOMENTS[m as GeoMomentId]?.label || m}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : isSnake && snakeMeta ? (
                          <div className="space-y-2.5">
                            <div className="rounded-2xl bg-slate-950/65 border border-emerald-400/20 p-3 grid grid-cols-4 gap-2 text-center">
                              <div>
                                <div className="text-[10px] text-slate-400 font-bold">Massa Máx.</div>
                                <div className="text-xs sm:text-sm font-black text-cyan-300 tabular-nums">
                                  {snakeMeta.maxMass.toLocaleString('pt-BR')}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-400 font-bold">Largura</div>
                                <div className="text-xs sm:text-sm font-black text-violet-300 tabular-nums">
                                  {snakeMeta.maxWidthScale.toFixed(1)}×
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-400 font-bold">Abates</div>
                                <div className="text-xs sm:text-sm font-black text-rose-300 tabular-nums">
                                  {snakeMeta.eliminations}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] text-slate-400 font-bold">Recompensa</div>
                                <div className="text-xs sm:text-sm font-black text-amber-300 tabular-nums">
                                  +{snakeMeta.xpAwarded} XP
                                </div>
                                {snakeMeta.coinsAwarded > 0 && (
                                  <div className="text-[10px] font-bold text-yellow-300/90 tabular-nums">
                                    +{snakeMeta.coinsAwarded} 🪙
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Snake Detailed Telemetry Pills */}
                            {(snakeMeta.regicides > 0 ||
                              snakeMeta.bonusGemsEaten > 0 ||
                              snakeMeta.megaCoresEaten > 0 ||
                              snakeMeta.powersUsed.length > 0) && (
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-200">
                                {snakeMeta.regicides > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200 tabular-nums">
                                    <Crown size={11} aria-hidden="true" /> {snakeMeta.regicides}{' '}
                                    {snakeMeta.regicides === 1 ? 'regicídio' : 'regicídios'}
                                  </span>
                                )}
                                {snakeMeta.bonusGemsEaten > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/12 border border-emerald-400/25 text-emerald-200 tabular-nums">
                                    <Gem size={11} aria-hidden="true" /> {snakeMeta.bonusGemsEaten} gemas
                                  </span>
                                )}
                                {snakeMeta.megaCoresEaten > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-500/12 border border-cyan-400/25 text-cyan-200 tabular-nums">
                                    <Zap size={11} aria-hidden="true" /> {snakeMeta.megaCoresEaten}{' '}
                                    {snakeMeta.megaCoresEaten === 1 ? 'núcleo' : 'núcleos'}
                                  </span>
                                )}
                                {snakeMeta.powersUsed.slice(0, 4).map((pid, pIdx) => {
                                  const pDef = SNAKE_POWERS[pid as SnakePowerId]
                                  return (
                                    <span
                                      key={`${pid}-${pIdx}`}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/[0.05] border border-white/10 text-slate-200"
                                    >
                                      <span aria-hidden="true">{pDef?.icon || '⚡'}</span>
                                      <span>{pDef?.shortName || pid}</span>
                                    </span>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        ) : (item.mode === 'challenge' || (item.mode === '1v1' && !item.isStaffRoomView && item.opponentName)) ? (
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

                        {/* Quiz Micro-Telemetry Row (only for Quiz items) */}
                        {!isSnake && !isGeo &&
                          (item.maxStreak > 0 ||
                            item.avgTimeUsed > 0 ||
                            item.powersUsed.length > 0 ||
                            item.sourceType === 'room') && (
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
                          )}
                      </div>

                      {/* Footer CTA / Status */}
                      <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        {isGeo && geoMeta ? (
                          item.outcome === 'in_progress' && geoMeta.isPendingSettlement && geoMeta.roomId ? (
                            <div className="w-full flex items-center justify-between gap-2 text-xs">
                              <span className="text-amber-200 font-bold">
                                {geoMeta.leftEarly
                                  ? '⏳ Resultado sai ao encerrar a sala'
                                  : item.mode === 'solo'
                                    ? '⏸️ Expedição pausada'
                                    : '🎮 Partida em andamento'}
                              </span>
                              <Link
                                href={withPlayContext(`/impacto-play/geo/${geoMeta.roomId}`, alunoId)}
                                onClick={() => playSfx.click()}
                                className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-100 font-black inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                {geoMeta.leftEarly ? '👁️ Acompanhar Sala' : '▶ Retomar Expedição'} <ArrowRight size={12} aria-hidden="true" />
                              </Link>
                            </div>
                          ) : (
                            <div className="w-full flex items-center justify-between gap-2 text-xs flex-wrap">
                              <span className="text-sky-200 font-bold">
                                #{geoMeta.finalRank}º • +{geoMeta.geoXpAwarded} Geo XP
                              </span>
                              <div className="flex items-center gap-1.5">
                                {geoMeta.roomId && (
                                  <Link
                                    href={withPlayContext(`/impacto-play/geo/${geoMeta.roomId}`, alunoId)}
                                    onClick={() => playSfx.click()}
                                    className="px-3 py-1.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/40 text-amber-100 font-black inline-flex items-center gap-1 whitespace-nowrap"
                                  >
                                    🏆 Ver Pódio
                                  </Link>
                                )}
                                <Link
                                  href={withPlayContext('/impacto-play/geo?tab=passaporte', alunoId)}
                                  onClick={() => playSfx.click()}
                                  className="px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-100 font-black inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  Passaporte <ArrowRight size={12} aria-hidden="true" />
                                </Link>
                              </div>
                            </div>
                          )
                        ) : isSnake && snakeMeta ? (
                          (() => {
                            const placementMeta = getSnakePlacementMeta(snakeMeta.finalRank)
                            return (
                              <div
                                className={`w-full rounded-2xl border px-3.5 py-2.5 flex items-center justify-between gap-3 backdrop-blur-md ${placementMeta.containerCls}`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span
                                    className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${placementMeta.iconBoxCls}`}
                                    aria-hidden="true"
                                  >
                                    {placementMeta.rank === 1 ? (
                                      <Crown size={16} />
                                    ) : placementMeta.rank <= 3 ? (
                                      <Trophy size={15} />
                                    ) : (
                                      <CheckCircle2 size={16} />
                                    )}
                                  </span>
                                  <div className="min-w-0">
                                    <div
                                      className={`text-xs sm:text-[13px] font-black leading-tight flex items-center gap-1.5 ${placementMeta.titleCls}`}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${placementMeta.statusDotCls}`}
                                        aria-hidden="true"
                                      />
                                      <span className="truncate">Partida encerrada</span>
                                    </div>
                                    <div
                                      className={`text-[11px] font-bold leading-tight mt-0.5 truncate ${placementMeta.subtitleCls}`}
                                    >
                                      {placementMeta.subtitle}
                                    </div>
                                  </div>
                                </div>

                                <div
                                  className={`px-3 py-1.5 rounded-xl border text-xs sm:text-sm font-black tabular-nums inline-flex items-center gap-1.5 shrink-0 play-display tracking-tight ${placementMeta.rankBadgeCls}`}
                                >
                                  <span aria-hidden="true">{placementMeta.emoji}</span>
                                  <span>{placementMeta.rankLabel}</span>
                                </div>
                              </div>
                            )
                          })()
                        ) : (
                          <>
                            <span className="text-[11px] text-slate-400 truncate">
                              {item.hasDetailsAvailable
                                ? 'Gabarito, pontuação e respostas disponíveis'
                                : item.outcome === 'declined'
                                  ? 'Convite recusado'
                                  : 'Aguardando conclusão'}
                            </span>

                            {item.outcome !== 'declined' &&
                              (item.hasDetailsAvailable || item.mode !== 'solo') && (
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
                                      {item.hasDetailsAvailable ? 'Resultados & Q&A' : 'Acompanhar'}
                                    </span>
                                    <ArrowRight size={13} aria-hidden="true" />
                                  </Link>
                                </div>
                              )}
                          </>
                        )}
                      </div>
                    </motion.article>
                  )
                })}
                </div>

                <PlayPaginationBar
                  accent="violet"
                  currentPage={safePage}
                  totalItems={items.length}
                  pageSize={HISTORY_PAGE_SIZE}
                  onPageChange={page => handlePageChange(page, { scrollToTop: true })}
                  itemLabel={
                    isStaff
                      ? { singular: 'sala', plural: 'salas' }
                      : { singular: 'partida', plural: 'partidas' }
                  }
                  ariaLabel="Paginação do histórico de partidas"
                />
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
              snakeStats={snakeDetailedStats}
              isStaff={isStaff}
              onFilterMode={mode => {
                playSfx.click()
                setGameFilter('quiz')
                setModeFilter(mode)
                setActiveTab('matches')
              }}
              onFilterSnakeMode={snakeMode => {
                playSfx.click()
                setGameFilter('snake')
                setModeFilter(snakeMode)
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

'use client'

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  CheckCircle2,
  ChevronDown,
  Flame,
  Gamepad2,
  MapPin,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { GUARDIAN_MODE_CHANGE_EVENT, usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { TiersAndLevelsModal } from '@/components/impacto-play/TiersAndLevelsModal'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'
import { RankingHeroBanner } from '@/components/impacto-play/ranking/RankingHeroBanner'
import { RankingPodium } from '@/components/impacto-play/ranking/RankingPodium'
import { RANKING_PAGE_SIZE, RankingList } from '@/components/impacto-play/ranking/RankingList'
import { ClassBattleView } from '@/components/impacto-play/ranking/ClassBattleView'
import { ChampionCardDialog } from '@/components/impacto-play/ranking/ChampionCardDialog'
import { RankingSkeleton } from '@/components/impacto-play/ranking/RankingSkeleton'
import type {
  RankingGameFilter,
  RankingPlayer,
  RankingResponse,
  RankingScope,
  RankingSort,
  RankingViewMode,
} from '@/components/impacto-play/ranking/types'
import { cn } from '@/lib/utils'

interface SortOptionDef {
  id: RankingSort
  label: string
  icon: React.ReactNode
}

const SORT_OPTIONS_BY_GAME: Record<RankingGameFilter, SortOptionDef[]> = {
  all: [
    { id: 'xp', label: 'Por XP', icon: <Zap size={12} aria-hidden="true" /> },
    { id: 'wins', label: 'Vitórias', icon: <Swords size={12} aria-hidden="true" /> },
    { id: 'matches', label: 'Partidas', icon: <Gamepad2 size={12} aria-hidden="true" /> },
    { id: 'streak', label: 'Sequência', icon: <Flame size={12} aria-hidden="true" /> },
    { id: 'level', label: 'Nível', icon: <Award size={12} aria-hidden="true" /> },
  ],
  quiz: [
    { id: 'xp', label: 'Por XP', icon: <Zap size={12} aria-hidden="true" /> },
    { id: 'wins', label: 'Vitórias', icon: <Swords size={12} aria-hidden="true" /> },
    { id: 'correct', label: 'Acertos', icon: <CheckCircle2 size={12} aria-hidden="true" /> },
    { id: 'accuracy', label: 'Precisão', icon: <Target size={12} aria-hidden="true" /> },
    { id: 'streak', label: 'Sequência', icon: <Flame size={12} aria-hidden="true" /> },
  ],
  snake: [
    { id: 'xp', label: 'Por XP', icon: <Zap size={12} aria-hidden="true" /> },
    { id: 'wins', label: 'Vitórias', icon: <Swords size={12} aria-hidden="true" /> },
    { id: 'kills', label: 'Abates', icon: <Flame size={12} aria-hidden="true" /> },
    { id: 'mass', label: 'Massa', icon: <Sparkles size={12} aria-hidden="true" /> },
    { id: 'matches', label: 'Partidas', icon: <Gamepad2 size={12} aria-hidden="true" /> },
  ],
  geoguess: [
    { id: 'xp', label: 'Por XP', icon: <Zap size={12} aria-hidden="true" /> },
    { id: 'wins', label: 'Vitórias', icon: <Swords size={12} aria-hidden="true" /> },
    { id: 'matches', label: 'Expedições', icon: <Gamepad2 size={12} aria-hidden="true" /> },
    { id: 'streak', label: 'Sequência', icon: <Flame size={12} aria-hidden="true" /> },
    { id: 'level', label: 'Nível', icon: <Award size={12} aria-hidden="true" /> },
  ],
}

const TURMAS_SUPPORTED_SORTS: Record<RankingGameFilter, Set<RankingSort>> = {
  all: new Set(['xp', 'wins', 'matches', 'streak']),
  quiz: new Set(['xp', 'wins', 'correct', 'streak']),
  snake: new Set(['xp', 'wins', 'kills', 'mass', 'matches']),
  geoguess: new Set(['xp', 'wins', 'matches', 'streak']),
}

function normalizeSearch(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function RankingInner() {
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()
  const { alunoId: ctxAlunoId, withPlayContext } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''

  const [viewMode, setViewMode] = useState<RankingViewMode>('players')
  const [gameFilter, setGameFilter] = useState<RankingGameFilter>('all')
  const [scope, setScope] = useState<RankingScope>('escola')
  const [sortBy, setSortBy] = useState<RankingSort>('xp')
  const [searchQuery, setSearchQuery] = useState('')
  const [rankingPage, setRankingPage] = useState(1)
  const pendingJumpToMeRef = useRef(false)

  const [data, setData] = useState<RankingResponse | null>(null)
  const [initialLoading, setInitialLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [selectedPlayer, setSelectedPlayer] = useState<RankingPlayer | null>(null)
  const [showTiersModal, setShowTiersModal] = useState(false)
  const [statusAnnouncement, setStatusAnnouncement] = useState('')
  const lastStatusRef = useRef('')
  const hasLoadedOnceRef = useRef(false)

  const viewTabRefs = useRef<Record<RankingViewMode, HTMLButtonElement | null>>({
    players: null,
    turmas: null,
  })

  const announce = useCallback((msg: string) => {
    const next = msg === lastStatusRef.current ? `${msg}\u00A0` : msg
    lastStatusRef.current = next
    setStatusAnnouncement(next)
  }, [])

  const visibleSortOptions = useMemo(() => {
    const base = SORT_OPTIONS_BY_GAME[gameFilter]
    if (viewMode === 'turmas') {
      const supported = TURMAS_SUPPORTED_SORTS[gameFilter]
      return base.filter(opt => supported.has(opt.id))
    }
    return base
  }, [gameFilter, viewMode])

  const effectiveSort: RankingSort = useMemo(() => {
    return visibleSortOptions.some(o => o.id === sortBy) ? sortBy : 'xp'
  }, [visibleSortOptions, sortBy])

  const handleGameFilterChange = (nextGame: RankingGameFilter) => {
    playSfx.click()
    setGameFilter(nextGame)
    setRankingPage(1)
    const nextPool =
      viewMode === 'turmas'
        ? SORT_OPTIONS_BY_GAME[nextGame].filter(o => TURMAS_SUPPORTED_SORTS[nextGame].has(o.id))
        : SORT_OPTIONS_BY_GAME[nextGame]
    if (!nextPool.some(o => o.id === sortBy)) {
      setSortBy('xp')
    }
  }

  const handleViewModeChange = (nextMode: RankingViewMode) => {
    playSfx.click()
    setViewMode(nextMode)
    setRankingPage(1)
    if (nextMode === 'turmas' && !TURMAS_SUPPORTED_SORTS[gameFilter].has(sortBy)) {
      setSortBy('xp')
    }
  }

  const loadRanking = useCallback(
    async (_opts?: { isRefresh?: boolean }) => {
      if (hasLoadedOnceRef.current) {
        setRefreshing(true)
      } else {
        setInitialLoading(true)
      }
      setErrorMsg(null)

      try {
        const qs = new URLSearchParams({ scope, sort: effectiveSort, game: gameFilter })
        const res = await apiFetch(withPlayContext(`/api/impacto-play/ranking?${qs.toString()}`, alunoId), {
          cache: 'no-store',
        })
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}))
          throw new Error(errJson?.error || 'Não foi possível carregar o ranking.')
        }
        const json = (await res.json()) as RankingResponse
        hasLoadedOnceRef.current = true
        setData(json)
        const activeSortLabel =
          visibleSortOptions.find(o => o.id === effectiveSort)?.label || 'Por XP'
        const activeGameLabel =
          gameFilter === 'snake' ? 'Snake' : gameFilter === 'geoguess' ? 'Geo' : gameFilter === 'quiz' ? 'Quiz' : 'Todos os Jogos'
        announce(
          `Ranking atualizado: ${activeGameLabel}, ordenado por ${activeSortLabel}, ${json.ranking?.length || 0} jogadores.`
        )
      } catch (err: any) {
        setErrorMsg(err?.message || 'Erro ao carregar ranking escolar.')
        announce('Falha ao carregar o ranking.')
      } finally {
        setInitialLoading(false)
        setRefreshing(false)
      }
    },
    [scope, effectiveSort, gameFilter, alunoId, withPlayContext, announce, visibleSortOptions]
  )

  useEffect(() => {
    setRankingPage(1)
  }, [alunoId])

  useEffect(() => {
    void loadRanking()
    if (typeof window === 'undefined') return
    const onGuardianModeChange = () => {
      void loadRanking({ isRefresh: true })
    }
    window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
    return () => window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
  }, [loadRanking])

  useImpactoPlayRefresh(() => {
    void loadRanking({ isRefresh: true })
  })

  const ranking = data?.ranking || []
  const myEntry = data?.myEntry || null
  const rivalAbove = data?.rivalAbove || null
  const myTurma = data?.myTurma || ''
  const mySerie = data?.mySerie || ''
  const classRankings = data?.classRankings || []
  const actor = data?.actor
  const isReadOnly = Boolean(actor?.isGuardianReadOnly)
  const isStaff = Boolean(actor?.isStaff)

  const scopeLabel = useMemo(() => {
    if (scope === 'turma' && myTurma) return myTurma
    if (scope === 'serie' && mySerie) return mySerie
    return 'Escola Toda'
  }, [scope, myTurma, mySerie])

  const filteredPlayers = useMemo(() => {
    const q = normalizeSearch(searchQuery)
    if (!q) return ranking
    return ranking.filter(
      p =>
        normalizeSearch(p.display_name).includes(q) ||
        normalizeSearch(p.display_turma).includes(q) ||
        normalizeSearch(p.tier?.name || '').includes(q)
    )
  }, [ranking, searchQuery])

  const filteredClasses = useMemo(() => {
    const q = normalizeSearch(searchQuery)
    if (!q) return classRankings
    return classRankings.filter(
      c =>
        normalizeSearch(c.turma).includes(q) ||
        normalizeSearch(c.serie).includes(q) ||
        normalizeSearch(c.mvp?.display_name || '').includes(q)
    )
  }, [classRankings, searchQuery])

  const handleViewTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const keys: RankingViewMode[] = ['players', 'turmas']
    const idx = keys.indexOf(viewMode)
    let nextMode: RankingViewMode | null = null
    if (e.key === 'ArrowRight') nextMode = keys[(idx + 1) % keys.length]
    else if (e.key === 'ArrowLeft') nextMode = keys[(idx - 1 + keys.length) % keys.length]
    else if (e.key === 'Home') nextMode = keys[0]
    else if (e.key === 'End') nextMode = keys[keys.length - 1]

    if (nextMode) {
      e.preventDefault()
      handleViewModeChange(nextMode)
      viewTabRefs.current[nextMode]?.focus()
    }
  }

  const handleJumpToMe = () => {
    playSfx.click()
    if (viewMode !== 'players') handleViewModeChange('players')
    if (searchQuery) setSearchQuery('')
    if (myEntry) {
      const idxInFull = ranking.findIndex(p => p.player_id === myEntry.player_id)
      if (idxInFull >= 0) {
        setRankingPage(Math.floor(idxInFull / RANKING_PAGE_SIZE) + 1)
      }
    }
    pendingJumpToMeRef.current = true
  }

  useEffect(() => {
    if (!pendingJumpToMeRef.current || viewMode !== 'players' || searchQuery) return
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById('my-ranking-row')
      if (el) {
        pendingJumpToMeRef.current = false
        el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' })
      } else if (myEntry) {
        pendingJumpToMeRef.current = false
        setSelectedPlayer(myEntry)
      }
    })
    return () => cancelAnimationFrame(raf)
  }, [rankingPage, viewMode, searchQuery, ranking, myEntry, reducedMotion])

  const soloHref = withPlayContext('/impacto-play/solo', alunoId)
  const arenaHref = withPlayContext('/impacto-play/arena', alunoId)
  const snakeHref = withPlayContext('/impacto-play/snake', alunoId)

  return (
    <div className="space-y-3.5 sm:space-y-6">
      {/* Persistent Live Region for Assistive Tech */}
      <p className="sr-only" role="status" aria-live="polite">
        {statusAnnouncement}
      </p>

      {(initialLoading || refreshing) && !data ? (
        <RankingSkeleton />
      ) : errorMsg && !data ? (
        <div className="play-card rounded-[2rem] p-10 text-center space-y-4 border border-rose-500/35">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center mx-auto text-rose-300">
            <AlertTriangle size={28} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-black text-white play-display">Não foi possível carregar o Ranking</h1>
            <p className="text-sm text-slate-300">{errorMsg}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadRanking({ isRefresh: true })}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw size={14} aria-hidden="true" /> Tentar Novamente
          </button>
        </div>
      ) : data?.disabledByAdmin ? (
        <div className="play-card rounded-[2rem] p-10 text-center space-y-4 border border-amber-400/35 max-w-lg mx-auto my-8">
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center mx-auto text-amber-300">
            <Trophy size={28} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-black text-white play-display">Ranking Temporariamente Pausado</h1>
            <p className="text-sm text-slate-300">
              A coordenação escolar pausou a exibição pública do Ranking Escolar no momento.
            </p>
          </div>
          <Link
            href={withPlayContext('/impacto-play', alunoId)}
            className="inline-flex px-5 py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-xs font-black"
          >
            ← Voltar à Arena
          </Link>
        </div>
      ) : data && actor ? (
        <>
          {/* 1. Hero Banner + Personal Spotlight */}
          <RankingHeroBanner
            actor={actor}
            myEntry={myEntry}
            rivalAbove={rivalAbove}
            sortBy={effectiveSort}
            gameFilter={gameFilter}
            scopeLabel={scopeLabel}
            onOpenTiersModal={() => {
              playSfx.click()
              setShowTiersModal(true)
            }}
            onInspectPlayer={p => {
              playSfx.power()
              setSelectedPlayer(p)
            }}
          />

          {/* 2. Unified Mobile-First Filter & Command Toolbar */}
          <section
            aria-label="Filtros e visualização do ranking"
            className="play-card rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 border border-white/12 space-y-2 sm:space-y-2.5"
          >
            {/* Row 1: Primary Mode Switcher + Quick Actions (Mobile) / + Search (Desktop) */}
            <div className="flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
              {/* Accessible Tablist: Jogadores vs Batalha das Turmas */}
              <div
                role="tablist"
                aria-label="Modo do ranking"
                onKeyDown={handleViewTabKeyDown}
                className="inline-flex items-center bg-slate-950/80 p-0.5 sm:p-1 rounded-xl border border-white/[0.08] shrink-0"
              >
                <button
                  ref={el => {
                    viewTabRefs.current.players = el
                  }}
                  type="button"
                  role="tab"
                  id="ranking-tab-players"
                  aria-selected={viewMode === 'players'}
                  tabIndex={viewMode === 'players' ? 0 : -1}
                  onClick={() => handleViewModeChange('players')}
                  className={cn(
                    'h-8 px-2 sm:px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer whitespace-nowrap border',
                    viewMode === 'players'
                      ? 'bg-violet-600/30 border-violet-400/45 text-white shadow-sm'
                      : 'border-transparent text-slate-400 hover:text-white'
                  )}
                >
                  <Trophy
                    size={13}
                    className={viewMode === 'players' ? 'text-amber-300' : 'text-slate-500'}
                    aria-hidden="true"
                  />
                  <span>Jogadores</span>
                </button>

                <button
                  ref={el => {
                    viewTabRefs.current.turmas = el
                  }}
                  type="button"
                  role="tab"
                  id="ranking-tab-turmas"
                  aria-selected={viewMode === 'turmas'}
                  tabIndex={viewMode === 'turmas' ? 0 : -1}
                  onClick={() => handleViewModeChange('turmas')}
                  className={cn(
                    'h-8 px-2 sm:px-3 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-all cursor-pointer whitespace-nowrap border',
                    viewMode === 'turmas'
                      ? 'bg-cyan-600/25 border-cyan-400/45 text-white shadow-sm'
                      : 'border-transparent text-slate-400 hover:text-white'
                  )}
                >
                  <Shield
                    size={13}
                    className={viewMode === 'turmas' ? 'text-cyan-300' : 'text-slate-500'}
                    aria-hidden="true"
                  />
                  <span>
                    <span className="hidden sm:inline">Batalha das </span>Turmas
                  </span>
                  {classRankings.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white/10 text-[10px] font-black tabular-nums">
                      {classRankings.length}
                    </span>
                  )}
                </button>
              </div>

              {/* Quick Actions on Mobile (inline with Tabs to save a full row) */}
              <div className="flex sm:hidden items-center gap-1.5 shrink-0 ml-auto">
                {myEntry && viewMode === 'players' && (
                  <button
                    type="button"
                    onClick={handleJumpToMe}
                    aria-label={`Ir para minha posição (#${myEntry.position})`}
                    className="h-9 px-2.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-violet-100 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0"
                  >
                    <MapPin size={13} className="text-violet-300 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">#{myEntry.position}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    void loadRanking({ isRefresh: true })
                  }}
                  disabled={refreshing}
                  aria-label="Atualizar ranking"
                  title="Atualizar ranking"
                  className="h-9 w-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.09] text-slate-200 hover:text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60 transition-colors shrink-0"
                >
                  <RefreshCw
                    size={14}
                    className={cn(refreshing && !reducedMotion && 'animate-spin text-cyan-300')}
                    aria-hidden="true"
                  />
                </button>
              </div>

              {/* Search (+ Desktop Quick Actions) */}
              <div className="flex items-center gap-1.5 w-full lg:w-auto lg:flex-1 lg:max-w-md lg:justify-end">
                <div className="relative flex-1 min-w-0">
                  <label htmlFor="ranking-search-input" className="sr-only">
                    Buscar estudante ou turma no ranking
                  </label>
                  <Search
                    size={13}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="ranking-search-input"
                    type="search"
                    value={searchQuery}
                    onChange={e => {
                      setSearchQuery(e.target.value)
                      setRankingPage(1)
                    }}
                    placeholder={
                      viewMode === 'turmas' ? 'Buscar turma ou MVP...' : 'Buscar aluno ou turma...'
                    }
                    className="w-full h-9 rounded-xl pl-8 pr-7 text-xs font-medium text-white focus:outline-none focus:border-violet-400"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('')
                        setRankingPage(1)
                      }}
                      aria-label="Limpar busca"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {myEntry && viewMode === 'players' && (
                  <button
                    type="button"
                    onClick={handleJumpToMe}
                    aria-label={`Ir para minha posição (#${myEntry.position})`}
                    className="hidden sm:inline-flex h-9 px-3 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-violet-100 text-xs font-extrabold items-center gap-1 cursor-pointer transition-colors shrink-0"
                  >
                    <MapPin size={13} className="text-violet-300 shrink-0" aria-hidden="true" />
                    <span>Posição</span>
                    <span className="tabular-nums">#{myEntry.position}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    void loadRanking({ isRefresh: true })
                  }}
                  disabled={refreshing}
                  aria-label="Atualizar ranking"
                  title="Atualizar ranking"
                  className="hidden sm:inline-flex h-9 w-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.09] text-slate-200 hover:text-white items-center justify-center cursor-pointer disabled:opacity-60 transition-colors shrink-0"
                >
                  <RefreshCw
                    size={14}
                    className={cn(refreshing && !reducedMotion && 'animate-spin text-cyan-300')}
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>

            {/* Row 2 (Mobile < sm): Compact 2-Column Pill Selects for Game + Scope */}
            <div
              className={cn(
                'grid gap-1.5 sm:hidden',
                viewMode === 'players' && (mySerie || myTurma) ? 'grid-cols-2' : 'grid-cols-1'
              )}
            >
              <div className="relative min-w-0">
                <label htmlFor="ranking-game-select" className="sr-only">
                  Filtrar por jogo
                </label>
                <Gamepad2
                  size={13}
                  className={cn(
                    'absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none',
                    gameFilter !== 'all' ? 'text-emerald-300' : 'text-slate-400'
                  )}
                  aria-hidden="true"
                />
                <select
                  id="ranking-game-select"
                  value={gameFilter}
                  onChange={e => handleGameFilterChange(e.target.value as RankingGameFilter)}
                  className={cn(
                    'w-full h-9 appearance-none rounded-xl pl-8 pr-7 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-emerald-400 transition-colors',
                    gameFilter !== 'all' && '!border-emerald-400/45 !bg-emerald-950/40 text-emerald-100'
                  )}
                >
                  <option value="all">Todos Jogos</option>
                  <option value="quiz">⚡ Quiz</option>
                  <option value="snake">🐍 Snake</option>
                  <option value="geoguess">🌍 Geo</option>
                </select>
                <ChevronDown
                  size={13}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  aria-hidden="true"
                />
              </div>

              {viewMode === 'players' && (mySerie || myTurma) && (
                <div className="relative min-w-0">
                  <label htmlFor="ranking-scope-select" className="sr-only">
                    Abrangência do ranking
                  </label>
                  <Users
                    size={13}
                    className={cn(
                      'absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none',
                      scope !== 'escola' ? 'text-violet-300' : 'text-slate-400'
                    )}
                    aria-hidden="true"
                  />
                  <select
                    id="ranking-scope-select"
                    value={scope}
                    onChange={e => {
                      playSfx.click()
                      setScope(e.target.value as RankingScope)
                      setRankingPage(1)
                    }}
                    className={cn(
                      'w-full h-9 appearance-none rounded-xl pl-8 pr-7 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-violet-400 transition-colors',
                      scope !== 'escola' && '!border-violet-400/45 !bg-violet-950/45 text-violet-100'
                    )}
                  >
                    <option value="escola">Escola Toda</option>
                    {mySerie && <option value="serie">Minha Série</option>}
                    {myTurma && <option value="turma">Minha Turma</option>}
                  </select>
                  <ChevronDown
                    size={13}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>
              )}
            </div>

            {/* Row 2 (Desktop sm+): Segmented Game + Scope Filters */}
            <div className="hidden sm:flex sm:flex-wrap sm:items-center gap-2">
              {/* Game Filter */}
              <div
                role="group"
                aria-label="Filtrar por jogo"
                className="inline-flex items-center bg-slate-950/80 p-1 rounded-xl border border-white/[0.08]"
              >
                {(
                  [
                    { id: 'all', label: 'Todos Jogos' },
                    { id: 'quiz', label: '⚡ Quiz' },
                    { id: 'snake', label: '🐍 Snake' },
                    { id: 'geoguess', label: '🌍 Geo' },
                  ] as const
                ).map(g => {
                  const active = gameFilter === g.id
                  return (
                    <button
                      key={g.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleGameFilterChange(g.id)}
                      className={cn(
                        'h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center cursor-pointer transition-all whitespace-nowrap border',
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'border-transparent text-slate-400 hover:text-white'
                      )}
                    >
                      {g.label}
                    </button>
                  )
                })}
              </div>

              {/* Scope Switcher (Jogadores mode) */}
              {viewMode === 'players' && (mySerie || myTurma) && (
                <div
                  role="group"
                  aria-label="Abrangência do ranking"
                  className="inline-flex items-center bg-slate-950/80 p-1 rounded-xl border border-white/[0.08]"
                >
                  <button
                    type="button"
                    aria-pressed={scope === 'escola'}
                    onClick={() => {
                      playSfx.click()
                      setScope('escola')
                      setRankingPage(1)
                    }}
                    className={cn(
                      'h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center transition-all cursor-pointer whitespace-nowrap border',
                      scope === 'escola'
                        ? 'bg-violet-500/25 border-violet-400/45 text-white'
                        : 'border-transparent text-slate-400 hover:text-white'
                    )}
                  >
                    Escola Toda
                  </button>

                  {mySerie && (
                    <button
                      type="button"
                      aria-pressed={scope === 'serie'}
                      onClick={() => {
                        playSfx.click()
                        setScope('serie')
                        setRankingPage(1)
                      }}
                      className={cn(
                        'h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center transition-all cursor-pointer whitespace-nowrap border',
                        scope === 'serie'
                          ? 'bg-violet-500/25 border-violet-400/45 text-white'
                          : 'border-transparent text-slate-400 hover:text-white'
                      )}
                    >
                      Minha Série
                    </button>
                  )}

                  {myTurma && (
                    <button
                      type="button"
                      aria-pressed={scope === 'turma'}
                      onClick={() => {
                        playSfx.click()
                        setScope('turma')
                        setRankingPage(1)
                      }}
                      className={cn(
                        'h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center transition-all cursor-pointer whitespace-nowrap border',
                        scope === 'turma'
                          ? 'bg-violet-500/25 border-violet-400/45 text-white'
                          : 'border-transparent text-slate-400 hover:text-white'
                      )}
                    >
                      Minha Turma
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Row 3: Sort Criteria (Single horizontal scroll strip on mobile, wrapping pills on desktop) */}
            <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
                <span
                  aria-hidden="true"
                  className="inline-flex sm:hidden items-center justify-center w-6 h-7 rounded-lg text-slate-400 shrink-0"
                  title="Ordenar por"
                >
                  <ArrowUpDown size={12} />
                </span>
                <span className="hidden sm:inline text-[10px] font-bold uppercase tracking-widest text-slate-400 shrink-0">
                  Ordenar por
                </span>
                <div
                  role="group"
                  aria-label="Ordenar ranking por"
                  className="flex sm:flex-wrap items-center gap-1.5 overflow-x-auto sm:overflow-visible no-scrollbar min-w-0 flex-1 pr-1 sm:pr-0"
                >
                  {visibleSortOptions.map(opt => {
                    const active = effectiveSort === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={e => {
                          playSfx.click()
                          setSortBy(opt.id)
                          setRankingPage(1)
                          e.currentTarget.scrollIntoView({
                            block: 'nearest',
                            inline: 'nearest',
                            behavior: reducedMotion ? 'auto' : 'smooth',
                          })
                        }}
                        className={cn(
                          'relative h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-colors whitespace-nowrap border shrink-0',
                          active
                            ? 'text-cyan-100 border-cyan-400/45 bg-cyan-500/18'
                            : 'text-slate-300 hover:text-white border-white/[0.07] bg-white/[0.025]'
                        )}
                      >
                        {!reducedMotion && active && (
                          <motion.span
                            layoutId="ranking-sort-active-bg"
                            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                            className="absolute inset-0 rounded-lg bg-gradient-to-r from-cyan-500/20 to-violet-500/20 -z-10"
                          />
                        )}
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              {refreshing && (
                <span className="text-[11px] font-semibold text-cyan-300 inline-flex items-center gap-1.5 shrink-0">
                  <Sparkles size={12} aria-hidden="true" />
                  <span className="hidden sm:inline">Sincronizando...</span>
                </span>
              )}
            </div>
          </section>

          {/* 3. Main Content Panels */}
          <div className={cn('transition-opacity duration-200', refreshing && 'opacity-75')}>
            <AnimatePresence mode="wait" initial={false}>
              {viewMode === 'players' ? (
                <motion.div
                  key={`players-${gameFilter}-${scope}-${effectiveSort}`}
                  role="tabpanel"
                  aria-labelledby="ranking-tab-players"
                  initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-7"
                >
                  {ranking.length === 0 ? (
                    <div className="play-card rounded-[2rem] p-12 text-center space-y-4">
                      <div className="w-16 h-16 rounded-2xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center mx-auto text-3xl">
                        {gameFilter === 'snake' ? '🐍' : '🏆'}
                      </div>
                      <div className="space-y-1.5 max-w-md mx-auto">
                        <h2 className="text-xl font-black text-white play-display">
                          Nenhum competidor nesta categoria ainda!
                        </h2>
                        <p className="text-xs sm:text-sm text-slate-300">
                          {isReadOnly || isStaff
                            ? 'Assim que os estudantes participarem de partidas, os primeiros colocados aparecerão aqui.'
                            : 'Seja o primeiro a marcar pontos e inaugurar o Pódio dos Campeões!'}
                        </p>
                      </div>
                      {!isReadOnly && !isStaff && (
                        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                          {gameFilter === 'snake' ? (
                            <Link
                              href={snakeHref}
                              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 text-xs font-black inline-flex items-center gap-2"
                            >
                              <Gamepad2 size={14} aria-hidden="true" /> Jogar IMPACTO - Snake
                            </Link>
                          ) : (
                            <>
                              <Link
                                href={soloHref}
                                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white text-xs font-black inline-flex items-center gap-2"
                              >
                                <Zap size={14} aria-hidden="true" /> Jogar Treino Solo
                              </Link>
                              <Link
                                href={arenaHref}
                                className="px-5 py-2.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-white text-xs font-black inline-flex items-center gap-2"
                              >
                                <Gamepad2 size={14} aria-hidden="true" /> Ver Salas Ao Vivo
                              </Link>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* Olympic / Esports Podium (hidden during active search to focus matches) */}
                      {!searchQuery.trim() && (
                        <RankingPodium
                          top3={ranking.slice(0, 3)}
                          sortBy={effectiveSort}
                          gameFilter={gameFilter}
                          isReadOnly={isReadOnly}
                          isStaff={isStaff}
                          alunoId={alunoId}
                          onInspectPlayer={p => {
                            playSfx.power()
                            setSelectedPlayer(p)
                          }}
                        />
                      )}

                      {/* Full Interactive Leaderboard List */}
                      <RankingList
                        players={filteredPlayers}
                        totalInScope={data.totalInScope}
                        sortBy={effectiveSort}
                        gameFilter={gameFilter}
                        searchQuery={searchQuery}
                        isReadOnly={isReadOnly}
                        currentPage={rankingPage}
                        onPageChange={setRankingPage}
                        onClearSearch={() => {
                          setSearchQuery('')
                          setRankingPage(1)
                        }}
                        onInspectPlayer={p => {
                          playSfx.power()
                          setSelectedPlayer(p)
                        }}
                      />
                    </>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  key={`turmas-${gameFilter}-${effectiveSort}`}
                  role="tabpanel"
                  aria-labelledby="ranking-tab-turmas"
                  initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.22 }}
                >
                  <ClassBattleView
                    classRankings={filteredClasses}
                    sortBy={effectiveSort}
                    gameFilter={gameFilter}
                    searchQuery={searchQuery}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* 4. Interactive Modals */}
          <ChampionCardDialog
            player={selectedPlayer}
            scopeLabel={scopeLabel}
            isReadOnly={isReadOnly}
            isStaff={isStaff}
            alunoId={alunoId}
            onOpenTiersModal={() => setShowTiersModal(true)}
            onClose={() => setSelectedPlayer(null)}
          />

          <TiersAndLevelsModal
            open={showTiersModal}
            wins={
              myEntry
                ? (myEntry.total_wins ?? myEntry.duel_wins)
                : (data.myAccountSummary?.totalWins ?? 0)
            }
            quizWins={myEntry?.duel_wins ?? data.myAccountSummary?.quizWins ?? 0}
            snakeWins={myEntry?.snake_stats?.wins ?? data.myAccountSummary?.snakeWins ?? 0}
            geoWins={myEntry?.geoguess_stats?.wins ?? data.myAccountSummary?.geoWins ?? 0}
            xp={myEntry?.xp ?? data.myAccountSummary?.xp ?? 0}
            level={myEntry?.level ?? data.myAccountSummary?.level ?? 1}
            streak={myEntry?.streak ?? data.myAccountSummary?.streak ?? 0}
            rewardsInfo={data.playConfigSummary?.rewardsInfo}
            onClose={() => setShowTiersModal(false)}
          />
        </>
      ) : null}
    </div>
  )
}

export default function RankingPage() {
  return (
    <Suspense fallback={<RankingSkeleton />}>
      <RankingInner />
    </Suspense>
  )
}

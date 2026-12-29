'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Filter,
  Globe,
  History,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Shield,
  Swords,
  Trophy,
  Tv,
  Users,
  X,
} from 'lucide-react'
import { apiFetch } from '@/lib/api/apiClient'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { PlayPaginationBar } from '@/components/impacto-play/PlayPaginationBar'
import type { RoomHistoryListItem } from '@/lib/impacto-play/roomHistory'
import { PLAY_THEMES, type PlayRoomMode } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface RoomHistoryPanelProps {
  alunoId?: string
  fromContext?: 'professor' | 'arena' | 'historico'
  compactHeader?: boolean
}

const ROOM_HISTORY_PAGE_SIZE = 15

const MODE_OPTIONS: Array<{ id: 'all' | PlayRoomMode; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: 'classroom', label: '📺 Arena Turma' },
  { id: '1v1', label: '⚔️ 1v1' },
  { id: '2v2', label: '🛡️ 2v2' },
]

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

export function RoomHistoryPanel({
  alunoId = '',
  fromContext = 'historico',
  compactHeader = false,
}: RoomHistoryPanelProps) {
  const router = useRouter()
  const { withPlayContext } = usePlayContextParams()
  const [rooms, setRooms] = useState<RoomHistoryListItem[]>([])
  const [summary, setSummary] = useState({
    totalRooms: 0,
    classroomCount: 0,
    duelRoomsCount: 0,
    winsCount: 0,
    participatedCount: 0,
  })
  const [actorInfo, setActorInfo] = useState<{
    playerId: string
    actorRole: 'student' | 'guardian' | 'teacher' | 'admin'
    isStaff: boolean
    isGuardianReadOnly: boolean
    displayName: string
    linkedStudents?: Array<{ id: string; nome: string; turma: string; serie: string }>
  } | null>(null)

  const [modeFilter, setModeFilter] = useState<'all' | PlayRoomMode>('all')
  const [themeFilter, setThemeFilter] = useState('all')
  const [staffScope, setStaffScope] = useState<'all' | 'mine'>('mine')
  const [searchInput, setSearchInput] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const listTopRef = useRef<HTMLDivElement | null>(null)

  const loadHistory = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent) setRefreshing(true)
      else setLoading(true)
      setErrorMsg(null)

      try {
        const params = new URLSearchParams()
        if (modeFilter !== 'all') params.set('mode', modeFilter)
        if (themeFilter !== 'all') params.set('theme', themeFilter)
        if (staffScope === 'mine') params.set('scope', 'mine')
        if (searchInput.trim()) params.set('search', searchInput.trim())

        const res = await apiFetch(
          withPlayContext(`/api/impacto-play/rooms/history?${params.toString()}`, alunoId),
          { cache: 'no-store' }
        )
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Erro ao carregar histórico das salas.')

        setRooms(json.rooms || [])
        if (json.summary) setSummary(json.summary)
        if (json.actor) setActorInfo(json.actor)
      } catch (err: any) {
        setErrorMsg(err?.message || 'Não foi possível carregar o histórico.')
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [alunoId, modeFilter, themeFilter, staffScope, searchInput, withPlayContext]
  )

  useEffect(() => {
    const t = setTimeout(() => {
      void loadHistory()
    }, 150)
    return () => clearTimeout(t)
  }, [loadHistory])

  const isStaff = Boolean(actorInfo?.isStaff)
  const isGuardian = Boolean(actorInfo?.isGuardianReadOnly)
  const linkedStudents = actorInfo?.linkedStudents || []

  const buildDetailHref = (roomId: string, tab?: 'stats' | 'questions') => {
    const qs = new URLSearchParams()
    if (fromContext) qs.set('from', fromContext)
    if (tab) qs.set('tab', tab)
    const str = qs.toString()
    return withPlayContext(`/impacto-play/historico/${roomId}${str ? `?${str}` : ''}`, alunoId)
  }

  const HeadingTag = compactHeader ? 'h2' : 'h1'
  const CardHeadingTag = compactHeader ? 'h3' : 'h2'

  const filteredModeRooms = useMemo(() => rooms, [rooms])
  const totalPages = Math.max(1, Math.ceil(filteredModeRooms.length / ROOM_HISTORY_PAGE_SIZE))
  const safePage = Math.min(Math.max(1, currentPage), totalPages)
  const pageStartIdx = (safePage - 1) * ROOM_HISTORY_PAGE_SIZE
  const paginatedRooms = useMemo(
    () => filteredModeRooms.slice(pageStartIdx, pageStartIdx + ROOM_HISTORY_PAGE_SIZE),
    [filteredModeRooms, pageStartIdx]
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [alunoId, modeFilter, themeFilter, staffScope, searchInput])

  const handlePageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), totalPages)
    setCurrentPage(clamped)
    if (listTopRef.current) {
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      requestAnimationFrame(() => {
        listTopRef.current?.scrollIntoView({
          behavior: prefersReduced ? 'auto' : 'smooth',
          block: 'start',
        })
      })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <HeadingTag
            className={`${compactHeader ? 'text-2xl' : 'text-3xl'} font-black text-white play-display flex items-center gap-3`}
          >
            <History className="text-cyan-400" aria-hidden="true" />
            <span>Histórico das Salas</span>
          </HeadingTag>
          <p className="text-sm text-slate-300 mt-1">
            {isStaff
              ? 'Consulte salas encerradas com lista de participantes, pontuação, vencedores e gabarito de perguntas e respostas.'
              : isGuardian
                ? `Acompanhe as salas encerradas, colocações, vencedores e revisão das questões de ${actorInfo?.displayName || 'seu filho(a)'}.`
                : 'Revise todas as arenas e salas ao vivo que você participou, veja sua colocação, vencedores e perguntas e respostas.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isGuardian && linkedStudents.length > 1 && (
            <div className="flex items-center gap-2">
              <label htmlFor="history-student-select" className="text-xs font-bold text-slate-300">
                Aluno:
              </label>
              <select
                id="history-student-select"
                value={actorInfo?.playerId || ''}
                onChange={e => {
                  const nextId = e.target.value
                  const base =
                    fromContext === 'arena'
                      ? '/impacto-play/arena?tab=historico'
                      : '/impacto-play/historico'
                  router.push(withPlayContext(base, nextId))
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
            className="px-4 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-xs font-bold text-slate-100 inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={14} className={refreshing ? 'animate-spin text-cyan-300' : ''} aria-hidden="true" />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="play-card rounded-2xl p-3 sm:p-4 border-t-2 border-t-cyan-400/60">
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <History size={13} className="text-cyan-300 shrink-0" aria-hidden="true" /> Salas Encerradas
          </div>
          <div className="text-xl sm:text-2xl font-black text-white play-display mt-1 tabular-nums">
            {summary.totalRooms}
          </div>
        </div>

        <div className="play-card rounded-2xl p-3 sm:p-4 border-t-2 border-t-violet-400/60">
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Tv size={13} className="text-violet-300 shrink-0" aria-hidden="true" /> Arenas Kahoot
          </div>
          <div className="text-xl sm:text-2xl font-black text-violet-200 play-display mt-1 tabular-nums">
            {summary.classroomCount}
          </div>
        </div>

        <div className="play-card rounded-2xl p-3 sm:p-4 border-t-2 border-t-pink-400/60">
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Swords size={13} className="text-pink-300 shrink-0" aria-hidden="true" /> Salas 1v1 / 2v2
          </div>
          <div className="text-xl sm:text-2xl font-black text-pink-200 play-display mt-1 tabular-nums">
            {summary.duelRoomsCount}
          </div>
        </div>

        <div className="play-card rounded-2xl p-3 sm:p-4 border-t-2 border-t-amber-400/60">
          <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Trophy size={13} className="text-amber-300 shrink-0" aria-hidden="true" />
            {isStaff ? 'Participações' : 'Vitórias em Salas'}
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-300 play-display mt-1 tabular-nums">
            {isStaff
              ? rooms.reduce((sum, r) => sum + r.participantCount, 0)
              : summary.winsCount}
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="play-card rounded-3xl p-4 border border-white/12 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Mode Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 mr-1 inline-flex items-center gap-1">
              <Filter size={12} aria-hidden="true" /> Modo:
            </span>
            {MODE_OPTIONS.map(opt => {
              const active = modeFilter === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    playSfx.click()
                    setModeFilter(opt.id)
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer transition-all ${
                    active
                      ? 'bg-violet-600 border-violet-400 text-white shadow'
                      : 'bg-slate-900/80 border-white/12 text-slate-300 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}

            {isStaff && (
              <div className="inline-flex bg-slate-950/80 p-1 rounded-xl border border-white/12 ml-1">
                <button
                  type="button"
                  aria-pressed={staffScope === 'all'}
                  onClick={() => {
                    playSfx.click()
                    setStaffScope('all')
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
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
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    staffScope === 'mine' ? 'bg-cyan-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Criadas por Mim
                </button>
              </div>
            )}
          </div>

          {/* Search & Theme */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
            <select
              aria-label="Filtrar por tema"
              value={themeFilter}
              onChange={e => setThemeFilter(e.target.value)}
              className="w-full sm:w-auto rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value="all">Todos os temas</option>
              {PLAY_THEMES.map(t => (
                <option key={t.id} value={t.id}>
                  {t.emoji} {t.label}
                </option>
              ))}
            </select>

            <div className="relative w-full sm:w-64">
              <label htmlFor="room-history-search" className="sr-only">
                Buscar no histórico das salas
              </label>
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="room-history-search"
                type="search"
                value={searchInput}
                onChange={e => setSearchInput(e.target.value)}
                placeholder="Buscar sala, turma, PIN ou aluno..."
                className="w-full rounded-xl pl-9 pr-8 py-2 text-xs text-white"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Results Area */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-14 gap-3">
          <Loader2 className="animate-spin text-violet-400" size={34} />
          <p className="text-xs font-bold text-slate-300">Carregando histórico das salas...</p>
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
      ) : filteredModeRooms.length === 0 ? (
        <div className="play-card rounded-3xl p-12 text-center space-y-3">
          <div className="text-4xl">📜</div>
          <h3 className="text-lg font-black text-white play-display">Nenhuma sala encerrada encontrada</h3>
          <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto">
            {searchInput || modeFilter !== 'all' || themeFilter !== 'all'
              ? 'Nenhuma sala corresponde aos filtros selecionados. Tente limpar os filtros.'
              : isStaff
                ? 'Assim que uma Arena Kahoot ou sala ao vivo for finalizada, todo o relatório com participantes, pontuações, vencedores e perguntas/respostas aparecerá aqui.'
                : 'Participe de uma Arena Kahoot da turma ou sala ao vivo 1v1/2v2 até o pódio final para revisar suas respostas aqui!'}
          </p>
        </div>
      ) : (
        <div ref={listTopRef} className="space-y-4 scroll-mt-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
            {paginatedRooms.map(room => {
            const themeObj = PLAY_THEMES.find(t => t.id === room.theme) || PLAY_THEMES[0]
            const diffMeta = DIFF_LABELS[room.difficulty] || DIFF_LABELS.medium
            const mainWinner = room.winners[0] || null

            return (
              <article
                key={room.id}
                className="play-card play-card-hover rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 border border-white/14"
              >
                <div className="space-y-3.5">
                  {/* Top Badges */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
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
                      <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-white/12 text-[11px] font-bold text-slate-200">
                        {themeObj.emoji} {themeObj.label}
                      </span>
                      <span className={`px-2 py-1 rounded-lg border text-[10px] font-black ${diffMeta.cls}`}>
                        {diffMeta.label}
                      </span>
                    </div>

                    <span className="text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1">
                      <Calendar size={12} className="text-slate-400" aria-hidden="true" />
                      {formatDateTimePt(room.createdAt)}
                    </span>
                  </div>

                  {/* Title & Meta */}
                  <div>
                    <CardHeadingTag className="text-lg font-black text-white leading-snug">
                      {room.title || `${themeObj.emoji} ${themeObj.label}`}
                    </CardHeadingTag>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300 mt-1">
                      <span>
                        Anfitrião: <strong className="text-white">{room.hostName}</strong>
                      </span>
                      {room.turmaNome && (
                        <span>
                          Turma: <strong className="text-cyan-200">{room.turmaNome}</strong>
                        </span>
                      )}
                      {room.code ? (
                        <span className="inline-flex items-center gap-1 text-slate-200 font-bold">
                          <Lock size={11} aria-hidden="true" /> PIN {room.code}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-300 font-bold">
                          <Globe size={11} aria-hidden="true" /> Pública
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <Clock size={11} aria-hidden="true" /> {room.totalQuestions}Q • {room.timePerQuestion}s
                      </span>
                    </div>
                  </div>

                  {/* Winners Highlight */}
                  <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3.5 space-y-2.5">
                    {room.mode === '2v2' && room.teamSummary && (
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10 text-xs font-black">
                        <span
                          className={
                            room.teamSummary.winningTeam === 'A' ? 'text-amber-300' : 'text-cyan-300'
                          }
                        >
                          {room.teamSummary.winningTeam === 'A' ? '🏆 ' : ''}Equipe A: {room.teamSummary.teamAScore} pts
                        </span>
                        <span className="text-slate-400">VS</span>
                        <span
                          className={
                            room.teamSummary.winningTeam === 'B' ? 'text-amber-300' : 'text-pink-300'
                          }
                        >
                          {room.teamSummary.winningTeam === 'B' ? '🏆 ' : ''}Equipe B: {room.teamSummary.teamBScore} pts
                        </span>
                      </div>
                    )}

                    {room.winners.length > 0 ? (
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AvatarComposer
                            avatarUrl={mainWinner?.avatarCompose?.avatarUrl}
                            backgroundUrl={mainWinner?.avatarCompose?.backgroundUrl}
                            borderUrl={mainWinner?.avatarCompose?.borderUrl}
                            passivePowerIds={mainWinner?.avatarCompose?.passivePowers || []}
                            size="xs"
                            animate={false}
                          />
                          <div className="min-w-0">
                            <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                              <Crown size={11} aria-hidden="true" />
                              {room.isDraw
                                ? `Empate no Topo (${room.winners.length})`
                                : 'Vencedor da Sala'}
                            </div>
                            <div className="text-sm font-black text-white truncate">
                              {room.isDraw
                                ? room.winners.map(w => w.playerName).join(' • ')
                                : mainWinner?.playerName}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-black text-amber-300 tabular-nums">
                            {mainWinner?.detailedScore} pts
                          </div>
                          <div className="text-[11px] font-bold text-emerald-300">
                            {mainWinner?.correctCount}/{room.totalQuestions} acertos
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-slate-300">
                        {room.participantCount === 0
                          ? 'Sala finalizada sem participantes.'
                          : 'Nenhum participante marcou pontos nesta sala.'}
                      </div>
                    )}

                    {/* Top 3 chips */}
                    {room.topParticipants.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/8">
                        {room.topParticipants.map(tp => (
                          <span
                            key={tp.playerId}
                            className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-[11px] font-bold text-slate-200"
                          >
                            {tp.rank === 1 ? '🥇' : tp.rank === 2 ? '🥈' : '🥉'}{' '}
                            {tp.playerName.split(' ')[0]} • {tp.detailedScore} pts
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Student's personal placement highlight */}
                  {room.myResult && (
                    <div
                      className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs font-bold ${
                        room.myResult.isWinner
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-100'
                          : 'bg-cyan-500/12 border-cyan-400/35 text-cyan-100'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 font-black">
                        {room.myResult.isWinner ? (
                          <Trophy size={14} className="text-amber-300" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 size={14} className="text-cyan-300" aria-hidden="true" />
                        )}
                        {isGuardian ? 'Resultado do aluno:' : 'Seu resultado:'} #{room.myResult.rank} lugar
                      </span>
                      <span className="tabular-nums">
                        {room.myResult.detailedScore} pts • {room.myResult.correctCount}/{room.totalQuestions} acertos (
                        {room.myResult.accuracyPct}%)
                      </span>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/10">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-slate-300">
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <Users size={14} aria-hidden="true" /> {room.participantCount}{' '}
                      {room.participantCount === 1 ? 'participante' : 'participantes'}
                    </span>
                    {room.participantCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <Shield size={13} className="text-cyan-300" aria-hidden="true" /> {room.avgRoomAccuracy}% média
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    {isStaff && (
                      <Link
                        href={buildDetailHref(room.id, 'stats')}
                        onClick={() => playSfx.click()}
                        className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-xl bg-emerald-500/18 hover:bg-emerald-500/28 border border-emerald-400/40 text-emerald-100 text-xs font-black inline-flex items-center gap-1.5 transition-all shrink-0 whitespace-nowrap"
                      >
                        <BarChart3 size={13} aria-hidden="true" />
                        <span>Estatísticas Completas</span>
                      </Link>
                    )}

                    <Link
                      href={buildDetailHref(room.id)}
                      onClick={() => playSfx.click()}
                      className="flex-1 sm:flex-initial justify-center px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:brightness-110 text-white text-xs font-black inline-flex items-center gap-1.5 transition-all shadow-md shrink-0 whitespace-nowrap"
                    >
                      <span>Ver Placar e Q&amp;A</span>
                      <ArrowRight size={14} aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            )
          })}
          </div>

          <PlayPaginationBar
            accent="violet"
            currentPage={safePage}
            totalItems={filteredModeRooms.length}
            pageSize={ROOM_HISTORY_PAGE_SIZE}
            onPageChange={handlePageChange}
            itemLabel={{ singular: 'sala', plural: 'salas' }}
            ariaLabel="Paginação do histórico de salas"
          />
        </div>
      )}
    </div>
  )
}

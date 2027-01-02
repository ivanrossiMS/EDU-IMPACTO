'use client'

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeft,
  Globe,
  History,
  Plus,
  Search,
  SearchX,
  Sparkles,
  Swords,
  Tv,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { GUARDIAN_MODE_CHANGE_EVENT, usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { supabase } from '@/lib/supabase'
import { RoomHistoryPanel } from '@/components/impacto-play/RoomHistoryPanel'
import { ArenaHeroBanner } from '@/components/impacto-play/arena/ArenaHeroBanner'
import { ArenaPinPortal } from '@/components/impacto-play/arena/ArenaPinPortal'
import { ArenaRoomCard } from '@/components/impacto-play/arena/ArenaRoomCard'
import { ArenaSkeleton } from '@/components/impacto-play/arena/ArenaSkeleton'
import { CreateArenaRoomDialog } from '@/components/impacto-play/arena/CreateArenaRoomDialog'
import {
  ROOM_QUICK_PRESETS,
  type ArenaCreateRoomPayload,
  type ArenaMeSnapshot,
  type ArenaModeFilter,
  type ArenaRoom,
  type ArenaTab,
} from '@/components/impacto-play/arena/types'
import { PLAY_THEMES } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { notifyPlayHudRefresh, useImpactoPlayRefresh } from '@/lib/impacto-play/hudEvents'
import { cn } from '@/lib/utils'

function normalizeSearch(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function ArenaLobbyInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const reducedMotion = useReducedMotion()

  const { alunoId: ctxAlunoId, withPlayContext } = usePlayContextParams()
  const alunoId = searchParams?.get('alunoId') || ctxAlunoId || ''
  const tabParam = searchParams?.get('tab')
  const [arenaTab, setArenaTab] = useState<ArenaTab>(
    tabParam === 'historico' ? 'historico' : 'abertas'
  )

  useEffect(() => {
    if (tabParam === 'historico') setArenaTab('historico')
    else if (tabParam === 'abertas') setArenaTab('abertas')
  }, [tabParam])

  const [rooms, setRooms] = useState<ArenaRoom[]>([])
  const [me, setMe] = useState<ArenaMeSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const [pin, setPin] = useState('')
  const [joiningPin, setJoiningPin] = useState(false)
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null)

  const [modeFilter, setModeFilter] = useState<ArenaModeFilter>('all')
  const [onlyOpenFree, setOnlyOpenFree] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  const [showCreate, setShowCreate] = useState(false)
  const [presetConfig, setPresetConfig] = useState<Partial<ArenaCreateRoomPayload> | null>(null)
  const [playConfigSummary, setPlayConfigSummary] = useState<any>(null)
  const [creating, setCreating] = useState(false)
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [statusAnnouncement, setStatusAnnouncement] = useState('')

  const playersSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const loadRooms = useCallback(async (opts?: { silent?: boolean }) => {
    if (opts?.silent) setRefreshing(true)
    try {
      const res = await apiFetch(withPlayContext('/api/impacto-play/rooms', alunoId), { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        setRooms(Array.isArray(json.rooms) ? json.rooms : [])
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [withPlayContext, alunoId])

  const loadMe = useCallback(async () => {
    try {
      const url = withPlayContext('/api/impacto-play/me', alunoId)
      const res = await apiFetch(url, { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        if (json?.actor) {
          setMe({ actor: json.actor, profile: json.profile || null })
        }
        if (json?.playConfigSummary) {
          setPlayConfigSummary(json.playConfigSummary)
        }
      }
    } catch {
      // Non-blocking enrichment
    }
  }, [alunoId, withPlayContext])

  useEffect(() => {
    void Promise.allSettled([loadRooms(), loadMe()])

    const scheduleSilentSync = () => {
      if (playersSyncTimerRef.current) clearTimeout(playersSyncTimerRef.current)
      playersSyncTimerRef.current = setTimeout(() => {
        void loadRooms({ silent: true })
      }, 320)
    }

    const ch = supabase
      .channel('play_lobby_rooms')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_rooms' }, () => {
        scheduleSilentSync()
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_players' }, () => {
        scheduleSilentSync()
      })
      .subscribe()

    const onGuardianModeChange = () => {
      void loadMe()
      void loadRooms({ silent: true })
    }
    if (typeof window !== 'undefined') {
      window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(GUARDIAN_MODE_CHANGE_EVENT, onGuardianModeChange)
      }
      if (playersSyncTimerRef.current) clearTimeout(playersSyncTimerRef.current)
      void supabase.removeChannel(ch)
    }
  }, [loadRooms, loadMe])

  useImpactoPlayRefresh(() => {
    void loadMe()
    void loadRooms({ silent: true })
  })

  const handleJoinPin = async (cleanCode: string) => {
    if ((me?.actor as any)?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível entrar em salas pela conta do aluno.')
      return
    }
    setJoiningPin(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanCode }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Sala não encontrada')
      playSfx.power()
      router.push(withPlayContext(`/impacto-play/arena/${json.room.id}`, alunoId))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao entrar na sala.')
    } finally {
      setJoiningPin(false)
    }
  }

  const handleJoinRoom = async (roomId: string, opts?: { asSpectator?: boolean }) => {
    if ((me?.actor as any)?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível entrar em salas pela conta do aluno.')
      return
    }
    setJoiningRoomId(roomId)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId, asSpectator: Boolean(opts?.asSpectator) }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível entrar')
      playSfx.power()
      router.push(withPlayContext(`/impacto-play/arena/${json.room.id}`, alunoId))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao entrar na sala.')
    } finally {
      setJoiningRoomId(null)
    }
  }

  const handleCreateRoom = async (payload: ArenaCreateRoomPayload) => {
    if ((me?.actor as any)?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível criar salas pela conta do aluno.')
      return
    }
    setCreating(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: payload.mode,
          title: payload.title || undefined,
          theme: payload.theme,
          difficulty: payload.difficulty,
          isPrivate: payload.isPrivate,
          autoBalance: payload.autoBalance,
          questionCount: payload.questionCount,
          timePerQuestion: payload.timePerQuestion,
          powersEnabled: payload.powersEnabled,
          allowedPowers: payload.allowedPowers,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao criar sala')
      playSfx.power()
      notifyPlayHudRefresh()
      setShowCreate(false)
      router.push(withPlayContext(`/impacto-play/arena/${json.room.id}`, alunoId))
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao criar sala.')
    } finally {
      setCreating(false)
    }
  }

  const handleCancelLobbyRoom = async (roomId: string) => {
    if ((me?.actor as any)?.isMirrorSession) {
      toast.info('Modo Espelhar (somente leitura): não é possível cancelar salas pela conta do aluno.')
      return
    }
    setCancellingId(roomId)
    playSfx.click()
    try {
      const res = await apiFetch(`/api/impacto-play/rooms/${roomId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Não foi possível cancelar a sala.')
      toast.success('Sala cancelada com sucesso.')
      notifyPlayHudRefresh()
      setConfirmCancelId(null)
      setStatusAnnouncement('Sala cancelada e removida da lista.')
      await loadRooms({ silent: true })
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao cancelar sala.')
    } finally {
      setCancellingId(null)
    }
  }

  const openCreateWithPreset = (preset?: Partial<ArenaCreateRoomPayload> | null) => {
    const isStaffUser = Boolean(me?.actor?.isStaff)
    if (!isStaffUser && playConfigSummary?.rules?.liveRoomsStudentCreateEnabled === false) {
      toast.error('A criação de salas por alunos está pausada pela coordenação. Entre via PIN da turma!')
      return
    }
    setPresetConfig(preset || null)
    setShowCreate(true)
  }

  const myPlayerId = me?.actor?.playerId || ''
  const isGuardianReadOnly = Boolean(me?.actor?.isGuardianReadOnly)
  const isStaff = Boolean(me?.actor?.isStaff)
  const defaultQuestionCount = Number(playConfigSummary?.rules?.defaultQuestionCount || 8) as 5 | 8 | 10
  const defaultTimePerQuestion = Number(playConfigSummary?.rules?.defaultTimePerQuestion || 30) as
    | 15
    | 20
    | 30
    | 45
    | 60

  const quickPresets = useMemo(() => {
    return ROOM_QUICK_PRESETS.map(preset => {
      if (preset.id === 'blitz-1v1') return preset
      return {
        ...preset,
        subtitle:
          preset.id === 'squad-2v2'
            ? `${defaultQuestionCount} questões • ${defaultTimePerQuestion}s • Com Poderes`
            : `${defaultQuestionCount} questões • ${defaultTimePerQuestion}s • Desafio Rápido`,
        config: {
          ...preset.config,
          questionCount: defaultQuestionCount,
          timePerQuestion: defaultTimePerQuestion,
        },
      }
    })
  }, [defaultQuestionCount, defaultTimePerQuestion])

  const modeCounts = useMemo(() => {
    return {
      all: rooms.length,
      classroom: rooms.filter(r => r.mode === 'classroom').length,
      '1v1': rooms.filter(r => r.mode === '1v1').length,
      '2v2': rooms.filter(r => r.mode === '2v2').length,
    }
  }, [rooms])

  const filteredRooms = useMemo(() => {
    const q = normalizeSearch(searchQuery)
    const matched = rooms.filter(r => {
      if (modeFilter !== 'all' && r.mode !== modeFilter) return false
      if (onlyOpenFree && (r.is_private || r.mode === 'classroom')) return false
      if (!q) return true
      const themeObj = PLAY_THEMES.find(t => t.id === r.theme)
      const searchable = normalizeSearch(
        `${r.title || ''} ${r.host_name || ''} ${r.turma_nome || ''} ${r.serie_nome || ''} ${themeObj?.label || r.theme} ${r.code || ''}`
      )
      return searchable.includes(q)
    })

    // Smart priority: user's rooms / joined rooms -> Classroom arenas -> newest rooms
    return [...matched].sort((a, b) => {
      const aMine = Boolean(a.isHost || (myPlayerId && a.players?.some(p => p.player_id === myPlayerId)))
      const bMine = Boolean(b.isHost || (myPlayerId && b.players?.some(p => p.player_id === myPlayerId)))
      if (aMine !== bMine) return aMine ? -1 : 1
      if ((a.mode === 'classroom') !== (b.mode === 'classroom')) {
        return a.mode === 'classroom' ? -1 : 1
      }
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    })
  }, [rooms, modeFilter, onlyOpenFree, searchQuery, myPlayerId])

  const hasActiveFilters = modeFilter !== 'all' || onlyOpenFree || Boolean(searchQuery.trim())
  const soloHref = alunoId ? `/impacto-play/solo?alunoId=${encodeURIComponent(alunoId)}` : '/impacto-play/solo'

  const resetFilters = () => {
    playSfx.click()
    setModeFilter('all')
    setOnlyOpenFree(false)
    setSearchQuery('')
  }

  if (loading) {
    return <ArenaSkeleton />
  }

  return (
    <div className="space-y-6">
      {!isGuardianReadOnly && (
        <div className="flex items-center justify-between gap-3">
          <Link
            href={withPlayContext('/impacto-play/quiz', alunoId)}
            onClick={() => playSfx.click()}
            className="inline-flex items-center gap-2 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/12 px-3.5 py-2 text-xs font-black text-slate-200 transition"
          >
            <ArrowLeft size={15} aria-hidden="true" /> Voltar ao Impacto - Quiz
          </Link>
        </div>
      )}

      {/* Live region for assistive announcements */}
      <p className="sr-only" role="status" aria-live="polite">
        {statusAnnouncement}
      </p>

      {/* 1. Broadcast Stadium Hero Banner */}
      <ArenaHeroBanner
        arenaTab={arenaTab}
        onTabChange={setArenaTab}
        rooms={rooms}
        refreshing={refreshing}
        onRefresh={() => {
          void loadRooms({ silent: true })
        }}
        onOpenCreate={() => openCreateWithPreset(null)}
        me={me}
        alunoId={alunoId}
      />

      {/* 2. Tab Panels */}
      <AnimatePresence mode="wait" initial={false}>
        {arenaTab === 'historico' ? (
          <motion.div
            key="arena-panel-historico"
            role="tabpanel"
            aria-labelledby="arena-tab-historico"
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
          >
            <RoomHistoryPanel alunoId={alunoId} fromContext="arena" compactHeader />
          </motion.div>
        ) : (
          <motion.div
            key="arena-panel-abertas"
            role="tabpanel"
            aria-labelledby="arena-tab-abertas"
            initial={reducedMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            {/* Interactive PIN Teleport Portal */}
            <ArenaPinPortal
              pin={pin}
              onPinChange={setPin}
              joining={joiningPin}
              disabled={isGuardianReadOnly}
              onSubmitPin={handleJoinPin}
            />

            {/* Open Rooms Filter & Search Bar */}
            <section
              aria-labelledby="open-rooms-heading"
              className="space-y-4"
            >
              <div className="play-card rounded-3xl p-3.5 sm:p-4 border border-white/14 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    id="open-rooms-heading"
                    className="text-sm sm:text-base font-black text-white play-display flex items-center gap-2 mr-1"
                  >
                    <Tv size={17} className="text-violet-400" aria-hidden="true" />
                    <span>Salas Aguardando Jogadores</span>
                    <span className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/40 text-xs font-black text-violet-100 tabular-nums">
                      {filteredRooms.length}
                      {hasActiveFilters && rooms.length > 0 ? `/${rooms.length}` : ''}
                    </span>
                  </h2>

                  {/* Mode Filter Chips */}
                  <div
                    role="group"
                    aria-label="Filtrar por modo de sala"
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
                  >
                    {(
                      [
                        { id: 'all', label: 'Todas', count: modeCounts.all },
                        { id: 'classroom', label: '📺 Turma', count: modeCounts.classroom },
                        { id: '1v1', label: '⚔️ 1v1', count: modeCounts['1v1'] },
                        { id: '2v2', label: '🛡️ 2v2', count: modeCounts['2v2'] },
                      ] as const
                    ).map(opt => {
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
                          className={cn(
                            'flex-none px-3 py-1.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 border cursor-pointer transition-all whitespace-nowrap',
                            active
                              ? 'bg-violet-600/35 border-violet-400 text-white shadow-[0_0_16px_rgba(139,92,246,0.3)]'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-white hover:border-white/25'
                          )}
                        >
                          <span>{opt.label}</span>
                          <span className="px-1.5 py-0.5 rounded-md bg-black/35 text-[10px] tabular-nums">
                            {opt.count}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Search + Free-entry toggle */}
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={onlyOpenFree}
                    onClick={() => {
                      playSfx.click()
                      setOnlyOpenFree(v => !v)
                    }}
                    className={cn(
                      'min-h-[38px] px-3 py-1.5 rounded-2xl border text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0',
                      onlyOpenFree
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-white/[0.04] border-white/12 text-slate-300 hover:text-white'
                    )}
                  >
                    <Globe size={13} aria-hidden="true" />
                    <span>Entrada Livre</span>
                  </button>

                  <search className="relative flex-1 sm:w-64 min-w-[200px]">
                    <label htmlFor="arena-room-search" className="sr-only">
                      Buscar sala por nome, matéria, host ou turma
                    </label>
                    <Search
                      size={14}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="arena-room-search"
                      type="search"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      placeholder="Buscar tema, host ou turma..."
                      className="w-full min-h-[38px] rounded-2xl pl-9 pr-8 py-2 text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-violet-400"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Limpar busca de salas"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </search>
                </div>
              </div>

              {/* Rooms Grid OR Empty Launchpad */}
              {rooms.length === 0 ? (
                <div className="play-card rounded-[2rem] p-7 sm:p-10 relative overflow-hidden border border-white/15">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 w-80 h-44 rounded-full bg-violet-500/18 blur-3xl"
                  />

                  <div className="relative z-10 max-w-3xl mx-auto text-center space-y-6">
                    <div className="flex flex-col items-center gap-3">
                      <div
                        aria-hidden="true"
                        className={cn(
                          'w-16 h-16 rounded-3xl bg-gradient-to-br from-violet-500/30 to-pink-500/25 border border-violet-400/45 flex items-center justify-center text-3xl shadow-[0_0_36px_rgba(139,92,246,0.35)]',
                          !reducedMotion && 'play-animate-float'
                        )}
                      >
                        ⚔️
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-xl sm:text-2xl font-black text-white play-display">
                          O palco está livre — inaugure a próxima arena!
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
                          {isStaff
                            ? 'Nenhuma sala pública aberta neste instante. Crie uma sala 1v1/2v2 (moedas sem XP e fora do ranking), entre via PIN ou consulte o Histórico.'
                            : 'Nenhuma sala pública aberta neste instante. Escolha um formato rápido abaixo para abrir sua sala em segundos ou pratique no Treino Solo.'}
                        </p>
                      </div>
                    </div>

                    {!isGuardianReadOnly ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
                          {quickPresets.map(preset => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                playSfx.click()
                                openCreateWithPreset(preset.config)
                              }}
                              className="play-card-hover group rounded-2xl bg-slate-950/75 border border-white/15 hover:border-violet-400/60 p-4 space-y-2 cursor-pointer text-left transition-all"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  aria-hidden="true"
                                  className="w-10 h-10 rounded-xl border flex items-center justify-center text-xl"
                                  style={{
                                    backgroundColor: `${preset.accent}22`,
                                    borderColor: `${preset.accent}55`,
                                  }}
                                >
                                  {preset.emoji}
                                </span>
                                <span className="px-2 py-0.5 rounded-lg bg-white/8 text-[10px] font-black text-violet-200 group-hover:bg-violet-500/30 transition-colors">
                                  Abrir →
                                </span>
                              </div>
                              <div>
                                <div className="text-sm font-black text-white">{preset.title}</div>
                                <div className="text-[11px] text-slate-300 mt-0.5">{preset.subtitle}</div>
                              </div>
                            </button>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              playSfx.click()
                              openCreateWithPreset(null)
                            }}
                            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer shadow-lg"
                          >
                            <Plus size={15} aria-hidden="true" /> Personalizar Nova Sala
                          </button>
                          <Link
                            href={soloHref}
                            onClick={() => playSfx.click()}
                            className="px-5 py-2.5 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/15 text-slate-100 text-xs font-black inline-flex items-center gap-2 transition-colors"
                          >
                            <Zap size={14} className="text-cyan-300" aria-hidden="true" /> Ir para Treino Solo
                          </Link>
                          {isStaff && (
                            <button
                              type="button"
                              onClick={() => {
                                playSfx.click()
                                setArenaTab('historico')
                              }}
                              className="px-5 py-2.5 rounded-2xl bg-cyan-600/85 hover:bg-cyan-500 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer"
                            >
                              <History size={15} aria-hidden="true" /> Histórico das Salas
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          onClick={() => {
                            playSfx.click()
                            setArenaTab('historico')
                          }}
                          className="px-5 py-2.5 rounded-2xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer"
                        >
                          <History size={15} aria-hidden="true" /> Consultar Histórico das Salas
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : filteredRooms.length === 0 ? (
                <div className="play-card rounded-3xl p-10 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-white/6 border border-white/12 flex items-center justify-center mx-auto text-slate-300">
                    <SearchX size={24} aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-black text-white">Nenhuma sala encontrada neste filtro</h3>
                    <p className="text-xs text-slate-300">
                      Há {rooms.length} {rooms.length === 1 ? 'sala aberta' : 'salas abertas'} no total. Limpe os filtros para vê-las.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black cursor-pointer transition-colors"
                  >
                    Mostrar todas as salas
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 lg:gap-5">
                  {filteredRooms.map((room, idx) => (
                    <ArenaRoomCard
                      key={room.id}
                      room={room}
                      index={idx}
                      currentPlayerId={myPlayerId}
                      isGuardianReadOnly={isGuardianReadOnly}
                      isStaffViewer={isStaff}
                      joiningRoomId={joiningRoomId}
                      confirmCancelId={confirmCancelId}
                      cancellingId={cancellingId}
                      onJoinRoom={handleJoinRoom}
                      onSpectateRoom={roomId => void handleJoinRoom(roomId, { asSpectator: true })}
                      onRequestCancel={setConfirmCancelId}
                      onConfirmCancel={handleCancelLobbyRoom}
                    />
                  ))}
                </div>
              )}
            </section>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Native <dialog> Create Room Modal */}
      <CreateArenaRoomDialog
        open={showCreate}
        creating={creating}
        initialConfig={presetConfig}
        defaultQuestionCount={defaultQuestionCount}
        defaultTimePerQuestion={defaultTimePerQuestion}
        allowPowers={
          Boolean(me?.actor?.isStaff) ||
          (playConfigSummary?.rules?.allowStudentPowers !== false &&
            (!Array.isArray(playConfigSummary?.rules?.allowedPowers) ||
              playConfigSummary.rules.allowedPowers.length > 0))
        }
        availablePowers={
          Array.isArray(playConfigSummary?.rules?.allowedPowers)
            ? playConfigSummary.rules.allowedPowers
            : undefined
        }
        powerCosts={playConfigSummary?.rules?.powerCosts}
        powerEffects={playConfigSummary?.rules?.powerEffects}
        onClose={() => setShowCreate(false)}
        onSubmit={handleCreateRoom}
      />
    </div>
  )
}

export default function ArenaLobbyPage() {
  return (
    <Suspense fallback={<ArenaSkeleton />}>
      <ArenaLobbyInner />
    </Suspense>
  )
}

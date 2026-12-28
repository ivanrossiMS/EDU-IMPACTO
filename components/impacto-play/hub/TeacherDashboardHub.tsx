'use client'

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight,
  Clock,
  Crown,
  Hash,
  Library,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tv,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { apiFetch } from '@/lib/api/apiClient'
import { supabase } from '@/lib/supabase'
import { ArenaRoomCard } from '@/components/impacto-play/arena/ArenaRoomCard'
import type { ArenaRoom } from '@/components/impacto-play/arena/types'
import { QuickKahootDialog, type QuickKahootPayload } from '@/components/impacto-play/hub/QuickKahootDialog'
import { getConfiguredPowerPoolForMode } from '@/lib/impacto-play/powerConfig'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { notifyPlayHudRefresh } from '@/lib/impacto-play/hudEvents'
import { cn } from '@/lib/utils'

type RoomFilterTab = 'all' | 'mine' | 'classroom'

interface TeacherDashboardHubProps {
  actor: {
    playerId: string
    actorRole: string
    displayName: string
  }
  isAdmin: boolean
  playConfigSummary: any
  staffStats?: {
    activeQuestionsCount?: number
  } | null
  initialRooms: ArenaRoom[]
  onReloadHub: () => Promise<void> | void
}

export const TeacherDashboardHub: React.FC<TeacherDashboardHubProps> = ({
  actor,
  isAdmin,
  playConfigSummary,
  staffStats,
  initialRooms,
  onReloadHub,
}) => {
  const router = useRouter()

  const pinInputId = useId()
  const pinHelpId = useId()
  const pinErrorId = useId()
  const pinInputRef = useRef<HTMLInputElement | null>(null)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [rooms, setRooms] = useState<ArenaRoom[]>(initialRooms)
  const [refreshingRooms, setRefreshingRooms] = useState(false)
  const [roomFilter, setRoomFilter] = useState<RoomFilterTab>('all')

  const [pinInput, setPinInput] = useState('')
  const [pinTouched, setPinTouched] = useState(false)
  const [pinError, setPinError] = useState<string | null>(null)
  const [joiningPin, setJoiningPin] = useState(false)

  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null)
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const [quickDialogOpen, setQuickDialogOpen] = useState(false)
  const [creatingQuick, setCreatingQuick] = useState(false)

  useEffect(() => {
    setRooms(initialRooms)
  }, [initialRooms])

  const syncRooms = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setRefreshingRooms(true)
    try {
      const res = await apiFetch('/api/impacto-play/me', { cache: 'no-store' })
      if (res.ok) {
        const json = await res.json()
        if (Array.isArray(json.openRooms)) {
          setRooms(json.openRooms)
        }
      }
    } finally {
      setRefreshingRooms(false)
    }
  }, [])

  useEffect(() => {
    const scheduleSync = () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
      syncTimerRef.current = setTimeout(() => {
        void syncRooms({ silent: true })
      }, 320)
    }

    const ch = supabase
      .channel('teacher_hub_live_rooms')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_rooms' }, scheduleSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_players' }, scheduleSync)
      .subscribe()

    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
      void supabase.removeChannel(ch)
    }
  }, [syncRooms])

  const firstName = String(actor.displayName || 'Professor').split(' ')[0]
  const activeEvent = playConfigSummary?.event?.active ? playConfigSummary.event : null
  const xpRate = playConfigSummary?.xpAdjustPct ?? 0
  const coinsRate = playConfigSummary?.coinsAdjustPct ?? 0
  const activeQuestionsCount = Number(staffStats?.activeQuestionsCount || 0)
  const defaultQ = Number(playConfigSummary?.rules?.defaultQuestionCount || 8)
  const defaultTime = Number(playConfigSummary?.rules?.defaultTimePerQuestion || 30)
  const availableClassroomPowers = useMemo(
    () =>
      getConfiguredPowerPoolForMode(
        Array.isArray(playConfigSummary?.rules?.allowedPowers)
          ? playConfigSummary.rules.allowedPowers
          : null,
        'classroom'
      ),
    [playConfigSummary?.rules?.allowedPowers]
  )

  const cleanPin = pinInput.replace(/\D/g, '').slice(0, 6)

  const validatePin = (val: string): string | null => {
    if (!val) return 'Digite o código PIN de 4 ou 6 dígitos.'
    if (val.length < 4) return 'Código incompleto — use 4 ou 6 dígitos.'
    return null
  }

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value.replace(/\D/g, '').slice(0, 6)
    setPinInput(next)
    if (pinError && !validatePin(next)) {
      setPinError(null)
    }
  }

  const handlePinBlur = () => {
    if (!pinTouched && cleanPin.length === 0) return
    setPinTouched(true)
    if (cleanPin.length > 0 && cleanPin.length < 4) {
      setPinError('Código incompleto — use 4 ou 6 dígitos.')
    }
  }

  const handleJoinByPin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (joiningPin) return
    setPinTouched(true)
    const err = validatePin(cleanPin)
    if (err) {
      setPinError(err)
      pinInputRef.current?.focus()
      return
    }
    setPinError(null)
    setJoiningPin(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleanPin }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Sala não encontrada.')
      playSfx.power()
      router.push(`/impacto-play/arena/${json.room.id}`)
    } catch (err: any) {
      const msg = err?.message || 'Não foi possível entrar na sala.'
      setPinError(msg)
      toast.error(msg)
    } finally {
      setJoiningPin(false)
    }
  }

  const handleJoinRoom = async (roomId: string) => {
    setJoiningRoomId(roomId)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roomId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Não foi possível abrir a sala.')
      playSfx.power()
      router.push(`/impacto-play/arena/${json.room.id}`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao abrir sala.')
    } finally {
      setJoiningRoomId(null)
    }
  }

  const handleCancelRoom = async (roomId: string) => {
    setCancellingId(roomId)
    playSfx.click()
    try {
      const res = await apiFetch(`/api/impacto-play/rooms/${roomId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error('Não foi possível encerrar a sala.')
      toast.success('Sala encerrada com sucesso.')
      notifyPlayHudRefresh()
      setConfirmCancelId(null)
      setRooms(prev => prev.filter(r => r.id !== roomId))
      void onReloadHub()
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao cancelar sala.')
    } finally {
      setCancellingId(null)
    }
  }

  const handleCreateQuickKahoot = async (payload: QuickKahootPayload) => {
    setCreatingQuick(true)
    playSfx.click()
    try {
      const res = await apiFetch('/api/impacto-play/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'classroom',
          title: payload.title || undefined,
          theme: payload.theme,
          difficulty: payload.difficulty,
          questionCount: payload.questionCount,
          timePerQuestion: payload.timePerQuestion,
          isPrivate: false,
          autoBalance: payload.autoBalance,
          powersEnabled: payload.powersEnabled,
          allowedPowers: payload.allowedPowers,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao criar Arena Kahoot.')
      playSfx.power()
      notifyPlayHudRefresh()
      setQuickDialogOpen(false)
      toast.success(`Arena criada! PIN ${json.room?.code || ''}`.trim())
      router.push(`/impacto-play/arena/${json.room.id}`)
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao abrir Arena Kahoot.')
    } finally {
      setCreatingQuick(false)
    }
  }

  const myRoomsCount = useMemo(
    () => rooms.filter(r => r.isHost || r.host_player_id === actor.playerId).length,
    [rooms, actor.playerId]
  )
  const classroomRoomsCount = useMemo(
    () => rooms.filter(r => r.mode === 'classroom').length,
    [rooms]
  )

  const filteredRooms = useMemo(() => {
    if (roomFilter === 'mine') {
      return rooms.filter(r => r.isHost || r.host_player_id === actor.playerId)
    }
    if (roomFilter === 'classroom') {
      return rooms.filter(r => r.mode === 'classroom')
    }
    return rooms
  }, [rooms, roomFilter, actor.playerId])

  const totalOnlineStudents = useMemo(
    () => rooms.reduce((sum, r) => sum + Number(r.playerCount ?? r.players?.length ?? 0), 0),
    [rooms]
  )

  const hasPinError = Boolean(pinError)

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* 1. Compact Greeting & Status Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-violet-200 text-[11px] font-extrabold">
              <ShieldCheck size={12} aria-hidden="true" />
              {isAdmin ? 'Administração • Painel Docente' : 'Painel Docente'}
            </span>

            {activeEvent && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] font-black">
                <Sparkles size={11} aria-hidden="true" />
                {activeEvent.name} (+{activeEvent.xpBonusPct}% XP / +{activeEvent.coinsBonusPct}% 🪙)
              </span>
            )}

            {(xpRate !== 0 || coinsRate !== 0) && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[11px] font-extrabold tabular-nums">
                Taxa: {xpRate >= 0 ? `+${xpRate}` : xpRate}% XP • {coinsRate >= 0 ? `+${coinsRate}` : coinsRate}% 🪙
              </span>
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-white play-display tracking-tight leading-tight">
            Olá, <span className="play-text-gradient">{firstName}</span>!
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-2xl">
            Crie uma Arena Kahoot para a turma, entre em uma sala por PIN ou gerencie as partidas ao vivo.
          </p>
        </div>

        {/* Live Status Pill (Informative, not a link) */}
        <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
          <div
            className={cn(
              'inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl border text-xs font-extrabold tabular-nums',
              rooms.length > 0
                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                : 'bg-slate-900/80 border-white/12 text-slate-300'
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'w-2 h-2 rounded-full',
                rooms.length > 0 ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
              )}
            />
            <span>
              {rooms.length === 0
                ? 'Nenhuma sala ao vivo'
                : `${rooms.length} ${rooms.length === 1 ? 'sala ativa' : 'salas ativas'}`}
            </span>
            {totalOnlineStudents > 0 && (
              <>
                <span aria-hidden="true" className="text-white/25">•</span>
                <span className="inline-flex items-center gap-1 text-cyan-200">
                  <Users size={12} aria-hidden="true" />
                  {totalOnlineStudents}
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* 2. Core Actions Deck: Criar Arena Kahoot + Entrar com PIN */}
      <section
        aria-label="Ações principais da aula"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch"
      >
        {/* Pillar 1: Criar Arena Kahoot */}
        <article className="lg:col-span-7 play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 relative overflow-hidden border border-violet-400/25 flex flex-col justify-between gap-4">
          <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-25" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full bg-violet-600/22 blur-3xl"
          />

          <div className="relative z-10 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-violet-500/30 to-pink-500/25 border border-violet-400/40 text-violet-200 flex items-center justify-center shrink-0 shadow-inner">
                  <Tv size={22} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-xl font-black text-white play-display leading-tight">
                    Criar Arena Kahoot
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5 leading-snug">
                    Projete QR Code e PIN na lousa para a turma jogar pelo celular.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {activeQuestionsCount > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-950/70 border border-white/10 text-[11px] font-bold text-slate-200 tabular-nums">
                  <Library size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                  {activeQuestionsCount.toLocaleString('pt-BR')} questões no acervo
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-950/70 border border-white/10 text-[11px] font-bold text-slate-200 tabular-nums">
                <Clock size={12} className="text-violet-300 shrink-0" aria-hidden="true" />
                Padrão {defaultQ}Q • {defaultTime}s/questão
              </span>
            </div>
          </div>

          <div className="relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            <Link
              href="/impacto-play/professor"
              onClick={() => playSfx.click()}
              className="play-power-sheen flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-purple-600 to-pink-600 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 shadow-xl shadow-violet-950/45 transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-violet-300 focus-visible:outline-offset-2"
            >
              <Tv size={18} aria-hidden="true" />
              <span>CRIAR ARENA KAHOOT</span>
              <ArrowRight size={16} aria-hidden="true" />
            </Link>

            <button
              type="button"
              onClick={() => {
                playSfx.click()
                setQuickDialogOpen(true)
              }}
              className="min-h-[48px] px-4 py-3 rounded-2xl bg-slate-900/90 hover:bg-slate-800 border border-cyan-400/35 hover:border-cyan-300/60 text-cyan-200 font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2"
            >
              <Zap size={16} className="text-amber-300 fill-amber-300" aria-hidden="true" />
              <span>Sala Rápida</span>
            </button>
          </div>
        </article>

        {/* Pillar 2: Entrar com PIN */}
        <article className="lg:col-span-5 play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 relative overflow-hidden border border-cyan-400/25 flex flex-col justify-between gap-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-cyan-500/14 blur-3xl"
          />

          <div className="relative z-10 flex items-start gap-3">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-indigo-500/25 border border-cyan-400/35 text-cyan-200 flex items-center justify-center shrink-0 shadow-inner">
              <Hash size={22} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black text-white play-display leading-tight">
                Entrar com PIN
              </h2>
              <p id={pinHelpId} className="text-xs text-slate-300 mt-0.5 leading-snug">
                Digite o PIN de 6 dígitos (lousa) ou 4 dígitos (sala privada) para abrir ou acompanhar.
              </p>
            </div>
          </div>

          <form onSubmit={handleJoinByPin} noValidate className="relative z-10 space-y-2">
            <label htmlFor={pinInputId} className="sr-only">
              Código PIN da sala
            </label>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="relative flex-1">
                <input
                  ref={pinInputRef}
                  id={pinInputId}
                  name="room_pin"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="one-time-code"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="go"
                  maxLength={6}
                  disabled={joiningPin}
                  value={cleanPin}
                  onChange={handlePinChange}
                  onBlur={handlePinBlur}
                  aria-invalid={hasPinError ? 'true' : undefined}
                  aria-describedby={hasPinError ? `${pinHelpId} ${pinErrorId}` : pinHelpId}
                  placeholder="Digite o PIN"
                  className={cn(
                    'w-full min-h-[48px] rounded-2xl bg-slate-950/90 border px-4 pr-10 text-center font-mono text-lg font-black tracking-[0.22em] text-white placeholder:font-sans placeholder:text-sm placeholder:font-bold placeholder:tracking-normal placeholder:text-slate-400 transition-all focus-visible:outline-2 focus-visible:outline-cyan-400 focus-visible:outline-offset-2 disabled:opacity-50',
                    hasPinError
                      ? 'border-rose-400 shadow-[0_0_0_2px_rgba(251,113,133,0.22)]'
                      : cleanPin.length >= 4
                        ? 'border-cyan-400/70 shadow-[0_0_20px_-8px_rgba(34,211,238,0.6)]'
                        : 'border-white/20 hover:border-white/35'
                  )}
                />

                {cleanPin.length > 0 && !joiningPin && (
                  <button
                    type="button"
                    onClick={() => {
                      setPinInput('')
                      setPinError(null)
                      pinInputRef.current?.focus()
                    }}
                    aria-label="Limpar código PIN"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={joiningPin}
                className="min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-cyan-500 via-indigo-500 to-violet-600 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-12px_rgba(6,182,212,0.75)] cursor-pointer disabled:opacity-55 transition-all shrink-0 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
              >
                {joiningPin ? (
                  <>
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                    <span>Entrando...</span>
                  </>
                ) : (
                  <>
                    <span>Entrar</span>
                    <ArrowRight size={16} aria-hidden="true" />
                  </>
                )}
              </button>
            </div>

            {hasPinError && (
              <p
                id={pinErrorId}
                role="status"
                aria-live="polite"
                className="text-xs font-bold text-rose-300 pl-1"
              >
                {pinError}
              </p>
            )}
          </form>
        </article>
      </section>

      {/* 3. Pillar 3: Salas Ativas (Live Classroom & Arena Monitor) */}
      <section aria-labelledby="active-rooms-heading" className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4 border border-white/14">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/18 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
              <Tv size={18} aria-hidden="true" />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="active-rooms-heading" className="text-base sm:text-lg font-black text-white play-display">
                Salas Ativas
              </h2>
              <span
                className={cn(
                  'px-2.5 py-0.5 rounded-full text-xs font-black tabular-nums border',
                  rooms.length > 0
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                    : 'bg-white/[0.06] border-white/12 text-slate-300'
                )}
              >
                {rooms.length}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rooms.length > 0 && (
              <div
                role="group"
                aria-label="Filtrar salas ativas"
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-white/12"
              >
                <button
                  type="button"
                  aria-pressed={roomFilter === 'all'}
                  onClick={() => {
                    playSfx.click()
                    setRoomFilter('all')
                  }}
                  className={cn(
                    'min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors',
                    roomFilter === 'all'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  )}
                >
                  Todas ({rooms.length})
                </button>
                <button
                  type="button"
                  aria-pressed={roomFilter === 'mine'}
                  onClick={() => {
                    playSfx.click()
                    setRoomFilter('mine')
                  }}
                  className={cn(
                    'min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition-colors',
                    roomFilter === 'mine'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  )}
                >
                  <Crown size={11} aria-hidden="true" />
                  <span>Minhas ({myRoomsCount})</span>
                </button>
                <button
                  type="button"
                  aria-pressed={roomFilter === 'classroom'}
                  onClick={() => {
                    playSfx.click()
                    setRoomFilter('classroom')
                  }}
                  className={cn(
                    'min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors',
                    roomFilter === 'classroom'
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  )}
                >
                  Kahoot ({classroomRoomsCount})
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={refreshingRooms}
              onClick={() => {
                playSfx.click()
                void syncRooms()
              }}
              aria-label="Atualizar salas ativas"
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/12 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-55 transition-colors"
            >
              <RefreshCw size={13} className={cn(refreshingRooms && 'animate-spin')} aria-hidden="true" />
              <span className="hidden sm:inline">Atualizar</span>
            </button>
          </div>
        </div>

        {rooms.length === 0 ? (
          <div className="rounded-2xl play-subcard p-6 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div className="flex flex-col sm:flex-row items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-violet-500/15 border border-violet-400/25 text-violet-200 flex items-center justify-center shrink-0">
                <Tv size={22} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-black text-white">
                  Nenhuma sala ao vivo no momento
                </h3>
                <p className="text-xs text-slate-300 max-w-md leading-relaxed">
                  Quando você ou outro professor iniciar uma Arena Kahoot ou os alunos abrirem salas, elas aparecerão aqui em tempo real.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                playSfx.click()
                setQuickDialogOpen(true)
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/40 text-violet-100 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
            >
              <Zap size={14} className="text-amber-300" aria-hidden="true" />
              <span>Abrir Sala Rápida</span>
            </button>
          </div>
        ) : filteredRooms.length === 0 ? (
          <div className="rounded-2xl play-subcard p-6 text-center space-y-2.5">
            <p className="text-sm font-bold text-slate-200">
              Nenhuma sala encontrada neste filtro.
            </p>
            <button
              type="button"
              onClick={() => setRoomFilter('all')}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/14 border border-white/12 text-xs font-bold text-white cursor-pointer transition-colors"
            >
              Ver todas as salas ({rooms.length})
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
            {filteredRooms.map((room, idx) => (
              <ArenaRoomCard
                key={room.id}
                room={room}
                index={idx}
                currentPlayerId={actor.playerId}
                isStaffViewer
                joiningRoomId={joiningRoomId}
                confirmCancelId={confirmCancelId}
                cancellingId={cancellingId}
                onJoinRoom={handleJoinRoom}
                onRequestCancel={setConfirmCancelId}
                onConfirmCancel={handleCancelRoom}
              />
            ))}
          </div>
        )}
      </section>

      <QuickKahootDialog
        open={quickDialogOpen}
        creating={creatingQuick}
        defaultQuestionCount={defaultQ}
        defaultTimePerQuestion={defaultTime}
        availablePowers={availableClassroomPowers}
        powerCosts={playConfigSummary?.rules?.powerCosts}
        powerEffects={playConfigSummary?.rules?.powerEffects}
        onClose={() => setQuickDialogOpen(false)}
        onSubmit={handleCreateQuickKahoot}
      />
    </div>
  )
}

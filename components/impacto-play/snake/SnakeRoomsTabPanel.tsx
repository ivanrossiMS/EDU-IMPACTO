'use client'

import React, { useEffect, useId, useState } from 'react'
import Link from 'next/link'
import {
  ArrowRight,
  KeyRound,
  Loader2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Tv,
  Users,
  X,
} from 'lucide-react'
import {
  SNAKE_BOT_DIFFICULTIES,
  SNAKE_MODES,
  normalizeSnakeBotDifficulty,
} from '@/lib/impacto-play/snake/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

/**
 * Leaf countdown pill so 1s ticking never re-renders the entire Snake lobby or room list.
 */
export const SnakeRoomRemainingPill: React.FC<{
  endsAtMs: number | null
  serverOffsetMs: number
  fallbackDurationSec?: number | null
}> = ({ endsAtMs, serverOffsetMs, fallbackDurationSec }) => {
  const [remSec, setRemSec] = useState<number | null>(() => {
    if (endsAtMs === null) return null
    return Math.max(0, Math.ceil((endsAtMs - (Date.now() + serverOffsetMs)) / 1000))
  })

  useEffect(() => {
    if (endsAtMs === null) {
      setRemSec(null)
      return
    }
    const update = () => {
      setRemSec(Math.max(0, Math.ceil((endsAtMs - (Date.now() + serverOffsetMs)) / 1000)))
    }
    update()
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      update()
    }, 1000)
    return () => window.clearInterval(timer)
  }, [endsAtMs, serverOffsetMs])

  if (remSec !== null) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2 py-0.5 text-[10px] font-black text-emerald-200 tabular-nums">
        ⏱ {String(Math.floor(remSec / 60)).padStart(2, '0')}:
        {String(remSec % 60).padStart(2, '0')}
      </span>
    )
  }

  if (fallbackDurationSec) {
    return (
      <>
        <span>•</span>
        <span>{Math.round(Number(fallbackDurationSec) / 60)}m</span>
      </>
    )
  }

  return null
}

interface SnakeRoomsTabPanelProps {
  isStaff: boolean
  hasProfile: boolean
  canCreateRoom: boolean
  onQuickPlay: () => void
  onOpenCreateRoom: () => void
  pinInput: string
  onPinChange: (nextPin: string) => void
  pinError: string | null
  onClearPinError: () => void
  onValidatePinBlur: () => void
  onSubmitPin: (e: React.FormEvent) => void
  pinInputRef: React.RefObject<HTMLInputElement | null>
  busyAction: string | null
  visibleRooms: any[]
  serverOffsetMs: number
  refreshingRooms?: boolean
  onRefreshRooms: () => void
  withPlayContext: (href: string) => string
}

export const SnakeRoomsTabPanel: React.FC<SnakeRoomsTabPanelProps> = ({
  isStaff,
  hasProfile,
  canCreateRoom,
  onQuickPlay,
  onOpenCreateRoom,
  pinInput,
  onPinChange,
  pinError,
  onClearPinError,
  onValidatePinBlur,
  onSubmitPin,
  pinInputRef,
  busyAction,
  visibleRooms,
  serverOffsetMs,
  refreshingRooms = false,
  onRefreshRooms,
  withPlayContext,
}) => {
  const [pinOpen, setPinOpen] = useState(false)
  const pinInputId = useId()
  const pinHintId = useId()
  const pinErrorId = useId()

  const cleanPin = pinInput.replace(/\D/g, '').slice(0, 6)
  const invitedDuels = visibleRooms.filter(r => r.isInvitedDuel)

  useEffect(() => {
    if (pinError) setPinOpen(true)
  }, [pinError])

  const handleTogglePin = () => {
    playSfx.click()
    setPinOpen(prev => {
      const next = !prev
      if (next) {
        window.setTimeout(() => {
          pinInputRef.current?.focus()
        }, 40)
      }
      return next
    })
  }

  return (
    <section
      aria-labelledby="snake-open-rooms-title"
      className="play-card rounded-3xl p-4 sm:p-6 border border-white/12 space-y-4"
    >
      {/* Header + discreet icon-only Refresh */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2
            id="snake-open-rooms-title"
            className="text-base sm:text-lg font-black text-white flex items-center gap-2"
          >
            <span className="w-8 h-8 rounded-xl bg-cyan-500/18 border border-cyan-400/35 text-cyan-300 flex items-center justify-center shrink-0">
              <Users size={16} aria-hidden="true" />
            </span>
            <span className="truncate">Salas Ao Vivo Abertas ({visibleRooms.length})</span>
            {visibleRooms.length > 0 && (
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"
              />
            )}
          </h2>
          <p className="text-xs text-slate-400">
            Entre em uma sala aberta ou inicie uma partida agora.
          </p>
        </div>

        <button
          type="button"
          disabled={refreshingRooms}
          onClick={() => {
            playSfx.click()
            onRefreshRooms()
          }}
          title="Atualizar salas"
          aria-label="Atualizar salas abertas"
          className="w-9 h-9 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-slate-400 hover:text-white inline-flex items-center justify-center shrink-0 cursor-pointer transition disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
        >
          <RefreshCw
            size={14}
            className={cn(refreshingRooms && 'animate-spin')}
            aria-hidden="true"
          />
        </button>
      </div>

      {/* Single-row 3-button Command Bar (never wraps onto a second line) */}
      <div
        className={cn(
          'grid gap-1.5 sm:gap-2.5',
          canCreateRoom ? 'grid-cols-3' : 'grid-cols-2'
        )}
      >
        {canCreateRoom && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              playSfx.click()
              onOpenCreateRoom()
            }}
            className="min-h-[42px] min-w-0 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-500 hover:brightness-110 border border-white/20 px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-black text-white shadow-[0_8px_22px_-6px_rgba(217,70,239,0.55)] inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer transition active:scale-[0.98] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-300"
          >
            {isStaff ? (
              <Tv size={13} className="shrink-0" aria-hidden="true" />
            ) : (
              <Plus size={14} strokeWidth={2.75} className="shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">Criar Sala</span>
          </button>
        )}

        <button
          type="button"
          aria-expanded={pinOpen}
          onClick={handleTogglePin}
          className={cn(
            'min-h-[42px] min-w-0 rounded-xl border px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-black inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer transition active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300',
            pinOpen
              ? 'bg-cyan-500/28 border-cyan-300/70 text-white shadow-[0_0_18px_rgba(34,211,238,0.3)]'
              : 'bg-cyan-500/14 hover:bg-cyan-500/24 border-cyan-400/35 text-cyan-100'
          )}
        >
          <KeyRound size={13} className="text-cyan-300 shrink-0" aria-hidden="true" />
          <span className="truncate">Entrar com PIN</span>
        </button>

        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => {
            playSfx.power()
            onQuickPlay()
          }}
          className="min-h-[42px] min-w-0 rounded-xl bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-400 hover:brightness-105 border border-emerald-100/60 px-2 sm:px-3.5 py-2 text-[11px] sm:text-xs font-black text-slate-950 shadow-[0_8px_22px_-6px_rgba(34,211,238,0.45)] inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap cursor-pointer transition active:scale-[0.98] disabled:opacity-55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
        >
          {busyAction === 'play:arena_global' ? (
            <Loader2 size={13} className="animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Play size={12} fill="currentColor" className="shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            {busyAction === 'play:arena_global' ? 'Entrando...' : 'Partida Rápida'}
          </span>
        </button>
      </div>

      {!canCreateRoom && (
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
          <Lock size={12} aria-hidden="true" />
          <span>Criação de salas restrita aos professores</span>
        </div>
      )}

      {/* Expandable Inline PIN Entry inside the same card */}
      {pinOpen && (
        <form
          onSubmit={onSubmitPin}
          noValidate
          className={cn(
            'rounded-2xl bg-slate-950/75 border p-3 space-y-2 transition-colors',
            pinError
              ? 'border-rose-400/65'
              : cleanPin.length === 6
                ? 'border-cyan-400/55'
                : 'border-cyan-400/30'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={pinInputId}
              className="text-xs font-black text-cyan-100 inline-flex items-center gap-1.5"
            >
              <KeyRound size={13} className="text-cyan-300" aria-hidden="true" />
              <span>Código PIN da Sala</span>
            </label>
            <div className="flex items-center gap-2">
              <span
                id={pinHintId}
                className={cn(
                  'text-[10px] font-black tabular-nums',
                  cleanPin.length === 6 ? 'text-emerald-300' : 'text-slate-400'
                )}
              >
                {cleanPin.length === 6 ? '✓ 6 dígitos' : `${cleanPin.length}/6 dígitos`}
              </span>
              <button
                type="button"
                onClick={() => setPinOpen(false)}
                aria-label="Fechar campo de PIN"
                className="w-6 h-6 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer transition"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                ref={pinInputRef}
                id={pinInputId}
                name="snake_room_pin"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                maxLength={6}
                disabled={busyAction !== null && busyAction !== 'pin'}
                value={cleanPin}
                onChange={e => {
                  onPinChange(e.target.value.replace(/\D/g, '').slice(0, 6))
                  if (pinError) onClearPinError()
                }}
                onBlur={onValidatePinBlur}
                aria-invalid={pinError ? 'true' : 'false'}
                aria-describedby={pinError ? `${pinHintId} ${pinErrorId}` : pinHintId}
                placeholder="Ex: 482910"
                className="w-full min-h-[44px] rounded-xl bg-slate-900/90 border border-white/12 focus:border-cyan-400/65 pl-3 pr-9 text-center font-mono text-base font-black tracking-[0.26em] text-white placeholder:font-sans placeholder:text-xs placeholder:font-semibold placeholder:tracking-normal placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
              />
              {cleanPin.length > 0 && busyAction !== 'pin' && (
                <button
                  type="button"
                  onClick={() => {
                    onPinChange('')
                    onClearPinError()
                    pinInputRef.current?.focus()
                  }}
                  aria-label="Limpar código PIN"
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={busyAction !== null}
              className="min-h-[44px] px-4 rounded-xl bg-cyan-500/25 hover:bg-cyan-500/38 border border-cyan-400/50 text-xs font-black text-cyan-100 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition active:scale-[0.98] disabled:opacity-55 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
            >
              {busyAction === 'pin' ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Entrando...</span>
                </>
              ) : (
                <>
                  <span>{!hasProfile && isStaff ? 'Assistir' : 'Entrar'}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </>
              )}
            </button>
          </div>

          {pinError && (
            <p id={pinErrorId} role="status" aria-live="polite" className="text-[11px] font-bold text-rose-300">
              {pinError}
            </p>
          )}
        </form>
      )}

      {invitedDuels.length > 0 && (
        <div className="space-y-2">
          {invitedDuels.map(r => (
            <div
              key={`invite-${r.id}`}
              className="rounded-2xl bg-gradient-to-r from-rose-500/20 via-orange-500/15 to-amber-500/15 border border-rose-400/50 p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-rose-200">
                  ⚔️ Duelo 1×1 Exclusivo para Você!
                </div>
                <div className="text-sm font-black text-white truncate">
                  {r.host_name} desafiou você para um Duelo 1×1 no IMPACTO - Snake
                </div>
                <div className="text-[11px] text-slate-300">
                  {r.title || 'Duelo 1×1'} • PIN <strong className="text-amber-300">{r.code}</strong>
                </div>
              </div>
              <Link
                href={withPlayContext(`/impacto-play/snake/${encodeURIComponent(r.id)}?mode=duelo_1v1`)}
                className="rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 hover:brightness-110 text-white font-black px-4 py-2.5 text-xs shrink-0 shadow"
              >
                Aceitar Duelo 1×1 →
              </Link>
            </div>
          ))}
        </div>
      )}

      {visibleRooms.length === 0 ? (
        <div className="rounded-2xl bg-slate-950/55 border border-white/8 px-5 py-6 text-center space-y-1">
          <div className="text-sm font-black text-slate-100">Nenhuma sala aberta neste instante</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {canCreateRoom
              ? 'Use os botões acima para criar uma sala, entrar com PIN ou jogar Partida Rápida.'
              : 'Use Entrar com PIN ou Partida Rápida acima.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {visibleRooms.map(r => {
            const m = SNAKE_MODES.find(x => x.id === r.mode) || SNAKE_MODES[0]
            const isWaitingLobby = r.status === 'waiting'
            return (
              <div
                key={r.id}
                className={cn(
                  'rounded-2xl bg-slate-950/75 border p-4 flex items-center justify-between gap-3 min-w-0',
                  r.isInvitedDuel ? 'border-rose-400/50' : 'border-white/12'
                )}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base shrink-0">{m.emoji}</span>
                    <span className="text-xs font-black text-white truncate">{r.title || m.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-1.5">
                    <span>{m.name}</span>
                    {r.mode === 'batalha_turmas' && r.turma_nome && (
                      <span className="rounded-full bg-violet-500/20 border border-violet-400/35 px-2 py-0.5 text-[10px] font-bold text-violet-200">
                        {r.turma_nome}
                      </span>
                    )}
                    {r.allow_bots !== false &&
                      (r.room_config?.botCount === undefined || Number(r.room_config.botCount) > 0) && (
                        <span className="rounded-full bg-slate-800/90 border border-white/12 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                          🤖 {SNAKE_BOT_DIFFICULTIES[normalizeSnakeBotDifficulty(r.room_config?.botDifficulty)].label}
                        </span>
                      )}
                    {isWaitingLobby && (
                      <span className="rounded-full bg-amber-500/20 border border-amber-400/35 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        {r.mode === 'equipes' ? 'Lobby • Times' : 'Sala de Lobby'}
                      </span>
                    )}
                    <span>•</span>
                    <span>
                      PIN <strong className="text-amber-300 tabular-nums">{r.code}</strong>
                    </span>
                    {r.mode === 'sobrevivencia' ? (
                      <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        Sem tempo
                      </span>
                    ) : !isWaitingLobby ? (
                      <SnakeRoomRemainingPill
                        endsAtMs={r._endsAtMs ?? null}
                        serverOffsetMs={serverOffsetMs}
                        fallbackDurationSec={r.duration_seconds}
                      />
                    ) : (
                      r.duration_seconds && (
                        <>
                          <span>•</span>
                          <span>{Math.round(Number(r.duration_seconds) / 60)}m</span>
                        </>
                      )
                    )}
                  </div>
                  <div className="text-[10px] text-slate-500 truncate">Host: {r.host_name}</div>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 shrink-0">
                  <Link
                    href={withPlayContext(`/impacto-play/snake/${encodeURIComponent(r.id)}?mode=${encodeURIComponent(r.mode)}`)}
                    className="min-h-[38px] inline-flex items-center justify-center rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 px-3.5 py-2 text-xs font-black text-cyan-100 shrink-0 transition"
                  >
                    {isWaitingLobby ? 'Lobby' : isStaff ? 'Jogar' : 'Entrar'}
                  </Link>
                  {isStaff && (
                    <Link
                      href={withPlayContext(`/impacto-play/snake/${encodeURIComponent(r.id)}?mode=${encodeURIComponent(r.mode)}&spectate=1`)}
                      className="min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/15 px-3 py-2 text-[11px] font-bold text-slate-200 shrink-0 transition"
                    >
                      <Tv size={12} aria-hidden="true" />
                      <span>Assistir</span>
                    </Link>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

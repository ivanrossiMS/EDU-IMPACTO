'use client'

import React, { useMemo, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Eye,
  Footprints,
  MapPin,
  Trophy,
  Video,
} from 'lucide-react'
import type { GeoSpectatorPovFrame } from '@/lib/impacto-play/geoguess/realtime'
import { cn } from '@/lib/utils'

export interface GeoSpectatorHumanOption {
  playerId: string
  playerName: string
  avatarUrl?: string | null
  turma?: string
  team?: string | null
  totalScore: number
  roundsCompleted?: number
  eliminatedRound?: number | null
  hasLeft?: boolean
  raceFinished?: boolean
  hasLockedCurrent?: boolean
  isHost?: boolean
  isOnline?: boolean
}

export interface GeoSpectatorDirectorBarProps {
  humans: GeoSpectatorHumanOption[]
  selectedPlayerId: string | null
  activePov: GeoSpectatorPovFrame | null
  followLocked: boolean
  isGlobalRace?: boolean
  hideScores?: boolean
  postGuessMeta?: {
    lockedCount: number
    totalAlive: number
    remainingSec?: number | null
  } | null
  showReturnToWaiting?: boolean
  spectatorsCount?: number
  onSelectPlayer: (playerId: string) => void
  onToggleFollowLocked: () => void
  onReturnToWaiting?: () => void
}

function getFirstName(name?: string): string {
  const clean = String(name || 'Jogador').trim()
  return clean.split(/\s+/)[0] || 'Jogador'
}

export const GeoSpectatorDirectorBar: React.FC<GeoSpectatorDirectorBarProps> = ({
  humans,
  selectedPlayerId,
  activePov,
  followLocked,
  isGlobalRace = false,
  hideScores = false,
  postGuessMeta = null,
  showReturnToWaiting = false,
  spectatorsCount = 1,
  onSelectPlayer,
  onToggleFollowLocked,
  onReturnToWaiting,
}) => {
  const reduceMotion = useReducedMotion()
  const [minimized, setMinimized] = useState(false)

  const selectedIndex = useMemo(() => {
    if (!selectedPlayerId) return -1
    return humans.findIndex(h => h.playerId === selectedPlayerId)
  }, [humans, selectedPlayerId])

  const selectedHuman = selectedIndex >= 0 ? humans[selectedIndex] : humans[0] || null
  const isFreshLive = Boolean(activePov && Date.now() - activePov.ts < 8000)
  const isLockedGuess = Boolean(activePov?.lockedGuess || selectedHuman?.hasLockedCurrent)

  const stepHuman = (delta: -1 | 1) => {
    if (humans.length <= 1) return
    const base = selectedIndex >= 0 ? selectedIndex : 0
    const nextIdx = (base + delta + humans.length) % humans.length
    const target = humans[nextIdx]
    if (target) onSelectPlayer(target.playerId)
  }

  const statusMeta = useMemo(() => {
    if (!selectedHuman) {
      return {
        label: 'SEM HUMANOS',
        dotClass: 'bg-slate-400',
        pillClass: 'bg-white/[0.06] border-white/15 text-slate-300',
      }
    }
    if (selectedHuman.eliminatedRound !== null && selectedHuman.eliminatedRound !== undefined) {
      return {
        label: 'ELIMINADO',
        dotClass: 'bg-rose-400',
        pillClass: 'bg-rose-500/15 border-rose-400/40 text-rose-200',
      }
    }
    if (selectedHuman.raceFinished) {
      return {
        label: 'FINALIZOU',
        dotClass: 'bg-amber-300',
        pillClass: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
      }
    }
    if (isLockedGuess) {
      return {
        label: 'TRAVOU PALPITE',
        dotClass: 'bg-sky-300',
        pillClass: 'bg-sky-500/18 border-sky-400/45 text-sky-200',
      }
    }
    if (isFreshLive) {
      return {
        label: 'AO VIVO',
        dotClass: 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]',
        pillClass: 'bg-emerald-500/15 border-emerald-400/45 text-emerald-200',
      }
    }
    return {
      label: 'CONECTANDO',
      dotClass: 'bg-amber-300 animate-pulse',
      pillClass: 'bg-amber-500/12 border-amber-400/35 text-amber-200',
    }
  }, [selectedHuman, isLockedGuess, isFreshLive])

  const renderAvatar = (h: GeoSpectatorHumanOption, size: 'xs' | 'sm') => {
    const dim = size === 'xs' ? 'w-5 h-5 text-[9px]' : 'w-6 h-6 text-[10px]'
    if (h.avatarUrl) {
      return (
        <img
          src={h.avatarUrl}
          alt=""
          className={cn(dim, 'rounded-full object-cover ring-1 ring-white/20 shrink-0')}
        />
      )
    }
    return (
      <span
        aria-hidden="true"
        className={cn(
          dim,
          'rounded-full bg-white/[0.1] ring-1 ring-white/20 flex items-center justify-center font-black text-white shrink-0'
        )}
      >
        {getFirstName(h.playerName).charAt(0).toUpperCase()}
      </span>
    )
  }

  return (
    <motion.aside
      aria-label="Painel do espectador ao vivo"
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduceMotion ? 0.14 : 0.28, ease: [0.16, 1, 0.3, 1] }}
      onPointerDown={e => e.stopPropagation()}
      onDoubleClick={e => e.stopPropagation()}
      className={cn(
        'fixed z-[38] left-1/2 -translate-x-1/2 lg:left-4 lg:translate-x-0 bottom-[calc(var(--geo-hud-bottom,14px)+54px)] lg:bottom-4',
        minimized
          ? 'w-auto max-w-[calc(100vw-1.5rem)]'
          : 'w-[calc(100vw-1.5rem)] max-w-[420px] lg:w-auto lg:min-w-[360px] lg:max-w-[min(calc(100vw-340px),560px)]'
      )}
    >
      <div className="relative rounded-2xl bg-[#070b14]/84 backdrop-blur-2xl border border-white/[0.14] shadow-[0_18px_48px_-10px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.14)] overflow-hidden">
        {/* Top specular hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 h-px w-2/3 bg-gradient-to-r from-transparent via-amber-200/50 to-transparent"
        />

        {minimized ? (
          <div className="px-2.5 py-2 flex items-center gap-2">
            <span className={cn('w-2 h-2 rounded-full shrink-0', statusMeta.dotClass)} aria-hidden="true" />
            <Eye size={13} className="text-amber-300 shrink-0" aria-hidden="true" />
            <span className="text-[11px] font-semibold text-white truncate max-w-[150px]">
              {postGuessMeta
                ? `🔒 ${postGuessMeta.lockedCount}/${postGuessMeta.totalAlive} · ${selectedHuman ? getFirstName(selectedHuman.playerName) : 'ao vivo'}`
                : `Assistindo ${selectedHuman ? getFirstName(selectedHuman.playerName) : 'arena'}`}
            </span>
            {humans.length > 1 && (
              <div className="inline-flex items-center gap-0.5 pl-1 border-l border-white/10">
                <button
                  type="button"
                  onClick={() => stepHuman(-1)}
                  aria-label="Participante anterior"
                  className="w-6 h-6 rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => stepHuman(1)}
                  aria-label="Próximo participante"
                  className="w-6 h-6 rounded-lg hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight size={13} />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setMinimized(false)}
              aria-label="Expandir painel do espectador"
              className="w-6 h-6 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <ChevronUp size={13} />
            </button>
          </div>
        ) : (
          <div className="p-2.5 sm:p-3 space-y-2">
            {/* Row 1: Signal Status + Active Human Telemetry + Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span
                  className={cn(
                    'shrink-0 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[9px] font-black uppercase tracking-[0.14em]',
                    statusMeta.pillClass
                  )}
                >
                  <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', statusMeta.dotClass)} aria-hidden="true" />
                  <span>{statusMeta.label}</span>
                </span>

                {postGuessMeta && (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan-500/18 border border-cyan-400/45 text-[9px] font-black uppercase tracking-[0.12em] text-cyan-200 tabular-nums">
                    🔒 Palpite travado · {postGuessMeta.lockedCount}/{postGuessMeta.totalAlive} prontos
                  </span>
                )}

                {selectedHuman && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderAvatar(selectedHuman, 'xs')}
                    <span className="text-xs font-bold text-white truncate max-w-[120px] sm:max-w-[160px]">
                      {getFirstName(selectedHuman.playerName)}
                    </span>
                    {!hideScores && (
                      <span className="text-[10px] font-black text-emerald-300 tabular-nums shrink-0">
                        {Number(selectedHuman.totalScore || 0).toLocaleString('pt-BR')} pts
                      </span>
                    )}
                  </div>
                )}

                {activePov && (
                  <div className="hidden sm:flex items-center gap-1 shrink-0">
                    {isGlobalRace && (
                      <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/30 text-[9.5px] font-bold text-sky-200 tabular-nums">
                        R{activePov.roundIndex + 1}
                      </span>
                    )}
                    {activePov.mapOpen && (
                      <span className="px-1.5 py-0.5 rounded-md bg-white/[0.07] border border-white/15 text-[9.5px] font-semibold text-slate-200 inline-flex items-center gap-1">
                        No mapa
                      </span>
                    )}
                    {activePov.selectedPin && (
                      <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/35 text-[9.5px] font-semibold text-cyan-200 inline-flex items-center gap-0.5">
                        <MapPin size={9} aria-hidden="true" />
                        Pin
                      </span>
                    )}
                    {typeof activePov.distanceWalkedM === 'number' && activePov.distanceWalkedM > 0 && (
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-400/30 text-[9.5px] font-semibold text-emerald-200 inline-flex items-center gap-0.5 tabular-nums">
                        <Footprints size={9} aria-hidden="true" />
                        {activePov.distanceWalkedM >= 1000
                          ? `${(activePov.distanceWalkedM / 1000).toFixed(1)}km`
                          : `${activePov.distanceWalkedM}m`}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={onToggleFollowLocked}
                  title={followLocked ? 'Alternar para câmera livre (F)' : 'Voltar a seguir POV do jogador (F)'}
                  className={cn(
                    'h-7 px-2 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition',
                    followLocked
                      ? 'bg-emerald-500/18 border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/28'
                      : 'bg-white/[0.06] border-white/15 text-slate-200 hover:bg-white/[0.12]'
                  )}
                >
                  {followLocked ? <Video size={11} aria-hidden="true" /> : <Compass size={11} aria-hidden="true" />}
                  <span className="hidden sm:inline">{followLocked ? 'Seguindo POV' : 'Câmera Livre'}</span>
                </button>

                {showReturnToWaiting && onReturnToWaiting && (
                  <button
                    type="button"
                    onClick={onReturnToWaiting}
                    className="h-7 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <Trophy size={11} aria-hidden="true" />
                    <span className="hidden sm:inline">Placar</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMinimized(true)}
                  aria-label="Minimizar painel do espectador"
                  className="w-7 h-7 rounded-lg bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition"
                >
                  <ChevronDown size={13} />
                </button>
              </div>
            </div>

            {/* Row 2: Seamless Human Switcher Strip */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={humans.length <= 1}
                onClick={() => stepHuman(-1)}
                aria-label="Trocar para o humano anterior (Seta Esquerda)"
                title="Anterior (←)"
                className="w-7 h-7 shrink-0 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition"
              >
                <ChevronLeft size={14} />
              </button>

              {humans.length === 0 ? (
                <div className="flex-1 text-center text-[11px] font-medium text-slate-400 py-1">
                  Nenhum humano ativo na partida
                </div>
              ) : (
                <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  {humans.map((h, idx) => {
                    const isSelected = selectedHuman?.playerId === h.playerId
                    const isElim = h.eliminatedRound !== null && h.eliminatedRound !== undefined
                    const dotColor = isElim
                      ? 'bg-rose-400'
                      : h.raceFinished
                        ? 'bg-amber-300'
                        : h.hasLockedCurrent
                          ? 'bg-sky-300'
                          : h.hasLeft
                            ? 'bg-slate-500'
                            : 'bg-emerald-400'

                    return (
                      <button
                        key={h.playerId}
                        type="button"
                        onClick={() => onSelectPlayer(h.playerId)}
                        className={cn(
                          'shrink-0 h-8 pl-1.5 pr-2.5 rounded-xl border inline-flex items-center gap-1.5 cursor-pointer transition text-left',
                          isSelected
                            ? 'bg-emerald-500/18 border-emerald-300/60 text-white shadow-[0_0_16px_rgba(16,185,129,0.18)]'
                            : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-slate-300 hover:text-white'
                        )}
                        title={`Assistir ${h.playerName} (tecla ${idx + 1})`}
                      >
                        <span className="text-[9px] font-mono font-bold text-slate-400 tabular-nums">
                          {idx + 1}
                        </span>
                        {renderAvatar(h, 'xs')}
                        <span className="text-[11px] font-bold truncate max-w-[84px]">
                          {getFirstName(h.playerName)}
                        </span>
                        {h.hasLockedCurrent && !isElim && !h.raceFinished ? (
                          <Check size={10} className="text-sky-300 shrink-0" aria-hidden="true" />
                        ) : (
                          <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', dotColor)} aria-hidden="true" />
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              <button
                type="button"
                disabled={humans.length <= 1}
                onClick={() => stepHuman(1)}
                aria-label="Trocar para o próximo humano (Seta Direita)"
                title="Próximo (→)"
                className="w-7 h-7 shrink-0 rounded-xl bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed transition"
              >
                <ChevronRight size={14} />
              </button>

              {spectatorsCount > 1 && (
                <span
                  title={`${spectatorsCount} espectadores assistindo agora`}
                  className="hidden sm:inline-flex items-center gap-1 px-2 h-7 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[10px] font-bold text-amber-200 shrink-0 tabular-nums"
                >
                  <Eye size={10} aria-hidden="true" />
                  {spectatorsCount}
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </motion.aside>
  )
}

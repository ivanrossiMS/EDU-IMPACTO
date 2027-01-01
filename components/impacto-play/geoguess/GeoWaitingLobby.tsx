'use client'

import React, { useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowLeftRight,
  Clock,
  Compass,
  Crown,
  Eye,
  Flame,
  Footprints,
  Globe,
  GraduationCap,
  GripVertical,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  MapPin,
  Play,
  Plus,
  Shield,
  Shuffle,
  Swords,
  Target,
  Timer,
  Users,
} from 'lucide-react'
import { roomUsesTeams, type GeoDifficulty } from '@/lib/impacto-play/geoguess/types'
import type { GeoPresenceMember } from '@/lib/impacto-play/geoguess/realtime'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'
import { GeoAirportPinCard } from './GeoAirportPinCard'
import { GeoDifficultyBadge } from './GeoDifficultySelector'

type TeamName = 'Equipe Azul' | 'Equipe Âmbar'

interface GeoWaitingLobbyProps {
  room: any
  myPlayerId: string
  onlineMembers: number
  spectators?: GeoPresenceMember[]
  isSpectator: boolean
  starting: boolean
  updatingBots?: boolean
  leaving?: boolean
  movingPlayerId?: string | null
  shufflingTeams?: boolean
  onStart: () => void
  onLeave: () => void
  onCloseRoom?: () => void
  onUpdateBots?: (botCount: number, botDifficulty: GeoDifficulty) => void
  onFillBots?: () => void
  onSelectTeam: (team: TeamName) => void
  onMoveParticipantTeam?: (
    targetPlayerId: string,
    team: TeamName,
    swapWithPlayerId?: string | null
  ) => void
  onShuffleTeams?: () => void
}

const BOT_DIFFICULTY_META: Record<GeoDifficulty, { label: string; short: string; emoji: string }> = {
  easy: { label: 'Bot Iniciante', short: 'Iniciante', emoji: '🌱' },
  medium: { label: 'Bot Explorador', short: 'Explorador', emoji: '🧭' },
  hard: { label: 'Bot Mestre', short: 'Mestre', emoji: '👑' },
}

const TEAM_CONFIG: Record<
  TeamName,
  {
    name: TeamName
    shortLabel: string
    opposite: TeamName
    oppositeShort: string
    panelClass: string
    dropActiveClass: string
    headerTextClass: string
    countPillClass: string
    barClass: string
    ringClass: string
    moveBtnClass: string
    shieldBgClass: string
  }
> = {
  'Equipe Azul': {
    name: 'Equipe Azul',
    shortLabel: 'Azul',
    opposite: 'Equipe Âmbar',
    oppositeShort: 'Âmbar',
    panelClass:
      'bg-gradient-to-b from-sky-950/60 via-slate-950/88 to-slate-950/92 border-sky-400/40 shadow-[0_14px_38px_rgba(14,165,233,0.12)]',
    dropActiveClass: 'ring-2 ring-sky-300 border-sky-300 bg-sky-900/40',
    headerTextClass: 'text-sky-200',
    countPillClass: 'bg-sky-500/20 border-sky-400/40 text-sky-100',
    barClass: 'from-sky-400 to-cyan-300',
    ringClass: 'ring-sky-400/55 bg-sky-500/18',
    moveBtnClass:
      'bg-amber-500/15 hover:bg-amber-500/28 border-amber-400/40 text-amber-100 focus-visible:outline-amber-300',
    shieldBgClass: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
  },
  'Equipe Âmbar': {
    name: 'Equipe Âmbar',
    shortLabel: 'Âmbar',
    opposite: 'Equipe Azul',
    oppositeShort: 'Azul',
    panelClass:
      'bg-gradient-to-b from-amber-950/55 via-slate-950/88 to-slate-950/92 border-amber-400/40 shadow-[0_14px_38px_rgba(245,158,11,0.11)]',
    dropActiveClass: 'ring-2 ring-amber-300 border-amber-300 bg-amber-900/35',
    headerTextClass: 'text-amber-200',
    countPillClass: 'bg-amber-500/20 border-amber-400/40 text-amber-100',
    barClass: 'from-amber-400 to-orange-300',
    ringClass: 'ring-amber-400/55 bg-amber-500/18',
    moveBtnClass:
      'bg-sky-500/15 hover:bg-sky-500/28 border-sky-400/40 text-sky-100 focus-visible:outline-sky-300',
    shieldBgClass: 'bg-amber-500/20 border-amber-400/45 text-amber-200',
  },
}

function formatTotalMinutes(sec?: number | null): string {
  const s = Math.max(60, Math.round(Number(sec || 180)))
  const m = Math.floor(s / 60)
  const r = s % 60
  return r > 0 ? `${m}m ${String(r).padStart(2, '0')}s` : `${m} min`
}

const LobbyAvatar: React.FC<{
  participant: any
  ringClass?: string
  size?: 'sm' | 'md' | 'lg'
}> = ({ participant, ringClass = 'ring-white/20 bg-white/[0.06]', size = 'md' }) => {
  const [imgFailed, setImgFailed] = useState(false)
  const sizeClass =
    size === 'lg' ? 'w-14 h-14 text-2xl' : size === 'sm' ? 'w-9 h-9 text-base' : 'w-10 h-10 text-lg'
  const avatarUrl = typeof participant?.avatarUrl === 'string' ? participant.avatarUrl.trim() : ''
  useEffect(() => {
    setImgFailed(false)
  }, [avatarUrl])
  const showImage = Boolean(avatarUrl && !imgFailed && !participant?.isBot)

  return (
    <div
      className={cn(
        'relative rounded-full ring-2 flex items-center justify-center shrink-0 overflow-hidden select-none',
        sizeClass,
        ringClass
      )}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt=""
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span aria-hidden="true">
          {participant?.isBot ? '🤖' : participant?.isHost ? '👑' : '🧭'}
        </span>
      )}
    </div>
  )
}

export const GeoWaitingLobby: React.FC<GeoWaitingLobbyProps> = ({
  room,
  myPlayerId,
  onlineMembers,
  spectators = [],
  isSpectator,
  starting,
  leaving = false,
  movingPlayerId = null,
  shufflingTeams = false,
  onStart,
  onLeave,
  onCloseRoom,
  onSelectTeam,
  onMoveParticipantTeam,
  onShuffleTeams,
}) => {
  const prefersReducedMotion = Boolean(useReducedMotion())
  const [draggedInfo, setDraggedInfo] = useState<{ playerId: string; fromTeam: TeamName } | null>(null)
  const [hoveredTeam, setHoveredTeam] = useState<TeamName | null>(null)
  const [hoveredPlayerId, setHoveredPlayerId] = useState<string | null>(null)

  const canManage = isSpectator || room.hostPlayerId === myPlayerId
  const allParticipants: any[] = room.participants || []
  const activeParticipants = allParticipants.filter(p => !p.hasLeft)
  const humans = activeParticipants.filter(p => !p.isBot)
  const bots = activeParticipants.filter(p => p.isBot)

  const mode = room.mode
  const isDuel = mode === 'duelo_geografico'
  const isSurvival = mode === 'sobrevivencia'
  const isGlobalRace = mode === 'corrida_global'
  const isTeamXX = Boolean(
    room.teamSize && room.teamFormat && room.teamFormat !== 'ffa' && room.teamFormat !== '1v1'
  )
  const hasTeams = roomUsesTeams(mode, room.teamFormat)
  const openHumans = Boolean(room.openHumanCapacity)
  const otherHumansCount = humans.filter(p => p.playerId !== myPlayerId).length

  const blueTeam = activeParticipants.filter(p => p.team === 'Equipe Azul')
  const amberTeam = activeParticipants.filter(p => p.team === 'Equipe Âmbar')
  const blueHumans = blueTeam.filter(p => !p.isBot)
  const amberHumans = amberTeam.filter(p => !p.isBot)
  const needsOpponent =
    humans.length < 2 ||
    (mode === 'world_battle' && hasTeams && (blueHumans.length < 1 || amberHumans.length < 1))
  const myTeam: TeamName | null =
    room.myTeam === 'Equipe Âmbar'
      ? 'Equipe Âmbar'
      : room.myTeam === 'Equipe Azul'
        ? 'Equipe Azul'
        : null
  const botDifficulty: GeoDifficulty =
    room.botDifficulty === 'easy' || room.botDifficulty === 'hard' ? room.botDifficulty : 'medium'
  const botDiffShort = BOT_DIFFICULTY_META[botDifficulty].short

  const clearDragState = () => {
    setDraggedInfo(null)
    setHoveredTeam(null)
    setHoveredPlayerId(null)
  }

  const handleTeamDrop = (targetTeam: TeamName, swapWithPlayerId?: string | null) => {
    const dragged = draggedInfo
    clearDragState()
    if (!dragged || !canManage || !onMoveParticipantTeam || movingPlayerId) return
    if (dragged.fromTeam === targetTeam) return
    playSfx.click()
    onMoveParticipantTeam(dragged.playerId, targetTeam, swapWithPlayerId || null)
  }

  const motionSpring = prefersReducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 32, mass: 0.85 }

  const headerSpecs: Array<{
    key: string
    icon: React.ReactNode
    label: string
    tabular?: boolean
    accentClass?: string
  }> = []

  if (room.scopeLabel) {
    headerSpecs.push({
      key: 'scope',
      icon: <MapPin size={13} strokeWidth={1.75} />,
      label: room.scopeLabel,
    })
  }

  if (!room.noRoundTimer) {
    headerSpecs.push({
      key: 'round-timer',
      icon: <Timer size={13} strokeWidth={1.75} />,
      label: `${room.roundDurationSec}s / palpite`,
      tabular: true,
    })
  } else {
    headerSpecs.push({
      key: 'total-timer',
      icon: <Clock size={13} strokeWidth={1.75} />,
      label: `${formatTotalMinutes(room.totalTimeSec)} · Sem timer / rodada`,
      tabular: true,
    })
  }

  if (isTeamXX && room.teamFormat) {
    headerSpecs.push({
      key: 'team-format',
      icon: <Swords size={13} strokeWidth={1.75} />,
      label: `Formato ${room.teamFormat.replace('v', '×')}`,
    })
  }

  if (room.unlimitedRounds) {
    headerSpecs.push({
      key: 'unlimited-rounds',
      icon: <InfinityIcon size={13} strokeWidth={1.75} />,
      label: 'Rodadas ilimitadas',
    })
  }

  if (openHumans) {
    headerSpecs.push({
      key: 'open-humans',
      icon: <Users size={13} strokeWidth={1.75} />,
      label: 'Humanos abertos',
    })
  }

  if (room.useInfiniteEngine) {
    headerSpecs.push({
      key: 'street-view',
      icon: <Compass size={13} strokeWidth={1.75} />,
      label: 'Street View 360°',
    })
    headerSpecs.push({
      key: 'street-walk',
      icon:
        room.allowStreetWalk !== false ? (
          <Footprints size={13} strokeWidth={1.75} />
        ) : (
          <Lock size={13} strokeWidth={1.75} />
        ),
      label: room.allowStreetWalk !== false ? 'Caminhada livre' : 'Fixo (No Move)',
      accentClass: room.allowStreetWalk !== false ? undefined : 'text-amber-200/90',
    })
  }

  return (
    <div
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top, 0px))',
        paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom, 0px))',
      }}
      className={cn(
        'min-h-[100dvh] flex items-center justify-center px-3 sm:px-5',
        hasTeams
          ? 'bg-[radial-gradient(circle_at_18%_18%,rgba(14,165,233,0.18),transparent_42%),radial-gradient(circle_at_82%_16%,rgba(245,158,11,0.15),transparent_40%),radial-gradient(circle_at_50%_95%,rgba(139,92,246,0.14),rgba(2,6,23,0.98)_60%)] bg-[#020617]'
          : 'bg-[radial-gradient(circle_at_50%_8%,rgba(6,182,212,0.2),rgba(2,6,23,0.98)_56%)] bg-[#020617]'
      )}
    >
      <motion.div
        initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={motionSpring}
        className="relative max-w-4xl w-full rounded-[2rem] bg-[#060d1e]/95 border border-white/12 shadow-[0_32px_90px_rgba(2,6,23,0.92),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden"
      >
        {/* Top Accent Hairline */}
        <div
          aria-hidden="true"
          className={cn(
            'h-px w-full bg-gradient-to-r from-transparent to-transparent',
            hasTeams ? 'via-amber-200/35' : 'via-white/25'
          )}
        />
        {/* Ambient Grid & Glows */}
        <div
          aria-hidden="true"
          className="pointer-events-none play-arena-grid-bg absolute inset-0 opacity-[0.06]"
        />
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full blur-3xl',
            hasTeams ? 'bg-sky-500/[0.09]' : 'bg-cyan-500/[0.09]'
          )}
        />
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full blur-3xl',
            hasTeams ? 'bg-amber-500/[0.08]' : 'bg-violet-500/[0.08]'
          )}
        />

        <div className="relative z-10 p-4 sm:p-7 space-y-5">
          {/* Hero Header — Quiet Luxury 3-Tier Layout */}
          <header className="text-center space-y-4 pt-1">
            {/* Tier 1: Eyebrow Status Bar */}
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] font-medium tracking-wide text-slate-400">
              <span className="inline-flex items-center gap-2 text-slate-300">
                <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                  <span className="geo-solo-beacon-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                </span>
                <span className="tabular-nums">Ao vivo · {onlineMembers} online</span>
              </span>

              {spectators.length > 0 && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline-block h-3 w-px bg-white/12" />
                  <span className="inline-flex items-center gap-1.5 text-amber-200/90 tabular-nums">
                    <Eye size={12} strokeWidth={1.75} className="text-amber-300/90 shrink-0" aria-hidden="true" />
                    <span>
                      {spectators.length} {spectators.length === 1 ? 'espectador' : 'espectadores'}
                    </span>
                  </span>
                </>
              )}

              <span aria-hidden="true" className="hidden sm:inline-block h-3 w-px bg-white/12" />

              <span className="px-2.5 py-0.5 rounded-full bg-white/[0.04] border border-white/12 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-100 inline-flex items-center gap-1.5">
                {isSurvival ? (
                  <Flame size={11} strokeWidth={1.75} className="text-amber-300/85" aria-hidden="true" />
                ) : isDuel || hasTeams ? (
                  <Swords size={11} strokeWidth={1.75} className="text-slate-300" aria-hidden="true" />
                ) : (
                  <Compass size={11} strokeWidth={1.75} className="text-slate-300" aria-hidden="true" />
                )}
                <span>{room.modeDef?.name}</span>
              </span>

              <GeoDifficultyBadge difficulty={room.difficulty} compact />

              <span aria-hidden="true" className="hidden sm:inline-block h-3 w-px bg-white/12" />

              <span
                className={cn(
                  'inline-flex items-center gap-1.5',
                  room.isPrivate ? 'text-amber-200/90' : 'text-slate-300'
                )}
              >
                {room.isPrivate ? (
                  <Lock size={11} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Globe size={11} strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{room.isPrivate ? 'Privada (PIN)' : 'Pública'}</span>
              </span>
            </div>

            {/* Tier 2: Room Title & Host Byline */}
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-[2rem] leading-tight font-bold tracking-tight play-display [text-wrap:balance] text-white">
                <span className="bg-gradient-to-b from-white via-slate-50 to-slate-300 bg-clip-text text-transparent">
                  {room.title}
                </span>
              </h1>

              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Crown size={12} strokeWidth={1.75} className="text-amber-300/80 shrink-0" aria-hidden="true" />
                  <span>Host</span>
                  <span className="text-slate-200 font-medium">{room.hostName}</span>
                </span>

                {room.isRematch && (
                  <>
                    <span aria-hidden="true" className="text-white/20">·</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-bold text-emerald-200">
                      <span aria-hidden="true">🔁</span>
                      <span>
                        {Number(room.rematchCount || 0) > 1
                          ? `Revanche #${room.rematchCount}`
                          : 'Revanche'}
                      </span>
                    </span>
                  </>
                )}

                {room.teacherThemeLabel && (
                  <>
                    <span aria-hidden="true" className="text-white/20">·</span>
                    <span className="inline-flex items-center gap-1.5 text-amber-200/90">
                      <GraduationCap size={13} strokeWidth={1.75} className="text-amber-300/80 shrink-0" aria-hidden="true" />
                      <span>{room.teacherThemeLabel}</span>
                    </span>
                  </>
                )}

                {room.invitedPlayerName && (
                  <>
                    <span aria-hidden="true" className="text-white/20">·</span>
                    <span className="inline-flex items-center gap-1.5 text-rose-200/90">
                      <Target size={12} strokeWidth={1.75} className="text-rose-300/80 shrink-0" aria-hidden="true" />
                      <span>Desafio para {room.invitedPlayerName}</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Tier 3: Unified Specification Strip */}
            {headerSpecs.length > 0 && (
              <ul
                aria-label="Configurações da sala"
                className="mx-auto max-w-2xl rounded-2xl bg-white/[0.025] border border-white/[0.08] px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] sm:text-xs font-medium text-slate-200"
              >
                {headerSpecs.map(spec => (
                  <li
                    key={spec.key}
                    className={cn(
                      'inline-flex items-center gap-1.5',
                      spec.tabular && 'tabular-nums',
                      spec.accentClass
                    )}
                  >
                    <span className={cn('shrink-0', spec.accentClass || 'text-slate-400')} aria-hidden="true">
                      {spec.icon}
                    </span>
                    <span>{spec.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </header>

          {/* Interactive Airport Split-Flap PIN Board */}
          <GeoAirportPinCard
            code={String(room.code || '')}
            isPrivate={Boolean(room.isPrivate)}
            humansCount={humans.length}
            needsOpponent={needsOpponent}
            prefersReducedMotion={prefersReducedMotion}
          />

          {/* PLAYERS ARENA: 1v1 VS | TEAM VERSUS ARENA | OPEN GRID */}
          {isDuel ? (
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 sm:gap-4 items-center py-2">
              {[0, 1].map(slotIdx => {
                const p = activeParticipants[slotIdx]
                const accentRing =
                  slotIdx === 0
                    ? 'ring-sky-400/60 bg-sky-500/18'
                    : 'ring-amber-400/60 bg-amber-500/18'
                const card = (
                  <div
                    className={cn(
                      'rounded-3xl p-5 border text-center flex flex-col items-center gap-2.5 transition-all',
                      p
                        ? slotIdx === 0
                          ? 'bg-gradient-to-b from-sky-950/50 to-slate-950/90 border-sky-400/45 shadow-lg'
                          : 'bg-gradient-to-b from-amber-950/45 to-slate-950/90 border-amber-400/45 shadow-lg'
                        : 'bg-slate-950/60 border-dashed border-white/20'
                    )}
                  >
                    {p ? (
                      <LobbyAvatar participant={p} ringClass={accentRing} size="lg" />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-white/[0.04] border border-dashed border-white/20 flex items-center justify-center text-2xl">
                        ⌛
                      </div>
                    )}
                    <div className="space-y-0.5 min-w-0 w-full">
                      <div className="text-sm sm:text-base font-black text-white truncate">
                        {p ? p.playerName : 'Aguardando desafiante...'}
                      </div>
                      <div className="text-[11px] font-bold text-slate-400 flex items-center justify-center gap-1.5 flex-wrap">
                        {p ? (
                          <>
                            <span>
                              {p.isHost
                                ? '👑 Host'
                                : p.isBot
                                  ? `🤖 Bot ${botDiffShort}`
                                  : p.turma || 'Explorador'}
                            </span>
                            {p.playerId === myPlayerId && (
                              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 font-black">
                                Você
                              </span>
                            )}
                          </>
                        ) : (
                          'Convide usando o PIN acima'
                        )}
                      </div>
                    </div>
                  </div>
                )
                if (slotIdx === 0) {
                  return (
                    <React.Fragment key="duel-grid">
                      {card}
                      <div className="flex items-center justify-center">
                        <div className="geo-versus-spark w-14 h-14 rounded-full bg-gradient-to-br from-sky-400 via-rose-500 to-amber-400 text-slate-950 font-black text-lg flex items-center justify-center shadow-[0_0_32px_rgba(244,63,94,0.5)] border-2 border-white/70">
                          <Swords size={22} aria-hidden="true" />
                        </div>
                      </div>
                    </React.Fragment>
                  )
                }
                return <React.Fragment key="duel-p2">{card}</React.Fragment>
              })}
            </div>
          ) : hasTeams ? (
            <div className="space-y-3">
              {/* Host Command Bar */}
              {canManage && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="text-[11px] font-bold text-slate-300 flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-200 shrink-0">
                      <ArrowLeftRight size={12} aria-hidden="true" />
                    </span>
                    <span className="leading-snug">
                      Arraste jogadores entre equipes ou toque em <strong className="text-white">⇄</strong> para mover/trocar.
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                    {onShuffleTeams && (
                      <button
                        type="button"
                        disabled={shufflingTeams || activeParticipants.length < 2 || Boolean(movingPlayerId)}
                        onClick={() => {
                          playSfx.click()
                          onShuffleTeams()
                        }}
                        className="flex-1 sm:flex-initial min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/30 border border-cyan-400/45 text-cyan-100 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-[0.97] disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-cyan-300"
                      >
                        {shufflingTeams ? (
                          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <Shuffle size={13} aria-hidden="true" />
                        )}
                        <span>Embaralhar</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Split VS Grid */}
              <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 sm:gap-4 items-stretch">
                {(['Equipe Azul', 'Equipe Âmbar'] as TeamName[]).map((teamName, teamIdx) => {
                  const cfg = TEAM_CONFIG[teamName]
                  const members = teamName === 'Equipe Azul' ? blueTeam : amberTeam
                  const slots = room.teamSize ? Number(room.teamSize) : null
                  const capacityPct = slots ? Math.min(100, (members.length / Math.max(1, slots)) * 100) : 100
                  const isMine = myTeam === teamName
                  const isDropTarget =
                    Boolean(draggedInfo) &&
                    draggedInfo!.fromTeam !== teamName &&
                    hoveredTeam === teamName &&
                    !hoveredPlayerId

                  const panel = (
                    <div
                      onDragOver={e => {
                        if (!canManage || !draggedInfo || draggedInfo.fromTeam === teamName) return
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        if (hoveredTeam !== teamName) setHoveredTeam(teamName)
                      }}
                      onDragLeave={e => {
                        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                        if (hoveredTeam === teamName) setHoveredTeam(null)
                      }}
                      onDrop={e => {
                        e.preventDefault()
                        handleTeamDrop(teamName, null)
                      }}
                      className={cn(
                        'rounded-3xl p-4 border flex flex-col gap-3 transition-all duration-150',
                        cfg.panelClass,
                        isDropTarget && cfg.dropActiveClass
                      )}
                    >
                      {/* Team Header */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className={cn(
                                'w-7 h-7 rounded-xl border flex items-center justify-center shrink-0',
                                cfg.shieldBgClass
                              )}
                            >
                              <Shield size={14} />
                            </span>
                            <span
                              className={cn(
                                'text-xs sm:text-[13px] font-black uppercase tracking-wider truncate',
                                cfg.headerTextClass
                              )}
                            >
                              {teamName}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full border text-[10px] font-black tabular-nums',
                                cfg.countPillClass
                              )}
                            >
                              {slots
                                ? `${members.length}/${slots}`
                                : `${members.length} ${members.length === 1 ? 'jog.' : 'jogs.'}`}
                            </span>

                            {!canManage && !isSpectator && !isMine && (
                              <button
                                type="button"
                                onClick={() => {
                                  playSfx.click()
                                  onSelectTeam(teamName)
                                }}
                                className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-[10px] font-black text-white cursor-pointer transition"
                              >
                                Entrar aqui
                              </button>
                            )}
                          </div>
                        </div>

                        {slots && (
                          <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                            <div
                              className={cn(
                                'h-full rounded-full bg-gradient-to-r transition-[width] duration-300',
                                cfg.barClass
                              )}
                              style={{ width: `${capacityPct}%` }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Player Roster Cards */}
                      <div className="space-y-2 flex-1">
                        {members.map(p => {
                          const isMovingThis = movingPlayerId === p.playerId
                          const canDragThis = Boolean(
                            canManage && onMoveParticipantTeam && !movingPlayerId
                          )
                          const isBeingDragged = draggedInfo?.playerId === p.playerId
                          const isSwapTarget =
                            Boolean(draggedInfo) &&
                            draggedInfo!.fromTeam !== teamName &&
                            hoveredPlayerId === p.playerId

                          return (
                            <motion.div
                              key={p.playerId}
                              layout={!prefersReducedMotion}
                              transition={motionSpring}
                            >
                              <div
                                draggable={canDragThis}
                                onDragStart={e => {
                                  if (!canDragThis) return
                                  e.dataTransfer.effectAllowed = 'move'
                                  e.dataTransfer.setData('text/plain', p.playerId)
                                  setDraggedInfo({ playerId: p.playerId, fromTeam: teamName })
                                }}
                                onDragEnd={clearDragState}
                                onDragOver={e => {
                                  if (!canManage || !draggedInfo || draggedInfo.fromTeam === teamName) {
                                    return
                                  }
                                  e.preventDefault()
                                  e.stopPropagation()
                                  e.dataTransfer.dropEffect = 'move'
                                  if (hoveredTeam !== teamName) setHoveredTeam(teamName)
                                  if (hoveredPlayerId !== p.playerId) setHoveredPlayerId(p.playerId)
                                }}
                                onDragLeave={e => {
                                  if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                                  if (hoveredPlayerId === p.playerId) setHoveredPlayerId(null)
                                }}
                                onDrop={e => {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  handleTeamDrop(teamName, p.playerId)
                                }}
                                className={cn(
                                  'group rounded-2xl px-2.5 py-2.5 bg-slate-950/82 border border-white/12 flex items-center justify-between gap-2 transition-all',
                                  canDragThis && 'cursor-grab active:cursor-grabbing hover:border-white/25',
                                  isBeingDragged && 'opacity-45 scale-[0.98]',
                                  isSwapTarget &&
                                    'ring-2 ring-emerald-300 border-emerald-300 bg-emerald-500/15 shadow-[0_0_20px_rgba(52,211,153,0.22)]'
                                )}
                              >
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  {canManage && onMoveParticipantTeam && (
                                    <GripVertical
                                      size={14}
                                      aria-hidden="true"
                                      className="text-slate-500 group-hover:text-slate-300 shrink-0 hidden sm:block"
                                    />
                                  )}
                                  <LobbyAvatar participant={p} ringClass={cfg.ringClass} size="sm" />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-xs sm:text-[13px] font-black text-white truncate">
                                        {p.playerName}
                                      </span>
                                      {p.playerId === myPlayerId && (
                                        <span className="shrink-0 text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/22 border border-emerald-400/40 text-emerald-200 font-black leading-none">
                                          Você
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] font-bold text-slate-400 truncate mt-0.5">
                                      {p.isHost
                                        ? '👑 Host'
                                        : p.isBot
                                          ? `🤖 Bot ${botDiffShort}`
                                          : p.turma || 'Explorador'}
                                      {mode === 'interclasses' && !p.isBot && p.turma && (
                                        <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-500/18 border border-amber-400/35 text-[9px] font-black text-amber-200">
                                          {p.turma}
                                        </span>
                                      )}
                                      {isSwapTarget && (
                                        <span className="ml-1.5 text-emerald-300 font-black">
                                          • Trocar lugar
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                {canManage && onMoveParticipantTeam && (
                                  <button
                                    type="button"
                                    disabled={Boolean(movingPlayerId)}
                                    aria-label={`Mover ${p.playerName} para ${cfg.opposite}`}
                                    title={`Mover para ${cfg.opposite}`}
                                    onClick={e => {
                                      e.stopPropagation()
                                      playSfx.click()
                                      onMoveParticipantTeam(p.playerId, cfg.opposite, null)
                                    }}
                                    className={cn(
                                      'shrink-0 min-h-[38px] px-2.5 rounded-xl border text-[10px] font-black inline-flex items-center gap-1 cursor-pointer transition active:scale-[0.95] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2',
                                      cfg.moveBtnClass
                                    )}
                                  >
                                    {isMovingThis ? (
                                      <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                                    ) : (
                                      <ArrowLeftRight size={11} aria-hidden="true" />
                                    )}
                                    <span>{cfg.oppositeShort}</span>
                                  </button>
                                )}
                              </div>
                            </motion.div>
                          )
                        })}

                        {/* Open Slots */}
                        {slots &&
                          Array.from({ length: Math.max(0, slots - members.length) }, (_, idx) => {
                            const slotNum = members.length + idx + 1
                            const canJoinSlot = !canManage && !isSpectator && !isMine
                            if (canJoinSlot) {
                              return (
                                <button
                                  key={`${teamName}-slot-${slotNum}`}
                                  type="button"
                                  onClick={() => {
                                    playSfx.click()
                                    onSelectTeam(teamName)
                                  }}
                                  className="w-full min-h-[54px] rounded-2xl px-3 py-2.5 bg-black/20 hover:bg-white/[0.06] border border-dashed border-white/18 hover:border-white/35 text-[11px] font-bold text-slate-400 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer transition"
                                >
                                  <Plus size={13} aria-hidden="true" />
                                  <span>Entrar na vaga #{slotNum}</span>
                                </button>
                              )
                            }
                            return (
                              <div
                                key={`${teamName}-slot-${slotNum}`}
                                className="min-h-[54px] rounded-2xl px-3 py-2.5 bg-black/20 border border-dashed border-white/15 text-[11px] font-bold text-slate-500 flex items-center justify-between gap-2"
                              >
                                <span>Vaga #{slotNum} livre</span>
                                <span className="text-[10px] opacity-80">Aguardando explorador</span>
                              </div>
                            )
                          })}

                        {!slots && members.length === 0 && (
                          <div className="min-h-[60px] rounded-2xl px-3 py-4 bg-black/20 border border-dashed border-white/15 text-[11px] font-bold text-slate-500 text-center">
                            Nenhum jogador nesta equipe ainda
                          </div>
                        )}
                      </div>
                    </div>
                  )

                  if (teamIdx === 0) {
                    return (
                      <React.Fragment key="team-vs-grid">
                        {panel}
                        <div className="flex items-center justify-center py-0.5 md:py-0">
                          <div
                            aria-hidden="true"
                            className="w-12 h-12 rounded-full bg-gradient-to-br from-sky-400 via-violet-500 to-amber-400 text-slate-950 font-black text-sm tracking-tight flex items-center justify-center shadow-[0_0_28px_rgba(139,92,246,0.45)] border-2 border-white/70 select-none"
                          >
                            VS
                          </div>
                        </div>
                      </React.Fragment>
                    )
                  }
                  return <React.Fragment key="team-amber">{panel}</React.Fragment>
                })}
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-slate-950/75 border border-white/12 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-slate-200">
                <span>
                  {isSurvival
                    ? '🔥 Sobreviventes na Arena'
                    : isGlobalRace
                      ? '⏱️ Pilotos na Largada'
                      : '👥 Exploradores na Sala'}{' '}
                  ({activeParticipants.length})
                </span>
                {openHumans && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] text-emerald-200">
                    ♾️ Entrada aberta
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-56 overflow-y-auto geo-create-scroll pr-0.5">
                {activeParticipants.map(p => (
                  <div
                    key={p.playerId}
                    className={cn(
                      'rounded-2xl p-2.5 border flex items-center gap-2.5 min-w-0',
                      p.isBot
                        ? 'bg-violet-500/12 border-violet-400/35'
                        : p.playerId === myPlayerId
                          ? 'bg-cyan-500/18 border-cyan-300/55 shadow-[0_0_18px_rgba(34,211,238,0.12)]'
                          : 'bg-white/[0.05] border-white/12'
                    )}
                  >
                    <LobbyAvatar
                      participant={p}
                      ringClass={
                        p.isBot
                          ? 'ring-violet-400/50 bg-violet-500/18'
                          : p.playerId === myPlayerId
                            ? 'ring-cyan-300/65 bg-cyan-500/18'
                            : 'ring-white/20 bg-white/[0.06]'
                      }
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-black text-white truncate">{p.playerName}</span>
                        {p.playerId === myPlayerId && (
                          <span className="shrink-0 text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/22 text-emerald-200 font-black leading-none">
                            Você
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-bold text-slate-400 truncate mt-0.5">
                        {p.isHost ? '👑 Host' : p.isBot ? `🤖 Bot ${botDiffShort}` : p.turma || 'Explorador'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Live Spectators Strip */}
          {spectators.length > 0 && (
            <div className="rounded-2xl bg-[#070d1d]/85 border border-amber-400/25 px-4 py-3 space-y-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-100">
                  <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                    <span className="geo-solo-beacon-ping absolute inline-flex h-full w-full rounded-full bg-amber-300 opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-amber-400" />
                  </span>
                  <Eye size={13} strokeWidth={1.85} className="text-amber-300" aria-hidden="true" />
                  <span className="tabular-nums">Espectadores ao vivo ({spectators.length})</span>
                </div>
                <span className="text-[10.5px] font-medium text-slate-400">
                  Acompanharão os participantes em tempo real
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {spectators.map(s => {
                  const isMeSpec = s.playerId === myPlayerId
                  return (
                    <div
                      key={s.playerId}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 border bg-slate-950/80 min-w-0 max-w-full',
                        isMeSpec
                          ? 'border-amber-300/50 shadow-[0_0_14px_rgba(251,191,36,0.12)]'
                          : 'border-white/10'
                      )}
                    >
                      <div className="w-7 h-7 rounded-full ring-1 ring-amber-300/40 bg-amber-500/15 flex items-center justify-center overflow-hidden shrink-0">
                        {s.avatarUrl ? (
                          <img src={s.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : s.isStaff ? (
                          <GraduationCap size={13} className="text-amber-200" aria-hidden="true" />
                        ) : (
                          <Eye size={13} className="text-amber-200" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0 leading-tight">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[11px] font-bold text-white truncate max-w-[160px]">
                            {s.playerName}
                          </span>
                          {isMeSpec && (
                            <span className="shrink-0 text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/40 text-amber-200 font-black leading-none">
                              Você
                            </span>
                          )}
                        </div>
                        <span className="text-[9.5px] font-semibold text-amber-200/80">
                          {s.isStaff ? 'Staff · Espectador' : 'Espectador'}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 pt-1 border-t border-white/[0.08]">
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto pt-2 sm:pt-0">
              <button
                type="button"
                disabled={leaving}
                onClick={onLeave}
                className="w-full sm:w-auto min-h-[48px] sm:min-h-[42px] px-5 py-2.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-black text-slate-200 cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition"
              >
                {leaving && <Loader2 size={13} className="animate-spin" aria-hidden="true" />}
                {canManage && otherHumansCount === 0 ? '← Sair e Encerrar Sala' : '← Sair do Lobby'}
              </button>
              {canManage && otherHumansCount > 0 && onCloseRoom && (
                <button
                  type="button"
                  disabled={leaving}
                  onClick={onCloseRoom}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-[42px] px-4 py-2.5 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-xs font-black text-rose-200 cursor-pointer disabled:opacity-50 inline-flex items-center justify-center transition"
                >
                  Encerrar Sala
                </button>
              )}
            </div>

            {canManage ? (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
                {needsOpponent && (
                  <span className="text-[11px] font-bold text-amber-300 inline-flex items-center justify-center gap-1">
                    <Flame size={12} aria-hidden="true" />
                    {mode === 'world_battle' && hasTeams && (blueHumans.length < 1 || amberHumans.length < 1)
                      ? 'Cada equipe precisa de pelo menos 1 jogador humano'
                      : 'Aguardando +1 jogador humano'}
                  </span>
                )}
                <button
                  type="button"
                  disabled={starting || needsOpponent}
                  onClick={onStart}
                  className="play-power-sheen w-full sm:w-auto min-h-[48px] sm:min-h-[44px] px-7 py-3 sm:py-2.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 hover:brightness-110 active:scale-[0.98] text-slate-950 font-black text-sm inline-flex items-center justify-center gap-2 shadow-[0_12px_30px_rgba(34,211,238,0.34)] cursor-pointer disabled:opacity-50 transition focus-visible:outline-2 focus-visible:outline-cyan-300 focus-visible:outline-offset-2"
                >
                  {starting ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Play size={16} fill="currentColor" aria-hidden="true" />
                  )}
                  <span>Iniciar Partida</span>
                </button>
              </div>
            ) : (
              <div className="w-full sm:w-auto min-h-[48px] sm:min-h-[44px] px-5 py-2.5 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-xs font-black inline-flex items-center justify-center gap-2">
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                <span>Aguardando {(room.hostName || 'o host').split(' ')[0]} iniciar...</span>
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  )
}

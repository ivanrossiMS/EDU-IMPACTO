'use client'

import React, { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  Ban,
  Check,
  Clock,
  Copy,
  Crown,
  Globe,
  GraduationCap,
  HelpCircle,
  Loader2,
  Lock,
  Sparkles,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { ALL_PLAY_POWER_IDS, CLASSROOM_POWER_IDS, sortPowersByEnergy } from '@/lib/impacto-play/powerConfig'
import { PLAY_POWERS, PLAY_THEMES, type PlayPowerType } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'
import {
  DIFFICULTY_META,
  MODE_META,
  formatRelativeRoomTime,
  getFirstName,
  type ArenaRoom,
  type ArenaRoomPlayer,
} from './types'

interface ArenaRoomCardProps {
  room: ArenaRoom
  index: number
  currentPlayerId?: string
  isGuardianReadOnly?: boolean
  isStaffViewer?: boolean
  joiningRoomId: string | null
  confirmCancelId: string | null
  cancellingId: string | null
  onJoinRoom: (roomId: string) => void
  onSpectateRoom?: (roomId: string) => void
  onRequestCancel: (roomId: string | null) => void
  onConfirmCancel: (roomId: string) => void
}

function PlayerSlotChip({
  player,
  emptyLabel = 'Vaga aberta',
  teamColorClass,
}: {
  player?: ArenaRoomPlayer
  emptyLabel?: string
  teamColorClass?: string
}) {
  if (!player) {
    return (
      <div
        className={cn(
          'flex items-center gap-2 rounded-2xl border border-dashed border-white/18 bg-slate-950/55 px-2.5 py-2 min-w-0 flex-1',
          teamColorClass
        )}
      >
        <div className="w-8 h-8 rounded-xl border border-dashed border-white/25 bg-white/[0.03] flex items-center justify-center text-slate-400 shrink-0">
          <UserPlus size={14} aria-hidden="true" />
        </div>
        <span className="text-[11px] font-bold text-slate-400 truncate">{emptyLabel}</span>
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2 rounded-2xl border border-white/14 bg-slate-950/80 px-2.5 py-1.5 min-w-0 flex-1">
      <AvatarComposer
        avatarUrl={player.avatar_compose?.avatarUrl}
        backgroundUrl={player.avatar_compose?.backgroundUrl}
        borderUrl={player.avatar_compose?.borderUrl}
        stickerUrls={player.avatar_compose?.stickerUrls}
        passivePowerIds={player.avatar_compose?.passivePowers || []}
        size="xs"
        animate={false}
        className="w-8 h-8 rounded-xl"
      />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-extrabold text-white truncate">{getFirstName(player.player_name)}</div>
        <div className="text-[10px] font-bold text-cyan-300 tabular-nums">Nív. {player.level || 1}</div>
      </div>
    </div>
  )
}

export const ArenaRoomCard: React.FC<ArenaRoomCardProps> = ({
  room,
  index,
  currentPlayerId,
  isGuardianReadOnly = false,
  isStaffViewer = false,
  joiningRoomId,
  confirmCancelId,
  cancellingId,
  onJoinRoom,
  onSpectateRoom,
  onRequestCancel,
  onConfirmCancel,
}) => {
  const reducedMotion = useReducedMotion()
  const [copiedPin, setCopiedPin] = useState(false)

  const modeMeta = MODE_META[room.mode] || MODE_META['1v1']
  const diffMeta = DIFFICULTY_META[room.difficulty] || DIFFICULTY_META.medium
  const themeObj = PLAY_THEMES.find(t => t.id === room.theme) || PLAY_THEMES[0]

  const players = Array.isArray(room.players) ? room.players : []
  const count = Number(room.playerCount ?? players.length)
  const maxP = modeMeta.maxPlayers
  const isFull = count >= maxP
  const isParticipant = Boolean(currentPlayerId && players.some(p => p.player_id === currentPlayerId))
  const canOpenTelao = isStaffViewer && Boolean(room.isHost && room.mode === 'classroom')
  const canEnter = isStaffViewer ? true : isParticipant || (!isFull && !isGuardianReadOnly)
  const isJoiningThis = joiningRoomId === room.id
  const hasPin = Boolean(room.is_private || (room.mode === 'classroom' && room.code))

  const poolForMode = room.mode === 'classroom' ? CLASSROOM_POWER_IDS : ALL_PLAY_POWER_IDS
  const enabledPowers: PlayPowerType[] =
    room.powers_enabled === false
      ? []
      : sortPowersByEnergy(
          Array.isArray(room.allowed_powers) && room.allowed_powers.length > 0
            ? room.allowed_powers
            : poolForMode
        )

  const totalQuestions = Number(room.total_questions || 8)
  const timePerQ = Number(room.time_per_question || 30)
  const capacityPct = Math.min(100, Math.round((count / maxP) * 100))
  const currentQ = Math.min(totalQuestions, Number(room.current_question || 0) + 1)
  const canCancelRoom = Boolean(room.isHost || (isStaffViewer && room.mode === 'classroom'))
  const livePhaseBadge =
    room.status === 'question_open' || room.status === 'playing'
      ? {
          label: `Ao vivo • Q${currentQ}/${totalQuestions}`,
          cls: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
          pulse: true,
        }
      : room.status === 'question_reveal'
        ? {
            label: `Resultado • Q${currentQ}/${totalQuestions}`,
            cls: 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200',
            pulse: false,
          }
        : room.status === 'starting'
          ? {
              label: 'Iniciando...',
              cls: 'bg-violet-500/20 border-violet-400/45 text-violet-200',
              pulse: true,
            }
          : null

  const handleCopyPin = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!room.code) return
    try {
      await navigator.clipboard.writeText(String(room.code))
      playSfx.click()
      setCopiedPin(true)
      toast.success(`PIN ${room.code} copiado!`)
      setTimeout(() => setCopiedPin(false), 1800)
    } catch {
      toast.error('Não foi possível copiar o PIN.')
    }
  }

  return (
    <motion.article
      initial={reducedMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, delay: Math.min(index, 8) * 0.04 }}
      whileHover={reducedMotion ? undefined : { y: -4 }}
      className={cn(
        'play-card relative rounded-2xl sm:rounded-[1.75rem] border overflow-hidden flex flex-col justify-between transition-colors bg-gradient-to-b',
        modeMeta.gradientFrom,
        modeMeta.borderClass
      )}
      style={{
        boxShadow: `0 18px 44px -22px ${themeObj.color}55`,
      }}
    >
      {/* Top Energy Bar */}
      <div
        aria-hidden="true"
        className="h-1.5 w-full"
        style={{
          background: `linear-gradient(90deg, ${modeMeta.accentColor}, ${themeObj.color}, #f472b6)`,
        }}
      />

      {/* Ambient Theme Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-14 -right-14 w-36 h-36 rounded-full blur-2xl opacity-30"
        style={{ backgroundColor: themeObj.color }}
      />

      <div className="relative z-10 p-3.5 sm:p-5 flex-1 flex flex-col justify-between gap-3 sm:gap-4">
        <div className="space-y-2.5 sm:space-y-3.5">
          {/* Top Badge Row */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-black uppercase tracking-wide',
                  modeMeta.badgeClass
                )}
              >
                <span aria-hidden="true">{modeMeta.emoji}</span>
                <span>{modeMeta.label}</span>
              </span>

              {room.isHost && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[11px] font-black">
                  <Crown size={11} aria-hidden="true" /> Sua Sala
                </span>
              )}

              {!room.isHost && isParticipant && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[11px] font-black">
                  <Check size={11} aria-hidden="true" /> Na Sala
                </span>
              )}

              {livePhaseBadge && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-black tabular-nums',
                    livePhaseBadge.cls
                  )}
                >
                  {livePhaseBadge.pulse && (
                    <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" aria-hidden="true" />
                  )}
                  <span>{livePhaseBadge.label}</span>
                </span>
              )}
            </div>

            {hasPin && room.code ? (
              <button
                type="button"
                onClick={handleCopyPin}
                aria-label={`Copiar PIN ${room.code}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900/95 hover:bg-slate-800 border border-white/18 text-xs font-black text-slate-100 cursor-pointer transition-colors"
              >
                <Lock size={11} className="text-cyan-300" aria-hidden="true" />
                <span className="font-mono tracking-wider">PIN {room.code}</span>
                {copiedPin ? (
                  <Check size={11} className="text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy size={11} className="text-slate-400" aria-hidden="true" />
                )}
              </button>
            ) : hasPin ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-slate-900/90 border border-white/15 text-xs font-black text-slate-200">
                <Lock size={11} className="text-amber-300" aria-hidden="true" /> Privada
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs font-black text-emerald-200">
                <Globe size={11} aria-hidden="true" /> Entrada Livre
              </span>
            )}
          </div>

          {/* Theme Icon + Room Title + Host */}
          <div className="flex items-start gap-3.5">
            <div
              aria-hidden="true"
              className="w-12 h-12 rounded-2xl border flex items-center justify-center text-2xl shrink-0 shadow-lg"
              style={{
                background: `linear-gradient(135deg, ${themeObj.color}2e, rgba(15, 23, 42, 0.92))`,
                borderColor: `${themeObj.color}60`,
                boxShadow: `0 8px 22px -10px ${themeObj.color}99`,
              }}
            >
              {themeObj.emoji}
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <h3 className="text-base sm:text-lg font-black text-white play-display leading-snug break-words">
                {room.title || themeObj.label}
              </h3>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1 font-semibold text-slate-100">
                  {(room.host_role === 'teacher' || room.host_role === 'admin') && (
                    <GraduationCap size={13} className="text-cyan-300 shrink-0" aria-hidden="true" />
                  )}
                  Host: {room.host_name}
                </span>
                <span aria-hidden="true" className="text-slate-500">
                  •
                </span>
                <span className="text-slate-300">{themeObj.label}</span>
                {room.turma_nome &&
                  room.turma_nome.trim().toLowerCase() !== (room.title || '').trim().toLowerCase() && (
                  <>
                    <span aria-hidden="true" className="text-slate-500">
                      •
                    </span>
                    <span className="font-bold text-cyan-200">{room.turma_nome}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Match Specs Strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl border text-[10px] sm:text-[11px] font-black',
                diffMeta.badgeClass
              )}
            >
              <span aria-hidden="true">{diffMeta.emoji}</span>
              <span>{diffMeta.label}</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl bg-white/[0.06] border border-white/12 text-[10px] sm:text-[11px] font-bold text-slate-200 tabular-nums">
              <HelpCircle size={10} className="text-violet-300 sm:w-[11px] sm:h-[11px]" aria-hidden="true" />
              <span>{totalQuestions}Q</span>
              <span aria-hidden="true" className="text-slate-500">•</span>
              <Clock size={10} className="text-cyan-300 sm:w-[11px] sm:h-[11px]" aria-hidden="true" />
              <span>{timePerQ}s</span>
            </span>

            {room.auto_balance ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl bg-violet-500/18 border border-violet-400/35 text-[10px] sm:text-[11px] font-bold text-violet-200">
                <Sparkles size={10} className="text-violet-300 sm:w-[11px] sm:h-[11px]" aria-hidden="true" />
                IA Série{room.auto_balance_grade ? ` (${room.auto_balance_grade})` : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl bg-slate-800/80 border border-white/15 text-[10px] sm:text-[11px] font-bold text-slate-300">
                🎯 {room.serie_nome ? `Nível fixo (${room.serie_nome})` : 'Nível fixo'}
              </span>
            )}

            {enabledPowers.length === 0 ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl bg-rose-500/15 border border-rose-400/35 text-[10px] sm:text-[11px] font-bold text-rose-200">
                🚫 Sem Poderes
              </span>
            ) : (
              <span
                title={enabledPowers.map(pid => PLAY_POWERS[pid]?.label).filter(Boolean).join(', ')}
                className="inline-flex items-center gap-1 px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg sm:rounded-xl bg-amber-500/15 border border-amber-400/35 text-[10px] sm:text-[11px] font-bold text-amber-200"
              >
                <Zap size={10} className="text-amber-300 sm:w-[11px] sm:h-[11px]" aria-hidden="true" />
                <span>{enabledPowers.length} Poderes</span>
                <span aria-hidden="true" className="hidden sm:inline text-[11px] leading-none">
                  {enabledPowers
                    .slice(0, 4)
                    .map(pid => PLAY_POWERS[pid]?.emoji)
                    .join('')}
                </span>
              </span>
            )}
          </div>

          {/* Live Player Roster / VS Slots */}
          {room.mode === '1v1' ? (
            <div className="flex items-center gap-2 pt-1">
              <PlayerSlotChip player={players[0]} emptyLabel="Aguardando Host" />
              <div
                aria-hidden="true"
                className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-600 to-pink-600 border border-white/25 flex items-center justify-center text-[10px] font-black text-white shadow shrink-0"
              >
                VS
              </div>
              <PlayerSlotChip player={players[1]} emptyLabel="Sua vaga!" />
            </div>
          ) : room.mode === '2v2' ? (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="space-y-1.5 rounded-2xl bg-cyan-500/[0.06] border border-cyan-400/20 p-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300 px-1">
                  Time Azul
                </div>
                <PlayerSlotChip player={players[0]} emptyLabel="Vaga Time A" />
                <PlayerSlotChip player={players[2]} emptyLabel="Parceiro A" />
              </div>
              <div className="space-y-1.5 rounded-2xl bg-pink-500/[0.06] border border-pink-400/20 p-2">
                <div className="text-[10px] font-black uppercase tracking-wider text-pink-300 px-1">
                  Time Rosa
                </div>
                <PlayerSlotChip player={players[1]} emptyLabel="Vaga Time B" />
                <PlayerSlotChip player={players[3]} emptyLabel="Parceiro B" />
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-950/65 border border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {players.length > 0 ? (
                    <>
                      <div className="flex -space-x-2">
                        {players.slice(0, 4).map(p => (
                          <AvatarComposer
                            key={p.player_id}
                            avatarUrl={p.avatar_compose?.avatarUrl}
                            backgroundUrl={p.avatar_compose?.backgroundUrl}
                            borderUrl={p.avatar_compose?.borderUrl}
                            passivePowerIds={p.avatar_compose?.passivePowers || []}
                            size="xs"
                            animate={false}
                            className="w-7 h-7 rounded-lg ring-2 ring-slate-950"
                          />
                        ))}
                      </div>
                      <span className="text-[11px] font-bold text-slate-200 truncate">
                        {players.length === 1
                          ? `${getFirstName(players[0].player_name)} já está na sala`
                          : `${getFirstName(players[0].player_name)} e +${players.length - 1} na sala`}
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] font-semibold text-slate-300">
                      Lousa pronta — seja o 1º a entrar!
                    </span>
                  )}
                </div>

                <span className="text-xs font-black text-emerald-300 inline-flex items-center gap-1 shrink-0 tabular-nums">
                  <Users size={13} aria-hidden="true" />
                  {count}/{maxP}
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all"
                  style={{ width: `${Math.max(count > 0 ? 4 : 0, capacityPct)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
          <div className="flex items-center gap-2 text-[11px] font-bold text-slate-400 min-w-0">
            <span className="inline-flex items-center gap-1 text-emerald-300 tabular-nums">
              <Users size={12} aria-hidden="true" />
              {count}/{maxP}
            </span>
            <span aria-hidden="true">•</span>
            <span className="truncate">{formatRelativeRoomTime(room.created_at)}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {canCancelRoom &&
              (confirmCancelId === room.id ? (
                <>
                  <button
                    type="button"
                    disabled={cancellingId === room.id}
                    onClick={() => onConfirmCancel(room.id)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {cancellingId === room.id ? '...' : 'Confirmar?'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestCancel(null)}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                  >
                    Não
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => onRequestCancel(room.id)}
                  aria-label={`Cancelar sala ${room.title || themeObj.label}`}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-xs font-black inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Ban size={12} aria-hidden="true" />
                  <span>Cancelar</span>
                </button>
              ))}

            {isStaffViewer && !canOpenTelao && !isParticipant && onSpectateRoom && (
              <button
                type="button"
                disabled={Boolean(joiningRoomId)}
                onClick={() => onSpectateRoom(room.id)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white/8 hover:bg-white/14 border border-white/15 text-xs font-bold text-slate-200 inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-45"
              >
                <span>Assistir</span>
              </button>
            )}

            <button
              type="button"
              disabled={!canEnter || Boolean(joiningRoomId)}
              onClick={() => onJoinRoom(room.id)}
              className={cn(
                'min-h-[40px] px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-45 disabled:cursor-not-allowed shadow-lg',
                isParticipant
                  ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 hover:brightness-110'
                  : 'bg-gradient-to-r from-violet-600 to-pink-600 hover:brightness-110 text-white'
              )}
            >
              {isJoiningThis ? (
                <>
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  <span>Entrando...</span>
                </>
              ) : canOpenTelao ? (
                <>
                  <span>Abrir Telão</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </>
              ) : isStaffViewer ? (
                isParticipant ? (
                  <>
                    <span>Voltar p/ Sala</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </>
                ) : (
                  <>
                    <span>Entrar p/ Jogar</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </>
                )
              ) : isGuardianReadOnly && !isParticipant ? (
                <span>Somente leitura</span>
              ) : isFull && !isParticipant ? (
                <span>Sala Lotada</span>
              ) : isParticipant ? (
                <>
                  <span>Voltar p/ Sala</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>{modeMeta.ctaLabel}</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </motion.article>
  )
}

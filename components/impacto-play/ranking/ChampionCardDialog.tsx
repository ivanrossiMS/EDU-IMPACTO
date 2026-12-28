'use client'

import React, { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { Award, Crown, Flame, Sparkles, Swords, Trophy, X, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import type { RankingPlayer } from './types'
import { cn } from '@/lib/utils'

interface ChampionCardDialogProps {
  player: RankingPlayer | null
  scopeLabel: string
  isReadOnly: boolean
  isStaff: boolean
  alunoId?: string
  onOpenTiersModal: () => void
  onClose: () => void
}

export const ChampionCardDialog: React.FC<ChampionCardDialogProps> = ({
  player,
  scopeLabel,
  isReadOnly,
  isStaff,
  alunoId,
  onOpenTiersModal,
  onClose,
}) => {
  const ref = useRef<HTMLDialogElement>(null)
  const pointerDownOutside = useRef(false)
  const open = Boolean(player)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return

    if (open && !dialog.open) {
      try {
        dialog.showModal()
      } catch {
        // Fallback harmless if dialog already open
      }
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const isOutside = (e: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = ref.current
    if (!dialog) return false
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    pointerDownOutside.current = isOutside(e)
  }

  const handlePointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if (pointerDownOutside.current && isOutside(e)) {
      ref.current?.close()
    }
    pointerDownOutside.current = false
  }

  const { withPlayContext } = usePlayContextParams()
  const avatarHref = withPlayContext('/impacto-play/avatar', alunoId)
  const duelsHref = withPlayContext('/impacto-play/duelos', alunoId)

  return (
    <dialog
      ref={ref}
      aria-labelledby="champion-card-title"
      onClose={() => {
        if (open) onClose()
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      {...({ closedby: 'any' } as any)}
      className="play-dialog w-full max-w-md"
    >
      {player && (
        <div
          className="play-card rounded-[2.25rem] p-6 sm:p-7 border-2 text-center space-y-5 relative overflow-hidden"
          style={{
            borderColor: player.position === 1 ? 'rgba(251, 191, 36, 0.72)' : 'rgba(139, 92, 246, 0.55)',
            boxShadow:
              player.position === 1
                ? '0 0 80px rgba(251, 191, 36, 0.35), 0 28px 64px rgba(0,0,0,0.85)'
                : '0 0 80px rgba(139, 92, 246, 0.35), 0 28px 64px rgba(0,0,0,0.85)',
          }}
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-wider',
                player.position === 1
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                  : 'bg-violet-500/20 border-violet-400/45 text-violet-200'
              )}
            >
              <Crown size={12} aria-hidden="true" />
              <span>
                #{player.position} • {scopeLabel}
              </span>
            </span>

            <button
              type="button"
              autoFocus
              onClick={() => ref.current?.close()}
              aria-label="Fechar card do jogador"
              className="p-2 rounded-xl bg-slate-900/90 border border-white/15 text-slate-300 hover:text-white cursor-pointer transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* 3D Interactive Avatar */}
          <div className="flex justify-center py-1">
            <AvatarComposer
              avatarUrl={player.selected_avatar_url}
              backgroundUrl={player.selected_background_url}
              borderUrl={player.selected_border_url}
              stickerUrls={player.equipped_sticker_urls}
              passivePowerIds={player.equipped_passive_powers || []}
              size="xl"
              isFloating
              interactiveGlow
            />
          </div>

          {/* Name & Badges */}
          <div className="space-y-2">
            <h1 id="champion-card-title" className="text-xl sm:text-2xl font-black text-white play-display leading-tight">
              {player.display_name}
            </h1>
            <p className="text-xs font-semibold text-slate-300">{player.display_turma}</p>
            <div className="flex items-center justify-center gap-2 flex-wrap pt-0.5">
              <TierBadge wins={player.duel_wins} size="sm" />
              <span className="px-3 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-xs font-black tabular-nums">
                Nível {player.level}
              </span>
            </div>
          </div>

          {/* Level XP Progress */}
          <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-3.5 space-y-1.5 text-left">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-slate-300">Progresso do Nível {player.level}</span>
              <span className="text-cyan-300 tabular-nums">{player.level_progress.percentage}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-pink-500"
                style={{ width: `${Math.max(5, player.level_progress.percentage)}%` }}
              />
            </div>
          </div>

          {/* 4-Card Telemetry Grid */}
          <div className="grid grid-cols-2 gap-2.5 text-left">
            <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-3">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Zap size={11} className="text-cyan-300" aria-hidden="true" /> XP Total
              </div>
              <div className="text-base font-black text-cyan-300 mt-0.5 tabular-nums">
                {player.xp.toLocaleString('pt-BR')}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-3">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Swords size={11} className="text-rose-300" aria-hidden="true" /> Duelos
              </div>
              <div className="text-base font-black text-white mt-0.5 tabular-nums">
                {player.duel_wins}V{' '}
                <span className="text-xs font-bold text-slate-400">
                  ({player.duels_played > 0 ? `${player.win_rate}%` : '0 jogos'})
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-3">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Flame size={11} className="text-orange-400" aria-hidden="true" /> Sequência
              </div>
              <div className="text-base font-black text-orange-300 mt-0.5 tabular-nums">
                {player.streak}d{' '}
                <span className="text-xs font-bold text-slate-400">(rec. {player.best_streak}d)</span>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-950/75 border border-white/12 p-3">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Award size={11} className="text-amber-300" aria-hidden="true" /> Conquistas
              </div>
              <div className="text-base font-black text-amber-300 mt-0.5 tabular-nums">
                {player.achievements_count !== null ? `${player.achievements_count} troféus` : 'Ver mural'}
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            {!isReadOnly && !isStaff && player.isCurrentPlayer && (
              <Link
                href={avatarHref}
                onClick={() => ref.current?.close()}
                className="flex-1 min-h-11 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-violet-600 to-pink-600 hover:brightness-110 text-white font-black text-xs inline-flex items-center justify-center gap-2 transition-all"
              >
                <Sparkles size={15} aria-hidden="true" />
                <span>Personalizar Capivara</span>
              </Link>
            )}
            {!isReadOnly && !isStaff && !player.isCurrentPlayer && (
              <Link
                href={duelsHref}
                onClick={() => ref.current?.close()}
                className="flex-1 min-h-11 py-2.5 px-4 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 hover:brightness-110 text-white font-black text-xs inline-flex items-center justify-center gap-2 transition-all"
              >
                <Swords size={15} aria-hidden="true" />
                <span>Desafiar em Duelo 1v1</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                ref.current?.close()
                onOpenTiersModal()
              }}
              className="flex-1 min-h-11 py-2.5 px-4 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/15 text-amber-200 font-black text-xs inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Trophy size={14} aria-hidden="true" />
              <span>Ver Tiers & Níveis</span>
            </button>
          </div>
        </div>
      )}
    </dialog>
  )
}

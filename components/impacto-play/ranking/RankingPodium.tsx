'use client'

import React from 'react'
import Link from 'next/link'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { motion, useReducedMotion } from 'framer-motion'
import { Crown, Flame, Sparkles, Swords, Trophy, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { FormattedCounter } from './FormattedCounter'
import {
  abbreviatePlayerName,
  formatPrimaryMetric,
  getPlayerGameWins,
  type RankingGameFilter,
  type RankingPlayer,
  type RankingSort,
} from './types'
import { cn } from '@/lib/utils'

interface RankingPodiumProps {
  top3: RankingPlayer[]
  sortBy: RankingSort
  gameFilter?: RankingGameFilter
  isReadOnly: boolean
  isStaff: boolean
  alunoId?: string
  onInspectPlayer: (player: RankingPlayer) => void
}

interface PodiumSlotTheme {
  rank: 1 | 2 | 3
  sourceIndex: 0 | 1 | 2
  medal: string
  shortLabel: string
  fullLabel: string
  pedestalHeight: string
  pedestalSurface: string
  rankPillClass: string
  metricClass: string
  glowClass: string
  ringClass: string
  avatarSizeClass: string
  delay: number
}

// Ordered visually left-to-right: 2nd | 1st | 3rd (keeps DOM & keyboard focus in visual order)
const PODIUM_SLOTS: PodiumSlotTheme[] = [
  {
    rank: 2,
    sourceIndex: 1,
    medal: '🥈',
    shortLabel: '2º',
    fullLabel: '2º LUGAR',
    pedestalHeight: 'min-h-[96px] sm:min-h-[128px]',
    pedestalSurface:
      'bg-gradient-to-b from-slate-300/16 via-cyan-500/[0.06] to-slate-950/90 border-t-2 border-x border-b border-t-slate-300/60 border-x-slate-300/20 border-b-white/10',
    rankPillClass: 'bg-gradient-to-br from-slate-100 to-cyan-300 text-slate-950 border-white/60',
    metricClass: 'text-cyan-300',
    glowClass: 'bg-cyan-400/18',
    ringClass: 'ring-slate-300/40',
    avatarSizeClass: 'w-14 h-14 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-2xl sm:rounded-3xl',
    delay: 0.06,
  },
  {
    rank: 1,
    sourceIndex: 0,
    medal: '🥇',
    shortLabel: '1º',
    fullLabel: '1º LUGAR',
    pedestalHeight: 'min-h-[120px] sm:min-h-[158px]',
    pedestalSurface:
      'bg-gradient-to-b from-amber-400/22 via-amber-500/[0.08] to-slate-950/95 border-t-2 border-x border-b border-t-amber-300/80 border-x-amber-400/25 border-b-white/12 shadow-[0_0_48px_-16px_rgba(251,191,36,0.45)]',
    rankPillClass: 'bg-gradient-to-br from-amber-300 via-yellow-300 to-orange-500 text-slate-950 border-amber-100/70',
    metricClass: 'text-amber-300',
    glowClass: 'bg-amber-400/24',
    ringClass: 'ring-amber-400/60',
    avatarSizeClass: 'w-[70px] h-[70px] sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-2xl sm:rounded-[1.75rem]',
    delay: 0,
  },
  {
    rank: 3,
    sourceIndex: 2,
    medal: '🥉',
    shortLabel: '3º',
    fullLabel: '3º LUGAR',
    pedestalHeight: 'min-h-[82px] sm:min-h-[108px]',
    pedestalSurface:
      'bg-gradient-to-b from-orange-400/16 via-amber-700/[0.07] to-slate-950/90 border-t-2 border-x border-b border-t-orange-400/60 border-x-orange-400/20 border-b-white/10',
    rankPillClass: 'bg-gradient-to-br from-orange-300 to-amber-600 text-slate-950 border-orange-200/50',
    metricClass: 'text-orange-300',
    glowClass: 'bg-orange-400/18',
    ringClass: 'ring-orange-400/40',
    avatarSizeClass: 'w-14 h-14 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-2xl sm:rounded-3xl',
    delay: 0.12,
  },
]

export const RankingPodium: React.FC<RankingPodiumProps> = ({
  top3,
  sortBy,
  gameFilter = 'all',
  isReadOnly,
  isStaff,
  alunoId,
  onInspectPlayer,
}) => {
  const reducedMotion = useReducedMotion()
  const { withPlayContext } = usePlayContextParams()
  const soloHref = withPlayContext(
    gameFilter === 'snake' ? '/impacto-play/snake' : '/impacto-play/solo',
    alunoId
  )
  const duelsHref = withPlayContext(
    gameFilter === 'snake' ? '/impacto-play/snake' : '/impacto-play/duelos',
    alunoId
  )

  return (
    <section aria-labelledby="podium-section-title" className="space-y-3 sm:space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="podium-section-title"
          className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2 text-balance"
        >
          <Trophy size={17} className="text-amber-400 shrink-0" aria-hidden="true" />
          <span>Pódio dos Campeões</span>
        </h2>
        <span className="text-[11px] sm:text-xs font-medium text-slate-400">
          Toque para abrir o Card 3D
        </span>
      </div>

      {/* Stepped Olympic Podium: 2nd | 1st | 3rd on all screen sizes */}
      <div className="play-card rounded-2xl sm:rounded-3xl p-2.5 pt-4 sm:p-6 sm:pt-7 border border-white/12 relative overflow-hidden">
        {/* Ambient Stage Floor Spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-12 top-0 h-32 bg-gradient-to-b from-amber-400/[0.06] via-violet-500/[0.04] to-transparent blur-2xl"
        />

        <div className="relative z-10 grid grid-cols-3 gap-1.5 sm:gap-4 lg:gap-5 items-end">
          {PODIUM_SLOTS.map(slot => {
            const player = top3[slot.sourceIndex]
            const isChampion = slot.rank === 1

            if (!player) {
              return (
                <motion.div
                  key={`empty-slot-${slot.rank}`}
                  initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, delay: slot.delay }}
                  className="flex flex-col items-center justify-end min-w-0"
                >
                  {/* Empty Avatar Stage */}
                  <div className="flex flex-col items-center pb-2 sm:pb-3 px-1 text-center">
                    <div
                      className={cn(
                        'border border-dashed border-white/20 bg-white/[0.025] flex items-center justify-center text-slate-500',
                        slot.avatarSizeClass
                      )}
                    >
                      <Sparkles size={18} className="text-slate-500/70" aria-hidden="true" />
                    </div>
                    <span className="-mt-2.5 relative z-10 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-slate-900 border border-white/20 text-[10px] sm:text-xs font-black text-slate-300 flex items-center justify-center tabular-nums">
                      {slot.rank}
                    </span>
                    <div className="mt-1.5 text-[11px] sm:text-xs font-bold text-slate-400">
                      Vaga aberta
                    </div>
                  </div>

                  {/* Empty Pedestal */}
                  <div
                    className={cn(
                      'w-full rounded-t-xl sm:rounded-t-2xl rounded-b-lg sm:rounded-b-xl border border-dashed border-white/14 bg-white/[0.02] flex flex-col items-center justify-center gap-1.5 p-2 sm:p-3 text-center',
                      slot.pedestalHeight
                    )}
                  >
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      {slot.shortLabel} lugar
                    </span>
                    {!isReadOnly && !isStaff ? (
                      <Link
                        href={slot.rank === 2 ? soloHref : duelsHref}
                        className="px-2 sm:px-3 py-1 rounded-lg bg-white/[0.06] hover:bg-violet-500/25 border border-white/12 text-[10px] sm:text-xs font-bold text-slate-200 inline-flex items-center gap-1 transition-colors"
                      >
                        {slot.rank === 2 ? (
                          <>
                            <Zap size={11} className="text-cyan-300 shrink-0" aria-hidden="true" />
                            <span>Treinar</span>
                          </>
                        ) : (
                          <>
                            <Swords size={11} className="text-rose-300 shrink-0" aria-hidden="true" />
                            <span>Duelar</span>
                          </>
                        )}
                      </Link>
                    ) : (
                      <span className="text-[10px] text-slate-500">Aguardando</span>
                    )}
                  </div>
                </motion.div>
              )
            }

            const metric = formatPrimaryMetric(player, sortBy, gameFilter)
            const gameWins = getPlayerGameWins(player, gameFilter)

            return (
              <motion.div
                key={player.player_id}
                initial={reducedMotion ? false : { opacity: 0, y: 16, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.4, delay: slot.delay, ease: 'easeOut' }}
                className="flex flex-col justify-end min-w-0"
              >
                <button
                  type="button"
                  onClick={() => onInspectPlayer(player)}
                  aria-label={`Inspecionar card de ${player.display_name}, ${slot.rank}º lugar`}
                  className="group w-full flex flex-col items-center text-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-2xl"
                >
                  {/* Upper Character Stage */}
                  <div className="relative w-full flex flex-col items-center pb-2 sm:pb-3 px-0.5 sm:px-2">
                    <div
                      aria-hidden="true"
                      className={cn(
                        'pointer-events-none absolute top-2 rounded-full blur-xl opacity-75 group-hover:opacity-100 transition-opacity',
                        isChampion ? 'w-20 h-20 sm:w-32 sm:h-32' : 'w-16 h-16 sm:w-24 sm:h-24',
                        slot.glowClass
                      )}
                    />

                    {isChampion && (
                      <div
                        aria-hidden="true"
                        className={cn(
                          'relative z-20 -mb-2 w-6 h-6 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-slate-950 flex items-center justify-center shadow-[0_0_18px_rgba(251,191,36,0.75)]',
                          !reducedMotion && 'play-crown-float'
                        )}
                      >
                        <Crown size={12} className="text-slate-950 sm:w-4 sm:h-4" strokeWidth={2.6} />
                      </div>
                    )}

                    <div className="relative z-10 transition-transform duration-200 group-hover:-translate-y-1">
                      <AvatarComposer
                        avatarUrl={player.selected_avatar_url}
                        backgroundUrl={player.selected_background_url}
                        borderUrl={player.selected_border_url}
                        stickerUrls={player.equipped_sticker_urls}
                        passivePowerIds={player.equipped_passive_powers || []}
                        size="sm"
                        isFloating={isChampion}
                        interactiveGlow
                        className={cn('ring-2', slot.ringClass, slot.avatarSizeClass)}
                      />
                    </div>

                    {/* Crisp Circular Position Medallion */}
                    <span
                      className={cn(
                        '-mt-2.5 sm:-mt-3 relative z-20 rounded-full border-2 font-black flex items-center justify-center shadow-md tabular-nums',
                        isChampion ? 'w-6 h-6 sm:w-7 sm:h-7 text-[11px] sm:text-xs' : 'w-5 h-5 sm:w-6 sm:h-6 text-[10px] sm:text-[11px]',
                        slot.rankPillClass
                      )}
                    >
                      {slot.rank}
                    </span>

                    {/* Player Name + Class */}
                    <div className="mt-1.5 sm:mt-2 w-full min-w-0 space-y-0.5 px-0.5">
                      <div className="flex items-center justify-center gap-1 min-w-0">
                        <span
                          className={cn(
                            'font-extrabold text-white leading-tight line-clamp-2 sm:line-clamp-1 group-hover:text-amber-200 transition-colors',
                            isChampion ? 'text-[11px] sm:text-sm md:text-base' : 'text-[11px] sm:text-xs md:text-sm'
                          )}
                          title={player.display_name}
                        >
                          <span className="sm:hidden">{abbreviatePlayerName(player.display_name, 17)}</span>
                          <span className="hidden sm:inline">{abbreviatePlayerName(player.display_name, 28)}</span>
                        </span>
                      </div>
                      <p className="text-[9px] sm:text-[11px] font-medium text-slate-400 truncate">
                        {player.display_turma}
                      </p>
                      {player.isCurrentPlayer && (
                        <span className="inline-block px-1.5 py-0.5 rounded-full bg-violet-500/25 border border-violet-400/45 text-violet-200 text-[9px] font-black uppercase">
                          {isReadOnly ? 'Estudante' : 'Você'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Stepped Olympic Pedestal */}
                  <div
                    className={cn(
                      'w-full rounded-t-xl sm:rounded-t-2xl rounded-b-lg sm:rounded-b-xl px-1.5 py-2.5 sm:px-3.5 sm:py-3.5 flex flex-col items-center justify-between gap-1.5 transition-all',
                      slot.pedestalHeight,
                      slot.pedestalSurface,
                      isChampion && 'play-power-sheen'
                    )}
                  >
                    {/* Top Rank Label */}
                    <div className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-slate-300">
                      <span aria-hidden="true">{slot.medal}</span>
                      <span className="sm:hidden">{slot.shortLabel}</span>
                      <span className="hidden sm:inline">{slot.fullLabel}</span>
                    </div>

                    {/* Primary Score */}
                    <div className="my-auto py-0.5 flex flex-wrap items-baseline justify-center gap-x-1 gap-y-0.5">
                      <span
                        className={cn(
                          'font-black play-display leading-none tabular-nums',
                          isChampion ? 'text-sm sm:text-xl md:text-2xl' : 'text-[13px] sm:text-lg md:text-xl',
                          slot.metricClass
                        )}
                      >
                        <FormattedCounter value={metric.value} />
                      </span>
                      <span className="text-[9px] sm:text-[11px] font-bold text-slate-300/80 uppercase tracking-wide leading-none">
                        {metric.unit}
                      </span>
                    </div>

                    {/* Secondary Badges: Mobile compact vs Desktop full */}
                    <div className="w-full pt-1.5 border-t border-white/[0.07]">
                      {/* Mobile compact row */}
                      <div className="flex sm:hidden items-center justify-center gap-1 text-[9px] font-bold text-slate-300 tabular-nums truncate">
                        <span title={player.tier.name}>{player.tier.emoji}</span>
                        <span>Nív.{player.level}</span>
                        <span className="text-slate-600">•</span>
                        <span className="inline-flex items-center gap-0.5 text-orange-300">
                          <Flame size={9} className="text-orange-400" aria-hidden="true" />
                          {player.streak}d
                        </span>
                      </div>

                      {/* Desktop full badges */}
                      <div className="hidden sm:flex items-center justify-center gap-1.5 flex-wrap">
                        <TierBadge wins={player.total_wins ?? player.duel_wins} size="xs" />
                        <span className="px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-[10px] font-bold text-cyan-200 tabular-nums">
                          Nív. {player.level}
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-[10px] font-bold text-orange-300 tabular-nums">
                          <Flame size={10} className="text-orange-400" aria-hidden="true" />
                          {player.streak}d
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-[10px] font-bold text-slate-200 tabular-nums">
                          <Swords size={10} className="text-rose-300" aria-hidden="true" />
                          {gameWins}V
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              </motion.div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

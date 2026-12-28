'use client'

import React from 'react'
import Link from 'next/link'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { motion, useReducedMotion } from 'framer-motion'
import { Crown, Flame, Sparkles, Swords, Trophy, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { FormattedCounter } from './FormattedCounter'
import { formatPrimaryMetric, type RankingPlayer, type RankingSort } from './types'
import { cn } from '@/lib/utils'

interface RankingPodiumProps {
  top3: RankingPlayer[]
  sortBy: RankingSort
  isReadOnly: boolean
  isStaff: boolean
  alunoId?: string
  onInspectPlayer: (player: RankingPlayer) => void
}

const PODIUM_STYLES = [
  {
    rank: 1,
    badge: '🥇',
    plinthLabel: '1º LUGAR',
    titleLabel: 'Campeão',
    orderClass: 'md:order-2',
    heightClass: 'md:min-h-[372px]',
    borderClass: 'border-amber-400/60 hover:border-amber-300',
    glowShadow: '0 0 60px -15px rgba(251, 191, 36, 0.42)',
    bgGradient: 'from-amber-500/18 via-orange-500/8 to-slate-950/90',
    plinthGradient: 'from-amber-400 via-yellow-300 to-orange-500 text-slate-950',
    metricColor: 'text-amber-300',
    auraColors: 'conic-gradient(from 0deg, transparent, rgba(250,204,21,0.5), transparent, rgba(56,189,248,0.45), transparent)',
    avatarSize: 'lg' as const,
  },
  {
    rank: 2,
    badge: '🥈',
    plinthLabel: '2º LUGAR',
    titleLabel: 'Vice-Campeão',
    orderClass: 'md:order-1',
    heightClass: 'md:min-h-[328px]',
    borderClass: 'border-slate-300/40 hover:border-cyan-300/70',
    glowShadow: '0 0 46px -16px rgba(148, 163, 184, 0.35)',
    bgGradient: 'from-slate-400/14 via-cyan-500/8 to-slate-950/90',
    plinthGradient: 'from-slate-200 via-slate-300 to-cyan-300 text-slate-950',
    metricColor: 'text-cyan-300',
    auraColors: 'conic-gradient(from 0deg, transparent, rgba(148,163,184,0.4), transparent, rgba(34,211,238,0.35), transparent)',
    avatarSize: 'md' as const,
  },
  {
    rank: 3,
    badge: '🥉',
    plinthLabel: '3º LUGAR',
    titleLabel: 'Top 3',
    orderClass: 'md:order-3',
    heightClass: 'md:min-h-[304px]',
    borderClass: 'border-orange-500/40 hover:border-orange-300/70',
    glowShadow: '0 0 46px -16px rgba(249, 115, 22, 0.32)',
    bgGradient: 'from-orange-500/14 via-amber-700/10 to-slate-950/90',
    plinthGradient: 'from-orange-400 via-amber-500 to-amber-700 text-slate-950',
    metricColor: 'text-orange-300',
    auraColors: 'conic-gradient(from 0deg, transparent, rgba(251,146,60,0.4), transparent, rgba(244,63,94,0.3), transparent)',
    avatarSize: 'md' as const,
  },
] as const

export const RankingPodium: React.FC<RankingPodiumProps> = ({
  top3,
  sortBy,
  isReadOnly,
  isStaff,
  alunoId,
  onInspectPlayer,
}) => {
  const reducedMotion = useReducedMotion()
  const { withPlayContext } = usePlayContextParams()
  const soloHref = withPlayContext('/impacto-play/solo', alunoId)
  const duelsHref = withPlayContext('/impacto-play/duelos', alunoId)

  return (
    <section aria-labelledby="podium-section-title" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="podium-section-title" className="text-lg font-black text-white play-display flex items-center gap-2">
          <Trophy size={18} className="text-amber-400" aria-hidden="true" />
          <span>Pódio dos Campeões</span>
        </h2>
        <span className="text-xs font-semibold text-slate-300">
          Toque em um card para inspecionar estatísticas
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 lg:gap-5 items-end">
        {PODIUM_STYLES.map((slot, slotIdx) => {
          const player = top3[slotIdx]
          const isChampion = slot.rank === 1

          // Empty Challenger Podium Slot (keeps podium visually balanced when < 3 students)
          if (!player) {
            return (
              <motion.div
                key={`empty-slot-${slot.rank}`}
                initial={reducedMotion ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: slotIdx * 0.08 }}
                className={cn(
                  'play-card rounded-2xl sm:rounded-[2rem] p-4 sm:p-6 border border-dashed border-white/18 bg-slate-950/55 flex flex-col items-center justify-between text-center gap-3 sm:gap-4 relative overflow-hidden',
                  slot.orderClass,
                  slot.heightClass
                )}
              >
                <div className="w-full flex items-center justify-between">
                  <span className="text-2xl" aria-hidden="true">
                    {slot.badge}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/8 border border-white/12 text-[10px] font-black uppercase tracking-wider text-slate-300">
                    {slot.plinthLabel}
                  </span>
                </div>

                <div className="flex flex-col items-center gap-3 my-auto py-2">
                  <div className="w-20 h-20 rounded-3xl border-2 border-dashed border-white/20 bg-white/[0.03] flex items-center justify-center text-slate-400">
                    <Sparkles size={28} className="text-violet-300/70" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 max-w-[220px]">
                    <h3 className="text-base font-black text-white play-display">Vaga Aberta no Pódio</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {isReadOnly || isStaff
                        ? `Nenhum outro estudante conquistou o ${slot.rank}º lugar nesta categoria ainda.`
                        : `Conquiste XP no Treino Solo ou vença Duelos para garantir o ${slot.rank}º lugar!`}
                    </p>
                  </div>
                </div>

                {!isReadOnly && !isStaff ? (
                  <div className="w-full flex gap-2">
                    <Link
                      href={slot.rank === 2 ? soloHref : duelsHref}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-white/8 hover:bg-violet-500/25 border border-white/15 hover:border-violet-400/50 text-xs font-black text-white inline-flex items-center justify-center gap-1.5 transition-all"
                    >
                      {slot.rank === 2 ? (
                        <>
                          <Zap size={13} className="text-cyan-300" aria-hidden="true" />
                          <span>Treino Solo</span>
                        </>
                      ) : (
                        <>
                          <Swords size={13} className="text-rose-300" aria-hidden="true" />
                          <span>Desafiar Colega</span>
                        </>
                      )}
                    </Link>
                  </div>
                ) : (
                  <div className="w-full py-1.5 rounded-xl bg-white/[0.03] border border-white/10 text-[11px] font-bold text-slate-400">
                    Aguardando próximo competidor
                  </div>
                )}
              </motion.div>
            )
          }

          const metric = formatPrimaryMetric(player, sortBy)

          return (
            <motion.article
              key={player.player_id}
              initial={reducedMotion ? false : { opacity: 0, y: 22, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.45, delay: slotIdx * 0.09, ease: 'easeOut' }}
              whileHover={reducedMotion ? undefined : { y: -5 }}
              className={cn(
                'relative rounded-2xl sm:rounded-[2rem] border-2 overflow-hidden flex flex-col justify-between transition-all bg-gradient-to-b backdrop-blur-xl',
                slot.bgGradient,
                slot.borderClass,
                slot.orderClass,
                slot.heightClass,
                isChampion && 'play-power-sheen'
              )}
              style={{ boxShadow: slot.glowShadow }}
            >
              <button
                type="button"
                onClick={() => onInspectPlayer(player)}
                aria-label={`Inspecionar card de ${player.display_name}, ${slot.rank}º lugar`}
                className="w-full flex-1 p-4 sm:p-6 flex flex-col items-center justify-between text-center gap-2.5 sm:gap-3.5 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-2xl sm:rounded-[1.85rem]"
              >
                {/* Top Rank Ribbon */}
                <div className="w-full flex items-center justify-between gap-2 relative z-10">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-gradient-to-r shadow-md',
                      slot.plinthGradient
                    )}
                  >
                    <span aria-hidden="true">{slot.badge}</span>
                    <span>{slot.plinthLabel}</span>
                  </span>

                  <div className="flex items-center gap-1.5">
                    {player.isCurrentPlayer && (
                      <span className="px-2.5 py-0.5 rounded-full bg-violet-500/30 border border-violet-300/60 text-violet-100 text-[10px] font-black uppercase">
                        {isReadOnly ? 'Estudante' : 'Você'}
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-950/75 border border-white/15 text-cyan-200 text-[10px] font-black tabular-nums">
                      Nív. {player.level}
                    </span>
                  </div>
                </div>

                {/* Avatar Stage with Aura & Crown */}
                <div className="relative flex flex-col items-center justify-center py-2">
                  {!reducedMotion && (
                    <div
                      aria-hidden="true"
                      className={cn(
                        'play-spin-slow absolute rounded-full blur-md opacity-60 pointer-events-none',
                        isChampion ? 'w-44 h-44' : 'w-32 h-32'
                      )}
                      style={{ background: slot.auraColors }}
                    />
                  )}

                  {isChampion && (
                    <div
                      aria-hidden="true"
                      className={cn(
                        'relative z-20 -mb-2.5 w-9 h-9 rounded-full bg-gradient-to-br from-amber-300 to-orange-500 border-2 border-slate-950 flex items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.75)]',
                        !reducedMotion && 'play-crown-float'
                      )}
                    >
                      <Crown size={18} className="text-slate-950" strokeWidth={2.5} />
                    </div>
                  )}

                  <div className="relative z-10">
                    <AvatarComposer
                      avatarUrl={player.selected_avatar_url}
                      backgroundUrl={player.selected_background_url}
                      borderUrl={player.selected_border_url}
                      stickerUrls={player.equipped_sticker_urls}
                      passivePowerIds={player.equipped_passive_powers || []}
                      size={slot.avatarSize}
                      isFloating={isChampion}
                      interactiveGlow
                    />
                  </div>

                  {isChampion && (
                    <div
                      aria-hidden="true"
                      className="play-pedestal-pulse mt-2 w-32 h-3 rounded-full bg-amber-400/35 blur-sm pointer-events-none"
                    />
                  )}
                </div>

                {/* Player Identity */}
                <div className="space-y-1 w-full min-w-0 relative z-10">
                  <h3
                    className={cn(
                      'font-black text-white play-display truncate px-1',
                      isChampion ? 'text-lg sm:text-xl' : 'text-base'
                    )}
                    title={player.display_name}
                  >
                    {player.display_name}
                  </h3>
                  <p className="text-xs font-semibold text-slate-300 truncate">{player.display_turma}</p>
                </div>

                {/* Primary Score Callout + Compact Badges */}
                <div className="w-full space-y-2.5 pt-2 border-t border-white/10 relative z-10">
                  <div className={cn('text-2xl font-black play-display tracking-tight', slot.metricColor)}>
                    <FormattedCounter value={metric.value} suffix={` ${metric.unit}`} />
                  </div>

                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <TierBadge wins={player.duel_wins} size="xs" />
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/70 border border-white/12 text-[11px] font-bold text-orange-300 tabular-nums">
                      <Flame size={11} className="text-orange-400" aria-hidden="true" />
                      {player.streak}d
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-950/70 border border-white/12 text-[11px] font-bold text-slate-200 tabular-nums">
                      <Swords size={11} className="text-rose-300" aria-hidden="true" />
                      {player.duel_wins}V
                    </span>
                  </div>
                </div>
              </button>
            </motion.article>
          )
        })}
      </div>
    </section>
  )
}

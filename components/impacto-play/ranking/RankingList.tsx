'use client'

import React from 'react'
import { ChevronRight, Flame, SearchX, Swords, Trophy } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { formatPrimaryMetric, type RankingPlayer, type RankingSort } from './types'
import { cn } from '@/lib/utils'

interface RankingListProps {
  players: RankingPlayer[]
  totalInScope: number
  sortBy: RankingSort
  searchQuery: string
  isReadOnly: boolean
  onClearSearch: () => void
  onInspectPlayer: (player: RankingPlayer) => void
}

function getRankBadgeStyle(position: number) {
  if (position === 1) {
    return 'bg-gradient-to-br from-amber-300 to-orange-500 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.45)] border-amber-200/60'
  }
  if (position === 2) {
    return 'bg-gradient-to-br from-slate-200 to-cyan-300 text-slate-950 shadow-[0_0_14px_rgba(148,163,184,0.35)] border-white/50'
  }
  if (position === 3) {
    return 'bg-gradient-to-br from-orange-400 to-amber-700 text-slate-950 shadow-[0_0_14px_rgba(249,115,22,0.35)] border-orange-300/40'
  }
  if (position <= 10) {
    return 'bg-violet-500/20 text-violet-200 border-violet-400/40'
  }
  return 'bg-slate-900/90 text-slate-300 border-white/12'
}

export const RankingList: React.FC<RankingListProps> = ({
  players,
  totalInScope,
  sortBy,
  searchQuery,
  isReadOnly,
  onClearSearch,
  onInspectPlayer,
}) => {
  return (
    <section aria-labelledby="ranking-list-title" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="ranking-list-title" className="text-lg font-black text-white play-display flex items-center gap-2">
          <Trophy size={18} className="text-cyan-400" aria-hidden="true" />
          <span>Classificação Completa</span>
          <span className="px-2.5 py-0.5 rounded-full bg-white/8 border border-white/12 text-xs font-extrabold text-slate-200 tabular-nums">
            {players.length}
            {searchQuery.trim() ? ` de ${totalInScope}` : ''}
          </span>
        </h2>
      </div>

      {players.length === 0 ? (
        <div className="play-card rounded-3xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-white/5 border border-white/12 flex items-center justify-center mx-auto text-slate-300">
            <SearchX size={24} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-black text-white">Nenhum jogador encontrado</h3>
            <p className="text-xs text-slate-300">
              Não encontramos ninguém para &ldquo;{searchQuery}&rdquo; neste filtro.
            </p>
          </div>
          <button
            type="button"
            onClick={onClearSearch}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black cursor-pointer transition-colors"
          >
            Limpar busca
          </button>
        </div>
      ) : (
        <div className="play-card rounded-3xl overflow-hidden border border-white/15">
          {/* Desktop Column Legend */}
          <div
            aria-hidden="true"
            className="hidden md:grid md:grid-cols-[minmax(0,1fr)_96px_124px_120px_144px_28px] items-center gap-3 px-5 py-3 bg-slate-950/65 border-b border-white/10 text-[10px] font-black uppercase tracking-widest text-slate-400"
          >
            <span>Posição & Estudante</span>
            <span className="text-center">Sequência</span>
            <span className="text-center">Tier</span>
            <span className="text-center">Duelos</span>
            <span className="text-right">Pontuação</span>
            <span />
          </div>

          <ol aria-label="Tabela de classificação escolar" className="divide-y divide-white/8">
            {players.map((p, idx) => {
              const metric = formatPrimaryMetric(p, sortBy)
              return (
                <li
                  key={p.player_id}
                  id={p.isCurrentPlayer ? 'my-ranking-row' : undefined}
                  style={{ '--sibling-index': idx + 1 } as React.CSSProperties}
                  className="play-stagger-row"
                >
                  <button
                    type="button"
                    onClick={() => onInspectPlayer(p)}
                    className={cn(
                      'w-full text-left px-4 sm:px-5 py-3.5 grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_96px_124px_120px_144px_28px] items-center gap-3 transition-colors cursor-pointer group focus:outline-none focus-visible:bg-violet-500/20',
                      p.isCurrentPlayer
                        ? 'bg-gradient-to-r from-violet-500/20 via-indigo-500/10 to-cyan-500/10 hover:from-violet-500/28 hover:to-cyan-500/16'
                        : 'hover:bg-white/[0.04]'
                    )}
                  >
                    {/* Col 1: Rank + Avatar + Name + Level Bar */}
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={cn(
                          'w-9 h-9 rounded-xl border flex items-center justify-center font-black text-xs shrink-0 tabular-nums',
                          getRankBadgeStyle(p.position)
                        )}
                      >
                        #{p.position}
                      </span>

                      <AvatarComposer
                        avatarUrl={p.selected_avatar_url}
                        backgroundUrl={p.selected_background_url}
                        borderUrl={p.selected_border_url}
                        stickerUrls={p.equipped_sticker_urls}
                        passivePowerIds={p.equipped_passive_powers || []}
                        size="xs"
                        animate={false}
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-sm font-extrabold text-white truncate">
                            {p.display_name}
                          </span>
                          {p.isCurrentPlayer && (
                            <span className="px-2 py-0.5 rounded-full bg-violet-500/30 border border-violet-300/50 text-violet-100 text-[10px] font-black shrink-0">
                              {isReadOnly ? 'Acompanhando' : 'Você'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-300">
                          <span className="font-bold text-cyan-300 shrink-0 tabular-nums">
                            Nív. {p.level}
                          </span>
                          <span aria-hidden="true" className="text-slate-500">
                            •
                          </span>
                          <span className="truncate">{p.display_turma}</span>
                        </div>
                      </div>
                    </div>

                    {/* Col 2 (Desktop): Streak */}
                    <div className="hidden md:flex items-center justify-center">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-black tabular-nums border',
                          p.streak >= 3
                            ? 'bg-orange-500/18 border-orange-400/40 text-orange-200'
                            : 'bg-white/[0.04] border-white/10 text-slate-300'
                        )}
                      >
                        <Flame
                          size={12}
                          className={p.streak > 0 ? 'text-orange-400' : 'text-slate-500'}
                          aria-hidden="true"
                        />
                        {p.streak}d
                      </span>
                    </div>

                    {/* Col 3 (Desktop): Tier */}
                    <div className="hidden md:flex items-center justify-center">
                      <TierBadge wins={p.duel_wins} size="xs" />
                    </div>

                    {/* Col 4 (Desktop): Duels */}
                    <div className="hidden md:flex flex-col items-center justify-center text-center">
                      <span className="text-xs font-black text-white tabular-nums inline-flex items-center gap-1">
                        <Swords size={11} className="text-rose-300" aria-hidden="true" />
                        {p.duel_wins}V
                      </span>
                      <span className="text-[10px] text-slate-400 tabular-nums">
                        {p.duels_played > 0 ? `${p.win_rate}% aprov.` : 'Sem duelos'}
                      </span>
                    </div>

                    {/* Col 5: Primary Metric + Sub-metric (Mobile + Desktop) */}
                    <div className="text-right shrink-0">
                      <div className="text-sm sm:text-base font-black text-cyan-300 tabular-nums">
                        {metric.value.toLocaleString('pt-BR')}{' '}
                        <span className="text-xs font-extrabold text-cyan-200/80">{metric.unit}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 tabular-nums flex items-center justify-end gap-1.5">
                        <span className="md:hidden" title={p.tier.name}>
                          {p.tier.emoji}
                        </span>
                        <span className="md:hidden inline-flex items-center gap-0.5 text-orange-300">
                          <Flame size={10} aria-hidden="true" /> {p.streak}d •
                        </span>
                        <span>
                          {sortBy === 'xp'
                            ? `${p.duel_wins} ${p.duel_wins === 1 ? 'vitória' : 'vitórias'}`
                            : `${p.xp.toLocaleString('pt-BR')} XP`}
                        </span>
                      </div>
                    </div>

                    {/* Col 6 (Desktop): Chevron Hint */}
                    <div className="hidden md:flex items-center justify-end text-slate-400 group-hover:text-violet-300 transition-colors">
                      <ChevronRight
                        size={16}
                        className="group-hover:translate-x-0.5 transition-transform"
                        aria-hidden="true"
                      />
                    </div>
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      )}
    </section>
  )
}

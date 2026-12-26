'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ChevronRight,
  Crown,
  Flame,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Tv,
  Users,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { FormattedCounter } from './FormattedCounter'
import {
  getFirstName,
  type RankingActorInfo,
  type RankingPlayer,
  type RankingSort,
  type RankingSummaryStats,
} from './types'

interface RankingHeroBannerProps {
  actor: RankingActorInfo
  myEntry: RankingPlayer | null
  rivalAbove: RankingPlayer | null
  summaryStats: RankingSummaryStats
  sortBy: RankingSort
  scopeLabel: string
  onOpenTiersModal: () => void
  onInspectPlayer: (player: RankingPlayer) => void
}

function getRivalGapText(
  myEntry: RankingPlayer,
  rivalAbove: RankingPlayer | null,
  sortBy: RankingSort
): string {
  if (myEntry.position === 1) {
    return '👑 Liderando o pódio! Continue somando XP para defender o 1º lugar.'
  }
  if (!rivalAbove) {
    return '⚡ Jogue Solo, Duelos ou Salas Ao Vivo para escalar o ranking!'
  }

  const rivalFirst = getFirstName(rivalAbove.display_name)
  if (sortBy === 'wins') {
    const gap = Math.max(1, (rivalAbove.duel_wins || 0) - (myEntry.duel_wins || 0) + 1)
    return `⚔️ Falta${gap === 1 ? '' : 'm'} ${gap} vitória${gap === 1 ? '' : 's'} para ultrapassar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'streak') {
    const gap = Math.max(1, (rivalAbove.streak || 0) - (myEntry.streak || 0) + 1)
    return `🔥 Falta${gap === 1 ? '' : 'm'} ${gap} dia${gap === 1 ? '' : 's'} de sequência para passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'level') {
    const gap = Math.max(1, (rivalAbove.level || 1) - (myEntry.level || 1))
    return `🎖️ Alcance o Nível ${(myEntry.level || 1) + gap} para encostar em ${rivalFirst} (#${rivalAbove.position})`
  }
  const xpGap = Math.max(1, (rivalAbove.xp || 0) - (myEntry.xp || 0) + 1)
  return `⚡ Faltam ${xpGap.toLocaleString('pt-BR')} XP para ultrapassar ${rivalFirst} (#${rivalAbove.position})`
}

export const RankingHeroBanner: React.FC<RankingHeroBannerProps> = ({
  actor,
  myEntry,
  rivalAbove,
  summaryStats,
  sortBy,
  scopeLabel,
  onOpenTiersModal,
  onInspectPlayer,
}) => {
  const router = useRouter()
  const reducedMotion = useReducedMotion()
  const linkedStudents = actor.linkedStudents || []
  const isGuardian = actor.isGuardianReadOnly
  const isStaff = actor.isStaff

  const xpToNext = myEntry
    ? Math.max(0, myEntry.level_progress.xpNextLevel - myEntry.level_progress.xpInLevel)
    : 0

  return (
    <header className="play-card rounded-2xl sm:rounded-[2rem] p-4 sm:p-7 lg:p-8 relative overflow-hidden border border-white/15">
      {/* Ambient Volumetric Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-20 w-72 h-72 rounded-full bg-amber-500/14 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-10 w-80 h-80 rounded-full bg-violet-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-1/3 w-56 h-56 rounded-full bg-cyan-500/10 blur-3xl"
      />

      <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
        {/* Left: Title + Arena KPIs */}
        <div className="space-y-4 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-black uppercase tracking-wider">
              <Sparkles size={12} className="text-amber-300" aria-hidden="true" />
              Hall dos Campeões • {scopeLabel}
            </span>
            {isGuardian && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[11px] font-extrabold">
                <Users size={12} aria-hidden="true" /> Acompanhamento Familiar
              </span>
            )}
            {isStaff && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[11px] font-extrabold">
                <ShieldCheck size={12} aria-hidden="true" /> Visão Docente
              </span>
            )}
          </div>

          <div className="flex items-start sm:items-center gap-4">
            <div className="relative shrink-0">
              <div
                aria-hidden="true"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 flex items-center justify-center shadow-[0_0_32px_rgba(251,191,36,0.45)] border border-amber-200/40"
              >
                <Trophy size={30} className="text-slate-950" strokeWidth={2.5} />
              </div>
              {!reducedMotion && (
                <span
                  aria-hidden="true"
                  className="play-crown-float absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-950 border border-amber-400/60 flex items-center justify-center shadow-md"
                >
                  <Crown size={12} className="text-amber-300" />
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-3xl sm:text-4xl font-black text-white play-display leading-tight">
                Ranking <span className="play-text-gradient">Escolar</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
                Os campeões de XP, sequência diária e duelos do Colégio Impacto. Clique em qualquer jogador para abrir seu Card 3D.
              </p>
            </div>
          </div>

          {/* School Live Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 pt-1">
            <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-white/10">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Users size={11} className="text-violet-300" aria-hidden="true" /> Competidores
              </div>
              <div className="text-lg font-black text-white mt-0.5">
                <FormattedCounter value={summaryStats.totalPlayers} />
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-cyan-400/20">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Zap size={11} className="text-cyan-300" aria-hidden="true" /> XP da Escola
              </div>
              <div className="text-lg font-black text-cyan-300 mt-0.5">
                <FormattedCounter value={summaryStats.totalSchoolXp} />
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-rose-400/20">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Swords size={11} className="text-rose-300" aria-hidden="true" /> Vitórias
              </div>
              <div className="text-lg font-black text-rose-300 mt-0.5">
                <FormattedCounter value={summaryStats.totalDuelsWon} />
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-orange-400/20">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                <Flame size={11} className="text-orange-400" aria-hidden="true" /> Recorde Atual
              </div>
              <div className="text-lg font-black text-orange-300 mt-0.5">
                <FormattedCounter
                  value={summaryStats.highestStreak}
                  suffix={summaryStats.highestStreak === 1 ? ' dia' : ' dias'}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right: Personal Spotlight HUD OR Staff Action Card */}
        {myEntry ? (
          <div className="w-full xl:w-[390px] shrink-0 rounded-3xl bg-slate-950/70 border border-violet-400/35 p-4 sm:p-5 space-y-3.5 shadow-[0_12px_40px_-16px_rgba(139,92,246,0.45)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-300">
                {isGuardian ? 'Posição do Estudante' : 'Sua Posição Atual'}
              </span>
              <button
                type="button"
                onClick={onOpenTiersModal}
                className="inline-flex items-center gap-1 text-[11px] font-black text-amber-300 hover:text-amber-200 transition-colors cursor-pointer"
              >
                <span>Ver Tiers & Níveis</span>
                <ChevronRight size={13} aria-hidden="true" />
              </button>
            </div>

            {isGuardian && linkedStudents.length > 1 && (
              <div>
                <label htmlFor="ranking-student-select" className="sr-only">
                  Selecionar estudante vinculado
                </label>
                <select
                  id="ranking-student-select"
                  value={actor.playerId}
                  onChange={e => router.push(`/impacto-play/ranking?alunoId=${encodeURIComponent(e.target.value)}`)}
                  className="w-full rounded-xl px-3 py-2 text-xs font-bold text-white cursor-pointer focus:outline-none focus:border-violet-400"
                >
                  {linkedStudents.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={() => onInspectPlayer(myEntry)}
                aria-label={`Abrir card de ${myEntry.display_name}`}
                className="relative shrink-0 cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-2xl"
              >
                <AvatarComposer
                  avatarUrl={myEntry.selected_avatar_url}
                  backgroundUrl={myEntry.selected_background_url}
                  borderUrl={myEntry.selected_border_url}
                  stickerUrls={myEntry.equipped_sticker_urls}
                  size="sm"
                  animate={false}
                />
                <span className="absolute -top-2 -left-2 px-2 py-0.5 rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-black text-[11px] shadow-md tabular-nums">
                  #{myEntry.position}
                </span>
              </button>

              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-black text-white truncate">{myEntry.display_name}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <TierBadge wins={myEntry.duel_wins} size="xs" />
                  <span className="px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-black tabular-nums">
                    Nív. {myEntry.level}
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-orange-500/15 border border-orange-400/35 text-orange-200 text-[10px] font-black inline-flex items-center gap-1 tabular-nums">
                    <Flame size={10} className="text-orange-400" aria-hidden="true" />
                    {myEntry.streak}d
                  </span>
                </div>
              </div>
            </div>

            {/* XP Progress to Next Level */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-cyan-300 tabular-nums">{myEntry.xp.toLocaleString('pt-BR')} XP total</span>
                <span className="text-slate-300 tabular-nums">
                  Faltam {xpToNext.toLocaleString('pt-BR')} XP p/ Nív. {myEntry.level + 1}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                <motion.div
                  initial={reducedMotion ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                  style={{
                    width: `${Math.max(5, myEntry.level_progress.percentage)}%`,
                    transformOrigin: 'left center',
                  }}
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-pink-500"
                />
              </div>
            </div>

            {/* Rival Gap Motivational Callout */}
            <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2 text-[11px] font-semibold text-slate-200 leading-snug">
              {getRivalGapText(myEntry, rivalAbove, sortBy)}
            </div>
          </div>
        ) : isStaff ? (
          <div className="w-full xl:w-[360px] shrink-0 rounded-3xl bg-slate-950/70 border border-violet-400/35 p-5 space-y-3.5">
            <div className="text-[10px] font-black uppercase tracking-[0.18em] text-violet-300">
              Painel Docente • Arena
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Acompanhe o engajamento de suas turmas em tempo real ou lance uma Arena Kahoot para multiplicar o XP da sala!
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/impacto-play/professor"
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-violet-600 to-pink-600 text-white text-xs font-black inline-flex items-center justify-center gap-2 hover:brightness-110 transition-all"
              >
                <Tv size={14} aria-hidden="true" /> Abrir Arena Docente
              </Link>
              <button
                type="button"
                onClick={onOpenTiersModal}
                className="py-2.5 px-3.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 text-amber-200 text-xs font-black cursor-pointer transition-colors"
              >
                Tiers & Níveis
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </header>
  )
}

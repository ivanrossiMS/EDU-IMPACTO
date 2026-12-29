'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { motion, useReducedMotion } from 'framer-motion'
import {
  CheckCircle2,
  ChevronRight,
  Crown,
  Flame,
  Gamepad2,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { FormattedCounter } from './FormattedCounter'
import {
  abbreviatePlayerName,
  getFirstName,
  getPlayerGameMatches,
  getPlayerGameWins,
  getPlayerGameXp,
  type RankingActorInfo,
  type RankingGameFilter,
  type RankingPlayer,
  type RankingSort,
  type RankingSummaryStats,
} from './types'
import { cn } from '@/lib/utils'

interface RankingHeroBannerProps {
  actor: RankingActorInfo
  myEntry: RankingPlayer | null
  rivalAbove: RankingPlayer | null
  summaryStats: RankingSummaryStats
  sortBy: RankingSort
  gameFilter: RankingGameFilter
  scopeLabel: string
  onOpenTiersModal: () => void
  onInspectPlayer: (player: RankingPlayer) => void
}

function getRivalGapText(
  myEntry: RankingPlayer,
  rivalAbove: RankingPlayer | null,
  sortBy: RankingSort,
  gameFilter: RankingGameFilter
): string {
  if (myEntry.position === 1) {
    return 'Liderando o pódio — defenda o 1º lugar!'
  }
  if (!rivalAbove) {
    return gameFilter === 'snake'
      ? 'Jogue no IMPACTO - Snake para subir no ranking!'
      : 'Jogue partidas para subir no ranking.'
  }

  const rivalFirst = getFirstName(rivalAbove.display_name)
  if (sortBy === 'kills') {
    const gap = Math.max(
      1,
      (rivalAbove.snake_stats?.eliminationsTotal || 0) -
        (myEntry.snake_stats?.eliminationsTotal || 0) +
        1
    )
    return `Falta${gap === 1 ? '' : 'm'} ${gap} abate${gap === 1 ? '' : 's'} p/ passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'mass') {
    const gap = Math.max(
      1,
      (rivalAbove.snake_stats?.bestMass || 0) - (myEntry.snake_stats?.bestMass || 0) + 1
    )
    return `Supere +${gap.toLocaleString('pt-BR')} de massa p/ passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'correct') {
    const gap = Math.max(
      1,
      (rivalAbove.quiz_stats?.correctTotal || 0) -
        (myEntry.quiz_stats?.correctTotal || 0) +
        1
    )
    return `Falta${gap === 1 ? '' : 'm'} ${gap} acerto${gap === 1 ? '' : 's'} p/ passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'accuracy') {
    const gap = Math.max(
      1,
      (rivalAbove.quiz_stats?.accuracyPct || 0) - (myEntry.quiz_stats?.accuracyPct || 0)
    )
    return gap > 0
      ? `Eleve sua precisão em +${gap}% p/ encostar em ${rivalFirst} (#${rivalAbove.position})`
      : `Mantenha a precisão e acertos p/ passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'matches') {
    const gap = Math.max(
      1,
      getPlayerGameMatches(rivalAbove, gameFilter) - getPlayerGameMatches(myEntry, gameFilter) + 1
    )
    return `Falta${gap === 1 ? '' : 'm'} ${gap} partida${gap === 1 ? '' : 's'} p/ passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'wins') {
    const gap = Math.max(
      1,
      getPlayerGameWins(rivalAbove, gameFilter) - getPlayerGameWins(myEntry, gameFilter) + 1
    )
    return `Falta${gap === 1 ? '' : 'm'} ${gap} vitória${gap === 1 ? '' : 's'} p/ passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'streak') {
    const gap = Math.max(1, (rivalAbove.streak || 0) - (myEntry.streak || 0) + 1)
    return `Falta${gap === 1 ? '' : 'm'} ${gap}d de sequência p/ passar ${rivalFirst} (#${rivalAbove.position})`
  }
  if (sortBy === 'level') {
    const gap = Math.max(1, (rivalAbove.level || 1) - (myEntry.level || 1))
    return `Alcance o Nív. ${(myEntry.level || 1) + gap} p/ encostar em ${rivalFirst} (#${rivalAbove.position})`
  }
  const xpGap = Math.max(
    1,
    getPlayerGameXp(rivalAbove, gameFilter) - getPlayerGameXp(myEntry, gameFilter) + 1
  )
  return `Faltam ${xpGap.toLocaleString('pt-BR')} XP p/ passar ${rivalFirst} (#${rivalAbove.position})`
}

export const RankingHeroBanner: React.FC<RankingHeroBannerProps> = ({
  actor,
  myEntry,
  rivalAbove,
  summaryStats,
  sortBy,
  gameFilter,
  scopeLabel,
  onOpenTiersModal,
  onInspectPlayer,
}) => {
  const router = useRouter()
  const reducedMotion = useReducedMotion()
  const { withPlayContext } = usePlayContextParams()
  const linkedStudents = actor.linkedStudents || []
  const isGuardian = actor.isGuardianReadOnly
  const isStaff = actor.isStaff

  const xpToNext = myEntry
    ? Math.max(0, myEntry.level_progress.xpNextLevel - myEntry.level_progress.xpInLevel)
    : 0

  const gameBadgeTitle =
    gameFilter === 'snake'
      ? 'IMPACTO - Snake'
      : gameFilter === 'quiz'
        ? 'Impacto - Quiz'
        : 'Todos os Jogos'

  const xpTelemetryLabel =
    gameFilter === 'snake' ? 'XP Snake' : gameFilter === 'quiz' ? 'XP Quiz' : 'XP Escola'

  const playersTelemetryLabel =
    gameFilter === 'snake' ? 'Na Arena' : gameFilter === 'quiz' ? 'No Quiz' : 'Alunos'

  const fourthKpi =
    gameFilter === 'snake'
      ? {
          value: summaryStats.totalEliminations ?? 0,
          suffix: '',
          label: 'Abates',
          icon: <Flame size={9} className="text-orange-400/80 shrink-0" aria-hidden="true" />,
        }
      : gameFilter === 'quiz'
        ? {
            value: summaryStats.totalCorrect ?? 0,
            suffix: '',
            label: 'Acertos',
            icon: <CheckCircle2 size={9} className="text-emerald-400/80 shrink-0" aria-hidden="true" />,
          }
        : {
            value: summaryStats.highestStreak,
            suffix: 'd',
            label: 'Recorde',
            icon: <Flame size={9} className="text-orange-400/80 shrink-0" aria-hidden="true" />,
          }

  const totalWinsKpi = summaryStats.totalWins ?? summaryStats.totalDuelsWon ?? 0
  const displayedMyXp = myEntry ? getPlayerGameXp(myEntry, gameFilter) : 0

  return (
    <header className="play-card rounded-2xl sm:rounded-3xl p-4 sm:p-6 relative overflow-hidden border border-white/12">
      {/* Subtle Ambient Glows */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-20 w-64 h-64 rounded-full bg-amber-500/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-10 w-72 h-72 rounded-full bg-violet-600/14 blur-3xl"
      />

      <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-4 sm:gap-6">
        {/* Left: Title + Single-Row Discreet Telemetry Strip */}
        <div className="space-y-3 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/12 border border-amber-400/30 text-amber-200/90 text-[10px] font-extrabold uppercase tracking-wider">
              <Sparkles size={11} className="text-amber-300" aria-hidden="true" />
              Hall dos Campeões • {gameBadgeTitle} • {scopeLabel}
            </span>
            {isGuardian && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cyan-500/12 border border-cyan-400/30 text-cyan-200 text-[10px] font-bold">
                <Users size={11} aria-hidden="true" /> Acompanhamento Familiar
              </span>
            )}
            {isStaff && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-500/15 border border-violet-400/30 text-violet-200 text-[10px] font-bold">
                <ShieldCheck size={11} aria-hidden="true" /> Visão Docente
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 sm:gap-3.5">
            <div className="relative shrink-0">
              <div
                aria-hidden="true"
                className="w-11 h-11 sm:w-13 sm:h-13 rounded-2xl bg-gradient-to-br from-amber-400 via-orange-500 to-rose-500 flex items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.35)] border border-amber-200/35"
              >
                <Trophy size={22} className="text-slate-950 sm:w-6 sm:h-6" strokeWidth={2.5} />
              </div>
              {!reducedMotion && (
                <span
                  aria-hidden="true"
                  className="play-crown-float absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-950 border border-amber-400/50 flex items-center justify-center"
                >
                  <Crown size={10} className="text-amber-300" />
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-xl sm:text-3xl font-black text-white play-display leading-tight text-balance">
                Ranking <span className="play-text-gradient">Escolar</span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5 max-w-xl leading-snug">
                {gameFilter === 'snake'
                  ? 'Líderes do IMPACTO - Snake em XP, vitórias, abates e massa máxima.'
                  : gameFilter === 'quiz'
                    ? 'Líderes do Impacto - Quiz em XP, vitórias competitivas e acertos.'
                    : 'Placar unificado entre Impacto - Quiz e IMPACTO - Snake. Toque para abrir o Card 3D.'}
              </p>
            </div>
          </div>

          {/* Single-Row Compact Telemetry Bar */}
          <div className="grid grid-cols-4 divide-x divide-white/[0.07] rounded-xl bg-white/[0.025] border border-white/[0.06] py-1.5 sm:max-w-xl">
            <div className="px-1.5 sm:px-3 flex flex-col items-center justify-center text-center min-w-0">
              <span className="text-xs sm:text-sm font-extrabold text-slate-100 tabular-nums leading-tight truncate max-w-full">
                <FormattedCounter value={summaryStats.totalPlayers} />
              </span>
              <span className="text-[9px] sm:text-[10px] font-medium text-slate-400 inline-flex items-center gap-1 mt-0.5 max-w-full truncate">
                <Users size={9} className="text-violet-400/80 shrink-0" aria-hidden="true" />
                <span className="truncate">{playersTelemetryLabel}</span>
              </span>
            </div>

            <div className="px-1.5 sm:px-3 flex flex-col items-center justify-center text-center min-w-0">
              <span className="text-xs sm:text-sm font-extrabold text-cyan-200/90 tabular-nums leading-tight truncate max-w-full">
                <FormattedCounter value={summaryStats.totalSchoolXp} />
              </span>
              <span className="text-[9px] sm:text-[10px] font-medium text-slate-400 inline-flex items-center gap-1 mt-0.5 max-w-full truncate">
                <Zap size={9} className="text-cyan-400/80 shrink-0" aria-hidden="true" />
                <span className="truncate">{xpTelemetryLabel}</span>
              </span>
            </div>

            <div className="px-1.5 sm:px-3 flex flex-col items-center justify-center text-center min-w-0">
              <span className="text-xs sm:text-sm font-extrabold text-rose-200/90 tabular-nums leading-tight truncate max-w-full">
                <FormattedCounter value={totalWinsKpi} />
              </span>
              <span className="text-[9px] sm:text-[10px] font-medium text-slate-400 inline-flex items-center gap-1 mt-0.5 max-w-full truncate">
                <Swords size={9} className="text-rose-400/80 shrink-0" aria-hidden="true" />
                <span className="truncate">Vitórias</span>
              </span>
            </div>

            <div className="px-1.5 sm:px-3 flex flex-col items-center justify-center text-center min-w-0">
              <span className="text-xs sm:text-sm font-extrabold text-orange-200/90 tabular-nums leading-tight truncate max-w-full">
                <FormattedCounter value={fourthKpi.value} suffix={fourthKpi.suffix} />
              </span>
              <span className="text-[9px] sm:text-[10px] font-medium text-slate-400 inline-flex items-center gap-1 mt-0.5 max-w-full truncate">
                {fourthKpi.icon}
                <span className="truncate">{fourthKpi.label}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Right: Clean, High-Craft Personal Spotlight Card */}
        {myEntry ? (
          <div className="w-full xl:w-[372px] shrink-0 rounded-2xl bg-slate-950/45 border border-white/[0.09] p-3.5 space-y-2.5">
            {/* Eyebrow header */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                {isGuardian ? 'Posição do Estudante' : 'Sua Posição'}
              </span>
              <button
                type="button"
                onClick={onOpenTiersModal}
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-300 hover:text-amber-300 transition-colors cursor-pointer"
              >
                <span>Tiers &amp; Níveis</span>
                <ChevronRight size={12} aria-hidden="true" />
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
                  onChange={e => router.push(withPlayContext('/impacto-play/ranking', e.target.value))}
                  className="w-full rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer focus:outline-none focus:border-violet-400"
                >
                  {linkedStudents.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.nome}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Main Row: Identity + Sculpted Rank Plaque */}
            <button
              type="button"
              onClick={() => onInspectPlayer(myEntry)}
              aria-label={`Abrir card de ${myEntry.display_name}`}
              className="w-full flex items-center justify-between gap-3 text-left rounded-xl p-1.5 -m-1.5 hover:bg-white/[0.04] transition-colors cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <AvatarComposer
                  avatarUrl={myEntry.selected_avatar_url}
                  backgroundUrl={myEntry.selected_background_url}
                  borderUrl={myEntry.selected_border_url}
                  stickerUrls={myEntry.equipped_sticker_urls}
                  size="xs"
                  animate={false}
                  className="w-11 h-11 rounded-xl shrink-0"
                />

                <div className="min-w-0 flex-1">
                  <div
                    className="text-sm font-bold text-white truncate group-hover:text-violet-200 transition-colors"
                    title={myEntry.display_name}
                  >
                    {abbreviatePlayerName(myEntry.display_name, 26)}
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 tabular-nums truncate">
                    <span className="inline-flex items-center gap-1 text-slate-300 font-medium">
                      <span aria-hidden="true">{myEntry.tier.emoji}</span>
                      {myEntry.tier.name}
                    </span>
                    <span aria-hidden="true" className="text-slate-600">•</span>
                    <span className="text-slate-200 font-semibold">Nív. {myEntry.level}</span>
                    <span aria-hidden="true" className="text-slate-600">•</span>
                    <span className="inline-flex items-center gap-0.5 text-orange-300/90">
                      <Flame size={10} className="text-orange-400" aria-hidden="true" />
                      {myEntry.streak}d
                    </span>
                  </div>
                </div>
              </div>

              {/* Rank Plaque */}
              <div
                className={cn(
                  'shrink-0 min-w-[56px] px-2.5 py-1.5 rounded-xl border flex flex-col items-center justify-center text-center',
                  myEntry.position === 1
                    ? 'bg-gradient-to-b from-amber-400/18 to-amber-500/[0.04] border-amber-400/35 text-amber-300'
                    : myEntry.position <= 3
                      ? 'bg-gradient-to-b from-cyan-400/15 to-cyan-500/[0.03] border-cyan-400/30 text-cyan-200'
                      : 'bg-white/[0.04] border-white/10 text-slate-200'
                )}
              >
                <span className="text-base font-black leading-none tabular-nums">
                  #{myEntry.position}
                </span>
                <span className="text-[8px] font-bold uppercase tracking-widest opacity-75 mt-1 leading-none">
                  {myEntry.position === 1 ? 'Líder' : 'Lugar'}
                </span>
              </div>
            </button>

            {/* Recessed Progress & Goal Tray */}
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.06] px-3 py-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                <span className="font-bold text-cyan-300">
                  {displayedMyXp.toLocaleString('pt-BR')} XP{' '}
                  {gameFilter === 'snake' ? 'no Snake' : gameFilter === 'quiz' ? 'no Quiz' : ''}
                </span>
                <span className="text-slate-400 truncate">
                  {xpToNext.toLocaleString('pt-BR')} XP p/ Nív. {myEntry.level + 1}
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <motion.div
                  initial={reducedMotion ? false : { scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.65, ease: 'easeOut' }}
                  style={{
                    width: `${Math.max(5, myEntry.level_progress.percentage)}%`,
                    transformOrigin: 'left center',
                  }}
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400"
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-tight flex items-center gap-1.5 pt-0.5 truncate">
                {myEntry.position === 1 ? (
                  <Crown size={11} className="text-amber-300/90 shrink-0" aria-hidden="true" />
                ) : (
                  <Zap size={11} className="text-cyan-400/80 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{getRivalGapText(myEntry, rivalAbove, sortBy, gameFilter)}</span>
              </p>
            </div>
          </div>
        ) : !isStaff && gameFilter !== 'all' ? (
          <div className="w-full xl:w-[372px] shrink-0 rounded-2xl bg-slate-950/45 border border-white/[0.09] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                Sua Posição ({gameBadgeTitle})
              </span>
              <button
                type="button"
                onClick={onOpenTiersModal}
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-300 hover:text-amber-300 transition-colors cursor-pointer"
              >
                <span>Tiers &amp; Níveis</span>
                <ChevronRight size={12} aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {isGuardian
                ? `Este estudante ainda não concluiu partidas em ${gameBadgeTitle}.`
                : `Você ainda não estreou em ${gameBadgeTitle}. Jogue sua primeira partida para entrar no placar!`}
            </p>
            {!isGuardian && (
              <Link
                href={withPlayContext(
                  gameFilter === 'snake' ? '/impacto-play/snake' : '/impacto-play/quiz',
                  actor.playerId
                )}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:brightness-110 transition"
              >
                <Gamepad2 size={14} aria-hidden="true" />
                <span>Jogar {gameBadgeTitle}</span>
              </Link>
            )}
          </div>
        ) : null}
      </div>
    </header>
  )
}

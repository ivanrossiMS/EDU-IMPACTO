'use client'

import React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { useReducedMotion } from 'framer-motion'
import {
  CheckCircle2,
  ChevronDown,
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
import type {
  RankingActorInfo,
  RankingGameFilter,
  RankingPlayer,
  RankingSort,
  RankingSummaryStats,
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

export const RankingHeroBanner: React.FC<RankingHeroBannerProps> = ({
  actor,
  myEntry,
  summaryStats,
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

  const gameBadgeTitle =
    gameFilter === 'snake'
      ? 'IMPACTO - Snake'
      : gameFilter === 'geoguess'
        ? 'Impacto - Geo'
        : gameFilter === 'quiz'
          ? 'Impacto - Quiz'
          : 'Todos os Jogos'

  const xpTelemetryLabel =
    gameFilter === 'snake'
      ? 'XP Snake'
      : gameFilter === 'geoguess'
        ? 'XP Geo'
        : gameFilter === 'quiz'
          ? 'XP Quiz'
          : 'XP Escola'

  const playersTelemetryLabel =
    gameFilter === 'snake'
      ? 'Na Arena'
      : gameFilter === 'geoguess'
        ? 'No Geo'
        : gameFilter === 'quiz'
          ? 'No Quiz'
          : 'Alunos'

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
                  : gameFilter === 'geoguess'
                    ? 'Líderes do Impacto - Geo em XP, vitórias e expedições.'
                    : gameFilter === 'quiz'
                      ? 'Líderes do Impacto - Quiz em XP, vitórias competitivas e acertos.'
                      : 'Placar unificado entre Impacto - Quiz, IMPACTO - Snake e Impacto - Geo. Toque para abrir o Card 3D.'}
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

        {/* Right: Minimalist, Ultra-Modern Personal Spotlight Card */}
        {myEntry ? (
          <section
            aria-label={isGuardian ? 'Posição do Estudante' : 'Sua Posição'}
            className="w-full xl:w-[376px] shrink-0 rounded-2xl sm:rounded-[1.35rem] bg-gradient-to-b from-slate-900/75 via-slate-950/75 to-slate-950/90 border border-white/[0.1] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_38px_-18px_rgba(0,0,0,0.8)] backdrop-blur-xl space-y-3.5 relative overflow-hidden"
          >
            {/* Subtle rank-tinted ambient accent */}
            <div
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full blur-2xl opacity-55',
                myEntry.position === 1
                  ? 'bg-amber-400/20'
                  : myEntry.position <= 3
                    ? 'bg-cyan-400/18'
                    : 'bg-violet-500/18'
              )}
            />

            {/* Header */}
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                {isGuardian ? 'Posição do Estudante' : 'Sua Posição'}
              </span>
              <button
                type="button"
                onClick={onOpenTiersModal}
                className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-300/90 hover:text-amber-300 transition-colors cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60"
              >
                <span>Tiers &amp; Níveis</span>
                <ChevronRight size={12} aria-hidden="true" />
              </button>
            </div>

            {isGuardian && linkedStudents.length > 1 && (
              <div className="relative z-10">
                <label htmlFor="ranking-student-select" className="sr-only">
                  Selecionar estudante vinculado
                </label>
                <div className="relative">
                  <select
                    id="ranking-student-select"
                    value={actor.playerId}
                    onChange={e => router.push(withPlayContext('/impacto-play/ranking', e.target.value))}
                    className="w-full appearance-none rounded-xl bg-white/[0.045] hover:bg-white/[0.07] border border-white/[0.1] px-3 pr-9 py-2 text-xs sm:text-[13px] font-semibold text-slate-100 cursor-pointer transition-colors focus:outline-none focus:border-violet-400/60 focus-visible:ring-2 focus-visible:ring-violet-400/40"
                  >
                    {linkedStudents.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
                  />
                </div>
              </div>
            )}

            {/* Main Row: Larger Avatar + Paired Level & Position Plaques */}
            <button
              type="button"
              onClick={() => onInspectPlayer(myEntry)}
              aria-label={`Abrir card 3D de ${myEntry.display_name} — Nível ${myEntry.level}, Posição #${myEntry.position}`}
              className="relative z-10 w-full flex items-stretch gap-3 sm:gap-3.5 text-left rounded-2xl p-1 -m-1 hover:bg-white/[0.025] active:scale-[0.99] transition-all cursor-pointer group focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              {/* Larger Avatar */}
              <div className="relative shrink-0 flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className={cn(
                    'pointer-events-none absolute inset-1 rounded-3xl blur-md opacity-45 group-hover:opacity-75 transition-opacity duration-300',
                    myEntry.position === 1
                      ? 'bg-amber-400/35'
                      : myEntry.position <= 3
                        ? 'bg-cyan-400/30'
                        : 'bg-violet-500/30'
                  )}
                />
                <AvatarComposer
                  avatarUrl={myEntry.selected_avatar_url}
                  backgroundUrl={myEntry.selected_background_url}
                  borderUrl={myEntry.selected_border_url}
                  stickerUrls={myEntry.equipped_sticker_urls}
                  size="sm"
                  animate={false}
                  className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl sm:rounded-3xl ring-1 ring-white/20 group-hover:ring-violet-300/45 transition-all duration-300 group-hover:scale-[1.03]"
                />
              </div>

              {/* Level + Position Side-by-Side Bento Tiles */}
              <div className="flex-1 min-w-0 grid grid-cols-2 gap-2.5">
                {/* Nível */}
                <div className="relative rounded-2xl bg-white/[0.035] border border-white/[0.08] group-hover:border-white/[0.14] px-2.5 py-2.5 flex flex-col items-center justify-center text-center transition-colors overflow-hidden">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-violet-400/55 to-transparent"
                  />
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-violet-300/85 leading-none">
                    Nível
                  </span>
                  <span className="mt-2 text-2xl sm:text-[28px] font-black text-white leading-none tabular-nums play-display">
                    {myEntry.level}
                  </span>
                </div>

                {/* Posição */}
                <div
                  className={cn(
                    'relative rounded-2xl border px-2.5 py-2.5 flex flex-col items-center justify-center text-center transition-colors overflow-hidden',
                    myEntry.position === 1
                      ? 'bg-gradient-to-b from-amber-400/18 via-amber-500/[0.06] to-amber-500/[0.02] border-amber-400/35 text-amber-300'
                      : myEntry.position <= 3
                        ? 'bg-gradient-to-b from-cyan-400/16 via-cyan-500/[0.05] to-cyan-500/[0.02] border-cyan-400/30 text-cyan-200'
                        : 'bg-white/[0.035] border-white/[0.09] group-hover:border-white/[0.15] text-slate-100'
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent to-transparent',
                      myEntry.position === 1
                        ? 'via-amber-300/75'
                        : myEntry.position <= 3
                          ? 'via-cyan-300/70'
                          : 'via-white/35'
                    )}
                  />
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] opacity-75 leading-none">
                    {myEntry.position === 1 ? 'Líder' : 'Posição'}
                  </span>
                  <span className="mt-2 text-2xl sm:text-[28px] font-black leading-none tabular-nums play-display">
                    #{myEntry.position}
                  </span>
                </div>
              </div>
            </button>
          </section>
        ) : !isStaff && gameFilter !== 'all' ? (
          <div className="w-full xl:w-[376px] shrink-0 rounded-2xl sm:rounded-[1.35rem] bg-slate-950/55 border border-white/[0.09] p-4 space-y-3">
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

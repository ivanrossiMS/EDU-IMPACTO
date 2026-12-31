'use client'

import React from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Award,
  ChevronRight,
  Coins,
  Crown,
  Flame,
  Gamepad2,
  Gift,
  History,
  Palette,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Trophy,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { GeoGuessGameIcon, QuizGameIcon, SnakeGameIcon } from '@/components/impacto-play/hub/GamePortalIcons'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { getTierByWins, getTotalCompetitiveWins } from '@/lib/impacto-play/types'
import {
  ALL_SNAKE_SKILL_COMBO_IDS,
  SNAKE_HATS,
  SNAKE_HEADS,
  SNAKE_SKINS,
  SNAKE_SKILL_COMBOS,
  SNAKE_TRAILS,
  type SnakeCosmeticsSelection,
} from '@/lib/impacto-play/snake/types'
import { getMissionProgressState, getMissionTypeMeta } from '@/lib/impacto-play/missionUtils'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface MultiGameHubViewProps {
  profile: any
  levelProgress: {
    level: number
    xpInLevel: number
    xpNextLevel: number
    percentage: number
  }
  tierInfo: any
  turmaDisplay: string
  missions: any[]
  achievements: any[]
  snakeStats: any
  geoguessStats?: any
  quizStats: any
  snakeCosmetics?: SnakeCosmeticsSelection | null
  unlockedSnakeCosmeticsCount?: number
  openQuizRoomsCount?: number
  snakeEnabled?: boolean
  geoguessEnabled?: boolean
  openGeoGuessRoomsCount?: number
  snakeModesCount?: number
  snakePowersCount?: number
  geoguessModesCount?: number
  geoguessPowersCount?: number
  activeEvent?: any
  claimingMissionId: string | null
  claimingAllMissions: boolean
  onClaimMission: (missionId: string) => void
  onClaimAllMissions: () => void
  onOpenTiersModal: () => void
  withAlunoParam: (href: string) => string
}

export const MultiGameHubView: React.FC<MultiGameHubViewProps> = ({
  profile,
  levelProgress,
  tierInfo,
  turmaDisplay,
  missions,
  achievements,
  snakeStats,
  geoguessStats,
  quizStats,
  snakeCosmetics,
  unlockedSnakeCosmeticsCount = 6,
  openQuizRoomsCount = 0,
  snakeEnabled = true,
  geoguessEnabled = true,
  openGeoGuessRoomsCount = 0,
  snakeModesCount = 7,
  snakePowersCount = 19,
  geoguessModesCount = 16,
  geoguessPowersCount = 16,
  activeEvent,
  claimingMissionId,
  claimingAllMissions,
  onClaimMission,
  onClaimAllMissions,
  onOpenTiersModal,
  withAlunoParam,
}) => {
  const reducedMotion = useReducedMotion()

  const firstName = String(profile?.display_name || 'Estudante').split(' ')[0]
  const resolvedTier =
    tierInfo?.tier ||
    getTierByWins(getTotalCompetitiveWins(profile?.duel_wins, snakeStats?.wins)).tier
  const xpPct = Math.min(100, Math.max(4, Number(levelProgress?.percentage || 0)))
  const xpRemaining = Math.max(0, Number(levelProgress?.xpNextLevel || 0) - Number(levelProgress?.xpInLevel || 0))

  const unlockedAchievements = achievements.filter((a: any) => Boolean(a.unlocked))
  const lockedProgressAchievements = [...achievements]
    .filter((a: any) => !a.unlocked && Number(a.progress_pct || 0) > 0)
    .sort((a: any, b: any) => Number(b.progress_pct || 0) - Number(a.progress_pct || 0))
  const achievementsPct =
    achievements.length > 0 ? Math.round((unlockedAchievements.length / achievements.length) * 100) : 0

  const claimableMissions = missions.filter((m: any) => getMissionProgressState(m).claimable)
  const highlightedMissions = [...missions]
    .sort((a: any, b: any) => {
      const sa = getMissionProgressState(a)
      const sb = getMissionProgressState(b)
      const rankA = sa.claimed ? 2 : sa.claimable ? 0 : 1
      const rankB = sb.claimed ? 2 : sb.claimable ? 0 : 1
      if (rankA !== rankB) return rankA - rankB
      return sb.pct - sa.pct
    })
    .slice(0, 4)

  const quizMatchesTotal = Number(quizStats?.matchesPlayed ?? profile?.duels_played ?? 0)
  const quizWinsTotal = Number(quizStats?.wins ?? profile?.duel_wins ?? 0)
  const quizWinRate = Number(
    quizStats?.winRate ??
      (quizMatchesTotal > 0 ? Math.round((quizWinsTotal / Math.max(1, quizMatchesTotal)) * 100) : 0)
  )

  const snakeMatchesTotal = Number(snakeStats?.matchesPlayed || 0)
  const snakeWinsTotal = Number(snakeStats?.wins || 0)
  const snakeKillsTotal = Number(snakeStats?.eliminationsTotal || 0)
  const snakeBestMass = Number(snakeStats?.bestMass || 0)
  const snakeBestWidth = Number(snakeStats?.bestWidthScale || 1)

  const totalCombinedMatches = quizMatchesTotal + snakeMatchesTotal
  const totalCombinedWins = quizWinsTotal + snakeWinsTotal

  const activeSkin =
    SNAKE_SKINS.find(s => s.id === (snakeCosmetics?.skinId || profile?.selected_snake_skin_id)) || SNAKE_SKINS[0]
  const activeHead =
    SNAKE_HEADS.find(h => h.id === (snakeCosmetics?.headId || profile?.selected_snake_head_id)) || SNAKE_HEADS[0]
  const activeHat =
    SNAKE_HATS.find(h => h.id === (snakeCosmetics?.hatId || profile?.selected_snake_hat_id)) || SNAKE_HATS[0]
  const activeTrail =
    SNAKE_TRAILS.find(t => t.id === (snakeCosmetics?.trailId || profile?.selected_snake_trail_id)) || SNAKE_TRAILS[0]

  const totalSnakeCosmetics = SNAKE_SKINS.length + SNAKE_HEADS.length + SNAKE_HATS.length + SNAKE_TRAILS.length
  const equippedStickersCount = Array.isArray(profile?.equipped_sticker_urls) ? profile.equipped_sticker_urls.length : 0
  const equippedPassivesCount = Array.isArray(profile?.equipped_passive_powers) ? profile.equipped_passive_powers.length : 0

  return (
    <div className="space-y-6 sm:space-y-8 pb-6">
      {/* Evento Escolar Global Ativo */}
      {activeEvent && (
        <div className="play-card rounded-2xl px-5 py-3 border border-amber-400/50 bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-violet-500/15 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles size={18} className="text-amber-300 shrink-0" aria-hidden="true" />
            <span className="text-xs sm:text-sm font-black text-white truncate">
              Evento Ativo: <span className="text-amber-200">{activeEvent.name}</span>
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs font-black whitespace-nowrap shrink-0">
            {activeEvent.xpBonusPct !== 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200">
                {activeEvent.xpBonusPct > 0 ? `+${activeEvent.xpBonusPct}%` : `${activeEvent.xpBonusPct}%`} XP
              </span>
            )}
            {activeEvent.coinsBonusPct !== 0 && (
              <span className="px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200">
                {activeEvent.coinsBonusPct > 0 ? `+${activeEvent.coinsBonusPct}%` : `${activeEvent.coinsBonusPct}%`} Moedas
              </span>
            )}
          </div>
        </div>
      )}

      {/* 1. PERFIL GLOBAL DO ESTUDANTE (Avatar, Nível, Moedas, XP, Personalização — SEM misturar jogos!) */}
      <motion.section
        initial={reducedMotion ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32, ease: 'easeOut' }}
        className="play-card play-hub-hero rounded-3xl sm:rounded-[2rem] p-5 sm:p-7 relative overflow-hidden border border-white/15"
      >
        <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-30" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 w-80 h-80 rounded-full bg-violet-600/22 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-28 right-0 w-80 h-80 rounded-full bg-cyan-500/18 blur-3xl"
        />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Esquerda: Palco Interativo do Avatar Capivara + Dados Pessoais */}
          <div className="lg:col-span-5 flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-5 text-center sm:text-left lg:text-center xl:text-left">
            <div className="relative shrink-0">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 rounded-full bg-gradient-to-tr from-violet-500/30 via-cyan-400/20 to-amber-400/25 blur-xl"
              />
              <AvatarComposer
                avatarUrl={profile.selected_avatar_url}
                backgroundUrl={profile.selected_background_url}
                borderUrl={profile.selected_border_url}
                stickerUrls={profile.equipped_sticker_urls || []}
                passivePowerIds={profile.equipped_passive_powers || []}
                size="xl"
                isFloating={!reducedMotion}
                interactiveGlow
                className="relative"
              />
              <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 text-slate-950 text-xs font-black px-3 py-0.5 shadow-lg border border-slate-950 whitespace-nowrap">
                Nível {levelProgress.level}
              </span>
            </div>

            <div className="space-y-3 min-w-0 flex-1">
              <div className="space-y-0.5">
                <h1 className="text-2xl sm:text-3xl font-black text-white play-display tracking-tight truncate">
                  Olá, {firstName}!
                </h1>
                <p className="text-[11px] sm:text-xs font-medium tracking-wide text-slate-400 truncate">
                  {turmaDisplay}
                </p>
              </div>

              <div className="flex justify-center sm:justify-start lg:justify-center xl:justify-start">
                <div className="inline-flex items-center rounded-full bg-white/[0.045] backdrop-blur-md border border-white/[0.11] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] p-0.5 max-w-full">
                  <button
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      onOpenTiersModal()
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-white/[0.08] transition cursor-pointer whitespace-nowrap"
                    title="Ver todas as patentes e recompensas"
                  >
                    <span aria-hidden="true">{resolvedTier.emoji}</span>
                    <span className={resolvedTier.text}>{resolvedTier.name}</span>
                  </button>
                  <span aria-hidden="true" className="w-px h-3.5 bg-white/12 shrink-0" />
                  <Link
                    href={withAlunoParam('/impacto-play/avatar')}
                    onClick={() => playSfx.click()}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold text-slate-200 hover:text-white hover:bg-white/[0.08] transition whitespace-nowrap"
                  >
                    <Palette size={11} className="text-violet-300/85 shrink-0" aria-hidden="true" />
                    <span>Personalizar Avatar</span>
                    <ChevronRight size={11} className="text-slate-400 shrink-0" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {/* Direita: Nível, Barra de XP & Economia Unificada */}
          <div className="lg:col-span-7 space-y-4">
            {/* Progresso de Nível Global */}
            <div className="rounded-2xl bg-slate-950/65 border border-white/12 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Crown size={17} className="text-amber-300" aria-hidden="true" />
                  <span className="text-sm font-black text-white">
                    Nível {levelProgress.level} →{' '}
                    <span className="text-cyan-300">Nível {levelProgress.level + 1}</span>
                  </span>
                </div>
                <span className="text-xs font-bold text-slate-300 tabular-nums">
                  {xpRemaining.toLocaleString('pt-BR')} XP restantes
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-amber-300 transition-all duration-500"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 tabular-nums">
                <span>
                  {(levelProgress.xpInLevel || 0).toLocaleString('pt-BR')} /{' '}
                  {(levelProgress.xpNextLevel || 0).toLocaleString('pt-BR')} XP no nível atual
                </span>
                <span className="text-amber-300 font-black">{xpPct}%</span>
              </div>
            </div>

            {/* 4 KPIs Compartilhados da Conta — barra única discreta em 1 linha */}
            <div className="grid grid-cols-4 divide-x divide-white/[0.08] rounded-2xl bg-slate-950/55 backdrop-blur-md border border-white/[0.10] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] py-2.5 px-1 sm:px-2">
              <div className="flex flex-col items-center justify-center px-1 sm:px-2.5 min-w-0 text-center">
                <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-black text-white tabular-nums">
                  <Zap size={11} className="text-cyan-400/85 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    <FormattedCounter value={Number(profile.xp || 0)} />
                  </span>
                </div>
                <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide sm:tracking-wider text-slate-400 mt-0.5 truncate max-w-full">
                  XP
                </span>
              </div>

              <div className="flex flex-col items-center justify-center px-1 sm:px-2.5 min-w-0 text-center">
                <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-black text-amber-200 tabular-nums">
                  <Coins size={11} className="text-amber-400/85 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    <FormattedCounter value={Number(profile.coins || 0)} />
                  </span>
                </div>
                <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide sm:tracking-wider text-slate-400 mt-0.5 truncate max-w-full">
                  Moedas
                </span>
              </div>

              <div className="flex flex-col items-center justify-center px-1 sm:px-2.5 min-w-0 text-center">
                <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-black text-orange-200 tabular-nums">
                  <Flame size={11} className="text-orange-400/85 shrink-0" aria-hidden="true" />
                  <span>{profile.streak || 0}d</span>
                </div>
                <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide sm:tracking-wider text-slate-400 mt-0.5 truncate max-w-full">
                  Ofensiva
                </span>
              </div>

              <div className="flex flex-col items-center justify-center px-1 sm:px-2.5 min-w-0 text-center">
                <div className="inline-flex items-center gap-1 text-xs sm:text-sm font-black text-emerald-200 tabular-nums">
                  <Trophy size={11} className="text-emerald-400/85 shrink-0" aria-hidden="true" />
                  <span>
                    {unlockedAchievements.length}/{achievements.length}
                  </span>
                </div>
                <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-wide sm:tracking-wider text-slate-400 mt-0.5 truncate max-w-full">
                  Conquistas
                </span>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. SEÇÃO DE JOGOS SEPARADOS (Cada jogo tem seu próprio link puro — zero mistura!) */}
      <section aria-labelledby="hub-games-title" className="space-y-3.5">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300">
              Universo Impacto Play
            </span>
            <h2 id="hub-games-title" className="text-xl sm:text-2xl font-black text-white play-display">
              Escolha Seu Jogo
            </h2>
          </div>
          <p className="text-xs text-slate-400">
            Cada jogo abre sua própria arena dedicada, mantendo sua conta e recompensas unificadas.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
          {/* PORTAL 1: IMPACTO - QUIZ */}
          <Link
            href={withAlunoParam('/impacto-play/quiz')}
            onClick={() => playSfx.click()}
            className="group play-card rounded-3xl p-5 xl:p-6 border border-violet-400/35 hover:border-violet-300/75 bg-gradient-to-br from-violet-600/20 via-indigo-950/45 to-slate-950 flex flex-col justify-between gap-5 relative overflow-hidden transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_48px_-14px_rgba(139,92,246,0.48)]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-violet-500/20 blur-3xl group-hover:bg-violet-400/30 transition-colors"
            />
            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="inline-flex items-center min-w-0 truncate whitespace-nowrap rounded-full bg-violet-500/25 border border-violet-400/45 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-violet-200">
                  Conhecimento & Estratégia
                </span>
                {openQuizRoomsCount > 0 && (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-emerald-500/20 border border-emerald-400/45 px-2.5 py-0.5 text-[10px] font-black text-emerald-200">
                    {openQuizRoomsCount} {openQuizRoomsCount === 1 ? 'sala' : 'salas'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4">
                <QuizGameIcon size="lg" />
                <div className="min-w-0">
                  <h3 className="text-2xl font-black text-white play-display">Impacto - Quiz</h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-0.5">
                    Desafios adaptativos por disciplina, Arena Kahoot ao vivo com a turma e Duelos 1v1 com poderes táticos.
                  </p>
                </div>
              </div>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] backdrop-blur-md border border-violet-300/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] px-2.5 py-1 text-[11px] font-bold text-slate-200 tabular-nums whitespace-nowrap">
                  <Gamepad2 size={11} className="text-violet-300/80 shrink-0" aria-hidden="true" />
                  <span>
                    {quizMatchesTotal} {quizMatchesTotal === 1 ? 'partida' : 'partidas'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] backdrop-blur-md border border-amber-300/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] px-2.5 py-1 text-[11px] font-bold text-slate-200 tabular-nums whitespace-nowrap">
                  <Trophy size={11} className="text-amber-300/80 shrink-0" aria-hidden="true" />
                  <span>
                    {quizWinsTotal} {quizWinsTotal === 1 ? 'vitória' : 'vitórias'}
                  </span>
                </span>
              </div>
              <span className="ml-auto inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-500 to-indigo-600 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-black text-white shadow-lg group-hover:brightness-110 transition">
                Entrar no Impacto - Quiz <ChevronRight size={16} aria-hidden="true" />
              </span>
            </div>
          </Link>

          {/* PORTAL 2: IMPACTO - SNAKE */}
          <Link
            href={withAlunoParam('/impacto-play/snake')}
            onClick={() => playSfx.click()}
            className={cn(
              'group play-card rounded-3xl p-5 xl:p-6 border flex flex-col justify-between gap-5 relative overflow-hidden transition-all',
              snakeEnabled
                ? 'border-emerald-400/35 hover:border-emerald-300/80 bg-gradient-to-br from-emerald-500/20 via-cyan-950/40 to-slate-950 hover:-translate-y-0.5 hover:shadow-[0_18px_48px_-14px_rgba(16,185,129,0.45)]'
                : 'border-white/15 bg-slate-950/75 opacity-80'
            )}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-emerald-500/20 blur-3xl group-hover:bg-cyan-400/30 transition-colors"
            />
            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="inline-flex items-center min-w-0 truncate whitespace-nowrap rounded-full bg-emerald-500/25 border border-emerald-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-emerald-200">
                  Arena Arcade
                </span>
                {!snakeEnabled ? (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-rose-500/20 border border-rose-400/45 px-2.5 py-0.5 text-[10px] font-black text-rose-200">
                    Pausado
                  </span>
                ) : (
                  <span className="hidden sm:inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-cyan-500/20 border border-cyan-400/40 px-2.5 py-0.5 text-[10px] font-black text-cyan-200">
                    {snakeModesCount} {snakeModesCount === 1 ? 'Modo' : 'Modos'}
                    {snakePowersCount > 0
                      ? ` · ${snakePowersCount} ${snakePowersCount === 1 ? 'Poder' : 'Poderes'}`
                      : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4">
                <SnakeGameIcon size="lg" />
                <div className="min-w-0">
                  <h3 className="text-2xl font-black text-white play-display">IMPACTO - Snake</h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-0.5">
                    Batalha arcade em alta velocidade: cresça em largura e comprimento, troque cabeças e skins e conquiste abates.
                  </p>
                </div>
              </div>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] backdrop-blur-md border border-emerald-300/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] px-2.5 py-1 text-[11px] font-bold text-slate-200 tabular-nums whitespace-nowrap">
                  <Trophy size={11} className="text-emerald-300/80 shrink-0" aria-hidden="true" />
                  <span>
                    {snakeWinsTotal} {snakeWinsTotal === 1 ? 'vitória' : 'vitórias'}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] backdrop-blur-md border border-cyan-300/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] px-2.5 py-1 text-[11px] font-bold text-slate-200 tabular-nums whitespace-nowrap">
                  <Swords size={11} className="text-cyan-300/80 shrink-0" aria-hidden="true" />
                  <span>
                    {snakeKillsTotal} {snakeKillsTotal === 1 ? 'abate' : 'abates'}
                  </span>
                </span>
              </div>
              <span className="ml-auto inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 via-cyan-500 to-blue-600 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-black text-white shadow-lg group-hover:brightness-110 transition">
                Entrar no IMPACTO - Snake <ChevronRight size={16} aria-hidden="true" />
              </span>
            </div>
          </Link>

          {/* PORTAL 3: IMPACTO - GEO */}
          <Link
            href={withAlunoParam('/impacto-play/geo')}
            onClick={() => playSfx.click()}
            className={cn(
              'group play-card rounded-3xl p-5 xl:p-6 border flex flex-col justify-between gap-5 relative overflow-hidden transition-all',
              geoguessEnabled
                ? 'border-cyan-400/35 hover:border-cyan-300/80 bg-gradient-to-br from-cyan-500/20 via-sky-950/45 to-slate-950 hover:-translate-y-0.5 hover:shadow-[0_18px_48px_-14px_rgba(6,182,212,0.48)]'
                : 'border-white/15 bg-slate-950/75 opacity-80'
            )}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -right-16 w-48 h-48 rounded-full bg-cyan-500/20 blur-3xl group-hover:bg-amber-400/25 transition-colors"
            />
            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between gap-1.5 min-w-0">
                <span className="inline-flex items-center min-w-0 truncate whitespace-nowrap rounded-full bg-cyan-500/25 border border-cyan-400/50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-cyan-200">
                  Exploração 3D
                </span>
                {!geoguessEnabled ? (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-rose-500/20 border border-rose-400/45 px-2.5 py-0.5 text-[10px] font-black text-rose-200">
                    Pausado
                  </span>
                ) : openGeoGuessRoomsCount > 0 ? (
                  <span className="inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-emerald-500/20 border border-emerald-400/45 px-2.5 py-0.5 text-[10px] font-black text-emerald-200">
                    {openGeoGuessRoomsCount} {openGeoGuessRoomsCount === 1 ? 'sala' : 'salas'}
                  </span>
                ) : (
                  <span className="hidden sm:inline-flex items-center shrink-0 whitespace-nowrap rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-200">
                    {geoguessModesCount} {geoguessModesCount === 1 ? 'Modo' : 'Modos'}
                    {geoguessPowersCount > 0
                      ? ` · ${geoguessPowersCount} ${geoguessPowersCount === 1 ? 'Poder' : 'Poderes'}`
                      : ''}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4">
                <GeoGuessGameIcon size="lg" />
                <div className="min-w-0">
                  <h3 className="text-2xl font-black text-white play-display">Impacto - Geo</h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mt-0.5">
                    Globo 3D, destinos reais verificados, mapas interativos, poderes, passaporte virtual e torneios interclasses.
                  </p>
                </div>
              </div>
            </div>

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] backdrop-blur-md border border-cyan-300/20 px-2.5 py-1 text-[11px] font-bold text-slate-200 tabular-nums whitespace-nowrap">
                  🌍 {Number(geoguessStats?.countriesCount || 0)} países
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.05] backdrop-blur-md border border-amber-300/20 px-2.5 py-1 text-[11px] font-bold text-slate-200 tabular-nums whitespace-nowrap">
                  <Trophy size={11} className="text-amber-300/80 shrink-0" aria-hidden="true" />
                  <span>{Number(geoguessStats?.wins || 0)} vitórias</span>
                </span>
              </div>
              <span className="ml-auto inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm font-black text-slate-950 shadow-lg group-hover:brightness-110 transition">
                Explorar o Mundo <ChevronRight size={16} aria-hidden="true" />
              </span>
            </div>
          </Link>
        </div>
      </section>

      {/* 3. ESTATÍSTICAS E RESUMO DO ALUNO (Dados Consolidados + Resumos Separados por Jogo) */}
      <section aria-labelledby="hub-stats-title" className="play-card rounded-3xl p-5 sm:p-6 border border-white/12 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="hub-stats-title" className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2">
              <TrendingUp size={18} className="text-cyan-300" aria-hidden="true" /> Resumo & Estatísticas do Aluno
            </h2>
            <p className="text-xs text-slate-400">
              Desempenho geral da conta e métricas individuais organizadas por jogo.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={withAlunoParam('/impacto-play/historico')}
              onClick={() => playSfx.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-3 py-1.5 text-xs font-black text-cyan-200 transition"
            >
              <History size={13} aria-hidden="true" /> Histórico Completo
            </Link>
            <Link
              href={withAlunoParam('/impacto-play/ranking')}
              onClick={() => playSfx.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/35 px-3 py-1.5 text-xs font-black text-amber-200 transition"
            >
              <Crown size={13} aria-hidden="true" /> Ranking Escolar
            </Link>
          </div>
        </div>

        {/* Bloco Global */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="play-subcard rounded-2xl p-3.5 text-center border border-white/10">
            <div className="text-[11px] font-bold text-slate-400">Partidas na Conta</div>
            <div className="text-xl font-black text-white tabular-nums mt-0.5">{totalCombinedMatches}</div>
          </div>
          <div className="play-subcard rounded-2xl p-3.5 text-center border border-white/10">
            <div className="text-[11px] font-bold text-slate-400">Vitórias Totais</div>
            <div className="text-xl font-black text-emerald-300 tabular-nums mt-0.5">{totalCombinedWins}</div>
          </div>
          <div className="play-subcard rounded-2xl p-3.5 text-center border border-white/10">
            <div className="text-[11px] font-bold text-slate-400">Recorde Ofensiva</div>
            <div className="text-xl font-black text-orange-300 tabular-nums mt-0.5">
              {Math.max(Number(profile.streak || 0), Number(profile.best_streak || 0))} dias
            </div>
          </div>
          <div className="play-subcard rounded-2xl p-3.5 text-center border border-white/10">
            <div className="text-[11px] font-bold text-slate-400">Progresso Troféus</div>
            <div className="text-xl font-black text-amber-300 tabular-nums mt-0.5">{achievementsPct}%</div>
          </div>
        </div>

        {/* Resumos Individuais Separados por Jogo */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Resumo Quiz */}
          <div className="rounded-2xl bg-slate-950/65 border border-violet-400/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-violet-200 flex items-center gap-1.5">
                ⚡ Resumo · Impacto - Quiz
              </span>
              <Link
                href={withAlunoParam('/impacto-play/historico?game=quiz')}
                className="text-[11px] font-bold text-violet-300 hover:text-violet-200"
              >
                Histórico Quiz →
              </Link>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Partidas</div>
                <div className="text-sm font-black text-white tabular-nums">{quizMatchesTotal}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Vitórias</div>
                <div className="text-sm font-black text-emerald-300 tabular-nums">{quizWinsTotal}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Aproveit.</div>
                <div className="text-sm font-black text-cyan-300 tabular-nums">{quizWinRate}%</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Patente</div>
                <div className="text-sm font-black text-amber-200 truncate">
                  {tierInfo?.tier?.emoji || '🥉'} {tierInfo?.tier?.name || 'Bronze'}
                </div>
              </div>
            </div>
          </div>

          {/* Resumo Snake */}
          <div className="rounded-2xl bg-slate-950/65 border border-emerald-400/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-emerald-200 flex items-center gap-1.5">
                🐍 Resumo · IMPACTO - Snake
              </span>
              <Link
                href={withAlunoParam('/impacto-play/historico?game=snake')}
                className="text-[11px] font-bold text-emerald-300 hover:text-emerald-200"
              >
                Histórico Snake →
              </Link>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Partidas</div>
                <div className="text-sm font-black text-white tabular-nums">{snakeMatchesTotal}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Abates</div>
                <div className="text-sm font-black text-rose-300 tabular-nums">{snakeKillsTotal}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Maior Massa</div>
                <div className="text-sm font-black text-cyan-300 tabular-nums">{snakeBestMass}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Largura Máx.</div>
                <div className="text-sm font-black text-violet-300 tabular-nums">{snakeBestWidth.toFixed(1)}×</div>
              </div>
            </div>
            {(() => {
              const comboCounts =
                snakeStats?.extraStats?.comboMasterCounts &&
                typeof snakeStats.extraStats.comboMasterCounts === 'object'
                  ? snakeStats.extraStats.comboMasterCounts
                  : {}
              const comboTotal = Number(snakeStats?.extraStats?.comboMasterTotal || 0)
              const comboBonus = Number(snakeStats?.extraStats?.comboMasterBonusScore || 0)
              return (
                <div className="rounded-xl bg-white/[0.03] border border-amber-400/20 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-wider">
                    <span className="text-amber-200">⚡ COMBO MASTER</span>
                    <span className="text-slate-300 tabular-nums">
                      {comboTotal} combos {comboBonus > 0 ? `· +${comboBonus.toLocaleString('pt-BR')} pts` : ''}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_SNAKE_SKILL_COMBO_IDS.map(cid => {
                      const def = SNAKE_SKILL_COMBOS[cid]
                      const count = Number(comboCounts[cid] || 0)
                      return (
                        <span
                          key={cid}
                          title={`${def.name} — ${def.description}`}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold border tabular-nums',
                            count > 0
                              ? 'bg-slate-900/90 text-white border-amber-400/35'
                              : 'bg-slate-950/50 text-slate-500 border-white/8'
                          )}
                        >
                          <span>{def.icon}</span>
                          <span className="hidden sm:inline">{def.name}</span>
                          <span className={count > 0 ? 'text-amber-300 font-black' : 'text-slate-600'}>
                            {count}
                          </span>
                        </span>
                      )
                    })}
                  </div>
                </div>
              )
            })()}
          </div>

          {/* Resumo GeoGuess */}
          <div className="rounded-2xl bg-slate-950/65 border border-sky-400/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-black text-sky-200 flex items-center gap-1.5">
                🌍 Resumo · Impacto - Geo
              </span>
              <Link
                href={withAlunoParam('/impacto-play/historico?game=geo')}
                className="text-[11px] font-bold text-sky-300 hover:text-sky-200"
              >
                Histórico Geo →
              </Link>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Partidas</div>
                <div className="text-sm font-black text-white tabular-nums">{Number(geoguessStats?.matchesPlayed || 0)}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Vitórias</div>
                <div className="text-sm font-black text-emerald-300 tabular-nums">{Number(geoguessStats?.wins || 0)}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Países</div>
                <div className="text-sm font-black text-cyan-300 tabular-nums">{Number(geoguessStats?.countriesCount || 0)}</div>
              </div>
              <div className="rounded-xl bg-white/[0.04] p-2">
                <div className="text-[10px] text-slate-400 font-bold">Geo XP</div>
                <div className="text-sm font-black text-amber-200 tabular-nums">{Number(geoguessStats?.geoXp || 0).toLocaleString('pt-BR')}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. PERSONALIZAÇÃO & COLEÇÃO DO ESTUDANTE */}
      <section aria-labelledby="hub-custom-title" className="play-card rounded-3xl p-5 sm:p-6 border border-white/12 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="hub-custom-title" className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2">
              <Palette size={18} className="text-pink-300" aria-hidden="true" /> Minha Personalização
            </h2>
            <p className="text-xs text-slate-400">
              Visual equipado no seu perfil e coleção desbloqueada com moedas compartilhadas.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Estúdio Capivara */}
          <div className="rounded-2xl bg-slate-950/65 border border-pink-400/25 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <AvatarComposer
                avatarUrl={profile.selected_avatar_url}
                backgroundUrl={profile.selected_background_url}
                borderUrl={profile.selected_border_url}
                stickerUrls={profile.equipped_sticker_urls || []}
                size="md"
                animate={false}
                className="shrink-0"
              />
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-black text-pink-200 uppercase tracking-wider">Estúdio Capivara</div>
                <div className="text-sm font-black text-white truncate">Avatar Principal da Conta</div>
                <p className="text-[11px] text-slate-300">
                  {equippedStickersCount} sticker(s) • {equippedPassivesCount} poder(es) passivo(s)
                </p>
              </div>
            </div>
            <Link
              href={withAlunoParam('/impacto-play/avatar')}
              onClick={() => playSfx.click()}
              className="rounded-xl bg-pink-500/20 hover:bg-pink-500/32 border border-pink-400/45 px-3.5 py-2 text-xs font-black text-pink-100 shrink-0 transition"
            >
              Personalizar →
            </Link>
          </div>

          {/* Visual Snake Equipado */}
          <div className="rounded-2xl bg-slate-950/65 border border-cyan-400/25 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div
                className="w-14 h-14 rounded-2xl border border-white/25 flex items-center justify-center text-2xl shadow-lg shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${activeSkin.c1}, ${activeSkin.c2}, ${activeSkin.c3})`,
                }}
              >
                {activeHead.emoji}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-black text-cyan-200 uppercase tracking-wider">Visual IMPACTO Snake</div>
                <div className="text-sm font-black text-white truncate">
                  {activeSkin.name} · {activeHead.name}
                </div>
                <p className="text-[11px] text-slate-300 truncate">
                  {activeHat.emoji} {activeHat.name} • {activeTrail.emoji} {activeTrail.name} ({unlockedSnakeCosmeticsCount}/{totalSnakeCosmetics})
                </p>
              </div>
            </div>
            <Link
              href={withAlunoParam('/impacto-play/snake?tab=personalizar')}
              onClick={() => playSfx.click()}
              className="rounded-xl bg-cyan-500/20 hover:bg-cyan-500/32 border border-cyan-400/45 px-3.5 py-2 text-xs font-black text-cyan-100 shrink-0 transition"
            >
              Garagem →
            </Link>
          </div>

          {/* Explorador GeoGuess */}
          <div className="rounded-2xl bg-slate-950/65 border border-sky-400/25 p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-500/40 via-cyan-500/30 to-emerald-500/35 border border-sky-300/35 flex items-center justify-center text-2xl shadow-lg shrink-0">
                🧭
              </div>
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-black text-sky-200 uppercase tracking-wider">Explorador Impacto - Geo</div>
                <div className="text-sm font-black text-white truncate">Passaporte Virtual</div>
                <p className="text-[11px] text-slate-300 truncate">
                  {Number(geoguessStats?.countriesCount || 0)} países • {Number(geoguessStats?.monumentsCount || 0)} monumentos
                </p>
              </div>
            </div>
            <Link
              href={withAlunoParam('/impacto-play/geo?tab=passaporte')}
              onClick={() => playSfx.click()}
              className="rounded-xl bg-sky-500/20 hover:bg-sky-500/32 border border-sky-400/45 px-3.5 py-2 text-xs font-black text-sky-100 shrink-0 transition"
            >
              Passaporte →
            </Link>
          </div>
        </div>
      </section>

      {/* 5. CONQUISTAS & MISSÕES UNIFICADAS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Mural de Conquistas */}
        <div className="lg:col-span-6 play-card rounded-3xl p-5 sm:p-6 border border-white/12 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
                <Trophy size={18} className="text-amber-300" aria-hidden="true" /> Conquistas ({unlockedAchievements.length}/{achievements.length})
              </h2>
              <p className="text-xs text-slate-400">Troféus já conquistados e metas quase completas.</p>
            </div>
            <Link
              href={withAlunoParam('/impacto-play/missoes?tab=conquistas')}
              className="text-xs font-black text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 shrink-0"
            >
              Ver Mural <ChevronRight size={14} aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(unlockedAchievements.length > 0 ? unlockedAchievements.slice(0, 4) : achievements.slice(0, 4)).map(
              (a: any) => (
                <div
                  key={a.id}
                  className={cn(
                    'rounded-2xl p-3 border flex items-center gap-3',
                    a.unlocked ? 'bg-amber-500/12 border-amber-400/40' : 'play-subcard opacity-85'
                  )}
                >
                  <div className="w-10 h-10 rounded-xl bg-black/30 flex items-center justify-center text-2xl shrink-0">
                    {a.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black text-white truncate">{a.title}</div>
                    <div className="text-[10px] text-slate-300 truncate">
                      {a.unlocked
                        ? `✓ Desbloqueada (+${a.reward_xp} XP)`
                        : `${a.current_count}/${a.required_count} • +${a.reward_xp} XP`}
                    </div>
                  </div>
                </div>
              )
            )}
          </div>

          {lockedProgressAchievements.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Quase Lá
              </div>
              {lockedProgressAchievements.slice(0, 2).map((a: any) => (
                <div key={a.id} className="rounded-xl bg-slate-950/60 border border-white/10 p-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white truncate">
                      {a.icon} {a.title}
                    </span>
                    <span className="font-black text-cyan-300 tabular-nums shrink-0">{a.progress_pct}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 to-cyan-400"
                      style={{ width: `${Math.min(100, Number(a.progress_pct || 0))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Central de Missões Compartilhadas */}
        <div className="lg:col-span-6 play-card rounded-3xl p-5 sm:p-6 border border-white/12 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
                <Target size={18} className="text-emerald-300" aria-hidden="true" /> Missões da Conta
              </h2>
              <p className="text-xs text-slate-400">Complete metas diárias, semanais e épicas em seus jogos.</p>
            </div>
            <div className="flex items-center gap-2">
              {claimableMissions.length > 0 && (
                <button
                  type="button"
                  disabled={claimingAllMissions}
                  onClick={() => onClaimAllMissions()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 text-slate-950 font-black px-3 py-1.5 text-xs cursor-pointer shadow-lg transition"
                >
                  <Gift size={13} aria-hidden="true" />
                  {claimingAllMissions ? 'Resgatando...' : `Resgatar Todas (${claimableMissions.length})`}
                </button>
              )}
              <Link
                href={withAlunoParam('/impacto-play/missoes')}
                className="text-xs font-black text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1 shrink-0"
              >
                Ver Todas <ChevronRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {highlightedMissions.map((m: any) => {
              const st = getMissionProgressState(m)
              const tMeta = getMissionTypeMeta(m.type)
              return (
                <div
                  key={m.id}
                  className="play-subcard rounded-2xl p-3.5 border border-white/10 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-black">
                      <span className="uppercase text-cyan-300">
                        {m.game_id === 'snake' ? '🐍 Snake' : m.game_id === 'geoguess' ? '🌍 Geo' : m.game_id === 'global' ? '🌟 Hub' : '⚡ Quiz'} · {tMeta.label}
                      </span>
                      <span className="text-amber-300 tabular-nums">
                        +{m.reward_xp} XP • +{m.reward_coins} 🪙
                      </span>
                    </div>
                    <h4 className="text-xs font-black text-white leading-snug">{m.title}</h4>
                    <p className="text-[11px] text-slate-300 line-clamp-2">{m.description}</p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-1.5 rounded-full bg-slate-950 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                        style={{ width: `${st.pct}%` }}
                      />
                    </div>
                    {st.claimable ? (
                      <button
                        type="button"
                        disabled={claimingMissionId === m.id}
                        onClick={() => onClaimMission(m.id)}
                        className="w-full rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black py-1.5 text-[11px] cursor-pointer transition"
                      >
                        {claimingMissionId === m.id ? 'Resgatando...' : 'Resgatar Recompensa'}
                      </button>
                    ) : st.claimed ? (
                      <div className="text-[11px] font-black text-emerald-300">✓ Resgatada</div>
                    ) : (
                      <div className="text-[10px] font-bold text-slate-400 text-right tabular-nums">
                        {st.current}/{st.target}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}

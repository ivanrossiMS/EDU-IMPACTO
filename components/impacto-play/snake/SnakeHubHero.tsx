'use client'

import React from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ChevronRight,
  Coins,
  Crown,
  Flame,
  Pencil,
  Sparkles,
  Swords,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { getTierByWins } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface SnakeHubHeroProps {
  profile: any
  isStaffMode?: boolean
  levelProgress: {
    level: number
    xpInLevel: number
    xpNextLevel: number
    percentage: number
  } | null
  snakeStats: {
    eliminationsTotal?: number
    wins?: number
    bestMass?: number
    bestWidthScale?: number
    matchesPlayed?: number
  } | null
  totalWins?: number
  unlockedAchievementsCount: number
  totalAchievementsCount: number
  onOpenTiersModal: () => void
  onOpenSnakeShop: () => void
  onOpenCareerStats: () => void
  onOpenMissions: () => void
  withAlunoParam: (href: string) => string
}

function formatStreakLabel(streak: number) {
  const n = Number(streak || 0)
  return n === 1 ? '1 dia seguido' : `${n} dias seguidos`
}

export const SnakeHubHero: React.FC<SnakeHubHeroProps> = ({
  profile,
  isStaffMode = false,
  levelProgress,
  snakeStats,
  totalWins,
  unlockedAchievementsCount: _unlockedAchievementsCount,
  totalAchievementsCount: _totalAchievementsCount,
  onOpenTiersModal,
  onOpenSnakeShop,
  onOpenCareerStats,
  onOpenMissions: _onOpenMissions,
  withAlunoParam,
}) => {
  const reducedMotion = useReducedMotion()
  const firstName = String(profile?.display_name || (isStaffMode ? 'Colaborador' : 'Estudante')).split(' ')[0]

  const currentLevel = Number(levelProgress?.level || profile?.level || 1)
  const xpInLevel = Number(levelProgress?.xpInLevel ?? 0)
  const xpNextLevel = Math.max(1, Number(levelProgress?.xpNextLevel ?? 100))
  const xpRemaining = Math.max(0, xpNextLevel - xpInLevel)
  const xpPct = Math.min(100, Math.max(4, Number(levelProgress?.percentage ?? 0)))

  const snakeEliminations = Number(snakeStats?.eliminationsTotal || 0)
  const snakeWins = Number(snakeStats?.wins || 0)
  const streakCount = Number(profile?.streak || 0)
  const { tier } = getTierByWins(totalWins ?? Number(profile?.duel_wins || 0) + snakeWins)

  return (
    <motion.section
      aria-label="Perfil do jogador no IMPACTO - Snake"
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="play-card play-hub-hero rounded-2xl sm:rounded-[1.75rem] p-3.5 sm:p-5 lg:p-6 relative overflow-hidden border border-white/12"
    >
      {/* Subtle Ambient Surface */}
      <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-20" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-20 w-64 h-64 rounded-full bg-emerald-500/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-0 w-64 h-64 rounded-full bg-cyan-500/10 blur-3xl"
      />

      <div className="relative z-10 space-y-3 sm:space-y-3.5">
        {/* Top Left-Aligned Greeting Header */}
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-left text-xl sm:text-3xl font-black text-white play-display leading-none tracking-tight truncate drop-shadow-[0_2px_12px_rgba(34,211,238,0.18)]">
            Bora jogar, <span className="play-text-gradient-animated">{firstName}</span>!
          </h2>

          <Link
            href={withAlunoParam('/impacto-play/avatar')}
            onClick={() => playSfx.click()}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.09] px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:text-white transition shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <Sparkles size={12} className="text-amber-300/80 shrink-0" aria-hidden="true" />
            <span>Personalizar</span>
          </Link>
        </div>

        {/* Main Row: Large Avatar on Left + 3 Aligned Glass Cards on Right */}
        <div className="flex items-center gap-3 sm:gap-4 lg:gap-5">
          {/* Left: Large Avatar */}
          <Link
            href={withAlunoParam('/impacto-play/avatar')}
            onClick={() => playSfx.click()}
            aria-label="Personalizar avatar da Capivara"
            title="Personalizar avatar"
            className="group relative shrink-0 self-center rounded-2xl sm:rounded-3xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <AvatarComposer
              avatarUrl={profile.selected_avatar_url}
              backgroundUrl={profile.selected_background_url}
              borderUrl={profile.selected_border_url}
              stickerUrls={profile.equipped_sticker_urls || []}
              size="md"
              animate={false}
              isFloating={false}
              interactiveGlow={false}
              className="w-[116px] h-[116px] sm:w-[136px] sm:h-[136px] lg:w-[144px] lg:h-[144px] rounded-2xl sm:rounded-3xl ring-1 ring-white/20 group-hover:ring-cyan-300/60 shadow-[0_10px_30px_-10px_rgba(34,211,238,0.3)] transition"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 z-40 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-slate-900/95 border border-white/25 text-slate-300 group-hover:text-cyan-300 group-hover:border-cyan-400/60 flex items-center justify-center shadow-lg transition"
            >
              <Pencil size={11} />
            </span>
          </Link>

          {/* Right Column: Collaborator Mode OR Unified Status Bar + 3-Stat Telemetry + XP Progress */}
          {isStaffMode ? (
            <div className="min-w-0 flex-1 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-500/10 backdrop-blur-md border border-amber-400/25 px-2.5 sm:px-3.5 py-2 text-[11px] font-semibold text-amber-100">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Sparkles size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="font-black">Modo Colaborador</span>
                  <span className="hidden sm:inline text-amber-200/80 font-medium">
                    • Sem XP / Fora do Ranking
                  </span>
                </span>

                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    onOpenSnakeShop()
                  }}
                  title={`${Number(profile.coins || 0).toLocaleString('pt-BR')} moedas — abrir loja do Snake`}
                  className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-950/50 border border-amber-400/35 px-2 py-0.5 text-amber-200 hover:bg-amber-500/20 hover:text-white transition cursor-pointer tabular-nums whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <Coins size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="font-black"><FormattedCounter value={profile.coins || 0} /></span>
                  <span className="text-amber-200/80 font-semibold">moedas</span>
                </button>
              </div>

              <div className="rounded-xl bg-slate-950/45 border border-white/[0.08] px-3 py-2.5 backdrop-blur-md flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-[11px] sm:text-xs text-slate-300 leading-snug">
                  Jogue normalmente na arena para acumular <strong className="text-amber-300">moedas</strong> e personalizar sua cobra e Capivara — sem somar XP nem aparecer no ranking dos alunos.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    onOpenSnakeShop()
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/35 px-3 py-1.5 text-[11px] font-black text-cyan-200 hover:text-white shrink-0 cursor-pointer transition"
                >
                  <span>Garagem Snake</span>
                  <ChevronRight size={12} aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
          <div className="min-w-0 flex-1 flex flex-col gap-2">
            {/* 1. Unified Metadata Strip: Tier · Streak · Coins */}
            <div className="flex items-center justify-between rounded-xl bg-white/[0.04] backdrop-blur-md border border-white/[0.08] px-2 sm:px-3 py-1.5 text-[11px] font-semibold text-slate-300">
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  onOpenTiersModal()
                }}
                title={`Tier ${tier.name} — ver todos os Tiers e Níveis`}
                className="inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-0.5 hover:bg-white/[0.07] transition cursor-pointer whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <span aria-hidden="true" className="text-[11px] leading-none">
                  {tier.emoji}
                </span>
                <span className={cn('font-bold leading-none', tier.text)}>{tier.name}</span>
              </button>

              <span aria-hidden="true" className="w-px h-3.5 bg-white/10 shrink-0" />

              <span
                title={formatStreakLabel(streakCount)}
                aria-label={formatStreakLabel(streakCount)}
                className="inline-flex items-center justify-center gap-1 px-1.5 py-0.5 text-slate-300/95 tabular-nums whitespace-nowrap"
              >
                <Flame size={11} className="text-orange-400/85 shrink-0" aria-hidden="true" />
                <span className="sm:hidden">{streakCount}d</span>
                <span className="hidden sm:inline">{formatStreakLabel(streakCount)}</span>
              </span>

              <span aria-hidden="true" className="w-px h-3.5 bg-white/10 shrink-0" />

              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  onOpenSnakeShop()
                }}
                title={`${Number(profile.coins || 0).toLocaleString('pt-BR')} moedas — abrir loja do Snake`}
                className="inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-0.5 text-slate-200 hover:bg-white/[0.07] hover:text-amber-200 transition cursor-pointer tabular-nums whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Coins size={11} className="text-amber-300/85 shrink-0" aria-hidden="true" />
                <FormattedCounter value={profile.coins || 0} />
                <span className="hidden sm:inline text-slate-400 font-medium">moedas</span>
              </button>
            </div>

            {/* 2. Compact Telemetry Ribbon + Slim XP Progress */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-stretch">
              <div className="lg:col-span-5 play-hub-hero-center flex">
                <div className="play-hub-hero-telemetry w-full rounded-xl bg-slate-950/45 border border-white/[0.07] px-2.5 sm:px-3 py-1.5 sm:py-2 backdrop-blur-md">
                  <div
                    className="inline-flex items-center gap-1 min-w-0 whitespace-nowrap"
                    title={`XP Total: ${Number(profile.xp || 0).toLocaleString('pt-BR')}`}
                  >
                    <Zap size={12} className="text-cyan-400/90 shrink-0" aria-hidden="true" />
                    <span className="font-bold text-slate-100 tabular-nums">
                      <FormattedCounter value={profile.xp || 0} />
                    </span>
                    <span className="text-slate-400 font-medium">XP</span>
                  </div>

                  <span aria-hidden="true" className="h-3 w-px bg-white/10 shrink-0" />

                  <button
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      onOpenCareerStats()
                    }}
                    title={`Abates no Snake: ${snakeEliminations.toLocaleString('pt-BR')}`}
                    aria-label={`Abates no Snake: ${snakeEliminations.toLocaleString('pt-BR')}`}
                    className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1 py-0.5 -mx-1 -my-0.5 hover:bg-white/[0.06] cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400"
                  >
                    <Swords size={12} className="text-rose-400/90 shrink-0" aria-hidden="true" />
                    <span className="font-bold text-slate-100 group-hover:text-white tabular-nums transition-colors">
                      <FormattedCounter value={snakeEliminations} />
                    </span>
                    <span className="text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
                      <span className="play-hub-telemetry-label-short">ab.</span>
                      <span className="play-hub-telemetry-label-full">abates</span>
                    </span>
                  </button>

                  <span aria-hidden="true" className="h-3 w-px bg-white/10 shrink-0" />

                  <button
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      onOpenCareerStats()
                    }}
                    title={`Vitórias no Snake: ${snakeWins.toLocaleString('pt-BR')}`}
                    aria-label={`Vitórias no Snake: ${snakeWins.toLocaleString('pt-BR')}`}
                    className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1 py-0.5 -mx-1 -my-0.5 hover:bg-white/[0.06] cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
                  >
                    <Crown size={12} className="text-cyan-400/90 shrink-0" aria-hidden="true" />
                    <span className="font-bold text-slate-100 group-hover:text-white tabular-nums transition-colors">
                      <FormattedCounter value={snakeWins} />
                    </span>
                    <span className="text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
                      <span className="play-hub-telemetry-label-short">vit.</span>
                      <span className="play-hub-telemetry-label-full">vitórias</span>
                    </span>
                  </button>
                </div>
              </div>

              {/* 3. Slim XP Progress Track */}
              <div className="lg:col-span-7 rounded-xl bg-slate-950/45 border border-white/[0.07] px-2.5 sm:px-3 py-1.5 sm:py-2 backdrop-blur-md flex flex-col justify-center gap-1.5">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0 whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/35 text-violet-200 font-extrabold tabular-nums shrink-0">
                      Nível {currentLevel}
                    </span>
                    <span className="font-semibold text-slate-300 tabular-nums whitespace-nowrap">
                      {xpInLevel.toLocaleString('pt-BR')} / {xpNextLevel.toLocaleString('pt-BR')} XP
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      onOpenTiersModal()
                    }}
                    className="text-[11px] font-bold text-cyan-300/95 hover:text-cyan-200 inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 rounded"
                  >
                    <span>
                      Faltam {xpRemaining.toLocaleString('pt-BR')} XP
                      <span className="hidden sm:inline"> p/ Nív. {currentLevel + 1}</span>
                    </span>
                    <ChevronRight size={12} aria-hidden="true" className="shrink-0" />
                  </button>
                </div>

                <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden p-[1px]">
                  <motion.div
                    initial={reducedMotion ? false : { width: 0 }}
                    animate={{ width: `${xpPct}%` }}
                    transition={{ duration: 0.7, ease: 'easeOut' }}
                    className="relative h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 shadow-[0_0_10px_rgba(34,211,238,0.45)] overflow-hidden"
                  >
                    <span
                      aria-hidden="true"
                      className="play-timer-beam pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent"
                    />
                  </motion.div>
                </div>
              </div>
            </div>
          </div>
          )}
        </div>
      </div>
    </motion.section>
  )
}

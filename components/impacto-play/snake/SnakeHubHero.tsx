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
  Trophy,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { getTierByWins } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface SnakeHubHeroProps {
  profile: any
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
  levelProgress,
  snakeStats,
  totalWins,
  unlockedAchievementsCount,
  totalAchievementsCount,
  onOpenTiersModal,
  onOpenSnakeShop,
  onOpenCareerStats,
  onOpenMissions,
  withAlunoParam,
}) => {
  const reducedMotion = useReducedMotion()
  const firstName = String(profile?.display_name || 'Estudante').split(' ')[0]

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

      <div className="relative z-10 space-y-3.5">
        {/* Top Row: Small Discreet Avatar at Left of Greeting + Quiet Metadata Strip */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
            <Link
              href={withAlunoParam('/impacto-play/avatar')}
              onClick={() => playSfx.click()}
              aria-label="Personalizar avatar da Capivara"
              title="Personalizar avatar"
              className="group relative shrink-0 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
            >
              <AvatarComposer
                avatarUrl={profile.selected_avatar_url}
                backgroundUrl={profile.selected_background_url}
                borderUrl={profile.selected_border_url}
                stickerUrls={profile.equipped_sticker_urls || []}
                size="sm"
                animate={false}
                isFloating={false}
                interactiveGlow={false}
                className="w-[72px] h-[72px] sm:w-[84px] sm:h-[84px] rounded-2xl ring-1 ring-white/15 group-hover:ring-cyan-300/50 shadow-md transition"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-1 -right-1 z-40 w-5 h-5 rounded-full bg-slate-900/95 border border-white/20 text-slate-300 group-hover:text-cyan-300 group-hover:border-cyan-400/50 flex items-center justify-center shadow transition"
              >
                <Pencil size={10} />
              </span>
            </Link>

            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-lg sm:text-2xl font-black text-white play-display leading-tight tracking-tight truncate">
                Bora jogar, <span className="play-text-gradient-animated">{firstName}</span>!
              </h2>

              {/* Unified Discreet Metadata Strip: Tier · Streak · Coins */}
              <div className="inline-flex flex-wrap items-center rounded-full bg-white/[0.035] backdrop-blur-sm border border-white/[0.07] px-1 py-0.5 text-[11px] font-semibold text-slate-300 max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    onOpenTiersModal()
                  }}
                  title={`Tier ${tier.name} — ver todos os Tiers e Níveis`}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 hover:bg-white/[0.07] transition cursor-pointer whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <span aria-hidden="true" className="text-[11px] leading-none">
                    {tier.emoji}
                  </span>
                  <span className={cn('font-bold leading-none', tier.text)}>{tier.name}</span>
                </button>

                <span aria-hidden="true" className="w-px h-3 bg-white/10 shrink-0" />

                <span
                  title={formatStreakLabel(streakCount)}
                  aria-label={formatStreakLabel(streakCount)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 text-slate-300/90 tabular-nums whitespace-nowrap"
                >
                  <Flame size={11} className="text-orange-400/75 shrink-0" aria-hidden="true" />
                  <span className="sm:hidden">{streakCount}d</span>
                  <span className="hidden sm:inline">{formatStreakLabel(streakCount)}</span>
                </span>

                <span aria-hidden="true" className="w-px h-3 bg-white/10 shrink-0" />

                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    onOpenSnakeShop()
                  }}
                  title={`${Number(profile.coins || 0).toLocaleString('pt-BR')} moedas — abrir loja do Snake`}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-slate-200 hover:bg-white/[0.07] hover:text-amber-200 transition cursor-pointer tabular-nums whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <Coins size={11} className="text-amber-300/75 shrink-0" aria-hidden="true" />
                  <FormattedCounter value={profile.coins || 0} />
                  <span className="hidden sm:inline text-slate-400 font-medium">moedas</span>
                </button>
              </div>
            </div>
          </div>

          <Link
            href={withAlunoParam('/impacto-play/avatar')}
            onClick={() => playSfx.click()}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/[0.035] hover:bg-white/[0.08] border border-white/[0.08] px-3 py-1.5 text-[11px] font-bold text-slate-300 hover:text-white transition shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            <Sparkles size={12} className="text-amber-300/80 shrink-0" aria-hidden="true" />
            <span>Personalizar</span>
          </Link>
        </div>

        {/* Bottom Row: Compact Telemetry Ribbon + Slim XP Progress */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-3 items-stretch">
          <div className="lg:col-span-5 play-hub-hero-center flex">
            <div className="play-hub-hero-telemetry w-full rounded-xl bg-slate-950/35 border border-white/[0.06] px-3 py-2 backdrop-blur-sm">
              <div
                className="inline-flex items-center gap-1 min-w-0 whitespace-nowrap"
                title={`XP Total: ${Number(profile.xp || 0).toLocaleString('pt-BR')}`}
              >
                <Zap size={12} className="text-cyan-400/80 shrink-0" aria-hidden="true" />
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
                className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 -mx-1.5 -my-0.5 hover:bg-white/[0.06] cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400"
              >
                <Swords size={12} className="text-rose-400/80 shrink-0" aria-hidden="true" />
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
                className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 -mx-1.5 -my-0.5 hover:bg-white/[0.06] cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
              >
                <Crown size={12} className="text-cyan-400/80 shrink-0" aria-hidden="true" />
                <span className="font-bold text-slate-100 group-hover:text-white tabular-nums transition-colors">
                  <FormattedCounter value={snakeWins} />
                </span>
                <span className="text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
                  <span className="play-hub-telemetry-label-short">vit.</span>
                  <span className="play-hub-telemetry-label-full">vitórias</span>
                </span>
              </button>

              <span aria-hidden="true" className="h-3 w-px bg-white/10 shrink-0" />

              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  onOpenMissions()
                }}
                title={`Troféus Snake & Multi-Jogos: ${unlockedAchievementsCount} de ${totalAchievementsCount}`}
                aria-label={`Troféus Snake: ${unlockedAchievementsCount} de ${totalAchievementsCount}`}
                className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 -mx-1.5 -my-0.5 hover:bg-white/[0.06] cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Trophy size={12} className="text-amber-400/80 shrink-0" aria-hidden="true" />
                <span className="font-bold text-slate-100 group-hover:text-white tabular-nums transition-colors">
                  {unlockedAchievementsCount}
                  <span className="text-slate-500 font-semibold">/{totalAchievementsCount}</span>
                </span>
                <span className="text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
                  <span className="play-hub-telemetry-label-short">trof.</span>
                  <span className="play-hub-telemetry-label-full">troféus</span>
                </span>
              </button>
            </div>
          </div>

          {/* Slim XP Progress Track */}
          <div className="lg:col-span-7 rounded-xl bg-slate-950/35 border border-white/[0.06] px-3 py-2 flex flex-col justify-center gap-1.5">
            <div className="flex flex-wrap min-[400px]:flex-nowrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 min-w-0 whitespace-nowrap">
                <span className="px-2 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/30 text-violet-200 font-extrabold tabular-nums shrink-0">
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
                className="text-[11px] font-bold text-cyan-300/90 hover:text-cyan-200 inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 rounded"
              >
                <span>
                  Faltam {xpRemaining.toLocaleString('pt-BR')} XP p/ Nív. {currentLevel + 1}
                </span>
                <ChevronRight size={12} aria-hidden="true" className="shrink-0" />
              </button>
            </div>

            <div className="h-2 w-full rounded-full bg-white/[0.08] overflow-hidden p-[1px]">
              <motion.div
                initial={reducedMotion ? false : { width: 0 }}
                animate={{ width: `${xpPct}%` }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
                className="relative h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 shadow-[0_0_10px_rgba(34,211,238,0.4)] overflow-hidden"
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
    </motion.section>
  )
}

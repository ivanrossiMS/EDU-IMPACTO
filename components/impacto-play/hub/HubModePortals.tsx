'use client'

import React from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  Coins,
  Crown,
  Gift,
  Sparkles,
  Swords,
  Target,
  Trophy,
  Tv,
  Zap,
} from 'lucide-react'
import { ALL_PLAY_POWER_IDS } from '@/lib/impacto-play/powerConfig'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface HubModePortalsProps {
  openRoomsCount: number
  pendingDuelsCount: number
  coins: number
  tierName: string
  tierEmoji: string
  claimableMissionsCount: number
  unlockedAchievementsCount: number
  totalAchievementsCount: number
  withAlunoParam: (href: string) => string
}

export const HubModePortals: React.FC<HubModePortalsProps> = ({
  openRoomsCount,
  pendingDuelsCount,
  coins,
  tierName,
  tierEmoji,
  claimableMissionsCount,
  unlockedAchievementsCount,
  totalAchievementsCount,
  withAlunoParam,
}) => {
  const reducedMotion = useReducedMotion()

  const cards = [
    {
      href: withAlunoParam('/impacto-play/arena'),
      eyebrow: 'Ao Vivo • Tempo Real',
      title: 'Arena 1v1 / Turma',
      desc: 'Entre na Arena Kahoot da lousa com PIN ou desafie colegas em salas 1v1 e 2v2!',
      cta: 'Abrir Lobby',
      icon: <Tv size={24} aria-hidden="true" />,
      iconBg: 'from-violet-500 via-purple-600 to-indigo-600 shadow-violet-600/40',
      borderClass: 'border-violet-400/35 hover:border-violet-300/75',
      bgGradient: 'from-violet-600/18 via-indigo-600/8 to-slate-950/92',
      glowColor: 'rgba(139, 92, 246, 0.4)',
      accentText: 'text-violet-300',
      badge:
        openRoomsCount > 0 ? (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-black whitespace-nowrap shrink-0">
            <span className="play-arena-beacon w-1.5 h-1.5 rounded-full bg-emerald-400 text-emerald-400 shrink-0" aria-hidden="true" />
            {openRoomsCount} {openRoomsCount === 1 ? 'sala aberta' : 'salas abertas'}
          </span>
        ) : (
          <span className="px-2.5 py-1 rounded-full bg-violet-500/20 border border-violet-400/35 text-violet-200 text-[10px] font-black whitespace-nowrap shrink-0">
            Kahoot & PvP
          </span>
        ),
    },
    {
      href: withAlunoParam('/impacto-play/solo'),
      eyebrow: 'Adaptativo IA',
      title: 'Treino Solo',
      desc: 'Questões adaptadas ao seu nível com poderes táticos, combos e bônus de velocidade.',
      cta: 'Treinar Agora',
      icon: <Zap size={24} aria-hidden="true" />,
      iconBg: 'from-cyan-400 via-sky-500 to-blue-600 shadow-cyan-600/40',
      borderClass: 'border-cyan-400/35 hover:border-cyan-300/75',
      bgGradient: 'from-cyan-500/18 via-blue-600/8 to-slate-950/92',
      glowColor: 'rgba(34, 211, 238, 0.38)',
      accentText: 'text-cyan-300',
      badge: (
        <span className="px-2.5 py-1 rounded-full bg-cyan-500/18 border border-cyan-400/35 text-cyan-200 text-[10px] font-black whitespace-nowrap shrink-0">
          ⚡ {ALL_PLAY_POWER_IDS.length} Poderes
        </span>
      ),
    },
    {
      href: withAlunoParam('/impacto-play/duelos'),
      eyebrow: 'Competitivo',
      title: 'Duelos & Tiers',
      desc: 'Desafie colegas por turnos, suba de Bronze até Grão\u2011Mestre e domine o histórico.',
      cta: 'Desafiar Colega',
      icon: <Swords size={24} aria-hidden="true" />,
      iconBg: 'from-rose-500 via-red-500 to-orange-500 shadow-rose-600/40',
      borderClass: 'border-rose-400/35 hover:border-rose-300/75',
      bgGradient: 'from-rose-500/18 via-orange-500/8 to-slate-950/92',
      glowColor: 'rgba(244, 63, 94, 0.38)',
      accentText: 'text-rose-300',
      badge:
        pendingDuelsCount > 0 ? (
          <span className="px-2.5 py-1 rounded-full bg-rose-500/25 border border-rose-400/55 text-rose-100 text-[10px] font-black whitespace-nowrap shrink-0">
            🔥 {pendingDuelsCount} desafio{pendingDuelsCount === 1 ? '' : 's'}!
          </span>
        ) : (
          <span className="px-2.5 py-1 rounded-full bg-white/8 border border-white/15 text-slate-200 text-[10px] font-black whitespace-nowrap shrink-0">
            {tierEmoji} {tierName}
          </span>
        ),
    },
    {
      href: withAlunoParam('/impacto-play/avatar'),
      eyebrow: 'Personalização',
      title: 'Capivara & Loja',
      desc: 'Use suas moedas para desbloquear Capivaras 3D, fundos espaciais, bordas e stickers.',
      cta: 'Abrir Estúdio',
      icon: <Sparkles size={24} aria-hidden="true" />,
      iconBg: 'from-amber-400 via-orange-500 to-pink-500 shadow-amber-600/40',
      borderClass: 'border-amber-400/35 hover:border-amber-300/75',
      bgGradient: 'from-amber-500/16 via-pink-500/8 to-slate-950/92',
      glowColor: 'rgba(251, 191, 36, 0.36)',
      accentText: 'text-amber-300',
      badge: (
        <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-black inline-flex items-center gap-1 tabular-nums whitespace-nowrap shrink-0">
          <Coins size={10} aria-hidden="true" /> {coins.toLocaleString('pt-BR')}
        </span>
      ),
    },
  ]

  return (
    <section aria-label="Modos de jogo do Impacto Play" className="space-y-3 sm:space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        {cards.map((c, idx) => (
          <motion.div
            key={c.title}
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: idx * 0.055, ease: [0.22, 1, 0.36, 1] }}
            whileHover={reducedMotion ? undefined : { y: -4 }}
          >
            <Link
              href={c.href}
              onClick={() => playSfx.click()}
              className={cn(
                'play-card group relative rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 lg:p-6 h-full flex flex-row sm:flex-col items-center sm:items-stretch justify-between gap-3.5 sm:gap-4 border bg-gradient-to-b overflow-hidden transition-colors',
                c.bgGradient,
                c.borderClass
              )}
              style={{
                boxShadow: `0 18px 40px -22px ${c.glowColor}`,
              }}
            >
              {/* Top corner ambient glow */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-12 -right-12 w-32 h-32 rounded-full blur-2xl opacity-35 group-hover:opacity-70 transition-opacity duration-300"
                style={{ backgroundColor: c.glowColor }}
              />

              <div className="relative z-10 flex items-center sm:block gap-3.5 flex-1 min-w-0 sm:space-y-4">
                <div className="sm:flex sm:items-center sm:justify-between sm:gap-2 shrink-0">
                  <div
                    className={cn(
                      'w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-gradient-to-br flex items-center justify-center text-white shadow-lg transition-transform duration-300 group-hover:scale-108 group-hover:-rotate-3 motion-reduce:transform-none',
                      c.iconBg
                    )}
                  >
                    {c.icon}
                  </div>
                  <div className="hidden sm:block">{c.badge}</div>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={cn('text-[10px] font-black uppercase tracking-widest block truncate whitespace-nowrap', c.accentText)}>
                      {c.eyebrow}
                    </span>
                    <div className="sm:hidden shrink-0">{c.badge}</div>
                  </div>
                  <h2 className="text-base sm:text-lg xl:text-[1.15rem] font-black text-white play-display mt-0.5 leading-snug sm:whitespace-nowrap truncate play-card-title">
                    {c.title}
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-300 mt-1 leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-none play-card-desc">
                    {c.desc}
                  </p>
                </div>
              </div>

              <ArrowRight
                size={16}
                className="relative z-10 sm:hidden text-slate-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                aria-hidden="true"
              />

              <div className="relative z-10 pt-3 border-t border-white/10 hidden sm:flex items-center justify-between text-xs font-black text-white/90 group-hover:text-white whitespace-nowrap">
                <span>{c.cta}</span>
                <ArrowRight
                  size={15}
                  className="transition-transform group-hover:translate-x-1 motion-reduce:transform-none shrink-0"
                  aria-hidden="true"
                />
              </div>
            </Link>
          </motion.div>
        ))}
      </div>

      {/* Quick Banner Links: Missões & Ranking */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 sm:gap-4">
        <Link
          href={withAlunoParam('/impacto-play/missoes')}
          onClick={() => playSfx.click()}
          className="play-card play-card-hover group rounded-2xl sm:rounded-3xl p-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 sm:gap-4 border border-emerald-400/25 hover:border-emerald-400/60"
        >
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105">
              {claimableMissionsCount > 0 ? (
                <Gift size={19} aria-hidden="true" />
              ) : (
                <Target size={19} aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-nowrap">
                <span className="text-sm font-black text-white play-display whitespace-nowrap">Missões & Troféus</span>
                {claimableMissionsCount > 0 ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 text-[10px] font-black whitespace-nowrap shrink-0">
                    🎁 {claimableMissionsCount} para resgatar!
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/18 border border-amber-400/35 text-amber-200 text-[10px] font-black tabular-nums whitespace-nowrap shrink-0">
                    {unlockedAchievementsCount}/{totalAchievementsCount} troféus
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate mt-0.5">
                Resgate recompensas diárias e acompanhe suas {totalAchievementsCount} conquistas.
              </p>
            </div>
          </div>
          <ArrowRight size={16} className="text-emerald-300 transition-transform group-hover:translate-x-1 shrink-0" aria-hidden="true" />
        </Link>

        <Link
          href={withAlunoParam('/impacto-play/ranking')}
          onClick={() => playSfx.click()}
          className="play-card play-card-hover group rounded-2xl sm:rounded-3xl p-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 sm:gap-4 border border-amber-400/25 hover:border-amber-400/60"
        >
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105">
              <Trophy size={19} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-nowrap">
                <span className="text-sm font-black text-white play-display whitespace-nowrap">Hall dos Campeões</span>
                <span className="px-2 py-0.5 rounded-full bg-violet-500/20 border border-violet-400/35 text-violet-200 text-[10px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                  <Crown size={10} aria-hidden="true" /> Pódio & Turmas
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate mt-0.5">
                Veja sua posição na escola, na turma e na Batalha das Turmas.
              </p>
            </div>
          </div>
          <ArrowRight size={16} className="text-amber-300 transition-transform group-hover:translate-x-1 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </section>
  )
}

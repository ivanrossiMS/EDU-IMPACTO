'use client'

import React, { useRef } from 'react'
import Link from 'next/link'
import { usePlayContextParams } from '@/lib/impacto-play/guardianModeClient'
import { motion, useReducedMotion } from 'framer-motion'
import {
  Eye,
  Flame,
  Gamepad2,
  History,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Swords,
  Tv,
  Users,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'
import type { ArenaMeSnapshot, ArenaRoom, ArenaTab } from './types'

interface ArenaHeroBannerProps {
  arenaTab: ArenaTab
  onTabChange: (tab: ArenaTab) => void
  rooms: ArenaRoom[]
  refreshing: boolean
  onRefresh: () => void
  onOpenCreate: () => void
  me: ArenaMeSnapshot | null
  alunoId?: string
}

export const ArenaHeroBanner: React.FC<ArenaHeroBannerProps> = ({
  arenaTab,
  onTabChange,
  rooms,
  refreshing,
  onRefresh,
  onOpenCreate,
  me,
  alunoId,
}) => {
  const reducedMotion = useReducedMotion()
  const { withPlayContext } = usePlayContextParams()
  const tabRefs = useRef<Record<ArenaTab, HTMLButtonElement | null>>({
    abertas: null,
    historico: null,
  })

  const totalRooms = rooms.length
  const classroomCount = rooms.filter(r => r.mode === 'classroom').length
  const duelRoomsCount = rooms.filter(r => r.mode !== 'classroom').length
  const totalPlayersWaiting = rooms.reduce((acc, r) => acc + Number(r.playerCount || 0), 0)

  const isGuardian = Boolean(me?.actor?.isGuardianReadOnly)
  const isStaff = Boolean(me?.actor?.isStaff)
  const canHostClassroom = Boolean(me?.actor?.canHostClassroom)
  const profile = me?.profile

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const order: ArenaTab[] = ['abertas', 'historico']
    const currentIndex = order.indexOf(arenaTab)
    let nextTab: ArenaTab | null = null

    if (e.key === 'ArrowRight') nextTab = order[(currentIndex + 1) % order.length]
    else if (e.key === 'ArrowLeft') nextTab = order[(currentIndex - 1 + order.length) % order.length]
    else if (e.key === 'Home') nextTab = order[0]
    else if (e.key === 'End') nextTab = order[order.length - 1]

    if (nextTab) {
      e.preventDefault()
      playSfx.click()
      onTabChange(nextTab)
      tabRefs.current[nextTab]?.focus()
    }
  }

  const soloHref = withPlayContext('/impacto-play/solo', alunoId)

  return (
    <header className="play-card rounded-2xl sm:rounded-[2rem] p-3 sm:p-7 lg:p-8 relative overflow-hidden border border-white/15">
      {/* Stadium Ambient Glows + Subtle Dot Matrix */}
      <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-35" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-20 w-72 h-72 rounded-full bg-violet-600/22 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-8 w-80 h-80 rounded-full bg-cyan-500/18 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 right-1/3 w-56 h-56 rounded-full bg-pink-500/14 blur-3xl"
      />

      <div className="relative z-10 space-y-3 sm:space-y-6">
        {/* Top Broadcast Bar: Live Badges + Primary Tab Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-[11px] font-black uppercase tracking-wider">
              <span
                className="play-arena-beacon w-2 h-2 rounded-full bg-emerald-400 text-emerald-400 shrink-0"
                aria-hidden="true"
              />
              <span>Ao Vivo • Tempo Real</span>
            </span>

            {isGuardian && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[11px] font-extrabold">
                <Eye size={12} aria-hidden="true" /> Acompanhamento Familiar
              </span>
            )}

            {canHostClassroom && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/40 text-violet-200 text-[11px] font-extrabold">
                <ShieldCheck size={12} aria-hidden="true" /> Acesso Docente
              </span>
            )}
          </div>

          {/* Accessible Tablist: Salas Abertas vs Histórico das Salas */}
          <div
            role="tablist"
            aria-label="Visão da Arena Ao Vivo"
            onKeyDown={handleTabKeyDown}
            className="inline-flex items-center bg-slate-950/85 p-1 rounded-2xl border border-white/15 overflow-x-auto no-scrollbar self-start sm:self-auto"
          >
            <button
              ref={el => {
                tabRefs.current.abertas = el
              }}
              type="button"
              role="tab"
              id="arena-tab-abertas"
              aria-selected={arenaTab === 'abertas'}
              tabIndex={arenaTab === 'abertas' ? 0 : -1}
              onClick={() => {
                playSfx.click()
                onTabChange('abertas')
              }}
              className={cn(
                'play-arena-tab flex-none px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
                arenaTab === 'abertas'
                  ? 'bg-gradient-to-r from-violet-600/40 to-pink-600/30 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              <Gamepad2 size={14} className={arenaTab === 'abertas' ? 'text-violet-300' : 'text-slate-400'} aria-hidden="true" />
              <span>Salas Abertas</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white/15 text-[10px] font-black tabular-nums">
                {totalRooms}
              </span>
            </button>

            <button
              ref={el => {
                tabRefs.current.historico = el
              }}
              type="button"
              role="tab"
              id="arena-tab-historico"
              aria-selected={arenaTab === 'historico'}
              tabIndex={arenaTab === 'historico' ? 0 : -1}
              onClick={() => {
                playSfx.click()
                onTabChange('historico')
              }}
              className={cn(
                'play-arena-tab flex-none px-3.5 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap',
                arenaTab === 'historico'
                  ? 'bg-gradient-to-r from-cyan-600/40 to-violet-600/30 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              )}
            >
              <History size={14} className={arenaTab === 'historico' ? 'text-cyan-300' : 'text-slate-400'} aria-hidden="true" />
              <span>Histórico das Salas</span>
            </button>
          </div>
        </div>

        {/* Main Hero Grid */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-6">
          {/* Left: Emblem + Headline + Live Telemetry */}
          <div className="space-y-2.5 sm:space-y-4 min-w-0 flex-1">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="relative shrink-0">
                <div
                  aria-hidden="true"
                  className="w-11 h-11 sm:w-16 sm:h-16 rounded-xl sm:rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 flex items-center justify-center shadow-[0_0_32px_rgba(139,92,246,0.5)] border border-white/25"
                >
                  <Tv className="w-5 h-5 sm:w-[30px] sm:h-[30px] text-white drop-shadow" />
                </div>
                {!reducedMotion && (
                  <span
                    aria-hidden="true"
                    className="play-crown-float absolute -top-1.5 -right-1.5 sm:-top-2 sm:-right-2 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-slate-950 border border-cyan-400/60 flex items-center justify-center shadow-md"
                  >
                    <Sparkles size={12} className="text-cyan-300" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <h1 className="text-xl sm:text-4xl font-black text-white play-display leading-tight">
                  Arena <span className="play-text-gradient">Ao Vivo</span>
                </h1>
                <p className="text-[11px] sm:text-sm text-slate-300 mt-0.5 sm:mt-1 max-w-2xl leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-none">
                  {isStaff
                    ? 'Crie ou entre em salas 1v1 e 2v2 no Modo Colaborador (moedas sem XP e fora do ranking), ou entre via PIN para projetar/acompanhar.'
                    : 'Participe das batalhas em tempo real da escola! Entre na Arena Kahoot da turma com PIN ou desafie colegas em salas 1v1 e 2v2 com poderes táticos.'}
                </p>
              </div>
            </div>

            {/* Live Lobby Telemetry Strip (compacta no mobile) */}
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5 pt-0.5 sm:pt-1">
              {[
                { short: 'Salas', full: 'Salas Abertas', icon: Radio, iconCls: 'text-emerald-400', valCls: 'text-white', border: 'border-violet-400/15 sm:border-violet-400/20', value: totalRooms },
                { short: 'Lousa', full: 'Lousa / Turma', icon: Tv, iconCls: 'text-cyan-300', valCls: 'text-cyan-300', border: 'border-cyan-400/15 sm:border-cyan-400/20', value: classroomCount },
                { short: 'Duelos', full: 'Duelos 1v1 / 2v2', icon: Swords, iconCls: 'text-pink-300', valCls: 'text-pink-300', border: 'border-pink-400/15 sm:border-pink-400/20', value: duelRoomsCount },
                { short: 'Lobby', full: 'No Lobby Agora', icon: Users, iconCls: 'text-emerald-300', valCls: 'text-emerald-300', border: 'border-emerald-400/15 sm:border-emerald-400/20', value: totalPlayersWaiting },
              ].map(({ short, full, icon: Icon, iconCls, valCls, border, value }) => (
                <div
                  key={short}
                  className={cn(
                    'play-subcard rounded-xl sm:rounded-2xl px-1.5 py-1.5 sm:px-3.5 sm:py-2.5 border min-w-0 flex flex-col items-center sm:items-start text-center sm:text-left',
                    border
                  )}
                >
                  <div className={cn('text-sm sm:text-lg font-black leading-none tabular-nums order-1 sm:order-2 sm:mt-0.5 inline-flex items-center gap-1', valCls)}>
                    <Icon size={11} className={cn('sm:hidden', iconCls)} aria-hidden="true" />
                    <FormattedCounter value={value} />
                  </div>
                  <div className="order-2 sm:order-1 mt-1 sm:mt-0 max-w-full text-[9px] sm:text-[10px] font-bold sm:font-black uppercase tracking-wide sm:tracking-wider text-slate-400 flex items-center gap-1 truncate">
                    <Icon size={11} className={cn('hidden sm:block shrink-0', iconCls)} aria-hidden="true" />
                    <span className="truncate sm:hidden">{short}</span>
                    <span className="truncate hidden sm:inline">{full}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Player Badge + Action Command Panel */}
          <div className="hidden md:block w-full xl:w-[350px] shrink-0 rounded-3xl bg-slate-950/75 border border-violet-400/35 p-4 sm:p-5 space-y-4 shadow-[0_14px_40px_-16px_rgba(139,92,246,0.45)]">
              {profile ? (
                <div className="flex items-center gap-3">
                  <AvatarComposer
                    avatarUrl={profile.selected_avatar_url}
                    backgroundUrl={profile.selected_background_url}
                    borderUrl={profile.selected_border_url}
                    stickerUrls={profile.equipped_sticker_urls}
                    passivePowerIds={profile.equipped_passive_powers || []}
                    size="xs"
                    animate={false}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-black text-white truncate">{profile.display_name}</div>
                    {isStaff ? (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/18 border border-amber-400/35 text-amber-200 text-[10px] font-black">
                          Colaborador • Sem XP
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-amber-500/12 border border-amber-400/25 text-amber-300 text-[10px] font-black tabular-nums">
                          {Number(profile.coins || 0).toLocaleString('pt-BR')} 🪙
                        </span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <TierBadge wins={me?.tierInfo?.totalWins ?? profile.duel_wins ?? 0} size="xs" />
                        <span className="px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-[10px] font-black tabular-nums">
                          Nív. {profile.level || 1}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg bg-orange-500/15 border border-orange-400/35 text-orange-200 text-[10px] font-black inline-flex items-center gap-0.5 tabular-nums">
                          <Flame size={10} className="text-orange-400" aria-hidden="true" />
                          {profile.streak || 0}d
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-xs font-black uppercase tracking-wider text-violet-300">
                    Pronto para competir?
                  </div>
                  <p className="text-xs text-slate-300">
                    Crie uma sala pública ou privada e chame seus colegas em segundos.
                  </p>
                </div>
              )}

              {arenaTab === 'abertas' ? (
                <div className="space-y-2">
                  {!isGuardian ? (
                    <motion.button
                      type="button"
                      whileHover={reducedMotion ? undefined : { scale: 1.015 }}
                      whileTap={reducedMotion ? undefined : { scale: 0.985 }}
                      onClick={() => {
                        playSfx.click()
                        onOpenCreate()
                      }}
                      className="play-power-sheen w-full min-h-[48px] px-5 py-3 rounded-2xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-pink-600 hover:brightness-110 text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_12px_28px_-10px_rgba(217,70,239,0.75)] cursor-pointer transition-all"
                    >
                      <Plus size={18} strokeWidth={2.75} aria-hidden="true" />
                      <span>Criar Sala 1v1 / 2v2</span>
                    </motion.button>
                  ) : (
                    <div className="rounded-2xl bg-cyan-500/10 border border-cyan-400/30 px-3.5 py-2.5 text-xs font-semibold text-cyan-100 leading-snug">
                      Modo família ativo: você pode visualizar as salas e consultar o histórico completo.
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        playSfx.click()
                        onRefresh()
                      }}
                      disabled={refreshing}
                      className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-white/6 hover:bg-white/12 border border-white/12 text-xs font-bold text-slate-100 inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                    >
                      <RefreshCw
                        size={14}
                        className={cn(refreshing && !reducedMotion && 'animate-spin text-cyan-300')}
                        aria-hidden="true"
                      />
                      <span>{refreshing ? 'Atualizando...' : 'Atualizar'}</span>
                    </button>

                    {canHostClassroom ? (
                      <Link
                        href="/impacto-play/professor"
                        onClick={() => playSfx.click()}
                        className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/40 text-cyan-100 text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Tv size={14} aria-hidden="true" />
                        <span>Estúdio Kahoot</span>
                      </Link>
                    ) : (
                      !isGuardian && (
                        <Link
                          href={soloHref}
                          onClick={() => playSfx.click()}
                          className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-white/6 hover:bg-white/12 border border-white/12 text-slate-200 hover:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Sparkles size={13} className="text-amber-300" aria-hidden="true" />
                          <span>Treino Solo</span>
                        </Link>
                      )
                    )}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    playSfx.click()
                    onTabChange('abertas')
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-violet-600 to-cyan-600 text-white text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Gamepad2 size={15} aria-hidden="true" />
                  <span>Voltar para Salas Abertas ({totalRooms})</span>
                </button>
              )}
            </div>
        </div>
      </div>
    </header>
  )
}

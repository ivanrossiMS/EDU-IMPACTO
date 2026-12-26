'use client'

import React, { useRef } from 'react'
import Link from 'next/link'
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
  const profile = isStaff ? null : me?.profile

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

  const soloHref = alunoId ? `/impacto-play/solo?alunoId=${encodeURIComponent(alunoId)}` : '/impacto-play/solo'

  return (
    <header className="play-card rounded-2xl sm:rounded-[2rem] p-4 sm:p-7 lg:p-8 relative overflow-hidden border border-white/15">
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

      <div className="relative z-10 space-y-6">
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
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          {/* Left: Emblem + Headline + Live Telemetry */}
          <div className="space-y-4 min-w-0 flex-1">
            <div className="flex items-start sm:items-center gap-4">
              <div className="relative shrink-0">
                <div
                  aria-hidden="true"
                  className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-cyan-400 flex items-center justify-center shadow-[0_0_32px_rgba(139,92,246,0.5)] border border-white/25"
                >
                  <Tv size={30} className="text-white drop-shadow" />
                </div>
                {!reducedMotion && (
                  <span
                    aria-hidden="true"
                    className="play-crown-float absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-950 border border-cyan-400/60 flex items-center justify-center shadow-md"
                  >
                    <Sparkles size={12} className="text-cyan-300" />
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <h1 className="text-3xl sm:text-4xl font-black text-white play-display leading-tight">
                  Arena <span className="play-text-gradient">Ao Vivo</span>
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
                  {isStaff
                    ? 'Entre em uma sala via PIN ou acompanhe as salas abertas na escola em tempo real.'
                    : 'Participe das batalhas em tempo real da escola! Entre na Arena Kahoot da turma com PIN ou desafie colegas em salas 1v1 e 2v2 com poderes táticos.'}
                </p>
              </div>
            </div>

            {/* Live Lobby Telemetry Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 pt-1">
              <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-violet-400/20">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Radio size={11} className="text-emerald-400" aria-hidden="true" /> Salas Abertas
                </div>
                <div className="text-lg font-black text-white mt-0.5">
                  <FormattedCounter value={totalRooms} />
                </div>
              </div>

              <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-cyan-400/20">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Tv size={11} className="text-cyan-300" aria-hidden="true" /> Lousa / Turma
                </div>
                <div className="text-lg font-black text-cyan-300 mt-0.5">
                  <FormattedCounter value={classroomCount} />
                </div>
              </div>

              <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-pink-400/20">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Swords size={11} className="text-pink-300" aria-hidden="true" /> Duelos 1v1 / 2v2
                </div>
                <div className="text-lg font-black text-pink-300 mt-0.5">
                  <FormattedCounter value={duelRoomsCount} />
                </div>
              </div>

              <div className="play-subcard rounded-2xl p-2.5 sm:px-3.5 sm:py-2.5 border border-emerald-400/20">
                <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Users size={11} className="text-emerald-300" aria-hidden="true" /> No Lobby Agora
                </div>
                <div className="text-lg font-black text-emerald-300 mt-0.5">
                  <FormattedCounter value={totalPlayersWaiting} />
                </div>
              </div>
            </div>
          </div>

          {/* Right: Player Badge + Action Command Panel */}
          <div className="w-full xl:w-[350px] shrink-0 rounded-3xl bg-slate-950/75 border border-violet-400/35 p-4 sm:p-5 space-y-4 shadow-[0_14px_40px_-16px_rgba(139,92,246,0.45)]">
            {isStaff ? (
              <div className="space-y-1">
                <div className="text-xs font-black uppercase tracking-wider text-violet-300">
                  Visualização Docente
                </div>
                <p className="text-xs text-slate-300">
                  {me?.actor?.displayName || 'Docente'} • Use o portal de PIN para entrar ou clique em uma sala abaixo para acompanhar.
                </p>
              </div>
            ) : profile ? (
              <div className="flex items-center gap-3">
                <AvatarComposer
                  avatarUrl={profile.selected_avatar_url}
                  backgroundUrl={profile.selected_background_url}
                  borderUrl={profile.selected_border_url}
                  stickerUrls={profile.equipped_sticker_urls}
                  size="xs"
                  animate={false}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-black text-white truncate">{profile.display_name}</div>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <TierBadge wins={profile.duel_wins || 0} size="xs" />
                    <span className="px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/35 text-cyan-200 text-[10px] font-black tabular-nums">
                      Nív. {profile.level || 1}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-orange-500/15 border border-orange-400/35 text-orange-200 text-[10px] font-black inline-flex items-center gap-0.5 tabular-nums">
                      <Flame size={10} className="text-orange-400" aria-hidden="true" />
                      {profile.streak || 0}d
                    </span>
                  </div>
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
                {isStaff ? (
                  <div className="rounded-2xl bg-violet-500/10 border border-violet-400/30 px-3.5 py-2.5 text-xs font-semibold text-violet-100 leading-snug">
                    Modo docente: entre por PIN ou visualize as salas em andamento.
                  </div>
                ) : !isGuardian ? (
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

                  {isStaff ? null : canHostClassroom ? (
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

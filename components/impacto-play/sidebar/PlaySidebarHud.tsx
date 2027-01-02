'use client'

import React from 'react'
import Link from 'next/link'
import { Coins, Flame, Radio, ShieldCheck, Sparkles, Trophy, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import type { PassivePowerId } from '@/lib/impacto-play/passivePowers'
import { getTierByWins } from '@/lib/impacto-play/types'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

export interface SidebarTelemetryData {
  profile: {
    player_id: string
    display_name: string
    level: number
    xp: number
    coins: number
    streak: number
    duel_wins: number
    selected_avatar_url: string
    selected_background_url?: string | null
    selected_border_url?: string | null
    equipped_sticker_urls?: string[]
    equipped_passive_powers?: PassivePowerId[]
  } | null
  levelProgress: {
    level: number
    xpInLevel: number
    xpNextLevel: number
    percentage: number
  } | null
  openRoomsCount: number
  openSnakeRoomsCount?: number
  openGeoGuessRoomsCount?: number
  pendingDuelsCount: number
  claimableMissionsCount: number
  claimableSnakeMissionsCount?: number
  totalWins?: number
  snakeActivePowersCount?: number
  snakePowerDurationSec?: number
  snakeHasPowersGuideContent?: boolean
}

interface PlaySidebarHudProps {
  telemetry: SidebarTelemetryData | null
  isStaff: boolean
  isAdmin: boolean
  isFamilyReadOnly: boolean
  guardianPlayMode: boolean
  collapsed?: boolean
  displayNameFallback: string
  withAlunoParam: (href: string) => string
  onNavigate?: () => void
}

export const PlaySidebarHud: React.FC<PlaySidebarHudProps> = ({
  telemetry,
  isStaff,
  isAdmin,
  isFamilyReadOnly,
  guardianPlayMode,
  collapsed = false,
  displayNameFallback,
  withAlunoParam,
  onNavigate,
}) => {
  if (isStaff) {
    const openRoomsCount = telemetry?.openRoomsCount ?? 0
    const staffProfile = telemetry?.profile
    const staffCoins = Number(staffProfile?.coins ?? 0)
    if (collapsed) {
      return (
        <div
          className="mx-auto flex flex-col items-center gap-1.5 py-2"
          title={`${displayNameFallback} • ${staffCoins.toLocaleString('pt-BR')} moedas${openRoomsCount > 0 ? ` • ${openRoomsCount} sala(s) ao vivo` : ''}`}
        >
          <Link
            href="/impacto-play/avatar"
            onClick={() => {
              playSfx.click()
              onNavigate?.()
            }}
            className="relative group focus-visible:outline-2 focus-visible:outline-indigo-300 rounded-2xl"
          >
            {staffProfile ? (
              <div className="p-0.5 rounded-2xl border border-indigo-400/35 bg-indigo-500/15 shadow-lg shadow-indigo-950/50 transition-transform duration-200 group-hover:scale-105">
                <AvatarComposer
                  avatarUrl={staffProfile.selected_avatar_url}
                  backgroundUrl={staffProfile.selected_background_url}
                  borderUrl={staffProfile.selected_border_url}
                  stickerUrls={staffProfile.equipped_sticker_urls || []}
                  passivePowerIds={staffProfile.equipped_passive_powers || []}
                  size="xs"
                  animate={false}
                />
              </div>
            ) : (
              <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500/25 to-violet-600/25 border border-indigo-400/35 flex items-center justify-center shadow-lg shadow-indigo-950/50">
                <ShieldCheck size={20} className="text-indigo-200" aria-hidden="true" />
              </div>
            )}
            {openRoomsCount > 0 && (
              <span className="play-arena-beacon absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 text-rose-500 ring-2 ring-[#070b1a]" />
            )}
          </Link>
          {openRoomsCount > 0 && (
            <span className="text-[10px] font-black text-rose-300 tabular-nums">{openRoomsCount} LIVE</span>
          )}
        </div>
      )
    }

    return (
      <div className="rounded-2xl border border-indigo-400/25 bg-gradient-to-br from-indigo-500/14 via-slate-900/80 to-violet-600/10 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/impacto-play/avatar"
              onClick={() => {
                playSfx.click()
                onNavigate?.()
              }}
              aria-label="Personalizar Capivara e Loja"
              className="relative shrink-0 group focus-visible:outline-2 focus-visible:outline-indigo-300 rounded-xl"
            >
              {staffProfile ? (
                <div className="rounded-xl p-0.5 border border-indigo-300/35 bg-indigo-500/20 transition-transform duration-200 group-hover:scale-105">
                  <AvatarComposer
                    avatarUrl={staffProfile.selected_avatar_url}
                    backgroundUrl={staffProfile.selected_background_url}
                    borderUrl={staffProfile.selected_border_url}
                    stickerUrls={staffProfile.equipped_sticker_urls || []}
                    passivePowerIds={staffProfile.equipped_passive_powers || []}
                    size="xs"
                    animate={false}
                  />
                </div>
              ) : (
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500/30 to-violet-500/25 border border-indigo-300/35 flex items-center justify-center shrink-0">
                  <ShieldCheck size={17} className="text-indigo-200" aria-hidden="true" />
                </div>
              )}
            </Link>
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-wider text-indigo-300">
                {isAdmin ? 'Comando Admin' : 'Comando Docente'}
              </div>
              <div className="text-xs font-extrabold text-white truncate">
                {staffProfile?.display_name || displayNameFallback}
              </div>
            </div>
          </div>

          <Link
            href="/impacto-play/arena"
            onClick={() => {
              playSfx.click()
              onNavigate?.()
            }}
            className={cn(
              'shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border transition-colors',
              openRoomsCount > 0
                ? 'bg-rose-500/20 border-rose-400/45 text-rose-200 hover:bg-rose-500/30'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            )}
          >
            <Radio size={11} className={openRoomsCount > 0 ? 'text-rose-400' : 'text-slate-400'} aria-hidden="true" />
            <span className="tabular-nums">{openRoomsCount > 0 ? `${openRoomsCount} Ao Vivo` : 'Radar'}</span>
          </Link>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/55 border border-white/10 px-2.5 py-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-black text-amber-200 tabular-nums">
            <Coins size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
            <span>{staffCoins.toLocaleString('pt-BR')}</span>
          </span>
          <span className="text-[10px] font-bold text-slate-400 truncate">
            Sem XP • Fora do Ranking
          </span>
        </div>
      </div>
    )
  }

  const profile = telemetry?.profile
  const level = telemetry?.levelProgress?.level ?? profile?.level ?? 1
  const xpInLevel = telemetry?.levelProgress?.xpInLevel ?? 0
  const xpNextLevel = telemetry?.levelProgress?.xpNextLevel ?? 100
  const xpPct = Math.min(100, Math.max(profile ? 6 : 0, telemetry?.levelProgress?.percentage ?? 0))
  const coins = profile?.coins ?? 0
  const streak = profile?.streak ?? 0
  const duelWins = telemetry?.totalWins ?? profile?.duel_wins ?? 0
  const { tier } = getTierByWins(duelWins)
  const firstName = String(profile?.display_name || displayNameFallback || 'Jogador').split(' ')[0]

  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-1.5 py-1">
        <Link
          href={withAlunoParam(isFamilyReadOnly ? '/impacto-play' : '/impacto-play/avatar')}
          onClick={() => {
            playSfx.click()
            onNavigate?.()
          }}
          title={`${firstName} • Nível ${level} • ${coins} moedas`}
          className="relative group focus-visible:outline-2 focus-visible:outline-violet-400 rounded-xl"
        >
          <div
            className="p-0.5 rounded-2xl transition-transform duration-200 group-hover:scale-105"
            style={{ boxShadow: `0 0 18px ${tier.glow}` }}
          >
            <AvatarComposer
              avatarUrl={profile?.selected_avatar_url}
              backgroundUrl={profile?.selected_background_url}
              borderUrl={profile?.selected_border_url}
              stickerUrls={profile?.equipped_sticker_urls || []}
              passivePowerIds={profile?.equipped_passive_powers || []}
              size="xs"
              animate={false}
            />
          </div>
          <span className="absolute -bottom-1.5 -right-1.5 px-1.5 py-0.5 rounded-full bg-slate-950 border border-violet-400/55 text-[9px] font-black text-violet-200 shadow-md tabular-nums">
            Nv.{level}
          </span>
        </Link>
      </div>
    )
  }

  return (
    <div
      className={cn(
        'relative rounded-2xl p-3 overflow-hidden border transition-all',
        guardianPlayMode
          ? 'bg-gradient-to-br from-emerald-500/14 via-slate-900/90 to-cyan-500/12 border-emerald-400/35 shadow-[0_12px_28px_-16px_rgba(16,185,129,0.5)]'
          : isFamilyReadOnly
            ? 'bg-gradient-to-br from-cyan-500/12 via-slate-900/90 to-indigo-500/12 border-cyan-400/25'
            : 'bg-gradient-to-br from-violet-500/16 via-slate-900/90 to-fuchsia-500/10 border-violet-400/30 shadow-[0_12px_28px_-16px_rgba(139,92,246,0.45)]'
      )}
    >
      {/* Subtle top sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
      />

      <div className="flex items-center gap-2.5">
        <Link
          href={withAlunoParam(isFamilyReadOnly ? '/impacto-play' : '/impacto-play/avatar')}
          onClick={() => {
            playSfx.click()
            onNavigate?.()
          }}
          aria-label={isFamilyReadOnly ? `Perfil de ${firstName}` : 'Personalizar Capivara na Loja'}
          className="relative shrink-0 group focus-visible:outline-2 focus-visible:outline-cyan-300 rounded-xl"
        >
          <div
            className="rounded-xl p-0.5 transition-transform duration-200 group-hover:scale-105"
            style={{ boxShadow: `0 0 16px ${tier.glow}` }}
          >
            <AvatarComposer
              avatarUrl={profile?.selected_avatar_url}
              backgroundUrl={profile?.selected_background_url}
              borderUrl={profile?.selected_border_url}
              stickerUrls={profile?.equipped_sticker_urls || []}
              passivePowerIds={profile?.equipped_passive_powers || []}
              size="xs"
              animate={false}
            />
          </div>
          {!isFamilyReadOnly && (
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-violet-600 border border-white/40 flex items-center justify-center shadow"
            >
              <Sparkles size={9} className="text-amber-200" />
            </span>
          )}
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-xs font-black text-white truncate">{firstName}</span>
            <span
              className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 tabular-nums',
                tier.border
              )}
              style={{ background: tier.bg }}
            >
              <span aria-hidden="true">{tier.emoji}</span>
              <span className={tier.text}>Nv.{level}</span>
            </span>
          </div>

          {/* Plasma XP Bar */}
          <div className="mt-2">
            <div className="flex items-center justify-between text-[10px] font-bold text-slate-300/90 mb-1 tabular-nums">
              <span className="inline-flex items-center gap-1 text-violet-200">
                <Zap size={10} className="text-amber-300" aria-hidden="true" />
                {tier.name}
              </span>
              <span>
                {profile ? `${xpInLevel}/${xpNextLevel} XP` : 'Carregando...'}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Progresso de XP para o próximo nível"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={xpPct}
              className="relative h-2 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden"
            >
              <div
                className="relative h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400 transition-[width] duration-700 ease-out overflow-hidden"
                style={{ width: `${xpPct}%` }}
              >
                <span
                  aria-hidden="true"
                  className="play-xp-plasma absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Telemetry Micro-Pills */}
      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <div className="flex items-center justify-center gap-1 rounded-xl bg-amber-500/12 border border-amber-400/25 px-1.5 py-1 text-[11px] font-black text-amber-200 tabular-nums">
          <Coins size={12} className="text-amber-300 shrink-0" aria-hidden="true" />
          <span>{coins.toLocaleString('pt-BR')}</span>
        </div>
        <div className="flex items-center justify-center gap-1 rounded-xl bg-orange-500/12 border border-orange-400/25 px-1.5 py-1 text-[11px] font-black text-orange-200 tabular-nums">
          <Flame size={12} className="text-orange-400 shrink-0" aria-hidden="true" />
          <span>{streak}d</span>
        </div>
        <div className="flex items-center justify-center gap-1 rounded-xl bg-violet-500/12 border border-violet-400/25 px-1.5 py-1 text-[11px] font-black text-violet-200 tabular-nums">
          <Trophy size={12} className="text-violet-300 shrink-0" aria-hidden="true" />
          <span>{duelWins}V</span>
        </div>
      </div>
    </div>
  )
}

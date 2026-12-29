'use client'

import React, { useId, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, useReducedMotion } from 'framer-motion'
import {
  ArrowRight,
  ChevronRight,
  Coins,
  Flame,
  Hash,
  Loader2,
  Lock,
  Sparkles,
  Swords,
  Trophy,
  Tv,
  X,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { TierBadge } from '@/components/impacto-play/TierBadge'
import { FormattedCounter } from '@/components/impacto-play/ranking/FormattedCounter'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface StudentHubHeroProps {
  profile: any
  levelProgress: {
    level: number
    xpInLevel: number
    xpNextLevel: number
    percentage: number
  }
  totalWins?: number
  unlockedAchievementsCount: number
  totalAchievementsCount: number
  pinInput: string
  onPinChange: (next: string) => void
  joiningPin: boolean
  onJoinByPin: (cleanPin: string) => Promise<void> | void
  onOpenTiersModal: () => void
  withAlunoParam: (href: string) => string
}

function formatStreakLabel(streak: number) {
  const n = Number(streak || 0)
  return n === 1 ? '1 dia seguido' : `${n} dias seguidos`
}

export const StudentHubHero: React.FC<StudentHubHeroProps> = ({
  profile,
  levelProgress,
  totalWins,
  unlockedAchievementsCount,
  totalAchievementsCount,
  pinInput,
  onPinChange,
  joiningPin,
  onJoinByPin,
  onOpenTiersModal,
  withAlunoParam,
}) => {
  const reducedMotion = useReducedMotion()
  const pinInputId = useId()
  const pinHelpId = useId()
  const pinErrorId = useId()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [pinError, setPinError] = useState<string | null>(null)

  const cleanPin = pinInput.replace(/\D/g, '').slice(0, 6)
  const pinSlots = Array.from({ length: 6 }, (_, i) => cleanPin[i] || '')
  const firstName = String(profile.display_name || 'Estudante').split(' ')[0]
  const xpRemaining = Math.max(0, (levelProgress.xpNextLevel || 0) - (levelProgress.xpInLevel || 0))
  const xpPct = Math.min(100, Math.max(4, Number(levelProgress.percentage || 0)))

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (joiningPin) return
    if (cleanPin.length < 4) {
      setPinError('Digite 4 dígitos (sala privada) ou 6 dígitos (lousa).')
      inputRef.current?.focus()
      return
    }
    setPinError(null)
    await onJoinByPin(cleanPin)
  }

  return (
    <motion.header
      initial={reducedMotion ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
      className="play-card play-hub-hero rounded-2xl sm:rounded-[2rem] p-4 sm:p-6 lg:p-7 relative overflow-hidden border border-white/15"
    >
      {/* Stadium Dot Matrix & Volumetric Ambient Glows */}
      <div aria-hidden="true" className="play-arena-grid-bg pointer-events-none absolute inset-0 opacity-35" />
      <div
        aria-hidden="true"
        className="play-aurora-orb pointer-events-none absolute -top-24 -left-20 w-72 h-72 rounded-full bg-violet-600/24 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="play-aurora-orb-delayed pointer-events-none absolute -bottom-24 right-1/4 w-72 h-72 rounded-full bg-cyan-500/18 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 right-0 w-64 h-64 rounded-full bg-pink-500/16 blur-3xl"
      />

      <div className="relative z-10 play-hub-hero-grid">
        {/* Left: Interactive 3D Capivara Stage + Identity + XP + Telemetry */}
        <div className="flex flex-col md:flex-row items-center gap-5 lg:gap-6 flex-1 min-w-0">
          {/* Interactive 3D Avatar Showcase */}
          <div className="relative shrink-0 flex flex-col items-center justify-center self-center">
            <div
              aria-hidden="true"
              className="play-pedestal-pulse pointer-events-none absolute inset-1 rounded-[2.75rem] bg-gradient-to-tr from-violet-500/40 via-cyan-400/25 to-pink-500/40 blur-2xl"
            />
            <Link
              href={withAlunoParam('/impacto-play/avatar')}
              onClick={() => playSfx.click()}
              aria-label="Abrir estúdio para personalizar sua Capivara"
              className="group relative flex flex-col items-center rounded-[2.75rem] focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-4"
            >
              <AvatarComposer
                avatarUrl={profile.selected_avatar_url}
                backgroundUrl={profile.selected_background_url}
                borderUrl={profile.selected_border_url}
                stickerUrls={profile.equipped_sticker_urls || []}
                passivePowerIds={profile.equipped_passive_powers || []}
                size="2xl"
                className="play-hub-hero-avatar"
                isFloating
                interactiveGlow
              />
              <span className="mt-2.5 inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-950/90 group-hover:bg-violet-600/90 border border-white/20 group-hover:border-violet-300/60 text-xs font-black text-slate-100 group-hover:text-white shadow-lg transition-all group-hover:-translate-y-0.5 whitespace-nowrap">
                <Sparkles size={13} className="text-amber-300 shrink-0" aria-hidden="true" />
                <span>Personalizar</span>
              </span>
            </Link>
          </div>

          {/* Center Identity & Progression */}
          <div className="play-hub-hero-center flex-1 min-w-0 w-full space-y-3 text-center md:text-left">
            {/* Status Chips */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
              <button
                type="button"
                onClick={() => {
                  playSfx.click()
                  onOpenTiersModal()
                }}
                title="Ver todos os Tiers e Níveis"
                className="inline-flex items-center gap-1 rounded-xl cursor-pointer hover:brightness-110 hover:-translate-y-0.5 transition-all whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <TierBadge wins={totalWins ?? profile.duel_wins ?? 0} size="sm" />
              </button>

              <span className="px-3 py-1 rounded-xl bg-orange-500/18 border border-orange-400/40 text-orange-200 text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                <Flame size={13} className="text-orange-400 shrink-0" aria-hidden="true" />
                <span>{formatStreakLabel(profile.streak || 0)}</span>
              </span>

              <Link
                href={withAlunoParam('/impacto-play/avatar')}
                onClick={() => playSfx.click()}
                className="px-3 py-1 rounded-xl bg-amber-500/18 hover:bg-amber-500/28 border border-amber-400/40 text-amber-200 text-xs font-black inline-flex items-center gap-1.5 transition-all hover:-translate-y-0.5 whitespace-nowrap shrink-0"
              >
                <Coins size={13} className="text-amber-300 shrink-0" aria-hidden="true" />
                <FormattedCounter value={profile.coins || 0} suffix=" moedas" />
              </Link>
            </div>

            {/* Greeting */}
            <h1 className="text-2xl sm:text-3xl xl:text-[2.1rem] font-black text-white play-display leading-tight tracking-tight sm:whitespace-nowrap">
              Bora jogar, <span className="play-text-gradient-animated">{firstName}</span>!
            </h1>

            {/* Telemetry Ribbon + XP Progress Track */}
            <div className="space-y-2 max-w-xl mx-auto md:mx-0">
              <div className="play-hub-hero-telemetry rounded-xl bg-slate-950/45 border border-white/[0.08] px-2.5 sm:px-3.5 py-1.5 backdrop-blur-sm">
                <div
                  className="inline-flex items-center gap-1 min-w-0 whitespace-nowrap"
                  title={`XP Total: ${Number(profile.xp || 0).toLocaleString('pt-BR')}`}
                >
                  <Zap size={12} className="text-cyan-400/85 shrink-0" aria-hidden="true" />
                  <span className="font-bold text-slate-100 tabular-nums">
                    <FormattedCounter value={profile.xp || 0} />
                  </span>
                  <span className="text-slate-400 font-medium">XP</span>
                </div>

                <span aria-hidden="true" className="h-3 w-px bg-white/10 shrink-0" />

                <Link
                  href={withAlunoParam('/impacto-play/duelos')}
                  onClick={() => playSfx.click()}
                  title={`Vitórias: ${Number(profile.duel_wins || 0).toLocaleString('pt-BR')}`}
                  aria-label={`Vitórias: ${Number(profile.duel_wins || 0).toLocaleString('pt-BR')}`}
                  className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 -mx-1.5 -my-0.5 hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-rose-400"
                >
                  <Swords size={12} className="text-rose-400/85 shrink-0" aria-hidden="true" />
                  <span className="font-bold text-slate-100 group-hover:text-white tabular-nums transition-colors">
                    <FormattedCounter value={profile.duel_wins || 0} />
                  </span>
                  <span className="text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
                    <span className="play-hub-telemetry-label-short">vit.</span>
                    <span className="play-hub-telemetry-label-full">vitórias</span>
                  </span>
                </Link>

                <span aria-hidden="true" className="h-3 w-px bg-white/10 shrink-0" />

                <Link
                  href={withAlunoParam('/impacto-play/missoes')}
                  onClick={() => playSfx.click()}
                  title={`Troféus: ${unlockedAchievementsCount} de ${totalAchievementsCount}`}
                  aria-label={`Troféus: ${unlockedAchievementsCount} de ${totalAchievementsCount}`}
                  className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 -mx-1.5 -my-0.5 hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-amber-400"
                >
                  <Trophy size={12} className="text-amber-400/85 shrink-0" aria-hidden="true" />
                  <span className="font-bold text-slate-100 group-hover:text-white tabular-nums transition-colors">
                    {unlockedAchievementsCount}
                    <span className="text-slate-500 font-semibold">/{totalAchievementsCount}</span>
                  </span>
                  <span className="text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
                    <span className="play-hub-telemetry-label-short">trof.</span>
                    <span className="play-hub-telemetry-label-full">troféus</span>
                  </span>
                </Link>

                <span aria-hidden="true" className="h-3 w-px bg-white/10 shrink-0" />

                <Link
                  href={withAlunoParam('/impacto-play/ranking')}
                  onClick={() => playSfx.click()}
                  title={`Melhor sequência: ${Math.max(profile.best_streak || 0, profile.streak || 0)} dias`}
                  aria-label={`Melhor sequência: ${Math.max(profile.best_streak || 0, profile.streak || 0)} dias`}
                  className="group inline-flex items-center gap-1 min-w-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 -mx-1.5 -my-0.5 hover:bg-white/[0.06] transition-colors focus-visible:outline-2 focus-visible:outline-violet-400"
                >
                  <Sparkles size={12} className="text-violet-400/85 shrink-0" aria-hidden="true" />
                  <span className="font-bold text-slate-100 group-hover:text-white tabular-nums transition-colors">
                    <FormattedCounter value={Math.max(profile.best_streak || 0, profile.streak || 0)} suffix="d" />
                  </span>
                  <span className="text-slate-400 group-hover:text-slate-300 font-medium transition-colors">
                    <span className="play-hub-telemetry-label-short">seq.</span>
                    <span className="play-hub-telemetry-label-full">melhor seq.</span>
                  </span>
                </Link>
              </div>

              {/* XP Progress Track */}
              <div className="rounded-2xl bg-slate-950/65 border border-white/12 px-3.5 py-3 space-y-2">
                <div className="flex flex-wrap min-[420px]:flex-nowrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0 whitespace-nowrap">
                    <span className="px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-violet-600 to-cyan-500 text-white font-black tabular-nums shadow shrink-0">
                      Nível {levelProgress.level}
                    </span>
                    <span className="font-bold text-slate-200 tabular-nums whitespace-nowrap">
                      {levelProgress.xpInLevel.toLocaleString('pt-BR')} / {levelProgress.xpNextLevel.toLocaleString('pt-BR')} XP
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      playSfx.click()
                      onOpenTiersModal()
                    }}
                    className="text-[11px] font-black text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>Faltam {xpRemaining.toLocaleString('pt-BR')} XP p/ Nív. {levelProgress.level + 1}</span>
                    <ChevronRight size={13} aria-hidden="true" className="shrink-0" />
                  </button>
                </div>

                <div className="h-3 w-full rounded-full bg-white/10 overflow-hidden p-0.5">
                  <motion.div
                    initial={reducedMotion ? false : { width: 0 }}
                    animate={{ width: `${xpPct}%` }}
                    transition={{ duration: 0.75, ease: 'easeOut' }}
                    className="relative h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-pink-500 shadow-[0_0_14px_rgba(34,211,238,0.6)] overflow-hidden"
                  >
                    <span
                      aria-hidden="true"
                      className="play-timer-beam pointer-events-none absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                    />
                  </motion.div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Quick Join by PIN Portal */}
        <motion.form
          onSubmit={handlePinSubmit}
          noValidate
          initial={reducedMotion ? false : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="play-hub-hero-pin relative overflow-hidden rounded-2xl sm:rounded-3xl bg-slate-950/82 backdrop-blur-xl border border-cyan-400/35 p-4 sm:p-[18px] space-y-3 shadow-[0_18px_46px_-18px_rgba(34,211,238,0.45)]"
        >
          {/* Top animated accent beam */}
          <span
            aria-hidden="true"
            className="play-pin-glow-pulse pointer-events-none absolute inset-x-4 top-0 h-[2px] rounded-full bg-gradient-to-r from-transparent via-cyan-400 to-transparent"
          />

          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={pinInputId}
              className="text-[11px] font-black uppercase tracking-[0.06em] text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Hash size={13} className="text-cyan-400 shrink-0" aria-hidden="true" />
              <span>Entrar com PIN da Sala</span>
            </label>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/18 border border-emerald-400/40 text-[10px] font-black text-emerald-200 whitespace-nowrap shrink-0">
              <span className="play-arena-beacon w-1.5 h-1.5 rounded-full bg-emerald-400 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Ao Vivo</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                ref={inputRef}
                id={pinInputId}
                name="hub_room_pin"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                maxLength={6}
                disabled={joiningPin}
                value={cleanPin}
                onChange={e => {
                  const next = e.target.value.replace(/\D/g, '').slice(0, 6)
                  onPinChange(next)
                  if (pinError && next.length >= 4) setPinError(null)
                }}
                aria-invalid={pinError ? 'true' : undefined}
                aria-describedby={pinError ? `${pinHelpId} ${pinErrorId}` : pinHelpId}
                placeholder="Ex: 482910"
                className={cn(
                  'w-full min-h-[46px] rounded-2xl bg-slate-900/95 border px-3 pr-8 text-center font-mono text-base sm:text-lg font-black tracking-[0.16em] text-white placeholder:font-sans placeholder:text-sm placeholder:font-bold placeholder:tracking-normal placeholder:text-slate-400 transition-colors focus-visible:outline-2 focus-visible:outline-cyan-400',
                  pinError
                    ? 'border-rose-400'
                    : cleanPin.length >= 4
                      ? 'border-cyan-400/70 shadow-[0_0_18px_-6px_rgba(34,211,238,0.55)]'
                      : 'border-white/18 hover:border-white/35'
                )}
              />
              {cleanPin.length > 0 && !joiningPin && (
                <button
                  type="button"
                  onClick={() => {
                    onPinChange('')
                    setPinError(null)
                    inputRef.current?.focus()
                  }}
                  aria-label="Limpar código PIN"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <motion.button
              type="submit"
              disabled={joiningPin}
              whileHover={reducedMotion || joiningPin ? undefined : { scale: 1.03 }}
              whileTap={reducedMotion || joiningPin ? undefined : { scale: 0.97 }}
              className="play-power-sheen min-h-[46px] px-4 py-2.5 rounded-2xl bg-gradient-to-r from-cyan-500 via-violet-600 to-pink-600 hover:brightness-110 text-white font-black text-sm inline-flex items-center justify-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {joiningPin ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
              ) : (
                <>
                  <span>Entrar</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </>
              )}
            </motion.button>
          </div>

          {/* 6-slot visual indicator */}
          <div className="flex items-center justify-between gap-2" aria-hidden="true">
            <div className="flex items-center gap-1.5">
              {pinSlots.map((d, i) => (
                <motion.span
                  key={i}
                  animate={
                    reducedMotion
                      ? undefined
                      : { scale: d ? [1, 1.16, 1] : 1 }
                  }
                  transition={{ duration: 0.22 }}
                  className={cn(
                    'w-5 h-1.5 rounded-full transition-colors',
                    d
                      ? i < 4
                        ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.75)]'
                        : 'bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.75)]'
                      : 'bg-white/14'
                  )}
                />
              ))}
            </div>
            <span className="text-[10.5px] font-bold text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
              {cleanPin.length >= 4 ? '✓ Código pronto' : '4 ou 6 dígitos'}
            </span>
          </div>

          <p
            id={pinHelpId}
            className="text-[10.5px] text-slate-300 leading-none flex flex-wrap min-[380px]:flex-nowrap items-center gap-1 whitespace-nowrap"
          >
            <span className="inline-flex items-center gap-1 text-cyan-200 font-bold whitespace-nowrap shrink-0">
              <Tv size={11} aria-hidden="true" /> 6 dígitos
            </span>
            <span>da lousa ou</span>
            <span className="inline-flex items-center gap-1 text-violet-200 font-bold whitespace-nowrap shrink-0">
              <Lock size={11} aria-hidden="true" /> 4 dígitos
            </span>
            <span>de um colega.</span>
          </p>

          {pinError && (
            <p id={pinErrorId} role="status" aria-live="polite" className="text-xs font-bold text-rose-300">
              {pinError}
            </p>
          )}
        </motion.form>
      </div>
    </motion.header>
  )
}

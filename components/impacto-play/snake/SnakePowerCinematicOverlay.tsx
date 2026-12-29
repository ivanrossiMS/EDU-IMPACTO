'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  SNAKE_ARENA_WEATHERS,
  SNAKE_POWERS,
  type SnakeArenaWeatherId,
  type SnakePowerId,
} from '@/lib/impacto-play/snake/types'

export interface SnakePowerToastState {
  id: string
  powerId?: SnakePowerId
  headline: string
  detail: string
  icon: string
  color: string
}

export interface SnakeCinematicEventFlash {
  id: string
  headline: string
  subline?: string
  icon: string
  color: string
  secondaryColor?: string
}

interface SnakePowerCinematicOverlayProps {
  activePower: SnakePowerId | null
  powerRemainingMs: number
  powerActivationSeq?: number
  toast: SnakePowerToastState | null
  localBoosting?: boolean
  weatherId?: SnakeArenaWeatherId
  weatherRemainingSec?: number
  weatherSeq?: number
  killStreak?: number
  eventFlash?: SnakeCinematicEventFlash | null
}

const SHORT_POWER_CUES: Record<SnakePowerId, string> = {
  shield: 'Protege contra colisões e destrói minas',
  magnet: 'Atrai orbes e gemas em espiral',
  ghost: 'Atravessa adversários sem colidir',
  turbo: 'Velocidade sônica infinita ativa',
  freeze: 'Congela adversários próximos',
  second_chance: 'Ressuscita em área segura se cair',
  teleport: 'Dobra espacial com escudo ativo',
  split: 'Clone holográfico tático em campo',
  hurricane: 'Vórtice gigante suga tudo ao redor',
  phoenix: 'Renasce das cinzas com explosão',
  dominance: 'Invencível + crescimento contínuo',
  lightning_dash: 'Surtos elétricos frontais eletrocutam rivais',
  bomb_trail: 'Solta micro-bombas explosivas pela cauda',
  vampire_bite: 'Drena massa de rivais próximos em tempo real',
  prism_wall: 'Cristaliza rastro em barreira sólida',
  black_hole: 'Vórtice suga orbes e pontos do corpo rival',
  chrono_field: 'Bolha temporal desacelera inimigos em 55%',
  midas_touch: 'Orbes de Ouro 2,5× e chuva de moedas',
  stealth_cloak: 'Camuflagem 88% e invisível no minimapa',
}

const FLOATING_SPARKS = Array.from({ length: 16 }, (_, i) => ({
  id: i,
  leftPct: 5 + ((i * 6.2) % 90),
  delay: (i % 7) * 0.32,
  dur: 2.2 + (i % 4) * 0.42,
  size: 10 + (i % 3) * 4,
}))

const WARP_STREAKS = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  angle: i * 30,
  delay: (i % 4) * 0.14,
}))

export const SnakePowerCinematicOverlay: React.FC<SnakePowerCinematicOverlayProps> = React.memo(({
  activePower,
  powerRemainingMs,
  powerActivationSeq = 0,
  toast,
  localBoosting = false,
  weatherId = 'normal',
  weatherRemainingSec = 0,
  weatherSeq = 0,
  killStreak = 0,
  eventFlash = null,
}) => {
  const prefersReduced = useReducedMotion()
  const activeMeta = activePower ? SNAKE_POWERS[activePower] : null
  const weatherMeta = weatherId !== 'normal' ? SNAKE_ARENA_WEATHERS[weatherId] : null
  const remainingSec = Math.max(0, Math.ceil(powerRemainingMs / 1000))
  const totalDurationMs = activeMeta?.durationMs || 10_000
  const pct = activePower ? Math.max(0, Math.min(100, (powerRemainingMs / totalDurationMs) * 100)) : 0
  const isPowerEndingSoon = activePower !== null && remainingSec <= 3
  const showEventToast = Boolean(toast && (!activePower || !toast.powerId || toast.powerId !== activePower))

  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none">
      {/* 0. Cosmic Weather Mutator Atmospheric Layer */}
      <AnimatePresence>
        {weatherMeta && (
          <motion.div
            key={`weather-atmo-${weatherId}-${weatherSeq}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45 }}
            className="absolute inset-0"
          >
            <div
              className="absolute inset-0"
              style={{
                boxShadow:
                  weatherId === 'blackout_neon'
                    ? 'inset 0 0 180px rgba(2, 6, 23, 0.92), inset 0 0 70px rgba(168, 85, 247, 0.35)'
                    : `inset 0 0 120px ${weatherMeta.color}36`,
              }}
            />
            {!prefersReduced && weatherId === 'super_turbo' && (
              <motion.div
                animate={{ opacity: [0.22, 0.48, 0.22], rotate: [0, 8, 0] }}
                transition={{ duration: 0.85, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute -inset-10"
                style={{
                  background:
                    'repeating-conic-gradient(from 0deg at 50% 50%, rgba(250,204,21,0.22) 0deg 2deg, transparent 2deg 14deg)',
                  maskImage: 'radial-gradient(circle at center, transparent 48%, black 88%)',
                  WebkitMaskImage: 'radial-gradient(circle at center, transparent 48%, black 88%)',
                }}
              />
            )}
            {!prefersReduced && weatherId === 'gem_fever' &&
              FLOATING_SPARKS.slice(0, 10).map(sp => (
                <motion.span
                  key={`wfever-${sp.id}`}
                  initial={{ y: '104vh', opacity: 0 }}
                  animate={{ y: ['102vh', '-8vh'], opacity: [0, 0.75, 0] }}
                  transition={{ duration: sp.dur + 0.6, delay: sp.delay, repeat: Infinity, ease: 'easeOut' }}
                  style={{ left: `${sp.leftPct}%`, fontSize: sp.size }}
                  className="absolute top-0"
                >
                  💎
                </motion.span>
              ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. Activation Shockwave Burst + Full-Screen Chromatic Impact Flash */}
      <AnimatePresence>
        {activePower && activeMeta && !prefersReduced && (
          <React.Fragment key={`burst-wrap-${activePower}-${powerActivationSeq}`}>
            <motion.div
              initial={{ opacity: 0.55 }}
              animate={{ opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.42, ease: 'easeOut' }}
              className="absolute inset-0"
              style={{
                background: `radial-gradient(circle at 50% 50%, ${activeMeta.color}44 0%, ${activeMeta.secondaryColor}26 48%, transparent 82%)`,
              }}
            />
            <motion.div
              initial={{ opacity: 0.95, scale: 0.25 }}
              animate={{ opacity: 0, scale: 2.6 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[38vmax] h-[38vmax] rounded-full border-4"
              style={{
                borderColor: activeMeta.color,
                boxShadow: `0 0 90px ${activeMeta.color}99, inset 0 0 54px ${activeMeta.secondaryColor}77`,
              }}
            />
            <motion.div
              initial={{ opacity: 0.75, scale: 0.45 }}
              animate={{ opacity: 0, scale: 2.15 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.65, delay: 0.06, ease: 'easeOut' }}
              className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[26vmax] h-[26vmax] rounded-full border-2"
              style={{
                borderColor: '#ffffff',
                boxShadow: `0 0 50px ${activeMeta.secondaryColor}`,
              }}
            />
          </React.Fragment>
        )}
      </AnimatePresence>

      {/* 1B. Full-Screen Cinematic Event Flash (Near-Miss / Vault Break / Bounty / Weather Shift) */}
      <AnimatePresence>
        {eventFlash && !prefersReduced && (
          <motion.div
            key={`ev-flash-${eventFlash.id}`}
            initial={{ opacity: 0, scale: 0.86 }}
            animate={{ opacity: [0, 1, 1, 0], scale: [0.86, 1.03, 1, 1.06] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 1.45, times: [0, 0.16, 0.78, 1], ease: 'easeOut' }}
            className="absolute inset-x-0 top-[22%] flex flex-col items-center justify-center px-4"
          >
            <div
              className="rounded-3xl px-6 py-3 border-2 shadow-2xl flex items-center gap-3"
              style={{
                background: `linear-gradient(135deg, rgba(2,6,23,0.95), ${eventFlash.color}36)`,
                borderColor: `${eventFlash.color}cc`,
                boxShadow: `0 0 55px ${eventFlash.color}66`,
              }}
            >
              <span className="text-2xl sm:text-3xl drop-shadow">{eventFlash.icon}</span>
              <div className="text-left">
                <p className="text-sm sm:text-base font-black tracking-wide text-white uppercase">
                  {eventFlash.headline}
                </p>
                {eventFlash.subline && (
                  <p className="text-[11px] sm:text-xs font-bold text-slate-200">{eventFlash.subline}</p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 2. Full-Duration Atmospheric & Thematic VFX (persists across entire screen until power ends!) */}
      <AnimatePresence>
        {(activePower || localBoosting) && (
          <motion.div
            key={activePower ? `fx-${activePower}` : 'fx-turbo-edge'}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28 }}
            className="absolute inset-0"
          >
            {/* Deep colored radial perimeter glow */}
            <div
              className="absolute inset-0 transition-colors duration-300"
              style={{
                boxShadow: activeMeta
                  ? `inset 0 0 145px ${activeMeta.color}5c, inset 0 0 46px ${activeMeta.secondaryColor}4d`
                  : localBoosting
                    ? 'inset 0 0 95px rgba(56,189,248,0.34)'
                    : undefined,
              }}
            />

            {/* Luminous perimeter border frame */}
            {activeMeta && (
              <motion.div
                animate={
                  prefersReduced
                    ? undefined
                    : {
                        opacity: isPowerEndingSoon ? [0.45, 0.95, 0.45] : [0.55, 0.88, 0.55],
                      }
                }
                transition={{ duration: isPowerEndingSoon ? 0.5 : 1.45, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute inset-1.5 sm:inset-2.5 rounded-[1.5rem] sm:rounded-[2rem] border-2"
                style={{
                  borderColor: `${activeMeta.color}99`,
                  boxShadow: `0 0 32px ${activeMeta.color}55, inset 0 0 26px ${activeMeta.secondaryColor}38`,
                }}
              />
            )}

            {/* Turbo / Lightning Dash / Hyper-Speed Corner Warp Streaks */}
            {!prefersReduced && (activePower === 'turbo' || activePower === 'lightning_dash' || localBoosting) && (
              <>
                <motion.div
                  animate={{ opacity: [0.34, 0.68, 0.34], scale: [0.98, 1.03, 0.98], rotate: [0, 6, 0] }}
                  transition={{ duration: 0.65, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute -inset-8"
                  style={{
                    background:
                      activePower === 'lightning_dash'
                        ? 'repeating-conic-gradient(from 0deg at 50% 50%, rgba(250,204,21,0.3) 0deg 2deg, rgba(56,189,248,0.22) 2deg 4deg, transparent 4deg 14deg)'
                        : 'repeating-conic-gradient(from 0deg at 50% 50%, rgba(56,189,248,0.28) 0deg 2.2deg, transparent 2.2deg 13deg)',
                    maskImage: 'radial-gradient(circle at center, transparent 42%, black 82%)',
                    WebkitMaskImage: 'radial-gradient(circle at center, transparent 42%, black 82%)',
                  }}
                />
                {activePower === 'lightning_dash' &&
                  WARP_STREAKS.map(ws => (
                    <motion.div
                      key={`lbolt-${ws.id}`}
                      animate={{ opacity: [0, 0.85, 0], scaleX: [0.5, 1.25, 0.5] }}
                      transition={{ duration: 0.9, delay: ws.delay, repeat: Infinity, ease: 'easeOut' }}
                      style={{ transform: `rotate(${ws.angle}deg)` }}
                      className="absolute left-1/2 top-1/2 w-[55vmax] h-[2px] origin-left bg-gradient-to-r from-transparent via-yellow-300/80 to-cyan-300"
                    />
                  ))}
              </>
            )}

            {/* Shield / Prism Wall Force-Field Energy Frame */}
            {!prefersReduced && (activePower === 'shield' || activePower === 'prism_wall') && (
              <>
                <motion.div
                  animate={{ opacity: [0.28, 0.58, 0.28], scale: [0.995, 1.005, 0.995] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute inset-0"
                  style={{
                    background:
                      activePower === 'prism_wall'
                        ? 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(45,212,191,0.26) 92%, rgba(56,189,248,0.38) 100%)'
                        : 'radial-gradient(circle at 50% 50%, transparent 54%, rgba(34,211,238,0.24) 94%, rgba(59,130,246,0.34) 100%)',
                  }}
                />
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
                  className="absolute inset-0 opacity-45"
                  style={{
                    background:
                      activePower === 'prism_wall'
                        ? 'conic-gradient(from 0deg at 50% 50%, rgba(45,212,191,0.4) 0deg, transparent 50deg, rgba(224,242,254,0.32) 180deg, transparent 230deg, rgba(45,212,191,0.4) 360deg)'
                        : 'conic-gradient(from 0deg at 50% 50%, rgba(34,211,238,0.35) 0deg, transparent 55deg, rgba(59,130,246,0.32) 180deg, transparent 235deg, rgba(34,211,238,0.35) 360deg)',
                    maskImage: 'radial-gradient(circle at center, transparent 58%, black 92%)',
                    WebkitMaskImage: 'radial-gradient(circle at center, transparent 58%, black 92%)',
                  }}
                />
              </>
            )}

            {/* Freeze / Chrono Field Frost & Temporal Perimeter */}
            {!prefersReduced && (activePower === 'freeze' || activePower === 'chrono_field') && (
              <>
                <motion.div
                  animate={{ opacity: [0.42, 0.72, 0.42] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute inset-0"
                  style={{
                    background:
                      activePower === 'chrono_field'
                        ? 'radial-gradient(circle at 50% 50%, transparent 46%, rgba(34,211,238,0.28) 88%, rgba(167,139,250,0.44) 100%)'
                        : 'radial-gradient(circle at 50% 50%, transparent 48%, rgba(125,211,252,0.32) 90%, rgba(224,242,254,0.52) 100%)',
                  }}
                />
                {activePower === 'chrono_field' && (
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[78vmax] h-[78vmax] rounded-full border border-dashed border-cyan-300/35"
                  />
                )}
                {FLOATING_SPARKS.map(sp => (
                  <motion.span
                    key={`ice-${sp.id}`}
                    initial={{ y: -24, opacity: 0 }}
                    animate={{ y: ['0vh', '104vh'], opacity: [0, 0.85, 0.85, 0], rotate: [0, 180] }}
                    transition={{ duration: sp.dur, delay: sp.delay, repeat: Infinity, ease: 'linear' }}
                    style={{ left: `${sp.leftPct}%`, fontSize: sp.size }}
                    className="absolute top-0 text-sky-200 drop-shadow-[0_0_8px_rgba(125,211,252,0.8)]"
                  >
                    {activePower === 'chrono_field' ? '⏳' : '❄️'}
                  </motion.span>
                ))}
              </>
            )}

            {/* Magnet / Hurricane / Teleport / Black Hole Swirling Vortex Rings */}
            {!prefersReduced &&
              (activePower === 'magnet' ||
                activePower === 'hurricane' ||
                activePower === 'teleport' ||
                activePower === 'black_hole') && (
                <>
                  <motion.div
                    animate={{ rotate: activePower === 'magnet' || activePower === 'black_hole' ? -360 : 360 }}
                    transition={{
                      duration:
                        activePower === 'black_hole'
                          ? 2.1
                          : activePower === 'hurricane'
                            ? 2.6
                            : activePower === 'teleport'
                              ? 3.5
                              : 5,
                      repeat: Infinity,
                      ease: 'linear',
                    }}
                    className="absolute inset-0 opacity-55"
                    style={{
                      background:
                        activePower === 'black_hole'
                          ? 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(168,85,247,0.48) 70deg, transparent 150deg, rgba(99,102,241,0.44) 240deg, transparent 360deg)'
                          : activePower === 'hurricane'
                            ? 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(96,165,250,0.38) 80deg, transparent 170deg, rgba(167,139,250,0.34) 260deg, transparent 360deg)'
                            : activePower === 'teleport'
                              ? 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(232,121,249,0.4) 70deg, transparent 160deg, rgba(34,211,238,0.36) 250deg, transparent 360deg)'
                              : 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(167,139,250,0.36) 75deg, transparent 180deg, rgba(232,121,249,0.32) 265deg, transparent 360deg)',
                      maskImage: 'radial-gradient(circle at center, transparent 44%, black 88%)',
                      WebkitMaskImage: 'radial-gradient(circle at center, transparent 44%, black 88%)',
                    }}
                  />
                  {activePower === 'black_hole' && (
                    <motion.div
                      animate={{ scale: [1.18, 0.86, 1.18], opacity: [0.35, 0.65, 0.35] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 50%, transparent 40%, rgba(139,92,246,0.28) 78%, rgba(15,23,42,0.75) 100%)',
                      }}
                    />
                  )}
                </>
              )}

            {/* Ghost / Split / Stealth Cloak Spectral Shimmer */}
            {!prefersReduced && (activePower === 'ghost' || activePower === 'split' || activePower === 'stealth_cloak') && (
              <motion.div
                animate={{ opacity: [0.28, 0.56, 0.28], y: ['-4%', '4%', '-4%'] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                className="absolute -inset-6"
                style={{
                  background:
                    activePower === 'stealth_cloak'
                      ? 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(16,185,129,0.28) 90%, rgba(15,23,42,0.5) 100%)'
                      : activePower === 'split'
                        ? 'radial-gradient(circle at 50% 50%, transparent 50%, rgba(52,211,153,0.26) 90%, rgba(34,211,238,0.34) 100%)'
                        : 'linear-gradient(180deg, rgba(129,140,248,0.28) 0%, transparent 28%, transparent 72%, rgba(52,211,153,0.26) 100%)',
                }}
              />
            )}

            {/* Phoenix / Dominance / Second Chance / Midas / Vampire / Bomb Rising Embers & Royal Aura */}
            {!prefersReduced &&
              (activePower === 'phoenix' ||
                activePower === 'dominance' ||
                activePower === 'second_chance' ||
                activePower === 'midas_touch' ||
                activePower === 'vampire_bite' ||
                activePower === 'bomb_trail') && (
                <>
                  <motion.div
                    animate={{ opacity: [0.34, 0.68, 0.34] }}
                    transition={{ duration: 1.15, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute inset-0"
                    style={{
                      background:
                        activePower === 'midas_touch'
                          ? 'radial-gradient(circle at 50% 50%, transparent 46%, rgba(251,191,36,0.36) 92%, rgba(254,240,138,0.44) 100%)'
                          : activePower === 'vampire_bite'
                            ? 'radial-gradient(circle at 50% 50%, transparent 48%, rgba(225,29,72,0.38) 92%, rgba(192,132,252,0.38) 100%)'
                            : activePower === 'bomb_trail'
                              ? 'radial-gradient(circle at 50% 50%, transparent 48%, rgba(251,113,133,0.34) 92%, rgba(249,115,22,0.42) 100%)'
                              : activePower === 'dominance'
                                ? 'radial-gradient(circle at 50% 50%, transparent 48%, rgba(250,204,21,0.34) 94%, rgba(249,115,22,0.42) 100%)'
                                : activePower === 'phoenix'
                                  ? 'radial-gradient(circle at 50% 50%, transparent 48%, rgba(249,115,22,0.34) 94%, rgba(250,204,21,0.4) 100%)'
                                  : 'radial-gradient(circle at 50% 50%, transparent 50%, rgba(251,113,133,0.32) 94%, rgba(244,63,94,0.38) 100%)',
                    }}
                  />
                  {FLOATING_SPARKS.slice(0, 12).map(sp => (
                    <motion.span
                      key={`ember-${sp.id}`}
                      initial={{ y: '104vh', opacity: 0 }}
                      animate={{ y: ['102vh', '-6vh'], opacity: [0, 0.92, 0.92, 0] }}
                      transition={{ duration: sp.dur, delay: sp.delay, repeat: Infinity, ease: 'easeOut' }}
                      style={{ left: `${sp.leftPct}%`, fontSize: sp.size }}
                      className="absolute top-0"
                    >
                      {activePower === 'dominance'
                        ? '👑'
                        : activePower === 'phoenix'
                          ? '🔥'
                          : activePower === 'midas_touch'
                            ? '🪙'
                            : activePower === 'vampire_bite'
                              ? '🩸'
                              : activePower === 'bomb_trail'
                                ? '💥'
                                : '💖'}
                    </motion.span>
                  ))}
                </>
              )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. Simplified, Modern & High-Visibility Power HUD (above thumb controls on mobile; below center clock on md+) */}
      <div className="absolute bottom-[calc(max(1rem,env(safe-area-inset-bottom,0px))+6.5rem)] md:bottom-auto md:top-3.5 left-1/2 -translate-x-1/2 [@media(min-width:768px)_and_(min-height:521px)]:pt-[76px] [@media(min-width:768px)_and_(max-height:520px)]:pt-[50px] flex flex-col items-center gap-2 [@media(max-height:520px)]:gap-1 px-3 w-full max-w-sm [@media(min-width:768px)_and_(min-height:521px)]:max-w-md [@media(min-width:768px)_and_(max-height:520px)]:max-w-xs">
        {/* Weather Mutator & Kill-Streak Chips */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {weatherMeta && weatherRemainingSec > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-full bg-slate-950/92 border px-3 py-1 shadow-lg flex items-center gap-1.5"
              style={{
                borderColor: `${weatherMeta.color}99`,
                boxShadow: `0 0 18px ${weatherMeta.color}44`,
              }}
            >
              <span className="text-xs">{weatherMeta.icon}</span>
              <span className="text-[11px] font-black text-white">{weatherMeta.name}</span>
              <span className="text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-full bg-white/10 text-cyan-200">
                {weatherRemainingSec}s
              </span>
            </motion.div>
          )}
          {killStreak >= 3 && (
            <motion.div
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="rounded-full bg-gradient-to-r from-orange-500/90 to-rose-500/90 border border-amber-300/70 px-3 py-1 shadow-lg flex items-center gap-1"
            >
              <span className="text-xs">🔥</span>
              <span className="text-[11px] font-black text-white">SEQUÊNCIA {killStreak}×</span>
            </motion.div>
          )}
        </div>

        <AnimatePresence mode="wait">
          {activeMeta && activePower && (
            <motion.div
              key={`hud-power-${activePower}`}
              initial={{ opacity: 0, y: 12, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="w-full rounded-2xl bg-slate-950/94 border-2 px-3 py-2 md:px-3.5 md:py-2.5 shadow-2xl overflow-hidden relative"
              style={{
                borderColor: `${activeMeta.color}bb`,
                boxShadow: `0 14px 38px -10px ${activeMeta.color}88, inset 0 1px 0 rgba(255,255,255,0.18)`,
              }}
            >
              {/* Subtle colored header sheen */}
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-20 pointer-events-none"
                style={{
                  background: `linear-gradient(110deg, ${activeMeta.color}44 0%, transparent 55%, ${activeMeta.secondaryColor}44 100%)`,
                }}
              />

              <div className="relative z-10 flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-xl shrink-0 border shadow-lg"
                  style={{
                    background: `linear-gradient(135deg, ${activeMeta.color}40, ${activeMeta.secondaryColor}30)`,
                    borderColor: `${activeMeta.color}99`,
                    boxShadow: `0 0 18px ${activeMeta.color}55`,
                  }}
                >
                  {activeMeta.icon}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="text-[10px] font-black uppercase tracking-widest px-1.5 py-0.5 rounded-md border"
                      style={{
                        background: `${activeMeta.color}25`,
                        borderColor: `${activeMeta.color}66`,
                        color: '#ffffff',
                      }}
                    >
                      PODER ATIVO
                    </span>
                    <span className="text-sm sm:text-[15px] font-black text-white truncate">
                      {activeMeta.name}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-slate-200 truncate mt-0.5">
                    {SHORT_POWER_CUES[activePower]}
                  </p>
                </div>

                <div
                  className={`shrink-0 min-w-[54px] h-10 px-2.5 rounded-xl border flex items-center justify-center font-black tabular-nums text-base sm:text-lg text-white ${
                    isPowerEndingSoon && !prefersReduced ? 'animate-pulse' : ''
                  }`}
                  style={{
                    background: isPowerEndingSoon
                      ? 'rgba(244,63,94,0.35)'
                      : `linear-gradient(135deg, ${activeMeta.color}44, ${activeMeta.secondaryColor}38)`,
                    borderColor: isPowerEndingSoon ? 'rgba(251,113,133,0.85)' : `${activeMeta.color}99`,
                  }}
                >
                  {remainingSec}s
                </div>
              </div>

              {/* Smooth Full-Width Live Countdown Bar (GPU transform scaleX) */}
              <div className="relative z-10 mt-2 h-1.5 w-full rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full w-full origin-left rounded-full transition-transform duration-150 ease-linear"
                  style={{
                    transform: `scaleX(${pct / 100})`,
                    background: `linear-gradient(90deg, ${activeMeta.color}, ${activeMeta.secondaryColor}, #ffffff)`,
                    boxShadow: `0 0 12px ${activeMeta.color}`,
                  }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Secondary Brief Event Chip (never hides or replaces the Active Power HUD) */}
        <AnimatePresence>
          {showEventToast && toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="max-w-sm rounded-full bg-slate-950/92 border px-3.5 py-1.5 shadow-xl flex items-center gap-2"
              style={{ borderColor: `${toast.color}77` }}
            >
              <span className="text-sm shrink-0">{toast.icon}</span>
              <span className="text-xs font-black text-white truncate">{toast.headline}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
})

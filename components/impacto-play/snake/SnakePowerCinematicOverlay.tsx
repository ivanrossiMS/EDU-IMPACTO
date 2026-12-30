'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  SNAKE_ARENA_WEATHERS,
  SNAKE_POWERS,
  type SnakeArenaWeatherId,
  type SnakePowerId,
} from '@/lib/impacto-play/snake/types'
import {
  getSnakePowerDurationMs,
  getSnakePowerDynamicShortCue,
  type SnakePowerEffectsConfig,
} from '@/lib/impacto-play/snake/snakeArenaConfig'
import {
  SnakePhoenixExplosionCinematic,
  type SnakePhoenixExplosionState,
} from '@/components/impacto-play/snake/SnakePhoenixExplosionCinematic'
import {
  SnakeMidasCinematic,
  type SnakeMidasCinematicState,
} from '@/components/impacto-play/snake/SnakeMidasCinematic'
import {
  SnakeBossCinematic,
  type SnakeBossCinematicState,
} from '@/components/impacto-play/snake/SnakeBossCinematic'
import {
  SnakeLightningWhipCinematic,
  type SnakeLightningWhipCinematicState,
} from '@/components/impacto-play/snake/SnakeLightningWhipCinematic'
import {
  SnakeUniversalPowerCinematic,
  type SnakeUniversalPowerCinematicState,
} from '@/components/impacto-play/snake/SnakeUniversalPowerCinematic'
import {
  SnakeComboMasterCinematic,
  type SnakeComboMasterCinematicState,
} from '@/components/impacto-play/snake/SnakeComboMasterCinematic'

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
  whipSurgeSeq?: number
  toast: SnakePowerToastState | null
  localBoosting?: boolean
  weatherId?: SnakeArenaWeatherId
  weatherRemainingSec?: number
  weatherSeq?: number
  killStreak?: number
  eventFlash?: SnakeCinematicEventFlash | null
  phoenixExplosion?: SnakePhoenixExplosionState | null
  midasCinematic?: SnakeMidasCinematicState | null
  bossCinematic?: SnakeBossCinematicState | null
  lightningWhipCinematic?: SnakeLightningWhipCinematicState | null
  universalPowerCinematic?: SnakeUniversalPowerCinematicState | null
  comboMasterCinematic?: SnakeComboMasterCinematicState | null
  powerEffects?: Partial<SnakePowerEffectsConfig> | null
}

const SHORT_POWER_CUES: Record<SnakePowerId, string> = {
  shield: 'Protege contra colisões e destrói minas',
  magnet: 'Atrai orbes e gemas em espiral',
  ghost: 'Atravessa adversários sem colidir',
  turbo: 'Velocidade sônica infinita ativa',
  freeze: 'Congela adversários próximos',
  second_chance: 'Ressuscita em área segura se cair',
  teleport: 'Dobra espacial com 2s de invencibilidade',
  split: 'Clone holográfico tático em campo',
  hurricane: 'Ciclone ativo — expulsa inimigos no raio!',
  phoenix: 'Renasce das cinzas com explosão',
  dominance: 'Invencível + crescimento contínuo',
  lightning_dash: 'Surtos elétricos frontais eletrocutam rivais',
  bomb_trail: 'Solta micro-bombas explosivas pela cauda',
  vampire_bite: 'Drena massa de rivais próximos em tempo real',
  prism_wall: 'Cristaliza rastro em barreira sólida',
  black_hole: 'Vórtice suga orbes e pontos do corpo rival',
  chrono_field: 'Bolha temporal desacelera inimigos em 55%',
  midas_touch: 'Alquimia 24K: orbes em ouro 2,5× + chuva de moedas',
  stealth_cloak: 'Camuflagem 88% e invisível no minimapa',
  reverse_polarity: 'Repele alimentos e gemas próximos dos rivais',
}

const EDGE_ACCENT_SPARKS = [
  { id: 0, leftPct: 4, delay: 0.1, dur: 3.2, size: 12 },
  { id: 1, leftPct: 11, delay: 0.9, dur: 3.6, size: 11 },
  { id: 2, leftPct: 88, delay: 0.4, dur: 3.4, size: 12 },
  { id: 3, leftPct: 94, delay: 1.3, dur: 3.8, size: 11 },
  { id: 4, leftPct: 6, delay: 1.8, dur: 3.5, size: 13 },
  { id: 5, leftPct: 91, delay: 2.2, dur: 3.3, size: 13 },
]

export const SnakePowerCinematicOverlay: React.FC<SnakePowerCinematicOverlayProps> = React.memo(({
  activePower,
  powerRemainingMs,
  powerActivationSeq = 0,
  whipSurgeSeq = 0,
  toast,
  localBoosting = false,
  weatherId = 'normal',
  weatherRemainingSec = 0,
  weatherSeq = 0,
  killStreak = 0,
  eventFlash = null,
  phoenixExplosion = null,
  midasCinematic = null,
  bossCinematic = null,
  lightningWhipCinematic = null,
  universalPowerCinematic = null,
  comboMasterCinematic = null,
  powerEffects = null,
}) => {
  const prefersReduced = useReducedMotion()
  const activeMeta = activePower ? SNAKE_POWERS[activePower] : null
  const weatherMeta = weatherId !== 'normal' ? SNAKE_ARENA_WEATHERS[weatherId] : null
  const remainingSec = Math.max(0, Math.ceil(powerRemainingMs / 1000))
  const totalDurationMs = activePower
    ? getSnakePowerDurationMs(activePower, powerEffects, activeMeta?.durationMs || 10_000)
    : 10_000
  const pct = activePower ? Math.max(0, Math.min(100, (powerRemainingMs / totalDurationMs) * 100)) : 0
  const isPowerEndingSoon = activePower !== null && remainingSec <= 3
  const showEventToast = Boolean(
    toast &&
      !phoenixExplosion &&
      !midasCinematic &&
      !lightningWhipCinematic &&
      !universalPowerCinematic &&
      (!activePower || !toast.powerId || toast.powerId !== activePower)
  )

  return (
    <>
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
              <div
                className="absolute inset-0 opacity-25"
                style={{
                  background:
                    'radial-gradient(circle at center, transparent 58%, rgba(250,204,21,0.22) 92%, rgba(251,113,133,0.28) 100%)',
                }}
              />
            )}
            {!prefersReduced && weatherId === 'gem_fever' &&
              EDGE_ACCENT_SPARKS.map(sp => (
                <motion.span
                  key={`wfever-${sp.id}`}
                  initial={{ y: '104vh', opacity: 0 }}
                  animate={{ y: ['102vh', '-8vh'], opacity: [0, 0.55, 0] }}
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

      {/* 2. Calm, Edge-Only Atmospheric Frame (never flickers or obstructs center playfield) */}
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
            {/* Rich colored outer perimeter glow (center stays clear) */}
            <div
              className="absolute inset-0 transition-colors duration-300"
              style={{
                boxShadow: activeMeta
                  ? `inset 0 0 135px ${activeMeta.color}5e, inset 0 0 42px ${activeMeta.secondaryColor}4d`
                  : localBoosting
                    ? 'inset 0 0 80px rgba(56,189,248,0.32)'
                    : undefined,
              }}
            />

            {/* Steady luminous perimeter border frame (shifts smoothly to coral in final 3s without blinking) */}
            {activeMeta && (
              <div
                className="absolute inset-1.5 sm:inset-2.5 rounded-[1.5rem] sm:rounded-[2rem] border-2 transition-colors duration-300"
                style={{
                  borderColor: isPowerEndingSoon ? 'rgba(251,113,133,0.88)' : `${activeMeta.color}99`,
                  boxShadow: isPowerEndingSoon
                    ? '0 0 28px rgba(251,113,133,0.5), inset 0 0 24px rgba(251,113,133,0.35)'
                    : `0 0 28px ${activeMeta.color}52, inset 0 0 24px ${activeMeta.secondaryColor}3a`,
                }}
              />
            )}

            {/* Turbo / Hyper-Speed Sleek Edge Aura */}
            {!prefersReduced && (activePower === 'turbo' || localBoosting) && activePower !== 'lightning_dash' && (
              <div
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at center, transparent 54%, rgba(56,189,248,0.28) 90%, rgba(244,114,182,0.34) 100%)',
                }}
              />
            )}

            {/* Chicote Elétrico (lightning_dash) Calm High-Voltage Edge + Sleek 2s Whip Arc */}
            {!prefersReduced && activePower === 'lightning_dash' && (
              <>
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at center, transparent 54%, rgba(56,189,248,0.28) 88%, rgba(253,224,71,0.36) 100%)',
                  }}
                />
                {/* Periodic 2s Whip-Crack Surge Arc (subtle, non-flashing) */}
                <AnimatePresence>
                  {whipSurgeSeq > 0 && (
                    <motion.div
                      key={`whip-surge-pulse-${whipSurgeSeq}`}
                      initial={{ opacity: 0.88 }}
                      animate={{ opacity: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.85, ease: 'easeOut' }}
                      className="absolute inset-0"
                    >
                      <svg
                        viewBox="0 0 1200 600"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full"
                        aria-hidden="true"
                      >
                        <motion.path
                          d={
                            whipSurgeSeq % 2 === 0
                              ? 'M 30 520 C 260 540, 440 460, 620 510 C 810 555, 980 480, 1170 430'
                              : 'M 30 85 C 260 65, 440 135, 620 90 C 810 50, 980 120, 1170 165'
                          }
                          fill="none"
                          stroke="#38bdf8"
                          strokeOpacity="0.65"
                          strokeWidth="12"
                          strokeLinecap="round"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.42, ease: 'easeOut' }}
                        />
                        <motion.path
                          d={
                            whipSurgeSeq % 2 === 0
                              ? 'M 30 520 C 260 540, 440 460, 620 510 C 810 555, 980 480, 1170 430'
                              : 'M 30 85 C 260 65, 440 135, 620 90 C 810 50, 980 120, 1170 165'
                          }
                          fill="none"
                          stroke="#fde047"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          initial={{ pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.38, ease: 'easeOut' }}
                        />
                      </svg>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}

            {/* Shield / Prism Wall Force-Field Edge Ring (slow smooth rotation, zero flicker) */}
            {!prefersReduced && (activePower === 'shield' || activePower === 'prism_wall') && (
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 16, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-0 opacity-55"
                style={{
                  background:
                    activePower === 'prism_wall'
                      ? 'conic-gradient(from 0deg at 50% 50%, rgba(45,212,191,0.48) 0deg, transparent 55deg, rgba(56,189,248,0.4) 180deg, transparent 235deg, rgba(45,212,191,0.48) 360deg)'
                      : 'conic-gradient(from 0deg at 50% 50%, rgba(34,211,238,0.45) 0deg, transparent 55deg, rgba(59,130,246,0.38) 180deg, transparent 235deg, rgba(34,211,238,0.45) 360deg)',
                  maskImage: 'radial-gradient(circle at center, transparent 62%, black 95%)',
                  WebkitMaskImage: 'radial-gradient(circle at center, transparent 62%, black 95%)',
                }}
              />
            )}

            {/* Freeze / Chrono Field Frost & Temporal Edge */}
            {!prefersReduced && (activePower === 'freeze' || activePower === 'chrono_field') && (
              <>
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      activePower === 'chrono_field'
                        ? 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(34,211,238,0.3) 90%, rgba(167,139,250,0.42) 100%)'
                        : 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(125,211,252,0.32) 90%, rgba(224,242,254,0.46) 100%)',
                  }}
                />
                {EDGE_ACCENT_SPARKS.map(sp => (
                  <motion.span
                    key={`ice-${sp.id}`}
                    initial={{ y: -24, opacity: 0 }}
                    animate={{ y: ['0vh', '104vh'], opacity: [0, 0.85, 0.85, 0] }}
                    transition={{ duration: sp.dur + 0.6, delay: sp.delay, repeat: Infinity, ease: 'linear' }}
                    style={{ left: `${sp.leftPct}%`, fontSize: sp.size }}
                    className="absolute top-0 text-sky-200"
                  >
                    {activePower === 'chrono_field' ? '⏳' : '❄️'}
                  </motion.span>
                ))}
              </>
            )}

            {/* Magnet / Hurricane / Teleport / Black Hole / Reverse Polarity Swirling Outer Ring */}
            {!prefersReduced &&
              (activePower === 'magnet' ||
                activePower === 'hurricane' ||
                activePower === 'teleport' ||
                activePower === 'black_hole' ||
                activePower === 'reverse_polarity') && (
                <motion.div
                  animate={{ rotate: activePower === 'magnet' || activePower === 'black_hole' ? -360 : 360 }}
                  transition={{
                    duration: activePower === 'black_hole' ? 8 : activePower === 'hurricane' ? 9 : 12,
                    repeat: Infinity,
                    ease: 'linear',
                  }}
                  className="absolute inset-0 opacity-58"
                  style={{
                    background:
                      activePower === 'black_hole'
                        ? 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(168,85,247,0.55) 70deg, transparent 150deg, rgba(99,102,241,0.5) 240deg, transparent 360deg)'
                        : activePower === 'hurricane'
                          ? 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(96,165,250,0.48) 80deg, transparent 170deg, rgba(167,139,250,0.44) 260deg, transparent 360deg)'
                          : activePower === 'teleport'
                            ? 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(232,121,249,0.5) 70deg, transparent 160deg, rgba(34,211,238,0.45) 250deg, transparent 360deg)'
                            : activePower === 'reverse_polarity'
                              ? 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(251,113,133,0.5) 75deg, transparent 175deg, rgba(56,189,248,0.46) 265deg, transparent 360deg)'
                              : 'conic-gradient(from 0deg at 50% 50%, transparent 0deg, rgba(167,139,250,0.48) 75deg, transparent 180deg, rgba(232,121,249,0.42) 265deg, transparent 360deg)',
                    maskImage: 'radial-gradient(circle at center, transparent 60%, black 95%)',
                    WebkitMaskImage: 'radial-gradient(circle at center, transparent 60%, black 95%)',
                  }}
                />
              )}

            {!prefersReduced && activePower === 'hurricane' && (
              <motion.div
                animate={{ scale: [0.76, 1.1], opacity: [0.42, 0] }}
                transition={{ duration: 1.15, repeat: Infinity, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 rounded-full border-4 border-sky-300/65"
              />
            )}

            {/* Ghost / Split / Stealth Cloak Subtle Edge Tint */}
            {!prefersReduced && (activePower === 'ghost' || activePower === 'split' || activePower === 'stealth_cloak') && (
              <div
                className="absolute inset-0"
                style={{
                  background:
                    activePower === 'stealth_cloak'
                      ? 'radial-gradient(circle at 50% 50%, transparent 54%, rgba(16,185,129,0.3) 90%, rgba(15,23,42,0.5) 100%)'
                      : activePower === 'split'
                        ? 'radial-gradient(circle at 50% 50%, transparent 54%, rgba(52,211,153,0.3) 90%, rgba(34,211,238,0.38) 100%)'
                        : 'radial-gradient(circle at 50% 50%, transparent 54%, rgba(129,140,248,0.32) 90%, rgba(52,211,153,0.35) 100%)',
                }}
              />
            )}

            {/* Midas Touch Calm 24K Gold Edge Frame */}
            {!prefersReduced && activePower === 'midas_touch' && (
              <>
                <div
                  className="absolute inset-0"
                  style={{
                    background:
                      'radial-gradient(circle at 50% 50%, transparent 52%, rgba(250,204,21,0.34) 90%, rgba(245,158,11,0.45) 100%)',
                  }}
                />
                {EDGE_ACCENT_SPARKS.map((sp, idx) => (
                  <motion.span
                    key={`midas-atmo-${sp.id}`}
                    initial={{ y: '-8vh', opacity: 0 }}
                    animate={{
                      y: ['-6vh', '104vh'],
                      opacity: [0, 0.85, 0.85, 0],
                    }}
                    transition={{ duration: sp.dur + 0.8, delay: sp.delay, repeat: Infinity, ease: 'linear' }}
                    style={{ left: `${sp.leftPct}%`, fontSize: sp.size }}
                    className="absolute top-0"
                  >
                    {idx % 3 === 0 ? '✨' : idx % 3 === 1 ? '🌟' : '🪙'}
                  </motion.span>
                ))}
              </>
            )}

            {!prefersReduced && activePower === 'reverse_polarity' && (
              <motion.div
                animate={{ scale: [0.74, 1.12], opacity: [0.45, 0] }}
                transition={{ duration: 1.1, repeat: Infinity, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 rounded-full border-4 border-rose-400/65"
                style={{ boxShadow: 'inset 0 0 40px rgba(56, 189, 248, 0.32)' }}
              />
            )}

            {/* Phoenix / Dominance / Second Chance / Vampire / Bomb Calm Edge Aura + Gentle Side Embers */}
            {!prefersReduced &&
              (activePower === 'phoenix' ||
                activePower === 'dominance' ||
                activePower === 'second_chance' ||
                activePower === 'vampire_bite' ||
                activePower === 'bomb_trail') && (
                <>
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        activePower === 'vampire_bite'
                          ? 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(225,29,72,0.36) 90%, rgba(192,132,252,0.36) 100%)'
                          : activePower === 'bomb_trail'
                            ? 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(251,113,133,0.34) 90%, rgba(249,115,22,0.42) 100%)'
                            : activePower === 'dominance'
                              ? 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(250,204,21,0.34) 92%, rgba(249,115,22,0.42) 100%)'
                              : activePower === 'phoenix'
                                ? 'radial-gradient(circle at 50% 50%, transparent 52%, rgba(249,115,22,0.34) 92%, rgba(250,204,21,0.4) 100%)'
                                : 'radial-gradient(circle at 50% 50%, transparent 54%, rgba(251,113,133,0.32) 92%, rgba(244,63,94,0.38) 100%)',
                    }}
                  />
                  {EDGE_ACCENT_SPARKS.map(sp => (
                    <motion.span
                      key={`ember-${sp.id}`}
                      initial={{ y: '104vh', opacity: 0 }}
                      animate={{ y: ['102vh', '-6vh'], opacity: [0, 0.85, 0.85, 0] }}
                      transition={{ duration: sp.dur + 0.6, delay: sp.delay, repeat: Infinity, ease: 'easeOut' }}
                      style={{ left: `${sp.leftPct}%`, fontSize: sp.size }}
                      className="absolute top-0"
                    >
                      {activePower === 'dominance'
                        ? '👑'
                        : activePower === 'phoenix'
                          ? '🔥'
                          : activePower === 'vampire_bite'
                            ? '🩸'
                            : activePower === 'bomb_trail'
                              ? '💥'
                              : '💖'}
                    </motion.span>
                  ))}
                </>
              )}

            {!prefersReduced && activePower === 'vampire_bite' && (
              <motion.div
                animate={{ scale: [1.08, 0.82], opacity: [0, 0.42, 0] }}
                transition={{ duration: 1.45, repeat: Infinity, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 rounded-full border-4 border-rose-500/60"
                style={{ boxShadow: 'inset 0 0 48px rgba(192, 132, 252, 0.3)' }}
              />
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
                    {powerEffects
                      ? getSnakePowerDynamicShortCue(activePower, powerEffects)
                      : SHORT_POWER_CUES[activePower]}
                  </p>
                </div>

                <div
                  className="shrink-0 min-w-[54px] h-10 px-2.5 rounded-xl border flex items-center justify-center font-black tabular-nums text-base sm:text-lg text-white transition-colors duration-200"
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
      <SnakePhoenixExplosionCinematic explosion={phoenixExplosion} />
      <SnakeMidasCinematic cinematic={midasCinematic} />
      <SnakeBossCinematic cinematic={bossCinematic} />
      <SnakeLightningWhipCinematic cinematic={lightningWhipCinematic} />
      <SnakeUniversalPowerCinematic cinematic={universalPowerCinematic} />
      <SnakeComboMasterCinematic combo={comboMasterCinematic} />
    </>
  )
})

'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Bot, KeyRound, Shield, Sparkles, Swords, Users, Zap } from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import {
  SNAKE_POWERS,
  SNAKE_SKINS,
  SNAKE_TEAM_META,
  type SnakeCosmeticsSelection,
  type SnakeModeMeta,
  type SnakePowerId,
  type SnakeTeamColor,
} from '@/lib/impacto-play/snake/types'
import {
  drawCustomParticleShape,
  drawUltraModernSnake,
  getTrailParticleSpec,
} from '@/lib/impacto-play/snake/renderer'
import type { SnakeTrailParticleShape } from '@/lib/impacto-play/snake/physics'
import { snakeSfx } from '@/lib/impacto-play/snake/soundEffects'
import { cn } from '@/lib/utils'

interface SnakeStartCountdownCinematicProps {
  active: boolean
  modeMeta: SnakeModeMeta
  roomTitle?: string
  roomCode?: string
  botCount: number
  botDifficultyLabel?: string
  powersEnabled: boolean
  powerPool: SnakePowerId[]
  player: {
    playerId: string
    displayName: string
    level: number
    turma?: string
    team?: string | null
    avatarUrl?: string
    backgroundUrl?: string | null
    borderUrl?: string | null
    isStaffSpectator?: boolean
  }
  cosmetics: SnakeCosmeticsSelection
  onComplete: () => void
}

interface BeatTheme {
  accentHex: string
  secondaryHex: string
  glowRgba: string
  radialBg: string
  kicker: string
  headline: string
  subline: string
  pillClass: string
}

const BEAT_THEMES: Record<number, BeatTheme> = {
  6: {
    accentHex: '#38bdf8',
    secondaryHex: '#818cf8',
    glowRgba: 'rgba(56, 189, 248, 0.65)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.28) 0%, rgba(129,140,248,0.14) 42%, transparent 74%)',
    kicker: 'CONEXÃO ESTABELECIDA',
    headline: 'Prepare-se!',
    subline: 'Sincronizando sua cobra e os portais da arena...',
    pillClass: 'border-sky-400/55 bg-sky-500/18 text-sky-100',
  },
  5: {
    accentHex: '#38bdf8',
    secondaryHex: '#6366f1',
    glowRgba: 'rgba(56, 189, 248, 0.72)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.32) 0%, rgba(99,102,241,0.16) 42%, transparent 74%)',
    kicker: 'SISTEMAS DE ARENA',
    headline: 'Escaneando a Arena',
    subline: 'Escudo inicial armado · Localizando gemas e rivais',
    pillClass: 'border-sky-400/55 bg-sky-500/18 text-sky-100',
  },
  4: {
    accentHex: '#22d3ee',
    secondaryHex: '#14b8a6',
    glowRgba: 'rgba(34, 211, 238, 0.74)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(34,211,238,0.34) 0%, rgba(20,184,166,0.16) 42%, transparent 74%)',
    kicker: 'ENERGIA MÁXIMA',
    headline: 'Aquecendo as Escamas',
    subline: 'Cápsulas de poder e portais warp ativados em campo',
    pillClass: 'border-cyan-400/55 bg-cyan-500/18 text-cyan-100',
  },
  3: {
    accentHex: '#a855f7',
    secondaryHex: '#ec4899',
    glowRgba: 'rgba(168, 85, 247, 0.74)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(168,85,247,0.36) 0%, rgba(236,72,153,0.16) 42%, transparent 74%)',
    kicker: 'PROPULSORES TURBO',
    headline: 'Carregando o Nitro!',
    subline: 'Intercepte adversários e domine o centro da arena',
    pillClass: 'border-violet-400/55 bg-violet-500/20 text-violet-100',
  },
  2: {
    accentHex: '#fbbf24',
    secondaryHex: '#f97316',
    glowRgba: 'rgba(251, 191, 36, 0.78)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(245,158,11,0.38) 0%, rgba(249,115,22,0.18) 42%, transparent 74%)',
    kicker: 'MIRA TRAVADA',
    headline: 'Foco Total no Bote!',
    subline: 'Mire com o mouse ou deslize na tela na sua rota inicial',
    pillClass: 'border-amber-400/65 bg-amber-500/22 text-amber-100',
  },
  1: {
    accentHex: '#fb7185',
    secondaryHex: '#f43f5e',
    glowRgba: 'rgba(244, 63, 94, 0.8)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(244,63,94,0.4) 0%, rgba(236,72,153,0.2) 42%, transparent 74%)',
    kicker: 'TRAVA LIBERADA',
    headline: 'Último Instante...!',
    subline: 'Hora de crescer gigante e conquistar a coroa!',
    pillClass: 'border-rose-400/65 bg-rose-500/22 text-rose-100',
  },
  0: {
    accentHex: '#34d399',
    secondaryHex: '#fde047',
    glowRgba: 'rgba(52, 211, 153, 0.85)',
    radialBg:
      'radial-gradient(circle at 50% 48%, rgba(16,185,129,0.44) 0%, rgba(250,204,21,0.22) 44%, transparent 76%)',
    kicker: 'LIBERAÇÃO TOTAL',
    headline: 'SOLTE A COBRA!',
    subline: 'Partida iniciada — boa caçada na Arena!',
    pillClass: 'border-emerald-300/75 bg-emerald-500/25 text-emerald-100',
  },
}

const INITIAL_WARMUP_MS = 650
const COUNTDOWN_SECONDS = 5
const STEP_DURATION_MS = 1000
const GO_HOLD_MS = 800
const REACTOR_RADIUS = 86
const REACTOR_CIRCUMFERENCE = 2 * Math.PI * REACTOR_RADIUS

const BURST_ORBS = Array.from({ length: 22 }, (_, i) => {
  const angle = (i / 22) * Math.PI * 2 + (i % 3) * 0.14
  const dist = 24 + (i % 4) * 11
  const palette = ['#22d3ee', '#34d399', '#fde047', '#f472b6', '#a78bfa', '#38bdf8']
  return {
    id: i,
    tx: Math.cos(angle) * dist,
    ty: Math.sin(angle) * dist * 0.82,
    size: 8 + (i % 3) * 4,
    color: palette[i % palette.length],
    delay: (i % 5) * 0.02,
    rot: (i * 47) % 360,
  }
})

/**
 * Live Retina-scaled mini-stage rendering the player's equipped Snake
 * (skin, character head, hat, and trail particles) slithering dynamically.
 */
const HeroSnakeShowcaseCanvas: React.FC<{
  cosmetics: SnakeCosmeticsSelection
  team?: string | null
  modeId: string
  avatarUrl?: string
  accentHex: string
  reducedMotion: boolean
}> = ({ cosmetics, team, modeId, avatarUrl, accentHex, reducedMotion }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const resolvedSkin = useMemo(() => {
    const teamColor = team as SnakeTeamColor | undefined
    if (modeId === 'equipes' && teamColor && teamColor in SNAKE_TEAM_META) {
      const teamSkin = SNAKE_SKINS.find(
        s => s.id === SNAKE_TEAM_META[teamColor].preferredSkinId
      )
      if (teamSkin) return teamSkin
    }
    return SNAKE_SKINS.find(s => s.id === cosmetics.skinId) || SNAKE_SKINS[0]
  }, [cosmetics.skinId, modeId, team])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = 260
    const H = 76
    const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
    canvas.width = Math.round(W * dpr)
    canvas.height = Math.round(H * dpr)

    let raf = 0
    let simTime = 0.65
    let lastTs = performance.now()
    let particleAccum = 0
    const particles: Array<{
      x: number
      y: number
      vx: number
      vy: number
      life: number
      color: string
      shape: SnakeTrailParticleShape
      rot: number
    }> = []

    const drawFrame = (dtSec: number, animate: boolean) => {
      if (animate) simTime += dtSec
      const simFrame = Math.floor(simTime * 32)

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)

      const bg = ctx.createRadialGradient(W * 0.5, H * 0.5, 6, W * 0.5, H * 0.5, W * 0.58)
      bg.addColorStop(0, `${resolvedSkin.c1}2b`)
      bg.addColorStop(0.65, 'rgba(15, 23, 42, 0.52)')
      bg.addColorStop(1, 'rgba(2, 6, 23, 0.82)')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, W, H)

      const r = 10.5
      const segsCount = 15
      const segSpacing = r * 0.7
      const cx = W * 0.5
      const cy = H * 0.54
      const pointAt = (u: number) => ({
        x: cx + Math.sin(u) * (W * 0.35),
        y: cy + Math.sin(u * 2) * (H * 0.2),
      })

      let u = animate ? simTime * 1.45 + 0.65 : 0.65
      let prevPt = pointAt(u)
      const segs: Array<{ x: number; y: number }> = [prevPt]
      for (let i = 1; i < segsCount; i++) {
        let dist = 0
        let guard = 0
        while (dist < segSpacing && guard < 40) {
          u -= 0.042
          const nextPt = pointAt(u)
          dist += Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y)
          prevPt = nextPt
          guard += 1
        }
        segs.push(prevPt)
      }

      if (animate) {
        particleAccum += dtSec
        if (particleAccum >= 0.06 && segs[segs.length - 1]) {
          particleAccum = 0
          const tail = segs[segs.length - 1]
          const spec = getTrailParticleSpec(cosmetics.trailId, simFrame)
          particles.push({
            x: tail.x,
            y: tail.y,
            vx: (Math.random() - 0.5) * 24,
            vy: (Math.random() - 0.5) * 24,
            life: 1,
            color: spec.color,
            shape: spec.shape,
            rot: Math.random() * Math.PI * 2,
          })
          if (particles.length > 22) particles.shift()
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]
        if (animate) {
          p.x += p.vx * dtSec
          p.y += p.vy * dtSec
          p.rot += dtSec * 2.5
          p.life -= dtSec * 1.35
        }
        if (p.life <= 0) {
          particles.splice(i, 1)
          continue
        }
        ctx.globalAlpha = Math.max(0, p.life)
        drawCustomParticleShape(ctx, p.x, p.y, 2.8, p.color, p.shape, p.rot)
      }
      ctx.globalAlpha = 1

      const head = segs[0]
      const neck = segs[1] || head
      const angle = Math.atan2(head.y - neck.y, head.x - neck.x)

      drawUltraModernSnake(
        ctx,
        {
          x: head.x,
          y: head.y,
          angle,
          targetAngle: angle,
          mass: 280,
          path: segs,
          skin: resolvedSkin,
          cosmetics,
          avatarUrl: avatarUrl || '/play/avatars/default-impacto.png',
          gulpWave: 0,
          blinkSeed: 14,
          activePower: null,
          frozenTicks: 0,
          spawnShieldTicks: 80,
          isCrownedLeader: cosmetics.hatId === 'crown',
        },
        simFrame,
        animate,
        { overrideSegs: segs, overrideRadius: r }
      )
    }

    drawFrame(0, false)
    if (reducedMotion) return

    const tick = (nowTs: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (nowTs - lastTs) / 1000))
      lastTs = nowTs
      drawFrame(dtSec, true)
      if (!document.hidden) raf = requestAnimationFrame(tick)
    }
    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (!document.hidden) {
        lastTs = performance.now()
        raf = requestAnimationFrame(tick)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [avatarUrl, cosmetics, reducedMotion, resolvedSkin])

  return (
    <div
      className="relative overflow-hidden rounded-2xl border bg-slate-950/85 shadow-inner transition-colors duration-300"
      style={{
        width: 260,
        height: 76,
        borderColor: `${accentHex}55`,
        boxShadow: `0 0 28px ${accentHex}24, inset 0 1px 0 rgba(255,255,255,0.12)`,
      }}
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
      <span className="pointer-events-none absolute bottom-1.5 right-2 rounded-md bg-slate-950/80 border border-white/10 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-300">
        {resolvedSkin.name}
      </span>
    </div>
  )
}

/**
 * Ultra-modern, full-screen, cinematic & playful countdown for IMPACTO - Snake
 * played before a match begins (quick play, create room, join by PIN, or lobby start).
 */
export const SnakeStartCountdownCinematic: React.FC<SnakeStartCountdownCinematicProps> = ({
  active,
  modeMeta,
  roomTitle,
  roomCode,
  botCount,
  botDifficultyLabel,
  powersEnabled,
  powerPool,
  player,
  cosmetics,
  onComplete,
}) => {
  const reducedMotion = Boolean(useReducedMotion())
  const [step, setStep] = useState<number>(6)
  const arcCircleRef = useRef<SVGCircleElement | null>(null)
  const snakeHeadGroupRef = useRef<SVGGElement | null>(null)
  const onCompleteRef = useRef(onComplete)
  onCompleteRef.current = onComplete
  const completedRef = useRef(false)

  useEffect(() => {
    if (!active) return
    completedRef.current = false
    setStep(6)
    if (arcCircleRef.current) {
      arcCircleRef.current.style.strokeDashoffset = '0'
    }
    snakeSfx.countdownWarmup()

    const totalCountdownMs = COUNTDOWN_SECONDS * STEP_DURATION_MS
    let raf = 0
    let arcStartTs = 0

    const updateArc = (now: number) => {
      const elapsed = now - arcStartTs
      const nextProgress = Math.max(0, 1 - elapsed / totalCountdownMs)
      if (arcCircleRef.current) {
        arcCircleRef.current.style.strokeDashoffset = String(REACTOR_CIRCUMFERENCE * (1 - nextProgress))
      }
      if (snakeHeadGroupRef.current) {
        const deg = -90 + (1 - nextProgress) * 360
        const rad = (deg * Math.PI) / 180
        const hx = 100 + REACTOR_RADIUS * Math.cos(rad)
        const hy = 100 + REACTOR_RADIUS * Math.sin(rad)
        snakeHeadGroupRef.current.setAttribute(
          'transform',
          `translate(${hx.toFixed(2)}, ${hy.toFixed(2)}) rotate(${(deg + 90).toFixed(2)})`
        )
      }
      if (elapsed < totalCountdownMs) {
        raf = requestAnimationFrame(updateArc)
      }
    }

    const timers: ReturnType<typeof setTimeout>[] = []

    // Start 5 -> 4 -> 3 -> 2 -> 1 after the warm-up delay so the stage settles smoothly first
    for (let s = COUNTDOWN_SECONDS; s >= 1; s--) {
      const delayMs = INITIAL_WARMUP_MS + (COUNTDOWN_SECONDS - s) * STEP_DURATION_MS
      timers.push(
        setTimeout(() => {
          setStep(s)
          snakeSfx.countdownBeat(s)
          if (s === COUNTDOWN_SECONDS && !reducedMotion) {
            arcStartTs = performance.now()
            raf = requestAnimationFrame(updateArc)
          }
        }, delayMs)
      )
    }

    const goDelayMs = INITIAL_WARMUP_MS + totalCountdownMs
    timers.push(
      setTimeout(() => {
        setStep(0)
        if (arcCircleRef.current) {
          arcCircleRef.current.style.strokeDashoffset = String(REACTOR_CIRCUMFERENCE)
        }
        snakeSfx.countdownGo()
      }, goDelayMs)
    )

    timers.push(
      setTimeout(() => {
        if (completedRef.current) return
        completedRef.current = true
        onCompleteRef.current()
      }, goDelayMs + GO_HOLD_MS)
    )

    return () => {
      cancelAnimationFrame(raf)
      timers.forEach(clearTimeout)
    }
  }, [active, reducedMotion])

  const floatingArenaChips = useMemo(() => {
    const pickedPowers = (powersEnabled && powerPool.length > 0 ? powerPool : [])
      .slice(0, 3)
      .map(id => SNAKE_POWERS[id])
      .filter(Boolean)

    const chips = [
      {
        icon: '💎',
        label: 'Gemas +XP',
        color: '#22d3ee',
        pos: 'top-[13%] left-[4%] sm:top-[16%] sm:left-[7%]',
        dy: -10,
        rot: -5,
        delay: 0,
      },
      {
        icon: pickedPowers[0]?.icon || '🛡️',
        label: pickedPowers[0]?.name || 'Escudo Inicial',
        color: pickedPowers[0]?.color || '#38bdf8',
        pos: 'top-[13%] right-[4%] sm:top-[17%] sm:right-[7%]',
        dy: 12,
        rot: 5,
        delay: 0.25,
      },
      {
        icon: '🌀',
        label: 'Portais Warp',
        color: '#a855f7',
        pos: 'bottom-[15%] left-[4%] sm:bottom-[18%] sm:left-[7%]',
        dy: 10,
        rot: 4,
        delay: 0.45,
      },
      {
        icon: pickedPowers[1]?.icon || '⚡',
        label: pickedPowers[1]?.name || 'Turbo Sônico',
        color: pickedPowers[1]?.color || '#fbbf24',
        pos: 'bottom-[15%] right-[4%] sm:bottom-[18%] sm:right-[7%]',
        dy: -12,
        rot: -4,
        delay: 0.65,
      },
      {
        icon: '☄️',
        label: 'Cometa Ouro',
        color: '#facc15',
        pos: 'top-[47%] left-[4%] hidden lg:flex',
        dy: -9,
        rot: 6,
        delay: 0.35,
      },
      {
        icon: pickedPowers[2]?.icon || '👑',
        label: pickedPowers[2]?.name || 'Coroa do Líder',
        color: pickedPowers[2]?.color || '#f472b6',
        pos: 'top-[47%] right-[4%] hidden lg:flex',
        dy: 9,
        rot: -6,
        delay: 0.55,
      },
    ]
    return chips
  }, [powerPool, powersEnabled])

  const theme = BEAT_THEMES[step] || BEAT_THEMES[6]
  const teamMeta =
    player.team && player.team in SNAKE_TEAM_META
      ? SNAKE_TEAM_META[player.team as SnakeTeamColor]
      : null

  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key="snake-start-countdown"
          role="dialog"
          aria-modal="true"
          aria-live="polite"
          aria-label={`Iniciando partida de ${modeMeta.name}. ${
            step > COUNTDOWN_SECONDS
              ? 'Prepare-se, a contagem regressiva vai começar.'
              : step > 0
                ? `Contagem regressiva: ${step}`
                : 'Vai!'
          }`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={
            reducedMotion
              ? { opacity: 0, pointerEvents: 'none' }
              : {
                  opacity: 0,
                  scale: 1.09,
                  pointerEvents: 'none',
                  transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
                }
          }
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[95] flex flex-col items-center justify-between overflow-y-auto overscroll-contain bg-[#020614]/[0.94] select-none px-4 py-8 sm:py-12 [@media(max-height:540px)]:py-3"
        >
          {/* Cyber-Hex Atmospheric Backdrop & Beat Spotlight */}
          <div aria-hidden="true" className="play-arena-grid-bg absolute inset-0 opacity-40" />
          <div
            aria-hidden="true"
            className="absolute inset-0 transition-all duration-300"
            style={{ background: theme.radialBg }}
          />

          {/* Volumetric Rotating Conic Light Rays */}
          {!reducedMotion && (
            <div
              aria-hidden="true"
              className="play-spin-slow absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[145vmax] h-[145vmax] pointer-events-none opacity-45"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${theme.accentHex}24 0deg 6deg, transparent 6deg 24deg)`,
                maskImage: 'radial-gradient(circle, black 6%, transparent 60%)',
                WebkitMaskImage: 'radial-gradient(circle, black 6%, transparent 60%)',
              }}
            />
          )}

          {/* Widescreen Cinema Letterbox Bars */}
          {!reducedMotion && (
            <>
              <motion.div
                aria-hidden="true"
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.26, ease: 'easeOut' }}
                className="fixed top-0 inset-x-0 h-6 sm:h-9 [@media(max-height:540px)]:hidden bg-black/92 origin-top border-b border-white/12 pointer-events-none z-20"
              />
              <motion.div
                aria-hidden="true"
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.26, ease: 'easeOut' }}
                className="fixed bottom-0 inset-x-0 h-6 sm:h-9 [@media(max-height:540px)]:hidden bg-black/92 origin-bottom border-t border-white/12 pointer-events-none z-20"
              />
            </>
          )}

          {/* Corner HUD Targeting Reticle Brackets */}
          {[
            'top-8 sm:top-12 left-4 sm:left-8 border-t-2 border-l-2 rounded-tl-2xl',
            'top-8 sm:top-12 right-4 sm:right-8 border-t-2 border-r-2 rounded-tr-2xl',
            'bottom-8 sm:bottom-12 left-4 sm:left-8 border-b-2 border-l-2 rounded-bl-2xl',
            'bottom-8 sm:bottom-12 right-4 sm:right-8 border-b-2 border-r-2 rounded-br-2xl',
          ].map((pos, idx) => (
            <div
              key={idx}
              aria-hidden="true"
              className={cn('fixed w-8 h-8 sm:w-12 sm:h-12 pointer-events-none transition-colors duration-300', pos)}
              style={{ borderColor: `${theme.accentHex}75` }}
            />
          ))}

          {/* Floating Thematic Snake Arena Element Chips */}
          {floatingArenaChips.map((chip, idx) => (
            <motion.div
              key={chip.label}
              aria-hidden="true"
              initial={reducedMotion ? { opacity: 0.65 } : { opacity: 0, scale: 0.7 }}
              animate={
                reducedMotion
                  ? { opacity: 0.75 }
                  : {
                      opacity: [0.6, 0.95, 0.6],
                      y: [0, chip.dy, 0],
                      rotate: [0, chip.rot, 0],
                      scale: 1,
                    }
              }
              transition={
                reducedMotion
                  ? { duration: 0.2 }
                  : {
                      duration: 2.8 + idx * 0.25,
                      delay: chip.delay,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }
              }
              className={cn(
                'fixed hidden sm:inline-flex items-center gap-2 rounded-2xl border px-3 py-1.5 backdrop-blur-md shadow-xl pointer-events-none z-10',
                chip.pos
              )}
              style={{
                backgroundColor: 'rgba(10, 15, 34, 0.78)',
                borderColor: `${chip.color}55`,
                boxShadow: `0 0 22px ${chip.color}28`,
              }}
            >
              <span className="text-base leading-none">{chip.icon}</span>
              <span className="text-[11px] font-black tracking-wide text-slate-100 whitespace-nowrap">
                {chip.label}
              </span>
            </motion.div>
          ))}

          {/* Per-Beat Expanding Shockwaves & High-Speed Turbo Streaks */}
          {!reducedMotion && (
            <div
              key={`beat-fx-${step}`}
              aria-hidden="true"
              className="fixed inset-0 pointer-events-none flex items-center justify-center z-0"
            >
              <motion.div
                initial={{ scale: 0.25, opacity: 0.9 }}
                animate={{ scale: step === 0 ? 4.2 : 2.9, opacity: 0 }}
                transition={{ duration: 0.75, ease: 'easeOut' }}
                className="w-56 h-56 rounded-full border-[3px]"
                style={{
                  borderColor: theme.accentHex,
                  boxShadow: `0 0 70px ${theme.glowRgba}`,
                }}
              />
              {step === 0 && (
                <motion.div
                  initial={{ scale: 0.35, opacity: 0.85 }}
                  animate={{ scale: 3.4, opacity: 0 }}
                  transition={{ duration: 0.65, delay: 0.06, ease: 'easeOut' }}
                  className="absolute w-44 h-44 rounded-full border-2"
                  style={{
                    borderColor: '#fde047',
                    boxShadow: '0 0 60px rgba(250,204,21,0.8)',
                  }}
                />
              )}
              <motion.div
                initial={{ x: '-70vw', opacity: 0 }}
                animate={{ x: '115vw', opacity: [0, 0.65, 0] }}
                transition={{ duration: 0.65, ease: 'easeOut' }}
                className="absolute top-[26vh] h-[2px] w-72 rounded-full"
                style={{
                  background: `linear-gradient(90deg, transparent, ${theme.accentHex}, #ffffff, transparent)`,
                  boxShadow: `0 0 22px ${theme.glowRgba}`,
                }}
              />
              <motion.div
                initial={{ x: '115vw', opacity: 0 }}
                animate={{ x: '-70vw', opacity: [0, 0.65, 0] }}
                transition={{ duration: 0.65, ease: 'easeOut' }}
                className="absolute bottom-[26vh] h-[2px] w-72 rounded-full"
                style={{
                  background: `linear-gradient(90deg, transparent, ${theme.secondaryHex}, #ffffff, transparent)`,
                  boxShadow: `0 0 22px ${theme.glowRgba}`,
                }}
              />
            </div>
          )}

          {/* Supernova Orb Burst on VAI! */}
          {step === 0 && !reducedMotion && (
            <div aria-hidden="true" className="fixed inset-0 pointer-events-none flex items-center justify-center z-10">
              {BURST_ORBS.map(orb => (
                <motion.div
                  key={orb.id}
                  initial={{ x: 0, y: 0, scale: 0.3, opacity: 0 }}
                  animate={{
                    x: `${orb.tx}vw`,
                    y: `${orb.ty}vh`,
                    scale: [0.4, 1.25, 0.7],
                    opacity: [0, 1, 0],
                    rotate: orb.rot,
                  }}
                  transition={{ duration: 0.68, delay: orb.delay, ease: 'easeOut' }}
                  className="absolute rounded-full"
                  style={{
                    width: orb.size,
                    height: orb.size,
                    backgroundColor: orb.color,
                    boxShadow: `0 0 18px ${orb.color}`,
                  }}
                />
              ))}
            </div>
          )}

          {/* TOP TELEMETRY BAR: Mode, Room Title, PIN & Opponents */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: 'easeOut' }}
            className="relative z-20 w-full max-w-3xl flex flex-wrap items-center justify-center gap-2 pt-2"
          >
            <span
              className="inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-black uppercase tracking-[0.16em] text-white shadow-lg"
              style={{
                backgroundColor: `${modeMeta.accentColor}24`,
                borderColor: `${modeMeta.accentColor}66`,
              }}
            >
              <span aria-hidden="true" className="text-sm leading-none">{modeMeta.emoji}</span>
              <span>{modeMeta.name}</span>
            </span>

            {roomTitle && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-200 max-w-[260px] truncate">
                <Sparkles size={12} className="text-cyan-300 shrink-0" aria-hidden="true" />
                <span className="truncate">{roomTitle}</span>
              </span>
            )}

            {roomCode && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 border border-amber-300/45 px-3 py-1.5 text-xs font-black text-amber-200 tabular-nums">
                <KeyRound size={12} aria-hidden="true" />
                <span>PIN {roomCode}</span>
              </span>
            )}

            {botCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/15 px-3 py-1.5 text-xs font-bold text-slate-200">
                <Bot size={13} className="text-violet-300" aria-hidden="true" />
                <span>
                  {botCount} {botCount === 1 ? 'bot' : 'bots'}
                  {botDifficultyLabel ? ` · ${botDifficultyLabel}` : ''}
                </span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 border border-rose-400/40 px-3 py-1.5 text-xs font-bold text-rose-200">
                <Users size={13} aria-hidden="true" />
                <span>PvP Puro</span>
              </span>
            )}
          </motion.div>

          {/* CENTER HERO STAGE: Live Snake Preview + Serpent Coil Orbital Countdown */}
          <div className="relative z-20 flex flex-col items-center text-center max-w-xl w-full gap-4 sm:gap-5 [@media(max-height:540px)]:gap-2 my-auto py-2 [@media(max-height:540px)]:py-1">
            {/* Player Pilot Pill + Live Equipped Snake Canvas */}
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col items-center gap-2.5 [@media(max-height:540px)]:gap-1.5"
            >
              <div className="inline-flex items-center gap-2.5 rounded-full bg-slate-950/85 border border-white/15 pl-1.5 pr-3.5 py-1 shadow-xl">
                <AvatarComposer
                  avatarUrl={player.avatarUrl || '/play/avatars/default-impacto.png'}
                  backgroundUrl={player.backgroundUrl}
                  borderUrl={player.borderUrl}
                  size="sm"
                  className="w-8 h-8 shrink-0"
                />
                <div className="text-left leading-tight">
                  <div className="text-xs font-black text-white truncate max-w-[160px] sm:max-w-[220px]">
                    {player.displayName}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-300">
                    <span className="text-amber-300">Nv.{player.level}</span>
                    {teamMeta && (
                      <span
                        className="inline-flex items-center gap-1 rounded px-1.5 py-0.2 font-black"
                        style={{ color: teamMeta.secondaryColor, backgroundColor: `${teamMeta.color}26` }}
                      >
                        {teamMeta.emoji} {teamMeta.name}
                      </span>
                    )}
                    {player.isStaffSpectator && (
                      <span className="text-cyan-300 font-black">• Modo Lousa</span>
                    )}
                  </div>
                </div>
              </div>

              <HeroSnakeShowcaseCanvas
                cosmetics={cosmetics}
                team={player.team}
                modeId={modeMeta.id}
                avatarUrl={player.avatarUrl}
                accentHex={theme.accentHex}
                reducedMotion={reducedMotion}
              />
            </motion.div>

            {/* Serpent Coil Orbital Reactor */}
            <div className="relative w-48 h-48 sm:w-56 sm:h-56 [@media(max-height:540px)]:w-32 [@media(max-height:540px)]:h-32 flex items-center justify-center">
              {/* Outer spinning dashed cyber halo */}
              {!reducedMotion && (
                <div
                  aria-hidden="true"
                  className="play-spin-slow absolute inset-0 rounded-full border-2 border-dashed opacity-70 transition-colors duration-300"
                  style={{ borderColor: theme.accentHex }}
                />
              )}

              {/* Counter-rotating precision tick ring */}
              {!reducedMotion && (
                <svg
                  aria-hidden="true"
                  viewBox="0 0 220 220"
                  className="play-spin-reverse absolute inset-2 w-[calc(100%-1rem)] h-[calc(100%-1rem)] opacity-55"
                >
                  <circle
                    cx="110"
                    cy="110"
                    r="98"
                    fill="none"
                    stroke={theme.secondaryHex}
                    strokeWidth="2.2"
                    strokeDasharray="3 10"
                  />
                </svg>
              )}

              {/* Neon Serpent Progress Arc + Riding Snake Head */}
              <svg
                aria-hidden="true"
                viewBox="0 0 200 200"
                className="absolute inset-1.5 w-[calc(100%-0.75rem)] h-[calc(100%-0.75rem)] overflow-visible"
              >
                <defs>
                  <linearGradient id="snake-countdown-arc-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor={theme.accentHex} />
                    <stop offset="100%" stopColor={theme.secondaryHex} />
                  </linearGradient>
                </defs>
                <circle
                  cx="100"
                  cy="100"
                  r={REACTOR_RADIUS}
                  fill="rgba(5, 10, 26, 0.88)"
                  stroke="rgba(255, 255, 255, 0.1)"
                  strokeWidth="9"
                />
                <circle
                  ref={arcCircleRef}
                  cx="100"
                  cy="100"
                  r={REACTOR_RADIUS}
                  fill="none"
                  stroke="url(#snake-countdown-arc-grad)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={REACTOR_CIRCUMFERENCE}
                  strokeDashoffset={0}
                  transform="rotate(-90 100 100)"
                />
                {/* Stylized Cyber-Snake Head riding the leading tip of the arc */}
                {step >= 1 && step <= COUNTDOWN_SECONDS && (
                  <g
                    ref={snakeHeadGroupRef}
                    transform={`translate(100, ${(100 - REACTOR_RADIUS).toFixed(2)}) rotate(0)`}
                  >
                    {/* Flickering forked tongue */}
                    <path
                      d="M 8 0 L 16 0 M 16 0 L 20 -3 M 16 0 L 20 3"
                      stroke="#fb7185"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      fill="none"
                    />
                    {/* Glowing serpent head */}
                    <ellipse
                      cx="0"
                      cy="0"
                      rx="9.5"
                      ry="7.5"
                      fill={theme.accentHex}
                      stroke="#ffffff"
                      strokeWidth="1.6"
                    />
                    {/* Glowing twin eyes */}
                    <circle cx="3" cy="-3" r="1.8" fill="#020617" />
                    <circle cx="3" cy="3" r="1.8" fill="#020617" />
                    <circle cx="3.5" cy="-3" r="0.8" fill="#ffffff" />
                    <circle cx="3.5" cy="3" r="0.8" fill="#ffffff" />
                  </g>
                )}
              </svg>

              {/* Center Kinetic Numeral / VAI! Burst */}
              <div className="relative z-10 flex items-center justify-center w-full h-full">
                <div
                  aria-hidden="true"
                  className="absolute w-36 h-36 rounded-full opacity-45 transition-colors duration-300"
                  style={{
                    background: `radial-gradient(circle, ${theme.accentHex} 0%, transparent 70%)`,
                  }}
                />
                <AnimatePresence mode="popLayout">
                  {step > COUNTDOWN_SECONDS ? (
                    <motion.div
                      key="snake-cd-warmup"
                      initial={reducedMotion ? { opacity: 0.7 } : { scale: 0.78, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={
                        reducedMotion
                          ? { opacity: 0 }
                          : { scale: 0.82, opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } }
                      }
                      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                      className="relative flex flex-col items-center gap-1"
                    >
                      <span
                        aria-hidden="true"
                        className="text-4xl sm:text-5xl drop-shadow-[0_0_20px_rgba(56,189,248,0.85)]"
                      >
                        🐍
                      </span>
                      <span className="text-[11px] sm:text-xs font-black uppercase tracking-[0.24em] text-cyan-200">
                        PRONTO?
                      </span>
                    </motion.div>
                  ) : step > 0 ? (
                    <motion.span
                      key={`snake-cd-num-${step}`}
                      initial={reducedMotion ? { opacity: 0.65 } : { scale: 1.55, opacity: 0, y: -6 }}
                      animate={{ scale: 1, opacity: 1, y: 0 }}
                      exit={
                        reducedMotion
                          ? { opacity: 0 }
                          : { scale: 0.72, opacity: 0, transition: { duration: 0.1, ease: 'easeIn' } }
                      }
                      transition={
                        reducedMotion
                          ? { duration: 0.14 }
                          : { type: 'spring', stiffness: 420, damping: 22 }
                      }
                      className="relative text-[5.25rem] sm:text-[6.25rem] [@media(max-height:540px)]:text-[3.25rem] font-black play-display tabular-nums leading-none text-white"
                      style={{
                        textShadow: `0 0 32px ${theme.glowRgba}, 0 0 12px ${theme.accentHex}, 0 6px 18px rgba(0,0,0,0.85)`,
                      }}
                    >
                      {step}
                    </motion.span>
                  ) : (
                    <motion.div
                      key="snake-cd-go"
                      initial={reducedMotion ? { opacity: 0.7 } : { scale: 0.65, opacity: 0 }}
                      animate={{ scale: 1.08, opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={
                        reducedMotion
                          ? { duration: 0.14 }
                          : { type: 'spring', stiffness: 460, damping: 20 }
                      }
                      className="relative flex flex-col items-center gap-0.5"
                    >
                      <Zap
                        size={36}
                        className="text-yellow-300 fill-yellow-300 drop-shadow-[0_0_18px_rgba(250,204,21,0.95)]"
                      />
                      <span
                        className="text-3xl sm:text-4xl font-black play-display tracking-wider text-white"
                        style={{
                          textShadow:
                            '0 0 28px rgba(52,211,153,0.95), 0 0 14px rgba(250,204,21,0.9), 0 4px 14px rgba(0,0,0,0.85)',
                        }}
                      >
                        VAI!
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Dynamic Hype Banner */}
            <div className="space-y-2 flex flex-col items-center">
              <div className="text-[10px] font-black uppercase tracking-[0.28em] text-slate-300">
                {theme.kicker}
              </div>
              <motion.div
                key={`snake-cd-hype-${step}`}
                initial={reducedMotion ? { opacity: 0.7 } : { opacity: 0.4, y: 6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.18, ease: 'easeOut' }}
                className={cn(
                  'inline-flex items-center gap-2 rounded-2xl border px-5 py-2 text-base sm:text-lg font-black shadow-xl backdrop-blur-md',
                  theme.pillClass
                )}
              >
                <Swords size={17} className="shrink-0" aria-hidden="true" />
                <span>{theme.headline}</span>
              </motion.div>
              <p className="text-xs sm:text-sm font-semibold text-slate-300">{theme.subline}</p>
            </div>
          </div>

          {/* BOTTOM CONTROLS HINT */}
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.08 }}
            className="relative z-20 inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-slate-950/80 border border-white/12 px-4 py-2 text-[11px] font-bold text-slate-300 backdrop-blur-md shadow-lg mb-2"
          >
            {player.isStaffSpectator ? (
              <span className="inline-flex items-center gap-1.5 text-cyan-200">
                <Sparkles size={13} aria-hidden="true" />
                Projeção ao vivo ativada · Acompanhe os líderes e eventos da arena!
              </span>
            ) : (
              <>
                <span className="inline-flex items-center gap-1 text-cyan-200">
                  🎯 Mouse ou deslize na tela para guiar
                </span>
                <span aria-hidden="true" className="text-slate-600">•</span>
                <span className="inline-flex items-center gap-1 text-amber-200">
                  <Zap size={12} aria-hidden="true" /> Clique / Espaço para Turbo
                </span>
                <span aria-hidden="true" className="text-slate-600">•</span>
                <span className="inline-flex items-center gap-1 text-emerald-200">
                  <Shield size={12} aria-hidden="true" /> Escudo inicial ativo
                </span>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

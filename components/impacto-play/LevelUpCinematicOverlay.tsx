'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'framer-motion'
import {
  Coins,
  Crown,
  Flame,
  Rocket,
  RotateCcw,
  Sparkles,
  Star,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { AvatarComposer } from '@/components/impacto-play/AvatarComposer'
import { AnimatedNumber } from '@/components/impacto-play/DuelResultCinematic'
import {
  PLAY_LEVEL_UP_EVENT,
  hasLevelBeenCelebrated,
  markLevelAsCelebrated,
  notifyPlayHudRefresh,
  type LevelUpCelebrationPayload,
  type LevelUpSource,
} from '@/lib/impacto-play/hudEvents'
import { MAX_LEVEL, getLevelProgress, getXPForLevel } from '@/lib/impacto-play/rewards'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface LevelEraTheme {
  id: string
  kicker: string
  headline: string
  accentHex: string
  secondaryHex: string
  tertiaryHex: string
  glowRgba: string
  titleGradient: string
  badgeGradient: string
  backdropRadial: string
  particleColors: string[]
  emoji: string
}

function getLevelEraTheme(level: number): LevelEraTheme {
  if (level >= MAX_LEVEL) {
    return {
      id: 'cosmic',
      kicker: 'SUPREMO CÓSMICO',
      headline: 'LENDA MÁXIMA!',
      accentHex: '#fef08a',
      secondaryHex: '#38bdf8',
      tertiaryHex: '#e879f9',
      glowRgba: 'rgba(254, 240, 138, 0.72)',
      titleGradient: 'from-amber-100 via-yellow-200 to-cyan-300',
      badgeGradient: 'from-amber-300 via-yellow-400 to-cyan-400',
      backdropRadial:
        'radial-gradient(circle at 50% 44%, rgba(250,204,21,0.34) 0%, rgba(168,85,247,0.22) 34%, rgba(2,6,23,0.96) 74%)',
      particleColors: ['#fef08a', '#38bdf8', '#e879f9', '#ffffff', '#fbbf24', '#67e8f9'],
      emoji: '🌌',
    }
  }
  if (level >= 50) {
    return {
      id: 'prisma',
      kicker: 'SUPERNOVA PRISMA',
      headline: 'PODER LENDÁRIO!',
      accentHex: '#e879f9',
      secondaryHex: '#38bdf8',
      tertiaryHex: '#facc15',
      glowRgba: 'rgba(232, 121, 249, 0.68)',
      titleGradient: 'from-fuchsia-200 via-cyan-200 to-amber-200',
      badgeGradient: 'from-fuchsia-400 via-violet-500 to-cyan-400',
      backdropRadial:
        'radial-gradient(circle at 50% 44%, rgba(217,70,239,0.3) 0%, rgba(56,189,248,0.18) 34%, rgba(2,6,23,0.96) 74%)',
      particleColors: ['#e879f9', '#38bdf8', '#facc15', '#34d399', '#f472b6', '#ffffff'],
      emoji: '💠',
    }
  }
  if (level >= 25) {
    return {
      id: 'solar',
      kicker: 'FORJA SOLAR',
      headline: 'ASCENSÃO ÉPICA!',
      accentHex: '#fbbf24',
      secondaryHex: '#fb923c',
      tertiaryHex: '#fde047',
      glowRgba: 'rgba(251, 191, 36, 0.72)',
      titleGradient: 'from-amber-200 via-yellow-200 to-orange-400',
      badgeGradient: 'from-amber-400 via-orange-500 to-rose-500',
      backdropRadial:
        'radial-gradient(circle at 50% 44%, rgba(245,158,11,0.32) 0%, rgba(234,88,12,0.16) 35%, rgba(2,6,23,0.96) 74%)',
      particleColors: ['#fbbf24', '#fb923c', '#fde047', '#f43f5e', '#ffffff', '#38bdf8'],
      emoji: '🔥',
    }
  }
  if (level >= 10) {
    return {
      id: 'arcane',
      kicker: 'ENERGIA ARCANA',
      headline: 'EVOLUÇÃO DESBLOQUEADA!',
      accentHex: '#a78bfa',
      secondaryHex: '#f472b6',
      tertiaryHex: '#22d3ee',
      glowRgba: 'rgba(167, 139, 250, 0.68)',
      titleGradient: 'from-violet-200 via-fuchsia-200 to-cyan-300',
      badgeGradient: 'from-violet-500 via-fuchsia-500 to-cyan-400',
      backdropRadial:
        'radial-gradient(circle at 50% 44%, rgba(139,92,246,0.32) 0%, rgba(236,72,153,0.16) 35%, rgba(2,6,23,0.96) 74%)',
      particleColors: ['#a78bfa', '#f472b6', '#22d3ee', '#facc15', '#c084fc', '#ffffff'],
      emoji: '⚡',
    }
  }
  return {
    id: 'spark',
    kicker: 'SUBIU DE NÍVEL',
    headline: 'NOVO PATAMAR!',
    accentHex: '#22d3ee',
    secondaryHex: '#34d399',
    tertiaryHex: '#a78bfa',
    glowRgba: 'rgba(34, 211, 238, 0.68)',
    titleGradient: 'from-emerald-200 via-cyan-200 to-sky-300',
    badgeGradient: 'from-emerald-400 via-cyan-400 to-violet-500',
    backdropRadial:
      'radial-gradient(circle at 50% 44%, rgba(6,182,212,0.3) 0%, rgba(16,185,129,0.16) 35%, rgba(2,6,23,0.96) 74%)',
    particleColors: ['#22d3ee', '#34d399', '#facc15', '#a78bfa', '#f472b6', '#ffffff'],
    emoji: '🚀',
  }
}

const MILESTONE_LEVELS = new Set([5, 10, 15, 20, 25, 30, 40, 50, 75, MAX_LEVEL])

const SOURCE_LABELS: Record<LevelUpSource, string> = {
  solo: '⚡ Desafio Solo',
  duel: '⚔️ Duelo na Arena',
  mission: '🎯 Missão Concluída',
  arena: '🏟️ Sala ao Vivo',
  snake: '🐍 Snake Arena',
  geoguess: '🌍 Impacto - Geo',
  achievement: '🏆 Conquista Épica',
  sync: '✨ Evolução de XP',
  preview: '🎬 Prévia Cinemática',
}

function getFunSubline(oldLevel: number, newLevel: number): string {
  const jump = newLevel - oldLevel
  if (newLevel >= MAX_LEVEL) {
    return 'Você alcançou o topo absoluto da jornada. Respeito máximo, lenda!'
  }
  if (jump >= 3) {
    return `Combo absurdo! Você saltou ${jump} níveis de uma só vez!`
  }
  if (jump === 2) {
    return 'Salto duplo! Sua energia de estudo atropelou dois níveis seguidos!'
  }
  if (MILESTONE_LEVELS.has(newLevel)) {
    return `Marco especial de Nível ${newLevel} conquistado! Seu brilho na arena subiu de patamar.`
  }
  const funLines = [
    'Seu cérebro desbloqueou mais velocidade e respeito na arena!',
    'Mais XP no bolso, aura mais forte e sua Capivara no modo turbo!',
    'Cada resposta certa está construindo um campeão imparável!',
    'Evolução confirmada! Continue nesse ritmo para dominar o ranking.',
  ]
  return funLines[newLevel % funLines.length]
}

// ── 60FPS CANVAS 2D PARTICLE PHYSICS ENGINE ──────────────────────────────────
type ParticleKind = 'confetti' | 'spark' | 'star'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  alpha: number
  life: number
  maxLife: number
  gravity: number
  drag: number
  rot: number
  vRot: number
  tiltPhase: number
  tiltSpeed: number
  kind: ParticleKind
}

interface BurstRequest {
  xRatio: number
  yRatio: number
  count: number
  power: number
  colors: string[]
  id: number
}

const ParticlePhysicsCanvas: React.FC<{
  active: boolean
  bursts: BurstRequest[]
}> = ({ active, bursts }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const particlesRef = useRef<Particle[]>([])
  const lastHandledBurstIdRef = useRef<number>(0)
  const rafRef = useRef<number | null>(null)
  const wakeLoopRef = useRef<(() => void) | null>(null)

  const spawnBurst = useCallback((w: number, h: number, req: BurstRequest) => {
    const originX = w * req.xRatio
    const originY = h * req.yRatio
    const list = particlesRef.current
    // Cap active particles so low-end mobile devices stay locked at 60fps
    if (list.length > 260) {
      list.splice(0, list.length - 180)
    }

    for (let i = 0; i < req.count; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = (2.6 + Math.random() * 11.5) * req.power
      const roll = Math.random()
      const kind: ParticleKind = roll < 0.56 ? 'confetti' : roll < 0.88 ? 'spark' : 'star'
      const color = req.colors[i % req.colors.length] || '#22d3ee'
      list.push({
        x: originX + (Math.random() - 0.5) * 14,
        y: originY + (Math.random() - 0.5) * 14,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (kind === 'confetti' ? 2.4 : 1.1),
        size: kind === 'confetti' ? 6 + Math.random() * 6 : kind === 'star' ? 5 + Math.random() * 5 : 2.5 + Math.random() * 3.5,
        color,
        alpha: 1,
        life: 0,
        maxLife: kind === 'confetti' ? 95 + Math.random() * 60 : 48 + Math.random() * 36,
        gravity: kind === 'confetti' ? 0.16 : kind === 'star' ? -0.02 : 0.08,
        drag: kind === 'confetti' ? 0.975 : 0.955,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 0.22,
        tiltPhase: Math.random() * Math.PI * 2,
        tiltSpeed: 0.08 + Math.random() * 0.14,
        kind,
      })
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !active) {
      particlesRef.current = []
      return
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = window.innerWidth
      const h = window.innerHeight
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      const ctx = canvas.getContext('2d')
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [active])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !active) return
    const w = window.innerWidth
    const h = window.innerHeight
    for (const b of bursts) {
      if (b.id > lastHandledBurstIdRef.current) {
        lastHandledBurstIdRef.current = b.id
        spawnBurst(w, h, b)
      }
    }
    if (particlesRef.current.length > 0) {
      wakeLoopRef.current?.()
    }
  }, [active, bursts, spawnBurst])

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    let lastTime = performance.now()
    const tick = (now: number) => {
      if (document.hidden) {
        rafRef.current = null
        return
      }

      const dt = Math.min(2.2, (now - lastTime) / 16.667)
      lastTime = now

      const w = window.innerWidth
      const h = window.innerHeight
      ctx.clearRect(0, 0, w, h)

      const list = particlesRef.current
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.life += dt
        if (p.life >= p.maxLife) {
          list.splice(i, 1)
          continue
        }

        p.vx *= Math.pow(p.drag, dt)
        p.vy = p.vy * Math.pow(p.drag, dt) + p.gravity * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.vRot * dt
        p.tiltPhase += p.tiltSpeed * dt

        const progress = p.life / p.maxLife
        p.alpha = progress > 0.65 ? Math.max(0, 1 - (progress - 0.65) / 0.35) : 1

        ctx.save()
        ctx.globalAlpha = p.alpha
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)

        if (p.kind === 'confetti') {
          const flutter = Math.cos(p.tiltPhase)
          ctx.fillStyle = p.color
          ctx.fillRect(-p.size * 0.5, (-p.size * 0.32) * flutter, p.size, p.size * 0.64 * Math.max(0.25, Math.abs(flutter)))
        } else if (p.kind === 'spark') {
          ctx.globalCompositeOperation = 'lighter'
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.arc(0, 0, p.size, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.globalCompositeOperation = 'lighter'
          ctx.fillStyle = p.color
          const r = p.size
          ctx.beginPath()
          ctx.moveTo(0, -r)
          ctx.lineTo(r * 0.28, -r * 0.28)
          ctx.lineTo(r, 0)
          ctx.lineTo(r * 0.28, r * 0.28)
          ctx.lineTo(0, r)
          ctx.lineTo(-r * 0.28, r * 0.28)
          ctx.lineTo(-r, 0)
          ctx.lineTo(-r * 0.28, -r * 0.28)
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }

      if (particlesRef.current.length > 0) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        rafRef.current = null
      }
    }

    const wakeLoop = () => {
      if (!document.hidden && particlesRef.current.length > 0 && rafRef.current === null) {
        lastTime = performance.now()
        rafRef.current = requestAnimationFrame(tick)
      }
    }
    wakeLoopRef.current = wakeLoop

    const onVisibility = () => {
      if (!document.hidden && particlesRef.current.length > 0) {
        wakeLoop()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    if (particlesRef.current.length > 0) {
      rafRef.current = requestAnimationFrame(tick)
    }
    return () => {
      wakeLoopRef.current = null
      document.removeEventListener('visibilitychange', onVisibility)
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [active])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-20"
    />
  )
}

type ActStage = 'charge' | 'burst' | 'showcase'

export const LevelUpCinematicOverlay: React.FC = () => {
  const reducedMotion = useReducedMotion()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const continueBtnRef = useRef<HTMLButtonElement | null>(null)
  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([])
  const burstSeqRef = useRef(0)
  const tapPopCountRef = useRef(0)

  const [queue, setQueue] = useState<LevelUpCelebrationPayload[]>([])
  const activePayload = queue[0] ?? null

  const [act, setAct] = useState<ActStage>('charge')
  const [displayedLevel, setDisplayedLevel] = useState<number>(1)
  const [bursts, setBursts] = useState<BurstRequest[]>([])
  const [shakeTick, setShakeTick] = useState(0)
  const [xpFillPct, setXpFillPct] = useState(0)

  // 3D Interactive Pointer Tilt for the Hero Medallion
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)
  const springX = useSpring(mouseX, { stiffness: 180, damping: 20 })
  const springY = useSpring(mouseY, { stiffness: 180, damping: 20 })
  const rotateY = useTransform(springX, [-0.5, 0.5], [-10, 10])
  const rotateX = useTransform(springY, [-0.5, 0.5], [10, -10])

  const clearTimers = useCallback(() => {
    for (const t of timersRef.current) clearTimeout(t)
    timersRef.current = []
  }, [])

  const pushBurst = useCallback(
    (xRatio: number, yRatio: number, count: number, power: number, colors: string[]) => {
      const id = ++burstSeqRef.current
      setBursts(prev => [...prev.slice(-10), { id, xRatio, yRatio, count, power, colors }])
    },
    []
  )

  const theme = useMemo(
    () => getLevelEraTheme(activePayload?.newLevel ?? 2),
    [activePayload?.newLevel]
  )

  const runChoreography = useCallback(
    (payload: LevelUpCelebrationPayload) => {
      clearTimers()
      const oldLvl = Math.max(1, payload.oldLevel)
      const newLvl = Math.max(oldLvl + (payload.forceReplay ? 0 : 1), payload.newLevel)
      const era = getLevelEraTheme(newLvl)

      setBursts([])
      setXpFillPct(0)

      if (reducedMotion) {
        setAct('showcase')
        setDisplayedLevel(newLvl)
        playSfx.levelUp()
        const progress = getLevelProgress(
          typeof payload.totalXp === 'number' ? payload.totalXp : getXPForLevel(newLvl)
        )
        const t = setTimeout(() => setXpFillPct(progress.percentage), 80)
        timersRef.current.push(t)
        return
      }

      // ACT 1: Anticipation & XP Overdrive
      setAct('charge')
      setDisplayedLevel(oldLvl)
      playSfx.levelUpAnticipation()

      // ACT 2: Hit-stop + Shockwave Burst + Kinetic Roll
      const tBurst = setTimeout(() => {
        setAct('burst')
        setShakeTick(s => s + 1)
        playSfx.levelUp()
        pushBurst(0.5, 0.45, 135, 1.18, era.particleColors)

        const jump = newLvl - oldLvl
        if (jump >= 2 && jump <= 8) {
          for (let step = 1; step <= jump; step++) {
            const stepTimer = setTimeout(() => {
              setDisplayedLevel(oldLvl + step)
            }, step * 110)
            timersRef.current.push(stepTimer)
          }
        } else {
          setDisplayedLevel(newLvl)
        }
      }, 620)
      timersRef.current.push(tBurst)

      // ACT 3 & 4: Showcase + Spillover Bar Fill + Secondary Confetti Cannon
      const tShowcase = setTimeout(() => {
        setAct('showcase')
        setDisplayedLevel(newLvl)
        pushBurst(0.22, 0.62, 42, 0.88, era.particleColors)
        pushBurst(0.78, 0.62, 42, 0.88, era.particleColors)

        const progress = getLevelProgress(
          typeof payload.totalXp === 'number' ? payload.totalXp : getXPForLevel(newLvl)
        )
        const tBar = setTimeout(() => setXpFillPct(progress.percentage), 160)
        timersRef.current.push(tBar)
      }, 1340)
      timersRef.current.push(tShowcase)
    },
    [clearTimers, pushBurst, reducedMotion]
  )

  // Listen for global Level Up triggers
  useEffect(() => {
    const onLevelUp = (ev: Event) => {
      const detail = (ev as CustomEvent<LevelUpCelebrationPayload>).detail
      if (!detail || typeof detail.newLevel !== 'number') return
      if (!detail.forceReplay && hasLevelBeenCelebrated(detail.playerId, detail.newLevel)) {
        detail.onAfterDismiss?.()
        return
      }
      if (detail.source !== 'preview') {
        markLevelAsCelebrated(detail.playerId, detail.newLevel)
      }
      setQueue(prev => {
        // Avoid queuing the exact same level twice back-to-back unless forceReplay
        if (
          !detail.forceReplay &&
          prev.some(item => item.newLevel === detail.newLevel && item.playerId === detail.playerId)
        ) {
          return prev
        }
        return [...prev, detail]
      })
    }

    window.addEventListener(PLAY_LEVEL_UP_EVENT, onLevelUp)
    return () => window.removeEventListener(PLAY_LEVEL_UP_EVENT, onLevelUp)
  }, [])

  // Open/close native Top-Layer <dialog> and start choreography
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (activePayload) {
      if (!dialog.open) {
        try {
          dialog.showModal()
        } catch {}
      }
      runChoreography(activePayload)
      const focusT = setTimeout(() => {
        continueBtnRef.current?.focus({ preventScroll: true })
      }, 120)
      timersRef.current.push(focusT)
    } else if (dialog.open) {
      dialog.close()
    }

    return clearTimers
  }, [activePayload, clearTimers, runChoreography])

  const dismissCurrent = useCallback(() => {
    clearTimers()
    playSfx.click()
    const current = queue[0]
    setQueue(prev => prev.slice(1))
    notifyPlayHudRefresh()
    if (current?.onAfterDismiss) {
      setTimeout(() => current.onAfterDismiss?.(), 60)
    }
  }, [clearTimers, queue])

  const handleBackdropTap = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activePayload || reducedMotion || act === 'charge') return
    if ((e.target as HTMLElement).closest('button, a')) return
    const xRatio = Math.min(0.95, Math.max(0.05, e.clientX / Math.max(1, window.innerWidth)))
    const yRatio = Math.min(0.95, Math.max(0.05, e.clientY / Math.max(1, window.innerHeight)))
    tapPopCountRef.current += 1
    playSfx.levelUpPop(tapPopCountRef.current)
    pushBurst(xRatio, yRatio, 28, 0.72, theme.particleColors)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reducedMotion) return
    const w = Math.max(1, window.innerWidth)
    const h = Math.max(1, window.innerHeight)
    mouseX.set(e.clientX / w - 0.5)
    mouseY.set(e.clientY / h - 0.5)
  }

  const oldLevel = Math.max(1, activePayload?.oldLevel ?? 1)
  const newLevel = Math.max(oldLevel, activePayload?.newLevel ?? 2)
  const levelJump = Math.max(1, newLevel - oldLevel)
  const isMilestone = MILESTONE_LEVELS.has(newLevel)

  const effectiveXp = useMemo(() => {
    if (!activePayload) return 0
    return typeof activePayload.totalXp === 'number'
      ? activePayload.totalXp
      : getXPForLevel(newLevel)
  }, [activePayload, newLevel])

  const levelProgress = useMemo(() => getLevelProgress(effectiveXp), [effectiveXp])
  const xpRemaining = Math.max(0, levelProgress.xpNextLevel - levelProgress.xpInLevel)
  const funSubline = useMemo(() => getFunSubline(oldLevel, newLevel), [oldLevel, newLevel])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="levelup-cinematic-title"
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = ''
        if (activePayload) dismissCurrent()
      }}
      {...({ closedby: 'any' } as any)}
      className="play-levelup-dialog"
    >
      {activePayload && (
        <div
          key={`${newLevel}-${shakeTick}`}
          onPointerDown={handleBackdropTap}
          onPointerMove={handlePointerMove}
          className={cn(
            'relative w-full h-full flex items-center justify-center p-4 sm:p-6 overflow-hidden select-none',
            !reducedMotion && act !== 'charge' && 'play-levelup-impact-shake'
          )}
          style={{ background: theme.backdropRadial }}
        >
          {/* 60fps Canvas 2D Physics Particle Layer */}
          <ParticlePhysicsCanvas active={!reducedMotion && act !== 'charge'} bursts={bursts} />

          {/* Cinema Letterbox Framing Bars */}
          {!reducedMotion && (
            <>
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.36, ease: 'easeOut' }}
                className="fixed top-0 inset-x-0 h-7 sm:h-10 bg-slate-950/92 origin-top border-b border-white/10 pointer-events-none z-10"
              />
              <motion.div
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.36, ease: 'easeOut' }}
                className="fixed bottom-0 inset-x-0 h-7 sm:h-10 bg-slate-950/92 origin-bottom border-t border-white/10 pointer-events-none z-10"
              />
            </>
          )}

          {/* Volumetric Rotating God-Rays */}
          {!reducedMotion && act !== 'charge' && (
            <motion.div
              initial={{ opacity: 0, scale: 0.55, rotate: 0 }}
              animate={{ opacity: [0, 0.8, 0.42], scale: 1.45, rotate: 64 }}
              transition={{ duration: 3.4, ease: 'easeOut' }}
              className="absolute w-[min(140vmax,1100px)] h-[min(140vmax,1100px)] pointer-events-none"
              style={{
                background: `repeating-conic-gradient(from 0deg, ${theme.accentHex}34 0deg 7deg, transparent 7deg 22deg)`,
                maskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
                WebkitMaskImage: 'radial-gradient(circle, black 10%, transparent 66%)',
              }}
            />
          )}

          {/* Triple Expanding Shockwave Rings on Burst */}
          {!reducedMotion &&
            act !== 'charge' &&
            [0, 0.14, 0.3].map((delay, i) => (
              <motion.div
                key={`ring-${shakeTick}-${i}`}
                initial={{ scale: 0.16, opacity: 0.92 }}
                animate={{ scale: 4.5, opacity: 0 }}
                transition={{ duration: 1.55, delay, ease: 'easeOut' }}
                className="absolute w-72 h-72 rounded-full border-2 pointer-events-none"
                style={{
                  borderColor: i === 0 ? theme.accentHex : i === 1 ? theme.secondaryHex : theme.tertiaryHex,
                  boxShadow: `0 0 60px 10px ${theme.glowRgba}`,
                }}
              />
            ))}

          {/* Twin High-Velocity Energy Beams */}
          {!reducedMotion &&
            act !== 'charge' &&
            [18, 82].map((topPct, i) => (
              <motion.div
                key={`beam-${shakeTick}-${i}`}
                initial={{ x: i === 0 ? '-65vw' : '115vw', opacity: 0 }}
                animate={{ x: i === 0 ? '115vw' : '-65vw', opacity: [0, 0.85, 0] }}
                transition={{ duration: 1.1, delay: 0.06 * i, ease: 'easeOut' }}
                className="absolute h-0.5 w-80 pointer-events-none rounded-full"
                style={{
                  top: `${topPct}vh`,
                  background: `linear-gradient(90deg, transparent, ${theme.accentHex}, #ffffff, ${theme.secondaryHex}, transparent)`,
                  boxShadow: `0 0 24px ${theme.glowRgba}`,
                }}
              />
            ))}

          {/* ACT 1: ANTICIPATION / XP OVERDRIVE STAGE */}
          <AnimatePresence mode="wait">
            {act === 'charge' ? (
              <motion.div
                key="act-charge"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.25 }}
                transition={{ duration: 0.25 }}
                className="relative z-30 w-full max-w-md rounded-3xl bg-slate-950/94 border border-white/20 p-6 sm:p-7 text-center space-y-4 shadow-[0_0_80px_rgba(34,211,238,0.28)]"
              >
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/45 text-[11px] font-black uppercase tracking-[0.22em] text-cyan-200">
                  <Zap size={13} className="text-amber-300" aria-hidden="true" />
                  Energia Máxima Atingida
                </div>

                <div className="text-3xl font-black text-white play-display tabular-nums">
                  Nível {oldLevel}
                </div>

                <div className="relative h-4 w-full rounded-full bg-slate-900 border border-white/15 overflow-hidden p-0.5">
                  <motion.div
                    initial={{ scaleX: 0.72 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.56, ease: [0.2, 0.85, 0.3, 1] }}
                    className="h-full w-full origin-left rounded-full bg-gradient-to-r from-cyan-400 via-violet-400 to-amber-300 relative overflow-hidden"
                  >
                    <span
                      aria-hidden="true"
                      className="play-xp-plasma absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent"
                    />
                  </motion.div>
                </div>

                <p className="text-xs font-bold text-slate-300 tracking-wide">
                  Preparando evolução...
                </p>
              </motion.div>
            ) : (
              /* ACT 2, 3 & 4: FULL CINEMATIC STAGE */
              <motion.div
                key="act-main"
                initial={{ opacity: 0, scale: reducedMotion ? 0.98 : 0.65, y: reducedMotion ? 0 : 24 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={
                  reducedMotion
                    ? { duration: 0.16 }
                    : { type: 'spring', stiffness: 260, damping: 18 }
                }
                style={reducedMotion ? undefined : { rotateX, rotateY, transformPerspective: 1100 }}
                className="play-power-sheen relative z-30 w-full max-w-xl rounded-[2.2rem] sm:rounded-[2.6rem] border-2 bg-slate-950/92 p-5 sm:p-8 text-center space-y-5 overflow-hidden"
              >
                {/* Dynamic glowing border & subtle top sheen */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[2.2rem] sm:rounded-[2.6rem]"
                  style={{
                    boxShadow: `inset 0 0 42px ${theme.accentHex}24, 0 0 95px 12px ${theme.glowRgba}`,
                    border: `1px solid ${theme.accentHex}70`,
                  }}
                />

                {/* Top Control & Context Strip */}
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black uppercase tracking-[0.2em] bg-black/50"
                      style={{ borderColor: `${theme.accentHex}88`, color: theme.accentHex }}
                    >
                      <span>{theme.emoji}</span>
                      <span>{theme.kicker}</span>
                    </span>
                    {activePayload.source && (
                      <span className="px-2.5 py-1 rounded-full bg-white/8 border border-white/15 text-[10px] font-extrabold text-slate-200">
                        {SOURCE_LABELS[activePayload.source]}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!reducedMotion && (
                      <button
                        type="button"
                        onClick={() => runChoreography({ ...activePayload, forceReplay: true })}
                        aria-label="Rever animação de nível"
                        title="Rever animação"
                        className="p-2 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-slate-200 hover:text-white transition-colors cursor-pointer"
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={dismissCurrent}
                      aria-label="Fechar comemoração de nível"
                      className="p-2 rounded-xl bg-white/8 hover:bg-white/16 border border-white/12 text-slate-200 hover:text-white transition-colors cursor-pointer"
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Hero Level Emblem + Floating Player Avatar */}
                <div className="relative z-10 flex flex-col items-center pt-1">
                  <div className="relative flex items-center justify-center">
                    {/* Orbiting Halo */}
                    {!reducedMotion && (
                      <>
                        <div
                          className="play-spin-slow absolute w-44 h-44 sm:w-48 sm:h-48 rounded-full opacity-55"
                          style={{
                            background: `conic-gradient(from 0deg, transparent, ${theme.accentHex}, transparent, ${theme.secondaryHex}, transparent)`,
                          }}
                        />
                        <div
                          className="play-spin-reverse absolute w-36 h-36 sm:w-40 sm:h-40 rounded-full opacity-40"
                          style={{
                            background: `conic-gradient(from 90deg, transparent, #ffffff, transparent, ${theme.tertiaryHex}, transparent)`,
                          }}
                        />
                      </>
                    )}

                    {/* Giant Metallic Level Medallion */}
                    <motion.div
                      key={`lvl-badge-${displayedLevel}`}
                      initial={{ scale: reducedMotion ? 1 : 0.72, rotate: reducedMotion ? 0 : -8 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={
                        reducedMotion
                          ? { duration: 0.1 }
                          : { type: 'spring', stiffness: 360, damping: 15 }
                      }
                      className="relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-[2rem] border-2 bg-slate-950/95 flex flex-col items-center justify-center shadow-2xl"
                      style={{
                        borderColor: theme.accentHex,
                        boxShadow: `0 0 46px ${theme.glowRgba}, inset 0 1px 0 rgba(255,255,255,0.28)`,
                      }}
                    >
                      <span className="text-[10px] font-black uppercase tracking-[0.26em] text-slate-300">
                        Nível
                      </span>
                      <span
                        className={cn(
                          'text-5xl sm:text-6xl font-black leading-none tabular-nums play-display bg-gradient-to-b bg-clip-text text-transparent drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]',
                          theme.badgeGradient
                        )}
                      >
                        {displayedLevel}
                      </span>
                    </motion.div>

                    {/* Player Avatar Floating Beside Badge */}
                    {activePayload.avatar?.avatarUrl && (
                      <motion.div
                        initial={{ scale: 0, x: -16, y: 12 }}
                        animate={{ scale: 1, x: 0, y: 0 }}
                        transition={{
                          delay: reducedMotion ? 0 : 0.2,
                          type: 'spring',
                          stiffness: 320,
                          damping: 16,
                        }}
                        className="absolute -right-10 sm:-right-12 -bottom-2 z-20"
                      >
                        <div className="relative">
                          <span
                            aria-hidden="true"
                            className="absolute -top-3 -right-1.5 z-30 w-6 h-6 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow-lg border border-white/60"
                          >
                            <Crown size={13} strokeWidth={2.5} />
                          </span>
                          <AvatarComposer
                            avatarUrl={activePayload.avatar.avatarUrl}
                            backgroundUrl={activePayload.avatar.backgroundUrl}
                            borderUrl={activePayload.avatar.borderUrl}
                            stickerUrls={activePayload.avatar.stickerUrls}
                            passivePowerIds={activePayload.avatar.passivePowers || []}
                            size="sm"
                            isFloating={!reducedMotion}
                          />
                        </div>
                      </motion.div>
                    )}
                  </div>

                  {/* Evolution Pill (Old -> New) */}
                  <motion.div
                    initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: reducedMotion ? 0 : 0.14 }}
                    className="mt-4 inline-flex flex-wrap items-center justify-center gap-2"
                  >
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/8 border border-white/15 text-xs font-black text-slate-200 tabular-nums">
                      Nív. {oldLevel}
                      <span className="text-emerald-300">→</span>
                      <span className="text-white">Nív. {newLevel}</span>
                    </span>

                    {levelJump >= 2 && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/60 text-xs font-black text-amber-200">
                        <Flame size={13} aria-hidden="true" /> SALTO +{levelJump}!
                      </span>
                    )}

                    {isMilestone && (
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-fuchsia-500/25 border border-fuchsia-300/60 text-xs font-black text-fuchsia-100">
                        <Trophy size={13} aria-hidden="true" /> MARCO ESPECIAL!
                      </span>
                    )}
                  </motion.div>
                </div>

                {/* Cinematic Headline & Personality Copy */}
                <div className="relative z-10 space-y-1.5">
                  <h1
                    id="levelup-cinematic-title"
                    className={cn(
                      'text-3xl sm:text-5xl font-black uppercase tracking-tight play-display bg-gradient-to-r bg-clip-text text-transparent',
                      theme.titleGradient
                    )}
                  >
                    {theme.headline}
                  </h1>
                  <p className="text-xs sm:text-sm font-semibold text-slate-200/90 max-w-md mx-auto leading-relaxed">
                    {activePayload.displayName ? (
                      <span className="text-white font-black">{activePayload.displayName.split(' ')[0]}, </span>
                    ) : null}
                    {funSubline}
                  </p>
                </div>

                {/* Spillover XP Progress Bar in New Level */}
                <div className="relative z-10 rounded-2xl bg-white/[0.045] border border-white/12 p-3.5 sm:p-4 space-y-2 text-left">
                  <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider">
                    <span className="inline-flex items-center gap-1.5 text-cyan-200">
                      <Star size={13} className="text-amber-300" aria-hidden="true" />
                      Progresso no Nível {newLevel}
                    </span>
                    <span className="text-slate-200 tabular-nums">
                      {newLevel >= MAX_LEVEL
                        ? 'MAX'
                        : `${levelProgress.xpInLevel.toLocaleString('pt-BR')} / ${levelProgress.xpNextLevel.toLocaleString('pt-BR')} XP`}
                    </span>
                  </div>

                  <div className="h-3 w-full rounded-full bg-slate-950 border border-white/10 overflow-hidden p-0.5">
                    <div
                      className="h-full rounded-full transition-[width] duration-700 ease-out relative overflow-hidden"
                      style={{
                        width: `${newLevel >= MAX_LEVEL ? 100 : Math.max(4, xpFillPct)}%`,
                        background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex})`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="play-xp-plasma absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-bold text-slate-300">
                    <span>
                      {newLevel >= MAX_LEVEL
                        ? 'Você alcançou o nível máximo do Impacto Play!'
                        : `Faltam ${xpRemaining.toLocaleString('pt-BR')} XP para o Nível ${newLevel + 1}`}
                    </span>

                    <div className="flex items-center gap-2">
                      {typeof activePayload.xpEarned === 'number' && activePayload.xpEarned > 0 && (
                        <span className="inline-flex items-center gap-1 text-cyan-300 tabular-nums">
                          <Zap size={12} aria-hidden="true" />+<AnimatedNumber to={activePayload.xpEarned} /> XP
                        </span>
                      )}
                      {typeof activePayload.coinsEarned === 'number' && activePayload.coinsEarned > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums">
                          <Coins size={12} aria-hidden="true" />+<AnimatedNumber to={activePayload.coinsEarned} />
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Footer CTA + Interactive Sparkle Hint */}
                <div className="relative z-10 pt-1 flex flex-col items-center gap-2">
                  <button
                    ref={continueBtnRef}
                    type="button"
                    autoFocus
                    onClick={dismissCurrent}
                    className="play-power-sheen w-full sm:w-auto min-w-[230px] px-8 py-3.5 rounded-2xl font-black text-sm sm:text-base text-slate-950 inline-flex items-center justify-center gap-2 shadow-2xl cursor-pointer transition-transform active:scale-95 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
                    }}
                  >
                    <Rocket size={17} aria-hidden="true" />
                    <span>Continuar Aventura</span>
                    <Sparkles size={16} aria-hidden="true" />
                  </button>

                  {!reducedMotion && (
                    <span className="text-[11px] font-semibold text-slate-400">
                      ✨ Dica: toque em qualquer lugar da tela para soltar fogos!
                    </span>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </dialog>
  )
}

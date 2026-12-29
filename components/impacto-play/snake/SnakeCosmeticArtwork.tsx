'use client'

import React, { useEffect, useRef } from 'react'
import {
  SNAKE_SKINS,
  type SnakeCosmeticsSelection,
} from '@/lib/impacto-play/snake/types'
import {
  getSnakeWidthRadius,
  type SnakeTrailParticleShape,
} from '@/lib/impacto-play/snake/physics'
import {
  drawCustomParticleShape,
  drawUltraModernSnake,
  getCachedAvatarImage,
  getTrailParticleSpec,
} from '@/lib/impacto-play/snake/renderer'
import type { SnakeCatalogItem } from '@/lib/impacto-play/snake/cosmeticsMeta'
import { cn } from '@/lib/utils'

// ─────────────────────────────────────────────────────────────────────────────
// 1. STATIC / CRISP HI-DPI ITEM ARTWORK FOR CATALOG CARDS
// ─────────────────────────────────────────────────────────────────────────────
interface SnakeCosmeticArtworkProps {
  item: SnakeCatalogItem
  avatarUrl?: string
  activeSkinId?: string
  animated?: boolean
  className?: string
}

const NEUTRAL_HEAD_SHOWCASE_SKIN = SNAKE_SKINS[0]

export const SnakeCosmeticArtwork: React.FC<SnakeCosmeticArtworkProps> = ({
  item,
  avatarUrl,
  activeSkinId,
  animated = false,
  className,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const W = 280
    const H = 210
    const dpr = Math.min(1.5, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    let raf = 0
    let frameTick = 42
    let hasRenderedOnce = false
    let inView = typeof IntersectionObserver === 'undefined'

    const render = () => {
      const targetW = Math.round(W * dpr)
      const targetH = Math.round(H * dpr)
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW
        canvas.height = targetH
      }
      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.clearRect(0, 0, W, H)

      if (item.category === 'skin' && item.skinDef) {
        // S-curved 13-segment snake showcasing full animated pattern & 3D shading
        const skin = item.skinDef
        const segs: Array<{ x: number; y: number }> = []
        const count = 13
        const phaseShift = animated ? frameTick * 0.06 : 0
        for (let i = 0; i < count; i++) {
          const t = i / (count - 1)
          const x = 212 - t * 144
          const y = H * 0.52 + Math.sin(t * Math.PI * 1.65 - 0.55 + phaseShift) * 34
          segs.push({ x, y })
        }
        const head = segs[0]
        const neck = segs[1]
        const angle = Math.atan2(head.y - neck.y, head.x - neck.x)

        drawUltraModernSnake(
          ctx,
          {
            x: head.x,
            y: head.y,
            angle,
            targetAngle: angle,
            mass: 420,
            path: segs,
            skin,
            cosmetics: {
              skinId: skin.id,
              headId: 'classic',
              hatId: 'none',
              trailId: 'neon_sparks',
            },
            avatarUrl,
            gulpWave: 0,
            blinkSeed: 0,
            activePower: null,
            frozenTicks: 0,
            spawnShieldTicks: 0,
            isCrownedLeader: false,
          },
          frameTick,
          animated ||
            skin.pattern === 'prism' ||
            skin.pattern === 'flame' ||
            skin.pattern === 'cyber_pulse' ||
            skin.pattern === 'aurora_wave',
          { overrideSegs: segs, overrideRadius: 18 }
        )
      } else if (item.category === 'head') {
        const previewSkin =
          SNAKE_SKINS.find(s => s.id === activeSkinId) || NEUTRAL_HEAD_SHOWCASE_SKIN
        const bob = animated ? Math.sin(frameTick * 0.1) * 4 : 0
        const segs = [
          { x: 156, y: 102 + bob },
          { x: 132, y: 112 + bob * 0.5 },
          { x: 108, y: 122 },
          { x: 84, y: 130 },
          { x: 60, y: 134 },
        ]
        const angle = Math.atan2(segs[0].y - segs[1].y, segs[0].x - segs[1].x)

        drawUltraModernSnake(
          ctx,
          {
            x: segs[0].x,
            y: segs[0].y,
            angle,
            targetAngle: angle + (animated ? Math.sin(frameTick * 0.08) * 0.35 : 0.12),
            mass: 600,
            path: segs,
            skin: previewSkin,
            cosmetics: {
              skinId: previewSkin.id,
              headId: item.id as any,
              hatId: 'none',
              trailId: 'neon_sparks',
            },
            avatarUrl,
            gulpWave: 0,
            blinkSeed: 0,
            activePower: null,
            frozenTicks: 0,
            spawnShieldTicks: 0,
            isCrownedLeader: false,
          },
          frameTick,
          animated || item.id === 'cyber_bot' || item.id === 'mecha_titan' || item.id === 'wolf_cyber',
          { overrideSegs: segs, overrideRadius: 32 }
        )
      } else if (item.category === 'hat') {
        const previewSkin =
          SNAKE_SKINS.find(s => s.id === activeSkinId) || NEUTRAL_HEAD_SHOWCASE_SKIN
        const segs = [
          { x: 150, y: 118 },
          { x: 126, y: 128 },
          { x: 102, y: 137 },
          { x: 78, y: 144 },
        ]
        const angle = Math.atan2(segs[0].y - segs[1].y, segs[0].x - segs[1].x)

        drawUltraModernSnake(
          ctx,
          {
            x: segs[0].x,
            y: segs[0].y,
            angle,
            targetAngle: angle,
            mass: 500,
            path: segs,
            skin: previewSkin,
            cosmetics: {
              skinId: previewSkin.id,
              headId: 'classic',
              hatId: item.id as any,
              trailId: 'neon_sparks',
            },
            avatarUrl,
            gulpWave: 0,
            blinkSeed: 0,
            activePower: null,
            frozenTicks: 0,
            spawnShieldTicks: 0,
            isCrownedLeader: false,
          },
          frameTick,
          animated,
          { overrideSegs: segs, overrideRadius: 30 }
        )

        if (item.id === 'none') {
          ctx.save()
          ctx.font = 'bold 12px sans-serif'
          ctx.fillStyle = 'rgba(226, 232, 240, 0.78)'
          ctx.textAlign = 'center'
          ctx.fillText('✨ Visual Limpo', W * 0.5, 32)
          ctx.restore()
        }
      } else if (item.category === 'trail' && item.trailDef) {
        const tailSegs = [
          { x: 214, y: 74 },
          { x: 194, y: 82 },
          { x: 174, y: 92 },
          { x: 154, y: 103 },
          { x: 136, y: 114 },
        ]

        // Glowing comet particle stream trailing behind tail with custom particle shapes!
        const driftPhase = animated ? (frameTick - 42) * 0.08 : 0
        for (let i = 0; i < 32; i++) {
          const p = ((i / 31 + driftPhase) % 1 + 1) % 1
          const bx = 134 - p * 96 + Math.sin(i * 1.9 + driftPhase * 3) * (6 + p * 14)
          const by = 114 + p * 44 + Math.cos(i * 2.4 + driftPhase * 3) * (5 + p * 12)
          const pr = (1 - p * 0.6) * (4.4 + (i % 3) * 1.5)
          const spec = getTrailParticleSpec(item.id as any, i + Math.floor(frameTick / 4))

          ctx.save()
          const baseAlpha = Math.max(0.22, 0.95 - p * 0.68)
          ctx.globalAlpha = baseAlpha * 0.24
          ctx.beginPath()
          ctx.arc(bx, by, pr * 2.1, 0, Math.PI * 2)
          ctx.fillStyle = spec.color
          ctx.fill()
          ctx.globalAlpha = baseAlpha
          drawCustomParticleShape(ctx, bx, by, pr, spec.color, spec.shape, i * 0.7 + driftPhase * 2)
          ctx.restore()
        }

        const previewSkin =
          SNAKE_SKINS.find(s => s.id === activeSkinId) || NEUTRAL_HEAD_SHOWCASE_SKIN
        const angle = Math.atan2(tailSegs[0].y - tailSegs[1].y, tailSegs[0].x - tailSegs[1].x)
        drawUltraModernSnake(
          ctx,
          {
            x: tailSegs[0].x,
            y: tailSegs[0].y,
            angle,
            targetAngle: angle,
            mass: 380,
            path: tailSegs,
            skin: previewSkin,
            cosmetics: {
              skinId: previewSkin.id,
              headId: 'classic',
              hatId: 'none',
              trailId: item.id as any,
            },
            avatarUrl,
            gulpWave: 0,
            blinkSeed: 0,
            activePower: null,
            frozenTicks: 0,
            spawnShieldTicks: 0,
            isCrownedLeader: false,
          },
          frameTick,
          true,
          { overrideSegs: tailSegs, overrideRadius: 17 }
        )
      }

      ctx.restore()
    }

    let pollTimer: number | undefined
    const scheduleInitialRender = () => {
      if (!hasRenderedOnce) {
        hasRenderedOnce = true
        render()
        if (item.category === 'head' && item.id === 'capybara' && avatarUrl) {
          const cached = getCachedAvatarImage(avatarUrl)
          if (!cached || !cached.complete) {
            pollTimer = window.setTimeout(render, 280)
          }
        }
      }
    }

    const startAnimLoop = () => {
      if (!animated || prefersReduced || !inView || document.hidden) return
      cancelAnimationFrame(raf)
      let lastTs = performance.now()
      const loop = (now: number) => {
        if (!inView || document.hidden) {
          raf = 0
          return
        }
        if (now - lastTs >= 33) {
          lastTs = now
          frameTick += 1
          render()
        }
        raf = requestAnimationFrame(loop)
      }
      raf = requestAnimationFrame(loop)
    }

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            entries => {
              inView = entries.some(e => e.isIntersecting)
              if (inView) {
                scheduleInitialRender()
                startAnimLoop()
              } else {
                cancelAnimationFrame(raf)
                raf = 0
              }
            },
            { rootMargin: '180px' }
          )
        : null

    if (observer) {
      observer.observe(canvas)
    } else {
      scheduleInitialRender()
      startAnimLoop()
    }

    return () => {
      cancelAnimationFrame(raf)
      observer?.disconnect()
      if (pollTimer) window.clearTimeout(pollTimer)
    }
  }, [item, avatarUrl, activeSkinId, animated])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn(
        'w-full h-full object-contain pointer-events-none select-none transition-transform duration-300 motion-safe:group-hover:scale-[1.07]',
        className
      )}
    />
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. ANIMATED LIVE STAGE CANVAS (FOR STUDIO, DIALOGS & CELEBRATION)
// ─────────────────────────────────────────────────────────────────────────────
interface SnakeLiveStageCanvasProps {
  cosmetics: SnakeCosmeticsSelection
  avatarUrl?: string
  mass?: number
  turbo?: boolean
  paused?: boolean
  width?: number
  height?: number
  transparentBg?: boolean
  className?: string
  ariaLabel?: string
}

export const SnakeLiveStageCanvas: React.FC<SnakeLiveStageCanvasProps> = ({
  cosmetics,
  avatarUrl = '/play/avatars/default-impacto.png',
  mass = 320,
  turbo = false,
  paused = false,
  width = 560,
  height = 280,
  transparentBg = false,
  className,
  ariaLabel = 'Pré-visualização animada da cobra personalizada',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const simTimeRef = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let raf = 0
    let lastTs = performance.now()
    let particleAccum = 0
    let inView = true
    const trailParticles: Array<{
      x: number
      y: number
      vx: number
      vy: number
      r: number
      life: number
      color: string
      shape: SnakeTrailParticleShape
      rot: number
    }> = []

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const drawFrame = (dtSec: number, animate: boolean) => {
      if (animate) {
        simTimeRef.current += dtSec * (turbo ? 1.55 : 1)
      }
      const simTime = simTimeRef.current
      const simFrame = Math.floor(simTime * 28)

      const W = canvas.width
      const H = canvas.height
      ctx.clearRect(0, 0, W, H)

      if (!transparentBg) {
        const bg = ctx.createRadialGradient(W * 0.5, H * 0.48, 18, W * 0.5, H * 0.5, W * 0.65)
        bg.addColorStop(0, turbo ? '#172a5e' : '#0f254f')
        bg.addColorStop(1, '#050b1a')
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, W, H)
      }

      const skin = SNAKE_SKINS.find(s => s.id === cosmetics.skinId) || SNAKE_SKINS[0]
      const r = Math.min(34, Math.max(12, getSnakeWidthRadius(mass) * (W / 560) * 0.56))
      const segsCount = 22
      const cx = W * 0.5
      const cy = H * 0.53
      const segSpacing = r * 0.62

      const pointAt = (u: number) => ({
        x: cx + Math.sin(u) * (W * 0.31),
        y: cy + Math.sin(u * 2) * (H * 0.21),
      })

      let u = simTime * 0.48 + 0.9
      let prevPt = pointAt(u)
      const segs: Array<{ x: number; y: number }> = [prevPt]
      for (let i = 1; i < segsCount; i++) {
        let dist = 0
        let guard = 0
        while (dist < segSpacing && guard < 40) {
          u -= 0.032
          const nextPt = pointAt(u)
          dist += Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y)
          prevPt = nextPt
          guard += 1
        }
        segs.push(prevPt)
      }

      if (animate) {
        particleAccum += dtSec
        const spawnInterval = turbo ? 0.025 : 0.065
        if (particleAccum >= spawnInterval && segs[segs.length - 1]) {
          particleAccum = 0
          const tail = segs[segs.length - 1]
          const burstCount = turbo ? 2 : 1
          for (let k = 0; k < burstCount; k++) {
            const spec = getTrailParticleSpec(cosmetics.trailId, simFrame + k)
            trailParticles.push({
              x: tail.x + (Math.random() - 0.5) * 6,
              y: tail.y + (Math.random() - 0.5) * 6,
              vx: (Math.random() - 0.5) * (turbo ? 42 : 24),
              vy: (Math.random() - 0.5) * (turbo ? 42 : 24),
              r: turbo ? 3.8 + Math.random() * 2.4 : 2.8 + Math.random() * 1.4,
              life: 1,
              color: spec.color,
              shape: spec.shape,
              rot: Math.random() * Math.PI * 2,
            })
          }
          if (trailParticles.length > 48) trailParticles.splice(0, trailParticles.length - 48)
        }
      }

      for (let i = trailParticles.length - 1; i >= 0; i--) {
        const p = trailParticles[i]
        if (animate) {
          p.x += p.vx * dtSec
          p.y += p.vy * dtSec
          p.rot += dtSec * 2.4
          p.life -= dtSec * (turbo ? 1.4 : 1.1)
        }
        if (p.life <= 0) {
          trailParticles.splice(i, 1)
          continue
        }
        ctx.save()
        const alpha = Math.max(0, p.life)
        ctx.globalAlpha = alpha * (turbo ? 0.22 : 0.14)
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r * (turbo ? 2.2 : 1.7), 0, Math.PI * 2)
        ctx.fillStyle = p.color
        ctx.fill()
        ctx.globalAlpha = alpha
        drawCustomParticleShape(ctx, p.x, p.y, p.r, p.color, p.shape, p.rot)
        ctx.restore()
      }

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
          mass,
          path: segs,
          skin,
          cosmetics,
          avatarUrl,
          gulpWave: animate && simTime % 7.5 < 0.7 ? 0.55 : 0,
          blinkSeed: 12,
          activePower: null,
          frozenTicks: 0,
          spawnShieldTicks: 0,
          isCrownedLeader: cosmetics.hatId === 'crown',
        },
        simFrame,
        turbo || (animate && simTime % 8 > 6.2),
        { overrideSegs: segs, overrideRadius: r }
      )
    }

    const effectivePaused = paused || prefersReduced

    const tick = (nowTs: number) => {
      const dtSec = Math.min(0.05, Math.max(0, (nowTs - lastTs) / 1000))
      lastTs = nowTs
      drawFrame(dtSec, true)
      if (!effectivePaused && inView && !document.hidden) {
        raf = requestAnimationFrame(tick)
      }
    }

    const startLoop = () => {
      cancelAnimationFrame(raf)
      lastTs = performance.now()
      if (effectivePaused) {
        drawFrame(0, false)
        return
      }
      if (inView && !document.hidden) {
        raf = requestAnimationFrame(tick)
      } else {
        drawFrame(0, false)
      }
    }

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            entries => {
              inView = entries.some(e => e.isIntersecting)
              if (inView && !effectivePaused && !document.hidden) {
                startLoop()
              } else {
                cancelAnimationFrame(raf)
              }
            },
            { rootMargin: '120px' }
          )
        : null
    observer?.observe(canvas)

    const onVisibility = () => {
      if (!document.hidden && inView && !effectivePaused) {
        startLoop()
      } else {
        cancelAnimationFrame(raf)
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    startLoop()
    return () => {
      cancelAnimationFrame(raf)
      observer?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [cosmetics, avatarUrl, mass, turbo, paused, transparentBg])

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      aria-label={ariaLabel}
      className={cn('block', className)}
    />
  )
}

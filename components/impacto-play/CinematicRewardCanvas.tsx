'use client'

import React, { useEffect, useRef } from 'react'

export type RewardBurstKind = 'radial' | 'cannon' | 'firework' | 'coins'

export interface RewardBurstRequest {
  id: number
  kind?: RewardBurstKind
  xRatio: number
  yRatio: number
  count: number
  colors: string[]
  power?: number
  angleRad?: number
  spreadRad?: number
  includeCoins?: boolean
  includeXpOrbs?: boolean
}

type ParticleKind = 'confetti' | 'spark' | 'star' | 'coin' | 'xp' | 'rocket'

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
  tumble: number
  vTumble: number
  kind: ParticleKind
  targetY?: number
  burstColors?: string[]
}

interface Ripple {
  x: number
  y: number
  radius: number
  maxRadius: number
  alpha: number
  color: string
  lineWidth: number
}

const MAX_PARTICLES = 320
const MAX_RIPPLES = 12

function drawFourPointStar(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const len = i % 2 === 0 ? r * 1.45 : r * 0.42
    const angle = (i * Math.PI) / 4
    const px = Math.cos(angle) * len
    const py = Math.sin(angle) * len
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
}

export const CinematicRewardCanvas: React.FC<{
  active: boolean
  bursts: RewardBurstRequest[]
  ambientColors?: string[]
  enableAmbient?: boolean
}> = ({ active, bursts, ambientColors, enableAmbient = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const particlesRef = useRef<Particle[]>([])
  const ripplesRef = useRef<Ripple[]>([])
  const processedIdsRef = useRef<Set<number>>(new Set())
  const rafRef = useRef<number | null>(null)
  const wakeLoopRef = useRef<(() => void) | null>(null)
  const ambientColorsRef = useRef<string[]>(ambientColors || ['#fbbf24', '#38bdf8', '#c084fc', '#34d399'])
  const enableAmbientRef = useRef<boolean>(enableAmbient)

  useEffect(() => {
    if (ambientColors && ambientColors.length > 0) {
      ambientColorsRef.current = ambientColors
    }
  }, [ambientColors])

  useEffect(() => {
    enableAmbientRef.current = enableAmbient
    if (enableAmbient) wakeLoopRef.current?.()
  }, [enableAmbient])

  // Enqueue bursts without restarting the canvas RAF loop
  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    const w = canvas ? canvas.clientWidth || window.innerWidth : window.innerWidth
    const h = canvas ? canvas.clientHeight || window.innerHeight : window.innerHeight

    const pushParticle = (p: Particle) => {
      if (particlesRef.current.length >= MAX_PARTICLES) {
        particlesRef.current.shift()
      }
      particlesRef.current.push(p)
    }

    const pushRipple = (x: number, y: number, color: string, maxRadius: number, lineWidth = 2.5) => {
      if (ripplesRef.current.length >= MAX_RIPPLES) {
        ripplesRef.current.shift()
      }
      ripplesRef.current.push({
        x,
        y,
        radius: 10,
        maxRadius,
        alpha: 0.85,
        color,
        lineWidth,
      })
    }

    for (const burst of bursts) {
      if (processedIdsRef.current.has(burst.id)) continue
      processedIdsRef.current.add(burst.id)
      if (processedIdsRef.current.size > 160) {
        const first = processedIdsRef.current.values().next().value
        if (first !== undefined) processedIdsRef.current.delete(first)
      }

      const kind = burst.kind || 'radial'
      const cx = burst.xRatio * w
      const cy = burst.yRatio * h
      const power = burst.power ?? 1
      const palette = burst.colors.length > 0 ? burst.colors : ['#fbbf24', '#38bdf8', '#f472b6']

      if (kind === 'firework') {
        // Rising tracer rocket that bursts into chrysanthemum star ring at (cx, cy)
        const startX = cx + (Math.random() - 0.5) * 80
        const startY = Math.min(h * 0.94, Math.max(cy + 140, h * 0.88))
        const riseDist = Math.max(120, startY - cy)
        const rocketColor = palette[Math.floor(Math.random() * palette.length)]
        pushParticle({
          x: startX,
          y: startY,
          vx: (cx - startX) / 22,
          vy: -(riseDist / 20),
          size: 4.5,
          color: rocketColor,
          alpha: 1,
          life: 0,
          maxLife: 38,
          gravity: 0.04,
          drag: 0.992,
          rot: 0,
          vRot: 0,
          tumble: 0,
          vTumble: 0,
          kind: 'rocket',
          targetY: cy,
          burstColors: palette,
        })
        continue
      }

      // Add visual shockwave ripple for tactile explosions
      pushRipple(cx, cy, palette[0], kind === 'radial' ? 230 * power : 135 * power, kind === 'radial' ? 3 : 2)

      const total = burst.count
      for (let i = 0; i < total; i++) {
        const pKindRoll = Math.random()
        let pKind: ParticleKind = 'confetti'
        if (kind === 'coins' && pKindRoll < 0.72) {
          pKind = 'coin'
        } else if (burst.includeCoins && pKindRoll < 0.16) {
          pKind = 'coin'
        } else if (burst.includeXpOrbs && pKindRoll >= 0.16 && pKindRoll < 0.28) {
          pKind = 'xp'
        } else if (pKindRoll > 0.64) {
          pKind = pKindRoll > 0.84 ? 'star' : 'spark'
        }

        let angle: number
        let speed: number

        if (kind === 'cannon') {
          const base = burst.angleRad ?? -Math.PI / 4
          const spread = burst.spreadRad ?? 0.68
          angle = base + (Math.random() - 0.5) * spread
          speed = (8.5 + Math.random() * 11.5) * power
        } else if (kind === 'coins') {
          angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.45
          speed = (6.0 + Math.random() * 9.5) * power
        } else {
          angle = Math.random() * Math.PI * 2
          speed = (3.4 + Math.random() * 12.2) * power
        }

        const color =
          pKind === 'coin'
            ? '#fbbf24'
            : pKind === 'xp'
              ? '#38bdf8'
              : palette[i % palette.length]

        pushParticle({
          x: cx + (Math.random() - 0.5) * 16,
          y: cy + (Math.random() - 0.5) * 16,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (kind === 'radial' ? 2.4 : 0),
          size:
            pKind === 'coin'
              ? 6.2 + Math.random() * 3.4
              : pKind === 'xp'
                ? 4.6 + Math.random() * 2.5
                : pKind === 'confetti'
                  ? 5.5 + Math.random() * 5.8
                  : 2.6 + Math.random() * 3.2,
          color,
          alpha: 1,
          life: 0,
          maxLife: 88 + Math.floor(Math.random() * 58),
          gravity: pKind === 'xp' ? 0.08 : pKind === 'coin' ? 0.27 : 0.2,
          drag: pKind === 'confetti' ? 0.978 : 0.972,
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 0.22,
          tumble: Math.random() * Math.PI * 2,
          vTumble: 0.09 + Math.random() * 0.16,
          kind: pKind,
        })
      }
    }
    if (particlesRef.current.length > 0 || ripplesRef.current.length > 0) {
      wakeLoopRef.current?.()
    }
  }, [active, bursts])

  useEffect(() => {
    if (!active) {
      particlesRef.current = []
      ripplesRef.current = []
      return
    }

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 0
    let height = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    window.addEventListener('resize', resize)

    let lastTime = performance.now()
    let ambientCooldownMs = 650

    const spawnChrysanthemum = (x: number, y: number, colors: string[]) => {
      const palette = colors.length > 0 ? colors : ['#fbbf24', '#38bdf8', '#c084fc']
      if (ripplesRef.current.length < MAX_RIPPLES) {
        ripplesRef.current.push({
          x,
          y,
          radius: 8,
          maxRadius: 120,
          alpha: 0.72,
          color: palette[0],
          lineWidth: 2,
        })
      }
      const ringCount = 34
      for (let i = 0; i < ringCount; i++) {
        if (particlesRef.current.length >= MAX_PARTICLES) particlesRef.current.shift()
        const angle = (i / ringCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.16
        const speed = 3.2 + Math.random() * 5.2
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: i % 3 === 0 ? 3.8 : 2.6,
          color: palette[i % palette.length],
          alpha: 1,
          life: 0,
          maxLife: 62 + Math.floor(Math.random() * 28),
          gravity: 0.11,
          drag: 0.962,
          rot: angle,
          vRot: 0.08,
          tumble: 0,
          vTumble: 0.1,
          kind: i % 4 === 0 ? 'star' : 'spark',
        })
      }
    }

    const tick = (now: number) => {
      if (document.hidden) {
        rafRef.current = null
        return
      }

      const rawDt = now - lastTime
      const dt = Math.min(2.2, Math.max(0.4, rawDt / 16.67))
      lastTime = now

      ctx.clearRect(0, 0, width, height)

      // Ambient perimeter edge fireworks so fullscreen celebrates continuously
      if (enableAmbientRef.current && particlesRef.current.length < 180) {
        ambientCooldownMs -= rawDt
        if (ambientCooldownMs <= 0) {
          ambientCooldownMs = 1150 + Math.random() * 900
          const sideLeft = Math.random() < 0.5
          const targetX = sideLeft
            ? width * (0.08 + Math.random() * 0.2)
            : width * (0.72 + Math.random() * 0.2)
          const targetY = height * (0.14 + Math.random() * 0.26)
          const cols = ambientColorsRef.current
          if (particlesRef.current.length < MAX_PARTICLES) {
            particlesRef.current.push({
              x: targetX + (Math.random() - 0.5) * 32,
              y: height * 0.9,
              vx: (targetX - (targetX + 10)) / 24,
              vy: -(height * 0.9 - targetY) / 22,
              size: 4,
              color: cols[Math.floor(Math.random() * cols.length)],
              alpha: 0.95,
              life: 0,
              maxLife: 34,
              gravity: 0.04,
              drag: 0.992,
              rot: 0,
              vRot: 0,
              tumble: 0,
              vTumble: 0,
              kind: 'rocket',
              targetY,
              burstColors: cols,
            })
          }
        }
      }

      // Draw expanding tactile ripples
      const ripples = ripplesRef.current
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i]
        rp.radius += (rp.maxRadius - rp.radius) * 0.14 * dt
        rp.alpha *= Math.pow(0.92, dt)
        if (rp.alpha < 0.03) {
          ripples.splice(i, 1)
          continue
        }
        ctx.save()
        ctx.globalAlpha = rp.alpha
        ctx.strokeStyle = rp.color
        ctx.lineWidth = rp.lineWidth
        ctx.beginPath()
        ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      // Draw active particles
      const list = particlesRef.current
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i]
        p.life += dt
        if (p.life >= p.maxLife || p.y > height + 60) {
          if (p.kind === 'rocket') {
            spawnChrysanthemum(p.x, p.y, p.burstColors || ambientColorsRef.current)
          }
          list.splice(i, 1)
          continue
        }

        if (p.kind === 'rocket') {
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vy += p.gravity * dt
          if (p.y <= (p.targetY ?? height * 0.25) || p.vy >= -0.8) {
            spawnChrysanthemum(p.x, p.y, p.burstColors || ambientColorsRef.current)
            list.splice(i, 1)
            continue
          }
          // Glowing rocket head + warm trail (soft outer bloom replaces expensive shadowBlur)
          ctx.save()
          ctx.globalAlpha = 0.28
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size * 2.2, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = 0.92
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = 0.38
          ctx.beginPath()
          ctx.moveTo(p.x, p.y)
          ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2)
          ctx.strokeStyle = '#ffffff'
          ctx.lineWidth = 2
          ctx.stroke()
          ctx.restore()
          continue
        }

        p.vx *= Math.pow(p.drag, dt)
        p.vy = p.vy * Math.pow(p.drag, dt) + p.gravity * dt
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.rot += p.vRot * dt
        p.tumble += p.vTumble * dt

        const fadeStart = p.maxLife * 0.65
        const fade = p.life > fadeStart ? 1 - (p.life - fadeStart) / (p.maxLife - fadeStart) : 1
        p.alpha = Math.max(0, Math.min(1, fade))

        ctx.save()
        ctx.globalAlpha = p.alpha
        ctx.translate(p.x, p.y)

        if (p.kind === 'confetti') {
          ctx.rotate(p.rot)
          ctx.scale(Math.cos(p.tumble) || 0.16, 1)
          ctx.fillStyle = p.color
          ctx.fillRect(-p.size * 0.55, -p.size * 0.28, p.size * 1.1, p.size * 0.56)
        } else if (p.kind === 'coin') {
          const spinWidth = Math.max(0.22, Math.abs(Math.cos(p.tumble)))
          ctx.scale(spinWidth, 1)
          ctx.fillStyle = '#f59e0b'
          ctx.beginPath()
          ctx.arc(0, 0, p.size, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#fef08a'
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 0.72, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#b45309'
          ctx.lineWidth = 1.2
          ctx.stroke()
        } else if (p.kind === 'xp') {
          ctx.rotate(p.rot * 0.4)
          ctx.fillStyle = '#22d3ee'
          ctx.globalAlpha = p.alpha * 0.28
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 1.45, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = p.alpha
          ctx.beginPath()
          ctx.moveTo(0, -p.size * 1.2)
          ctx.lineTo(p.size * 0.85, 0)
          ctx.lineTo(0, p.size * 1.2)
          ctx.lineTo(-p.size * 0.85, 0)
          ctx.closePath()
          ctx.fill()
        } else if (p.kind === 'star') {
          ctx.rotate(p.rot)
          ctx.fillStyle = p.color
          ctx.globalAlpha = p.alpha * 0.26
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 1.35, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = p.alpha
          drawFourPointStar(ctx, p.size)
        } else {
          ctx.fillStyle = p.color
          ctx.globalAlpha = p.alpha * 0.26
          ctx.beginPath()
          ctx.arc(0, 0, p.size * 1.85, 0, Math.PI * 2)
          ctx.fill()
          ctx.globalAlpha = p.alpha
          ctx.beginPath()
          ctx.arc(0, 0, p.size, 0, Math.PI * 2)
          ctx.fill()
        }

        ctx.restore()
      }

      if (
        particlesRef.current.length > 0 ||
        ripplesRef.current.length > 0 ||
        enableAmbientRef.current
      ) {
        rafRef.current = requestAnimationFrame(tick)
      } else {
        rafRef.current = null
      }
    }

    const wakeLoop = () => {
      if (
        !document.hidden &&
        rafRef.current === null &&
        (particlesRef.current.length > 0 || ripplesRef.current.length > 0 || enableAmbientRef.current)
      ) {
        lastTime = performance.now()
        rafRef.current = requestAnimationFrame(tick)
      }
    }
    wakeLoopRef.current = wakeLoop

    const onVisibility = () => {
      if (!document.hidden) wakeLoop()
    }
    document.addEventListener('visibilitychange', onVisibility)

    wakeLoop()

    return () => {
      wakeLoopRef.current = null
      document.removeEventListener('visibilitychange', onVisibility)
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      window.removeEventListener('resize', resize)
      particlesRef.current = []
      ripplesRef.current = []
    }
  }, [active])

  if (!active) return null

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-20"
    />
  )
}

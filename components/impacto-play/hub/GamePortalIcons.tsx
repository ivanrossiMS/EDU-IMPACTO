'use client'

import React, { useEffect, useId, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import { cn } from '@/lib/utils'

interface GamePortalIconProps {
  size?: 'md' | 'lg'
  className?: string
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean
  const n = parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function lerpHex(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a)
  const [r2, g2, b2] = hexToRgb(b)
  const r = Math.round(r1 + (r2 - r1) * t)
  const g = Math.round(g1 + (g2 - g1) * t)
  const bl = Math.round(b1 + (b2 - b1) * t)
  return `rgb(${r}, ${g}, ${bl})`
}

/**
 * Ícone animado ao vivo do IMPACTO - Snake:
 * Renderiza em Canvas a mesma estética 3D esculpida do jogo (esferas com gradiente radial,
 * brilho especular, espinha neon, cauda afilada, olhos rastreadores que piscam e orbes de energia)
 * deslizando em loop contínuo dentro da arena.
 */
export const SnakeGameIcon: React.FC<GamePortalIconProps> = ({ size = 'lg', className }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const reducedMotion = useReducedMotion()
  const sizeClass = size === 'md' ? 'w-14 h-14' : 'w-16 h-16'

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const LOGICAL = 64
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(LOGICAL * dpr)
    canvas.height = Math.round(LOGICAL * dpr)

    const pellets = [
      { u: 0.72, color: '#facc15', glow: 'rgba(250, 204, 21, 0.55)', r: 2.3 },
      { u: 2.85, color: '#f472b6', glow: 'rgba(244, 114, 182, 0.55)', r: 2.1 },
      { u: 4.95, color: '#22d3ee', glow: 'rgba(34, 211, 238, 0.55)', r: 2.2 },
    ]

    const getPoint = (u: number) => ({
      x: 32 + 16.5 * Math.sin(u),
      y: 32 + 12.2 * Math.sin(2 * u),
    })

    // Pre-render static backdrop + cyber grid once into offscreen canvas
    const bgCanvas = document.createElement('canvas')
    bgCanvas.width = canvas.width
    bgCanvas.height = canvas.height
    const bgCtx = bgCanvas.getContext('2d')
    if (bgCtx) {
      bgCtx.scale(dpr, dpr)
      const bg = bgCtx.createRadialGradient(32, 32, 4, 32, 32, 44)
      bg.addColorStop(0, '#0d2247')
      bg.addColorStop(0.65, '#071128')
      bg.addColorStop(1, '#030714')
      bgCtx.fillStyle = bg
      bgCtx.fillRect(0, 0, LOGICAL, LOGICAL)

      bgCtx.strokeStyle = 'rgba(34, 211, 238, 0.08)'
      bgCtx.lineWidth = 0.75
      for (let p = 12; p < LOGICAL; p += 12) {
        bgCtx.beginPath()
        bgCtx.moveTo(p, 0)
        bgCtx.lineTo(p, LOGICAL)
        bgCtx.stroke()
        bgCtx.beginPath()
        bgCtx.moveTo(0, p)
        bgCtx.lineTo(LOGICAL, p)
        bgCtx.stroke()
      }
    }

    // Pre-render quantized 3D sphere stamps so we never call createRadialGradient 15x per frame
    const STAMP_STEPS = 12
    const STAMP_R = 14
    const STAMP_SIZE = STAMP_R * 2 + 4
    const segmentStamps: HTMLCanvasElement[] = []
    for (let k = 0; k < STAMP_STEPS; k++) {
      const waveT = k / (STAMP_STEPS - 1)
      const bodyTone = lerpHex('#34d399', '#06b6d4', waveT)
      const sc = document.createElement('canvas')
      sc.width = STAMP_SIZE
      sc.height = STAMP_SIZE
      const sctx = sc.getContext('2d')
      if (sctx) {
        const cx = STAMP_SIZE / 2
        const cy = STAMP_SIZE / 2
        const grad = sctx.createRadialGradient(
          cx - STAMP_R * 0.32,
          cy - STAMP_R * 0.34,
          STAMP_R * 0.08,
          cx,
          cy,
          STAMP_R
        )
        grad.addColorStop(0, '#ecfeff')
        grad.addColorStop(0.32, bodyTone)
        grad.addColorStop(1, '#064e3b')
        sctx.beginPath()
        sctx.arc(cx, cy, STAMP_R, 0, Math.PI * 2)
        sctx.fillStyle = grad
        sctx.fill()
      }
      segmentStamps.push(sc)
    }

    const drawScene = (elapsedSec: number) => {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bgCanvas, 0, 0)
      ctx.scale(dpr, dpr)

      const phase = 1.05 + elapsedSec * 1.45

      // 2. Energy food orbs (pulse & respawn smoothly when eaten)
      pellets.forEach((pellet, idx) => {
        const pt = getPoint(pellet.u)
        const distDiff = Math.abs(Math.sin((phase - pellet.u) * 0.5))
        const pulse = 0.85 + 0.25 * Math.sin(elapsedSec * 3.6 + idx * 1.9)
        const visibility = distDiff < 0.14 ? Math.max(0.15, distDiff / 0.14) : 1
        const pr = pellet.r * pulse * visibility

        ctx.save()
        ctx.globalAlpha = 0.9 * visibility
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, pr * 2.1, 0, Math.PI * 2)
        ctx.fillStyle = pellet.glow
        ctx.fill()

        ctx.beginPath()
        ctx.arc(pt.x, pt.y, pr, 0, Math.PI * 2)
        ctx.fillStyle = pellet.color
        ctx.fill()

        ctx.beginPath()
        ctx.arc(pt.x - pr * 0.3, pt.y - pr * 0.3, pr * 0.35, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.restore()
      })

      // 3. Build snake segments along figure-8 orbit
      const segCount = 15
      const stepU = 0.145
      const segs: { x: number; y: number }[] = []
      for (let i = 0; i < segCount; i++) {
        segs.push(getPoint(phase - i * stepU))
      }

      const head = segs[0]
      const neck = segs[1]
      const angle = Math.atan2(head.y - neck.y, head.x - neck.x)
      const baseR = 4.65

      // 4. Soft neon underglow spine
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(segs[0].x, segs[0].y)
      for (let i = 1; i < segs.length; i++) {
        ctx.lineTo(segs[i].x, segs[i].y)
      }
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = baseR * 2.6
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.28)'
      ctx.stroke()
      ctx.restore()

      // 5. Sculpted overlapping 3D spheres + tapered tail
      for (let i = segs.length - 1; i >= 0; i--) {
        const s = segs[i]
        const prog = i / (segs.length - 1)
        const taper = prog > 0.65 ? 1 - ((prog - 0.65) / 0.35) * 0.56 : 1
        const sr = i === 0 ? baseR * 1.14 : baseR * taper

        // Drop shadow
        ctx.beginPath()
        ctx.arc(s.x + sr * 0.18, s.y + sr * 0.26, sr * 1.02, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(2, 6, 23, 0.44)'
        ctx.fill()

        const waveT = 0.5 + 0.5 * Math.sin(i * 0.42 - elapsedSec * 4.5)
        const stampIdx = Math.min(STAMP_STEPS - 1, Math.max(0, Math.round(waveT * (STAMP_STEPS - 1))))
        const stamp = segmentStamps[stampIdx]
        if (stamp) {
          const drawScale = sr / STAMP_R
          const drawSize = STAMP_SIZE * drawScale
          ctx.drawImage(stamp, s.x - drawSize / 2, s.y - drawSize / 2, drawSize, drawSize)
        }

        // Dorsal neon accent dots
        if (i > 1 && i < segs.length - 2 && i % 3 === 0) {
          ctx.beginPath()
          ctx.arc(s.x, s.y, sr * 0.36, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(253, 224, 71, 0.8)'
          ctx.fill()
        }
      }

      // 6. Expressive character head (cheeks + blinking tracking eyes)
      const hr = baseR * 1.14
      const blinkCycle = elapsedSec % 3.4
      const blinkClosed = !reducedMotion && blinkCycle > 3.26

      ctx.save()
      ctx.translate(head.x, head.y)

      // Rosy cheeks
      ;[-1, 1].forEach(side => {
        const cx = Math.cos(angle + side * 1.25) * hr * 0.62
        const cy = Math.sin(angle + side * 1.25) * hr * 0.62
        ctx.beginPath()
        ctx.arc(cx, cy, hr * 0.2, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(244, 114, 182, 0.42)'
        ctx.fill()
      })

      const eyeDist = hr * 0.46
      const eyeR = hr * 0.36
      const pupilR = eyeR * 0.56
      const lookDx = Math.cos(angle) * (eyeR * 0.3)
      const lookDy = Math.sin(angle) * (eyeR * 0.3)

      ;[-0.62, 0.62].forEach(off => {
        const ex = Math.cos(angle + off) * eyeDist
        const ey = Math.sin(angle + off) * eyeDist

        if (blinkClosed) {
          ctx.beginPath()
          ctx.arc(ex, ey, eyeR * 0.72, 0, Math.PI)
          ctx.strokeStyle = '#0f172a'
          ctx.lineWidth = 1.2
          ctx.stroke()
        } else {
          ctx.beginPath()
          ctx.arc(ex, ey, eyeR, 0, Math.PI * 2)
          ctx.fillStyle = '#ffffff'
          ctx.fill()

          ctx.beginPath()
          ctx.arc(ex + lookDx, ey + lookDy, pupilR, 0, Math.PI * 2)
          ctx.fillStyle = '#0f172a'
          ctx.fill()

          ctx.beginPath()
          ctx.arc(
            ex + lookDx - pupilR * 0.34,
            ey + lookDy - pupilR * 0.34,
            pupilR * 0.34,
            0,
            Math.PI * 2
          )
          ctx.fillStyle = '#ffffff'
          ctx.fill()
        }
      })

      ctx.restore()
      ctx.restore()
    }

    drawScene(0)
    if (reducedMotion) return

    let rafId = 0
    let inView = true
    const start = performance.now()
    const tick = (now: number) => {
      if (!inView || document.hidden) {
        rafId = 0
        return
      }
      drawScene((now - start) / 1000)
      rafId = requestAnimationFrame(tick)
    }

    const startIfVisible = () => {
      if (inView && !document.hidden && !rafId) {
        rafId = requestAnimationFrame(tick)
      }
    }

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            entries => {
              inView = entries.some(e => e.isIntersecting)
              if (inView) {
                startIfVisible()
              } else if (rafId) {
                cancelAnimationFrame(rafId)
                rafId = 0
              }
            },
            { rootMargin: '80px' }
          )
        : null
    io?.observe(canvas)

    const onVisibility = () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      } else if (!document.hidden) {
        startIfVisible()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    startIfVisible()

    return () => {
      io?.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      if (rafId) cancelAnimationFrame(rafId)
    }
  }, [reducedMotion])

  return (
    <div
      aria-hidden="true"
      className={cn(
        'play-game-icon-frame relative rounded-2xl overflow-hidden shrink-0 border border-emerald-400/50 bg-[#050b1c] shadow-[0_10px_28px_-6px_rgba(16,185,129,0.55)] group-hover:scale-105 transition-transform duration-300',
        sizeClass,
        className
      )}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/20" />
      <div className="play-icon-sheen pointer-events-none absolute inset-0" />
    </div>
  )
}

/**
 * Ícone animado ultra moderno do Impacto - Quiz:
 * Combina o núcleo energético do raio 3D neon, anel orbital tático rotativo e os 4 nodos
 * geométricos clássicos da Arena Kahoot/Quiz em movimento suave na GPU.
 */
export const QuizGameIcon: React.FC<GamePortalIconProps> = ({ size = 'lg', className }) => {
  const uid = useId().replace(/:/g, '')
  const boltGradId = `quiz-bolt-${uid}`
  const ringGradId = `quiz-ring-${uid}`
  const sizeClass = size === 'md' ? 'w-14 h-14' : 'w-16 h-16'

  return (
    <div
      aria-hidden="true"
      className={cn(
        'play-game-icon-frame relative rounded-2xl overflow-hidden shrink-0 border border-violet-400/55 bg-gradient-to-br from-[#160b38] via-[#221156] to-[#0a0f29] flex items-center justify-center shadow-[0_10px_28px_-6px_rgba(139,92,246,0.62)] group-hover:scale-105 transition-transform duration-300',
        sizeClass,
        className
      )}
    >
      {/* Micro grid de arena */}
      <div
        className="pointer-events-none absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(196, 181, 253, 0.25) 1px, transparent 0)',
          backgroundSize: '10px 10px',
        }}
      />

      {/* Aura central pulsante */}
      <div className="play-quiz-aura pointer-events-none absolute w-10 h-10 rounded-full bg-gradient-to-tr from-violet-500/45 via-fuchsia-500/35 to-cyan-400/45 blur-md" />

      {/* 4 nodos geométricos da Arena Quiz (▲ ◆ ● ■) */}
      <span className="play-quiz-node play-quiz-node-1 absolute top-1.5 left-1.5 w-2.5 h-2.5 rounded-[3px] bg-rose-400/90 shadow-[0_0_8px_rgba(251,113,133,0.8)] rotate-12" />
      <span className="play-quiz-node play-quiz-node-2 absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-cyan-300/90 shadow-[0_0_8px_rgba(103,232,249,0.8)]" />
      <span className="play-quiz-node play-quiz-node-3 absolute bottom-1.5 left-1.5 w-2.5 h-2.5 rounded-full bg-emerald-400/90 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
      <span className="play-quiz-node play-quiz-node-4 absolute bottom-1.5 right-1.5 w-2.5 h-2.5 rounded-[3px] bg-amber-300/90 shadow-[0_0_8px_rgba(252,211,77,0.8)] -rotate-12" />

      {/* Anel orbital holográfico + Raio central 3D */}
      <svg
        viewBox="0 0 64 64"
        className="relative z-10 w-full h-full"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id={boltGradId} x1="20" y1="11" x2="44" y2="53" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="45%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f97316" />
          </linearGradient>
          <linearGradient id={ringGradId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#c084fc" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#f472b6" stopOpacity="0.95" />
          </linearGradient>
        </defs>

        {/* Anel orbital giratório */}
        <g className="play-quiz-orbit" style={{ transformOrigin: '32px 32px' }}>
          <circle
            cx="32"
            cy="32"
            r="22"
            stroke={`url(#${ringGradId})`}
            strokeWidth="1.75"
            strokeDasharray="18 8 6 8"
            strokeLinecap="round"
          />
          <circle cx="32" cy="10" r="2.1" fill="#67e8f9" />
          <circle cx="32" cy="54" r="1.8" fill="#f472b6" />
        </g>

        {/* Raio energético 3D flutuante */}
        <g className="play-quiz-bolt" style={{ transformOrigin: '32px 32px' }}>
          {/* Contorno luminoso externo */}
          <path
            d="M35.5 13L19.5 34.2H30.6L27.8 51L44.5 29.4H33.2L35.5 13Z"
            fill="rgba(251, 191, 36, 0.28)"
            stroke="rgba(254, 240, 138, 0.55)"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {/* Núcleo principal */}
          <path
            d="M35.5 13L19.5 34.2H30.6L27.8 51L44.5 29.4H33.2L35.5 13Z"
            fill={`url(#${boltGradId})`}
            stroke="#fffbeb"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          {/* Brilho especular interno */}
          <path
            d="M34.2 16.5L23.2 31.8H30.8L34.2 16.5Z"
            fill="rgba(255, 255, 255, 0.55)"
          />
        </g>
      </svg>

      <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/20" />
      <div className="play-icon-sheen pointer-events-none absolute inset-0" />
    </div>
  )
}

/**
 * Ícone animado ultra moderno do Impacto GeoGuess:
 * Globo orbital holográfico com meridianos girando, continentes luminosos e pin de localização pulsante.
 */
export const GeoGuessGameIcon: React.FC<GamePortalIconProps> = ({ size = 'lg', className }) => {
  const uid = useId().replace(/:/g, '')
  const globeGradId = `geo-globe-${uid}`
  const ringGradId = `geo-ring-${uid}`
  const sizeClass = size === 'md' ? 'w-14 h-14' : 'w-16 h-16'

  return (
    <div
      aria-hidden="true"
      className={cn(
        'play-game-icon-frame relative rounded-2xl overflow-hidden shrink-0 border border-cyan-400/55 bg-gradient-to-br from-[#06213d] via-[#073b4c] to-[#081529] flex items-center justify-center shadow-[0_10px_28px_-6px_rgba(6,182,212,0.58)] group-hover:scale-105 transition-transform duration-300',
        sizeClass,
        className
      )}
    >
      <div className="play-quiz-aura pointer-events-none absolute w-11 h-11 rounded-full bg-gradient-to-tr from-cyan-400/45 via-emerald-400/35 to-sky-500/40 blur-md" />
      <svg viewBox="0 0 64 64" className="relative z-10 w-full h-full" fill="none">
        <defs>
          <radialGradient id={globeGradId} cx="35%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="55%" stopColor="#0284c7" />
            <stop offset="100%" stopColor="#082f49" />
          </radialGradient>
          <linearGradient id={ringGradId} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#67e8f9" />
            <stop offset="50%" stopColor="#34d399" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#fbbf24" />
          </linearGradient>
        </defs>
        <g className="play-quiz-orbit" style={{ transformOrigin: '32px 32px' }}>
          <circle cx="32" cy="32" r="24" stroke={`url(#${ringGradId})`} strokeWidth="1.6" strokeDasharray="16 8 6 8" strokeLinecap="round" />
          <circle cx="32" cy="8" r="2.1" fill="#fde047" />
        </g>
        <circle cx="32" cy="32" r="17" fill={`url(#${globeGradId})`} stroke="rgba(186,230,253,0.75)" strokeWidth="1.2" />
        {/* Stylized continents */}
        <path d="M23 26c2.5-3 6.5-4.5 9-2.5 1.8 1.5.8 4.2-1 6-1.5 1.5-.8 3.5-2.5 5-2 1.8-5.5 0-6-3-.4-2 .1-4.1.5-5.5Z" fill="#34d399" opacity="0.92" />
        <path d="M35 22c3-.8 6.8 1 7.8 4 .8 2.5-.8 5.2-3 6.4-1.6.9-3.6-.3-4.3-2-.7-1.7.2-3.5-.8-5.2-.5-.9-.6-2.8.3-3.2Z" fill="#10b981" opacity="0.88" />
        <path d="M36 36c2-.4 4.5.8 4.8 2.8.3 2-1.8 3.8-3.8 3.2-1.6-.5-2.6-2.3-2.2-4 .2-.9.6-1.8 1.2-2Z" fill="#6ee7b7" opacity="0.88" />
        {/* Latitude/longitude arcs */}
        <ellipse cx="32" cy="32" rx="8.5" ry="17" stroke="rgba(224,242,254,0.35)" strokeWidth="0.9" />
        <line x1="15" y1="32" x2="49" y2="32" stroke="rgba(224,242,254,0.32)" strokeWidth="0.9" />
        {/* Location Pin */}
        <g className="play-quiz-bolt" style={{ transformOrigin: '41px 21px' }}>
          <path d="M41 13c-3.1 0-5.5 2.4-5.5 5.4 0 3.7 5.5 9.1 5.5 9.1s5.5-5.4 5.5-9.1C46.5 15.4 44.1 13 41 13Z" fill="#facc15" stroke="#fffbeb" strokeWidth="1" />
          <circle cx="41" cy="18.2" r="2" fill="#0f172a" />
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/20" />
      <div className="play-icon-sheen pointer-events-none absolute inset-0" />
    </div>
  )
}

'use client'

import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  Crown,
  Maximize2,
  Minimize2,
  Radio,
  Satellite,
  Sparkles,
  X,
  Zap,
} from 'lucide-react'
import {
  GEOGUESS_EVENTS,
  GEOGUESS_POWERS,
  type GeoContinent,
  type GeoEventId,
  type GeoPowerId,
  type GeoPowerResultPayload,
} from '@/lib/impacto-play/geoguess/types'

export interface GeoPowerActivationFXState {
  id: string
  powerId: GeoPowerId
  result?: GeoPowerResultPayload | null
  isPreview?: boolean
}

const POWER_SUBTITLES: Record<GeoPowerId, string> = {
  radar_continental: 'Sinal continental travado!',
  bussola_magica: 'Vetor direcional calibrado!',
  raio_geografico: 'Perímetro de 1.200 km demarcado!',
  tempo_extra: 'Fluxo de tempo expandido!',
  detector_clima: 'Análise atmosférica concluída!',
  passaporte_secreto: 'Arquivo cultural acessado!',
  visao_historica: 'Memória histórica desbloqueada!',
  palpite_duplo: 'Dois marcadores simultâneos!',
  dna_geografico: 'Sequência geográfica decodificada!',
  distancia_fantasma: 'Eco espectral de distância detectado!',
  detetive_transito: 'Padrão viário e placas analisados!',
  rastreador_solar: 'Posição solar no céu calculada!',
}

/**
 * Draws a sculpted, S-curved translucent flame tongue pointing upward.
 */
function drawFlameTongue(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseY: number,
  tongueW: number,
  tongueH: number,
  swayX: number,
  curlX: number,
  fillStyle: CanvasGradient | string
) {
  const halfW = tongueW * 0.5
  const tipX = baseX + swayX
  const tipY = baseY - tongueH

  ctx.fillStyle = fillStyle
  ctx.beginPath()
  ctx.moveTo(baseX - halfW, baseY)
  ctx.bezierCurveTo(
    baseX - halfW * 1.18 + curlX * 0.25,
    baseY - tongueH * 0.34,
    baseX - halfW * 0.42 + swayX * 0.55 - curlX * 0.35,
    baseY - tongueH * 0.72,
    tipX,
    tipY
  )
  ctx.bezierCurveTo(
    baseX + halfW * 0.42 + swayX * 0.55 + curlX * 0.35,
    baseY - tongueH * 0.72,
    baseX + halfW * 1.18 - curlX * 0.25,
    baseY - tongueH * 0.34,
    baseX + halfW,
    baseY
  )
  ctx.closePath()
  ctx.fill()
}

/**
 * Full-screen semi-transparent volumetric fire canvas (60fps, DPR capped at 1, SSR-safe, reduced-motion fallback).
 * Uses `source-over` compositing for flame bodies with bounded alphas so the destination scenery
 * always stays clearly readable — never blowing out to solid white.
 */
export const GeoFireOverlayCanvas: React.FC<{
  intensity: number
  className?: string
}> = ({ intensity, className = '' }) => {
  const reduceMotion = useReducedMotion()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const intensityRef = useRef(Math.max(0, Math.min(1, intensity)))
  intensityRef.current = Math.max(0, Math.min(1, intensity))

  useEffect(() => {
    if (reduceMotion) return
    if (typeof window === 'undefined') return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = 0
    let height = 0
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      width = Math.max(1, Math.floor(rect.width))
      height = Math.max(1, Math.floor(rect.height))
      // Cap DPR at 1 for smooth 60fps across all laptops & tablets
      canvas.width = width
      canvas.height = height
    }
    resize()

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(resize)
      ro.observe(canvas)
    } else {
      window.addEventListener('resize', resize)
    }

    // Background veil tongues — tall, soft, sweeping semi-transparent flames covering full viewport
    const BG_COUNT = 10
    const bgTongues = Array.from({ length: BG_COUNT }, (_, i) => ({
      xFrac: (i + 0.5) / BG_COUNT + Math.sin(i * 7.31) * 0.035,
      widthMult: 1.5 + (i % 3) * 0.25,
      heightBias: 0.78 + ((i * 5) % 9) * 0.032,
      speed: 1.05 + (i % 4) * 0.22,
      phase: i * 1.13,
    }))

    // Sculpted foreground flame tongues — livelier silhouette receding cleanly to bottom
    const FG_COUNT = 13
    const fgTongues = Array.from({ length: FG_COUNT }, (_, i) => ({
      xFrac: (i + 0.5) / FG_COUNT + Math.cos(i * 11.73) * 0.028,
      widthMult: 1.35 + (i % 4) * 0.2,
      heightBias: 0.7 + ((i * 7) % 10) * 0.048,
      speed: 1.65 + (i % 5) * 0.34,
      phase: i * 0.89 + 0.5,
    }))

    // Side perimeter licking tongues (left/right edges) when intensity > 0.35
    const SIDE_TONGUES = [
      { side: -1 as const, yFrac: 0.34, speed: 1.35, phase: 0.4, hMult: 0.42 },
      { side: -1 as const, yFrac: 0.68, speed: 1.6, phase: 2.1, hMult: 0.5 },
      { side: 1 as const, yFrac: 0.38, speed: 1.45, phase: 1.5, hMult: 0.44 },
      { side: 1 as const, yFrac: 0.72, speed: 1.55, phase: 3.3, hMult: 0.48 },
    ]

    // Delicate glowing embers/sparks
    const EMBER_COUNT = 56
    const embers = Array.from({ length: EMBER_COUNT }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vy: 0.1 + Math.random() * 0.22,
      vx: (Math.random() - 0.5) * 0.045,
      r: 1.1 + Math.random() * 1.7,
      alpha: 0.32 + Math.random() * 0.23,
      phase: i * 0.61,
    }))

    let rafId = 0
    let lastTs = performance.now()
    let elapsed = 0
    let smoothPower = intensityRef.current

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000))
      lastTs = now
      elapsed += dt

      // Smooth 60fps intensity easing
      smoothPower += (intensityRef.current - smoothPower) * Math.min(1, dt * 4.2)
      const power = smoothPower

      ctx.clearRect(0, 0, width, height)

      if (power > 0.01) {
        // ── LAYER 1: Perimeter Heat Vignette (source-over, clear center) ──
        const vignetteR = Math.max(width, height) * 0.78
        const vig = ctx.createRadialGradient(
          width * 0.5,
          height * 0.44,
          Math.min(width, height) * 0.1,
          width * 0.5,
          height * 0.44,
          vignetteR
        )
        vig.addColorStop(0, `rgba(234, 88, 12, ${0.04 * power})`)
        vig.addColorStop(0.42, `rgba(234, 88, 12, ${0.04 * power})`)
        vig.addColorStop(0.75, `rgba(194, 65, 12, ${0.15 * power})`)
        vig.addColorStop(1, `rgba(154, 52, 18, ${0.28 * power})`)
        ctx.fillStyle = vig
        ctx.fillRect(0, 0, width, height)

        // ── LAYER 2: Full-Viewport Translucent Background Flame Veil (source-over) ──
        for (const p of bgTongues) {
          const wave = Math.sin(elapsed * p.speed + p.phase)
          const subWave = Math.sin(elapsed * p.speed * 1.7 + p.phase * 1.4)
          const flicker = 0.88 + 0.12 * (wave * 0.6 + subWave * 0.4)
          const baseX = p.xFrac * width
          const baseY = height + 10
          const tongueW = Math.max(70, (width / BG_COUNT) * 1.65)
          const tongueH = height * (0.28 + power * 0.72) * p.heightBias * flicker
          const swayX = wave * Math.min(34, width * 0.065)
          const curlX = subWave * Math.min(28, width * 0.05)

          const grad = ctx.createLinearGradient(baseX, baseY, baseX + swayX * 0.5, baseY - tongueH)
          grad.addColorStop(0, `rgba(234, 88, 12, ${0.26 * power})`)
          grad.addColorStop(0.45, `rgba(220, 38, 38, ${0.19 * power})`)
          grad.addColorStop(0.8, `rgba(180, 42, 16, ${0.09 * power})`)
          grad.addColorStop(1, 'rgba(124, 45, 18, 0)')

          drawFlameTongue(ctx, baseX, baseY, tongueW * (p.widthMult / 1.65), tongueH, swayX, curlX, grad)
        }

        // ── LAYER 3: Sculpted Foreground & Perimeter Flame Tongues (source-over) ──
        for (const p of fgTongues) {
          const harm =
            Math.sin(elapsed * p.speed + p.phase) +
            0.45 * Math.sin(elapsed * p.speed * 1.85 + p.phase * 1.7)
          const flicker = 0.86 + 0.14 * (harm / 1.45)
          const baseX = p.xFrac * width
          const baseY = height + 8
          const tongueW = Math.max(46, Math.min(125, (width / FG_COUNT) * 1.55)) * (0.85 + (p.widthMult - 1.35) * 0.35)
          const tongueH = height * (0.14 + power * 0.48) * p.heightBias * flicker
          const swayX = harm * Math.min(26, width * 0.052)
          const curlX = Math.cos(elapsed * p.speed * 1.35 + p.phase) * Math.min(24, width * 0.048)

          const grad = ctx.createLinearGradient(baseX, baseY, baseX + swayX * 0.4, baseY - tongueH)
          grad.addColorStop(0, `rgba(253, 224, 71, ${0.34 * power})`)
          grad.addColorStop(0.24, `rgba(251, 146, 60, ${0.32 * power})`)
          grad.addColorStop(0.6, `rgba(220, 38, 38, ${0.22 * power})`)
          grad.addColorStop(1, 'rgba(153, 27, 27, 0)')

          drawFlameTongue(ctx, baseX, baseY, tongueW, tongueH, swayX, curlX, grad)
        }

        // Subtle side perimeter tongues curving inward at high intensity
        if (power > 0.35) {
          const edgePower = (power - 0.35) / 0.65
          const edgeAlpha = Math.min(0.22, edgePower * 0.22)
          for (const st of SIDE_TONGUES) {
            const wave = Math.sin(elapsed * st.speed + st.phase)
            const reach = Math.min(width * 0.28, 165) * (0.55 + edgePower * 0.55) * (0.9 + 0.1 * wave)
            const span = height * st.hMult
            const edgeX = st.side === -1 ? -8 : width + 8
            const centerY = height * st.yFrac

            ctx.save()
            ctx.translate(edgeX, centerY)
            ctx.rotate(st.side === -1 ? Math.PI / 2 : -Math.PI / 2)
            const sGrad = ctx.createLinearGradient(0, 0, 0, -reach)
            sGrad.addColorStop(0, `rgba(234, 88, 12, ${edgeAlpha})`)
            sGrad.addColorStop(0.5, `rgba(251, 146, 60, ${edgeAlpha * 0.72})`)
            sGrad.addColorStop(1, 'rgba(153, 27, 27, 0)')
            drawFlameTongue(
              ctx,
              0,
              0,
              span * 0.72,
              reach,
              wave * 24,
              Math.cos(elapsed * st.speed * 1.3 + st.phase) * 20,
              sGrad
            )
            ctx.restore()
          }
        }

        // ── LAYER 4: Delicate Hot Spark Embers & Wisps (lighter at tiny controlled alpha) ──
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        const activeEmbers = Math.max(8, Math.floor(EMBER_COUNT * (0.25 + power * 0.75)))
        for (let i = 0; i < activeEmbers; i++) {
          const e = embers[i]
          e.y -= e.vy * dt * (0.55 + power * 0.75)
          e.x += (e.vx + Math.sin(elapsed * 2.0 + e.phase) * 0.022) * dt
          if (e.y < -0.04) {
            e.y = 1.03
            e.x = Math.random()
          }
          if (e.x < -0.04) e.x = 1.04
          if (e.x > 1.04) e.x = -0.04

          const ex = e.x * width
          const ey = e.y * height
          const heightFade = Math.max(0, Math.min(1, e.y * 1.45))
          const ea = Math.min(0.55, e.alpha * (0.35 + power * 0.65) * heightFade)
          const haloR = e.r * 2.8

          const eg = ctx.createRadialGradient(ex, ey, 0, ex, ey, haloR)
          if (i % 3 === 0) {
            eg.addColorStop(0, `rgba(254, 240, 138, ${ea})`)
            eg.addColorStop(0.45, `rgba(251, 146, 60, ${ea * 0.45})`)
            eg.addColorStop(1, 'rgba(234, 88, 12, 0)')
          } else {
            eg.addColorStop(0, `rgba(251, 146, 60, ${ea})`)
            eg.addColorStop(0.5, `rgba(220, 38, 38, ${ea * 0.4})`)
            eg.addColorStop(1, 'rgba(153, 27, 27, 0)')
          }
          ctx.fillStyle = eg
          ctx.beginPath()
          ctx.arc(ex, ey, haloR, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      rafId = requestAnimationFrame(draw)
    }

    rafId = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(rafId)
      if (ro) ro.disconnect()
      else window.removeEventListener('resize', resize)
    }
  }, [reduceMotion])

  const clamped = Math.max(0, Math.min(1, intensity))
  if (clamped <= 0.01) return null

  if (reduceMotion) {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ${className}`}
        style={{
          opacity: clamped,
          background: `linear-gradient(to top, rgba(220,38,38,${0.3 * clamped}) 0%, rgba(249,115,22,${0.16 * clamped}) ${Math.round(35 + clamped * 45)}%, rgba(124,45,18,0) 100%)`,
          boxShadow: `inset 0 0 ${Math.round(52 * clamped)}px rgba(234,88,12,${0.26 * clamped})`,
        }}
      />
    )
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 w-full h-full ${className}`}
    />
  )
}

export const GeoPowerActivationCinematic: React.FC<{
  state: GeoPowerActivationFXState | null
  onDone: () => void
}> = ({ state, onDone }) => {
  const reduceMotion = useReducedMotion()
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  const stateId = state?.id ?? null
  const isPreview = Boolean(state?.isPreview)
  const durationMs = reduceMotion ? 900 : isPreview ? 1750 : 1400

  useEffect(() => {
    if (!stateId) return
    const timer = setTimeout(() => {
      onDoneRef.current()
    }, durationMs)
    return () => clearTimeout(timer)
  }, [stateId, isPreview, reduceMotion, durationMs])

  const power = state ? GEOGUESS_POWERS[state.powerId] : null
  const bearingDeg = state?.result?.compassBearingDeg ?? 42
  const ghostLabel = state?.result?.ghostDistance?.label || '150 km – 400 km'
  const trafficSide = state?.result?.trafficClue?.drivingSide || 'right'
  const solarClue = state?.result?.solarClue || null

  return (
    <AnimatePresence>
      {state && power && (
        <motion.div
          key={state.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.22 }}
          className={`fixed inset-0 z-[105] pointer-events-none flex justify-center overflow-hidden ${
            state.isPreview ? 'items-center' : 'items-start pt-20 sm:pt-24'
          }`}
          role="status"
          aria-live="polite"
        >
          {/* Ambient glow */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background: state.isPreview
                ? `radial-gradient(circle at 50% 50%, ${power.glow} 0%, rgba(2,6,23,0.34) 54%, rgba(2,6,23,0.58) 100%)`
                : `radial-gradient(circle at 50% 50%, transparent 40%, ${power.glow} 100%)`,
              opacity: state.isPreview ? 1 : 0.42,
            }}
          />

          {/* Centered FX archetypes layer */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
          >
            {/* RADAR CONTINENTAL */}
            {state.powerId === 'radar_continental' && !reduceMotion && (
              <div className="absolute flex items-center justify-center">
                <div className="geo-pulse-ring absolute w-72 h-72 rounded-full border-2 border-cyan-300/75" />
                <div
                  className="geo-pulse-ring absolute w-72 h-72 rounded-full border border-emerald-300/55"
                  style={{ animationDelay: '0.35s' }}
                />
                <div
                  className="geo-radar-sweep w-64 h-64 rounded-full border border-cyan-400/50"
                  style={{
                    background:
                      'conic-gradient(from 0deg, rgba(34,211,238,0.48) 0deg, rgba(34,211,238,0.08) 70deg, transparent 105deg)',
                  }}
                />
              </div>
            )}

            {/* BUSSOLA MAGICA */}
            {state.powerId === 'bussola_magica' && !reduceMotion && (
              <div className="absolute flex items-center justify-center">
                <div className="relative w-72 h-72 rounded-full border-2 border-sky-300/60 bg-slate-950/35 backdrop-blur-sm shadow-[0_0_60px_rgba(56,189,248,0.45)] flex items-center justify-center">
                  <span className="absolute top-3 text-xs font-black text-sky-200 tracking-widest">N</span>
                  <span className="absolute bottom-3 text-xs font-black text-slate-400 tracking-widest">S</span>
                  <span className="absolute left-3.5 text-xs font-black text-slate-400 tracking-widest">O</span>
                  <span className="absolute right-3.5 text-xs font-black text-slate-400 tracking-widest">L</span>
                  <div
                    className="geo-compass-needle w-3 h-40 relative flex flex-col items-center justify-start"
                    style={{ '--bearing-deg': `${bearingDeg}deg` } as React.CSSProperties}
                  >
                    <div className="w-0 h-0 border-l-[10px] border-r-[10px] border-b-[62px] border-l-transparent border-r-transparent border-b-sky-300 drop-shadow-[0_0_14px_rgba(56,189,248,0.95)]" />
                    <div className="w-0 h-0 border-l-[8px] border-r-[8px] border-t-[48px] border-l-transparent border-r-transparent border-t-slate-600/80" />
                  </div>
                </div>
              </div>
            )}

            {/* RAIO GEOGRAFICO */}
            {state.powerId === 'raio_geografico' && !reduceMotion && (
              <div className="absolute flex items-center justify-center">
                <div className="geo-pulse-ring absolute w-80 h-80 rounded-full border-2 border-amber-400" />
                <div className="geo-orbit-spin w-64 h-64 rounded-full border-2 border-dashed border-amber-300/75" />
                <div className="geo-orbit-spin-reverse absolute w-48 h-48 rounded-full border border-orange-300/70" />
              </div>
            )}

            {/* TEMPO EXTRA (+15s) */}
            {state.powerId === 'tempo_extra' && !reduceMotion && (
              <div className="absolute flex items-center justify-center">
                <div className="geo-time-ripple flex flex-col items-center">
                  <div className="text-6xl sm:text-7xl font-black play-display bg-gradient-to-b from-sky-200 via-cyan-300 to-blue-500 bg-clip-text text-transparent drop-shadow-[0_0_28px_rgba(96,165,250,0.9)]">
                    +15s
                  </div>
                </div>
                <div className="geo-pulse-ring absolute w-64 h-64 rounded-full border-2 border-sky-400/70" />
              </div>
            )}

            {/* PALPITE DUPLO */}
            {state.powerId === 'palpite_duplo' && !reduceMotion && (
              <div className="absolute flex items-center gap-16 sm:gap-28">
                <div className="geo-pulse-ring w-32 h-32 rounded-full border-4 border-cyan-300 shadow-[0_0_28px_rgba(34,211,238,0.85)]" />
                <div
                  className="geo-pulse-ring w-32 h-32 rounded-full border-4 border-fuchsia-300 shadow-[0_0_28px_rgba(232,121,249,0.85)]"
                  style={{ animationDelay: '0.18s' }}
                />
              </div>
            )}

            {/* DNA GEOGRAFICO — Glowing Animated Double Helix */}
            {state.powerId === 'dna_geografico' && !reduceMotion && (
              <div className="absolute flex items-center justify-center">
                <div className="geo-pulse-ring absolute w-80 h-80 rounded-full border-2 border-emerald-400/65" />
                <div className="geo-orbit-spin-reverse absolute w-96 h-96 rounded-full border border-dashed border-cyan-400/35" />
                <svg
                  width="210"
                  height="340"
                  viewBox="0 0 210 340"
                  className="geo-dna-helix-spin opacity-85 drop-shadow-[0_0_26px_rgba(16,185,129,0.8)]"
                >
                  {Array.from({ length: 10 }, (_, i) => {
                    const y = 26 + i * 32
                    const phase = i * 0.72
                    const x1 = 105 + Math.sin(phase) * 62
                    const x2 = 105 - Math.sin(phase) * 62
                    const colors = ['#10b981', '#22d3ee', '#a78bfa', '#34d399']
                    const c = colors[i % colors.length]
                    return (
                      <g key={i}>
                        <line x1={x1} y1={y} x2={x2} y2={y} stroke={c} strokeWidth="3.5" strokeOpacity="0.65" strokeLinecap="round" />
                        <circle
                          cx={x1}
                          cy={y}
                          r="7"
                          fill="#34d399"
                          className="geo-dna-node-pulse"
                          style={{ animationDelay: `${i * 0.1}s` }}
                        />
                        <circle
                          cx={x2}
                          cy={y}
                          r="7"
                          fill="#22d3ee"
                          className="geo-dna-node-pulse"
                          style={{ animationDelay: `${i * 0.1 + 0.35}s` }}
                        />
                      </g>
                    )
                  })}
                </svg>
              </div>
            )}

            {/* DISTANCIA FANTASMA — Spectral Sonar Shockwaves (Zero Direction!) */}
            {state.powerId === 'distancia_fantasma' && !reduceMotion && (
              <div className="absolute flex items-center justify-center">
                <div className="geo-ghost-wave absolute w-72 h-72 rounded-full border-2 border-violet-300/85 shadow-[0_0_40px_rgba(167,139,250,0.65)]" />
                <div
                  className="geo-ghost-wave absolute w-72 h-72 rounded-full border-2 border-indigo-300/65"
                  style={{ animationDelay: '0.45s' }}
                />
                <div
                  className="geo-ghost-wave absolute w-72 h-72 rounded-full border border-fuchsia-300/55"
                  style={{ animationDelay: '0.9s' }}
                />
                <div className="relative px-6 py-2.5 rounded-full bg-violet-950/75 border border-violet-300/65 backdrop-blur-md shadow-[0_0_48px_rgba(139,92,246,0.7)]">
                  <span className="text-2xl sm:text-3xl font-black play-display text-violet-100 tabular-nums tracking-tight">
                    {ghostLabel}
                  </span>
                </div>
              </div>
            )}

            {/* RASTREADOR SOLAR — Celestial Solar Astrolabe */}
            {state.powerId === 'rastreador_solar' && !reduceMotion && (
              <div className="absolute flex items-center justify-center">
                <div className="geo-pulse-ring absolute w-80 h-80 rounded-full border-2 border-amber-300/75" />
                <div className="geo-solar-rays absolute w-96 h-96 rounded-full border border-dashed border-yellow-300/45 flex items-center justify-center">
                  <div
                    className="w-80 h-80 rounded-full opacity-55"
                    style={{
                      background:
                        'repeating-conic-gradient(from 0deg, rgba(251,191,36,0.38) 0deg 8deg, transparent 8deg 30deg)',
                      maskImage: 'radial-gradient(circle, transparent 34%, black 42%, transparent 96%)',
                      WebkitMaskImage: 'radial-gradient(circle, transparent 34%, black 42%, transparent 96%)',
                    }}
                  />
                </div>
                <svg
                  width="260"
                  height="160"
                  viewBox="0 0 260 160"
                  className="relative drop-shadow-[0_0_24px_rgba(251,191,36,0.85)]"
                >
                  {/* Sky dome arc */}
                  <path
                    d="M 24 128 A 106 106 0 0 1 236 128"
                    fill="none"
                    stroke="rgba(253,224,71,0.55)"
                    strokeWidth="2.5"
                    strokeDasharray="6 5"
                  />
                  {/* Horizon baseline */}
                  <line x1="12" y1="128" x2="248" y2="128" stroke="rgba(255,255,255,0.5)" strokeWidth="2" />
                  <text x="20" y="146" fill="#e2e8f0" fontSize="11" fontWeight="900">
                    {solarClue?.skyArcMode === 'north' ? 'S' : solarClue?.skyArcMode === 'south' ? 'N' : 'L'}
                  </text>
                  <text x="232" y="146" fill="#fbbf24" fontSize="11" fontWeight="900">
                    {solarClue?.skyArcMode === 'north' ? 'N' : solarClue?.skyArcMode === 'south' ? 'S' : 'O'}
                  </text>
                  {/* Glowing Sun Orb along sky arc */}
                  {(() => {
                    const norm = solarClue?.elevationNorm ?? 0.65
                    const cx = solarClue?.skyArcMode === 'zenith' ? 130 : 130 + (1 - norm * 0.55) * 68
                    const cy = 128 - Math.max(28, norm * 102)
                    return (
                      <g className="geo-solar-orb">
                        <line x1={cx} y1={cy} x2="130" y2="128" stroke="rgba(251,191,36,0.5)" strokeWidth="2" strokeDasharray="3 3" />
                        <circle cx={cx} cy={cy} r="22" fill="rgba(251,191,36,0.28)" />
                        <circle cx={cx} cy={cy} r="13" fill="#fde047" />
                      </g>
                    )
                  })()}
                </svg>
              </div>
            )}

            {/* DETETIVE DE TRANSITO — Perspective Neon Highway Scanner */}
            {state.powerId === 'detetive_transito' && !reduceMotion && (
              <div className="absolute inset-x-0 bottom-0 flex justify-center items-end overflow-hidden h-[58vh] opacity-75">
                <div
                  className="relative w-[min(92vw,420px)] h-full"
                  style={{ perspective: '420px' }}
                >
                  <div
                    className="absolute inset-0 rounded-t-3xl border-x-4 border-yellow-300/65 bg-slate-950/60 overflow-hidden"
                    style={{ transform: 'rotateX(54deg)', transformOrigin: 'bottom center' }}
                  >
                    {/* Highlight active driving lane */}
                    <div
                      className={`absolute inset-y-0 w-1/2 ${
                        trafficSide === 'left'
                          ? 'left-0 bg-gradient-to-t from-amber-400/55 via-yellow-300/28 to-transparent'
                          : 'right-0 bg-gradient-to-t from-emerald-400/55 via-cyan-300/28 to-transparent'
                      }`}
                    />
                    {/* Animated dashed center divider */}
                    <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-2 flex flex-col justify-around items-center">
                      {Array.from({ length: 7 }, (_, i) => (
                        <span
                          key={i}
                          className="geo-road-dash w-2 h-10 rounded-full bg-yellow-300 shadow-[0_0_10px_rgba(250,204,21,0.9)]"
                          style={{ animationDelay: `${i * 0.08}s` }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Interactive Power Card */}
          <motion.div
            initial={
              reduceMotion
                ? { opacity: 1 }
                : state.isPreview
                  ? { scale: 0.72, y: 20, opacity: 0 }
                  : { scale: 0.88, y: -18, opacity: 0 }
            }
            animate={reduceMotion ? { opacity: 1 } : { scale: 1, y: 0, opacity: 1 }}
            exit={
              reduceMotion
                ? { opacity: 0 }
                : state.isPreview
                  ? { scale: 1.08, y: -10, opacity: 0 }
                  : { scale: 0.94, y: -14, opacity: 0 }
            }
            transition={
              reduceMotion
                ? { duration: 0.12 }
                : { type: 'spring', stiffness: 360, damping: 24 }
            }
            onClick={() => onDoneRef.current()}
            className={`pointer-events-auto cursor-pointer relative z-10 max-w-md mx-4 rounded-3xl bg-slate-950/92 border border-white/25 backdrop-blur-xl shadow-2xl overflow-hidden ${
              state.isPreview ? 'px-6 py-5 text-center' : 'px-5 py-3.5 pr-10 text-left'
            }`}
            style={{
              borderColor: `${power.color}88`,
              boxShadow: `0 0 42px ${power.glow}, 0 18px 40px rgba(0,0,0,0.55)`,
            }}
          >
            <button
              type="button"
              onClick={e => {
                e.stopPropagation()
                onDoneRef.current()
              }}
              aria-label="Fechar aviso do poder"
              className="absolute top-2.5 right-2.5 z-20 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center transition cursor-pointer"
            >
              <X size={12} />
            </button>

            {!reduceMotion && (
              <div
                aria-hidden="true"
                className="geo-hologram-foil absolute inset-0 opacity-25 pointer-events-none"
                style={{
                  backgroundImage: `linear-gradient(125deg, transparent 20%, ${power.color}66 50%, transparent 80%)`,
                }}
              />
            )}

            {state.isPreview ? (
              <div className="relative z-10 flex flex-col items-center gap-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase tracking-[0.22em] text-slate-200">
                  <Sparkles size={11} style={{ color: power.color }} />
                  Prévia do Poder
                </div>

                <div
                  className="w-16 h-16 rounded-2xl flex items-center justify-center text-4xl border border-white/25 shadow-xl"
                  style={{
                    background: `radial-gradient(circle at 35% 30%, ${power.color}55, rgba(15,23,42,0.9))`,
                    boxShadow: `0 0 32px ${power.glow}`,
                  }}
                >
                  {power.emoji}
                </div>

                <h3
                  className="text-2xl sm:text-3xl font-black play-display tracking-tight"
                  style={{ color: power.color }}
                >
                  {power.name}
                </h3>

                {state.result?.solarClue ? (
                  <div className="flex flex-wrap justify-center gap-1 pt-1">
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/45 text-[10px] font-bold text-amber-100">☀️ {state.result.solarClue.dominantDirection}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-slate-500/25 border border-slate-400/40 text-[10px] font-bold text-slate-100">🕶️ Sombra: {state.result.solarClue.shadowDirection}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-yellow-500/20 border border-yellow-300/45 text-[10px] font-bold text-yellow-100">📐 {state.result.solarClue.elevationBand}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-sky-500/20 border border-sky-400/40 text-[10px] font-bold text-sky-100">{state.result.solarClue.livePhaseEmoji} {state.result.solarClue.livePhaseLabel}</span>
                  </div>
                ) : state.result?.dnaClue ? (
                  <div className="flex flex-wrap justify-center gap-1 pt-1">
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-bold text-emerald-100">⛰️ {state.result.dnaClue.relief}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-bold text-cyan-100">👥 {state.result.dnaClue.populationDensity}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-teal-500/20 border border-teal-400/40 text-[10px] font-bold text-teal-100">🌿 {state.result.dnaClue.vegetation}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-violet-500/20 border border-violet-400/40 text-[10px] font-bold text-violet-100">🗣️ {state.result.dnaClue.language}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-[10px] font-bold text-amber-100">💰 {state.result.dnaClue.currency}</span>
                  </div>
                ) : (
                  <p className="text-xs sm:text-sm font-bold text-slate-100 leading-snug">
                    {state.result?.message || POWER_SUBTITLES[state.powerId]}
                  </p>
                )}
              </div>
            ) : (
              <div className="relative z-10 flex items-center gap-3.5">
                <div
                  className="w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center text-2xl border border-white/25 shadow-lg"
                  style={{
                    background: `radial-gradient(circle at 35% 30%, ${power.color}55, rgba(15,23,42,0.92))`,
                    boxShadow: `0 0 24px ${power.glow}`,
                  }}
                >
                  {power.emoji}
                </div>
                <div className="min-w-0">
                  <div className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-[0.2em] text-slate-300">
                    <Sparkles size={10} style={{ color: power.color }} />
                    Poder Ativado
                  </div>
                  <h3
                    className="text-lg sm:text-xl font-black play-display tracking-tight leading-tight"
                    style={{ color: power.color }}
                  >
                    {power.name}
                  </h3>
                  <p className="text-xs font-bold text-slate-100 leading-snug mt-0.5 line-clamp-2">
                    {state.result?.message || POWER_SUBTITLES[state.powerId]}
                  </p>
                </div>
              </div>
            )}

            <motion.div
              aria-hidden="true"
              key={`bar-${state.id}`}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: durationMs / 1000, ease: 'linear' }}
              className="absolute bottom-0 inset-x-0 h-1 origin-left"
              style={{ backgroundColor: power.color }}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const EVENT_THEME: Record<
  GeoEventId,
  { accent: string; glow: string; bg: string; tag: string; iconLabel: string }
> = {
  misterio_noturno: {
    accent: '#a5b4fc',
    glow: 'rgba(99,102,241,0.65)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(49,46,129,0.58), rgba(1,3,14,0.97) 72%)',
    tag: 'Escuridão Total',
    iconLabel: '🌙 Filtro Noturno Tela Toda',
  },
  sem_fronteiras: {
    accent: '#22d3ee',
    glow: 'rgba(34,211,238,0.52)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(8,145,178,0.45), rgba(2,6,23,0.92) 72%)',
    tag: 'Mapa Sem Fronteiras',
    iconLabel: '🗺️ Divisas Ocultas',
  },
  mapa_silencioso: {
    accent: '#cbd5e1',
    glow: 'rgba(148,163,184,0.48)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(71,85,105,0.5), rgba(2,6,23,0.94) 72%)',
    tag: 'Modo Furtivo',
    iconLabel: '🤫 Sem Rótulos',
  },
  destino_relampago: {
    accent: '#fde047',
    glow: 'rgba(250,204,21,0.65)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(202,138,4,0.52), rgba(2,6,23,0.92) 72%)',
    tag: '20 Segundos Turbo',
    iconLabel: '⚡ Ritmo Relâmpago',
  },
  pontos_dobrados: {
    accent: '#facc15',
    glow: 'rgba(245,158,11,0.7)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(217,119,6,0.58), rgba(88,28,135,0.38) 52%, rgba(2,6,23,0.94) 80%)',
    tag: 'MULTIPLICADOR 2×',
    iconLabel: '✨ Até 10.000 pts!',
  },
  imagem_fragmentada: {
    accent: '#fdba74',
    glow: 'rgba(251,146,60,0.56)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(234,88,12,0.48), rgba(2,6,23,0.92) 72%)',
    tag: 'Revelação Progressiva',
    iconLabel: '🧩 Mosaico 4×3',
  },
  nevoa_misteriosa: {
    accent: '#e2e8f0',
    glow: 'rgba(148,163,184,0.6)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(100,116,139,0.52), rgba(15,23,42,0.93) 74%)',
    tag: 'Neblina Sincronizada',
    iconLabel: '🌫️ Dissipação Gradual',
  },
  mundo_sem_cores: {
    accent: '#f4f4f5',
    glow: 'rgba(228,228,231,0.5)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(63,63,70,0.58), rgba(9,9,11,0.96) 76%)',
    tag: 'Cinema P&B → Cor',
    iconLabel: '🎞️ Cores voltam na metade!',
  },
  expedicao_continental: {
    accent: '#34d399',
    glow: 'rgba(52,211,153,0.58)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(6,95,70,0.54), rgba(2,6,23,0.94) 74%)',
    tag: 'Continente Revelado',
    iconLabel: '🧩 Precisão Continental',
  },
  planeta_em_chamas: {
    accent: '#fb923c',
    glow: 'rgba(249,115,22,0.75)',
    bg: 'radial-gradient(circle at 50% 55%, rgba(234,88,12,0.58), rgba(124,45,18,0.62) 48%, rgba(15,2,2,0.95) 82%)',
    tag: 'Incêndio Tela Toda',
    iconLabel: '🔥 Chamas translúcidas tela toda',
  },
  sinal_intermitente: {
    accent: '#38bdf8',
    glow: 'rgba(56,189,248,0.65)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(2,132,199,0.52), rgba(2,6,23,0.95) 74%)',
    tag: 'Transmissão Orbital',
    iconLabel: '📡 Pistas aos 10s • 20s • 30s',
  },
  chefao_geografico: {
    accent: '#fde047',
    glow: 'rgba(250,204,21,0.82)',
    bg: 'radial-gradient(circle at 50% 42%, rgba(185,28,28,0.52), rgba(120,53,15,0.45) 45%, rgba(2,6,23,0.97) 80%)',
    tag: '⚔️ BOSS ROUND • DESAFIO SUPREMO',
    iconLabel: '👑 Dossiês Progressivos',
  },
}

export const GeoEventIntroSplash: React.FC<{
  eventId: GeoEventId | null
  visible: boolean
  isPreview?: boolean
  eventContinent?: GeoContinent | null
  onDismiss: () => void
}> = ({ eventId, visible, isPreview = false, eventContinent = null, onDismiss }) => {
  const reduceMotion = useReducedMotion()
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss
  const isBoss = eventId === 'chefao_geografico'
  const durationMs = reduceMotion ? 1400 : isBoss ? 2600 : 1950

  useEffect(() => {
    if (!visible || !eventId) return
    const timer = setTimeout(() => {
      onDismissRef.current()
    }, durationMs)
    return () => clearTimeout(timer)
  }, [visible, eventId, reduceMotion, durationMs])

  const ev = eventId ? GEOGUESS_EVENTS[eventId] : null
  const theme = eventId ? EVENT_THEME[eventId] : null

  return (
    <AnimatePresence>
      {visible && ev && theme && (
        <motion.div
          key={`ev-splash-${ev.id}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.14 : 0.28 }}
          onClick={() => onDismissRef.current()}
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[98] flex items-center justify-center p-4 cursor-pointer backdrop-blur-sm overflow-hidden"
          style={{ background: theme.bg }}
        >
          {/* Full-screen bespoke splash visuals per event */}
          {ev.id === 'planeta_em_chamas' && (
            <GeoFireOverlayCanvas intensity={0.95} className="opacity-90" />
          )}

          {ev.id === 'nevoa_misteriosa' && !reduceMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
              <div
                className="geo-fog-drift-l absolute -left-1/4 top-0 w-[130%] h-3/4 rounded-full opacity-55"
                style={{
                  background:
                    'radial-gradient(ellipse at 35% 40%, rgba(226,232,240,0.55) 0%, rgba(148,163,184,0.28) 45%, transparent 72%)',
                }}
              />
              <div
                className="geo-fog-drift-r absolute -right-1/4 bottom-0 w-[130%] h-3/4 rounded-full opacity-55"
                style={{
                  background:
                    'radial-gradient(ellipse at 65% 60%, rgba(203,213,225,0.5) 0%, rgba(100,116,139,0.28) 48%, transparent 74%)',
                }}
              />
            </div>
          )}

          {ev.id === 'mundo_sem_cores' && !reduceMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
              <div
                className="geo-color-prism-wave w-96 h-96 rounded-full"
                style={{
                  background:
                    'conic-gradient(from 0deg, #ef4444, #f59e0b, #10b981, #06b6d4, #6366f1, #ec4899, #ef4444)',
                  opacity: 0.28,
                }}
              />
            </div>
          )}

          {ev.id === 'sinal_intermitente' && !reduceMotion && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
              <div className="geo-signal-wave absolute w-80 h-80 rounded-full border-2 border-sky-300/75" />
              <div
                className="geo-signal-wave absolute w-80 h-80 rounded-full border border-cyan-300/55"
                style={{ animationDelay: '0.35s' }}
              />
              <div
                className="geo-signal-wave absolute w-80 h-80 rounded-full border border-emerald-300/45"
                style={{ animationDelay: '0.7s' }}
              />
            </div>
          )}

          {isBoss && (
            <>
              {/* Dramatic cinema letterbox bars */}
              <motion.div
                aria-hidden="true"
                initial={reduceMotion ? { opacity: 1 } : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'top' }}
                className="pointer-events-none absolute top-0 inset-x-0 h-12 sm:h-16 bg-black/92 border-b border-amber-400/45"
              />
              <motion.div
                aria-hidden="true"
                initial={reduceMotion ? { opacity: 1 } : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                exit={{ scaleY: 0 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                style={{ transformOrigin: 'bottom' }}
                className="pointer-events-none absolute bottom-0 inset-x-0 h-12 sm:h-16 bg-black/92 border-t border-amber-400/45"
              />
              {!reduceMotion && (
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
                  <div className="geo-shockwave absolute w-[420px] h-[420px] rounded-full border-4 border-amber-400/80" />
                  <div className="geo-boss-crest-spin absolute w-[360px] h-[360px] rounded-full border-2 border-dashed border-yellow-300/50" />
                  <div className="geo-orbit-spin-reverse absolute w-[290px] h-[290px] rounded-full border-2 border-red-400/45" />
                </div>
              )}
            </>
          )}

          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { scale: isBoss ? 0.65 : 0.78, y: 24, opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { scale: 1, y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { scale: 1.08, y: -16, opacity: 0 }}
            transition={
              reduceMotion
                ? { duration: 0.12 }
                : { type: 'spring', stiffness: isBoss ? 220 : 290, damping: isBoss ? 18 : 22 }
            }
            className={`relative z-10 max-w-md w-full rounded-[2rem] bg-slate-950/90 border-2 p-6 sm:p-7 text-center shadow-2xl overflow-hidden ${
              isBoss ? 'ring-2 ring-amber-300/40' : ''
            }`}
            style={{
              borderColor: `${theme.accent}99`,
              boxShadow: `0 0 70px ${theme.glow}, 0 28px 60px rgba(0,0,0,0.78)`,
            }}
          >
            {!reduceMotion && (
              <div
                aria-hidden="true"
                className="geo-text-sheen pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/25 to-transparent"
              />
            )}

            <div className="relative z-10 flex flex-col items-center gap-3">
              <div
                className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-white/10 border text-[10px] font-black uppercase tracking-[0.22em]"
                style={{ borderColor: `${theme.accent}66`, color: theme.accent }}
              >
                {isBoss ? <Crown size={12} /> : <Zap size={11} />}
                {isPreview ? 'Prévia do Evento' : isBoss ? 'Encontro de Chefão' : 'Evento Especial da Rodada'}
              </div>

              <div
                className={`w-20 h-20 rounded-3xl flex items-center justify-center text-5xl border border-white/25 shadow-xl ${
                  isBoss && !reduceMotion ? 'geo-crown-float' : ''
                }`}
                style={{
                  background: `radial-gradient(circle at 35% 30%, ${theme.accent}44, rgba(15,23,42,0.92))`,
                  boxShadow: `0 0 38px ${theme.glow}`,
                }}
              >
                {ev.emoji}
              </div>

              <div className="space-y-1">
                <h2
                  className="text-3xl sm:text-4xl font-black play-display tracking-tight"
                  style={{ color: theme.accent }}
                >
                  {ev.name}
                </h2>
                <p className="text-xs font-black uppercase tracking-[0.2em] text-white/90">
                  {theme.tag}
                </p>
              </div>

              <p className="text-sm font-medium text-slate-200 leading-relaxed max-w-xs">
                {ev.description}
              </p>

              {ev.id === 'expedicao_continental' && eventContinent && (
                <div className="px-4 py-1.5 rounded-2xl bg-emerald-500/25 border border-emerald-300/65 text-sm font-black text-emerald-100 shadow-lg">
                  🧭 Continente: {eventContinent}
                </div>
              )}

              {ev.id === 'sinal_intermitente' && (
                <div className="flex items-center gap-2 pt-0.5">
                  {[10, 20, 30].map(sec => (
                    <span
                      key={sec}
                      className="px-2.5 py-1 rounded-xl bg-sky-500/20 border border-sky-300/55 text-[11px] font-black text-sky-100 tabular-nums"
                    >
                      📡 {sec}s
                    </span>
                  ))}
                </div>
              )}

              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-xl bg-white/8 border border-white/15 text-[11px] font-bold text-slate-200">
                {theme.iconLabel}
              </div>

              <span className="text-[10px] font-bold text-slate-400 pt-1">
                Toque para começar imediatamente
              </span>
            </div>

            <motion.div
              aria-hidden="true"
              key={`ev-bar-${ev.id}`}
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: durationMs / 1000, ease: 'linear' }}
              className="absolute bottom-0 inset-x-0 h-1 origin-left"
              style={{ backgroundColor: theme.accent }}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

const STARS = Array.from({ length: 28 }, (_, i) => ({
  id: i,
  left: `${(i * 17.3 + 5) % 96}%`,
  top: `${(i * 13.7 + 4) % 52}%`,
  size: i % 3 === 0 ? 3 : 2,
  delay: `${(i * 0.35) % 3}s`,
  dur: `${2.6 + (i % 4) * 0.7}s`,
}))

const BOSS_EMBERS = Array.from({ length: 14 }, (_, i) => ({
  id: i,
  left: `${(i * 19.7 + 6) % 92}%`,
  delay: `${(i * 0.42) % 4}s`,
  dur: `${3.6 + (i % 3) * 0.9}s`,
  dx: `${((i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 8))}px`,
}))

export const GeoEventAtmosphereLayer: React.FC<{
  eventId: GeoEventId | null
  elapsedRatio?: number
  elapsedSec?: number
  roundDurationSec?: number
  eventContinent?: GeoContinent | null
  isRevealed?: boolean
  signalPulseNonce?: number
}> = ({
  eventId,
  elapsedRatio = 0,
  isRevealed = false,
  signalPulseNonce = 0,
}) => {
  const reduceMotion = useReducedMotion()
  const [colorFlashKey, setColorFlashKey] = useState<number>(0)
  const prevPastHalfRef = useRef(false)

  useEffect(() => {
    if (eventId !== 'mundo_sem_cores' || isRevealed) {
      prevPastHalfRef.current = false
      return
    }
    const pastHalf = elapsedRatio >= 0.5
    if (pastHalf && !prevPastHalfRef.current) {
      setColorFlashKey(k => k + 1)
    }
    prevPastHalfRef.current = pastHalf
  }, [eventId, elapsedRatio, isRevealed])

  if (!eventId || isRevealed) return null

  // Fog dissolves smoothly in sync for every player over the first 55% of the round
  const fogStrength = eventId === 'nevoa_misteriosa' ? Math.max(0, Math.min(1, 1 - elapsedRatio / 0.55)) : 0
  // Fire stays steady and semi-transparent across the entire round (no recession over time)
  const fireIntensity = eventId === 'planeta_em_chamas' ? 1 : 0

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[12] overflow-hidden"
    >
      {/* MISTÉRIO NOTURNO — Full-screen deep midnight darkness filter + starfield */}
      {eventId === 'misterio_noturno' && (
        <>
          <div
            className="absolute inset-0 bg-[#020617]/58"
            style={{
              backgroundImage:
                'radial-gradient(circle at 50% 48%, rgba(30,27,75,0.22) 0%, rgba(2,6,23,0.72) 52%, rgba(1,3,14,0.92) 100%)',
            }}
          />
          <div className="absolute inset-0 shadow-[inset_0_0_160px_rgba(0,0,10,0.96)]" />
          {!reduceMotion &&
            STARS.map(st => (
              <span
                key={st.id}
                className="geo-star-twinkle absolute rounded-full bg-indigo-100 shadow-[0_0_8px_rgba(165,180,252,0.9)]"
                style={
                  {
                    left: st.left,
                    top: st.top,
                    width: st.size,
                    height: st.size,
                    animationDelay: st.delay,
                    '--twinkle-dur': st.dur,
                  } as React.CSSProperties
                }
              />
            ))}
        </>
      )}

      {/* NÉVOA MISTERIOSA — Layered volumetric mist dissipating smoothly at the same pace for all */}
      {eventId === 'nevoa_misteriosa' && fogStrength > 0.01 && (
        <div
          className="absolute inset-0 transition-opacity duration-500 ease-out"
          style={{ opacity: fogStrength }}
        >
          {/* Partial atmospheric haze veil */}
          <div
            className="absolute inset-0"
            style={{
              backdropFilter: `blur(${Math.round(fogStrength * 14)}px)`,
              WebkitBackdropFilter: `blur(${Math.round(fogStrength * 14)}px)`,
              maskImage: 'radial-gradient(ellipse 88% 72% at 50% 48%, rgba(0,0,0,0.9) 25%, rgba(0,0,0,0.6) 65%, rgba(0,0,0,0.25) 100%)',
              WebkitMaskImage: 'radial-gradient(ellipse 88% 72% at 50% 48%, rgba(0,0,0,0.9) 25%, rgba(0,0,0,0.6) 65%, rgba(0,0,0,0.25) 100%)',
              background:
                'linear-gradient(135deg, rgba(226,232,240,0.48) 0%, rgba(148,163,184,0.34) 48%, rgba(203,213,225,0.52) 100%)',
            }}
          />
          {/* Drifting cloud banks */}
          <div
            className={`absolute -left-[18%] top-[6%] w-[95%] h-[62%] rounded-full ${
              reduceMotion ? '' : 'geo-fog-drift-l'
            }`}
            style={{
              background:
                'radial-gradient(ellipse at 45% 50%, rgba(241,245,249,0.72) 0%, rgba(203,213,225,0.42) 45%, transparent 74%)',
              transform: `translateX(${-(1 - fogStrength) * 28}%)`,
            }}
          />
          <div
            className={`absolute -right-[16%] bottom-[4%] w-[98%] h-[64%] rounded-full ${
              reduceMotion ? '' : 'geo-fog-drift-r'
            }`}
            style={{
              background:
                'radial-gradient(ellipse at 55% 50%, rgba(226,232,240,0.7) 0%, rgba(148,163,184,0.38) 46%, transparent 75%)',
              transform: `translateX(${(1 - fogStrength) * 28}%)`,
            }}
          />
        </div>
      )}

      {/* MUNDO SEM CORES — Classic cinema grain frame + midpoint prismatic color restoration burst */}
      {eventId === 'mundo_sem_cores' && (
        <>
          {elapsedRatio < 0.5 && (
            <div className="absolute inset-0 shadow-[inset_0_0_110px_rgba(0,0,0,0.62)] border border-white/10" />
          )}
          {colorFlashKey > 0 && (
            <div
              key={colorFlashKey}
              className="absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              {!reduceMotion && (
                <div
                  className="geo-color-prism-wave absolute w-[420px] h-[420px] rounded-full"
                  style={{
                    background:
                      'conic-gradient(from 0deg, rgba(239,68,68,0.55), rgba(245,158,11,0.55), rgba(16,185,129,0.55), rgba(6,182,212,0.55), rgba(99,102,241,0.55), rgba(236,72,153,0.55), rgba(239,68,68,0.55))',
                  }}
                />
              )}
              <motion.div
                initial={{ opacity: 0, scale: 0.85, y: 10 }}
                animate={{ opacity: [0, 1, 1, 0], scale: [0.85, 1, 1, 1.04], y: [10, 0, 0, -14] }}
                transition={{ duration: 2.2, times: [0, 0.14, 0.78, 1] }}
                className="px-5 py-2 rounded-full bg-slate-950/88 border border-white/30 backdrop-blur-xl shadow-2xl"
              >
                <span className="text-xs sm:text-sm font-black tracking-wider bg-gradient-to-r from-rose-300 via-amber-200 to-cyan-300 bg-clip-text text-transparent">
                  🌈 CORES RESTAURADAS!
                </span>
              </motion.div>
            </div>
          )}
        </>
      )}

      {/* PLANETA EM CHAMAS — Full-screen live translucent fire receding over time */}
      {eventId === 'planeta_em_chamas' && (
        <>
          <GeoFireOverlayCanvas intensity={fireIntensity} />
          <div
            className="absolute inset-0 border border-orange-500/30 transition-opacity duration-500"
            style={{
              opacity: fireIntensity * 0.75,
              boxShadow: `inset 0 0 ${Math.round(28 + fireIntensity * 54)}px rgba(234,88,12,${0.12 + fireIntensity * 0.24})`,
            }}
          />
        </>
      )}

      {/* EXPEDIÇÃO CONTINENTAL — Emerald orbital precision frame */}
      {eventId === 'expedicao_continental' && (
        <div className="absolute inset-0 border-2 border-emerald-400/25 shadow-[inset_0_0_90px_rgba(16,185,129,0.16)]" />
      )}

      {/* SINAL INTERMITENTE — Telemetry pulse burst on each clue transmission */}
      {eventId === 'sinal_intermitente' && (
        <>
          <div className="absolute inset-0 border border-sky-400/25 shadow-[inset_0_0_80px_rgba(56,189,248,0.14)]" />
          {signalPulseNonce > 0 && !reduceMotion && (
            <div
              key={signalPulseNonce}
              className="absolute inset-0 flex items-center justify-center overflow-hidden"
            >
              <div className="geo-signal-wave w-72 h-72 rounded-full border-2 border-sky-300/80 shadow-[0_0_40px_rgba(56,189,248,0.6)]" />
            </div>
          )}
        </>
      )}

      {/* CHEFÃO GEOGRÁFICO — Royal crimson & gold boss aura with rising golden embers */}
      {eventId === 'chefao_geografico' && (
        <>
          <div
            className={`absolute inset-0 border-2 border-amber-400/45 shadow-[inset_0_0_110px_rgba(185,28,28,0.28),inset_0_0_55px_rgba(250,204,21,0.18)] ${
              reduceMotion ? '' : 'geo-boss-crown-aura'
            }`}
          />
          {!reduceMotion &&
            BOSS_EMBERS.map(em => (
              <span
                key={em.id}
                className="geo-ember-rise absolute bottom-0 w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_10px_rgba(250,204,21,0.95)]"
                style={
                  {
                    left: em.left,
                    animationDelay: em.delay,
                    '--ember-dur': em.dur,
                    '--ember-dx': em.dx,
                  } as React.CSSProperties
                }
              />
            ))}
        </>
      )}

      {eventId === 'pontos_dobrados' && (
        <div
          className={`absolute inset-0 border-2 border-amber-400/35 shadow-[inset_0_0_95px_rgba(245,158,11,0.2)] ${
            reduceMotion ? '' : 'geo-gold-aura'
          }`}
        />
      )}

      {eventId === 'destino_relampago' && (
        <div
          className={`absolute inset-0 border-2 border-yellow-400/40 shadow-[inset_0_0_85px_rgba(250,204,21,0.22)] ${
            reduceMotion ? '' : 'geo-electric-arc'
          }`}
        />
      )}

      {(eventId === 'sem_fronteiras' || eventId === 'mapa_silencioso') && (
        <div className="absolute inset-0 shadow-[inset_0_0_80px_rgba(34,211,238,0.12)]" />
      )}
    </div>
  )
}

export const GeoSignalTransmissionToast: React.FC<{
  clue: { atSec: number; phaseLabel: string; emoji: string; text: string } | null
  isBoss?: boolean
  onDismiss: () => void
}> = ({ clue, isBoss = false, onDismiss }) => {
  const reduceMotion = useReducedMotion()
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss

  useEffect(() => {
    if (!clue) return
    const t = setTimeout(() => onDismissRef.current(), 4500)
    return () => clearTimeout(t)
  }, [clue?.atSec, clue?.phaseLabel])

  return (
    <AnimatePresence>
      {clue && (
        <motion.div
          key={`${clue.phaseLabel}-${clue.atSec}`}
          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -22, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.96 }}
          transition={reduceMotion ? { duration: 0.14 } : { type: 'spring', stiffness: 320, damping: 24 }}
          onClick={() => onDismissRef.current()}
          role="status"
          aria-live="polite"
          className={`fixed top-[max(162px,calc(env(safe-area-inset-top,0px)+118px))] sm:top-[136px] left-1/2 -translate-x-1/2 z-[92] max-w-[min(92vw,460px)] w-full cursor-pointer rounded-2xl border px-4 py-3 backdrop-blur-xl shadow-2xl overflow-hidden ${
            isBoss
              ? 'bg-slate-950/94 border-amber-400/75 shadow-[0_0_40px_rgba(250,204,21,0.38)]'
              : 'bg-slate-950/94 border-sky-400/75 shadow-[0_0_38px_rgba(56,189,248,0.38)]'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg border shrink-0 ${
                isBoss
                  ? 'bg-amber-500/20 border-amber-300/60'
                  : 'bg-sky-500/20 border-sky-300/60'
              }`}
            >
              {clue.emoji}
            </div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div
                className={`inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.2em] ${
                  isBoss ? 'text-amber-300' : 'text-sky-300'
                }`}
              >
                {isBoss ? <Crown size={11} /> : <Radio size={11} />}
                <span>{clue.phaseLabel}</span>
              </div>
              <p className="text-xs font-bold text-slate-100 leading-snug">{clue.text}</p>
            </div>
            <button
              type="button"
              aria-label="Fechar transmissão"
              onClick={e => {
                e.stopPropagation()
                onDismissRef.current()
              }}
              className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X size={12} />
            </button>
          </div>
          <motion.div
            aria-hidden="true"
            key={`sig-bar-${clue.atSec}`}
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: 4.5, ease: 'linear' }}
            className={`absolute bottom-0 inset-x-0 h-0.5 origin-left ${
              isBoss ? 'bg-amber-400' : 'bg-sky-400'
            }`}
          />
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export const GeoSatelliteModalOverlay: React.FC<{
  mediaToken: string | null
  slot: 'satellite' | 'secondary'
  open: boolean
  onClose: () => void
}> = ({ mediaToken, slot, open, onClose }) => {
  const [expanded, setExpanded] = useState(false)
  const [imgFailed, setImgFailed] = useState(false)
  useEffect(() => {
    setImgFailed(false)
  }, [mediaToken, slot])
  if (!open || !mediaToken) return null

  const src = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(mediaToken)}&slot=${slot}`

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9, y: -12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9 }}
      className={`fixed z-[38] overflow-hidden rounded-2xl bg-slate-950/95 border border-indigo-400/60 shadow-[0_18px_50px_rgba(0,0,0,0.75),0_0_32px_rgba(129,140,248,0.35)] backdrop-blur-xl transition-all ${
        expanded
          ? 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(92vw,720px)] h-[min(70dvh,460px)]'
          : 'top-20 left-3 sm:left-4 w-[min(72vw,290px)] h-[175px]'
      }`}
    >
      <div className="absolute top-0 inset-x-0 z-10 px-2.5 py-1.5 bg-gradient-to-b from-slate-950/90 to-transparent flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-mono font-black text-indigo-200">
          <Satellite size={12} className="text-indigo-300" />
          <span>{slot === 'satellite' ? 'SAT-ORBITAL • 1.2 KM' : 'FOTO COMPLEMENTAR'}</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setExpanded(v => !v)}
            className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            aria-label={expanded ? 'Minimizar visão de satélite' : 'Expandir visão de satélite'}
          >
            {expanded ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            aria-label="Fechar visão de satélite"
          >
            <X size={12} />
          </button>
        </div>
      </div>

      {imgFailed ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-slate-300 bg-slate-900/90">
          <Satellite size={22} className="text-indigo-300/80" />
          <span className="font-bold">Imagem indisponível neste destino</span>
          <span className="text-[10px] text-slate-400">Tente novamente em alguns instantes.</span>
        </div>
      ) : (
        <img
          src={src}
          alt={slot === 'satellite' ? 'Visão aérea orbital do destino' : 'Segunda fotografia real do destino'}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
          draggable={false}
        />
      )}

      {slot === 'satellite' && !imgFailed && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-50">
          <div className="w-12 h-12 rounded-full border border-indigo-300/80" />
          <div className="w-2 h-2 rounded-full bg-indigo-300/90 absolute" />
        </div>
      )}
    </motion.div>
  )
}

'use client'

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react'
import type { GeoStreetGraphEdge } from '@/lib/impacto-play/geoguess/types'

export interface GeoTopCompassHandle {
  setTargetHeading: (deg: number, immediate?: boolean) => void
}

interface GeoTopCompassProps {
  initialHeadingDeg?: number
  neighbors?: GeoStreetGraphEdge[]
  sunAzimuthDeg?: number | null
  onSnapToNorth?: () => void
  topClassName?: string
  className?: string
}

const PX_PER_DEG = 2.6

const CARDINAL_8 = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'] as const

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360
}

function signedDeltaDeg(targetDeg: number, currentDeg: number): number {
  return ((targetDeg - currentDeg + 540) % 360) - 180
}

function cardinal8Pt(deg: number): string {
  const norm = normalizeDeg(deg)
  return CARDINAL_8[Math.round(norm / 45) % 8]
}

interface CompassTick {
  deg: number
  norm: number
  xPx: number
  kind: 'north' | 'cardinal' | 'intercardinal' | 'major' | 'minor'
  label: string | null
  degLabel: string | null
}

export const GeoTopCompass = React.memo(
  forwardRef<GeoTopCompassHandle, GeoTopCompassProps>(function GeoTopCompass(
    {
      initialHeadingDeg = 0,
      neighbors = [],
      sunAzimuthDeg = null,
      onSnapToNorth,
      topClassName = 'top-[calc(var(--geo-hud-top,56px)+54px)] sm:top-[74px]',
      className = '',
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null)
    const trackRef = useRef<HTMLDivElement | null>(null)
    const readoutRef = useRef<HTMLSpanElement | null>(null)
    const pointerRef = useRef<HTMLDivElement | null>(null)

    const targetDegRef = useRef(normalizeDeg(initialHeadingDeg))
    const displayDegRef = useRef(normalizeDeg(initialHeadingDeg))
    const lastPropHeadingRef = useRef(normalizeDeg(initialHeadingDeg))
    const velRef = useRef(0)
    const rafRef = useRef<number>(0)
    const reducedMotionRef = useRef(false)

    const ticks = useMemo<CompassTick[]>(() => {
      const list: CompassTick[] = []
      for (let d = -180; d <= 540; d += 5) {
        const norm = normalizeDeg(d)
        const xPx = (d + 180) * PX_PER_DEG
        if (norm === 0) {
          list.push({ deg: d, norm, xPx, kind: 'north', label: 'N', degLabel: null })
        } else if (norm % 90 === 0) {
          const label = norm === 90 ? 'L' : norm === 180 ? 'S' : 'O'
          list.push({ deg: d, norm, xPx, kind: 'cardinal', label, degLabel: null })
        } else if (norm % 45 === 0) {
          const label =
            norm === 45 ? 'NE' : norm === 135 ? 'SE' : norm === 225 ? 'SO' : 'NO'
          list.push({ deg: d, norm, xPx, kind: 'intercardinal', label, degLabel: null })
        } else if (norm % 15 === 0) {
          const degLabel = norm % 30 === 0 ? String(norm) : null
          list.push({ deg: d, norm, xPx, kind: 'major', label: null, degLabel })
        } else {
          list.push({ deg: d, norm, xPx, kind: 'minor', label: null, degLabel: null })
        }
      }
      return list
    }, [])

    const neighborBlips = useMemo(() => {
      if (!neighbors || neighbors.length === 0) return []
      const blips: Array<{ key: string; xPx: number; isTurn: boolean }> = []
      for (const edge of neighbors) {
        const base = normalizeDeg(edge.bearingDeg)
        const isTurn = edge.kind === 'turn'
        for (const offset of [-360, 0, 360]) {
          const d = base + offset
          if (d < -180 || d > 540) continue
          blips.push({
            key: `${edge.to}-${offset}`,
            xPx: (d + 180) * PX_PER_DEG,
            isTurn,
          })
        }
      }
      return blips
    }, [neighbors])

    const sunBlips = useMemo(() => {
      if (typeof sunAzimuthDeg !== 'number' || !Number.isFinite(sunAzimuthDeg)) return []
      const base = normalizeDeg(sunAzimuthDeg)
      const list: Array<{ key: string; xPx: number }> = []
      for (const offset of [-360, 0, 360]) {
        const d = base + offset
        if (d < -180 || d > 540) continue
        list.push({ key: `sun-${offset}`, xPx: (d + 180) * PX_PER_DEG })
      }
      return list
    }, [sunAzimuthDeg])

    const applyDom = useCallback((rawDeg: number) => {
      const norm = normalizeDeg(rawDeg)
      const track = trackRef.current
      if (track) {
        const translateX = -((norm + 180) * PX_PER_DEG)
        track.style.transform = `translate3d(${translateX.toFixed(2)}px, 0, 0)`
      }
      const readout = readoutRef.current
      if (readout) {
        const rounded = Math.round(norm) % 360
        readout.textContent = `${String(rounded).padStart(3, '0')}° ${cardinal8Pt(norm)}`
      }
      const northAligned = Math.abs(signedDeltaDeg(0, norm)) <= 5
      const container = containerRef.current
      if (container) {
        container.dataset.northAligned = northAligned ? 'true' : 'false'
      }
      const pointer = pointerRef.current
      if (pointer) {
        pointer.dataset.northAligned = northAligned ? 'true' : 'false'
      }
    }, [])

    const tickLoop = useCallback(() => {
      const delta = signedDeltaDeg(targetDegRef.current, displayDegRef.current)
      if (reducedMotionRef.current) {
        displayDegRef.current = targetDegRef.current
        velRef.current = 0
        applyDom(displayDegRef.current)
        rafRef.current = 0
        return
      }

      const vel = velRef.current * 0.72 + delta * 0.24
      const next = displayDegRef.current + vel
      velRef.current = vel
      displayDegRef.current = next
      applyDom(next)

      if (Math.abs(delta) < 0.04 && Math.abs(vel) < 0.04) {
        displayDegRef.current = targetDegRef.current
        velRef.current = 0
        applyDom(displayDegRef.current)
        rafRef.current = 0
        return
      }
      rafRef.current = requestAnimationFrame(tickLoop)
    }, [applyDom])

    const setTargetHeading = useCallback(
      (deg: number, immediate = false) => {
        const norm = normalizeDeg(Number.isFinite(deg) ? deg : 0)
        targetDegRef.current = norm
        if (immediate || reducedMotionRef.current) {
          if (rafRef.current) {
            cancelAnimationFrame(rafRef.current)
            rafRef.current = 0
          }
          displayDegRef.current = norm
          velRef.current = 0
          applyDom(norm)
          return
        }
        if (!rafRef.current) {
          rafRef.current = requestAnimationFrame(tickLoop)
        }
      },
      [applyDom, tickLoop]
    )

    useImperativeHandle(ref, () => ({ setTargetHeading }), [setTargetHeading])

    // Sync genuine prop heading changes (new round / street step) without letting React overwrite live imperative transforms
    useEffect(() => {
      const nextNorm = normalizeDeg(Number.isFinite(initialHeadingDeg) ? initialHeadingDeg : 0)
      if (Math.abs(signedDeltaDeg(nextNorm, lastPropHeadingRef.current)) > 0.01) {
        lastPropHeadingRef.current = nextNorm
        setTargetHeading(nextNorm, true)
      }
    }, [initialHeadingDeg, setTargetHeading])

    useEffect(() => {
      if (typeof window !== 'undefined' && window.matchMedia) {
        const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
        reducedMotionRef.current = mq.matches
        const onChange = (e: MediaQueryListEvent) => {
          reducedMotionRef.current = e.matches
        }
        mq.addEventListener?.('change', onChange)
        applyDom(displayDegRef.current)
        return () => {
          mq.removeEventListener?.('change', onChange)
          if (rafRef.current) {
            cancelAnimationFrame(rafRef.current)
            rafRef.current = 0
          }
        }
      }
      applyDom(displayDegRef.current)
      return () => {
        if (rafRef.current) {
          cancelAnimationFrame(rafRef.current)
          rafRef.current = 0
        }
      }
    }, [applyDom])

    return (
      <div
        className={`absolute left-1/2 -translate-x-1/2 z-[18] ${topClassName} pointer-events-auto flex flex-col items-center ${className}`}
      >
        <button
          type="button"
          onClick={onSnapToNorth}
          onPointerDown={e => e.stopPropagation()}
          onDoubleClick={e => e.stopPropagation()}
          aria-label="Bússola ao vivo — clique para alinhar ao Norte"
          title="Clique para alinhar ao Norte (N)"
          className="group relative flex flex-col items-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 rounded-2xl"
        >
          {/* Glassmorphic tactical compass housing */}
          <div
            ref={containerRef}
            data-north-aligned="false"
            className="geo-compass-glass relative w-[min(272px,78vw)] sm:w-[372px] md:w-[430px] h-[30px] sm:h-[34px] rounded-2xl bg-slate-950/76 border border-white/15 backdrop-blur-xl shadow-[0_12px_34px_rgba(2,6,23,0.68),inset_0_1px_0_rgba(255,255,255,0.14)] overflow-hidden"
          >
            {/* Top horizon micro-bar */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/45 to-transparent"
            />

            {/* Soft edge fade mask over ticks viewport */}
            <div
              aria-hidden="true"
              className="absolute inset-0 overflow-hidden [mask-image:linear-gradient(90deg,transparent_0%,black_15%,black_85%,transparent_100%)]"
            >
              <div
                ref={trackRef}
                className="absolute left-1/2 top-0 h-full will-change-transform"
              >
                {ticks.map(t => (
                  <div
                    key={t.deg}
                    style={{ left: `${t.xPx}px` }}
                    className="absolute top-0 h-full -translate-x-1/2 flex flex-col items-center justify-between py-[2px]"
                  >
                    {t.kind === 'north' ? (
                      <>
                        <span className="w-1.5 h-1.5 rotate-45 bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.95)] -mt-[1px]" />
                        <span className="text-[11px] font-black leading-none text-rose-400 drop-shadow-[0_0_8px_rgba(251,113,133,0.85)] tracking-wider">
                          N
                        </span>
                        <span className="w-[2px] h-1.5 rounded-full bg-rose-400" />
                      </>
                    ) : t.kind === 'cardinal' ? (
                      <>
                        <span className="w-[1.5px] h-1.5 rounded-full bg-white/80" />
                        <span className="text-[10.5px] font-black leading-none text-white/95 tracking-wider">
                          {t.label}
                        </span>
                        <span className="w-[1.5px] h-1.5 rounded-full bg-white/55" />
                      </>
                    ) : t.kind === 'intercardinal' ? (
                      <>
                        <span className="w-px h-1.5 bg-cyan-200/60" />
                        <span className="text-[8.5px] font-bold leading-none text-cyan-200/80 tracking-wider">
                          {t.label}
                        </span>
                        <span className="w-px h-1 bg-cyan-200/40" />
                      </>
                    ) : t.kind === 'major' ? (
                      <>
                        <span className="w-px h-1.5 bg-white/40" />
                        {t.degLabel ? (
                          <span className="hidden sm:inline text-[7.5px] font-mono font-semibold leading-none text-slate-300/65 tabular-nums">
                            {t.degLabel}
                          </span>
                        ) : (
                          <span className="h-2" />
                        )}
                        <span className="w-px h-1.5 bg-white/35" />
                      </>
                    ) : (
                      <>
                        <span className="w-px h-1 bg-white/20" />
                        <span className="w-px h-1.5 bg-white/25" />
                      </>
                    )}
                  </div>
                ))}

                {/* Walkable street graph direction blips */}
                {neighborBlips.map(b => (
                  <span
                    key={b.key}
                    style={{ left: `${b.xPx}px` }}
                    className={`absolute bottom-[3px] -translate-x-1/2 w-[5px] h-[5px] rounded-full ${
                      b.isTurn
                        ? 'bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.95)]'
                        : 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]'
                    }`}
                  />
                ))}

                {/* Live solar azimuth beacon (Rastreador Solar power) */}
                {sunBlips.map(s => (
                  <span
                    key={s.key}
                    style={{ left: `${s.xPx}px` }}
                    title="Posição predominante do Sol"
                    className="absolute top-[1px] -translate-x-1/2 flex flex-col items-center pointer-events-none"
                  >
                    <span className="text-[11px] leading-none drop-shadow-[0_0_8px_rgba(251,191,36,0.95)]">
                      ☀️
                    </span>
                    <span className="w-[2px] h-2.5 rounded-full bg-amber-300/90 shadow-[0_0_6px_rgba(251,191,36,0.9)]" />
                  </span>
                ))}
              </div>
            </div>

            {/* Center tactical reticle */}
            <div
              ref={pointerRef}
              data-north-aligned="false"
              aria-hidden="true"
              className="geo-compass-reticle pointer-events-none absolute top-0 bottom-0 left-1/2 -translate-x-1/2 flex flex-col items-center justify-between"
            >
              <svg
                width="10"
                height="6"
                viewBox="0 0 10 6"
                className="geo-compass-caret drop-shadow-[0_0_6px_rgba(34,211,238,0.9)]"
              >
                <path d="M5 6L0 0H10L5 6Z" fill="currentColor" />
              </svg>
              <div className="geo-compass-laser flex-1 w-[1.5px] opacity-55" />
            </div>
          </div>

          {/* Coupled live digital degree readout pill (imperatively updated to prevent re-render jumps) */}
          <span
            ref={readoutRef}
            className="geo-compass-readout -mt-1 relative z-10 px-2 sm:px-2.5 py-[1.5px] sm:py-[2px] rounded-full bg-slate-950/92 border border-cyan-400/35 text-[9.5px] sm:text-[10px] font-mono font-black tracking-wider tabular-nums text-cyan-100 shadow-lg transition-colors group-hover:border-cyan-300/70 group-hover:text-white"
          >
            000° N
          </span>
        </button>
      </div>
    )
  })
)

'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Eye, Layers, Loader2, Maximize2, Minus, Plus, RotateCcw, ShieldCheck } from 'lucide-react'
import { GeoTopCompass, type GeoTopCompassHandle } from './GeoTopCompass'
import type { GeoEventId, GeoImageQuality } from '@/lib/impacto-play/geoguess/types'

interface GeoDestinationStageProps {
  mediaToken: string
  secondaryMediaToken?: string | null
  hasSecondaryImage: boolean
  hasHistoricalImage: boolean
  historicalYear: number | null
  eventId: GeoEventId | null
  isMysteryZoom: boolean
  isHistoricalMode: boolean
  isAerialMode: boolean
  useSecondary?: boolean
  secondaryUnlocked?: boolean
  superZoomUnlocked?: boolean
  isRevealed?: boolean
  fullBleed?: boolean
  hideBottomHint?: boolean
  elapsedRatio: number // 0..1
  fragmentedInitialBlocks?: number
  imageQuality?: GeoImageQuality
  allowFallback?: boolean
  fitMode?: 'contain' | 'cover'
  onZoomChange?: (zoom: number) => void
  onToggleSecondary?: () => void
  onReady?: (mediaToken?: string) => void
  onPovEmit?: (pov: { photoZoom: number; photoPanX: number; photoPanY: number }) => void
  povRequestNonce?: number
  remotePov?: { photoZoom?: number; photoPanX?: number; photoPanY?: number; ts: number } | null
  spectatorFollowLocked?: boolean
  hideTopBadge?: boolean
  sunAzimuthDeg?: number | null
  compassTopClass?: string
  clockPausedLabel?: string
  className?: string
}

export const GeoDestinationStage: React.FC<GeoDestinationStageProps> = React.memo(({
  mediaToken,
  secondaryMediaToken = null,
  hasSecondaryImage,
  hasHistoricalImage,
  historicalYear,
  eventId,
  isMysteryZoom,
  isHistoricalMode,
  isAerialMode,
  useSecondary = false,
  secondaryUnlocked = false,
  superZoomUnlocked = false,
  isRevealed = false,
  fullBleed = false,
  hideBottomHint = false,
  elapsedRatio,
  fragmentedInitialBlocks = 4,
  imageQuality = 'balanced',
  allowFallback = false,
  fitMode = 'contain',
  onZoomChange,
  onToggleSecondary,
  onReady,
  onPovEmit,
  povRequestNonce = 0,
  remotePov = null,
  spectatorFollowLocked = false,
  hideTopBadge = false,
  sunAzimuthDeg = null,
  compassTopClass,
  clockPausedLabel,
  className = '',
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  const compassRef = useRef<GeoTopCompassHandle | null>(null)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const onPovEmitRef = useRef(onPovEmit)
  onPovEmitRef.current = onPovEmit
  const povEmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const povLastEmitAtRef = useRef(0)
  const [zoom, setZoom] = useState(isMysteryZoom ? 3.8 : 1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map())
  const pinchDistRef = useRef<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [imgError, setImgError] = useState(false)
  const [retryAttempt, setRetryAttempt] = useState(0)
  const [manualRetryNonce, setManualRetryNonce] = useState(0)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [compareSlider, setCompareSlider] = useState(isHistoricalMode ? 100 : 0)

  const maxZoom = superZoomUnlocked ? 6 : 5
  const mysteryMinZoom = isMysteryZoom && !isRevealed ? Math.max(1, Number((3.8 - elapsedRatio * 2.8).toFixed(2))) : 1
  const minZoomRef = useRef(mysteryMinZoom)
  minZoomRef.current = mysteryMinZoom
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const isContainMode = fitMode === 'contain' && !isMysteryZoom && !(isHistoricalMode && !isRevealed)

  const handleSnapToNorth = useCallback(() => {
    setPan({ x: 0, y: 0 })
  }, [])

  const clampPan = useCallback((x: number, y: number, z: number) => {
    if (z <= 1.02) return { x: 0, y: 0 }
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) {
      const maxX = 320
      const maxY = 220
      return {
        x: Math.max(-maxX, Math.min(maxX, x)),
        y: Math.max(-maxY, Math.min(maxY, y)),
      }
    }
    let renderedW = rect.width
    let renderedH = rect.height
    const img = imgRef.current
    if (isContainMode && img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const natRatio = img.naturalWidth / img.naturalHeight
      const boxRatio = rect.width / Math.max(1, rect.height)
      if (natRatio > boxRatio) {
        renderedW = rect.width
        renderedH = rect.width / natRatio
      } else {
        renderedH = rect.height
        renderedW = rect.height * natRatio
      }
    }
    const maxX = Math.max(0, (renderedW * z - rect.width) / 2)
    const maxY = Math.max(0, (renderedH * z - rect.height) / 2)
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    }
  }, [isContainMode])

  const zoomAtPoint = useCallback(
    (nextRaw: number, clientX?: number, clientY?: number) => {
      const next = Math.max(minZoomRef.current, Math.min(maxZoom, Number(nextRaw.toFixed(2))))
      const prev = zoomRef.current
      if (next <= 1.02) {
        setZoom(next)
        setPan({ x: 0, y: 0 })
        return
      }
      const rect = stageRef.current?.getBoundingClientRect()
      setZoom(next)
      if (rect && typeof clientX === 'number' && typeof clientY === 'number' && prev > 0) {
        const cx = clientX - (rect.left + rect.width / 2)
        const cy = clientY - (rect.top + rect.height / 2)
        const ratio = next / prev
        setPan(p => clampPan(cx - (cx - p.x) * ratio, cy - (cy - p.y) * ratio, next))
      } else {
        setPan(p => clampPan(p.x, p.y, next))
      }
    },
    [maxZoom, clampPan]
  )

  // Reset on new round image
  useEffect(() => {
    setZoom(isMysteryZoom ? 3.8 : 1)
    setPan({ x: 0, y: 0 })
    setCompareSlider(isHistoricalMode ? 100 : 0)
  }, [mediaToken, isMysteryZoom, isHistoricalMode])

  // Mouse wheel zoom focused at cursor (non-passive so browser doesn't scroll)
  useEffect(() => {
    const el = stageRef.current
    if (!el || spectatorFollowLocked) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const factor = e.deltaY < 0 ? 1.24 : 1 / 1.24
      zoomAtPoint(zoomRef.current * factor, e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAtPoint, spectatorFollowLocked])

  // Keyboard zoom shortcuts (+ / =, -, 0 / R)
  useEffect(() => {
    if (isRevealed || spectatorFollowLocked) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        zoomAtPoint(zoomRef.current + 0.5)
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        zoomAtPoint(zoomRef.current - 0.5)
      } else if (e.key === '0' || e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        setZoom(minZoomRef.current)
        setPan({ x: 0, y: 0 })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isRevealed, spectatorFollowLocked, zoomAtPoint])

  // Zoom Misterioso progressively zooms out over time
  useEffect(() => {
    if (!isMysteryZoom || isRevealed) return
    const target = Math.max(1, 3.8 - elapsedRatio * 2.8)
    setZoom(Number(target.toFixed(2)))
    if (target <= 1.02) setPan({ x: 0, y: 0 })
  }, [elapsedRatio, isMysteryZoom, isRevealed])

  useEffect(() => {
    onZoomChange?.(zoom)
  }, [zoom, onZoomChange])

  useEffect(() => {
    compassRef.current?.setTargetHeading(-pan.x * 0.14)
  }, [pan.x])

  const emitPhotoPov = useCallback(
    (z: number, p: { x: number; y: number }, immediate = false) => {
      if (spectatorFollowLocked || !onPovEmitRef.current) return
      const flush = () => {
        const rect = stageRef.current?.getBoundingClientRect()
        const w = Math.max(1, rect?.width || 1)
        const h = Math.max(1, rect?.height || 1)
        povLastEmitAtRef.current = performance.now()
        onPovEmitRef.current?.({
          photoZoom: Number(z.toFixed(2)),
          photoPanX: Number((p.x / w).toFixed(4)),
          photoPanY: Number((p.y / h).toFixed(4)),
        })
      }
      if (immediate) {
        if (povEmitTimerRef.current) {
          clearTimeout(povEmitTimerRef.current)
          povEmitTimerRef.current = null
        }
        flush()
        return
      }
      const elapsed = performance.now() - povLastEmitAtRef.current
      if (elapsed >= 90) {
        if (povEmitTimerRef.current) {
          clearTimeout(povEmitTimerRef.current)
          povEmitTimerRef.current = null
        }
        flush()
      } else if (!povEmitTimerRef.current) {
        povEmitTimerRef.current = setTimeout(() => {
          povEmitTimerRef.current = null
          flush()
        }, 90 - elapsed)
      }
    },
    [spectatorFollowLocked]
  )

  useEffect(() => {
    return () => {
      if (povEmitTimerRef.current) {
        clearTimeout(povEmitTimerRef.current)
        povEmitTimerRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    if (spectatorFollowLocked) return
    emitPhotoPov(zoom, pan, false)
  }, [zoom, pan, spectatorFollowLocked, emitPhotoPov])

  useEffect(() => {
    if (!povRequestNonce || spectatorFollowLocked) return
    emitPhotoPov(zoom, pan, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [povRequestNonce, spectatorFollowLocked])

  useEffect(() => {
    if (!spectatorFollowLocked || !remotePov) return
    const nextZoom =
      typeof remotePov.photoZoom === 'number' && Number.isFinite(remotePov.photoZoom)
        ? Math.max(1, Math.min(maxZoom, remotePov.photoZoom))
        : null
    const rect = stageRef.current?.getBoundingClientRect()
    const w = Math.max(1, rect?.width || 1)
    const h = Math.max(1, rect?.height || 1)
    const effectiveZ = nextZoom ?? zoom
    if (nextZoom !== null) setZoom(nextZoom)
    if (typeof remotePov.photoPanX === 'number' && typeof remotePov.photoPanY === 'number') {
      setPan(clampPan(remotePov.photoPanX * w, remotePov.photoPanY * h, effectiveZ))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spectatorFollowLocked, remotePov, maxZoom, clampPan])

  const useSignedSecondary = useSecondary && hasSecondaryImage && Boolean(secondaryMediaToken)
  const slot = useSignedSecondary ? 'secondary' : isHistoricalMode && hasHistoricalImage ? 'historical' : 'primary'
  const activeToken = useSignedSecondary ? secondaryMediaToken! : mediaToken
  const useImmediateFallback = slot === 'primary' && allowFallback
  const maxHdW = imageQuality === 'ultra' ? 6144 : 5760
  const qualityParam = slot === 'primary' && !useImmediateFallback && imageQuality !== 'eco' ? `&quality=hd&maxW=${maxHdW}` : ''
  const immediateFallbackParam = useImmediateFallback ? '&allowFallback=1' : ''
  const imgSrc = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(activeToken)}&slot=${slot}${qualityParam}${immediateFallbackParam}`
  const presentQualityParam = imageQuality !== 'eco' ? `&quality=hd&maxW=${maxHdW}` : ''
  const presentSrc = `/api/impacto-play/geoguess/media?t=${encodeURIComponent(mediaToken)}&slot=primary${presentQualityParam}`
  const displaySrc = isRevealed && isHistoricalMode ? presentSrc : imgSrc
  const effectiveDisplaySrc = (() => {
    if (retryAttempt === 0 && manualRetryNonce === 0) return displaySrc
    let nextUrl = displaySrc
    if (retryAttempt >= 1) {
      nextUrl = nextUrl.replace(/&quality=hd\b/, '')
      if (slot === 'primary' && !nextUrl.includes('allowFallback=1')) {
        nextUrl += `${nextUrl.includes('?') ? '&' : '?'}allowFallback=1`
      }
      nextUrl += `${nextUrl.includes('?') ? '&' : '?'}retry=${retryAttempt}`
    }
    if (manualRetryNonce > 0) {
      nextUrl += `${nextUrl.includes('?') ? '&' : '?'}mretry=${manualRetryNonce}`
    }
    return nextUrl
  })()

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  const triggerImageFailure = useCallback(() => {
    if (retryTimerRef.current) return
    if (retryAttempt < 2) {
      setLoading(true)
      const delayMs = retryAttempt === 0 ? 600 : 1200
      retryTimerRef.current = setTimeout(() => {
        retryTimerRef.current = null
        setRetryAttempt(prev => prev + 1)
      }, delayMs)
      return
    }
    setImgError(true)
    setLoading(false)
    onReadyRef.current?.(mediaToken)
  }, [retryAttempt, mediaToken])

  useEffect(() => {
    return () => clearRetryTimer()
  }, [clearRetryTimer])

  useEffect(() => {
    clearRetryTimer()
    setImgError(false)
    setRetryAttempt(0)
  }, [mediaToken, slot, displaySrc, clearRetryTimer])

  useEffect(() => {
    if (!mediaToken) {
      clearRetryTimer()
      setImgError(false)
      setLoading(false)
      onReadyRef.current?.(mediaToken)
      return
    }
    if (imgError) return
    const img = imgRef.current
    if (img && img.complete && img.naturalWidth > 0) {
      clearRetryTimer()
      setImgError(false)
      setLoading(false)
      onReadyRef.current?.(mediaToken)
    } else if (img && img.complete && img.naturalWidth === 0 && Boolean(img.currentSrc)) {
      triggerImageFailure()
    } else {
      setLoading(true)
    }
  }, [effectiveDisplaySrc, mediaToken, imgError, clearRetryTimer, triggerImageFailure])

  useEffect(() => {
    if (!loading || !mediaToken || imgError) return
    const timer = setTimeout(() => {
      const img = imgRef.current
      if (img && img.complete && img.naturalWidth > 0) {
        clearRetryTimer()
        setImgError(false)
        setLoading(false)
        onReadyRef.current?.(mediaToken)
      } else if (img && img.complete && img.naturalWidth === 0 && Boolean(img.currentSrc)) {
        triggerImageFailure()
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [loading, effectiveDisplaySrc, mediaToken, imgError, clearRetryTimer, triggerImageFailure])

  const isFragmented = eventId === 'imagem_fragmentada' && !isRevealed
  const isNightMystery = !isRevealed && eventId === 'misterio_noturno'
  const isGrayscaleActive = !isRevealed && eventId === 'mundo_sem_cores' && elapsedRatio < 0.5
  const initBlocks = Math.min(8, Math.max(1, Math.round(fragmentedInitialBlocks || 4)))
  const revealedBlocks = Math.min(
    12,
    Math.max(initBlocks, Math.floor(initBlocks + elapsedRatio * (12 - initBlocks + 0.5)))
  )
  const revealOrder = [5, 6, 9, 10, 1, 2, 4, 7, 0, 3, 8, 11]

  return (
    <div
      ref={stageRef}
      className={`relative overflow-hidden ${isContainMode ? 'geo-2d-stage-base' : 'bg-slate-950'} select-none touch-none ${
        fullBleed ? 'rounded-none border-0' : 'rounded-3xl border border-white/15'
      } ${className}`}
      onDoubleClick={e => {
        if (spectatorFollowLocked) return
        const minZ = minZoomRef.current
        const next = zoomRef.current > minZ + 0.3 ? minZ : Math.min(maxZoom, Math.max(2.4, minZ + 0.8))
        zoomAtPoint(next, e.clientX, e.clientY)
      }}
      onPointerDown={e => {
        if (spectatorFollowLocked) return
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        if (activePointersRef.current.size === 2) {
          const pts = Array.from(activePointersRef.current.values())
          pinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
          setDragging(false)
          return
        }
        if (zoom <= 1.05) return
        setDragging(true)
        setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y })
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {}
      }}
      onPointerMove={e => {
        if (spectatorFollowLocked) return
        if (activePointersRef.current.has(e.pointerId)) {
          activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }
        if (activePointersRef.current.size === 2) {
          const pts = Array.from(activePointersRef.current.values())
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
          if (pinchDistRef.current !== null && Math.abs(dist - pinchDistRef.current) > 1.5) {
            const scaleDelta = (dist - pinchDistRef.current) * 0.012
            pinchDistRef.current = dist
            setZoom(prev => {
              const next = Math.max(minZoomRef.current, Math.min(maxZoom, Number((prev + scaleDelta).toFixed(2))))
              setPan(p => clampPan(p.x, p.y, next))
              return next
            })
          }
          return
        }
        if (!dragging) return
        setPan(clampPan(e.clientX - dragStart.x, e.clientY - dragStart.y, zoom))
      }}
      onPointerUp={e => {
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId)
          }
        } catch {}
        activePointersRef.current.delete(e.pointerId)
        if (activePointersRef.current.size < 2) pinchDistRef.current = null
        if (activePointersRef.current.size === 0) setDragging(false)
      }}
      onPointerCancel={e => {
        try {
          if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId)
          }
        } catch {}
        activePointersRef.current.delete(e.pointerId)
        if (activePointersRef.current.size < 2) pinchDistRef.current = null
        if (activePointersRef.current.size === 0) setDragging(false)
      }}
      onPointerLeave={e => {
        activePointersRef.current.delete(e.pointerId)
        if (activePointersRef.current.size < 2) pinchDistRef.current = null
        if (activePointersRef.current.size === 0) setDragging(false)
      }}
    >
      {/* Loading skeleton */}
      {loading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#020617] bg-[radial-gradient(circle_at_50%_45%,rgba(6,182,212,0.16),rgba(2,6,23,0.96)_62%)] gap-3.5 px-4 text-center">
          <div className="relative w-14 h-14 flex items-center justify-center">
            <div aria-hidden="true" className="absolute inset-0 rounded-full border-2 border-cyan-500/20" />
            <div aria-hidden="true" className="geo-orbit-spin absolute inset-0 rounded-full border-2 border-transparent border-t-cyan-300 border-r-emerald-300" />
            <Loader2 className="animate-spin text-cyan-300" size={20} />
          </div>
          <div className="space-y-1.5">
            <span className="block text-sm font-black text-cyan-100 tracking-wide">
              Sintonizando satélite real...
            </span>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/85 border border-emerald-400/35 text-[10px] font-black text-emerald-200 shadow-lg">
              <span aria-hidden="true">⏱️</span>
              <span>{clockPausedLabel || 'Relógio pausado até carregar'}</span>
            </div>
          </div>
        </div>
      )}

      {/* Main Image with smooth zoom/pan — fitted to screen (object-contain) in 2D modes */}
      <div className="relative w-full h-full overflow-hidden">
        {isContainMode && !imgError && (
          <>
            <img
              aria-hidden="true"
              src={effectiveDisplaySrc}
              alt=""
              fetchPriority="low"
              draggable={false}
              decoding="async"
              data-night={isNightMystery ? 'true' : undefined}
              data-grayscale={isGrayscaleActive ? 'true' : undefined}
              className={`geo-2d-ambient-img pointer-events-none absolute inset-0 w-full h-full object-cover ${
                loading ? 'opacity-0' : isFragmented ? 'opacity-65' : 'opacity-95'
              }`}
            />
            {!isNightMystery && (
              <div aria-hidden="true" className="geo-2d-ambient-glow pointer-events-none absolute inset-0" />
            )}
            {!isNightMystery && (
              <div aria-hidden="true" className="geo-2d-ambient-texture pointer-events-none absolute inset-0" />
            )}
            <div aria-hidden="true" className="geo-2d-ambient-scrim pointer-events-none absolute inset-0" />
          </>
        )}
        {imgError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#020617] bg-[radial-gradient(circle_at_50%_45%,rgba(56,189,248,0.14),rgba(2,6,23,0.98)_65%)] gap-3 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-900/90 border border-cyan-400/30 flex items-center justify-center text-cyan-300 shadow-lg">
              <RotateCcw size={20} />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-black text-slate-100">
                Sinal de imagem indisponível no momento
              </p>
              <p className="text-xs text-slate-400 max-w-xs">
                Não foi possível carregar a fotografia deste destino. Você pode tentar novamente.
              </p>
            </div>
            <button
              type="button"
              onPointerDown={e => e.stopPropagation()}
              onClick={e => {
                e.stopPropagation()
                clearRetryTimer()
                setImgError(false)
                setLoading(true)
                setRetryAttempt(0)
                setManualRetryNonce(n => n + 1)
              }}
              className="mt-1 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black transition-colors cursor-pointer shadow-lg"
            >
              <RotateCcw size={14} />
              <span>Tentar carregar novamente</span>
            </button>
          </div>
        ) : (
          <div
            className={`relative w-full h-full flex items-center justify-center ${
              isContainMode && zoom <= 1.02
                ? fullBleed
                  ? 'pt-[calc(var(--geo-hud-top,14px)+96px)] pb-[calc(var(--geo-hud-bottom,14px)+56px)] px-3 sm:px-6 transition-[padding] duration-200'
                  : 'p-2.5 sm:p-4 transition-[padding] duration-200'
                : 'p-0 transition-[padding] duration-200'
            }`}
          >
            <img
              key={effectiveDisplaySrc}
              ref={imgRef}
              src={effectiveDisplaySrc}
              alt="Cenário real do destino misterioso"
              fetchPriority="high"
              decoding="async"
              draggable={false}
              onLoad={() => {
                clearRetryTimer()
                setImgError(false)
                setLoading(false)
                onReadyRef.current?.(mediaToken)
              }}
              onError={() => {
                triggerImageFailure()
              }}
              className={`${
                isContainMode
                  ? `max-w-full max-h-full w-auto h-auto object-contain ${zoom <= 1.02 ? 'rounded-2xl geo-2d-photo-frame' : 'rounded-none'}`
                  : 'w-full h-full object-cover'
              } ${
                dragging || activePointersRef.current.size >= 2
                  ? 'transition-none'
                  : 'transition-[transform,filter] duration-200 ease-out'
              } ${
                zoom > 1.05 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
              } ${
                !isRevealed && eventId === 'misterio_noturno'
                  ? 'brightness-[0.32] contrast-[1.32] saturate-[0.72] hue-rotate-[8deg]'
                  : !isRevealed && eventId === 'mundo_sem_cores'
                    ? `duration-[1400ms] ${elapsedRatio < 0.5 ? 'grayscale contrast-[1.12]' : 'grayscale-0'}`
                    : ''
              }`}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              }}
            />
          </div>
        )}

        {/* Passado e Presente comparison slider on reveal */}
        {isRevealed && isHistoricalMode && hasHistoricalImage && (
          <div
            className="absolute inset-0 overflow-hidden pointer-events-none"
            style={{ clipPath: `inset(0 ${100 - compareSlider}% 0 0)` }}
          >
            <img
              src={imgSrc}
              alt="Registro histórico real"
              draggable={false}
              className="w-full h-full object-cover sepia-[0.25]"
            />
          </div>
        )}

        {/* Night darkness & vignette are handled cleanly by the deep img filter + GeoEventAtmosphereLayer */}

        {/* Aerial orbital HUD */}
        {isAerialMode && (
          <div className="pointer-events-none absolute inset-0 border-2 border-cyan-400/25 m-3 rounded-2xl">
            <div className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-slate-950/75 text-[10px] font-mono text-cyan-300">
              SAT-OBS • ALT 12.4 KM
            </div>
            <div className="absolute inset-0 flex items-center justify-center opacity-30">
              <div className="w-16 h-16 rounded-full border border-cyan-300" />
            </div>
          </div>
        )}

        {/* Fragmented image overlay (4x3 glass mosaic grid) */}
        {isFragmented && (
          <div className="pointer-events-none absolute inset-0 grid grid-cols-4 grid-rows-3 gap-px p-px">
            {Array.from({ length: 12 }).map((_, idx) => {
              const rank = revealOrder.indexOf(idx)
              const open = rank < revealedBlocks
              return (
                <div
                  key={idx}
                  className={`rounded-lg transition-all duration-700 ease-out flex items-center justify-center ${
                    open
                      ? 'bg-transparent border border-transparent scale-95 opacity-0'
                      : 'bg-slate-950/92 border border-orange-400/25 backdrop-blur-xl opacity-100 scale-100 shadow-[inset_0_0_24px_rgba(251,146,60,0.08)]'
                  }`}
                >
                  {!open && (
                    <span className="text-orange-300/60 text-xs font-mono font-black">
                      #{idx + 1}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Top Left badges */}
      {!hideTopBadge ? (
        <div className={`absolute z-10 flex flex-wrap items-center gap-1.5 ${fullBleed ? 'top-16 left-3' : 'top-3 left-3'}`}>
          <span className="px-2.5 py-1 rounded-full bg-slate-950/80 border border-emerald-400/40 text-emerald-200 text-[10px] font-black inline-flex items-center gap-1 backdrop-blur-md">
            <ShieldCheck size={11} /> Foto Real Verificada
          </span>
          {isHistoricalMode && (
            <span className="px-2.5 py-1 rounded-full bg-amber-950/85 border border-amber-400/50 text-amber-200 text-[10px] font-black backdrop-blur-md">
              🕰️ Arquivo {historicalYear ? `~${historicalYear}` : 'Histórico'}
            </span>
          )}
          {isMysteryZoom && !isRevealed && (
            <span className="px-2.5 py-1 rounded-full bg-purple-950/85 border border-purple-400/50 text-purple-200 text-[10px] font-black backdrop-blur-md">
              🔍 Zoom {zoom.toFixed(1)}×
            </span>
          )}
          {superZoomUnlocked && (
            <span className="px-2.5 py-1 rounded-full bg-violet-600/85 border border-violet-300/60 text-white text-[10px] font-black shadow-lg">
              🔭 Lupa 4.5× Ativa
            </span>
          )}
          {isFragmented && (
            <span className="px-2.5 py-1 rounded-full bg-orange-950/88 border border-orange-400/55 text-orange-200 text-[10px] font-black tabular-nums backdrop-blur-md shadow-lg">
              🧩 {revealedBlocks}/12 blocos revelados
            </span>
          )}
        </div>
      ) : (isHistoricalMode || (isMysteryZoom && !isRevealed) || superZoomUnlocked || isFragmented) ? (
        <div className="absolute top-[var(--geo-below-compass-top,162px)] left-1/2 -translate-x-1/2 z-10 flex flex-wrap items-center justify-center gap-1.5 pointer-events-none">
          {isHistoricalMode && (
            <span className="px-2.5 py-1 rounded-full bg-amber-950/85 border border-amber-400/50 text-amber-200 text-[10px] font-black backdrop-blur-md">
              🕰️ Arquivo {historicalYear ? `~${historicalYear}` : 'Histórico'}
            </span>
          )}
          {isMysteryZoom && !isRevealed && (
            <span className="px-2.5 py-1 rounded-full bg-purple-950/85 border border-purple-400/50 text-purple-200 text-[10px] font-black backdrop-blur-md">
              🔍 Zoom {zoom.toFixed(1)}×
            </span>
          )}
          {superZoomUnlocked && (
            <span className="px-2.5 py-1 rounded-full bg-violet-600/85 border border-violet-300/60 text-white text-[10px] font-black shadow-lg">
              🔭 Lupa 4.5× Ativa
            </span>
          )}
          {isFragmented && (
            <span className="px-2.5 py-1 rounded-full bg-orange-950/88 border border-orange-400/55 text-orange-200 text-[10px] font-black tabular-nums backdrop-blur-md shadow-lg">
              🧩 {revealedBlocks}/12 blocos revelados
            </span>
          )}
        </div>
      ) : null}

      {/* Modern Animated Top Compass (fullBleed mode — omit real sunAzimuthDeg on synthetic 2D pan compass) */}
      {fullBleed && !isRevealed && (
        <GeoTopCompass
          initialHeadingDeg={0}
          ref={compassRef}
          sunAzimuthDeg={null}
          onSnapToNorth={handleSnapToNorth}
          topClassName={compassTopClass}
        />
      )}

      {/* Zoom Controls */}
      {!spectatorFollowLocked && (
      <div
        style={
          fullBleed
            ? { bottom: 'var(--geo-hud-bottom, max(0.875rem, env(safe-area-inset-bottom, 0px)))' }
            : undefined
        }
        onPointerDown={e => e.stopPropagation()}
        onDoubleClick={e => e.stopPropagation()}
        className={`absolute z-20 flex items-center gap-1 sm:gap-1.5 bg-slate-950/85 border border-white/15 rounded-2xl p-1 backdrop-blur-md shadow-xl ${
          fullBleed ? 'left-3 sm:left-4 h-11 sm:h-10' : 'bottom-3 right-3'
        }`}
      >
        {hasSecondaryImage && (secondaryUnlocked || isRevealed) && onToggleSecondary && (
          <button
            type="button"
            onClick={onToggleSecondary}
            className="px-2.5 sm:px-2 py-2 sm:py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 text-[10px] font-black inline-flex items-center gap-1 cursor-pointer"
            title="Alternar ângulo"
          >
            <Layers size={12} /> {useSecondary ? 'Foto 2' : 'Foto 1'}
          </button>
        )}
        <button
          type="button"
          onClick={() => zoomAtPoint(zoomRef.current - 0.5)}
          className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          aria-label="Reduzir zoom"
        >
          <Minus size={13} />
        </button>
        <span className="text-[10px] font-black text-slate-200 w-8 sm:w-9 text-center tabular-nums">
          {zoom.toFixed(1)}×
        </span>
        <button
          type="button"
          onClick={() => zoomAtPoint(zoomRef.current + 0.5)}
          className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          aria-label="Aumentar zoom"
        >
          <Plus size={13} />
        </button>
        <div className="hidden sm:flex items-center gap-0.5 pl-0.5 border-l border-white/15">
          {[1, 2, 3].map(preset => {
            const active = Math.abs(zoom - preset) < 0.15
            return (
              <button
                key={preset}
                type="button"
                onClick={() => zoomAtPoint(Math.max(minZoomRef.current, preset))}
                className={`px-1.5 h-7 rounded-lg text-[10px] font-black tabular-nums cursor-pointer transition-colors ${
                  active
                    ? 'bg-cyan-400/30 text-cyan-100 border border-cyan-300/50'
                    : 'bg-white/[0.06] hover:bg-white/15 text-slate-300 border border-transparent'
                }`}
                aria-label={`Zoom ${preset} vezes`}
              >
                {preset}×
              </button>
            )
          })}
        </div>
        <button
          type="button"
          onClick={() => {
            const minZ = minZoomRef.current
            setZoom(minZ)
            setPan({ x: 0, y: 0 })
          }}
          className="w-8 h-8 sm:w-7 sm:h-7 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          title="Ajustar à tela (0 / R)"
          aria-label="Ajustar à tela"
        >
          <RotateCcw size={12} />
        </button>
      </div>
      )}

      {/* Passado e Presente Slider */}
      {isRevealed && isHistoricalMode && hasHistoricalImage && (
        <div
          onPointerDown={e => e.stopPropagation()}
          className="absolute bottom-3 left-3 z-10 flex items-center gap-2 bg-slate-950/88 border border-amber-400/50 rounded-2xl px-3 py-1.5 backdrop-blur-md"
        >
          <span className="text-[10px] font-black text-amber-200">Presente</span>
          <input
            type="range"
            min={0}
            max={100}
            value={compareSlider}
            onChange={e => setCompareSlider(Number(e.target.value))}
            aria-label="Comparar foto histórica e atual"
            className="w-24 sm:w-36 accent-amber-400"
          />
          <span className="text-[10px] font-black text-amber-200">Passado</span>
        </div>
      )}

      {!isRevealed && !hideBottomHint && (
        <div className="hidden sm:flex absolute bottom-3 left-3 z-10 px-2.5 py-1 rounded-xl bg-slate-950/75 border border-white/10 text-[10px] font-semibold text-slate-300 items-center gap-1.5 backdrop-blur-md pointer-events-none">
          <Eye size={11} className="text-cyan-300" />
          <span>Analise placas, vegetação, clima e arquitetura</span>
          <Maximize2 size={10} className="text-slate-400" />
        </div>
      )}
    </div>
  )
})

'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import {
  Globe,
  LocateFixed,
  Map as MapIcon,
  Minus,
  Mountain,
  Plus,
  Satellite,
} from 'lucide-react'
import type {
  GeoContinent,
  GeoEventId,
  GeoMapProvider,
  GeoMatchRoundSummary,
  GeoRoundParticipantReveal,
} from '@/lib/impacto-play/geoguess/types'
import { formatDistanceKm } from '@/lib/impacto-play/geoguess/scoring'
import {
  type GeoMapVisualMode,
  ensureMapLibrePrewarmed,
  getCachedGeoMapStyle,
  getGeoMapStyleUrl,
} from '@/lib/impacto-play/geoguess/mapStyleCache'

const MAP_MODE_STORAGE_KEY = 'impacto_geo_map_mode'

const MAP_VISUAL_MODE_OPTIONS: Array<{
  id: GeoMapVisualMode
  label: string
  compactLabel: string
  title: string
}> = [
  { id: 'geoguessr', label: 'Mapa', compactLabel: 'Mapa', title: 'Mapa moderno detalhado' },
  { id: 'terrain', label: 'Relevo', compactLabel: 'Relevo', title: 'Mapa físico com relevo sombreado' },
  { id: 'satellite', label: 'Satélite', compactLabel: 'Sat.', title: 'Imagem de satélite com rótulos híbridos' },
]

const CROSSHAIR_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M12 2v7M12 15v7M2 12h7M15 12h7" stroke="#020617" stroke-width="3.2" stroke-linecap="round"/><path d="M12 2v7M12 15v7M2 12h7M15 12h7" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2" fill="#22d3ee" stroke="#020617" stroke-width="1"/></svg>'
)}") 12 12, crosshair`

function formatGeoCoords(lat: number, lng: number): string {
  const absLat = Math.abs(lat).toFixed(2).replace('.', ',')
  const absLng = Math.abs(lng).toFixed(2).replace('.', ',')
  const latHem = lat >= 0 ? 'N' : 'S'
  const lngHem = lng >= 0 ? 'L' : 'O'
  return `${absLat}° ${latHem} · ${absLng}° ${lngHem}`
}

function collapseAttribControl(container: HTMLElement | null): void {
  if (!container) return
  try {
    const attrib = container.querySelector('.maplibregl-ctrl-attrib')
    if (attrib) {
      attrib.classList.remove('maplibregl-compact-show')
      attrib.removeAttribute('open')
    }
  } catch {}
}

interface HintCircle {
  centerLat: number
  centerLng: number
  radiusKm: number
  tier: 'raio' | 'gps'
}

interface GhostDistanceRing {
  minKm: number
  maxKm: number | null
  label: string
  tier: 'ultra_hot' | 'hot' | 'warm' | 'medium' | 'cool' | 'cold' | 'far' | 'abyss'
  originLat: number
  originLng: number
}

interface GeoInteractiveMapProps {
  mapScope: 'world' | 'brazil'
  provider?: GeoMapProvider
  selectedPin: { lat: number; lng: number } | null
  secondPin?: { lat: number; lng: number } | null
  doubleGuessActive?: boolean
  onSelectPin: (lat: number, lng: number, slot: 1 | 2) => void
  disabled?: boolean
  eventId?: GeoEventId | null
  hintCircle?: HintCircle | null
  ghostDistance?: GhostDistanceRing | null
  radarContinent?: GeoContinent | null
  radarBounds?: [[number, number], [number, number]] | null
  compassDirection?: { deg: number; label: string } | null
  eliminatedContinents?: GeoContinent[]
  eliminatedBounds?: Array<{ continent: GeoContinent; bounds: [[number, number], [number, number]] }>
  eliminatedBrazilRegions?: string[]
  mapPowerPulse?: { color: string; label: string } | null
  revealTarget?: { lat: number; lng: number; name: string } | null
  revealParticipants?: GeoRoundParticipantReveal[]
  summaryRounds?: GeoMatchRoundSummary[]
  focusedRoundIndex?: number | null
  myPlayerId?: string
  compact?: boolean
  headerControls?: React.ReactNode
  teamPinProposal?: { playerName: string; lat: number; lng: number } | null
  teamPinProposals?: Array<{ playerId?: string; playerName: string; lat: number; lng: number }>
  markerEmoji?: string
  scopeBounds?: [[number, number], [number, number]] | null
  onReadyChange?: (ready: boolean) => void
  onCameraChange?: (cam: { center: [number, number]; zoom: number }) => void
  povRequestNonce?: number
  remoteCamera?: { center: [number, number]; zoom: number; ts: number } | null
  spectatorFollowLocked?: boolean
  className?: string
}

function makeCircleGeoJson(lat: number, lng: number, radiusKm: number, steps?: number) {
  const safeRadiusKm = Math.max(0.5, Math.min(16_000, radiusKm))
  const totalSteps = steps ?? (safeRadiusKm > 3000 ? 96 : 64)
  const coords: Array<[number, number]> = []
  const earth = 6371
  const latRad = (lat * Math.PI) / 180
  const lngRad = (lng * Math.PI) / 180
  const ang = safeRadiusKm / earth

  for (let i = 0; i <= totalSteps; i++) {
    const brng = (i / totalSteps) * Math.PI * 2
    const pLat = Math.asin(Math.sin(latRad) * Math.cos(ang) + Math.cos(latRad) * Math.sin(ang) * Math.cos(brng))
    const pLng =
      lngRad +
      Math.atan2(
        Math.sin(brng) * Math.sin(ang) * Math.cos(latRad),
        Math.cos(ang) - Math.sin(latRad) * Math.sin(pLat)
      )
    let degLng = (pLng * 180) / Math.PI
    // Normalize and unwrap continuously across the ±180° antimeridian to prevent horizontal streaks
    degLng = (((degLng + 180) % 360) + 360) % 360 - 180
    if (coords.length > 0) {
      const prevLng = coords[coords.length - 1][0]
      while (degLng - prevLng > 180) degLng -= 360
      while (degLng - prevLng < -180) degLng += 360
    }
    const degLat = Math.max(-85, Math.min(85, (pLat * 180) / Math.PI))
    coords.push([degLng, degLat])
  }

  // Ensure exact ring closure
  if (coords.length > 1) {
    coords[coords.length - 1] = [...coords[0]]
  }

  return {
    type: 'FeatureCollection' as const,
    features: [
      {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [coords],
        },
      },
    ],
  }
}

function buildRasterStyle(silent: boolean): maplibregl.StyleSpecification {
  const tiles = silent
    ? ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}']
    : ['https://tile.openstreetmap.org/{z}/{x}/{y}.png']

  return {
    version: 8,
    sources: {
      base: {
        type: 'raster',
        tiles,
        tileSize: 256,
        attribution: silent ? '© Esri • Natural Earth' : '© OpenStreetMap contributors',
      },
    },
    layers: [{ id: 'base-layer', type: 'raster', source: 'base' }],
  }
}

function buildCurvedArcCoordinates(
  from: [number, number],
  to: [number, number],
  steps = 64
): Array<[number, number]> {
  const [lon1Deg, lat1Deg] = from
  const [lon2Deg, lat2Deg] = to
  const toRad = (d: number) => (d * Math.PI) / 180
  const toDeg = (r: number) => (r * 180) / Math.PI

  const lat1 = toRad(Math.max(-85, Math.min(85, lat1Deg)))
  const lon1 = toRad(lon1Deg)
  const lat2 = toRad(Math.max(-85, Math.min(85, lat2Deg)))
  const lon2 = toRad(lon2Deg)

  const x1 = Math.cos(lat1) * Math.cos(lon1)
  const y1 = Math.cos(lat1) * Math.sin(lon1)
  const z1 = Math.sin(lat1)

  const x2 = Math.cos(lat2) * Math.cos(lon2)
  const y2 = Math.cos(lat2) * Math.sin(lon2)
  const z2 = Math.sin(lat2)

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2))
  const omega = Math.acos(dot)
  const coords: Array<[number, number]> = []

  // Short distances: subtle planar curve keeps local pins legible without overlapping
  if (omega < 0.008) {
    let dx = lon2Deg - lon1Deg
    if (dx > 180) dx -= 360
    if (dx < -180) dx += 360
    const dy = lat2Deg - lat1Deg
    const dist = Math.hypot(dx, dy)
    if (dist < 1e-6) return [from, [lon1Deg + dx, lat2Deg]]
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      coords.push([lon1Deg + dx * t, lat1Deg + dy * t])
    }
    return coords
  }

  // Spherical Great-Circle SLERP with continuous antimeridian unwrapping
  const sinOmega = Math.sin(omega)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const a = sinOmega > 1e-6 ? Math.sin((1 - t) * omega) / sinOmega : 1 - t
    const b = sinOmega > 1e-6 ? Math.sin(t * omega) / sinOmega : t
    const x = a * x1 + b * x2
    const y = a * y1 + b * y2
    const z = a * z1 + b * z2
    const lat = Math.max(-85, Math.min(85, toDeg(Math.atan2(z, Math.hypot(x, y)))))
    let lng = toDeg(Math.atan2(y, x))
    if (coords.length > 0) {
      const prevLng = coords[coords.length - 1][0]
      while (lng - prevLng > 180) lng -= 360
      while (lng - prevLng < -180) lng += 360
    }
    coords.push([lng, lat])
  }
  return coords
}

function sampleArcPoint(coords: Array<[number, number]>, t: number): [number, number] {
  if (coords.length === 0) return [0, 0]
  if (coords.length === 1) return coords[0]
  const clamped = Math.max(0, Math.min(1, t))
  const scaled = clamped * (coords.length - 1)
  const idx = Math.floor(scaled)
  const nextIdx = Math.min(coords.length - 1, idx + 1)
  const frac = scaled - idx
  const [x1, y1] = coords[idx]
  const [x2, y2] = coords[nextIdx]
  return [x1 + (x2 - x1) * frac, y1 + (y2 - y1) * frac]
}

function sliceArcAtProgress(
  coords: Array<[number, number]>,
  progress: number
): Array<[number, number]> {
  if (coords.length < 2 || progress <= 0.004) return []
  const clamped = Math.max(0, Math.min(1, progress))
  if (clamped >= 0.9999) return coords
  const scaled = clamped * (coords.length - 1)
  const idx = Math.floor(scaled)
  const out = coords.slice(0, idx + 1)
  const tip = sampleArcPoint(coords, clamped)
  const last = out[out.length - 1]
  if (!last || Math.hypot(tip[0] - last[0], tip[1] - last[1]) > 1e-7) {
    out.push(tip)
  }
  return out
}

function sliceArcWindow(
  coords: Array<[number, number]>,
  startT: number,
  endT: number
): Array<[number, number]> {
  if (coords.length < 2) return []
  const s = Math.max(0, Math.min(1, startT))
  const e = Math.max(0, Math.min(1, endT))
  if (e - s <= 0.004) return []
  const maxIdx = coords.length - 1
  const sScaled = s * maxIdx
  const eScaled = e * maxIdx
  const out: Array<[number, number]> = [sampleArcPoint(coords, s)]
  const firstInterior = Math.floor(sScaled) + 1
  const lastInterior = Math.ceil(eScaled) - 1
  for (let i = firstInterior; i <= lastInterior; i++) {
    if (i >= 0 && i <= maxIdx) {
      const pt = coords[i]
      const prev = out[out.length - 1]
      if (Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 1e-7) {
        out.push(pt)
      }
    }
  }
  const endPt = sampleArcPoint(coords, e)
  const last = out[out.length - 1]
  if (Math.hypot(endPt[0] - last[0], endPt[1] - last[1]) > 1e-7) {
    out.push(endPt)
  }
  return out
}

function hasDistinctEndpoints(coords: Array<[number, number]>): boolean {
  if (coords.length < 2) return false
  const first = coords[0]
  const last = coords[coords.length - 1]
  return Math.hypot(last[0] - first[0], last[1] - first[1]) > 1e-6
}

function getMarkerEmoji(markerId?: string, fallback = '📍'): string {
  if (markerId === 'marker_compass') return '🧭'
  if (markerId === 'marker_flag') return '🚩'
  if (markerId === 'marker_star') return '🌟'
  return fallback
}

function boundsToPolygonCoords(bounds: [[number, number], [number, number]]): Array<[number, number]> {
  const [[west, south], [east, north]] = bounds
  const safeWest = Math.max(-180, Math.min(180, west))
  const safeEast = Math.max(-180, Math.min(180, east))
  return [
    [safeWest, south],
    [safeEast, south],
    [safeEast, north],
    [safeWest, north],
    [safeWest, south],
  ]
}

function approxDistKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
}

function createMarkerRoot(zIndex: number, interactive = false): HTMLDivElement {
  const root = document.createElement('div')
  root.style.position = 'absolute'
  root.style.top = '0'
  root.style.left = '0'
  root.style.zIndex = String(zIndex)
  root.style.pointerEvents = interactive ? 'auto' : 'none'
  return root
}

function createGuessPinMarkerElement(
  emoji: string,
  accent: 'cyan' | 'fuchsia',
  badgeNum?: '1' | '2'
): HTMLDivElement {
  const root = createMarkerRoot(22, false)
  const inner = document.createElement('div')
  inner.className = 'relative flex flex-col items-center select-none'

  const headWrap = document.createElement('div')
  headWrap.className = 'relative flex items-center justify-center'

  const pulse = document.createElement('span')
  pulse.className =
    accent === 'fuchsia'
      ? 'absolute inset-0 rounded-full bg-fuchsia-400/55 animate-ping motion-reduce:animate-none'
      : 'absolute inset-0 rounded-full bg-cyan-400/55 animate-ping motion-reduce:animate-none'
  headWrap.appendChild(pulse)

  const head = document.createElement('div')
  head.className =
    accent === 'fuchsia'
      ? 'relative w-10 h-10 rounded-full bg-slate-950/92 border-2 border-white ring-2 ring-fuchsia-400 flex items-center justify-center text-lg leading-none shadow-[0_8px_24px_rgba(2,6,23,0.9),0_0_22px_rgba(232,121,249,0.7)]'
      : 'relative w-10 h-10 rounded-full bg-slate-950/92 border-2 border-white ring-2 ring-cyan-300 flex items-center justify-center text-lg leading-none shadow-[0_8px_24px_rgba(2,6,23,0.9),0_0_22px_rgba(34,211,238,0.7)]'
  head.textContent = emoji
  headWrap.appendChild(head)

  if (badgeNum) {
    const badge = document.createElement('span')
    badge.className =
      accent === 'fuchsia'
        ? 'absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-fuchsia-400 text-slate-950 text-[9px] font-black flex items-center justify-center border border-white shadow'
        : 'absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-black flex items-center justify-center border border-white shadow'
    badge.textContent = badgeNum
    headWrap.appendChild(badge)
  }

  inner.appendChild(headWrap)

  const stem = document.createElement('div')
  stem.className =
    accent === 'fuchsia'
      ? 'w-0.5 h-2.5 bg-fuchsia-200 shadow-[0_2px_6px_rgba(2,6,23,0.9)]'
      : 'w-0.5 h-2.5 bg-cyan-200 shadow-[0_2px_6px_rgba(2,6,23,0.9)]'
  inner.appendChild(stem)

  const dot = document.createElement('div')
  dot.className =
    accent === 'fuchsia'
      ? 'w-2.5 h-2.5 -mt-0.5 rounded-full bg-white border-2 border-fuchsia-400 shadow-[0_0_10px_rgba(232,121,249,0.95)]'
      : 'w-2.5 h-2.5 -mt-0.5 rounded-full bg-white border-2 border-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.95)]'
  inner.appendChild(dot)

  root.appendChild(inner)
  return root
}

export const GeoInteractiveMap: React.FC<GeoInteractiveMapProps> = React.memo(({
  mapScope,
  provider = 'openfreemap',
  selectedPin,
  secondPin = null,
  doubleGuessActive = false,
  onSelectPin,
  disabled = false,
  eventId = null,
  hintCircle = null,
  ghostDistance = null,
  radarContinent = null,
  radarBounds = null,
  compassDirection = null,
  eliminatedContinents = [],
  eliminatedBounds = [],
  eliminatedBrazilRegions = [],
  mapPowerPulse = null,
  revealTarget = null,
  revealParticipants = [],
  summaryRounds = [],
  focusedRoundIndex = null,
  myPlayerId,
  compact = false,
  headerControls,
  teamPinProposal = null,
  teamPinProposals = [],
  markerEmoji = '📍',
  scopeBounds = null,
  onReadyChange,
  onCameraChange,
  povRequestNonce = 0,
  remoteCamera = null,
  spectatorFollowLocked = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])
  const [activeSlot, setActiveSlot] = useState<1 | 2>(1)
  const [globeMode, setGlobeMode] = useState(false)
  const [visualMode, setVisualMode] = useState<GeoMapVisualMode>('geoguessr')
  const [mapInstanceReady, setMapInstanceReady] = useState(false)
  const [styleVersion, setStyleVersion] = useState(0)
  const [mapReady, setMapReady] = useState(false)
  const [fallback2d, setFallback2d] = useState(false)

  const isSilentMap = eventId === 'mapa_silencioso'
  const isBorderless = eventId === 'sem_fronteiras'

  const visualModeRef = useRef<GeoMapVisualMode>(visualMode)
  const appliedVisualModeRef = useRef<GeoMapVisualMode | null>(null)
  visualModeRef.current = visualMode

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(MAP_MODE_STORAGE_KEY)
      if (saved === 'terrain' || saved === 'satellite') {
        setVisualMode(saved)
      }
    } catch {}
  }, [])

  const handleSelectVisualMode = useCallback((next: GeoMapVisualMode) => {
    setVisualMode(next)
    try {
      window.localStorage.setItem(MAP_MODE_STORAGE_KEY, next)
    } catch {}
  }, [])

  const handleZoomIn = useCallback(() => {
    try {
      mapRef.current?.zoomIn({ duration: 200 })
    } catch {}
  }, [])

  const handleZoomOut = useCallback(() => {
    try {
      mapRef.current?.zoomOut({ duration: 200 })
    } catch {}
  }, [])

  const handleResetView = useCallback(() => {
    const map = mapRef.current
    if (!map) return
    try {
      if (scopeBounds) {
        map.fitBounds(scopeBounds, { padding: 24, maxZoom: 8, duration: 420 })
      } else {
        map.flyTo({
          center: mapScope === 'brazil' ? [-52.5, -14.8] : [-15, 18],
          zoom: mapScope === 'brazil' ? 3.5 : 1.5,
          duration: 420,
        })
      }
    } catch {}
  }, [mapScope, scopeBounds])

  const disabledRef = useRef(disabled)
  const doubleGuessActiveRef = useRef(doubleGuessActive)
  const activeSlotRef = useRef<1 | 2>(activeSlot)
  const selectedPinRef = useRef(selectedPin)
  const secondPinRef = useRef(secondPin)
  const teamPinProposalRef = useRef(teamPinProposal)
  const teamPinProposalsRef = useRef(teamPinProposals)
  const revealTargetRef = useRef(revealTarget)
  const revealParticipantsRef = useRef(revealParticipants)
  const summaryRoundsRef = useRef(summaryRounds)
  const lastCameraFitKeyRef = useRef('')
  const onSelectPinRef = useRef(onSelectPin)
  const onReadyChangeRef = useRef(onReadyChange)
  const onCameraChangeRef = useRef(onCameraChange)
  const spectatorFollowLockedRef = useRef(spectatorFollowLocked)
  const camEmitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const camLastEmitAtRef = useRef(0)
  const isSilentMapRef = useRef(isSilentMap)
  const isBorderlessRef = useRef(isBorderless)
  const origLayerVisRef = useRef<Map<string, 'visible' | 'none'>>(new Map())
  const applyingModifiersRef = useRef(false)

  disabledRef.current = disabled
  doubleGuessActiveRef.current = doubleGuessActive
  activeSlotRef.current = activeSlot
  selectedPinRef.current = selectedPin
  secondPinRef.current = secondPin
  teamPinProposalRef.current = teamPinProposal
  teamPinProposalsRef.current = teamPinProposals

  useEffect(() => {
    if (!doubleGuessActive && activeSlot !== 1) {
      setActiveSlot(1)
    }
  }, [doubleGuessActive, activeSlot])
  revealTargetRef.current = revealTarget
  revealParticipantsRef.current = revealParticipants
  summaryRoundsRef.current = summaryRounds
  onSelectPinRef.current = onSelectPin
  onReadyChangeRef.current = onReadyChange
  onCameraChangeRef.current = onCameraChange
  spectatorFollowLockedRef.current = spectatorFollowLocked
  isSilentMapRef.current = isSilentMap
  isBorderlessRef.current = isBorderless

  const applyLayerModifiers = (map: maplibregl.Map) => {
    if (applyingModifiersRef.current) return
    // Fast-path: nothing to hide and nothing previously modified to restore
    if (!isBorderlessRef.current && !isSilentMapRef.current && origLayerVisRef.current.size === 0) {
      return
    }
    const layers = map.getStyle()?.layers || []
    if (layers.length === 0) return

    applyingModifiersRef.current = true
    try {
      for (const layer of layers) {
        if (layer.id.startsWith('geo-')) continue
        const lid = layer.id.toLowerCase()
        const isBorder =
          lid.includes('boundary') ||
          lid.includes('border') ||
          lid.includes('admin') ||
          lid.includes('disputed')
        const isLabel = layer.type === 'symbol'
        if (!isBorder && !isLabel) continue

        if (!origLayerVisRef.current.has(layer.id)) {
          const currentVis = (layer.layout as any)?.visibility
          origLayerVisRef.current.set(layer.id, currentVis === 'none' ? 'none' : 'visible')
        }
        const origVis = origLayerVisRef.current.get(layer.id) || 'visible'
        const shouldHide = (isBorderlessRef.current && isBorder) || (isSilentMapRef.current && isLabel)
        const targetVis: 'visible' | 'none' = shouldHide ? 'none' : origVis

        try {
          const rawActual = map.getLayoutProperty(layer.id, 'visibility') as string | undefined
          const actualVis: 'visible' | 'none' = rawActual === 'none' ? 'none' : 'visible'
          if (actualVis !== targetVis) {
            map.setLayoutProperty(layer.id, 'visibility', targetVis)
          }
        } catch {}
      }
    } finally {
      applyingModifiersRef.current = false
    }
  }

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    onReadyChangeRef.current?.(false)
    origLayerVisRef.current.clear()
    lastCameraFitKeyRef.current = ''

    let map: maplibregl.Map | null = null
    let ro: ResizeObserver | null = null
    let hasFallenBackVector = false
    let hasFallenBack = false
    let loaded = false
    let readyNotified = false
    let cancelled = false
    let resizeRaf: number | null = null
    let resizeTimer: ReturnType<typeof setTimeout> | null = null
    let onMapContextLost: ((e: Event) => void) | null = null

    const notifyReady = () => {
      if (readyNotified || cancelled) return
      readyNotified = true
      setMapReady(true)
      onReadyChangeRef.current?.(true)
    }

    const initMap = async () => {
      try {
        maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')
        ensureMapLibrePrewarmed(maplibregl)

        let styleSpec: string | maplibregl.StyleSpecification
        const initialMode = visualModeRef.current
        if (provider === 'osm_raster') {
          styleSpec = buildRasterStyle(isSilentMapRef.current)
          appliedVisualModeRef.current = null
        } else {
          const cachedStyle = await getCachedGeoMapStyle(provider, initialMode)
          if (cancelled) return
          styleSpec = cachedStyle || getGeoMapStyleUrl(provider) || 'https://tiles.openfreemap.org/styles/liberty'
          appliedVisualModeRef.current = cachedStyle ? initialMode : null
        }

        if (cancelled) return
        map = new maplibregl.Map({
          container: el,
          style: styleSpec as any,
          center: mapScope === 'brazil' ? [-52.5, -14.8] : [-15, 18],
          zoom: mapScope === 'brazil' ? 3.5 : 1.5,
          attributionControl: { compact: true },
          validateStyle: false,
          fadeDuration: 80,
          cancelPendingTileRequestsWhileZooming: true,
          maxTileCacheZoomLevels: 6,
          refreshExpiredTiles: false,
          pitchWithRotate: false,
          touchPitch: false,
          renderWorldCopies: mapScope !== 'brazil',
          clickTolerance: 10,
        })
      } catch {
        if (!cancelled) {
          setFallback2d(true)
          onReadyChangeRef.current?.(true)
        }
        return
      }

      mapRef.current = map
      setMapInstanceReady(true)
      requestAnimationFrame(() => {
        try {
          map?.resize()
        } catch {}
      })
      map.addControl(new maplibregl.ScaleControl({ maxWidth: 88, unit: 'metric' }), 'bottom-left')
      collapseAttribControl(el)

      map.on('error', () => {
        if (!map || loaded) return
        // Tier 1: try distinct vector provider (Carto Voyager GL) first so borderless/silent events keep working
        if (!hasFallenBackVector && provider === 'openfreemap') {
          hasFallenBackVector = true
          const altVectorUrl = getGeoMapStyleUrl('carto_voyager')
          if (altVectorUrl) {
            try {
              map.setStyle(altVectorUrl)
              return
            } catch {}
          }
        }
        // Tier 2: last-resort raster fallback
        if (!hasFallenBack && provider !== 'osm_raster') {
          hasFallenBack = true
          try {
            map.setStyle(buildRasterStyle(isSilentMapRef.current))
          } catch {}
        }
      })

      onMapContextLost = (ev: Event) => {
        ev.preventDefault()
        if (!cancelled) {
          setFallback2d(true)
          onReadyChangeRef.current?.(true)
        }
      }
      try {
        map.getCanvas().addEventListener('webglcontextlost', onMapContextLost, false)
      } catch {}

      map.on('style.load', () => {
        origLayerVisRef.current.clear()
        if (map) applyLayerModifiers(map)
        collapseAttribControl(el)
        setStyleVersion(v => v + 1)
        notifyReady()
        requestAnimationFrame(() => {
          try {
            map?.resize()
          } catch {}
        })
      })

      map.on('load', () => {
        loaded = true
        if (map) applyLayerModifiers(map)
        collapseAttribControl(el)
        setStyleVersion(v => (v === 0 ? 1 : v))
        notifyReady()
      })

      if (map.isStyleLoaded()) {
        applyLayerModifiers(map)
        setStyleVersion(v => (v === 0 ? 1 : v))
        notifyReady()
      }

      const emitMapCam = (immediate = false) => {
        if (!map || spectatorFollowLockedRef.current || !onCameraChangeRef.current) return
        const flush = () => {
          if (!map) return
          try {
            const c = map.getCenter()
            camLastEmitAtRef.current = performance.now()
            onCameraChangeRef.current?.({
              center: [Number(c.lng.toFixed(4)), Number(c.lat.toFixed(4))],
              zoom: Number(map.getZoom().toFixed(2)),
            })
          } catch {}
        }
        if (immediate) {
          if (camEmitTimerRef.current) {
            clearTimeout(camEmitTimerRef.current)
            camEmitTimerRef.current = null
          }
          flush()
          return
        }
        const elapsed = performance.now() - camLastEmitAtRef.current
        if (elapsed >= 110) {
          if (camEmitTimerRef.current) {
            clearTimeout(camEmitTimerRef.current)
            camEmitTimerRef.current = null
          }
          flush()
        } else if (!camEmitTimerRef.current) {
          camEmitTimerRef.current = setTimeout(() => {
            camEmitTimerRef.current = null
            flush()
          }, 110 - elapsed)
        }
      }

      map.on('move', () => emitMapCam(false))
      map.on('moveend', () => emitMapCam(true))

      map.on('click', (e: maplibregl.MapMouseEvent) => {
        if (disabledRef.current) return
        const wrapped = e.lngLat.wrap()
        const lat = Number(Math.max(-85, Math.min(85, wrapped.lat)).toFixed(4))
        const lng = Number(Math.max(-180, Math.min(180, wrapped.lng)).toFixed(4))
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
        const isDouble = doubleGuessActiveRef.current
        const slot: 1 | 2 = isDouble ? activeSlotRef.current : 1
        onSelectPinRef.current(lat, lng, slot)
        // Auto-advance from Pin 1 to Pin 2 on first click in Palpite Duplo
        if (isDouble && slot === 1 && !selectedPinRef.current) {
          setActiveSlot(2)
        }
      })

      let lastW = el.clientWidth
      let lastH = el.clientHeight
      const runResize = () => {
        try {
          map?.resize()
        } catch {}
      }
      ro = new ResizeObserver(() => {
        const w = el.clientWidth
        const h = el.clientHeight
        if (w === lastW && h === lastH) return
        lastW = w
        lastH = h
        if (resizeRaf !== null) cancelAnimationFrame(resizeRaf)
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = null
          runResize()
        })
        if (resizeTimer) clearTimeout(resizeTimer)
        resizeTimer = setTimeout(() => {
          runResize()
        }, 180)
      })
      ro.observe(el)
    }

    void initMap()

    return () => {
      cancelled = true
      if (resizeTimer) clearTimeout(resizeTimer)
      if (resizeRaf !== null) cancelAnimationFrame(resizeRaf)
      if (camEmitTimerRef.current) {
        clearTimeout(camEmitTimerRef.current)
        camEmitTimerRef.current = null
      }
      ro?.disconnect()
      if (map && onMapContextLost) {
        try {
          map.getCanvas().removeEventListener('webglcontextlost', onMapContextLost, false)
        } catch {}
      }
      markersRef.current.forEach(m => m.remove())
      markersRef.current = []
      map?.remove()
      mapRef.current = null
      setMapInstanceReady(false)
      setStyleVersion(0)
      setMapReady(false)
      onReadyChangeRef.current?.(false)
    }
  }, [mapScope, provider])

  // Emit map camera immediately when requested by a newly joined spectator
  useEffect(() => {
    const map = mapRef.current
    if (!povRequestNonce || !map || !mapInstanceReady || spectatorFollowLocked) return
    try {
      const c = map.getCenter()
      onCameraChangeRef.current?.({
        center: [Number(c.lng.toFixed(4)), Number(c.lat.toFixed(4))],
        zoom: Number(map.getZoom().toFixed(2)),
      })
    } catch {}
  }, [povRequestNonce, mapInstanceReady, spectatorFollowLocked])

  // Smooth remote camera sync for spectators watching a human's minimap
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapInstanceReady || !spectatorFollowLocked || !remoteCamera || revealTarget) return
    try {
      const cur = map.getCenter()
      const curZ = map.getZoom()
      const [tLng, tLat] = remoteCamera.center
      if (!Number.isFinite(tLng) || !Number.isFinite(tLat) || !Number.isFinite(remoteCamera.zoom)) return
      const dLng = Math.abs(cur.lng - tLng)
      const dLat = Math.abs(cur.lat - tLat)
      const dZ = Math.abs(curZ - remoteCamera.zoom)
      if (dLng < 0.0005 && dLat < 0.0005 && dZ < 0.02) return
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      map.easeTo({
        center: [tLng, tLat],
        zoom: remoteCamera.zoom,
        duration: reduced ? 0 : 180,
        essential: true,
      })
    } catch {}
  }, [remoteCamera, spectatorFollowLocked, mapInstanceReady, revealTarget])

  // Dynamically toggle border/label visibility on event change WITHOUT recreating the map instance
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || styleVersion === 0) return
    if (provider === 'osm_raster') {
      try {
        map.setStyle(buildRasterStyle(isSilentMap))
      } catch {}
      return
    }
    applyLayerModifiers(map)
  }, [isSilentMap, isBorderless, provider, mapReady, styleVersion])

  // Switch visual cartography mode (Mapa / Relevo / Satélite) instantaneously using cached base style
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapInstanceReady || provider === 'osm_raster') return
    if (appliedVisualModeRef.current === visualMode) return
    let cancelled = false
    const runSwitch = async () => {
      try {
        const nextStyle = await getCachedGeoMapStyle(provider, visualMode)
        if (cancelled || !nextStyle || !mapRef.current) return
        appliedVisualModeRef.current = visualMode
        mapRef.current.setStyle(nextStyle)
      } catch {}
    }
    void runSwitch()
    return () => {
      cancelled = true
    }
  }, [visualMode, mapInstanceReady, provider])

  // Interactive high-contrast crosshair cursor when placing pins
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapInstanceReady) return
    try {
      map.getCanvas().style.cursor = disabled ? 'grab' : CROSSHAIR_CURSOR
    } catch {}
  }, [disabled, mapInstanceReady])

  // Toggle projection between flat Mercator and 3D Globe
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || styleVersion === 0) return
    try {
      ;(map as any).setProjection({ type: globeMode ? 'globe' : 'mercator' })
    } catch {}
  }, [globeMode, mapReady, styleVersion])

  // Render hint circle (Raio Geográfico / GPS Lendário) with dual halo ring
  const hintCircleKey = hintCircle
    ? `${hintCircle.centerLat}:${hintCircle.centerLng}:${hintCircle.radiusKm}:${hintCircle.tier}`
    : ''
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || styleVersion === 0 || !map.getStyle()) return
    const srcId = 'geo-hint-circle'
    const haloSrcId = 'geo-hint-circle-halo'
    const fillId = 'geo-hint-circle-fill'
    const haloLineId = 'geo-hint-circle-halo-line'
    const lineId = 'geo-hint-circle-line'

    try {
      if (map.getLayer(fillId)) map.removeLayer(fillId)
      if (map.getLayer(lineId)) map.removeLayer(lineId)
      if (map.getLayer(haloLineId)) map.removeLayer(haloLineId)
      if (map.getSource(srcId)) map.removeSource(srcId)
      if (map.getSource(haloSrcId)) map.removeSource(haloSrcId)

      if (!hintCircle) return
      const data = makeCircleGeoJson(hintCircle.centerLat, hintCircle.centerLng, hintCircle.radiusKm)
      const haloData = makeCircleGeoJson(hintCircle.centerLat, hintCircle.centerLng, hintCircle.radiusKm * 1.12)
      const color = hintCircle.tier === 'gps' ? '#facc15' : '#f59e0b'
      map.addSource(srcId, { type: 'geojson', data })
      map.addSource(haloSrcId, { type: 'geojson', data: haloData })
      map.addLayer({
        id: fillId,
        type: 'fill',
        source: srcId,
        paint: { 'fill-color': color, 'fill-opacity': hintCircle.tier === 'gps' ? 0.22 : 0.16 },
      })
      map.addLayer({
        id: haloLineId,
        type: 'line',
        source: haloSrcId,
        paint: { 'line-color': color, 'line-width': 5, 'line-opacity': 0.24, 'line-blur': 2 },
      })
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        paint: { 'line-color': color, 'line-width': 2.5, 'line-dasharray': [3, 2] },
      })
      map.flyTo({
        center: [hintCircle.centerLng, hintCircle.centerLat],
        zoom: hintCircle.tier === 'gps' ? 5.2 : 3.2,
        duration: 550,
      })
    } catch {}
  }, [hintCircleKey, mapReady, styleVersion])

  // Radar Continental focus + highlighted polygon
  const radarBoundsKey = useMemo(
    () => (radarBounds ? radarBounds.flat().join(',') : ''),
    [radarBounds]
  )
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || styleVersion === 0 || !map.getStyle()) return
    const srcId = 'geo-radar-poly'
    const fillId = 'geo-radar-poly-fill'
    const lineId = 'geo-radar-poly-line'
    try {
      if (map.getLayer(fillId)) map.removeLayer(fillId)
      if (map.getLayer(lineId)) map.removeLayer(lineId)
      if (map.getSource(srcId)) map.removeSource(srcId)

      if (!radarBounds || revealTarget) return
      map.addSource(srcId, {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Polygon', coordinates: [boundsToPolygonCoords(radarBounds)] },
            },
          ],
        },
      })
      map.addLayer({
        id: fillId,
        type: 'fill',
        source: srcId,
        paint: { 'fill-color': '#22d3ee', 'fill-opacity': 0.14 },
      })
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        paint: { 'line-color': '#22d3ee', 'line-width': 2.5, 'line-dasharray': [3, 2], 'line-opacity': 0.9 },
      })
      map.fitBounds(radarBounds, { padding: 36, duration: 550 })
    } catch {}
  }, [radarBoundsKey, mapReady, styleVersion, Boolean(revealTarget)])

  // Render Ghost Distance isotropic hollow rings (no directional cue!)
  const ghostKey = ghostDistance
    ? `${ghostDistance.originLat}:${ghostDistance.originLng}:${ghostDistance.minKm}:${ghostDistance.maxKm}`
    : ''
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || styleVersion === 0 || !map.getStyle()) return
    const outerSrc = 'geo-ghost-outer'
    const innerSrc = 'geo-ghost-inner'
    const outerLine = 'geo-ghost-outer-line'
    const innerLine = 'geo-ghost-inner-line'
    const outerFill = 'geo-ghost-outer-fill'

    try {
      if (map.getLayer(outerFill)) map.removeLayer(outerFill)
      if (map.getLayer(outerLine)) map.removeLayer(outerLine)
      if (map.getLayer(innerLine)) map.removeLayer(innerLine)
      if (map.getSource(outerSrc)) map.removeSource(outerSrc)
      if (map.getSource(innerSrc)) map.removeSource(innerSrc)

      if (!ghostDistance || revealTarget) return
      const effectiveOuterKm = ghostDistance.maxKm ?? Math.max(9500, ghostDistance.minKm + 1500)
      const outerGeo = makeCircleGeoJson(
        ghostDistance.originLat,
        ghostDistance.originLng,
        Math.min(18000, effectiveOuterKm)
      )
      map.addSource(outerSrc, { type: 'geojson', data: outerGeo })
      map.addLayer({
        id: outerFill,
        type: 'fill',
        source: outerSrc,
        paint: { 'fill-color': '#a78bfa', 'fill-opacity': 0.1 },
      })
      map.addLayer({
        id: outerLine,
        type: 'line',
        source: outerSrc,
        paint: {
          'line-color': '#c4b5fd',
          'line-width': 2.5,
          'line-dasharray': [4, 3],
          'line-opacity': 0.9,
        },
      })
      if (ghostDistance.minKm > 0) {
        const innerGeo = makeCircleGeoJson(
          ghostDistance.originLat,
          ghostDistance.originLng,
          Math.min(17500, ghostDistance.minKm)
        )
        map.addSource(innerSrc, { type: 'geojson', data: innerGeo })
        map.addLayer({
          id: innerLine,
          type: 'line',
          source: innerSrc,
          paint: {
            'line-color': '#a78bfa',
            'line-width': 2,
            'line-dasharray': [2, 2],
            'line-opacity': 0.78,
          },
        })
      }
      map.flyTo({
        center: [ghostDistance.originLng, ghostDistance.originLat],
        zoom:
          effectiveOuterKm <= 150
            ? 6.2
            : effectiveOuterKm <= 400
              ? 4.8
              : effectiveOuterKm <= 900
                ? 3.8
                : effectiveOuterKm <= 2000
                  ? 2.8
                  : 1.6,
        duration: 550,
      })
    } catch {}
  }, [ghostKey, mapReady, styleVersion, Boolean(revealTarget)])

  // Eliminador red shaded continent polygons
  const elimBoundsKey = useMemo(
    () =>
      eliminatedBounds && eliminatedBounds.length > 0
        ? eliminatedBounds.map(e => `${e.continent}:${e.bounds.flat().join(',')}`).join('|')
        : '',
    [eliminatedBounds]
  )
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || styleVersion === 0 || !map.getStyle()) return
    const srcId = 'geo-elim-polys'
    const fillId = 'geo-elim-polys-fill'
    const lineId = 'geo-elim-polys-line'
    try {
      if (map.getLayer(fillId)) map.removeLayer(fillId)
      if (map.getLayer(lineId)) map.removeLayer(lineId)
      if (map.getSource(srcId)) map.removeSource(srcId)

      if (!eliminatedBounds || eliminatedBounds.length === 0 || revealTarget) return
      map.addSource(srcId, {
        type: 'geojson',
        data: {
          type: 'FeatureCollection',
          features: eliminatedBounds.map(eb => ({
            type: 'Feature',
            properties: { continent: eb.continent },
            geometry: { type: 'Polygon', coordinates: [boundsToPolygonCoords(eb.bounds)] },
          })),
        },
      })
      map.addLayer({
        id: fillId,
        type: 'fill',
        source: srcId,
        paint: { 'fill-color': '#f43f5e', 'fill-opacity': 0.18 },
      })
      map.addLayer({
        id: lineId,
        type: 'line',
        source: srcId,
        paint: { 'line-color': '#fb7185', 'line-width': 1.8, 'line-dasharray': [2, 2], 'line-opacity': 0.78 },
      })
    } catch {}
  }, [elimBoundsKey, mapReady, styleVersion, Boolean(revealTarget)])

  // Initial focus on chosen country / region scope when not revealing
  const scopeBoundsKey = useMemo(
    () => (scopeBounds ? scopeBounds.flat().join(',') : ''),
    [scopeBounds]
  )
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapReady || !scopeBounds || revealTarget || summaryRounds.length > 0) return
    try {
      map.fitBounds(scopeBounds, { padding: 24, maxZoom: 8, duration: 0 })
    } catch {}
  }, [scopeBoundsKey, mapReady, Boolean(revealTarget), summaryRounds.length])

  const selectedPinKey = selectedPin ? `${selectedPin.lat}:${selectedPin.lng}` : ''
  const secondPinKey = secondPin ? `${secondPin.lat}:${secondPin.lng}` : ''
  const teamPinKey = teamPinProposals.length > 0
    ? teamPinProposals.map(tp => `${tp.playerId || tp.playerName}:${tp.lat}:${tp.lng}`).join('|')
    : teamPinProposal
      ? `${teamPinProposal.playerName}:${teamPinProposal.lat}:${teamPinProposal.lng}`
      : ''
  const revealTargetKey = revealTarget
    ? `${revealTarget.lat}:${revealTarget.lng}:${revealTarget.name}`
    : ''
  const revealParticipantsKey = useMemo(
    () =>
      revealParticipants
        .map(
          p =>
            `${p.playerId}:${p.lat}:${p.lng}:${p.secondLat}:${p.secondLng}:${p.distanceKm}:${p.timedOut}`
        )
        .join('|'),
    [revealParticipants]
  )
  const summaryRoundsKey = useMemo(
    () =>
      summaryRounds
        .map(
          r =>
            `${r.roundIndex}:${r.targetLat}:${r.targetLng}:${r.guessLat}:${r.guessLng}:${r.roundScore}:${r.timedOut}`
        )
        .join('|'),
    [summaryRounds]
  )

  // Effect A: DOM Markers & camera fit (depends only on mapInstanceReady so pins render immediately)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapInstanceReady) return

    const curSelectedPin = selectedPinRef.current
    const curSecondPin = secondPinRef.current
    const curTeamPinProposal = teamPinProposalRef.current
    const curTeamPinProposals = teamPinProposalsRef.current
    const curRevealTarget = revealTargetRef.current
    const curRevealParticipants = revealParticipantsRef.current
    const curSummaryRounds = summaryRoundsRef.current

    markersRef.current.forEach(m => m.remove())
    markersRef.current = []

    const containerEl = containerRef.current
    if (containerEl && containerEl.clientWidth > 0 && containerEl.clientHeight > 0) {
      try {
        map.resize()
      } catch {}
    }

    // Summary mode: all rounds of the match plotted at once
    if (curSummaryRounds.length > 0 && !curRevealTarget) {
      const hasFocus = focusedRoundIndex !== null && focusedRoundIndex !== undefined
      const bounds = new maplibregl.LngLatBounds()
      let hasBounds = false
      let focusedTargetCoord: [number, number] | null = null
      let focusedHasGuess = false

      for (const r of curSummaryRounds) {
        if (!Number.isFinite(r.targetLat) || !Number.isFinite(r.targetLng)) continue
        const idxLabel = String(r.roundIndex + 1)
        const isFocused = !hasFocus || r.roundIndex === focusedRoundIndex

        const targetRoot = createMarkerRoot(isFocused ? 20 : 12, true)
        const targetInner = document.createElement('div')
        targetInner.title = `Rodada ${idxLabel}: ${r.destinationName} (${r.country}) — ${r.roundScore.toLocaleString('pt-BR')} pts`
        targetInner.className = isFocused
          ? hasFocus
            ? 'geo-map-target-pulse w-8 h-8 rounded-full bg-emerald-400 text-slate-950 border-2 border-white text-xs font-black shadow-[0_0_24px_rgba(52,211,153,0.95)] flex items-center justify-center scale-110 transition-all'
            : 'w-7 h-7 rounded-full bg-emerald-400 text-slate-950 border-2 border-white text-[11px] font-black shadow-[0_0_18px_rgba(52,211,153,0.85)] flex items-center justify-center transition-all'
          : 'w-6 h-6 rounded-full bg-emerald-400/70 text-slate-950 border border-white/60 text-[10px] font-black opacity-40 scale-90 flex items-center justify-center transition-all'
        targetInner.textContent = idxLabel
        targetRoot.appendChild(targetInner)
        markersRef.current.push(
          new maplibregl.Marker({ element: targetRoot, anchor: 'center' })
            .setLngLat([r.targetLng, r.targetLat])
            .addTo(map)
        )

        if (!hasFocus || r.roundIndex === focusedRoundIndex) {
          bounds.extend([r.targetLng, r.targetLat])
          hasBounds = true
        }
        if (hasFocus && r.roundIndex === focusedRoundIndex) {
          focusedTargetCoord = [r.targetLng, r.targetLat]
        }

        if (!r.timedOut && r.guessLat !== null && r.guessLng !== null && Number.isFinite(r.guessLat) && Number.isFinite(r.guessLng)) {
          const guessRoot = createMarkerRoot(isFocused ? 18 : 10, true)
          const guessInner = document.createElement('div')
          guessInner.title = `Seu palpite R${idxLabel}: ${formatDistanceKm(r.distanceKm)}`
          guessInner.className = isFocused
            ? hasFocus
              ? 'w-7 h-7 rounded-full bg-cyan-300 text-slate-950 border-2 border-white text-[11px] font-black shadow-[0_0_20px_rgba(34,211,238,0.95)] flex items-center justify-center scale-110 transition-all'
              : 'w-6 h-6 rounded-full bg-cyan-400 text-slate-950 border-2 border-white text-[10px] font-black shadow-[0_0_14px_rgba(34,211,238,0.85)] flex items-center justify-center transition-all'
            : 'w-5 h-5 rounded-full bg-cyan-400/70 text-slate-950 border border-white/60 text-[9px] font-black opacity-40 scale-90 flex items-center justify-center transition-all'
          guessInner.textContent = idxLabel
          guessRoot.appendChild(guessInner)
          markersRef.current.push(
            new maplibregl.Marker({ element: guessRoot, anchor: 'center' })
              .setLngLat([r.guessLng, r.guessLat])
              .addTo(map)
          )

          if (!hasFocus || r.roundIndex === focusedRoundIndex) {
            bounds.extend([r.guessLng, r.guessLat])
            if (hasFocus && r.roundIndex === focusedRoundIndex) {
              focusedHasGuess = true
            }
          }
        }
      }

      const cameraKey = `summary:${summaryRoundsKey}:focus:${focusedRoundIndex ?? 'all'}`
      if (lastCameraFitKeyRef.current !== cameraKey) {
        lastCameraFitKeyRef.current = cameraKey
        if (hasFocus && focusedTargetCoord && !focusedHasGuess) {
          try {
            map.flyTo({ center: focusedTargetCoord, zoom: 5.2, duration: 850 })
          } catch {}
        } else if (hasBounds) {
          try {
            map.fitBounds(bounds, {
              padding: hasFocus ? 72 : 56,
              maxZoom: mapScope === 'brazil' ? (hasFocus ? 7 : 6) : hasFocus ? 6.5 : 5,
              duration: 900,
            })
          } catch {}
        }
      }
      return
    }

    // Selected player pins (high-contrast, pointer-events: none so user can click nearby to refine)
    if (
      curSelectedPin &&
      !curRevealTarget &&
      Number.isFinite(curSelectedPin.lat) &&
      Number.isFinite(curSelectedPin.lng)
    ) {
      const el = createGuessPinMarkerElement(markerEmoji, 'cyan', doubleGuessActive ? '1' : undefined)
      markersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([curSelectedPin.lng, curSelectedPin.lat])
          .addTo(map)
      )
    }

    if (
      curSecondPin &&
      !curRevealTarget &&
      Number.isFinite(curSecondPin.lat) &&
      Number.isFinite(curSecondPin.lng)
    ) {
      const el = createGuessPinMarkerElement('📍', 'fuchsia', '2')
      markersRef.current.push(
        new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([curSecondPin.lng, curSecondPin.lat])
          .addTo(map)
      )
    }

    const proposalsToRender =
      curTeamPinProposals.length > 0
        ? curTeamPinProposals
        : curTeamPinProposal
          ? [curTeamPinProposal]
          : []
    if (proposalsToRender.length > 0 && !curRevealTarget) {
      for (const prop of proposalsToRender) {
        if (!Number.isFinite(prop.lat) || !Number.isFinite(prop.lng)) continue
        const root = createMarkerRoot(18, false)
        const inner = document.createElement('div')
        inner.className = 'px-2 py-0.5 rounded-full bg-amber-500/95 text-slate-950 border border-white/60 text-[10px] font-black shadow-lg whitespace-nowrap'
        inner.textContent = `👥 ${prop.playerName}`
        root.appendChild(inner)
        markersRef.current.push(
          new maplibregl.Marker({ element: root, anchor: 'bottom' })
            .setLngLat([prop.lng, prop.lat])
            .addTo(map)
        )
      }
    }

    // Reveal mode: Target + All participants with non-obstructing anchors & midpoint telemetry pill
    if (
      curRevealTarget &&
      Number.isFinite(curRevealTarget.lat) &&
      Number.isFinite(curRevealTarget.lng)
    ) {
      const validParticipants = curRevealParticipants.filter(
        p =>
          !p.timedOut &&
          p.lat !== null &&
          p.lng !== null &&
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng)
      )

      const myValidEntry = myPlayerId
        ? validParticipants.find(p => p.playerId === myPlayerId) || null
        : null

      let heroParticipant: GeoRoundParticipantReveal | null = myValidEntry
      if (!heroParticipant && validParticipants.length > 0) {
        const humans = validParticipants.filter(p => !p.isBot)
        const pool = humans.length > 0 ? humans : validParticipants
        heroParticipant = pool.reduce((best, cur) => {
          const curBest =
            cur.secondLat !== null &&
            cur.secondLat !== undefined &&
            cur.secondLng !== null &&
            cur.secondLng !== undefined &&
            Number.isFinite(cur.secondLat) &&
            Number.isFinite(cur.secondLng)
              ? Math.min(
                  approxDistKm(cur.lat!, cur.lng!, curRevealTarget.lat, curRevealTarget.lng),
                  approxDistKm(cur.secondLat, cur.secondLng, curRevealTarget.lat, curRevealTarget.lng)
                )
              : approxDistKm(cur.lat!, cur.lng!, curRevealTarget.lat, curRevealTarget.lng)
          const bestDist =
            best.secondLat !== null &&
            best.secondLat !== undefined &&
            best.secondLng !== null &&
            best.secondLng !== undefined &&
            Number.isFinite(best.secondLat) &&
            Number.isFinite(best.secondLng)
              ? Math.min(
                  approxDistKm(best.lat!, best.lng!, curRevealTarget.lat, curRevealTarget.lng),
                  approxDistKm(best.secondLat, best.secondLng, curRevealTarget.lat, curRevealTarget.lng)
                )
              : approxDistKm(best.lat!, best.lng!, curRevealTarget.lat, curRevealTarget.lng)
          return curBest < bestDist ? cur : best
        })
      }

      let heroStartLng: number | null = null
      let heroStartLat: number | null = null
      let heroDistKm: number | null = null
      let heroAccent: 'cyan' | 'fuchsia' = 'cyan'
      let heroArcCoords: Array<[number, number]> | null = null

      if (heroParticipant) {
        const hasSecond =
          heroParticipant.secondLat !== null &&
          heroParticipant.secondLat !== undefined &&
          heroParticipant.secondLng !== null &&
          heroParticipant.secondLng !== undefined &&
          Number.isFinite(heroParticipant.secondLat) &&
          Number.isFinite(heroParticipant.secondLng)
        const d1 = approxDistKm(
          heroParticipant.lat!,
          heroParticipant.lng!,
          curRevealTarget.lat,
          curRevealTarget.lng
        )
        const d2 = hasSecond
          ? approxDistKm(
              heroParticipant.secondLat!,
              heroParticipant.secondLng!,
              curRevealTarget.lat,
              curRevealTarget.lng
            )
          : Infinity
        const bestIsSecond = hasSecond && d2 < d1
        heroStartLat = bestIsSecond ? heroParticipant.secondLat! : heroParticipant.lat!
        heroStartLng = bestIsSecond ? heroParticipant.secondLng! : heroParticipant.lng!
        heroDistKm = hasSecond
          ? bestIsSecond
            ? d2
            : d1
          : Number.isFinite(heroParticipant.distanceKm)
            ? heroParticipant.distanceKm
            : d1
        heroAccent = bestIsSecond ? 'fuchsia' : 'cyan'
        heroArcCoords = buildCurvedArcCoordinates(
          [heroStartLng, heroStartLat],
          [curRevealTarget.lng, curRevealTarget.lat],
          64
        )
      }

      // Place target pill and hero player pill on opposite vertical sides of their exact coordinates
      const targetIsNorth =
        heroStartLat === null ? true : curRevealTarget.lat >= heroStartLat
      const targetAnchor: 'bottom' | 'top' = targetIsNorth ? 'bottom' : 'top'
      const targetOffset: [number, number] = targetIsNorth ? [0, -12] : [0, 12]
      const heroAnchor: 'bottom' | 'top' = targetIsNorth ? 'top' : 'bottom'
      const heroOffset: [number, number] = targetIsNorth ? [0, 12] : [0, -12]

      const targetRoot = createMarkerRoot(24, false)
      const targetWrap = document.createElement('div')
      targetWrap.className = 'flex flex-col items-center'
      const targetInner = document.createElement('div')
      targetInner.className =
        'geo-map-target-pulse px-2.5 py-1 rounded-full bg-emerald-400 text-slate-950 border-2 border-white text-xs font-black shadow-[0_0_28px_rgba(52,211,153,0.95)] flex items-center gap-1 whitespace-nowrap'
      targetInner.textContent = `🏁 ${curRevealTarget.name}`
      const targetStem = document.createElement('span')
      targetStem.className = 'w-0.5 h-2 bg-emerald-300/90 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
      if (targetIsNorth) {
        targetWrap.appendChild(targetInner)
        targetWrap.appendChild(targetStem)
      } else {
        targetWrap.appendChild(targetStem)
        targetWrap.appendChild(targetInner)
      }
      targetRoot.appendChild(targetWrap)
      markersRef.current.push(
        new maplibregl.Marker({ element: targetRoot, anchor: targetAnchor, offset: targetOffset })
          .setLngLat([curRevealTarget.lng, curRevealTarget.lat])
          .addTo(map)
      )

      const bounds = new maplibregl.LngLatBounds(
        [curRevealTarget.lng, curRevealTarget.lat],
        [curRevealTarget.lng, curRevealTarget.lat]
      )
      let hasParticipantPoint = false

      for (const p of validParticipants) {
        hasParticipantPoint = true
        const isMe = Boolean(myPlayerId && p.playerId === myPlayerId)
        const isHero = Boolean(heroParticipant && p.playerId === heroParticipant.playerId)
        const hasSecond =
          p.secondLat !== null &&
          p.secondLat !== undefined &&
          p.secondLng !== null &&
          p.secondLng !== undefined &&
          Number.isFinite(p.secondLat) &&
          Number.isFinite(p.secondLng)
        const d1 = approxDistKm(p.lat!, p.lng!, curRevealTarget.lat, curRevealTarget.lng)
        const d2 = hasSecond
          ? approxDistKm(p.secondLat!, p.secondLng!, curRevealTarget.lat, curRevealTarget.lng)
          : Infinity
        const bestIsSecond = hasSecond && d2 < d1

        bounds.extend([p.lng!, p.lat!])
        const pIsPrimaryHero = isHero && !bestIsSecond
        const pRoot = createMarkerRoot(isMe ? 22 : isHero ? 21 : 16, false)
        const pWrap = document.createElement('div')
        pWrap.className = 'flex flex-col items-center'
        const pInner = document.createElement('div')
        pInner.className = isMe
          ? bestIsSecond
            ? 'px-2 py-0.5 rounded-full bg-slate-900/88 border border-cyan-400/50 text-[9px] font-bold text-cyan-200 opacity-85 flex items-center gap-1 whitespace-nowrap'
            : 'px-2.5 py-0.5 rounded-full bg-cyan-400 border-2 border-white text-[10px] font-black text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.9)] flex items-center gap-1 whitespace-nowrap'
          : isHero
            ? 'px-2.5 py-0.5 rounded-full bg-cyan-400 border-2 border-white text-[10px] font-black text-slate-950 shadow-[0_0_18px_rgba(34,211,238,0.8)] flex items-center gap-1 whitespace-nowrap'
            : 'px-2 py-0.5 rounded-full bg-slate-950/92 border border-white/40 text-[10px] font-black text-white shadow-lg flex items-center gap-1 whitespace-nowrap'
        pInner.textContent = isMe
          ? `${getMarkerEmoji(p.markerId)} ${hasSecond ? 'Pin 1' : 'Você'} · ${formatDistanceKm(hasSecond ? d1 : p.distanceKm)}`
          : `${getMarkerEmoji(p.markerId)} ${p.playerName.split(' ')[0]} · ${formatDistanceKm(p.distanceKm)}`

        if (pIsPrimaryHero) {
          const pStem = document.createElement('span')
          pStem.className = 'w-0.5 h-2 bg-cyan-300/90 shadow-[0_0_6px_rgba(34,211,238,0.8)]'
          if (heroAnchor === 'bottom') {
            pWrap.appendChild(pInner)
            pWrap.appendChild(pStem)
          } else {
            pWrap.appendChild(pStem)
            pWrap.appendChild(pInner)
          }
          pRoot.appendChild(pWrap)
          markersRef.current.push(
            new maplibregl.Marker({ element: pRoot, anchor: heroAnchor, offset: heroOffset })
              .setLngLat([p.lng!, p.lat!])
              .addTo(map)
          )
        } else {
          pRoot.appendChild(pInner)
          markersRef.current.push(
            new maplibregl.Marker({ element: pRoot, anchor: 'center' })
              .setLngLat([p.lng!, p.lat!])
              .addTo(map)
          )
        }

        if (hasSecond) {
          bounds.extend([p.secondLng!, p.secondLat!])
          const p2IsPrimaryHero = isHero && bestIsSecond
          const p2Root = createMarkerRoot(bestIsSecond ? 23 : 15, false)
          const p2Wrap = document.createElement('div')
          p2Wrap.className = 'flex flex-col items-center'
          const p2Inner = document.createElement('div')
          p2Inner.className = bestIsSecond
            ? 'px-2.5 py-0.5 rounded-full bg-fuchsia-400 border-2 border-white text-[10px] font-black text-slate-950 shadow-[0_0_20px_rgba(232,121,249,0.9)] flex items-center gap-1 whitespace-nowrap'
            : 'px-2 py-0.5 rounded-full bg-slate-900/88 border border-fuchsia-400/50 text-[9px] font-bold text-fuchsia-200 opacity-85 flex items-center gap-1 whitespace-nowrap'
          p2Inner.textContent = isMe
            ? `📍 Pin 2 · ${formatDistanceKm(d2)}`
            : `${p.playerName.split(' ')[0]} · Pin 2 · ${formatDistanceKm(d2)}`

          if (p2IsPrimaryHero) {
            const p2Stem = document.createElement('span')
            p2Stem.className = 'w-0.5 h-2 bg-fuchsia-300/90 shadow-[0_0_6px_rgba(232,121,249,0.8)]'
            if (heroAnchor === 'bottom') {
              p2Wrap.appendChild(p2Inner)
              p2Wrap.appendChild(p2Stem)
            } else {
              p2Wrap.appendChild(p2Stem)
              p2Wrap.appendChild(p2Inner)
            }
            p2Root.appendChild(p2Wrap)
            markersRef.current.push(
              new maplibregl.Marker({ element: p2Root, anchor: heroAnchor, offset: heroOffset })
                .setLngLat([p.secondLng!, p.secondLat!])
                .addTo(map)
            )
          } else {
            p2Root.appendChild(p2Inner)
            markersRef.current.push(
              new maplibregl.Marker({ element: p2Root, anchor: 'center' })
                .setLngLat([p.secondLng!, p.secondLat!])
                .addTo(map)
            )
          }
        }
      }

      // Midpoint distance telemetry pill along the hero curved arc
      if (heroArcCoords && heroStartLng !== null && heroStartLat !== null && heroDistKm !== null) {
        let wrappedDx = curRevealTarget.lng - heroStartLng
        if (wrappedDx > 180) wrappedDx -= 360
        if (wrappedDx < -180) wrappedDx += 360
        const spanDeg = Math.hypot(wrappedDx, curRevealTarget.lat - heroStartLat)
        const apexPt = sampleArcPoint(heroArcCoords, 0.5)
        bounds.extend([apexPt[0], apexPt[1]])

        if (spanDeg >= 0.08) {
          const midRoot = createMarkerRoot(19, false)
          const midPill = document.createElement('div')
          midPill.className =
            heroAccent === 'fuchsia'
              ? 'geo-route-pill-enter px-2.5 py-0.5 rounded-full bg-slate-950/90 border border-fuchsia-300/60 text-white text-[10px] font-black tabular-nums shadow-[0_8px_24px_rgba(2,6,23,0.85),0_0_18px_rgba(232,121,249,0.45)] backdrop-blur-md flex items-center gap-1.5 whitespace-nowrap'
              : 'geo-route-pill-enter px-2.5 py-0.5 rounded-full bg-slate-950/90 border border-cyan-300/55 text-white text-[10px] font-black tabular-nums shadow-[0_8px_24px_rgba(2,6,23,0.85),0_0_18px_rgba(34,211,238,0.45)] backdrop-blur-md flex items-center gap-1.5 whitespace-nowrap'

          const startDot = document.createElement('span')
          startDot.className =
            heroAccent === 'fuchsia'
              ? 'w-1.5 h-1.5 rounded-full bg-fuchsia-400 shadow-[0_0_6px_rgba(232,121,249,0.9)]'
              : 'w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.9)]'
          const distSpan = document.createElement('span')
          distSpan.textContent = formatDistanceKm(heroDistKm)
          const arrowSpan = document.createElement('span')
          arrowSpan.className = 'text-slate-400 text-[9px]'
          arrowSpan.textContent = '→'
          const endDot = document.createElement('span')
          endDot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]'

          midPill.appendChild(startDot)
          midPill.appendChild(distSpan)
          midPill.appendChild(arrowSpan)
          midPill.appendChild(endDot)
          midRoot.appendChild(midPill)

          markersRef.current.push(
            new maplibregl.Marker({ element: midRoot, anchor: 'center' })
              .setLngLat([apexPt[0], apexPt[1]])
              .addTo(map)
          )
        }
      }

      const cameraKey = `reveal:${revealTargetKey}:${revealParticipantsKey}`
      if (lastCameraFitKeyRef.current !== cameraKey) {
        lastCameraFitKeyRef.current = cameraKey
        try {
          if (!hasParticipantPoint) {
            map.flyTo({
              center: [curRevealTarget.lng, curRevealTarget.lat],
              zoom: mapScope === 'brazil' ? 6.2 : 5.2,
              padding: { top: 68, bottom: 96, left: 40, right: 40 },
              duration: 900,
            })
          } else {
            map.fitBounds(bounds, {
              padding: { top: 68, bottom: 96, left: 48, right: 48 },
              maxZoom: mapScope === 'brazil' ? 7 : 6,
              duration: 1000,
            })
          }
        } catch {}
      }
    } else {
      lastCameraFitKeyRef.current = ''
    }
  }, [selectedPinKey, secondPinKey, doubleGuessActive, teamPinKey, revealTargetKey, revealParticipantsKey, summaryRoundsKey, focusedRoundIndex, myPlayerId, mapInstanceReady, markerEmoji, mapScope])

  // Effect B: Ultra-modern multi-layer animated WebGL trajectory (re-runs on styleVersion change / fallback)
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapInstanceReady || styleVersion === 0 || !map.getStyle()) return

    const secondarySrcId = 'geo-reveal-routes'
    const heroSrcId = 'geo-reveal-hero-route'
    const pulseSrcId = 'geo-reveal-hero-pulse'
    const nodesSrcId = 'geo-reveal-nodes'
    const fxSrcId = 'geo-reveal-fx'

    const layerIds = [
      'geo-reveal-fx-spark-core',
      'geo-reveal-fx-spark-glow',
      'geo-reveal-fx-shockwave',
      'geo-reveal-nodes-ring',
      'geo-reveal-nodes-halo',
      'geo-reveal-hero-pulse-core',
      'geo-reveal-hero-pulse-glow',
      'geo-reveal-hero-filament',
      'geo-reveal-hero-core',
      'geo-reveal-hero-casing',
      'geo-reveal-hero-glow',
      'geo-reveal-hero-shadow',
      'geo-reveal-routes-layer',
      'geo-reveal-routes-glow',
      'geo-reveal-routes-casing',
    ]
    const sourceIds = [fxSrcId, nodesSrcId, pulseSrcId, heroSrcId, secondarySrcId]

    const clearRouteLayers = () => {
      try {
        for (const lid of layerIds) {
          if (map.getLayer(lid)) map.removeLayer(lid)
        }
        for (const sid of sourceIds) {
          if (map.getSource(sid)) map.removeSource(sid)
        }
      } catch {}
    }

    const curRevealTarget = revealTargetRef.current
    const curRevealParticipants = revealParticipantsRef.current
    const curSummaryRounds = summaryRoundsRef.current

    const secondaryFeatures: any[] = []
    const nodeFeatures: any[] = []
    let heroArcCoords: Array<[number, number]> | null = null
    let heroTargetCoord: [number, number] | null = null
    let heroStartColor = '#22d3ee'
    let heroMidColor = '#67e8f9'
    let heroStartGlow = '#06b6d4'
    let heroMidGlow = '#22d3ee'
    let modeKind: 'summary' | 'reveal' | 'none' = 'none'

    const emptyFc = { type: 'FeatureCollection' as const, features: [] as any[] }

    if (curSummaryRounds.length > 0 && !curRevealTarget) {
      modeKind = 'summary'
      const hasFocus = focusedRoundIndex !== null && focusedRoundIndex !== undefined
      for (const r of curSummaryRounds) {
        if (!Number.isFinite(r.targetLat) || !Number.isFinite(r.targetLng)) continue
        const isFocused = !hasFocus || r.roundIndex === focusedRoundIndex
        if (
          r.timedOut ||
          r.guessLat === null ||
          r.guessLng === null ||
          !Number.isFinite(r.guessLat) ||
          !Number.isFinite(r.guessLng)
        ) {
          continue
        }
        const rPct = Math.round((r.roundScore / Math.max(1, r.maxScore)) * 100)
        const arcColor = rPct >= 80 ? '#34d399' : rPct >= 45 ? '#22d3ee' : '#fb923c'
        const arcMidColor = rPct >= 80 ? '#6ee7b7' : rPct >= 45 ? '#67e8f9' : '#fdba74'
        const arcGlowColor = rPct >= 80 ? '#10b981' : rPct >= 45 ? '#06b6d4' : '#f97316'
        const arcCoords = buildCurvedArcCoordinates(
          [r.guessLng, r.guessLat],
          [r.targetLng, r.targetLat],
          64
        )

        if (hasFocus && isFocused && hasDistinctEndpoints(arcCoords)) {
          heroArcCoords = arcCoords
          heroTargetCoord = arcCoords[arcCoords.length - 1]
          heroStartColor = arcColor
          heroMidColor = arcMidColor
          heroStartGlow = arcGlowColor
          heroMidGlow = arcColor
          nodeFeatures.push(
            {
              type: 'Feature',
              properties: { color: arcColor, radius: 5.5, haloRadius: 15 },
              geometry: { type: 'Point', coordinates: arcCoords[0] },
            },
            {
              type: 'Feature',
              properties: { color: '#34d399', radius: 6.5, haloRadius: 18 },
              geometry: { type: 'Point', coordinates: arcCoords[arcCoords.length - 1] },
            }
          )
        } else {
          secondaryFeatures.push({
            type: 'Feature',
            properties: {
              color: arcColor,
              width: hasFocus ? 1.8 : 2.8,
              opacity: hasFocus ? 0.28 : 0.92,
              glowOpacity: hasFocus ? 0.08 : 0.26,
              casingWidth: hasFocus ? 4.0 : 5.6,
              casingOpacity: hasFocus ? 0.18 : 0.42,
            },
            geometry: {
              type: 'LineString',
              coordinates: arcCoords,
            },
          })
          if (!hasFocus) {
            nodeFeatures.push(
              {
                type: 'Feature',
                properties: { color: arcColor, radius: 4, haloRadius: 11 },
                geometry: { type: 'Point', coordinates: arcCoords[0] },
              },
              {
                type: 'Feature',
                properties: { color: '#34d399', radius: 4.5, haloRadius: 12 },
                geometry: { type: 'Point', coordinates: arcCoords[arcCoords.length - 1] },
              }
            )
          }
        }
      }
    } else if (
      curRevealTarget &&
      Number.isFinite(curRevealTarget.lat) &&
      Number.isFinite(curRevealTarget.lng)
    ) {
      modeKind = 'reveal'
      const validParticipants = curRevealParticipants.filter(
        p =>
          !p.timedOut &&
          p.lat !== null &&
          p.lng !== null &&
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng)
      )

      const myValidEntry = myPlayerId
        ? validParticipants.find(p => p.playerId === myPlayerId) || null
        : null

      let heroParticipant: GeoRoundParticipantReveal | null = myValidEntry
      if (!heroParticipant && validParticipants.length > 0) {
        const humans = validParticipants.filter(p => !p.isBot)
        const pool = humans.length > 0 ? humans : validParticipants
        heroParticipant = pool.reduce((best, cur) => {
          const curBest =
            cur.secondLat !== null &&
            cur.secondLat !== undefined &&
            cur.secondLng !== null &&
            cur.secondLng !== undefined &&
            Number.isFinite(cur.secondLat) &&
            Number.isFinite(cur.secondLng)
              ? Math.min(
                  approxDistKm(cur.lat!, cur.lng!, curRevealTarget.lat, curRevealTarget.lng),
                  approxDistKm(cur.secondLat, cur.secondLng, curRevealTarget.lat, curRevealTarget.lng)
                )
              : approxDistKm(cur.lat!, cur.lng!, curRevealTarget.lat, curRevealTarget.lng)
          const bestDist =
            best.secondLat !== null &&
            best.secondLat !== undefined &&
            best.secondLng !== null &&
            best.secondLng !== undefined &&
            Number.isFinite(best.secondLat) &&
            Number.isFinite(best.secondLng)
              ? Math.min(
                  approxDistKm(best.lat!, best.lng!, curRevealTarget.lat, curRevealTarget.lng),
                  approxDistKm(best.secondLat, best.secondLng, curRevealTarget.lat, curRevealTarget.lng)
                )
              : approxDistKm(best.lat!, best.lng!, curRevealTarget.lat, curRevealTarget.lng)
          return curBest < bestDist ? cur : best
        })
      }

      if (validParticipants.length > 0) {
        nodeFeatures.push({
          type: 'Feature',
          properties: { color: '#34d399', radius: 6.5, haloRadius: 19 },
          geometry: { type: 'Point', coordinates: [curRevealTarget.lng, curRevealTarget.lat] },
        })
      }

      for (const p of validParticipants) {
        const isHero = Boolean(heroParticipant && p.playerId === heroParticipant.playerId)
        const hasSecond =
          p.secondLat !== null &&
          p.secondLat !== undefined &&
          p.secondLng !== null &&
          p.secondLng !== undefined &&
          Number.isFinite(p.secondLat) &&
          Number.isFinite(p.secondLng)
        const d1 = approxDistKm(p.lat!, p.lng!, curRevealTarget.lat, curRevealTarget.lng)
        const d2 = hasSecond
          ? approxDistKm(p.secondLat!, p.secondLng!, curRevealTarget.lat, curRevealTarget.lng)
          : Infinity
        const bestIsSecond = hasSecond && d2 < d1

        const arc1 = buildCurvedArcCoordinates(
          [p.lng!, p.lat!],
          [curRevealTarget.lng, curRevealTarget.lat],
          64
        )
        if (isHero && !bestIsSecond && hasDistinctEndpoints(arc1)) {
          heroArcCoords = arc1
          heroTargetCoord = arc1[arc1.length - 1]
          heroStartColor = '#22d3ee'
          heroMidColor = '#67e8f9'
          heroStartGlow = '#06b6d4'
          heroMidGlow = '#22d3ee'
          nodeFeatures.push({
            type: 'Feature',
            properties: { color: '#22d3ee', radius: 5.5, haloRadius: 16 },
            geometry: { type: 'Point', coordinates: arc1[0] },
          })
        } else {
          const secColor = p.isBot ? '#94a3b8' : isHero ? '#64748b' : '#f472b6'
          secondaryFeatures.push({
            type: 'Feature',
            properties: {
              color: secColor,
              width: p.isBot ? 2.0 : 2.5,
              opacity: p.isBot ? 0.65 : isHero ? 0.6 : 0.9,
              glowOpacity: p.isBot ? 0.14 : 0.24,
              casingWidth: 5.2,
              casingOpacity: 0.4,
            },
            geometry: { type: 'LineString', coordinates: arc1 },
          })
          nodeFeatures.push({
            type: 'Feature',
            properties: { color: secColor, radius: 4, haloRadius: 11 },
            geometry: { type: 'Point', coordinates: arc1[0] },
          })
        }

        if (hasSecond) {
          const arc2 = buildCurvedArcCoordinates(
            [p.secondLng!, p.secondLat!],
            [curRevealTarget.lng, curRevealTarget.lat],
            64
          )
          if (isHero && bestIsSecond && hasDistinctEndpoints(arc2)) {
            heroArcCoords = arc2
            heroTargetCoord = arc2[arc2.length - 1]
            heroStartColor = '#e879f9'
            heroMidColor = '#f0abfc'
            heroStartGlow = '#d946ef'
            heroMidGlow = '#e879f9'
            nodeFeatures.push({
              type: 'Feature',
              properties: { color: '#e879f9', radius: 5.5, haloRadius: 16 },
              geometry: { type: 'Point', coordinates: arc2[0] },
            })
          } else {
            const sec2Color = bestIsSecond ? '#e879f9' : '#64748b'
            secondaryFeatures.push({
              type: 'Feature',
              properties: {
                color: sec2Color,
                width: 2.2,
                opacity: bestIsSecond ? 0.85 : 0.55,
                glowOpacity: bestIsSecond ? 0.24 : 0.12,
                casingWidth: 5.0,
                casingOpacity: 0.36,
              },
              geometry: { type: 'LineString', coordinates: arc2 },
            })
            nodeFeatures.push({
              type: 'Feature',
              properties: { color: sec2Color, radius: 4, haloRadius: 10 },
              geometry: { type: 'Point', coordinates: arc2[0] },
            })
          }
        }
      }
    }

    if (modeKind === 'none' || (secondaryFeatures.length === 0 && !heroArcCoords && nodeFeatures.length === 0)) {
      clearRouteLayers()
      return
    }

    let animRaf: number | null = null
    let cancelled = false

    const makeHeroGlowGradient = (): any => [
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      heroStartGlow,
      0.5,
      heroMidGlow,
      1,
      '#10b981',
    ]

    const makeHeroCoreGradient = (): any => [
      'interpolate',
      ['linear'],
      ['line-progress'],
      0,
      heroStartColor,
      0.5,
      heroMidColor,
      1,
      '#34d399',
    ]

    try {
      const secondaryFc = { type: 'FeatureCollection' as const, features: secondaryFeatures }
      const nodesFc = { type: 'FeatureCollection' as const, features: nodeFeatures }
      const hasAllLayers = layerIds.every(lid => Boolean(map.getLayer(lid))) && sourceIds.every(sid => Boolean(map.getSource(sid)))

      if (!hasAllLayers) {
        clearRouteLayers()
        map.addSource(secondarySrcId, { type: 'geojson', data: secondaryFc })
        map.addSource(heroSrcId, { type: 'geojson', lineMetrics: true, data: emptyFc })
        map.addSource(pulseSrcId, { type: 'geojson', lineMetrics: true, data: emptyFc })
        map.addSource(nodesSrcId, { type: 'geojson', data: nodesFc })
        map.addSource(fxSrcId, { type: 'geojson', data: emptyFc })

        // Secondary routes
        map.addLayer({
          id: 'geo-reveal-routes-casing',
          type: 'line',
          source: secondarySrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#020617',
            'line-width': ['get', 'casingWidth'],
            'line-opacity': ['get', 'casingOpacity'],
            'line-blur': 1.5,
          },
        })
        map.addLayer({
          id: 'geo-reveal-routes-glow',
          type: 'line',
          source: secondarySrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 9,
            'line-opacity': ['get', 'glowOpacity'],
            'line-blur': 4,
          },
        })
        map.addLayer({
          id: 'geo-reveal-routes-layer',
          type: 'line',
          source: secondarySrcId,
          paint: {
            'line-color': ['get', 'color'],
            'line-width': ['get', 'width'],
            'line-dasharray': [2.2, 1.8],
            'line-opacity': ['get', 'opacity'],
          },
        })

        // Hero trajectory beam (gradient, no dasharray)
        map.addLayer({
          id: 'geo-reveal-hero-shadow',
          type: 'line',
          source: heroSrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#020617',
            'line-width': 12,
            'line-opacity': 0.32,
            'line-blur': 5,
          },
        })
        map.addLayer({
          id: 'geo-reveal-hero-glow',
          type: 'line',
          source: heroSrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-width': 14,
            'line-blur': 6,
            'line-opacity': 0.48,
            'line-gradient': makeHeroGlowGradient(),
          },
        })
        map.addLayer({
          id: 'geo-reveal-hero-casing',
          type: 'line',
          source: heroSrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#020617',
            'line-width': 6.4,
            'line-opacity': 0.78,
          },
        })
        map.addLayer({
          id: 'geo-reveal-hero-core',
          type: 'line',
          source: heroSrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-width': 3.6,
            'line-opacity': 0.98,
            'line-gradient': makeHeroCoreGradient(),
          },
        })
        map.addLayer({
          id: 'geo-reveal-hero-filament',
          type: 'line',
          source: heroSrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-color': '#ffffff',
            'line-width': 1.1,
            'line-opacity': 0.68,
          },
        })

        // Animated traveling comet pulse
        map.addLayer({
          id: 'geo-reveal-hero-pulse-glow',
          type: 'line',
          source: pulseSrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-width': 10,
            'line-blur': 4,
            'line-gradient': [
              'interpolate',
              ['linear'],
              ['line-progress'],
              0,
              'rgba(255,255,255,0)',
              0.65,
              'rgba(103,232,249,0.85)',
              1,
              'rgba(255,255,255,0.98)',
            ],
          },
        })
        map.addLayer({
          id: 'geo-reveal-hero-pulse-core',
          type: 'line',
          source: pulseSrcId,
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: {
            'line-width': 3.8,
            'line-gradient': [
              'interpolate',
              ['linear'],
              ['line-progress'],
              0,
              'rgba(255,255,255,0)',
              0.7,
              'rgba(224,242,254,0.92)',
              1,
              'rgba(255,255,255,1)',
            ],
          },
        })

        // Exact WebGL anchor beacons
        map.addLayer({
          id: 'geo-reveal-nodes-halo',
          type: 'circle',
          source: nodesSrcId,
          paint: {
            'circle-radius': ['get', 'haloRadius'],
            'circle-color': ['get', 'color'],
            'circle-opacity': 0.36,
            'circle-blur': 0.65,
          },
        })
        map.addLayer({
          id: 'geo-reveal-nodes-ring',
          type: 'circle',
          source: nodesSrcId,
          paint: {
            'circle-radius': ['get', 'radius'],
            'circle-color': '#ffffff',
            'circle-stroke-width': 3,
            'circle-stroke-color': ['get', 'color'],
          },
        })

        // Animated leading spark & target impact shockwave
        map.addLayer({
          id: 'geo-reveal-fx-shockwave',
          type: 'circle',
          source: fxSrcId,
          filter: ['==', ['get', 'kind'], 'shockwave'],
          paint: {
            'circle-radius': ['get', 'radius'],
            'circle-color': 'rgba(52,211,153,0.12)',
            'circle-opacity': ['get', 'opacity'],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#34d399',
            'circle-stroke-opacity': ['get', 'opacity'],
          },
        })
        map.addLayer({
          id: 'geo-reveal-fx-spark-glow',
          type: 'circle',
          source: fxSrcId,
          filter: ['==', ['get', 'kind'], 'spark'],
          paint: {
            'circle-radius': 14,
            'circle-color': heroStartColor,
            'circle-opacity': ['get', 'opacity'],
            'circle-blur': 0.7,
          },
        })
        map.addLayer({
          id: 'geo-reveal-fx-spark-core',
          type: 'circle',
          source: fxSrcId,
          filter: ['==', ['get', 'kind'], 'spark'],
          paint: {
            'circle-radius': 4.5,
            'circle-color': '#ffffff',
            'circle-opacity': ['get', 'opacity'],
            'circle-stroke-width': 2,
            'circle-stroke-color': heroMidColor,
            'circle-stroke-opacity': ['get', 'opacity'],
          },
        })
      } else {
        ;(map.getSource(secondarySrcId) as maplibregl.GeoJSONSource).setData(secondaryFc)
        ;(map.getSource(nodesSrcId) as maplibregl.GeoJSONSource).setData(nodesFc)
        map.setPaintProperty('geo-reveal-hero-glow', 'line-gradient', makeHeroGlowGradient())
        map.setPaintProperty('geo-reveal-hero-core', 'line-gradient', makeHeroCoreGradient())
        map.setPaintProperty('geo-reveal-fx-spark-glow', 'circle-color', heroStartColor)
        map.setPaintProperty('geo-reveal-fx-spark-core', 'circle-stroke-color', heroMidColor)
      }

      const heroSrc = map.getSource(heroSrcId) as maplibregl.GeoJSONSource | undefined
      const pulseSrc = map.getSource(pulseSrcId) as maplibregl.GeoJSONSource | undefined
      const fxSrc = map.getSource(fxSrcId) as maplibregl.GeoJSONSource | undefined

      const makeLineFc = (coords: Array<[number, number]>) =>
        hasDistinctEndpoints(coords)
          ? {
              type: 'FeatureCollection' as const,
              features: [
                {
                  type: 'Feature' as const,
                  properties: {},
                  geometry: { type: 'LineString' as const, coordinates: coords },
                },
              ],
            }
          : emptyFc

      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

      if (!heroArcCoords || !hasDistinctEndpoints(heroArcCoords) || prefersReducedMotion) {
        heroSrc?.setData(heroArcCoords ? makeLineFc(heroArcCoords) : emptyFc)
        pulseSrc?.setData(emptyFc)
        fxSrc?.setData(emptyFc)
        return
      }

      const arc = heroArcCoords
      const targetPt = heroTargetCoord || arc[arc.length - 1]
      const startTime = performance.now()
      const drawDuration = 950
      const shockEnd = 1600
      const sweepPassDuration = 1300
      const totalDuration = 4200
      let lastFramePushAt = 0
      let heroArcFinalized = false

      const step = (now: number) => {
        if (cancelled || !map.getStyle()) return
        const elapsed = now - startTime
        // Throttle GeoJSON worker serialization to ~30fps (prevents Chromebook/mobile stutter)
        if (elapsed < totalDuration && now - lastFramePushAt < 32) {
          animRaf = requestAnimationFrame(step)
          return
        }
        lastFramePushAt = now

        try {
          if (elapsed < drawDuration) {
            const t = Math.max(0, Math.min(1, elapsed / drawDuration))
            const p = 1 - Math.pow(1 - t, 3)
            const partial = sliceArcAtProgress(arc, p)
            const pulseCoords = sliceArcWindow(arc, Math.max(0, p - 0.24), p)
            const sparkPt = sampleArcPoint(arc, p)
            heroSrc?.setData(makeLineFc(partial))
            pulseSrc?.setData(makeLineFc(pulseCoords))
            fxSrc?.setData({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { kind: 'spark', opacity: Math.min(1, 0.35 + t * 0.65) },
                  geometry: { type: 'Point', coordinates: sparkPt },
                },
              ],
            })
            animRaf = requestAnimationFrame(step)
          } else if (elapsed < shockEnd) {
            const u = Math.max(0, Math.min(1, (elapsed - drawDuration) / (shockEnd - drawDuration)))
            const easeOut = 1 - Math.pow(1 - u, 3)
            if (!heroArcFinalized) {
              heroArcFinalized = true
              heroSrc?.setData(makeLineFc(arc))
              pulseSrc?.setData(emptyFc)
            }
            fxSrc?.setData({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: {
                    kind: 'shockwave',
                    radius: 6 + easeOut * 30,
                    opacity: 0.92 * (1 - u),
                  },
                  geometry: { type: 'Point', coordinates: targetPt },
                },
              ],
            })
            animRaf = requestAnimationFrame(step)
          } else if (elapsed < totalDuration) {
            const passElapsed = (elapsed - shockEnd) % sweepPassDuration
            const rawT = passElapsed / sweepPassDuration
            const easedT = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2
            const windowStart = Math.max(0, easedT - 0.22)
            const pulseCoords = sliceArcWindow(arc, windowStart, easedT)
            const sparkPt = sampleArcPoint(arc, easedT)
            const fade = Math.sin(rawT * Math.PI)
            if (!heroArcFinalized) {
              heroArcFinalized = true
              heroSrc?.setData(makeLineFc(arc))
            }
            pulseSrc?.setData(makeLineFc(pulseCoords))
            fxSrc?.setData({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { kind: 'spark', opacity: 0.85 * fade },
                  geometry: { type: 'Point', coordinates: sparkPt },
                },
              ],
            })
            animRaf = requestAnimationFrame(step)
          } else {
            if (!heroArcFinalized) {
              heroArcFinalized = true
              heroSrc?.setData(makeLineFc(arc))
            }
            pulseSrc?.setData(emptyFc)
            fxSrc?.setData(emptyFc)
            animRaf = null
          }
        } catch {
          animRaf = null
        }
      }

      // Immediately draw initial frame and kick off animation
      heroSrc?.setData(emptyFc)
      pulseSrc?.setData(emptyFc)
      fxSrc?.setData(emptyFc)
      animRaf = requestAnimationFrame(step)
    } catch {}

    return () => {
      cancelled = true
      if (animRaf !== null) {
        cancelAnimationFrame(animRaf)
        animRaf = null
      }
    }
  }, [revealTargetKey, revealParticipantsKey, summaryRoundsKey, focusedRoundIndex, myPlayerId, mapInstanceReady, styleVersion])

  // Playable equirectangular SVG fallback when WebGL is unavailable
  if (fallback2d) {
    const pinX = selectedPin ? ((selectedPin.lng + 180) / 360) * 100 : null
    const pinY = selectedPin ? ((90 - selectedPin.lat) / 180) * 100 : null
    return (
      <div
        onClick={e => {
          if (disabled) return
          const rect = e.currentTarget.getBoundingClientRect()
          const x = (e.clientX - rect.left) / rect.width
          const y = (e.clientY - rect.top) / rect.height
          const lng = Number((x * 360 - 180).toFixed(4))
          const lat = Number((90 - y * 180).toFixed(4))
          onSelectPin(lat, lng, doubleGuessActive ? activeSlot : 1)
        }}
        className={`relative rounded-2xl overflow-hidden bg-[#072647] border border-cyan-400/30 cursor-crosshair select-none ${className}`}
      >
        <svg viewBox="0 0 360 180" preserveAspectRatio="none" className="w-full h-full block opacity-90" aria-hidden="true">
          <rect width="360" height="180" fill="#06284d" />
          {[30, 60, 90, 120, 150].map(y => (
            <line key={`lat-${y}`} x1="0" y1={y} x2="360" y2={y} stroke="rgba(56,189,248,0.16)" strokeWidth="0.6" />
          ))}
          {[60, 120, 180, 240, 300].map(x => (
            <line key={`lng-${x}`} x1={x} y1="0" x2={x} y2="180" stroke="rgba(56,189,248,0.16)" strokeWidth="0.6" />
          ))}
          <polygon points="102,80 118,79 130,89 145,96 142,104 138,113 128,123 118,131 113,145 106,142 107,128 109,108 99,95" fill="#10b981" fillOpacity="0.72" />
          <polygon points="14,25 40,20 70,19 98,25 120,38 112,46 104,55 99,65 90,61 83,64 85,71 92,72 88,74 76,71 63,58 55,42 42,32 24,30" fill="#0ea5e9" fillOpacity="0.72" />
          <polygon points="171,53 171,47 178,42 186,37 190,32 196,22 210,20 222,24 222,44 208,49 202,53 195,51 186,47 175,54" fill="#6366f1" fillOpacity="0.72" />
          <polygon points="163,75 167,62 174,54 190,53 205,58 213,59 223,78 231,78 221,94 220,106 213,116 205,124 198,124 192,106 189,86 180,85 170,83" fill="#f59e0b" fillOpacity="0.72" />
          <polygon points="208,49 222,48 222,24 248,19 285,16 320,18 352,25 324,36 314,48 306,55 301,66 288,78 283,88 275,74 266,68 257,82 248,66 235,68 224,76 215,59" fill="#f43f5e" fillOpacity="0.72" />
          <polygon points="294,112 309,104 322,101 333,116 330,127 318,125 296,124" fill="#06b6d4" fillOpacity="0.72" />
        </svg>
        {pinX !== null && pinY !== null && (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full text-lg leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]"
            style={{ left: `${pinX}%`, top: `${pinY}%` }}
          >
            {markerEmoji}
          </div>
        )}
        <div className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-slate-950/85 border border-cyan-400/35 text-[10px] font-black text-cyan-200">
          Mapa 2D Simplificado (clique para marcar)
        </div>
      </div>
    )
  }

  return (
    <div
      className={`geo-map-modern relative rounded-2xl overflow-hidden border bg-[#061224] transition-shadow duration-300 ${
        mapPowerPulse ? 'border-white/70' : 'border-white/15'
      } ${className}`}
      style={{
        ...(mapPowerPulse ? { boxShadow: `0 0 32px ${mapPowerPulse.color}99, inset 0 0 24px ${mapPowerPulse.color}44` } : {}),
        contain: 'layout style paint',
      }}
    >
      <div ref={containerRef} className="w-full h-full min-h-[260px]" />

      {/* Brief map power pulse badge */}
      {mapPowerPulse && !revealTarget && (
        <div
          className="pointer-events-none absolute inset-x-0 top-11 z-20 flex justify-center"
        >
          <span
            className="px-2.5 py-0.5 rounded-full bg-slate-950/92 border text-[10px] font-black text-white shadow-xl backdrop-blur-md"
            style={{ borderColor: mapPowerPulse.color, boxShadow: `0 0 18px ${mapPowerPulse.color}66` }}
          >
            {mapPowerPulse.label}
          </span>
        </div>
      )}

      {/* Controles flutuantes superiores (esquerda): headerControls + seletor visual + Globo */}
      <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-56px)] pointer-events-auto">
        {headerControls}
        {provider !== 'osm_raster' && (
          <div
            role="group"
            aria-label="Estilo do mapa"
            className="inline-flex items-center rounded-xl bg-slate-950/88 border border-white/15 p-0.5 shadow-[0_8px_24px_rgba(2,6,23,0.55)] backdrop-blur-md"
          >
            {MAP_VISUAL_MODE_OPTIONS.map(opt => {
              const active = visualMode === opt.id
              const Icon = opt.id === 'terrain' ? Mountain : opt.id === 'satellite' ? Satellite : MapIcon
              return (
                <button
                  key={opt.id}
                  type="button"
                  title={opt.title}
                  aria-pressed={active}
                  onClick={() => handleSelectVisualMode(opt.id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 sm:py-0.5 min-h-[30px] sm:min-h-[26px] rounded-[9px] text-[10.5px] sm:text-[10px] font-black transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-400 text-slate-950 shadow-sm'
                      : 'text-slate-200 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon size={11} className="shrink-0" aria-hidden="true" />
                  <span>{compact ? opt.compactLabel : opt.label}</span>
                </button>
              )
            })}
          </div>
        )}
        <button
          type="button"
          onClick={() => setGlobeMode(v => !v)}
          aria-pressed={globeMode}
          title={globeMode ? 'Voltar para mapa 2D' : 'Alternar para globo 3D'}
          className={`inline-flex items-center gap-1 px-2.5 py-1 min-h-[34px] sm:min-h-[30px] rounded-xl border text-[11px] sm:text-[10px] font-black shadow-[0_8px_24px_rgba(2,6,23,0.55)] backdrop-blur-md transition-colors cursor-pointer ${
            globeMode
              ? 'bg-cyan-400 text-slate-950 border-cyan-300'
              : 'bg-slate-950/88 hover:bg-slate-900 border-cyan-400/40 text-cyan-200'
          }`}
        >
          {globeMode ? (
            <>
              <MapIcon size={11} className="shrink-0" aria-hidden="true" />
              <span>2D</span>
            </>
          ) : (
            <>
              <Globe size={11} className="shrink-0" aria-hidden="true" />
              <span>Globo</span>
            </>
          )}
        </button>

        {!compact && isSilentMap && (
          <span className="px-2 py-1 rounded-xl bg-slate-900/90 border border-slate-400/45 text-[10px] font-black text-slate-200">
            🤫 Mapa Silencioso
          </span>
        )}
        {!compact && isBorderless && (
          <span className="px-2 py-1 rounded-xl bg-cyan-950/90 border border-cyan-400/45 text-[10px] font-black text-cyan-200">
            🗺️ Sem Fronteiras
          </span>
        )}
        {doubleGuessActive && !revealTarget && (
          <div className="inline-flex rounded-xl bg-slate-950/90 border border-fuchsia-400/45 p-0.5">
            <button
              type="button"
              onClick={() => setActiveSlot(1)}
              className={`px-3 py-1.5 sm:px-2 sm:py-0.5 rounded-lg text-[11px] sm:text-[10px] font-black cursor-pointer ${activeSlot === 1 ? 'bg-cyan-500 text-slate-950' : 'text-slate-300'}`}
            >
              Pin 1
            </button>
            <button
              type="button"
              onClick={() => setActiveSlot(2)}
              className={`px-3 py-1.5 sm:px-2 sm:py-0.5 rounded-lg text-[11px] sm:text-[10px] font-black cursor-pointer ${activeSlot === 2 ? 'bg-fuchsia-500 text-white' : 'text-slate-300'}`}
            >
              Pin 2
            </button>
          </div>
        )}
      </div>

      {/* Controles táticos superiores (direita): Zoom + / - / Recentralizar */}
      <div className="absolute top-2.5 right-2.5 z-10 flex flex-col rounded-xl bg-slate-950/88 border border-white/15 backdrop-blur-md shadow-[0_8px_24px_rgba(2,6,23,0.55)] overflow-hidden divide-y divide-white/10 pointer-events-auto">
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Aproximar mapa"
          title="Aproximar mapa"
          className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center text-slate-100 hover:text-cyan-300 hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
        >
          <Plus size={15} strokeWidth={2.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Afastar mapa"
          title="Afastar mapa"
          className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center text-slate-100 hover:text-cyan-300 hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
        >
          <Minus size={15} strokeWidth={2.5} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleResetView}
          aria-label="Centralizar mapa"
          title="Centralizar mapa"
          className="w-9 h-9 sm:w-8 sm:h-8 flex items-center justify-center text-slate-200 hover:text-cyan-300 hover:bg-white/10 active:bg-white/15 transition-colors cursor-pointer"
        >
          <LocateFixed size={14} strokeWidth={2.25} aria-hidden="true" />
        </button>
      </div>

      {/* Telemetria de coordenadas do pin selecionado (acima da escala métrica) */}
      {!revealTarget &&
        !compassDirection &&
        selectedPin &&
        Number.isFinite(selectedPin.lat) &&
        Number.isFinite(selectedPin.lng) && (
          <div className="pointer-events-none absolute bottom-9 left-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/88 border border-cyan-400/35 text-[10px] font-bold text-slate-100 tabular-nums shadow-[0_6px_18px_rgba(2,6,23,0.6)] backdrop-blur-md">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]" />
            <span>{formatGeoCoords(selectedPin.lat, selectedPin.lng)}</span>
          </div>
        )}

      {/* Eliminador crossed-out continents / Brazil regions */}
      {(eliminatedContinents.length > 0 || eliminatedBrazilRegions.length > 0) && !revealTarget && (
        <div
          className={`absolute ${
            mapPowerPulse ? 'top-[76px]' : 'top-11'
          } left-2.5 z-10 flex flex-wrap gap-1 max-w-[85%] pointer-events-none transition-all`}
        >
          {eliminatedContinents.map(c => (
            <span
              key={c}
              className="px-2 py-0.5 rounded-lg bg-rose-950/92 border border-rose-400/60 text-[10px] font-black text-rose-200 line-through opacity-90 shadow-lg"
            >
              ✕ {c}
            </span>
          ))}
          {eliminatedBrazilRegions.map(r => (
            <span
              key={r}
              className="px-2 py-0.5 rounded-lg bg-rose-950/92 border border-rose-400/60 text-[10px] font-black text-rose-200 line-through opacity-90 shadow-lg"
            >
              ✕ {r}
            </span>
          ))}
        </div>
      )}

      {/* Radar Continental / Expedição Continental pill */}
      {radarContinent && !revealTarget && (
        <div
          className={`absolute bottom-2.5 right-2.5 z-10 px-2.5 py-1 rounded-xl border text-[10px] font-black shadow-lg pointer-events-none ${
            eventId === 'expedicao_continental'
              ? 'bg-emerald-950/92 border-emerald-300/75 text-emerald-100'
              : 'bg-cyan-950/92 border-cyan-300/70 text-cyan-100'
          }`}
        >
          {eventId === 'expedicao_continental' ? `🧩 Expedição: ${radarContinent}` : `📡 ${radarContinent}`}
        </div>
      )}

      {/* Distância Fantasma pill (sem direção — positioned bottom-right to avoid overlapping Globo/Pin controls) */}
      {ghostDistance && !revealTarget && (
        <div className="absolute bottom-2.5 right-2.5 z-10 px-2.5 py-1 rounded-xl bg-violet-950/92 border border-violet-300/75 text-[10px] font-black text-violet-100 shadow-lg pointer-events-none">
          👻 {ghostDistance.label}
        </div>
      )}

      {/* Bússola Mágica animated dial */}
      {compassDirection && !revealTarget && (
        <div className="absolute bottom-2.5 left-2.5 z-10 px-2.5 py-1.5 rounded-2xl bg-slate-950/92 border border-sky-400/70 text-sky-100 text-[11px] font-black flex items-center gap-2 shadow-[0_0_24px_rgba(56,189,248,0.45)] backdrop-blur-md">
          <div className="relative w-7 h-7 rounded-full border border-sky-300/60 bg-sky-500/15 flex items-center justify-center shrink-0">
            <span
              className="inline-block w-0 h-0 border-l-[5px] border-r-[5px] border-b-[14px] border-l-transparent border-r-transparent border-b-sky-300 transition-transform duration-700"
              style={{ transform: `rotate(${compassDirection.deg}deg)` }}
            />
          </div>
          <div className="leading-tight">
            <div className="text-[9px] text-sky-300 uppercase tracking-wider">Bússola</div>
            <div className="text-[11px] font-black">{compassDirection.label}</div>
          </div>
        </div>
      )}
    </div>
  )
})

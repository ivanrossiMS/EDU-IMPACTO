'use client'

import type { GeoMapProvider } from '@/lib/impacto-play/geoguess/types'

export type GeoMapVisualMode = 'geoguessr' | 'terrain' | 'satellite'

const styleCache = new Map<string, any>()
const styleInFlight = new Map<string, Promise<any | null>>()
let prewarmed = false

const STYLE_URL_BY_PROVIDER: Partial<Record<GeoMapProvider, string>> = {
  openfreemap: 'https://tiles.openfreemap.org/styles/liberty',
  carto_voyager: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
}

const PT_LABEL_EXPR: any[] = [
  'coalesce',
  ['get', 'name:pt'],
  ['get', 'name:latin'],
  ['get', 'name_en'],
  ['get', 'name'],
]

const ROAD_LOCAL_LABEL_EXPR: any[] = [
  'coalesce',
  ['get', 'name:latin'],
  ['get', 'name'],
  ['get', 'name:pt'],
]

const AIRPORT_LABEL_EXPR: any[] = [
  'case',
  ['has', 'iata'],
  ['concat', PT_LABEL_EXPR, ' (', ['get', 'iata'], ')'],
  PT_LABEL_EXPR,
]

const PEAK_LABEL_EXPR: any[] = [
  'case',
  ['has', 'ele'],
  ['concat', PT_LABEL_EXPR, '\n', ['to-string', ['round', ['get', 'ele']]], ' m'],
  PT_LABEL_EXPR,
]

const SATELLITE_EXCLUDED_EXACT = new Set([
  'natural_earth',
  'park',
  'park_outline',
  'water',
  'aeroway_fill',
  'building',
  'building-3d',
  'road_area_pattern',
])

const PT_SYMBOL_SOURCE_LAYERS = new Set([
  'place',
  'water_name',
  'waterway',
  'poi',
  'aerodrome_label',
])

function cloneStyle(style: any): any {
  try {
    if (typeof structuredClone === 'function') return structuredClone(style)
  } catch {}
  return JSON.parse(JSON.stringify(style))
}

function isOpaqueSatelliteDropLayer(layer: any): boolean {
  const id = String(layer?.id || '')
  if (SATELLITE_EXCLUDED_EXACT.has(id)) return true
  if (id.startsWith('landuse_') || id.startsWith('landcover_')) return true
  if (id.startsWith('waterway_') && layer?.type !== 'symbol') return true
  return false
}

export function buildGeoModernMapStyle(
  rawStyle: any,
  mode: GeoMapVisualMode = 'geoguessr'
): any {
  if (!rawStyle || typeof rawStyle !== 'object' || !Array.isArray(rawStyle.layers)) {
    return rawStyle
  }

  const style = cloneStyle(rawStyle)
  const sources = (style.sources && typeof style.sources === 'object') ? style.sources : {}
  style.sources = sources

  const isSatellite = mode === 'satellite'
  const isTerrain = mode === 'terrain'
  const hasOpenMapTiles = Boolean(sources.openmaptiles)

  if (hasOpenMapTiles) {
    if (isTerrain) {
      sources.esri_shaded_relief = {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 13,
        attribution: '© Esri',
      }
    } else if (isSatellite) {
      sources.esri_world_imagery = {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Esri, Maxar, Earthstar Geographics',
      }
    }
  } else {
    // Non-OpenMapTiles fallback (e.g. Carto Voyager): gracefully inject raster underlay if requested
    if (isSatellite) {
      sources.esri_world_imagery = {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 18,
        attribution: '© Esri, Maxar, Earthstar Geographics',
      }
      const nextLayers: any[] = []
      let insertedBase = false
      for (const layer of style.layers) {
        if (layer.type === 'background') {
          layer.paint = { ...(layer.paint || {}), 'background-color': '#081426' }
          nextLayers.push(layer)
          nextLayers.push({
            id: 'esri-satellite-base',
            type: 'raster',
            source: 'esri_world_imagery',
            paint: { 'raster-opacity': 1, 'raster-contrast': 0.06, 'raster-saturation': 0.08 },
          })
          insertedBase = true
          continue
        }
        if (layer.type === 'fill' || layer.type === 'fill-extrusion') continue
        if (layer.type === 'symbol') {
          layer.paint = {
            ...(layer.paint || {}),
            'text-color': '#f8fafc',
            'text-halo-color': 'rgba(2,6,23,0.92)',
            'text-halo-width': 1.8,
          }
        }
        nextLayers.push(layer)
      }
      if (!insertedBase) {
        nextLayers.unshift({
          id: 'esri-satellite-base',
          type: 'raster',
          source: 'esri_world_imagery',
          paint: { 'raster-opacity': 1, 'raster-contrast': 0.06, 'raster-saturation': 0.08 },
        })
      }
      style.layers = nextLayers
      return style
    }
    if (isTerrain) {
      sources.esri_shaded_relief = {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        maxzoom: 13,
        attribution: '© Esri',
      }
      const nextLayers: any[] = []
      let insertedRelief = false
      for (const layer of style.layers) {
        nextLayers.push(layer)
        if (!insertedRelief && layer.type === 'background') {
          nextLayers.push({
            id: 'esri-relief-base',
            type: 'raster',
            source: 'esri_shaded_relief',
            paint: { 'raster-opacity': 0.52, 'raster-contrast': 0.14, 'raster-saturation': 0.12 },
          })
          insertedRelief = true
        }
      }
      if (!insertedRelief) {
        nextLayers.unshift({
          id: 'esri-relief-base',
          type: 'raster',
          source: 'esri_shaded_relief',
          paint: { 'raster-opacity': 0.52, 'raster-contrast': 0.14, 'raster-saturation': 0.12 },
        })
      }
      style.layers = nextLayers
      return style
    }
    return style
  }

  const nextLayers: any[] = []
  let insertedUnderlay = false
  let insertedPeak = false

  const buildPeakLayer = () => ({
    id: 'place_mountain_peak',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'mountain_peak',
    minzoom: isTerrain ? 6.5 : 8.2,
    layout: {
      'icon-image': 'triangle_stroked_11',
      'icon-size': 0.72,
      'text-field': PEAK_LABEL_EXPR,
      'text-font': ['Noto Sans Italic'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 7, 9.5, 11, 11.5],
      'text-anchor': 'top',
      'text-offset': [0, 0.5],
      'text-max-width': 7,
    },
    paint: {
      'text-color': isSatellite ? '#fde68a' : '#5c4033',
      'text-halo-color': isSatellite ? 'rgba(2,6,23,0.9)' : 'rgba(255,255,255,0.92)',
      'text-halo-width': 1.5,
      'text-halo-blur': 0.4,
    },
  })

  for (const layer of style.layers) {
    const id = String(layer?.id || '')
    const sl = String(layer?.['source-layer'] || '')

    if (isSatellite && isOpaqueSatelliteDropLayer(layer)) {
      continue
    }
    if (isTerrain && id === 'natural_earth') {
      continue
    }

    const paint = layer.paint && typeof layer.paint === 'object' ? { ...layer.paint } : {}
    const layout = layer.layout && typeof layer.layout === 'object' ? { ...layer.layout } : {}
    layer.paint = paint
    layer.layout = layout

    // Background & base raster underlays
    if (id === 'background' || layer.type === 'background') {
      paint['background-color'] = isSatellite ? '#081426' : isTerrain ? '#e9edf0' : '#f1f3f5'
      nextLayers.push(layer)
      if (!insertedUnderlay) {
        if (isSatellite) {
          nextLayers.push({
            id: 'esri-satellite-base',
            type: 'raster',
            source: 'esri_world_imagery',
            paint: { 'raster-opacity': 1, 'raster-contrast': 0.06, 'raster-saturation': 0.08, 'raster-fade-duration': 100 },
          })
          insertedUnderlay = true
        } else if (isTerrain) {
          nextLayers.push({
            id: 'esri-relief-base',
            type: 'raster',
            source: 'esri_shaded_relief',
            paint: { 'raster-opacity': 0.82, 'raster-contrast': 0.14, 'raster-saturation': 0.12, 'raster-fade-duration': 100 },
          })
          insertedUnderlay = true
        }
      }
      continue
    }

    if (id === 'natural_earth' && mode === 'geoguessr') {
      paint['raster-opacity'] = ['interpolate', ['linear'], ['zoom'], 0, 0.13, 5, 0.04, 6, 0]
      nextLayers.push(layer)
      continue
    }

    // Water & Landcover (geoguessr & terrain)
    if (id === 'water') {
      paint['fill-color'] = isTerrain ? '#7dbceb' : '#94ccf7'
      paint['fill-opacity'] = isTerrain ? 0.78 : 1
    } else if (id === 'waterway_river') {
      paint['line-color'] = '#7fbdf0'
      paint['line-width'] = ['interpolate', ['exponential', 1.2], ['zoom'], 6, 0.7, 11, 1.4, 20, 6]
      layer.minzoom = 6
    } else if (id === 'park') {
      paint['fill-color'] = '#c4ecc9'
      paint['fill-opacity'] = isTerrain ? 0.34 : 0.78
      paint['fill-outline-color'] = '#86d496'
    } else if (id === 'landcover_wood') {
      paint['fill-color'] = '#cdecd2'
      paint['fill-opacity'] = isTerrain ? 0.24 : 0.5
    } else if (id === 'landcover_grass') {
      paint['fill-color'] = '#dcf2de'
      paint['fill-opacity'] = isTerrain ? 0.2 : 0.45
    } else if (id === 'landcover_sand') {
      paint['fill-color'] = '#f5ebd1'
      paint['fill-opacity'] = isTerrain ? 0.28 : 0.72
    } else if (id === 'landcover_ice') {
      paint['fill-color'] = '#e6f3f8'
      paint['fill-opacity'] = isTerrain ? 0.45 : 0.9
    } else if (id === 'landuse_residential') {
      paint['fill-color'] = isTerrain
        ? ['interpolate', ['linear'], ['zoom'], 8, 'rgba(222,227,235,0.42)', 12, 'rgba(232,235,241,0.28)']
        : ['interpolate', ['linear'], ['zoom'], 8, 'rgba(222,227,235,0.78)', 12, 'rgba(232,235,241,0.58)']
    } else if (id === 'building') {
      paint['fill-color'] = '#dce2ea'
      paint['fill-outline-color'] = '#c5cedb'
    } else if (id === 'building-3d') {
      paint['fill-extrusion-color'] = '#dce2ea'
    }

    // Modern GeoGuessr / Google-style roads (and hybrid overlay in satellite)
    if (
      id === 'road_motorway' ||
      id === 'bridge_motorway' ||
      id === 'tunnel_motorway'
    ) {
      layer.minzoom = 4
      paint['line-color'] = isSatellite ? 'rgba(250,204,21,0.88)' : '#f7c948'
    } else if (
      id === 'road_motorway_casing' ||
      id === 'bridge_motorway_casing' ||
      id === 'tunnel_motorway_casing'
    ) {
      layer.minzoom = 4
      paint['line-color'] = isSatellite ? 'rgba(2,6,23,0.75)' : '#e59a24'
    } else if (id === 'road_trunk_primary' || id === 'bridge_trunk_primary') {
      paint['line-color'] = isSatellite ? 'rgba(253,224,138,0.78)' : '#fde28a'
    } else if (id === 'road_trunk_primary_casing' || id === 'bridge_trunk_primary_casing') {
      paint['line-color'] = isSatellite ? 'rgba(2,6,23,0.68)' : '#dfb15b'
    } else if (id === 'road_secondary_tertiary' || id === 'bridge_secondary_tertiary') {
      paint['line-color'] = isSatellite ? 'rgba(255,255,255,0.6)' : '#ffffff'
    } else if (id === 'road_secondary_tertiary_casing' || id === 'bridge_secondary_tertiary_casing') {
      paint['line-color'] = isSatellite ? 'rgba(2,6,23,0.55)' : '#cbd5e1'
    } else if (id === 'road_minor' || id === 'road_service_track' || id === 'bridge_street') {
      paint['line-color'] = isSatellite ? 'rgba(255,255,255,0.42)' : '#ffffff'
    } else if (
      id === 'road_minor_casing' ||
      id === 'road_service_track_casing' ||
      id === 'bridge_street_casing'
    ) {
      paint['line-color'] = isSatellite ? 'rgba(2,6,23,0.45)' : '#d8dee9'
    }

    // Crisp country & state/province borders
    if (id === 'boundary_2') {
      nextLayers.push({
        id: 'boundary_2_casing',
        type: 'line',
        source: layer.source || 'openmaptiles',
        'source-layer': 'boundary',
        ...(layer.filter ? { filter: cloneStyle(layer.filter) } : {}),
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': isSatellite ? 'rgba(2,6,23,0.82)' : 'rgba(255,255,255,0.78)',
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.72, 3, 0.9],
          'line-width': ['interpolate', ['linear'], ['zoom'], 0, 2.1, 3, 3.0, 6, 4.0, 12, 5.4],
        },
      })
      paint['line-color'] = isSatellite ? '#fde047' : '#475569'
      paint['line-opacity'] = ['interpolate', ['linear'], ['zoom'], 0, 0.82, 3, 0.96]
      paint['line-width'] = ['interpolate', ['linear'], ['zoom'], 0, 0.95, 3, 1.4, 6, 2.0, 12, 3.0]
      nextLayers.push(layer)
      continue
    } else if (id === 'boundary_3') {
      layer.minzoom = 3
      paint['line-color'] = isSatellite ? 'rgba(255,255,255,0.68)' : '#7b8798'
      paint['line-dasharray'] = [3, 2]
      paint['line-opacity'] = ['interpolate', ['linear'], ['zoom'], 3, 0.55, 5, 0.82, 8, 0.92]
      paint['line-width'] = ['interpolate', ['linear'], ['zoom'], 3, 0.75, 6, 1.15, 10, 1.8]
    } else if (id === 'boundary_disputed') {
      paint['line-color'] = isSatellite ? '#fcd34d' : '#64748b'
      paint['line-opacity'] = 0.85
    }

    // Insert mountain peaks right before label_other (or label_village fallback)
    if (!insertedPeak && (id === 'label_other' || id === 'label_village')) {
      nextLayers.push(buildPeakLayer())
      insertedPeak = true
    }

    // Symbol labels: Portuguese-first names, local road names, crisp halos & satellite legibility
    if (layer.type === 'symbol') {
      if (PT_SYMBOL_SOURCE_LAYERS.has(sl)) {
        layout['text-field'] = id === 'airport' ? AIRPORT_LABEL_EXPR : PT_LABEL_EXPR
      } else if (sl === 'transportation_name' && id.startsWith('highway-name-')) {
        layout['text-field'] = ROAD_LOCAL_LABEL_EXPR
        if (isSatellite) {
          paint['text-color'] = '#f8fafc'
          paint['text-halo-color'] = 'rgba(2,6,23,0.9)'
          paint['text-halo-width'] = 1.6
        }
      }

      if (id === 'label_country_1' || id === 'label_country_2' || id === 'label_country_3') {
        if (id === 'label_country_3') layer.minzoom = 1.5
        layout['text-font'] = ['Noto Sans Bold']
        layout['text-letter-spacing'] = 0.05
        paint['text-color'] = isSatellite ? '#ffffff' : '#1e293b'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.92)' : 'rgba(255,255,255,0.96)'
        paint['text-halo-width'] = isSatellite ? 2.1 : 1.8
        paint['text-halo-blur'] = 0.4
      } else if (id === 'label_state') {
        layer.minzoom = 3.2
        layer.maxzoom = 9.5
        layout['text-font'] = ['Noto Sans Bold']
        layout['text-transform'] = 'uppercase'
        layout['text-letter-spacing'] = 0.14
        layout['text-size'] = ['interpolate', ['linear'], ['zoom'], 3.2, 8.5, 5, 10.5, 8, 13.5]
        paint['text-color'] = isSatellite ? '#e2e8f0' : '#475569'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.9)' : 'rgba(255,255,255,0.94)'
        paint['text-halo-width'] = 1.6
        paint['text-halo-blur'] = 0.4
      } else if (id === 'label_city_capital') {
        layer.minzoom = 2.0
        layout['icon-image'] = ['step', ['zoom'], 'star_stroked_11', 9.5, '']
        layout['icon-size'] = 0.82
        layout['symbol-sort-key'] = 1
        layout['text-font'] = ['Noto Sans Bold']
        layout['text-size'] = [
          'interpolate',
          ['exponential', 1.2],
          ['zoom'],
          2,
          10.5,
          5,
          12.5,
          8,
          14.5,
          11,
          18,
        ]
        paint['text-color'] = isSatellite ? '#ffffff' : '#0f172a'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.94)' : 'rgba(255,255,255,0.96)'
        paint['text-halo-width'] = 1.9
        paint['text-halo-blur'] = 0.4
      } else if (id === 'label_city') {
        layer.minzoom = 2.6
        layout['icon-image'] = ['step', ['zoom'], 'circle_stroked_11', 9.5, '']
        layout['icon-size'] = 0.56
        layout['symbol-sort-key'] = ['coalesce', ['get', 'rank'], 10]
        layout['text-font'] = ['Noto Sans Regular']
        layout['text-size'] = [
          'interpolate',
          ['exponential', 1.2],
          ['zoom'],
          3,
          9.5,
          6,
          11.5,
          10,
          15,
        ]
        paint['text-color'] = isSatellite ? '#f8fafc' : '#1e293b'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.92)' : 'rgba(255,255,255,0.95)'
        paint['text-halo-width'] = 1.7
        paint['text-halo-blur'] = 0.4
      } else if (id === 'label_town') {
        layer.minzoom = 5.2
        layout['icon-image'] = ['step', ['zoom'], 'dot_9', 10, '']
        paint['text-color'] = isSatellite ? '#e2e8f0' : '#334155'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.9)' : 'rgba(255,255,255,0.92)'
        paint['text-halo-width'] = 1.5
        paint['text-halo-blur'] = 0.4
      } else if (id === 'label_village' || id === 'label_other') {
        paint['text-color'] = isSatellite ? '#e2e8f0' : '#334155'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.9)' : 'rgba(255,255,255,0.92)'
        paint['text-halo-width'] = 1.4
      } else if (
        id === 'water_name_point_label' ||
        id === 'water_name_line_label' ||
        id === 'waterway_line_label'
      ) {
        paint['text-color'] = isSatellite ? '#93c5fd' : '#1d5d9b'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.88)' : 'rgba(255,255,255,0.82)'
        paint['text-halo-width'] = 1.5
      } else if (id === 'highway-shield-non-us') {
        layer.minzoom = 6.2
      } else if (id === 'highway-shield-us-interstate') {
        layer.minzoom = 6.0
      } else if (id === 'road_shield_us') {
        layer.minzoom = 7.5
      } else if (id === 'airport') {
        layer.minzoom = 8.2
        paint['text-color'] = isSatellite ? '#93c5fd' : '#1d4ed8'
        paint['text-halo-color'] = isSatellite ? 'rgba(2,6,23,0.9)' : 'rgba(255,255,255,0.94)'
        paint['text-halo-width'] = 1.6
      } else if (id.startsWith('poi_') && isSatellite) {
        paint['text-color'] = '#f1f5f9'
        paint['text-halo-color'] = 'rgba(2,6,23,0.9)'
        paint['text-halo-width'] = 1.5
      }
    }

    nextLayers.push(layer)
  }

  if (!insertedUnderlay && (isSatellite || isTerrain)) {
    nextLayers.unshift(
      isSatellite
        ? {
            id: 'esri-satellite-base',
            type: 'raster',
            source: 'esri_world_imagery',
            paint: { 'raster-opacity': 1, 'raster-contrast': 0.06, 'raster-saturation': 0.08 },
          }
        : {
            id: 'esri-relief-base',
            type: 'raster',
            source: 'esri_shaded_relief',
            paint: { 'raster-opacity': 0.82, 'raster-contrast': 0.14, 'raster-saturation': 0.12 },
          }
    )
  }

  if (!insertedPeak) {
    nextLayers.push(buildPeakLayer())
  }

  style.layers = nextLayers
  return style
}

export function getGeoMapStyleUrl(provider: GeoMapProvider): string | null {
  return STYLE_URL_BY_PROVIDER[provider] ?? null
}

export function ensureMapLibrePrewarmed(maplibregl: typeof import('maplibre-gl')): void {
  if (typeof window === 'undefined') return
  try {
    maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs')
  } catch {}
  if (prewarmed) return
  prewarmed = true
  try {
    if (typeof maplibregl.prewarm === 'function') {
      maplibregl.prewarm()
    }
  } catch {
    prewarmed = false
  }
}

export async function getCachedGeoMapStyle(
  provider: GeoMapProvider,
  visualMode: GeoMapVisualMode = 'geoguessr'
): Promise<any | null> {
  const url = getGeoMapStyleUrl(provider)
  if (!url) return null

  const cached = styleCache.get(url)
  if (cached) return buildGeoModernMapStyle(cached, visualMode)

  let pending = styleInFlight.get(url)
  if (!pending) {
    pending = (async () => {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
      const timer = controller ? setTimeout(() => controller.abort(), 6000) : null
      try {
        const res = await fetch(url, {
          ...(controller ? { signal: controller.signal } : {}),
        })
        if (!res.ok) return null
        const json = await res.json()
        if (!json || typeof json !== 'object' || !Array.isArray(json.layers)) return null
        styleCache.set(url, json)
        return json
      } catch {
        return null
      } finally {
        if (timer) clearTimeout(timer)
        styleInFlight.delete(url)
      }
    })()
    styleInFlight.set(url, pending)
  }

  const resolved = await pending
  return resolved ? buildGeoModernMapStyle(resolved, visualMode) : null
}

const preconnectedOrigins = new Set<string>()

function ensureMapOriginPreconnect(origin: string): void {
  if (typeof document === 'undefined' || !origin || preconnectedOrigins.has(origin)) return
  preconnectedOrigins.add(origin)
  try {
    const dns = document.createElement('link')
    dns.rel = 'dns-prefetch'
    dns.href = origin
    document.head.appendChild(dns)

    const pc = document.createElement('link')
    pc.rel = 'preconnect'
    pc.href = origin
    pc.crossOrigin = 'anonymous'
    document.head.appendChild(pc)
  } catch {}
}

export function warmGeoMapResources(provider: GeoMapProvider = 'openfreemap'): void {
  if (typeof window === 'undefined') return
  const primaryOrigin =
    provider === 'carto_voyager'
      ? 'https://basemaps.cartocdn.com'
      : 'https://tiles.openfreemap.org'
  ensureMapOriginPreconnect(primaryOrigin)
  ensureMapOriginPreconnect('https://server.arcgisonline.com')
  void getCachedGeoMapStyle(provider)

  const runWorkerWarm = () => {
    void import('maplibre-gl')
      .then(mod => {
        ensureMapLibrePrewarmed(mod)
      })
      .catch(() => {})
  }

  if (typeof (window as any).requestIdleCallback === 'function') {
    ;(window as any).requestIdleCallback(runWorkerWarm, { timeout: 1500 })
  } else {
    setTimeout(runWorkerWarm, 200)
  }
}

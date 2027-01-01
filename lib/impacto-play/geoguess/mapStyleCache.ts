'use client'

import type { GeoMapProvider } from '@/lib/impacto-play/geoguess/types'

const styleCache = new Map<string, any>()
const styleInFlight = new Map<string, Promise<any | null>>()
let prewarmed = false

const STYLE_URL_BY_PROVIDER: Partial<Record<GeoMapProvider, string>> = {
  openfreemap: 'https://tiles.openfreemap.org/styles/liberty',
  carto_voyager: 'https://basemaps.cartocdn.com/gl/voyager-gl-style/style.json',
}

function cloneStyle(style: any): any {
  try {
    if (typeof structuredClone === 'function') return structuredClone(style)
  } catch {}
  return JSON.parse(JSON.stringify(style))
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

export async function getCachedGeoMapStyle(provider: GeoMapProvider): Promise<any | null> {
  const url = getGeoMapStyleUrl(provider)
  if (!url) return null

  const cached = styleCache.get(url)
  if (cached) return cloneStyle(cached)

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
  return resolved ? cloneStyle(resolved) : null
}

export function warmGeoMapResources(provider: GeoMapProvider = 'openfreemap'): void {
  if (typeof window === 'undefined') return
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

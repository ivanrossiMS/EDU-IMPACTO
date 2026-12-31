'use client'

import type { GeoTileGrid } from './panoTiling'

export interface GeoPanoramaBlobResult {
  blob: Blob
  servedQuality: 'sd' | 'hd'
  skipped: boolean
  tileGrid: GeoTileGrid | null
}

interface CachedPanoramaBlob {
  blob: Blob
  servedQuality: 'sd' | 'hd'
  tileGrid: GeoTileGrid | null
  expiresAt: number
}

interface InflightPanoFetchEntry {
  promise: Promise<GeoPanoramaBlobResult>
  controller: AbortController
  subscribers: number
  abortedBySubscribers: boolean
}

const MAX_CLIENT_PANO_CACHE = 8
const CLIENT_PANO_TTL_MS = 5 * 60_000

const panoBlobCache = new Map<string, CachedPanoramaBlob>()
const inflightPanoFetches = new Map<string, InflightPanoFetchEntry>()
const prewarmedTileUrls = new Set<string>()
const MAX_PREWARMED_TILE_URLS = 160

function pruneClientPanoCache(): void {
  const now = Date.now()
  for (const [k, v] of panoBlobCache.entries()) {
    if (now >= v.expiresAt) panoBlobCache.delete(k)
  }
  while (panoBlobCache.size > MAX_CLIENT_PANO_CACHE) {
    const oldest = panoBlobCache.keys().next().value
    if (!oldest) break
    panoBlobCache.delete(oldest)
  }
}

function parseTileGridHeaders(headers: Headers): GeoTileGrid | null {
  const rawCols = headers.get('X-Geo-Tile-Cols')
  const rawRows = headers.get('X-Geo-Tile-Rows')
  if (!rawCols || !rawRows) return null
  const cols = Number(rawCols)
  const rows = Number(rawRows)
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 2 || rows < 2 || cols > 32 || rows > 16) {
    return null
  }
  return { cols, rows }
}

export function fetchGeoPanoramaBlob(
  url: string,
  signal?: AbortSignal,
  fetcher?: typeof fetch
): Promise<GeoPanoramaBlobResult> {
  pruneClientPanoCache()
  const hit = panoBlobCache.get(url)
  if (hit && Date.now() < hit.expiresAt) {
    // Refresh LRU position
    panoBlobCache.delete(url)
    panoBlobCache.set(url, hit)
    return Promise.resolve({
      blob: hit.blob,
      servedQuality: hit.servedQuality,
      skipped: false,
      tileGrid: hit.tileGrid,
    })
  }

  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'))
  }

  let entry = inflightPanoFetches.get(url)
  if (!entry) {
    const controller = new AbortController()
    const doFetch = fetcher || fetch
    const newEntry: InflightPanoFetchEntry = {
      controller,
      subscribers: 0,
      abortedBySubscribers: false,
      promise: Promise.resolve({
        blob: new Blob(),
        servedQuality: 'sd',
        skipped: true,
        tileGrid: null,
      }),
    }
    newEntry.promise = (async (): Promise<GeoPanoramaBlobResult> => {
      const res = await doFetch(url, {
        credentials: 'same-origin',
        signal: controller.signal,
      })
      const tileGrid = parseTileGridHeaders(res.headers)
      if (res.status === 204) {
        return { blob: new Blob(), servedQuality: 'sd' as const, skipped: true, tileGrid }
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      const servedQuality: 'sd' | 'hd' =
        res.headers.get('X-Geo-Quality') === 'hd' ? 'hd' : 'sd'
      const blob = await res.blob()
      if (blob.size > 0 && blob.size <= 12 * 1024 * 1024) {
        pruneClientPanoCache()
        panoBlobCache.set(url, {
          blob,
          servedQuality,
          tileGrid,
          expiresAt: Date.now() + CLIENT_PANO_TTL_MS,
        })
      }
      return { blob, servedQuality, skipped: false, tileGrid }
    })().finally(() => {
      if (inflightPanoFetches.get(url) === newEntry) {
        inflightPanoFetches.delete(url)
      }
    })
    inflightPanoFetches.set(url, newEntry)
    entry = newEntry
  }

  entry.subscribers += 1
  let detached = false
  const detach = () => {
    if (detached) return
    detached = true
    entry!.subscribers = Math.max(0, entry!.subscribers - 1)
  }

  return new Promise<GeoPanoramaBlobResult>((resolve, reject) => {
    const onAbort = () => {
      detach()
      if (entry!.subscribers <= 0) {
        entry!.abortedBySubscribers = true
        if (inflightPanoFetches.get(url) === entry) {
          inflightPanoFetches.delete(url)
        }
        entry!.controller.abort()
      }
      reject(new DOMException('Aborted', 'AbortError'))
    }
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true })
    }
    entry!.promise.then(
      val => {
        if (signal) signal.removeEventListener('abort', onAbort)
        detach()
        resolve(val)
      },
      err => {
        if (signal) signal.removeEventListener('abort', onAbort)
        detach()
        reject(err)
      }
    )
  })
}

export function preloadGeoPanoramaBlob(url: string, signal?: AbortSignal): Promise<void> {
  if (!url || (typeof window === 'undefined' && typeof fetch === 'undefined')) {
    return Promise.resolve()
  }
  return fetchGeoPanoramaBlob(url, signal)
    .then(() => undefined)
    .catch(() => undefined)
}

/**
 * Warms a single tile into the browser HTTP cache without keeping blobs in JS heap.
 */
export function prewarmTileUrl(url: string, signal?: AbortSignal): Promise<void> {
  if (!url || typeof fetch === 'undefined' || prewarmedTileUrls.has(url)) {
    return Promise.resolve()
  }
  if (signal?.aborted) return Promise.resolve()
  if (prewarmedTileUrls.size >= MAX_PREWARMED_TILE_URLS) {
    const oldest = prewarmedTileUrls.values().next().value
    if (oldest) prewarmedTileUrls.delete(oldest)
  }
  prewarmedTileUrls.add(url)
  const init: RequestInit & { priority?: 'low' | 'high' | 'auto' } = {
    credentials: 'same-origin',
    priority: 'low',
    signal,
  }
  return fetch(url, init)
    .then(res => {
      if (!res.ok) {
        prewarmedTileUrls.delete(url)
        return
      }
      return res.arrayBuffer().then(() => undefined)
    })
    .catch(() => {
      prewarmedTileUrls.delete(url)
    })
}

export function clearGeoClientMediaCache(): void {
  for (const entry of inflightPanoFetches.values()) {
    entry.controller.abort()
  }
  panoBlobCache.clear()
  inflightPanoFetches.clear()
  prewarmedTileUrls.clear()
}

'use client'

import type { GeoTileGrid } from './panoTiling'

export type GeoFetchPriority = 'high' | 'auto' | 'low'

export interface GeoPanoramaBlobResult {
  blob: Blob
  servedQuality: 'sd' | 'hd'
  skipped: boolean
  tileGrid: GeoTileGrid | null
}

export interface GeoTileBlobResult {
  blob: Blob
  headers: Headers
  skipped: boolean
}

interface CachedPanoramaBlob {
  blob: Blob
  servedQuality: 'sd' | 'hd'
  tileGrid: GeoTileGrid | null
  expiresAt: number
}

interface CachedTileBlob {
  blob: Blob
  headers: Headers
  expiresAt: number
}

interface InflightEntry<T> {
  promise: Promise<T>
  controller: AbortController
  subscribers: number
  abortedBySubscribers: boolean
}

const MAX_CLIENT_PANO_CACHE = 16
const CLIENT_PANO_TTL_MS = 5 * 60_000

const MAX_CLIENT_TILE_CACHE = 96
const MAX_CLIENT_TILE_BYTES = 12 * 1024 * 1024
const MAX_CLIENT_TILE_ITEM_BYTES = 2 * 1024 * 1024
const CLIENT_TILE_TTL_MS = 5 * 60_000

const panoBlobCache = new Map<string, CachedPanoramaBlob>()
const inflightPanoFetches = new Map<string, InflightEntry<GeoPanoramaBlobResult>>()

const tileBlobCache = new Map<string, CachedTileBlob>()
let tileBlobCacheBytes = 0
const inflightTileFetches = new Map<string, InflightEntry<GeoTileBlobResult>>()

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

function evictTileBlobKey(key: string): void {
  const existing = tileBlobCache.get(key)
  if (!existing) return
  tileBlobCache.delete(key)
  tileBlobCacheBytes = Math.max(0, tileBlobCacheBytes - existing.blob.size)
}

function pruneClientTileCache(): void {
  const now = Date.now()
  for (const [k, v] of tileBlobCache.entries()) {
    if (now >= v.expiresAt) evictTileBlobKey(k)
  }
  while (tileBlobCache.size > MAX_CLIENT_TILE_CACHE || tileBlobCacheBytes > MAX_CLIENT_TILE_BYTES) {
    const oldest = tileBlobCache.keys().next().value
    if (!oldest) break
    evictTileBlobKey(oldest)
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

function cloneTileHeaders(headers: Headers): Headers {
  const cloned = new Headers()
  const tile = headers.get('X-Geo-Tile')
  const contentType = headers.get('Content-Type')
  const quality = headers.get('X-Geo-Quality')
  if (tile) cloned.set('X-Geo-Tile', tile)
  if (contentType) cloned.set('Content-Type', contentType)
  if (quality) cloned.set('X-Geo-Quality', quality)
  return cloned
}

function subscribeToInflight<T>(
  map: Map<string, InflightEntry<T>>,
  url: string,
  entry: InflightEntry<T>,
  signal?: AbortSignal
): Promise<T> {
  entry.subscribers += 1
  let detached = false
  const detach = () => {
    if (detached) return
    detached = true
    entry.subscribers = Math.max(0, entry.subscribers - 1)
  }

  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      detach()
      if (entry.subscribers <= 0) {
        entry.abortedBySubscribers = true
        if (map.get(url) === entry) {
          map.delete(url)
        }
        entry.controller.abort()
      }
      reject(new DOMException('Aborted', 'AbortError'))
    }
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true })
    }
    entry.promise.then(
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

export function fetchGeoPanoramaBlob(
  url: string,
  signal?: AbortSignal,
  fetcher?: typeof fetch,
  opts?: { priority?: GeoFetchPriority }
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
    const newEntry: InflightEntry<GeoPanoramaBlobResult> = {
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
      const init: RequestInit & { priority?: GeoFetchPriority } = {
        credentials: 'same-origin',
        priority: opts?.priority ?? 'high',
        signal: controller.signal,
      }
      const res = await doFetch(url, init)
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

  return subscribeToInflight(inflightPanoFetches, url, entry, signal)
}

export function fetchGeoTileBlob(
  url: string,
  opts?: { signal?: AbortSignal; priority?: GeoFetchPriority; fetcher?: typeof fetch }
): Promise<GeoTileBlobResult> {
  pruneClientTileCache()
  const hit = tileBlobCache.get(url)
  if (hit && Date.now() < hit.expiresAt) {
    tileBlobCache.delete(url)
    tileBlobCache.set(url, hit)
    return Promise.resolve({
      blob: hit.blob,
      headers: cloneTileHeaders(hit.headers),
      skipped: false,
    })
  }

  if (opts?.signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'))
  }

  let entry = inflightTileFetches.get(url)
  if (!entry) {
    const controller = new AbortController()
    const doFetch = opts?.fetcher || fetch
    const newEntry: InflightEntry<GeoTileBlobResult> = {
      controller,
      subscribers: 0,
      abortedBySubscribers: false,
      promise: Promise.resolve({
        blob: new Blob(),
        headers: new Headers(),
        skipped: true,
      }),
    }
    newEntry.promise = (async (): Promise<GeoTileBlobResult> => {
      const init: RequestInit & { priority?: GeoFetchPriority } = {
        credentials: 'same-origin',
        priority: opts?.priority ?? 'auto',
        signal: controller.signal,
      }
      const res = await doFetch(url, init)
      const safeHeaders = cloneTileHeaders(res.headers)
      if (res.status === 204) {
        return { blob: new Blob(), headers: safeHeaders, skipped: true }
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }
      const blob = await res.blob()
      if (blob.size > 0 && blob.size <= MAX_CLIENT_TILE_ITEM_BYTES) {
        if (tileBlobCache.has(url)) evictTileBlobKey(url)
        tileBlobCache.set(url, {
          blob,
          headers: safeHeaders,
          expiresAt: Date.now() + CLIENT_TILE_TTL_MS,
        })
        tileBlobCacheBytes += blob.size
        pruneClientTileCache()
      }
      return { blob, headers: cloneTileHeaders(safeHeaders), skipped: false }
    })().finally(() => {
      if (inflightTileFetches.get(url) === newEntry) {
        inflightTileFetches.delete(url)
      }
    })
    inflightTileFetches.set(url, newEntry)
    entry = newEntry
  }

  return subscribeToInflight(inflightTileFetches, url, entry, opts?.signal)
}

export function preloadGeoPanoramaBlob(url: string, signal?: AbortSignal): Promise<void> {
  if (!url || (typeof window === 'undefined' && typeof fetch === 'undefined')) {
    return Promise.resolve()
  }
  return fetchGeoPanoramaBlob(url, signal, undefined, { priority: 'low' })
    .then(() => undefined)
    .catch(() => undefined)
}

/**
 * Warms a single tile into the coalesced client tile LRU cache + browser HTTP cache.
 */
export function prewarmTileUrl(url: string, signal?: AbortSignal): Promise<void> {
  if (!url || typeof fetch === 'undefined') {
    return Promise.resolve()
  }
  if (signal?.aborted) return Promise.resolve()
  return fetchGeoTileBlob(url, { signal, priority: 'low' })
    .then(() => undefined)
    .catch(() => undefined)
}

export function clearGeoClientMediaCache(): void {
  for (const entry of inflightPanoFetches.values()) {
    entry.controller.abort()
  }
  for (const entry of inflightTileFetches.values()) {
    entry.controller.abort()
  }
  panoBlobCache.clear()
  inflightPanoFetches.clear()
  tileBlobCache.clear()
  tileBlobCacheBytes = 0
  inflightTileFetches.clear()
}

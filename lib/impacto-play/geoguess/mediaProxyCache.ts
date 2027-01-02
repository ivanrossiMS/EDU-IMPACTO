import { isSafeExternalImageUrl } from './infiniteEngine'
import {
  clearGeoMediaHostFailure,
  fetchWithSafeGeoRedirects,
  resolveUpstreamImageResponse,
} from './imageMime'
import {
  buildPanoramaxTileUrl,
  getInitialCenterTileCoords,
  getPrioritizedTileCoordsForView,
} from './panoTiling'

const MAX_CACHE_TOTAL_BYTES = 128 * 1024 * 1024 // 128 MB
const MAX_CACHE_ITEM_BYTES = 12 * 1024 * 1024 // 12 MB
const MAX_CACHE_ITEMS = 2048
const CACHE_TTL_MS = 10 * 60_000 // 10 min

const DEFAULT_HEADERS = {
  'User-Agent': 'ImpactoGeoGuess/1.0 (+https://colegioimpacto.edu.br; educational-app)',
  Accept: 'image/avif,image/webp,image/jpeg,image/png,*/*',
} as const

export interface CachedGeoMediaEntry {
  bytes: Uint8Array
  contentType: string
  servedQuality: 'sd' | 'hd'
  expiresAt: number
}

export interface FetchGeoMediaResult {
  bytes: Uint8Array
  contentType: string
  servedQuality: 'sd' | 'hd'
  fromCache: boolean
}

interface GlobalGeoMediaProxyCacheState {
  mediaBytesCache: Map<string, CachedGeoMediaEntry>
  mediaBytesCacheTotal: number
  inflightUpstreamFetches: Map<
    string,
    Promise<Omit<FetchGeoMediaResult, 'fromCache'> | null>
  >
  inflightOptimizations: Map<
    string,
    Promise<{ bytes: Uint8Array; contentType: string }>
  >
}

const gGeoMedia = globalThis as unknown as {
  __impactoGeoMediaProxyCache?: GlobalGeoMediaProxyCacheState
}

function getProxyCacheState(): GlobalGeoMediaProxyCacheState {
  if (!gGeoMedia.__impactoGeoMediaProxyCache) {
    gGeoMedia.__impactoGeoMediaProxyCache = {
      mediaBytesCache: new Map<string, CachedGeoMediaEntry>(),
      mediaBytesCacheTotal: 0,
      inflightUpstreamFetches: new Map(),
      inflightOptimizations: new Map(),
    }
  } else if (!gGeoMedia.__impactoGeoMediaProxyCache.inflightOptimizations) {
    gGeoMedia.__impactoGeoMediaProxyCache.inflightOptimizations = new Map()
  }
  return gGeoMedia.__impactoGeoMediaProxyCache
}

function evictEntry(key: string): void {
  const st = getProxyCacheState()
  const existing = st.mediaBytesCache.get(key)
  if (!existing) return
  st.mediaBytesCache.delete(key)
  st.mediaBytesCacheTotal = Math.max(0, st.mediaBytesCacheTotal - existing.bytes.byteLength)
}

function pruneExpired(): void {
  const st = getProxyCacheState()
  const now = Date.now()
  for (const [k, v] of st.mediaBytesCache.entries()) {
    if (now >= v.expiresAt) {
      evictEntry(k)
    }
  }
}

function setCachedGeoMediaBytes(
  url: string,
  bytes: Uint8Array,
  contentType: string,
  servedQuality: 'sd' | 'hd'
): void {
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_CACHE_ITEM_BYTES) return
  const st = getProxyCacheState()
  pruneExpired()
  if (st.mediaBytesCache.has(url)) {
    evictEntry(url)
  }
  while (
    st.mediaBytesCache.size >= MAX_CACHE_ITEMS ||
    st.mediaBytesCacheTotal + bytes.byteLength > MAX_CACHE_TOTAL_BYTES
  ) {
    const oldestKey = st.mediaBytesCache.keys().next().value
    if (!oldestKey) break
    evictEntry(oldestKey)
  }
  st.mediaBytesCache.set(url, {
    bytes,
    contentType,
    servedQuality,
    expiresAt: Date.now() + CACHE_TTL_MS,
  })
  st.mediaBytesCacheTotal += bytes.byteLength
}

export function getCachedGeoMediaBytes(url: string): FetchGeoMediaResult | null {
  const st = getProxyCacheState()
  const hit = st.mediaBytesCache.get(url)
  if (!hit) return null
  if (Date.now() >= hit.expiresAt) {
    evictEntry(url)
    return null
  }
  // Refresh LRU recency
  st.mediaBytesCache.delete(url)
  st.mediaBytesCache.set(url, hit)
  return {
    bytes: hit.bytes,
    contentType: hit.contentType,
    servedQuality: hit.servedQuality,
    fromCache: true,
  }
}

export async function fetchOrCoalesceGeoMediaBytes(params: {
  url: string
  timeoutMs: number
  servedQuality: 'sd' | 'hd'
  resolveResponse: (
    res: Response | null
  ) => Promise<{ body: ReadableStream<Uint8Array>; contentType: string } | null>
  onFailure?: (status: number, ok: boolean, hadResponse: boolean) => void
  fetcher?: typeof fetch
}): Promise<FetchGeoMediaResult | null> {
  const cached = getCachedGeoMediaBytes(params.url)
  if (cached) return cached

  const st = getProxyCacheState()
  const existingInflight = st.inflightUpstreamFetches.get(params.url)
  if (existingInflight) {
    const shared = await existingInflight
    if (!shared) return null
    return { ...shared, fromCache: true }
  }

  const doFetch = params.fetcher || fetch
  const task = (async (): Promise<Omit<FetchGeoMediaResult, 'fromCache'> | null> => {
    let upstream: Response | null = null
    try {
      upstream = await fetchWithSafeGeoRedirects({
        url: params.url,
        init: {
          headers: DEFAULT_HEADERS,
          cache: 'no-store',
          signal: AbortSignal.timeout(params.timeoutMs),
        },
        validateUrl: isSafeExternalImageUrl,
        fetcher: doFetch,
      })
    } catch {
      upstream = null
    }

    const resolved = await params.resolveResponse(upstream)
    if (!resolved) {
      params.onFailure?.(upstream?.status ?? 0, Boolean(upstream?.ok), Boolean(upstream))
      return null
    }

    let bytes: Uint8Array
    try {
      const ab = await new Response(resolved.body).arrayBuffer()
      bytes = new Uint8Array(ab)
    } catch {
      params.onFailure?.(upstream?.status ?? 0, Boolean(upstream?.ok), Boolean(upstream))
      return null
    }

    if (bytes.byteLength === 0) {
      params.onFailure?.(upstream?.status ?? 0, Boolean(upstream?.ok), Boolean(upstream))
      return null
    }

    clearGeoMediaHostFailure(params.url)
    setCachedGeoMediaBytes(params.url, bytes, resolved.contentType, params.servedQuality)
    return {
      bytes,
      contentType: resolved.contentType,
      servedQuality: params.servedQuality,
    }
  })().finally(() => {
    getProxyCacheState().inflightUpstreamFetches.delete(params.url)
  })

  st.inflightUpstreamFetches.set(params.url, task)
  const fresh = await task
  if (!fresh) return null
  return { ...fresh, fromCache: false }
}

export async function optimizeMonolithicHdPanorama(params: {
  cacheKey: string
  bytes: Uint8Array
  contentType: string
  maxWidth: number
  preferWebp: boolean
}): Promise<{ bytes: Uint8Array; contentType: string }> {
  const cached = getCachedGeoMediaBytes(params.cacheKey)
  if (cached) {
    return { bytes: cached.bytes, contentType: cached.contentType }
  }
  if (params.bytes.byteLength <= 1_200_000) {
    return { bytes: params.bytes, contentType: params.contentType }
  }
  const st = getProxyCacheState()
  const inflight = st.inflightOptimizations.get(params.cacheKey)
  if (inflight) {
    return inflight
  }
  const safeMaxWidth = Math.max(2048, Math.min(8192, Math.round(params.maxWidth || 4096)))
  const task = (async () => {
    try {
      const sharpMod = await import('sharp')
      const sharpFn = (sharpMod as any).default || sharpMod
      let pipeline = sharpFn(
        Buffer.from(params.bytes.buffer, params.bytes.byteOffset, params.bytes.byteLength)
      ).resize({
        width: safeMaxWidth,
        withoutEnlargement: true,
      })
      let outContentType: string
      if (params.preferWebp) {
        pipeline = pipeline.webp({ quality: 88, effort: 2, smartSubsample: true })
        outContentType = 'image/webp'
      } else {
        pipeline = pipeline.jpeg({ quality: 88, progressive: true, mozjpeg: true })
        outContentType = 'image/jpeg'
      }
      const outBuf: Buffer = await pipeline.toBuffer()
      if (outBuf.byteLength > 0 && outBuf.byteLength < params.bytes.byteLength * 0.90) {
        const outBytes = new Uint8Array(outBuf.buffer, outBuf.byteOffset, outBuf.byteLength)
        setCachedGeoMediaBytes(params.cacheKey, outBytes, outContentType, 'hd')
        return { bytes: outBytes, contentType: outContentType }
      }
    } catch {
      // Fall back transparently to original bytes if sharp is unavailable or input is unsupported
    }
    return { bytes: params.bytes, contentType: params.contentType }
  })().finally(() => {
    getProxyCacheState().inflightOptimizations.delete(params.cacheKey)
  })
  st.inflightOptimizations.set(params.cacheKey, task)
  return task
}

export function warmGeoMediaUrl(
  url: string | null | undefined,
  servedQuality: 'sd' | 'hd' = 'sd'
): void {
  const clean = typeof url === 'string' ? url.trim() : ''
  if (!clean || !isSafeExternalImageUrl(clean)) return
  if (getCachedGeoMediaBytes(clean) || getProxyCacheState().inflightUpstreamFetches.has(clean)) return
  void fetchOrCoalesceGeoMediaBytes({
    url: clean,
    timeoutMs: 10_000,
    servedQuality,
    resolveResponse: res => resolveUpstreamImageResponse(res),
  }).catch(() => undefined)
}

export function warmGeoMediaTiles(
  dest:
    | {
        imageUrl?: string | null
        imageHdUrl?: string | null
        tileTemplate?: string | null
        tileCols?: number | null
        tileRows?: number | null
      }
    | null
    | undefined,
  maxTiles = 6,
  opts?: { yawDeg?: number; pitchDeg?: number; fovDeg?: number }
): void {
  if (!dest) return
  warmGeoMediaUrl(dest.imageUrl, 'sd')
  if (dest.tileTemplate && dest.tileCols && dest.tileRows) {
    const coords =
      typeof opts?.yawDeg === 'number' && Number.isFinite(opts.yawDeg)
        ? getPrioritizedTileCoordsForView({
            yawDeg: opts.yawDeg,
            pitchDeg: opts.pitchDeg ?? 0,
            fovDeg: opts.fovDeg ?? 74,
            cols: dest.tileCols,
            rows: dest.tileRows,
            maxTiles,
          })
        : getInitialCenterTileCoords(dest.tileCols, dest.tileRows, maxTiles)
    for (const { col, row } of coords) {
      const tileUrl = buildPanoramaxTileUrl(dest.tileTemplate, col, row)
      warmGeoMediaUrl(tileUrl, 'hd')
    }
  } else if (dest.imageHdUrl && dest.imageHdUrl !== dest.imageUrl) {
    warmGeoMediaUrl(dest.imageHdUrl, 'hd')
  }
}

export function getGeoMediaCacheLimits(): {
  maxTotalBytes: number
  maxItemBytes: number
  maxItems: number
} {
  return {
    maxTotalBytes: MAX_CACHE_TOTAL_BYTES,
    maxItemBytes: MAX_CACHE_ITEM_BYTES,
    maxItems: MAX_CACHE_ITEMS,
  }
}

export function clearGeoMediaProxyCacheForTests(): void {
  const st = getProxyCacheState()
  st.mediaBytesCache.clear()
  st.mediaBytesCacheTotal = 0
  st.inflightUpstreamFetches.clear()
  st.inflightOptimizations.clear()
}

export function getGeoMediaProxyCacheStats(): {
  itemCount: number
  totalBytes: number
  inflightCount: number
} {
  pruneExpired()
  const st = getProxyCacheState()
  return {
    itemCount: st.mediaBytesCache.size,
    totalBytes: st.mediaBytesCacheTotal,
    inflightCount: st.inflightUpstreamFetches.size,
  }
}

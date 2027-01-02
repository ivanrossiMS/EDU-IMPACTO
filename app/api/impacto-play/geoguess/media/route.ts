import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  fetchPanoramaxSpot,
  fetchPanoramaxStep,
  isSafeExternalImageUrl,
} from '@/lib/impacto-play/geoguess/infiniteEngine'
import {
  recordGeoMediaHostFailure,
  resolveUpstreamImageResponse,
} from '@/lib/impacto-play/geoguess/imageMime'
import {
  fetchOrCoalesceGeoMediaBytes,
  optimizeMonolithicHdPanorama,
} from '@/lib/impacto-play/geoguess/mediaProxyCache'
import { buildPanoramaxTileUrl } from '@/lib/impacto-play/geoguess/panoTiling'
import { seededHash } from '@/lib/impacto-play/geoguess/scoring'
import {
  cacheStreetGraphMedia,
  getCachedStreetNodeMedia,
  loadAllGeoDestinationsMap,
  loadGeoRoom,
  recordGeoApiUsage,
  verifyGeoMediaToken,
} from '@/lib/impacto-play/geoguess/storageServer'

export const dynamic = 'force-dynamic'

type ResolvedMediaCacheEntry = {
  sdUrl: string
  hdUrl: string | null
  tileTemplate: string | null
  tileCols: number | null
  tileRows: number | null
  destLat: number | null
  destLng: number | null
  sourceProvider: string | null
  panoramaxItemUrl: string | null
  expiresAt: number
}

const RESOLVED_MEDIA_CACHE_TTL_MS = 10 * 60_000
const RESOLVED_MEDIA_CACHE_MAX = 600
const gGeoResolvedMedia = globalThis as unknown as {
  __impactoGeoResolvedMediaCache?: Map<string, ResolvedMediaCacheEntry>
  __impactoGeoResolvedMediaInflight?: Map<
    string,
    Promise<Omit<ResolvedMediaCacheEntry, 'expiresAt'> | null>
  >
}
const gGeoLegacyUpgradeInflight = globalThis as unknown as {
  __impactoGeoLegacyTileUpgrades?: Set<string>
}

function getResolvedMediaCache(): Map<string, ResolvedMediaCacheEntry> {
  if (!gGeoResolvedMedia.__impactoGeoResolvedMediaCache) {
    gGeoResolvedMedia.__impactoGeoResolvedMediaCache = new Map()
  }
  return gGeoResolvedMedia.__impactoGeoResolvedMediaCache
}

function getResolvedMediaInflight(): Map<
  string,
  Promise<Omit<ResolvedMediaCacheEntry, 'expiresAt'> | null>
> {
  if (!gGeoResolvedMedia.__impactoGeoResolvedMediaInflight) {
    gGeoResolvedMedia.__impactoGeoResolvedMediaInflight = new Map()
  }
  return gGeoResolvedMedia.__impactoGeoResolvedMediaInflight
}

function getLegacyUpgradeInflight(): Set<string> {
  if (!gGeoLegacyUpgradeInflight.__impactoGeoLegacyTileUpgrades) {
    gGeoLegacyUpgradeInflight.__impactoGeoLegacyTileUpgrades = new Set()
  }
  return gGeoLegacyUpgradeInflight.__impactoGeoLegacyTileUpgrades
}

function buildSatelliteUrl(destId: string, lat: number, lng: number): string {
  const jLat = (seededHash(`${destId}:satlat`) - 0.5) * 0.0011
  const jLng = (seededHash(`${destId}:satlng`) - 0.5) * 0.0019
  const cLat = lat + jLat
  const cLng = lng + jLng
  const dLat = 0.0045
  const dLng = 0.008
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${(cLng - dLng).toFixed(5)},${(cLat - dLat).toFixed(5)},${(cLng + dLng).toFixed(5)},${(cLat + dLat).toFixed(5)}&bboxSR=4326&imageSR=3857&size=1024,576&format=jpg&f=image`
}

function sameHostname(urlA: string, urlB: string): boolean {
  try {
    return new URL(urlA).hostname.toLowerCase() === new URL(urlB).hostname.toLowerCase()
  } catch {
    return false
  }
}

function setResolvedMediaCache(key: string, entry: Omit<ResolvedMediaCacheEntry, 'expiresAt'>) {
  const cache = getResolvedMediaCache()
  cache.delete(key)
  cache.set(key, { ...entry, expiresAt: Date.now() + RESOLVED_MEDIA_CACHE_TTL_MS })
  if (cache.size > RESOLVED_MEDIA_CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
}

function zeroCopyBuffer(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength)
}

function isGoogleStreetViewUrl(rawUrl: string): boolean {
  try {
    return new URL(rawUrl).hostname.toLowerCase() === 'maps.googleapis.com'
  } catch {
    return false
  }
}

function attachGoogleKeyIfNeeded(rawUrl: string): string {
  if (!isGoogleStreetViewUrl(rawUrl)) return rawUrl
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim()
  if (!apiKey) return rawUrl
  try {
    const u = new URL(rawUrl)
    if (!u.searchParams.has('key')) {
      u.searchParams.set('key', apiKey)
    }
    return u.toString()
  } catch {
    return rawUrl
  }
}

function buildMediaCacheHeaders(
  maxAgeSec: number,
  extra: Record<string, string> = {},
  varyAccept = false
): Record<string, string> {
  return {
    'Cache-Control':
      maxAgeSec >= 86400
        ? 'private, max-age=86400, immutable'
        : maxAgeSec <= 0
          ? 'private, no-store'
          : `private, max-age=${Math.max(0, Math.round(maxAgeSec))}`,
    'CDN-Cache-Control': 'no-store',
    'Netlify-CDN-Cache-Control': 'no-store',
    ...(varyAccept ? { Vary: 'Accept' } : {}),
    ...extra,
  }
}

function attachTileHeaders(headers: Record<string, string>, base: Omit<ResolvedMediaCacheEntry, 'expiresAt'> | null, slot: string) {
  if (slot === 'primary' && base?.tileTemplate && base.tileCols && base.tileRows) {
    headers['X-Geo-Tile-Cols'] = String(base.tileCols)
    headers['X-Geo-Tile-Rows'] = String(base.tileRows)
  }
}

function triggerLegacyTileMetaBackfill(cacheKey: string, entry: Omit<ResolvedMediaCacheEntry, 'expiresAt'>) {
  if (!entry.panoramaxItemUrl || entry.tileTemplate || entry.sourceProvider !== 'panoramax') return
  const inflight = getLegacyUpgradeInflight()
  if (inflight.has(cacheKey)) return
  inflight.add(cacheKey)
  void fetchPanoramaxStep(entry.panoramaxItemUrl)
    .then(resolved => {
      if (!resolved) return
      const nextHd = entry.hdUrl || resolved.imageHdUrl || null
      const nextTpl = resolved.tileTemplate || null
      const nextCols = resolved.tileCols ?? null
      const nextRows = resolved.tileRows ?? null
      if (nextTpl || nextHd !== entry.hdUrl) {
        setResolvedMediaCache(cacheKey, {
          ...entry,
          hdUrl: nextHd,
          tileTemplate: nextTpl,
          tileCols: nextCols,
          tileRows: nextRows,
        })
      }
    })
    .catch(() => undefined)
    .finally(() => {
      inflight.delete(cacheKey)
    })
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const token = String(searchParams.get('t') || '').trim()
  const overrideSlot = searchParams.get('slot')
  const requestedQuality = searchParams.get('quality') === 'hd' ? 'hd' : 'sd'
  const strictHd = searchParams.get('strict') === '1'
  const allowFallback = searchParams.get('allowFallback') === '1'
  const rawTileCol = searchParams.get('tileCol')
  const rawTileRow = searchParams.get('tileRow')
  const hasTileRequest = rawTileCol !== null && rawTileRow !== null && rawTileCol !== '' && rawTileRow !== ''
  const tileCol = hasTileRequest ? Number(rawTileCol) : -1
  const tileRow = hasTileRequest ? Number(rawTileRow) : -1
  const rawMaxW = searchParams.get('maxW')
  const requestedMaxW = rawMaxW ? Math.max(2048, Math.min(8192, Math.round(Number(rawMaxW) || 5760))) : 5760

  if (
    hasTileRequest &&
    (!Number.isInteger(tileCol) || !Number.isInteger(tileRow) || tileCol < 0 || tileRow < 0 || tileCol >= 32 || tileRow >= 16)
  ) {
    return NextResponse.json({ error: 'Coordenada de tile inválida.' }, { status: 400 })
  }

  const verified = verifyGeoMediaToken(token)
  if (!verified) {
    return NextResponse.json({ error: 'Token de imagem inválido.' }, { status: 400 })
  }

  const slot =
    overrideSlot === 'primary' && verified.slot === 'historical'
      ? 'primary'
      : (overrideSlot === 'satellite' || overrideSlot === 'secondary') && verified.slot === overrideSlot
        ? overrideSlot
        : verified.slot

  try {
    const sb = getAdminClient()
    const baseCacheKey = `${verified.roomId || 'curated'}:${verified.destId}:${verified.stepIdx ?? 0}:${verified.stepPlayerId || ''}:${verified.nodeId || ''}:${slot}`
    let base: Omit<ResolvedMediaCacheEntry, 'expiresAt'> | null = null

    const cachedMedia = getResolvedMediaCache().get(baseCacheKey)
    if (cachedMedia && Date.now() < cachedMedia.expiresAt) {
      base = {
        sdUrl: cachedMedia.sdUrl,
        hdUrl: cachedMedia.hdUrl,
        tileTemplate: cachedMedia.tileTemplate,
        tileCols: cachedMedia.tileCols,
        tileRows: cachedMedia.tileRows,
        destLat: cachedMedia.destLat,
        destLng: cachedMedia.destLng,
        sourceProvider: cachedMedia.sourceProvider,
        panoramaxItemUrl: cachedMedia.panoramaxItemUrl,
      }
    }

    if (!base) {
      const inflightMap = getResolvedMediaInflight()
      let resolveTask = inflightMap.get(baseCacheKey)
      if (!resolveTask) {
        resolveTask = (async (): Promise<Omit<ResolvedMediaCacheEntry, 'expiresAt'> | null> => {
          let resolvedBase: Omit<ResolvedMediaCacheEntry, 'expiresAt'> | null = null

          if (verified.roomId && verified.nodeId) {
            let nodeMedia = getCachedStreetNodeMedia(verified.roomId, verified.destId, verified.nodeId)
            if (!nodeMedia) {
              const room = await loadGeoRoom(sb, verified.roomId, { allowHotCacheMs: 5_000 })
              const storedGraph = room?.room_config?.streetGraphs?.[verified.destId]
              if (storedGraph) {
                cacheStreetGraphMedia(verified.roomId, verified.destId, storedGraph)
                const node = storedGraph.nodes?.[verified.nodeId]
                if (node?.imageUrl) {
                  nodeMedia = {
                    sdUrl: node.imageUrl,
                    hdUrl: node.imageHdUrl || null,
                    tileTemplate: node.tileTemplate || null,
                    tileCols: node.tileCols ?? null,
                    tileRows: node.tileRows ?? null,
                  }
                }
              }
            }
            if (nodeMedia) {
              resolvedBase = {
                sdUrl: nodeMedia.sdUrl,
                hdUrl: nodeMedia.hdUrl || null,
                tileTemplate: nodeMedia.tileTemplate || null,
                tileCols: nodeMedia.tileCols ?? null,
                tileRows: nodeMedia.tileRows ?? null,
                destLat: null,
                destLng: null,
                sourceProvider: null,
                panoramaxItemUrl: null,
              }
            }
          }

          if (!resolvedBase && verified.roomId) {
            const room = await loadGeoRoom(sb, verified.roomId, { allowHotCacheMs: 5_000 })
            const dyn = room?.room_config?.dynamicDestinations?.[verified.destId]
            if (room && dyn) {
              const roundEntry = room.rounds_payload.find(r => r.destinationId === verified.destId)
              const rIdxStr = roundEntry ? String(roundEntry.roundIndex) : null
              const stepState = rIdxStr
                ? (verified.stepPlayerId
                    ? room.room_config?.stepStates?.[`${verified.stepPlayerId}:${rIdxStr}`]
                    : null) ||
                  room.room_config?.stepStates?.[rIdxStr] ||
                  null
                : null

              const sdUrl =
                slot === 'satellite' && Number.isFinite(dyn.lat) && Number.isFinite(dyn.lng)
                  ? buildSatelliteUrl(verified.destId, dyn.lat, dyn.lng)
                  : slot === 'primary'
                    ? stepState?.currentImageUrl || dyn.imageUrl
                    : dyn.imageUrl
              const stepHdUrl = stepState
                ? stepState.currentImageHdUrl || (stepState.stepCount === 0 ? dyn.imageHdUrl : null) || null
                : dyn.imageHdUrl || null
              const stepTileTemplate = stepState
                ? stepState.currentTileTemplate || (stepState.stepCount === 0 ? dyn.tileTemplate : null) || null
                : dyn.tileTemplate || null
              const stepTileCols = stepState
                ? stepState.currentTileCols ?? (stepState.stepCount === 0 ? dyn.tileCols : null) ?? null
                : dyn.tileCols ?? null
              const stepTileRows = stepState
                ? stepState.currentTileRows ?? (stepState.stepCount === 0 ? dyn.tileRows : null) ?? null
                : dyn.tileRows ?? null
              const itemUrlForLegacy =
                dyn.sourceProvider === 'panoramax' && dyn.panoramaxItemUrl && (!stepState || stepState.stepCount === 0)
                  ? dyn.panoramaxItemUrl
                  : null

              resolvedBase = {
                sdUrl,
                hdUrl: slot === 'primary' ? stepHdUrl : null,
                tileTemplate: slot === 'primary' ? stepTileTemplate : null,
                tileCols: slot === 'primary' ? stepTileCols : null,
                tileRows: slot === 'primary' ? stepTileRows : null,
                destLat: Number.isFinite(dyn.lat) ? dyn.lat : null,
                destLng: Number.isFinite(dyn.lng) ? dyn.lng : null,
                sourceProvider: dyn.sourceProvider || null,
                panoramaxItemUrl: itemUrlForLegacy,
              }
            }
          }

          if (!resolvedBase) {
            const destMap = await loadAllGeoDestinationsMap(sb)
            const dest = destMap.get(verified.destId)
            if (dest) {
              let sdUrl = dest.imageUrl
              if (slot === 'satellite' && Number.isFinite(dest.lat) && Number.isFinite(dest.lng)) {
                sdUrl = buildSatelliteUrl(verified.destId, dest.lat, dest.lng)
              } else if (slot === 'historical' && dest.imageHistoricalUrl) {
                sdUrl = dest.imageHistoricalUrl
              } else if (slot === 'secondary' && dest.imageSecondaryUrl) {
                sdUrl = dest.imageSecondaryUrl
              }
              resolvedBase = {
                sdUrl,
                hdUrl: slot === 'primary' ? dest.imageHdUrl || null : null,
                tileTemplate: slot === 'primary' ? dest.tileTemplate || null : null,
                tileCols: slot === 'primary' ? dest.tileCols ?? null : null,
                tileRows: slot === 'primary' ? dest.tileRows ?? null : null,
                destLat: Number.isFinite(dest.lat) ? dest.lat : null,
                destLng: Number.isFinite(dest.lng) ? dest.lng : null,
                sourceProvider: dest.sourceProvider || null,
                panoramaxItemUrl: null,
              }
            }
          }

          if (resolvedBase) {
            setResolvedMediaCache(baseCacheKey, resolvedBase)
          }
          return resolvedBase
        })().finally(() => {
          inflightMap.delete(baseCacheKey)
        })
        inflightMap.set(baseCacheKey, resolveTask)
      }
      base = await resolveTask
    }

    if (!base) {
      return NextResponse.json({ error: 'Destino não encontrado.' }, { status: 404 })
    }

    // Legacy room auto-upgrade: populate missing Panoramax HD/tile metadata in background (never blocks SD)
    if (slot === 'primary' && !base.tileTemplate && base.panoramaxItemUrl && !hasTileRequest && requestedQuality === 'sd') {
      triggerLegacyTileMetaBackfill(baseCacheKey, base)
    }

    // ── Fast path: single Panoramax HD viewport tile ─────────────────────────
    if (hasTileRequest && slot === 'primary') {
      if (
        !base.tileTemplate ||
        !base.tileCols ||
        !base.tileRows ||
        tileCol >= base.tileCols ||
        tileRow >= base.tileRows
      ) {
        return new NextResponse(null, {
          status: 204,
          headers: buildMediaCacheHeaders(3600, {
            'X-Geo-Quality': 'none',
          }),
        })
      }

      const tileUrl = buildPanoramaxTileUrl(base.tileTemplate, tileCol, tileRow)
      if (!isSafeExternalImageUrl(tileUrl)) {
        return NextResponse.json({ error: 'URL de tile não autorizada.' }, { status: 403 })
      }

      const tileHit = await fetchOrCoalesceGeoMediaBytes({
        url: tileUrl,
        timeoutMs: 12_000,
        servedQuality: 'hd',
        resolveResponse: res => resolveUpstreamImageResponse(res),
        onFailure: (status, _ok, hadResponse) => {
          recordGeoMediaHostFailure(tileUrl, status, hadResponse)
        },
      })

      if (!tileHit) {
        return NextResponse.json({ error: 'Tile HD indisponível.' }, { status: 502 })
      }

      return new NextResponse(zeroCopyBuffer(tileHit.bytes), {
        status: 200,
        headers: buildMediaCacheHeaders(86400, {
          'Content-Type': tileHit.contentType,
          'X-Content-Type-Options': 'nosniff',
          'X-Geo-Quality': 'hd',
          'X-Geo-Tile': `${tileCol}_${tileRow}`,
          'X-Geo-Proxy-Cache': tileHit.fromCache ? 'hit' : 'miss',
        }),
      })
    }

    // ── Resolve SD / Monolithic HD target URL ────────────────────────────────
    let targetUrl: string = base.sdUrl
    let fallbackPrimaryUrl: string | null = base.sdUrl
    let fallbackQuality: 'sd' | 'hd' = 'sd'
    let servedQuality: 'sd' | 'hd' = 'sd'

    if (slot === 'primary' && requestedQuality === 'hd') {
      let hdUrl = base.hdUrl
      if (!hdUrl && base.panoramaxItemUrl) {
        const resolved = await fetchPanoramaxStep(base.panoramaxItemUrl)
        if (resolved) {
          hdUrl = resolved.imageHdUrl || null
          base = {
            ...base,
            hdUrl,
            tileTemplate: base.tileTemplate || resolved.tileTemplate || null,
            tileCols: base.tileCols ?? resolved.tileCols ?? null,
            tileRows: base.tileRows ?? resolved.tileRows ?? null,
          }
          setResolvedMediaCache(baseCacheKey, base)
        }
      }
      if (hdUrl && hdUrl !== base.sdUrl) {
        targetUrl = hdUrl
        servedQuality = 'hd'
      } else if (strictHd) {
        return new NextResponse(null, {
          status: 204,
          headers: buildMediaCacheHeaders(3600, {
            'X-Geo-Quality': 'none',
          }),
        })
      } else {
        targetUrl = base.sdUrl
        servedQuality = 'sd'
      }
    } else if (slot === 'primary' && base.hdUrl && base.hdUrl !== base.sdUrl) {
      fallbackPrimaryUrl = base.hdUrl
      fallbackQuality = 'hd'
    }

    if (!targetUrl || !isSafeExternalImageUrl(targetUrl)) {
      return NextResponse.json({ error: 'URL de mídia não autorizada.' }, { status: 403 })
    }

    // Never cache Google Street View Static API responses (ToS compliance + inject key server-side only)
    if (isGoogleStreetViewUrl(targetUrl)) {
      const signedGoogleUrl = attachGoogleKeyIfNeeded(targetUrl)
      try {
        const gRes = await fetch(signedGoogleUrl, {
          cache: 'no-store',
          signal: AbortSignal.timeout(12_000),
        })
        const resolved = await resolveUpstreamImageResponse(gRes)
        if (!resolved) {
          return NextResponse.json({ error: 'Falha ao obter Street View.' }, { status: 502 })
        }
        const ab = await new Response(resolved.body).arrayBuffer()
        const gBytes = new Uint8Array(ab)
        return new NextResponse(zeroCopyBuffer(gBytes), {
          status: 200,
          headers: buildMediaCacheHeaders(0, {
            'Content-Type': resolved.contentType,
            'X-Content-Type-Options': 'nosniff',
            'X-Geo-Quality': 'sd',
          }),
        })
      } catch {
        return NextResponse.json({ error: 'Falha ao obter Street View.' }, { status: 502 })
      }
    }

    // Stream/cache via LRU + in-flight coalescing without Next.js Data Cache (2 MB cap rejects HD 3-8 MB panoramas).
    let primaryHadResponse = false
    const primaryHit = await fetchOrCoalesceGeoMediaBytes({
      url: targetUrl,
      timeoutMs: servedQuality === 'hd' ? 22_000 : 12_000,
      servedQuality,
      resolveResponse: res => resolveUpstreamImageResponse(res),
      onFailure: (primaryStatus, _primaryOk, hadResponse) => {
        primaryHadResponse = hadResponse
        recordGeoMediaHostFailure(targetUrl, primaryStatus, hadResponse)
      },
    })

    if (!primaryHit) {
      const skipSameDeadHost = !primaryHadResponse && Boolean(fallbackPrimaryUrl && sameHostname(targetUrl, fallbackPrimaryUrl))
      if (
        !skipSameDeadHost &&
        fallbackPrimaryUrl &&
        fallbackPrimaryUrl !== targetUrl &&
        isSafeExternalImageUrl(fallbackPrimaryUrl)
      ) {
        const fbHit = await fetchOrCoalesceGeoMediaBytes({
          url: fallbackPrimaryUrl,
          timeoutMs: fallbackQuality === 'hd' ? 20_000 : 12_000,
          servedQuality: fallbackQuality,
          resolveResponse: res => resolveUpstreamImageResponse(res),
          onFailure: (fbStatus, _fbOk, hadResponse) => {
            recordGeoMediaHostFailure(fallbackPrimaryUrl!, fbStatus, hadResponse)
          },
        })
        if (fbHit) {
          void recordGeoApiUsage('media_proxy_hits', 1)
          const headers = buildMediaCacheHeaders(86400, {
            'Content-Type': fbHit.contentType,
            'X-Content-Type-Options': 'nosniff',
            'X-Geo-Quality': fbHit.servedQuality,
            'X-Geo-Proxy-Cache': fbHit.fromCache ? 'hit' : 'miss',
          })
          attachTileHeaders(headers, base, slot)
          return new NextResponse(zeroCopyBuffer(fbHit.bytes), { status: 200, headers })
        }
      }

      // Tier 1: Nearby healthy 360° Panoramax recovery for already-created rooms on dead hosts
      if (
        !strictHd &&
        slot === 'primary' &&
        !verified.nodeId &&
        base.sourceProvider === 'panoramax' &&
        base.destLat !== null &&
        base.destLng !== null &&
        Number.isFinite(base.destLat) &&
        Number.isFinite(base.destLng)
      ) {
        const dLat = 0.0032
        const dLng = 0.0032 / Math.max(0.25, Math.cos((base.destLat * Math.PI) / 180))
        const recoverBbox: [number, number, number, number] = [
          Number((base.destLng - dLng).toFixed(5)),
          Number((base.destLat - dLat).toFixed(5)),
          Number((base.destLng + dLng).toFixed(5)),
          Number((base.destLat + dLat).toFixed(5)),
        ]
        const recoveredSpot = await fetchPanoramaxSpot(
          recoverBbox,
          `recover:${verified.destId}`,
          true,
          2800
        )
        if (
          recoveredSpot &&
          recoveredSpot.imageUrl !== targetUrl &&
          isSafeExternalImageUrl(recoveredSpot.imageUrl)
        ) {
          const recHit = await fetchOrCoalesceGeoMediaBytes({
            url: recoveredSpot.imageUrl,
            timeoutMs: 12_000,
            servedQuality: 'sd',
            resolveResponse: res => resolveUpstreamImageResponse(res),
            onFailure: (recStatus, _recOk, hadResponse) => {
              recordGeoMediaHostFailure(recoveredSpot.imageUrl, recStatus, hadResponse)
            },
          })
          if (recHit) {
            void recordGeoApiUsage('media_proxy_hits', 1)
            return new NextResponse(zeroCopyBuffer(recHit.bytes), {
              status: 200,
              headers: buildMediaCacheHeaders(3600, {
                'Content-Type': recHit.contentType,
                'X-Content-Type-Options': 'nosniff',
                'X-Geo-Quality': 'sd',
                'X-Geo-Recovered': 'nearby-360',
                'X-Geo-Proxy-Cache': recHit.fromCache ? 'hit' : 'miss',
              }),
            })
          }
        }
      }

      // Tier 2: Satellite aerial rescue when the 2D fallback explicitly requests allowFallback=1
      if (
        allowFallback &&
        !strictHd &&
        slot === 'primary' &&
        base.destLat !== null &&
        base.destLng !== null &&
        Number.isFinite(base.destLat) &&
        Number.isFinite(base.destLng)
      ) {
        const satUrl = buildSatelliteUrl(verified.destId, base.destLat, base.destLng)
        const satHit = await fetchOrCoalesceGeoMediaBytes({
          url: satUrl,
          timeoutMs: 10_000,
          servedQuality: 'sd',
          resolveResponse: res => resolveUpstreamImageResponse(res),
        })
        if (satHit) {
          void recordGeoApiUsage('media_proxy_hits', 1)
          return new NextResponse(zeroCopyBuffer(satHit.bytes), {
            status: 200,
            headers: buildMediaCacheHeaders(3600, {
              'Content-Type': satHit.contentType,
              'X-Content-Type-Options': 'nosniff',
              'X-Geo-Quality': 'sd',
              'X-Geo-Fallback': 'satellite',
              'X-Geo-Proxy-Cache': satHit.fromCache ? 'hit' : 'miss',
            }),
          })
        }
      }

      return NextResponse.json({ error: 'Falha ao obter fotografia verificada.' }, { status: 502 })
    }

    let outBytes = primaryHit.bytes
    let outContentType = primaryHit.contentType
    const shouldOptimizeHd =
      primaryHit.servedQuality === 'hd' &&
      slot === 'primary' &&
      outBytes.byteLength > 1_200_000
    if (shouldOptimizeHd) {
      const preferWebp = (request.headers.get('accept') || '').includes('image/webp')
      const optKey = `opt:${targetUrl}:w${requestedMaxW}:${preferWebp ? 'webp' : 'jpg'}`
      const optimized = await optimizeMonolithicHdPanorama({
        cacheKey: optKey,
        bytes: outBytes,
        contentType: outContentType,
        maxWidth: requestedMaxW,
        preferWebp,
      })
      outBytes = optimized.bytes
      outContentType = optimized.contentType
    }

    void recordGeoApiUsage('media_proxy_hits', 1)
    const headers = buildMediaCacheHeaders(
      86400,
      {
        'Content-Type': outContentType,
        'X-Content-Type-Options': 'nosniff',
        'X-Geo-Quality': primaryHit.servedQuality,
        'X-Geo-Proxy-Cache': primaryHit.fromCache ? 'hit' : 'miss',
      },
      shouldOptimizeHd
    )
    attachTileHeaders(headers, base, slot)
    return new NextResponse(zeroCopyBuffer(outBytes), { status: 200, headers })
  } catch (err: any) {
    console.error('[geoguess/media]', err)
    return NextResponse.json({ error: 'Erro no proxy de imagem.' }, { status: 500 })
  }
}

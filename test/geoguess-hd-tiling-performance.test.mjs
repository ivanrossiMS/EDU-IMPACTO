import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const readRepo = rel => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')

test('panoTiling: extractPanoramaxTileMeta validates STAC template & matrix dimensions', async () => {
  const { extractPanoramaxTileMeta, buildPanoramaxTileUrl, getInitialCenterTileCoords } = await import(
    '../lib/impacto-play/geoguess/panoTiling.ts'
  )

  const validFeature = {
    asset_templates: {
      tiles: {
        href: 'https://panoramax.openstreetmap.fr/derivates/aa/bb/tiles/{TileCol}_{TileRow}.jpg',
      },
    },
    properties: {
      'tiles:tile_matrix_sets': {
        geovisio: {
          tileMatrix: [{ matrixWidth: 8, matrixHeight: 4, tileWidth: 720, tileHeight: 720 }],
        },
      },
    },
  }

  const meta = extractPanoramaxTileMeta(validFeature)
  assert.deepEqual(meta, {
    tileTemplate: 'https://panoramax.openstreetmap.fr/derivates/aa/bb/tiles/{TileCol}_{TileRow}.jpg',
    tileCols: 8,
    tileRows: 4,
  })
  assert.equal(
    buildPanoramaxTileUrl(meta.tileTemplate, 3, 1),
    'https://panoramax.openstreetmap.fr/derivates/aa/bb/tiles/3_1.jpg'
  )

  // Reject unhealthy host
  assert.equal(
    extractPanoramaxTileMeta(validFeature, u => u.includes('openstreetmap.fr')),
    null
  )

  // Reject non-https or missing placeholders or invalid dims
  assert.equal(
    extractPanoramaxTileMeta({
      ...validFeature,
      asset_templates: { tiles: { href: 'http://insecure.example/{TileCol}_{TileRow}.jpg' } },
    }),
    null
  )
  assert.equal(
    extractPanoramaxTileMeta({
      ...validFeature,
      asset_templates: { tiles: { href: 'https://panoramax.example/tiles/{TileCol}.jpg' } },
    }),
    null
  )
  assert.equal(
    extractPanoramaxTileMeta({
      ...validFeature,
      properties: { 'tiles:tile_matrix_sets': { geovisio: { tileMatrix: [{ matrixWidth: 1, matrixHeight: 4 }] } } },
    }),
    null
  )
  assert.equal(
    extractPanoramaxTileMeta({
      ...validFeature,
      properties: { 'tiles:tile_matrix_sets': { geovisio: { tileMatrix: [{ matrixWidth: 64, matrixHeight: 32 }] } } },
    }),
    null
  )

  // Initial center tiles for 8x4 should focus around (col 3..4, row 1..2)
  const init6 = getInitialCenterTileCoords(8, 4, 6)
  assert.equal(init6.length, 6)
  const initKeys = init6.map(c => `${c.col}_${c.row}`)
  assert.deepEqual(initKeys.slice(0, 4), ['3_1', '4_1', '3_2', '4_2'])
})

test('panoTiling: computePrioritizedTilesForCamera prioritizes viewport, wrap-around, zoom, and horizon', async () => {
  const { computePrioritizedTilesForCamera } = await import('../lib/impacto-play/geoguess/panoTiling.ts')

  // Forward view (yaw=0, pitch=0, fov=74, 16:9) on 8x4 grid
  const forward = computePrioritizedTilesForCamera({
    yawDeg: 0,
    pitchDeg: 0,
    fovDeg: 74,
    aspect: 16 / 9,
    cols: 8,
    rows: 4,
  })
  assert.equal(forward.queue.length, 32)
  assert.ok(forward.visibleKeys.has('3_1') || forward.visibleKeys.has('4_1'))
  assert.ok(forward.visibleKeys.has('3_2') || forward.visibleKeys.has('4_2'))
  // Tier monotonicity: 0 <= 1 <= 2
  for (let i = 1; i < forward.queue.length; i++) {
    assert.ok(forward.queue[i].tier >= forward.queue[i - 1].tier)
  }
  // Horizon (row 1..2) must come before pole rows (0 and 3) among non-visible tiles
  const firstTier1Idx = forward.queue.findIndex(t => t.tier === 1)
  const firstTier2Idx = forward.queue.findIndex(t => t.tier === 2)
  if (firstTier1Idx >= 0 && firstTier2Idx >= 0) {
    assert.ok(firstTier1Idx < firstTier2Idx)
    assert.ok(forward.queue[firstTier2Idx].row === 0 || forward.queue[firstTier2Idx].row === 3)
  }

  // Wrap-around across +/- 180° (u=0/1 seam -> cols 0 and 7)
  const rear = computePrioritizedTilesForCamera({
    yawDeg: 180,
    pitchDeg: 0,
    fovDeg: 70,
    aspect: 16 / 9,
    cols: 8,
    rows: 4,
  })
  assert.ok(rear.visibleKeys.has('0_1') || rear.visibleKeys.has('0_2'))
  assert.ok(rear.visibleKeys.has('7_1') || rear.visibleKeys.has('7_2'))

  // Zoomed in (~2.6x, fov=28) narrows viewport to far fewer tiles (2-6 tiles)
  const zoomed = computePrioritizedTilesForCamera({
    yawDeg: 0,
    pitchDeg: 0,
    fovDeg: 28,
    aspect: 16 / 9,
    cols: 8,
    rows: 4,
  })
  assert.ok(zoomed.visibleKeys.size >= 2 && zoomed.visibleKeys.size <= 6, `Got ${zoomed.visibleKeys.size} tiles`)
  assert.ok(zoomed.visibleKeys.size < forward.visibleKeys.size)
})

test('infiniteEngine: clusterAndRankPanoramaxFeatures propagates tile metadata', async () => {
  const { clusterAndRankPanoramaxFeatures } = await import('../lib/impacto-play/geoguess/infiniteEngine.ts')
  const feats = [
    {
      id: 'tile-spot-1',
      collection: 'col-1',
      geometry: { coordinates: [-46.65, -23.55] },
      properties: {
        'pers:interior_orientation': { field_of_view: 360, sensor_array_dimensions: [5760, 2880] },
        'tiles:tile_matrix_sets': {
          geovisio: { tileMatrix: [{ matrixWidth: 8, matrixHeight: 4, tileWidth: 720, tileHeight: 720 }] },
        },
        datetime: '2025-05-01T12:00:00Z',
        'view:azimuth': 90,
      },
      assets: {
        sd: { href: 'https://panoramax.openstreetmap.fr/derivates/t1/sd.jpg' },
        hd: { href: 'https://panoramax.openstreetmap.fr/images/t1.jpg' },
      },
      asset_templates: {
        tiles: { href: 'https://panoramax.openstreetmap.fr/derivates/t1/tiles/{TileCol}_{TileRow}.jpg' },
      },
      links: [
        { rel: 'self', href: 'https://api.panoramax.xyz/api/collections/col-1/items/tile-spot-1' },
        { rel: 'next', href: 'https://api.panoramax.xyz/api/collections/col-1/items/tile-spot-2' },
      ],
    },
  ]

  const spots = clusterAndRankPanoramaxFeatures(feats)
  assert.equal(spots.length, 1)
  assert.equal(spots[0].tileTemplate, 'https://panoramax.openstreetmap.fr/derivates/t1/tiles/{TileCol}_{TileRow}.jpg')
  assert.equal(spots[0].tileCols, 8)
  assert.equal(spots[0].tileRows, 4)
})

test('clientMediaCache: ref-counted AbortController truly cancels underlying fetch and parses tile headers', async () => {
  const { fetchGeoPanoramaBlob, clearGeoClientMediaCache } = await import(
    '../lib/impacto-play/geoguess/clientMediaCache.ts'
  )
  clearGeoClientMediaCache()

  // Case 1: 2 subscribers, abort 1 -> underlying fetch stays alive; both resolve or abort 2 -> aborts
  let capturedSignal = null
  let resolveFetch = null
  const mockFetcher1 = (_url, init) => {
    capturedSignal = init?.signal || null
    return new Promise((resolve, reject) => {
      resolveFetch = resolve
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })
  }

  const acA = new AbortController()
  const acB = new AbortController()
  const pA = fetchGeoPanoramaBlob('/api/test-pano-1', acA.signal, mockFetcher1)
  const pB = fetchGeoPanoramaBlob('/api/test-pano-1', acB.signal, mockFetcher1)

  acA.abort()
  await assert.rejects(pA, { name: 'AbortError' })
  assert.equal(capturedSignal.aborted, false, 'Must NOT abort underlying fetch while subscriber B is still active')

  resolveFetch(
    new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 200,
      headers: {
        'content-type': 'image/jpeg',
        'X-Geo-Quality': 'sd',
        'X-Geo-Tile-Cols': '8',
        'X-Geo-Tile-Rows': '4',
      },
    })
  )
  const resB = await pB
  assert.equal(resB.servedQuality, 'sd')
  assert.deepEqual(resB.tileGrid, { cols: 8, rows: 4 })

  // Case 2: 1 subscriber aborts -> underlying fetch MUST abort immediately
  let capturedSignal2 = null
  const mockFetcher2 = (_url, init) => {
    capturedSignal2 = init?.signal || null
    return new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })
  }

  const acC = new AbortController()
  const pC = fetchGeoPanoramaBlob('/api/test-pano-2', acC.signal, mockFetcher2)
  acC.abort()
  await assert.rejects(pC, { name: 'AbortError' })
  assert.equal(capturedSignal2.aborted, true, 'Underlying fetch MUST abort when last subscriber aborts')

  clearGeoClientMediaCache()
})

test('mediaProxyCache: expanded limits, sharp optimization, and warmGeoMediaTiles', async () => {
  const {
    getGeoMediaCacheLimits,
    optimizeMonolithicHdPanorama,
    getCachedGeoMediaBytes,
    clearGeoMediaProxyCacheForTests,
  } = await import('../lib/impacto-play/geoguess/mediaProxyCache.ts')

  clearGeoMediaProxyCacheForTests()
  const limits = getGeoMediaCacheLimits()
  assert.ok(limits.maxTotalBytes >= 96 * 1024 * 1024)
  assert.ok(limits.maxItemBytes >= 12 * 1024 * 1024)
  assert.ok(limits.maxItems >= 512)

  // Generate a large noisy PNG/JPEG > 1.2MB using sharp to confirm optimizeMonolithicHdPanorama shrinks & caches it
  const sharp = (await import('sharp')).default
  const w = 2400
  const h = 1200
  const raw = Buffer.alloc(w * h * 3)
  for (let i = 0; i < raw.length; i++) {
    raw[i] = (i * 17 + (i >> 8) * 31) & 255
  }
  const bigPng = await sharp(raw, { raw: { width: w, height: h, channels: 3 } })
    .png({ compressionLevel: 0 })
    .toBuffer()
  assert.ok(bigPng.byteLength > 1_200_000)

  const optKey = 'test:opt:big-pano'
  const opt = await optimizeMonolithicHdPanorama({
    cacheKey: optKey,
    bytes: new Uint8Array(bigPng),
    contentType: 'image/png',
    maxWidth: 2048,
    preferWebp: true,
  })
  assert.equal(opt.contentType, 'image/webp')
  assert.ok(opt.bytes.byteLength < bigPng.byteLength * 0.5, 'WebP optimization should dramatically reduce size')
  const cached = getCachedGeoMediaBytes(optKey)
  assert.ok(cached && cached.contentType === 'image/webp')

  clearGeoMediaProxyCacheForTests()
})

test('wiring contracts: media route, street-graph, storageServer, viewer, and match page', () => {
  const mediaSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  assert.ok(mediaSrc.includes('__impactoGeoResolvedMediaCache'))
  assert.ok(mediaSrc.includes("searchParams.get('tileCol')") && mediaSrc.includes("searchParams.get('tileRow')"))
  assert.ok(mediaSrc.includes('X-Geo-Tile-Cols') && mediaSrc.includes('X-Geo-Tile-Rows'))
  assert.ok(mediaSrc.includes('optimizeMonolithicHdPanorama'))
  assert.ok(mediaSrc.includes('skipSameDeadHost'))
  assert.ok(mediaSrc.includes('nearby-360'))
  assert.ok(mediaSrc.includes("allowFallback = searchParams.get('allowFallback') === '1'"))
  assert.ok(mediaSrc.includes('X-Geo-Fallback'))

  const graphRouteSrc = readRepo('app/api/impacto-play/geoguess/street-graph/route.ts')
  assert.ok(graphRouteSrc.includes('tileGrid:'))
  assert.ok(graphRouteSrc.includes('tileTemplate:'))

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes('tileTemplate'))
  assert.ok(storageSrc.includes('tileGrid'))

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('TILE_FRAGMENT_SHADER'))
  assert.ok(panoSrc.includes('computePrioritizedTilesForCamera'))
  assert.ok(panoSrc.includes('prewarmTileUrl'))
  assert.ok(panoSrc.includes('tileCol='))
  assert.ok(panoSrc.includes('deferHdUpgrade'))
  assert.ok(panoSrc.includes('fetchGeoPanoramaBlob'))
  assert.ok(panoSrc.includes('useLayoutEffect('))
  assert.ok(panoSrc.includes('arrowBtnMapRef'))
  assert.ok(panoSrc.includes('show2dFallback'))

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('tileGrid={rc.tileGrid}'))
  assert.ok(matchSrc.includes('deferHdUpgrade={showTakeoff}'))

  const roomsRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/route.ts')
  assert.ok(roomsRouteSrc.includes('warmGeoMediaTiles(d, 4)'))
})

test('CDN cache poisoning protection & mobile full-bleed viewport/HUD layout contracts', () => {
  const mediaSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  assert.ok(mediaSrc.includes("'CDN-Cache-Control': 'no-store'"), 'media route must disable shared CDN caching')
  assert.ok(
    mediaSrc.includes("'Netlify-CDN-Cache-Control': 'no-store'"),
    'media route must disable Netlify Edge CDN caching'
  )
  assert.ok(mediaSrc.includes('private, max-age='), 'media route must use private browser cache headers')
  assert.ok(
    !mediaSrc.includes("'Cache-Control': 'public,"),
    'media route must never emit Cache-Control: public (prevents cross-token/tile poisoning)'
  )

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes("res.headers.get('X-Geo-Tile')"), 'tile loader must verify X-Geo-Tile header')
  assert.ok(panoSrc.includes('ratio >= 1.75'), 'tile loader must reject full 2:1 equirectangular images')
  assert.ok(panoSrc.includes('&v=2'), 'viewer must cache-bust previously poisoned browser URLs')

  const layoutSrc = readRepo('app/impacto-play/layout.tsx')
  assert.ok(
    layoutSrc.includes('isSnakeCanvasMatch || isGeoGuessMatch'),
    'layout must lock Geo matches to full-bleed 100dvh without vertical scroll'
  )

  const cssSrc = readRepo('app/impacto-play/play.css')
  assert.ok(cssSrc.includes('.geo-match-stage'), 'play.css must define .geo-match-stage safe-area tokens')
  assert.ok(cssSrc.includes('--geo-hud-top'), 'play.css must define --geo-hud-top')
  assert.ok(cssSrc.includes('--geo-hud-bottom'), 'play.css must define --geo-hud-bottom')
  assert.ok(cssSrc.includes('--geo-below-compass-top'), 'play.css must define --geo-below-compass-top')

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('geo-match-stage fixed inset-0 h-[100dvh]'), 'active match stage must be fixed 100dvh')
  assert.ok(matchSrc.includes("top: 'var(--geo-hud-top)'"), 'header must anchor to --geo-hud-top')
  assert.ok(matchSrc.includes('top-[calc(var(--geo-hud-top)+54px)]'), 'compass must sit cleanly below enlarged top clock')
  assert.ok(
    matchSrc.includes('grid-cols-[minmax(2.25rem,1fr)_auto_1fr]'),
    'top bar must use a 3-column grid so clock and scoreboard never collide on narrow mobile'
  )
  assert.ok(
    matchSrc.includes('justify-self-center'),
    'clock must stay centered in the middle grid column'
  )
  assert.ok(matchSrc.includes('geo-clock-capsule'), 'clock must use animated chronometer capsule styling')

  const destSrc = readRepo('components/impacto-play/geoguess/GeoDestinationStage.tsx')
  assert.ok(destSrc.includes('compassTopClass?: string'), 'GeoDestinationStage must accept compassTopClass')
  assert.ok(destSrc.includes('topClassName={compassTopClass}'), 'GeoDestinationStage must forward compassTopClass to GeoTopCompass')
  assert.ok(
    destSrc.includes('var(--geo-hud-bottom'),
    'GeoDestinationStage full-bleed zoom controls must anchor to --geo-hud-bottom'
  )

  assert.ok(
    panoSrc.includes('compassTopClass={compassTopClass}'),
    'GeoPanorama360Stage must forward compassTopClass to GeoDestinationStage fallbacks'
  )
})

test('panoTiling: highest-res tileMatrix selection & getPrioritizedTileCoordsForView', async () => {
  const { extractPanoramaxTileMeta, getPrioritizedTileCoordsForView } = await import(
    '../lib/impacto-play/geoguess/panoTiling.ts'
  )

  const multiMatrixFeature = {
    asset_templates: {
      tiles: {
        href: 'https://panoramax.openstreetmap.fr/derivates/mm/tiles/{TileCol}_{TileRow}.jpg',
      },
    },
    properties: {
      'tiles:tile_matrix_sets': {
        geovisio: {
          tileMatrix: [
            { matrixWidth: 4, matrixHeight: 2, tileWidth: 512, tileHeight: 512 },
            { matrixWidth: 8, matrixHeight: 4, tileWidth: 720, tileHeight: 720 },
            { matrixWidth: 8, matrixHeight: 4, tileWidth: 512, tileHeight: 512 },
          ],
        },
      },
    },
  }

  const meta = extractPanoramaxTileMeta(multiMatrixFeature)
  assert.deepEqual(meta, {
    tileTemplate: 'https://panoramax.openstreetmap.fr/derivates/mm/tiles/{TileCol}_{TileRow}.jpg',
    tileCols: 8,
    tileRows: 4,
  })

  const forward = getPrioritizedTileCoordsForView({ yawDeg: 0, cols: 8, rows: 4, maxTiles: 6 })
  assert.equal(forward.length, 6)
  assert.ok(forward.some(t => t.col === 3 || t.col === 4))

  const rear = getPrioritizedTileCoordsForView({ yawDeg: 180, cols: 8, rows: 4, maxTiles: 6 })
  assert.equal(rear.length, 6)
  assert.ok(rear.some(t => t.col === 0), 'Rear view must prioritize seam col 0')
  assert.ok(rear.some(t => t.col === 7), 'Rear view must prioritize seam col 7')
})

test('clientMediaCache: fetchGeoTileBlob coalesces, caches headers, honors ref-counted abort, and shares with prewarmTileUrl', async () => {
  const { fetchGeoTileBlob, prewarmTileUrl, clearGeoClientMediaCache } = await import(
    '../lib/impacto-play/geoguess/clientMediaCache.ts'
  )
  clearGeoClientMediaCache()

  let fetchCalls = 0
  let capturedSignal = null
  let resolveFetch = null
  const mockFetcher = (_url, init) => {
    fetchCalls += 1
    capturedSignal = init?.signal || null
    return new Promise((resolve, reject) => {
      resolveFetch = resolve
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
    })
  }

  const acA = new AbortController()
  const acB = new AbortController()
  const pA = fetchGeoTileBlob('/api/test-tile-1', { signal: acA.signal, priority: 'high', fetcher: mockFetcher })
  const pB = fetchGeoTileBlob('/api/test-tile-1', { signal: acB.signal, priority: 'low', fetcher: mockFetcher })
  assert.equal(fetchCalls, 1, 'Concurrent tile fetches must coalesce')

  acA.abort()
  await assert.rejects(pA, { name: 'AbortError' })
  assert.equal(capturedSignal.aborted, false, 'Must keep tile fetch alive while subscriber B remains')

  resolveFetch(
    new Response(new Uint8Array([10, 20, 30, 40]), {
      status: 200,
      headers: {
        'content-type': 'image/jpeg',
        'X-Geo-Tile': '4_1',
        'X-Geo-Quality': 'hd',
      },
    })
  )
  const resB = await pB
  assert.equal(resB.skipped, false)
  assert.equal(resB.headers.get('X-Geo-Tile'), '4_1')
  assert.equal(resB.blob.size, 4)

  // Cached hit should not re-fetch
  const resCached = await fetchGeoTileBlob('/api/test-tile-1', { fetcher: mockFetcher })
  assert.equal(fetchCalls, 1, 'Cached tile hit must skip network')
  assert.equal(resCached.headers.get('X-Geo-Tile'), '4_1')

  // prewarmTileUrl shares the same cache entry when already fetched
  const origFetch = globalThis.fetch
  let globalCalls = 0
  globalThis.fetch = async () => {
    globalCalls += 1
    return new Response(new Uint8Array([1, 2]), { status: 200, headers: { 'X-Geo-Tile': '3_1' } })
  }
  try {
    await prewarmTileUrl('/api/test-tile-1')
    assert.equal(globalCalls, 0, 'prewarmTileUrl must reuse cached tile from fetchGeoTileBlob')
    await prewarmTileUrl('/api/test-tile-2')
    assert.equal(globalCalls, 1)
    const hit2 = await fetchGeoTileBlob('/api/test-tile-2')
    assert.equal(globalCalls, 1, 'fetchGeoTileBlob must hit tile prewarmed by prewarmTileUrl')
    assert.equal(hit2.headers.get('X-Geo-Tile'), '3_1')
  } finally {
    globalThis.fetch = origFetch
  }

  clearGeoClientMediaCache()
})

test('sharpness & speed overhaul wiring contracts', async () => {
  const { getGeoMediaCacheLimits } = await import('../lib/impacto-play/geoguess/mediaProxyCache.ts')
  const { buildGeoPanoramaHdUrl } = await import('../lib/impacto-play/geoguess/mediaUrl.ts')

  assert.ok(getGeoMediaCacheLimits().maxItems >= 2048, 'Proxy cache maxItems should support >= 2048 tiles')
  assert.ok(buildGeoPanoramaHdUrl('tok', 'balanced').includes('maxW=5760'))
  assert.ok(buildGeoPanoramaHdUrl('tok', 'ultra').includes('maxW=6144'))

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('sampleBicubic5Tap(tex, cUv, safeSize, invSize, uLodBias)'))
  assert.ok(panoSrc.includes('sampleTileBicubic5Tap(uTex, cUv, safeSize, invSize, uLodBias)'))
  assert.ok(panoSrc.includes('noiseGate'))
  assert.ok(panoSrc.includes('createImageBitmap'))
  assert.ok(panoSrc.includes('fetchGeoTileBlob'))
  assert.ok(panoSrc.includes('getPrioritizedTileCoordsForView'))
  assert.ok(panoSrc.includes('tiledAlreadyStarted'))

  const mediaSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  assert.ok(mediaSrc.includes('__impactoGeoResolvedMediaInflight'))

  const guessSrc = readRepo('app/api/impacto-play/geoguess/guess/route.ts')
  assert.ok(guessSrc.includes('room.rounds_payload[roundIndex + 1]'))

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes('nextRoundTileGrid:'))

  const mapStyleSrc = readRepo('lib/impacto-play/geoguess/mapStyleCache.ts')
  assert.ok(mapStyleSrc.includes('ensureMapOriginPreconnect'))
  assert.ok(mapStyleSrc.includes("'preconnect'"))
})

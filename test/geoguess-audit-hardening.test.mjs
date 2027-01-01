import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

test('mediaToken v2 is AES-256-GCM encrypted (does not leak destination slug) and rejects tampering', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role-key-for-audit'
  const { createGeoMediaToken, verifyGeoMediaToken } = await import(
    '../lib/impacto-play/geoguess/storageServer.ts'
  )
  const secretSlug = 'br_cristo_redentor_rio'
  const token = createGeoMediaToken(secretSlug, 'primary', 'room-1', 0, 'n0', 'player-1')

  assert.ok(token.startsWith('v2.'), 'Token must use encrypted v2 format')
  assert.ok(!token.includes(secretSlug), 'Raw destination slug must not appear in token')
  const slugB64 = Buffer.from(secretSlug, 'utf8').toString('base64url')
  assert.ok(!token.includes(slugB64), 'Base64URL destination slug must not appear in token')

  const parsed = verifyGeoMediaToken(token)
  assert.deepEqual(parsed, {
    destId: secretSlug,
    slot: 'primary',
    roomId: 'room-1',
    stepIdx: 0,
    nodeId: 'n0',
    stepPlayerId: 'player-1',
  })

  // Random IV ensures repeated tokens differ
  const token2 = createGeoMediaToken(secretSlug, 'primary', 'room-1', 0, 'n0', 'player-1')
  assert.notEqual(token, token2)

  // Reject single-char tampering in authTag (middle char avoids trailing base64url padding bits)
  const parts = token.split('.')
  const midIdx = Math.floor(parts[3].length / 2)
  const badChar = parts[3][midIdx] === 'A' ? 'B' : 'A'
  parts[3] = parts[3].slice(0, midIdx) + badChar + parts[3].slice(midIdx + 1)
  assert.equal(verifyGeoMediaToken(parts.join('.')), null)
  // Reject non-canonical trailing padding-bit flip as well
  const nonCanonical = token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')
  assert.equal(verifyGeoMediaToken(nonCanonical), null)
  assert.equal(verifyGeoMediaToken('legacy.badtoken'), null)
})

test('isSafeExternalImageUrl blocks IPv4-mapped IPv6, ULA, CGNAT, multicast, and reserved ranges', async () => {
  const { isSafeExternalImageUrl } = await import('../lib/impacto-play/geoguess/infiniteEngine.ts')

  // Allowed public provider URLs
  assert.equal(isSafeExternalImageUrl('https://panoramax.openstreetmap.fr/derivates/a/sd.jpg'), true)
  assert.equal(isSafeExternalImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/a.jpg'), true)
  assert.equal(isSafeExternalImageUrl('https://scontent.xx.fbcdn.net/v/t1.jpg'), true)

  // Blocked internal / bypass URLs
  assert.equal(isSafeExternalImageUrl('https://[::ffff:169.254.169.254]/latest/meta-data/'), false)
  assert.equal(isSafeExternalImageUrl('https://[::ffff:127.0.0.1]/secret'), false)
  assert.equal(isSafeExternalImageUrl('https://[fd00::1]/internal'), false)
  assert.equal(isSafeExternalImageUrl('https://[fe80::1]/link'), false)
  assert.equal(isSafeExternalImageUrl('https://[0:0:0:0:0:0:0:1]/loopback'), false)
  assert.equal(isSafeExternalImageUrl('https://100.64.0.1/cgnat'), false)
  assert.equal(isSafeExternalImageUrl('https://0.0.0.0/zero'), false)
  assert.equal(isSafeExternalImageUrl('https://224.0.0.1/mcast'), false)
  assert.equal(isSafeExternalImageUrl('https://172.16.5.4/private'), false)
  assert.equal(isSafeExternalImageUrl('https://172.31.255.1/private'), false)
  assert.equal(isSafeExternalImageUrl('https://foo.localhost/secret'), false)
  assert.equal(isSafeExternalImageUrl('https://user:pass@panoramax.openstreetmap.fr/a.jpg'), false)
  assert.equal(isSafeExternalImageUrl('https://panoramax.openstreetmap.fr:8443/a.jpg'), false)
})

test('recordGeoMediaHostFailure never bans on single 404/403/429 and only trips after 3 network/5xx failures', async () => {
  const {
    clearGeoMediaHealthCachesForTests,
    isUnhealthyGeoMediaHost,
    recordGeoMediaHostFailure,
  } = await import('../lib/impacto-play/geoguess/imageMime.ts')

  clearGeoMediaHealthCachesForTests()
  const url = 'https://panoramax-test-instance.example.org/img/1.jpg'

  // Single 404, 403, or 429 must never ban
  assert.equal(recordGeoMediaHostFailure(url, 404, true), false)
  assert.equal(recordGeoMediaHostFailure(url, 403, true), false)
  assert.equal(recordGeoMediaHostFailure(url, 429, true), false)
  assert.equal(isUnhealthyGeoMediaHost(url), false)

  // 1st and 2nd 5xx/network failures do not ban yet; 3rd trips circuit breaker
  assert.equal(recordGeoMediaHostFailure(url, 502, true), false)
  assert.equal(recordGeoMediaHostFailure(url, 0, false), false)
  assert.equal(isUnhealthyGeoMediaHost(url), false)
  assert.equal(recordGeoMediaHostFailure(url, 503, true), true)
  assert.equal(isUnhealthyGeoMediaHost(url), true)

  // Core hosts are never banned even after repeated 5xx
  const coreUrl = 'https://api.panoramax.xyz/api/search'
  for (let i = 0; i < 5; i++) {
    assert.equal(recordGeoMediaHostFailure(coreUrl, 503, true), false)
  }
  assert.equal(isUnhealthyGeoMediaHost(coreUrl), false)

  clearGeoMediaHealthCachesForTests()
})

test('buildGeoPreloadUrl matches GeoPanorama360Stage URLs (includes &v=2)', async () => {
  const { buildGeoPreloadUrl, buildGeoPanoramaSdUrl, buildGeoPanoramaHdUrl } = await import(
    '../lib/impacto-play/geoguess/mediaUrl.ts'
  )
  const tok = 'v2.abc.def.ghi'

  const bal = buildGeoPreloadUrl(tok, {
    isPanorama360: true,
    imageQuality: 'balanced',
    hasTileGrid: true,
  })
  assert.equal(bal.mode, 'pano')
  assert.equal(bal.url, buildGeoPanoramaSdUrl(tok))
  assert.ok(bal.url.includes('&v=2'))

  const ultraTiled = buildGeoPreloadUrl(tok, {
    isPanorama360: true,
    imageQuality: 'ultra',
    hasTileGrid: true,
  })
  assert.equal(ultraTiled.url, buildGeoPanoramaSdUrl(tok))

  const ultraMono = buildGeoPreloadUrl(tok, {
    isPanorama360: true,
    imageQuality: 'ultra',
    hasTileGrid: false,
  })
  assert.equal(ultraMono.url, buildGeoPanoramaHdUrl(tok, 'ultra', { strict: false }))
  assert.ok(ultraMono.url.includes('&maxW=6144&v=2'))
})

test('computeSolarAltitudeDeg accurately distinguishes Nordic summer night sun vs winter darkness', async () => {
  const { computeSolarAltitudeDeg } = await import('../lib/impacto-play/geoguess/geoIntelMeta.ts')
  // Stockholm (59.33N, 18.06E) in late June at 18:00 UTC (~20:00 CEST) is still bright daylight (> 10°)
  const summerEvening = computeSolarAltitudeDeg(59.33, 18.06, new Date('2026-06-21T18:00:00Z'))
  assert.ok(summerEvening > 10, `Expected bright Nordic summer evening, got ${summerEvening.toFixed(1)}°`)

  // Stockholm in late June at 19:00 UTC (~21:00 CEST) is still bright golden-hour daylight (> 3°)
  const summerLate = computeSolarAltitudeDeg(59.33, 18.06, new Date('2026-06-21T19:00:00Z'))
  assert.ok(summerLate > 3, `Expected Nordic summer golden hour > 3°, got ${summerLate.toFixed(1)}°`)

  // Stockholm in late December at 16:00 UTC (~17:00 CET) is well below horizon (< 0°)
  const winterAfternoon = computeSolarAltitudeDeg(59.33, 18.06, new Date('2026-12-21T16:00:00Z'))
  assert.ok(winterAfternoon < 0, `Expected dark Nordic winter afternoon, got ${winterAfternoon.toFixed(1)}°`)
})

test('buildStreetGraphExpansion produces deterministic STAC-derived node IDs (collision-free merges)', async () => {
  const { buildStreetGraphExpansion } = await import('../lib/impacto-play/geoguess/infiniteEngine.ts')
  const anchor = {
    nodeId: 'n0',
    lat: -23.5505,
    lng: -46.6333,
    imageUrl: 'https://panoramax.openstreetmap.fr/n0.jpg',
    headingDeg: 0,
    stacId: 'stac-anchor',
    collectionId: 'col-1',
  }
  const candA = {
    stacId: 'stac-unique-a',
    collectionId: 'col-1',
    lat: -23.5503,
    lng: -46.6333,
    imageUrl: 'https://panoramax.openstreetmap.fr/a.jpg',
    imageHdUrl: null,
    headingDeg: 0,
    rank: 2,
    datetimeMs: 2,
    prevUrl: null,
    nextUrl: null,
  }
  const candB = {
    stacId: 'stac-unique-b',
    collectionId: 'col-1',
    lat: -23.5507,
    lng: -46.6333,
    imageUrl: 'https://panoramax.openstreetmap.fr/b.jpg',
    imageHdUrl: null,
    headingDeg: 0,
    rank: 0,
    datetimeMs: 0,
    prevUrl: null,
    nextUrl: null,
  }

  const gA = buildStreetGraphExpansion({ anchor, candidates: [candA], provider: 'panoramax' })
  const gB = buildStreetGraphExpansion({ anchor, candidates: [candB], provider: 'panoramax' })

  const idsA = Object.keys(gA.nodes).filter(k => k !== 'n0')
  const idsB = Object.keys(gB.nodes).filter(k => k !== 'n0')
  assert.equal(idsA.length, 1)
  assert.equal(idsB.length, 1)
  assert.notEqual(idsA[0], idsB[0], 'Distinct STAC panoramas must never collide on incremental node IDs')
  assert.ok(idsA[0].startsWith('s_') && idsB[0].startsWith('s_'))
})

test('public/maplibre-gl-worker.mjs matches installed maplibre-gl worker bundle', () => {
  const pubPath = path.join(process.cwd(), 'public/maplibre-gl-worker.mjs')
  const pkgPath = path.join(process.cwd(), 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs')
  const stripMap = s => s.replace(/\/\/# sourceMappingURL=.*$/gm, '').trim()
  assert.equal(
    stripMap(fs.readFileSync(pubPath, 'utf8')),
    stripMap(fs.readFileSync(pkgPath, 'utf8')),
    'Run npm run sync:maplibre-worker after updating maplibre-gl'
  )
})

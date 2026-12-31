import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

import { INFINITE_BRAZIL_ZONES, INFINITE_WORLD_ZONES } from '../lib/impacto-play/geoguess/infiniteZones.ts'
import {
  COUNTRY_SIGN_CLUES,
  clusterAndRankPanoramaxFeatures,
  hashGeoSpotUrl,
  selectBalancedInfiniteZones,
} from '../lib/impacto-play/geoguess/infiniteEngine.ts'
import { COUNTRY_BBOXES } from '../lib/impacto-play/geoguess/scopes.ts'
import { pickDestinationsForMatch } from '../lib/impacto-play/geoguess/scoring.ts'
import { GEOGUESS_DESTINATIONS_SEED } from '../lib/impacto-play/geoguess/destinationsSeed.ts'

const MAJOR_6 = ['Europa', 'Ásia', 'América do Norte', 'América do Sul', 'África', 'Oceania']

test('Catálogo de zonas 360° tem bboxes válidos, metadados completos e cobertura global verificada', () => {
  assert.ok(INFINITE_BRAZIL_ZONES.length >= 30)
  const brRegions = new Set(INFINITE_BRAZIL_ZONES.map(z => z.region))
  assert.equal(brRegions.size, 5, 'Todas as 5 regiões do Brasil devem estar presentes')

  for (const z of [...INFINITE_BRAZIL_ZONES, ...INFINITE_WORLD_ZONES]) {
    assert.equal(z.bbox.length, 4, `Bbox inválido em ${z.id}`)
    const [minLng, minLat, maxLng, maxLat] = z.bbox
    assert.ok(minLng < maxLng && minLat < maxLat, `Bbox invertido em ${z.id}`)
    assert.ok(COUNTRY_SIGN_CLUES[z.countryCode], `Sem COUNTRY_SIGN_CLUES para ${z.countryCode} (${z.id})`)
    assert.ok(COUNTRY_BBOXES[z.countryCode], `Sem COUNTRY_BBOXES para ${z.countryCode} (${z.id})`)
  }

  for (const cont of MAJOR_6) {
    const verified = INFINITE_WORLD_ZONES.filter(z => z.continent === cont && z.coverage360 !== 'low')
    assert.ok(verified.length >= 3, `Continente ${cont} precisa de >= 3 zonas high/medium (atual: ${verified.length})`)
  }
})

test('selectBalancedInfiniteZones: 100 partidas de 5 e 10 rodadas são equilibradas globalmente sem viés sul-americano', () => {
  for (let i = 0; i < 100; i++) {
    const picks5 = selectBalancedInfiniteZones({
      zones: INFINITE_WORLD_ZONES,
      roundCount: 5,
      isWorldMode: true,
      seed: `sim5-${i}`,
    })
    assert.equal(picks5.length, 5)
    assert.equal(new Set(picks5.map(z => z.continent)).size, 5, `Partida ${i} (5r) deveria ter 5 continentes distintos`)
    assert.equal(new Set(picks5.map(z => z.countryCode)).size, 5, `Partida ${i} (5r) deveria ter 5 países distintos`)
    assert.ok(picks5.filter(z => z.continent === 'América do Sul').length <= 1, `Partida ${i} (5r) excedeu 1 América do Sul`)
    assert.ok(picks5.filter(z => z.countryCode === 'BR').length <= 1, `Partida ${i} (5r) excedeu 1 Brasil`)
    assert.ok(picks5.every(z => z.coverage360 !== 'low'), `Partida ${i} (5r) selecionou zona low`)
  }

  for (let i = 0; i < 100; i++) {
    const picks10 = selectBalancedInfiniteZones({
      zones: INFINITE_WORLD_ZONES,
      roundCount: 10,
      isWorldMode: true,
      seed: `sim10-${i}`,
    })
    assert.equal(picks10.length, 10)
    const conts = new Set(picks10.map(z => z.continent))
    for (const c of MAJOR_6) {
      assert.ok(conts.has(c), `Partida ${i} (10r) faltou continente ${c}`)
    }
    assert.equal(new Set(picks10.map(z => z.countryCode)).size, 10, `Partida ${i} (10r) deveria ter 10 países distintos`)
    assert.ok(picks10.filter(z => z.continent === 'América do Sul').length <= 1, `Partida ${i} (10r) excedeu 1 América do Sul`)
    assert.ok(picks10.filter(z => z.countryCode === 'BR').length <= 1, `Partida ${i} (10r) excedeu 1 Brasil`)
    assert.ok(picks10.every(z => z.coverage360 !== 'low'), `Partida ${i} (10r) selecionou zona low`)
  }

  // Verify newly added continental corridors exist and are verified high/medium
  for (const cc of ['IS', 'GR', 'PL', 'RO', 'BG', 'MX', 'TN', 'ZA']) {
    const found = INFINITE_WORLD_ZONES.some(z => z.countryCode === cc && z.coverage360 !== 'low')
    assert.ok(found, `Corredor 360° verificado ausente para ${cc}`)
  }
})

test('selectBalancedInfiniteZones respeita recentZoneIds e recentCountryCodes', () => {
  const first = selectBalancedInfiniteZones({
    zones: INFINITE_WORLD_ZONES,
    roundCount: 5,
    isWorldMode: true,
    seed: 'cooldown-run-1',
  })
  const second = selectBalancedInfiniteZones({
    zones: INFINITE_WORLD_ZONES,
    roundCount: 5,
    isWorldMode: true,
    recentZoneIds: first.map(z => z.id),
    recentCountryCodes: first.map(z => z.countryCode),
    seed: 'cooldown-run-2',
  })
  const firstIds = new Set(first.map(z => z.id))
  const overlap = second.filter(z => firstIds.has(z.id))
  assert.equal(overlap.length, 0, `Nenhuma zona recente deveria repetir imediatamente: ${overlap.map(z => z.id).join(', ')}`)
})

test('pickDestinationsForMatch balanceia continentes em 10 rodadas e aplica LRU em recentIds', () => {
  for (let i = 0; i < 50; i++) {
    const picks = pickDestinationsForMatch({
      allDestinations: GEOGUESS_DESTINATIONS_SEED,
      mode: 'explorador_mundial',
      roundCount: 10,
      seed: `curated10-${i}`,
    })
    assert.equal(picks.length, 10)
    assert.equal(new Set(picks.map(p => p.destination.countryCode)).size, 10)
    const saCount = picks.filter(p => p.destination.continent === 'América do Sul').length
    const brCount = picks.filter(p => p.destination.countryCode === 'BR').length
    assert.ok(saCount <= 2, `Partida curada ${i} teve ${saCount} América do Sul`)
    assert.ok(brCount <= 1, `Partida curada ${i} teve ${brCount} Brasil`)
  }

  // LRU recycling on tiny pool (all items in recentIds, index 0 = most recently played)
  const tinyPool = GEOGUESS_DESTINATIONS_SEED.slice(0, 6)
  const recentIds = tinyPool.map(d => d.id) // [0]=newest .. [5]=oldest
  const lruPick = pickDestinationsForMatch({
    allDestinations: tinyPool,
    mode: 'explorador_mundial',
    roundCount: 1,
    recentIds,
    seed: 'lru-check-seed',
  })
  assert.equal(
    lruPick[0].destination.id,
    tinyPool[5].id,
    `LRU deveria reciclar o item mais antigo (${tinyPool[5].id}), mas retornou ${lruPick[0].destination.id}`
  )
})

test('clusterAndRankPanoramaxFeatures filtra lixo 2D/inclinado/baixa-res e aplica espaçamento >= 180m e teto por coleção', () => {
  const mkFeat = (id, col, lat, lng, overrides = {}) => ({
    id,
    collection: col,
    geometry: { coordinates: [lng, lat] },
    assets: {
      sd: { href: `https://example.org/sd/${id}.jpg` },
      hd: { href: `https://example.org/hd/${id}.jpg` },
    },
    properties: {
      datetime: '2025-03-10T10:00:00Z',
      'pers:pitch': 0,
      'pers:roll': 0,
      'view:azimuth': 90,
      'pers:interior_orientation': {
        field_of_view: 360,
        sensor_array_dimensions: [5760, 2880],
      },
      ...overrides.props,
    },
    links: overrides.links ?? [
      { rel: 'prev', href: `https://api.panoramax.xyz/api/collections/${col}/items/prev_${id}` },
      { rel: 'next', href: `https://api.panoramax.xyz/api/collections/${col}/items/next_${id}` },
    ],
  })

  const features = [
    // Bad: flat photo (fov 65)
    mkFeat('flat1', 'c_bad', 48.85, 2.35, {
      props: { 'pers:interior_orientation': { field_of_view: 65, sensor_array_dimensions: [4000, 3000] } },
    }),
    // Bad: low resolution (< 2048)
    mkFeat('lowres1', 'c_bad', 48.86, 2.36, {
      props: { 'pers:interior_orientation': { field_of_view: 360, sensor_array_dimensions: [1280, 640] } },
    }),
    // Bad: tilted pitch 35°
    mkFeat('tilt1', 'c_bad', 48.87, 2.37, {
      props: { 'pers:pitch': 35 },
    }),
    // Bad: portrait dimensions
    mkFeat('port1', 'c_bad', 48.88, 2.38, {
      props: { 'pers:interior_orientation': { field_of_view: 360, sensor_array_dimensions: [2000, 3000] } },
    }),
    // 20 frames stacked 10m apart in SAME collection
    ...Array.from({ length: 20 }, (_, i) => mkFeat(`seq_${i}`, 'col_a', 48.85 + i * 0.0001, 2.35)),
    // Farther frames in same collection (should be capped at 2)
    mkFeat('far_a1', 'col_a', 48.86, 2.35),
    mkFeat('far_a2', 'col_a', 48.87, 2.35),
    mkFeat('far_a3', 'col_a', 48.88, 2.35),
    // Distinct collections well spaced (> 180m)
    mkFeat('colb_1', 'col_b', 48.855, 2.355),
    mkFeat('colc_1', 'col_c', 48.865, 2.365),
    mkFeat('cold_1', 'col_d', 48.875, 2.375),
    mkFeat('cole_1', 'col_e', 48.885, 2.385),
  ]

  const clustered = clusterAndRankPanoramaxFeatures(features, {
    minDistanceM: 180,
    maxPerCollection: 2,
  })
  const ids = clustered.map(s => s.imageUrl)
  assert.ok(!ids.some(u => u.includes('flat1')), 'Foto plana deve ser rejeitada')
  assert.ok(!ids.some(u => u.includes('lowres1')), 'Foto baixa resolução deve ser rejeitada')
  assert.ok(!ids.some(u => u.includes('tilt1')), 'Foto inclinada deve ser rejeitada')
  assert.ok(!ids.some(u => u.includes('port1')), 'Foto retrato deve ser rejeitada')

  const colACount = clustered.filter(s => s.collectionId === 'col_a').length
  assert.ok(colACount <= 2, `Coleção col_a deveria ter no máximo 2 spots, teve ${colACount}`)
  assert.ok(clustered.length >= 5, `Esperado >= 5 spots limpos, obteve ${clustered.length}`)

  // Respects excludeUrlHashes and excludeCollections
  const excludedHash = hashGeoSpotUrl('https://example.org/sd/colb_1.jpg')
  const filtered = clusterAndRankPanoramaxFeatures(features, {
    excludeUrlHashes: new Set([excludedHash]),
    excludeCollections: new Set(['col_a']),
    minDistanceM: 180,
    maxPerCollection: 2,
  })
  assert.ok(!filtered.some(s => s.imageUrl.includes('colb_1')), 'URL excluída não pode retornar')
  assert.ok(!filtered.some(s => s.collectionId === 'col_a'), 'Coleção excluída não pode retornar')
})

test('Regressão: desafio_diario determinístico e escopos estritos isolados', () => {
  const d1 = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'desafio_diario',
    roundCount: 5,
    seed: '2026-12-31',
  }).map(r => r.destination.id)
  const d2 = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'desafio_diario',
    roundCount: 5,
    recentIds: d1,
    seed: '2026-12-31',
  }).map(r => r.destination.id)
  assert.deepEqual(d1, d2)

  const brPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'brasil_explorer',
    roundCount: 5,
    seed: 'br-reg-2026',
  })
  assert.ok(brPicks.every(p => p.destination.countryCode === 'BR'))
  assert.equal(new Set(brPicks.map(p => String(p.destination.stateRegion || '').split('•')[1]?.trim())).size, 5)

  const jpPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    targetCountryCode: 'JP',
    seed: 'jp-reg-2026',
  })
  assert.ok(jpPicks.every(p => p.destination.countryCode === 'JP'))

  const nePicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'brasil_explorer',
    roundCount: 5,
    targetBrazilRegion: 'Nordeste',
    seed: 'ne-reg-2026',
  })
  assert.ok(nePicks.every(p => p.destination.countryCode === 'BR' && String(p.destination.stateRegion || '').includes('Nordeste')))
})

test('Fase 2: 10 partidas consecutivas curadas (all e ef1) sem spam de Antártida, 0 repetições em ef1 e <=1 América do Sul', () => {
  for (const seg of ['all', 'ef1']) {
    let recentIds = []
    let recentCountryCodes = []
    const seenIds = new Set()
    let repeats = 0
    let aqCount = 0

    for (let m = 0; m < 10; m++) {
      const picks = pickDestinationsForMatch({
        allDestinations: GEOGUESS_DESTINATIONS_SEED,
        mode: 'explorador_mundial',
        roundCount: 10,
        segment: seg,
        recentIds,
        recentCountryCodes,
        seed: `f2:${seg}:${m}`,
      })
      assert.equal(picks.length, 10)
      const sa = picks.filter(p => p.destination.continent === 'América do Sul').length
      const br = picks.filter(p => p.destination.countryCode === 'BR').length
      assert.ok(sa <= 1, `seg=${seg} m=${m} teve ${sa} América do Sul (esperado <= 1)`)
      assert.ok(br <= 1, `seg=${seg} m=${m} teve ${br} Brasil (esperado <= 1)`)
      for (const p of picks) {
        if (seenIds.has(p.destination.id)) repeats++
        seenIds.add(p.destination.id)
        if (p.destination.continent === 'Antártida') aqCount++
      }
      recentIds = [...picks.map(p => p.destination.id), ...recentIds].slice(0, 180)
      recentCountryCodes = [...picks.map(p => p.destination.countryCode), ...recentCountryCodes].slice(0, 25)
    }

    assert.equal(repeats, 0, `seg=${seg} teve ${repeats} repetições em 100 rodadas seguidas`)
    assert.ok(aqCount <= 3, `seg=${seg} teve ${aqCount} aparições de Antártida em 10 partidas (esperado <= 3)`)
  }
})

test('Fase 2: filtro Panoramax rejeita noite, indoor/tunnel, standalone quando há sequências e GPS ruim', () => {
  const mkFeat = (id, col, lat, lng, overrides = {}) => ({
    id,
    collection: col,
    geometry: { coordinates: [lng, lat] },
    assets: {
      sd: { href: `https://example.org/sd/${id}.jpg` },
      hd: { href: `https://example.org/hd/${id}.jpg` },
    },
    properties: {
      datetime: overrides.datetime ?? '2025-05-10T12:00:00Z',
      'pers:pitch': 0,
      'pers:roll': 0,
      'quality:horizontal_accuracy': overrides.horizAcc ?? 5,
      'panoramax:horizontal_pixel_density': overrides.pxDensity ?? 16,
      semantics: overrides.semantics ?? [],
      'original_file:name': overrides.fileName ?? `${id}.jpg`,
      'pers:interior_orientation': {
        field_of_view: 360,
        sensor_array_dimensions: [5760, 2880],
      },
    },
    links: overrides.links ?? [
      { rel: 'prev', href: `https://api.panoramax.xyz/api/collections/${col}/items/prev_${id}` },
      { rel: 'next', href: `https://api.panoramax.xyz/api/collections/${col}/items/next_${id}` },
    ],
  })

  const features = [
    // Good daylight road sequence at lng=0 -> localHour=12:00
    mkFeat('good_seq_1', 'col_good', 48.85, 0.0),
    // Nighttime shot at lng=0 -> localHour=02:00
    mkFeat('night_1', 'col_n', 48.86, 0.01, { datetime: '2025-05-10T02:00:00Z' }),
    // Indoor semantics
    mkFeat('indoor_1', 'col_i', 48.87, 0.02, { semantics: [{ key: 'location', value: 'indoor' }] }),
    // Tunnel filename
    mkFeat('tunnel_1', 'col_t', 48.88, 0.03, { fileName: 'subway_tunnel_01.jpg' }),
    // Standalone (no prev/next) should be dropped because good_seq_1 exists
    mkFeat('standalone_1', 'col_s', 48.89, 0.04, { links: [] }),
    // Bad GPS accuracy (> 50m)
    mkFeat('badgps_1', 'col_g', 48.90, 0.05, { horizAcc: 85 }),
    // Blurry low pixel density (< 8)
    mkFeat('blur_1', 'col_b', 48.91, 0.06, { pxDensity: 4 }),
  ]

  const kept = clusterAndRankPanoramaxFeatures(features, { minDistanceM: 100, maxPerCollection: 2 })
  assert.deepEqual(
    kept.map(s => s.imageUrl),
    ['https://example.org/sd/good_seq_1.jpg']
  )

  // With allowNight=true, night_1 becomes eligible
  const keptWithNight = clusterAndRankPanoramaxFeatures(features, {
    minDistanceM: 100,
    maxPerCollection: 2,
    allowNight: true,
  })
  assert.ok(keptWithNight.some(s => s.imageUrl.includes('night_1')))
})

test('Fase 2: sem fetchWikimediaGeoSpot em generateInfiniteMatchDestinations e sem URLs ruins no catálogo', () => {
  const engineSrc = fs.readFileSync('lib/impacto-play/geoguess/infiniteEngine.ts', 'utf8')
  const genBody = engineSrc.slice(engineSrc.indexOf('export async function generateInfiniteMatchDestinations'))
  assert.ok(!genBody.includes('fetchWikimediaGeoSpot('), 'generateInfiniteMatchDestinations não deve chamar fetchWikimediaGeoSpot')

  const bannedSubstrings = [
    'Ayutthaya_World_Heritage_sign',
    'Kruger_Zebra',
    'Copan_sculpture',
    'Basecat.JPG',
    'Global_Citizen_Festival',
    'Museo_Naval_del_Caribe',
    'Ponte_JK_ser%C3%A1_interditada',
    'Female_polar_bear',
    'Ad%C3%A9lie_penguins',
    'Painted_window',
    'Grand_Salon_Carr',
  ]
  for (const d of GEOGUESS_DESTINATIONS_SEED) {
    const combined = `${d.imageUrl} ${d.imageSecondaryUrl || ''}`
    for (const bad of bannedSubstrings) {
      assert.ok(!combined.includes(bad), `URL banida encontrada em ${d.id}: ${bad}`)
    }
  }
  const secondaryCount = GEOGUESS_DESTINATIONS_SEED.filter(d => d.imageSecondaryUrl).length
  assert.ok(secondaryCount >= 80, `secondaryCount caiu abaixo de 80: ${secondaryCount}`)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_MODE_IDS,
  ALL_GEOGUESS_POWER_IDS,
  CONTINENT_BOUNDS,
  GEO_CAREER_PRESETS,
  GEO_IMAGE_QUALITY_OPTIONS,
  GEOGUESS_EVENTS,
  GEOGUESS_MODES,
  GEOGUESS_MOMENTS,
  GEOGUESS_POWERS,
  GEOGUESS_RANKS,
  evaluateGeoCareerProgress,
  getEffectiveGeoRanks,
  getGeoRankByXp,
  normalizeGeoCareerConfig,
} from '../lib/impacto-play/geoguess/types.ts'
import { GEOGUESS_DESTINATIONS_SEED } from '../lib/impacto-play/geoguess/destinationsSeed.ts'
import {
  bearingToCardinalPt,
  computeBearingDegrees,
  computeBotRaceProgress,
  computeMatchErrorStats,
  computeOffsetCircleCenter,
  computeRoundScore,
  evaluateSpecialMoments,
  formatDistanceKm,
  getGeoBots,
  haversineDistanceKm,
  pickDestinationsForMatch,
  reconcilePassportBestErrorKm,
  redactGeoPowerSpoilers,
} from '../lib/impacto-play/geoguess/scoring.ts'
import {
  BRAZIL_REGIONS,
  compareMedalTier,
  computeSoloMedalPct,
  evaluateSoloMedal,
  getAvailableCountries,
  getContinentMasteryTarget,
  getNextMedalInfo,
  getScopeKey,
  mergeSoloMedalRecord,
  reconcileSoloMedals,
  resolveGeoScopeConfig,
} from '../lib/impacto-play/geoguess/scopes.ts'
import { buildGeoCosmeticsCatalog } from '../lib/impacto-play/geoguess/cosmetics.ts'
import {
  PLAY_REWARD_SOURCES,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'
import {
  createDefaultGeoEventEffects,
  createDefaultGeoPowerEffects,
  getGeoEventScoreMultiplier,
  getGeoEventTimeOverrideSec,
  normalizeGeoEventEffects,
  normalizeGeoPowerEffects,
} from '../lib/impacto-play/geoguess/geoEffectsConfig.ts'
import { getTotalCompetitiveWins } from '../lib/impacto-play/types.ts'
import {
  buildGeoGuessMatchHistoryItem,
  computeGeoGuessDetailedStats,
} from '../lib/impacto-play/unifiedHistory.ts'
import {
  PLAY_ACHIEVEMENTS_CATALOG,
  PLAY_MISSIONS_CATALOG,
  inferPlayCatalogGameId,
} from '../lib/impacto-play/achievementsEngine.ts'
import {
  COUNTRY_SIGN_CLUES,
  INFINITE_BRAZIL_ZONES,
  INFINITE_WORLD_ZONES,
  buildStreetGraphExpansion,
  clusterAndRankPanoramaxFeatures,
  fetchPanoramaxSpot,
  isSafeExternalImageUrl,
} from '../lib/impacto-play/geoguess/infiniteEngine.ts'
import {
  clearGeoMediaHealthCachesForTests,
  isGenericBinaryOrMissingMime,
  isUnhealthyGeoMediaHost,
  markUnhealthyGeoMediaHost,
  normalizeDeclaredImageMime,
  probeGeoMediaImageUrl,
  resolveUpstreamImageResponse,
  sniffRasterImageMime,
} from '../lib/impacto-play/geoguess/imageMime.ts'
import {
  GEO_ROOM_LIFECYCLE_LIMITS,
  applyParticipantLeave,
  isGeoLobbyRoom,
  isGeoRoomVisibleInLobby,
  reconcileGeoRoomState,
  shouldAutoResolveWaitingRound,
} from '../lib/impacto-play/geoguess/roomLifecycle.ts'

function readRepo(rel) {
  return fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
}

test('Impacto GeoGuess: 54 modos (45 desafios temáticos), 12 patentes e 9 momentos completos', () => {
  assert.equal(GEOGUESS_MODES.length, 54)
  assert.equal(ALL_GEOGUESS_MODE_IDS.length, 54)
  assert.equal(ALL_GEOGUESS_POWER_IDS.length, 11)
  assert.equal(ALL_GEOGUESS_EVENT_IDS.length, 12)
  assert.equal(GEOGUESS_RANKS.length, 12)
  assert.equal(Object.keys(GEOGUESS_MOMENTS).length, 9)

  assert.equal(GEOGUESS_RANKS[0].title, 'Viajante Iniciante')
  assert.equal(GEOGUESS_RANKS[8].title, 'Guardião do Planeta')
  assert.equal(GEOGUESS_RANKS[11].title, 'Oráculo da Terra')
  assert.equal(getGeoRankByXp(0).rank.title, 'Viajante Iniciante')
  assert.equal(getGeoRankByXp(165000).rank.title, 'Oráculo da Terra')

  assert.ok(GEOGUESS_EVENTS.pontos_dobrados.scoreMultiplier === 2)
  assert.ok(GEOGUESS_EVENTS.destino_relampago.timeOverrideSec === 20)
  assert.ok(GEOGUESS_POWERS.raio_geografico.rarity === 'epic')
  for (const removedPower of [
    'visao_satelite',
    'tradutor_universal',
    'segunda_chance',
    'zoom_especial',
    'eliminador',
    'rota_alternativa',
    'escudo_explorador',
    'gps_lendario',
  ]) {
    assert.ok(!ALL_GEOGUESS_POWER_IDS.includes(removedPower), `Poder removido ainda existe: ${removedPower}`)
  }
  for (const removedEvent of [
    'expedicao_polar',
    'mundo_tropical',
    'ilhas_misteriosas',
    'desafio_urbano',
    'destino_extremo',
  ]) {
    assert.ok(!ALL_GEOGUESS_EVENT_IDS.includes(removedEvent), `Evento removido ainda existe: ${removedEvent}`)
  }
})

test('Impacto GeoGuess: catálogo expandido tem 480+ destinos reais verificados cobrindo Brasil e 90+ países', () => {
  assert.ok(GEOGUESS_DESTINATIONS_SEED.length >= 480, `Esperado >= 480 destinos, obtido ${GEOGUESS_DESTINATIONS_SEED.length}`)

  const ids = new Set()
  const urls = new Set()
  const countries = new Set()
  const continents = new Set()
  const brazilRegions = new Set()
  let brazilCount = 0
  let historicalCount = 0
  let secondaryCount = 0
  let aerialCount = 0
  let nightCount = 0
  let polarCount = 0
  let tropicalCount = 0
  let islandCount = 0
  let extremeCount = 0

  for (const d of GEOGUESS_DESTINATIONS_SEED) {
    assert.ok(!ids.has(d.id), `ID duplicado: ${d.id}`)
    ids.add(d.id)
    assert.ok(!urls.has(d.imageUrl), `imageUrl duplicada em ${d.id}: ${d.imageUrl}`)
    urls.add(d.imageUrl)
    assert.ok(d.lat >= -90 && d.lat <= 90, `Lat inválida em ${d.id}`)
    assert.ok(d.lng >= -180 && d.lng <= 180, `Lng inválida em ${d.id}`)
    assert.ok(d.imageUrl.startsWith('https://'), `URL não-HTTPS em ${d.id}`)
    assert.ok(d.imageAttribution.length > 0, `Sem atribuição em ${d.id}`)
    assert.ok(d.imageLicense.length > 0, `Sem licença em ${d.id}`)
    assert.ok(d.curiosity && d.culturalFact && d.historicalFact && d.environmentalFact, `Fato educativo faltando em ${d.id}`)

    countries.add(d.countryCode)
    continents.add(d.continent)
    if (d.countryCode === 'BR') {
      brazilCount++
      if (d.stateRegion) {
        const part = d.stateRegion.split('•')[1]?.trim()
        if (part) brazilRegions.add(part)
      }
    }
    if (d.imageHistoricalUrl) historicalCount++
    if (d.imageSecondaryUrl) secondaryCount++
    if (d.categories.includes('aerea')) aerialCount++
    if (d.categories.includes('noturno')) nightCount++
    if (d.categories.includes('polar')) polarCount++
    if (d.categories.includes('tropical')) tropicalCount++
    if (d.categories.includes('ilha')) islandCount++
    if (d.categories.includes('extremo')) extremeCount++
  }

  assert.ok(countries.size >= 90, `Esperado >= 90 países distintos, obtido ${countries.size}`)
  assert.ok(brazilCount >= 80, `Esperado >= 80 destinos no Brasil, obtido ${brazilCount}`)
  assert.ok(continents.has('América do Sul'))
  assert.ok(continents.has('América do Norte'))
  assert.ok(continents.has('América Central'))
  assert.ok(continents.has('Europa'))
  assert.ok(continents.has('África'))
  assert.ok(continents.has('Ásia'))
  assert.ok(continents.has('Oceania'))
  assert.ok(continents.has('Antártida'))
  assert.equal(brazilRegions.size, 5, `Esperado 5 regiões do Brasil, obtido: ${Array.from(brazilRegions).join(', ')}`)
  assert.ok(historicalCount >= 25, `Esperado >= 25 fotos históricas reais, obtido ${historicalCount}`)
  assert.ok(secondaryCount >= 80, `Esperado >= 80 fotos secundárias reais, obtido ${secondaryCount}`)
  assert.ok(aerialCount >= 50)
  assert.ok(nightCount >= 30)
  assert.ok(polarCount >= 20)
  assert.ok(tropicalCount >= 40)
  assert.ok(islandCount >= 30)
  assert.ok(extremeCount >= 35)
})

test('Impacto GeoGuess: anti-repetição (recentIds), diversidade geográfica e proteção de bundle cliente', () => {
  // scopes.ts NÃO deve importar destinationsSeed, expandedLandmarks nem challengeLandmarks (bundle leve + anti-spoiler)
  const scopesSrc = readRepo('lib/impacto-play/geoguess/scopes.ts')
  assert.ok(!scopesSrc.includes('destinationsSeed'), 'scopes.ts não deve importar destinationsSeed')
  assert.ok(!scopesSrc.includes('expandedLandmarks'), 'scopes.ts não deve importar expandedLandmarks')
  assert.ok(!scopesSrc.includes('challengeLandmarks'), 'scopes.ts não deve importar challengeLandmarks')
  assert.ok(scopesSrc.includes('countryIndex'), 'scopes.ts deve usar countryIndex leve')

  // Teto justo de meta de continente após expansão da biblioteca
  assert.equal(getContinentMasteryTarget(0), 1)
  assert.equal(getContinentMasteryTarget(3), 3)
  assert.equal(getContinentMasteryTarget(10), 4)
  assert.equal(getContinentMasteryTarget(40), 10)
  assert.equal(getContinentMasteryTarget(160), 15)

  // Diversidade geográfica no mundo: 5 rodadas -> 5 países distintos e múltiplos continentes
  const worldPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    seed: 'spread-world-2026',
  })
  assert.equal(worldPicks.length, 5)
  assert.equal(new Set(worldPicks.map(p => p.destination.countryCode)).size, 5)
  assert.ok(new Set(worldPicks.map(p => p.destination.continent)).size >= 4)

  // Diversidade regional no Brasil: 5 rodadas -> 5 regiões distintas
  const brPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'brasil_explorer',
    roundCount: 5,
    seed: 'spread-br-2026',
  })
  assert.equal(brPicks.length, 5)
  const brRegs = new Set(brPicks.map(p => String(p.destination.stateRegion || '').split('•')[1]?.trim()))
  assert.equal(brRegs.size, 5, `Esperado 5 regiões distintas no Brasil, obtido: ${Array.from(brRegs).join(', ')}`)

  // recentIds empurra os destinos recentes para o fim da fila
  const poolSubset = GEOGUESS_DESTINATIONS_SEED.slice(0, 10)
  const firstRunIds = poolSubset.slice(0, 5).map(d => d.id)
  const secondRun = pickDestinationsForMatch({
    allDestinations: poolSubset,
    mode: 'explorador_mundial',
    roundCount: 5,
    recentIds: firstRunIds,
    seed: 'recent-avoid-seed',
  })
  const recentHits = secondRun.filter(p => firstRunIds.includes(p.destination.id)).length
  assert.equal(recentHits, 0, `recentIds deveria evitar os 5 recentes quando há 5 inéditos (hits: ${recentHits})`)
})

test('Impacto GeoGuess: Haversine, Bússola Mágica e Raio Geográfico', () => {
  // Rio de Janeiro -> São Paulo ≈ 357 km
  const distRioSp = haversineDistanceKm(-22.9068, -43.1729, -23.5505, -46.6333)
  assert.ok(distRioSp > 345 && distRioSp < 375, `Distância Rio-SP inesperada: ${distRioSp}`)

  // Zero distance on exact point
  assert.equal(haversineDistanceKm(-22.9519, -43.2105, -22.9519, -43.2105), 0)

  // Bearing: from SP (-23.55, -46.63) to Manaus (-3.12, -60.02) is roughly NW
  const brng = computeBearingDegrees(-23.55, -46.63, -3.12, -60.02)
  assert.ok(bearingToCardinalPt(brng).includes('Noroeste'))

  // Offset circle ALWAYS contains the target, and target is not dead-center
  const targetLat = 48.8584
  const targetLng = 2.2945
  const circle = computeOffsetCircleCenter(targetLat, targetLng, 350, 'seed-test-123')
  const distToCenter = haversineDistanceKm(targetLat, targetLng, circle.centerLat, circle.centerLng)
  assert.ok(distToCenter > 50 && distToCenter < 350, `Alvo fora do círculo GPS: ${distToCenter}`)
})

test('Impacto GeoGuess: pontuação, Pontos Dobrados, Palpite Duplo e Zoom Misterioso', () => {
  const perfect = computeRoundScore({ distanceKm: 5, mapScope: 'world' })
  assert.equal(perfect.finalScore, 5000)

  const doubled = computeRoundScore({ distanceKm: 5, mapScope: 'world', eventId: 'pontos_dobrados' })
  assert.equal(doubled.finalScore, 10000)

  const dblGuess = computeRoundScore({ distanceKm: 5, mapScope: 'world', doubleGuessUsed: true })
  assert.equal(dblGuess.finalScore, 4600)

  // zoom_misterioso foi substituído pelos 45 desafios temáticos — bônus de zoom não se aplica aos modos atuais
  const zoomStandard = computeRoundScore({ distanceKm: 5, mapScope: 'world', mode: 'maravilhas_mundo', zoomScaleAtLock: 4.5 })
  assert.equal(zoomStandard.zoomBonus, 0)
  assert.equal(zoomStandard.finalScore, 5000)
})

test('Impacto GeoGuess: detecção dos momentos especiais e Desafio Diário determinístico', () => {
  const extremeDest = GEOGUESS_DESTINATIONS_SEED.find(d => d.categories.includes('extremo'))
  const moments = evaluateSpecialMoments({
    distanceKm: 12,
    mapScope: 'world',
    destination: extremeDest,
    isNewCountry: true,
    continentCombo: 3,
    rankDelta: 2,
    isMatchEnd: true,
    wonMatch: true,
    matchAvgScore: 4300,
  })
  assert.ok(moments.includes('PERFECT_GUESS'))
  assert.ok(moments.includes('CITY_MASTER'))
  assert.ok(moments.includes('COUNTRY_MASTER'))
  assert.ok(moments.includes('CONTINENT_COMBO'))
  assert.ok(moments.includes('WORLD_EXPLORER'))
  assert.ok(moments.includes('LEGENDARY_DISCOVERY'))
  assert.ok(moments.includes('EPIC_COMEBACK'))
  assert.ok(moments.includes('GLOBAL_DOMINATION'))

  const d1 = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'desafio_diario',
    roundCount: 5,
    seed: '2026-12-30',
  }).map(x => x.destination.id)
  const d2 = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'desafio_diario',
    roundCount: 5,
    seed: '2026-12-30',
  }).map(x => x.destination.id)
  assert.deepEqual(d1, d2)
})

test('Impacto GeoGuess: playConfig, cosméticos e integração no ecossistema Impacto Play', () => {
  assert.ok(PLAY_REWARD_SOURCES.includes('geoguess'))
  assert.equal(getTotalCompetitiveWins(3, 2, 4), 9)
  assert.equal(getTotalCompetitiveWins(3, 2), 5)

  const def = createDefaultImpactoPlayConfig()
  assert.equal(def.rules.geoguessEnabled, true)
  assert.equal(def.rules.geoguessAllowedModes.length, 54)
  assert.equal(def.rules.geoguessAllowedPowers.length, 8)
  assert.equal(def.rules.geoguessAllowedEvents.length, 6)

  // Legacy config (without geoguessModesCatalogVersion) auto-enables the 45 new challenge modes
  const normLegacy = normalizeImpactoPlayConfig({
    rules: {
      geoguessEnabled: false,
      geoguessAllowedModes: ['brasil_explorer', 'fake_mode'],
      geoguessAiDailyLimit: 9999,
      geoguessShopPriceAdjustPct: -50,
    },
  })
  assert.equal(normLegacy.rules.geoguessEnabled, false)
  assert.ok(normLegacy.rules.geoguessAllowedModes.includes('brasil_explorer'))
  assert.ok(!normLegacy.rules.geoguessAllowedModes.includes('fake_mode'))
  assert.equal(normLegacy.rules.geoguessAllowedModes.length, 46)
  assert.equal(normLegacy.rules.geoguessAiDailyLimit, 500)

  // Version 3 config strictly honors explicit admin restrictions
  const norm = normalizeImpactoPlayConfig({
    rules: {
      geoguessEnabled: false,
      geoguessModesCatalogVersion: 3,
      geoguessAllowedModes: ['brasil_explorer', 'fake_mode'],
      geoguessAiDailyLimit: 9999,
      geoguessShopPriceAdjustPct: -50,
    },
  })
  assert.equal(norm.rules.geoguessEnabled, false)
  assert.deepEqual(norm.rules.geoguessAllowedModes, ['brasil_explorer'])
  assert.equal(norm.rules.geoguessAiDailyLimit, 500)

  const cat = buildGeoCosmeticsCatalog(-50)
  const paid = cat.find(i => i.id === 'pack_canvas')
  const free = cat.find(i => i.id === 'pack_classic')
  assert.equal(free.priceCoins, 0)
  assert.equal(paid.priceCoins, 60)

  // Integration wiring checks
  assert.ok(readRepo('middleware.ts').includes("'/impacto-play/geo/admin'"))
  assert.ok(readRepo('next.config.ts').includes('tiles.openfreemap.org'))
  assert.ok(readRepo('next.config.ts').includes("source: '/impacto-play/geoguess'"))
  assert.ok(readRepo('next.config.ts').includes("destination: '/impacto-play/geo'"))
  const hubSrc = readRepo('components/impacto-play/hub/MultiGameHubView.tsx')
  assert.ok(hubSrc.includes('/impacto-play/geo'))
  assert.ok(hubSrc.includes('Impacto - Geo'))
  assert.ok(!hubSrc.includes('Impacto GeoGuess'))
  assert.ok(!hubSrc.includes('/impacto-play/geoguess'))
  assert.ok(readRepo('components/impacto-play/SidebarImpactoPlay.tsx').includes('geoGuessNavItems'))
  assert.ok(readRepo('app/impacto-play/ranking/page.tsx').includes('geoguess'))
  assert.ok(readRepo('app/impacto-play/configuracoes/page.tsx').includes('geoguessMapProvider'))
})

test('Impacto GeoGuess: imagens reais sem SVGs/mapas/logos em todas as URLs do catálogo', () => {
  const badPattern = /\.(svg|png)(\/|$|\?)|logo|flag_of|coat_of_arms|locator|blank|diagram|_map|map_of|\/wikipedia\/en\//i
  for (const d of GEOGUESS_DESTINATIONS_SEED) {
    assert.ok(!badPattern.test(d.imageUrl), `URL suspeita (primary) em ${d.id}: ${d.imageUrl}`)
    if (d.imageSecondaryUrl) {
      assert.ok(!badPattern.test(d.imageSecondaryUrl), `URL suspeita (secondary) em ${d.id}: ${d.imageSecondaryUrl}`)
    }
    if (d.imageHistoricalUrl) {
      assert.ok(!badPattern.test(d.imageHistoricalUrl), `URL suspeita (historical) em ${d.id}: ${d.imageHistoricalUrl}`)
    }
  }
})

test('Impacto GeoGuess: histórico unificado, missões e conquistas registrados', () => {
  const item = buildGeoGuessMatchHistoryItem({
    id: 'geo-test-1',
    player_id: 'p1',
    player_name: 'Ana Silva',
    mode: 'brasil_explorer',
    final_rank: 1,
    is_winner: true,
    total_score: 21500,
    avg_error_km: 42,
    best_error_km: 8,
    countries_hit: 5,
    perfect_guesses: 2,
    moments: ['PERFECT_GUESS'],
    powers_used: ['radar_continental'],
    xp_awarded: 120,
    coins_awarded: 45,
    geo_xp_awarded: 340,
    duration_seconds: 180,
    finished_at: '2026-12-30T12:00:00Z',
  })
  assert.equal(item.gameId, 'geoguess')
  assert.equal(item.sourceType, 'geoguess')
  assert.equal(item.outcome, 'victory')
  assert.equal(item.geoguessMeta?.geoModeLabel, 'Mapa do Brasil')

  const stats = computeGeoGuessDetailedStats([item], {
    matchesPlayed: 1,
    wins: 1,
    losses: 0,
    bestScore: 21500,
    extraStats: { countriesCount: 5, monumentsCount: 3, geoXp: 340, completedContinents: ['América do Sul'] },
  })
  assert.equal(stats.matchesPlayed, 1)
  assert.equal(stats.wins, 1)
  assert.equal(stats.countriesCount, 5)
  assert.equal(stats.bestErrorKm, 8)
  assert.equal(stats.completedContinents.length, 1)

  const geoMissions = PLAY_MISSIONS_CATALOG.filter(m => m.game_id === 'geoguess')
  const geoAchievements = PLAY_ACHIEVEMENTS_CATALOG.filter(a => a.game_id === 'geoguess')
  assert.ok(geoMissions.length >= 8, `Esperado >= 8 missões GeoGuess, obtido ${geoMissions.length}`)
  assert.ok(geoAchievements.length >= 10, `Esperado >= 10 conquistas GeoGuess, obtido ${geoAchievements.length}`)
  assert.ok(geoAchievements.some(a => a.id === 'ach-geo-continent-6'))
})

test('Impacto GeoGuess: modos solo sem bots, timeout autêntico e layout GeoGuessr', () => {
  const multiplayerIds = GEOGUESS_MODES.filter(m => m.isMultiplayer).map(m => m.id).sort()
  const soloModes = GEOGUESS_MODES.filter(m => !m.isMultiplayer)
  assert.equal(soloModes.length, 48)
  assert.deepEqual(multiplayerIds, [
    'corrida_global',
    'duelo_geografico',
    'expedicao_cooperativa',
    'interclasses',
    'sobrevivencia',
    'world_battle',
  ])

  const mapSrc = readRepo('components/impacto-play/geoguess/GeoInteractiveMap.tsx')
  assert.ok(mapSrc.includes('ResizeObserver'), 'GeoInteractiveMap deve usar ResizeObserver')
  assert.ok(mapSrc.includes('summaryRounds'), 'GeoInteractiveMap deve suportar summaryRounds')
  assert.ok(mapSrc.includes('/maplibre-gl-worker.mjs'), 'GeoInteractiveMap deve configurar worker local')

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('timedOut: true'), 'Timeout deve enviar timedOut: true')
  assert.ok(!matchSrc.includes('{ lat: 0, lng: 0 }'), 'Timeout não deve usar pin falso [0, 0]')
  assert.ok(matchSrc.includes('lastTakeoffKeyRef'), 'Takeoff deve deduplicar por sala e rodada')
  assert.ok(matchSrc.includes('takeoffTimerRef'), 'Takeoff deve controlar e limpar timeout')
  assert.ok(matchSrc.includes('prebootRoomCache'), 'Preboot cache deve ser seguro em StrictMode')
})

test('Impacto GeoGuess: Motor Infinito 360°, SSRF guard e governança Google cap', () => {
  const brRegions = new Set(INFINITE_BRAZIL_ZONES.map(z => z.region))
  assert.equal(brRegions.size, 5, 'Zonas do Brasil devem cobrir todas as 5 regiões')
  assert.ok(INFINITE_BRAZIL_ZONES.length >= 30)

  const continents = new Set(INFINITE_WORLD_ZONES.map(z => z.continent))
  for (const c of ['América do Sul', 'América do Norte', 'Europa', 'África', 'Ásia', 'Oceania']) {
    assert.ok(continents.has(c), `Continente faltando em INFINITE_WORLD_ZONES: ${c}`)
  }

  // SSRF guard checks
  assert.equal(isSafeExternalImageUrl('https://panoramax.openstreetmap.fr/derivates/a/sd.jpg'), true)
  assert.equal(isSafeExternalImageUrl('https://thumb.wikimedia.org/wikipedia/commons/a.jpg'), true)
  assert.equal(isSafeExternalImageUrl('https://maps.googleapis.com/maps/api/streetview?size=1280x720'), true)
  assert.equal(isSafeExternalImageUrl('http://panoramax.openstreetmap.fr/a.jpg'), false)
  assert.equal(isSafeExternalImageUrl('https://localhost/secret.png'), false)
  assert.equal(isSafeExternalImageUrl('https://127.0.0.1/secret.png'), false)
  assert.equal(isSafeExternalImageUrl('https://10.0.0.1/internal.jpg'), false)
  assert.equal(isSafeExternalImageUrl('https://169.254.169.254/latest/meta-data/'), false)
  assert.equal(isSafeExternalImageUrl('https://192.168.1.10/photo.jpg'), false)
  assert.equal(isSafeExternalImageUrl('https://metadata.google.internal/computeMetadata/v1/'), false)

  // Config normalization checks
  const norm = normalizeImpactoPlayConfig({
    rules: {
      geoguessInfiniteModeEnabled: true,
      geoguessStreetViewProvider: 'google_capped',
      geoguessGoogleMonthlyCap: 99999,
    },
  })
  assert.equal(norm.rules.geoguessInfiniteModeEnabled, true)
  assert.equal(norm.rules.geoguessStreetViewProvider, 'google_capped')
  assert.equal(norm.rules.geoguessGoogleMonthlyCap, 9500)

  const normInvalid = normalizeImpactoPlayConfig({
    rules: { geoguessStreetViewProvider: 'invalid_provider' },
  })
  assert.equal(normInvalid.rules.geoguessStreetViewProvider, 'auto_free')
})

test('Impacto GeoGuess: relógio só inicia quando a partida está carregada e jogável', () => {
  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(!matchSrc.includes('/api/impacto-play/geoguess/media?token='), 'Preload não deve usar ?token= (a rota lê ?t=)')
  assert.ok(matchSrc.includes('isRoundPlayable'), 'Relógio e timeout devem ser travados por isRoundPlayable')
  assert.ok(matchSrc.includes('clockActiveRoundKey !== currentRoundKey'), 'Auto-submit deve exigir relógio ativo na rodada atual')
  assert.ok(matchSrc.includes('performance.now()'), 'Relógio deve usar âncora monotônica performance.now()')
  assert.ok(!matchSrc.includes('room.roundStartedAt'), 'Relógio não deve iniciar a partir de room.roundStartedAt do servidor')

  assert.ok(readRepo('components/impacto-play/geoguess/GeoDestinationStage.tsx').includes('onReady?: (mediaToken?: string) => void'))
  assert.ok(readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx').includes('onReady?: (mediaToken?: string) => void'))
  assert.ok(readRepo('components/impacto-play/geoguess/GeoInteractiveMap.tsx').includes('onReadyChange?: (ready: boolean) => void'))
  assert.ok(matchSrc.includes('isRacePlayable'), 'Corrida Global deve manter gate de jogabilidade')
  assert.ok(matchSrc.includes('nextRoundMediaToken'), 'Corrida Global deve pré-carregar o próximo destino em background')
  assert.ok(matchSrc.includes('buzzerBeater'), 'Corrida Global deve enviar palpite buzzer-beater ao zerar o tempo')
  assert.ok(matchSrc.includes('raceScoreHidden'), 'Corrida Global deve ocultar placar até o final do tempo')
})

test('Impacto GeoGuess: partida finalizada não gera tela preta e sempre fornece resumo do pódio', () => {
  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes('export async function buildGeoMatchSummaryReadOnly('))
  assert.ok(storageSrc.includes('finishedSummary,'))
  assert.ok(!storageSrc.includes("currentDest && room.status !== 'finished'"))

  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(roomRouteSrc.includes('buildGeoMatchSummaryReadOnly'))
  assert.ok(roomRouteSrc.includes("!room.room_config?.unlimitedRounds && nextIdx >= room.round_count"))

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes("loadedRoom.status === 'finished'"))
  assert.ok(matchSrc.includes("json.isMatchFinished || json.room?.status === 'finished'"))
  assert.ok(matchSrc.includes("room.status === 'finished' ?"))
  assert.ok(matchSrc.includes(') : !rc ? ('))
})

test('Impacto GeoGuess: medalhas solo (Bronze/Prata/Ouro/Platina), escopos por país/região e calibração', () => {
  assert.equal(evaluateSoloMedal(9999, 25000), 'none')
  assert.equal(evaluateSoloMedal(10000, 25000), 'bronze')
  assert.equal(evaluateSoloMedal(14999, 25000), 'bronze')
  assert.equal(evaluateSoloMedal(15000, 25000), 'silver')
  assert.equal(evaluateSoloMedal(19999, 25000), 'silver')
  assert.equal(evaluateSoloMedal(20000, 25000), 'gold')
  assert.equal(evaluateSoloMedal(23999, 25000), 'gold')
  assert.equal(evaluateSoloMedal(24000, 25000), 'platinum')
  assert.equal(evaluateSoloMedal(25000, 25000), 'platinum')

  assert.ok(compareMedalTier('platinum', 'gold') > 0)
  assert.ok(compareMedalTier('gold', 'silver') > 0)
  assert.ok(compareMedalTier('silver', 'bronze') > 0)
  assert.ok(compareMedalTier('bronze', 'none') > 0)

  const next = getNextMedalInfo(75)
  assert.equal(next.nextTier, 'gold')
  assert.equal(next.pointsNeeded(25000, 18750), 1250)
  assert.equal(getNextMedalInfo(35).nextTier, 'bronze')
  assert.equal(getNextMedalInfo(55).nextTier, 'silver')
  assert.equal(getNextMedalInfo(85).nextTier, 'platinum')
  assert.equal(getNextMedalInfo(96).nextTier, null)

  const reconciled = reconcileSoloMedals({
    world: {
      scopeKey: 'world',
      scopeType: 'world',
      scopeLabel: 'Todo o Mundo',
      bestScore: 21418,
      maxPossibleScore: 25000,
      bestPct: 86,
      medal: 'silver',
      attempts: 12,
      achievedAt: '2026-12-01T00:00:00.000Z',
    },
    'country:BR': {
      scopeKey: 'country:BR',
      scopeType: 'country',
      scopeLabel: 'Brasil',
      countryCode: 'BR',
      bestScore: 10000,
      maxPossibleScore: 25000,
      bestPct: 40,
      medal: 'none',
      attempts: 2,
      achievedAt: '2026-12-01T00:00:00.000Z',
    },
    'country:JP': {
      scopeKey: 'country:JP',
      scopeType: 'country',
      scopeLabel: 'Japão',
      countryCode: 'JP',
      bestScore: 15000,
      maxPossibleScore: 25000,
      bestPct: 60,
      medal: 'bronze',
      attempts: 3,
      achievedAt: '2026-12-01T00:00:00.000Z',
    },
    'country:PT': {
      scopeKey: 'country:PT',
      scopeType: 'country',
      scopeLabel: 'Portugal',
      countryCode: 'PT',
      bestScore: 9999,
      maxPossibleScore: 25000,
      bestPct: 40,
      medal: 'none',
      attempts: 1,
      achievedAt: '2026-12-01T00:00:00.000Z',
    },
  })
  assert.equal(reconciled.world.medal, 'gold')
  assert.equal(reconciled['country:BR'].medal, 'bronze')
  assert.equal(reconciled['country:JP'].medal, 'silver')
  assert.equal(reconciled['country:PT'].medal, 'none')
  assert.equal(reconciled['country:PT'].bestPct, 39)

  // Multi-round percentages and boundary rounding (3, 5, 8, 10 rounds)
  assert.equal(computeSoloMedalPct(23900, 25000), 95)
  assert.equal(evaluateSoloMedal(23900, 25000), 'gold')
  assert.equal(computeSoloMedalPct(24000, 25000), 96)
  assert.equal(evaluateSoloMedal(24000, 25000), 'platinum')
  assert.equal(computeSoloMedalPct(14999, 15000), 99)
  assert.equal(evaluateSoloMedal(14999, 15000), 'platinum')
  assert.equal(computeSoloMedalPct(32000, 40000), 80)
  assert.equal(evaluateSoloMedal(32000, 40000), 'gold')
  assert.equal(computeSoloMedalPct(38399, 40000), 95)
  assert.equal(evaluateSoloMedal(38399, 40000), 'gold')
  assert.equal(computeSoloMedalPct(38400, 40000), 96)
  assert.equal(evaluateSoloMedal(38400, 40000), 'platinum')
  assert.equal(computeSoloMedalPct(40000, 50000), 80)
  assert.equal(evaluateSoloMedal(40000, 50000), 'gold')
  assert.equal(computeSoloMedalPct(48000, 50000), 96)
  assert.equal(evaluateSoloMedal(48000, 50000), 'platinum')
  assert.equal(getNextMedalInfo(86).pctNeeded, 10)
  assert.equal(getNextMedalInfo(96).pctNeeded, 0)

  // mergeSoloMedalRecord keeps bestScore and maxPossibleScore paired from the same match
  const r8Gold = mergeSoloMedalRecord(null, {
    scopeKey: 'world',
    scopeType: 'world',
    scopeLabel: 'Todo o Mundo',
    score: 32000,
    maxPossibleScore: 40000,
    nowIso: '2026-12-01T10:00:00.000Z',
  })
  assert.equal(r8Gold.record.bestPct, 80)
  assert.equal(r8Gold.record.medal, 'gold')

  const r5HigherPct = mergeSoloMedalRecord(r8Gold.record, {
    scopeKey: 'world',
    scopeType: 'world',
    scopeLabel: 'Todo o Mundo',
    score: 21418,
    maxPossibleScore: 25000,
    nowIso: '2026-12-02T10:00:00.000Z',
  })
  assert.equal(r5HigherPct.isNewRecord, true)
  assert.equal(r5HigherPct.record.bestScore, 21418)
  assert.equal(r5HigherPct.record.maxPossibleScore, 25000)
  assert.equal(r5HigherPct.record.bestPct, 86)
  assert.equal(r5HigherPct.record.medal, 'gold')

  const r5TiePct = mergeSoloMedalRecord(r8Gold.record, {
    scopeKey: 'world',
    scopeType: 'world',
    scopeLabel: 'Todo o Mundo',
    score: 20000,
    maxPossibleScore: 25000,
    nowIso: '2026-12-02T10:00:00.000Z',
  })
  assert.equal(r5TiePct.isNewRecord, false)
  assert.equal(r5TiePct.record.bestScore, 32000)
  assert.equal(r5TiePct.record.maxPossibleScore, 40000)
  assert.equal(r5TiePct.record.bestPct, 80)
  assert.equal(r5TiePct.record.medal, 'gold')

  const r10LowerPct = mergeSoloMedalRecord(r5HigherPct.record, {
    scopeKey: 'world',
    scopeType: 'world',
    scopeLabel: 'Todo o Mundo',
    score: 42000,
    maxPossibleScore: 50000,
    nowIso: '2026-12-03T10:00:00.000Z',
  })
  assert.equal(r10LowerPct.isNewRecord, false)
  assert.equal(r10LowerPct.record.bestScore, 21418)
  assert.equal(r10LowerPct.record.maxPossibleScore, 25000)
  assert.equal(r10LowerPct.record.bestPct, 86)

  const r8Platinum = mergeSoloMedalRecord(r5HigherPct.record, {
    scopeKey: 'world',
    scopeType: 'world',
    scopeLabel: 'Todo o Mundo',
    score: 38400,
    maxPossibleScore: 40000,
    nowIso: '2026-12-04T10:00:00.000Z',
  })
  assert.equal(r8Platinum.isNewRecord, true)
  assert.equal(r8Platinum.medalUpgraded, true)
  assert.equal(r8Platinum.record.bestScore, 38400)
  assert.equal(r8Platinum.record.maxPossibleScore, 40000)
  assert.equal(r8Platinum.record.bestPct, 96)
  assert.equal(r8Platinum.record.medal, 'platinum')

  // Legacy corrupted record (bestScore > maxPossibleScore) must never promote to platinum
  const healedLegacy = reconcileSoloMedals({
    world: {
      scopeKey: 'world',
      scopeType: 'world',
      scopeLabel: 'Todo o Mundo',
      bestScore: 32000,
      maxPossibleScore: 25000,
      bestPct: 86,
      medal: 'platinum',
      attempts: 12,
      achievedAt: '2026-12-01T00:00:00.000Z',
    },
  })
  assert.equal(healedLegacy.world.medal, 'gold')

  // Regression check: GeoSoloSetupDialog must compute next-medal gap in % instead of projected pts
  const soloDialogSrc = readRepo('components/impacto-play/geoguess/GeoSoloSetupDialog.tsx')
  assert.ok(
    !soloDialogSrc.includes('worldNextInfo.pointsNeeded(matchMaxPossible'),
    'GeoSoloSetupDialog não deve projetar pontos faltantes usando matchMaxPossible sobre bestPct'
  )
  assert.ok(
    soloDialogSrc.includes('Faltam +${worldNextPctGap}%'),
    'GeoSoloSetupDialog deve exibir a diferença percentual para a próxima medalha'
  )

  assert.equal(getScopeKey({ type: 'world', value: 'world', label: 'Mundo' }), 'world')
  assert.equal(getScopeKey({ type: 'continent', value: 'Europa', label: 'Europa' }), 'continent:Europa')
  assert.equal(getScopeKey({ type: 'brazil_region', value: 'Nordeste', label: 'Nordeste', countryCode: 'BR' }), 'brazil_region:Nordeste')
  assert.equal(getScopeKey({ type: 'country', value: 'JP', label: 'Japão', countryCode: 'JP' }), 'country:JP')

  assert.equal(BRAZIL_REGIONS.length, 5)
  const countries = getAvailableCountries()
  assert.ok(countries.length >= 60, `Esperado >= 60 países, obtido ${countries.length}`)
  assert.equal(countries[0].code, 'BR')

  const worldCfg = resolveGeoScopeConfig({ type: 'world', value: 'world', label: 'Todo o Mundo' })
  const jpCfg = resolveGeoScopeConfig({ type: 'country', value: 'JP', label: 'Japão', countryCode: 'JP' })
  const ptCfg = resolveGeoScopeConfig({ type: 'country', value: 'PT', label: 'Portugal', countryCode: 'PT' })
  assert.ok(worldCfg.decayKm > jpCfg.decayKm)
  assert.ok(jpCfg.decayKm >= ptCfg.decayKm)
  assert.ok(Array.isArray(jpCfg.bounds) && jpCfg.bounds.length === 2)
  assert.ok(Array.isArray(ptCfg.bounds) && ptCfg.bounds.length === 2)

  // Strict country & region isolation in pickDestinationsForMatch
  const jpPicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 3,
    targetCountryCode: 'JP',
    seed: 'test-jp-strict',
  })
  assert.ok(jpPicks.length >= 1)
  for (const p of jpPicks) {
    assert.equal(p.destination.countryCode, 'JP', `Esperado apenas JP, recebido ${p.destination.countryCode}`)
  }

  const nePicks = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'brasil_explorer',
    roundCount: 3,
    targetBrazilRegion: 'Nordeste',
    seed: 'test-ne-strict',
  })
  assert.ok(nePicks.length >= 1)
  for (const p of nePicks) {
    assert.equal(p.destination.countryCode, 'BR')
    assert.ok(String(p.destination.stateRegion || '').includes('Nordeste'))
  }
})

test('Impacto GeoGuess: 15+ bots únicos, progresso determinístico na Corrida Global e wiring de lobbies', () => {
  const bots = getGeoBots(15, 'stress-test-bots')
  assert.equal(bots.length, 15)
  assert.equal(new Set(bots.map(b => b.id)).size, 15)

  const easy1 = computeBotRaceProgress({ botId: 'bot-luna', difficulty: 'easy', elapsedSec: 60, seed: 'r1' })
  const easy2 = computeBotRaceProgress({ botId: 'bot-luna', difficulty: 'easy', elapsedSec: 120, seed: 'r1' })
  const hard2 = computeBotRaceProgress({ botId: 'bot-luna', difficulty: 'hard', elapsedSec: 120, seed: 'r1' })
  assert.ok(easy2 >= easy1)
  assert.ok(hard2 >= easy2)
  assert.equal(
    computeBotRaceProgress({ botId: 'bot-luna', difficulty: 'medium', elapsedSec: 90, seed: 'r1' }),
    computeBotRaceProgress({ botId: 'bot-luna', difficulty: 'medium', elapsedSec: 90, seed: 'r1' })
  )

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('GeoWaitingLobby'))
  assert.ok(matchSrc.includes('waitingForOthers'))
  assert.ok(matchSrc.includes('corrida_global'))
  assert.ok(matchSrc.includes('raceRemainingMs'))
  assert.ok(!matchSrc.includes('room.roundStartedAt'))

  const lobbySrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(lobbySrc.includes('GeoSoloSetupDialog'))

  const createSrc = readRepo('components/impacto-play/geoguess/GeoCreateRoomDialog.tsx')
  assert.ok(createSrc.includes('openHumanCapacity'))
  assert.ok(createSrc.includes('unlimitedRounds'))
  assert.ok(createSrc.includes('noRoundTimer'))
  assert.ok(createSrc.includes('teamFormat'))
})

test('Impacto GeoGuess: auditoria profunda de Poderes & Eventos (anti-spoiler, bounds, lock, satélite, 2ª chance, FX)', () => {
  // 1. CONTINENT_BOUNDS com longitudes sempre dentro de [-180, 180]
  for (const [continent, [[west, south], [east, north]]] of Object.entries(CONTINENT_BOUNDS)) {
    assert.ok(west >= -180 && west <= 180, `West inválido em ${continent}: ${west}`)
    assert.ok(east >= -180 && east <= 180, `East inválido em ${continent}: ${east}`)
    assert.ok(south >= -90 && south <= 90, `South inválido em ${continent}: ${south}`)
    assert.ok(north >= -90 && north <= 90, `North inválido em ${continent}: ${north}`)
  }

  // 2. Redação anti-spoiler em pistas de poderes
  const redacted = redactGeoPowerSpoilers(
    'Inaugurado em Tóquio, é o coração cultural do Japão.',
    { name: 'Torre de Tóquio', city: 'Tóquio', country: 'Japão' }
  )
  assert.ok(!redacted.toLowerCase().includes('tóquio'), `Vazou cidade: ${redacted}`)
  assert.ok(!redacted.toLowerCase().includes('japão'), `Vazou país: ${redacted}`)

  // 3. Pistas de placas do motor infinito não entregam cidade/país
  assert.ok(Object.keys(COUNTRY_SIGN_CLUES).length >= 35)
  assert.ok(COUNTRY_SIGN_CLUES.JP.original.includes('止まれ'))
  assert.ok(!COUNTRY_SIGN_CLUES.JP.translated.toLowerCase().includes('tóquio'))
  assert.ok(!COUNTRY_SIGN_CLUES.FR.translated.toLowerCase().includes('paris'))

  // 4. Backend: withRoomLock, Corrida Global currentRoundIndex, satellite proxy e anti-spoiler
  const powerRouteSrc = readRepo('app/api/impacto-play/geoguess/power/route.ts')
  assert.ok(
    powerRouteSrc.includes('withRoomLock(lockKey') || powerRouteSrc.includes('withRoomLock(roomId'),
    'power/route.ts deve usar withRoomLock'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes("const activeRoundIdx = isGlobalRace ? (me.currentRoundIndex ?? 0) : params.room.current_round"))
  assert.ok(storageSrc.includes('redactGeoPowerSpoilers'))

  const mediaRouteSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  assert.ok(mediaRouteSrc.includes("overrideSlot === 'satellite'"))
  assert.ok(mediaRouteSrc.includes('World_Imagery/MapServer/export'))

  const guessRouteSrc = readRepo('app/api/impacto-play/geoguess/guess/route.ts')
  assert.ok(guessRouteSrc.includes('isEmptyTimeout'))

  // 5. Frontend: FX cinematográficos, SFX dedicados, showcase interativo, minFovRef 360° e mapa dinâmico
  const fxSrc = readRepo('components/impacto-play/geoguess/GeoPowerEventFX.tsx')
  assert.ok(fxSrc.includes('GeoPowerActivationCinematic'))
  assert.ok(fxSrc.includes('GeoEventIntroSplash'))
  assert.ok(fxSrc.includes('GeoEventAtmosphereLayer'))
  assert.ok(fxSrc.includes('onDoneRef'), 'GeoPowerActivationCinematic deve usar onDoneRef para evitar reset de timer')
  assert.ok(fxSrc.includes('onDismissRef'), 'GeoEventIntroSplash deve usar onDismissRef para evitar reset de timer')
  assert.ok(!fxSrc.includes('[state, onDone, reduceMotion]'), 'useEffect de poder não deve depender de onDone/state inteiro')
  assert.ok(!fxSrc.includes('[visible, eventId, onDismiss, reduceMotion]'), 'useEffect de evento não deve depender de onDismiss')
  assert.ok(!fxSrc.includes('rgba(2,6,23,0.72)'), 'GeoPowerActivationCinematic não deve escurecer a tela inteira em jogo')
  assert.ok(!fxSrc.includes('className="relative flex items-center justify-center"'), 'radar_continental deve usar absolute para não deslocar o card')

  const showcaseSrc = readRepo('components/impacto-play/geoguess/GeoPowersEventsShowcase.tsx')
  assert.ok(showcaseSrc.includes('Testar Efeito'))
  assert.ok(showcaseSrc.includes('Simular Evento'))

  const lobbySrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(lobbySrc.includes('GeoPowersEventsShowcase'))

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('GeoPowerActivationCinematic'))
  assert.ok(matchSrc.includes('GeoEventIntroSplash'))
  assert.ok(matchSrc.includes('GeoEventAtmosphereLayer'))
  assert.ok(matchSrc.includes('handlePowerFxDone'), 'Match page deve memoizar callback handlePowerFxDone')
  assert.ok(matchSrc.includes('handleDismissEventSplash'), 'Match page deve memoizar callback handleDismissEventSplash')
  assert.ok(!matchSrc.includes('onDone={() => setPowerFx(null)}'), 'Evitar callback inline em GeoPowerActivationCinematic')
  assert.ok(!matchSrc.includes('onDismiss={() => setEventSplashOpen(false)}'), 'Evitar callback inline em GeoEventIntroSplash')
  assert.ok(matchSrc.includes('geoSfx.eventAlert()'))

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('minFovRef.current'))

  const mapSrc = readRepo('components/impacto-play/geoguess/GeoInteractiveMap.tsx')
  assert.ok(mapSrc.includes('geo-radar-poly'))
  assert.ok(mapSrc.includes('geo-elim-polys'))
  assert.ok(mapSrc.includes('applyLayerModifiers'))
  assert.ok(!mapSrc.includes('}, [mapScope, provider, isSilentMap, isBorderless])'))
  assert.ok(!mapSrc.includes("map.on('styledata'"), 'GeoInteractiveMap não deve escutar styledata para evitar loop recursivo de setLayoutProperty')
  assert.ok(mapSrc.includes("map.on('style.load'"), 'GeoInteractiveMap deve escutar style.load em vez de styledata')
  assert.ok(mapSrc.includes('actualVis !== targetVis'), 'applyLayerModifiers deve evitar setLayoutProperty redundante')
  assert.ok(mapSrc.includes('cancelAnimationFrame(resizeRaf)'), 'ResizeObserver deve fazer debounce/cleanup')

  const powersBarSrc = readRepo('components/impacto-play/geoguess/GeoPowersBar.tsx')
  assert.ok(powersBarSrc.includes('Ativando '), 'Botão flutuante de poderes deve mostrar feedback imediato ao ativar')
})

test('Impacto GeoGuess: precisão de 1m, proteção contra 0m falso e auto-cura do passaporte', () => {
  // Partida sem palpites válidos não retorna 0 km falso
  assert.deepEqual(computeMatchErrorStats([]), { avgErrorKm: null, bestErrorKm: null })
  assert.deepEqual(computeMatchErrorStats([12.4, 0.35, 84.1]), { avgErrorKm: 32, bestErrorKm: 0.35 })

  // Precisão métrica no Haversine (~111 m entre 0.000 e 0.001 de latitude)
  const shortDist = haversineDistanceKm(0, 0, 0.001, 0)
  assert.ok(shortDist > 0.1 && shortDist < 0.12, `Esperado ~0.111 km, obtido ${shortDist}`)
  assert.equal(formatDistanceKm(0.0004), '< 1 m')
  assert.equal(formatDistanceKm(0.35), '350 m')

  // Auto-cura de passaporte corrompido com bestErrorKm = 0 sem nenhum carimbo 0
  const healedFromStamps = reconcilePassportBestErrorKm({
    stats: { bestErrorKm: 0 },
    discoveredCountries: [{ bestErrorKm: 18.5 }],
    discoveredMonuments: [{ bestErrorKm: 0.42 }],
  })
  assert.equal(healedFromStamps, 0.42)

  // Passaporte corrompido sem carimbos volta para null
  const healedEmpty = reconcilePassportBestErrorKm({
    stats: { bestErrorKm: 0 },
    discoveredCountries: [],
    discoveredMonuments: [],
  })
  assert.equal(healedEmpty, null)

  // Zero legítimo (com carimbo real 0) é preservado
  const genuineZero = reconcilePassportBestErrorKm({
    stats: { bestErrorKm: 0 },
    discoveredCountries: [{ bestErrorKm: 0 }],
    discoveredMonuments: [],
  })
  assert.equal(genuineZero, 0)

  // Histórico preserva precisão sub-km e ignora partida vazia com 0
  const subKmItem = buildGeoGuessMatchHistoryItem({
    id: 'geo-subkm',
    player_id: 'p1',
    player_name: 'José',
    mode: 'explorador_mundial',
    final_rank: 1,
    is_winner: true,
    total_score: 5000,
    avg_error_km: 0.35,
    best_error_km: 0.35,
    countries_hit: 1,
    perfect_guesses: 1,
    finished_at: '2026-12-30T12:00:00Z',
  })
  assert.equal(subKmItem.geoguessMeta?.bestErrorKm, 0.35)

  const timedOutEmptyItem = buildGeoGuessMatchHistoryItem({
    id: 'geo-empty-timeout',
    player_id: 'p1',
    player_name: 'José',
    mode: 'explorador_mundial',
    final_rank: 2,
    is_winner: false,
    total_score: 0,
    avg_error_km: 0,
    best_error_km: 0,
    countries_hit: 0,
    perfect_guesses: 0,
    finished_at: '2026-12-30T12:05:00Z',
  })
  const mergedStats = computeGeoGuessDetailedStats([subKmItem, timedOutEmptyItem], {
    matchesPlayed: 2,
    wins: 1,
    losses: 1,
    bestScore: 5000,
    extraStats: { bestErrorKm: 0, perfectGuesses: 0 },
  })
  assert.equal(mergedStats.bestErrorKm, 0.35)
})

test('Impacto GeoGuess: ciclo de vida de salas, isolamento solo/lobby, heartbeat, transferência de host e poda', () => {
  const baseMs = Date.parse('2026-12-30T18:00:00.000Z')
  const isoAt = deltaMs => new Date(baseMs + deltaMs).toISOString()

  const makeRoom = (overrides = {}) => ({
    id: 'room-test-1',
    host_player_id: 'p1',
    host_name: 'José',
    host_role: 'student',
    mode: 'world_battle',
    is_private: false,
    max_players: 4,
    round_duration_sec: 45,
    status: 'waiting',
    current_round: 0,
    round_started_at: null,
    started_at: null,
    ended_at: null,
    created_at: isoAt(-10_000),
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-5_000),
      hostLastSeenAt: isoAt(-5_000),
      hostAwaySince: null,
      participants: [
        {
          playerId: 'p1',
          playerName: 'José',
          isBot: false,
          isHost: true,
          eliminatedRound: null,
          lastSeenAt: isoAt(-5_000),
          awaySince: null,
          hasLeft: false,
          roundSubmissions: {},
        },
      ],
    },
    ...overrides,
  })

  // 1. Solo & Desafio Diário NEVER belong to the multiplayer lobby (new AND legacy)
  const soloNew = makeRoom({
    mode: 'desafio_diario',
    status: 'playing',
    started_at: isoAt(-5_000),
    room_config: {
      mode: 'desafio_diario',
      isLobbyRoom: false,
      lastActivityAt: isoAt(-2_000),
      participants: [{ playerId: 'p1', playerName: 'José', isBot: false, isHost: true }],
    },
  })
  assert.equal(isGeoLobbyRoom(soloNew), false)
  assert.equal(isGeoRoomVisibleInLobby(soloNew, { playerId: 'p2', isStaff: false }, baseMs), false)
  assert.equal(isGeoRoomVisibleInLobby(soloNew, { playerId: 'p1', isStaff: false }, baseMs), false)
  assert.equal(isGeoRoomVisibleInLobby(soloNew, { playerId: 'staff1', isStaff: true }, baseMs), false)

  const soloLegacyDaily = makeRoom({
    mode: 'desafio_diario',
    status: 'playing',
    started_at: isoAt(-5_000),
    room_config: {
      mode: 'desafio_diario',
      lastActivityAt: isoAt(-2_000),
      participants: [{ playerId: 'p1', playerName: 'José', isBot: false, isHost: true }],
    },
  })
  assert.equal(isGeoLobbyRoom(soloLegacyDaily), false)
  assert.equal(isGeoRoomVisibleInLobby(soloLegacyDaily, { playerId: 'p2', isStaff: false }, baseMs), false)

  // Staff thematic lobby room IS a lobby room
  const staffLobby = makeRoom({
    mode: 'brasil_explorer',
    host_role: 'teacher',
    host_player_id: 'prof1',
    room_config: { mode: 'brasil_explorer', isLobbyRoom: true, participants: [] },
  })
  assert.equal(isGeoLobbyRoom(staffLobby), true)
  assert.equal(isGeoRoomVisibleInLobby(staffLobby, { playerId: 'p2', isStaff: false }, baseMs), true)

  // 2. Waiting room visible publicly; playing room only visible to active participants or staff
  const waitingRoom = makeRoom()
  assert.equal(isGeoRoomVisibleInLobby(waitingRoom, { playerId: 'p2', isStaff: false }, baseMs), true)

  const playingRoom = makeRoom({
    status: 'playing',
    started_at: isoAt(-20_000),
    round_started_at: isoAt(-15_000),
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-5_000),
      participants: [
        { playerId: 'p1', playerName: 'José', isBot: false, isHost: true, lastSeenAt: isoAt(-5_000), hasLeft: false, roundSubmissions: {} },
        { playerId: 'p2', playerName: 'Maria', isBot: false, isHost: false, lastSeenAt: isoAt(-5_000), hasLeft: false, roundSubmissions: {} },
      ],
    },
  })
  assert.equal(isGeoRoomVisibleInLobby(playingRoom, { playerId: 'p3', isStaff: false }, baseMs), false)
  assert.equal(isGeoRoomVisibleInLobby(playingRoom, { playerId: 'p2', isStaff: false }, baseMs), true)
  assert.equal(isGeoRoomVisibleInLobby(playingRoom, { playerId: 'staff1', isStaff: true }, baseMs), true)

  // 3. applyParticipantLeave
  // 3a. Host leaving alone closes waiting lobby immediately
  const soloHostWait = makeRoom()
  const rLeaveAlone = applyParticipantLeave(soloHostWait, { playerId: 'p1' }, baseMs)
  assert.equal(rLeaveAlone.closed, true)
  assert.equal(soloHostWait.status, 'finished')
  assert.equal(soloHostWait.room_config.closedReason, 'host_left_empty')

  // 3b. Host leaving with another human transfers host
  const sharedWait = makeRoom({
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-5_000),
      hostLastSeenAt: isoAt(-5_000),
      participants: [
        { playerId: 'p1', playerName: 'José', isBot: false, isHost: true, lastSeenAt: isoAt(-5_000) },
        { playerId: 'p2', playerName: 'Maria', isBot: false, isHost: false, lastSeenAt: isoAt(-5_000) },
      ],
    },
  })
  const rTransfer = applyParticipantLeave(sharedWait, { playerId: 'p1' }, baseMs)
  assert.equal(rTransfer.closed, false)
  assert.equal(sharedWait.host_player_id, 'p2')
  assert.equal(sharedWait.host_name, 'Maria')
  assert.equal(sharedWait.room_config.participants.length, 1)
  assert.equal(sharedWait.room_config.participants[0].isHost, true)

  // 3c. Leaving solo run closes immediately
  const soloRunLeave = makeRoom({
    mode: 'explorador_mundial',
    status: 'playing',
    started_at: isoAt(-5_000),
    room_config: {
      mode: 'explorador_mundial',
      isLobbyRoom: false,
      participants: [{ playerId: 'p1', playerName: 'José', isBot: false, isHost: true }],
    },
  })
  const rSoloLeave = applyParticipantLeave(soloRunLeave, { playerId: 'p1' }, baseMs)
  assert.equal(rSoloLeave.closed, true)
  assert.equal(soloRunLeave.status, 'finished')

  // 3d. Leaving active multiplayer marks hasLeft and closes when last human leaves
  const activeLeaveRoom = makeRoom({
    status: 'playing',
    started_at: isoAt(-15_000),
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-5_000),
      participants: [
        { playerId: 'p1', playerName: 'José', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null, roundSubmissions: { '0': { roundScore: 1000 } } },
        { playerId: 'p2', playerName: 'Maria', isBot: false, isHost: false, hasLeft: false, eliminatedRound: null, roundSubmissions: {} },
      ],
    },
  })
  const rFirstLeave = applyParticipantLeave(activeLeaveRoom, { playerId: 'p2' }, baseMs)
  assert.equal(rFirstLeave.closed, false)
  assert.equal(rFirstLeave.checkRoundResolution, true)
  assert.equal(activeLeaveRoom.room_config.participants[1].hasLeft, true)

  const rLastLeave = applyParticipantLeave(activeLeaveRoom, { playerId: 'p1' }, baseMs)
  assert.equal(rLastLeave.closed, true)
  assert.equal(activeLeaveRoom.status, 'finished')

  // 4. reconcileGeoRoomState: F5 grace window vs disconnected expiration
  const awayShort = makeRoom({
    room_config: {
      ...makeRoom().room_config,
      hostAwaySince: isoAt(-10_000),
      participants: [
        { playerId: 'p1', playerName: 'José', isBot: false, isHost: true, lastSeenAt: isoAt(-10_000), awaySince: isoAt(-10_000) },
      ],
    },
  })
  assert.equal(reconcileGeoRoomState(awayShort, baseMs).shouldClose, false)

  const awayExpiredAlone = makeRoom({
    room_config: {
      ...makeRoom().room_config,
      hostAwaySince: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS + 5_000)),
      participants: [
        {
          playerId: 'p1',
          playerName: 'José',
          isBot: false,
          isHost: true,
          lastSeenAt: isoAt(-30_000),
          awaySince: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS + 5_000)),
        },
      ],
    },
  })
  assert.equal(reconcileGeoRoomState(awayExpiredAlone, baseMs).shouldClose, true)
  assert.equal(awayExpiredAlone.status, 'finished')

  const awayExpiredWithOther = makeRoom({
    room_config: {
      ...makeRoom().room_config,
      hostAwaySince: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS + 5_000)),
      participants: [
        {
          playerId: 'p1',
          playerName: 'José',
          isBot: false,
          isHost: true,
          lastSeenAt: isoAt(-30_000),
          awaySince: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS + 5_000)),
        },
        {
          playerId: 'p2',
          playerName: 'Maria',
          isBot: false,
          isHost: false,
          lastSeenAt: isoAt(-5_000),
          awaySince: null,
        },
      ],
    },
  })
  const recPromote = reconcileGeoRoomState(awayExpiredWithOther, baseMs)
  assert.equal(recPromote.shouldClose, false)
  assert.equal(recPromote.mutated, true)
  assert.equal(awayExpiredWithOther.host_player_id, 'p2')

  // Waiting lobby heartbeat timeout (>90s after >60s creation)
  const staleWait = makeRoom({
    created_at: isoAt(-180_000),
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-120_000),
      hostLastSeenAt: isoAt(-120_000),
      participants: [
        { playerId: 'p1', playerName: 'José', isBot: false, isHost: true, lastSeenAt: isoAt(-120_000) },
      ],
    },
  })
  assert.equal(reconcileGeoRoomState(staleWait, baseMs).shouldClose, true)
  assert.equal(staleWait.status, 'finished')

  // Waiting max age (student 15m vs staff 45m)
  const oldStudentWait = makeRoom({
    created_at: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.WAITING_MAX_AGE_STUDENT_MS + 10_000)),
  })
  assert.equal(reconcileGeoRoomState(oldStudentWait, baseMs).shouldClose, true)

  const oldStaffWait = makeRoom({
    host_role: 'teacher',
    host_player_id: 'prof1',
    created_at: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.WAITING_MAX_AGE_STUDENT_MS + 10_000)),
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-5_000),
      hostLastSeenAt: isoAt(-5_000),
      participants: [],
    },
  })
  assert.equal(reconcileGeoRoomState(oldStaffWait, baseMs).shouldClose, false)

  // Active idle timeout (>5m)
  const idleActive = makeRoom({
    status: 'playing',
    created_at: isoAt(-610_000),
    started_at: isoAt(-600_000),
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.ACTIVE_IDLE_TIMEOUT_MS + 5_000)),
      participants: [
        { playerId: 'p1', playerName: 'José', isBot: false, isHost: true, lastSeenAt: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.ACTIVE_IDLE_TIMEOUT_MS + 5_000)) },
      ],
    },
  })
  assert.equal(reconcileGeoRoomState(idleActive, baseMs).shouldClose, true)

  // Corrida Global expiry after raceEndsAt + 20s
  const expiredRace = makeRoom({
    mode: 'corrida_global',
    status: 'playing',
    started_at: isoAt(-210_000),
    room_config: {
      mode: 'corrida_global',
      isLobbyRoom: true,
      totalTimeSec: 180,
      raceClockStartedAt: isoAt(-210_000),
      raceEndsAt: isoAt(-(GEO_ROOM_LIFECYCLE_LIMITS.RACE_END_GRACE_MS + 5_000)),
      lastActivityAt: isoAt(-5_000),
      participants: [{ playerId: 'p1', playerName: 'José', isBot: false, isHost: true, lastSeenAt: isoAt(-5_000) }],
    },
  })
  assert.equal(reconcileGeoRoomState(expiredRace, baseMs).shouldClose, true)
  assert.equal(expiredRace.room_config.closedReason, 'race_expired')

  // Auto-resolve round when missing human is away > 25s
  const stuckRound = makeRoom({
    status: 'playing',
    started_at: isoAt(-30_000),
    round_started_at: isoAt(-25_000),
    room_config: {
      mode: 'world_battle',
      isLobbyRoom: true,
      lastActivityAt: isoAt(-5_000),
      participants: [
        { playerId: 'p1', playerName: 'José', isBot: false, isHost: true, eliminatedRound: null, roundSubmissions: { '0': { roundScore: 3000 } } },
        { playerId: 'p2', playerName: 'Maria', isBot: false, isHost: false, eliminatedRound: null, awaySince: isoAt(-30_000), roundSubmissions: {} },
      ],
    },
  })
  assert.equal(shouldAutoResolveWaitingRound(stuckRound, baseMs), true)

  // 5. Wiring checks
  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes('pruneExpiredGeoRooms'))
  assert.ok(storageSrc.includes('cleanupHostPriorRooms'))
  assert.ok(storageSrc.includes('closedBeforeStart'))

  const roomApiSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(roomApiSrc.includes("action === 'leave_room'"))
  assert.ok(roomApiSrc.includes("action === 'heartbeat'"))
  assert.ok(roomApiSrc.includes("action === 'mark_away'"))
  assert.ok(roomApiSrc.includes('if (!room.started_at)'))

  const realtimeSrc = readRepo('lib/impacto-play/geoguess/realtime.ts')
  assert.ok(realtimeSrc.includes('geo_room_closed'))
  assert.ok(realtimeSrc.includes('broadcastRoomClosed'))

  const waitingLobbySrc = readRepo('components/impacto-play/geoguess/GeoWaitingLobby.tsx')
  assert.ok(waitingLobbySrc.includes('onCloseRoom'))

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes("action: 'heartbeat'"))
  assert.ok(matchSrc.includes("action: 'mark_away'"))
  assert.ok(matchSrc.includes("action: mode === 'close' ? 'close_room' : 'leave_room'"))
  assert.ok(matchSrc.includes('room.closedBeforeStart'))
  assert.ok(!matchSrc.includes('room.roundStartedAt'))

  const lobbySrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(lobbySrc.includes('refreshOpenRooms'))
  assert.ok(lobbySrc.includes('handleCloseRoom'))
  assert.ok(lobbySrc.includes('geoguess_open_rooms_lobby'))
})

test('Impacto GeoGuess: qualidade de imagem configurável (eco / balanced / ultra) e pipeline HD', () => {
  assert.equal(GEO_IMAGE_QUALITY_OPTIONS.length, 3)
  assert.deepEqual(
    GEO_IMAGE_QUALITY_OPTIONS.map(o => o.id),
    ['eco', 'balanced', 'ultra']
  )
  assert.equal(GEO_IMAGE_QUALITY_OPTIONS.find(o => o.recommended)?.id, 'balanced')

  const def = createDefaultImpactoPlayConfig()
  assert.equal(def.rules.geoguessImageQuality, 'balanced')

  assert.equal(
    normalizeImpactoPlayConfig({ rules: { geoguessImageQuality: 'eco' } }).rules.geoguessImageQuality,
    'eco'
  )
  assert.equal(
    normalizeImpactoPlayConfig({ rules: { geoguessImageQuality: 'balanced' } }).rules.geoguessImageQuality,
    'balanced'
  )
  assert.equal(
    normalizeImpactoPlayConfig({ rules: { geoguessImageQuality: 'ultra' } }).rules.geoguessImageQuality,
    'ultra'
  )
  assert.equal(
    normalizeImpactoPlayConfig({ rules: { geoguessImageQuality: 'invalid_preset' } }).rules.geoguessImageQuality,
    'balanced'
  )

  const engineSrc = readRepo('lib/impacto-play/geoguess/infiniteEngine.ts')
  assert.ok(engineSrc.includes('assets?.hd?.href'))
  assert.ok(engineSrc.includes('imageHdUrl'))
  assert.ok(engineSrc.includes('thumb_original_url'))
  assert.ok(engineSrc.includes('iiurlwidth=1920'))

  const mediaSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  const mediaCacheSrc = readRepo('lib/impacto-play/geoguess/mediaProxyCache.ts')
  assert.ok(mediaSrc.includes("searchParams.get('quality')"))
  assert.ok(mediaSrc.includes("'X-Geo-Quality'"))
  assert.ok(mediaSrc.includes("cache: 'no-store'") || mediaCacheSrc.includes("cache: 'no-store'"))
  assert.ok(!mediaSrc.includes('revalidate: 86400'))

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('LinearMipmapLinearFilter'))
  assert.ok(panoSrc.includes('anisotropy'))
  assert.ok(panoSrc.includes('RepeatWrapping'))
  assert.ok(panoSrc.includes('AbortController'))
  assert.ok(!panoSrc.includes('createImageBitmap'))

  const configUiSrc = readRepo('app/impacto-play/configuracoes/page.tsx')
  assert.ok(configUiSrc.includes('geoguessImageQuality'))
  assert.ok(configUiSrc.includes('GEO_IMAGE_QUALITY_OPTIONS'))

  const arenaSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(arenaSrc.includes('imageQuality={imageQuality}'))
  assert.ok(arenaSrc.includes('onQualityStateChange={setPanoQualityState}'))
  assert.ok(!arenaSrc.includes('room.roundStartedAt'))
})

test('Impacto GeoGuess: transição de 2 fases (Carregando -> Contagem Regressiva com número da rodada)', () => {
  const cinematicsSrc = readRepo('components/impacto-play/geoguess/GeoCinematics.tsx')
  assert.ok(cinematicsSrc.includes("useState<'loading' | 'countdown'>('loading')"), 'Deve iniciar na fase loading')
  assert.ok(cinematicsSrc.includes('onCountdownComplete'), 'Deve aceitar callback onCountdownComplete')
  assert.ok(cinematicsSrc.includes('Carregando...'), 'Deve exibir headline Carregando... na fase 1')
  assert.ok(cinematicsSrc.includes('VAI!'), 'Deve exibir VAI! ao final da contagem regressiva')
  assert.ok(
    cinematicsSrc.includes("if (!visible || phase !== 'loading' || !isStageReady) return"),
    'Transição para countdown deve aguardar isStageReady'
  )

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('onCountdownComplete={handleTakeoffComplete}'), 'Arena deve fechar overlay apenas ao concluir countdown')
  assert.ok(matchSrc.includes('mediaReady='), 'Arena deve informar prontidão do cenário')
  assert.ok(matchSrc.includes('mapReady='), 'Arena deve informar prontidão do mapa')
  assert.ok(matchSrc.includes('showMapReadiness={isDesktopViewport}'), 'Arena deve exibir prontidão do mapa no desktop')
  assert.ok(matchSrc.includes('takeoffTimerRef'), 'Deve preservar takeoffTimerRef')
  assert.ok(matchSrc.includes('lastTakeoffKeyRef'), 'Deve preservar lastTakeoffKeyRef')
  assert.ok(matchSrc.includes('isRoundPlayable'), 'Deve preservar trava isRoundPlayable')
  assert.ok(matchSrc.includes('isRacePlayable'), 'Deve preservar trava isRacePlayable')
})

test('Impacto GeoGuess: Central de Desafios substituída pelos 45 novos desafios temáticos com 100% de fidelidade e <dialog> nativo', () => {
  const removedOldIds = [
    'monumentos_misteriosos',
    'capitais_mundo',
    'natureza_selvagem',
    'bandeiras_culturas',
    'vista_aerea',
    'zoom_misterioso',
    'passado_presente',
    'ilhas_misteriosas',
    'expedicao_polar',
    'cumes_montanhas',
    'desertos_mundo',
    'praias_paraisos',
    'florestas_selvas',
    'mundo_noturno',
    'visao_fragmentada',
    'cartografo_cego',
    'sem_fronteiras_pro',
    'desafio_relampago',
  ]
  for (const oldId of removedOldIds) {
    assert.ok(!GEOGUESS_MODES.some(m => m.id === oldId), `Desafio antigo ainda existe: ${oldId}`)
    assert.ok(!ALL_GEOGUESS_MODE_IDS.includes(oldId), `Desafio antigo ainda em ALL_GEOGUESS_MODE_IDS: ${oldId}`)
  }

  const thematicModes = GEOGUESS_MODES.filter(m => m.group === 'tematico')
  assert.equal(thematicModes.length, 45, `Esperado 45 desafios temáticos, obtido ${thematicModes.length}`)
  assert.equal(GEOGUESS_MODES.length, 54, `Esperado 54 modos totais (9 + 45), obtido ${GEOGUESS_MODES.length}`)

  const validCats = new Set(['natureza', 'arquitetura', 'esportes', 'cultura_lazer'])
  for (const mode of thematicModes) {
    assert.ok(validCats.has(mode.challengeCategory), `challengeCategory inválida em ${mode.id}: ${mode.challengeCategory}`)
    assert.equal(mode.useCuratedOnly, true, `${mode.id} deve usar useCuratedOnly=true`)
    assert.equal(mode.requiredCategory, mode.id, `requiredCategory deve corresponder 1:1 a ${mode.id}`)
    assert.ok(mode.mechanicsHighlight && mode.mechanicsHighlight.length > 10, `mechanicsHighlight ausente em ${mode.id}`)
    assert.ok(Array.isArray(mode.searchKeywords) && mode.searchKeywords.length > 0, `searchKeywords ausente em ${mode.id}`)

    const catCount = GEOGUESS_DESTINATIONS_SEED.filter(d => d.categories.includes(mode.requiredCategory)).length
    const minRequired = mode.id === 'maravilhas_mundo' ? 14 : 15
    if (mode.id === 'maravilhas_mundo') {
      assert.equal(catCount, 14, `maravilhas_mundo deve ter exatamente 14 destinos (7 antigas + 7 novas), obtido ${catCount}`)
    } else {
      assert.ok(catCount >= minRequired, `Categoria ${mode.requiredCategory} de ${mode.id} tem apenas ${catCount} destinos (meta >= ${minRequired})`)
    }

    // Garante 10 rodadas 100% fiéis ao tema em todos os segmentos
    for (const seg of ['all', 'ef1', 'ef2', 'em']) {
      const rounds = pickDestinationsForMatch({
        allDestinations: GEOGUESS_DESTINATIONS_SEED,
        mode: mode.id,
        roundCount: 10,
        segment: seg,
        eventsEnabled: false,
        seed: `test-theme-${mode.id}-${seg}`,
      })
      assert.equal(rounds.length, 10, `${mode.id} (${seg}) deveria retornar 10 rodadas`)
      const seen = new Set()
      for (const r of rounds) {
        assert.ok(!seen.has(r.destination.id), `Destino repetido em ${mode.id} (${seg}): ${r.destination.id}`)
        seen.add(r.destination.id)
        assert.ok(
          r.destination.categories.includes(mode.requiredCategory),
          `Destino fora do tema em ${mode.id} (${seg}): ${r.destination.id} (${r.destination.name})`
        )
      }
    }
  }

  // Scope key per challenge without affecting world / BR
  assert.equal(getScopeKey(null, 'explorador_mundial'), 'world')
  assert.equal(getScopeKey(null, 'brasil_explorer'), 'country:BR')
  assert.equal(getScopeKey(null, 'maravilhas_mundo'), 'challenge:maravilhas_mundo')
  assert.equal(getScopeKey(null, 'autodromos_f1'), 'challenge:autodromos_f1')
  assert.equal(getScopeKey({ type: 'challenge', value: 'shoppings', label: 'Shoppings' }), 'challenge:shoppings')

  // Native <dialog> accessibility & light-dismiss compliance
  const dialogSrc = readRepo('components/impacto-play/geoguess/GeoChallengesDialog.tsx')
  assert.ok(dialogSrc.includes('<dialog'), 'GeoChallengesDialog deve usar <dialog> nativo')
  assert.ok(dialogSrc.includes('closedby'), 'GeoChallengesDialog deve usar closedby')
  assert.ok(dialogSrc.includes("closedBy' in HTMLDialogElement.prototype"), 'Deve ter fallback light-dismiss para Safari')
  assert.ok(!dialogSrc.includes('role="dialog"'), 'Não deve usar role="dialog" em <dialog> nativo')
  assert.ok(!dialogSrc.includes('aria-modal'), 'Não deve usar aria-modal em <dialog> nativo')
  assert.ok(dialogSrc.includes('showModal()'), 'Deve abrir com showModal()')
  assert.ok(dialogSrc.includes('searchKeywords'), 'GeoChallengesDialog deve indexar searchKeywords')
})

test('Impacto GeoGuess: abas removidas (Globo & Modos / Loja Explorador), card Criar Partida Multiplayer removido e tablist oculto no mobile', async () => {
  const geoLobbyTabs = await import('../lib/impacto-play/geoguess/lobbyTabs.ts')
  assert.deepEqual(
    geoLobbyTabs.GEO_LOBBY_TABS.map(t => t.id),
    ['salas', 'passaporte', 'poderes', 'torneios', 'dicas']
  )
  assert.equal(geoLobbyTabs.normalizeGeoLobbyTab(null), 'salas')
  assert.equal(geoLobbyTabs.normalizeGeoLobbyTab('jogar'), 'salas')
  assert.equal(geoLobbyTabs.normalizeGeoLobbyTab('personalizar'), 'salas')
  assert.equal(geoLobbyTabs.normalizeGeoLobbyTab('passaporte'), 'passaporte')
  assert.equal(geoLobbyTabs.normalizeGeoLobbyTab('dicas'), 'dicas')

  const geoPageSrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(geoPageSrc.includes('hidden md:block rounded-2xl'), 'Dock de abas do Geo deve ficar oculto no mobile')
  assert.ok(!geoPageSrc.includes('GeoExplorerShopPanel'), 'GeoExplorerShopPanel deve ser removido da página do Geo')
  assert.ok(!geoPageSrc.includes('Criar Partida Multiplayer'), 'Card Criar Partida Multiplayer deve ser removido')
  assert.ok(!geoPageSrc.includes('Globo & Modos'), 'Globo & Modos deve ser removido da página do Geo')

  const sidebarSrc = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.ok(!sidebarSrc.includes('Loja Explorador'), 'Loja Explorador deve ser removida da sidebar')
  assert.ok(!sidebarSrc.includes('geo:shop'), 'geo:shop deve ser removido da sidebar')
  assert.ok(!sidebarSrc.includes('geo:home'), 'geo:home deve ser removido da sidebar')
  assert.ok(!sidebarSrc.includes('Globo & Modos'), 'Globo & Modos deve ser removido da sidebar')
  assert.ok(sidebarSrc.includes('GEO_LOBBY_SYNC_EVENT'), 'Sidebar deve sincronizar abas do Geo via GEO_LOBBY_SYNC_EVENT')
  assert.ok(sidebarSrc.includes('dispatchGeoTabSelect'), 'Sidebar deve selecionar abas do Geo via dispatchGeoTabSelect')

  const snakePageSrc = readRepo('app/impacto-play/snake/page.tsx')
  assert.ok(snakePageSrc.includes('hidden md:grid md:grid-cols-3'), 'Tablist do Snake deve continuar oculto no mobile')
})

test('Impacto GeoGuess: qualidade 360° AAA (Bicubic 5-tap + CAS + 8K), navegação 360° (lados/trás) e bússola animada', () => {
  // 1. buildStreetGraphExpansion conecta rua cruzada a ~38m e preserva cobertura nos 4 quadrantes (até 8 vizinhos)
  const baseLat = -23.5505
  const baseLng = -46.6333
  const mToDegLat = 1 / 111320
  const mToDegLng = 1 / (111320 * Math.cos((baseLat * Math.PI) / 180))
  const mkCand = (id, col, northM, eastM, rank = 1) => ({
    stacId: id,
    collectionId: col,
    lat: baseLat + northM * mToDegLat,
    lng: baseLng + eastM * mToDegLng,
    imageUrl: `https://panoramax.openstreetmap.fr/derivates/${id}/sd.jpg`,
    imageHdUrl: `https://panoramax.openstreetmap.fr/images/${id}.jpg`,
    headingDeg: 0,
    rank,
    datetimeMs: 1700000000000,
    prevUrl: null,
    nextUrl: null,
    sensorWidth: 5760,
  })

  const expanded = buildStreetGraphExpansion({
    anchor: {
      nodeId: 'n0',
      stacId: 'anchor-0',
      collectionId: 'col-main',
      lat: baseLat,
      lng: baseLng,
      imageUrl: 'https://panoramax.openstreetmap.fr/derivates/a0/sd.jpg',
      imageHdUrl: 'https://panoramax.openstreetmap.fr/images/a0.jpg',
      headingDeg: 0,
    },
    candidates: [
      mkCand('south-1', 'col-main', -18, 0, 1),
      mkCand('anchor-0', 'col-main', 0, 0, 2),
      mkCand('north-1', 'col-main', 18, 0, 3),
      // Crossing street ~38m east (would have been missed with old 28m cap)
      mkCand('east-cross', 'col-cross-e', 0, 38, 1),
      // Crossing street ~35m west
      mkCand('west-cross', 'col-cross-w', 0, -35, 1),
      // Diagonal neighbors
      mkCand('ne-diag', 'col-ne', 24, 24, 1),
      mkCand('nw-diag', 'col-nw', 24, -24, 1),
      mkCand('se-diag', 'col-se', -24, 24, 1),
      mkCand('sw-diag', 'col-sw', -24, -24, 1),
    ],
    provider: 'panoramax',
  })

  const rootNeighbors = expanded.nodes.n0.neighbors
  assert.ok(rootNeighbors.length >= 6 && rootNeighbors.length <= 8, `Esperado 6..8 vizinhos na âncora, obtido ${rootNeighbors.length}`)
  const hasBearingIn = (min, max) =>
    rootNeighbors.some(e => {
      const b = e.bearingDeg
      return min <= max ? b >= min && b <= max : b >= min || b <= max
    })
  assert.ok(hasBearingIn(335, 25), 'Deve haver vizinho ao Norte (frente)')
  assert.ok(hasBearingIn(65, 115), 'Deve haver vizinho a Leste (~38m cruzamento)')
  assert.ok(hasBearingIn(155, 205), 'Deve haver vizinho ao Sul (trás)')
  assert.ok(hasBearingIn(245, 295), 'Deve haver vizinho a Oeste (~35m cruzamento)')

  // 2. Pipeline WebGL2 & qualidade 360° em GeoPanorama360Stage.tsx
  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('maxTexDim: 8192'), 'balanced deve permitir texturas até 8192px')
  assert.ok(panoSrc.includes('maxDpr: 2'), 'balanced deve usar DPR inteiro 2 em Retina')
  assert.ok(panoSrc.includes('sampleBicubic5Tap'), 'Shader deve usar filtragem Catmull-Rom bicubic 5-tap')
  assert.ok(panoSrc.includes('uSharpness'), 'Shader deve aplicar nitidez adaptativa CAS')
  assert.ok(!panoSrc.includes('fract(vUv.x'), 'Shader não deve usar fract(vUv.x) que gera costura no crossfade')
  assert.ok(panoSrc.includes("'left'") && panoSrc.includes("'right'"), 'stepByDirection deve suportar esquerda e direita')
  assert.ok(panoSrc.includes('GeoTopCompass'), 'GeoPanorama360Stage deve integrar GeoTopCompass')
  assert.ok(!panoSrc.includes('absolute top-[78px] left-1/2 -translate-x-1/2 z-10 pointer-events-none w-64 h-6 rounded-full bg-slate-950/65 border border-white/15 backdrop-blur-md overflow-hidden relative'), 'Faixa antiga quebrada deve ser removida')

  // 3. Bússola ultra-moderna animada em GeoTopCompass.tsx
  const compassSrc = readRepo('components/impacto-play/geoguess/GeoTopCompass.tsx')
  assert.ok(compassSrc.includes('translate3d('), 'GeoTopCompass deve animar via GPU translate3d')
  assert.ok(compassSrc.includes('mask-image'), 'GeoTopCompass deve usar mask-image para fade lateral')
  assert.ok(compassSrc.includes('prefers-reduced-motion'), 'GeoTopCompass deve respeitar prefers-reduced-motion')
  assert.ok(compassSrc.includes('onSnapToNorth'), 'GeoTopCompass deve permitir clicar para alinhar ao Norte')
  for (const label of ["'N'", "'L'", "'S'", "'O'"]) {
    assert.ok(compassSrc.includes(label), `GeoTopCompass deve incluir cardeal ${label}`)
  }
})

test('Impacto GeoGuess: Carreira 12 patentes configurável (presets, milestones, overrides e normalização admin)', () => {
  const basePassport = {
    geoXp: 5000,
    discoveredDestinations: [],
    discoveredCountries: [{ code: 'BR', name: 'Brasil', continent: 'América do Sul', firstVisitedAt: '2026-01-01', visits: 1, bestErrorKm: 10 }],
    discoveredMonuments: [],
    completedContinents: [],
    soloMedals: {},
    stats: {
      matchesPlayed: 10, wins: 0, perfectGuesses: 0, countriesHit: 1, citiesHit: 0,
      avgErrorKm: 100, bestErrorKm: 10, bestScore: 15000, continentComboBest: 0,
      dailyStreak: 0, lastDailyKey: null,
    },
  }

  // Com requisitos ativos, mesmo com 5000 XP o aluno permanece no NVL 01 por ter só 1 país
  const blockedEval = evaluateGeoCareerProgress(basePassport, { preset: 'dificil', requireMilestones: true })
  assert.equal(blockedEval.rank.level, 1)
  assert.equal(blockedEval.blockedByMilestones, true)
  assert.ok(blockedEval.missingNextRequirements.length >= 1)

  // Sem requisitos de maestria, 5000 XP já promove para NVL 03 (Aventureiro >= 3500 XP)
  const xpOnlyEval = evaluateGeoCareerProgress(basePassport, { preset: 'dificil', requireMilestones: false })
  assert.equal(xpOnlyEval.rank.level, 3)
  assert.equal(xpOnlyEval.blockedByMilestones, false)

  // Presets escalam XP corretamente
  const padraoRanks = getEffectiveGeoRanks(GEO_CAREER_PRESETS.padrao)
  const dificilRanks = getEffectiveGeoRanks(GEO_CAREER_PRESETS.dificil)
  const extremoRanks = getEffectiveGeoRanks(GEO_CAREER_PRESETS.extremo)
  const lendarioRanks = getEffectiveGeoRanks(GEO_CAREER_PRESETS.lendario)
  assert.ok(padraoRanks[11].minXp < dificilRanks[11].minXp)
  assert.ok(dificilRanks[11].minXp < extremoRanks[11].minXp)
  assert.ok(extremoRanks[11].minXp < lendarioRanks[11].minXp)

  // Override individual mantém ordem estritamente crescente
  const customRanks = getEffectiveGeoRanks({
    preset: 'personalizado',
    xpScalePct: 0,
    customRankMinXp: { '2': 2000, '3': 2000 },
  })
  assert.equal(customRanks[1].minXp, 2000)
  assert.ok(customRanks[2].minXp > customRanks[1].minXp)

  // Normalização segura em playConfig
  const norm = normalizeImpactoPlayConfig({
    rules: {
      missionDifficultyAdjustPct: 999,
      geoguessCareer: {
        preset: 'extremo',
        xpScalePct: 999,
        geoXpGainAdjustPct: -999,
        milestoneScalePct: 500,
        requireMilestones: false,
        rankUpRewardsEnabled: false,
        customRankMinXp: { '2': 5000, '99': 100 },
      },
    },
  })
  assert.equal(norm.rules.missionDifficultyAdjustPct, 200)
  assert.equal(norm.rules.geoguessCareer.xpScalePct, 300)
  assert.equal(norm.rules.geoguessCareer.geoXpGainAdjustPct, -80)
  assert.equal(norm.rules.geoguessCareer.milestoneScalePct, 200)
  assert.equal(norm.rules.geoguessCareer.requireMilestones, false)
  assert.equal(norm.rules.geoguessCareer.customRankMinXp['2'], 5000)
  assert.equal(norm.rules.geoguessCareer.customRankMinXp['99'], undefined)
  assert.equal(normalizeGeoCareerConfig({ preset: 'invalido' }).preset, 'dificil')

  // Wiring do painel admin
  assert.ok(readRepo('app/impacto-play/configuracoes/page.tsx').includes('GeoCareerAndMissionsConfigSection'))
  assert.ok(readRepo('app/impacto-play/geo/admin/page.tsx').includes('geo-career-config'))
})

test('Impacto GeoGuess: nenhum componente possui violação de Rules of Hooks (hook após early return)', async () => {
  const tsMod = await import('typescript')
  const ts = tsMod.default || tsMod
  const isHookName = name => /^use[A-Z]/.test(name)

  const checkFiles = [
    'app/impacto-play/geo/[roomId]/page.tsx',
    'app/impacto-play/missoes/page.tsx',
    'components/impacto-play/geoguess/GeoPodiumCeremony.tsx',
  ]

  const violations = []
  for (const rel of checkFiles) {
    const src = readRepo(rel)
    const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)

    const checkBody = (fnName, block) => {
      if (!block || !block.statements) return
      let firstReturnLine = null
      for (const stmt of block.statements) {
        if (ts.isReturnStatement(stmt)) {
          if (firstReturnLine === null) {
            firstReturnLine = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1
          }
          continue
        }
        if (ts.isIfStatement(stmt)) {
          let hasReturn = false
          const findRet = n => {
            if (ts.isFunctionLike(n)) return
            if (ts.isReturnStatement(n)) hasReturn = true
            ts.forEachChild(n, findRet)
          }
          findRet(stmt.thenStatement)
          if (stmt.elseStatement) findRet(stmt.elseStatement)

          const findCondHooks = n => {
            if (ts.isFunctionLike(n)) return
            if (ts.isCallExpression(n)) {
              const expr = n.expression
              const name = ts.isIdentifier(expr)
                ? expr.text
                : ts.isPropertyAccessExpression(expr)
                  ? expr.name.text
                  : ''
              if (isHookName(name)) {
                const ln = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
                violations.push(`${rel}:${ln} (${fnName}) -> conditional ${name}`)
              }
            }
            ts.forEachChild(n, findCondHooks)
          }
          findCondHooks(stmt)
          if (hasReturn && firstReturnLine === null) {
            firstReturnLine = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1
          }
          continue
        }
        const findTopHooks = n => {
          if (ts.isFunctionLike(n)) return
          if (ts.isCallExpression(n)) {
            const expr = n.expression
            const name = ts.isIdentifier(expr)
              ? expr.text
              : ts.isPropertyAccessExpression(expr)
                ? expr.name.text
                : ''
            if (isHookName(name) && firstReturnLine !== null) {
              const ln = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1
              violations.push(`${rel}:${ln} (${fnName}, early return :${firstReturnLine}) -> ${name}`)
            }
          }
          ts.forEachChild(n, findTopHooks)
        }
        findTopHooks(stmt)
      }
    }

    const visit = node => {
      if (ts.isFunctionDeclaration(node) && node.name && /^[A-Z]/.test(node.name.text) && node.body) {
        checkBody(node.name.text, node.body)
      } else if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        /^[A-Z]/.test(node.name.text) &&
        node.initializer
      ) {
        let init = node.initializer
        if (ts.isCallExpression(init) && init.arguments[0]) init = init.arguments[0]
        if ((ts.isArrowFunction(init) || ts.isFunctionExpression(init)) && ts.isBlock(init.body)) {
          checkBody(node.name.text, init.body)
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }

  assert.deepEqual(violations, [], `Violações de Rules of Hooks encontradas:\n${violations.join('\n')}`)
})

test('Impacto GeoGuess: idempotência na finalização e guarda de sala finalizada em POST /guess', () => {
  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  const finIdx = storageSrc.indexOf('export async function finalizeGeoMatchForPlayer')
  assert.ok(finIdx > -1, 'finalizeGeoMatchForPlayer deve existir')
  const finBody = storageSrc.slice(finIdx)
  const receiptCheckIdx = finBody.indexOf('play_geoguess_match_receipt:${playerId}:${room.id}')
  const awardIdx = finBody.indexOf('await awardPlayProgress(')
  assert.ok(receiptCheckIdx > -1, 'finalizeGeoMatchForPlayer deve checar recibo antes de premiar')
  assert.ok(awardIdx > -1 && receiptCheckIdx < awardIdx, 'Checagem de recibo deve ocorrer antes de awardPlayProgress')
  assert.ok(finBody.includes('rewardsClaimed: true'), 'finalizeGeoMatchForPlayer deve retornar rewardsClaimed: true')
  assert.ok(storageSrc.includes('rewardsClaimed: Boolean(receipt)'), 'buildGeoMatchSummaryReadOnly deve retornar rewardsClaimed')

  const guessSrc = readRepo('app/api/impacto-play/geoguess/guess/route.ts')
  assert.ok(
    guessSrc.includes("if (!isGlobalRace && room.status === 'finished')"),
    'POST /geoguess/guess deve proteger salas não-corrida já finalizadas'
  )

  const podiumSrc = readRepo('components/impacto-play/geoguess/GeoPodiumCeremony.tsx')
  assert.ok(
    !podiumSrc.includes('/api/impacto-play/reward-crate'),
    'GeoPodiumCeremony não deve chamar /api/impacto-play/reward-crate diretamente'
  )
  assert.ok(
    podiumSrc.includes('CRATE_TIER_META') && podiumSrc.includes('onOpenCrate') && podiumSrc.includes('onCinematicComplete'),
    'GeoPodiumCeremony deve usar o card unificado CRATE_TIER_META conectado a onOpenCrate e onCinematicComplete'
  )

  const geoRoomPageSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    geoRoomPageSrc.includes('RewardCrateModal') && geoRoomPageSrc.includes('source="geoguess"'),
    'Página da sala Geo deve integrar RewardCrateModal com source="geoguess"'
  )
  assert.ok(
    geoRoomPageSrc.includes('crateAutoOpenedRef') && geoRoomPageSrc.includes('podiumCinematicDone'),
    'Página da sala Geo deve abrir a caixa automaticamente após o término da cerimônia do pódio'
  )

  const mapSrc = readRepo('components/impacto-play/geoguess/GeoInteractiveMap.tsx')
  assert.ok(
    mapSrc.includes('if (!Number.isFinite(r.targetLat) || !Number.isFinite(r.targetLng)) continue'),
    'GeoInteractiveMap deve validar coordenadas finitas no summary mode'
  )
})

test('Impacto GeoGuess: pins no mapa (wrap, clickTolerance, marker root limpo) e propagação de withPlayContext + guardas de reveal', () => {
  const mapSrc = readRepo('components/impacto-play/geoguess/GeoInteractiveMap.tsx')
  assert.ok(mapSrc.includes('clickTolerance: 10'), 'GeoInteractiveMap deve aumentar clickTolerance para toques mobile')
  assert.ok(mapSrc.includes('e.lngLat.wrap()'), 'GeoInteractiveMap deve aplicar e.lngLat.wrap() ao clicar em cópias do mapa')
  assert.ok(mapSrc.includes('mapInstanceReady'), 'GeoInteractiveMap deve renderizar pins assim que o mapa for instanciado')
  assert.ok(mapSrc.includes('styleVersion'), 'GeoInteractiveMap deve reaplicar camadas WebGL após fallback/style.load')
  assert.ok(
    mapSrc.includes('createMarkerRoot') && !mapSrc.includes("el.className = 'relative w-9 h-9"),
    'GeoInteractiveMap não deve aplicar classe relative diretamente no elemento raiz do Marker'
  )

  const roomSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    !/\bapiFetch\(['"`]\/api\/impacto-play\/geoguess\//.test(roomSrc),
    'geo/[roomId]/page.tsx não deve chamar /api/impacto-play/geoguess/* sem withPlayContext'
  )
  const lobbySrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(
    !/\bapiFetch\(['"`]\/api\/impacto-play\/geoguess\//.test(lobbySrc),
    'geo/page.tsx não deve chamar /api/impacto-play/geoguess/* sem withPlayContext'
  )

  const resultSrc = readRepo('components/impacto-play/geoguess/GeoRoundResultStage.tsx')
  assert.ok(
    resultSrc.includes('hasMyEntry') && resultSrc.includes('rDist === null'),
    'GeoRoundResultStage não deve exibir 0 m ou NA MOSCA quando myRevealEntry está ausente'
  )
  const raceResultSrc = readRepo('components/impacto-play/geoguess/GeoRaceRoundResult.tsx')
  assert.ok(
    raceResultSrc.includes('hasMyEntry') && raceResultSrc.includes('rDist === null'),
    'GeoRaceRoundResult não deve exibir 0 m ou NA MOSCA quando myEntry está ausente'
  )
})

test('Impacto GeoGuess: pódio e resumo não fabricam vitória, 5 estrelas, confete ou 0 m em partidas sem pontuação/rodadas', () => {
  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(
    storageSrc.includes('closedWithoutRounds'),
    'storageServer deve expor closedWithoutRounds para partidas encerradas sem palpites'
  )
  assert.ok(
    storageSrc.includes('export function computePlayedSummaryRoundsAndMax'),
    'storageServer deve calcular summaryRoundKeys e maxPossibleScore apenas para rodadas jogadas'
  )
  assert.ok(
    storageSrc.includes('rank === 1 && hasScoredPlay && hasAnySubmissionInMatch'),
    'storageServer não deve marcar rank === 1 como vencedor sem pontuação/submissão'
  )
  assert.ok(
    /const canRollGeoCrate = isValidGeoMatch && !isVoluntaryEarlyExit[\s\S]{0,120}const crateDrop = canRollGeoCrate\s*\?\s*await resolveOrRollCrateDrop/.test(storageSrc),
    'storageServer só deve sortear caixa de recompensa quando isValidGeoMatch e !isVoluntaryEarlyExit forem verdadeiros'
  )

  const routeSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    routeSrc.includes('if (!room.started_at)') && routeSrc.includes('if (!anyMatchSubmission)'),
    'claim_summary não deve gerar recibo nem pódio para partidas sem submissões'
  )

  const podiumSrc = readRepo('components/impacto-play/geoguess/GeoPodiumCeremony.tsx')
  assert.ok(
    podiumSrc.includes('function computeStars(') &&
      podiumSrc.includes('const effectiveWinner = Boolean(summary.isWinner) && totalScore > 0') &&
      podiumSrc.includes('const anyPodiumScore = podiumList.some(p => p.totalScore > 0)'),
    'GeoPodiumCeremony deve derivar estrelas, vitória e medalhas de pontuação real'
  )
  assert.ok(
    podiumSrc.includes('{theme.celebrate && (') &&
      podiumSrc.includes("{avgErrorKm > 0 ? formatDistanceKm(avgErrorKm) : '—'}"),
    'GeoPodiumCeremony deve restringir confete a theme.celebrate e não exibir 0 m para erro médio ausente'
  )

  const resultSrc = readRepo('components/impacto-play/geoguess/GeoRoundResultStage.tsx')
  assert.ok(
    resultSrc.includes('room.unlimitedRounds ? `${reveal.roundIndex + 1}∞` : `${reveal.roundIndex + 1}/${room.roundCount}`'),
    'GeoRoundResultStage deve formatar rodadas ilimitadas com ∞ em vez de 1/6'
  )
})

test('Impacto GeoGuess: Visão Família dedicada (somente leitura) sem alterar Modo Aluno', async () => {
  const { isStudentOnlyPlayRoute } = await import('../lib/impacto-play/guardianModeClient.ts')
  assert.equal(isStudentOnlyPlayRoute('/impacto-play/geo'), false, '/impacto-play/geo agora tem Visão Família dedicada')
  assert.equal(isStudentOnlyPlayRoute('/impacto-play/geo/room-123'), true, 'Salas ativas /impacto-play/geo/[roomId] continuam student-only')
  assert.equal(isStudentOnlyPlayRoute('/impacto-play/geoguess/room-123'), true, 'Alias de sala ativa continua student-only')

  const { getPortalMeta } = await import('../components/impacto-play/sidebar/playSidebarConfig.ts')
  const meta = getPortalMeta('/impacto-play/geo', { isStaff: false, isFamilyReadOnly: true })
  assert.equal(meta.subtitle, 'Passaporte & evolução')
  assert.equal(meta.accent, 'cyan')
  assert.equal(meta.section, 'progress')

  const geoPageSrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(geoPageSrc.includes('GeoFamilyView'), 'geo/page.tsx deve renderizar GeoFamilyView para Visão Família')
  assert.ok(geoPageSrc.includes('GUARDIAN_MODE_CHANGE_EVENT'), 'geo/page.tsx deve escutar GUARDIAN_MODE_CHANGE_EVENT')
  assert.ok(
    !/\bapiFetch\(['"`]\/api\/impacto-play\/geoguess\//.test(geoPageSrc),
    'geo/page.tsx não deve chamar /api/impacto-play/geoguess/* sem withPlayContext'
  )

  const geoRoomSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(geoRoomSrc.includes('GeoFamilyRoomView'), 'geo/[roomId]/page.tsx deve renderizar GeoFamilyRoomView para Visão Família')
  assert.ok(
    !/\bapiFetch\(['"`]\/api\/impacto-play\/geoguess\//.test(geoRoomSrc),
    'geo/[roomId]/page.tsx não deve chamar /api/impacto-play/geoguess/* sem withPlayContext'
  )

  const layoutSrc = readRepo('app/impacto-play/layout.tsx')
  assert.ok(layoutSrc.includes("'/impacto-play/geo/admin'"), 'layout.tsx deve proteger /impacto-play/geo/admin em isFamilyStaffOnlyRoute')

  const familyViewSrc = readRepo('components/impacto-play/geoguess/GeoFamilyView.tsx')
  assert.ok(!familyViewSrc.includes('Jogar Solo'), 'GeoFamilyView não deve exibir botão Jogar Solo')
  assert.ok(!familyViewSrc.includes('Criar Sala'), 'GeoFamilyView não deve exibir botão Criar Sala')
  assert.ok(!familyViewSrc.includes('Testar Efeito'), 'GeoFamilyView não deve exibir botão Testar Efeito')
  assert.ok(!familyViewSrc.includes('Simular Evento'), 'GeoFamilyView não deve exibir botão Simular Evento')
  assert.ok(!familyViewSrc.includes('Entrar em Sala por PIN'), 'GeoFamilyView não deve exibir formulário de PIN')
  assert.ok(!familyViewSrc.includes('hidden md:block'), 'Dock de abas da Visão Família deve ser visível também no mobile')

  const sidebarSrc = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  const familyNavMatch = sidebarSrc.match(/const navItems:\s*NavItem\[\]\s*=\s*effectiveResponsibleReadOnly\s*\?\s*\[([\s\S]*?)\]\s*:\s*isStaff/)
  assert.ok(familyNavMatch, 'Bloco navItems da Visão Família deve existir em SidebarImpactoPlay.tsx')
  assert.ok(
    !familyNavMatch[1].includes("href: '/impacto-play/geo'") && !familyNavMatch[1].includes('Impacto Geo'),
    'Visão Família não deve exibir o link Impacto Geo na sidebar'
  )
})

test('Impacto GeoGuess: poderes e efeitos vêm desativados por padrão e são configuráveis no admin', () => {
  // 1. Defaults & clamping de geoEffectsConfig e playConfig
  const defEv = createDefaultGeoEventEffects()
  assert.equal(defEv.eventChancePct, 55)
  assert.equal(defEv.finalRoundDoublePointsChancePct, 75)
  assert.equal(defEv.doublePointsMultiplier, 2)
  assert.equal(defEv.lightningDurationSec, 20)
  assert.equal(defEv.fragmentedInitialBlocks, 4)

  const clampedEv = normalizeGeoEventEffects({
    eventChancePct: 500,
    finalRoundDoublePointsChancePct: -10,
    doublePointsMultiplier: 9,
    lightningDurationSec: 1,
    fragmentedInitialBlocks: 99,
  })
  assert.equal(clampedEv.eventChancePct, 100)
  assert.equal(clampedEv.finalRoundDoublePointsChancePct, 0)
  assert.equal(clampedEv.doublePointsMultiplier, 3)
  assert.equal(clampedEv.lightningDurationSec, 10)
  assert.equal(clampedEv.fragmentedInitialBlocks, 8)

  const defPow = createDefaultGeoPowerEffects()
  assert.equal(defPow.startingEnergy, 6)
  assert.equal(defPow.energyPerRound, 1)
  assert.equal(defPow.maxEnergy, 8)
  assert.equal(defPow.extraTimeSeconds, 15)
  assert.equal(defPow.geoRadiusKm, 1200)
  assert.equal(defPow.doubleGuessKeepPct, 92)

  const clampedPow = normalizeGeoPowerEffects({
    startingEnergy: 10,
    maxEnergy: 5, // must stay >= startingEnergy
    energyPerRound: 99,
    extraTimeSeconds: 1,
    geoRadiusKm: 99999,
    doubleGuessKeepPct: 10,
  })
  assert.equal(clampedPow.startingEnergy, 10)
  assert.equal(clampedPow.maxEnergy, 10)
  assert.equal(clampedPow.energyPerRound, 4)
  assert.equal(clampedPow.extraTimeSeconds, 5)
  assert.equal(clampedPow.geoRadiusKm, 2500)
  assert.equal(clampedPow.doubleGuessKeepPct, 70)

  const cfgDef = createDefaultImpactoPlayConfig()
  assert.equal(cfgDef.rules.geoguessAllowedPowers.length, 8)
  assert.equal(cfgDef.rules.geoguessAllowedEvents.length, 6)
  assert.deepEqual(cfgDef.rules.geoguessEventEffects, defEv)
  assert.deepEqual(cfgDef.rules.geoguessPowerEffects, defPow)

  const cfgRoundTrip = normalizeImpactoPlayConfig({
    rules: {
      geoguessPowersEnabled: false,
      geoguessAllowedPowers: [],
      geoguessEventsEnabled: false,
      geoguessAllowedEvents: [],
      geoguessEventEffects: { doublePointsMultiplier: 2.5, eventChancePct: 30, lightningDurationSec: 15 },
      geoguessPowerEffects: { startingEnergy: 4, maxEnergy: 10, geoRadiusKm: 1800 },
    },
  })
  assert.equal(cfgRoundTrip.rules.geoguessPowersEnabled, false)
  assert.deepEqual(cfgRoundTrip.rules.geoguessAllowedPowers, [])
  assert.equal(cfgRoundTrip.rules.geoguessEventsEnabled, false)
  assert.deepEqual(cfgRoundTrip.rules.geoguessAllowedEvents, [])
  assert.equal(cfgRoundTrip.rules.geoguessEventEffects.doublePointsMultiplier, 2.5)
  assert.equal(cfgRoundTrip.rules.geoguessEventEffects.eventChancePct, 30)
  assert.equal(cfgRoundTrip.rules.geoguessEventEffects.lightningDurationSec, 15)
  assert.equal(cfgRoundTrip.rules.geoguessPowerEffects.startingEnergy, 4)
  assert.equal(cfgRoundTrip.rules.geoguessPowerEffects.maxEnergy, 10)
  assert.equal(cfgRoundTrip.rules.geoguessPowerEffects.geoRadiusKm, 1800)

  assert.equal(getGeoEventScoreMultiplier('pontos_dobrados', { ...defEv, doublePointsMultiplier: 2.5 }), 2.5)
  assert.equal(getGeoEventTimeOverrideSec('destino_relampago', { ...defEv, lightningDurationSec: 15 }), 15)

  // 2. computeRoundScore respeita efeitos customizados
  const multScore = computeRoundScore({
    distanceKm: 10,
    mapScope: 'world',
    eventId: 'pontos_dobrados',
    eventEffects: { ...defEv, doublePointsMultiplier: 2.5 },
  })
  assert.equal(multScore.multiplier, 2.5)
  assert.equal(multScore.finalScore, 12500)

  const doubleScore = computeRoundScore({
    distanceKm: 10,
    mapScope: 'world',
    doubleGuessUsed: true,
    powerEffects: { ...defPow, doubleGuessKeepPct: 80 },
  })
  assert.equal(doubleScore.baseScore, 4000)

  // 3. pickDestinationsForMatch respeita eventsEnabled: false, allowedEvents: [] e schoolAllowedEvents
  const noEvents = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    eventsEnabled: false,
    seed: 'test-opt-in-off',
  })
  assert.ok(noEvents.every(r => r.eventId === null))

  const emptyAllowed = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    eventsEnabled: true,
    allowedEvents: [],
    eventEffects: { ...defEv, eventChancePct: 100, finalRoundDoublePointsChancePct: 100 },
    seed: 'test-empty-allowed',
  })
  assert.ok(emptyAllowed.every(r => r.eventId === null))

  const forcedChance = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    eventsEnabled: true,
    allowedEvents: ['sem_fronteiras'],
    eventEffects: { ...defEv, eventChancePct: 100, finalRoundDoublePointsChancePct: 0 },
    seed: 'test-chance-100',
  })
  assert.equal(forcedChance[0].eventId, null)
  assert.ok(forcedChance.slice(1).every(r => r.eventId === 'sem_fronteiras'))

  const blockedForced = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'maravilhas_mundo',
    roundCount: 3,
    eventsEnabled: false,
    schoolAllowedEvents: ['sem_fronteiras'],
    seed: 'test-block-forced',
  })
  assert.ok(blockedForced.every(r => r.eventId === null))

  const allowedForced = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'maravilhas_mundo',
    roundCount: 3,
    eventsEnabled: true,
    allowedEvents: ['misterio_noturno'],
    schoolAllowedEvents: ['misterio_noturno'],
    eventEffects: { ...defEv, eventChancePct: 100, finalRoundDoublePointsChancePct: 0 },
    seed: 'test-allow-forced',
  })
  assert.ok(allowedForced.slice(1).every(r => r.eventId === 'misterio_noturno'))

  // 4. Garantias de código: default OFF em todos os modos e governança no admin
  const soloSrc = readRepo('components/impacto-play/geoguess/GeoSoloSetupDialog.tsx')
  assert.ok(
    soloSrc.includes('const [powersEnabled, setPowersEnabled] = useState<boolean>(false)') &&
      soloSrc.includes('const [eventsEnabled, setEventsEnabled] = useState<boolean>(false)'),
    'GeoSoloSetupDialog deve iniciar poderes e efeitos como false'
  )
  assert.ok(
    soloSrc.includes("defaultDifficulty = 'easy'") &&
      soloSrc.includes('const [roundCount, setRoundCount] = useState(5)') &&
      soloSrc.includes('const [roundDurationSec, setRoundDurationSec] = useState(60)'),
    'GeoSoloSetupDialog deve iniciar com dificuldade fácil, 5 rodadas e 60s'
  )
  const step2Idx = soloSrc.indexOf('key="wizard-step-2"')
  const step3Idx = soloSrc.indexOf('key="wizard-step-3"')
  assert.ok(step2Idx > -1 && step3Idx > step2Idx, 'wizard-step-2 e wizard-step-3 devem existir em ordem')
  const step2Slice = soloSrc.slice(step2Idx, step3Idx)
  const step3Slice = soloSrc.slice(step3Idx)
  assert.ok(
    step2Slice.includes('title="Poderes Especiais"') &&
      step2Slice.includes('title="Efeitos de Arena"') &&
      !step3Slice.includes('title="Poderes Especiais"') &&
      !step3Slice.includes('title="Efeitos de Arena"'),
    'Poderes Especiais e Efeitos de Arena devem ficar no passo 2, fora do passo 3'
  )

  const chalSrc = readRepo('components/impacto-play/geoguess/GeoChallengesDialog.tsx')
  assert.ok(
    chalSrc.includes('() => schoolPowersEnabled && schoolPowerPool.length > 0') &&
      chalSrc.includes('() => schoolEventsEnabled && schoolEventPool.length > 0'),
    'GeoChallengesDialog deve iniciar poderes e efeitos ativos quando liberados pela escola'
  )
  assert.ok(
    !chalSrc.includes('powersEnabled: schoolPowersEnabled && schoolPowerPool.length > 0'),
    'Desafio Diário não deve forçar poderes ativos'
  )

  const createSrc = readRepo('components/impacto-play/geoguess/GeoCreateRoomDialog.tsx')
  assert.ok(
    createSrc.includes('const [powersEnabled, setPowersEnabled] = useState(false)') &&
      createSrc.includes('const [eventsEnabled, setEventsEnabled] = useState(false)'),
    'GeoCreateRoomDialog deve iniciar poderes e efeitos como false'
  )
  const createStep1Idx = createSrc.indexOf('key="wizard-step-1"')
  const createStep2Idx = createSrc.indexOf('key="wizard-step-2"')
  const createStep3Idx = createSrc.indexOf('key="wizard-step-3"')
  const createStep4Idx = createSrc.indexOf('key="wizard-step-4"')
  assert.ok(
    createStep1Idx > -1 &&
      createStep2Idx > createStep1Idx &&
      createStep3Idx > createStep2Idx &&
      createStep4Idx > createStep3Idx,
    'GeoCreateRoomDialog deve estruturar wizard-step-1 a wizard-step-4 em ordem crescente'
  )
  const createStep3Slice = createSrc.slice(createStep3Idx, createStep4Idx)
  const createStep4Slice = createSrc.slice(createStep4Idx)
  assert.ok(
    createStep3Slice.includes('title="Poderes Ativos"') &&
      createStep3Slice.includes('title="Eventos Especiais"') &&
      !createStep4Slice.includes('title="Poderes Ativos"') &&
      !createStep4Slice.includes('title="Eventos Especiais"'),
    'Poderes Ativos e Eventos Especiais devem ficar no passo 3, fora do passo 4'
  )
  assert.ok(
    createSrc.includes('aria-current={isActive ? \'step\' : undefined}'),
    'GeoCreateRoomDialog deve marcar o passo ativo com aria-current'
  )

  const roomsApiSrc = readRepo('app/api/impacto-play/geoguess/rooms/route.ts')
  assert.ok(
    roomsApiSrc.includes('body?.powersEnabled === true') &&
      roomsApiSrc.includes('body?.eventsEnabled === true'),
    'POST /api/impacto-play/geoguess/rooms deve exigir opt-in explícito (=== true)'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(
    storageSrc.includes('const effectivePowersEnabled = params.powersEnabled === true') &&
      storageSrc.includes('const effectiveEventsEnabled = !isGlobalRace && !isDaily && params.eventsEnabled === true'),
    'createGeoRoom deve usar opt-in explícito para poderes e efeitos'
  )

  const adminConfigSrc = readRepo('app/impacto-play/configuracoes/page.tsx')
  assert.ok(
    adminConfigSrc.includes('GeoPowersAndEventsConfigSection'),
    'Página de configurações do admin deve renderizar GeoPowersAndEventsConfigSection'
  )

  const showcaseSrc = readRepo('components/impacto-play/geoguess/GeoPowersEventsShowcase.tsx')
  assert.ok(
    !showcaseSrc.includes('allowedPowers.length > 0 ? allowedPowers : ALL_GEOGUESS_POWER_IDS') &&
      !showcaseSrc.includes('allowedEvents.length > 0 ? allowedEvents : ALL_GEOGUESS_EVENT_IDS'),
    'GeoPowersEventsShowcase não deve voltar para todos quando lista vier vazia'
  )

  const barSrc = readRepo('components/impacto-play/geoguess/GeoPowersBar.tsx')
  assert.ok(
    !barSrc.includes('allowedPowers.length > 0 ? allowedPowers : ALL_GEOGUESS_POWER_IDS'),
    'GeoPowersBar não deve voltar para todos quando lista vier vazia'
  )
})

test('Impacto GeoGuess: trajetória ultra moderna WebGL (lineMetrics, line-gradient, nodes, reduced motion e sem gate isStyleLoaded)', () => {
  const mapSrc = readRepo('components/impacto-play/geoguess/GeoInteractiveMap.tsx')
  assert.ok(
    mapSrc.includes('lineMetrics: true'),
    'GeoInteractiveMap deve habilitar lineMetrics: true para gradientes nas rotas WebGL'
  )
  assert.ok(
    mapSrc.includes("'line-gradient'"),
    'GeoInteractiveMap deve usar line-gradient na trajetória hero'
  )
  assert.ok(
    mapSrc.includes("const nodesSrcId = 'geo-reveal-nodes'"),
    'GeoInteractiveMap deve renderizar beacons WebGL nos endpoints (geo-reveal-nodes)'
  )
  assert.ok(
    mapSrc.includes('(prefers-reduced-motion: reduce)'),
    'GeoInteractiveMap deve respeitar prefers-reduced-motion na animação da trajetória'
  )
  assert.ok(
    !mapSrc.includes('styleVersion === 0 || !map.isStyleLoaded()'),
    'Efeitos WebGL não devem bloquear em map.isStyleLoaded() após style.load'
  )
  assert.ok(
    mapSrc.includes('geo-route-pill-enter'),
    'GeoInteractiveMap deve renderizar o pill de distância no ponto médio da rota'
  )

  const cssSrc = readRepo('app/impacto-play/play.css')
  assert.ok(
    cssSrc.includes('.geo-route-pill-enter'),
    'play.css deve definir a animação .geo-route-pill-enter'
  )
})

test('Impacto GeoGuess: liquidação adiada, escolha na eliminação de Sobrevivência e diálogos nativos por modo', () => {
  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    !roomRouteSrc.includes("room.mode === 'sobrevivencia' && Boolean(me && me.eliminatedRound !== null)"),
    'claim_summary não deve finalizar Sobrevivência antes de room.status === finished'
  )
  assert.ok(
    roomRouteSrc.includes('finalizePendingGeoParticipants'),
    'rota da sala deve liquidar automaticamente jogadores que saíram antes do fim'
  )
  assert.ok(
    roomRouteSrc.includes('pendingSettlement: true'),
    'claim_summary deve sinalizar pendingSettlement quando a sala ainda está aberta'
  )

  const guessSrc = readRepo('app/api/impacto-play/geoguess/guess/route.ts')
  assert.ok(
    guessSrc.includes('if (me.hasLeft)'),
    'guess/route.ts deve impedir palpites de quem já saiu da partida'
  )
  assert.ok(
    guessSrc.includes('finalizePendingGeoParticipants'),
    'guess/route.ts deve liquidar jogadores ausentes ao concluir a partida'
  )

  const meSrc = readRepo('app/api/impacto-play/geoguess/me/route.ts')
  assert.ok(
    meSrc.includes('reconcileAndLoadPlayerGeoRooms'),
    'geoguess/me deve reconciliar salas e expor pendingMatches e recentSettledMatches'
  )

  const historySrc = readRepo('app/api/impacto-play/history/route.ts')
  assert.ok(
    historySrc.includes('reconcileAndLoadPlayerGeoRooms'),
    'history/route.ts deve reconciliar partidas GeoGuess pendentes/concluídas'
  )

  const matchPageSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    matchPageSrc.includes('ref={survivalChoiceDialogRef}') && matchPageSrc.includes('className="play-dialog'),
    'página da partida deve usar <dialog className="play-dialog"> para escolha pós-eliminação'
  )
  assert.ok(
    matchPageSrc.includes('ref={leaveConfirmDialogRef}'),
    'página da partida deve usar <dialog> nativo para confirmação de saída por modo'
  )
  assert.ok(
    matchPageSrc.includes('handlePauseSoloAndExit'),
    'modos solo devem permitir pausar e retomar depois'
  )
  assert.ok(
    !matchPageSrc.includes('Ver Meu Resumo'),
    'não deve haver botão prematuro de Ver Meu Resumo durante partida ativa de Sobrevivência'
  )

  const lobbySrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(
    lobbySrc.includes('recentSettledMatches') && lobbySrc.includes('pendingMatches'),
    'lobby Geo deve exibir partidas em andamento e resultados prontos'
  )
})

test('Impacto GeoGuess: Sobrevivência e Corrida Global aguardam todos terminarem (x/x) com resultados completos', () => {
  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    roomRouteSrc.includes('const isStaffForce = Boolean(actor.isStaff && body?.forceFinish === true)'),
    'finish_race não deve deixar host aluno encerrar a corrida antes dos demais terminarem'
  )
  assert.ok(
    roomRouteSrc.includes('syncExpiredRaceParticipants'),
    'rota da sala deve sincronizar corredores expirados ou desconectados'
  )

  const guessSrc = readRepo('app/api/impacto-play/geoguess/guess/route.ts')
  assert.ok(
    guessSrc.includes('syncExpiredRaceParticipants') && guessSrc.includes('allowFinished: true'),
    'guess/route.ts deve sincronizar expiração e simular bots mesmo após finalizar'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(
    storageSrc.includes('allowFinished?: boolean'),
    'advanceGlobalRaceBots deve suportar simulação ao finalizar a sala'
  )
  assert.ok(
    storageSrc.includes('survivalFinishedCount') &&
      storageSrc.includes('survivalTotalCount') &&
      storageSrc.includes('raceTotalHumansCount'),
    'sanitizeRoomForClient deve expor contadores x/x para Sobrevivência e Corrida Global'
  )
  assert.ok(
    storageSrc.includes('participants.slice(0, 60)'),
    'pódio final deve incluir até 60 participantes para salas abertas'
  )

  const waitSrc = readRepo('components/impacto-play/geoguess/GeoMatchWaitingScreen.tsx')
  assert.ok(
    waitSrc.includes('<progress') &&
      waitSrc.includes('role="status"') &&
      waitSrc.includes('aria-live="polite"') &&
      waitSrc.includes('Aguardando todos terminarem'),
    'GeoMatchWaitingScreen deve usar <progress>, live region acessível e mensagem clara de espera'
  )
  assert.ok(
    waitSrc.includes('finalizaram') && waitSrc.includes('encerraram'),
    'GeoMatchWaitingScreen deve exibir contadores x/x para Corrida Global e Sobrevivência'
  )

  const matchPageSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    matchPageSrc.includes('GeoMatchWaitingScreen') &&
      matchPageSrc.includes('isWaitingForFinalResults') &&
      matchPageSrc.includes('survivalWaitingView'),
    'página da partida deve renderizar GeoMatchWaitingScreen para ambos os modos'
  )
})

test('Impacto GeoGuess: aba Dicas (guia GeoGuessr completo, busca, bússola, placas, clima, idiomas, vegetação e acessibilidade)', async () => {
  const tipsData = await import('../lib/impacto-play/geoguess/tipsGuideData.ts')
  const expectedCategories = [
    'bussola',
    'idiomas',
    'placas',
    'clima',
    'vegetacao',
    'infraestrutura',
    'brasil',
    'metodo',
  ]
  assert.deepEqual(
    tipsData.GEO_TIP_CATEGORIES.map(c => c.id),
    expectedCategories
  )
  assert.ok(tipsData.GEO_TIPS.length >= 32, 'Guia deve conter ao menos 32 dicas')

  for (const catId of expectedCategories) {
    assert.ok(
      tipsData.GEO_TIPS.some(t => t.categoryId === catId),
      `Categoria ${catId} deve possuir dicas`
    )
  }

  assert.equal(tipsData.COMPASS_SIMULATOR_MODES.length, 3)
  assert.ok(tipsData.MAGIC_SCRIPTS_RADAR.length >= 10)
  assert.equal(tipsData.BRAZIL_DDD_GROUPS.length, 5)
  assert.equal(tipsData.SIXTY_SECOND_STEPS.length, 5)
  assert.ok(tipsData.DETECTIVE_MINI_QUIZ.length >= 6)

  for (const q of tipsData.DETECTIVE_MINI_QUIZ) {
    assert.equal(q.options.length, 4, `Pergunta ${q.id} deve ter 4 alternativas`)
    assert.ok(
      q.correctIndex >= 0 && q.correctIndex < q.options.length,
      `Pergunta ${q.id} deve ter correctIndex válido`
    )
  }

  const tipsCompSrc = readRepo('components/impacto-play/geoguess/GeoTipsGuide.tsx')
  assert.ok(tipsCompSrc.includes('<article'), 'GeoTipsGuide deve usar <article> para cards')
  assert.ok(tipsCompSrc.includes('<details') && tipsCompSrc.includes('<summary'), 'GeoTipsGuide deve usar <details>/<summary> nativos')
  const summaries = tipsCompSrc.match(/<summary[\s\S]*?<\/summary>/g) || []
  assert.ok(summaries.length > 0, 'Deve existir ao menos um <summary>')
  for (const s of summaries) {
    assert.ok(!/<h[1-6][\s>]/i.test(s), 'Não deve colocar headings dentro de <summary>')
  }

  const geoPageSrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(
    geoPageSrc.includes('GeoTipsGuide') && geoPageSrc.includes("effectiveTab === 'dicas'"),
    'geo/page.tsx deve integrar e renderizar GeoTipsGuide na aba dicas'
  )

  const sidebarSrc = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.ok(
    sidebarSrc.includes('dicas: <Lightbulb'),
    'SidebarImpactoPlay deve registrar o ícone da aba dicas'
  )
})

test('Impacto GeoGuess: Sobrevivência continua com bots até 1 campeão e exibe timeline + campeão no pódio', () => {
  const lifecycleSrc = readRepo('lib/impacto-play/geoguess/roomLifecycle.ts')
  assert.ok(
    lifecycleSrc.includes('hasUnresolvedSurvivalBotMatch') &&
      lifecycleSrc.includes('shouldAdvanceSurvivalBots') &&
      lifecycleSrc.includes('SURVIVAL_BOT_STEP_INTERVAL_MS'),
    'roomLifecycle deve expor helpers de autoplay de bots na Sobrevivência'
  )
  assert.ok(
    !lifecycleSrc.includes('survival_no_alive_humans'),
    'applyParticipantLeave não deve encerrar Sobrevivência quando restam 2+ bots vivos'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(
    storageSrc.includes('export async function advanceSurvivalBots') &&
      storageSrc.includes('preferCuratedFast') &&
      storageSrc.includes('survivalArenaTimeline') &&
      storageSrc.includes('survivalBotAutoplay') &&
      storageSrc.includes('survivalLastEliminated'),
    'storageServer deve simular bots na Sobrevivência com buffer curado rápido e timeline da arena'
  )
  assert.ok(
    !storageSrc.includes('aliveAfter.length <= 1 || aliveHumansAfter.length === 0'),
    'resolveMultiplayerRound não deve encerrar Sobrevivência enquanto restarem >= 2 participantes vivos'
  )

  const routeSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    routeSrc.includes("action === 'advance_survival_bots'") &&
      routeSrc.includes('leaveRes.needsSurvivalBotSimulation') &&
      routeSrc.includes('shouldAdvanceSurvivalBots'),
    'rota da sala deve suportar advance_survival_bots, GET autoplay e simulação no leave_room'
  )

  const matchPageSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    matchPageSrc.includes('handleFastForwardSurvivalBots') &&
      matchPageSrc.includes('Ver Resultado Final Agora') &&
      matchPageSrc.includes('isBotOnlyRemaining={Boolean(room.survivalBotAutoplay)}'),
    'página da partida deve permitir acompanhar ou acelerar disputa final dos bots'
  )

  const waitSrc = readRepo('components/impacto-play/geoguess/GeoMatchWaitingScreen.tsx')
  assert.ok(
    waitSrc.includes('isBotOnlyRemaining') &&
      waitSrc.includes('Bots disputando Rodada') &&
      waitSrc.includes('Ver Resultado Final Agora'),
    'GeoMatchWaitingScreen deve exibir estado de disputa final de bots e botão rápido'
  )

  const podiumSrc = readRepo('components/impacto-play/geoguess/GeoPodiumCeremony.tsx')
  assert.ok(
    podiumSrc.includes('Campeão da Sobrevivência') &&
      podiumSrc.includes('Desfecho da Arena (Rodada a Rodada)') &&
      podiumSrc.includes('Pós-eliminação') &&
      podiumSrc.includes('ÚLTIMO SOBREVIVENTE!'),
    'GeoPodiumCeremony deve exibir card do campeão, timeline da arena e headline correta na Sobrevivência'
  )

  const lobbySrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(
    lobbySrc.includes('m.winnerName') && lobbySrc.includes('Campeão:'),
    'lobby Geo deve exibir o campeão nos cards settled de Sobrevivência'
  )
})

test('Impacto GeoGuess: animação cinematográfica centralizada de eliminação na Sobrevivência', () => {
  const elimSrc = readRepo('components/impacto-play/geoguess/GeoSurvivalEliminatedCinematic.tsx')
  assert.ok(
    elimSrc.includes('VOCÊ FOI ELIMINADO') &&
      !elimSrc.includes('CinematicRewardCanvas') &&
      elimSrc.includes('geo-elim-raindrop') &&
      elimSrc.includes('useReducedMotion') &&
      elimSrc.includes('role="status"') &&
      elimSrc.includes('aria-live="assertive"'),
    'GeoSurvivalEliminatedCinematic deve exibir clima triste com chuva sutil (sem fogos), acessibilidade e reduced motion'
  )

  const cssSrc = readRepo('app/impacto-play/play.css')
  assert.ok(
    cssSrc.includes('.geo-elim-title-slam') &&
      cssSrc.includes('.geo-elim-badge-float') &&
      cssSrc.includes('.geo-elim-stamp') &&
      cssSrc.includes('.geo-elim-raindrop'),
    'play.css deve definir os keyframes da animação de eliminação com chuva'
  )

  const sfxSrc = readRepo('lib/impacto-play/geoguess/soundEngine.ts')
  assert.ok(
    sfxSrc.includes('eliminationCinematic()'),
    'soundEngine deve incluir o efeito sonoro eliminationCinematic'
  )

  const matchPageSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    matchPageSrc.includes('GeoSurvivalEliminatedCinematic') &&
      matchPageSrc.includes('triggerEliminationCinematicIfNeeded') &&
      matchPageSrc.includes('elimCinematicFx'),
    'página da partida deve integrar e sequenciar elimCinematicFx antes do diálogo de escolha'
  )
})

test('Impacto GeoGuess: sniffing de MIME raster (OVH S3 binary/octet-stream), stream intacto e retry/fallback da UI', async () => {
  // normalizeDeclaredImageMime
  assert.equal(normalizeDeclaredImageMime('image/jpeg'), 'image/jpeg')
  assert.equal(normalizeDeclaredImageMime('image/jpg; charset=utf-8'), 'image/jpeg')
  assert.equal(normalizeDeclaredImageMime('IMAGE/PNG'), 'image/png')
  assert.equal(normalizeDeclaredImageMime('image/webp'), 'image/webp')
  assert.equal(normalizeDeclaredImageMime('image/gif'), 'image/gif')
  assert.equal(normalizeDeclaredImageMime('image/avif'), 'image/avif')
  assert.equal(normalizeDeclaredImageMime('image/bmp'), 'image/bmp')
  assert.equal(normalizeDeclaredImageMime('binary/octet-stream'), null)
  assert.equal(normalizeDeclaredImageMime('application/octet-stream'), null)
  assert.equal(normalizeDeclaredImageMime('image/svg+xml'), null)
  assert.equal(normalizeDeclaredImageMime('text/html; charset=utf-8'), null)
  assert.equal(normalizeDeclaredImageMime(''), null)
  assert.equal(normalizeDeclaredImageMime(null), null)

  // isGenericBinaryOrMissingMime
  assert.equal(isGenericBinaryOrMissingMime('binary/octet-stream'), true)
  assert.equal(isGenericBinaryOrMissingMime('application/octet-stream; charset=binary'), true)
  assert.equal(isGenericBinaryOrMissingMime(''), true)
  assert.equal(isGenericBinaryOrMissingMime(null), true)
  assert.equal(isGenericBinaryOrMissingMime('text/html'), false)
  assert.equal(isGenericBinaryOrMissingMime('image/svg+xml'), false)

  // sniffRasterImageMime
  assert.equal(
    sniffRasterImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])),
    'image/jpeg'
  )
  assert.equal(
    sniffRasterImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/png'
  )
  assert.equal(
    sniffRasterImageMime(new TextEncoder().encode('RIFF\x24\x00\x00\x00WEBPVP8 ')),
    'image/webp'
  )
  assert.equal(
    sniffRasterImageMime(new TextEncoder().encode('GIF89a\x01\x00')),
    'image/gif'
  )
  assert.equal(
    sniffRasterImageMime(new Uint8Array([0x00, 0x00, 0x00, 0x1c, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66])),
    'image/avif'
  )
  assert.equal(sniffRasterImageMime(new Uint8Array([0x42, 0x4d, 0x36, 0x00])), 'image/bmp')
  assert.equal(sniffRasterImageMime(new TextEncoder().encode('<!doctype html><html>')), null)
  assert.equal(sniffRasterImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg">')), null)
  assert.equal(sniffRasterImageMime(new Uint8Array([])), null)
  assert.equal(sniffRasterImageMime(new Uint8Array([0x01, 0x02, 0x03, 0x04])), null)

  // resolveUpstreamImageResponse: multi-chunk JPEG delivered as binary/octet-stream
  const chunk1 = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00])
  const chunk2 = new Uint8Array([0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01])
  const chunk3 = new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0xff, 0xd9])
  const expected = new Uint8Array(chunk1.length + chunk2.length + chunk3.length)
  expected.set(chunk1, 0)
  expected.set(chunk2, chunk1.length)
  expected.set(chunk3, chunk1.length + chunk2.length)

  const multiChunkStream = new ReadableStream({
    start(controller) {
      controller.enqueue(chunk1)
      controller.enqueue(chunk2)
      controller.enqueue(chunk3)
      controller.close()
    },
  })
  const jpegBinaryRes = new Response(multiChunkStream, {
    status: 200,
    headers: { 'content-type': 'binary/octet-stream' },
  })
  const resolvedJpeg = await resolveUpstreamImageResponse(jpegBinaryRes)
  assert.ok(resolvedJpeg, 'Deve aceitar JPEG válido enviado como binary/octet-stream')
  assert.equal(resolvedJpeg.contentType, 'image/jpeg')
  const outBytes = new Uint8Array(await new Response(resolvedJpeg.body).arrayBuffer())
  assert.deepEqual(outBytes, expected)

  // resolveUpstreamImageResponse: HTML masquerading as binary/octet-stream must be rejected
  const htmlBinaryRes = new Response('<html><body>Error</body></html>', {
    status: 200,
    headers: { 'content-type': 'binary/octet-stream' },
  })
  assert.equal(await resolveUpstreamImageResponse(htmlBinaryRes), null)

  // resolveUpstreamImageResponse: SVG must be rejected even with image/svg+xml
  const svgRes = new Response('<svg></svg>', {
    status: 200,
    headers: { 'content-type': 'image/svg+xml' },
  })
  assert.equal(await resolveUpstreamImageResponse(svgRes), null)

  // Host health tracker
  const badUrl = 'https://dead-panoramax-test.example.org/foo/bar.jpg'
  assert.equal(isUnhealthyGeoMediaHost(badUrl), false)
  markUnhealthyGeoMediaHost(badUrl)
  assert.equal(isUnhealthyGeoMediaHost('dead-panoramax-test.example.org'), true)
  assert.equal(isUnhealthyGeoMediaHost('https://healthy-panoramax-test.example.org/a.jpg'), false)

  // Source wiring checks
  const mediaSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  assert.ok(mediaSrc.includes('resolveUpstreamImageResponse'))
  assert.ok(mediaSrc.includes('recordGeoMediaHostFailure'))

  const engineSrc = readRepo('lib/impacto-play/geoguess/infiniteEngine.ts')
  assert.ok(engineSrc.includes('isUnhealthyGeoMediaHost'))

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('loadSdWithRetry'))

  const destStageSrc = readRepo('components/impacto-play/geoguess/GeoDestinationStage.tsx')
  assert.ok(destStageSrc.includes('imgError'))
  assert.ok(destStageSrc.includes('Tentar carregar novamente'))
  assert.ok(destStageSrc.includes('Sinal de imagem indisponível no momento'))
  assert.ok(
    !destStageSrc.includes('(img.naturalWidth > 0 || (img.naturalWidth === 0 && Boolean(img.currentSrc)))'),
    'GeoDestinationStage não deve tratar imagem quebrada (naturalWidth === 0) como carregada com sucesso'
  )
})

test('Impacto GeoGuess: multiplayer exclusivo entre humanos (zero bots na criação, lobby e API)', () => {
  const createDlgSrc = readRepo('components/impacto-play/geoguess/GeoCreateRoomDialog.tsx')
  assert.ok(!createDlgSrc.includes('Bots Exploradores'), 'GeoCreateRoomDialog não deve exibir seção de Bots')
  assert.ok(!createDlgSrc.includes('Dificuldade dos bots'), 'GeoCreateRoomDialog não deve exibir dificuldade de bots')
  assert.ok(createDlgSrc.includes('allowBots: false'), 'GeoCreateRoomDialog deve enviar allowBots: false')
  assert.ok(createDlgSrc.includes('botCount: 0'), 'GeoCreateRoomDialog deve enviar botCount: 0')

  const lobbySrc = readRepo('components/impacto-play/geoguess/GeoWaitingLobby.tsx')
  assert.ok(!lobbySrc.includes('+ Adicionar Bot'), 'GeoWaitingLobby não deve permitir adicionar bot')
  assert.ok(!lobbySrc.includes('Completar c/ Bots'), 'GeoWaitingLobby não deve permitir completar com bots')
  assert.ok(!lobbySrc.includes('Bots na partida'), 'GeoWaitingLobby não deve exibir barra de controle de bots')
  assert.ok(lobbySrc.includes('Aguardando +1 jogador humano'), 'GeoWaitingLobby deve exigir jogador humano')

  const pinSrc = readRepo('components/impacto-play/geoguess/GeoAirportPinCard.tsx')
  assert.ok(pinSrc.includes('Somente Humanos'), 'GeoAirportPinCard deve sinalizar partida exclusiva de humanos')

  const roomsRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/route.ts')
  assert.ok(roomsRouteSrc.includes('allowBots: false'), 'POST /rooms deve forçar allowBots: false')
  assert.ok(roomsRouteSrc.includes('botCount: 0'), 'POST /rooms deve forçar botCount: 0')

  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    roomRouteSrc.includes("action === 'update_bots' || action === 'fill_bots'") &&
      roomRouteSrc.includes('Bots foram desativados no multiplayer'),
    'PATCH /rooms/[roomId] deve rejeitar ações de bots com 400'
  )
  assert.ok(
    roomRouteSrc.includes('activeHumans.length < 2') &&
      roomRouteSrc.includes('Aguarde pelo menos 2 jogadores humanos na sala para iniciar!'),
    'start_match deve exigir ao menos 2 humanos em todos os modos multiplayer'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes('const desiredBots = 0'), 'createGeoRoom deve forçar desiredBots = 0')
  assert.ok(storageSrc.includes('allow_bots: false'), 'createGeoRoom deve salvar allow_bots: false')
})

test('Impacto GeoGuess: espectador ao vivo pós-palpite (estilo GeoGuessr) e fairness em equipes', () => {
  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('const isPostGuessSpectating = Boolean('), 'Deve definir isPostGuessSpectating')
  assert.ok(
    matchSrc.includes('isPostGuessSpectating\n  )') ||
      /isLiveSpectatorMirror[\s\S]{0,160}isPostGuessSpectating/.test(matchSrc),
    'isLiveSpectatorMirror deve incluir isPostGuessSpectating'
  )
  assert.ok(matchSrc.includes('postGuessMeta={'), 'GeoSpectatorDirectorBar deve receber postGuessMeta')
  assert.ok(matchSrc.includes('onPlayerLocked:'), 'Bridge deve escutar geo_locked via onPlayerLocked')
  assert.ok(matchSrc.includes('lastPovRequestAtRef'), 'Deve corrigir race condition de POV usando lastPovRequestAtRef')
  assert.ok(
    matchSrc.includes("room?.mode === 'expedicao_cooperativa' && room?.myTeam"),
    'Cooperativo deve priorizar companheiros de equipe antes dos rivais'
  )

  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    roomRouteSrc.includes('viewerPart.roundSubmissions?.[String(room.current_round)]'),
    'GET /rooms/[roomId] deve autorizar spectatePlayerId para jogador humano que já travou o palpite'
  )

  const directorSrc = readRepo('components/impacto-play/geoguess/GeoSpectatorDirectorBar.tsx')
  assert.ok(directorSrc.includes('postGuessMeta'), 'GeoSpectatorDirectorBar deve suportar postGuessMeta')
  assert.ok(directorSrc.includes('hideScores'), 'GeoSpectatorDirectorBar deve suportar hideScores')
  assert.ok(directorSrc.includes('Palpite travado'), 'GeoSpectatorDirectorBar deve mostrar contador de palpites travados')
})

test('Impacto GeoGuess: espera por rodada nos modos clássicos e Corrida Global contínua com pausa ao salvar/carregar', async () => {
  const guessSrc = readRepo('app/api/impacto-play/geoguess/guess/route.ts')
  assert.ok(
    guessSrc.includes('waitingForOthers: true') && guessSrc.includes('reveal: null'),
    'Modos por rodada devem aguardar todos os humanos vivos antes de revelar'
  )
  assert.ok(
    guessSrc.includes('completedRoundNumber: roundIndex + 1') &&
      guessSrc.includes('buzzerBeater'),
    'Corrida Global deve avançar imediatamente sem reveal e suportar buzzerBeater'
  )
  assert.ok(
    guessSrc.includes('me.racePauseStartedAt = new Date(raceNowMs - clientPauseLeadMs).toISOString()'),
    'Corrida Global deve pausar o relógio pessoal do jogador ao enviar palpite enquanto salva e carrega o próximo destino'
  )

  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    roomRouteSrc.includes("action === 'race_clock_pause'") &&
      roomRouteSrc.includes("action === 'race_clock_resume'") &&
      roomRouteSrc.includes('Math.min(25_000, rawDeltaMs)'),
    'rooms/[roomId]/route.ts deve permitir pausa/retomada por participante com teto anti-cheat de 25s'
  )
  assert.ok(
    !roomRouteSrc.includes("if (!needsLockedSync && probeCopy.mode === 'corrida_global' && probeCopy.status === 'playing') {\n        needsLockedSync = true\n      }"),
    'GET /rooms/[roomId] não deve adquirir withRoomLock incondicionalmente em todo poll da Corrida Global'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes('nextRoundMediaToken'), 'storageServer deve expor token opaco do próximo destino na corrida')
  assert.ok(storageSrc.includes('raceScoreHidden'), 'storageServer deve sinalizar placar oculto durante a corrida')
  assert.ok(storageSrc.includes('scoreHidden: true'), 'liveRaceBoard deve ocultar pontos durante a corrida')
  assert.ok(storageSrc.includes('pruneStaleStreetGraphs'), 'storageServer deve podar streetGraphs de rodadas antigas')

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('⚡ Confirmar e Avançar'), 'Botão de envio na Corrida Global deve indicar avanço contínuo')
  assert.ok(matchSrc.includes('Pontos revelados ao fim do tempo'), 'Placar parcial da corrida deve informar revelação ao fim')
  assert.ok(!matchSrc.includes('<GeoRaceRoundResult'), 'Corrida Global não deve interromper o jogador com modal GeoRaceRoundResult')
  assert.ok(
    matchSrc.includes('isRaceClockPausedForUi') &&
      matchSrc.includes('freezeRaceClock()') &&
      matchSrc.includes('Tempo Pausado'),
    'Arena deve congelar o relógio da Corrida Global ao clicar em palpitar e enquanto o próximo cenário carrega'
  )
  assert.ok(
    matchSrc.includes('isRoomOpenForRealtime') &&
      !matchSrc.includes('[room?.id, room?.status, effectiveMyPlayerId, myDisplayName'),
    'GeoGuessRealtimeBridge não deve reconectar o WebSocket a cada mudança de room.status'
  )
  assert.ok(
    matchSrc.includes('const waitMs = showTakeoff ? 12_000 : 15_000'),
    'Fallback de stageReady fora do takeoff não deve soltar o relógio em apenas 2.5s'
  )

  const cacheMod = await import('../lib/impacto-play/geoguess/mediaProxyCache.ts')
  cacheMod.clearGeoMediaProxyCacheForTests()
  let upstreamCalls = 0
  const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0xff, 0xd9])
  const mockFetcher = async () => {
    upstreamCalls += 1
    await new Promise(resolve => setTimeout(resolve, 25))
    return new Response(jpegBytes, {
      status: 200,
      headers: { 'content-type': 'image/jpeg' },
    })
  }
  const testUrl = 'https://cache-test.example.org/pano-1.jpg'
  const [r1, r2, r3] = await Promise.all([
    cacheMod.fetchOrCoalesceGeoMediaBytes({
      url: testUrl,
      timeoutMs: 5000,
      servedQuality: 'sd',
      resolveResponse: async res =>
        res && res.body ? { body: res.body, contentType: 'image/jpeg' } : null,
      fetcher: mockFetcher,
    }),
    cacheMod.fetchOrCoalesceGeoMediaBytes({
      url: testUrl,
      timeoutMs: 5000,
      servedQuality: 'sd',
      resolveResponse: async res =>
        res && res.body ? { body: res.body, contentType: 'image/jpeg' } : null,
      fetcher: mockFetcher,
    }),
    cacheMod.fetchOrCoalesceGeoMediaBytes({
      url: testUrl,
      timeoutMs: 5000,
      servedQuality: 'sd',
      resolveResponse: async res =>
        res && res.body ? { body: res.body, contentType: 'image/jpeg' } : null,
      fetcher: mockFetcher,
    }),
  ])
  assert.equal(upstreamCalls, 1, 'Requisições concorrentes à mesma URL devem ser coalescidas em 1 único fetch upstream')
  assert.ok(r1 && r2 && r3)
  assert.equal(r1.fromCache, false)
  assert.equal(r2.fromCache, true)
  assert.equal(r3.fromCache, true)
  assert.deepEqual(r1.bytes, jpegBytes)

  const cachedHit = await cacheMod.fetchOrCoalesceGeoMediaBytes({
    url: testUrl,
    timeoutMs: 5000,
    servedQuality: 'sd',
    resolveResponse: async () => null,
    fetcher: mockFetcher,
  })
  assert.equal(upstreamCalls, 1, 'Hit posterior no LRU não deve refazer fetch upstream')
  assert.equal(cachedHit?.fromCache, true)
  assert.ok(cacheMod.getGeoMediaProxyCacheStats().itemCount === 1)

  // Oversized items (> 6 MB) must not pollute LRU cache
  const bigBytes = new Uint8Array(6 * 1024 * 1024 + 16)
  const bigUrl = 'https://cache-test.example.org/huge.jpg'
  const bigRes = await cacheMod.fetchOrCoalesceGeoMediaBytes({
    url: bigUrl,
    timeoutMs: 5000,
    servedQuality: 'hd',
    resolveResponse: async res =>
      res && res.body ? { body: res.body, contentType: 'image/jpeg' } : null,
    fetcher: async () => new Response(bigBytes, { status: 200, headers: { 'content-type': 'image/jpeg' } }),
  })
  assert.equal(bigRes?.bytes.byteLength, bigBytes.byteLength)
  assert.equal(cacheMod.getCachedGeoMediaBytes(bigUrl), null, 'Item > 6 MB não deve ficar retido no LRU')
  cacheMod.clearGeoMediaProxyCacheForTests()
})

test('Impacto GeoGuess: circuit breaker PGRST205, armazenamento individual por sala e Server-Timing em /guess', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://unit-test.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'unit-test-service-role-key'
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'unit-test-anon-key'
  const storageMod = await import('../lib/impacto-play/geoguess/storageServer.ts')
  storageMod.resetGeoMissingTablesForTests()
  storageMod.clearGeoRoomCacheForTests()

  // Circuit breaker skips repeated PGRST205 lookups
  assert.equal(storageMod.isMissingTableError({ code: 'PGRST205', message: 'Could not find the table' }), true)
  assert.equal(storageMod.isMissingTableError({ code: '42P01', message: 'relation does not exist' }), true)
  assert.equal(storageMod.isMissingTableError({ code: '23505', message: 'duplicate key' }), false)
  assert.equal(storageMod.isGeoTableAvailable('play_geoguess_rooms'), true)
  storageMod.markGeoTableMissing('play_geoguess_rooms', { code: 'PGRST205' })
  assert.equal(storageMod.isGeoTableAvailable('play_geoguess_rooms'), false)

  // Mock Supabase configuracoes store to verify per-room key writes and conditional index updates
  const kv = new Map()
  const calls = { tableHits: 0, roomUpserts: 0, indexUpserts: 0, legacyReads: 0, roomReads: 0 }
  const mockSb = {
    from(tbl) {
      if (tbl === 'play_geoguess_rooms') {
        calls.tableHits += 1
        throw new Error('Should not query missing table play_geoguess_rooms!')
      }
      return {
        select() {
          return {
            eq(_col, key) {
              return {
                async maybeSingle() {
                  if (key === 'geoguess_virtual_rooms_v1') calls.legacyReads += 1
                  if (String(key).startsWith(storageMod.ROOM_KEY_PREFIX)) calls.roomReads += 1
                  const val = kv.get(key)
                  return { data: val !== undefined ? { valor: val } : null, error: null }
                },
              }
            },
          }
        },
        async upsert(row) {
          if (row.chave === storageMod.ROOM_INDEX_KEY) calls.indexUpserts += 1
          if (String(row.chave).startsWith(storageMod.ROOM_KEY_PREFIX)) calls.roomUpserts += 1
          kv.set(row.chave, structuredClone(row.valor))
          return { error: null }
        },
      }
    },
  }

  const testRoomId = '11111111-2222-4333-8444-555555555555'
  const sampleRoom = {
    id: testRoomId,
    code: '654321',
    host_player_id: 'p1',
    host_name: 'Alice',
    host_role: 'student',
    mode: 'duelo_geografico',
    title: 'Duelo Teste',
    turma_nome: '',
    serie_nome: '',
    segment: 'em',
    is_private: false,
    allow_bots: false,
    bot_difficulty: 'medium',
    max_players: 2,
    round_count: 5,
    round_duration_sec: 45,
    status: 'playing',
    current_round: 0,
    round_started_at: new Date().toISOString(),
    rounds_payload: [{ roundIndex: 0, destinationId: 'd1', eventId: null }],
    room_config: {
      mode: 'duelo_geografico',
      segment: 'em',
      streetGraphs: { d1: { rootNodeId: 'n0', nodes: { n0: { id: 'n0' } }, expandedNodes: [] } },
      participants: [
        { playerId: 'p1', playerName: 'Alice', isBot: false, isHost: true, hasLeft: false, totalScore: 0, eliminatedRound: null, roundSubmissions: {} },
      ],
    },
    created_at: new Date().toISOString(),
  }

  // First save writes both room key and index (no PGRST205 table hit, no legacy blob read)
  await storageMod.saveGeoRoom(mockSb, sampleRoom)
  assert.equal(calls.tableHits, 0)
  assert.equal(calls.legacyReads, 0)
  assert.equal(calls.roomUpserts, 1)
  assert.equal(calls.indexUpserts, 1)
  assert.ok(kv.has(`${storageMod.ROOM_KEY_PREFIX}${testRoomId}`))

  // Intermediate guess update does NOT rewrite the room index
  sampleRoom.room_config.participants[0].roundSubmissions['0'] = { roundScore: 4200 }
  await storageMod.saveGeoRoom(mockSb, sampleRoom)
  assert.equal(calls.roomUpserts, 2)
  assert.equal(calls.indexUpserts, 1, 'Palpite intermediário não deve reescrever o índice de salas')

  // Fresh load reads only the single room key (not the 2MB legacy blob)
  const loaded = await storageMod.loadGeoRoom(mockSb, testRoomId)
  assert.equal(loaded?.id, testRoomId)
  assert.equal(calls.roomReads, 1)
  assert.equal(calls.legacyReads, 0)

  // Finishing room strips bulky streetGraphs and updates index status
  sampleRoom.status = 'finished'
  sampleRoom.ended_at = new Date().toISOString()
  await storageMod.saveGeoRoom(mockSb, sampleRoom)
  assert.equal(calls.indexUpserts, 2, 'Mudança de status para finished deve atualizar o índice')
  assert.equal(
    kv.get(`${storageMod.ROOM_KEY_PREFIX}${testRoomId}`).room_config.streetGraphs,
    undefined,
    'saveGeoRoom deve remover streetGraphs ao finalizar sala'
  )

  storageMod.resetGeoMissingTablesForTests()
  storageMod.clearGeoRoomCacheForTests()

  const guessSrc = readRepo('app/api/impacto-play/geoguess/guess/route.ts')
  assert.ok(guessSrc.includes("'Server-Timing'"), 'POST /guess deve expor header Server-Timing')
  assert.ok(guessSrc.includes("const hintMode = String(body?.mode || '').trim()"), 'POST /guess deve aceitar hintMode')

  const pageSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(pageSrc.includes('mode: room.mode'), 'submitGuess deve enviar mode para evitar waterfall')
  assert.ok(pageSrc.includes('fetchRoomSnapshotCoalesced'), 'Callbacks realtime devem coalescer GETs concorrentes')
  assert.ok(pageSrc.includes('lightVote: true') && pageSrc.includes('willLikelyAdvanceNow'), 'handleContinue deve usar voto otimista leve no multiplayer')

  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    roomRouteSrc.includes('body?.lightVote === true') && roomRouteSrc.includes('next_vote;dur='),
    'PATCH next_round deve possuir fast-path lightVote sem sanitizeRoomForClient completo'
  )

  const realtimeSrc = readRepo('lib/impacto-play/geoguess/realtime.ts')
  assert.ok(
    /interface GeoNextRoundReadyNotice[\s\S]{0,180}readyPlayerIds\?:/.test(realtimeSrc),
    'GeoNextRoundReadyNotice deve carregar readyPlayerIds para atualização instantânea sem GET extra'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(
    storageSrc.includes('__impactoGeoRoomIndexCache') && storageSrc.includes('mustSyncIndex'),
    'saveGeoRoom deve cachear o índice de salas e não bloquear em transições intermediárias'
  )
})

test('Impacto GeoGuess: barreira sincronizada de início de partida e rodada (Aguardando jogador...)', () => {
  const cinematicsSrc = readRepo('components/impacto-play/geoguess/GeoCinematics.tsx')
  assert.ok(cinematicsSrc.includes('syncBarrier?:'), 'GeoTakeoffCinematic deve aceitar prop syncBarrier')
  assert.ok(
    cinematicsSrc.includes('Aguardando jogador...') && cinematicsSrc.includes('Aguardando jogadores...'),
    'GeoTakeoffCinematic deve exibir Aguardando jogador(es)...'
  )
  assert.ok(
    cinematicsSrc.includes('if (syncBarrier?.active && !syncBarrier.released) return'),
    'Transição para countdown deve aguardar liberação do syncBarrier'
  )
  assert.ok(
    cinematicsSrc.includes('function computeCountdownTiming(') &&
      !cinematicsSrc.includes('Math.max(240,'),
    'GeoTakeoffCinematic deve usar computeCountdownTiming sem comprimir passos para 240ms'
  )

  const realtimeSrc = readRepo('lib/impacto-play/geoguess/realtime.ts')
  assert.ok(
    realtimeSrc.includes('export interface GeoRoundSyncNotice') &&
      realtimeSrc.includes("event: 'geo_round_sync'") &&
      realtimeSrc.includes('broadcastRoundSync('),
    'realtime.ts deve suportar broadcast geo_round_sync'
  )

  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    roomRouteSrc.includes('createRoundSyncBarrier(') &&
      roomRouteSrc.includes("action === 'player_round_ready'") &&
      roomRouteSrc.includes('reconcileRoundSyncBarrier('),
    'rooms/[roomId]/route.ts deve criar, atualizar e reconciliar o roundSync barrier'
  )

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    matchSrc.includes("action: 'player_round_ready'") &&
      matchSrc.includes('onRoundSync:') &&
      matchSrc.includes('isWaitingForRoundSync') &&
      matchSrc.includes('syncBarrier={') &&
      matchSrc.includes('syncReleaseAnchorRef') &&
      matchSrc.includes('recordRoundSyncRelease') &&
      !matchSrc.includes('syncReceivedAtRef'),
    'Arena deve reportar player_round_ready, ouvir onRoundSync, ancorar release por rodada e passar syncBarrier ao GeoTakeoffCinematic'
  )
})

test('Impacto GeoGuess: sincronização monotônica (syncState), ServerClockEstimator, CAS globalThis e otimizações de espera', async () => {
  const {
    mergeGeoRoundSync,
    mergeGeoNextRoundReady,
    mergeGeoRoomSnapshot,
    ServerClockEstimator,
  } = await import('../lib/impacto-play/geoguess/syncState.ts')

  // 1. mergeGeoRoundSync: poll antigo 0/2 nunca reverte estado 1/2 já recebido via Realtime
  const prevSync = {
    roundIndex: 0,
    released: false,
    readyPlayerIds: ['p1'],
    readyCount: 1,
    totalExpected: 2,
    myReady: true,
    players: [
      { playerId: 'p1', playerName: 'Cecília', ready: true },
      { playerId: 'p2', playerName: 'José', ready: false },
    ],
  }
  const stalePollSync = {
    roundIndex: 0,
    released: false,
    readyPlayerIds: [],
    readyCount: 0,
    totalExpected: 2,
    myReady: false,
    players: [
      { playerId: 'p1', playerName: 'Cecília', ready: false },
      { playerId: 'p2', playerName: 'José', ready: false },
    ],
  }
  const mergedNoRegress = mergeGeoRoundSync(prevSync, stalePollSync, {
    myPlayerId: 'p1',
    roomId: 'room-1',
    localReadyRoundKey: 'room-1:0',
  })
  assert.equal(mergedNoRegress?.readyCount, 1)
  assert.equal(mergedNoRegress?.myReady, true)
  assert.deepEqual(mergedNoRegress?.readyPlayerIds, ['p1'])
  assert.equal(mergedNoRegress?.players?.filter(p => p.ready).length, 1)

  // 2. released é irreversível e união com presenceReadyIds funciona
  const releasedMerged = mergeGeoRoundSync(
    {
      ...prevSync,
      released: true,
      countdownStartAt: '2026-12-31T19:00:00.000Z',
      goAt: '2026-12-31T19:00:02.200Z',
    },
    stalePollSync,
    {
      myPlayerId: 'p1',
      roomId: 'room-1',
      presenceReadyIds: ['p2'],
    }
  )
  assert.equal(releasedMerged?.released, true)
  assert.equal(releasedMerged?.readyCount, 2)
  assert.equal(releasedMerged?.goAt, '2026-12-31T19:00:02.200Z')
  assert.equal(releasedMerged?.players?.filter(p => p.ready).length, 2)

  // 3. Remove quem saiu da sala (não está mais em expectedPlayers)
  const afterLeave = mergeGeoRoundSync(
    {
      roundIndex: 0,
      released: false,
      readyPlayerIds: ['p1', 'p3'],
      readyCount: 2,
      totalExpected: 3,
      players: [
        { playerId: 'p1', playerName: 'Cecília', ready: true },
        { playerId: 'p2', playerName: 'José', ready: false },
        { playerId: 'p3', playerName: 'Ana', ready: true },
      ],
    },
    {
      roundIndex: 0,
      released: false,
      readyPlayerIds: ['p1'],
      readyCount: 1,
      totalExpected: 2,
      players: [
        { playerId: 'p1', playerName: 'Cecília', ready: true },
        { playerId: 'p2', playerName: 'José', ready: false },
      ],
    },
    { myPlayerId: 'p1', roomId: 'room-1' }
  )
  assert.equal(afterLeave?.totalExpected, 2)
  assert.equal(afterLeave?.readyCount, 1)
  assert.deepEqual(afterLeave?.readyPlayerIds, ['p1'])

  // 4. mergeGeoNextRoundReady: união monotônica na tela de revelação
  const nextReadyMerged = mergeGeoNextRoundReady(
    {
      roundIndex: 1,
      readyCount: 1,
      totalExpected: 2,
      myReady: true,
      players: [
        { playerId: 'p1', playerName: 'Cecília', ready: true },
        { playerId: 'p2', playerName: 'José', ready: false },
      ],
    },
    {
      roundIndex: 1,
      readyCount: 0,
      totalExpected: 2,
      myReady: false,
      players: [
        { playerId: 'p1', playerName: 'Cecília', ready: false },
        { playerId: 'p2', playerName: 'José', ready: false },
      ],
    },
    { myPlayerId: 'p1' }
  )
  assert.equal(nextReadyMerged?.readyCount, 1)
  assert.equal(nextReadyMerged?.myReady, true)

  // 5. mergeGeoRoomSnapshot: rejeita regressão de status, rodada e stateRev antigo
  const prevRoom = {
    id: 'room-1',
    mode: 'duelo_geografico',
    status: 'playing',
    currentRound: 0,
    stateRev: 5,
    roundSync: prevSync,
    title: 'Novo',
  }
  const staleRevRoom = {
    id: 'room-1',
    mode: 'duelo_geografico',
    status: 'playing',
    currentRound: 0,
    stateRev: 3,
    roundSync: stalePollSync,
    title: 'Antigo',
  }
  const keptRoom = mergeGeoRoomSnapshot(prevRoom, staleRevRoom, { myPlayerId: 'p1', roomId: 'room-1' })
  assert.equal(keptRoom.title, 'Novo')
  assert.equal(keptRoom.stateRev, 5)
  assert.equal(keptRoom.roundSync?.readyCount, 1)

  const regressedStatus = mergeGeoRoomSnapshot(
    { ...prevRoom, status: 'revealing', currentRound: 1 },
    { ...prevRoom, status: 'playing', currentRound: 1 },
    { myPlayerId: 'p1' }
  )
  assert.equal(regressedStatus.status, 'revealing')

  // Transição legítima para próxima rodada limpa roundSync antigo
  const nextRoundRoom = mergeGeoRoomSnapshot(
    { ...prevRoom, status: 'revealing', currentRound: 0 },
    {
      ...prevRoom,
      status: 'playing',
      currentRound: 1,
      stateRev: 6,
      roundSync: {
        roundIndex: 1,
        released: false,
        readyPlayerIds: [],
        readyCount: 0,
        totalExpected: 2,
        players: [
          { playerId: 'p1', playerName: 'Cecília', ready: false },
          { playerId: 'p2', playerName: 'José', ready: false },
        ],
      },
    },
    { myPlayerId: 'p1', roomId: 'room-1', localReadyRoundKey: 'room-1:0' }
  )
  assert.equal(nextRoundRoom.currentRound, 1)
  assert.equal(nextRoundRoom.roundSync?.readyCount, 0)

  // 6. ServerClockEstimator: calibração com skew +5min e -5min e preferência por menor RTT
  const clockAhead = new ServerClockEstimator()
  const localT0 = 1_700_000_000_000
  clockAhead.recordSample(localT0 + 300_000 + 20, localT0, localT0 + 40) // RTT 40ms, skew +300s
  clockAhead.recordSample(localT0 + 305_000 + 400, localT0, localT0 + 800) // RTT 800ms (ruído)
  const offAhead = clockAhead.getOffsetMs(localT0 + 800)
  assert.ok(Math.abs(offAhead - 300_000) < 600, `Offset esperado ~+300000ms, obtido ${offAhead}`)
  const targetAhead = clockAhead.computeLocalTargetMs(localT0 + 300_000 + 2200, null, localT0 + 800)
  assert.ok(targetAhead !== null && Math.abs(targetAhead - (localT0 + 2200)) < 600)

  const clockBehind = new ServerClockEstimator()
  clockBehind.recordSample(localT0 - 300_000 + 15, localT0, localT0 + 30) // RTT 30ms, skew -300s
  const offBehind = clockBehind.getOffsetMs(localT0 + 30)
  assert.ok(Math.abs(offBehind - -300_000) < 100, `Offset esperado ~-300000ms, obtido ${offBehind}`)

  // 7. Contratos de wiring (globalThis, CAS, ?syncOnly=1, clientMediaCache, deferHdUpgrade, Presence, deps estáveis)
  const cacheSrc = readRepo('lib/impacto-play/geoguess/mediaProxyCache.ts')
  assert.ok(cacheSrc.includes('__impactoGeoMediaProxyCache'), 'mediaProxyCache deve usar globalThis singleton')

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(storageSrc.includes('__impactoGeoRoomLocks'), 'roomLocks deve usar globalThis singleton')
  assert.ok(storageSrc.includes('mutateGeoRoomAtomic'), 'storageServer deve exportar mutateGeoRoomAtomic com CAS')
  assert.ok(storageSrc.includes('stateRev'), 'storageServer deve manter stateRev')

  const mediaRouteSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  assert.ok(mediaRouteSrc.includes('__impactoGeoResolvedMediaCache'), 'resolvedMediaCache deve usar globalThis singleton')

  const roomRouteSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(roomRouteSrc.includes("get('syncOnly') === '1'"), 'GET /rooms/[roomId] deve suportar fast-path ?syncOnly=1')
  assert.ok(roomRouteSrc.includes('mutateGeoRoomAtomic'), 'PATCH player_round_ready deve usar mutateGeoRoomAtomic')

  const realtimeSrc = readRepo('lib/impacto-play/geoguess/realtime.ts')
  assert.ok(realtimeSrc.includes('readyRoundKey'), 'realtime.ts deve sincronizar readyRoundKey via Presence')
  assert.ok(realtimeSrc.includes('pendingBroadcasts'), 'realtime.ts deve enfileirar broadcasts críticos antes de SUBSCRIBED')

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('deferHdUpgrade'), 'GeoPanorama360Stage deve suportar deferHdUpgrade')
  assert.ok(panoSrc.includes('fetchGeoPanoramaBlob'), 'GeoPanorama360Stage deve reutilizar clientMediaCache')

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(matchSrc.includes('?syncOnly=1'), 'Arena deve usar poll leve ?syncOnly=1 na barreira')
  assert.ok(matchSrc.includes('mergeGeoRoomSnapshot'), 'Arena deve mesclar snapshots monotonicamente')
  assert.ok(matchSrc.includes('deferHdUpgrade={showTakeoff}'), 'Arena deve adiar upgrade HD durante o takeoff')
  assert.ok(
    matchSrc.includes('[room?.id, isRoomOpenForRealtime, effectiveMyPlayerId]'),
    'GeoGuessRealtimeBridge não deve depender de callbacks/estados voláteis'
  )
})

test('Impacto GeoGuess: regressão de movimentação 360° (street-graph lifecycle, API sem veneno de 1 nó, fallback 3m/100m e transições)', () => {
  // 1. Arena declara isStageReadyEffective antes do useEffect do street-graph e o inclui nas dependências
  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  const stageReadyDeclIdx = matchSrc.indexOf('const isStageReadyEffective = Boolean(')
  const streetGraphEffectIdx = matchSrc.indexOf('/api/impacto-play/geoguess/street-graph?roomId=')
  assert.ok(stageReadyDeclIdx > 0, 'Arena deve declarar isStageReadyEffective')
  assert.ok(streetGraphEffectIdx > 0, 'Arena deve buscar /api/impacto-play/geoguess/street-graph')
  assert.ok(
    stageReadyDeclIdx < streetGraphEffectIdx,
    'isStageReadyEffective deve ser declarado antes do useEffect do street-graph'
  )
  const effectSlice = matchSrc.slice(Math.max(0, streetGraphEffectIdx - 400), streetGraphEffectIdx + 2400)
  assert.ok(
    effectSlice.includes('isStageReadyEffective,') || effectSlice.includes('isStageReadyEffective\n'),
    'useEffect do street-graph deve listar isStageReadyEffective nas dependências'
  )

  // 2. API /street-graph valida existingNodeCount > 1, não persiste grafo morto de 1 nó e recarrega sala fresca em round divergente
  const routeSrc = readRepo('app/api/impacto-play/geoguess/street-graph/route.ts')
  assert.ok(routeSrc.includes('existingNodeCount > 1'), 'API deve exigir > 1 nó para considerar grafo inicial satisfeito')
  assert.ok(routeSrc.includes('if (builtNodeCount <= 1) return'), 'API não deve salvar grafo vazio de 1 nó')
  assert.ok(routeSrc.includes('allowHotCacheMs: 0'), 'API deve recarregar sala fresca em caso de divergência de rodada')
  assert.ok(routeSrc.includes('staleRound: true'), 'API deve retornar 409 staleRound em rodada divergente')

  // 3. infiniteEngine conecta fallback neighbors a 3m e 100m e faz fallback direto por prevUrl/nextUrl
  const infSrc = readRepo('lib/impacto-play/geoguess/infiniteEngine.ts')
  assert.ok(infSrc.includes('fetchDirectItem'), 'fetchPanoramaxStreetGraph deve buscar links diretos prevUrl/nextUrl')
  assert.ok(infSrc.includes('anchor.prevUrl, anchor.nextUrl'), 'fetchPanoramaxStreetGraph deve verificar prevUrl/nextUrl da âncora')

  const baseLat = -23.5505
  const baseLng = -46.6333
  const metersToLat = m => baseLat + m / 111_320
  const nearFallbackGraph = buildStreetGraphExpansion({
    anchor: {
      nodeId: 'n0',
      stacId: 'a0',
      collectionId: 'col-a',
      lat: baseLat,
      lng: baseLng,
      imageUrl: 'https://example.com/a0.jpg',
      headingDeg: 0,
    },
    candidates: [
      {
        stacId: 'c3m',
        collectionId: 'col-a',
        lat: metersToLat(3),
        lng: baseLng,
        imageUrl: 'https://example.com/c3m.jpg',
        imageHdUrl: null,
        headingDeg: 0,
        rank: 1,
        datetimeMs: 1,
        prevUrl: null,
        nextUrl: null,
      },
    ],
    provider: 'panoramax',
  })
  assert.ok(Object.keys(nearFallbackGraph.nodes).length >= 2, 'Fallback deve conectar vizinho próximo (~3m)')
  assert.ok(nearFallbackGraph.nodes.n0.neighbors.some(e => e.distanceM <= 5), 'Deve conectar vizinho próximo (~3m)')

  const farFallbackGraph = buildStreetGraphExpansion({
    anchor: {
      nodeId: 'n0',
      stacId: 'a0',
      collectionId: 'col-a',
      lat: baseLat,
      lng: baseLng,
      imageUrl: 'https://example.com/a0.jpg',
      headingDeg: 0,
    },
    candidates: [
      {
        stacId: 'c100m',
        collectionId: 'col-far',
        lat: metersToLat(-100),
        lng: baseLng,
        imageUrl: 'https://example.com/c100m.jpg',
        imageHdUrl: null,
        headingDeg: 180,
        rank: 2,
        datetimeMs: 2,
        prevUrl: null,
        nextUrl: null,
      },
    ],
    provider: 'panoramax',
  })
  assert.ok(Object.keys(farFallbackGraph.nodes).length >= 2, 'Fallback deve conectar vizinho distante (~100m)')
  assert.ok(
    farFallbackGraph.nodes.n0.neighbors.some(e => e.distanceM >= 90 && e.distanceM <= 110),
    'Deve conectar vizinho distante (~100m)'
  )

  // 4. GeoPanorama360Stage reseta transitionActiveRef/transitionRafRef em isNewRound e usa useLayoutEffect + arrowBtnMapRef
  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(panoSrc.includes('useLayoutEffect('), 'GeoPanorama360Stage deve usar useLayoutEffect para posicionar setas')
  assert.ok(panoSrc.includes('arrowBtnMapRef'), 'GeoPanorama360Stage deve mapear refs de setas por edge.to')
  assert.ok(panoSrc.includes('arrowBtnMapRef.current.get(edge.to)'), 'syncOverlayDom deve buscar botão por edge.to')
  assert.ok(panoSrc.includes('arrowBtnMapRef.current.set(edge.to, el)'), 'JSX deve registrar botão em arrowBtnMapRef por edge.to')
  const newRoundSlice = panoSrc.slice(panoSrc.indexOf('const isNewRound ='), panoSrc.indexOf('const isNewRound =') + 900)
  assert.ok(newRoundSlice.includes('transitionActiveRef.current = false'), 'isNewRound deve resetar transitionActiveRef')
  assert.ok(newRoundSlice.includes('cancelAnimationFrame(transitionRafRef.current)'), 'isNewRound deve cancelar transitionRafRef')
})

test('Impacto GeoGuess: fast-path de saída com after(), prefetch, keepalive e cache SWR do lobby', () => {
  const routeSrc = readRepo('app/api/impacto-play/geoguess/rooms/[roomId]/route.ts')
  assert.ok(
    routeSrc.includes("import { after, NextResponse } from 'next/server'"),
    'route.ts deve importar after de next/server'
  )
  const leaveStart = routeSrc.indexOf("} else if (action === 'leave_room') {")
  const leaveEnd = routeSrc.indexOf("if (action === 'start_match') {")
  assert.ok(leaveStart > 0 && leaveEnd > leaveStart, 'deve localizar branch leave_room')
  const leaveSlice = routeSrc.slice(leaveStart, leaveEnd)
  assert.ok(
    leaveSlice.includes('after(async () =>'),
    'leave_room deve agendar finalizePendingGeoParticipants com after()'
  )
  assert.ok(
    !leaveSlice.includes('sanitizeRoomForClient('),
    'leave_room não deve executar sanitizeRoomForClient pesado'
  )
  assert.ok(
    leaveSlice.includes('advancePayload'),
    'leave_room deve retornar advancePayload leve quando avançar rodada'
  )
  assert.ok(
    leaveSlice.includes("'Server-Timing': `leave_room;dur="),
    'leave_room deve emitir header Server-Timing'
  )

  const closeStart = routeSrc.indexOf("} else if (action === 'close_room') {")
  const closeEnd = routeSrc.indexOf('const sanitized = await sanitizeRoomForClient(', closeStart)
  assert.ok(closeStart > 0 && closeEnd > closeStart, 'deve localizar branch close_room')
  const closeSlice = routeSrc.slice(closeStart, closeEnd)
  assert.ok(
    closeSlice.includes('after(async () =>'),
    'close_room deve agendar finalizePendingGeoParticipants com after()'
  )
  assert.ok(
    closeSlice.includes('return NextResponse.json('),
    'close_room deve retornar diretamente sem sanitizeRoomForClient'
  )

  const storageSrc = readRepo('lib/impacto-play/geoguess/storageServer.ts')
  assert.ok(
    storageSrc.includes('export async function loadActiveGeoRoomsSnapshot('),
    'storageServer deve exportar loadActiveGeoRoomsSnapshot'
  )
  assert.ok(
    storageSrc.includes('withRoomLock(`finalize:${params.playerId}:${params.room.id}`'),
    'finalizeGeoMatchForPlayer deve usar lock por playerId+roomId para idempotência'
  )
  assert.ok(
    storageSrc.includes('Promise.allSettled('),
    'storageServer deve paralelizar liquidações pendentes com Promise.allSettled'
  )

  const meSrc = readRepo('app/api/impacto-play/geoguess/me/route.ts')
  assert.ok(
    meSrc.includes('loadActiveGeoRoomsSnapshot') && meSrc.includes('prefetchedActiveRooms'),
    'geoguess/me deve reutilizar snapshot único de salas ativas'
  )

  const roomsSrc = readRepo('app/api/impacto-play/geoguess/rooms/route.ts')
  assert.ok(
    roomsSrc.includes('loadActiveGeoRoomsSnapshot') && roomsSrc.includes('prefetchedActiveRooms'),
    'geoguess/rooms deve reutilizar snapshot único de salas ativas'
  )

  const matchSrc = readRepo('app/impacto-play/geo/[roomId]/page.tsx')
  assert.ok(
    matchSrc.includes("router.prefetch(withPlayContextRef.current('/impacto-play/geo'))"),
    'página da partida deve fazer prefetch da rota do lobby'
  )
  assert.ok(
    matchSrc.includes('keepalive: true') && matchSrc.includes('skipRetry: true'),
    'handleLeaveRoom deve enviar PATCH com keepalive e skipRetry'
  )
  assert.ok(
    matchSrc.includes('applyOptimisticGeoRoomExit') && matchSrc.includes('registerPendingGeoExit'),
    'handleLeaveRoom deve coordenar saída otimista com o lobbyCache'
  )
  assert.ok(
    matchSrc.includes('if (leavingRoom) {\n            e.preventDefault()'),
    'modal de confirmação deve impedir fechamento prematuro enquanto leavingRoom'
  )

  const lobbySrc = readRepo('app/impacto-play/geo/page.tsx')
  assert.ok(
    lobbySrc.includes('getCachedGeoLobbyData') &&
      lobbySrc.includes('setCachedGeoLobbyData') &&
      lobbySrc.includes('waitForPendingGeoExit'),
    'lobby deve usar cache SWR e aguardar saída pendente antes de revalidar'
  )
  assert.ok(
    lobbySrc.includes('Date.now() - lastRoomsFreshAtRef.current >= 4000'),
    'lobby não deve duplicar refreshOpenRooms imediatamente após loadData'
  )

  const cacheSrc = readRepo('lib/impacto-play/geoguess/lobbyCache.ts')
  assert.ok(
    cacheSrc.includes('edu:logout-start') &&
      cacheSrc.includes('edu:login-success') &&
      cacheSrc.includes('GUARDIAN_MODE_CHANGE_EVENT'),
    'lobbyCache deve limpar cache em logout, login e troca de modo responsável'
  )
})

test('Impacto GeoGuess: resiliência de hosts Panoramax mortos (probeGeoMediaImageUrl, cache globalThis e fallback 2D sem desmontar WebGL)', async () => {
  clearGeoMediaHealthCachesForTests()

  const imageMimeSrc = readRepo('lib/impacto-play/geoguess/imageMime.ts')
  assert.ok(
    imageMimeSrc.includes('__impactoGeoUnhealthyMediaHosts'),
    'imageMime.ts deve compartilhar unhealthyMediaHosts via globalThis'
  )
  assert.ok(
    imageMimeSrc.includes('__impactoGeoVerifiedMediaUrls'),
    'imageMime.ts deve manter cache LRU de URLs verificadas via globalThis'
  )

  const jpegHeader = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01])

  // 1) HEAD 200 image/jpeg -> true & cached
  let calls = 0
  const okUrl = 'https://probe-ok.example.org/pano/1/sd.jpg'
  const okFetcher = async (_u, init) => {
    calls += 1
    assert.equal(init?.method, 'HEAD')
    return new Response(null, { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': '2048' } })
  }
  assert.equal(await probeGeoMediaImageUrl(okUrl, { fetcher: okFetcher }), true)
  assert.equal(await probeGeoMediaImageUrl(okUrl, { fetcher: okFetcher }), true)
  assert.equal(calls, 1)

  // 2) HEAD 405 -> GET Range JPEG sniff -> true
  const method405Methods = []
  const m405Url = 'https://probe-405.example.org/pano/sd.jpg'
  const m405Res = await probeGeoMediaImageUrl(m405Url, {
    fetcher: async (_u, init) => {
      method405Methods.push(init?.method)
      if (init?.method === 'HEAD') return new Response(null, { status: 405 })
      return new Response(jpegHeader, { status: 206, headers: { 'content-type': 'application/octet-stream' } })
    },
  })
  assert.equal(m405Res, true)
  assert.deepEqual(method405Methods, ['HEAD', 'GET'])

  // 3) HEAD 200 application/octet-stream -> GET Range JPEG sniff -> true
  const binMethods = []
  const binUrl = 'https://probe-bin.example.org/pano/sd.jpg'
  const binRes = await probeGeoMediaImageUrl(binUrl, {
    fetcher: async (_u, init) => {
      binMethods.push(init?.method)
      if (init?.method === 'HEAD') return new Response(null, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
      return new Response(jpegHeader, { status: 206, headers: { 'content-type': 'application/octet-stream' } })
    },
  })
  assert.equal(binRes, true)
  assert.deepEqual(binMethods, ['HEAD', 'GET'])

  // 4) HEAD network/DNS error -> marks host unhealthy & short-circuits subsequent probes
  let deadCalls = 0
  const deadUrl1 = 'https://probe-dead.example.org/a/sd.jpg'
  const deadUrl2 = 'https://probe-dead.example.org/b/sd.jpg'
  const deadFetcher = async () => {
    deadCalls += 1
    throw new TypeError('fetch failed: ENOTFOUND')
  }
  assert.equal(await probeGeoMediaImageUrl(deadUrl1, { fetcher: deadFetcher }), false)
  assert.equal(isUnhealthyGeoMediaHost(deadUrl1), true)
  assert.equal(await probeGeoMediaImageUrl(deadUrl2, { fetcher: deadFetcher }), false)
  assert.equal(deadCalls, 1)

  // 5) HEAD 404 -> false WITHOUT blacklisting host
  const missingUrl = 'https://probe-404.example.org/missing/sd.jpg'
  assert.equal(
    await probeGeoMediaImageUrl(missingUrl, {
      fetcher: async () => new Response(null, { status: 404 }),
    }),
    false
  )
  assert.equal(isUnhealthyGeoMediaHost(missingUrl), false)

  // 6) HEAD 200 text/html -> false
  const htmlUrl = 'https://probe-html.example.org/index.html'
  assert.equal(
    await probeGeoMediaImageUrl(htmlUrl, {
      fetcher: async () => new Response(null, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }),
    }),
    false
  )

  // 7) fetchPanoramaxSpot skips dead host candidates & cached pool dead entries, picks healthy host
  clearGeoMediaHealthCachesForTests()
  const makeFeature = (id, host, lng, lat, colId, sensorW = 5760, withPrev = false) => ({
    id,
    collection: colId,
    geometry: { coordinates: [lng, lat] },
    properties: {
      'pers:interior_orientation': { field_of_view: 360, sensor_array_dimensions: [sensorW, Math.round(sensorW / 2)] },
      datetime: '2025-05-01T12:00:00Z',
      'view:azimuth': 0,
    },
    assets: {
      sd: { href: `https://${host}/derivates/${id}/sd.jpg` },
      hd: { href: `https://${host}/permanent/${id}.jpg` },
    },
    links: [
      { rel: 'self', href: `https://api.panoramax.xyz/api/collections/${colId}/items/${id}` },
      ...(withPrev
        ? [{ rel: 'prev', href: `https://api.panoramax.xyz/api/collections/${colId}/items/${id}-prev` }]
        : []),
      { rel: 'next', href: `https://api.panoramax.xyz/api/collections/${colId}/items/${id}-next` },
      { rel: 'license', title: 'CC-BY-SA-4.0' },
    ],
  })

  const mockSearchFetcher = async (url, init) => {
    const s = String(url)
    if (s.startsWith('https://api.panoramax.xyz/api/search')) {
      return new Response(
        JSON.stringify({
          features: [
            // Higher score (prev+next + 8K) forces dead-1 to be probed FIRST before alive-1
            makeFeature('dead-1', 'dead-inst.example.org', 44.78, 41.70, 'col-dead', 7680, true),
            makeFeature('alive-1', 'alive-inst.example.org', 44.82, 41.72, 'col-alive', 3840, false),
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    }
    if (s.includes('dead-inst.example.org')) {
      throw new TypeError('fetch failed: ENOTFOUND')
    }
    if (s.includes('alive-inst.example.org') && init?.method === 'HEAD') {
      return new Response(null, { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': '1024' } })
    }
    return new Response(null, { status: 404 })
  }

  const picked1 = await fetchPanoramaxSpot([44.7, 41.6, 44.9, 41.8], 'probe-test-seed-1', true, 2500, {
    zoneCacheKey: 'test_dead_host_zone_v1',
    fetcher: mockSearchFetcher,
  })
  assert.ok(picked1, 'fetchPanoramaxSpot deveria selecionar um spot saudável quando outro host está morto')
  assert.ok(picked1.imageUrl.includes('alive-inst.example.org'))
  assert.equal(isUnhealthyGeoMediaHost('dead-inst.example.org'), true)

  // Cached pool hit must continue filtering out unhealthy hosts
  const picked2 = await fetchPanoramaxSpot([44.7, 41.6, 44.9, 41.8], 'probe-test-seed-2', true, 2500, {
    zoneCacheKey: 'test_dead_host_zone_v1',
    fetcher: mockSearchFetcher,
  })
  assert.ok(picked2 && picked2.imageUrl.includes('alive-inst.example.org'))

  // 8) Source wiring checks: media/route.ts, GeoPanorama360Stage.tsx, GeoDestinationStage.tsx
  const mediaSrc = readRepo('app/api/impacto-play/geoguess/media/route.ts')
  assert.ok(mediaSrc.includes('skipSameDeadHost'), 'media/route.ts deve pular fallback no mesmo host morto')
  assert.ok(mediaSrc.includes('nearby-360'), 'media/route.ts deve tentar recuperação Panoramax 360° próxima')
  assert.ok(
    mediaSrc.includes("allowFallback = searchParams.get('allowFallback') === '1'") &&
      mediaSrc.includes('X-Geo-Fallback'),
    'media/route.ts deve suportar resgate por satélite via allowFallback=1'
  )

  const panoSrc = readRepo('components/impacto-play/geoguess/GeoPanorama360Stage.tsx')
  assert.ok(
    panoSrc.includes('setLoadFailedToken(null)') && panoSrc.includes("updateQualityState('sd')"),
    'GeoPanorama360Stage deve resetar loadFailedToken e qualidade em nova rodada'
  )
  assert.ok(
    panoSrc.includes('if (webglFailed) {') &&
      !panoSrc.includes('if (webglFailed || loadFailedToken === mediaToken)') &&
      panoSrc.includes('show2dFallback'),
    'GeoPanorama360Stage não deve desmontar o canvas WebGL ao ativar fallback 2D'
  )

  const destStageSrc = readRepo('components/impacto-play/geoguess/GeoDestinationStage.tsx')
  assert.ok(destStageSrc.includes('allowFallback?: boolean'), 'GeoDestinationStage deve aceitar allowFallback')
  assert.ok(destStageSrc.includes('allowFallback=1'), 'GeoDestinationStage deve solicitar allowFallback=1')
  assert.ok(
    destStageSrc.includes('Sinal de imagem indisponível no momento'),
    'GeoDestinationStage deve preservar a tela de erro amigável para falha total/offline'
  )

  clearGeoMediaHealthCachesForTests()
})

test('Impacto GeoGuess: filtro no Mural de Conquistas, classificação correta e tema cinematográfico', () => {
  const geoAchievements = PLAY_ACHIEVEMENTS_CATALOG.filter(
    a => inferPlayCatalogGameId(a) === 'geoguess'
  )
  assert.equal(geoAchievements.length, 32, 'Deve haver exatamente 32 conquistas exclusivas do Impacto Geo')
  assert.ok(
    geoAchievements.every(a => a.category === 'geoguess'),
    'Todas as conquistas classificadas como geoguess devem pertencer à categoria geoguess'
  )

  const geoQuizIds = ['ach-geo-10', 'ach-geo-50']
  for (const id of geoQuizIds) {
    const ach = PLAY_ACHIEVEMENTS_CATALOG.find(a => a.id === id)
    assert.ok(ach, `Conquista ${id} deve existir no catálogo`)
    assert.equal(ach.category, 'materias')
    assert.equal(ach.criteria, 'geography_correct')
    assert.equal(inferPlayCatalogGameId(ach), 'quiz', `${id} deve ser classificada como quiz`)
  }

  const missoesSrc = readRepo('app/impacto-play/missoes/page.tsx')
  const muralIdx = missoesSrc.indexOf('aria-labelledby="tab-conquistas"')
  assert.ok(muralIdx > -1, 'Mural de Conquistas tabpanel deve existir')
  const muralSrc = missoesSrc.slice(muralIdx)
  assert.ok(
    muralSrc.includes("id: 'geoguess' as ScopeGameFilter") &&
      muralSrc.includes('🌍 Impacto Geo'),
    'Mural de Conquistas deve exibir o filtro 🌍 Impacto Geo'
  )
  assert.ok(
    missoesSrc.includes("=== 'geo'") && missoesSrc.includes("setGameFilter('geoguess')"),
    'missoes/page.tsx deve normalizar o parâmetro ?game=geo para geoguess'
  )
  assert.ok(
    missoesSrc.includes('Explorar Mural ({unlockedList.length}/{scopedAchievements.length})'),
    'Botão Explorar Mural deve usar scopedAchievements.length no denominador'
  )

  const cinematicSrc = readRepo('components/impacto-play/RewardAchievementCinematic.tsx')
  assert.ok(
    cinematicSrc.includes("case 'geoguess':"),
    'RewardAchievementCinematic deve definir tema para geoguess'
  )
  assert.ok(
    cinematicSrc.includes("geoguess: 'Impacto Geo'"),
    'RewardAchievementCinematic deve definir label para geoguess'
  )

  const quizPageSrc = readRepo('app/impacto-play/quiz/page.tsx')
  assert.ok(
    quizPageSrc.includes("m.game_id !== 'snake' && m.game_id !== 'geoguess'") &&
      quizPageSrc.includes("a.game_id !== 'snake' && a.game_id !== 'geoguess'"),
    'quiz/page.tsx deve excluir missões e conquistas de geoguess'
  )
})

test('clusterAndRankPanoramaxFeatures requireWalkable rejects isolated 360° captures', () => {
  const makeFeature = ({ id, collection, lng, lat, links }) => ({
    id,
    collection,
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: {
      datetime: '2025-06-21T12:00:00Z',
      'pers:interior_orientation': {
        field_of_view: 360,
        sensor_array_dimensions: [8192, 4096],
      },
      'pers:pitch': 0,
      'pers:roll': 0,
      'view:azimuth': 90,
      exif: { 'Xmp.GPano.ProjectionType': 'equirectangular' },
    },
    assets: {
      sd: { href: `https://panoramax.openstreetmap.fr/api/pictures/${id}/sd.jpg` },
      hd: { href: `https://panoramax.openstreetmap.fr/api/pictures/${id}/hd.jpg` },
    },
    links,
  })

  const isolated = makeFeature({
    id: 'iso-1',
    collection: 'col-iso',
    lat: 48.8584,
    lng: 2.2945,
    links: [],
  })
  assert.equal(
    clusterAndRankPanoramaxFeatures([isolated], { requireWalkable: true }).length,
    0
  )

  const walkable = makeFeature({
    id: 'walk-1',
    collection: 'col-walk',
    lat: 48.8584,
    lng: 2.2945,
    links: [
      { rel: 'prev', href: 'https://api.panoramax.xyz/api/collections/col-walk/items/p0' },
      { rel: 'next', href: 'https://api.panoramax.xyz/api/collections/col-walk/items/p2' },
    ],
  })
  const res = clusterAndRankPanoramaxFeatures([isolated, walkable], { requireWalkable: true })
  assert.equal(res.length, 1)
  assert.ok(res[0].imageUrl.includes('/walk-1/'))
  assert.ok(res[0].prevUrl && res[0].nextUrl)
})

test('buildStreetGraphExpansion uses adaptive 6m stride on short pedestrian sequences', () => {
  const baseLat = 48.8584
  const baseLng = 2.2945
  const candidates = Array.from({ length: 5 }, (_, i) => ({
    stacId: `ped_${i}`,
    collectionId: 'col_ped',
    lat: baseLat + i * 0.000063,
    lng: baseLng,
    imageUrl: `https://panoramax.openstreetmap.fr/api/pictures/ped_${i}/sd.jpg`,
    imageHdUrl: null,
    headingDeg: 0,
    rank: i,
    datetimeMs: 1700000000000 + i * 1000,
    prevUrl: i > 0 ? `https://api.panoramax.xyz/api/collections/col_ped/items/ped_${i - 1}` : null,
    nextUrl: i < 4 ? `https://api.panoramax.xyz/api/collections/col_ped/items/ped_${i + 1}` : null,
  }))
  const graph = buildStreetGraphExpansion({
    anchor: {
      nodeId: 'n0',
      stacId: 'ped_0',
      collectionId: 'col_ped',
      lat: candidates[0].lat,
      lng: candidates[0].lng,
      imageUrl: candidates[0].imageUrl,
      headingDeg: 0,
      nextUrl: candidates[0].nextUrl,
    },
    candidates,
    provider: 'panoramax',
  })
  assert.ok(
    Object.keys(graph.nodes).length >= 4,
    `Esperado >= 4 nós navegáveis em praça pedestre, obteve ${Object.keys(graph.nodes).length}`
  )
})

test('Impacto Geo modos não possuem mais sistema de dificuldade', () => {
  for (const mode of GEOGUESS_MODES) {
    assert.equal('challengeDifficulty' in mode, false, `${mode.id} não deve ter challengeDifficulty`)
    assert.equal('requiredDifficulty' in mode, false, `${mode.id} não deve ter requiredDifficulty`)
  }

  assert.equal(
    fs.existsSync(path.join(process.cwd(), 'components/impacto-play/geoguess/GeoDifficultySelector.tsx')),
    false,
    'GeoDifficultySelector.tsx deve ter sido removido'
  )
  assert.equal(
    fs.existsSync(path.join(process.cwd(), 'lib/impacto-play/geoguess/difficultyEngine.ts')),
    false,
    'difficultyEngine.ts deve ter sido removido'
  )

  for (const rel of [
    'components/impacto-play/geoguess/GeoSoloSetupDialog.tsx',
    'components/impacto-play/geoguess/GeoCreateRoomDialog.tsx',
    'components/impacto-play/geoguess/GeoChallengesDialog.tsx',
    'components/impacto-play/geoguess/GeoWaitingLobby.tsx',
    'app/impacto-play/geo/page.tsx',
  ]) {
    const src = readRepo(rel)
    assert.ok(!src.includes('GeoDifficultySelector'), `${rel} não deve referenciar GeoDifficultySelector`)
    assert.ok(!src.includes('GeoDifficultyBadge'), `${rel} não deve referenciar GeoDifficultyBadge`)
    assert.ok(!src.includes('difficultyEngine'), `${rel} não deve referenciar difficultyEngine`)
    assert.ok(!src.includes('challengeDifficulty'), `${rel} não deve referenciar challengeDifficulty`)
  }
})

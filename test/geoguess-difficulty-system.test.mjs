import assert from 'node:assert/strict'
import test from 'node:test'

import {
  GEO_DIFFICULTY_META,
  adjustHeadingTowardLandmark,
  buildAnchorMicroBbox,
  buildRoundDifficultyCurve,
  getGeoDifficultyRewardMultiplier,
  normalizeGeoDifficulty,
  resolveDefaultGeoDifficultyForSegment,
  scoreDestinationFame,
} from '../lib/impacto-play/geoguess/difficultyEngine.ts'
import { GEOGUESS_DESTINATIONS_SEED } from '../lib/impacto-play/geoguess/destinationsSeed.ts'
import {
  INFINITE_BRAZIL_ZONES,
  INFINITE_WORLD_ZONES,
} from '../lib/impacto-play/geoguess/infiniteZones.ts'
import {
  clusterAndRankPanoramaxFeatures,
  selectBalancedInfiniteZones,
} from '../lib/impacto-play/geoguess/infiniteEngine.ts'
import {
  haversineDistanceKm,
  pickDestinationsForMatch,
} from '../lib/impacto-play/geoguess/scoring.ts'

function makePanoramaxFeature({
  id,
  collection,
  lng,
  lat,
  heading = 90,
  datetime = '2025-06-21T12:00:00Z',
}) {
  return {
    id,
    collection,
    geometry: {
      type: 'Point',
      coordinates: [lng, lat],
    },
    properties: {
      datetime,
      'pers:interior_orientation': {
        field_of_view: 360,
        sensor_array_dimensions: [8192, 4096],
      },
      'pers:pitch': 0,
      'pers:roll': 0,
      'view:azimuth': heading,
      exif: {
        'Xmp.GPano.ProjectionType': 'equirectangular',
      },
    },
    assets: {
      sd: { href: `https://panoramax.openstreetmap.fr/api/pictures/${id}/sd.jpg` },
      hd: { href: `https://panoramax.openstreetmap.fr/api/pictures/${id}/hd.jpg` },
    },
  }
}

test('normalizeGeoDifficulty & reward multipliers', () => {
  assert.equal(normalizeGeoDifficulty('easy'), 'easy')
  assert.equal(normalizeGeoDifficulty('Fácil'), 'easy')
  assert.equal(normalizeGeoDifficulty('facil'), 'easy')
  assert.equal(normalizeGeoDifficulty('medium'), 'medium')
  assert.equal(normalizeGeoDifficulty('Médio'), 'medium')
  assert.equal(normalizeGeoDifficulty('hard'), 'hard')
  assert.equal(normalizeGeoDifficulty('Difícil'), 'hard')
  assert.equal(normalizeGeoDifficulty('unknown_value', 'easy'), 'easy')
  assert.equal(normalizeGeoDifficulty(undefined), 'medium')

  assert.deepEqual(getGeoDifficultyRewardMultiplier('easy'), {
    xpMultiplier: 1.0,
    coinsMultiplier: 1.0,
  })
  assert.deepEqual(getGeoDifficultyRewardMultiplier('medium'), {
    xpMultiplier: 1.15,
    coinsMultiplier: 1.15,
  })
  assert.deepEqual(getGeoDifficultyRewardMultiplier('hard'), {
    xpMultiplier: 1.35,
    coinsMultiplier: 1.35,
  })
  assert.equal(GEO_DIFFICULTY_META.easy.xpMultiplier, 1.0)
  assert.equal(GEO_DIFFICULTY_META.medium.xpMultiplier, 1.15)
  assert.equal(GEO_DIFFICULTY_META.hard.xpMultiplier, 1.35)

  assert.equal(resolveDefaultGeoDifficultyForSegment('ef1'), 'easy')
  assert.equal(resolveDefaultGeoDifficultyForSegment('ef2'), 'medium')
  assert.equal(resolveDefaultGeoDifficultyForSegment('em'), 'medium')
  assert.equal(resolveDefaultGeoDifficultyForSegment('all'), 'medium')
})

test('buildRoundDifficultyCurve — easy, medium monotonic ramp, hard, and unlimited offset', () => {
  const rank = { S: 0, A: 1, B: 2, C: 3, D: 4 }

  // Easy 5r & 10r — only S and A, tourist anchors enabled
  const easy5 = buildRoundDifficultyCurve('easy', 5)
  assert.equal(easy5.length, 5)
  assert.ok(easy5.every(s => s.tier === 'S' || s.tier === 'A'))
  assert.ok(easy5.every(s => s.useTouristAnchors && s.crowdPreference === 'high'))

  const easy10 = buildRoundDifficultyCurve('easy', 10)
  assert.equal(easy10.length, 10)
  assert.ok(easy10.every(s => s.tier === 'S' || s.tier === 'A'))

  // Medium 5r — starts A, ends D, monotonically non-decreasing
  const med5 = buildRoundDifficultyCurve('medium', 5)
  assert.deepEqual(
    med5.map(s => s.tier),
    ['A', 'B', 'B', 'C', 'D']
  )

  // Medium 10r — starts A, ends D, monotonically non-decreasing
  const med10 = buildRoundDifficultyCurve('medium', 10)
  assert.equal(med10.length, 10)
  assert.equal(med10[0].tier, 'A')
  assert.equal(med10[9].tier, 'D')
  for (let i = 1; i < med10.length; i++) {
    assert.ok(rank[med10[i].tier] >= rank[med10[i - 1].tier])
  }

  // Hard 5r & 10r — only C and D, never tourist anchors
  const hard5 = buildRoundDifficultyCurve('hard', 5)
  assert.equal(hard5.length, 5)
  assert.ok(hard5.every(s => s.tier === 'C' || s.tier === 'D'))
  assert.ok(hard5.every(s => !s.useTouristAnchors && s.avoidHotspotRadiusM > 0))

  const hard10 = buildRoundDifficultyCurve('hard', 10)
  assert.equal(hard10.length, 10)
  assert.ok(hard10.every(s => s.tier === 'C' || s.tier === 'D'))

  // Unlimited buffer offset continues progression
  const medLate = buildRoundDifficultyCurve('medium', 4, {
    roundOffset: 10,
    isUnlimitedMode: true,
  })
  assert.equal(medLate.length, 4)
  assert.equal(medLate[0].roundIndex, 10)
  assert.ok(medLate.every(s => s.tier === 'D'))
})

test('scoreDestinationFame favors iconic easy landmarks over remote hard locations', () => {
  const easyIconic = scoreDestinationFame({
    id: 'paris_eiffel',
    difficulty: 'easy',
    categories: ['torres_famosas', 'maravilhas_mundo'],
    countryCode: 'FR',
  })
  const medStandard = scoreDestinationFame({
    id: 'exp_city_1',
    difficulty: 'medium',
    categories: [],
    countryCode: 'FR',
  })
  const hardRemote = scoreDestinationFame({
    id: 'inf_remote_1',
    difficulty: 'hard',
    categories: ['extremo'],
    countryCode: 'NO',
  })

  assert.ok(easyIconic > medStandard)
  assert.ok(medStandard > hardRemote)
  assert.ok(easyIconic >= 90)
  assert.ok(hardRemote <= 20)
})

test('pickDestinationsForMatch respects easy, medium progressive ramp, hard, and graceful widening', () => {
  const easyMatch = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    difficulty: 'easy',
    seed: 'diff-easy-seed-1',
  })
  assert.equal(easyMatch.length, 5)
  assert.equal(new Set(easyMatch.map(x => x.destination.id)).size, 5)
  assert.ok(easyMatch.every(x => x.destination.difficulty === 'easy'))

  const medMatch = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    difficulty: 'medium',
    seed: 'diff-med-seed-1',
  })
  assert.equal(medMatch.length, 5)
  assert.equal(new Set(medMatch.map(x => x.destination.id)).size, 5)
  assert.ok(
    medMatch[0].destination.difficulty === 'easy' ||
      medMatch[0].destination.difficulty === 'medium'
  )
  assert.equal(medMatch[4].destination.difficulty, 'hard')
  assert.ok(
    scoreDestinationFame(medMatch[0].destination) >
      scoreDestinationFame(medMatch[4].destination)
  )

  const hardMatch = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 5,
    difficulty: 'hard',
    seed: 'diff-hard-seed-1',
  })
  assert.equal(hardMatch.length, 5)
  assert.equal(new Set(hardMatch.map(x => x.destination.id)).size, 5)
  assert.ok(hardMatch.every(x => x.destination.difficulty !== 'easy'))
  assert.ok(hardMatch.filter(x => x.destination.difficulty === 'hard').length >= 4)
  assert.equal(hardMatch[4].destination.difficulty, 'hard')

  // Graceful widening on a small country without duplicates
  const countsByCountry = new Map()
  for (const d of GEOGUESS_DESTINATIONS_SEED) {
    countsByCountry.set(d.countryCode, (countsByCountry.get(d.countryCode) || 0) + 1)
  }
  const smallCountry = [...countsByCountry.entries()].find(
    ([, c]) => c >= 3 && c <= 6
  )?.[0]
  assert.ok(smallCountry, 'expected a small country in catalog with 3..6 entries')

  const smallEasy = pickDestinationsForMatch({
    allDestinations: GEOGUESS_DESTINATIONS_SEED,
    mode: 'explorador_mundial',
    roundCount: 3,
    targetCountryCode: smallCountry,
    difficulty: 'easy',
    seed: 'small-country-widen',
  })
  assert.equal(smallEasy.length, 3)
  assert.equal(new Set(smallEasy.map(x => x.destination.id)).size, 3)
  assert.ok(smallEasy.every(x => x.destination.countryCode === smallCountry))
})

test('selectBalancedInfiniteZones applies fame tiers while keeping world diversity', () => {
  const worldEasy = selectBalancedInfiniteZones({
    zones: INFINITE_WORLD_ZONES,
    roundCount: 5,
    isWorldMode: true,
    difficulty: 'easy',
    seed: 'inf-world-easy-1',
  })
  assert.equal(worldEasy.length, 5)
  assert.equal(new Set(worldEasy.map(z => z.countryCode)).size, 5)
  assert.ok(worldEasy.every(z => z.fameTier === 'iconic' || z.fameTier === 'famous'))

  const worldHard = selectBalancedInfiniteZones({
    zones: INFINITE_WORLD_ZONES,
    roundCount: 5,
    isWorldMode: true,
    difficulty: 'hard',
    seed: 'inf-world-hard-1',
  })
  assert.equal(worldHard.length, 5)
  assert.equal(new Set(worldHard.map(z => z.countryCode)).size, 5)
  assert.ok(worldHard.every(z => z.fameTier === 'obscure' || z.fameTier === 'regional'))

  const worldMed = selectBalancedInfiniteZones({
    zones: INFINITE_WORLD_ZONES,
    roundCount: 5,
    isWorldMode: true,
    difficulty: 'medium',
    seed: 'inf-world-med-1',
  })
  assert.equal(worldMed.length, 5)
  assert.equal(new Set(worldMed.map(z => z.countryCode)).size, 5)
  const fameRank = { iconic: 0, famous: 1, regional: 2, obscure: 3 }
  assert.ok(
    fameRank[worldMed[0].fameTier || 'regional'] <=
      fameRank[worldMed[4].fameTier || 'regional']
  )

  // Every zone has a fameTier assigned
  assert.ok(INFINITE_BRAZIL_ZONES.every(z => Boolean(z.fameTier)))
  assert.ok(INFINITE_WORLD_ZONES.every(z => Boolean(z.fameTier)))
})

test('clusterAndRankPanoramaxFeatures uses crowdPreference and avoidAnchors', () => {
  // Cluster A: tourist hub with 4 distinct collections within ~50m around (48.8584, 2.2945)
  const hotspot = { lat: 48.8584, lng: 2.2945 }
  const hubFeatures = [
    makePanoramaxFeature({ id: 'hub-1', collection: 'col-a', lat: 48.8584, lng: 2.2945 }),
    makePanoramaxFeature({ id: 'hub-2', collection: 'col-b', lat: 48.8585, lng: 2.2946 }),
    makePanoramaxFeature({ id: 'hub-3', collection: 'col-c', lat: 48.8583, lng: 2.2944 }),
    makePanoramaxFeature({ id: 'hub-4', collection: 'col-d', lat: 48.8586, lng: 2.2943 }),
  ]
  // Cluster B: quiet residential street ~2.5km away with 1 collection
  const quietFeature = makePanoramaxFeature({
    id: 'quiet-1',
    collection: 'col-quiet',
    lat: 48.8805,
    lng: 2.3105,
  })
  const all = [...hubFeatures, quietFeature]

  const highCrowd = clusterAndRankPanoramaxFeatures(all, {
    crowdPreference: 'high',
    anchorPoint: hotspot,
    minDistanceM: 300,
    maxPerCollection: 1,
  })
  assert.ok(highCrowd.length >= 2)
  assert.ok(highCrowd[0].imageUrl.includes('/hub-'))

  const lowCrowd = clusterAndRankPanoramaxFeatures(all, {
    crowdPreference: 'low',
    avoidAnchors: [{ ...hotspot, radiusM: 1200 }],
    avoidRadiusM: 1200,
    minDistanceM: 300,
    maxPerCollection: 1,
  })
  assert.ok(lowCrowd.length >= 1)
  assert.ok(lowCrowd[0].imageUrl.includes('/quiet-1/'))
})

test('buildAnchorMicroBbox and adjustHeadingTowardLandmark geometry', () => {
  // Eiffel Tower anchor
  const lat = 48.8584
  const lng = 2.2945
  const bbox = buildAnchorMicroBbox(lat, lng, 500)
  assert.equal(bbox.length, 4)
  assert.ok(bbox[0] < lng && bbox[2] > lng)
  assert.ok(bbox[1] < lat && bbox[3] > lat)
  const halfHeightKm = haversineDistanceKm(lat, lng, bbox[3], lng)
  assert.ok(halfHeightKm > 0.45 && halfHeightKm < 0.55)

  // Camera 100m south of landmark should look north (~0 deg)
  const headingNorth = adjustHeadingTowardLandmark(lat - 0.001, lng, lat, lng, 180)
  assert.ok(headingNorth <= 5 || headingNorth >= 355)

  // Camera 100m west of landmark should look east (~90 deg)
  const headingEast = adjustHeadingTowardLandmark(lat, lng - 0.0015, lat, lng, 270)
  assert.ok(Math.abs(headingEast - 90) <= 5)

  // Too far (>600m) keeps fallback heading
  const tooFar = adjustHeadingTowardLandmark(lat - 0.02, lng, lat, lng, 137.5)
  assert.equal(tooFar, 137.5)

  // Too close (<15m) keeps fallback heading
  const tooClose = adjustHeadingTowardLandmark(lat + 0.00002, lng, lat, lng, 211)
  assert.equal(tooClose, 211)
})

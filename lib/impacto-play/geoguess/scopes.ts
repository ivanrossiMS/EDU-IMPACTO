import { CURATED_COUNTRY_INDEX } from './countryIndex'
import { INFINITE_BRAZIL_ZONES, INFINITE_WORLD_ZONES } from './infiniteZones'
import { haversineDistanceKm } from './scoring'
import {
  CONTINENT_BOUNDS,
  countryCodeToFlagEmoji,
  type GeoContinent,
  type GeoDestination,
  type GeoScopeSelection,
  type GeoScopeType,
  type GeoSoloMedalRecord,
  type GeoSoloMedalTier,
} from './types'

export type {
  GeoScopeSelection,
  GeoScopeType,
  GeoSoloMedalRecord,
  GeoSoloMedalTier,
}

export interface GeoMedalTierMeta {
  id: Exclude<GeoSoloMedalTier, 'none'>
  label: string
  emoji: string
  minPct: number
  color: string
  ringClass: string
  badgeClass: string
  gradient: string
  glow: string
}

export const GEO_MEDAL_TIERS: GeoMedalTierMeta[] = [
  {
    id: 'bronze',
    label: 'Bronze',
    emoji: '🥉',
    minPct: 40,
    color: '#fb923c',
    ringClass: 'border-orange-400/65 bg-orange-500/20 text-orange-100',
    badgeClass: 'bg-orange-500/20 border-orange-400/55 text-orange-100',
    gradient: 'from-amber-700 via-orange-400 to-amber-600',
    glow: 'rgba(251,146,60,0.45)',
  },
  {
    id: 'silver',
    label: 'Prata',
    emoji: '🥈',
    minPct: 60,
    color: '#cbd5e1',
    ringClass: 'border-slate-300/70 bg-slate-400/20 text-slate-100',
    badgeClass: 'bg-slate-400/20 border-slate-300/60 text-slate-100',
    gradient: 'from-slate-400 via-white to-slate-300',
    glow: 'rgba(203,213,225,0.5)',
  },
  {
    id: 'gold',
    label: 'Ouro',
    emoji: '🥇',
    minPct: 80,
    color: '#facc15',
    ringClass: 'border-amber-400/75 bg-amber-500/22 text-amber-100',
    badgeClass: 'bg-amber-500/20 border-amber-400/65 text-amber-100',
    gradient: 'from-yellow-300 via-amber-400 to-yellow-500',
    glow: 'rgba(250,204,21,0.58)',
  },
  {
    id: 'platinum',
    label: 'Platina',
    emoji: '💎',
    minPct: 96,
    color: '#67e8f9',
    ringClass: 'border-cyan-300/80 bg-cyan-400/20 text-cyan-50',
    badgeClass: 'bg-cyan-500/20 border-cyan-300/70 text-cyan-50',
    gradient: 'from-cyan-200 via-fuchsia-200 to-emerald-200',
    glow: 'rgba(103,232,249,0.72)',
  },
]

export const GEO_MEDAL_ORDER: Record<GeoSoloMedalTier, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
  platinum: 4,
}

export function getMedalMeta(tier: GeoSoloMedalTier): GeoMedalTierMeta | null {
  if (tier === 'none') return null
  return GEO_MEDAL_TIERS.find(m => m.id === tier) || null
}

export function computeSoloMedalPct(score: number, maxPossibleScore: number): number {
  const safeMax = Math.max(1, Number(maxPossibleScore || 0))
  const safeScore = Math.max(0, Number(score || 0))
  const exactPct = Math.min(100, (safeScore / safeMax) * 100)
  const rounded = Math.min(100, Math.round(exactPct))
  if (safeScore < safeMax && rounded >= 100) return 99
  for (const m of GEO_MEDAL_TIERS) {
    if (exactPct < m.minPct && rounded >= m.minPct) {
      return m.minPct - 1
    }
  }
  return rounded
}

export function evaluateSoloMedal(score: number, maxPossibleScore: number): GeoSoloMedalTier {
  const safeMax = Math.max(1, Number(maxPossibleScore || 0))
  const pct = (Math.max(0, Number(score || 0)) / safeMax) * 100
  if (pct >= 96) return 'platinum'
  if (pct >= 80) return 'gold'
  if (pct >= 60) return 'silver'
  if (pct >= 40) return 'bronze'
  return 'none'
}

export function compareMedalTier(a: GeoSoloMedalTier, b: GeoSoloMedalTier): number {
  return (GEO_MEDAL_ORDER[a] ?? 0) - (GEO_MEDAL_ORDER[b] ?? 0)
}

export function mergeSoloMedalRecord(
  existingMedal: GeoSoloMedalRecord | null | undefined,
  params: {
    scopeKey: string
    scopeType: GeoSoloMedalRecord['scopeType']
    scopeLabel: string
    countryCode?: string
    score: number
    maxPossibleScore: number
    nowIso?: string
  }
): {
  record: GeoSoloMedalRecord
  soloMedal: GeoSoloMedalTier
  previousSoloMedal: GeoSoloMedalTier
  medalUpgraded: boolean
  isNewRecord: boolean
  currentPct: number
} {
  const safeScore = Math.max(0, Math.round(Number(params.score || 0)))
  const safeMax = Math.max(1, Math.round(Number(params.maxPossibleScore || 0)))
  const nowIso = params.nowIso || new Date().toISOString()

  const existingBestScore = Math.max(0, Number(existingMedal?.bestScore || 0))
  const existingMax = Number(existingMedal?.maxPossibleScore || 0)
  const existingStoredPct = Math.min(100, Math.max(0, Number(existingMedal?.bestPct || 0)))
  const existingHasConsistentPair = Boolean(
    existingMedal && existingMax > 0 && existingBestScore >= 0 && existingBestScore <= existingMax
  )
  const existingExactPct = existingHasConsistentPair
    ? Math.min(100, (existingBestScore / existingMax) * 100)
    : existingStoredPct
  const existingNormalizedPct = existingHasConsistentPair
    ? computeSoloMedalPct(existingBestScore, existingMax)
    : Math.min(100, Math.max(0, Math.round(existingStoredPct)))

  let previousSoloMedal: GeoSoloMedalTier = existingMedal?.medal || 'none'
  if (existingMedal && !existingHasConsistentPair) {
    const cappedTier = evaluateSoloMedal(existingStoredPct, 100)
    if (compareMedalTier(previousSoloMedal, cappedTier) > 0) {
      previousSoloMedal = cappedTier
    }
  } else if (existingMedal && existingHasConsistentPair) {
    const evaluatedExisting = evaluateSoloMedal(existingBestScore, existingMax)
    if (compareMedalTier(evaluatedExisting, previousSoloMedal) > 0) {
      previousSoloMedal = evaluatedExisting
    }
  }

  const currentExactPct = Math.min(100, (safeScore / safeMax) * 100)
  const currentPct = computeSoloMedalPct(safeScore, safeMax)
  const soloMedal = evaluateSoloMedal(safeScore, safeMax)
  const medalUpgraded = compareMedalTier(soloMedal, previousSoloMedal) > 0
  const isNewRecord =
    !existingMedal ||
    currentExactPct > existingExactPct + 1e-9 ||
    (Math.abs(currentExactPct - existingExactPct) <= 1e-9 && safeScore > existingBestScore)

  const bestScore = isNewRecord ? safeScore : existingBestScore
  const bestMax = isNewRecord ? safeMax : existingMax
  const bestPct = isNewRecord ? currentPct : existingNormalizedPct
  const bestTier: GeoSoloMedalTier =
    compareMedalTier(soloMedal, previousSoloMedal) >= 0 ? soloMedal : previousSoloMedal

  const record: GeoSoloMedalRecord = {
    scopeKey: params.scopeKey,
    scopeType: params.scopeType,
    scopeLabel: params.scopeLabel,
    countryCode: params.countryCode,
    bestScore,
    maxPossibleScore: bestMax,
    bestPct,
    medal: bestTier,
    attempts: (existingMedal?.attempts || 0) + 1,
    achievedAt:
      isNewRecord || medalUpgraded || !existingMedal?.achievedAt
        ? nowIso
        : existingMedal.achievedAt,
  }

  return {
    record,
    soloMedal,
    previousSoloMedal,
    medalUpgraded,
    isNewRecord,
    currentPct,
  }
}

export function reconcileSoloMedals(
  soloMedals?: Record<string, GeoSoloMedalRecord> | null
): Record<string, GeoSoloMedalRecord> {
  if (!soloMedals || typeof soloMedals !== 'object') return {}
  let changed = false
  const out: Record<string, GeoSoloMedalRecord> = {}
  for (const [key, rec] of Object.entries(soloMedals)) {
    if (!rec || typeof rec !== 'object') continue
    const storedTier: GeoSoloMedalTier = rec.medal || 'none'
    const bestScore = Number(rec.bestScore || 0)
    const maxScore = Number(rec.maxPossibleScore || 0)
    const storedPct = Math.min(100, Math.max(0, Number(rec.bestPct || 0)))
    const hasConsistentPair = maxScore > 0 && bestScore >= 0 && bestScore <= maxScore

    if (hasConsistentPair) {
      const evaluatedTier = evaluateSoloMedal(bestScore, maxScore)
      const effectiveTier =
        compareMedalTier(evaluatedTier, storedTier) >= 0 ? evaluatedTier : storedTier
      const normalizedPct =
        compareMedalTier(storedTier, evaluatedTier) <= 0
          ? computeSoloMedalPct(bestScore, maxScore)
          : storedPct
      if (effectiveTier !== storedTier || normalizedPct !== rec.bestPct) {
        changed = true
        out[key] = { ...rec, medal: effectiveTier, bestPct: normalizedPct }
      } else {
        out[key] = rec
      }
    } else {
      const allowedTier = evaluateSoloMedal(storedPct, 100)
      if (allowedTier !== storedTier) {
        changed = true
        out[key] = { ...rec, medal: allowedTier }
      } else {
        out[key] = rec
      }
    }
  }
  return changed ? out : soloMedals
}

export function getNextMedalInfo(pct: number): {
  nextTier: GeoSoloMedalTier | null
  minPct: number
  pctNeeded: number
  label: string
  emoji: string
  pointsNeeded: (maxScore: number, currentScore: number) => number
} {
  for (const m of GEO_MEDAL_TIERS) {
    if (pct < m.minPct) {
      return {
        nextTier: m.id,
        minPct: m.minPct,
        pctNeeded: Math.max(1, Math.ceil(m.minPct - Math.max(0, pct))),
        label: m.label,
        emoji: m.emoji,
        pointsNeeded: (maxScore, currentScore) =>
          Math.max(0, Math.ceil((maxScore * m.minPct) / 100) - Math.max(0, currentScore)),
      }
    }
  }
  return {
    nextTier: null,
    minPct: 100,
    pctNeeded: 0,
    label: 'Platina Máxima',
    emoji: '💎',
    pointsNeeded: () => 0,
  }
}

export function getContinentMasteryTarget(totalInContinent: number): number {
  const safe = Math.max(0, Math.floor(totalInContinent))
  if (safe === 0) return 1
  return Math.min(safe, Math.max(4, Math.min(15, Math.ceil(safe * 0.25))))
}

export function getScopeKey(scope?: GeoScopeSelection | null, fallbackMode?: string): string {
  if (scope?.type === 'country' && scope.countryCode) {
    return `country:${scope.countryCode.toUpperCase()}`
  }
  if (scope?.type === 'brazil_region' && scope.value) {
    return `brazil_region:${scope.value}`
  }
  if (scope?.type === 'continent' && scope.value) {
    return `continent:${scope.value}`
  }
  if (scope?.type === 'challenge' && scope.value) {
    return `challenge:${scope.value}`
  }
  if (scope?.type === 'famous') {
    return 'famous'
  }
  if (scope?.type === 'world') {
    return 'world'
  }
  if (fallbackMode === 'brasil_explorer') {
    return 'country:BR'
  }
  if (fallbackMode && fallbackMode !== 'explorador_mundial') {
    return `challenge:${fallbackMode}`
  }
  return 'world'
}

export interface BrazilRegionMeta {
  id: string
  name: string
  emoji: string
  color: string
  statesLabel: string
  bounds: [[number, number], [number, number]]
  bbox: [number, number, number, number]
  decayKm: number
  perfectKm: number
  cityThresholdKm: number
  countryThresholdKm: number
}

export const BRAZIL_REGIONS: BrazilRegionMeta[] = [
  {
    id: 'Norte',
    name: 'Região Norte',
    emoji: '🌳',
    color: '#10b981',
    statesLabel: 'AM · PA · RR · TO · RO · AC · AP',
    bounds: [[-74.0, -13.5], [-46.0, 5.4]],
    bbox: [-74.0, -13.5, -46.0, 5.4],
    decayKm: 480,
    perfectKm: 8,
    cityThresholdKm: 55,
    countryThresholdKm: 240,
  },
  {
    id: 'Nordeste',
    name: 'Região Nordeste',
    emoji: '☀️',
    color: '#f59e0b',
    statesLabel: 'BA · PE · CE · RN · MA · AL · PB · SE · PI',
    bounds: [[-48.5, -18.3], [-32.0, -1.0]],
    bbox: [-48.5, -18.3, -32.0, -1.0],
    decayKm: 390,
    perfectKm: 6,
    cityThresholdKm: 40,
    countryThresholdKm: 200,
  },
  {
    id: 'Centro-Oeste',
    name: 'Centro-Oeste',
    emoji: '🦩',
    color: '#06b6d4',
    statesLabel: 'DF · GO · MT · MS',
    bounds: [[-61.5, -24.1], [-45.8, -7.3]],
    bbox: [-61.5, -24.1, -45.8, -7.3],
    decayKm: 360,
    perfectKm: 6,
    cityThresholdKm: 40,
    countryThresholdKm: 190,
  },
  {
    id: 'Sudeste',
    name: 'Região Sudeste',
    emoji: '🏙️',
    color: '#8b5cf6',
    statesLabel: 'SP · RJ · MG · ES',
    bounds: [[-53.2, -25.4], [-39.6, -14.2]],
    bbox: [-53.2, -25.4, -39.6, -14.2],
    decayKm: 260,
    perfectKm: 5,
    cityThresholdKm: 32,
    countryThresholdKm: 150,
  },
  {
    id: 'Sul',
    name: 'Região Sul',
    emoji: '🧉',
    color: '#38bdf8',
    statesLabel: 'PR · SC · RS',
    bounds: [[-57.7, -33.8], [-48.0, -22.4]],
    bbox: [-57.7, -33.8, -48.0, -22.4],
    decayKm: 230,
    perfectKm: 5,
    cityThresholdKm: 30,
    countryThresholdKm: 140,
  },
]

export const COUNTRY_BBOXES: Record<string, [number, number, number, number]> = {
  BR: [-73.98, -33.75, -32.39, 5.27],
  US: [-125.0, 24.4, -66.9, 49.4],
  JP: [129.4, 30.9, 145.8, 45.5],
  CL: [-75.6, -55.9, -66.4, -17.5],
  CA: [-141.0, 41.7, -52.6, 70.0],
  FR: [-5.1, 41.3, 9.6, 51.1],
  IT: [6.6, 36.6, 18.5, 47.1],
  ES: [-9.3, 36.0, 4.3, 43.8],
  AU: [113.3, -43.6, 153.6, -10.7],
  GB: [-8.6, 49.9, 1.8, 60.8],
  PT: [-9.5, 36.9, -6.2, 42.2],
  DE: [5.9, 47.3, 15.0, 55.1],
  MA: [-13.2, 27.6, -1.0, 35.9],
  PE: [-81.3, -18.4, -68.7, -0.04],
  AR: [-73.6, -55.1, -53.6, -21.8],
  CO: [-79.0, -4.2, -66.9, 12.5],
  EC: [-91.7, -5.0, -75.2, 1.5],
  MX: [-118.4, 14.5, -86.7, 32.7],
  GR: [19.4, 34.8, 28.2, 41.7],
  TR: [25.7, 35.8, 44.8, 42.1],
  TZ: [29.3, -11.7, 40.4, -1.0],
  NZ: [166.4, -47.3, 178.6, -34.4],
  UY: [-58.4, -35.0, -53.1, -30.1],
  PA: [-83.0, 7.2, -77.2, 9.6],
  NL: [3.3, 50.8, 7.2, 53.5],
  CZ: [12.1, 48.5, 18.9, 51.1],
  NO: [4.6, 58.0, 31.1, 71.2],
  CH: [5.9, 45.8, 10.5, 47.8],
  AT: [9.5, 46.4, 17.2, 49.0],
  EG: [24.7, 22.0, 36.9, 31.7],
  ZA: [16.5, -34.8, 32.9, -22.1],
  CN: [73.5, 18.2, 134.8, 53.6],
  IN: [68.2, 6.7, 97.4, 35.5],
  SG: [103.6, 1.22, 104.04, 1.47],
  AE: [51.6, 22.6, 56.4, 26.1],
  KR: [125.9, 34.2, 129.6, 38.6],
  TH: [97.3, 5.6, 105.6, 20.5],
  ID: [95.0, -11.0, 141.0, 6.0],
  BO: [-69.6, -22.9, -57.5, -9.7],
  CU: [-85.0, 19.8, -74.1, 23.3],
  IS: [-24.5, 63.4, -13.5, 66.5],
  HR: [13.5, 42.4, 19.4, 46.5],
  HU: [16.1, 45.7, 22.9, 48.6],
  ZM: [21.9, -22.4, 33.7, -8.2],
  MG: [43.2, -25.6, 50.5, -11.9],
  NA: [11.7, -28.9, 25.3, -17.0],
  JO: [34.9, 29.2, 39.3, 33.4],
  KH: [102.3, 10.4, 107.6, 14.7],
  HK: [113.83, 22.15, 114.44, 22.56],
  NP: [80.1, 26.3, 88.2, 30.4],
  PF: [-154.0, -23.9, -138.9, -16.2],
  FJ: [177.0, -19.2, 180.0, -16.0],
  SJ: [10.5, 76.5, 33.6, 80.8],
  AQ: [-70.0, -78.0, -40.0, -61.0],
  CR: [-85.9, 8.0, -82.6, 11.2],
  BE: [2.5, 49.5, 6.4, 51.5],
  PL: [14.1, 49.0, 24.1, 54.8],
  SE: [11.0, 55.3, 24.2, 69.1],
  IE: [-10.5, 51.4, -6.0, 55.4],
  TW: [120.0, 21.9, 122.0, 25.3],
  KE: [33.9, -4.7, 41.9, 5.0],
  SN: [-17.5, 12.3, -11.3, 16.7],
  // Países expandidos (cobertura completa dos 129+ países)
  RU: [19.6, 41.2, 180.0, 81.9],
  VN: [102.1, 8.6, 109.5, 23.4],
  DK: [8.1, 54.6, 15.2, 57.8],
  PH: [116.9, 4.6, 126.6, 21.1],
  FI: [20.5, 59.8, 31.6, 70.1],
  GL: [-73.0, 59.8, -11.3, 83.6],
  GT: [-92.2, 13.7, -88.2, 17.8],
  MY: [99.6, 0.9, 119.3, 7.4],
  PY: [-62.6, -27.6, -54.3, -19.3],
  TN: [7.5, 30.2, 11.6, 37.5],
  AL: [19.3, 39.6, 21.1, 42.7],
  AO: [11.7, -18.0, 24.1, -4.4],
  DZ: [-8.7, 19.0, 12.0, 37.1],
  AM: [43.4, 38.8, 46.6, 41.3],
  BS: [-79.0, 20.9, -72.7, 26.9],
  BZ: [-89.2, 15.9, -87.8, 18.5],
  BA: [15.7, 42.6, 19.6, 45.3],
  BW: [20.0, -26.9, 29.4, -17.8],
  BG: [22.4, 41.2, 28.6, 44.2],
  BT: [88.7, 26.7, 92.1, 28.3],
  CV: [-25.4, 14.8, -22.7, 17.2],
  QA: [50.7, 24.5, 51.6, 26.2],
  KZ: [46.5, 40.6, 87.3, 55.4],
  CY: [32.3, 34.6, 34.6, 35.7],
  CW: [-69.2, 12.0, -68.7, 12.4],
  SV: [-90.1, 13.1, -87.7, 14.4],
  SK: [16.8, 47.7, 22.6, 49.6],
  SI: [13.4, 45.4, 16.6, 46.9],
  EE: [21.8, 57.5, 28.2, 59.7],
  ET: [33.0, 3.4, 48.0, 14.9],
  GH: [-3.3, 4.7, 1.2, 11.2],
  GE: [40.0, 41.0, 46.7, 43.6],
  HN: [-89.4, 13.0, -83.1, 16.5],
  FO: [-7.7, 61.4, -6.3, 62.4],
  IR: [44.0, 25.1, 63.3, 39.8],
  IL: [34.2, 29.5, 35.9, 33.3],
  JM: [-78.4, 17.7, -76.2, 18.5],
  LA: [100.1, 13.9, 107.6, 22.5],
  LV: [20.9, 55.7, 28.2, 58.1],
  LT: [20.9, 53.9, 26.8, 56.4],
  LU: [5.7, 49.4, 6.5, 50.2],
  MO: [113.52, 22.10, 113.60, 22.22],
  ML: [-12.2, 10.1, 4.3, 25.0],
  MT: [14.18, 35.80, 14.58, 36.09],
  MU: [57.3, -20.53, 57.8, -19.98],
  MZ: [30.2, -26.9, 40.8, -10.5],
  MC: [7.40, 43.72, 7.45, 43.76],
  MN: [87.7, 41.6, 119.9, 52.1],
  ME: [18.4, 41.8, 20.4, 43.6],
  MM: [92.2, 9.8, 101.2, 28.5],
  NI: [-87.7, 10.7, -82.7, 15.0],
  NG: [2.7, 4.3, 14.7, 13.9],
  PW: [134.1, 6.9, 134.7, 7.8],
  PK: [60.9, 23.7, 77.8, 37.1],
  PR: [-67.3, 17.9, -65.6, 18.5],
  RO: [20.3, 43.6, 29.7, 48.3],
  RW: [28.9, -2.8, 30.9, -1.0],
  LC: [-61.1, 13.7, -60.87, 14.11],
  RS: [18.8, 42.2, 23.0, 46.2],
  SC: [55.2, -4.8, 56.0, -4.2],
  LK: [79.5, 5.9, 81.9, 9.8],
  SD: [21.8, 8.7, 38.6, 22.2],
  SR: [-58.1, 1.8, -54.0, 6.0],
  UA: [22.1, 44.4, 40.2, 52.4],
  UG: [29.6, -1.5, 35.0, 4.2],
  UZ: [56.0, 37.2, 73.1, 45.6],
  VA: [12.445, 41.898, 12.460, 41.908],
  RE: [55.20, -21.40, 55.85, -20.85],
  IQ: [38.79, 29.06, 48.57, 37.38],
  BH: [50.45, 25.56, 50.82, 26.29],
  SA: [34.57, 16.38, 55.67, 32.15],
  CD: [12.19, -13.46, 31.31, 5.39],
  VE: [-73.35, 0.65, -59.80, 12.20],
  GY: [-61.38, 1.18, -56.48, 8.56],
  YT: [45.00, -13.02, 45.32, -12.62],
  NC: [164.00, -22.70, 167.20, -20.10],
  GP: [-61.85, 15.80, -61.00, 16.55],
  MQ: [-61.25, 14.35, -60.75, 14.90],
  GF: [-54.60, 2.10, -51.60, 5.75],
}

export interface AvailableCountryItem {
  code: string
  name: string
  continent: GeoContinent
  flag: string
  curatedCount: number
  infiniteCount: number
  totalCount: number
  bbox: [number, number, number, number]
}

export function getCountryBbox(
  countryCode: string,
  extraDestinations?: GeoDestination[]
): [number, number, number, number] {
  const cc = countryCode.trim().toUpperCase()
  if (COUNTRY_BBOXES[cc]) return COUNTRY_BBOXES[cc]

  const pts: Array<{ lat: number; lng: number }> = []
  for (const d of extraDestinations || []) {
    if (d.countryCode.toUpperCase() === cc) pts.push({ lat: d.lat, lng: d.lng })
  }
  for (const z of [...INFINITE_BRAZIL_ZONES, ...INFINITE_WORLD_ZONES]) {
    if (z.countryCode.toUpperCase() === cc) {
      pts.push({ lat: (z.bbox[1] + z.bbox[3]) / 2, lng: (z.bbox[0] + z.bbox[2]) / 2 })
    }
  }
  if (pts.length === 0) return [-180, -60, 180, 75]
  const minLng = Math.min(...pts.map(p => p.lng)) - 0.8
  const maxLng = Math.max(...pts.map(p => p.lng)) + 0.8
  const minLat = Math.min(...pts.map(p => p.lat)) - 0.8
  const maxLat = Math.max(...pts.map(p => p.lat)) + 0.8
  return [minLng, minLat, maxLng, maxLat]
}

export function getAvailableCountries(extraDestinations?: GeoDestination[]): AvailableCountryItem[] {
  const map = new Map<
    string,
    {
      code: string
      name: string
      continent: GeoContinent
      curatedCount: number
      infiniteZoneIds: Set<string>
    }
  >()

  if (extraDestinations && extraDestinations.length > 0) {
    for (const d of extraDestinations) {
      if (d.isActive === false) continue
      const code = d.countryCode.toUpperCase()
      const existing = map.get(code)
      if (existing) {
        existing.curatedCount += 1
      } else {
        map.set(code, {
          code,
          name: d.country,
          continent: d.continent,
          curatedCount: 1,
          infiniteZoneIds: new Set(),
        })
      }
    }
  } else {
    for (const c of CURATED_COUNTRY_INDEX) {
      const code = c.code.toUpperCase()
      map.set(code, {
        code,
        name: c.name,
        continent: c.continent,
        curatedCount: c.curatedCount,
        infiniteZoneIds: new Set(),
      })
    }
  }

  for (const z of [...INFINITE_BRAZIL_ZONES, ...INFINITE_WORLD_ZONES]) {
    const code = z.countryCode.toUpperCase()
    const existing = map.get(code)
    if (existing) {
      existing.infiniteZoneIds.add(z.id)
    } else {
      map.set(code, {
        code,
        name: z.country,
        continent: z.continent,
        curatedCount: 0,
        infiniteZoneIds: new Set([z.id]),
      })
    }
  }

  return Array.from(map.values())
    .map(item => ({
      code: item.code,
      name: item.name,
      continent: item.continent,
      flag: countryCodeToFlagEmoji(item.code),
      curatedCount: item.curatedCount,
      infiniteCount: item.infiniteZoneIds.size,
      totalCount: item.curatedCount + item.infiniteZoneIds.size,
      bbox: getCountryBbox(item.code, extraDestinations),
    }))
    .sort((a, b) => {
      if (a.code === 'BR') return -1
      if (b.code === 'BR') return 1
      if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount
      return a.name.localeCompare(b.name, 'pt-BR')
    })
}

export interface ResolvedGeoScopeConfig {
  scopeKey: string
  scopeLabel: string
  mapScope: 'world' | 'brazil'
  bounds: [[number, number], [number, number]] | null
  bbox: [number, number, number, number] | null
  decayKm: number
  perfectKm: number
  cityThresholdKm: number
  countryThresholdKm: number
  botMaxKmByDifficulty: { easy: number; medium: number; hard: number }
}

export function resolveGeoScopeConfig(
  scope?: GeoScopeSelection | null,
  fallbackMapScope: 'world' | 'brazil' = 'world'
): ResolvedGeoScopeConfig {
  if (scope?.type === 'famous') {
    return {
      scopeKey: 'famous',
      scopeLabel: scope.label || 'Lugares Famosos',
      mapScope: 'world',
      bounds: null,
      bbox: null,
      decayKm: 1950,
      perfectKm: 25,
      cityThresholdKm: 120,
      countryThresholdKm: 520,
      botMaxKmByDifficulty: { easy: 3600, medium: 1650, hard: 550 },
    }
  }

  if (scope?.type === 'brazil_region' && scope.value) {
    const reg = BRAZIL_REGIONS.find(r => r.id.toLowerCase() === scope.value.toLowerCase())
    if (reg) {
      return {
        scopeKey: `brazil_region:${reg.id}`,
        scopeLabel: reg.name,
        mapScope: 'brazil',
        bounds: reg.bounds,
        bbox: reg.bbox,
        decayKm: reg.decayKm,
        perfectKm: reg.perfectKm,
        cityThresholdKm: reg.cityThresholdKm,
        countryThresholdKm: reg.countryThresholdKm,
        botMaxKmByDifficulty: {
          easy: Math.round(reg.decayKm * 2.2),
          medium: Math.round(reg.decayKm * 1.15),
          hard: Math.round(reg.decayKm * 0.45),
        },
      }
    }
  }

  if (scope?.type === 'country' && scope.countryCode) {
    const cc = scope.countryCode.toUpperCase()
    const bbox = getCountryBbox(cc)
    const [minLng, minLat, maxLng, maxLat] = bbox
    const midLat = (minLat + maxLat) / 2
    const midLng = (minLng + maxLng) / 2
    const spanLng = Math.abs(maxLng - minLng)
    const diagKm =
      spanLng > 150
        ? Math.max(
            20,
            Math.hypot(
              haversineDistanceKm(midLat, minLng, midLat, midLng) +
                haversineDistanceKm(midLat, midLng, midLat, maxLng),
              haversineDistanceKm(minLat, midLng, maxLat, midLng)
            )
          )
        : Math.max(20, haversineDistanceKm(minLat, minLng, maxLat, maxLng))
    const isLarge = diagKm > 2500
    const isMedium = diagKm >= 700

    let decayKm: number
    let perfectKm: number
    let cityThresholdKm: number
    let countryThresholdKm: number

    if (isLarge) {
      decayKm = 420
      perfectKm = 6
      cityThresholdKm = 40
      countryThresholdKm = 220
    } else if (isMedium) {
      decayKm = 170
      perfectKm = 4
      cityThresholdKm = 25
      countryThresholdKm = 120
    } else {
      decayKm = Math.max(15, Math.round(diagKm * 0.18))
      perfectKm = Math.max(0.5, Number((diagKm * 0.008).toFixed(1)))
      cityThresholdKm = Math.max(5, Math.round(diagKm * 0.06))
      countryThresholdKm = Math.max(20, Math.round(diagKm * 0.25))
    }

    return {
      scopeKey: `country:${cc}`,
      scopeLabel: scope.label || cc,
      mapScope: cc === 'BR' ? 'brazil' : 'world',
      bounds: [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      bbox,
      decayKm,
      perfectKm,
      cityThresholdKm,
      countryThresholdKm,
      botMaxKmByDifficulty: {
        easy: Math.round(decayKm * 2.4),
        medium: Math.round(decayKm * 1.15),
        hard: Math.round(decayKm * 0.45),
      },
    }
  }

  if (scope?.type === 'continent' && scope.value) {
    const cont = scope.value as GeoContinent
    const bounds = CONTINENT_BOUNDS[cont] || null
    return {
      scopeKey: `continent:${cont}`,
      scopeLabel: cont,
      mapScope: 'world',
      bounds,
      bbox: bounds ? [bounds[0][0], bounds[0][1], bounds[1][0], bounds[1][1]] : null,
      decayKm: 850,
      perfectKm: 14,
      cityThresholdKm: 80,
      countryThresholdKm: 350,
      botMaxKmByDifficulty: {
        easy: 2100,
        medium: 950,
        hard: 360,
      },
    }
  }

  if (fallbackMapScope === 'brazil') {
    const br = COUNTRY_BBOXES.BR
    return {
      scopeKey: 'country:BR',
      scopeLabel: 'Brasil',
      mapScope: 'brazil',
      bounds: [
        [br[0], br[1]],
        [br[2], br[3]],
      ],
      bbox: br,
      decayKm: 420,
      perfectKm: 5,
      cityThresholdKm: 40,
      countryThresholdKm: 220,
      botMaxKmByDifficulty: { easy: 1100, medium: 520, hard: 210 },
    }
  }

  return {
    scopeKey: 'world',
    scopeLabel: 'Todo o Mundo',
    mapScope: 'world',
    bounds: null,
    bbox: null,
    decayKm: 1950,
    perfectKm: 25,
    cityThresholdKm: 120,
    countryThresholdKm: 520,
    botMaxKmByDifficulty: { easy: 3600, medium: 1650, hard: 550 },
  }
}

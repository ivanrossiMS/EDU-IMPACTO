import type {
  GeoCategoryTag,
  GeoDestination,
  GeoDifficulty,
  GeoSegment,
} from './types'
import { computeBearingDegrees, haversineDistanceKm } from './scoring'

export type GeoFameTier = 'iconic' | 'famous' | 'regional' | 'obscure'
export type GeoRoundDifficultyTier = 'S' | 'A' | 'B' | 'C' | 'D'

export interface GeoTouristAnchor {
  name: string
  lat: number
  lng: number
  radiusM?: number
}

export interface GeoDifficultyMeta {
  id: GeoDifficulty
  label: string
  shortLabel: string
  subtitle: string
  description: string
  emoji: string
  xpMultiplier: number
  coinsMultiplier: number
  rampBars: [number, number, number, number, number]
  badgeClass: string
  cardActiveClass: string
  barColorClass: string
}

export interface RoundDifficultySlot {
  roundIndex: number
  tier: GeoRoundDifficultyTier
  preferredCurated: GeoDifficulty[]
  preferredZoneFame: GeoFameTier[]
  useTouristAnchors: boolean
  anchorRadiusM: number
  avoidHotspotRadiusM: number
  crowdPreference: 'high' | 'balanced' | 'low'
}

export const GEO_DIFFICULTY_ORDER: GeoDifficulty[] = ['easy', 'medium', 'hard']

export const GEO_DIFFICULTY_META: Record<GeoDifficulty, GeoDifficultyMeta> = {
  easy: {
    id: 'easy',
    label: 'Fácil',
    shortLabel: 'Fácil',
    subtitle: 'Monumentos e turismo',
    description: 'Locais muito famosos, cartões-postais e áreas turísticas movimentadas.',
    emoji: '🟢',
    xpMultiplier: 1.0,
    coinsMultiplier: 1.0,
    rampBars: [1, 1, 1, 2, 2],
    badgeClass: 'bg-emerald-500/18 border-emerald-400/45 text-emerald-200',
    cardActiveClass:
      'bg-gradient-to-b from-emerald-500/24 to-teal-500/12 border-emerald-400/75 text-emerald-50 shadow-[0_0_22px_rgba(16,185,129,0.22)]',
    barColorClass: 'bg-emerald-400',
  },
  medium: {
    id: 'medium',
    label: 'Médio',
    shortLabel: 'Médio',
    subtitle: 'Progressivo (Fácil → Difícil)',
    description: 'Começa em pontos conhecidos e vai ficando mais desafiador até a rodada final.',
    emoji: '🟡',
    xpMultiplier: 1.15,
    coinsMultiplier: 1.15,
    rampBars: [1, 2, 3, 4, 5],
    badgeClass: 'bg-amber-500/18 border-amber-400/45 text-amber-200',
    cardActiveClass:
      'bg-gradient-to-b from-amber-500/24 to-orange-500/12 border-amber-400/75 text-amber-50 shadow-[0_0_22px_rgba(245,158,11,0.22)]',
    barColorClass: 'bg-amber-400',
  },
  hard: {
    id: 'hard',
    label: 'Difícil',
    shortLabel: 'Difícil',
    subtitle: 'Ruas comuns e remotos',
    description: 'Bairros residenciais, interior, estradas menos óbvias e territórios distantes.',
    emoji: '🔴',
    xpMultiplier: 1.35,
    coinsMultiplier: 1.35,
    rampBars: [4, 4, 5, 5, 5],
    badgeClass: 'bg-rose-500/18 border-rose-400/45 text-rose-200',
    cardActiveClass:
      'bg-gradient-to-b from-rose-500/24 to-red-500/12 border-rose-400/75 text-rose-50 shadow-[0_0_22px_rgba(244,63,94,0.22)]',
    barColorClass: 'bg-rose-400',
  },
}

export function normalizeGeoDifficulty(
  raw: unknown,
  fallback: GeoDifficulty = 'medium'
): GeoDifficulty {
  const clean = String(raw || '').trim().toLowerCase()
  if (clean === 'easy' || clean === 'facil' || clean === 'fácil') return 'easy'
  if (clean === 'medium' || clean === 'medio' || clean === 'médio') return 'medium'
  if (clean === 'hard' || clean === 'dificil' || clean === 'difícil') return 'hard'
  return fallback
}

export function getGeoDifficultyRewardMultiplier(
  difficulty?: GeoDifficulty | null
): { xpMultiplier: number; coinsMultiplier: number } {
  const norm = normalizeGeoDifficulty(difficulty, 'medium')
  const meta = GEO_DIFFICULTY_META[norm]
  return {
    xpMultiplier: meta.xpMultiplier,
    coinsMultiplier: meta.coinsMultiplier,
  }
}

export function resolveDefaultGeoDifficultyForSegment(
  segment?: 'all' | GeoSegment | null
): GeoDifficulty {
  if (segment === 'ef1') return 'easy'
  return 'medium'
}

const TIER_RANK: Record<GeoRoundDifficultyTier, number> = {
  S: 0,
  A: 1,
  B: 2,
  C: 3,
  D: 4,
}

const TIER_SLOT_CONFIG: Record<GeoRoundDifficultyTier, Omit<RoundDifficultySlot, 'roundIndex'>> = {
  S: {
    tier: 'S',
    preferredCurated: ['easy', 'medium', 'hard'],
    preferredZoneFame: ['iconic', 'famous', 'regional', 'obscure'],
    useTouristAnchors: true,
    anchorRadiusM: 450,
    avoidHotspotRadiusM: 0,
    crowdPreference: 'high',
  },
  A: {
    tier: 'A',
    preferredCurated: ['easy', 'medium', 'hard'],
    preferredZoneFame: ['iconic', 'famous', 'regional', 'obscure'],
    useTouristAnchors: true,
    anchorRadiusM: 800,
    avoidHotspotRadiusM: 0,
    crowdPreference: 'high',
  },
  B: {
    tier: 'B',
    preferredCurated: ['medium', 'easy', 'hard'],
    preferredZoneFame: ['famous', 'iconic', 'regional', 'obscure'],
    useTouristAnchors: false,
    anchorRadiusM: 0,
    avoidHotspotRadiusM: 0,
    crowdPreference: 'balanced',
  },
  C: {
    tier: 'C',
    preferredCurated: ['medium', 'hard', 'easy'],
    preferredZoneFame: ['regional', 'famous', 'obscure', 'iconic'],
    useTouristAnchors: false,
    anchorRadiusM: 0,
    avoidHotspotRadiusM: 600,
    crowdPreference: 'balanced',
  },
  D: {
    tier: 'D',
    preferredCurated: ['hard', 'medium', 'easy'],
    preferredZoneFame: ['obscure', 'regional', 'famous', 'iconic'],
    useTouristAnchors: false,
    anchorRadiusM: 0,
    avoidHotspotRadiusM: 1200,
    crowdPreference: 'low',
  },
}

/**
 * Generates the per-round difficulty curve:
 * - easy: iconic/famous tourist spots throughout (S/A)
 * - medium: progressive ramp from accessible to challenging (A -> B -> C -> D)
 * - hard: non-touristy, regional, rural, and obscure locations (C/D)
 */
export function buildRoundDifficultyCurve(
  difficulty: GeoDifficulty,
  roundCount: number,
  opts?: { roundOffset?: number; isUnlimitedMode?: boolean }
): RoundDifficultySlot[] {
  const safeCount = Math.max(0, Math.round(roundCount))
  if (safeCount === 0) return []
  const norm = normalizeGeoDifficulty(difficulty, 'medium')
  const roundOffset = Math.max(0, Math.round(opts?.roundOffset || 0))
  const isUnlimited = Boolean(opts?.isUnlimitedMode || roundOffset > 0)

  const tiers: GeoRoundDifficultyTier[] = []

  if (norm === 'easy') {
    if (isUnlimited) {
      for (let i = 0; i < safeCount; i++) {
        const abs = roundOffset + i
        tiers.push(abs % 3 === 2 ? 'A' : 'S')
      }
    } else {
      const sCount = Math.ceil(safeCount * 0.6)
      for (let i = 0; i < safeCount; i++) {
        tiers.push(i < sCount ? 'S' : 'A')
      }
    }
  } else if (norm === 'hard') {
    if (isUnlimited) {
      for (let i = 0; i < safeCount; i++) {
        const abs = roundOffset + i
        tiers.push(abs < 2 ? 'C' : 'D')
      }
    } else {
      const cCount = safeCount <= 1 ? 0 : Math.min(2, Math.max(1, Math.floor(safeCount * 0.2)))
      for (let i = 0; i < safeCount; i++) {
        tiers.push(i < cCount ? 'C' : 'D')
      }
    }
  } else {
    // 'medium' — progressive ramp from accessible (A) to hard (D)
    if (isUnlimited) {
      for (let i = 0; i < safeCount; i++) {
        const abs = roundOffset + i
        if (abs <= 2) tiers.push('A')
        else if (abs <= 5) tiers.push('B')
        else if (abs <= 8) tiers.push('C')
        else tiers.push('D')
      }
    } else if (safeCount === 1) {
      tiers.push('B')
    } else if (safeCount === 5) {
      tiers.push('A', 'B', 'B', 'C', 'D')
    } else {
      for (let i = 0; i < safeCount; i++) {
        const ratio = i / Math.max(1, safeCount - 1)
        let tier: GeoRoundDifficultyTier
        if (ratio < 0.22) tier = 'A'
        else if (ratio < 0.55) tier = 'B'
        else if (ratio < 0.8) tier = 'C'
        else tier = 'D'
        if (i > 0 && TIER_RANK[tier] < TIER_RANK[tiers[i - 1]]) {
          tier = tiers[i - 1]
        }
        tiers.push(tier)
      }
      tiers[0] = 'A'
      tiers[safeCount - 1] = 'D'
    }
  }

  return tiers.map((tier, idx) => ({
    roundIndex: roundOffset + idx,
    ...TIER_SLOT_CONFIG[tier],
  }))
}

const ICONIC_CATEGORIES = new Set<GeoCategoryTag>([
  'maravilhas_mundo',
  'torres_famosas',
  'pontes_famosas',
  'estadios_futebol',
  'estadios_olimpicos',
  'monumentos_historicos',
  'pracas_famosas',
  'piramides',
  'patrimonios_unesco',
  'monumento',
])

const REMOTE_CATEGORIES = new Set<GeoCategoryTag>([
  'desertos',
  'deserto',
  'polar',
  'extremo',
  'geleiras',
  'cavernas',
])

/**
 * Estimates a destination's recognizability/fame score in [0, 100].
 * Higher score = more iconic and recognizable; lower score = more obscure/challenging.
 */
export function scoreDestinationFame(
  dest: Pick<GeoDestination, 'id' | 'difficulty' | 'categories' | 'countryCode'>
): number {
  let score = dest.difficulty === 'easy' ? 80 : dest.difficulty === 'medium' ? 50 : 20
  const cats = Array.isArray(dest.categories) ? dest.categories : []
  if (cats.some(c => ICONIC_CATEGORIES.has(c))) score += 10
  if (cats.some(c => REMOTE_CATEGORIES.has(c))) score -= 10
  const id = String(dest.id || '')
  if (id && !id.startsWith('exp_') && !id.startsWith('chg_') && !id.startsWith('inf_')) {
    score += 8
  }
  return Math.max(0, Math.min(100, score))
}

/**
 * Builds a tight geographic bounding box [minLng, minLat, maxLng, maxLat]
 * centered around a tourist landmark anchor.
 */
export function buildAnchorMicroBbox(
  lat: number,
  lng: number,
  radiusM: number
): [number, number, number, number] {
  const safeRadiusM = Math.max(120, Math.min(5000, radiusM))
  const dLat = safeRadiusM / 111_320
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180))
  const dLng = safeRadiusM / (111_320 * cosLat)
  return [
    Number(Math.max(-180, lng - dLng).toFixed(5)),
    Number(Math.max(-85, lat - dLat).toFixed(5)),
    Number(Math.min(180, lng + dLng).toFixed(5)),
    Number(Math.min(85, lat + dLat).toFixed(5)),
  ]
}

/**
 * Orients the initial 360° camera directly toward a nearby landmark when the captured
 * street spot lies between 15m and 600m from the anchor.
 */
export function adjustHeadingTowardLandmark(
  spotLat: number,
  spotLng: number,
  landmarkLat: number,
  landmarkLng: number,
  fallbackHeadingDeg: number
): number {
  const distM = haversineDistanceKm(spotLat, spotLng, landmarkLat, landmarkLng) * 1000
  if (!Number.isFinite(distM) || distM < 15 || distM > 600) {
    return fallbackHeadingDeg
  }
  const bearing = computeBearingDegrees(spotLat, spotLng, landmarkLat, landmarkLng)
  if (!Number.isFinite(bearing)) return fallbackHeadingDeg
  return Number((((bearing % 360) + 360) % 360).toFixed(1))
}

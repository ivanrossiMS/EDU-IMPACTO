import {
  ALL_GEOGUESS_EVENT_IDS,
  GEOGUESS_EVENTS,
  GEOGUESS_MODES,
  type GeoDestination,
  type GeoDifficulty,
  type GeoEventId,
  type GeoModeId,
  type GeoMomentId,
  type GeoPassportData,
  type GeoSegment,
} from './types'
import {
  getGeoEventScoreMultiplier,
  normalizeGeoEventEffects,
  normalizeGeoPowerEffects,
  type GeoEventEffectsConfig,
  type GeoPowerEffectsConfig,
} from './geoEffectsConfig'
import {
  buildRoundDifficultyCurve,
  scoreDestinationFame,
  type RoundDifficultySlot,
} from './difficultyEngine'

const EARTH_RADIUS_KM = 6371

function toRad(deg: number): number {
  return (deg * Math.PI) / 180
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI
}

export function normalizeLongitude(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180
}

export type BrazilRegionName = 'Norte' | 'Nordeste' | 'Centro-Oeste' | 'Sudeste' | 'Sul'

const BR_REGION_NAMES: BrazilRegionName[] = ['Norte', 'Nordeste', 'Centro-Oeste', 'Sudeste', 'Sul']

export const BR_STATE_TO_REGION: Record<string, BrazilRegionName> = {
  // Norte
  ac: 'Norte', acre: 'Norte',
  am: 'Norte', amazonas: 'Norte',
  ap: 'Norte', amapa: 'Norte',
  pa: 'Norte', para: 'Norte',
  ro: 'Norte', rondonia: 'Norte',
  rr: 'Norte', roraima: 'Norte',
  to: 'Norte', tocantins: 'Norte',
  // Nordeste
  al: 'Nordeste', alagoas: 'Nordeste',
  ba: 'Nordeste', bahia: 'Nordeste',
  ce: 'Nordeste', ceara: 'Nordeste',
  ma: 'Nordeste', maranhao: 'Nordeste',
  pb: 'Nordeste', paraiba: 'Nordeste',
  pe: 'Nordeste', pernambuco: 'Nordeste',
  pi: 'Nordeste', piaui: 'Nordeste',
  rn: 'Nordeste', 'rio grande do norte': 'Nordeste',
  se: 'Nordeste', sergipe: 'Nordeste',
  // Centro-Oeste
  df: 'Centro-Oeste', 'distrito federal': 'Centro-Oeste', brasilia: 'Centro-Oeste',
  go: 'Centro-Oeste', goias: 'Centro-Oeste',
  ms: 'Centro-Oeste', 'mato grosso do sul': 'Centro-Oeste',
  mt: 'Centro-Oeste', 'mato grosso': 'Centro-Oeste',
  // Sudeste
  es: 'Sudeste', 'espirito santo': 'Sudeste',
  mg: 'Sudeste', 'minas gerais': 'Sudeste',
  rj: 'Sudeste', 'rio de janeiro': 'Sudeste',
  sp: 'Sudeste', 'sao paulo': 'Sudeste',
  // Sul
  pr: 'Sul', parana: 'Sul',
  rs: 'Sul', 'rio grande do sul': 'Sul',
  sc: 'Sul', 'santa catarina': 'Sul',
}

export function normalizeTurmaText(value?: string | null): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[º°]/g, 'o')
    .replace(/ª/g, 'a')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function turmaMatchesAllowed(studentTurma: string, allowedTurmas: string[]): boolean {
  if (!Array.isArray(allowedTurmas) || allowedTurmas.length === 0) return true
  const sNorm = normalizeTurmaText(studentTurma)
  if (!sNorm) return false
  const sTokens = sNorm.split(' ').filter(Boolean)
  return allowedTurmas.some(raw => {
    const aNorm = normalizeTurmaText(raw)
    if (!aNorm) return false
    if (sNorm === aNorm) return true
    // Exact boundary token sequence match so "1o a" does not match "1o am"
    const escaped = aNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`(^|\\s|-)${escaped}($|\\s|-)`).test(sNorm)) return true
    const aTokens = aNorm.split(' ').filter(Boolean)
    return aTokens.length > 0 && aTokens.every(tok => sTokens.includes(tok))
  })
}

export function resolveBrazilRegion(stateRegion?: string | null): BrazilRegionName | null {
  const raw = String(stateRegion || '').trim()
  if (!raw) return null
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()

  const matchExactRegion = (candidate: string): BrazilRegionName | null => {
    const c = norm(candidate)
    for (const r of BR_REGION_NAMES) {
      if (norm(r) === c) return r
    }
    return null
  }

  const parts = raw.split('•').map(p => p.trim()).filter(Boolean)
  // Check region suffix first (e.g. "SP • Sudeste" or "Rio Grande do Norte • Nordeste")
  for (let i = parts.length - 1; i >= 0; i--) {
    const exactRegion = matchExactRegion(parts[i])
    if (exactRegion) return exactRegion
  }
  // Check exact UF or state name
  for (const part of parts) {
    const cleaned = norm(part).replace(/^estado d[eao]\s+/, '')
    if (BR_STATE_TO_REGION[cleaned]) return BR_STATE_TO_REGION[cleaned]
    const subParts = cleaned.split(/\s*[–—\-/,]\s*/).filter(Boolean)
    for (const sp of subParts) {
      const reg = matchExactRegion(sp)
      if (reg) return reg
      if (BR_STATE_TO_REGION[sp]) return BR_STATE_TO_REGION[sp]
    }
  }
  return null
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  return Number((EARTH_RADIUS_KM * c).toFixed(3))
}

export function computeBearingDegrees(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const phi1 = toRad(fromLat)
  const phi2 = toRad(toLat)
  const dLambda = toRad(toLng - fromLng)
  const y = Math.sin(dLambda) * Math.cos(phi2)
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda)
  return (toDeg(Math.atan2(y, x)) + 360) % 360
}

export function bearingToCardinalPt(bearingDeg: number): string {
  const norm = ((bearingDeg % 360) + 360) % 360
  const dirs = [
    'Norte (N)',
    'Nordeste (NE)',
    'Leste (L)',
    'Sudeste (SE)',
    'Sul (S)',
    'Sudoeste (SO)',
    'Oeste (O)',
    'Noroeste (NO)',
  ]
  const idx = Math.round(norm / 45) % 8
  return dirs[idx]
}

export function seededHash(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  // Murmur3 fmix32 finalizer — guarantees full 32-bit avalanche even when only the last character differs
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}

function stripDiacritics(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

function replaceCaseInsensitiveAccentInsensitive(
  source: string,
  term: string,
  replacement: string
): string {
  const cleanTerm = String(term || '').trim()
  if (cleanTerm.length < 3) return source
  const normTerm = stripDiacritics(cleanTerm).toLowerCase()
  const escaped = normTerm
    .split('')
    .map(ch => {
      if (/[a-z]/.test(ch)) {
        const map: Record<string, string> = {
          a: '[aáàâãä]',
          c: '[cç]',
          e: '[eéèêë]',
          i: '[iíìîï]',
          n: '[nñ]',
          o: '[oóòôõö]',
          u: '[uúùûü]',
        }
        return map[ch] || ch
      }
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('')
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu')
  return source.replace(re, replacement)
}

/**
 * Remove menções literais ao nome do destino, cidade ou país das pistas de poderes
 * antes da revelação, preservando o valor educativo sem entregar a resposta.
 */
export function redactGeoPowerSpoilers(
  text: string,
  dest: { name?: string; city?: string; country?: string; stateRegion?: string }
): string {
  let out = String(text || '').trim()
  if (!out) return ''

  const countryTerm = String(dest.country || '').trim()
  const cityTerm = String(dest.city || '').trim()
  const nameTerm = String(dest.name || '').trim()
  const stateClean = String(dest.stateRegion || '')
    .split('•')[0]
    .trim()

  const pairs: Array<{ term: string; replacement: string }> = []
  if (nameTerm.length >= 3) {
    pairs.push({ term: nameTerm, replacement: 'este local' })
    for (const part of nameTerm.split(/\s*[–—\-,(/]\s*/)) {
      const trimmed = part.trim()
      if (trimmed.length >= 4 && trimmed.toLowerCase() !== countryTerm.toLowerCase()) {
        pairs.push({ term: trimmed, replacement: 'esta localidade' })
      }
    }
  }
  if (cityTerm.length >= 3) {
    pairs.push({ term: cityTerm, replacement: 'esta cidade' })
  }
  if (countryTerm.length >= 3) {
    pairs.push({ term: countryTerm, replacement: 'este país' })
  }
  if (stateClean.length >= 4) {
    pairs.push({ term: stateClean, replacement: 'esta região' })
  }

  // Sort longest-first so compound names are redacted before shorter substrings
  pairs.sort((a, b) => b.term.length - a.term.length)
  for (const p of pairs) {
    out = replaceCaseInsensitiveAccentInsensitive(out, p.term, p.replacement)
  }
  return out
}

/**
 * Desloca o centro do círculo do Raio Geográfico para que o alvo
 * esteja sempre dentro do círculo, mas nunca exatamente no centro.
 */
export function computeOffsetCircleCenter(
  targetLat: number,
  targetLng: number,
  radiusKm: number,
  seed: string
): { centerLat: number; centerLng: number; radiusKm: number } {
  const r1 = seededHash(`${seed}:angle`)
  const r2 = seededHash(`${seed}:dist`)
  const angle = r1 * Math.PI * 2
  const offsetKm = radiusKm * (0.28 + r2 * 0.44) // 28%..72% do raio
  const angularDist = offsetKm / EARTH_RADIUS_KM

  const lat1 = toRad(targetLat)
  const lng1 = toRad(targetLng)

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDist) +
      Math.cos(lat1) * Math.sin(angularDist) * Math.cos(angle)
  )
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(angle) * Math.sin(angularDist) * Math.cos(lat1),
      Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2)
    )

  return {
    centerLat: Number(toDeg(lat2).toFixed(4)),
    centerLng: Number((((toDeg(lng2) + 540) % 360) - 180).toFixed(4)),
    radiusKm,
  }
}

export function computeRoundScore(params: {
  distanceKm: number
  mapScope: 'world' | 'brazil'
  customDecayKm?: number
  customPerfectKm?: number
  eventId?: GeoEventId | null
  eventEffects?: GeoEventEffectsConfig | null
  powerEffects?: GeoPowerEffectsConfig | null
  mode?: GeoModeId
  zoomScaleAtLock?: number
  doubleGuessUsed?: boolean
  timeRemainingSec?: number
  timeLimitSec?: number
}): {
  baseScore: number
  multiplier: number
  zoomBonus: number
  finalScore: number
  shieldSaved: boolean
} {
  const normPow = normalizeGeoPowerEffects(params.powerEffects)
  const dist = Math.max(0, Number(params.distanceKm || 0))
  const baseDecay =
    typeof params.customDecayKm === 'number' && params.customDecayKm > 0
      ? params.customDecayKm
      : params.mapScope === 'brazil'
        ? 420
        : 1950
  // Expedição Continental: continente já revelado a todos, exige maior precisão dentro dele
  const decay =
    params.eventId === 'expedicao_continental'
      ? Math.max(180, Math.round(baseDecay * 0.55))
      : baseDecay
  const perfectKm =
    typeof params.customPerfectKm === 'number' && params.customPerfectKm > 0
      ? params.customPerfectKm
      : params.mapScope === 'brazil'
        ? 5
        : 25
  const raw = dist <= perfectKm ? 5000 : 5000 * Math.exp(-Math.max(0, dist - perfectKm) / decay)
  let baseScore = Math.max(0, Math.min(5000, Math.round(raw)))

  // Balanceamento competitivo: Palpite Duplo usa % configurável da melhor distância (padrão 92%)
  if (params.doubleGuessUsed) {
    baseScore = Math.round(baseScore * (normPow.doubleGuessKeepPct / 100))
  }

  // Bônus sutil para Zoom Misterioso (quanto mais fechado o zoom no momento do palpite)
  let zoomBonus = 0
  const modeDef = params.mode ? GEOGUESS_MODES.find(m => m.id === params.mode) : undefined
  if (modeDef?.isMysteryZoom && typeof params.zoomScaleAtLock === 'number' && params.zoomScaleAtLock > 1.35) {
    const ratio = Math.min(1, (params.zoomScaleAtLock - 1.35) / 3.15)
    zoomBonus = Math.round(baseScore * ratio * 0.15)
  }

  const shieldSaved = false

  const multiplier = getGeoEventScoreMultiplier(params.eventId, params.eventEffects)

  const subtotal = Math.min(5750, baseScore + zoomBonus)
  const finalScore = Math.round(subtotal * multiplier)

  return { baseScore, multiplier, zoomBonus, finalScore, shieldSaved }
}

export function evaluateSpecialMoments(params: {
  distanceKm: number
  mapScope: 'world' | 'brazil'
  customPerfectKm?: number
  customCityKm?: number
  customCountryKm?: number
  destination: GeoDestination
  isNewCountry: boolean
  continentCombo: number
  rankDelta?: number
  matchAvgScore?: number
  isMatchEnd?: boolean
  wonMatch?: boolean
}): GeoMomentId[] {
  const moments: GeoMomentId[] = []
  const d = params.distanceKm
  const perfectThreshold =
    typeof params.customPerfectKm === 'number' && params.customPerfectKm > 0
      ? params.customPerfectKm
      : params.mapScope === 'brazil'
        ? 5
        : 25
  const cityThreshold =
    typeof params.customCityKm === 'number' && params.customCityKm > 0
      ? params.customCityKm
      : params.mapScope === 'brazil'
        ? 40
        : 120
  const countryThreshold =
    typeof params.customCountryKm === 'number' && params.customCountryKm > 0
      ? params.customCountryKm
      : params.mapScope === 'brazil'
        ? 220
        : 520
  const incredibleThreshold =
    typeof params.customCityKm === 'number' && params.customCityKm > 0
      ? Math.max(15, params.customCityKm * 1.5)
      : params.mapScope === 'brazil'
        ? 60
        : 200

  if (d <= perfectThreshold) {
    moments.push('PERFECT_GUESS')
  } else if (d <= incredibleThreshold) {
    moments.push('INCREDIBLE_GUESS')
  }

  if (d <= cityThreshold) {
    moments.push('CITY_MASTER')
  }
  if (d <= countryThreshold) {
    moments.push('COUNTRY_MASTER')
  }
  if (params.continentCombo >= 3) {
    moments.push('CONTINENT_COMBO')
  }
  if (params.isNewCountry && d <= countryThreshold * 1.4) {
    moments.push('WORLD_EXPLORER')
  }
  if (
    params.destination.categories.includes('extremo') &&
    d <= (params.mapScope === 'brazil' ? 250 : 650)
  ) {
    moments.push('LEGENDARY_DISCOVERY')
  }
  if (typeof params.rankDelta === 'number' && params.rankDelta >= 2) {
    moments.push('EPIC_COMEBACK')
  }
  if (
    params.isMatchEnd &&
    params.wonMatch &&
    (params.matchAvgScore || 0) >= 3800
  ) {
    moments.push('GLOBAL_DOMINATION')
  }

  return Array.from(new Set(moments))
}

export function formatDistanceKm(km: number): string {
  const v = Math.max(0, Number(km || 0))
  if (v > 0 && v < 0.001) return '< 1 m'
  if (v < 1) return `${Math.round(v * 1000)} m`
  if (v < 10) return `${v.toFixed(1).replace('.', ',')} km`
  return `${Math.round(v).toLocaleString('pt-BR')} km`
}

export function computeMatchErrorStats(validDistancesKm: number[]): {
  avgErrorKm: number | null
  bestErrorKm: number | null
} {
  const clean = validDistancesKm.filter(d => typeof d === 'number' && Number.isFinite(d) && d >= 0)
  if (clean.length === 0) return { avgErrorKm: null, bestErrorKm: null }
  const avgErrorKm = Math.round(clean.reduce((acc, d) => acc + d, 0) / clean.length)
  const bestErrorKm = Math.min(...clean)
  return { avgErrorKm, bestErrorKm }
}

export function reconcilePassportBestErrorKm(
  passport: Pick<GeoPassportData, 'stats' | 'discoveredCountries' | 'discoveredMonuments'>
): number | null {
  const stampErrors: number[] = []
  for (const c of passport.discoveredCountries || []) {
    const v = Number(c?.bestErrorKm)
    if (Number.isFinite(v) && v >= 0) stampErrors.push(v)
  }
  for (const m of passport.discoveredMonuments || []) {
    const v = Number(m?.bestErrorKm)
    if (Number.isFinite(v) && v >= 0) stampErrors.push(v)
  }
  const hasRealZeroStamp = stampErrors.some(v => v === 0)
  const minStamp = stampErrors.length > 0 ? Math.min(...stampErrors) : null

  const raw = passport.stats?.bestErrorKm
  if (raw === null || raw === undefined || typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return minStamp
  }
  if (raw === 0) {
    return hasRealZeroStamp ? 0 : minStamp
  }
  return minStamp !== null ? Math.min(raw, minStamp) : raw
}

export function getTodayDateKeyBr(): string {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
  return parts
}

function deterministicShuffle<T>(items: T[], seed: string): T[] {
  const arr = [...items]
  let state = Math.floor(seededHash(seed) * 2147483647) || 1234567
  const nextRand = () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1))
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}

function getBrazilRegionKey(dest: GeoDestination): string {
  const resolved = resolveBrazilRegion(dest.stateRegion)
  if (resolved) return resolved.toLowerCase()
  const sr = String(dest.stateRegion || '')
  const parts = sr.split('•')
  return (parts[1] || parts[0] || dest.city || '').trim().toLowerCase()
}

function getBrazilStateKey(dest: GeoDestination): string {
  const sr = String(dest.stateRegion || '')
  return (sr.split('•')[0] || dest.city || '').trim().toLowerCase()
}

const MAJOR_WORLD_CONTINENTS = [
  'Europa',
  'Ásia',
  'América do Norte',
  'América do Sul',
  'África',
  'Oceania',
] as const

function selectWithGeographicSpread(
  ordered: GeoDestination[],
  roundCount: number,
  mode: 'world' | 'brazil' | 'none',
  seed = 'spread',
  recentIdSet?: Set<string>
): GeoDestination[] {
  const target = Math.min(roundCount, ordered.length)
  if (mode === 'none' || target <= 1) {
    return ordered.slice(0, target)
  }

  const chosen: GeoDestination[] = []
  const usedIds = new Set<string>()
  const pickPass = (predicate: (d: GeoDestination) => boolean, onPick: (d: GeoDestination) => void) => {
    for (const d of ordered) {
      if (chosen.length >= target) break
      if (usedIds.has(d.id)) continue
      if (!predicate(d)) continue
      chosen.push(d)
      usedIds.add(d.id)
      onPick(d)
    }
  }

  if (mode === 'world') {
    const usedCountries = new Set<string>()
    const contCounts = new Map<string, number>()
    let brazilCount = 0
    const byContinent = new Map<string, GeoDestination[]>()
    for (const d of ordered) {
      const list = byContinent.get(d.continent) || []
      list.push(d)
      byContinent.set(d.continent, list)
    }

    const nonSaMajorOrder = deterministicShuffle(
      MAJOR_WORLD_CONTINENTS.filter(c => c !== 'América do Sul' && (byContinent.get(c)?.length || 0) > 0),
      `${seed}:majcont`
    )
    const hasSa = (byContinent.get('América do Sul')?.length || 0) > 0
    const extraContinents = deterministicShuffle(
      Array.from(byContinent.keys()).filter(
        c => !(MAJOR_WORLD_CONTINENTS as readonly string[]).includes(c) && c !== 'Antártida'
      ),
      `${seed}:extcont`
    )
    const roundRobinContinents: string[] = [
      ...nonSaMajorOrder,
      ...extraContinents,
      ...(hasSa ? ['América do Sul'] : []),
    ]
    const maxPerContinent = Math.max(1, Math.ceil(target / 4))
    const maxSouthAmerica = target <= 10 ? 1 : 2
    const maxBrazil = 1

    const canTakeContinent = (cont: string, strictCap: boolean) => {
      if (!strictCap) return true
      const cur = contCounts.get(cont) || 0
      const cap = cont === 'América do Sul' ? maxSouthAmerica : cont === 'América Central' ? Math.min(2, maxPerContinent) : maxPerContinent
      return cur < cap
    }

    const runRoundRobin = (
      freshOnly: boolean,
      strictCountry: boolean,
      strictContCap: boolean,
      strictBrCap: boolean
    ) => {
      let madeProgress = true
      while (chosen.length < target && madeProgress) {
        madeProgress = false
        for (const cont of roundRobinContinents) {
          if (chosen.length >= target) break
          if (!canTakeContinent(cont, strictContCap)) continue
          const bucket = byContinent.get(cont) || []
          const pick = bucket.find(d => {
            if (usedIds.has(d.id)) return false
            if (freshOnly && recentIdSet?.has(d.id)) return false
            const cc = d.countryCode.toUpperCase()
            if (strictCountry && usedCountries.has(cc)) return false
            if (strictBrCap && cc === 'BR' && brazilCount >= maxBrazil) return false
            return true
          })
          if (pick) {
            chosen.push(pick)
            usedIds.add(pick.id)
            const cc = pick.countryCode.toUpperCase()
            usedCountries.add(cc)
            contCounts.set(pick.continent, (contCounts.get(pick.continent) || 0) + 1)
            if (cc === 'BR') brazilCount += 1
            madeProgress = true
          }
        }
      }
    }

    // Occasional rare Antarctica bonus only on long matches (>= 8r) with a fresh item (~15% chance)
    if (target >= 8 && seededHash(`${seed}:aq`) < 0.15) {
      const aqFresh = (byContinent.get('Antártida') || []).find(
        d => !usedIds.has(d.id) && (!recentIdSet || !recentIdSet.has(d.id))
      )
      if (aqFresh) {
        chosen.push(aqFresh)
        usedIds.add(aqFresh.id)
        usedCountries.add(aqFresh.countryCode.toUpperCase())
        contCounts.set('Antártida', 1)
      }
    }

    // Phase 1: ONLY non-recent destinations across continents (prevents recycling small continents like AQ/OC/ef1!)
    runRoundRobin(true, true, true, true)
    runRoundRobin(true, true, false, true)
    runRoundRobin(true, true, false, false)
    runRoundRobin(true, false, false, false)

    // Phase 2: only if the entire world pool lacked enough non-recent destinations, pull LRU recents
    if (chosen.length < target) {
      runRoundRobin(false, true, true, true)
      runRoundRobin(false, true, false, true)
      runRoundRobin(false, true, false, false)
      pickPass(() => true, () => {})
    }

    return deterministicShuffle(chosen, `${seed}:worldorder`)
  }

  // Brazil spread: distinct region + distinct state first, then distinct state, then fill
  const usedRegions = new Set<string>()
  const usedStates = new Set<string>()
  pickPass(
    d => {
      const r = getBrazilRegionKey(d)
      const s = getBrazilStateKey(d)
      return Boolean(r && !usedRegions.has(r) && !usedStates.has(s))
    },
    d => {
      usedRegions.add(getBrazilRegionKey(d))
      usedStates.add(getBrazilStateKey(d))
    }
  )
  pickPass(
    d => {
      const s = getBrazilStateKey(d)
      return Boolean(s && !usedStates.has(s))
    },
    d => {
      usedStates.add(getBrazilStateKey(d))
    }
  )
  pickPass(() => true, () => {})
  return chosen
}

function orderByRecentLru(
  items: GeoDestination[],
  recentIndexMap: Map<string, number>,
  seed: string
): GeoDestination[] {
  // Higher index in recentIds = played longer ago -> should come first (true LRU recycling)
  const bucketSize = 5
  return [...items]
    .map(d => {
      const idx = recentIndexMap.get(d.id) ?? 0
      const band = Math.floor(idx / bucketSize)
      return { d, band, jitter: seededHash(`${seed}:lru:${d.id}`) }
    })
    .sort((a, b) => {
      if (b.band !== a.band) return b.band - a.band
      return a.jitter - b.jitter
    })
    .map(x => x.d)
}

export function pickDestinationsForMatch(params: {
  allDestinations: GeoDestination[]
  mode: GeoModeId
  roundCount: number
  segment?: 'all' | GeoSegment
  allowedContinents?: string[]
  targetCountryCode?: string
  targetBrazilRegion?: string
  excludeDestinationIds?: string[]
  selectedDestinationIds?: string[]
  discoveredIds?: string[]
  recentIds?: string[]
  recentCountryCodes?: string[]
  difficulty?: GeoDifficulty
  roundOffset?: number
  eventsEnabled?: boolean
  allowedEvents?: GeoEventId[]
  schoolAllowedEvents?: GeoEventId[]
  eventEffects?: GeoEventEffectsConfig | null
  isUnlimitedMode?: boolean
  seed: string
}): Array<{ destination: GeoDestination; eventId: GeoEventId | null }> {
  const modeDef = GEOGUESS_MODES.find(m => m.id === params.mode) || GEOGUESS_MODES[0]
  const approvedAll = params.allDestinations.filter(
    d => d.isActive !== false && (d.approvalStatus || 'approved') === 'approved'
  )
  const excludeSet = new Set(params.excludeDestinationIds || [])
  const approved = excludeSet.size > 0
    ? approvedAll.filter(d => !excludeSet.has(d.id))
    : approvedAll
  const baseSource = approved.length > 0 ? approved : approvedAll

  const targetCC = params.targetCountryCode ? params.targetCountryCode.trim().toUpperCase() : ''
  const targetBrRegion = params.targetBrazilRegion ? params.targetBrazilRegion.trim().toLowerCase() : ''
  let strictScopeActive = false

  let pool = baseSource
  if (params.selectedDestinationIds && params.selectedDestinationIds.length > 0) {
    const chosenSet = new Set(params.selectedDestinationIds)
    const explicit = baseSource.filter(d => chosenSet.has(d.id))
    if (explicit.length > 0) {
      pool = explicit
      strictScopeActive = true
    }
  } else if (targetBrRegion) {
    const targetRegionCanon = resolveBrazilRegion(targetBrRegion)
    const matchesBrRegion = (d: GeoDestination) => {
      if (d.countryCode.toUpperCase() !== 'BR') return false
      const dRegion = resolveBrazilRegion(d.stateRegion)
      if (targetRegionCanon && dRegion) return dRegion === targetRegionCanon
      return String(d.stateRegion || '').toLowerCase().includes(targetBrRegion)
    }
    const brRegPool = baseSource.filter(matchesBrRegion)
    const brRegAll = approvedAll.filter(matchesBrRegion)
    if (brRegPool.length > 0) {
      pool = brRegPool
      strictScopeActive = true
    } else if (brRegAll.length > 0) {
      pool = brRegAll
      strictScopeActive = true
    }
  } else if (targetCC) {
    const countryPool = baseSource.filter(d => d.countryCode.toUpperCase() === targetCC)
    const countryAll = approvedAll.filter(d => d.countryCode.toUpperCase() === targetCC)
    if (countryPool.length > 0) {
      pool = countryPool
      strictScopeActive = true
    } else if (countryAll.length > 0) {
      pool = countryAll
      strictScopeActive = true
    }
  } else {
    if (params.allowedContinents && params.allowedContinents.length > 0) {
      const contSet = new Set(params.allowedContinents)
      const contPool = pool.filter(d => contSet.has(d.continent))
      if (contPool.length >= Math.min(1, params.roundCount)) {
        pool = contPool
        strictScopeActive = true
      }
    }
    if (modeDef.mapScope === 'brazil') {
      const brPool = pool.filter(d => d.countryCode === 'BR')
      if (brPool.length >= 3) {
        pool = brPool
        strictScopeActive = true
      }
    } else if (modeDef.isHistoricalMode) {
      const histPool = pool.filter(d => Boolean(d.imageHistoricalUrl))
      if (histPool.length >= 3) {
        pool = histPool
        strictScopeActive = true
      }
    } else if (modeDef.requiredCategory) {
      const catPool = pool.filter(d => d.categories.includes(modeDef.requiredCategory!))
      if (catPool.length >= Math.min(3, params.roundCount)) {
        pool = catPool
        strictScopeActive = true
      }
    }
    if (modeDef.requiredDifficulty) {
      const diffPool = pool.filter(d => d.difficulty === modeDef.requiredDifficulty)
      if (diffPool.length >= 3) pool = diffPool
    }
    // Filtro de segmento aplicado APÓS o filtro temático para nunca diluir um desafio com destinos fora do tema
    if (params.segment && params.segment !== 'all') {
      const segPool = pool.filter(d => d.segments.includes(params.segment as GeoSegment))
      if (segPool.length >= params.roundCount) pool = segPool
    }
  }

  // Fallback de segurança somente quando NÃO há escopo geográfico estrito (país/região)
  if (!strictScopeActive && pool.length < params.roundCount) {
    const existingIds = new Set(pool.map(d => d.id))
    const extras = deterministicShuffle(
      baseSource.filter(d => !existingIds.has(d.id)),
      `${params.seed}:extra`
    )
    pool = [...pool, ...extras]
  }

  const discoveredSet = new Set(params.discoveredIds || [])
  const recentList = params.recentIds || []
  const recentSet = new Set(recentList)
  const recentIndexMap = new Map<string, number>()
  recentList.forEach((id, idx) => {
    if (!recentIndexMap.has(id)) recentIndexMap.set(id, idx)
  })
  const recentCountrySet = new Set(
    (params.recentCountryCodes || []).map(c => c.trim().toUpperCase()).filter(Boolean)
  )

  const prioritizeFreshCountry = (items: GeoDestination[], subSeed: string): GeoDestination[] => {
    if (recentCountrySet.size === 0) return deterministicShuffle(items, subSeed)
    const cool = deterministicShuffle(
      items.filter(d => !recentCountrySet.has(d.countryCode.toUpperCase())),
      `${subSeed}:ccool`
    )
    const warm = deterministicShuffle(
      items.filter(d => recentCountrySet.has(d.countryCode.toUpperCase())),
      `${subSeed}:cwarm`
    )
    return [...cool, ...warm]
  }

  // Prioriza destinos novos para o aluno (não descobertos, países fora do cooldown e não jogados recentemente)
  const fresh = prioritizeFreshCountry(
    pool.filter(d => !discoveredSet.has(d.id) && !recentSet.has(d.id)),
    `${params.seed}:fresh`
  )
  const seenOld = prioritizeFreshCountry(
    pool.filter(d => discoveredSet.has(d.id) && !recentSet.has(d.id)),
    `${params.seed}:seen`
  )
  // Ordenação LRU para recentes: mais antigos retornam primeiro, recém-jogados ficam por último
  const recent = orderByRecentLru(
    pool.filter(d => recentSet.has(d.id)),
    recentIndexMap,
    params.seed
  )

  const ordered = params.mode === 'desafio_diario'
    ? deterministicShuffle(pool, `daily:${params.seed}`)
    : [...fresh, ...seenOld, ...recent]

  const spreadMode: 'world' | 'brazil' | 'none' =
    params.selectedDestinationIds && params.selectedDestinationIds.length > 0
      ? 'none'
      : targetBrRegion || targetCC
        ? 'none'
        : modeDef.mapScope === 'brazil'
          ? 'brazil'
          : 'world'

  const useDifficultyCurve =
    Boolean(params.difficulty) &&
    !modeDef.requiredDifficulty &&
    params.mode !== 'desafio_diario' &&
    !(params.selectedDestinationIds && params.selectedDestinationIds.length > 0)

  const selectWithDifficultyCurve = (
    curve: RoundDifficultySlot[],
    sourceOrdered: GeoDestination[]
  ): GeoDestination[] => {
    const chosen: GeoDestination[] = []
    const usedIds = new Set<string>()
    const usedCountries = new Set<string>()
    const usedRegions = new Set<string>()
    const contCounts = new Map<string, number>()
    let brCount = 0
    const maxSa = params.roundCount <= 10 ? 1 : 2

    const isFreshItem = (d: GeoDestination) => !recentSet.has(d.id)

    const rankBySlot = (items: GeoDestination[], slot: RoundDifficultySlot, idx: number): GeoDestination[] => {
      const wantHighFame = slot.tier === 'S' || slot.tier === 'A'
      const wantLowFame = slot.tier === 'D'
      return [...items]
        .map(d => {
          const freshRank = !discoveredSet.has(d.id) && isFreshItem(d) ? 0 : isFreshItem(d) ? 1 : 2
          const lruIdx = recentIndexMap.get(d.id) ?? 9999
          const fame = scoreDestinationFame(d)
          const fameBucket = wantHighFame ? -Math.floor(fame / 15) : wantLowFame ? Math.floor(fame / 15) : 0
          return {
            d,
            freshRank,
            fameBucket,
            lruIdx: freshRank === 2 ? -lruIdx : 0,
            jitter: seededHash(`${params.seed}:dcurve:${idx}:${d.id}`),
          }
        })
        .sort((a, b) => {
          if (a.freshRank !== b.freshRank) return a.freshRank - b.freshRank
          if (a.fameBucket !== b.fameBucket) return a.fameBucket - b.fameBucket
          if (a.freshRank === 2 && a.lruIdx !== b.lruIdx) return a.lruIdx - b.lruIdx
          return a.jitter - b.jitter
        })
        .map(x => x.d)
    }

    for (let idx = 0; idx < curve.length; idx++) {
      const slot = curve[idx]
      let found: GeoDestination | undefined

      for (const prefDiff of slot.preferredCurated) {
        const diffCandidates = rankBySlot(
          sourceOrdered.filter(d => d.difficulty === prefDiff && !usedIds.has(d.id)),
          slot,
          idx
        )
        if (diffCandidates.length === 0) continue

        if (spreadMode === 'world') {
          found =
            diffCandidates.find(d => {
              const cc = d.countryCode.toUpperCase()
              if (usedCountries.has(cc)) return false
              if (d.continent === 'Antártida' && slot.tier !== 'D') return false
              if (d.continent === 'América do Sul' && (contCounts.get('América do Sul') || 0) >= maxSa) return false
              if (cc === 'BR' && brCount >= 1) return false
              if ((contCounts.get(d.continent) || 0) >= Math.max(2, Math.ceil(params.roundCount / 3))) return false
              return true
            }) ||
            diffCandidates.find(d => !usedCountries.has(d.countryCode.toUpperCase()) && (d.continent !== 'Antártida' || slot.tier === 'D')) ||
            diffCandidates[0]
        } else if (spreadMode === 'brazil') {
          found =
            diffCandidates.find(d => {
              const reg = resolveBrazilRegion(d.stateRegion) || String(d.stateRegion || '')
              return Boolean(reg && !usedRegions.has(reg))
            }) || diffCandidates[0]
        } else {
          found = diffCandidates[0]
        }
        if (found) break
      }

      if (!found) {
        found = sourceOrdered.find(d => !usedIds.has(d.id)) || sourceOrdered[idx % sourceOrdered.length]
      }
      if (!found) break

      chosen.push(found)
      usedIds.add(found.id)
      const cc = found.countryCode.toUpperCase()
      usedCountries.add(cc)
      contCounts.set(found.continent, (contCounts.get(found.continent) || 0) + 1)
      if (cc === 'BR') brCount += 1
      if (spreadMode === 'brazil') {
        const reg = resolveBrazilRegion(found.stateRegion) || String(found.stateRegion || '')
        if (reg) usedRegions.add(reg)
      }
    }
    return chosen
  }

  const picked = useDifficultyCurve
    ? selectWithDifficultyCurve(
        buildRoundDifficultyCurve(params.difficulty!, params.roundCount, {
          roundOffset: params.roundOffset,
          isUnlimitedMode: params.isUnlimitedMode,
        }),
        ordered
      )
    : selectWithGeographicSpread(
        ordered,
        params.roundCount,
        spreadMode,
        params.seed,
        params.mode === 'desafio_diario' ? undefined : recentSet
      )

  // Eventos especiais durante a partida (balanceados e compatíveis com o destino)
  const normEv = normalizeGeoEventEffects(params.eventEffects)
  const eventsOn =
    params.eventsEnabled !== false &&
    params.mode !== 'desafio_diario' &&
    !modeDef.isHistoricalMode &&
    !modeDef.isMysteryZoom

  const allowedEvSet = new Set(
    Array.isArray(params.allowedEvents)
      ? params.allowedEvents
      : ALL_GEOGUESS_EVENT_IDS
  )
  const finalThreshold = 1 - normEv.finalRoundDoublePointsChancePct / 100
  const eventThreshold = 1 - normEv.eventChancePct / 100

  const buildEventCandidates = (isLastRound: boolean): GeoEventId[] => {
    const candidates: GeoEventId[] = []
    if (allowedEvSet.has('pontos_dobrados') && isLastRound) candidates.push('pontos_dobrados', 'pontos_dobrados')
    if (allowedEvSet.has('sem_fronteiras')) candidates.push('sem_fronteiras')
    if (allowedEvSet.has('mapa_silencioso')) candidates.push('mapa_silencioso')
    if (allowedEvSet.has('destino_relampago')) candidates.push('destino_relampago')
    if (allowedEvSet.has('imagem_fragmentada')) candidates.push('imagem_fragmentada')
    if (allowedEvSet.has('misterio_noturno')) candidates.push('misterio_noturno')
    if (allowedEvSet.has('nevoa_misteriosa')) candidates.push('nevoa_misteriosa')
    if (allowedEvSet.has('mundo_sem_cores')) candidates.push('mundo_sem_cores')
    if (allowedEvSet.has('planeta_em_chamas')) candidates.push('planeta_em_chamas')
    if (allowedEvSet.has('sinal_intermitente')) candidates.push('sinal_intermitente')
    if (allowedEvSet.has('chefao_geografico')) candidates.push('chefao_geografico')
    if (allowedEvSet.has('expedicao_continental') && !strictScopeActive && modeDef.mapScope !== 'brazil') {
      candidates.push('expedicao_continental')
    }
    return candidates
  }

  const usedBossIds = new Set(picked.map(d => d.id))
  const usedBossCountries = new Set(picked.map(d => d.countryCode.toUpperCase()))
  const maxBossSa = params.roundCount <= 10 ? 1 : 2
  const findHardBossSwap = (replacing: GeoDestination): GeoDestination | undefined => {
    const otherDests = picked.filter(d => d.id !== replacing.id)
    const otherCountries = new Set(otherDests.map(d => d.countryCode.toUpperCase()))
    const currentSaCount = otherDests.filter(d => d.continent === 'América do Sul').length
    const currentBrCount = otherDests.filter(d => d.countryCode.toUpperCase() === 'BR').length

    const hardCands = ordered.filter(d => d.difficulty === 'hard' && !usedBossIds.has(d.id))
    const freshHard = hardCands.filter(d => !recentSet.has(d.id))
    const basePool = freshHard.length > 0 ? freshHard : hardCands
    const respectsCaps = (d: GeoDestination) =>
      d.continent !== 'Antártida' &&
      (d.continent !== 'América do Sul' || currentSaCount < maxBossSa) &&
      (d.countryCode.toUpperCase() !== 'BR' || currentBrCount < 1)
    const cappedPool = spreadMode === 'world' ? basePool.filter(respectsCaps) : basePool
    const candidatePool = cappedPool.length > 0 ? cappedPool : basePool

    const sameContFreshCountry = candidatePool.find(
      d =>
        d.continent === replacing.continent &&
        !otherCountries.has(d.countryCode.toUpperCase()) &&
        !usedBossCountries.has(d.countryCode.toUpperCase())
    )
    if (sameContFreshCountry) return sameContFreshCountry
    const anyFreshCountry = candidatePool.find(
      d =>
        !otherCountries.has(d.countryCode.toUpperCase()) &&
        !usedBossCountries.has(d.countryCode.toUpperCase())
    )
    if (anyFreshCountry) return anyFreshCountry
    return candidatePool.find(d => d.continent === replacing.continent) || candidatePool[0]
  }

  const usedEventsInMatch = new Set<GeoEventId>()
  let prevEventId: GeoEventId | null = null
  const rounds = picked.map((destination, idx) => {
    let chosenDest = destination
    if (modeDef.forcedEventId) {
      if (
        Array.isArray(params.schoolAllowedEvents) &&
        !params.schoolAllowedEvents.includes(modeDef.forcedEventId)
      ) {
        return { destination: chosenDest, eventId: null }
      }
      return { destination: chosenDest, eventId: modeDef.forcedEventId }
    }
    let eventId: GeoEventId | null = null
    if (eventsOn && (idx > 0 || normEv.eventChancePct >= 100)) {
      const isLastRound = !params.isUnlimitedMode && idx === picked.length - 1
      const roll = seededHash(`${params.seed}:ev:${idx}`)
      if (
        isLastRound &&
        allowedEvSet.has('pontos_dobrados') &&
        normEv.finalRoundDoublePointsChancePct > 0 &&
        roll >= finalThreshold
      ) {
        eventId = 'pontos_dobrados'
      } else if (normEv.eventChancePct > 0 && roll >= eventThreshold) {
        const candidates = buildEventCandidates(isLastRound)
        const freshEvents = candidates.filter(c => !usedEventsInMatch.has(c) && c !== prevEventId)
        const dedupNonRepeat = candidates.filter(c => c !== prevEventId)
        const poolEv = freshEvents.length > 0 ? freshEvents : dedupNonRepeat.length > 0 ? dedupNonRepeat : candidates
        if (poolEv.length > 0) {
          const pickIdx = Math.floor(seededHash(`${params.seed}:evpick:${idx}`) * poolEv.length)
          eventId = poolEv[pickIdx]
        }
      }
    }
    if (eventId === 'chefao_geografico' && chosenDest.difficulty !== 'hard') {
      const hardSwap = findHardBossSwap(chosenDest)
      if (hardSwap) {
        usedBossIds.add(hardSwap.id)
        usedBossCountries.add(hardSwap.countryCode.toUpperCase())
        chosenDest = hardSwap
      }
    }
    if (eventId) usedEventsInMatch.add(eventId)
    prevEventId = eventId
    return { destination: chosenDest, eventId }
  })

  // Safeguard: when Arena Effects are explicitly enabled, guarantee at least 1 event per match
  if (
    eventsOn &&
    !modeDef.forcedEventId &&
    normEv.eventChancePct > 0 &&
    rounds.length >= 2 &&
    rounds.every(r => r.eventId === null)
  ) {
    const gIdx = 1 + (Math.floor(seededHash(`${params.seed}:evguarantee`) * (rounds.length - 1)) % (rounds.length - 1))
    const isLastRound = !params.isUnlimitedMode && gIdx === rounds.length - 1
    const candidates = buildEventCandidates(isLastRound)
    if (candidates.length > 0) {
      const pickIdx = Math.floor(seededHash(`${params.seed}:evguaranteepick`) * candidates.length)
      const gEvent = candidates[pickIdx]
      let gDest = rounds[gIdx].destination
      if (gEvent === 'chefao_geografico' && gDest.difficulty !== 'hard') {
        const hardSwap = findHardBossSwap(gDest)
        if (hardSwap) {
          usedBossIds.add(hardSwap.id)
          usedBossCountries.add(hardSwap.countryCode.toUpperCase())
          gDest = hardSwap
        }
      }
      rounds[gIdx] = { destination: gDest, eventId: gEvent }
    }
  }

  return rounds
}

const BOT_NAMES = [
  { id: 'bot-luna', name: 'Luna Viajante', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_explorer.png', markerId: 'marker_compass', effectId: 'effect_aurora' },
  { id: 'bot-tales', name: 'Tales Cartógrafo', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_3d_detective.png', markerId: 'marker_star', effectId: 'effect_ring_gold' },
  { id: 'bot-maya', name: 'Maya Atlas', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_3d_pilot.png', markerId: 'marker_flag', effectId: 'effect_pulse' },
  { id: 'bot-teo', name: 'Teo Horizonte', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_astronauta.png', markerId: 'marker_pin_cyan', effectId: 'effect_supernova' },
  { id: 'bot-nina', name: 'Nina Globo', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_scientist.png', markerId: 'marker_compass', effectId: 'effect_ring_gold' },
  { id: 'bot-davi', name: 'Davi Bússola', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_3d_student.png', markerId: 'marker_flag', effectId: 'effect_pulse' },
  { id: 'bot-sofia', name: 'Sofia Meridiano', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_artist.png', markerId: 'marker_star', effectId: 'effect_aurora' },
  { id: 'bot-leo', name: 'Léo Trópico', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_3d_hero.png', markerId: 'marker_pin_cyan', effectId: 'effect_pulse' },
  { id: 'bot-clara', name: 'Clara Rosa-dos-Ventos', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_3d_wizard.png', markerId: 'marker_compass', effectId: 'effect_supernova' },
  { id: 'bot-enzo', name: 'Enzo Longitude', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_piloto_lenda.png', markerId: 'marker_flag', effectId: 'effect_ring_gold' },
  { id: 'bot-bia', name: 'Bia Satélite', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_cientista_lab.png', markerId: 'marker_star', effectId: 'effect_aurora' },
  { id: 'bot-gael', name: 'Gael Expedição', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_3d_ninja.png', markerId: 'marker_pin_cyan', effectId: 'effect_pulse' },
  { id: 'bot-iris', name: 'Íris Latitude', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_feiticeira.png', markerId: 'marker_compass', effectId: 'effect_supernova' },
  { id: 'bot-kaue', name: 'Kauê Navegador', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_capitao_pirata.png', markerId: 'marker_flag', effectId: 'effect_ring_gold' },
  { id: 'bot-lara', name: 'Lara Radar', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_sporty.png', markerId: 'marker_star', effectId: 'effect_aurora' },
  { id: 'bot-noah', name: 'Noah Ártico', turma: 'Bot Explorador', avatarUrl: '/play/avatars/3d/capy_3d_winter.png', markerId: 'marker_pin_cyan', effectId: 'effect_pulse' },
]

export function getGeoBots(count: number, seed: string) {
  const safe = Math.max(0, Math.min(BOT_NAMES.length, Math.round(count)))
  return deterministicShuffle(BOT_NAMES, `bots:${seed}`).slice(0, safe)
}

export function generateBotGuess(
  target: GeoDestination,
  difficulty: GeoDifficulty,
  mapScope: 'world' | 'brazil',
  seed: string,
  customMaxKm?: number
): { lat: number; lng: number } {
  const maxKm =
    typeof customMaxKm === 'number' && customMaxKm > 0
      ? customMaxKm
      : mapScope === 'brazil'
        ? difficulty === 'easy'
          ? 1100
          : difficulty === 'medium'
            ? 520
            : 210
        : difficulty === 'easy'
          ? 3600
          : difficulty === 'medium'
            ? 1650
            : 550
  const minKm = Math.min(maxKm * 0.15, mapScope === 'brazil' ? 20 : 45)
  const r1 = seededHash(`${seed}:r`)
  const r2 = seededHash(`${seed}:a`)
  const distKm = minKm + r1 * (maxKm - minKm)
  const angle = r2 * Math.PI * 2
  const angDist = distKm / EARTH_RADIUS_KM

  const lat1 = toRad(target.lat)
  const lng1 = toRad(target.lng)
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angDist) +
      Math.cos(lat1) * Math.sin(angDist) * Math.cos(angle)
  )
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(angle) * Math.sin(angDist) * Math.cos(lat1),
      Math.cos(angDist) - Math.sin(lat1) * Math.sin(lat2)
    )

  return {
    lat: Number(Math.max(-80, Math.min(80, toDeg(lat2))).toFixed(4)),
    lng: Number((((toDeg(lng2) + 540) % 360) - 180).toFixed(4)),
  }
}

export function computeBotRaceProgress(params: {
  botId: string
  difficulty: GeoDifficulty
  elapsedSec: number
  seed: string
}): number {
  const elapsed = Math.max(0, Number(params.elapsedSec || 0))
  if (elapsed <= 0) return 0
  const baseSec =
    params.difficulty === 'easy'
      ? 24
      : params.difficulty === 'medium'
        ? 17
        : 12
  let total = 0
  let completed = 0
  const maxIter = Math.max(100, Math.ceil(elapsed / 4) + 10)
  for (let i = 0; i < maxIter; i++) {
    const jitter = 0.72 + seededHash(`${params.seed}:racebot:${params.botId}:${i}`) * 0.56
    const stepDur = baseSec * jitter
    if (total + stepDur <= elapsed) {
      total += stepDur
      completed += 1
    } else {
      break
    }
  }
  return completed
}

export function resolveStudentSegment(serie?: string | null, turma?: string | null): GeoSegment | 'all' {
  const txt = `${serie || ''} ${turma || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (/1º\s*em|2º\s*em|3º\s*em|medio|médio|\bem\b|pre-vest/i.test(txt)) return 'em'
  if (/[6-9]º|6o|7o|8o|9o|fundamental ii|ef2/i.test(txt)) return 'ef2'
  if (/[1-5]º|1o|2o|3o|4o|5o|fundamental i|ef1/i.test(txt)) return 'ef1'
  return 'all'
}

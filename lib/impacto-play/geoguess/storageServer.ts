import crypto from 'node:crypto'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { applyRewardMultiplier, getEffectiveMissionTarget, getEffectiveRewardMultipliers, type ImpactoPlayConfig } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { evaluateCrateTier, resolveGeoCrateOutcome } from '@/lib/impacto-play/rewardCrate'
import { makeCrateClaimKey, resolveOrRollCrateDrop } from '@/lib/impacto-play/rewardCrateServer'
import { ensurePlayProfile, awardPlayProgress, getPeriodKey } from '@/lib/impacto-play/serverAuth'
import {
  getActiveMissionIdSetForPeriod,
  getCachedMissionsCatalog,
  isGeoChallengeMode,
  isGeoHardcoreMode,
  isQualifiedGeoWin,
  isValidCompletedGeoMatch,
} from '@/lib/impacto-play/achievementsEngine'
import { GEOGUESS_DESTINATIONS_SEED } from './destinationsSeed'
import { warmGeoMediaTiles, warmGeoMediaUrl } from './mediaProxyCache'
import { isSafeGeoDestinationPhoto } from './photoQualityGuard'
import {
  enrichNoMove2dSpotsForScope,
  fetchMapillaryStreetGraph,
  fetchPanoramaxStreetGraph,
  generateInfiniteMatchDestinations,
  hashGeoSpotUrl,
  parsePanoramaxItemIds,
  tryEnrichFamousLandmarkWithGoogleSv2d,
  warmInfiniteCityFactsInBackground,
} from './infiniteEngine'
import {
  getGeoEventScoreMultiplier,
  getGeoEventTimeOverrideSec,
  normalizeGeoEventEffects,
  normalizeGeoPowerEffects,
  type GeoEventEffectsConfig,
  type GeoPowerEffectsConfig,
} from './geoEffectsConfig'
import {
  applyParticipantLeave,
  buildRematchRoomSummary,
  canReuseRematchRoom,
  GEO_ROOM_LIFECYCLE_LIMITS,
  getGlobalRaceTotalMs,
  getParticipantRaceElapsedMs,
  getParticipantRaceRemainingMs,
  hasUnresolvedSurvivalBotMatch,
  isGeoLobbyRoom,
  isGeoRoomVisibleInLobby,
  isGlobalRaceRoomExpired,
  isParticipantRaceExpired,
  reconcileGeoRoomState,
  resolveRematchInvitedOpponent,
  selectParticipantTeamForJoin,
  shouldAdvanceSurvivalBots,
  shouldAutoResolveWaitingRound,
  sortGeoMatchParticipants,
  syncExpiredRaceParticipants,
} from './roomLifecycle'
import {
  buildProgressiveEventClues,
  computeGeoDnaClue,
  computeGhostDistanceBand,
  computeSolarPositionClue,
  computeTrafficDetectiveClue,
} from './geoIntelMeta'
import { resolveStudentSegment, turmaMatchesAllowed } from './scoring'
import {
  bearingToCardinalPt,
  computeBearingDegrees,
  computeBotRaceProgress,
  computeMatchErrorStats,
  computeOffsetCircleCenter,
  computeRoundScore,
  evaluateSpecialMoments,
  generateBotGuess,
  getGeoBots,
  getTodayDateKeyBr,
  haversineDistanceKm,
  normalizeTurmaText,
  pickDestinationsForMatch,
  reconcilePassportBestErrorKm,
  redactGeoPowerSpoilers,
  resolveBrazilRegion,
  seededHash,
} from './scoring'
import {
  compareMedalTier,
  evaluateSoloMedal,
  getContinentMasteryTarget,
  getScopeKey,
  mergeSoloMedalRecord,
  reconcileSoloMedals,
  resolveGeoScopeConfig,
  type GeoScopeSelection,
  type GeoSoloMedalRecord,
  type GeoSoloMedalTier,
} from './scopes'
import {
  ALL_GEO_CONTINENTS,
  CONTINENT_BOUNDS,
  CONTINENT_META,
  DEFAULT_GEO_COSMETICS,
  GEOGUESS_EVENTS,
  GEOGUESS_MODES,
  GEOGUESS_POWERS,
  evaluateGeoCareerProgress,
  getGeoRankByXp,
  roomUsesTeams,
  type GeoCareerProgressionConfig,
  type GeoContinent,
  type GeoCosmeticsSelection,
  type GeoDestination,
  type GeoDestinationClient,
  type GeoDifficulty,
  type GeoEventId,
  type GeoMatchRoundSummary,
  type GeoModeId,
  type GeoMomentId,
  type GeoPassportData,
  type GeoPowerId,
  type GeoPowerResultPayload,
  type GeoRematchRoomInfo,
  type GeoRoomConfig,
  type GeoRoundParticipantReveal,
  type GeoRoundReveal,
  type GeoSegment,
  type GeoStreetGraphStore,
  type GeoSurvivalRoundLog,
  type GeoTeamFormat,
  type GeoTournament,
} from './types'

const RAW_SECRET_MATERIAL =
  process.env.GEOGUESS_HMAC_SECRET ||
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_JWT_SECRET ||
  'impacto-geoguess-dev-secret-key'

const SECRET_KEY = crypto.createHash('sha256').update(RAW_SECRET_MATERIAL).digest()

function safeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

const VIRTUAL_ROOMS_KEY = 'geoguess_virtual_rooms_v1'
export const ROOM_KEY_PREFIX = 'geoguess_room:'
export const ROOM_INDEX_KEY = 'geoguess_room_index_v1'
const CUSTOM_DESTS_KEY = 'geoguess_custom_destinations_v1'
const TOURNAMENTS_KEY = 'geoguess_tournaments_v1'
const API_USAGE_KEY = 'geoguess_api_usage_v1'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// ── Missing-Table Circuit Breaker (avoids repeated PGRST205 roundtrips) ─────

export type GeoNativeTable =
  | 'play_geoguess_rooms'
  | 'play_geoguess_passport'
  | 'play_geoguess_destinations'
  | 'play_geoguess_match_players'
  | 'play_geoguess_tournaments'

const MISSING_TABLE_TTL_MS = 10 * 60_000
const ROOM_INDEX_LOCK_KEY = '__geo_room_index__'
const ROOM_INDEX_CACHE_TTL_MS = 30_000
const ROOM_HOT_CACHE_MAX = 120
const LEGACY_VIRTUAL_CACHE_TTL_MS = 15_000

export interface GeoRoomIndexEntry {
  id: string
  code: string
  status: 'waiting' | 'starting' | 'playing' | 'revealing' | 'finished'
  mode: string
  host_player_id: string
  is_private: boolean
  created_at: string
  ended_at?: string | null
  started_at?: string | null
  participantIds?: string[]
}

const gGeoStore = globalThis as unknown as {
  __impactoGeoMissingTables?: Map<GeoNativeTable, number>
  __impactoGeoRoomHotCache?: Map<string, { room: StoredGeoRoom; updatedAt: number; indexSig: string }>
  __impactoGeoRoomCodeToId?: Map<string, string>
  __impactoGeoRoomIndexCache?: { rows: GeoRoomIndexEntry[]; expiresAt: number } | null
  __impactoGeoLegacyVirtualCache?: { rows: StoredGeoRoom[]; expiresAt: number } | null
  __impactoGeoRoomLocks?: Map<string, Promise<unknown>>
  __impactoGeoStreetNodeMediaCache?: Map<
    string,
    {
      sdUrl: string
      hdUrl: string | null
      tileTemplate?: string | null
      tileCols?: number | null
      tileRows?: number | null
      expiresAt: number
    }
  >
}

function getRoomLocksMap(): Map<string, Promise<unknown>> {
  if (!gGeoStore.__impactoGeoRoomLocks) gGeoStore.__impactoGeoRoomLocks = new Map()
  return gGeoStore.__impactoGeoRoomLocks
}

function getStreetNodeMediaCacheMap(): Map<
  string,
  {
    sdUrl: string
    hdUrl: string | null
    tileTemplate?: string | null
    tileCols?: number | null
    tileRows?: number | null
    expiresAt: number
  }
> {
  if (!gGeoStore.__impactoGeoStreetNodeMediaCache) gGeoStore.__impactoGeoStreetNodeMediaCache = new Map()
  return gGeoStore.__impactoGeoStreetNodeMediaCache
}

function getMissingTablesMap(): Map<GeoNativeTable, number> {
  if (!gGeoStore.__impactoGeoMissingTables) gGeoStore.__impactoGeoMissingTables = new Map()
  return gGeoStore.__impactoGeoMissingTables
}

function getRoomHotCache(): Map<string, { room: StoredGeoRoom; updatedAt: number; indexSig: string }> {
  if (!gGeoStore.__impactoGeoRoomHotCache) gGeoStore.__impactoGeoRoomHotCache = new Map()
  return gGeoStore.__impactoGeoRoomHotCache
}

function getRoomCodeToIdMap(): Map<string, string> {
  if (!gGeoStore.__impactoGeoRoomCodeToId) gGeoStore.__impactoGeoRoomCodeToId = new Map()
  return gGeoStore.__impactoGeoRoomCodeToId
}

export function isMissingTableError(err: any): boolean {
  if (!err) return false
  const code = String(err.code || '').toUpperCase()
  if (code === 'PGRST205' || code === '42P01') return true
  const msg = String(err.message || err.details || '').toLowerCase()
  return (
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  )
}

export function isGeoTableAvailable(table: GeoNativeTable): boolean {
  const map = getMissingTablesMap()
  const until = map.get(table)
  if (!until) return true
  if (Date.now() >= until) {
    map.delete(table)
    return true
  }
  return false
}

export function markGeoTableMissing(table: GeoNativeTable, err: any): void {
  if (!isMissingTableError(err)) return
  getMissingTablesMap().set(table, Date.now() + MISSING_TABLE_TTL_MS)
}

export function resetGeoMissingTablesForTests(): void {
  getMissingTablesMap().clear()
}

export function clearGeoRoomCacheForTests(): void {
  getRoomHotCache().clear()
  getRoomCodeToIdMap().clear()
  gGeoStore.__impactoGeoRoomIndexCache = null
  gGeoStore.__impactoGeoLegacyVirtualCache = null
}

function buildRoomIndexSig(room: StoredGeoRoom): string {
  const pids = (room.room_config?.participants || [])
    .filter(p => !p.isBot && !p.hasLeft && p.playerId)
    .map(p => p.playerId)
    .sort()
    .join(',')
  return `${room.id}|${String(room.code || '').toUpperCase()}|${room.status}|${room.host_player_id}|${room.ended_at || ''}|${room.started_at || ''}|${pids}`
}

function toRoomIndexEntry(room: StoredGeoRoom): GeoRoomIndexEntry {
  const participantIds = Array.from(
    new Set(
      (room.room_config?.participants || [])
        .filter(p => !p.isBot && p.playerId)
        .map(p => String(p.playerId))
    )
  )
  return {
    id: room.id,
    code: String(room.code || '').toUpperCase(),
    status: room.status,
    mode: String(room.mode || ''),
    host_player_id: String(room.host_player_id || ''),
    is_private: Boolean(room.is_private),
    created_at: room.created_at,
    ended_at: room.ended_at || null,
    started_at: room.started_at || null,
    participantIds,
  }
}

function setRoomHotCache(room: StoredGeoRoom, indexSig?: string): void {
  const cache = getRoomHotCache()
  const sig = indexSig ?? buildRoomIndexSig(room)
  cache.delete(room.id)
  cache.set(room.id, { room: structuredClone(room), updatedAt: Date.now(), indexSig: sig })
  if (cache.size > ROOM_HOT_CACHE_MAX) {
    const oldest = cache.keys().next().value
    if (oldest) cache.delete(oldest)
  }
  const code = String(room.code || '').trim().toUpperCase()
  if (code) {
    const codeMap = getRoomCodeToIdMap()
    codeMap.set(code, room.id)
    if (codeMap.size > ROOM_HOT_CACHE_MAX * 2) {
      const oldestCode = codeMap.keys().next().value
      if (oldestCode) codeMap.delete(oldestCode)
    }
  }
}

// ── HMAC Tokens (anti-cheat & anti-spoiler) ─────────────────────────────────

export function createGeoSessionToken(playerId: string, roomId: string): string {
  const issuedAt = Date.now()
  const payload = `${playerId}:${roomId}:${issuedAt}`
  const sig = crypto.createHmac('sha256', SECRET_KEY).update(payload).digest('hex').slice(0, 24)
  return `${payload}:${sig}`
}

export function verifyGeoSessionToken(token: string, expectedPlayerId: string, expectedRoomId: string): boolean {
  const parts = String(token || '').split(':')
  if (parts.length !== 4) return false
  const [pid, rid, ts, sig] = parts
  if (pid !== expectedPlayerId || rid !== expectedRoomId) return false
  if (!Number.isFinite(Number(ts))) return false
  const payload = `${pid}:${rid}:${ts}`
  const expected = crypto.createHmac('sha256', SECRET_KEY).update(payload).digest('hex').slice(0, 24)
  return safeEqualStr(sig, expected)
}

/**
 * Token opaco e criptografado (AES-256-GCM) para proxy de mídia: evita expor o slug/nome
 * do destino ou do arquivo Wikimedia antes da revelação e impede adulteração.
 */
export function createGeoMediaToken(
  destId: string,
  slot: 'primary' | 'secondary' | 'historical' | 'satellite' = 'primary',
  roomId?: string,
  stepIdx?: number,
  nodeId?: string,
  stepPlayerId?: string
): string {
  const parts = [destId, slot]
  if (roomId) {
    parts.push(roomId, String(typeof stepIdx === 'number' ? stepIdx : 0), nodeId || '')
    if (stepPlayerId) parts.push(stepPlayerId)
  }
  const raw = parts.join('|')
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', SECRET_KEY, iv)
  const ciphertext = Buffer.concat([cipher.update(raw, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `v2.${iv.toString('base64url')}.${ciphertext.toString('base64url')}.${authTag.toString('base64url')}`
}

export function verifyGeoMediaToken(
  token: string
): {
  destId: string
  slot: 'primary' | 'secondary' | 'historical' | 'satellite'
  roomId?: string
  stepIdx?: number
  nodeId?: string
  stepPlayerId?: string
} | null {
  const parts = String(token || '').split('.')
  if (parts.length !== 4 || parts[0] !== 'v2') return null
  const [, ivB64, ctB64, tagB64] = parts
  if (!ivB64 || !ctB64 || !tagB64) return null
  try {
    const iv = Buffer.from(ivB64, 'base64url')
    const ciphertext = Buffer.from(ctB64, 'base64url')
    const authTag = Buffer.from(tagB64, 'base64url')
    if (iv.length !== 12 || authTag.length !== 16) return null
    if (
      iv.toString('base64url') !== ivB64 ||
      ciphertext.toString('base64url') !== ctB64 ||
      authTag.toString('base64url') !== tagB64
    ) {
      return null
    }
    const decipher = crypto.createDecipheriv('aes-256-gcm', SECRET_KEY, iv)
    decipher.setAuthTag(authTag)
    const raw = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
    const [destId, slot, roomId, stepStr, nodeId, stepPlayerId] = raw.split('|')
    if (!destId) return null
    if (slot !== 'primary' && slot !== 'secondary' && slot !== 'historical' && slot !== 'satellite') return null
    return {
      destId,
      slot,
      ...(roomId ? { roomId } : {}),
      ...(stepStr !== undefined && stepStr !== '' ? { stepIdx: Number(stepStr) || 0 } : {}),
      ...(nodeId ? { nodeId } : {}),
      ...(stepPlayerId ? { stepPlayerId } : {}),
    }
  } catch {
    return null
  }
}

const STREET_NODE_MEDIA_TTL_MS = 30 * 60_000
const STREET_NODE_MEDIA_MAX = 2000

export function cacheStreetGraphMedia(roomId: string, destId: string, graph: GeoStreetGraphStore): void {
  const streetNodeMediaCache = getStreetNodeMediaCacheMap()
  const expiresAt = Date.now() + STREET_NODE_MEDIA_TTL_MS
  for (const node of Object.values(graph.nodes || {})) {
    if (!node?.id || !node.imageUrl) continue
    const key = `${roomId}:${destId}:${node.id}`
    streetNodeMediaCache.delete(key)
    streetNodeMediaCache.set(key, {
      sdUrl: node.imageUrl,
      hdUrl: node.imageHdUrl || null,
      tileTemplate: node.tileTemplate || null,
      tileCols: node.tileCols ?? null,
      tileRows: node.tileRows ?? null,
      expiresAt,
    })
    if (streetNodeMediaCache.size > STREET_NODE_MEDIA_MAX) {
      const oldest = streetNodeMediaCache.keys().next().value
      if (oldest) streetNodeMediaCache.delete(oldest)
    }
  }
}

export function getCachedStreetNodeMedia(
  roomId: string,
  destId: string,
  nodeId: string
): {
  sdUrl: string
  hdUrl: string | null
  tileTemplate?: string | null
  tileCols?: number | null
  tileRows?: number | null
} | null {
  const streetNodeMediaCache = getStreetNodeMediaCacheMap()
  const key = `${roomId}:${destId}:${nodeId}`
  const hit = streetNodeMediaCache.get(key)
  if (!hit) return null
  if (Date.now() > hit.expiresAt) {
    streetNodeMediaCache.delete(key)
    return null
  }
  return {
    sdUrl: hit.sdUrl,
    hdUrl: hit.hdUrl,
    tileTemplate: hit.tileTemplate || null,
    tileCols: hit.tileCols ?? null,
    tileRows: hit.tileRows ?? null,
  }
}

export async function resolveRoomDestination(
  sb: any,
  room: StoredGeoRoom,
  destId: string,
  curatedMap?: Map<string, GeoDestination>
): Promise<GeoDestination | null> {
  const dyn = room.room_config?.dynamicDestinations?.[destId]
  if (dyn) return dyn
  if (curatedMap) return curatedMap.get(destId) || null
  const byId = await loadAllGeoDestinationsMap(sb)
  return byId.get(destId) || null
}

export async function withRoomLock<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
  const roomLocks = getRoomLocksMap()
  const key = String(roomId || '').trim() || 'global'
  const prev = roomLocks.get(key) || Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>(resolve => {
    release = resolve
  })
  const queued = prev.then(() => gate, () => gate)
  roomLocks.set(key, queued)
  await prev.catch(() => undefined)
  try {
    return await fn()
  } finally {
    release()
    if (roomLocks.get(key) === queued) {
      roomLocks.delete(key)
    }
  }
}

export function getPlayedRoundIndices(
  room: StoredGeoRoom,
  me?: GeoRoomParticipantState | null
): number[] {
  const isGlobalRace = room.mode === 'corrida_global'
  const isSurvival = room.mode === 'sobrevivencia'
  if (isGlobalRace) {
    return Object.keys(me?.roundSubmissions || {})
      .map(Number)
      .filter(n => Number.isInteger(n) && n >= 0)
      .sort((a, b) => a - b)
  }
  if (isSurvival) {
    const subIndices = Object.keys(me?.roundSubmissions || {})
      .map(Number)
      .filter(n => Number.isInteger(n) && n >= 0)
      .sort((a, b) => a - b)
    if (subIndices.length > 0) {
      return subIndices
    }
    const maxPlayedIdx = Math.min(
      Math.max(0, room.rounds_payload.length - 1),
      Math.max(0, room.current_round)
    )
    return Array.from({ length: maxPlayedIdx + 1 }, (_, i) => i)
  }
  const len = Math.max(0, Math.min(room.round_count, room.rounds_payload.length))
  return Array.from({ length: len }, (_, i) => i)
}

export function computeMaxPossibleScore(
  room: StoredGeoRoom,
  roundIndices: number[]
): number {
  if (roundIndices.length === 0) return 5000
  return roundIndices.reduce((acc, idx) => {
    const ev = room.rounds_payload[idx]?.eventId
    const mult = getGeoEventScoreMultiplier(ev, room.room_config?.eventEffects)
    return acc + Math.round(5000 * mult)
  }, 0)
}

export function computePlayedSummaryRoundsAndMax(params: {
  room: StoredGeoRoom
  me: GeoRoomParticipantState | null
  participants: GeoRoomParticipantState[]
}): { summaryRoundKeys: number[]; maxPossibleScore: number } {
  const { room, me, participants } = params
  const isGlobalRace = room.mode === 'corrida_global'
  const isUnlimited = Boolean(room.room_config?.unlimitedRounds)
  const maxIdx = Math.max(-1, room.rounds_payload.length - 1)

  const mySubmitted = Object.keys(me?.roundSubmissions || {})
    .map(Number)
    .filter(n => Number.isInteger(n) && n >= 0 && n <= maxIdx)
    .sort((a, b) => a - b)

  const anySubmittedSet = new Set<number>()
  for (const p of participants) {
    for (const k of Object.keys(p.roundSubmissions || {})) {
      const n = Number(k)
      if (Number.isInteger(n) && n >= 0 && n <= maxIdx) {
        anySubmittedSet.add(n)
      }
    }
  }
  const anySubmitted = Array.from(anySubmittedSet).sort((a, b) => a - b)

  let summaryRoundKeys: number[]
  if (isGlobalRace || isUnlimited) {
    summaryRoundKeys = mySubmitted.length > 0 ? mySubmitted : anySubmitted
  } else if (anySubmitted.length > 0) {
    const lastIdx = Math.min(maxIdx, Math.max(room.current_round, anySubmitted[anySubmitted.length - 1]))
    summaryRoundKeys = Array.from({ length: lastIdx + 1 }, (_, i) => i)
  } else {
    summaryRoundKeys = []
  }

  const maxPossibleScore =
    summaryRoundKeys.length > 0
      ? summaryRoundKeys.reduce((acc, idx) => {
          const ev = room.rounds_payload[idx]?.eventId
          const mult = getGeoEventScoreMultiplier(ev, room.room_config?.eventEffects)
          return acc + Math.round(5000 * mult)
        }, 0)
      : Math.max(5000, (isGlobalRace || isUnlimited ? 1 : Math.max(1, room.round_count)) * 5000)

  return { summaryRoundKeys, maxPossibleScore }
}

export function computeTurmaStandings(
  participants: GeoRoomParticipantState[]
): Array<{ turma: string; totalScore: number; avgScore: number; members: number }> {
  const byKey = new Map<string, { turma: string; totalScore: number; members: number }>()
  for (const p of participants) {
    if (p.isBot) continue
    const label = String(p.turma || '').trim() || 'Sem turma'
    const key = normalizeTurmaText(label) || 'sem_turma'
    const prev = byKey.get(key)
    if (prev) {
      prev.totalScore += Number(p.totalScore || 0)
      prev.members += 1
    } else {
      byKey.set(key, { turma: label, totalScore: Number(p.totalScore || 0), members: 1 })
    }
  }
  return Array.from(byKey.values())
    .map(item => ({
      ...item,
      avgScore: Math.round(item.totalScore / Math.max(1, item.members)),
    }))
    .sort((a, b) => b.avgScore - a.avgScore || b.totalScore - a.totalScore)
}

export async function resolveGeoRoomLockKey(sb: any, roomIdOrCode: string): Promise<string | null> {
  const clean = String(roomIdOrCode || '').trim()
  if (!clean) return null
  if (UUID_RE.test(clean)) return clean
  const room = await loadGeoRoom(sb, clean)
  return room?.id || null
}

export function sanitizeDestinationForClient(params: {
  destination: GeoDestination
  roundIndex: number
  eventId: GeoEventId | null
  mode: GeoModeId
  roomId?: string
  stepPlayerId?: string
  geoScope?: GeoScopeSelection | null
  allowStreetWalk?: boolean
  roundDurationSec?: number
  stepState?: {
    currentImageUrl: string
    currentImageHdUrl?: string | null
    currentTileTemplate?: string | null
    currentTileCols?: number | null
    currentTileRows?: number | null
    prevUrl: string | null
    nextUrl: string | null
    isPanorama360: boolean
    headingDeg: number | null
    stepCount: number
  } | null
}): GeoDestinationClient {
  const modeDef = GEOGUESS_MODES.find(m => m.id === params.mode) || GEOGUESS_MODES[0]
  const resolvedScope = resolveGeoScopeConfig(params.geoScope, modeDef.mapScope)
  const useHistorical = Boolean(modeDef.isHistoricalMode && params.destination.imageHistoricalUrl)
  const slot: 'primary' | 'historical' = useHistorical ? 'historical' : 'primary'
  const isDyn = params.destination.id.startsWith('inf_')
  const stepIdx = params.stepState?.stepCount ?? 0
  const tileTpl = params.stepState
    ? params.stepState.currentTileTemplate ||
      (params.stepState.stepCount === 0 ? params.destination.tileTemplate : null)
    : params.destination.tileTemplate
  const tileCols = params.stepState
    ? params.stepState.currentTileCols ??
      (params.stepState.stepCount === 0 ? params.destination.tileCols : null)
    : params.destination.tileCols
  const tileRows = params.stepState
    ? params.stepState.currentTileRows ??
      (params.stepState.stepCount === 0 ? params.destination.tileRows : null)
    : params.destination.tileRows
  const tileGrid =
    tileTpl && tileCols && tileRows ? { cols: tileCols, rows: tileRows } : null
  const hasHdImage = Boolean(
    tileGrid ||
      (params.stepState ? params.stepState.currentImageHdUrl : params.destination.imageHdUrl) ||
      (params.destination.sourceProvider === 'panoramax' &&
        params.destination.panoramaxItemUrl &&
        !params.stepState?.stepCount)
  )
  const isContinentalExp = params.eventId === 'expedicao_continental'
  const hasTimedClues =
    params.eventId === 'sinal_intermitente' || params.eventId === 'chefao_geografico'
  const isPanoClient = params.stepState
    ? params.stepState.isPanorama360
    : Boolean(params.destination.isPanorama360)
  return {
    roundIndex: params.roundIndex,
    mediaToken: createGeoMediaToken(
      params.destination.id,
      slot,
      isDyn ? params.roomId : undefined,
      isDyn ? stepIdx : undefined,
      undefined,
      isDyn && params.stepPlayerId ? params.stepPlayerId : undefined
    ),
    hasHdImage,
    tileGrid,
    hasSecondaryImage: Boolean(params.destination.imageSecondaryUrl),
    hasHistoricalImage: Boolean(params.destination.imageHistoricalUrl),
    historicalYear: params.destination.imageHistoricalYear ?? null,
    difficulty: params.destination.difficulty,
    eventId: params.eventId,
    mapScope: resolvedScope.mapScope,
    isMysteryZoom: Boolean(modeDef.isMysteryZoom),
    isHistoricalMode: useHistorical,
    isAerialMode: Boolean(modeDef.isAerialMode),
    isPanorama360: isPanoClient,
    fitMode: isPanoClient ? 'cover' : modeDef.isMysteryZoom || useHistorical ? 'cover' : 'contain',
    headingDeg: params.stepState ? params.stepState.headingDeg : (params.destination.headingDeg ?? null),
    sourceProvider: params.destination.sourceProvider || 'curated',
    hasPrevStep: Boolean(params.stepState ? params.stepState.prevUrl : params.destination.streetPrevUrl),
    hasNextStep: Boolean(params.stepState ? params.stepState.nextUrl : params.destination.streetNextUrl),
    stepIndex: stepIdx,
    maxSteps: 10,
    allowStreetWalk: params.allowStreetWalk !== false,
    scopeBounds: resolvedScope.bounds,
    scopeLabel: resolvedScope.scopeLabel,
    eventContinent: isContinentalExp ? params.destination.continent : null,
    eventContinentBounds: isContinentalExp ? CONTINENT_BOUNDS[params.destination.continent] : null,
    eventTimedClues: hasTimedClues
      ? buildProgressiveEventClues(
          params.destination,
          params.eventId as 'sinal_intermitente' | 'chefao_geografico',
          params.roundDurationSec ?? 60
        )
      : null,
  }
}

// ── Destinations CRUD (Seed + DB + fallback JSON) ───────────────────────────

function rowToDestination(row: any): GeoDestination {
  return {
    id: String(row.id),
    name: String(row.name || ''),
    city: String(row.city || ''),
    stateRegion: row.state_region || row.stateRegion || undefined,
    country: String(row.country || ''),
    countryCode: String(row.country_code || row.countryCode || 'BR').toUpperCase(),
    continent: (row.continent || 'América do Sul') as GeoContinent,
    lat: Number(row.lat || 0),
    lng: Number(row.lng || 0),
    difficulty: (row.difficulty || 'medium') as GeoDifficulty,
    segments: Array.isArray(row.segments) ? row.segments : ['ef1', 'ef2', 'em'],
    categories: Array.isArray(row.categories) ? row.categories : [],
    disciplines: Array.isArray(row.disciplines) ? row.disciplines : ['geografia'],
    biome: String(row.biome || ''),
    climate: String(row.climate || ''),
    languageName: String(row.language_name || row.languageName || ''),
    currencyName: String(row.currency_name || row.currencyName || ''),
    curiosity: String(row.curiosity || ''),
    culturalFact: String(row.cultural_fact || row.culturalFact || ''),
    historicalFact: String(row.historical_fact || row.historicalFact || ''),
    environmentalFact: String(row.environmental_fact || row.environmentalFact || ''),
    signClueOriginal: String(row.sign_clue_original || row.signClueOriginal || ''),
    signClueTranslated: String(row.sign_clue_translated || row.signClueTranslated || ''),
    imageUrl: String(row.image_url || row.imageUrl || ''),
    imageSecondaryUrl: row.image_secondary_url ?? row.imageSecondaryUrl ?? null,
    imageHistoricalUrl: row.image_historical_url ?? row.imageHistoricalUrl ?? null,
    imageHistoricalYear: row.image_historical_year ?? row.imageHistoricalYear ?? null,
    imageAttribution: String(row.image_attribution || row.imageAttribution || 'Wikimedia Commons'),
    imageLicense: String(row.image_license || row.imageLicense || 'CC / Public Domain'),
    imageSourceUrl: String(row.image_source_url || row.imageSourceUrl || ''),
    approvalStatus: (row.approval_status || row.approvalStatus || 'approved') as 'approved' | 'pending_ai' | 'rejected',
    isActive: row.is_active !== false && row.isActive !== false,
    createdBy: String(row.created_by || row.createdBy || 'seed'),
    timesPlayed: Number(row.times_played ?? row.timesPlayed ?? 0),
    avgErrorKm: Number(row.avg_error_km ?? row.avgErrorKm ?? 0),
  }
}

type DestinationsCacheEntry = {
  data: GeoDestination[]
  byId: Map<string, GeoDestination>
  expiresAt: number
}
let destinationsCache: DestinationsCacheEntry | null = null
let destinationsInFlight: Promise<DestinationsCacheEntry> | null = null
const DESTINATIONS_CACHE_TTL_MS = 5 * 60_000

const RECENT_DEALT_LIMIT = 180
const RECENT_ZONE_LIMIT = 40
const RECENT_URL_LIMIT = 120
const RECENT_COLLECTION_LIMIT = 80
const RECENT_COUNTRY_LIMIT = 25
const RECENT_DEALT_MAX_PLAYERS = 500

interface RecentGeoHistory {
  ids: string[]
  zones: string[]
  urlHashes: string[]
  collections: string[]
  countries: string[]
}

const gRecentGeo = globalThis as unknown as {
  __impactoGeoRecentHistory?: Map<string, RecentGeoHistory>
}
function getRecentHistoryStore(): Map<string, RecentGeoHistory> {
  if (!gRecentGeo.__impactoGeoRecentHistory) {
    gRecentGeo.__impactoGeoRecentHistory = new Map()
  }
  return gRecentGeo.__impactoGeoRecentHistory
}

const recentDealtByPlayer = new Map<string, string[]>()

function mergeLru(a: string[], b: string[], limit: number): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const item of [...a, ...b]) {
    const clean = String(item || '').trim()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= limit) break
  }
  return out
}

function getCombinedRecentIds(playerId: string | null | undefined, passportRecent?: string[]): string[] {
  const mem = playerId ? recentDealtByPlayer.get(playerId) || [] : []
  const db = Array.isArray(passportRecent) ? passportRecent : []
  return mergeLru(mem, db, RECENT_DEALT_LIMIT)
}

function getCombinedRecentGeoHistory(
  playerId: string | null | undefined,
  stats?: GeoPassportData['stats'] | null
): RecentGeoHistory {
  const store = getRecentHistoryStore()
  const mem = playerId ? store.get(playerId) : undefined
  return {
    ids: getCombinedRecentIds(playerId, stats?.recentDestinationIds),
    zones: mergeLru(mem?.zones || [], stats?.recentInfiniteZones || [], RECENT_ZONE_LIMIT),
    urlHashes: mergeLru(mem?.urlHashes || [], stats?.recentInfiniteUrls || [], RECENT_URL_LIMIT),
    collections: mergeLru(mem?.collections || [], stats?.recentInfiniteCollections || [], RECENT_COLLECTION_LIMIT),
    countries: mergeLru(mem?.countries || [], stats?.recentCountryCodes || [], RECENT_COUNTRY_LIMIT),
  }
}

function recordRecentDealtIds(playerId: string | null | undefined, ids: string[]): void {
  if (!playerId || !ids.length) return
  const prev = recentDealtByPlayer.get(playerId) || []
  const next = mergeLru(ids, prev, RECENT_DEALT_LIMIT)
  recentDealtByPlayer.delete(playerId)
  recentDealtByPlayer.set(playerId, next)
  if (recentDealtByPlayer.size > RECENT_DEALT_MAX_PLAYERS) {
    const oldestKey = recentDealtByPlayer.keys().next().value
    if (oldestKey) recentDealtByPlayer.delete(oldestKey)
  }
}

function extractHistoryFromDestinations(dests: GeoDestination[]): RecentGeoHistory {
  const ids: string[] = []
  const zones: string[] = []
  const urlHashes: string[] = []
  const collections: string[] = []
  const countries: string[] = []
  for (const d of dests) {
    if (!d) continue
    if (d.id && !d.id.startsWith('inf_')) ids.push(d.id)
    if (d.infiniteZoneId) zones.push(d.infiniteZoneId)
    if (d.imageUrl && d.id.startsWith('inf_')) urlHashes.push(hashGeoSpotUrl(d.imageUrl))
    if (d.panoramaxCollectionId) collections.push(d.panoramaxCollectionId)
    if (d.countryCode) countries.push(d.countryCode.toUpperCase())
  }
  return { ids, zones, urlHashes, collections, countries }
}

function applyHistoryToPassportStats(stats: GeoPassportData['stats'], delta: RecentGeoHistory): void {
  if (delta.ids.length > 0) {
    stats.recentDestinationIds = mergeLru(delta.ids, stats.recentDestinationIds || [], RECENT_DEALT_LIMIT)
  }
  if (delta.zones.length > 0) {
    stats.recentInfiniteZones = mergeLru(delta.zones, stats.recentInfiniteZones || [], RECENT_ZONE_LIMIT)
  }
  if (delta.urlHashes.length > 0) {
    stats.recentInfiniteUrls = mergeLru(delta.urlHashes, stats.recentInfiniteUrls || [], RECENT_URL_LIMIT)
  }
  if (delta.collections.length > 0) {
    stats.recentInfiniteCollections = mergeLru(delta.collections, stats.recentInfiniteCollections || [], RECENT_COLLECTION_LIMIT)
  }
  if (delta.countries.length > 0) {
    stats.recentCountryCodes = mergeLru(delta.countries, stats.recentCountryCodes || [], RECENT_COUNTRY_LIMIT)
  }
}

function recordDealtHistoryForPlayer(
  sb: any,
  playerId: string | null | undefined,
  dests: GeoDestination[],
  opts?: { persistAsync?: boolean }
): void {
  if (!playerId || !dests.length) return
  const delta = extractHistoryFromDestinations(dests)
  if (delta.ids.length > 0) {
    recordRecentDealtIds(playerId, delta.ids)
  }
  const store = getRecentHistoryStore()
  const prev = store.get(playerId) || { ids: [], zones: [], urlHashes: [], collections: [], countries: [] }
  const merged: RecentGeoHistory = {
    ids: mergeLru(delta.ids, prev.ids, RECENT_DEALT_LIMIT),
    zones: mergeLru(delta.zones, prev.zones, RECENT_ZONE_LIMIT),
    urlHashes: mergeLru(delta.urlHashes, prev.urlHashes, RECENT_URL_LIMIT),
    collections: mergeLru(delta.collections, prev.collections, RECENT_COLLECTION_LIMIT),
    countries: mergeLru(delta.countries, prev.countries, RECENT_COUNTRY_LIMIT),
  }
  store.delete(playerId)
  store.set(playerId, merged)
  if (store.size > RECENT_DEALT_MAX_PLAYERS) {
    const oldestKey = store.keys().next().value
    if (oldestKey) store.delete(oldestKey)
  }

  if (opts?.persistAsync) {
    void loadGeoPassport(sb, playerId)
      .then(async pp => {
        applyHistoryToPassportStats(pp.stats, delta)
        await saveGeoPassport(sb, playerId, pp)
      })
      .catch(() => {})
  }
}

async function loadDestinationsEntry(sb = getAdminClient()): Promise<DestinationsCacheEntry> {
  if (destinationsCache && Date.now() < destinationsCache.expiresAt) {
    return destinationsCache
  }
  if (destinationsInFlight) {
    return destinationsInFlight
  }

  destinationsInFlight = (async () => {
    const byId = new Map<string, GeoDestination>()
    const seedById = new Map<string, GeoDestination>()
    for (const s of GEOGUESS_DESTINATIONS_SEED) {
      byId.set(s.id, s)
      seedById.set(s.id, s)
    }

    const mergeWithSeedCategories = (dest: GeoDestination): GeoDestination => {
      const seed = seedById.get(dest.id)
      if (!seed) return dest
      return {
        ...dest,
        categories: Array.from(new Set([...seed.categories, ...dest.categories])),
      }
    }

    const [tableRes, cfgRes] = await Promise.all([
      isGeoTableAvailable('play_geoguess_destinations')
        ? sb
            .from('play_geoguess_destinations')
            .select('*')
            .limit(5000)
            .then((r: any) => {
              if (r?.error) markGeoTableMissing('play_geoguess_destinations', r.error)
              return r
            }, () => ({ data: null, error: true }))
        : Promise.resolve({ data: null, error: true }),
      sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', CUSTOM_DESTS_KEY)
        .maybeSingle()
        .then((r: any) => r, () => ({ data: null })),
    ])

    if (!tableRes?.error && Array.isArray(tableRes?.data)) {
      for (const row of tableRes.data) {
        const d = rowToDestination(row)
        if (d.id) byId.set(d.id, mergeWithSeedCategories(d))
      }
    }

    const list = Array.isArray(cfgRes?.data?.valor) ? cfgRes.data.valor : []
    for (const raw of list) {
      const d = rowToDestination(raw)
      if (d.id) byId.set(d.id, mergeWithSeedCategories(d))
    }

    const entry: DestinationsCacheEntry = {
      data: Array.from(byId.values()),
      byId,
      expiresAt: Date.now() + DESTINATIONS_CACHE_TTL_MS,
    }
    destinationsCache = entry
    return entry
  })().finally(() => {
    destinationsInFlight = null
  })

  return destinationsInFlight
}

export async function loadAllGeoDestinations(sb = getAdminClient()): Promise<GeoDestination[]> {
  const entry = await loadDestinationsEntry(sb)
  return entry.data
}

export async function loadAllGeoDestinationsMap(
  sb = getAdminClient()
): Promise<Map<string, GeoDestination>> {
  const entry = await loadDestinationsEntry(sb)
  return entry.byId
}

export async function upsertGeoDestination(sb: any, dest: GeoDestination): Promise<GeoDestination> {
  const dbRow = {
    id: dest.id,
    name: dest.name,
    city: dest.city,
    state_region: dest.stateRegion || '',
    country: dest.country,
    country_code: dest.countryCode.toUpperCase(),
    continent: dest.continent,
    lat: dest.lat,
    lng: dest.lng,
    difficulty: dest.difficulty,
    segments: dest.segments,
    categories: dest.categories,
    disciplines: dest.disciplines,
    biome: dest.biome,
    climate: dest.climate,
    language_name: dest.languageName,
    currency_name: dest.currencyName,
    curiosity: dest.curiosity,
    cultural_fact: dest.culturalFact,
    historical_fact: dest.historicalFact,
    environmental_fact: dest.environmentalFact,
    sign_clue_original: dest.signClueOriginal,
    sign_clue_translated: dest.signClueTranslated,
    image_url: dest.imageUrl,
    image_secondary_url: dest.imageSecondaryUrl || null,
    image_historical_url: dest.imageHistoricalUrl || null,
    image_historical_year: dest.imageHistoricalYear ?? null,
    image_attribution: dest.imageAttribution,
    image_license: dest.imageLicense,
    image_source_url: dest.imageSourceUrl,
    approval_status: dest.approvalStatus || 'approved',
    is_active: dest.isActive !== false,
    created_by: dest.createdBy || 'admin',
    updated_at: new Date().toISOString(),
  }

  let tableErr: any = true
  if (isGeoTableAvailable('play_geoguess_destinations')) {
    const res = await sb.from('play_geoguess_destinations').upsert(dbRow, { onConflict: 'id' })
    tableErr = res?.error || null
    if (tableErr) markGeoTableMissing('play_geoguess_destinations', tableErr)
  }
  if (tableErr) {
    // Fallback in configuracoes
    const { data: cfg } = await sb.from('configuracoes').select('valor').eq('chave', CUSTOM_DESTS_KEY).maybeSingle()
    const list: GeoDestination[] = Array.isArray(cfg?.valor) ? cfg.valor.map(rowToDestination) : []
    const filtered = list.filter(x => x.id !== dest.id)
    filtered.push(dest)
    await sb.from('configuracoes').upsert(
      { chave: CUSTOM_DESTS_KEY, valor: filtered, updated_at: new Date().toISOString() },
      { onConflict: 'chave' }
    )
  }
  destinationsCache = null
  return dest
}

export async function deleteGeoDestination(sb: any, id: string): Promise<void> {
  destinationsCache = null
  if (isGeoTableAvailable('play_geoguess_destinations')) {
    await sb.from('play_geoguess_destinations').delete().eq('id', id).then((r: any) => {
      if (r?.error) markGeoTableMissing('play_geoguess_destinations', r.error)
    }, () => undefined)
  }
  try {
    const { data: cfg } = await sb.from('configuracoes').select('valor').eq('chave', CUSTOM_DESTS_KEY).maybeSingle()
    const list: GeoDestination[] = Array.isArray(cfg?.valor) ? cfg.valor.map(rowToDestination) : []
    const next = list.filter(x => x.id !== id)
    if (next.length !== list.length) {
      await sb.from('configuracoes').upsert(
        { chave: CUSTOM_DESTS_KEY, valor: next, updated_at: new Date().toISOString() },
        { onConflict: 'chave' }
      )
    }
  } catch {}
}

// ── Passport & Stats ────────────────────────────────────────────────────────

export function createEmptyGeoPassport(): GeoPassportData {
  return {
    geoXp: 0,
    discoveredDestinations: [],
    discoveredCountries: [],
    discoveredMonuments: [],
    completedContinents: [],
    soloMedals: {},
    stats: {
      matchesPlayed: 0,
      wins: 0,
      perfectGuesses: 0,
      countriesHit: 0,
      citiesHit: 0,
      avgErrorKm: 0,
      bestErrorKm: null,
      bestScore: 0,
      continentComboBest: 0,
      dailyStreak: 0,
      lastDailyKey: null,
      recentDestinationIds: [],
      recentInfiniteZones: [],
      recentInfiniteUrls: [],
      recentInfiniteCollections: [],
      recentCountryCodes: [],
    },
  }
}

const PASSPORT_CACHE_TTL_MS = 5 * 60_000
const PASSPORT_CACHE_MAX = 300
const passportCache = new Map<string, { data: GeoPassportData; expiresAt: number }>()

function setPassportCache(playerId: string, data: GeoPassportData): void {
  if (!playerId) return
  passportCache.delete(playerId)
  passportCache.set(playerId, { data, expiresAt: Date.now() + PASSPORT_CACHE_TTL_MS })
  if (passportCache.size > PASSPORT_CACHE_MAX) {
    const oldestKey = passportCache.keys().next().value
    if (oldestKey) passportCache.delete(oldestKey)
  }
}

export function pruneStaleStreetGraphs(room: StoredGeoRoom): boolean {
  const graphs = room.room_config?.streetGraphs
  if (!graphs || typeof graphs !== 'object') return false
  const keys = Object.keys(graphs)
  if (keys.length === 0) return false

  const keepDestIds = new Set<string>()
  const payload = Array.isArray(room.rounds_payload) ? room.rounds_payload : []
  if (room.mode === 'corrida_global') {
    const activeHumans = (room.room_config?.participants || []).filter(
      p => !p.isBot && !p.hasLeft && !p.raceFinishedAt
    )
    if (activeHumans.length === 0) {
      const cur = payload[room.current_round]?.destinationId
      if (cur) keepDestIds.add(cur)
    } else {
      for (const p of activeHumans) {
        const idx = Math.max(0, p.currentRoundIndex ?? 0)
        const cur = payload[idx]?.destinationId
        const nxt = payload[idx + 1]?.destinationId
        if (cur) keepDestIds.add(cur)
        if (nxt) keepDestIds.add(nxt)
      }
    }
  } else {
    const cur = payload[room.current_round]?.destinationId
    if (cur) keepDestIds.add(cur)
  }

  let pruned = false
  for (const k of keys) {
    if (!keepDestIds.has(k)) {
      delete graphs[k]
      pruned = true
    }
  }
  return pruned
}

export async function loadGeoPassport(sb: any, playerId: string): Promise<GeoPassportData> {
  const cached = passportCache.get(playerId)
  if (cached && Date.now() < cached.expiresAt) {
    return cached.data
  }
  if (isGeoTableAvailable('play_geoguess_passport')) {
    try {
      const { data, error } = await sb
        .from('play_geoguess_passport')
        .select('*')
        .eq('player_id', playerId)
        .maybeSingle()
      if (error) {
        markGeoTableMissing('play_geoguess_passport', error)
      } else if (data) {
        const rawStats = data.stats && typeof data.stats === 'object' ? (data.stats as Record<string, any>) : {}
        const soloMedals: Record<string, GeoSoloMedalRecord> =
          rawStats.soloMedals && typeof rawStats.soloMedals === 'object'
            ? reconcileSoloMedals(rawStats.soloMedals)
            : {}
        const { soloMedals: _omit, ...cleanStats } = rawStats
        const passport: GeoPassportData = {
          geoXp: Number(data.geo_xp || 0),
          discoveredDestinations: Array.isArray(data.discovered_destinations) ? data.discovered_destinations : [],
          discoveredCountries: Array.isArray(data.discovered_countries) ? data.discovered_countries : [],
          discoveredMonuments: Array.isArray(data.discovered_monuments) ? data.discovered_monuments : [],
          completedContinents: Array.isArray(data.completed_continents) ? data.completed_continents : [],
          soloMedals,
          stats: {
            ...createEmptyGeoPassport().stats,
            ...cleanStats,
          },
        }
        passport.stats.bestErrorKm = reconcilePassportBestErrorKm(passport)
        setPassportCache(playerId, passport)
        return passport
      }
    } catch {}
  }

  try {
    const { data: cfg } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `geoguess_passport_${playerId}`)
      .maybeSingle()
    if (cfg?.valor && typeof cfg.valor === 'object') {
      const d = cfg.valor as any
      const soloMedals =
        d.soloMedals && typeof d.soloMedals === 'object'
          ? reconcileSoloMedals(d.soloMedals)
          : d.stats?.soloMedals && typeof d.stats.soloMedals === 'object'
            ? reconcileSoloMedals(d.stats.soloMedals)
            : {}
      const passport: GeoPassportData = {
        ...createEmptyGeoPassport(),
        ...d,
        soloMedals,
        stats: {
          ...createEmptyGeoPassport().stats,
          ...(d.stats || {}),
        },
      }
      passport.stats.bestErrorKm = reconcilePassportBestErrorKm(passport)
      setPassportCache(playerId, passport)
      return passport
    }
  } catch {}

  return createEmptyGeoPassport()
}

export async function saveGeoPassport(
  sb: any,
  playerId: string,
  passport: GeoPassportData,
  careerConfig?: Partial<GeoCareerProgressionConfig> | null
): Promise<void> {
  setPassportCache(playerId, passport)
  const rankTitle = evaluateGeoCareerProgress(passport, careerConfig).rank.title
  const statsWithMedals = {
    ...passport.stats,
    soloMedals: passport.soloMedals || {},
  }
  let tableErr: any = true
  if (isGeoTableAvailable('play_geoguess_passport')) {
    const res = await sb.from('play_geoguess_passport').upsert(
      {
        player_id: playerId,
        geo_xp: passport.geoXp,
        discovered_destinations: passport.discoveredDestinations,
        discovered_countries: passport.discoveredCountries,
        discovered_monuments: passport.discoveredMonuments,
        completed_continents: passport.completedContinents,
        stats: statsWithMedals,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'player_id' }
    )
    tableErr = res?.error || null
    if (tableErr) markGeoTableMissing('play_geoguess_passport', tableErr)
  }
  if (tableErr) {
    await sb.from('configuracoes').upsert(
      {
        chave: `geoguess_passport_${playerId}`,
        valor: { ...passport, stats: statsWithMedals, soloMedals: passport.soloMedals || {} },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' }
    )
  }

  const { data: profRoleRow } = await sb
    .from('play_profiles')
    .select('role')
    .eq('player_id', playerId)
    .maybeSingle()
    .then((r: any) => r, () => ({ data: null }))
  const isStaffProfile = Boolean(profRoleRow && profRoleRow.role !== 'student')

  if (isStaffProfile) {
    await sb
      .from('play_profiles')
      .update({ geo_explorer_xp: 0 })
      .eq('player_id', playerId)
      .then(() => undefined, () => undefined)
  } else {
    await sb
      .from('play_profiles')
      .update({ geo_explorer_xp: passport.geoXp, geo_explorer_title: rankTitle })
      .eq('player_id', playerId)
      .then(() => undefined, () => undefined)
  }
}

export interface PlayerGeoStatsSnapshot {
  matchesPlayed: number
  wins: number
  losses: number
  xpEarned: number
  coinsEarned: number
  countriesCount: number
  perfectGuesses: number
  bestScore: number
  avgErrorKm: number
  bestErrorKm: number | null
  geoXp: number
  explorerTitle: string
  extraStats: Record<string, any>
}

export function createEmptyGeoStats(): PlayerGeoStatsSnapshot {
  return {
    matchesPlayed: 0,
    wins: 0,
    losses: 0,
    xpEarned: 0,
    coinsEarned: 0,
    countriesCount: 0,
    perfectGuesses: 0,
    bestScore: 0,
    avgErrorKm: 0,
    bestErrorKm: null,
    geoXp: 0,
    explorerTitle: 'Viajante Iniciante',
    extraStats: {},
  }
}

export async function getPlayerGeoStats(sb: any, playerId: string): Promise<PlayerGeoStatsSnapshot> {
  try {
    const { data, error } = await sb
      .from('play_player_game_stats')
      .select('*')
      .eq('player_id', playerId)
      .eq('game_id', 'geoguess')
      .maybeSingle()
    if (!error && data) {
      const extra = data.extra_stats && typeof data.extra_stats === 'object' ? data.extra_stats : {}
      const geoXp = Number(extra.geoXp || 0)
      return {
        matchesPlayed: Number(data.matches_played || 0),
        wins: Number(data.wins || 0),
        losses: Number(data.losses || 0),
        xpEarned: Number(data.xp_earned || 0),
        coinsEarned: Number(data.coins_earned || 0),
        countriesCount: Number(extra.countriesCount || 0),
        perfectGuesses: Number(extra.perfectGuesses || 0),
        bestScore: Number(data.best_score || 0),
        avgErrorKm: Number(extra.avgErrorKm || 0),
        bestErrorKm: extra.bestErrorKm ?? null,
        geoXp,
        explorerTitle: String(extra.explorerTitle || getGeoRankByXp(geoXp).rank.title),
        extraStats: extra,
      }
    }
  } catch {}

  try {
    const { data: cfg } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `geoguess_player_stats_${playerId}`)
      .maybeSingle()
    if (cfg?.valor?.stats) {
      const s = cfg.valor.stats
      const extra = s.extra_stats && typeof s.extra_stats === 'object' ? s.extra_stats : {}
      const geoXp = Number(extra.geoXp || 0)
      return {
        matchesPlayed: Number(s.matches_played || 0),
        wins: Number(s.wins || 0),
        losses: Number(s.losses || 0),
        xpEarned: Number(s.xp_earned || 0),
        coinsEarned: Number(s.coins_earned || 0),
        countriesCount: Number(extra.countriesCount || 0),
        perfectGuesses: Number(extra.perfectGuesses || 0),
        bestScore: Number(s.best_score || 0),
        avgErrorKm: Number(extra.avgErrorKm || 0),
        bestErrorKm: extra.bestErrorKm ?? null,
        geoXp,
        explorerTitle: String(extra.explorerTitle || getGeoRankByXp(geoXp).rank.title),
        extraStats: extra,
      }
    }
  } catch {}

  return createEmptyGeoStats()
}

export async function loadAllGeoStatsMap(sb: any): Promise<Map<string, PlayerGeoStatsSnapshot>> {
  const map = new Map<string, PlayerGeoStatsSnapshot>()
  try {
    const { data, error } = await sb
      .from('play_player_game_stats')
      .select('*')
      .eq('game_id', 'geoguess')
      .limit(1000)
    if (!error && Array.isArray(data)) {
      for (const row of data) {
        if (!row?.player_id) continue
        const extra = row.extra_stats && typeof row.extra_stats === 'object' ? row.extra_stats : {}
        const geoXp = Number(extra.geoXp || 0)
        map.set(String(row.player_id), {
          matchesPlayed: Number(row.matches_played || 0),
          wins: Number(row.wins || 0),
          losses: Number(row.losses || 0),
          xpEarned: Number(row.xp_earned || 0),
          coinsEarned: Number(row.coins_earned || 0),
          countriesCount: Number(extra.countriesCount || 0),
          perfectGuesses: Number(extra.perfectGuesses || 0),
          bestScore: Number(row.best_score || 0),
          avgErrorKm: Number(extra.avgErrorKm || 0),
          bestErrorKm: extra.bestErrorKm ?? null,
          geoXp,
          explorerTitle: String(extra.explorerTitle || getGeoRankByXp(geoXp).rank.title),
          extraStats: extra,
        })
      }
    }
  } catch {}

  try {
    const { data: cfgRows } = await sb
      .from('configuracoes')
      .select('chave, valor')
      .like('chave', 'geoguess_player_stats_%')
      .limit(1000)
    for (const r of cfgRows || []) {
      const pid = String(r.chave || '').replace('geoguess_player_stats_', '')
      if (!pid || map.has(pid)) continue
      const s = r.valor?.stats
      if (!s) continue
      const extra = s.extra_stats && typeof s.extra_stats === 'object' ? s.extra_stats : {}
      const geoXp = Number(extra.geoXp || 0)
      map.set(pid, {
        matchesPlayed: Number(s.matches_played || 0),
        wins: Number(s.wins || 0),
        losses: Number(s.losses || 0),
        xpEarned: Number(s.xp_earned || 0),
        coinsEarned: Number(s.coins_earned || 0),
        countriesCount: Number(extra.countriesCount || 0),
        perfectGuesses: Number(extra.perfectGuesses || 0),
        bestScore: Number(s.best_score || 0),
        avgErrorKm: Number(extra.avgErrorKm || 0),
        bestErrorKm: extra.bestErrorKm ?? null,
        geoXp,
        explorerTitle: String(extra.explorerTitle || getGeoRankByXp(geoXp).rank.title),
        extraStats: extra,
      })
    }
  } catch {}

  return map
}

export async function loadGeoCosmeticsSafe(sb: any, playerId: string, profile?: any): Promise<{
  cosmetics: GeoCosmeticsSelection
  unlockedCosmetics: string[]
}> {
  if (profile?.selected_geo_cosmetics && Array.isArray(profile?.geo_unlocked_cosmetics)) {
    return {
      cosmetics: { ...DEFAULT_GEO_COSMETICS, ...profile.selected_geo_cosmetics },
      unlockedCosmetics: Array.from(new Set([...Object.values(DEFAULT_GEO_COSMETICS), ...profile.geo_unlocked_cosmetics.map(String)])),
    }
  }

  try {
    const { data: cfg } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', `geoguess_cosmetics_${playerId}`)
      .maybeSingle()
    if (cfg?.valor && typeof cfg.valor === 'object') {
      const v = cfg.valor as any
      return {
        cosmetics: { ...DEFAULT_GEO_COSMETICS, ...(v.cosmetics || {}) },
        unlockedCosmetics: Array.isArray(v.unlockedCosmetics)
          ? Array.from(new Set([...Object.values(DEFAULT_GEO_COSMETICS), ...v.unlockedCosmetics.map(String)]))
          : Object.values(DEFAULT_GEO_COSMETICS),
      }
    }
  } catch {}

  return {
    cosmetics: { ...DEFAULT_GEO_COSMETICS },
    unlockedCosmetics: Object.values(DEFAULT_GEO_COSMETICS),
  }
}

export async function saveGeoCosmeticsSafe(
  sb: any,
  playerId: string,
  cosmetics: GeoCosmeticsSelection,
  unlockedCosmetics: string[]
): Promise<void> {
  const { error } = await sb
    .from('play_profiles')
    .update({
      selected_geo_cosmetics: cosmetics,
      geo_unlocked_cosmetics: unlockedCosmetics,
    })
    .eq('player_id', playerId)
  if (error) {
    await sb.from('configuracoes').upsert(
      {
        chave: `geoguess_cosmetics_${playerId}`,
        valor: { cosmetics, unlockedCosmetics },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' }
    )
  }
}

export async function loadGeoRecentMatchesSafe(sb: any, playerId: string | null, limit = 60): Promise<any[]> {
  if (isGeoTableAvailable('play_geoguess_match_players')) {
    try {
      let q = sb
        .from('play_geoguess_match_players')
        .select('*')
        .order('joined_at', { ascending: false })
        .limit(limit)
      if (playerId) q = q.eq('player_id', playerId)
      const { data, error } = await q
      if (error) {
        markGeoTableMissing('play_geoguess_match_players', error)
      } else if (Array.isArray(data) && data.length > 0) {
        return data
      }
    } catch {}
  }

  try {
    if (playerId) {
      const { data: cfg } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', `geoguess_player_stats_${playerId}`)
        .maybeSingle()
      if (Array.isArray(cfg?.valor?.recentMatches)) return cfg.valor.recentMatches.slice(0, limit)
    } else {
      const { data: rows } = await sb
        .from('configuracoes')
        .select('valor')
        .like('chave', 'geoguess_player_stats_%')
        .limit(80)
      const all: any[] = []
      for (const r of rows || []) {
        if (Array.isArray(r.valor?.recentMatches)) all.push(...r.valor.recentMatches)
      }
      return all
        .sort((a, b) => new Date(b.joined_at || b.finished_at || 0).getTime() - new Date(a.joined_at || a.finished_at || 0).getTime())
        .slice(0, limit)
    }
  } catch {}
  return []
}

// ── Rooms & Authoritative Round Engine ──────────────────────────────────────

export interface GeoRoomParticipantState {
  playerId: string
  playerName: string
  turma: string
  serie: string
  team: string | null
  avatarUrl: string
  markerId: string
  effectId: string
  isBot: boolean
  isHost: boolean
  energy: number
  totalScore: number
  eliminatedRound: number | null
  currentRoundIndex?: number
  lastSeenAt?: string | null
  awaySince?: string | null
  hasLeft?: boolean
  leftAt?: string | null
  leftReason?: 'eliminated_left' | 'voluntary_left' | null
  finalizedAt?: string | null
  raceClockStartedAt?: string | null
  raceEndsAt?: string | null
  racePauseStartedAt?: string | null
  racePausedTotalMs?: number
  raceFinishedAt?: string | null
  powersUsedCount: Record<string, number>
  activeRoundPowers: Record<string, any>
  roundSubmissions: Record<string, {
    lat: number | null
    lng: number | null
    secondLat?: number | null
    secondLng?: number | null
    distanceKm: number
    roundScore: number
    hitCountry: boolean
    hitCity: boolean
    moments: GeoMomentId[]
    shieldUsed?: boolean
    secondChanceUsed?: boolean
    timedOut?: boolean
    lockedAt: string
  }>
}

export interface StoredGeoRoom {
  id: string
  code: string
  host_player_id: string
  host_name: string
  host_role: 'student' | 'teacher' | 'admin'
  mode: GeoModeId
  title: string
  turma_nome: string
  serie_nome: string
  segment: 'all' | GeoSegment
  is_private: boolean
  allow_bots: boolean
  bot_difficulty: GeoDifficulty
  max_players: number
  round_count: number
  round_duration_sec: number
  status: 'waiting' | 'starting' | 'playing' | 'revealing' | 'finished'
  current_round: number
  round_started_at: string | null
  rounds_payload: Array<{
    roundIndex: number
    destinationId: string
    eventId: GeoEventId | null
  }>
  room_config: GeoRoomConfig & {
    participants?: GeoRoomParticipantState[]
    coopMessages?: Array<{ id: string; playerId: string; playerName: string; team: string; text: string; ts: number }>
  }
  tournament_id?: string | null
  started_at?: string | null
  ended_at?: string | null
  created_at: string
}

async function readRoomIndex(sb: any): Promise<GeoRoomIndexEntry[]> {
  const cached = gGeoStore.__impactoGeoRoomIndexCache
  if (cached && Date.now() < cached.expiresAt) {
    return cached.rows
  }
  try {
    const { data } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', ROOM_INDEX_KEY)
      .maybeSingle()
    const rows = Array.isArray(data?.valor) ? (data.valor as GeoRoomIndexEntry[]) : []
    gGeoStore.__impactoGeoRoomIndexCache = {
      rows,
      expiresAt: Date.now() + ROOM_INDEX_CACHE_TTL_MS,
    }
    return rows
  } catch {
    return []
  }
}

async function upsertRoomIndexEntry(sb: any, room: StoredGeoRoom): Promise<void> {
  await withRoomLock(ROOM_INDEX_LOCK_KEY, async () => {
    const nowMs = Date.now()
    const cutoff = nowMs - 48 * 60 * 60 * 1000
    const existing = await readRoomIndex(sb)
    const entry = toRoomIndexEntry(room)
    const filtered = existing.filter(e => {
      if (!e || e.id === room.id) return false
      if (e.status !== 'finished') return true
      const refMs = new Date(e.ended_at || e.created_at || 0).getTime()
      return Number.isFinite(refMs) && refMs >= cutoff
    })
    const next = [entry, ...filtered].slice(0, 120)
    gGeoStore.__impactoGeoRoomIndexCache = {
      rows: next,
      expiresAt: Date.now() + ROOM_INDEX_CACHE_TTL_MS,
    }
    await sb.from('configuracoes').upsert(
      { chave: ROOM_INDEX_KEY, valor: next, updated_at: new Date().toISOString() },
      { onConflict: 'chave' }
    )
  })
}

async function readLegacyVirtualRooms(sb: any): Promise<StoredGeoRoom[]> {
  const cached = gGeoStore.__impactoGeoLegacyVirtualCache
  if (cached && Date.now() < cached.expiresAt) {
    return cached.rows
  }
  try {
    const { data } = await sb.from('configuracoes').select('valor').eq('chave', VIRTUAL_ROOMS_KEY).maybeSingle()
    const rows = Array.isArray(data?.valor) ? (data.valor as StoredGeoRoom[]) : []
    gGeoStore.__impactoGeoLegacyVirtualCache = {
      rows,
      expiresAt: Date.now() + LEGACY_VIRTUAL_CACHE_TTL_MS,
    }
    return rows
  } catch {
    return []
  }
}

async function loadRoomsByIdsFromConfig(sb: any, ids: string[]): Promise<StoredGeoRoom[]> {
  const cleanIds = Array.from(new Set(ids.filter(Boolean)))
  if (cleanIds.length === 0) return []
  const keys = cleanIds.map(id => `${ROOM_KEY_PREFIX}${id}`)
  try {
    const { data: rows } = await sb
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', keys)
    const out: StoredGeoRoom[] = []
    for (const row of rows || []) {
      const r = row?.valor as StoredGeoRoom | undefined
      if (r?.id) {
        setRoomHotCache(r)
        out.push(r)
      }
    }
    return out
  } catch {
    return []
  }
}

function buildGeoRoomDbRow(room: StoredGeoRoom) {
  return {
    id: room.id,
    code: room.code,
    host_player_id: room.host_player_id,
    host_name: room.host_name,
    host_role: room.host_role,
    mode: room.mode,
    title: room.title,
    turma_nome: room.turma_nome,
    serie_nome: room.serie_nome,
    segment: room.segment,
    is_private: room.is_private,
    allow_bots: room.allow_bots,
    bot_difficulty: room.bot_difficulty,
    max_players: room.max_players,
    round_count: room.round_count,
    round_duration_sec: room.round_duration_sec,
    status: room.status,
    current_round: room.current_round,
    round_started_at: room.round_started_at,
    rounds_payload: room.rounds_payload,
    room_config: room.room_config,
    tournament_id: room.tournament_id || null,
    started_at: room.started_at || null,
    ended_at: room.ended_at || null,
    created_at: room.created_at,
  }
}

export async function saveGeoRoom(
  sb: any,
  room: StoredGeoRoom,
  opts?: { skipRevBump?: boolean }
): Promise<StoredGeoRoom> {
  if (!room.room_config) {
    room.room_config = { mode: room.mode, segment: room.segment }
  }
  if (!opts?.skipRevBump) {
    room.room_config.stateRev = Number(room.room_config.stateRev || 0) + 1
  }
  // Drop bulky streetGraphs once a room is finished so stored records stay tiny (~12 KB vs ~140 KB)
  if (room.status === 'finished' && room.room_config?.streetGraphs) {
    delete room.room_config.streetGraphs
  }

  if (UUID_RE.test(room.id) && isGeoTableAvailable('play_geoguess_rooms')) {
    const { error } = await sb
      .from('play_geoguess_rooms')
      .upsert(buildGeoRoomDbRow(room), { onConflict: 'id' })
    if (!error) {
      setRoomHotCache(room)
      return room
    }
    markGeoTableMissing('play_geoguess_rooms', error)
  }

  const nextSig = buildRoomIndexSig(room)
  const prevCached = getRoomHotCache().get(room.id)
  const indexChanged = !prevCached || prevCached.indexSig !== nextSig
  const nowIso = new Date().toISOString()

  const roomUpsert = sb.from('configuracoes').upsert(
    { chave: `${ROOM_KEY_PREFIX}${room.id}`, valor: room, updated_at: nowIso },
    { onConflict: 'chave' }
  )

  const mustSyncIndex =
    indexChanged &&
    (!prevCached || room.status === 'waiting' || room.status === 'finished')

  if (mustSyncIndex) {
    await Promise.all([roomUpsert, upsertRoomIndexEntry(sb, room)])
  } else {
    await roomUpsert
    if (indexChanged) {
      void upsertRoomIndexEntry(sb, room).catch(() => undefined)
    }
  }

  setRoomHotCache(room, nextSig)
  return room
}

export async function mutateGeoRoomAtomic<T>(
  sb: any,
  roomId: string,
  mutator: (room: StoredGeoRoom) => Promise<{ dirty: boolean; result: T }> | { dirty: boolean; result: T },
  opts?: { maxAttempts?: number }
): Promise<{ room: StoredGeoRoom | null; result: T | null }> {
  const maxAttempts = Math.max(1, opts?.maxAttempts ?? 4)
  return withRoomLock(roomId, async () => {
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const fresh = await loadGeoRoom(sb, roomId)
      if (!fresh) return { room: null, result: null }
      if (!fresh.room_config) {
        fresh.room_config = { mode: fresh.mode, segment: fresh.segment }
      }
      const expectedRev = Number(fresh.room_config.stateRev || 0)
      const out = await mutator(fresh)
      if (!out.dirty) {
        return { room: fresh, result: out.result }
      }
      fresh.room_config.stateRev = expectedRev + 1
      if (fresh.status === 'finished' && fresh.room_config?.streetGraphs) {
        delete fresh.room_config.streetGraphs
      }

      if (UUID_RE.test(fresh.id) && expectedRev > 0 && isGeoTableAvailable('play_geoguess_rooms')) {
        const { data, error } = await sb
          .from('play_geoguess_rooms')
          .update(buildGeoRoomDbRow(fresh))
          .eq('id', fresh.id)
          .eq('room_config->>stateRev', String(expectedRev))
          .select('id')
        if (error) {
          await saveGeoRoom(sb, fresh, { skipRevBump: true })
          return { room: fresh, result: out.result }
        }
        if (Array.isArray(data) && data.length > 0) {
          setRoomHotCache(fresh)
          return { room: fresh, result: out.result }
        }
        // Optimistic concurrency conflict (another serverless instance updated stateRev) — backoff & retry
        const jitterMs = 15 + Math.floor(Math.random() * 25)
        await new Promise(resolve => setTimeout(resolve, jitterMs))
        continue
      }

      await saveGeoRoom(sb, fresh, { skipRevBump: true })
      return { room: fresh, result: out.result }
    }

    // Final best-effort attempt after maxAttempts CAS conflicts
    const latest = await loadGeoRoom(sb, roomId)
    if (!latest) return { room: null, result: null }
    if (!latest.room_config) {
      latest.room_config = { mode: latest.mode, segment: latest.segment }
    }
    const finalOut = await mutator(latest)
    if (finalOut.dirty) {
      await saveGeoRoom(sb, latest)
    }
    return { room: latest, result: finalOut.result }
  })
}

export async function loadGeoRoom(
  sb: any,
  roomIdOrCode: string,
  opts?: { allowHotCacheMs?: number }
): Promise<StoredGeoRoom | null> {
  const clean = String(roomIdOrCode || '').trim()
  if (!clean) return null
  const isUuid = UUID_RE.test(clean)
  const hotTtl = Number(opts?.allowHotCacheMs || 0)

  if (hotTtl > 0) {
    const hotId = isUuid ? clean : getRoomCodeToIdMap().get(clean.toUpperCase())
    if (hotId) {
      const hit = getRoomHotCache().get(hotId)
      if (hit && Date.now() - hit.updatedAt <= hotTtl) {
        return structuredClone(hit.room)
      }
    }
  }

  if (isGeoTableAvailable('play_geoguess_rooms')) {
    try {
      if (isUuid) {
        const { data, error } = await sb.from('play_geoguess_rooms').select('*').eq('id', clean).maybeSingle()
        if (error) {
          markGeoTableMissing('play_geoguess_rooms', error)
        } else if (data) {
          setRoomHotCache(data as StoredGeoRoom)
          return data as StoredGeoRoom
        }
      } else {
        const { data: rows, error } = await sb
          .from('play_geoguess_rooms')
          .select('*')
          .eq('code', clean.toUpperCase())
          .order('created_at', { ascending: false })
          .limit(5)
        if (error) {
          markGeoTableMissing('play_geoguess_rooms', error)
        } else if (Array.isArray(rows) && rows.length > 0) {
          const activeMatch = rows.find((r: any) => r.status !== 'finished')
          const picked = (activeMatch || rows[0]) as StoredGeoRoom
          setRoomHotCache(picked)
          return picked
        }
      }
    } catch {}
  }

  if (isUuid) {
    try {
      const { data } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', `${ROOM_KEY_PREFIX}${clean}`)
        .maybeSingle()
      if (data?.valor && (data.valor as StoredGeoRoom).id) {
        const r = data.valor as StoredGeoRoom
        setRoomHotCache(r)
        return r
      }
    } catch {}
  } else {
    const codeUpper = clean.toUpperCase()
    const mappedId = getRoomCodeToIdMap().get(codeUpper)
    if (mappedId) {
      try {
        const { data } = await sb
          .from('configuracoes')
          .select('valor')
          .eq('chave', `${ROOM_KEY_PREFIX}${mappedId}`)
          .maybeSingle()
        const r = data?.valor as StoredGeoRoom | undefined
        if (r?.id && String(r.code || '').toUpperCase() === codeUpper) {
          setRoomHotCache(r)
          return r
        }
      } catch {}
    }

    const idx = await readRoomIndex(sb)
    const matches = idx.filter(e => String(e?.code || '').toUpperCase() === codeUpper)
    if (matches.length > 0) {
      const picked = matches.find(e => e.status !== 'finished') || matches[0]
      try {
        const { data } = await sb
          .from('configuracoes')
          .select('valor')
          .eq('chave', `${ROOM_KEY_PREFIX}${picked.id}`)
          .maybeSingle()
        if (data?.valor && (data.valor as StoredGeoRoom).id) {
          const r = data.valor as StoredGeoRoom
          setRoomHotCache(r)
          return r
        }
      } catch {}
    }
  }

  // Legacy fallback for rooms created before per-room key migration
  const legacyList = await readLegacyVirtualRooms(sb)
  const legacyHit =
    legacyList.find(r => r.id === clean || String(r.code || '').toUpperCase() === clean.toUpperCase()) || null
  if (legacyHit) {
    setRoomHotCache(legacyHit)
  }
  return legacyHit
}

export async function pruneExpiredGeoRooms(
  sb: any,
  candidateRooms: StoredGeoRoom[],
  nowMs = Date.now()
): Promise<StoredGeoRoom[]> {
  const activeRooms: StoredGeoRoom[] = []
  const dbDirty: StoredGeoRoom[] = []
  const fallbackDirty: StoredGeoRoom[] = []
  const justClosed: StoredGeoRoom[] = []

  for (const r of candidateRooms) {
    if (!r) continue
    if (r.status === 'finished') continue
    const rec = reconcileGeoRoomState(r, nowMs)
    if (
      rec.shouldClose &&
      rec.reason === 'race_expired' &&
      (r.room_config?.raceClockStartedAt ||
        (r.room_config?.participants || []).some(p => !p.isBot && Boolean(p.raceClockStartedAt || p.raceFinishedAt)))
    ) {
      const endMs = r.room_config?.raceEndsAt
        ? new Date(r.room_config.raceEndsAt).getTime()
        : nowMs
      try {
        if (r.room_config) r.room_config.botsSimulatedToEnd = true
        await advanceGlobalRaceBots(sb, r, Math.max(nowMs, endMs))
      } catch {}
    }
    if (rec.shouldClose && hasUnresolvedSurvivalBotMatch(r)) {
      const anySub = (r.room_config?.participants || []).some(
        p => Object.keys(p.roundSubmissions || {}).length > 0
      )
      if (anySub) {
        try {
          await advanceSurvivalBots(sb, r, nowMs, { fastForward: true, allowFinished: true })
        } catch {}
      }
    }
    if (rec.mutated || rec.shouldClose) {
      if (UUID_RE.test(r.id) && isGeoTableAvailable('play_geoguess_rooms')) {
        dbDirty.push(r)
      } else {
        fallbackDirty.push(r)
      }
    }
    if (rec.shouldClose) {
      justClosed.push(r)
    } else {
      activeRooms.push(r)
    }
  }

  if (dbDirty.length > 0) {
    await Promise.all(
      dbDirty.map(room =>
        sb
          .from('play_geoguess_rooms')
          .update({
            status: room.status,
            ended_at: room.ended_at || null,
            host_player_id: room.host_player_id,
            host_name: room.host_name,
            host_role: room.host_role,
            rounds_payload: room.rounds_payload,
            room_config: room.room_config,
          })
          .eq('id', room.id)
          .then((r: any) => {
            if (r?.error) markGeoTableMissing('play_geoguess_rooms', r.error)
          }, () => undefined)
      )
    )
  }

  if (fallbackDirty.length > 0) {
    await Promise.all(fallbackDirty.map(room => saveGeoRoom(sb, room).catch(() => undefined)))
  }

  if (justClosed.length > 0) {
    for (const closedRoom of justClosed) {
      if (!closedRoom.started_at) continue
      const anySub = (closedRoom.room_config?.participants || []).some(
        p => Object.keys(p.roundSubmissions || {}).length > 0
      )
      if (!anySub) continue
      try {
        await finalizePendingGeoParticipants(sb, closedRoom)
      } catch {}
    }
  }

  return activeRooms
}

export async function cleanupHostPriorRooms(
  sb: any,
  hostPlayerId: string,
  isSoloMode: boolean,
  isStaff: boolean,
  nowMs = Date.now()
): Promise<void> {
  if (!hostPlayerId) return
  const nowIso = new Date(nowMs).toISOString()
  const candidates: StoredGeoRoom[] = []
  const seen = new Set<string>()

  if (isGeoTableAvailable('play_geoguess_rooms')) {
    try {
      const { data, error } = await sb
        .from('play_geoguess_rooms')
        .select('*')
        .eq('host_player_id', hostPlayerId)
        .in('status', ['waiting', 'playing', 'revealing'])
        .limit(20)
      if (error) {
        markGeoTableMissing('play_geoguess_rooms', error)
      } else if (Array.isArray(data)) {
        for (const r of data as StoredGeoRoom[]) {
          candidates.push(r)
          seen.add(r.id)
        }
      }
    } catch {}
  }

  try {
    const idx = await readRoomIndex(sb)
    const hostActiveIds = idx
      .filter(e => e && e.host_player_id === hostPlayerId && e.status !== 'finished' && !seen.has(e.id))
      .map(e => e.id)
    if (hostActiveIds.length > 0) {
      const loaded = await loadRoomsByIdsFromConfig(sb, hostActiveIds)
      for (const r of loaded) {
        if (r.status !== 'finished' && !seen.has(r.id)) {
          candidates.push(r)
          seen.add(r.id)
        }
      }
    }
  } catch {}

  if (candidates.length === 0) return

  const dirtyDb: StoredGeoRoom[] = []
  const dirtyFallback: StoredGeoRoom[] = []

  for (const r of candidates) {
    const isLobby = isGeoLobbyRoom(r)
    let mutated = false

    if (isSoloMode && !isLobby) {
      r.status = 'finished'
      r.ended_at = r.ended_at || nowIso
      if (!r.room_config) r.room_config = { mode: r.mode, segment: r.segment }
      r.room_config.closedReason = 'superseded_solo'
      mutated = true
    } else if (!isSoloMode && !isStaff && isLobby && r.status === 'waiting') {
      const res = applyParticipantLeave(r, { playerId: hostPlayerId, isStaff: false }, nowMs)
      mutated = res.mutated
    }

    if (mutated) {
      if (UUID_RE.test(r.id) && isGeoTableAvailable('play_geoguess_rooms')) dirtyDb.push(r)
      else dirtyFallback.push(r)
    }
  }

  if (dirtyDb.length > 0) {
    await Promise.all(
      dirtyDb.map(room =>
        sb
          .from('play_geoguess_rooms')
          .update({
            status: room.status,
            ended_at: room.ended_at || null,
            host_player_id: room.host_player_id,
            host_name: room.host_name,
            host_role: room.host_role,
            room_config: room.room_config,
          })
          .eq('id', room.id)
          .then((r: any) => {
            if (r?.error) markGeoTableMissing('play_geoguess_rooms', r.error)
          }, () => undefined)
      )
    )
  }

  if (dirtyFallback.length > 0) {
    await Promise.all(dirtyFallback.map(room => saveGeoRoom(sb, room).catch(() => undefined)))
  }
}

export async function loadActiveGeoRoomsSnapshot(sb: any): Promise<StoredGeoRoom[]> {
  if (!isGeoTableAvailable('play_geoguess_rooms')) return []
  try {
    const { data, error } = await sb
      .from('play_geoguess_rooms')
      .select('*')
      .in('status', ['waiting', 'playing', 'revealing'])
      .order('created_at', { ascending: false })
      .limit(60)
    if (error) {
      markGeoTableMissing('play_geoguess_rooms', error)
      return []
    }
    return Array.isArray(data) ? (data as StoredGeoRoom[]) : []
  } catch {
    return []
  }
}

export async function listVisibleGeoRooms(
  sb: any,
  actor: { playerId: string; isStaff?: boolean; turma?: string },
  opts?: { prefetchedActiveRooms?: StoredGeoRoom[] }
): Promise<any[]> {
  const nowMs = Date.now()
  const byId = new Map<string, StoredGeoRoom>()

  if (opts?.prefetchedActiveRooms) {
    for (const r of opts.prefetchedActiveRooms) {
      if (r?.id && r.status !== 'finished') byId.set(r.id, r)
    }
  } else if (isGeoTableAvailable('play_geoguess_rooms')) {
    const active = await loadActiveGeoRoomsSnapshot(sb)
    for (const r of active) {
      if (r?.id && r.status !== 'finished') byId.set(r.id, r)
    }
  }

  const idx = await readRoomIndex(sb)
  const activeIdxIds = idx
    .filter(e => e && e.status !== 'finished' && !byId.has(e.id))
    .slice(0, 50)
    .map(e => e.id)
  if (activeIdxIds.length > 0) {
    const loaded = await loadRoomsByIdsFromConfig(sb, activeIdxIds)
    for (const r of loaded) {
      if (r.status !== 'finished' && !byId.has(r.id)) byId.set(r.id, r)
    }
  }

  // Only inspect legacy monolithic blob if index has no entries at all
  if (idx.length === 0 && byId.size === 0) {
    const legacy = await readLegacyVirtualRooms(sb)
    for (const r of legacy) {
      if (r.status !== 'finished' && !byId.has(r.id)) byId.set(r.id, r)
    }
  }

  const freshRooms = await pruneExpiredGeoRooms(sb, Array.from(byId.values()), nowMs)

  return freshRooms
    .filter(r => isGeoRoomVisibleInLobby(r, actor, nowMs))
    .map(r => {
      const parts = r.room_config?.participants || []
      const activeHumans = parts.filter(p => !p.isBot && !p.hasLeft)
      const humanCount = activeHumans.length
      const botCount = parts.filter(p => p.isBot).length
      const scopeLabel =
        r.room_config?.geoScope?.type === 'world' &&
        Array.isArray(r.room_config?.allowedContinents) &&
        r.room_config.allowedContinents.length > 1
          ? r.room_config.allowedContinents
              .map(c => CONTINENT_META[c]?.short || c)
              .join(' · ')
          : r.room_config?.geoScope?.label || null
      const isParticipant = activeHumans.some(p => p.playerId === actor.playerId)
      const isHost = r.host_player_id === actor.playerId
      return {
        id: r.id,
        code: r.code,
        host_player_id: r.host_player_id,
        host_name: r.host_name,
        mode: r.mode,
        title: r.title,
        turma_nome: r.turma_nome,
        segment: r.segment,
        is_private: r.is_private,
        isPrivate: r.is_private,
        status: r.status,
        round_count: r.round_count,
        round_duration_sec: r.round_duration_sec,
        current_round: r.current_round,
        playerCount: humanCount,
        humanCount,
        botCount,
        totalParticipants: humanCount + botCount,
        isParticipant,
        isHost,
        lastActivityAt: r.room_config?.lastActivityAt || r.created_at,
        teamFormat: r.room_config?.teamFormat || null,
        teamSize: r.room_config?.teamSize || null,
        maxPlayers: r.max_players,
        openHumanCapacity: Boolean(r.room_config?.openHumanCapacity),
        unlimitedRounds: Boolean(r.room_config?.unlimitedRounds),
        totalTimeSec: r.room_config?.totalTimeSec ?? null,
        noRoundTimer: Boolean(r.room_config?.noRoundTimer),
        geoScopeLabel: scopeLabel,
        isInvited:
          r.room_config?.invitedPlayerId === actor.playerId ||
          Boolean(
            Array.isArray(r.room_config?.rematchParticipantIds) &&
              r.room_config.rematchParticipantIds.includes(actor.playerId)
          ),
        isRematch: Boolean(r.room_config?.rematchSourceRoomId),
        rematchCount: Number(r.room_config?.rematchCount || 0),
        created_at: r.created_at,
      }
    })
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
}

export function buildBalancedBotParticipants(params: {
  humans: GeoRoomParticipantState[]
  desiredBotCount: number
  mode?: GeoModeId | string
  teamFormat?: GeoTeamFormat | null
  teamSize?: number | null
  supportsTeams?: boolean
  seed: string
}): GeoRoomParticipantState[] {
  const safeCount = Math.max(0, Math.min(15, Math.round(params.desiredBotCount)))
  if (safeCount === 0) return []
  const bots = getGeoBots(safeCount, params.seed)
  let blueCount = params.humans.filter(p => p.team === 'Equipe Azul').length
  let amberCount = params.humans.filter(p => p.team === 'Equipe Âmbar').length
  const useTeams = params.mode
    ? roomUsesTeams(params.mode, params.teamFormat)
    : Boolean(params.supportsTeams && params.teamFormat !== 'ffa' && params.teamFormat !== '1v1')

  return bots.map(b => {
    let team: string | null = null
    if (useTeams) {
      if (params.teamSize && blueCount >= params.teamSize && amberCount < params.teamSize) {
        team = 'Equipe Âmbar'
        amberCount += 1
      } else if (params.teamSize && amberCount >= params.teamSize && blueCount < params.teamSize) {
        team = 'Equipe Azul'
        blueCount += 1
      } else if (blueCount <= amberCount) {
        team = 'Equipe Azul'
        blueCount += 1
      } else {
        team = 'Equipe Âmbar'
        amberCount += 1
      }
    }
    return {
      playerId: b.id,
      playerName: b.name,
      turma: b.turma,
      serie: '',
      team,
      avatarUrl: b.avatarUrl,
      markerId: b.markerId,
      effectId: b.effectId,
      isBot: true,
      isHost: false,
      energy: 0,
      totalScore: 0,
      eliminatedRound: null,
      currentRoundIndex: 0,
      powersUsedCount: {},
      activeRoundPowers: {},
      roundSubmissions: {},
    }
  })
}

export async function createGeoRoom(params: {
  sb: any
  host: {
    playerId: string
    displayName: string
    role: 'student' | 'teacher' | 'admin'
    turma?: string
    serie?: string
    avatarUrl?: string
    geoCosmetics?: GeoCosmeticsSelection
  }
  mode: GeoModeId
  title?: string
  segment?: 'all' | GeoSegment
  roundCount?: number
  roundDurationSec?: number
  isPrivate?: boolean
  allowBots?: boolean
  botCount?: number
  botDifficulty?: GeoDifficulty
  allowedContinents?: GeoContinent[]
  selectedDestinationIds?: string[]
  excludeDestinationIds?: string[]
  allowedTurmas?: string[]
  invitedPlayerId?: string | null
  invitedPlayerName?: string | null
  hostPreferredTeam?: 'Equipe Azul' | 'Equipe Âmbar' | null
  rematchSourceRoomId?: string | null
  rematchCount?: number
  rematchParticipantIds?: string[]
  rematchPreviousTeams?: Record<string, 'Equipe Azul' | 'Equipe Âmbar'>
  powersEnabled?: boolean
  allowedPowers?: GeoPowerId[]
  powerEffects?: GeoPowerEffectsConfig
  eventsEnabled?: boolean
  allowedEvents?: GeoEventId[]
  schoolAllowedEvents?: GeoEventId[]
  eventEffects?: GeoEventEffectsConfig
  teacherThemeLabel?: string | null
  autoStart?: boolean
  isLobbyRoom?: boolean
  hostParticipates?: boolean
  useInfiniteEngine?: boolean
  allowStreetWalk?: boolean
  geoScope?: GeoScopeSelection | null
  teamFormat?: GeoTeamFormat | null
  teamSize?: number | null
  openHumanCapacity?: boolean
  unlimitedRounds?: boolean
  totalTimeSec?: number | null
  noRoundTimer?: boolean
  cfg?: ImpactoPlayConfig
}): Promise<StoredGeoRoom> {
  const modeDef = GEOGUESS_MODES.find(m => m.id === params.mode) || GEOGUESS_MODES[0]
  const isStaffHost = params.host.role !== 'student'
  const hostParticipates =
    typeof params.hostParticipates === 'boolean'
      ? params.hostParticipates
      : true
  const canTryInfiniteEarly =
    Boolean(params.useInfiniteEngine) &&
    params.mode !== 'desafio_diario' &&
    !modeDef.useCuratedOnly &&
    !(params.selectedDestinationIds && params.selectedDestinationIds.length > 0)
  const [cfg, allDests, passport, earlyUsageSummary] = await Promise.all([
    params.cfg ? Promise.resolve(params.cfg) : getImpactoPlayConfig(),
    loadAllGeoDestinations(params.sb),
    hostParticipates
      ? loadGeoPassport(params.sb, params.host.playerId)
      : Promise.resolve(createEmptyGeoPassport()),
    canTryInfiniteEarly ? getGeoApiUsageSummary(params.sb) : Promise.resolve(null),
  ])
  const dailyKey = params.mode === 'desafio_diario' ? getTodayDateKeyBr() : null
  const isDaily = params.mode === 'desafio_diario'
  const roomId = crypto.randomUUID()
  const seed = dailyKey ? `daily:${dailyKey}` : `${roomId}:${Date.now()}`

  const isGlobalRace = params.mode === 'corrida_global'
  const isSurvival = params.mode === 'sobrevivencia'
  const isDuel = params.mode === 'duelo_geografico'
  const isWorldBattle = params.mode === 'world_battle'
  const isMultiplayer = Boolean(modeDef.isMultiplayer)
  const effectiveEventEffects = normalizeGeoEventEffects(
    params.eventEffects ?? cfg.rules.geoguessEventEffects
  )
  const effectivePowerEffects = normalizeGeoPowerEffects(
    params.powerEffects ?? cfg.rules.geoguessPowerEffects
  )
  const effectiveSchoolAllowedEvents: GeoEventId[] = Array.isArray(params.schoolAllowedEvents)
    ? params.schoolAllowedEvents
    : cfg.rules.geoguessEventsEnabled
      ? cfg.rules.geoguessAllowedEvents
      : []
  const effectivePowersEnabled = params.powersEnabled === true
  const effectiveEventsEnabled = !isGlobalRace && !isDaily && params.eventsEnabled === true

  // Resolve effective GeoScope (countries, continents, Brazil regions, or world)
  let effectiveScope: GeoScopeSelection | null = isDaily ? null : (params.geoScope || null)
  if (!effectiveScope && params.mode === 'brasil_explorer') {
    effectiveScope = { type: 'country', value: 'BR', label: 'Brasil', countryCode: 'BR' }
  }
  const resolvedScope = resolveGeoScopeConfig(effectiveScope, modeDef.mapScope)
  const targetCountryCode =
    effectiveScope?.type === 'country' && effectiveScope.countryCode
      ? effectiveScope.countryCode.toUpperCase()
      : undefined
  const targetBrazilRegion =
    effectiveScope?.type === 'brazil_region' && effectiveScope.value
      ? effectiveScope.value
      : undefined
  const effectiveAllowedContinents = isDaily
    ? undefined
    : effectiveScope?.type === 'continent' && effectiveScope.value
      ? [effectiveScope.value as GeoContinent]
      : params.allowedContinents
  if (
    effectiveScope?.type === 'world' &&
    Array.isArray(effectiveAllowedContinents) &&
    effectiveAllowedContinents.length > 1
  ) {
    effectiveScope = {
      ...effectiveScope,
      label: effectiveAllowedContinents.map(c => CONTINENT_META[c]?.short || c).join(' · '),
    }
  }
  const effectiveSegment: 'all' | GeoSegment = isDaily ? 'all' : (params.segment || 'all')

  // Normalize team format & capacity rules
  let teamFormat: GeoTeamFormat | null = params.teamFormat || null
  let teamSize: number | null = params.teamSize ? Math.max(2, Math.min(6, Number(params.teamSize))) : null
  let maxPlayers = 40
  let openHumanCapacity = Boolean(params.openHumanCapacity)
  let unlimitedRounds = Boolean(params.unlimitedRounds)
  let noRoundTimer = Boolean(params.noRoundTimer)
  let totalTimeSec: number | null = null

  if (isDuel) {
    teamFormat = '1v1'
    teamSize = null
    maxPlayers = 2
    openHumanCapacity = false
    unlimitedRounds = false
    noRoundTimer = false
  } else if (isWorldBattle) {
    if (!teamFormat) teamFormat = '2v2'
    if (teamFormat === 'ffa') {
      teamSize = null
      maxPlayers = 40
    } else {
      const parsed = Number(String(teamFormat).split('v')[0])
      teamSize = Number.isFinite(parsed) && parsed >= 2 && parsed <= 6 ? parsed : teamSize || 2
      teamFormat = `${teamSize}v${teamSize}` as GeoTeamFormat
      maxPlayers = teamSize * 2
    }
    openHumanCapacity = false
    unlimitedRounds = false
    noRoundTimer = false
  } else if (isSurvival) {
    teamFormat = 'ffa'
    teamSize = null
    openHumanCapacity = true
    maxPlayers = 100
    unlimitedRounds = true
    noRoundTimer = false
  } else if (isGlobalRace) {
    teamFormat = 'ffa'
    teamSize = null
    openHumanCapacity = true
    maxPlayers = 100
    unlimitedRounds = true
    noRoundTimer = true
    totalTimeSec = Math.max(60, Math.min(900, Math.round(Number(params.totalTimeSec || params.roundDurationSec || 180))))
  } else if (modeDef.supportsTeams) {
    // Keep null for open-size Equipe Azul vs Equipe Âmbar in Cooperativo & Interclasses (do NOT coerce to 'ffa')
    teamFormat = params.teamFormat === 'ffa' ? 'ffa' : (params.teamFormat || null)
    maxPlayers = 40
  }

  const roundCount = isDaily
    ? 5
    : isGlobalRace
      ? 12
      : isSurvival
        ? 6
        : Math.max(3, Math.min(10, Number(params.roundCount || modeDef.defaultRounds)))
  const roundDurationSec = isDaily
    ? 60
    : isGlobalRace
      ? totalTimeSec!
      : modeDef.forcedEventId === 'destino_relampago'
        ? Math.min(20, Math.max(15, Number(params.roundDurationSec || 20)))
        : Math.max(15, Math.min(120, Number(params.roundDurationSec || modeDef.defaultDurationSec)))

  const isFamousScope = effectiveScope?.type === 'famous'
  const canUseInfinite =
    !isDaily &&
    !isFamousScope &&
    Boolean(params.useInfiniteEngine) &&
    cfg.rules.geoguessInfiniteModeEnabled !== false &&
    !modeDef.useCuratedOnly &&
    !(params.selectedDestinationIds && params.selectedDestinationIds.length > 0)

  const dynamicDestinations: Record<string, GeoDestination> = {}
  const stepStates: NonNullable<GeoRoomConfig['stepStates']> = {}
  let selectedRounds: Array<{ destination: GeoDestination; eventId: GeoEventId | null }>

  const combinedHistory = getCombinedRecentGeoHistory(params.host.playerId, passport.stats)
  if (canUseInfinite) {
    const usageSummary = earlyUsageSummary || (await getGeoApiUsageSummary(params.sb))
    const targetBrCanon = targetBrazilRegion ? resolveBrazilRegion(targetBrazilRegion) : null
    const rawApprovedPool = allDests.filter(
      d => d.isActive !== false && (d.approvalStatus || 'approved') === 'approved'
    )
    const safeApprovedPool = rawApprovedPool.filter(d => isSafeGeoDestinationPhoto(d))
    const approvedPool = safeApprovedPool.length > 0 ? safeApprovedPool : rawApprovedPool
    const fallbackPool = targetBrazilRegion
      ? approvedPool.filter(d => {
          if (d.countryCode.toUpperCase() !== 'BR') return false
          const dReg = resolveBrazilRegion(d.stateRegion)
          if (targetBrCanon && dReg) return dReg === targetBrCanon
          return String(d.stateRegion || '').toLowerCase().includes(targetBrazilRegion.toLowerCase())
        })
      : targetCountryCode
        ? approvedPool.filter(d => d.countryCode.toUpperCase() === targetCountryCode)
        : modeDef.mapScope === 'brazil'
          ? approvedPool.filter(d => d.countryCode.toUpperCase() === 'BR')
          : approvedPool
    const usageDeltas: Record<string, number> = {}
    selectedRounds = await generateInfiniteMatchDestinations({
      mode: params.mode,
      roundCount,
      allowedContinents: effectiveAllowedContinents,
      targetCountryCode,
      targetBrazilRegion,
      countryBbox: resolvedScope.bbox || undefined,
      excludeDestinationIds: params.excludeDestinationIds,
      recentDestinationIds: combinedHistory.ids,
      recentZoneIds: combinedHistory.zones,
      recentUrlHashes: combinedHistory.urlHashes,
      recentCollectionIds: combinedHistory.collections,
      recentCountryCodes: combinedHistory.countries,
      allowStreetWalk: params.allowStreetWalk !== false,
      fastTimeoutMs: isGlobalRace ? 3400 : 3800,
      providerPref: cfg.rules.geoguessStreetViewProvider || 'auto_free',
      googleMonthlyCap: cfg.rules.geoguessGoogleMonthlyCap ?? 4500,
      currentGoogleMonthCalls: Number(usageSummary.googleMonthCalls || 0),
      eventsEnabled: effectiveEventsEnabled,
      allowedEvents: params.allowedEvents,
      schoolAllowedEvents: effectiveSchoolAllowedEvents,
      eventEffects: effectiveEventEffects,
      isUnlimitedMode: unlimitedRounds,
      fallbackCurated: fallbackPool.length > 0 ? fallbackPool : approvedPool,
      seed,
      onUsage: metric => {
        usageDeltas[metric] = (usageDeltas[metric] || 0) + 1
      },
    })
    selectedRounds.forEach((item, idx) => {
      if (item.destination.id.startsWith('inf_')) {
        dynamicDestinations[item.destination.id] = item.destination
        stepStates[String(idx)] = {
          currentImageUrl: item.destination.imageUrl,
          currentImageHdUrl: item.destination.imageHdUrl || null,
          currentTileTemplate: item.destination.tileTemplate || null,
          currentTileCols: item.destination.tileCols ?? null,
          currentTileRows: item.destination.tileRows ?? null,
          prevUrl: item.destination.streetPrevUrl || null,
          nextUrl: item.destination.streetNextUrl || null,
          isPanorama360: Boolean(item.destination.isPanorama360),
          headingDeg: item.destination.headingDeg ?? null,
          stepCount: 0,
        }
      }
    })
    for (const [m, count] of Object.entries(usageDeltas)) {
      void recordGeoApiUsage(m as any, count)
    }
    recordDealtHistoryForPlayer(
      params.sb,
      hostParticipates ? params.host.playerId : null,
      selectedRounds.map(s => s.destination),
      { persistAsync: hostParticipates }
    )
    warmInfiniteCityFactsInBackground(
      params.sb,
      selectedRounds.slice(0, 3).map(r => r.destination)
    )
  } else {
    selectedRounds = pickDestinationsForMatch({
      allDestinations: allDests,
      mode: params.mode,
      roundCount,
      segment: effectiveSegment,
      allowedContinents: effectiveAllowedContinents,
      targetCountryCode,
      targetBrazilRegion,
      selectedDestinationIds: params.selectedDestinationIds,
      excludeDestinationIds: params.excludeDestinationIds,
      discoveredIds: passport.discoveredDestinations,
      recentIds: combinedHistory.ids,
      recentCountryCodes: combinedHistory.countries,
      eventsEnabled: effectiveEventsEnabled,
      allowedEvents: params.allowedEvents,
      schoolAllowedEvents: effectiveSchoolAllowedEvents,
      eventEffects: effectiveEventEffects,
      isUnlimitedMode: unlimitedRounds,
      isFamousMode: isFamousScope,
      seed,
    })

    const providerPref = cfg.rules.geoguessStreetViewProvider || 'auto_free'
    const googleCap = cfg.rules.geoguessGoogleMonthlyCap ?? 4500
    const needsGoogleCheck =
      providerPref === 'google_capped' && Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim())
    const shouldEnrichCountry2d = Boolean(
      !isDaily &&
        !isFamousScope &&
        targetCountryCode &&
        resolvedScope.bbox &&
        (selectedRounds.length < roundCount ||
          selectedRounds.some(r => r.destination.countryCode.toUpperCase() !== targetCountryCode))
    )

    if (isFamousScope && needsGoogleCheck) {
      const usageSummary = earlyUsageSummary || (await getGeoApiUsageSummary(params.sb))
      let remainingGoogleBudget = Math.max(0, googleCap - Number(usageSummary.googleMonthCalls || 0))
      if (remainingGoogleBudget > 0) {
        const usageDeltas: Record<string, number> = {}
        const enriched = await Promise.all(
          selectedRounds.map(async (item, idx) => {
            if (idx >= remainingGoogleBudget) return item
            const upgraded = await tryEnrichFamousLandmarkWithGoogleSv2d(item.destination, {
              providerPref,
              remainingGoogleBudget: remainingGoogleBudget - idx,
              onUsage: metric => {
                usageDeltas[metric] = (usageDeltas[metric] || 0) + 1
              },
            })
            if (!upgraded) return item
            return { ...item, destination: upgraded }
          })
        )
        selectedRounds = enriched.map(item => {
          if (item.destination.id.startsWith('inf_')) {
            dynamicDestinations[item.destination.id] = item.destination
          }
          return item
        })
        for (const [m, count] of Object.entries(usageDeltas)) {
          void recordGeoApiUsage(m as any, count)
        }
      }
    } else if (shouldEnrichCountry2d && targetCountryCode && resolvedScope.bbox) {
      const exactMatches = selectedRounds.filter(
        r => r.destination.countryCode.toUpperCase() === targetCountryCode
      )
      const missingCount = Math.max(0, roundCount - exactMatches.length)
      if (missingCount > 0) {
        const usageSummary = needsGoogleCheck
          ? earlyUsageSummary || (await getGeoApiUsageSummary(params.sb))
          : null
        const remainingGoogleBudget = usageSummary
          ? Math.max(0, googleCap - Number(usageSummary.googleMonthCalls || 0))
          : 0
        const existingUrls = new Set(exactMatches.map(r => r.destination.imageUrl))
        const firstMatch = exactMatches[0]?.destination
        const usageDeltas: Record<string, number> = {}
        const extra = await enrichNoMove2dSpotsForScope({
          count: missingCount,
          targetCountryCode,
          countryBbox: resolvedScope.bbox,
          countryName: firstMatch?.country || resolvedScope.scopeLabel || targetCountryCode,
          continent: firstMatch?.continent || 'Europa',
          seed: `${seed}:nm2d`,
          existingUrls,
          providerPref,
          remainingGoogleBudget,
          onUsage: metric => {
            usageDeltas[metric] = (usageDeltas[metric] || 0) + 1
          },
        })
        if (extra.destinations.length > 0) {
          const merged = [
            ...exactMatches,
            ...extra.destinations.map(d => ({ destination: d, eventId: null as GeoEventId | null })),
          ].slice(0, roundCount)
          merged.forEach(item => {
            if (item.destination.id.startsWith('inf_')) {
              dynamicDestinations[item.destination.id] = item.destination
            }
          })
          selectedRounds = merged
        }
        for (const [m, count] of Object.entries(usageDeltas)) {
          void recordGeoApiUsage(m as any, count)
        }
      }
    }

    if (params.mode !== 'desafio_diario') {
      recordDealtHistoryForPlayer(
        params.sb,
        params.host.role === 'student' ? params.host.playerId : null,
        selectedRounds.map(s => s.destination),
        { persistAsync: params.host.role === 'student' }
      )
    }
  }

  const isSoloMode = !isMultiplayer && !params.isLobbyRoom
  let pinCode = `S${roomId.slice(0, 7).toUpperCase()}`
  if (!isSoloMode) {
    pinCode = String(Math.floor(100000 + Math.random() * 900000))
    try {
      if (isGeoTableAvailable('play_geoguess_rooms')) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const { data: clash, error: clashErr } = await params.sb
            .from('play_geoguess_rooms')
            .select('id')
            .eq('code', pinCode)
            .neq('status', 'finished')
            .limit(1)
          if (clashErr) {
            markGeoTableMissing('play_geoguess_rooms', clashErr)
            break
          }
          if (!Array.isArray(clash) || clash.length === 0) break
          pinCode = String(Math.floor(100000 + Math.random() * 900000))
        }
      }
      if (!isGeoTableAvailable('play_geoguess_rooms')) {
        const idx = await readRoomIndex(params.sb)
        const usedCodes = new Set(
          idx.filter(e => e.status !== 'finished').map(e => String(e.code || '').toUpperCase())
        )
        for (let attempt = 0; attempt < 5; attempt++) {
          if (!usedCodes.has(pinCode)) break
          pinCode = String(Math.floor(100000 + Math.random() * 900000))
        }
      }
    } catch {}
  }
  const nowIso = new Date().toISOString()
  const participants: GeoRoomParticipantState[] = []
  const hostUsesTeam = roomUsesTeams(params.mode, teamFormat)

  if (hostParticipates) {
    participants.push({
      playerId: params.host.playerId,
      playerName: params.host.displayName,
      turma: isStaffHost ? '' : params.host.turma || '',
      serie: isStaffHost ? '' : params.host.serie || '',
      team: hostUsesTeam ? (params.hostPreferredTeam || 'Equipe Azul') : null,
      avatarUrl: params.host.avatarUrl || '/play/avatars/default-impacto.png',
      markerId: params.host.geoCosmetics?.markerId || 'marker_pin_cyan',
      effectId: params.host.geoCosmetics?.effectId || 'effect_pulse',
      isBot: false,
      isHost: true,
      energy: effectivePowerEffects.startingEnergy,
      totalScore: 0,
      eliminatedRound: null,
      currentRoundIndex: 0,
      lastSeenAt: nowIso,
      awaySince: null,
      hasLeft: false,
      leftAt: null,
      powersUsedCount: {},
      activeRoundPowers: {},
      roundSubmissions: {},
    })
  }

  const desiredBots = 0

  const botParticipants = buildBalancedBotParticipants({
    humans: participants,
    desiredBotCount: desiredBots,
    mode: params.mode,
    teamFormat,
    teamSize,
    supportsTeams: modeDef.supportsTeams,
    seed,
  })
  participants.push(...botParticipants)

  // Always open multiplayer/lobby rooms in waiting state so the Host explicitly starts
  const shouldAutoStart =
    typeof params.autoStart === 'boolean'
      ? params.autoStart && !isMultiplayer && !params.isLobbyRoom
      : isSoloMode

  const effectiveInvitedId = isDuel ? (params.invitedPlayerId || null) : null
  const effectiveInvitedName = isDuel ? (params.invitedPlayerName || null) : null
  const effectiveAllowedTurmas = params.mode === 'interclasses' ? params.allowedTurmas : undefined

  const room: StoredGeoRoom = {
    id: roomId,
    code: pinCode,
    host_player_id: params.host.playerId,
    host_name: params.host.displayName,
    host_role: params.host.role,
    mode: params.mode,
    title:
      String(params.title || '').trim().slice(0, 80) ||
      (dailyKey
        ? `Desafio Diário • ${dailyKey}`
        : effectiveScope && effectiveScope.type !== 'world'
          ? `${effectiveScope.label} · ${params.host.displayName.split(' ')[0]}`
          : effectiveScope?.label && effectiveScope.label !== 'Todo o Mundo'
            ? `${effectiveScope.label} · ${params.host.displayName.split(' ')[0]}`
            : `${modeDef.name} · ${params.host.displayName.split(' ')[0]}`),
    turma_nome: (effectiveAllowedTurmas || []).join(', ') || params.host.turma || '',
    serie_nome: params.host.serie || '',
    segment: effectiveSegment,
    is_private: isSoloMode ? true : Boolean(params.isPrivate) || Boolean(effectiveInvitedId),
    allow_bots: false,
    bot_difficulty: params.botDifficulty || 'medium',
    max_players: maxPlayers,
    round_count: selectedRounds.length,
    round_duration_sec: roundDurationSec,
    status: shouldAutoStart ? 'playing' : 'waiting',
    current_round: 0,
    round_started_at: shouldAutoStart ? nowIso : null,
    rounds_payload: selectedRounds.map((item, idx) => ({
      roundIndex: idx,
      destinationId: item.destination.id,
      eventId: item.eventId,
    })),
    room_config: {
      mode: params.mode,
      segment: effectiveSegment,
      isLobbyRoom: !isSoloMode,
      lastActivityAt: nowIso,
      hostLastSeenAt: nowIso,
      hostAwaySince: null,
      closedReason: null,
      allowedContinents: effectiveAllowedContinents,
      selectedDestinationIds: params.selectedDestinationIds,
      allowedTurmas: effectiveAllowedTurmas,
      invitedPlayerId: effectiveInvitedId,
      invitedPlayerName: effectiveInvitedName,
      rematchSourceRoomId: params.rematchSourceRoomId || null,
      rematchCount: typeof params.rematchCount === 'number' ? params.rematchCount : 0,
      rematchParticipantIds: Array.isArray(params.rematchParticipantIds)
        ? params.rematchParticipantIds
        : undefined,
      rematchPreviousTeams: params.rematchPreviousTeams,
      powersEnabled: effectivePowersEnabled,
      allowedPowers: params.allowedPowers,
      powerEffects: effectivePowerEffects,
      eventsEnabled: effectiveEventsEnabled,
      allowedEvents: params.allowedEvents,
      eventEffects: effectiveEventEffects,
      botCount: 0,
      botDifficulty: params.botDifficulty || 'medium',
      dailyDateKey: dailyKey,
      teacherThemeLabel: params.teacherThemeLabel || null,
      useInfiniteEngine: canUseInfinite,
      allowStreetWalk: canUseInfinite ? params.allowStreetWalk !== false : false,
      geoScope: effectiveScope,
      teamFormat,
      teamSize,
      openHumanCapacity,
      unlimitedRounds,
      totalTimeSec,
      raceEndsAt: null,
      raceClockStartedAt: null,
      racePausedTotalMs: 0,
      racePauseStartedAt: null,
      noRoundTimer,
      dynamicDestinations: Object.keys(dynamicDestinations).length > 0 ? dynamicDestinations : undefined,
      stepStates: Object.keys(stepStates).length > 0 ? stepStates : undefined,
      participants,
      coopMessages: [],
    },
    started_at: shouldAutoStart ? nowIso : null,
    ended_at: null,
    created_at: nowIso,
  }

  await cleanupHostPriorRooms(
    params.sb,
    params.host.playerId,
    isSoloMode,
    params.host.role !== 'student'
  )

  return saveGeoRoom(params.sb, room)
}

export function isWithinGeoHours(startHHMM: string, endHHMM: string): boolean {
  const nowStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date())
  if (startHHMM <= endHHMM) return nowStr >= startHHMM && nowStr <= endHHMM
  return nowStr >= startHHMM || nowStr <= endHHMM
}

export async function addOrRefreshGeoRoomParticipant(params: {
  sb: any
  room: StoredGeoRoom
  actor: {
    playerId: string
    displayName: string
    isStaff?: boolean
    actorRole?: string
    turma?: string
    serie?: string
    isGuardianReadOnly?: boolean
    isMirrorSession?: boolean
  }
  nowMs?: number
  cfg?: ImpactoPlayConfig
  preferredTeam?: 'Equipe Azul' | 'Equipe Âmbar' | null
  skipScheduleChecks?: boolean
  asSpectator?: boolean
  profileLoader?: (actor: any) => Promise<{
    profile: any
    cosmetics: GeoCosmeticsSelection
  }>
}): Promise<
  | {
      ok: true
      shouldSave: boolean
      joinedAsNewParticipant: boolean
      leftMatchSpectating: boolean
    }
  | {
      ok: false
      status: number
      error: string
    }
> {
  const { sb, room, actor } = params
  const nowMs = params.nowMs ?? Date.now()
  const nowIso = new Date(nowMs).toISOString()
  if (!room.room_config) {
    room.room_config = { mode: room.mode, segment: room.segment }
  }
  const participants = room.room_config.participants || []
  const existingMe = participants.find(p => p.playerId === actor.playerId)
  const alreadyIn = Boolean(existingMe)
  let shouldSave = false
  let joinedAsNewParticipant = false
  let leftMatchSpectating = false

  if (existingMe) {
    if (existingMe.hasLeft && room.status !== 'waiting' && !actor.isStaff) {
      leftMatchSpectating = true
    } else {
      existingMe.lastSeenAt = nowIso
      existingMe.awaySince = null
      existingMe.hasLeft = false
      room.room_config.lastActivityAt = nowIso
      if (room.host_player_id === actor.playerId) {
        room.room_config.hostLastSeenAt = nowIso
        room.room_config.hostAwaySince = null
      }
      shouldSave = true
    }
  } else if (actor.isStaff && room.host_player_id === actor.playerId) {
    room.room_config.hostLastSeenAt = nowIso
    room.room_config.hostAwaySince = null
    room.room_config.lastActivityAt = nowIso
    shouldSave = true
  }

  const isReadOnlyViewer = Boolean(actor.isGuardianReadOnly || actor.isMirrorSession)
  const wantSpectator = Boolean(actor.isStaff && params.asSpectator)
  if (!isReadOnlyViewer && !alreadyIn && !wantSpectator) {
    if (room.status !== 'waiting') {
      // Colaborador tentando abrir uma sala já em andamento entra como espectador docente sem erro 409
      if (actor.isStaff) {
        return {
          ok: true,
          shouldSave,
          joinedAsNewParticipant: false,
          leftMatchSpectating: false,
        }
      }
      return {
        ok: false,
        status: 409,
        error: 'Esta partida já começou ou foi encerrada. Aguarde a próxima sala!',
      }
    }

    if (!params.skipScheduleChecks && !actor.isStaff) {
      const cfg = params.cfg || (await getImpactoPlayConfig())
      if (!cfg.rules.geoguessEnabled) {
        return {
          ok: false,
          status: 403,
          error: 'O Impacto - Geo está temporariamente pausado pela coordenação escolar.',
        }
      }
      if (
        cfg.rules.geoguessHoursEnabled &&
        !isWithinGeoHours(cfg.rules.geoguessHoursStart, cfg.rules.geoguessHoursEnd)
      ) {
        return {
          ok: false,
          status: 403,
          error: `O Impacto - Geo está liberado apenas das ${cfg.rules.geoguessHoursStart} às ${cfg.rules.geoguessHoursEnd}.`,
        }
      }
      if (!cfg.rules.geoguessAllowedModes.includes(room.mode)) {
        return {
          ok: false,
          status: 403,
          error: 'Este modo está temporariamente desativado pela coordenação.',
        }
      }
      const studentSegment = resolveStudentSegment(actor.serie, actor.turma)
      if (
        studentSegment !== 'all' &&
        !cfg.rules.geoguessAllowedSegments.includes(studentSegment)
      ) {
        return {
          ok: false,
          status: 403,
          error: 'Seu segmento escolar ainda não está liberado para o Impacto - Geo.',
        }
      }
      const allowedTurmas = room.room_config?.allowedTurmas || []
      if (
        room.mode === 'interclasses' &&
        Array.isArray(allowedTurmas) &&
        allowedTurmas.length > 0 &&
        !turmaMatchesAllowed(actor.turma || '', allowedTurmas)
      ) {
        return {
          ok: false,
          status: 403,
          error: 'Esta sala Interclasses está restrita às turmas selecionadas.',
        }
      }
    }

    const isOpenCapacity = Boolean(room.room_config?.openHumanCapacity)
    const maxPlayers = Number(room.max_players || 40)
    const teamSize = room.room_config?.teamSize || null
    const useTeams = roomUsesTeams(room.mode, room.room_config?.teamFormat)
    const preferredTeam =
      params.preferredTeam ?? room.room_config?.rematchPreviousTeams?.[actor.playerId] ?? null

    let assignedTeam = selectParticipantTeamForJoin({
      participants,
      mode: room.mode,
      teamFormat: room.room_config?.teamFormat,
      teamSize,
      preferredTeam,
    })

    // If the room is full with bots, replace 1 bot (preferring the assigned team so teamSize is never exceeded)
    if (!isOpenCapacity && participants.length >= maxPlayers) {
      let botIdx = assignedTeam
        ? participants.findIndex(p => p.isBot && p.team === assignedTeam)
        : -1
      if (botIdx < 0) {
        botIdx = participants.findIndex(p => p.isBot)
      }
      if (botIdx >= 0) {
        const removedBot = participants[botIdx]
        if (useTeams && removedBot?.team) {
          assignedTeam =
            removedBot.team === 'Equipe Âmbar' ? 'Equipe Âmbar' : 'Equipe Azul'
        }
        participants.splice(botIdx, 1)
        const remainingBots = participants.filter(p => p.isBot).length
        room.room_config.botCount = remainingBots
        room.allow_bots = remainingBots > 0
      } else {
        return {
          ok: false,
          status: 409,
          error: 'Esta sala já está lotada!',
        }
      }
    }

    let profile: any = null
    let cosmetics: GeoCosmeticsSelection = { ...DEFAULT_GEO_COSMETICS }
    if (params.profileLoader) {
      const loaded = await params.profileLoader(actor)
      profile = loaded.profile
      cosmetics = loaded.cosmetics
    } else {
      profile = await ensurePlayProfile(actor as any)
      const cosRes = await loadGeoCosmeticsSafe(sb, actor.playerId, profile)
      cosmetics = cosRes.cosmetics
    }

    participants.push({
      playerId: actor.playerId,
      playerName: actor.displayName,
      turma: actor.isStaff ? '' : actor.turma || '',
      serie: actor.isStaff ? '' : actor.serie || '',
      team: assignedTeam,
      avatarUrl: profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
      markerId: cosmetics.markerId,
      effectId: cosmetics.effectId,
      isBot: false,
      isHost: false,
      energy: normalizeGeoPowerEffects(room.room_config?.powerEffects).startingEnergy,
      totalScore: 0,
      eliminatedRound: null,
      currentRoundIndex: 0,
      lastSeenAt: nowIso,
      awaySince: null,
      hasLeft: false,
      leftAt: null,
      powersUsedCount: {},
      activeRoundPowers: {},
      roundSubmissions: {},
    })
    room.room_config.participants = participants
    room.room_config.lastActivityAt = nowIso
    shouldSave = true
    joinedAsNewParticipant = true
  }

  return {
    ok: true,
    shouldSave,
    joinedAsNewParticipant,
    leftMatchSpectating,
  }
}

export async function resolveOrCreateGeoRematchRoom(params: {
  sb: any
  oldRoom: StoredGeoRoom
  actor: {
    playerId: string
    displayName: string
    isStaff?: boolean
    actorRole?: string
    turma?: string
    serie?: string
  }
  cfg?: ImpactoPlayConfig
  profileLoader?: (actor: any) => Promise<{
    profile: any
    cosmetics: GeoCosmeticsSelection
  }>
}): Promise<{
  room: StoredGeoRoom
  rematchCreated: boolean
  joinedExistingRematch: boolean
  statusError?: { status: number; error: string }
}> {
  const { sb, oldRoom, actor, profileLoader } = params
  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()

  if (oldRoom.status !== 'finished') {
    return {
      room: oldRoom,
      rematchCreated: false,
      joinedExistingRematch: false,
      statusError: { status: 409, error: 'A partida ainda não foi finalizada.' },
    }
  }
  if (!isGeoLobbyRoom(oldRoom)) {
    return {
      room: oldRoom,
      rematchCreated: false,
      joinedExistingRematch: false,
      statusError: {
        status: 400,
        error: 'Revanche compartilhada é apenas para salas multiplayer.',
      },
    }
  }

  const oldParticipants = Array.isArray(oldRoom.room_config?.participants)
    ? oldRoom.room_config.participants
    : []
  const canRematch =
    Boolean(actor.isStaff) ||
    oldRoom.host_player_id === actor.playerId ||
    oldParticipants.some(p => p.playerId === actor.playerId)
  if (!canRematch) {
    return {
      room: oldRoom,
      rematchCreated: false,
      joinedExistingRematch: false,
      statusError: { status: 403, error: 'Você não participou desta sala.' },
    }
  }

  const cfg = params.cfg || (await getImpactoPlayConfig())
  if (!actor.isStaff) {
    if (!cfg.rules.geoguessEnabled) {
      return {
        room: oldRoom,
        rematchCreated: false,
        joinedExistingRematch: false,
        statusError: {
          status: 403,
          error: 'O Impacto - Geo está temporariamente pausado pela coordenação escolar.',
        },
      }
    }
    if (
      cfg.rules.geoguessHoursEnabled &&
      !isWithinGeoHours(cfg.rules.geoguessHoursStart, cfg.rules.geoguessHoursEnd)
    ) {
      return {
        room: oldRoom,
        rematchCreated: false,
        joinedExistingRematch: false,
        statusError: {
          status: 403,
          error: `O Impacto - Geo está liberado apenas das ${cfg.rules.geoguessHoursStart} às ${cfg.rules.geoguessHoursEnd}.`,
        },
      }
    }
    if (!cfg.rules.geoguessAllowedModes.includes(oldRoom.mode)) {
      return {
        room: oldRoom,
        rematchCreated: false,
        joinedExistingRematch: false,
        statusError: {
          status: 403,
          error: 'Este modo está temporariamente desativado pela coordenação.',
        },
      }
    }
    const studentSegment = resolveStudentSegment(actor.serie, actor.turma)
    if (
      studentSegment !== 'all' &&
      !cfg.rules.geoguessAllowedSegments.includes(studentSegment)
    ) {
      return {
        room: oldRoom,
        rematchCreated: false,
        joinedExistingRematch: false,
        statusError: {
          status: 403,
          error: 'Seu segmento escolar ainda não está liberado para o Impacto - Geo.',
        },
      }
    }
  }

  const previousTeams: Record<string, 'Equipe Azul' | 'Equipe Âmbar'> = {}
  const rematchParticipantIdsSet = new Set<string>()
  for (const p of oldParticipants) {
    if (p.isBot || !p.playerId) continue
    rematchParticipantIdsSet.add(p.playerId)
    if (p.team === 'Equipe Azul' || p.team === 'Equipe Âmbar') {
      previousTeams[p.playerId] = p.team
    }
  }
  if (oldRoom.host_role === 'student' && oldRoom.host_player_id) {
    rematchParticipantIdsSet.add(oldRoom.host_player_id)
  }
  const rematchParticipantIds = Array.from(rematchParticipantIdsSet)

  const tryJoinCandidate = async (
    candidate: StoredGeoRoom
  ): Promise<
    | {
        ok: true
        room: StoredGeoRoom
      }
    | {
        ok: false
        status: number
        error: string
        isFull?: boolean
      }
  > => {
    return await withRoomLock(candidate.id, async () => {
      const fresh = (await loadGeoRoom(sb, candidate.id)) || candidate
      const rec = reconcileGeoRoomState(fresh, Date.now())
      const check = canReuseRematchRoom(fresh, actor.playerId, Boolean(actor.isStaff), Date.now())
      if (!check.joinable) {
        if (rec.mutated || rec.shouldClose) {
          await saveGeoRoom(sb, fresh)
        }
        return {
          ok: false,
          status: 409,
          error: check.isFull
            ? 'A nova sala já está lotada!'
            : 'A nova sala já começou ou foi encerrada.',
          isFull: check.isFull,
        }
      }
      const joinRes = await addOrRefreshGeoRoomParticipant({
        sb,
        room: fresh,
        actor,
        cfg,
        preferredTeam: previousTeams[actor.playerId] || null,
        skipScheduleChecks: true,
        profileLoader,
      })
      if (!joinRes.ok) {
        return {
          ok: false,
          status: joinRes.status,
          error: joinRes.error,
        }
      }
      if (rec.mutated || joinRes.shouldSave) {
        await saveGeoRoom(sb, fresh)
      }
      return { ok: true, room: fresh }
    })
  }

  // Step 6: Try reusing existing rematch room pointer
  const existingRematchId = oldRoom.room_config?.rematchRoomId
  if (existingRematchId) {
    const existing = await loadGeoRoom(sb, existingRematchId)
    const check = canReuseRematchRoom(existing, actor.playerId, Boolean(actor.isStaff), nowMs)
    if (existing && check.joinable) {
      const joinAttempt = await tryJoinCandidate(existing)
      if (joinAttempt.ok) {
        return {
          room: joinAttempt.room,
          rematchCreated: false,
          joinedExistingRematch: true,
        }
      }
      if (joinAttempt.isFull) {
        return {
          room: oldRoom,
          rematchCreated: false,
          joinedExistingRematch: false,
          statusError: { status: joinAttempt.status, error: joinAttempt.error },
        }
      }
    }
  }

  // Step 7: Check creation permission only when we actually need to create a new room
  if (!actor.isStaff && !cfg.rules.geoguessAllowStudentCreateRoom) {
    return {
      room: oldRoom,
      rematchCreated: false,
      joinedExistingRematch: false,
      statusError: {
        status: 403,
        error:
          'A criação de salas multiplayer está restrita a professores neste momento. Aguarde o professor abrir a nova sala.',
      },
    }
  }

  // Step 8: Cross-instance atomic claim via `configuracoes` PK uniqueness
  const generation = Math.max(0, Number(oldRoom.room_config?.rematchGeneration || 0)) + 1
  const claimKey = `play_geoguess_rematch:${oldRoom.id}:g${generation}`

  const { error: insertErr } = await sb.from('configuracoes').insert({
    chave: claimKey,
    valor: {
      status: 'creating',
      creatorPlayerId: actor.playerId,
      creatorName: actor.displayName,
      createdAt: nowIso,
    },
    updated_at: nowIso,
  })

  if (insertErr) {
    for (let attempt = 0; attempt < 48; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 250))
      const { data: row } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', claimKey)
        .maybeSingle()
      const val = row?.valor
      if (!val || val.status === 'failed') {
        return {
          room: oldRoom,
          rematchCreated: false,
          joinedExistingRematch: false,
          statusError: {
            status: 503,
            error: 'Não foi possível preparar a nova sala. Tente novamente em instantes.',
          },
        }
      }
      if (val.status === 'ready' && val.roomId) {
        const winner = await loadGeoRoom(sb, String(val.roomId))
        if (winner) {
          const joinAttempt = await tryJoinCandidate(winner)
          if (joinAttempt.ok) {
            return {
              room: joinAttempt.room,
              rematchCreated: false,
              joinedExistingRematch: true,
            }
          }
          return {
            room: oldRoom,
            rematchCreated: false,
            joinedExistingRematch: false,
            statusError: { status: joinAttempt.status, error: joinAttempt.error },
          }
        }
      }
      if (val.status === 'creating') {
        const createdMs = val.createdAt ? new Date(val.createdAt).getTime() : 0
        if (createdMs > 0 && Date.now() - createdMs > 25_000) {
          await sb
            .from('configuracoes')
            .delete()
            .eq('chave', claimKey)
            .then(() => undefined, () => undefined)
          return {
            room: oldRoom,
            rematchCreated: false,
            joinedExistingRematch: false,
            statusError: {
              status: 503,
              error: 'A criação anterior da sala expirou. Tente novamente.',
            },
          }
        }
      }
    }
    return {
      room: oldRoom,
      rematchCreated: false,
      joinedExistingRematch: false,
      statusError: {
        status: 503,
        error: 'A nova sala está demorando para ser criada. Tente novamente em instantes.',
      },
    }
  }

  // We won the claim for this generation — create the single shared rematch room
  try {
    let profile: any = null
    let cosmetics: GeoCosmeticsSelection = { ...DEFAULT_GEO_COSMETICS }
    if (!actor.isStaff) {
      if (profileLoader) {
        const loaded = await profileLoader(actor)
        profile = loaded.profile
        cosmetics = loaded.cosmetics
      } else {
        profile = await ensurePlayProfile(actor as any)
        const cosRes = await loadGeoCosmeticsSafe(sb, actor.playerId, profile)
        cosmetics = cosRes.cosmetics
      }
    }

    const schoolAllowedPowers = cfg.rules.geoguessAllowedPowers || []
    const oldAllowedPowers = Array.isArray(oldRoom.room_config?.allowedPowers)
      ? oldRoom.room_config.allowedPowers
      : schoolAllowedPowers
    const effectiveAllowedPowers = oldAllowedPowers.filter(p => schoolAllowedPowers.includes(p))

    const schoolAllowedEvents = cfg.rules.geoguessAllowedEvents || []
    const oldAllowedEvents = Array.isArray(oldRoom.room_config?.allowedEvents)
      ? oldRoom.room_config.allowedEvents
      : schoolAllowedEvents
    const effectiveAllowedEvents = oldAllowedEvents.filter(ev => schoolAllowedEvents.includes(ev))

    const effectivePowersEnabled =
      oldRoom.room_config?.powersEnabled === true &&
      cfg.rules.geoguessPowersEnabled &&
      effectiveAllowedPowers.length > 0
    const effectiveEventsEnabled =
      oldRoom.room_config?.eventsEnabled === true &&
      cfg.rules.geoguessEventsEnabled &&
      effectiveAllowedEvents.length > 0

    const invited = resolveRematchInvitedOpponent(oldRoom, actor.playerId)
    const excludeDestinationIds = (oldRoom.rounds_payload || [])
      .map(r => r.destinationId)
      .filter(id => Boolean(id) && !id.startsWith('inf_'))

    const oldFirstName = String(oldRoom.host_name || '').trim().split(/\s+/)[0] || ''
    const isAutoTitle =
      oldRoom.host_role === 'student' &&
      Boolean(oldFirstName) &&
      String(oldRoom.title || '').trim().endsWith(`· ${oldFirstName}`)
    const preservedTitle = isAutoTitle
      ? undefined
      : String(oldRoom.title || '').trim() || undefined

    const newRoom = await createGeoRoom({
      sb,
      cfg,
      host: {
        playerId: actor.playerId,
        displayName: actor.displayName,
        role: actor.isStaff ? (actor.actorRole === 'admin' ? 'admin' : 'teacher') : 'student',
        turma: actor.turma,
        serie: actor.serie,
        avatarUrl: profile?.selected_avatar_url || '/play/avatars/default-impacto.png',
        geoCosmetics: cosmetics,
      },
      mode: oldRoom.mode,
      title: preservedTitle,
      segment: oldRoom.segment,
      roundCount: oldRoom.round_count,
      roundDurationSec: oldRoom.round_duration_sec,
      isPrivate: Boolean(oldRoom.is_private),
      allowBots: false,
      botCount: 0,
      botDifficulty: oldRoom.bot_difficulty || 'medium',
      allowedContinents: Array.isArray(oldRoom.room_config?.allowedContinents)
        ? oldRoom.room_config.allowedContinents
        : undefined,
      allowedTurmas: Array.isArray(oldRoom.room_config?.allowedTurmas)
        ? oldRoom.room_config.allowedTurmas
        : undefined,
      invitedPlayerId: invited.invitedPlayerId,
      invitedPlayerName: invited.invitedPlayerName,
      hostPreferredTeam: previousTeams[actor.playerId] || null,
      rematchSourceRoomId: oldRoom.id,
      rematchCount: Number(oldRoom.room_config?.rematchCount || 0) + 1,
      rematchParticipantIds,
      rematchPreviousTeams: previousTeams,
      excludeDestinationIds,
      powersEnabled: effectivePowersEnabled,
      allowedPowers: effectivePowersEnabled ? effectiveAllowedPowers : [],
      powerEffects: oldRoom.room_config?.powerEffects ?? cfg.rules.geoguessPowerEffects,
      eventsEnabled: effectiveEventsEnabled,
      allowedEvents: effectiveEventsEnabled ? effectiveAllowedEvents : [],
      schoolAllowedEvents: cfg.rules.geoguessEventsEnabled ? schoolAllowedEvents : [],
      eventEffects: oldRoom.room_config?.eventEffects ?? cfg.rules.geoguessEventEffects,
      teacherThemeLabel: oldRoom.room_config?.teacherThemeLabel || null,
      autoStart: false,
      isLobbyRoom: true,
      useInfiniteEngine:
        Boolean(oldRoom.room_config?.useInfiniteEngine) &&
        cfg.rules.geoguessInfiniteModeEnabled !== false,
      allowStreetWalk: oldRoom.room_config?.allowStreetWalk !== false,
      geoScope: oldRoom.room_config?.geoScope || null,
      teamFormat: oldRoom.room_config?.teamFormat || null,
      teamSize: oldRoom.room_config?.teamSize ?? undefined,
      openHumanCapacity:
        oldRoom.room_config?.openHumanCapacity !== undefined
          ? Boolean(oldRoom.room_config.openHumanCapacity)
          : undefined,
      unlimitedRounds:
        oldRoom.room_config?.unlimitedRounds !== undefined
          ? Boolean(oldRoom.room_config.unlimitedRounds)
          : undefined,
      totalTimeSec:
        typeof oldRoom.room_config?.totalTimeSec === 'number'
          ? oldRoom.room_config.totalTimeSec
          : undefined,
      noRoundTimer:
        oldRoom.room_config?.noRoundTimer !== undefined
          ? Boolean(oldRoom.room_config.noRoundTimer)
          : undefined,
    })

    await sb.from('configuracoes').upsert(
      {
        chave: claimKey,
        valor: {
          status: 'ready',
          roomId: newRoom.id,
          code: newRoom.code,
          createdByPlayerId: actor.playerId,
          createdByName: actor.displayName,
          createdAt: nowIso,
        },
        updated_at: nowIso,
      },
      { onConflict: 'chave' }
    )

    if (!oldRoom.room_config) {
      oldRoom.room_config = { mode: oldRoom.mode, segment: oldRoom.segment }
    }
    oldRoom.room_config.rematchRoomId = newRoom.id
    oldRoom.room_config.rematchCode = newRoom.code
    oldRoom.room_config.rematchGeneration = generation
    oldRoom.room_config.rematchCreatedByPlayerId = actor.playerId
    oldRoom.room_config.rematchCreatedByName = actor.displayName
    oldRoom.room_config.rematchCreatedAt = nowIso
    await saveGeoRoom(sb, oldRoom)

    return {
      room: newRoom,
      rematchCreated: true,
      joinedExistingRematch: false,
    }
  } catch (err) {
    await sb
      .from('configuracoes')
      .delete()
      .eq('chave', claimKey)
      .then(() => undefined, () => undefined)
    throw err
  }
}

export async function ensureUnlimitedRoundsBuffer(
  sb: any,
  room: StoredGeoRoom,
  minRoundsNeeded: number,
  opts?: { preferCuratedFast?: boolean }
): Promise<boolean> {
  if (!room.room_config?.unlimitedRounds) return false
  if (room.rounds_payload.length >= minRoundsNeeded) return false

  const batchSize = Math.max(6, minRoundsNeeded - room.rounds_payload.length)
  const existingIds = room.rounds_payload.map(r => r.destinationId)
  const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
  const effectiveScope = room.room_config?.geoScope || null
  const resolvedScope = resolveGeoScopeConfig(effectiveScope, modeDef.mapScope)
  const targetCountryCode =
    effectiveScope?.type === 'country' && effectiveScope.countryCode
      ? effectiveScope.countryCode.toUpperCase()
      : undefined
  const targetBrazilRegion =
    effectiveScope?.type === 'brazil_region' && effectiveScope.value
      ? effectiveScope.value
      : undefined

  const allDests = await loadAllGeoDestinations(sb)
  const cfgBuf = await getImpactoPlayConfig()
  const schoolEvsBuf: GeoEventId[] = cfgBuf.rules.geoguessEventsEnabled
    ? cfgBuf.rules.geoguessAllowedEvents
    : []
  const isGlobalRace = room.mode === 'corrida_global'
  const seed = `${room.id}:buf:${room.rounds_payload.length}:${Date.now()}`

  let extra: Array<{ destination: GeoDestination; eventId: GeoEventId | null }> = []

  // For Global Race or bot-only fast-forward simulation, use instant curated buffer so nothing stalls on external APIs
  const hostHistory = getCombinedRecentGeoHistory(room.host_player_id)
  const existingDynList = Object.values(room.room_config?.dynamicDestinations || {})
  const existingDynHistory = extractHistoryFromDestinations(existingDynList)
  const combinedBufUrls = mergeLru(existingDynHistory.urlHashes, hostHistory.urlHashes, RECENT_URL_LIMIT)
  const combinedBufCols = mergeLru(existingDynHistory.collections, hostHistory.collections, RECENT_COLLECTION_LIMIT)
  const combinedBufZones = mergeLru(existingDynHistory.zones, hostHistory.zones, RECENT_ZONE_LIMIT)

  const tryInfinite =
    Boolean(room.room_config?.useInfiniteEngine) && !isGlobalRace && !opts?.preferCuratedFast
  if (tryInfinite) {
    try {
      const cfg = cfgBuf
      const usageSummary = await getGeoApiUsageSummary(sb)
      const targetBrCanon = targetBrazilRegion ? resolveBrazilRegion(targetBrazilRegion) : null
      const rawApprovedPool = allDests.filter(
        d => d.isActive !== false && (d.approvalStatus || 'approved') === 'approved'
      )
      const safeApprovedPool = rawApprovedPool.filter(d => isSafeGeoDestinationPhoto(d))
      const approvedPool = safeApprovedPool.length > 0 ? safeApprovedPool : rawApprovedPool
      const fallbackPool = targetBrazilRegion
        ? approvedPool.filter(d => {
            if (d.countryCode.toUpperCase() !== 'BR') return false
            const dReg = resolveBrazilRegion(d.stateRegion)
            if (targetBrCanon && dReg) return dReg === targetBrCanon
            return String(d.stateRegion || '').toLowerCase().includes(targetBrazilRegion.toLowerCase())
          })
        : targetCountryCode
          ? approvedPool.filter(d => d.countryCode.toUpperCase() === targetCountryCode)
          : modeDef.mapScope === 'brazil'
            ? approvedPool.filter(d => d.countryCode.toUpperCase() === 'BR')
            : approvedPool

      extra = await generateInfiniteMatchDestinations({
        mode: room.mode,
        roundCount: batchSize,
        allowedContinents: room.room_config?.allowedContinents,
        targetCountryCode,
        targetBrazilRegion,
        countryBbox: resolvedScope.bbox || undefined,
        excludeDestinationIds: existingIds,
        recentDestinationIds: hostHistory.ids,
        recentZoneIds: combinedBufZones,
        recentUrlHashes: combinedBufUrls,
        recentCollectionIds: combinedBufCols,
        recentCountryCodes: hostHistory.countries,
        allowStreetWalk: room.room_config?.allowStreetWalk !== false,
        fastTimeoutMs: 2200,
        providerPref: cfg.rules.geoguessStreetViewProvider || 'auto_free',
        googleMonthlyCap: cfg.rules.geoguessGoogleMonthlyCap ?? 4500,
        currentGoogleMonthCalls: Number(usageSummary.googleMonthCalls || 0),
        eventsEnabled: room.room_config?.eventsEnabled === true,
        allowedEvents: room.room_config?.allowedEvents,
        schoolAllowedEvents: schoolEvsBuf,
        eventEffects: room.room_config?.eventEffects,
        isUnlimitedMode: Boolean(room.room_config?.unlimitedRounds),
        fallbackCurated: fallbackPool.length > 0 ? fallbackPool : approvedPool,
        seed,
      })
    } catch {
      extra = []
    }
  }

  if (extra.length === 0) {
    extra = pickDestinationsForMatch({
      allDestinations: allDests,
      mode: room.mode,
      roundCount: batchSize,
      segment: room.segment || 'all',
      allowedContinents: room.room_config?.allowedContinents,
      targetCountryCode,
      targetBrazilRegion,
      excludeDestinationIds: existingIds,
      recentIds: hostHistory.ids,
      recentCountryCodes: hostHistory.countries,
      eventsEnabled: !isGlobalRace && room.room_config?.eventsEnabled === true,
      allowedEvents: room.room_config?.allowedEvents,
      schoolAllowedEvents: schoolEvsBuf,
      eventEffects: room.room_config?.eventEffects,
      isUnlimitedMode: Boolean(room.room_config?.unlimitedRounds),
      seed,
    })
  }
  if (extra.length > 0) {
    recordDealtHistoryForPlayer(
      sb,
      room.host_player_id,
      extra.map(s => s.destination),
      { persistAsync: false }
    )
  }

  if (extra.length === 0) return false

  room.room_config.dynamicDestinations = room.room_config.dynamicDestinations || {}
  room.room_config.stepStates = room.room_config.stepStates || {}

  const startIdx = room.rounds_payload.length
  extra.forEach((item, offset) => {
    const rIdx = startIdx + offset
    room.rounds_payload.push({
      roundIndex: rIdx,
      destinationId: item.destination.id,
      eventId: item.eventId,
    })
    if (item.destination.id.startsWith('inf_')) {
      room.room_config.dynamicDestinations![item.destination.id] = item.destination
      room.room_config.stepStates![String(rIdx)] = {
        currentImageUrl: item.destination.imageUrl,
        currentImageHdUrl: item.destination.imageHdUrl || null,
        currentTileTemplate: item.destination.tileTemplate || null,
        currentTileCols: item.destination.tileCols ?? null,
        currentTileRows: item.destination.tileRows ?? null,
        prevUrl: item.destination.streetPrevUrl || null,
        nextUrl: item.destination.streetNextUrl || null,
        isPanorama360: Boolean(item.destination.isPanorama360),
        headingDeg: item.destination.headingDeg ?? null,
        stepCount: 0,
      }
    }
  })
  room.round_count = room.rounds_payload.length
  return true
}

export async function advanceGlobalRaceBots(
  sb: any,
  room: StoredGeoRoom,
  nowMs = Date.now(),
  opts?: { allowFinished?: boolean }
): Promise<boolean> {
  if (
    room.mode !== 'corrida_global' ||
    (room.status !== 'playing' && !(opts?.allowFinished && room.status === 'finished')) ||
    !room.started_at
  ) {
    return false
  }
  const participants = room.room_config?.participants || []
  const bots = participants.filter(p => p.isBot)
  if (bots.length === 0) return false

  const totalMs = getGlobalRaceTotalMs(room as any)
  const activeHumans = participants.filter(p => !p.isBot && !p.hasLeft)
  const hasPerParticipantClock = activeHumans.some(h => Boolean(h.raceClockStartedAt || h.raceFinishedAt))
  if (!room.room_config?.botsSimulatedToEnd && !hasPerParticipantClock && !room.room_config?.raceClockStartedAt) {
    return false
  }

  let elapsedSec = 0
  if (room.room_config?.botsSimulatedToEnd) {
    elapsedSec = totalMs / 1000
  } else if (hasPerParticipantClock) {
    const maxElapsedMs = Math.max(
      ...activeHumans.map(h => getParticipantRaceElapsedMs(h, totalMs, nowMs))
    )
    elapsedSec = maxElapsedMs / 1000
  } else {
    const startMs = new Date(room.room_config!.raceClockStartedAt!).getTime()
    const endMs = room.room_config?.raceEndsAt
      ? new Date(room.room_config.raceEndsAt).getTime()
      : startMs + totalMs
    const effectiveNowMs = room.room_config?.racePauseStartedAt
      ? Math.min(nowMs, new Date(room.room_config.racePauseStartedAt).getTime())
      : nowMs
    const pausedMs = Number(room.room_config?.racePausedTotalMs || 0)
    elapsedSec = Math.max(0, (Math.min(effectiveNowMs, endMs) - startMs - pausedMs) / 1000)
  }

  let maxTarget = 0
  const targets = new Map<string, number>()
  for (const bot of bots) {
    const target = computeBotRaceProgress({
      botId: bot.playerId,
      difficulty: room.bot_difficulty || 'medium',
      elapsedSec,
      seed: room.id,
    })
    targets.set(bot.playerId, target)
    if (target > maxTarget) maxTarget = target
  }

  if (maxTarget === 0) return false

  let mutated = false
  if (room.rounds_payload.length < maxTarget) {
    const extended = await ensureUnlimitedRoundsBuffer(sb, room, maxTarget + 3)
    if (extended) mutated = true
  }

  const allDests = await loadAllGeoDestinations(sb)
  const destMap = new Map(allDests.map(d => [d.id, d]))
  const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
  const resolvedScope = resolveGeoScopeConfig(room.room_config?.geoScope, modeDef.mapScope)
  const botMaxKm = resolvedScope.botMaxKmByDifficulty[room.bot_difficulty || 'medium']

  for (const bot of bots) {
    const targetRounds = targets.get(bot.playerId) || 0
    for (let idx = 0; idx < targetRounds; idx++) {
      const rKey = String(idx)
      if (bot.roundSubmissions?.[rKey]) continue
      const rMeta = room.rounds_payload[idx]
      if (!rMeta) break
      const dest =
        room.room_config?.dynamicDestinations?.[rMeta.destinationId] ||
        destMap.get(rMeta.destinationId)
      if (!dest) continue
      const bPin = generateBotGuess(
        dest,
        room.bot_difficulty,
        resolvedScope.mapScope,
        `${room.id}:${rKey}:${bot.playerId}`,
        botMaxKm
      )
      const bDist = haversineDistanceKm(bPin.lat, bPin.lng, dest.lat, dest.lng)
      const bScore = computeRoundScore({
        distanceKm: bDist,
        mapScope: resolvedScope.mapScope,
        customDecayKm: resolvedScope.decayKm,
        customPerfectKm: resolvedScope.perfectKm,
        eventId: rMeta.eventId,
        eventEffects: normalizeGeoEventEffects(room.room_config?.eventEffects),
        mode: room.mode,
      })
      bot.totalScore += bScore.finalScore
      bot.roundSubmissions[rKey] = {
        lat: bPin.lat,
        lng: bPin.lng,
        distanceKm: bDist,
        roundScore: bScore.finalScore,
        hitCountry: bDist <= resolvedScope.countryThresholdKm,
        hitCity: bDist <= resolvedScope.cityThresholdKm,
        moments: [],
        lockedAt: new Date(nowMs).toISOString(),
      }
      mutated = true
    }
    if ((bot.currentRoundIndex ?? 0) !== targetRounds) {
      bot.currentRoundIndex = targetRounds
      mutated = true
    }
  }

  return mutated
}

export async function resolveMultiplayerRound(params: {
  sb: any
  room: StoredGeoRoom
  roundIndex: number
  destination: GeoDestination
  applyTimeoutToMissing: boolean
  nowMs?: number
}): Promise<{ shouldFinish: boolean; eliminatedPlayerIds: string[] }> {
  const { room, roundIndex, destination: dest, applyTimeoutToMissing } = params
  const effectiveNowMs = params.nowMs ?? Date.now()
  const rKey = String(roundIndex)
  const rMeta = room.rounds_payload[roundIndex]
  const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
  const resolvedScope = resolveGeoScopeConfig(room.room_config?.geoScope, modeDef.mapScope)
  const botMaxKm = resolvedScope.botMaxKmByDifficulty[room.bot_difficulty || 'medium']
  const participants = room.room_config?.participants || []

  // Fill bot guesses deterministically
  for (const bot of participants) {
    if (!bot.isBot || bot.eliminatedRound !== null) continue
    if (bot.roundSubmissions?.[rKey]) continue
    const bPin = generateBotGuess(
      dest,
      room.bot_difficulty,
      resolvedScope.mapScope,
      `${room.id}:${rKey}:${bot.playerId}`,
      botMaxKm
    )
    const bDist = haversineDistanceKm(bPin.lat, bPin.lng, dest.lat, dest.lng)
    const bScore = computeRoundScore({
      distanceKm: bDist,
      mapScope: resolvedScope.mapScope,
      customDecayKm: resolvedScope.decayKm,
      customPerfectKm: resolvedScope.perfectKm,
      eventId: rMeta?.eventId || null,
      eventEffects: normalizeGeoEventEffects(room.room_config?.eventEffects),
      mode: room.mode,
    })
    bot.totalScore += bScore.finalScore
    bot.roundSubmissions[rKey] = {
      lat: bPin.lat,
      lng: bPin.lng,
      distanceKm: bDist,
      roundScore: bScore.finalScore,
      hitCountry: bDist <= resolvedScope.countryThresholdKm,
      hitCity: bDist <= resolvedScope.cityThresholdKm,
      moments: [],
      lockedAt: new Date().toISOString(),
    }
  }

  // Mark missing alive humans (or anyone who explicitly left) as timed out when resolving
  for (const p of participants) {
    if (p.isBot || p.eliminatedRound !== null) continue
    if (p.roundSubmissions?.[rKey]) continue
    if (!applyTimeoutToMissing && !p.hasLeft) continue
    p.roundSubmissions[rKey] = {
      lat: null,
      lng: null,
      distanceKm: 20015,
      roundScore: 0,
      hitCountry: false,
      hitCity: false,
      moments: [],
      timedOut: true,
      lockedAt: new Date().toISOString(),
    }
  }

  const eliminatedPlayerIds: string[] = []
  if (modeDef.isElimination) {
    const aliveWithSub = participants.filter(
      p => !p.hasLeft && p.eliminatedRound === null && Boolean(p.roundSubmissions?.[rKey])
    )
    if (aliveWithSub.length >= 2) {
      const worst = [...aliveWithSub].sort((a, b) => {
        const sa = a.roundSubmissions[rKey]
        const sbSub = b.roundSubmissions[rKey]
        if (Boolean(sa.timedOut) !== Boolean(sbSub.timedOut)) return sa.timedOut ? -1 : 1
        if (sbSub.distanceKm !== sa.distanceKm) return sbSub.distanceKm - sa.distanceKm
        if (sa.roundScore !== sbSub.roundScore) return sa.roundScore - sbSub.roundScore
        if (a.totalScore !== b.totalScore) return a.totalScore - b.totalScore
        return a.playerId.localeCompare(b.playerId)
      })[0]
      if (worst) {
        const worstHadShield = Boolean(worst.roundSubmissions[rKey].shieldUsed)
        if (worstHadShield) {
          worst.roundSubmissions[rKey].shieldUsed = true
        } else {
          worst.eliminatedRound = roundIndex
          eliminatedPlayerIds.push(worst.playerId)
        }
      }
    }
  }

  const aliveAfter = participants.filter(p => !p.hasLeft && p.eliminatedRound === null)
  const aliveHumansAfter = aliveAfter.filter(p => !p.isBot)
  const isUnlimited = Boolean(room.room_config?.unlimitedRounds)
  const isLastRound = !isUnlimited && roundIndex >= room.round_count - 1
  const shouldFinish = modeDef.isElimination
    ? aliveAfter.length <= 1
    : isLastRound

  if (modeDef.isElimination) {
    if (shouldFinish) {
      room.room_config.closedReason = 'survival_last_standing'
      room.room_config.survivalBotAutoplay = false
      room.room_config.survivalNextBotRoundAt = null
    } else if (aliveHumansAfter.length === 0) {
      room.room_config.survivalBotAutoplay = true
      room.room_config.survivalNextBotRoundAt = new Date(
        effectiveNowMs + GEO_ROOM_LIFECYCLE_LIMITS.SURVIVAL_BOT_STEP_INTERVAL_MS
      ).toISOString()
    } else {
      room.room_config.survivalBotAutoplay = false
      room.room_config.survivalNextBotRoundAt = null
    }
  }

  if (modeDef.isElimination && !shouldFinish && room.host_role === 'student') {
    const currentHost = participants.find(p => p.playerId === room.host_player_id)
    if (currentHost && currentHost.eliminatedRound !== null && aliveHumansAfter.length > 0) {
      const nextHost = aliveHumansAfter[0]
      room.host_player_id = nextHost.playerId
      room.host_name = nextHost.playerName
      for (const p of participants) {
        p.isHost = p.playerId === nextHost.playerId
      }
      if (room.room_config) {
        room.room_config.hostLastSeenAt = nextHost.lastSeenAt || new Date().toISOString()
        room.room_config.hostAwaySince = null
      }
    }
  }

  room.status = shouldFinish ? 'finished' : 'revealing'
  if (room.room_config) {
    room.room_config.nextRoundReady = shouldFinish
      ? null
      : {
          roundIndex,
          readyPlayerIds: [],
          openedAt: new Date(effectiveNowMs).toISOString(),
        }
  }
  if (shouldFinish) {
    room.ended_at = new Date(effectiveNowMs).toISOString()
  } else {
    const nextMeta = room.rounds_payload[roundIndex + 1]
    if (nextMeta) {
      void resolveRoomDestination(params.sb, room, nextMeta.destinationId)
        .then(d => warmGeoMediaUrl(d?.imageUrl, 'sd'))
        .catch(() => undefined)
    }
  }

  return { shouldFinish, eliminatedPlayerIds }
}

export async function advanceSurvivalBots(
  sb: any,
  room: StoredGeoRoom,
  nowMs = Date.now(),
  opts?: { fastForward?: boolean; allowFinished?: boolean }
): Promise<{ mutated: boolean; finished: boolean; roundsSimulated: number }> {
  if (room.mode !== 'sobrevivencia' || !room.started_at) {
    return { mutated: false, finished: false, roundsSimulated: 0 }
  }
  if (
    room.status !== 'playing' &&
    room.status !== 'revealing' &&
    !(opts?.allowFinished && room.status === 'finished')
  ) {
    return { mutated: false, finished: room.status === 'finished', roundsSimulated: 0 }
  }

  const participants = room.room_config?.participants || []
  const alive = participants.filter(
    p => !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
  )
  const aliveHumans = alive.filter(p => !p.isBot)
  if (aliveHumans.length > 0) {
    return { mutated: false, finished: false, roundsSimulated: 0 }
  }

  if (alive.length <= 1) {
    let mutated = false
    if (room.status !== 'finished') {
      room.status = 'finished'
      room.ended_at = room.ended_at || new Date(nowMs).toISOString()
      mutated = true
    }
    if (room.room_config) {
      if (room.room_config.closedReason !== 'survival_last_standing') {
        room.room_config.closedReason = 'survival_last_standing'
        mutated = true
      }
      if (room.room_config.survivalBotAutoplay) {
        room.room_config.survivalBotAutoplay = false
        mutated = true
      }
      if (room.room_config.survivalNextBotRoundAt) {
        room.room_config.survivalNextBotRoundAt = null
        mutated = true
      }
    }
    return { mutated, finished: true, roundsSimulated: 0 }
  }

  const nextAtMs = room.room_config?.survivalNextBotRoundAt
    ? new Date(room.room_config.survivalNextBotRoundAt).getTime()
    : 0
  if (!opts?.fastForward && !opts?.allowFinished && nextAtMs > 0 && nowMs < nextAtMs) {
    return { mutated: false, finished: false, roundsSimulated: 0 }
  }

  const stepMs = GEO_ROOM_LIFECYCLE_LIMITS.SURVIVAL_BOT_STEP_INTERVAL_MS
  const maxSteps =
    opts?.fastForward || opts?.allowFinished
      ? 60
      : nextAtMs > 0 && nowMs - nextAtMs >= 15_000
        ? Math.min(60, Math.floor((nowMs - nextAtMs) / stepMs) + 1)
        : 1

  const destMap = await loadAllGeoDestinationsMap(sb)
  let roundsSimulated = 0
  let mutated = false

  for (let step = 0; step < maxSteps; step++) {
    const aliveBots = participants.filter(
      p => p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
    )
    if (aliveBots.length <= 1) {
      room.status = 'finished'
      room.ended_at = room.ended_at || new Date(nowMs).toISOString()
      room.room_config.botsSimulatedToEnd = true
      room.room_config.closedReason = 'survival_last_standing'
      room.room_config.survivalBotAutoplay = false
      room.room_config.survivalNextBotRoundAt = null
      mutated = true
      break
    }

    const curKey = String(room.current_round)
    const currentRoundHasPendingBot = aliveBots.some(b => !b.roundSubmissions?.[curKey])
    const nextRoundIdx =
      room.status === 'playing' && currentRoundHasPendingBot
        ? room.current_round
        : room.current_round + 1

    if (room.rounds_payload.length <= nextRoundIdx) {
      const extended = await ensureUnlimitedRoundsBuffer(sb, room, nextRoundIdx + 3, {
        preferCuratedFast: true,
      })
      if (!extended && room.rounds_payload.length <= nextRoundIdx) break
      if (extended) mutated = true
    }

    const rMeta = room.rounds_payload[nextRoundIdx]
    if (!rMeta) break
    const dest = await resolveRoomDestination(sb, room, rMeta.destinationId, destMap)
    if (!dest) break

    room.current_round = nextRoundIdx
    room.round_started_at = new Date(nowMs).toISOString()
    await resolveMultiplayerRound({
      sb,
      room,
      roundIndex: nextRoundIdx,
      destination: dest,
      applyTimeoutToMissing: true,
      nowMs,
    })

    roundsSimulated += 1
    mutated = true
    room.room_config.lastActivityAt = new Date(nowMs).toISOString()

    if (room.status === 'finished') {
      room.ended_at = new Date(nowMs).toISOString()
      room.room_config.botsSimulatedToEnd = true
      room.room_config.closedReason = 'survival_last_standing'
      room.room_config.survivalBotAutoplay = false
      room.room_config.survivalNextBotRoundAt = null
      break
    }

    room.status = 'revealing'
    room.room_config.survivalBotAutoplay = true
    room.room_config.survivalNextBotRoundAt = new Date(nowMs + stepMs).toISOString()
  }

  return { mutated, finished: room.status === 'finished', roundsSimulated }
}

export async function sanitizeRoomForClient(
  sb: any,
  room: StoredGeoRoom,
  viewerPlayerId: string,
  opts?: {
    preloadedDest?: GeoDestination
    prebuiltReveal?: GeoRoundReveal
    prebuiltFinishedSummary?: any
    spectatePlayerId?: string | null
  }
) {
  const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
  const isGlobalRace = room.mode === 'corrida_global'
  const isSurvival = room.mode === 'sobrevivencia'
  const participants = room.room_config?.participants || []
  const me = participants.find(p => p.playerId === viewerPlayerId) || null
  const spectatedTarget = opts?.spectatePlayerId
    ? participants.find(p => !p.isBot && p.playerId === opts.spectatePlayerId) || null
    : null
  const effectiveRoundOwner = spectatedTarget || me
  const isSolo = !modeDef.isMultiplayer && participants.length <= 1
  const resolvedScope = resolveGeoScopeConfig(room.room_config?.geoScope, modeDef.mapScope)

  const activeRoundIndex = isGlobalRace
    ? Math.min(Math.max(0, room.rounds_payload.length - 1), Math.max(0, effectiveRoundOwner?.currentRoundIndex ?? 0))
    : room.current_round
  const currentRoundMeta = room.rounds_payload[activeRoundIndex]

  let currentDest: GeoDestination | null = null
  let nextRaceDest: GeoDestination | null = null
  if (opts?.preloadedDest) {
    currentDest = opts.preloadedDest
    if (isGlobalRace && room.status === 'playing') {
      const nextRoundMeta = room.rounds_payload[activeRoundIndex + 1]
      if (nextRoundMeta) {
        nextRaceDest = await resolveRoomDestination(sb, room, nextRoundMeta.destinationId)
      }
    }
  } else if (currentRoundMeta) {
    const destMap = await loadAllGeoDestinationsMap(sb)
    currentDest = await resolveRoomDestination(sb, room, currentRoundMeta.destinationId, destMap)
    if (isGlobalRace && room.status === 'playing') {
      const nextRoundMeta = room.rounds_payload[activeRoundIndex + 1]
      if (nextRoundMeta) {
        nextRaceDest = await resolveRoomDestination(sb, room, nextRoundMeta.destinationId, destMap)
      }
    }
  }

  const roomEventEffects = normalizeGeoEventEffects(room.room_config?.eventEffects)
  const roomPowerEffects = normalizeGeoPowerEffects(room.room_config?.powerEffects)
  const effectiveDurationSec = isGlobalRace
    ? Number(room.room_config?.totalTimeSec || room.round_duration_sec || 180)
    : (getGeoEventTimeOverrideSec(currentRoundMeta?.eventId, roomEventEffects) ?? room.round_duration_sec)

  const mySubmission = me?.roundSubmissions?.[String(activeRoundIndex)] || null
  const aliveHumans = participants.filter(
    p => !p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
  )
  const lockedAliveHumans = aliveHumans.filter(p => Boolean(p.roundSubmissions?.[String(room.current_round)]))
  const waitingForOthers =
    !isSolo &&
    !isGlobalRace &&
    room.status === 'playing' &&
    Boolean(mySubmission) &&
    lockedAliveHumans.length < aliveHumans.length

  // NEVER spoil the destination reveal early in round-based multiplayer while others are still guessing
  const allowReveal =
    room.status === 'revealing' ||
    room.status === 'finished' ||
    isSolo ||
    isGlobalRace

  const anyMatchSubmission = participants.some(p => Object.keys(p.roundSubmissions || {}).length > 0)
  const currentRoundHasAnySubmission = participants.some(p => Boolean(p.roundSubmissions?.[String(room.current_round)]))

  let currentReveal: GeoRoundReveal | null = opts?.prebuiltReveal ?? null
  if (
    !currentReveal &&
    allowReveal &&
    !isGlobalRace &&
    currentDest &&
    (mySubmission || currentRoundHasAnySubmission || room.status === 'revealing')
  ) {
    currentReveal = buildRoundReveal({
      room,
      roundIndex: room.current_round,
      destination: currentDest,
      eventId: currentRoundMeta?.eventId || null,
      viewerPlayerId,
    })
  }

  const resolveMarkerEmoji = (markerId?: string) => {
    if (markerId === 'marker_compass') return '🧭'
    if (markerId === 'marker_flag') return '🚩'
    if (markerId === 'marker_star') return '🌟'
    return '📍'
  }

  const isUnlimitedRoom = Boolean(room.room_config?.unlimitedRounds)
  const historyLength = isGlobalRace || isSurvival
    ? Math.max(activeRoundIndex + 1, Object.keys(me?.roundSubmissions || {}).length)
    : isUnlimitedRoom
      ? Math.min(Math.max(0, room.current_round + 1), room.rounds_payload.length, 30)
      : Math.min(room.round_count, 30)
  const myRoundHistory = Array.from({ length: historyLength }, (_, idx) => {
    const rMeta = room.rounds_payload[idx]
    const ev = rMeta?.eventId ? GEOGUESS_EVENTS[rMeta.eventId] : null
    const sub = me?.roundSubmissions?.[String(idx)]
    return {
      roundIndex: idx,
      completed: Boolean(sub),
      roundScore: sub ? sub.roundScore : 0,
      distanceKm: sub && !sub.timedOut ? sub.distanceKm : null,
      timedOut: Boolean(sub?.timedOut),
      maxScore: Math.round(5000 * getGeoEventScoreMultiplier(rMeta?.eventId, room.room_config?.eventEffects)),
    }
  })

  // Team aggregate scores for X×X / cooperative / interclasses
  const hasTeams = participants.some(p => p.team === 'Equipe Azul' || p.team === 'Equipe Âmbar')
  const teamScores = hasTeams
    ? ['Equipe Azul', 'Equipe Âmbar'].map(teamName => {
        const members = participants.filter(p => p.team === teamName)
        return {
          team: teamName,
          totalScore: members.reduce((acc, p) => acc + p.totalScore, 0),
          members: members.length,
        }
      })
    : null
  const turmaStandings =
    room.mode === 'interclasses' ? computeTurmaStandings(participants) : null

  // Compute remaining race time server-side (shared clock when room_config.raceEndsAt is set, legacy per-player fallback otherwise)
  const raceTotalTimeSec = isGlobalRace
    ? Number(room.room_config?.totalTimeSec || room.round_duration_sec || 180)
    : null
  const raceTotalMs = (raceTotalTimeSec || 180) * 1000
  const nowClockMs = Date.now()
  const rawSync = room.room_config?.roundSync || null
  const syncApplies = Boolean(
    room.status === 'playing' &&
      rawSync &&
      (isGlobalRace
        ? activeRoundIndex === 0 && rawSync.roundIndex === 0
        : rawSync.roundIndex === room.current_round)
  )
  const syncBarrierWaiting = Boolean(syncApplies && rawSync && !rawSync.countdownStartAt)
  const aliveHumansForSync = syncApplies
    ? participants.filter(
        p => !p.isBot && !p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)
      )
    : []
  const syncReadySet = new Set(
    syncApplies && Array.isArray(rawSync?.readyPlayerIds) ? rawSync!.readyPlayerIds : []
  )
  const roundSyncClient = syncApplies && rawSync
    ? {
        roundIndex: rawSync.roundIndex,
        released: Boolean(rawSync.countdownStartAt),
        readyPlayerIds: aliveHumansForSync.filter(p => syncReadySet.has(p.playerId)).map(p => p.playerId),
        readyCount: aliveHumansForSync.filter(p => syncReadySet.has(p.playerId)).length,
        totalExpected: aliveHumansForSync.length,
        myReady: syncReadySet.has(viewerPlayerId),
        countdownStartAt: rawSync.countdownStartAt || null,
        goAt: rawSync.goAt || null,
        barrierOpenedAt: rawSync.barrierOpenedAt || null,
        timeoutMs: GEO_ROOM_LIFECYCLE_LIMITS.ROUND_SYNC_TIMEOUT_MS,
        serverNowMs: nowClockMs,
        stateRev: Number(room.room_config?.stateRev || 0),
        players: aliveHumansForSync.map(p => ({
          playerId: p.playerId,
          playerName: p.playerName,
          avatarUrl: p.avatarUrl || null,
          ready: syncReadySet.has(p.playerId),
        })),
      }
    : null
  const rawNextReady = room.room_config?.nextRoundReady || null
  const nextReadyApplies = Boolean(
    room.status === 'revealing' && !isGlobalRace && !isSolo
  )
  const nextReadySet = new Set(
    nextReadyApplies &&
      rawNextReady?.roundIndex === room.current_round &&
      Array.isArray(rawNextReady.readyPlayerIds)
      ? rawNextReady.readyPlayerIds
      : []
  )
  const nextRoundReadyClient = nextReadyApplies
    ? {
        roundIndex: room.current_round,
        readyPlayerIds: aliveHumans.filter(p => nextReadySet.has(p.playerId)).map(p => p.playerId),
        readyCount: aliveHumans.filter(p => nextReadySet.has(p.playerId)).length,
        totalExpected: aliveHumans.length,
        myReady: nextReadySet.has(viewerPlayerId),
        players: aliveHumans.map(p => ({
          playerId: p.playerId,
          playerName: p.playerName,
          avatarUrl: p.avatarUrl || null,
          ready: nextReadySet.has(p.playerId),
        })),
      }
    : null
  const hasSharedRaceClock = Boolean(isGlobalRace && room.room_config?.raceEndsAt)
  const sharedRaceStartMs =
    hasSharedRaceClock && room.room_config?.raceClockStartedAt
      ? new Date(room.room_config.raceClockStartedAt).getTime()
      : 0
  const sharedRaceEndsMs = hasSharedRaceClock
    ? new Date(room.room_config!.raceEndsAt!).getTime()
    : 0
  const viewerIsRacePlayer = Boolean(isGlobalRace && me && !me.isBot)
  const viewerHasPersonalRaceClock = Boolean(
    viewerIsRacePlayer && (me?.raceClockStartedAt || me?.raceFinishedAt)
  )
  const viewerPersonalStartMs =
    viewerHasPersonalRaceClock && me?.raceClockStartedAt
      ? new Date(me.raceClockStartedAt).getTime()
      : 0
  const raceClockStarted = isGlobalRace
    ? syncBarrierWaiting
      ? false
      : viewerHasPersonalRaceClock
        ? room.status !== 'waiting'
        : hasSharedRaceClock
          ? room.status !== 'waiting'
          : Boolean(room.room_config?.raceClockStartedAt)
    : false
  const racePaused = isGlobalRace
    ? syncBarrierWaiting
      ? false
      : viewerHasPersonalRaceClock
        ? Boolean(me?.racePauseStartedAt) && !me?.raceFinishedAt
        : hasSharedRaceClock
          ? false
          : Boolean(room.room_config?.racePauseStartedAt)
    : false
  const raceRemainingMs = isGlobalRace
    ? syncBarrierWaiting
      ? raceTotalMs
      : room.status === 'waiting'
        ? raceTotalMs
        : viewerHasPersonalRaceClock
          ? viewerPersonalStartMs > nowClockMs
            ? raceTotalMs
            : getParticipantRaceRemainingMs(me, raceTotalMs, nowClockMs)
          : hasSharedRaceClock
            ? sharedRaceStartMs > nowClockMs
              ? raceTotalMs
              : Math.max(0, Math.min(raceTotalMs, sharedRaceEndsMs - nowClockMs))
            : !raceClockStarted
              ? raceTotalMs
              : room.room_config?.raceEndsAt
                ? Math.max(
                    0,
                    new Date(room.room_config.raceEndsAt).getTime() -
                      (room.room_config.racePauseStartedAt
                        ? new Date(room.room_config.racePauseStartedAt).getTime()
                        : nowClockMs)
                  )
                : 0
    : null

  const raceTotalHumans = isGlobalRace ? participants.filter(p => !p.isBot) : []
  const raceActiveHumans = isGlobalRace ? raceTotalHumans.filter(p => !p.hasLeft) : []
  const isPartRaceFinished = (p: GeoRoomParticipantState): boolean => {
    if (p.raceFinishedAt || p.hasLeft) return true
    if (p.raceClockStartedAt) return isParticipantRaceExpired(p, raceTotalMs, nowClockMs, 0)
    return hasSharedRaceClock ? sharedRaceEndsMs > 0 && nowClockMs >= sharedRaceEndsMs : false
  }
  const raceFinishedHumansCount = isGlobalRace
    ? raceTotalHumans.filter(p => isPartRaceFinished(p)).length
    : 0
  const raceTotalHumansCount = isGlobalRace ? raceTotalHumans.length : 0
  const myRaceFinished = Boolean(
    isGlobalRace &&
      me &&
      (me.raceFinishedAt ||
        (me.raceClockStartedAt
          ? isParticipantRaceExpired(me, raceTotalMs, nowClockMs, 0)
          : hasSharedRaceClock && sharedRaceEndsMs > 0 && nowClockMs >= sharedRaceEndsMs))
  )
  const waitingForRaceFinishers = Boolean(
    isGlobalRace && room.status === 'playing' && myRaceFinished
  )

  const survivalTotalCount = isSurvival ? participants.length : 0
  const survivalFinishedCount = isSurvival
    ? participants.filter(p => Boolean(p.hasLeft) || p.eliminatedRound !== null).length
    : 0
  const waitingForSurvivalFinish = Boolean(
    isSurvival &&
      room.status !== 'waiting' &&
      room.status !== 'finished' &&
      me &&
      (me.eliminatedRound !== null || me.hasLeft)
  )
  const aliveTotalCount = participants.filter(p => !p.hasLeft && p.eliminatedRound === null).length
  const survivalBotAutoplay = Boolean(
    isSurvival &&
      aliveTotalCount >= 2 &&
      aliveHumans.length === 0 &&
      room.status !== 'waiting' &&
      room.status !== 'finished'
  )
  const survivalLastEliminated = isSurvival
    ? (() => {
        const eliminated = participants
          .filter(p => typeof p.eliminatedRound === 'number')
          .sort((a, b) => Number(b.eliminatedRound) - Number(a.eliminatedRound))
        const latest = eliminated[0]
        if (!latest) return null
        return {
          roundIndex: Number(latest.eliminatedRound),
          playerName: latest.playerName,
          isBot: Boolean(latest.isBot),
        }
      })()
    : null

  const raceScoreHidden = Boolean(isGlobalRace && room.status === 'playing')
  const liveRaceBoard = isGlobalRace
    ? raceScoreHidden
      ? [...participants]
          .filter(p => !p.isBot)
          .sort((a, b) => {
            const rDiff =
              Object.keys(b.roundSubmissions || {}).length -
              Object.keys(a.roundSubmissions || {}).length
            if (rDiff !== 0) return rDiff
            const aLeft = a.hasLeft ? 1 : 0
            const bLeft = b.hasLeft ? 1 : 0
            if (aLeft !== bLeft) return aLeft - bLeft
            return String(a.playerName || '').localeCompare(String(b.playerName || ''), 'pt-BR')
          })
          .map(p => ({
            playerId: p.playerId,
            playerName: p.playerName,
            avatarUrl: p.avatarUrl,
            isBot: false,
            hasLeft: Boolean(p.hasLeft),
            leftReason: p.leftReason || null,
            totalScore: null as number | null,
            scoreHidden: true,
            roundsCompleted: Object.keys(p.roundSubmissions || {}).length,
            raceFinished: isPartRaceFinished(p),
          }))
      : sortGeoMatchParticipants(participants, 'corrida_global').map(p => ({
          playerId: p.playerId,
          playerName: p.playerName,
          avatarUrl: p.avatarUrl,
          isBot: p.isBot,
          hasLeft: Boolean(p.hasLeft),
          leftReason: p.leftReason || null,
          totalScore: p.totalScore,
          scoreHidden: false,
          roundsCompleted: Object.keys(p.roundSubmissions || {}).length,
          raceFinished: isPartRaceFinished(p),
        }))
    : null

  const closedBeforeStart = Boolean(room.status === 'finished' && !room.started_at)
  const closedWithoutRounds = Boolean(room.status === 'finished' && !anyMatchSubmission)
  let rematchRoom: GeoRematchRoomInfo | null = null
  if (room.status === 'finished' && room.room_config?.rematchRoomId) {
    try {
      const rematchRaw = await loadGeoRoom(sb, room.room_config.rematchRoomId)
      rematchRoom = buildRematchRoomSummary(room, rematchRaw, nowClockMs)
    } catch {}
  }
  let finishedSummary = null
  if (room.status === 'finished' && !closedBeforeStart && !closedWithoutRounds) {
    if (opts?.prebuiltFinishedSummary) {
      finishedSummary = opts.prebuiltFinishedSummary
    } else {
    let receipt: Record<string, any> | null = null
    let claimedCrate: Record<string, any> | null = null
    try {
      const receiptKey = `play_geoguess_match_receipt:${viewerPlayerId}:${room.id}`
      const crateClaimKey = makeCrateClaimKey(viewerPlayerId, 'geoguess', room.id)
      const { data: rows } = await sb
        .from('configuracoes')
        .select('chave, valor')
        .in('chave', [receiptKey, crateClaimKey])
      const receiptRow = (rows || []).find((r: any) => r.chave === receiptKey)
      const claimRow = (rows || []).find((r: any) => r.chave === crateClaimKey)
      if (receiptRow?.valor && typeof receiptRow.valor === 'object') {
        receipt = receiptRow.valor
      }
      if (claimRow?.valor && typeof claimRow.valor === 'object') {
        claimedCrate = claimRow.valor
      }
    } catch {}
    finishedSummary = await buildGeoMatchSummaryReadOnly({
      sb,
      room,
      viewerPlayerId,
      receipt,
      claimedCrate,
    })
    }
  }

  const humanCount = participants.filter(p => !p.isBot && !p.hasLeft).length
  const botCount = participants.filter(p => p.isBot).length

  const playedRoundIndices = getPlayedRoundIndices(room, me)
  const resolvedMaxPossible = computeMaxPossibleScore(room, playedRoundIndices)
  const stepOwnerId = spectatedTarget ? spectatedTarget.playerId : viewerPlayerId
  const playerStepKey = `${stepOwnerId}:${activeRoundIndex}`
  const playerStepState =
    room.room_config?.stepStates?.[playerStepKey] ||
    room.room_config?.stepStates?.[String(activeRoundIndex)] ||
    null
  const isPlayerStepKey = Boolean(room.room_config?.stepStates?.[playerStepKey])

  const spectatedPlayerState = spectatedTarget
    ? {
        playerId: spectatedTarget.playerId,
        roundIndex: activeRoundIndex,
        activePowers: spectatedTarget.activeRoundPowers?.[String(activeRoundIndex)] || {},
        energy: spectatedTarget.energy ?? roomPowerEffects.startingEnergy,
        hasLockedCurrent: Boolean(spectatedTarget.roundSubmissions?.[String(room.current_round)]),
        raceClockStarted: isGlobalRace
          ? Boolean(spectatedTarget.raceClockStartedAt || spectatedTarget.raceFinishedAt)
          : false,
        racePaused: isGlobalRace
          ? Boolean(spectatedTarget.racePauseStartedAt) && !spectatedTarget.raceFinishedAt
          : false,
        raceRemainingMs: isGlobalRace
          ? Boolean(spectatedTarget.raceClockStartedAt || spectatedTarget.raceFinishedAt)
            ? getParticipantRaceRemainingMs(spectatedTarget, raceTotalMs, nowClockMs)
            : raceTotalMs
          : null,
      }
    : null

  return {
    id: room.id,
    code: room.code,
    viewerPlayerId,
    hostPlayerId: room.host_player_id,
    hostName: room.host_name,
    hostRole: room.host_role,
    mode: room.mode,
    modeDef,
    isSolo,
    maxPossibleScore: resolvedMaxPossible,
    myRoundHistory,
    myMarkerEmoji: resolveMarkerEmoji(me?.markerId),
    title: room.title,
    turmaNome: room.turma_nome,
    segment: room.segment,
    isPrivate: room.is_private,
    status: room.status,
    closedBeforeStart,
    closedWithoutRounds,
    closedReason: room.room_config?.closedReason || null,
    isLobbyRoom: isGeoLobbyRoom(room),
    currentRound: isGlobalRace ? activeRoundIndex : room.current_round,
    roundCount: room.round_count,
    roundDurationSec: effectiveDurationSec,
    baseRoundDurationSec: room.round_duration_sec,
    roundStartedAt: room.round_started_at,
    roundSync: roundSyncClient,
    nextRoundReady: nextRoundReadyClient,
    stateRev: Number(room.room_config?.stateRev || 0),
    serverNowMs: nowClockMs,
    powersEnabled: room.room_config?.powersEnabled === true,
    allowedPowers: Array.isArray(room.room_config?.allowedPowers)
      ? room.room_config.allowedPowers
      : null,
    powerEffects: roomPowerEffects,
    maxEnergy: roomPowerEffects.maxEnergy,
    eventsEnabled: room.room_config?.eventsEnabled === true,
    allowedEvents: Array.isArray(room.room_config?.allowedEvents)
      ? room.room_config.allowedEvents
      : null,
    eventEffects: roomEventEffects,
    allowedContinents: Array.isArray(room.room_config?.allowedContinents)
      ? room.room_config.allowedContinents
      : [],
    allowedTurmas: Array.isArray(room.room_config?.allowedTurmas)
      ? room.room_config.allowedTurmas
      : [],
    invitedPlayerId: room.room_config?.invitedPlayerId || null,
    invitedPlayerName: room.room_config?.invitedPlayerName || null,
    rematchRoom,
    isRematch: Boolean(room.room_config?.rematchSourceRoomId),
    rematchCount: Number(room.room_config?.rematchCount || 0),
    teacherThemeLabel: room.room_config?.teacherThemeLabel || null,
    dailyDateKey: room.room_config?.dailyDateKey || null,
    geoScope: room.room_config?.geoScope || null,
    scopeBounds: resolvedScope.bounds,
    scopeLabel:
      room.room_config?.geoScope?.type === 'world' &&
      Array.isArray(room.room_config?.allowedContinents) &&
      room.room_config.allowedContinents.length > 1
        ? room.room_config.allowedContinents
            .map(c => CONTINENT_META[c]?.short || c)
            .join(' · ')
        : resolvedScope.scopeLabel,
    teamFormat: room.room_config?.teamFormat || null,
    teamSize: room.room_config?.teamSize || null,
    maxPlayers: room.max_players,
    openHumanCapacity: Boolean(room.room_config?.openHumanCapacity),
    unlimitedRounds: Boolean(room.room_config?.unlimitedRounds),
    totalTimeSec: raceTotalTimeSec,
    noRoundTimer: Boolean(room.room_config?.noRoundTimer),
    raceRemainingMs,
    raceTotalTimeSec,
    raceClockStarted,
    racePaused,
    myRaceFinished,
    waitingForRaceFinishers,
    raceFinishedHumansCount,
    raceTotalHumansCount,
    raceActiveHumansCount: raceActiveHumans.length,
    survivalTotalCount,
    survivalFinishedCount,
    waitingForSurvivalFinish,
    survivalBotAutoplay,
    survivalLastEliminated,
    myRaceRoundIndex: isGlobalRace ? activeRoundIndex : null,
    raceScoreHidden,
    nextRoundMediaToken:
      isGlobalRace && room.status === 'playing' && nextRaceDest
        ? createGeoMediaToken(
            nextRaceDest.id,
            'primary',
            nextRaceDest.id.startsWith('inf_') ? room.id : undefined,
            nextRaceDest.id.startsWith('inf_') ? 0 : undefined
          )
        : null,
    nextRoundIsPanorama360:
      isGlobalRace && room.status === 'playing' && nextRaceDest
        ? Boolean(nextRaceDest.isPanorama360)
        : false,
    nextRoundHasHdImage:
      isGlobalRace && room.status === 'playing' && nextRaceDest
        ? Boolean(
            nextRaceDest.imageHdUrl ||
              (nextRaceDest.tileTemplate && nextRaceDest.tileCols && nextRaceDest.tileRows)
          )
        : false,
    nextRoundTileGrid:
      isGlobalRace &&
      room.status === 'playing' &&
      nextRaceDest?.tileTemplate &&
      nextRaceDest.tileCols &&
      nextRaceDest.tileRows
        ? { cols: nextRaceDest.tileCols, rows: nextRaceDest.tileRows }
        : null,
    liveRaceBoard,
    botCount,
    botDifficulty: room.bot_difficulty || 'medium',
    humanCount,
    aliveTotalCount,
    aliveHumansCount: aliveHumans.length,
    lockedHumansCount: lockedAliveHumans.length,
    waitingForOthers,
    teamScores,
    turmaStandings,
    currentRoundClient: currentDest
      ? sanitizeDestinationForClient({
          destination: currentDest,
          roundIndex: activeRoundIndex,
          eventId: currentRoundMeta?.eventId || null,
          mode: room.mode,
          roomId: room.id,
          stepPlayerId: isPlayerStepKey ? stepOwnerId : undefined,
          geoScope: room.room_config?.geoScope || null,
          allowStreetWalk: Boolean(room.room_config?.useInfiniteEngine && room.room_config?.allowStreetWalk !== false),
          roundDurationSec: room.round_duration_sec,
          stepState: playerStepState,
        })
      : null,
    spectatedPlayerState,
    useInfiniteEngine: Boolean(room.room_config?.useInfiniteEngine),
    allowStreetWalk: Boolean(room.room_config?.useInfiniteEngine && room.room_config?.allowStreetWalk !== false),
    currentReveal,
    finishedSummary,
    myEnergy: me?.energy ?? roomPowerEffects.startingEnergy,
    myEliminatedRound: me?.eliminatedRound ?? null,
    myHasLeft: Boolean(me?.hasLeft),
    myLeftReason: me?.leftReason || null,
    myActivePowers: me?.activeRoundPowers?.[String(activeRoundIndex)] || {},
    myPowersUsedCount: me?.powersUsedCount || {},
    myTeam: me?.team || null,
    coopMessages: (room.room_config?.coopMessages || [])
      .filter(m => {
        if (room.mode !== 'expedicao_cooperativa' || room.status === 'finished') return true
        if (!me?.team) return true
        return m.team === me.team
      })
      .slice(-30),
    participants: sortGeoMatchParticipants(participants, room.mode).map(p => ({
      playerId: p.playerId,
      playerName: p.playerName,
      turma: p.turma,
      team: p.team,
      avatarUrl: p.avatarUrl,
      markerId: p.markerId,
      effectId: p.effectId,
      isBot: p.isBot,
      isHost: p.isHost,
      hasLeft: Boolean(p.hasLeft),
      leftReason: p.leftReason || null,
      totalScore: raceScoreHidden ? 0 : p.totalScore,
      eliminatedRound: p.eliminatedRound,
      raceFinished: isGlobalRace
        ? Boolean(p.raceFinishedAt || isParticipantRaceExpired(p, raceTotalMs, nowClockMs, 0))
        : false,
      roundsCompleted: Object.keys(p.roundSubmissions || {}).length,
      hasLockedCurrent: Boolean(
        p.roundSubmissions?.[String(isGlobalRace ? activeRoundIndex : room.current_round)]
      ),
    })),
  }
}

export function buildRoundReveal(params: {
  room: StoredGeoRoom
  roundIndex: number
  destination: GeoDestination
  eventId: GeoEventId | null
  viewerPlayerId: string
  newCountryStamped?: boolean
  continentCompleted?: GeoContinent | null
}): GeoRoundReveal {
  const rKey = String(params.roundIndex)
  const participants: GeoRoundParticipantReveal[] = (params.room.room_config?.participants || [])
    .map(p => {
      const sub = p.roundSubmissions?.[rKey]
      if (!sub) return null
      return {
        playerId: p.playerId,
        playerName: p.playerName,
        turma: p.turma || '',
        isBot: p.isBot,
        team: p.team,
        lat: sub.lat,
        lng: sub.lng,
        secondLat: sub.secondLat ?? null,
        secondLng: sub.secondLng ?? null,
        distanceKm: sub.distanceKm,
        roundScore: sub.roundScore,
        totalScore: p.totalScore,
        hitCountry: sub.hitCountry,
        hitCity: sub.hitCity,
        moments: sub.moments || [],
        shieldUsed: sub.shieldUsed,
        timedOut: Boolean(sub.timedOut),
        eliminated: p.eliminatedRound === params.roundIndex,
        avatarUrl: p.avatarUrl,
        markerId: p.markerId,
        effectId: p.effectId,
      }
    })
    .filter(Boolean) as GeoRoundParticipantReveal[]

  const viewer = participants.find(p => p.playerId === params.viewerPlayerId)

  return {
    roundIndex: params.roundIndex,
    destination: {
      id: params.destination.id,
      name: params.destination.name,
      city: params.destination.city,
      stateRegion: params.destination.stateRegion,
      country: params.destination.country,
      countryCode: params.destination.countryCode,
      continent: params.destination.continent,
      lat: params.destination.lat,
      lng: params.destination.lng,
      biome: params.destination.biome,
      climate: params.destination.climate,
      languageName: params.destination.languageName,
      currencyName: params.destination.currencyName,
      curiosity: params.destination.curiosity,
      culturalFact: params.destination.culturalFact,
      historicalFact: params.destination.historicalFact,
      environmentalFact: params.destination.environmentalFact,
      disciplines: params.destination.disciplines,
      imageAttribution: params.destination.imageAttribution,
      imageLicense: params.destination.imageLicense,
      imageSourceUrl: params.destination.imageSourceUrl,
      hasHistoricalImage: Boolean(params.destination.imageHistoricalUrl),
      historicalYear: params.destination.imageHistoricalYear ?? null,
      mediaToken: createGeoMediaToken(
        params.destination.id,
        'primary',
        params.destination.id.startsWith('inf_') ? params.room.id : undefined,
        params.destination.id.startsWith('inf_')
          ? (params.room.room_config?.stepStates?.[String(params.roundIndex)]?.stepCount ?? 0)
          : undefined
      ),
    },
    eventId: params.eventId,
    participants: participants.sort((a, b) => {
      if (Boolean(a.timedOut) !== Boolean(b.timedOut)) return a.timedOut ? 1 : -1
      return a.distanceKm - b.distanceKm
    }),
    myMoments: viewer?.moments || [],
    newCountryStamped: Boolean(params.newCountryStamped),
    continentCompleted: params.continentCompleted || null,
  }
}

export async function activateGeoPower(params: {
  sb: any
  room: StoredGeoRoom
  playerId: string
  powerId: GeoPowerId
  pinLat?: number | null
  pinLng?: number | null
  cfg?: ImpactoPlayConfig
}): Promise<{ ok: boolean; error?: string; result?: GeoPowerResultPayload; energyRemaining?: number }> {
  const cfg = params.cfg || (await getImpactoPlayConfig())
  if (!cfg.rules.geoguessPowersEnabled || params.room.room_config?.powersEnabled !== true) {
    return { ok: false, error: 'Poderes estão desativados nesta partida.' }
  }
  const powerEffects = normalizeGeoPowerEffects(
    params.room.room_config?.powerEffects ?? cfg.rules.geoguessPowerEffects
  )
  if (!cfg.rules.geoguessAllowedPowers.includes(params.powerId)) {
    return { ok: false, error: 'Este poder está desativado pela coordenação escolar.' }
  }
  if (
    Array.isArray(params.room.room_config?.allowedPowers) &&
    !params.room.room_config.allowedPowers.includes(params.powerId)
  ) {
    return { ok: false, error: 'Este poder foi desativado na configuração desta partida.' }
  }

  const def = GEOGUESS_POWERS[params.powerId]
  if (!def) return { ok: false, error: 'Poder inválido.' }

  const participants = params.room.room_config?.participants || []
  const me = participants.find(p => p.playerId === params.playerId)
  if (!me) return { ok: false, error: 'Jogador não encontrado na sala.' }
  if (params.room.status !== 'playing') {
    return { ok: false, error: 'Poderes só podem ser ativados durante uma rodada ativa.' }
  }
  if (me.hasLeft) {
    return { ok: false, error: 'Você saiu desta partida.' }
  }
  if (me.eliminatedRound !== null) {
    return { ok: false, error: 'Você já foi eliminado nesta partida.' }
  }

  const usedTotal = Number(me.powersUsedCount?.[params.powerId] || 0)
  if (usedTotal >= def.maxPerMatch) {
    return { ok: false, error: `Limite atingido para ${def.name} (${def.maxPerMatch}× por partida).` }
  }
  if (me.energy < def.energyCost) {
    return { ok: false, error: `Energia insuficiente (precisa de ${def.energyCost} ⚡).` }
  }

  const isGlobalRace = params.room.mode === 'corrida_global'
  const activeRoundIdx = isGlobalRace ? (me.currentRoundIndex ?? 0) : params.room.current_round
  const syncBarrier = params.room.room_config?.roundSync
  if (
    !isGlobalRace &&
    syncBarrier?.roundIndex === activeRoundIdx &&
    !syncBarrier.countdownStartAt &&
    !params.room.round_started_at
  ) {
    return { ok: false, error: 'Aguarde o carregamento da rodada para ativar poderes.' }
  }
  const rKey = String(activeRoundIdx)
  if (me.roundSubmissions?.[rKey]) {
    return { ok: false, error: 'Você já confirmou seu palpite nesta rodada.' }
  }
  me.activeRoundPowers = me.activeRoundPowers || {}
  me.activeRoundPowers[rKey] = me.activeRoundPowers[rKey] || {}

  if (me.activeRoundPowers[rKey][params.powerId]) {
    return { ok: false, error: `${def.name} já está ativo nesta rodada.` }
  }
  if (isGlobalRace && params.powerId === 'tempo_extra') {
    return {
      ok: false,
      error: `${def.name} não está disponível na Corrida Global.`,
    }
  }

  const roundMeta = params.room.rounds_payload[activeRoundIdx]
  const dest = roundMeta ? await resolveRoomDestination(params.sb, params.room, roundMeta.destinationId) : null
  if (!dest) return { ok: false, error: 'Destino da rodada indisponível.' }

  const modeDef = GEOGUESS_MODES.find(m => m.id === params.room.mode) || GEOGUESS_MODES[0]
  const resolvedScope = resolveGeoScopeConfig(params.room.room_config?.geoScope, modeDef.mapScope)
  const isDynInf = dest.id.startsWith('inf_')

  let result: GeoPowerResultPayload = { powerId: params.powerId, message: `${def.name} ativado!` }

  switch (params.powerId) {
    case 'radar_continental':
      if (roundMeta?.eventId === 'expedicao_continental') {
        return {
          ok: false,
          error: 'O continente já está revelado pela Expedição Continental!',
        }
      }
      result = {
        powerId: params.powerId,
        continent: dest.continent,
        continentBounds: CONTINENT_BOUNDS[dest.continent],
        message: `Radar localizou o sinal em: ${dest.continent}!`,
      }
      break
    case 'dna_geografico': {
      const dnaClue = computeGeoDnaClue(dest)
      result = {
        powerId: params.powerId,
        dnaClue,
        message: `DNA: ${dnaClue.relief} • ${dnaClue.populationDensity} • ${dnaClue.vegetation} • ${dnaClue.language} (${dnaClue.currency})`,
      }
      break
    }
    case 'distancia_fantasma': {
      if (
        typeof params.pinLat !== 'number' ||
        typeof params.pinLng !== 'number' ||
        !Number.isFinite(params.pinLat) ||
        !Number.isFinite(params.pinLng) ||
        params.pinLat < -90 ||
        params.pinLat > 90
      ) {
        return {
          ok: false,
          error: 'Marque primeiro um palpite provisório válido no mapa para usar a Distância Fantasma.',
        }
      }
      const normPinLng = ((((params.pinLng + 180) % 360) + 360) % 360) - 180
      const distKm = haversineDistanceKm(params.pinLat, normPinLng, dest.lat, dest.lng)
      const band = computeGhostDistanceBand(distKm)
      result = {
        powerId: params.powerId,
        ghostDistance: {
          minKm: band.minKm,
          maxKm: band.maxKm,
          label: band.label,
          tier: band.tier,
          originLat: params.pinLat,
          originLng: normPinLng,
        },
        message: `Distância Fantasma: ${band.label} — ${band.flavor} (sem direção!)`,
      }
      break
    }
    case 'detetive_transito': {
      const trafficClue = computeTrafficDetectiveClue(dest)
      result = {
        powerId: params.powerId,
        trafficClue,
        message: `${trafficClue.drivingSideLabel} • ${trafficClue.signFeature}`,
      }
      break
    }
    case 'rastreador_solar': {
      const solarClue = computeSolarPositionClue(dest)
      result = {
        powerId: params.powerId,
        solarClue,
        message: `Sol: ${solarClue.dominantDirection} • ${solarClue.elevationBand} • ${solarClue.livePhaseLabel}`,
      }
      break
    }
    case 'bussola_magica': {
      if (
        typeof params.pinLat !== 'number' ||
        typeof params.pinLng !== 'number' ||
        !Number.isFinite(params.pinLat) ||
        !Number.isFinite(params.pinLng) ||
        params.pinLat < -90 ||
        params.pinLat > 90
      ) {
        return { ok: false, error: 'Marque primeiro um palpite provisório válido no mapa para usar a Bússola Mágica.' }
      }
      const normPinLng = ((((params.pinLng + 180) % 360) + 360) % 360) - 180
      const deg = computeBearingDegrees(params.pinLat, normPinLng, dest.lat, dest.lng)
      const dir = bearingToCardinalPt(deg)
      result = {
        powerId: params.powerId,
        compassBearingDeg: Math.round(deg),
        compassDirectionPt: dir,
        message: `Bússola aponta para ${dir} (${Math.round(deg)}°) a partir do seu pin!`,
      }
      break
    }
    case 'raio_geografico': {
      const rKm = powerEffects.geoRadiusKm
      const circle = computeOffsetCircleCenter(dest.lat, dest.lng, rKm, `${params.room.id}:${rKey}:raio:${params.playerId}`)
      result = {
        powerId: params.powerId,
        hintCircle: { ...circle, tier: 'raio' },
        message: `Área aproximada de ${rKm.toLocaleString('pt-BR')} km demarcada no mapa!`,
      }
      break
    }
    case 'detector_clima':
      result = {
        powerId: params.powerId,
        climateClue: { climate: dest.climate, biome: dest.biome },
        message: `Clima: ${dest.climate} • Bioma: ${dest.biome}`,
      }
      break
    case 'passaporte_secreto': {
      const hemisphere = dest.lat >= 0 ? 'Hemisfério Norte' : 'Hemisfério Sul'
      const rawCultural = isDynInf
        ? `Idioma predominante: ${dest.languageName || 'local'} • Moeda oficial: ${dest.currencyName || 'local'} • Localizado no ${hemisphere}.`
        : redactGeoPowerSpoilers(dest.culturalFact, dest)
      result = {
        powerId: params.powerId,
        culturalClue: rawCultural,
        message: `Pista cultural: ${rawCultural}`,
      }
      break
    }
    case 'visao_historica': {
      const hemisphere = dest.lat >= 0 ? 'Hemisfério Norte' : 'Hemisfério Sul'
      const rawHist = isDynInf
        ? `Região de influência histórica em ${dest.continent} (${hemisphere}), marcada por bioma ${dest.biome.toLowerCase()} e clima ${dest.climate.toLowerCase()}.`
        : redactGeoPowerSpoilers(dest.historicalFact, dest)
      result = {
        powerId: params.powerId,
        historicalClue: rawHist,
        message: `Pista histórica: ${rawHist}`,
      }
      break
    }
    case 'tempo_extra':
      result = {
        powerId: params.powerId,
        extraSeconds: powerEffects.extraTimeSeconds,
        message: `+${powerEffects.extraTimeSeconds} segundos adicionados à sua rodada!`,
      }
      break
    case 'palpite_duplo':
      result = { powerId: params.powerId, enableDoubleGuess: true, message: 'Palpite Duplo ativo! Marque 2 pontos no mapa — vale o mais próximo.' }
      break
  }

  me.energy = Math.max(0, me.energy - def.energyCost)
  me.powersUsedCount = { ...(me.powersUsedCount || {}), [params.powerId]: usedTotal + 1 }
  me.activeRoundPowers[rKey][params.powerId] = result

  await saveGeoRoom(params.sb, params.room)
  return { ok: true, result, energyRemaining: me.energy }
}

function computeSurvivalTotalMatchRounds(
  room: StoredGeoRoom,
  participants: GeoRoomParticipantState[]
): number {
  let maxRoundIdx = -1
  for (const p of participants) {
    for (const k of Object.keys(p.roundSubmissions || {})) {
      const idx = Number(k)
      if (Number.isInteger(idx) && idx > maxRoundIdx) maxRoundIdx = idx
    }
  }
  if (maxRoundIdx < 0) return 0
  return Math.min(room.rounds_payload.length || maxRoundIdx + 1, maxRoundIdx + 1)
}

function buildPodiumEntry(
  p: GeoRoomParticipantState,
  idx: number,
  mode: GeoModeId | string
) {
  const subs = Object.values(p.roundSubmissions || {})
  const validSubs = subs.filter(
    s => s && !s.timedOut && s.lat !== null && s.lng !== null && Number.isFinite(s.distanceKm)
  )
  const { avgErrorKm, bestErrorKm } = computeMatchErrorStats(validSubs.map(s => s.distanceKm))
  const countriesHit = validSubs.filter(s => s.hitCountry).length
  return {
    rank: idx + 1,
    playerId: p.playerId,
    playerName: p.playerName,
    turma: p.turma,
    team: p.team,
    avatarUrl: p.avatarUrl,
    totalScore: p.totalScore,
    isBot: p.isBot,
    hasLeft: Boolean(p.hasLeft),
    leftReason: p.leftReason || null,
    eliminatedRound: p.eliminatedRound,
    roundsCompleted: subs.length,
    avgErrorKm,
    bestErrorKm,
    countriesHit,
    survivedAll: mode === 'sobrevivencia' && !p.hasLeft && p.eliminatedRound === null,
  }
}

function buildSurvivalArenaTimeline(
  room: StoredGeoRoom,
  participants: GeoRoomParticipantState[],
  viewerPlayerId: string,
  destMap: Map<string, GeoDestination>
): GeoSurvivalRoundLog[] {
  if (room.mode !== 'sobrevivencia') return []
  const totalRounds = computeSurvivalTotalMatchRounds(room, participants)
  if (totalRounds <= 0) return []
  const viewer = participants.find(p => p.playerId === viewerPlayerId)
  const logs: GeoSurvivalRoundLog[] = []

  for (let idx = 0; idx < totalRounds; idx++) {
    const rKey = String(idx)
    const entries = participants
      .map(p => ({ p, sub: p.roundSubmissions?.[rKey] }))
      .filter((x): x is { p: GeoRoomParticipantState; sub: NonNullable<GeoRoomParticipantState['roundSubmissions'][string]> } =>
        Boolean(x.sub)
      )
    if (entries.length === 0) continue

    const rMeta = room.rounds_payload[idx]
    const dest = rMeta
      ? room.room_config?.dynamicDestinations?.[rMeta.destinationId] || destMap.get(rMeta.destinationId)
      : null

    const rankedWinner = [...entries].sort((a, b) => {
      const aValid = !a.sub.timedOut && a.sub.lat !== null && a.sub.lng !== null
      const bValid = !b.sub.timedOut && b.sub.lat !== null && b.sub.lng !== null
      if (aValid !== bValid) return aValid ? -1 : 1
      if (a.sub.distanceKm !== b.sub.distanceKm) return a.sub.distanceKm - b.sub.distanceKm
      return b.sub.roundScore - a.sub.roundScore
    })[0]

    const eliminatedCandidates = participants.filter(p => p.eliminatedRound === idx)
    const eliminated =
      eliminatedCandidates.find(p => p.leftReason !== 'voluntary_left') ||
      eliminatedCandidates[0] ||
      null
    const elimSub = eliminated?.roundSubmissions?.[rKey] || null
    const elimHasValidDist = Boolean(
      elimSub && !elimSub.timedOut && elimSub.lat !== null && elimSub.lng !== null && Number.isFinite(elimSub.distanceKm)
    )
    const winnerHasValidDist = Boolean(
      rankedWinner &&
        !rankedWinner.sub.timedOut &&
        rankedWinner.sub.lat !== null &&
        rankedWinner.sub.lng !== null &&
        Number.isFinite(rankedWinner.sub.distanceKm)
    )

    const aliveAfterCount = participants.filter(p => {
      if (p.eliminatedRound !== null && p.eliminatedRound !== undefined && p.eliminatedRound <= idx) {
        return false
      }
      if (p.hasLeft && (p.eliminatedRound === null || p.eliminatedRound === undefined)) {
        return false
      }
      return true
    }).length

    logs.push({
      roundIndex: idx,
      destinationName: dest?.name || 'Destino',
      city: dest?.city || '',
      country: dest?.country || '',
      countryCode: dest?.countryCode || '',
      eliminatedPlayerId: eliminated?.playerId || null,
      eliminatedPlayerName: eliminated?.playerName || null,
      eliminatedIsBot: Boolean(eliminated?.isBot),
      eliminatedDistanceKm: elimHasValidDist ? elimSub!.distanceKm : null,
      eliminatedScore: elimSub ? elimSub.roundScore : null,
      roundWinnerPlayerId: rankedWinner?.p.playerId || null,
      roundWinnerPlayerName: rankedWinner?.p.playerName || null,
      roundWinnerIsBot: Boolean(rankedWinner?.p.isBot),
      roundWinnerDistanceKm: winnerHasValidDist ? rankedWinner.sub.distanceKm : null,
      roundWinnerScore: rankedWinner ? rankedWinner.sub.roundScore : null,
      aliveAfterCount,
      playedByViewer: Boolean(viewer?.roundSubmissions?.[rKey]),
    })
  }

  return logs
}

export async function finalizeGeoMatchForPlayer(params: {
  sb: any
  room: StoredGeoRoom
  playerId: string
  playerName: string
  turma?: string
  avatarCompose?: Record<string, any> | null
  geoCosmetics?: GeoCosmeticsSelection
}) {
  return withRoomLock(`finalize:${params.playerId}:${params.room.id}`, async () => {
  const { sb, room, playerId } = params
  const isGlobalRace = room.mode === 'corrida_global'
  const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
  const participants = sortGeoMatchParticipants(room.room_config?.participants || [], room.mode)
  const meIdx = participants.findIndex(p => p.playerId === playerId)
  const me = meIdx >= 0 ? participants[meIdx] : null
  if (!me) return null

  const dailyKey = room.mode === 'desafio_diario' ? getTodayDateKeyBr() : null
  const dailyReceiptKey = dailyKey ? `play_geoguess_daily_receipt:${playerId}:${dailyKey}` : null
  const receiptKey = `play_geoguess_match_receipt:${playerId}:${room.id}`
  const crateClaimKey = makeCrateClaimKey(playerId, 'geoguess', room.id)
  try {
    const keysToCheck = [receiptKey, crateClaimKey]
    if (dailyReceiptKey) keysToCheck.push(dailyReceiptKey)
    const { data: rows } = await sb
      .from('configuracoes')
      .select('chave, valor')
      .in('chave', keysToCheck)
    const existingReceipt = (rows || []).find((r: any) => r.chave === receiptKey)
    const existingClaim = (rows || []).find((r: any) => r.chave === crateClaimKey)
    const existingDailyReceipt = dailyReceiptKey
      ? (rows || []).find((r: any) => r.chave === dailyReceiptKey)
      : null
    if (existingReceipt?.valor && typeof existingReceipt.valor === 'object') {
      return await buildGeoMatchSummaryReadOnly({
        sb,
        room,
        viewerPlayerId: playerId,
        receipt: existingReceipt.valor as Record<string, any>,
        claimedCrate:
          existingClaim?.valor && typeof existingClaim.valor === 'object'
            ? (existingClaim.valor as Record<string, any>)
            : null,
      })
    }
    if (existingDailyReceipt?.valor && typeof existingDailyReceipt.valor === 'object') {
      return await buildGeoMatchSummaryReadOnly({
        sb,
        room,
        viewerPlayerId: playerId,
        receipt: {
          ...(existingDailyReceipt.valor as Record<string, any>),
          xpAwarded: 0,
          coinsAwarded: 0,
          geoXpAwarded: 0,
          crateEligible: false,
          crateChancePct: null,
          crateTier: null,
          alreadyCompletedDailyToday: true,
        },
        claimedCrate: null,
      })
    }
  } catch (err) {
    console.error('[geoguess] Error loading match receipts:', err)
  }

  const rank = meIdx + 1
  const hasAnySubmissionInMatch = participants.some(
    p => Object.keys(p.roundSubmissions || {}).length > 0
  )
  const isSolo = !modeDef.isMultiplayer && participants.length <= 1
  const subs = Object.values(me.roundSubmissions || {})
  const validSubs = subs.filter(s => !s.timedOut && s.lat !== null && s.lng !== null)
  const hasScoredPlay = validSubs.length > 0 && me.totalScore > 0
  const countriesHit = validSubs.filter(s => s.hitCountry).length
  const citiesHit = validSubs.filter(s => s.hitCity).length
  const perfectGuesses = validSubs.filter(s => s.moments?.includes('PERFECT_GUESS')).length
  const { avgErrorKm: avgErrOrNull, bestErrorKm: bestErrOrNull } = computeMatchErrorStats(
    validSubs.map(s => s.distanceKm)
  )
  const avgErr = avgErrOrNull ?? 0
  const bestErr = bestErrOrNull ?? 0
  const avgScore = subs.length > 0 ? Math.round(me.totalScore / subs.length) : 0
  const resolvedScope = resolveGeoScopeConfig(room.room_config?.geoScope, modeDef.mapScope)
  const playedRoundIndices = getPlayedRoundIndices(room, me)
  const { summaryRoundKeys, maxPossibleScore } = computePlayedSummaryRoundsAndMax({
    room,
    me,
    participants,
  })

  const usesTeams = roomUsesTeams(room.mode, room.room_config?.teamFormat)
  const hasTeams =
    usesTeams ||
    participants.some(p => p.team === 'Equipe Azul' || p.team === 'Equipe Âmbar')
  const teamStandings = hasTeams
    ? ['Equipe Azul', 'Equipe Âmbar']
        .map(teamName => {
          const members = participants.filter(p => p.team === teamName)
          return {
            team: teamName,
            totalScore: members.reduce((acc, p) => acc + p.totalScore, 0),
            members: members.length,
          }
        })
        .sort((a, b) => b.totalScore - a.totalScore)
    : null
  const winningTeam =
    teamStandings && teamStandings.length > 0
      ? teamStandings.length >= 2 && teamStandings[0].totalScore === teamStandings[1].totalScore
        ? null
        : teamStandings[0].team
      : null
  const turmaStandings =
    room.mode === 'interclasses' ? computeTurmaStandings(participants) : null

  const isVoluntaryEarlyExit = Boolean(
    me.hasLeft &&
      (me.leftReason === 'voluntary_left' ||
        (room.mode !== 'sobrevivencia' && me.eliminatedRound === null))
  )
  const otherHumans = participants.filter(p => !p.isBot && p.playerId !== playerId)
  const opponentVoluntarilyLeft =
    room.mode === 'duelo_geografico' &&
    otherHumans.length > 0 &&
    otherHumans.every(p => p.hasLeft && p.leftReason === 'voluntary_left')

  const isWinner = isVoluntaryEarlyExit
    ? false
    : room.mode === 'sobrevivencia'
      ? rank === 1 && hasScoredPlay && hasAnySubmissionInMatch && me.eliminatedRound === null && !me.hasLeft
      : room.mode === 'corrida_global'
        ? room.room_config?.closedReason === 'all_humans_left' && !room.room_config?.botsSimulatedToEnd
          ? false
          : rank === 1 && hasScoredPlay && hasAnySubmissionInMatch
        : room.mode === 'duelo_geografico' && opponentVoluntarilyLeft
          ? !me.hasLeft && hasScoredPlay && hasAnySubmissionInMatch
          : usesTeams && teamStandings
            ? Boolean(winningTeam && me.team === winningTeam && hasAnySubmissionInMatch && teamStandings[0].totalScore > 0)
            : isSolo
              ? isQualifiedGeoWin(
                  {
                    mode: room.mode,
                    is_winner: false,
                    total_score: me.totalScore,
                    countries_hit: countriesHit,
                    perfect_guesses: perfectGuesses,
                    rounds_data: me.roundSubmissions,
                  },
                  maxPossibleScore
                )
              : rank === 1 && hasScoredPlay && hasAnySubmissionInMatch

  // Solo Medal evaluation (Bronze / Silver / Gold / Platinum) per country / region / world
  let soloMedal: GeoSoloMedalTier = 'none'
  let previousSoloMedal: GeoSoloMedalTier = 'none'
  let isNewRecord = false
  let medalUpgraded = false
  const scopeKey = getScopeKey(room.room_config?.geoScope, room.mode)
  const isChallengeScope = scopeKey.startsWith('challenge:')
  const scopeLabel = isChallengeScope ? (modeDef.name || resolvedScope.scopeLabel) : resolvedScope.scopeLabel

  const matchMoments = new Set<GeoMomentId>()
  for (const s of subs) {
    for (const m of s.moments || []) matchMoments.add(m)
  }
  if (isWinner && avgScore >= 3800) {
    matchMoments.add('GLOBAL_DOMINATION')
  }

  const [cfg, passport, allDests, prevStats, profileRoleRow] = await Promise.all([
    getImpactoPlayConfig({ bypassCache: true }),
    loadGeoPassport(sb, playerId),
    loadAllGeoDestinations(sb),
    getPlayerGeoStats(sb, playerId),
    sb
      .from('play_profiles')
      .select('role')
      .eq('player_id', playerId)
      .maybeSingle()
      .then((r: any) => r?.data || null, () => null),
  ])
  const isStaffNoXp = Boolean(profileRoleRow && profileRoleRow.role !== 'student')
  const mult = getEffectiveRewardMultipliers(cfg, 'geoguess')
  const careerCfg = cfg.rules.geoguessCareer
  const matchPreview = {
    mode: room.mode,
    is_winner: isWinner,
    total_score: me.totalScore,
    countries_hit: countriesHit,
    perfect_guesses: perfectGuesses,
    rounds_data: me.roundSubmissions,
  }
  const isValidGeoMatch = isValidCompletedGeoMatch(matchPreview)
  const isQualifiedWin = isQualifiedGeoWin(matchPreview, maxPossibleScore)
  const rawXp = isValidGeoMatch
    ? Math.min(240, Math.round(25 + me.totalScore / 185 + countriesHit * 12 + perfectGuesses * 20 + (isQualifiedWin ? 35 : 0)))
    : Math.min(15, Math.round(me.totalScore / 200))
  const rawCoins = isValidGeoMatch
    ? Math.min(95, Math.round(8 + me.totalScore / 540 + countriesHit * 4 + perfectGuesses * 8 + (isQualifiedWin ? 18 : 0)))
    : Math.min(5, Math.round(me.totalScore / 500))
  const xpAwarded = isStaffNoXp ? 0 : applyRewardMultiplier(rawXp, mult.xpMultiplier)
  const coinsAwarded = applyRewardMultiplier(rawCoins, mult.coinsMultiplier)
  const geoXpGainFactor = Math.max(0.1, (100 + Number(careerCfg?.geoXpGainAdjustPct || 0)) / 100)
  const baseGeoXp = isValidGeoMatch
    ? Math.round(35 + me.totalScore / 135 + perfectGuesses * 20 + (isQualifiedWin ? 30 : 0))
    : 0
  const geoXpAwarded = isStaffNoXp ? 0 : Math.max(0, Math.round(baseGeoXp * geoXpGainFactor))

  // Capture career progress BEFORE updating passport
  const prevCareer = evaluateGeoCareerProgress(passport, careerCfg)
  const prevRankLevel = prevCareer.rank.level

  // Update Passport
  if (isSolo) {
    passport.soloMedals = passport.soloMedals || {}
    const existingMedal = passport.soloMedals[scopeKey]
    const merged = mergeSoloMedalRecord(existingMedal, {
      scopeKey,
      scopeType: isChallengeScope
        ? 'challenge'
        : room.room_config?.geoScope?.type || (room.mode === 'brasil_explorer' ? 'country' : 'world'),
      scopeLabel,
      countryCode: isChallengeScope
        ? undefined
        : room.room_config?.geoScope?.countryCode || (room.mode === 'brasil_explorer' ? 'BR' : undefined),
      score: me.totalScore,
      maxPossibleScore,
    })
    previousSoloMedal = merged.previousSoloMedal
    soloMedal = merged.soloMedal
    medalUpgraded = merged.medalUpgraded
    isNewRecord = merged.isNewRecord
    passport.soloMedals[scopeKey] = merged.record
  }
  const destMap = await loadAllGeoDestinationsMap(sb)

  const discoveredSet = new Set(passport.discoveredDestinations)
  const countryMap = new Map(passport.discoveredCountries.map(c => [c.code, c]))
  const monumentMap = new Map(passport.discoveredMonuments.map(m => [m.id, m]))
  const newContinentsCompleted: GeoContinent[] = []
  let newlyDiscoveredCountries = 0

  let currentHitCombo = 0
  let bestHitComboInMatch = 0
  for (const rIdx of playedRoundIndices) {
    const rMeta = room.rounds_payload[rIdx]
    const sub = me.roundSubmissions?.[String(rIdx)]
    if (!sub || sub.timedOut || sub.lat === null || sub.lng === null) {
      currentHitCombo = 0
      continue
    }
    const evMult = getGeoEventScoreMultiplier(rMeta?.eventId, room.room_config?.eventEffects)
    const unmultScore = Math.round((sub.roundScore || 0) / evMult)
    if (sub.hitCountry || unmultScore >= 2400) {
      currentHitCombo += 1
      bestHitComboInMatch = Math.max(bestHitComboInMatch, currentHitCombo)
    } else {
      currentHitCombo = 0
    }
    const dest = rMeta
      ? room.room_config?.dynamicDestinations?.[rMeta.destinationId] || destMap.get(rMeta.destinationId)
      : null
    if (!dest) continue
    discoveredSet.add(dest.id)

    if (sub.hitCountry || unmultScore >= 2400) {
      const existingC = countryMap.get(dest.countryCode)
      if (!existingC) {
        newlyDiscoveredCountries++
        countryMap.set(dest.countryCode, {
          code: dest.countryCode,
          name: dest.country,
          continent: dest.continent,
          firstVisitedAt: new Date().toISOString(),
          visits: 1,
          bestErrorKm: sub.distanceKm,
        })
      } else {
        existingC.visits += 1
        existingC.bestErrorKm = Math.min(existingC.bestErrorKm, sub.distanceKm)
      }
    }

    if (!monumentMap.has(dest.id) && (unmultScore >= 2200 || sub.hitCountry)) {
      monumentMap.set(dest.id, {
        id: dest.id,
        name: dest.name,
        country: dest.country,
        countryCode: dest.countryCode,
        continent: dest.continent,
        discoveredAt: new Date().toISOString(),
        bestErrorKm: sub.distanceKm,
        curiosity: dest.curiosity,
      })
    }
  }

  passport.geoXp = isStaffNoXp ? 0 : passport.geoXp + geoXpAwarded
  passport.discoveredDestinations = Array.from(discoveredSet)
  passport.discoveredCountries = Array.from(countryMap.values())
  passport.discoveredMonuments = Array.from(monumentMap.values())
  passport.stats.continentComboBest = Math.max(
    Number(passport.stats.continentComboBest || 0),
    bestHitComboInMatch
  )

  // Update full anti-repetition history (curated IDs, 360° zones, URL hashes, collections, countries)
  const playedDestsThisMatch: GeoDestination[] = []
  for (const rIdxStr of Object.keys(me.roundSubmissions || {})) {
    const rMeta = room.rounds_payload[Number(rIdxStr)]
    if (!rMeta?.destinationId) continue
    const dynDest = room.room_config?.dynamicDestinations?.[rMeta.destinationId]
    const resolvedDest = dynDest || destMap.get(rMeta.destinationId)
    if (resolvedDest) playedDestsThisMatch.push(resolvedDest)
  }
  const historyDelta = extractHistoryFromDestinations(playedDestsThisMatch)
  applyHistoryToPassportStats(passport.stats, historyDelta)
  recordDealtHistoryForPlayer(sb, playerId, playedDestsThisMatch, { persistAsync: false })

  // Check continental completion using capped shared target (counting approved curated + infinite discoveries)
  const activeApprovedDests = allDests.filter(
    d => d.isActive !== false && (d.approvalStatus || 'approved') === 'approved'
  )
  const completedSet = new Set(passport.completedContinents)
  for (const cont of ALL_GEO_CONTINENTS) {
    if (completedSet.has(cont) || cont === 'Antártida') continue
    const totalInCont = activeApprovedDests.filter(d => d.continent === cont).length
    const curatedDiscoveredIds = activeApprovedDests
      .filter(d => d.continent === cont && discoveredSet.has(d.id))
      .map(d => d.id)
    const monumentDiscoveredIds = passport.discoveredMonuments
      .filter(m => m.continent === cont)
      .map(m => m.id)
    const countriesInCont = passport.discoveredCountries.filter(c => c.continent === cont).length
    const uniqueDiscoveredCount = new Set([...curatedDiscoveredIds, ...monumentDiscoveredIds]).size
    const discoveredInCont = Math.max(uniqueDiscoveredCount, countriesInCont)
    const target = getContinentMasteryTarget(totalInCont)
    if (totalInCont > 0 && discoveredInCont >= target) {
      completedSet.add(cont)
      newContinentsCompleted.push(cont)
    }
  }
  passport.completedContinents = Array.from(completedSet)

  const isHardcoreMatch = isGeoHardcoreMode(room.mode)
  const isChallengeMatch = isGeoChallengeMode(room.mode)
  const prevMatches = passport.stats.matchesPlayed
  passport.stats.matchesPlayed += isValidGeoMatch ? 1 : 0
  passport.stats.wins += isQualifiedWin ? 1 : 0
  passport.stats.perfectGuesses += perfectGuesses
  passport.stats.countriesHit += countriesHit
  passport.stats.citiesHit += citiesHit
  passport.stats.bestScore = Math.max(passport.stats.bestScore, me.totalScore)
  if (isChallengeMatch && isValidGeoMatch) {
    passport.stats.challengeMatchesPlayed = Number(passport.stats.challengeMatchesPlayed || 0) + 1
  }
  if (isHardcoreMatch && isValidGeoMatch) {
    passport.stats.hardcoreMatchesPlayed = Number(passport.stats.hardcoreMatchesPlayed || 0) + 1
  }
  if (avgErrOrNull !== null) {
    passport.stats.avgErrorKm =
      prevMatches > 0 && passport.stats.avgErrorKm > 0
        ? Math.round((passport.stats.avgErrorKm * prevMatches + avgErrOrNull) / (prevMatches + 1))
        : avgErrOrNull
  }
  if (bestErrOrNull !== null) {
    passport.stats.bestErrorKm =
      passport.stats.bestErrorKm === null
        ? bestErrOrNull
        : Math.min(passport.stats.bestErrorKm, bestErrOrNull)
  }
  passport.stats.bestErrorKm = reconcilePassportBestErrorKm(passport)

  if (room.mode === 'desafio_diario' && isValidGeoMatch) {
    const todayKey = getTodayDateKeyBr()
    if (passport.stats.lastDailyKey !== todayKey) {
      passport.stats.dailyStreak = (passport.stats.dailyStreak || 0) + 1
      passport.stats.lastDailyKey = todayKey
    }
  }

  // Evaluate new career rank & claim one-time rank-up bonuses
  const nextCareer = evaluateGeoCareerProgress(passport, careerCfg)
  const claimedRankBonuses = new Set<number>(
    Array.isArray(passport.stats.claimedRankBonuses) ? passport.stats.claimedRankBonuses : []
  )
  let rankBonusXp = 0
  let rankBonusCoins = 0
  let newlyReachedRankLevel: number | null = null
  if (!isStaffNoXp && nextCareer.rank.level > prevRankLevel) {
    newlyReachedRankLevel = nextCareer.rank.level
    if (careerCfg?.rankUpRewardsEnabled !== false) {
      for (const r of nextCareer.ranks) {
        if (r.level > 1 && r.level <= nextCareer.rank.level && !claimedRankBonuses.has(r.level)) {
          rankBonusXp += applyRewardMultiplier(r.rewardXp, mult.xpMultiplier)
          rankBonusCoins += applyRewardMultiplier(r.rewardCoins, mult.coinsMultiplier)
          claimedRankBonuses.add(r.level)
        }
      }
    }
  }
  passport.stats.claimedRankBonuses = Array.from(claimedRankBonuses).sort((a, b) => a - b)

  await saveGeoPassport(sb, playerId, passport, careerCfg)

  // Save match row (DB + fallback)
  const raceClockStartMs = room.room_config?.raceClockStartedAt
    ? new Date(room.room_config.raceClockStartedAt).getTime()
    : null
  const racePausedTotalMs = Number(room.room_config?.racePausedTotalMs || 0)
  const raceTotalLimitSec = Number(room.room_config?.totalTimeSec || room.round_duration_sec || 180)
  const durationSec = isGlobalRace && me.raceClockStartedAt
    ? Math.min(
        raceTotalLimitSec,
        Math.max(
          1,
          Math.round(getParticipantRaceElapsedMs(me, raceTotalLimitSec * 1000, Date.now()) / 1000)
        )
      )
    : isGlobalRace && raceClockStartMs
      ? Math.min(raceTotalLimitSec, Math.max(1, Math.round((Date.now() - raceClockStartMs - racePausedTotalMs) / 1000)))
      : room.started_at
        ? Math.max(15, Math.round((Date.now() - new Date(room.started_at).getTime()) / 1000))
        : room.round_count * 35

  const matchRow = {
    room_id: UUID_RE.test(room.id) ? room.id : null,
    player_id: playerId,
    player_name: params.playerName,
    turma: params.turma || '',
    mode: room.mode,
    team: me.team,
    avatar_compose: params.avatarCompose || null,
    geo_cosmetics: params.geoCosmetics || null,
    final_rank: rank,
    is_winner: isWinner,
    total_score: me.totalScore,
    avg_error_km: avgErr,
    best_error_km: bestErr,
    countries_hit: countriesHit,
    perfect_guesses: perfectGuesses,
    moments: Array.from(matchMoments),
    powers_used: Object.keys(me.powersUsedCount || {}),
    rounds_data: me.roundSubmissions,
    eliminated_round: me.eliminatedRound,
    xp_awarded: xpAwarded,
    coins_awarded: coinsAwarded,
    geo_xp_awarded: geoXpAwarded,
    duration_seconds: durationSec,
    session_verified: true,
    finished_at: new Date().toISOString(),
  }

  let mpErr: any = true
  if (isGeoTableAvailable('play_geoguess_match_players')) {
    const res = await sb.from('play_geoguess_match_players').insert(matchRow)
    mpErr = res?.error || null
    if (mpErr) markGeoTableMissing('play_geoguess_match_players', mpErr)
  }

  const medalCounts = nextCareer.statsSnapshot.medalCounts
  const nextStats = {
    player_id: playerId,
    game_id: 'geoguess',
    matches_played: prevStats.matchesPlayed + (isValidGeoMatch ? 1 : 0),
    wins: prevStats.wins + (isQualifiedWin ? 1 : 0),
    losses: prevStats.losses + (isValidGeoMatch && !isQualifiedWin ? 1 : 0),
    draws: 0,
    xp_earned: prevStats.xpEarned + xpAwarded + rankBonusXp,
    coins_earned: prevStats.coinsEarned + coinsAwarded + rankBonusCoins,
    eliminations_total: 0,
    best_eliminations_match: 0,
    best_score: Math.max(prevStats.bestScore, me.totalScore),
    best_mass: 0,
    best_width_scale: 1,
    powers_used_total: Number(prevStats.extraStats.powersUsedTotal || 0) + Object.values(me.powersUsedCount || {}).reduce((a, b) => a + b, 0),
    mega_cores_eaten: 0,
    gems_eaten: 0,
    play_time_seconds: Number(prevStats.extraStats.playTimeSeconds || 0) + durationSec,
    extra_stats: {
      geoXp: passport.geoXp,
      countriesCount: passport.discoveredCountries.length,
      monumentsCount: passport.discoveredMonuments.length,
      completedContinents: passport.completedContinents,
      perfectGuesses: passport.stats.perfectGuesses,
      citiesHit: passport.stats.citiesHit,
      avgErrorKm: passport.stats.avgErrorKm,
      bestErrorKm: passport.stats.bestErrorKm,
      dailyStreak: passport.stats.dailyStreak,
      hardcoreMatches: Number(passport.stats.hardcoreMatchesPlayed || 0),
      challengeMatches: Number(passport.stats.challengeMatchesPlayed || 0),
      silverPlusMedals: medalCounts.silverPlus,
      goldPlusMedals: medalCounts.goldPlus,
      platinumMedals: medalCounts.platinum,
      rankLevel: nextCareer.rank.level,
      explorerTitle: nextCareer.rank.title,
      continentComboBest: passport.stats.continentComboBest,
      powersUsedTotal: Number(prevStats.extraStats.powersUsedTotal || 0) + Object.values(me.powersUsedCount || {}).reduce((a, b) => a + b, 0),
      playTimeSeconds: Number(prevStats.extraStats.playTimeSeconds || 0) + durationSec,
    },
    updated_at: new Date().toISOString(),
  }

  let gsErr: any = null
  if (!isStaffNoXp) {
    const res = await sb.from('play_player_game_stats').upsert(nextStats, { onConflict: 'player_id,game_id' })
    gsErr = res?.error || null
  }

  if (!isStaffNoXp && (mpErr || gsErr)) {
    try {
      const { data: existing } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', `geoguess_player_stats_${playerId}`)
        .maybeSingle()
      const prevRecent = Array.isArray(existing?.valor?.recentMatches) ? existing.valor.recentMatches : []
      await sb.from('configuracoes').upsert(
        {
          chave: `geoguess_player_stats_${playerId}`,
          valor: {
            stats: nextStats,
            recentMatches: [{ id: `geo-${Date.now()}`, joined_at: new Date().toISOString(), ...matchRow }, ...prevRecent].slice(0, 50),
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'chave' }
      )
    } catch {}
  }

  // Update GeoGuess missions cleanly (skipped completely in collaborator mode)
  if (!isStaffNoXp) try {
    const missionsCatalog = await getCachedMissionsCatalog(sb)
    const activeIds = getActiveMissionIdSetForPeriod(missionsCatalog || [])
    const missionDiffPct = Number(cfg.rules.missionDifficultyAdjustPct || 0)
    const increments: Record<string, number> = {
      geoguess_match_completed: isValidGeoMatch ? 1 : 0,
      geoguess_win: isQualifiedWin ? 1 : 0,
      geoguess_country_hit: countriesHit,
      geoguess_city_hit: citiesHit,
      geoguess_perfect_guess: perfectGuesses,
      geoguess_brazil_match:
        isValidGeoMatch &&
        (room.mode === 'brasil_explorer' ||
          room.room_config?.geoScope?.countryCode === 'BR' ||
          room.room_config?.geoScope?.type === 'brazil_region')
          ? 1
          : 0,
      geoguess_daily_match:
        isValidGeoMatch && room.mode === 'desafio_diario' && me.totalScore >= Math.round(maxPossibleScore * 0.6) ? 1 : 0,
      geoguess_challenge_match: isValidGeoMatch && isChallengeMatch ? 1 : 0,
      geoguess_hardcore_match: isValidGeoMatch && isHardcoreMatch ? 1 : 0,
    }
    const epicSnapshots: Record<string, number> = {
      geoguess_countries_discovered: passport.discoveredCountries.length,
      geoguess_medals_gold_plus: medalCounts.goldPlus,
      geoguess_continents_completed: passport.completedContinents.filter(c => c !== 'Antártida').length,
      geoguess_monuments_discovered: passport.discoveredMonuments.length,
    }
    const matching = (missionsCatalog || []).filter(
      (m: any) =>
        m.is_active !== false &&
        activeIds.has(m.id) &&
        ((increments[m.criteria] || 0) > 0 || (m.type === 'epic' && m.criteria in epicSnapshots))
    )
    if (matching.length > 0) {
      const { data: existingRows } = await sb
        .from('play_student_missions')
        .select('*')
        .eq('player_id', playerId)
        .in('mission_id', matching.map((m: any) => m.id))
      const mapRows = new Map<string, any>()
      for (const r of existingRows || []) mapRows.set(`${r.mission_id}:${r.period_key}`, r)
      const nowIso = new Date().toISOString()
      const upserts = []
      for (const m of matching) {
        const pk = getPeriodKey(m.type)
        const prev = mapRows.get(`${m.id}:${pk}`)
        if (prev?.claimed_at) continue
        const target = getEffectiveMissionTarget(Math.max(1, Number(m.target_count || 1)), missionDiffPct)
        const prevVal = Number(prev?.current_count || 0)
        const nextVal =
          m.type === 'epic' && m.criteria in epicSnapshots
            ? Math.max(prevVal, epicSnapshots[m.criteria])
            : prevVal + (increments[m.criteria] || 0)
        if (nextVal <= prevVal) continue
        upserts.push({
          player_id: playerId,
          mission_id: m.id,
          period_key: pk,
          current_count: nextVal,
          completed_at: nextVal >= target ? prev?.completed_at || nowIso : prev?.completed_at || null,
        })
      }
      if (upserts.length > 0) {
        await sb.from('play_student_missions').upsert(upserts, { onConflict: 'player_id,mission_id,period_key' })
      }
    }
  } catch {}

  const progressRes = await awardPlayProgress(playerId, {
    xpToAdd: isStaffNoXp ? 0 : xpAwarded + rankBonusXp,
    coinsToAdd: coinsAwarded + rankBonusCoins,
    applyStreakBonus: !isStaffNoXp && isValidGeoMatch,
  })

  const effectiveSoloCrate = isSolo || participants.length <= 1
  const activeTeams = (teamStandings || []).filter(t => t.members > 0)
  let crateTeamBased = false
  let crateTeamRank: number | undefined
  let crateTotalTeams: number | undefined
  let isTeamDraw = false
  let isTeamWinner = false

  if (!effectiveSoloCrate && usesTeams && activeTeams.length >= 2) {
    crateTeamBased = true
    crateTotalTeams = activeTeams.length
    const myTeamIdx = activeTeams.findIndex(t => t.team === me.team)
    crateTeamRank = myTeamIdx >= 0 ? myTeamIdx + 1 : undefined
    isTeamDraw =
      hasAnySubmissionInMatch &&
      activeTeams[0].totalScore > 0 &&
      activeTeams[0].totalScore === activeTeams[1].totalScore
  } else if (
    !effectiveSoloCrate &&
    room.mode === 'interclasses' &&
    turmaStandings &&
    turmaStandings.length >= 2
  ) {
    const myTurmaKey = normalizeTurmaText(String(me.turma || '').trim() || 'Sem turma') || 'sem_turma'
    const myTurmaIdx = turmaStandings.findIndex(
      t => (normalizeTurmaText(t.turma) || 'sem_turma') === myTurmaKey
    )
    if (myTurmaIdx >= 0) {
      crateTeamBased = true
      crateTotalTeams = turmaStandings.length
      crateTeamRank = myTurmaIdx + 1
      isTeamDraw =
        hasAnySubmissionInMatch &&
        turmaStandings[0].totalScore > 0 &&
        turmaStandings[0].totalScore === turmaStandings[1].totalScore
      isTeamWinner =
        !isVoluntaryEarlyExit &&
        !isTeamDraw &&
        crateTeamRank === 1 &&
        turmaStandings[0].totalScore > 0
    }
  }

  const isIndividualTopTie =
    !effectiveSoloCrate &&
    !crateTeamBased &&
    !isVoluntaryEarlyExit &&
    !opponentVoluntarilyLeft &&
    hasScoredPlay &&
    participants.length >= 2 &&
    participants[0].totalScore > 0 &&
    participants[0].totalScore === participants[1].totalScore &&
    me.totalScore === participants[0].totalScore &&
    (room.mode !== 'sobrevivencia' ||
      (me.eliminatedRound === participants[0].eliminatedRound && !me.hasLeft))

  const isCrateDraw = crateTeamBased ? isTeamDraw : isIndividualTopTie
  const effectiveCrateWinner =
    crateTeamBased && room.mode === 'interclasses' && !(usesTeams && activeTeams.length >= 2)
      ? isTeamWinner
      : isWinner && !isCrateDraw
  const roundsPlayedForCrate = Math.max(1, playedRoundIndices.length || room.round_count)
  const crateOutcome = resolveGeoCrateOutcome({
    isSolo: effectiveSoloCrate,
    isWinner: effectiveCrateWinner,
    isDraw: isCrateDraw,
    rank,
    totalParticipants: participants.length,
    teamBased: crateTeamBased,
    teamRank: crateTeamRank,
    totalTeams: crateTotalTeams,
  })
  const crateEvalInput = {
    source: 'geoguess' as const,
    outcome: crateOutcome,
    correctCount: countriesHit,
    totalQuestions: roundsPlayedForCrate,
    detailedScore: me.totalScore,
    playerLevel: Number(progressRes?.profile?.level || 1),
    rank,
    totalParticipants: participants.length,
    teamBased: crateTeamBased,
    teamRank: crateTeamRank,
    totalTeams: crateTotalTeams,
    geoStats: {
      mode: room.mode,
      isSolo: effectiveSoloCrate,
      isDraw: isCrateDraw,
      isHardcore: isHardcoreMatch,
      isChallenge: isChallengeMatch,
      totalScore: me.totalScore,
      maxPossibleScore,
      roundsPlayed: roundsPlayedForCrate,
      countriesHit,
      citiesHit,
      perfectGuesses,
      avgErrorKm: avgErr,
      soloMedal,
      finalRank: rank,
      totalParticipants: participants.length,
      teamBased: crateTeamBased,
      teamRank: crateTeamRank,
      totalTeams: crateTotalTeams,
      durationSeconds: durationSec,
    },
  }
  const canRollGeoCrate = isValidGeoMatch && !isVoluntaryEarlyExit
  const crateDrop = canRollGeoCrate
    ? await resolveOrRollCrateDrop({
        sb,
        playerId,
        source: 'geoguess',
        matchId: room.id,
        chancePct: cfg.rewardCrateChancePct,
        evaluationInput: crateEvalInput,
      })
    : {
        eligible: false,
        chancePct: null as number | null,
        tier: null,
        tierWeights: null,
        positionLabel: null,
        alreadyClaimed: false,
      }
  const crateEval = evaluateCrateTier(crateEvalInput)
  const resolvedCrateTier = crateDrop.eligible ? crateDrop.tier || crateEval.tier : null
  const resolvedCrateWeights = crateDrop.eligible
    ? crateDrop.tierWeights || crateEval.tierWeights
    : null
  const resolvedCratePositionLabel = crateDrop.positionLabel || crateEval.positionLabel

  const geoRankUpPayload =
    newlyReachedRankLevel && newlyReachedRankLevel > prevRankLevel
      ? {
          level: nextCareer.rank.level,
          title: nextCareer.rank.title,
          emoji: nextCareer.rank.emoji,
          bonusXp: rankBonusXp,
          bonusCoins: rankBonusCoins,
        }
      : null

  const receiptPayload = {
    mode: room.mode,
    isSolo: effectiveSoloCrate,
    isDraw: isCrateDraw,
    rank,
    totalParticipants: participants.length,
    isWinner,
    teamBased: crateTeamBased,
    teamRank: crateTeamRank ?? null,
    totalTeams: crateTotalTeams ?? null,
    countriesHit,
    citiesHit,
    perfectGuesses,
    avgErrorKm: avgErr,
    durationSeconds: durationSec,
    roundCount: roundsPlayedForCrate,
    totalScore: me.totalScore,
    maxPossibleScore,
    xpAwarded,
    coinsAwarded,
    geoXpAwarded,
    isStaffNoXp,
    geoRankUp: geoRankUpPayload,
    newlyDiscoveredCountries,
    newContinentsCompleted,
    crateEligible: crateDrop.eligible,
    crateChancePct: canRollGeoCrate ? crateDrop.chancePct : null,
    crateTier: resolvedCrateTier,
    crateTierWeights: resolvedCrateWeights,
    cratePositionLabel: resolvedCratePositionLabel,
    soloMedal,
    previousSoloMedal,
    isNewRecord,
    medalUpgraded,
    scopeKey,
    scopeLabel,
    leftEarly: Boolean(me.hasLeft),
    leftReason: me.leftReason || null,
    eliminatedRound: me.eliminatedRound ?? null,
    finishedAt: new Date().toISOString(),
  }

  try {
    const receiptUpserts: Array<{ chave: string; valor: any; updated_at: string }> = [
      {
        chave: receiptKey,
        valor: receiptPayload,
        updated_at: new Date().toISOString(),
      },
    ]
    if (dailyReceiptKey && isValidGeoMatch) {
      receiptUpserts.push({
        chave: dailyReceiptKey,
        valor: receiptPayload,
        updated_at: new Date().toISOString(),
      })
    }
    const { error: receiptErr } = await sb
      .from('configuracoes')
      .upsert(receiptUpserts, { onConflict: 'chave' })
    if (receiptErr) {
      console.error('[geoguess] Failed saving match receipt:', receiptErr)
    }
  } catch (err) {
    console.error('[geoguess] Exception saving match receipt:', err)
  }
  const roundSummaries: GeoMatchRoundSummary[] = summaryRoundKeys.map(idx => {
    const rMeta = room.rounds_payload[idx]
    const dest = rMeta
      ? room.room_config?.dynamicDestinations?.[rMeta.destinationId] || destMap.get(rMeta.destinationId)
      : null
    const sub = me.roundSubmissions?.[String(idx)]
    const ev = rMeta?.eventId ? GEOGUESS_EVENTS[rMeta.eventId] : null
    const hasValidSub = Boolean(sub && !sub.timedOut && sub.lat !== null && sub.lng !== null && Number.isFinite(sub.distanceKm))
    return {
      roundIndex: idx,
      destinationId: rMeta?.destinationId || `r-${idx}`,
      destinationName: dest?.name || 'Destino',
      city: dest?.city || '',
      country: dest?.country || '',
      countryCode: dest?.countryCode || '',
      targetLat: dest?.lat ?? 0,
      targetLng: dest?.lng ?? 0,
      guessLat: hasValidSub ? sub!.lat : null,
      guessLng: hasValidSub ? sub!.lng : null,
      distanceKm: hasValidSub ? sub!.distanceKm : 0,
      roundScore: sub?.roundScore ?? 0,
      maxScore: Math.round(5000 * getGeoEventScoreMultiplier(rMeta?.eventId, room.room_config?.eventEffects)),
      timedOut: !hasValidSub,
      eventId: rMeta?.eventId || null,
    }
  })

  return {
    rank,
    isWinner,
    isSolo,
    modeId: room.mode,
    modeName: modeDef.name,
    mapScope: resolvedScope.mapScope,
    maxPossibleScore,
    durationSeconds: durationSec,
    roundSummaries,
    totalScore: me.totalScore,
    avgErrorKm: avgErr,
    bestErrorKm: bestErr,
    countriesHit,
    citiesHit,
    perfectGuesses,
    moments: Array.from(matchMoments),
    xpAwarded,
    coinsAwarded,
    geoXpAwarded,
    isStaffNoXp,
    geoRankUp: geoRankUpPayload,
    newlyDiscoveredCountries,
    newContinentsCompleted,
    crateEligible: crateDrop.eligible,
    crateChancePct: canRollGeoCrate ? crateDrop.chancePct : null,
    crateTier: resolvedCrateTier,
    crateTierWeights: resolvedCrateWeights,
    cratePositionLabel: resolvedCratePositionLabel,
    crateAlreadyClaimed: Boolean(crateDrop.alreadyClaimed),
    crateClaimedSummary: null,
    soloMedal,
    previousSoloMedal,
    isNewRecord,
    medalUpgraded,
    scopeKey,
    scopeLabel,
    teamFormat: room.room_config?.teamFormat || null,
    teamStandings,
    turmaStandings,
    winningTeam,
    isSpectatorSummary: false,
    alreadyCompletedDailyToday: false,
    leftEarly: Boolean(me.hasLeft),
    leftReason: me.leftReason || null,
    eliminatedRound: me.eliminatedRound ?? null,
    unlimitedRounds: Boolean(room.room_config?.unlimitedRounds),
    roundsCompleted: subs.length,
    totalMatchRounds:
      room.mode === 'sobrevivencia'
        ? computeSurvivalTotalMatchRounds(room, participants)
        : undefined,
    survivalArenaTimeline:
      room.mode === 'sobrevivencia'
        ? buildSurvivalArenaTimeline(room, participants, playerId, destMap)
        : undefined,
    rewardsClaimed: true,
    leveledUp: Boolean(progressRes?.leveledUp),
    newLevel: progressRes?.newLevel,
    oldLevel: progressRes?.oldLevel,
    newlyUnlockedAchievements: progressRes?.newlyUnlockedAchievements || [],
    newlyUnlockedAchievementDetails: progressRes?.newlyUnlockedAchievementDetails || [],
    careerInfo: nextCareer,
    profile: progressRes?.profile || null,
    podium: participants.slice(0, 60).map((p, idx) => buildPodiumEntry(p, idx, room.mode)),
  }
  })
}

export async function buildGeoMatchSummaryReadOnly(params: {
  sb: any
  room: StoredGeoRoom
  viewerPlayerId: string
  receipt?: Record<string, any> | null
  claimedCrate?: Record<string, any> | null
}) {
  const { sb, room, viewerPlayerId, receipt } = params
  let resolvedClaimedCrate = params.claimedCrate
  if (resolvedClaimedCrate === undefined && receipt?.crateEligible) {
    try {
      const { data: claimRow } = await sb
        .from('configuracoes')
        .select('valor')
        .eq('chave', makeCrateClaimKey(viewerPlayerId, 'geoguess', room.id))
        .maybeSingle()
      resolvedClaimedCrate =
        claimRow?.valor && typeof claimRow.valor === 'object'
          ? (claimRow.valor as Record<string, any>)
          : null
    } catch {
      resolvedClaimedCrate = null
    }
  }
  const isGlobalRace = room.mode === 'corrida_global'
  const modeDef = GEOGUESS_MODES.find(m => m.id === room.mode) || GEOGUESS_MODES[0]
  const participants = sortGeoMatchParticipants(room.room_config?.participants || [], room.mode)
  if (participants.length === 0) return null

  const foundIdx = participants.findIndex(p => p.playerId === viewerPlayerId)
  const isSpectatorSummary = foundIdx === -1
  const meIdx = foundIdx >= 0 ? foundIdx : 0
  const me = participants[meIdx]
  if (!me) return null

  const rank = meIdx + 1
  const hasAnySubmissionInMatch = participants.some(
    p => Object.keys(p.roundSubmissions || {}).length > 0
  )
  const isSolo = !modeDef.isMultiplayer && participants.length <= 1
  const resolvedScope = resolveGeoScopeConfig(room.room_config?.geoScope, modeDef.mapScope)
  const subs = Object.values(me.roundSubmissions || {})
  const validSubs = subs.filter(s => !s.timedOut && s.lat !== null && s.lng !== null)
  const hasScoredPlay = validSubs.length > 0 && me.totalScore > 0
  const countriesHit = validSubs.filter(s => s.hitCountry).length
  const citiesHit = validSubs.filter(s => s.hitCity).length
  const perfectGuesses = validSubs.filter(s => s.moments?.includes('PERFECT_GUESS')).length
  const { avgErrorKm: avgErrOrNull, bestErrorKm: bestErrOrNull } = computeMatchErrorStats(
    validSubs.map(s => s.distanceKm)
  )
  const avgErr = avgErrOrNull ?? 0
  const bestErr = bestErrOrNull ?? 0
  const avgScore = subs.length > 0 ? Math.round(me.totalScore / subs.length) : 0
  const { summaryRoundKeys, maxPossibleScore } = computePlayedSummaryRoundsAndMax({
    room,
    me,
    participants,
  })

  const usesTeams = roomUsesTeams(room.mode, room.room_config?.teamFormat)
  const hasTeams =
    usesTeams ||
    participants.some(p => p.team === 'Equipe Azul' || p.team === 'Equipe Âmbar')
  const teamStandings = hasTeams
    ? ['Equipe Azul', 'Equipe Âmbar']
        .map(teamName => {
          const members = participants.filter(p => p.team === teamName)
          return {
            team: teamName,
            totalScore: members.reduce((acc, p) => acc + p.totalScore, 0),
            members: members.length,
          }
        })
        .sort((a, b) => b.totalScore - a.totalScore)
    : null
  const winningTeam =
    teamStandings && teamStandings.length > 0
      ? teamStandings.length >= 2 && teamStandings[0].totalScore === teamStandings[1].totalScore
        ? null
        : teamStandings[0].team
      : null
  const turmaStandings =
    room.mode === 'interclasses' ? computeTurmaStandings(participants) : null
  const isVoluntaryEarlyExitReadOnly = Boolean(
    me.hasLeft &&
      (me.leftReason === 'voluntary_left' ||
        (room.mode !== 'sobrevivencia' && me.eliminatedRound === null))
  )
  const otherHumansReadOnly = participants.filter(p => !p.isBot && p.playerId !== viewerPlayerId)
  const opponentVoluntarilyLeftReadOnly =
    room.mode === 'duelo_geografico' &&
    otherHumansReadOnly.length > 0 &&
    otherHumansReadOnly.every(p => p.hasLeft && p.leftReason === 'voluntary_left')

  const isWinner = isVoluntaryEarlyExitReadOnly
    ? false
    : room.mode === 'sobrevivencia'
      ? rank === 1 && hasScoredPlay && hasAnySubmissionInMatch && me.eliminatedRound === null && !me.hasLeft
      : room.mode === 'corrida_global'
        ? room.room_config?.closedReason === 'all_humans_left' && !room.room_config?.botsSimulatedToEnd
          ? false
          : rank === 1 && hasScoredPlay && hasAnySubmissionInMatch
        : room.mode === 'duelo_geografico' && opponentVoluntarilyLeftReadOnly
          ? !me.hasLeft && hasScoredPlay && hasAnySubmissionInMatch
          : usesTeams && teamStandings
            ? Boolean(winningTeam && me.team === winningTeam && hasAnySubmissionInMatch && teamStandings[0].totalScore > 0)
            : isSolo
              ? isQualifiedGeoWin(
                  {
                    mode: room.mode,
                    is_winner: false,
                    total_score: me.totalScore,
                    countries_hit: countriesHit,
                    perfect_guesses: perfectGuesses,
                    rounds_data: me.roundSubmissions,
                  },
                  maxPossibleScore
                )
              : rank === 1 && hasScoredPlay && hasAnySubmissionInMatch

  const matchMoments = new Set<GeoMomentId>()
  for (const s of subs) {
    for (const m of s.moments || []) matchMoments.add(m)
  }
  if (isWinner && avgScore >= 3800) {
    matchMoments.add('GLOBAL_DOMINATION')
  }

  const destMap = await loadAllGeoDestinationsMap(sb)

  const endMs = room.ended_at ? new Date(room.ended_at).getTime() : Date.now()
  const raceClockStartMs = room.room_config?.raceClockStartedAt
    ? new Date(room.room_config.raceClockStartedAt).getTime()
    : null
  const racePausedTotalMs = Number(room.room_config?.racePausedTotalMs || 0)
  const raceTotalLimitSec = Number(room.room_config?.totalTimeSec || room.round_duration_sec || 180)
  const durationSec = isGlobalRace && me.raceClockStartedAt
    ? Math.min(
        raceTotalLimitSec,
        Math.max(
          1,
          Math.round(getParticipantRaceElapsedMs(me, raceTotalLimitSec * 1000, endMs) / 1000)
        )
      )
    : isGlobalRace && raceClockStartMs
      ? Math.min(raceTotalLimitSec, Math.max(1, Math.round((endMs - raceClockStartMs - racePausedTotalMs) / 1000)))
      : room.started_at
        ? Math.max(15, Math.round((endMs - new Date(room.started_at).getTime()) / 1000))
        : room.round_count * 35

  const roundSummaries: GeoMatchRoundSummary[] = summaryRoundKeys.map(idx => {
    const rMeta = room.rounds_payload[idx]
    const dest = rMeta
      ? room.room_config?.dynamicDestinations?.[rMeta.destinationId] || destMap.get(rMeta.destinationId)
      : null
    const sub = me.roundSubmissions?.[String(idx)]
    const ev = rMeta?.eventId ? GEOGUESS_EVENTS[rMeta.eventId] : null
    const hasValidSub = Boolean(sub && !sub.timedOut && sub.lat !== null && sub.lng !== null && Number.isFinite(sub.distanceKm))
    return {
      roundIndex: idx,
      destinationId: rMeta?.destinationId || `r-${idx}`,
      destinationName: dest?.name || 'Destino',
      city: dest?.city || '',
      country: dest?.country || '',
      countryCode: dest?.countryCode || '',
      targetLat: dest?.lat ?? 0,
      targetLng: dest?.lng ?? 0,
      guessLat: hasValidSub ? sub!.lat : null,
      guessLng: hasValidSub ? sub!.lng : null,
      distanceKm: hasValidSub ? sub!.distanceKm : 0,
      roundScore: sub?.roundScore ?? 0,
      maxScore: Math.round(5000 * getGeoEventScoreMultiplier(rMeta?.eventId, room.room_config?.eventEffects)),
      timedOut: !hasValidSub,
      eventId: rMeta?.eventId || null,
    }
  })

  return {
    rank,
    isWinner,
    isSolo,
    isSpectatorSummary,
    alreadyCompletedDailyToday: Boolean(receipt?.alreadyCompletedDailyToday),
    modeId: room.mode,
    modeName: modeDef.name,
    mapScope: resolvedScope.mapScope,
    maxPossibleScore,
    durationSeconds: durationSec,
    roundSummaries,
    totalScore: me.totalScore,
    avgErrorKm: avgErr,
    bestErrorKm: bestErr,
    countriesHit,
    citiesHit,
    perfectGuesses,
    moments: Array.from(matchMoments),
    xpAwarded: Number(receipt?.xpAwarded || 0),
    coinsAwarded: Number(receipt?.coinsAwarded || 0),
    geoXpAwarded: Number(receipt?.geoXpAwarded || 0),
    isStaffNoXp: Boolean(receipt?.isStaffNoXp),
    geoRankUp: receipt?.geoRankUp || null,
    newlyDiscoveredCountries: Number(receipt?.newlyDiscoveredCountries || 0),
    newContinentsCompleted: Array.isArray(receipt?.newContinentsCompleted) ? receipt.newContinentsCompleted : [],
    crateEligible: Boolean(receipt?.crateEligible),
    crateChancePct: typeof receipt?.crateChancePct === 'number' ? receipt.crateChancePct : null,
    crateTier: receipt?.crateTier || null,
    crateTierWeights:
      receipt?.crateTierWeights && typeof receipt.crateTierWeights === 'object'
        ? receipt.crateTierWeights
        : null,
    cratePositionLabel:
      typeof receipt?.cratePositionLabel === 'string' ? receipt.cratePositionLabel : null,
    crateAlreadyClaimed: Boolean(resolvedClaimedCrate?.winner),
    crateClaimedSummary: resolvedClaimedCrate?.winner
      ? {
          tier: resolvedClaimedCrate.tier || null,
          winner: {
            name: resolvedClaimedCrate.winner.name,
            subtitle: resolvedClaimedCrate.winner.subtitle,
            rarity: resolvedClaimedCrate.winner.rarity,
          },
        }
      : null,
    soloMedal: (receipt?.soloMedal as GeoSoloMedalTier) || (isSolo ? evaluateSoloMedal(me.totalScore, maxPossibleScore) : 'none'),
    previousSoloMedal: (receipt?.previousSoloMedal as GeoSoloMedalTier) || 'none',
    isNewRecord: Boolean(receipt?.isNewRecord),
    medalUpgraded: Boolean(receipt?.medalUpgraded),
    scopeKey: receipt?.scopeKey || getScopeKey(room.room_config?.geoScope, room.mode),
    scopeLabel: receipt?.scopeLabel || resolvedScope.scopeLabel,
    teamFormat: room.room_config?.teamFormat || null,
    teamStandings,
    turmaStandings,
    winningTeam,
    leftEarly: Boolean(receipt?.leftEarly ?? me.hasLeft),
    leftReason: (receipt?.leftReason ?? me.leftReason) || null,
    eliminatedRound: receipt?.eliminatedRound ?? me.eliminatedRound ?? null,
    unlimitedRounds: Boolean(room.room_config?.unlimitedRounds),
    roundsCompleted: subs.length,
    totalMatchRounds:
      room.mode === 'sobrevivencia'
        ? computeSurvivalTotalMatchRounds(room, participants)
        : undefined,
    survivalArenaTimeline:
      room.mode === 'sobrevivencia'
        ? buildSurvivalArenaTimeline(room, participants, viewerPlayerId, destMap)
        : undefined,
    rewardsClaimed: Boolean(receipt),
    leveledUp: false,
    profile: null,
    podium: participants.slice(0, 60).map((p, idx) => buildPodiumEntry(p, idx, room.mode)),
  }
}

export async function finalizePendingGeoParticipants(
  sb: any,
  room: StoredGeoRoom,
  opts?: { excludePlayerIds?: string[]; onlyLeftParticipants?: boolean }
): Promise<void> {
  if (room.status !== 'finished' || !room.started_at) return
  const participants = room.room_config?.participants || []
  const anySub = participants.some(p => Object.keys(p.roundSubmissions || {}).length > 0)
  if (!anySub) return

  const excluded = new Set(opts?.excludePlayerIds || [])
  const candidates = participants.filter(p => {
    if (p.isBot) return false
    if (excluded.has(p.playerId)) return false
    if (opts?.onlyLeftParticipants && !p.hasLeft) return false
    const subs = Object.values(p.roundSubmissions || {})
    const hasValidSub = subs.some(s => s && !s.timedOut && s.lat !== null && s.lng !== null)
    if (!hasValidSub && p.leftReason !== 'eliminated_left') return false
    return true
  })

  if (candidates.length === 0) return

  const receiptKeys = candidates.map(p => `play_geoguess_match_receipt:${p.playerId}:${room.id}`)
  const existingReceiptKeys = new Set<string>()
  try {
    const { data: rows } = await sb
      .from('configuracoes')
      .select('chave')
      .in('chave', receiptKeys)
    for (const row of rows || []) {
      if (row?.chave) existingReceiptKeys.add(String(row.chave))
    }
  } catch {}

  const pendingCandidates = candidates.filter(
    p => !existingReceiptKeys.has(`play_geoguess_match_receipt:${p.playerId}:${room.id}`)
  )
  if (pendingCandidates.length === 0) return

  await Promise.allSettled(
    pendingCandidates.map(async p => {
      try {
        const { data: profile } = await sb
          .from('play_profiles')
          .select('*')
          .eq('player_id', p.playerId)
          .maybeSingle()
          .then((r: any) => r, () => ({ data: null }))
        const cosRes = await loadGeoCosmeticsSafe(sb, p.playerId, profile)
        await finalizeGeoMatchForPlayer({
          sb,
          room,
          playerId: p.playerId,
          playerName: p.playerName,
          turma: p.turma,
          avatarCompose: profile
            ? {
                avatarUrl: profile?.selected_avatar_url,
                backgroundUrl: profile?.selected_background_url,
                borderUrl: profile?.selected_border_url,
                stickerUrls: profile?.equipped_sticker_urls,
              }
            : { avatarUrl: p.avatarUrl },
          geoCosmetics: cosRes.cosmetics,
        })
      } catch (err) {
        console.error('[geoguess] finalizePendingGeoParticipants error for', p.playerId, err)
      }
    })
  )
}

export interface PlayerGeoPendingMatch {
  id: string
  code: string
  mode: GeoModeId
  modeName: string
  modeEmoji: string
  title: string
  status: string
  isSolo: boolean
  hasLeft: boolean
  leftReason: 'eliminated_left' | 'voluntary_left' | null
  myScore: number
  myRoundsCompleted: number
  myEliminatedRound: number | null
  currentRound: number
  roundCount: number
  unlimitedRounds: boolean
  aliveTotalCount: number
  humanCount: number
  myRaceFinished: boolean
  raceFinishedHumansCount: number
  raceTotalHumansCount: number
  survivalFinishedCount: number
  survivalTotalCount: number
  raceRemainingMs: number | null
  raceEndsAt: string | null
  createdAt: string
  startedAt: string | null
}

export interface PlayerGeoSettledMatch {
  id: string
  code: string
  mode: GeoModeId
  modeName: string
  modeEmoji: string
  title: string
  finalRank: number
  totalParticipants: number
  isWinner: boolean
  totalScore: number
  xpAwarded: number
  coinsAwarded: number
  geoXpAwarded: number
  crateEligible: boolean
  crateTier?: string | null
  crateAlreadyClaimed: boolean
  leftReason: 'eliminated_left' | 'voluntary_left' | null
  eliminatedRound: number | null
  winnerName?: string | null
  winnerIsBot?: boolean
  winnerScore?: number | null
  endedAt: string
}

export async function reconcileAndLoadPlayerGeoRooms(
  sb: any,
  playerId: string,
  opts?: { includeSettledHours?: number; prefetchedActiveRooms?: StoredGeoRoom[] }
): Promise<{
  pendingMatches: PlayerGeoPendingMatch[]
  recentSettledMatches: PlayerGeoSettledMatch[]
}> {
  if (!playerId) return { pendingMatches: [], recentSettledMatches: [] }

  const nowMs = Date.now()
  const settledHours = opts?.includeSettledHours ?? 24
  const settledCutoffMs = nowMs - settledHours * 60 * 60 * 1000
  const finishedQuerySinceIso = new Date(nowMs - Math.max(48, settledHours * 2) * 60 * 60 * 1000).toISOString()

  const activePromise = opts?.prefetchedActiveRooms
    ? Promise.resolve({
        data: opts.prefetchedActiveRooms.filter(
          r => r && (r.status === 'playing' || r.status === 'revealing')
        ),
      })
    : isGeoTableAvailable('play_geoguess_rooms')
      ? sb
          .from('play_geoguess_rooms')
          .select('*')
          .in('status', ['playing', 'revealing'])
          .order('created_at', { ascending: false })
          .limit(60)
          .then((r: any) => {
            if (r?.error) markGeoTableMissing('play_geoguess_rooms', r.error)
            return r
          }, () => ({ data: [] }))
      : Promise.resolve({ data: [] })

  const [activeRes, finishedRes, idxEntries] = await Promise.all([
    activePromise,
    isGeoTableAvailable('play_geoguess_rooms')
      ? sb
          .from('play_geoguess_rooms')
          .select('*')
          .eq('status', 'finished')
          .gte('created_at', finishedQuerySinceIso)
          .order('ended_at', { ascending: false })
          .limit(60)
          .then((r: any) => {
            if (r?.error) markGeoTableMissing('play_geoguess_rooms', r.error)
            return r
          }, () => ({ data: [] }))
      : Promise.resolve({ data: [] }),
    readRoomIndex(sb),
  ])

  const byId = new Map<string, StoredGeoRoom>()
  for (const r of activeRes?.data || []) if (r?.id) byId.set(r.id, r as StoredGeoRoom)
  for (const r of finishedRes?.data || []) if (r?.id) byId.set(r.id, r as StoredGeoRoom)

  const relevantIdxIds = idxEntries
    .filter(e => {
      if (!e?.id || byId.has(e.id)) return false
      const isMine =
        e.host_player_id === playerId ||
        (Array.isArray(e.participantIds) && e.participantIds.includes(playerId))
      if (!isMine) return false
      if (e.status !== 'finished') return true
      const refMs = new Date(e.ended_at || e.created_at || 0).getTime()
      return Number.isFinite(refMs) && refMs >= settledCutoffMs
    })
    .slice(0, 60)
    .map(e => e.id)

  if (relevantIdxIds.length > 0) {
    const loaded = await loadRoomsByIdsFromConfig(sb, relevantIdxIds)
    for (const r of loaded) {
      if (r?.id && !byId.has(r.id)) byId.set(r.id, r)
    }
  }

  // Only consult legacy monolithic blob if index has not been populated yet
  if (idxEntries.length === 0) {
    const legacy = await readLegacyVirtualRooms(sb)
    for (const r of legacy) if (r?.id && !byId.has(r.id)) byId.set(r.id, r)
  }

  const myRooms = Array.from(byId.values()).filter(
    r =>
      Boolean(r.started_at) &&
      (r.room_config?.participants || []).some(p => !p.isBot && p.playerId === playerId)
  )

  const activeAfterReconcile: StoredGeoRoom[] = []
  const finishedRooms: StoredGeoRoom[] = []

  for (const r of myRooms) {
    if (r.status === 'finished') {
      finishedRooms.push(r)
      continue
    }

    const probe = structuredClone(r)
    const rec = reconcileGeoRoomState(probe, nowMs, { skipRaceExpiryClose: true })
    const raceSyncProbe = syncExpiredRaceParticipants(probe as any, nowMs)
    const raceExpired = isGlobalRaceRoomExpired(probe as any, nowMs, 0)
    const needsSurvivalAdvance = shouldAdvanceSurvivalBots(probe, nowMs)
    const needsAutoResolve = shouldAutoResolveWaitingRound(probe, nowMs)

    if (
      rec.shouldClose ||
      rec.mutated ||
      raceSyncProbe.mutated ||
      raceExpired ||
      needsSurvivalAdvance ||
      needsAutoResolve
    ) {
      try {
        await withRoomLock(r.id, async () => {
          const fresh = (await loadGeoRoom(sb, r.id)) || r
          const wasFinished = fresh.status === 'finished'
          if (wasFinished) {
            finishedRooms.push(fresh)
            return
          }
          const freshRec = reconcileGeoRoomState(fresh, nowMs, { skipRaceExpiryClose: true })
          const freshRaceSync = syncExpiredRaceParticipants(fresh as any, nowMs)
          let dirty = freshRec.mutated || freshRec.shouldClose || freshRaceSync.mutated

          if (shouldAdvanceSurvivalBots(fresh, nowMs)) {
            const survRes = await advanceSurvivalBots(sb, fresh, nowMs)
            if (survRes.mutated) dirty = true
          }
          if (freshRec.shouldClose && hasUnresolvedSurvivalBotMatch(fresh)) {
            const anySub = (fresh.room_config?.participants || []).some(
              p => Object.keys(p.roundSubmissions || {}).length > 0
            )
            if (anySub) {
              await advanceSurvivalBots(sb, fresh, nowMs, {
                fastForward: true,
                allowFinished: true,
              })
              dirty = true
            }
          }

          if (isGlobalRaceRoomExpired(fresh as any, nowMs, 0)) {
            if (fresh.room_config) {
              fresh.room_config.botsSimulatedToEnd = true
            }
            const endsAtMs = fresh.room_config?.raceEndsAt
              ? new Date(fresh.room_config.raceEndsAt).getTime()
              : 0
            fresh.status = 'finished'
            fresh.ended_at = new Date(nowMs).toISOString()
            fresh.room_config.closedReason = 'race_expired'
            await advanceGlobalRaceBots(sb, fresh, Math.max(nowMs, endsAtMs), { allowFinished: true })
            dirty = true
          }

          if (shouldAutoResolveWaitingRound(fresh, nowMs)) {
            const rMeta = fresh.rounds_payload[fresh.current_round]
            const dest = rMeta ? await resolveRoomDestination(sb, fresh, rMeta.destinationId) : null
            if (dest) {
              await resolveMultiplayerRound({
                sb,
                room: fresh,
                roundIndex: fresh.current_round,
                destination: dest,
                applyTimeoutToMissing: true,
              })
              fresh.room_config.lastActivityAt = new Date(nowMs).toISOString()
              dirty = true
            }
          }

          if (dirty) {
            await saveGeoRoom(sb, fresh)
          }

          if (fresh.status === 'finished') {
            finishedRooms.push(fresh)
            await finalizePendingGeoParticipants(sb, fresh)
          } else {
            activeAfterReconcile.push(fresh)
          }
        })
      } catch {
        activeAfterReconcile.push(r)
      }
    } else {
      activeAfterReconcile.push(r)
    }
  }

  // Batch fetch receipts & crate claims for all finished rooms
  const receiptMap = new Map<string, Record<string, any>>()
  const claimMap = new Map<string, Record<string, any>>()
  if (finishedRooms.length > 0) {
    const keys: string[] = []
    for (const r of finishedRooms) {
      keys.push(`play_geoguess_match_receipt:${playerId}:${r.id}`)
      keys.push(makeCrateClaimKey(playerId, 'geoguess', r.id))
    }
    try {
      const { data: rows } = await sb
        .from('configuracoes')
        .select('chave, valor')
        .in('chave', keys)
      for (const row of rows || []) {
        if (!row?.chave || !row?.valor || typeof row.valor !== 'object') continue
        if (String(row.chave).startsWith('play_geoguess_match_receipt:')) {
          const rid = String(row.chave).split(':').slice(2).join(':')
          receiptMap.set(rid, row.valor as Record<string, any>)
        } else {
          const prefix = makeCrateClaimKey(playerId, 'geoguess', '')
          if (String(row.chave).startsWith(prefix)) {
            const rid = String(row.chave).slice(prefix.length)
            claimMap.set(rid, row.valor as Record<string, any>)
          }
        }
      }
    } catch {}
  }

  // Settle any finished room missing a receipt for this player
  const newlySettledIds = new Set<string>()
  const roomsToSettle: Array<{ room: StoredGeoRoom; me: GeoRoomParticipantState }> = []
  for (const r of finishedRooms) {
    if (receiptMap.has(r.id)) continue
    const parts = r.room_config?.participants || []
    const anySub = parts.some(p => Object.keys(p.roundSubmissions || {}).length > 0)
    if (!anySub) continue
    const me = parts.find(p => !p.isBot && p.playerId === playerId)
    if (!me) continue
    const subs = Object.values(me.roundSubmissions || {})
    const hasValidSub = subs.some(s => s && !s.timedOut && s.lat !== null && s.lng !== null)
    if (!hasValidSub && me.leftReason !== 'eliminated_left') continue
    roomsToSettle.push({ room: r, me })
  }

  if (roomsToSettle.length > 0) {
    const { data: sharedProfile } = await sb
      .from('play_profiles')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle()
      .then((res: any) => res, () => ({ data: null }))
    const sharedCosRes = await loadGeoCosmeticsSafe(sb, playerId, sharedProfile)

    await Promise.allSettled(
      roomsToSettle.map(async ({ room: r, me }) => {
        const parts = r.room_config?.participants || []
        try {
          const summary = await finalizeGeoMatchForPlayer({
            sb,
            room: r,
            playerId,
            playerName: me.playerName,
            turma: me.turma,
            avatarCompose: sharedProfile
              ? {
                  avatarUrl: sharedProfile?.selected_avatar_url,
                  backgroundUrl: sharedProfile?.selected_background_url,
                  borderUrl: sharedProfile?.selected_border_url,
                  stickerUrls: sharedProfile?.equipped_sticker_urls,
                }
              : { avatarUrl: me.avatarUrl },
            geoCosmetics: sharedCosRes.cosmetics,
          })
          if (summary) {
            newlySettledIds.add(r.id)
            receiptMap.set(r.id, {
              rank: summary.rank,
              totalParticipants: summary.podium?.length || parts.length,
              isWinner: summary.isWinner,
              totalScore: summary.totalScore,
              xpAwarded: summary.xpAwarded,
              coinsAwarded: summary.coinsAwarded,
              geoXpAwarded: summary.geoXpAwarded,
              crateEligible: summary.crateEligible,
              crateTier: summary.crateTier || null,
              leftReason: summary.leftReason || me.leftReason || null,
              eliminatedRound: summary.eliminatedRound ?? me.eliminatedRound ?? null,
            })
          }
        } catch {}
      })
    )
  }

  const pendingMatches: PlayerGeoPendingMatch[] = activeAfterReconcile
    .map(r => {
      const modeDef = GEOGUESS_MODES.find(m => m.id === r.mode) || GEOGUESS_MODES[0]
      const parts = r.room_config?.participants || []
      const me = parts.find(p => !p.isBot && p.playerId === playerId)
      if (!me) return null
      const isGlobalRace = r.mode === 'corrida_global'
      const raceTotalTimeSec = isGlobalRace
        ? Number(r.room_config?.totalTimeSec || r.round_duration_sec || 180)
        : null
      const raceTotalMs = (raceTotalTimeSec || 180) * 1000
      const raceHasPersonalClock = Boolean(me.raceClockStartedAt || me.raceFinishedAt)
      const raceClockStarted = isGlobalRace && (raceHasPersonalClock || Boolean(r.room_config?.raceClockStartedAt))
      const raceRemainingMs = isGlobalRace
        ? !raceClockStarted
          ? raceTotalMs
          : raceHasPersonalClock
            ? getParticipantRaceRemainingMs(me, raceTotalMs, nowMs)
            : r.room_config?.raceEndsAt
              ? Math.max(
                  0,
                  new Date(r.room_config.raceEndsAt).getTime() -
                    (r.room_config.racePauseStartedAt
                      ? new Date(r.room_config.racePauseStartedAt).getTime()
                      : nowMs)
                )
              : 0
        : null

      const raceTotalHumans = isGlobalRace ? parts.filter(p => !p.isBot) : []
      const raceFinishedHumansCount = isGlobalRace
        ? raceTotalHumans.filter(
            p =>
              Boolean(p.raceFinishedAt) ||
              Boolean(p.hasLeft) ||
              isParticipantRaceExpired(p, raceTotalMs, nowMs, 0)
          ).length
        : 0
      const myRaceFinished = Boolean(
        isGlobalRace &&
          (me.raceFinishedAt || isParticipantRaceExpired(me, raceTotalMs, nowMs, 0))
      )
      const isSurv = r.mode === 'sobrevivencia'
      const survivalTotalCount = isSurv ? parts.length : 0
      const survivalFinishedCount = isSurv
        ? parts.filter(p => Boolean(p.hasLeft) || p.eliminatedRound !== null).length
        : 0

      return {
        id: r.id,
        code: r.code,
        mode: r.mode,
        modeName: modeDef.name,
        modeEmoji: modeDef.emoji,
        title: r.title || modeDef.name,
        status: r.status,
        isSolo: !isGeoLobbyRoom(r),
        hasLeft: Boolean(me.hasLeft),
        leftReason: me.leftReason || null,
        myScore: Number(me.totalScore || 0),
        myRoundsCompleted: Object.keys(me.roundSubmissions || {}).length,
        myEliminatedRound: me.eliminatedRound ?? null,
        currentRound: isGlobalRace ? (me.currentRoundIndex ?? 0) : r.current_round,
        roundCount: r.round_count,
        unlimitedRounds: Boolean(r.room_config?.unlimitedRounds),
        aliveTotalCount: parts.filter(p => !p.hasLeft && p.eliminatedRound === null).length,
        humanCount: parts.filter(p => !p.isBot && !p.hasLeft).length,
        myRaceFinished,
        raceFinishedHumansCount,
        raceTotalHumansCount: raceTotalHumans.length,
        survivalFinishedCount,
        survivalTotalCount,
        raceRemainingMs,
        raceEndsAt: r.room_config?.raceEndsAt || null,
        createdAt: r.created_at,
        startedAt: r.started_at || null,
      } satisfies PlayerGeoPendingMatch
    })
    .filter(Boolean) as PlayerGeoPendingMatch[]

  const recentSettledMatches: PlayerGeoSettledMatch[] = finishedRooms
    .filter(r => {
      const endMs = new Date(r.ended_at || r.created_at).getTime()
      if (!Number.isFinite(endMs) || endMs < settledCutoffMs) return false
      const parts = r.room_config?.participants || []
      const anySub = parts.some(p => Object.keys(p.roundSubmissions || {}).length > 0)
      if (!anySub) return false
      const me = parts.find(p => !p.isBot && p.playerId === playerId)
      return Boolean(
        me?.hasLeft ||
          newlySettledIds.has(r.id) ||
          (r.mode === 'corrida_global' && me?.raceFinishedAt) ||
          (r.mode === 'sobrevivencia' && me?.eliminatedRound !== null)
      )
    })
    .map(r => {
      const modeDef = GEOGUESS_MODES.find(m => m.id === r.mode) || GEOGUESS_MODES[0]
      const parts = r.room_config?.participants || []
      const me = parts.find(p => !p.isBot && p.playerId === playerId)!
      const receipt = receiptMap.get(r.id)
      const claim = claimMap.get(r.id)
      const sorted = sortGeoMatchParticipants(parts, r.mode)
      const winner = sorted[0] && sorted[0].totalScore > 0 ? sorted[0] : null
      const computedRank = Math.max(1, sorted.findIndex(p => p.playerId === playerId) + 1)
      return {
        id: r.id,
        code: r.code,
        mode: r.mode,
        modeName: modeDef.name,
        modeEmoji: modeDef.emoji,
        title: r.title || modeDef.name,
        finalRank: Number(receipt?.rank || computedRank),
        totalParticipants: Number(receipt?.totalParticipants || parts.length),
        isWinner: Boolean(receipt?.isWinner),
        totalScore: Number(receipt?.totalScore ?? me.totalScore ?? 0),
        xpAwarded: Number(receipt?.xpAwarded || 0),
        coinsAwarded: Number(receipt?.coinsAwarded || 0),
        geoXpAwarded: Number(receipt?.geoXpAwarded || 0),
        crateEligible: Boolean(receipt?.crateEligible),
        crateTier: receipt?.crateTier || null,
        crateAlreadyClaimed: Boolean(claim?.winner),
        leftReason: (receipt?.leftReason ?? me.leftReason) || null,
        eliminatedRound: receipt?.eliminatedRound ?? me.eliminatedRound ?? null,
        winnerName: winner ? winner.playerName : null,
        winnerIsBot: winner ? Boolean(winner.isBot) : false,
        winnerScore: winner ? Number(winner.totalScore || 0) : null,
        endedAt: r.ended_at || r.created_at,
      } satisfies PlayerGeoSettledMatch
    })
    .sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime())

  return { pendingMatches, recentSettledMatches }
}

// ── Tournaments & API Usage Telemetry ───────────────────────────────────────

export async function loadGeoTournaments(sb: any): Promise<GeoTournament[]> {
  if (isGeoTableAvailable('play_geoguess_tournaments')) {
    try {
      const { data, error } = await sb
        .from('play_geoguess_tournaments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(40)
      if (error) {
        markGeoTableMissing('play_geoguess_tournaments', error)
      } else if (Array.isArray(data)) {
        return data.map((t: any) => ({
          id: String(t.id),
          title: String(t.title),
          description: String(t.description || ''),
          mode: (t.mode || 'interclasses') as GeoModeId,
          segment: (t.segment || 'all') as 'all' | GeoSegment,
          turmas: Array.isArray(t.turmas) ? t.turmas : [],
          status: t.status || 'scheduled',
          rewardXp: Number(t.reward_xp || 250),
          rewardCoins: Number(t.reward_coins || 120),
          rewardTitle: String(t.reward_title || 'Campeão Interclasses Geo'),
          startsAt: t.starts_at || null,
          endsAt: t.ends_at || null,
          standings: Array.isArray(t.standings) ? t.standings : [],
          createdBy: String(t.created_by || 'admin'),
          createdAt: String(t.created_at || new Date().toISOString()),
        }))
      }
    } catch {}
  }

  try {
    const { data: cfg } = await sb.from('configuracoes').select('valor').eq('chave', TOURNAMENTS_KEY).maybeSingle()
    return Array.isArray(cfg?.valor) ? cfg.valor : []
  } catch {
    return []
  }
}

export async function upsertGeoTournament(sb: any, t: GeoTournament): Promise<GeoTournament> {
  let tableErr: any = true
  if (isGeoTableAvailable('play_geoguess_tournaments')) {
    const res = await sb.from('play_geoguess_tournaments').upsert(
      {
        id: t.id,
        title: t.title,
        description: t.description,
        mode: t.mode,
        segment: t.segment,
        turmas: t.turmas,
        status: t.status,
        reward_xp: t.rewardXp,
        reward_coins: t.rewardCoins,
        reward_title: t.rewardTitle,
        starts_at: t.startsAt,
        ends_at: t.endsAt,
        standings: t.standings,
        created_by: t.createdBy,
      },
      { onConflict: 'id' }
    )
    tableErr = res?.error || null
    if (tableErr) markGeoTableMissing('play_geoguess_tournaments', tableErr)
  }
  if (tableErr) {
    const list = await loadGeoTournaments(sb)
    const next = [t, ...list.filter(x => x.id !== t.id)]
    await sb.from('configuracoes').upsert(
      { chave: TOURNAMENTS_KEY, valor: next, updated_at: new Date().toISOString() },
      { onConflict: 'chave' }
    )
  }
  return t
}

type GeoApiUsageMetric =
  | 'wikimedia_calls'
  | 'wikimedia_geo_calls'
  | 'panoramax_calls'
  | 'mapillary_calls'
  | 'google_sv_calls'
  | 'nominatim_calls'
  | 'gemini_calls'
  | 'media_proxy_hits'
  | 'tile_sessions'

const pendingUsageDeltas = new Map<string, Partial<Record<GeoApiUsageMetric, number>>>()
let pendingUsageTotal = 0
let usageFlushTimer: ReturnType<typeof setTimeout> | null = null
let usageFlushing = false

async function flushPendingGeoApiUsage(): Promise<void> {
  if (usageFlushing || pendingUsageDeltas.size === 0) return
  usageFlushing = true
  if (usageFlushTimer) {
    clearTimeout(usageFlushTimer)
    usageFlushTimer = null
  }
  const snapshot = Array.from(pendingUsageDeltas.entries())
  pendingUsageDeltas.clear()
  pendingUsageTotal = 0

  try {
    const sb = getAdminClient()
    const { data: existing } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', API_USAGE_KEY)
      .maybeSingle()
    const all = existing?.valor && typeof existing.valor === 'object' ? { ...(existing.valor as any) } : {}
    for (const [dateKey, metrics] of snapshot) {
      const day = all[dateKey] || {
        wikimedia_calls: 0,
        wikimedia_geo_calls: 0,
        panoramax_calls: 0,
        mapillary_calls: 0,
        google_sv_calls: 0,
        nominatim_calls: 0,
        gemini_calls: 0,
        media_proxy_hits: 0,
        tile_sessions: 0,
        estimated_cost_brl: 0,
      }
      for (const [metric, delta] of Object.entries(metrics)) {
        const d = Number(delta || 0)
        if (d === 0) continue
        day[metric] = Number(day[metric] || 0) + d
        if (metric === 'gemini_calls') {
          day.estimated_cost_brl = Number((Number(day.estimated_cost_brl || 0) + d * 0.008).toFixed(4))
        }
      }
      all[dateKey] = day
    }
    await sb.from('configuracoes').upsert(
      { chave: API_USAGE_KEY, valor: all, updated_at: new Date().toISOString() },
      { onConflict: 'chave' }
    )
  } catch {
  } finally {
    usageFlushing = false
  }
}

export async function recordGeoApiUsage(
  metric: GeoApiUsageMetric,
  delta = 1
): Promise<void> {
  const dateKey = getTodayDateKeyBr()
  const bucket = pendingUsageDeltas.get(dateKey) || {}
  bucket[metric] = Number(bucket[metric] || 0) + delta
  pendingUsageDeltas.set(dateKey, bucket)
  pendingUsageTotal += Math.abs(delta)

  if (pendingUsageTotal >= 100) {
    void flushPendingGeoApiUsage()
    return
  }
  if (!usageFlushTimer) {
    usageFlushTimer = setTimeout(() => {
      usageFlushTimer = null
      void flushPendingGeoApiUsage()
    }, 60_000)
    if (typeof (usageFlushTimer as any).unref === 'function') {
      ;(usageFlushTimer as any).unref()
    }
  }
}

export async function getGeoApiUsageSummary(sb: any) {
  try {
    const { data } = await sb.from('configuracoes').select('valor').eq('chave', API_USAGE_KEY).maybeSingle()
    const all = data?.valor && typeof data.valor === 'object' ? (data.valor as Record<string, any>) : {}
    const todayKey = getTodayDateKeyBr()
    const monthPrefix = todayKey.slice(0, 7)
    let googleMonthCalls = 0
    for (const [k, stats] of Object.entries(all)) {
      if (k.startsWith(monthPrefix)) {
        googleMonthCalls += Number((stats as any)?.google_sv_calls || 0)
      }
    }
    const today = all[todayKey] || {
      wikimedia_calls: 0,
      wikimedia_geo_calls: 0,
      panoramax_calls: 0,
      mapillary_calls: 0,
      google_sv_calls: 0,
      nominatim_calls: 0,
      gemini_calls: 0,
      media_proxy_hits: 0,
      tile_sessions: 0,
      estimated_cost_brl: 0,
    }
    const history = Object.entries(all)
      .map(([date, stats]) => ({ date, ...(stats as any) }))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 14)
    return { todayKey, today, history, googleMonthCalls }
  } catch {
    return {
      todayKey: getTodayDateKeyBr(),
      today: {
        wikimedia_calls: 0,
        wikimedia_geo_calls: 0,
        panoramax_calls: 0,
        mapillary_calls: 0,
        google_sv_calls: 0,
        nominatim_calls: 0,
        gemini_calls: 0,
        media_proxy_hits: 0,
        tile_sessions: 0,
        estimated_cost_brl: 0,
      },
      history: [],
      googleMonthCalls: 0,
    }
  }
}

export async function getGeoInfiniteProviderStatus(sb: any, cfg: any) {
  const usage = await getGeoApiUsageSummary(sb)
  return {
    enabled: cfg?.rules?.geoguessInfiniteModeEnabled !== false,
    provider: cfg?.rules?.geoguessStreetViewProvider || 'auto_free',
    imageQuality: cfg?.rules?.geoguessImageQuality || 'balanced',
    musicTrack: cfg?.rules?.geoguessMusicTrack || 'horizonte_classico',
    hasPanoramax: true,
    hasWikimediaGeo: true,
    hasMapillaryToken: Boolean(process.env.MAPILLARY_ACCESS_TOKEN?.trim()),
    hasGoogleKey: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()),
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    googleMonthCalls: usage.googleMonthCalls || 0,
    googleMonthlyCap: Number(cfg?.rules?.geoguessGoogleMonthlyCap ?? 4500),
  }
}

export async function prewarmInitialRoundResources(sb: any, room: StoredGeoRoom): Promise<void> {
  try {
    const r0 = room.rounds_payload?.[0]
    const r1 = room.rounds_payload?.[1]
    if (r0) {
      const d0 = await resolveRoomDestination(sb, room, r0.destinationId).catch(() => null)
      if (d0) {
        warmGeoMediaTiles(d0, 6)
      }
    }
    if (r1) {
      const d1 = await resolveRoomDestination(sb, room, r1.destinationId).catch(() => null)
      if (d1) {
        warmGeoMediaTiles(d1, 4)
      }
    }
    if (
      r0 &&
      room.room_config?.useInfiniteEngine &&
      room.room_config?.allowStreetWalk !== false
    ) {
      const destId = r0.destinationId
      const dyn = room.room_config?.dynamicDestinations?.[destId]
      const existingGraph = room.room_config?.streetGraphs?.[destId]
      if (dyn?.isPanorama360 && (!existingGraph || Object.keys(existingGraph.nodes || {}).length <= 1)) {
        const parsedItem = parsePanoramaxItemIds(dyn.panoramaxItemUrl)
        const anchor = {
          nodeId: 'n0',
          lat: dyn.lat,
          lng: dyn.lng,
          imageUrl: dyn.imageUrl,
          imageHdUrl: dyn.imageHdUrl || null,
          tileTemplate: dyn.tileTemplate || null,
          tileCols: dyn.tileCols ?? null,
          tileRows: dyn.tileRows ?? null,
          headingDeg: dyn.headingDeg ?? 0,
          stacId: parsedItem?.itemId,
          collectionId: parsedItem?.collectionId,
          prevUrl: dyn.streetPrevUrl || null,
          nextUrl: dyn.streetNextUrl || null,
        }
        const provider: 'panoramax' | 'mapillary' =
          dyn.sourceProvider === 'mapillary' ? 'mapillary' : 'panoramax'
        const built =
          provider === 'mapillary'
            ? await fetchMapillaryStreetGraph({ anchor, maxTotalNodes: 160, maxAddedNodes: 48 })
            : await fetchPanoramaxStreetGraph({ anchor, maxTotalNodes: 160, maxAddedNodes: 48 })
        if (Object.keys(built.nodes || {}).length > 1) {
          cacheStreetGraphMedia(room.id, destId, built)
          await withRoomLock(room.id, async () => {
            const fresh = await loadGeoRoom(sb, room.id)
            if (!fresh) return
            fresh.room_config.streetGraphs = fresh.room_config.streetGraphs || {}
            if (!fresh.room_config.streetGraphs[destId]) {
              fresh.room_config.streetGraphs[destId] = built
              await saveGeoRoom(sb, fresh)
            }
          })
        }
      }
    }
  } catch {
    // Non-blocking background prewarm
  }
}

export { computeRoundScore, evaluateSpecialMoments, generateBotGuess, haversineDistanceKm }

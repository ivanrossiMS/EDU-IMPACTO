import {
  PASSIVE_POWERS_CATALOG,
  createInitialPassiveMatchState,
  isPassiveAllowedInMode,
  normalizePassiveMatchState,
  normalizePassivePowerIds,
  type PassiveMatchRuntimeState,
  type PassivePowerId,
} from './passivePowers'
import { getImpactoPlayConfig } from './playConfigServer'

export interface PlayerPassiveStorageRecord {
  ownedPassiveIds: PassivePowerId[]
  equippedPassiveIds: PassivePowerId[]
  updatedAt?: string
}

const PASSIVE_CONFIG_PREFIX = 'play_passive_powers:'
const PASSIVE_CACHE_TTL_MS = 15_000
const MATCH_PASSIVE_TTL_MS = 600_000

const gPassive = globalThis as unknown as {
  __impactoPlayPlayerPassivesCache?: Map<
    string,
    { record: PlayerPassiveStorageRecord; expiresAt: number }
  >
  __impactoPlayMatchPassiveCache?: Map<
    string,
    { activePassives: PassivePowerId[]; state: PassiveMatchRuntimeState; expiresAt: number }
  >
}

function getPlayerPassivesCache() {
  if (!gPassive.__impactoPlayPlayerPassivesCache) {
    gPassive.__impactoPlayPlayerPassivesCache = new Map()
  }
  return gPassive.__impactoPlayPlayerPassivesCache
}

function getMatchPassiveCache() {
  if (!gPassive.__impactoPlayMatchPassiveCache) {
    gPassive.__impactoPlayMatchPassiveCache = new Map()
  }
  return gPassive.__impactoPlayMatchPassiveCache
}

export function invalidatePlayerPassiveCache(playerId: string) {
  getPlayerPassivesCache().delete(String(playerId))
}

function normalizeRecord(raw: unknown): PlayerPassiveStorageRecord {
  if (!raw || typeof raw !== 'object') {
    return { ownedPassiveIds: [], equippedPassiveIds: [] }
  }
  const src = raw as Record<string, unknown>
  const owned = normalizePassivePowerIds(src.ownedPassiveIds)
  const ownedSet = new Set(owned)
  const equipped = normalizePassivePowerIds(src.equippedPassiveIds).filter(id => ownedSet.has(id))
  return {
    ownedPassiveIds: owned,
    equippedPassiveIds: equipped,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
  }
}

export async function getPlayerPassiveData(
  sb: any,
  playerId: string,
  options?: { bypassCache?: boolean }
): Promise<PlayerPassiveStorageRecord> {
  const pid = String(playerId || '').trim()
  if (!pid) return { ownedPassiveIds: [], equippedPassiveIds: [] }

  const cache = getPlayerPassivesCache()
  if (!options?.bypassCache) {
    const hit = cache.get(pid)
    if (hit && hit.expiresAt > Date.now()) return hit.record
  }

  try {
    const { data } = await sb
      .from('configuracoes')
      .select('valor, updated_at')
      .eq('chave', `${PASSIVE_CONFIG_PREFIX}${pid}`)
      .maybeSingle()

    const rec = normalizeRecord({
      ...(data?.valor && typeof data.valor === 'object' ? data.valor : {}),
      updatedAt: (data?.valor as any)?.updatedAt || data?.updated_at,
    })

    if (cache.size > 1000) cache.clear()
    cache.set(pid, { record: rec, expiresAt: Date.now() + PASSIVE_CACHE_TTL_MS })
    return rec
  } catch {
    return { ownedPassiveIds: [], equippedPassiveIds: [] }
  }
}

export async function loadPlayerPassivesBatch(
  sb: any,
  playerIds: string[],
  options?: { maxActive?: number; passivePowersEnabled?: boolean }
): Promise<Map<string, PassivePowerId[]>> {
  const map = new Map<string, PassivePowerId[]>()
  const uniqueIds = Array.from(new Set((playerIds || []).map(id => String(id || '').trim()).filter(Boolean)))
  if (uniqueIds.length === 0) return map

  let enabled = options?.passivePowersEnabled
  let maxActive = options?.maxActive
  if (enabled === undefined || maxActive === undefined) {
    const cfg = await getImpactoPlayConfig()
    enabled = cfg.rules.passivePowersEnabled
    maxActive = cfg.rules.maxActivePassivePowers
  }

  if (!enabled || (maxActive ?? 0) <= 0) {
    for (const id of uniqueIds) map.set(id, [])
    return map
  }

  const cache = getPlayerPassivesCache()
  const now = Date.now()
  const missingIds: string[] = []

  for (const id of uniqueIds) {
    const hit = cache.get(id)
    if (hit && hit.expiresAt > now) {
      map.set(id, hit.record.equippedPassiveIds.slice(0, maxActive))
    } else {
      missingIds.push(id)
    }
  }

  if (missingIds.length > 0) {
    try {
      const keys = missingIds.map(id => `${PASSIVE_CONFIG_PREFIX}${id}`)
      const { data: rows } = await sb
        .from('configuracoes')
        .select('chave, valor, updated_at')
        .in('chave', keys)

      const found = new Map<string, PlayerPassiveStorageRecord>()
      for (const r of rows || []) {
        const key = String(r.chave || '')
        const pid = key.startsWith(PASSIVE_CONFIG_PREFIX) ? key.slice(PASSIVE_CONFIG_PREFIX.length) : ''
        if (!pid) continue
        const rec = normalizeRecord({
          ...(r?.valor && typeof r.valor === 'object' ? r.valor : {}),
          updatedAt: (r?.valor as any)?.updatedAt || r?.updated_at,
        })
        found.set(pid, rec)
      }

      if (cache.size > 1000) cache.clear()
      for (const pid of missingIds) {
        const rec = found.get(pid) || { ownedPassiveIds: [], equippedPassiveIds: [] }
        cache.set(pid, { record: rec, expiresAt: now + PASSIVE_CACHE_TTL_MS })
        map.set(pid, rec.equippedPassiveIds.slice(0, maxActive))
      }
    } catch {
      for (const pid of missingIds) {
        if (!map.has(pid)) map.set(pid, [])
      }
    }
  }

  return map
}

async function savePlayerPassiveRecord(
  sb: any,
  playerId: string,
  record: PlayerPassiveStorageRecord
): Promise<PlayerPassiveStorageRecord> {
  const pid = String(playerId || '').trim()
  const normalized = normalizeRecord({
    ...record,
    updatedAt: new Date().toISOString(),
  })

  const { error } = await sb.from('configuracoes').upsert(
    {
      chave: `${PASSIVE_CONFIG_PREFIX}${pid}`,
      valor: normalized,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'chave' }
  )

  if (error) {
    throw new Error(error.message || 'Erro ao salvar poderes passivos do jogador.')
  }

  const cache = getPlayerPassivesCache()
  if (cache.size > 1000) cache.clear()
  cache.set(pid, { record: normalized, expiresAt: Date.now() + PASSIVE_CACHE_TTL_MS })
  return normalized
}

export async function grantPlayerPassivePower(
  sb: any,
  playerId: string,
  passiveId: PassivePowerId,
  options?: { autoEquipIfRoom?: boolean; maxActive?: number }
): Promise<{ record: PlayerPassiveStorageRecord; alreadyOwned: boolean; autoEquipped: boolean }> {
  if (!(passiveId in PASSIVE_POWERS_CATALOG)) {
    throw new Error('Poder passivo inválido.')
  }
  const cur = await getPlayerPassiveData(sb, playerId, { bypassCache: true })
  const alreadyOwned = cur.ownedPassiveIds.includes(passiveId)
  const nextOwned = alreadyOwned ? cur.ownedPassiveIds : [...cur.ownedPassiveIds, passiveId]

  let nextEquipped = [...cur.equippedPassiveIds]
  let autoEquipped = false
  if (options?.autoEquipIfRoom && !nextEquipped.includes(passiveId)) {
    const cap = options.maxActive ?? 2
    if (nextEquipped.length < cap) {
      nextEquipped.push(passiveId)
      autoEquipped = true
    }
  }

  const saved = await savePlayerPassiveRecord(sb, playerId, {
    ownedPassiveIds: nextOwned,
    equippedPassiveIds: nextEquipped,
  })
  return { record: saved, alreadyOwned, autoEquipped }
}

export async function equipPlayerPassivePower(
  sb: any,
  playerId: string,
  passiveId: PassivePowerId,
  maxActive: number
): Promise<PlayerPassiveStorageRecord> {
  const cur = await getPlayerPassiveData(sb, playerId, { bypassCache: true })
  if (!cur.ownedPassiveIds.includes(passiveId)) {
    throw new Error('Você precisa desbloquear este poder passivo antes de equipar.')
  }
  if (maxActive <= 0) {
    throw new Error('Os poderes passivos estão desativados pela coordenação.')
  }

  let nextEquipped = cur.equippedPassiveIds.filter(id => id !== passiveId)
  if (nextEquipped.length >= maxActive) {
    // Substitui o slot mais antigo para experiência fluida
    nextEquipped = nextEquipped.slice(nextEquipped.length - (maxActive - 1))
  }
  nextEquipped.push(passiveId)

  return savePlayerPassiveRecord(sb, playerId, {
    ownedPassiveIds: cur.ownedPassiveIds,
    equippedPassiveIds: nextEquipped,
  })
}

export async function unequipPlayerPassivePower(
  sb: any,
  playerId: string,
  passiveId: PassivePowerId
): Promise<PlayerPassiveStorageRecord> {
  const cur = await getPlayerPassiveData(sb, playerId, { bypassCache: true })
  const nextEquipped = cur.equippedPassiveIds.filter(id => id !== passiveId)
  return savePlayerPassiveRecord(sb, playerId, {
    ownedPassiveIds: cur.ownedPassiveIds,
    equippedPassiveIds: nextEquipped,
  })
}

export async function clearPlayerPassives(sb: any, playerId: string): Promise<void> {
  const pid = String(playerId || '').trim()
  if (!pid) return
  invalidatePlayerPassiveCache(pid)
  await sb.from('configuracoes').delete().eq('chave', `${PASSIVE_CONFIG_PREFIX}${pid}`)
}

export async function resolveEffectiveActivePassivesForMatch(
  sb: any,
  playerId: string,
  mode?: string | null
): Promise<PassivePowerId[]> {
  if (!isPassiveAllowedInMode(mode)) return []
  const cfg = await getImpactoPlayConfig()
  if (!cfg.rules.passivePowersEnabled || cfg.rules.maxActivePassivePowers <= 0) return []
  const rec = await getPlayerPassiveData(sb, playerId)
  return rec.equippedPassiveIds.slice(0, cfg.rules.maxActivePassivePowers)
}

function makeMatchPassiveKey(matchId: string, playerId: string) {
  return `${matchId}:${playerId}`
}

export async function saveMatchPassiveRuntime(
  sb: any,
  params: {
    matchId: string
    playerId: string
    activePassives: PassivePowerId[]
    state: PassiveMatchRuntimeState
  }
): Promise<void> {
  const key = makeMatchPassiveKey(params.matchId, params.playerId)
  const cache = getMatchPassiveCache()
  if (cache.size > 800) cache.clear()
  cache.set(key, {
    activePassives: [...params.activePassives],
    state: params.state,
    expiresAt: Date.now() + MATCH_PASSIVE_TTL_MS,
  })

  try {
    await sb.from('play_ai_logs').insert({
      feature: 'match_passive_state',
      model: key,
      success: true,
      error_msg: JSON.stringify({
        activePassives: params.activePassives,
        state: params.state,
      }),
      player_id: params.playerId,
    })
  } catch (err) {
    console.warn('[impacto-play] saveMatchPassiveRuntime warning:', err)
  }
}

export async function loadMatchPassiveRuntime(
  sb: any,
  params: {
    matchId: string
    playerId: string
    mode?: string | null
  }
): Promise<{
  activePassives: PassivePowerId[]
  state: PassiveMatchRuntimeState
}> {
  if (!isPassiveAllowedInMode(params.mode)) {
    return { activePassives: [], state: createInitialPassiveMatchState() }
  }

  const key = makeMatchPassiveKey(params.matchId, params.playerId)
  const cache = getMatchPassiveCache()
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    // Re-check global admin rule in case admin turned off passivePowersEnabled
    const cfg = await getImpactoPlayConfig()
    const effectivePassives = cfg.rules.passivePowersEnabled
      ? hit.activePassives.slice(0, cfg.rules.maxActivePassivePowers)
      : []
    return { activePassives: effectivePassives, state: hit.state }
  }

  try {
    const { data: logs } = await sb
      .from('play_ai_logs')
      .select('error_msg')
      .eq('feature', 'match_passive_state')
      .eq('model', key)
      .order('created_at', { ascending: false })
      .limit(1)

    const latest = logs?.[0]
    if (latest?.error_msg) {
      const parsed = JSON.parse(String(latest.error_msg))
      const cfg = await getImpactoPlayConfig()
      const maxCap = cfg.rules.passivePowersEnabled ? cfg.rules.maxActivePassivePowers : 0
      const activePassives = normalizePassivePowerIds(parsed.activePassives, maxCap)
      const state = normalizePassiveMatchState(
        parsed.state,
        cfg.rules.passivePowerEffects?.tesouroPirataTarget
      )
      cache.set(key, {
        activePassives,
        state,
        expiresAt: Date.now() + MATCH_PASSIVE_TTL_MS,
      })
      return { activePassives, state }
    }
  } catch {}

  const activePassives = await resolveEffectiveActivePassivesForMatch(sb, params.playerId, params.mode)
  const state = createInitialPassiveMatchState()
  if (activePassives.includes('tesouro_pirata')) {
    state.pirateTreasureStatus = 'active'
  }
  cache.set(key, {
    activePassives,
    state,
    expiresAt: Date.now() + MATCH_PASSIVE_TTL_MS,
  })
  return { activePassives, state }
}

function makePirateUnlockKey(playerId: string, crateMatchId: string) {
  return `play_pirate_unlock:${String(playerId)}:${String(crateMatchId)}`
}

export async function grantPirateTreasureUnlock(
  sb: any,
  playerId: string,
  crateMatchId: string
): Promise<void> {
  if (!playerId || !crateMatchId) return
  const chave = makePirateUnlockKey(playerId, crateMatchId)
  try {
    await sb.from('configuracoes').upsert(
      {
        chave,
        valor: {
          unlocked: true,
          crateMatchId,
          unlockedAt: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' }
    )
  } catch (err) {
    console.warn('[impacto-play] grantPirateTreasureUnlock warning:', err)
  }
}

export async function hasPirateTreasureUnlock(
  sb: any,
  playerId: string,
  crateMatchId: string
): Promise<boolean> {
  if (!playerId || !crateMatchId) return false
  try {
    const { data } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', makePirateUnlockKey(playerId, crateMatchId))
      .maybeSingle()
    return Boolean(data?.valor?.unlocked)
  } catch {
    return false
  }
}

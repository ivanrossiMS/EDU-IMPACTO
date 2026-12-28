import { PLAY_POWERS, type PlayPowerType } from './types'

export const ALL_PLAY_POWER_IDS: PlayPowerType[] = [
  'shield',
  'turbo',
  'dica',
  'freeze',
  'queima',
  'reflexo_relampago',
  'detector_pegadinha',
  'swap',
  'eliminate',
  'segunda_chance',
  'fenix',
  'dupla_escolha',
  'bomba_relogio',
  'aposta_maxima',
]

export const CLASSROOM_POWER_IDS: PlayPowerType[] = [
  'shield',
  'turbo',
  'dica',
  'freeze',
  'queima',
  'reflexo_relampago',
  'detector_pegadinha',
  'eliminate',
  'segunda_chance',
  'fenix',
  'dupla_escolha',
  'bomba_relogio',
  'aposta_maxima',
]

export const DISABLED_BY_DEFAULT_POWER_IDS: PlayPowerType[] = []

export const DEFAULT_ENABLED_POWER_IDS: PlayPowerType[] = [...ALL_PLAY_POWER_IDS]

export const DEFAULT_ENABLED_CLASSROOM_POWER_IDS: PlayPowerType[] = [...CLASSROOM_POWER_IDS]

export function getConfiguredPowerCost(
  powerId: PlayPowerType,
  powerCosts?: Partial<Record<PlayPowerType, number>>
): number {
  const custom = powerCosts?.[powerId]
  if (typeof custom === 'number' && Number.isFinite(custom)) {
    return Math.max(0, Math.round(custom))
  }
  return PLAY_POWERS[powerId]?.cost ?? 0
}

export function sortPowersByEnergy(
  powerIds: readonly PlayPowerType[],
  powerCosts?: Partial<Record<PlayPowerType, number>>
): PlayPowerType[] {
  const unique = Array.from(new Set(powerIds)).filter(pid => Boolean(PLAY_POWERS[pid]))
  return unique.sort((a, b) => {
    const costDiff = getConfiguredPowerCost(a, powerCosts) - getConfiguredPowerCost(b, powerCosts)
    if (costDiff !== 0) return costDiff
    const idxA = ALL_PLAY_POWER_IDS.indexOf(a)
    const idxB = ALL_PLAY_POWER_IDS.indexOf(b)
    return (idxA === -1 ? 999 : idxA) - (idxB === -1 ? 999 : idxB)
  })
}

export const POWER_PRESETS: Array<{
  id: 'all' | 'defense' | 'score'
  label: string
  powers: PlayPowerType[]
}> = [
  { id: 'all', label: 'Todos', powers: ALL_PLAY_POWER_IDS },
  {
    id: 'defense',
    label: 'Ajuda & Defesa',
    powers: ['shield', 'dica', 'freeze', 'reflexo_relampago', 'detector_pegadinha', 'eliminate', 'dupla_escolha'],
  },
  {
    id: 'score',
    label: 'Combo & Pontos',
    powers: ['turbo', 'queima', 'segunda_chance', 'fenix', 'bomba_relogio', 'aposta_maxima'],
  },
]

export type MatchPowerMode = 'classroom' | '1v1' | '2v2' | 'solo' | 'challenge'

export interface MatchPowerConfig {
  powersEnabled: boolean
  allowedPowers: PlayPowerType[]
}

export function getPowerPoolForMode(mode?: MatchPowerMode | string): PlayPowerType[] {
  return mode === 'classroom' ? CLASSROOM_POWER_IDS : ALL_PLAY_POWER_IDS
}

export function getConfiguredPowerPoolForMode(
  configuredAllowedPowers?: readonly PlayPowerType[] | null,
  mode?: MatchPowerMode | string
): PlayPowerType[] {
  const modePool = getPowerPoolForMode(mode)
  if (!Array.isArray(configuredAllowedPowers)) return [...modePool]
  const allowedSet = new Set<PlayPowerType>(configuredAllowedPowers)
  return modePool.filter(pid => allowedSet.has(pid))
}

export function getDefaultEnabledPowerPoolForMode(mode?: MatchPowerMode | string): PlayPowerType[] {
  return getPowerPoolForMode(mode)
}

export function getDefaultEnabledPowersFromPool(pool: PlayPowerType[]): PlayPowerType[] {
  return [...pool]
}

export function normalizeMatchPowerConfig(input?: {
  powersEnabled?: unknown
  allowedPowers?: unknown
  mode?: MatchPowerMode | string
}): MatchPowerConfig {
  const pool = getPowerPoolForMode(input?.mode)
  const poolSet = new Set<PlayPowerType>(pool)

  if (input?.powersEnabled === false) {
    return { powersEnabled: false, allowedPowers: [] }
  }

  if (Array.isArray(input?.allowedPowers)) {
    const filtered = Array.from(
      new Set(
        input.allowedPowers
          .map(p => String(p) as PlayPowerType)
          .filter(p => poolSet.has(p) && Boolean(PLAY_POWERS[p]))
      )
    )
    if (filtered.length === 0) {
      return { powersEnabled: false, allowedPowers: [] }
    }
    return { powersEnabled: true, allowedPowers: filtered }
  }

  return { powersEnabled: true, allowedPowers: [...getDefaultEnabledPowerPoolForMode(input?.mode)] }
}

export function isPowerAllowedInMatch(config: MatchPowerConfig, powerId: PlayPowerType): boolean {
  if (!config.powersEnabled) return false
  return config.allowedPowers.includes(powerId)
}

export function sanitizeModifiersByPowerConfig<T extends {
  shieldActive?: boolean
  secondChanceArmed?: boolean
  turboActive?: boolean
  burnBonusPct?: number
  maxBetActive?: boolean
  doubleChoiceActive?: boolean
  lightningReflexActive?: boolean
  fenixActive?: boolean
  powerUsed?: PlayPowerType
}>(payload: T, config: MatchPowerConfig): T {
  const maxBetActive = Boolean(payload.maxBetActive) && isPowerAllowedInMatch(config, 'aposta_maxima')
  const doubleChoiceActive =
    !maxBetActive && Boolean(payload.doubleChoiceActive) && isPowerAllowedInMatch(config, 'dupla_escolha')
  return {
    ...payload,
    // Aposta Máxima é "Dobro ou Nada": anula proteções na mesma questão
    shieldActive: !maxBetActive && Boolean(payload.shieldActive) && isPowerAllowedInMatch(config, 'shield'),
    secondChanceArmed:
      !maxBetActive &&
      !doubleChoiceActive &&
      Boolean(payload.secondChanceArmed) &&
      isPowerAllowedInMatch(config, 'segunda_chance'),
    turboActive: Boolean(payload.turboActive) && isPowerAllowedInMatch(config, 'turbo'),
    burnBonusPct: isPowerAllowedInMatch(config, 'queima') ? Number(payload.burnBonusPct || 0) : 0,
    maxBetActive,
    doubleChoiceActive,
    lightningReflexActive:
      Boolean(payload.lightningReflexActive) && isPowerAllowedInMatch(config, 'reflexo_relampago'),
    fenixActive: Boolean(payload.fenixActive) && isPowerAllowedInMatch(config, 'fenix'),
    powerUsed:
      payload.powerUsed && isPowerAllowedInMatch(config, payload.powerUsed) ? payload.powerUsed : undefined,
  }
}

const MATCH_POWER_CACHE_TTL_MS = 300_000

const gPowerCache = globalThis as unknown as {
  __impactoPlayMatchPowerCache?: Map<string, { config: MatchPowerConfig; expiresAt: number }>
}

function getMatchPowerCache() {
  if (!gPowerCache.__impactoPlayMatchPowerCache) {
    gPowerCache.__impactoPlayMatchPowerCache = new Map()
  }
  return gPowerCache.__impactoPlayMatchPowerCache
}

function setCachedMatchPowerConfig(matchId: string, config: MatchPowerConfig) {
  const cache = getMatchPowerCache()
  if (cache.size > 500) cache.clear()
  cache.set(String(matchId), { config, expiresAt: Date.now() + MATCH_POWER_CACHE_TTL_MS })
}

export async function saveMatchPowerConfig(
  sb: any,
  table: 'play_live_rooms' | 'play_duels',
  matchId: string,
  config: MatchPowerConfig,
  mode?: MatchPowerMode | string
): Promise<void> {
  setCachedMatchPowerConfig(matchId, config)
  const pool = getPowerPoolForMode(mode)
  const isCustom = !config.powersEnabled || config.allowedPowers.length < pool.length

  // Tenta gravar nas colunas nativas caso a migração SQL já tenha sido aplicada
  const { error } = await sb
    .from(table)
    .update({
      powers_enabled: config.powersEnabled,
      allowed_powers: config.allowedPowers,
    })
    .eq('id', matchId)

  if (!error) return

  // Fallback sem downtime caso as colunas ainda não existam no Supabase: salva apenas se customizado/desativado
  if (!isCustom) return
  try {
    const { error: logErr } = await sb.from('play_ai_logs').insert({
      feature: 'match_power_config',
      model: String(matchId),
      success: config.powersEnabled,
      error_msg: JSON.stringify({
        powersEnabled: config.powersEnabled,
        allowedPowers: config.allowedPowers,
      }),
      player_id: null,
    })
    if (logErr) {
      console.warn('[impacto-play] saveMatchPowerConfig fallback warning:', logErr)
    }
  } catch (err) {
    console.warn('[impacto-play] saveMatchPowerConfig fallback warning:', err)
  }
}

export async function loadMatchPowerConfigsBatch(
  sb: any,
  rows: any[],
  fallbackMode?: MatchPowerMode | string
): Promise<Map<string, MatchPowerConfig>> {
  const map = new Map<string, MatchPowerConfig>()
  const needLogLookupIds: string[] = []
  const rowModeById = new Map<string, MatchPowerMode | string | undefined>()

  const cache = getMatchPowerCache()
  const now = Date.now()

  for (const r of rows || []) {
    if (!r?.id) continue
    const id = String(r.id)
    const rowMode = (r.mode || fallbackMode) as MatchPowerMode | string | undefined
    rowModeById.set(id, rowMode)

    if (typeof r.powers_enabled === 'boolean') {
      const cfg = normalizeMatchPowerConfig({
        powersEnabled: r.powers_enabled,
        allowedPowers: r.allowed_powers,
        mode: rowMode,
      })
      map.set(id, cfg)
      setCachedMatchPowerConfig(id, cfg)
    } else {
      const cached = cache.get(id)
      if (cached && cached.expiresAt > now) {
        map.set(id, cached.config)
      } else {
        needLogLookupIds.push(id)
      }
    }
  }

  if (needLogLookupIds.length > 0) {
    try {
      const { data: logs } = await sb
        .from('play_ai_logs')
        .select('model, success, error_msg, created_at')
        .eq('feature', 'match_power_config')
        .in('model', needLogLookupIds)
        .order('created_at', { ascending: false })

      const seen = new Set<string>()
      for (const lg of logs || []) {
        const id = String(lg.model || '')
        if (!id || seen.has(id)) continue
        seen.add(id)
        try {
          const parsed = JSON.parse(String(lg.error_msg || '{}'))
          const cfg = normalizeMatchPowerConfig({
            powersEnabled: parsed.powersEnabled ?? Boolean(lg.success),
            allowedPowers: parsed.allowedPowers,
            mode: rowModeById.get(id),
          })
          map.set(id, cfg)
          setCachedMatchPowerConfig(id, cfg)
        } catch {}
      }
    } catch {}
  }

  for (const id of needLogLookupIds) {
    if (!map.has(id)) {
      const cfg = normalizeMatchPowerConfig({
        powersEnabled: true,
        mode: rowModeById.get(id),
      })
      map.set(id, cfg)
      setCachedMatchPowerConfig(id, cfg)
    }
  }

  return map
}

export async function loadMatchPowerConfig(
  sb: any,
  row: any,
  fallbackMode?: MatchPowerMode | string
): Promise<MatchPowerConfig> {
  if (!row?.id) {
    return normalizeMatchPowerConfig({ powersEnabled: true, mode: fallbackMode })
  }
  const map = await loadMatchPowerConfigsBatch(sb, [row], fallbackMode)
  return map.get(String(row.id)) || normalizeMatchPowerConfig({ powersEnabled: true, mode: row.mode || fallbackMode })
}

const MATCH_USED_POWERS_TTL_MS = 600_000

const gUsedPowerCache = globalThis as unknown as {
  __impactoPlayMatchUsedPowersCache?: Map<string, { used: PlayPowerType[]; expiresAt: number }>
}

function getMatchUsedPowersCache() {
  if (!gUsedPowerCache.__impactoPlayMatchUsedPowersCache) {
    gUsedPowerCache.__impactoPlayMatchUsedPowersCache = new Map()
  }
  return gUsedPowerCache.__impactoPlayMatchUsedPowersCache
}

function makeUsedPowerKey(matchId: string, playerId: string) {
  return `${matchId}:${playerId}`
}

export async function loadMatchNormalPowersUsed(
  sb: any,
  matchId: string,
  playerId: string
): Promise<PlayPowerType[]> {
  const key = makeUsedPowerKey(matchId, playerId)
  const cache = getMatchUsedPowersCache()
  const hit = cache.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    return [...hit.used]
  }

  const usedSet = new Set<PlayPowerType>()
  try {
    const { data: logs } = await sb
      .from('play_ai_logs')
      .select('error_msg')
      .eq('feature', 'match_used_power')
      .eq('model', key)
      .order('created_at', { ascending: true })

    for (const lg of logs || []) {
      const pid = String(lg?.error_msg || '').trim() as PlayPowerType
      if (pid && PLAY_POWERS[pid]) {
        usedSet.add(pid)
      }
    }
  } catch {}

  const used = Array.from(usedSet)
  if (cache.size > 800) cache.clear()
  cache.set(key, { used, expiresAt: Date.now() + MATCH_USED_POWERS_TTL_MS })
  return used
}

export async function assertMatchPowerSlotAvailable(
  sb: any,
  params: {
    matchId: string
    playerId: string
    powerId: PlayPowerType
    isFreeGrant: boolean
    maxPowersPerMatch: number
  }
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (params.isFreeGrant) return { ok: true }
  const used = await loadMatchNormalPowersUsed(sb, params.matchId, params.playerId)
  if (used.includes(params.powerId)) {
    return { ok: false, error: 'Este poder já foi utilizado nesta partida.' }
  }
  const limit = Math.max(1, Math.round(Number(params.maxPowersPerMatch || 3)))
  if (used.length >= limit) {
    return {
      ok: false,
      error: `Limite de ${limit} ${limit === 1 ? 'poder ativo' : 'poderes ativos'} por partida atingido.`,
    }
  }
  return { ok: true }
}

export async function recordMatchPowerSlotUsed(
  sb: any,
  params: {
    matchId: string
    playerId: string
    powerId: PlayPowerType
    consumesNormalSlot: boolean
  }
): Promise<void> {
  if (!params.consumesNormalSlot) return
  const key = makeUsedPowerKey(params.matchId, params.playerId)
  const existing = await loadMatchNormalPowersUsed(sb, params.matchId, params.playerId)
  if (!existing.includes(params.powerId)) {
    const next = [...existing, params.powerId]
    const cache = getMatchUsedPowersCache()
    if (cache.size > 800) cache.clear()
    cache.set(key, { used: next, expiresAt: Date.now() + MATCH_USED_POWERS_TTL_MS })
  }

  try {
    await sb.from('play_ai_logs').insert({
      feature: 'match_used_power',
      model: key,
      success: true,
      error_msg: params.powerId,
      player_id: params.playerId,
    })
  } catch (err) {
    console.warn('[impacto-play] recordMatchPowerSlotUsed warning:', err)
  }
}

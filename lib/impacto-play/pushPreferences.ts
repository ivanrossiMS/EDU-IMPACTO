import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'

export const IMPACTO_PLAY_PUSH_OPTOUTS_KEY = 'impacto_play_push_optouts_v1'
const OPTOUT_CACHE_TTL_MS = 15_000

const gOptOut = globalThis as unknown as {
  __impactoPlayPushOptOutsCache?: { map: Record<string, string>; expiresAt: number } | null
}

export function invalidatePlayPushOptOutsCache(): void {
  gOptOut.__impactoPlayPushOptOutsCache = null
}

export async function getPlayPushOptOutsMap(
  sb = getAdminClient(),
  options?: { bypassCache?: boolean }
): Promise<Record<string, string>> {
  if (
    !options?.bypassCache &&
    gOptOut.__impactoPlayPushOptOutsCache &&
    gOptOut.__impactoPlayPushOptOutsCache.expiresAt > Date.now()
  ) {
    return gOptOut.__impactoPlayPushOptOutsCache.map
  }

  try {
    const { data, error } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', IMPACTO_PLAY_PUSH_OPTOUTS_KEY)
      .maybeSingle()

    if (error || !data?.valor || typeof data.valor !== 'object' || Array.isArray(data.valor)) {
      const empty: Record<string, string> = {}
      gOptOut.__impactoPlayPushOptOutsCache = { map: empty, expiresAt: Date.now() + OPTOUT_CACHE_TTL_MS }
      return empty
    }

    const clean: Record<string, string> = {}
    for (const [k, v] of Object.entries(data.valor as Record<string, unknown>)) {
      const key = String(k || '').trim().toLowerCase()
      if (key && v) clean[key] = String(v)
    }
    gOptOut.__impactoPlayPushOptOutsCache = { map: clean, expiresAt: Date.now() + OPTOUT_CACHE_TTL_MS }
    return clean
  } catch {
    return {}
  }
}

export function isAnyIdentifierOptedOut(
  identifiers: Iterable<string>,
  optOutMap: Record<string, string>
): boolean {
  for (const id of identifiers) {
    const clean = String(id || '').trim().toLowerCase()
    if (clean && optOutMap[clean]) return true
  }
  return false
}

export async function setPlayPushPreferenceForKeys(
  keys: string[],
  enabled: boolean,
  sb = getAdminClient()
): Promise<boolean> {
  const cleanKeys = Array.from(
    new Set(keys.map(k => String(k || '').trim().toLowerCase()).filter(Boolean))
  )
  if (cleanKeys.length === 0) return enabled

  const current = { ...(await getPlayPushOptOutsMap(sb, { bypassCache: true })) }
  const nowIso = new Date().toISOString()

  for (const k of cleanKeys) {
    if (enabled) {
      delete current[k]
    } else {
      current[k] = nowIso
    }
  }

  const { error } = await sb.from('configuracoes').upsert(
    {
      chave: IMPACTO_PLAY_PUSH_OPTOUTS_KEY,
      valor: current,
      updated_at: nowIso,
    },
    { onConflict: 'chave' }
  )

  if (error) {
    throw new Error(error.message || 'Erro ao salvar preferência de notificação.')
  }

  invalidatePlayPushOptOutsCache()
  return enabled
}

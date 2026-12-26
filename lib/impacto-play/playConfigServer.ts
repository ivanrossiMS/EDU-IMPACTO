import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
  type ImpactoPlayConfig,
  type PlayAdminAuditEntry,
} from './playConfig'

export const IMPACTO_PLAY_CONFIG_KEY = 'impacto_play_config_v1'
export const IMPACTO_PLAY_AUDIT_KEY = 'impacto_play_admin_audit_v1'

const CACHE_TTL_MS = 15_000
const MAX_AUDIT_ENTRIES = 80

const g = globalThis as unknown as {
  __impactoPlayConfigCache?: { config: ImpactoPlayConfig; expiresAt: number } | null
}

export function invalidateImpactoPlayConfigCache() {
  g.__impactoPlayConfigCache = null
}

export async function getImpactoPlayConfig(options?: { bypassCache?: boolean }): Promise<ImpactoPlayConfig> {
  if (!options?.bypassCache && g.__impactoPlayConfigCache && g.__impactoPlayConfigCache.expiresAt > Date.now()) {
    return g.__impactoPlayConfigCache.config
  }

  try {
    const sb = getAdminClient()
    const { data, error } = await sb
      .from('configuracoes')
      .select('valor, updated_at')
      .eq('chave', IMPACTO_PLAY_CONFIG_KEY)
      .maybeSingle()

    if (error || !data?.valor) {
      const def = createDefaultImpactoPlayConfig()
      g.__impactoPlayConfigCache = { config: def, expiresAt: Date.now() + CACHE_TTL_MS }
      return def
    }

    const normalized = normalizeImpactoPlayConfig({
      ...(typeof data.valor === 'object' ? data.valor : {}),
      updatedAt: (data.valor as any)?.updatedAt || data.updated_at,
    })

    g.__impactoPlayConfigCache = { config: normalized, expiresAt: Date.now() + CACHE_TTL_MS }
    return normalized
  } catch (err) {
    console.warn('[impacto-play] Fallback to default config:', err)
    return createDefaultImpactoPlayConfig()
  }
}

export async function saveImpactoPlayConfig(
  rawConfig: unknown,
  actor?: { playerId?: string; displayName?: string }
): Promise<ImpactoPlayConfig> {
  const normalized = normalizeImpactoPlayConfig({
    ...(rawConfig && typeof rawConfig === 'object' ? rawConfig : {}),
    updatedAt: new Date().toISOString(),
    updatedByName: actor?.displayName || 'Administrador',
  })

  const sb = getAdminClient()
  const { error } = await sb.from('configuracoes').upsert(
    {
      chave: IMPACTO_PLAY_CONFIG_KEY,
      valor: normalized,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'chave' }
  )

  if (error) {
    throw new Error(error.message || 'Erro ao salvar configurações do Impacto Play.')
  }

  invalidateImpactoPlayConfigCache()
  return normalized
}

export async function getPlayAdminAuditLogs(limit = 40): Promise<PlayAdminAuditEntry[]> {
  try {
    const sb = getAdminClient()
    const { data } = await sb
      .from('configuracoes')
      .select('valor')
      .eq('chave', IMPACTO_PLAY_AUDIT_KEY)
      .maybeSingle()

    const list = Array.isArray(data?.valor) ? (data.valor as PlayAdminAuditEntry[]) : []
    return list.slice(0, limit)
  } catch {
    return []
  }
}

export async function recordPlayAdminAudit(
  entry: Omit<PlayAdminAuditEntry, 'id' | 'createdAt'>
): Promise<PlayAdminAuditEntry[]> {
  try {
    const sb = getAdminClient()
    const existing = await getPlayAdminAuditLogs(MAX_AUDIT_ENTRIES)
    const nextItem: PlayAdminAuditEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      ...entry,
    }
    const updated = [nextItem, ...existing].slice(0, MAX_AUDIT_ENTRIES)

    await sb.from('configuracoes').upsert(
      {
        chave: IMPACTO_PLAY_AUDIT_KEY,
        valor: updated,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'chave' }
    )
    return updated
  } catch (err) {
    console.warn('[impacto-play] Falha ao gravar auditoria administrativa:', err)
    return []
  }
}

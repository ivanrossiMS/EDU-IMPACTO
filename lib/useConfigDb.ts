'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { apiFetch } from '@/lib/api/apiClient'

// ─── Shared in-memory cache for all config keys ───────────────────────────────
// Survives React navigation — configs rarely change during a session
interface ConfigCacheState {
  data: Record<string, any[]>    // keyed by chave
  timestamp: number
  promise: Promise<Record<string, any[]>> | null
  resolved: boolean
  hadError: boolean
}

const CONFIG_TTL_MS = 60_000  // 1 minute — configs are stable within a session
let configCache: ConfigCacheState = {
  data: {},
  timestamp: 0,
  promise: null,
  resolved: false,
  hadError: false,
}

const reconnectHandlers = new Set<() => void>()

if (typeof window !== 'undefined') {
  window.addEventListener('edu:logout-start', () => {
    configCache = { data: {}, timestamp: 0, promise: null, resolved: false, hadError: false }
  })
  const notifyReconnectHandlers = () => {
    reconnectHandlers.forEach(fn => {
      try { fn() } catch {}
    })
  }
  window.addEventListener('online', notifyReconnectHandlers)
  window.addEventListener('edu:auth-recovered', notifyReconnectHandlers)
  window.addEventListener('edu:network-reconnected', notifyReconnectHandlers)
}

function isConfigCacheFresh(): boolean {
  return configCache.resolved && !configCache.hadError && (Date.now() - configCache.timestamp < CONFIG_TTL_MS)
}

// All known config chaves — updated centrally so we batch them
const ALL_CONFIG_CHAVES = [
  'cfgTurnos', 'cfgSituacaoAluno', 'cfgGruposAlunos',
  'cfgDisciplinas', 'cfgNiveisEnsino', 'cfgSeries', 'cfgTiposOcorrencia', 'cfgEsquemasAvaliacao',
  'cfgGruposAvaliacao', 'cfgArredondamentos',
  // Esquema de Notas — was missing from bulk fetch (data lost on reload/cross-browser)
  'esquemaNota',
  'cfgFormulasNotas',
  'cfgCentrosCusto', 'cfgCaixas', 'cfgMetodosPagamento', 'cfgCartoes', 'cfgEventos',
  'cfgGruposDesconto', 'cfgPadroesPagamento', 'cfgPlanoContas', 'cfgTiposDocumento',
  'cfgConvenios', 'cfgCalendarioLetivo', 'cfgWhatsAppMatriculas', 'cfgWhatsAppValores',
  'cfgValoresPorAno', 'fin_acordos_renegociacao'
]

/**
 * Fetches all configuration keys in a SINGLE request.
 * Uses in-memory cache with 1 minute TTL.
 * Deduplicates concurrent calls — all hooks await the same Promise.
 */
function fetchAllConfigs(): Promise<Record<string, any[]>> {
  // Already fresh → return immediately
  if (isConfigCacheFresh()) {
    return Promise.resolve(configCache.data)
  }

  // In-flight → reuse existing promise (deduplication)
  if (configCache.promise) {
    return configCache.promise
  }

  // Fire single bulk request
  const chavesList = ALL_CONFIG_CHAVES.join(',')
  configCache.promise = apiFetch(`/api/configuracoes?chaves=${encodeURIComponent(chavesList)}`)
    .then(async r => {
      if (!r.ok) {
        throw new Error(`HTTP ${r.status}`)
      }
      return r.json()
    })
    .then((result: Record<string, any>) => {
      configCache.data = { ...configCache.data }
      for (const key of ALL_CONFIG_CHAVES) {
        if (result[key] !== undefined && result[key] !== null) {
          let arr = Array.isArray(result[key]) ? result[key] : []
          
          // Deduplicate items on-the-fly to prevent UI duplicate key errors
          if (arr.length > 0 && typeof arr[0] === 'object' && arr[0] !== null && 'id' in arr[0]) {
            const seen = new Set<string>()
            arr = arr.filter((item: any) => {
              if (!item.id) return true
              if (seen.has(item.id)) return false
              seen.add(item.id)
              return true
            })
          }
          
          configCache.data[key] = arr
        }
      }
      configCache.timestamp = Date.now()
      configCache.resolved = true
      configCache.hadError = false
      configCache.promise = null
      return configCache.data
    })
    .catch(() => {
      configCache.hadError = true
      configCache.resolved = false
      configCache.promise = null
      return configCache.data  // return whatever we have (possibly empty)
    })

  return configCache.promise
}

/** Call this after saving a config to invalidate cache */
export function invalidateConfigCache(chave?: string): void {
  if (chave) {
    delete configCache.data[chave]
  } else {
    configCache = { data: {}, timestamp: 0, promise: null, resolved: false, hadError: false }
  }
}

/**
 * useConfigDb<T>
 * Supabase-first hook for configuration arrays stored in the `configuracoes` table.
 *
 * Performance improvements over original:
 * - ALL configs fetched in a SINGLE bulk request (instead of 16 separate requests)
 * - Results cached in shared memory (TTL = 60s) — instant on navigation
 * - Stale-while-revalidate pattern
 * - Falls back gracefully to defaultValue on error or empty DB
 */
export function useConfigDb<T>(chave: string, defaultValue: T[] = [], options?: { enabled?: boolean }) {
  const enabled = options?.enabled !== false

  // Start with cached value if available — avoids any loading flash
  const getCachedOrDefault = (): T[] => {
    const cached = configCache.data[chave]
    if (Array.isArray(cached) && (cached.length > 0 || defaultValue.length === 0)) {
      return cached as T[]
    }
    return defaultValue
  }

  const [data, setDataState] = useState<T[]>(getCachedOrDefault)
  const [loading, setLoading] = useState(enabled ? !configCache.resolved : false)
  const [error, setError] = useState<string | null>(null)
  const isMounted = useRef(true)

  useEffect(() => {
    isMounted.current = true
    return () => { isMounted.current = false }
  }, [])

  // ── Fetch from shared bulk cache on mount & reconnect ──────────────────────
  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      return
    }

    let cancelled = false

    const loadConfigs = () => {
      if (isConfigCacheFresh() && Array.isArray(configCache.data[chave])) {
        const cachedVal = configCache.data[chave]
        if ((cachedVal.length > 0 || defaultValue.length === 0) && isMounted.current) {
          setDataState(cachedVal as T[])
        }
        setLoading(false)
        return
      }

      fetchAllConfigs().then(async allConfigs => {
        if (cancelled || !isMounted.current) return

        let val = allConfigs[chave]
        if (val === undefined) {
          try {
            const singleRes = await apiFetch(`/api/configuracoes?chave=${encodeURIComponent(chave)}`)
            if (singleRes.ok) {
              const singleJson = await singleRes.json()
              const extracted = Array.isArray(singleJson)
                ? singleJson
                : Array.isArray(singleJson?.valor)
                  ? singleJson.valor
                  : undefined
              if (extracted !== undefined) {
                val = extracted
                configCache.data[chave] = extracted
              }
            }
          } catch {
            // ignore fallback error
          }
        }
        if (cancelled || !isMounted.current) return

        if (Array.isArray(val) && (val.length > 0 || defaultValue.length === 0)) {
          setDataState(val as T[])
        } else if (defaultValue.length > 0) {
          setDataState(defaultValue)
          // Somente faz auto-seed no banco se a leitura de /api/configuracoes teve sucesso real
          if (configCache.resolved && !configCache.hadError) {
            apiFetch('/api/configuracoes', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ chave, valor: defaultValue }),
            }).catch(() => {})
            configCache.data[chave] = defaultValue as any[]
          }
        } else {
          setDataState([])
        }
        setLoading(false)
      }).catch(() => {
        if (!cancelled && isMounted.current) setLoading(false)
      })
    }

    loadConfigs()

    const handleReconnect = () => {
      if (!cancelled && isMounted.current && (configCache.hadError || !configCache.resolved)) {
        loadConfigs()
      }
    }

    if (typeof window !== 'undefined') {
      reconnectHandlers.add(handleReconnect)
    }

    return () => {
      cancelled = true
      if (typeof window !== 'undefined') {
        reconnectHandlers.delete(handleReconnect)
      }
    }
  }, [chave, enabled]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Persist to Supabase + update local state + invalidate cache ────────────
  const persist = useCallback(async (next: T[]) => {
    setDataState(next)
    // Optimistically update shared cache
    configCache.data[chave] = next as any[]
    try {
      const res = await apiFetch('/api/configuracoes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chave, valor: next }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Erro desconhecido' }))
        setError(err?.error ?? 'Erro ao salvar')
      } else {
        setError(null)
      }
    } catch (e: any) {
      setError(e?.message ?? 'Erro de rede')
    }
  }, [chave])

  // Keep a ref to the latest data to allow synchronous derivation without React's setState updater
  const latestData = useRef<T[]>(data);
  useEffect(() => { latestData.current = data; }, [data]);

  const setData = useCallback((valOrFn: T[] | ((prev: T[]) => T[])) => {
    const next = typeof valOrFn === 'function' ? (valOrFn as (p: T[]) => T[])(latestData.current) : valOrFn;
    latestData.current = next;
    setDataState(next);
    persist(next);
  }, [persist]);

  return { data, setData, loading, error }
}

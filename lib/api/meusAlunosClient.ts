'use client'

import { apiFetch } from '@/lib/api/apiClient'

let inFlightPromise: { userId: string; promise: Promise<any[]> } | null = null
let memoryCache: { userId: string; data: any[]; timestamp: number } | null = null

const MEMORY_CACHE_TTL_MS = 15_000

function getCurrentActiveUserId(): string {
  if (typeof window === 'undefined') return ''
  try {
    const raw = window.localStorage.getItem('edu-current-user')
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed?.id) return String(parsed.id)
    }
  } catch {}
  return ''
}

if (typeof window !== 'undefined') {
  window.addEventListener('edu:logout-start', () => clearMeusAlunosCache())
  window.addEventListener('edu:login-success', () => clearMeusAlunosCache())
}

export function getCachedMeusAlunosSync(userId?: string): any[] | null {
  const targetUserId = userId || getCurrentActiveUserId()
  if (!targetUserId || !memoryCache) return null
  if (memoryCache.userId !== targetUserId) return null
  if (Date.now() - memoryCache.timestamp < MEMORY_CACHE_TTL_MS) {
    return memoryCache.data
  }
  return null
}

/**
 * Busca a lista de alunos do usuário autenticado de forma deduplicada e ultrarrápida.
 * - Múltiplas chamadas simultâneas (ex: montagem concorrente de componentes)
 *   compartilham a MESMA Promise em voo, emitindo exatamente 1 requisição HTTP ao servidor.
 * - Cache em memória de curto prazo (15s) isolado por userId para eliminar vazamento entre contas.
 */
export async function getMeusAlunosDedup(options?: { forceRefresh?: boolean; background?: boolean; userId?: string }): Promise<any[]> {
  const now = Date.now()
  const activeUserId = options?.userId || getCurrentActiveUserId()

  if (
    !options?.forceRefresh &&
    activeUserId &&
    memoryCache &&
    memoryCache.userId === activeUserId &&
    now - memoryCache.timestamp < MEMORY_CACHE_TTL_MS
  ) {
    return memoryCache.data
  }

  if (inFlightPromise && !options?.forceRefresh && inFlightPromise.userId === activeUserId) {
    return inFlightPromise.promise
  }

  const promise = (async () => {
    const maxAttempts = 3
    let lastError: unknown = null

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await apiFetch('/api/agenda/meus-alunos', {
          credentials: 'include',
          ...(options?.background ? ({ background: true } as any) : {}),
        })
        if (!res.ok) {
          lastError = new Error(`HTTP ${res.status}`)
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, attempt * 600))
            continue
          }
          throw lastError
        }
        const data = await res.json()
        if (Array.isArray(data)) {
          const currentUidAfterFetch = getCurrentActiveUserId()
          if (!activeUserId || !currentUidAfterFetch || currentUidAfterFetch === activeUserId) {
            memoryCache = { userId: activeUserId || currentUidAfterFetch, data, timestamp: Date.now() }
          }
          return data
        }
        return []
      } catch (err) {
        lastError = err
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, attempt * 600))
          continue
        }
      }
    }

    console.warn('[meusAlunosClient] Erro ao buscar alunos deduplicado após retentativas:', lastError)
    throw lastError instanceof Error ? lastError : new Error('Falha ao buscar alunos vinculados')
  })().finally(() => {
    if (inFlightPromise?.promise === promise) {
      inFlightPromise = null
    }
  })

  inFlightPromise = { userId: activeUserId, promise }
  return promise
}

export function clearMeusAlunosCache(): void {
  memoryCache = null
  inFlightPromise = null
}

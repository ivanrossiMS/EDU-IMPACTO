interface MeusAlunosCacheEntry {
  data: any[]
  timestamp: number
}

const MEUS_ALUNOS_TTL_MS = 30_000
const MAX_CACHE_ENTRIES = 500

const g = globalThis as unknown as {
  __meusAlunosServerCache?: Map<string, MeusAlunosCacheEntry>
  __meusAlunosServerInflight?: Map<string, Promise<any[]>>
}

function getCacheMap(): Map<string, MeusAlunosCacheEntry> {
  if (!g.__meusAlunosServerCache) {
    g.__meusAlunosServerCache = new Map()
  }
  return g.__meusAlunosServerCache
}

function getInflightMap(): Map<string, Promise<any[]>> {
  if (!g.__meusAlunosServerInflight) {
    g.__meusAlunosServerInflight = new Map()
  }
  return g.__meusAlunosServerInflight
}

export function getCachedMeusAlunos(cacheKey: string): any[] | null {
  const entry = getCacheMap().get(cacheKey)
  if (!entry) return null
  if (Date.now() - entry.timestamp > MEUS_ALUNOS_TTL_MS) {
    getCacheMap().delete(cacheKey)
    return null
  }
  return entry.data
}

export function setCachedMeusAlunos(cacheKey: string, data: any[]): void {
  const map = getCacheMap()
  if (map.size >= MAX_CACHE_ENTRIES) {
    const firstKey = map.keys().next().value
    if (firstKey !== undefined) map.delete(firstKey)
  }
  map.set(cacheKey, { data, timestamp: Date.now() })
}

export async function runWithMeusAlunosInflight(
  cacheKey: string,
  loader: () => Promise<any[]>
): Promise<any[]> {
  const cached = getCachedMeusAlunos(cacheKey)
  if (cached !== null) return cached

  const inflight = getInflightMap()
  const existing = inflight.get(cacheKey)
  if (existing) return existing

  const promise = loader()
    .then((result) => {
      setCachedMeusAlunos(cacheKey, result)
      return result
    })
    .finally(() => {
      inflight.delete(cacheKey)
    })

  inflight.set(cacheKey, promise)
  return promise
}

export function invalidateMeusAlunosServerCache(userId?: string): void {
  const map = getCacheMap()
  if (!userId) {
    map.clear()
    return
  }
  const prefix = `${userId}:`
  for (const key of map.keys()) {
    if (key.startsWith(prefix)) {
      map.delete(key)
    }
  }
}

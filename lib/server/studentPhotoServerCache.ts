const SERVER_PHOTO_CACHE_TTL_MS = 5 * 60 * 1000 // 5 minutos

const serverPhotoCache = new Map<string, { photo: string | null; expires: number }>()

export function normalizePhotoCacheKey(id: string | number | null | undefined): string {
  return String(id || '')
    .trim()
    .replace(/^a_?/, '')
    .replace(/^_*(ALU)?/, '')
}

export function getServerPhotoCache(id: string): { photo: string | null; expires: number } | undefined {
  return serverPhotoCache.get(normalizePhotoCacheKey(id))
}

export function setServerPhotoCache(id: string, photo: string | null, ttlMs = SERVER_PHOTO_CACHE_TTL_MS): void {
  const key = normalizePhotoCacheKey(id)
  if (!key) return
  serverPhotoCache.set(key, { photo, expires: Date.now() + ttlMs })
  if (serverPhotoCache.size > 2000) {
    serverPhotoCache.clear()
  }
}

export function invalidateServerPhotoCache(id?: string | null): void {
  if (!id) {
    serverPhotoCache.clear()
    return
  }
  const clean = normalizePhotoCacheKey(id)
  if (clean) {
    serverPhotoCache.delete(clean)
  }
  serverPhotoCache.delete(String(id).trim())
}

'use client'

import { GUARDIAN_MODE_CHANGE_EVENT } from '@/lib/impacto-play/guardianModeClient'

const GEO_LOBBY_CACHE_TTL_MS = 5 * 60 * 1000

type GeoLobbyCacheEntry = {
  data: any
  updatedAt: number
}

const geoLobbyCache = new Map<string, GeoLobbyCacheEntry>()
const pendingGeoExits = new Map<string, Promise<unknown>>()
let listenersBound = false

export function clearGeoLobbyCache(): void {
  geoLobbyCache.clear()
}

function ensureCacheListeners(): void {
  if (typeof window === 'undefined' || listenersBound) return
  listenersBound = true
  window.addEventListener('edu:logout-start', clearGeoLobbyCache)
  window.addEventListener('edu:login-success', clearGeoLobbyCache)
  window.addEventListener(GUARDIAN_MODE_CHANGE_EVENT, clearGeoLobbyCache)
}

export function getCachedGeoLobbyData(cacheKey: string): any | null {
  ensureCacheListeners()
  const entry = geoLobbyCache.get(cacheKey)
  if (!entry) return null
  if (Date.now() - entry.updatedAt > GEO_LOBBY_CACHE_TTL_MS) {
    geoLobbyCache.delete(cacheKey)
    return null
  }
  return entry.data
}

export function setCachedGeoLobbyData(cacheKey: string, data: any): void {
  ensureCacheListeners()
  if (!cacheKey || !data) return
  if (geoLobbyCache.size > 12) {
    const oldestKey = geoLobbyCache.keys().next().value
    if (oldestKey) geoLobbyCache.delete(oldestKey)
  }
  geoLobbyCache.set(cacheKey, {
    data,
    updatedAt: Date.now(),
  })
}

export function applyOptimisticGeoRoomExit(roomId: string, outcome: 'closed' | 'left'): void {
  if (!roomId) return
  ensureCacheListeners()
  const now = Date.now()
  for (const [key, entry] of geoLobbyCache.entries()) {
    const cur = entry.data
    if (!cur || typeof cur !== 'object') continue
    const nextOpenRooms = Array.isArray(cur.openRooms)
      ? outcome === 'closed'
        ? cur.openRooms.filter((r: any) => r?.id !== roomId)
        : cur.openRooms.map((r: any) =>
            r?.id === roomId ? { ...r, isParticipant: false } : r
          )
      : cur.openRooms
    const nextPendingMatches = Array.isArray(cur.pendingMatches)
      ? outcome === 'closed'
        ? cur.pendingMatches.filter((m: any) => m?.id !== roomId)
        : cur.pendingMatches.map((m: any) =>
            m?.id === roomId ? { ...m, hasLeft: true, leftReason: 'voluntary_left' } : m
          )
      : cur.pendingMatches
    geoLobbyCache.set(key, {
      data: {
        ...cur,
        openRooms: nextOpenRooms,
        pendingMatches: nextPendingMatches,
      },
      updatedAt: now,
    })
  }
}

export function registerPendingGeoExit(roomId: string, promise: Promise<unknown>): void {
  if (!roomId) return
  const tracked = promise.catch(() => undefined).finally(() => {
    if (pendingGeoExits.get(roomId) === tracked) {
      pendingGeoExits.delete(roomId)
    }
  })
  pendingGeoExits.set(roomId, tracked)
}

export async function waitForPendingGeoExit(maxWaitMs = 1500): Promise<void> {
  if (pendingGeoExits.size === 0) return
  const inflight = Array.from(pendingGeoExits.values())
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeout = new Promise<void>(resolve => {
    timer = setTimeout(resolve, Math.max(0, maxWaitMs))
  })
  try {
    await Promise.race([Promise.allSettled(inflight), timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

import { useEffect, useRef } from 'react'
import type { PassivePowerId } from './passivePowers'

export const PLAY_HUD_REFRESH_EVENT = 'impacto-play:refresh-hud'
export const PLAY_PULL_REFRESH_EVENT = 'impacto-play:pull-refresh'
export const PLAY_LEVEL_UP_EVENT = 'impacto-play:level-up'

export type LevelUpSource = 'solo' | 'duel' | 'mission' | 'arena' | 'snake' | 'geoguess' | 'achievement' | 'sync' | 'preview'

export interface LevelUpAvatarSnapshot {
  avatarUrl?: string | null
  backgroundUrl?: string | null
  borderUrl?: string | null
  stickerUrls?: string[]
  passivePowers?: PassivePowerId[]
}

export interface LevelUpCelebrationPayload {
  playerId?: string
  oldLevel: number
  newLevel: number
  totalXp?: number
  xpEarned?: number
  coinsEarned?: number
  duelWins?: number
  displayName?: string
  avatar?: LevelUpAvatarSnapshot | null
  source?: LevelUpSource
  /** Force replay even if this (playerId, newLevel) was already celebrated in this session */
  forceReplay?: boolean
  /** Optional callback fired right after the full-screen Level Up overlay closes */
  onAfterDismiss?: () => void
}

const CELEBRATED_LEVEL_STORAGE_KEY = 'impacto_play_celebrated_level_v1'
const celebratedLevelsInMemory = new Set<string>()

export function buildLevelCelebrationKey(playerId: string | undefined, newLevel: number): string {
  return `${(playerId || 'self').trim()}:${Math.max(1, Math.floor(newLevel))}`
}

export function hasLevelBeenCelebrated(playerId: string | undefined, newLevel: number): boolean {
  const key = buildLevelCelebrationKey(playerId, newLevel)
  if (celebratedLevelsInMemory.has(key)) return true
  if (typeof window === 'undefined') return false
  try {
    const raw = window.sessionStorage.getItem(CELEBRATED_LEVEL_STORAGE_KEY)
    if (!raw) return false
    const list: string[] = JSON.parse(raw)
    return Array.isArray(list) && list.includes(key)
  } catch {
    return false
  }
}

export function markLevelAsCelebrated(playerId: string | undefined, newLevel: number): void {
  const key = buildLevelCelebrationKey(playerId, newLevel)
  celebratedLevelsInMemory.add(key)
  if (typeof window === 'undefined') return
  try {
    const raw = window.sessionStorage.getItem(CELEBRATED_LEVEL_STORAGE_KEY)
    const existing: string[] = raw ? JSON.parse(raw) : []
    const next = Array.isArray(existing) ? Array.from(new Set([...existing, key])).slice(-30) : [key]
    window.sessionStorage.setItem(CELEBRATED_LEVEL_STORAGE_KEY, JSON.stringify(next))
  } catch {}
}

export function notifyPlayHudRefresh(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(PLAY_HUD_REFRESH_EVENT))
}

export function triggerPlayPullRefresh(): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(PLAY_PULL_REFRESH_EVENT))
}

export function useImpactoPlayRefresh(onRefresh: () => void): void {
  const callbackRef = useRef(onRefresh)
  callbackRef.current = onRefresh

  useEffect(() => {
    if (typeof window === 'undefined') return
    const handler = () => {
      callbackRef.current()
    }
    window.addEventListener(PLAY_PULL_REFRESH_EVENT, handler)
    return () => window.removeEventListener(PLAY_PULL_REFRESH_EVENT, handler)
  }, [])
}

export function triggerLevelUpCinematic(payload: LevelUpCelebrationPayload): void {
  if (typeof window === 'undefined') return
  if (payload.newLevel <= payload.oldLevel && !payload.forceReplay) {
    payload.onAfterDismiss?.()
    return
  }
  window.dispatchEvent(new CustomEvent<LevelUpCelebrationPayload>(PLAY_LEVEL_UP_EVENT, { detail: payload }))
}

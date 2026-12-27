'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiFetch } from '@/lib/api/apiClient'
import { PLAY_HUD_REFRESH_EVENT } from '@/lib/impacto-play/hudEvents'
import { buildPlayRouteWithContext, type PlayMirrorTarget } from '@/lib/impacto-play/guardianModeClient'
import { supabase } from '@/lib/supabase'

export interface ImpactoPlayBadgeState {
  totalPendingCount: number
  openRoomsCount: number
  pendingDuelsCount: number
  claimableMissionsCount: number
  summaryLabel: string
}

const EMPTY_STATE: ImpactoPlayBadgeState = {
  totalPendingCount: 0,
  openRoomsCount: 0,
  pendingDuelsCount: 0,
  claimableMissionsCount: 0,
  summaryLabel: '',
}

let badgeChannelSeq = 0

export function useImpactoPlayBadge(params: {
  alunoId?: string
  enabled: boolean
  isMirroring?: boolean
  mirrorMode?: PlayMirrorTarget | null
  espelharRespId?: string | null
  pathname?: string | null
}): ImpactoPlayBadgeState {
  const { alunoId = '', enabled, isMirroring = false, mirrorMode = null, espelharRespId = null, pathname = '' } = params
  const hasMirrorTarget = Boolean(mirrorMode && (mirrorMode === 'student' || espelharRespId))
  const shouldFetch = Boolean(enabled && alunoId && alunoId !== 'colaborador' && (!isMirroring || hasMirrorTarget))

  const [counts, setCounts] = useState<{
    openRoomsCount: number
    pendingDuelsCount: number
    claimableMissionsCount: number
    totalPendingCount: number
  }>({
    openRoomsCount: 0,
    pendingDuelsCount: 0,
    claimableMissionsCount: 0,
    totalPendingCount: 0,
  })

  const lastFetchRef = useRef<{ at: number; alunoId: string }>({ at: 0, alunoId: '' })
  const inflightRef = useRef<Promise<void> | null>(null)
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const fetchBadges = useCallback(
    async (force = false) => {
      if (!shouldFetch) {
        setCounts({
          openRoomsCount: 0,
          pendingDuelsCount: 0,
          claimableMissionsCount: 0,
          totalPendingCount: 0,
        })
        return
      }

      const now = Date.now()
      const cacheKey = `${alunoId}:${mirrorMode || ''}:${espelharRespId || ''}`
      if (!force && lastFetchRef.current.alunoId === cacheKey && now - lastFetchRef.current.at < 12_000) {
        return
      }
      if (inflightRef.current && !force) return inflightRef.current

      const run = (async () => {
        try {
          const badgeUrl = buildPlayRouteWithContext(
            `/api/impacto-play/badges?alunoId=${encodeURIComponent(alunoId)}`,
            {
              alunoId,
              mirrorMode,
              espelharResponsavelId: espelharRespId,
            }
          )
          const res = await apiFetch(badgeUrl, { cache: 'no-store' })
          if (!res.ok) return
          const json = await res.json()
          if (json.isStaff || json.guardianDisabledByAdmin) {
            setCounts({
              openRoomsCount: 0,
              pendingDuelsCount: 0,
              claimableMissionsCount: 0,
              totalPendingCount: 0,
            })
            return
          }
          const openRoomsCount = Number(json.openRoomsCount || 0)
          const pendingDuelsCount = Number(json.pendingDuelsCount || 0)
          const claimableMissionsCount = Number(json.claimableMissionsCount || 0)
          const totalPendingCount =
            typeof json.totalPendingCount === 'number'
              ? json.totalPendingCount
              : openRoomsCount + pendingDuelsCount + claimableMissionsCount

          setCounts({
            openRoomsCount,
            pendingDuelsCount,
            claimableMissionsCount,
            totalPendingCount,
          })
          lastFetchRef.current = { at: Date.now(), alunoId: cacheKey }
        } catch {
          // Graceful fallback when offline
        } finally {
          inflightRef.current = null
        }
      })()

      inflightRef.current = run
      return run
    },
    [shouldFetch, alunoId, mirrorMode, espelharRespId]
  )

  // Reset immediately when switching students or mirror target
  useEffect(() => {
    setCounts({
      openRoomsCount: 0,
      pendingDuelsCount: 0,
      claimableMissionsCount: 0,
      totalPendingCount: 0,
    })
    lastFetchRef.current = { at: 0, alunoId: '' }
    void fetchBadges(true)
  }, [alunoId, mirrorMode, espelharRespId, shouldFetch, fetchBadges])

  // Refresh gently on route navigation
  useEffect(() => {
    if (!shouldFetch) return
    void fetchBadges(false)
  }, [pathname, shouldFetch, fetchBadges])

  // Realtime live rooms + focus/visibility + polling
  useEffect(() => {
    if (!shouldFetch) return

    const scheduleRealtimeRefresh = () => {
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current)
      realtimeTimerRef.current = setTimeout(() => {
        void fetchBadges(true)
      }, 450)
    }

    // Nome único por instância/montagem evita colisão no pool de canais do Supabase
    // quando múltiplos componentes (ex.: ADSidebar e AgendaNavigationTabBar) usam o hook
    // simultaneamente ou durante re-montagens no React StrictMode.
    const ch = supabase
      .channel(`ad_play_badge_${alunoId}_${++badgeChannelSeq}_${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_rooms' }, scheduleRealtimeRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'play_live_players' }, scheduleRealtimeRefresh)
      .subscribe()

    const onRefreshEvent = () => {
      void fetchBadges(true)
    }
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'hidden') return
      if (Date.now() - lastFetchRef.current.at > 10_000) {
        void fetchBadges(true)
      }
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchBadges(true)
      }
    }, 45_000)

    window.addEventListener(PLAY_HUD_REFRESH_EVENT, onRefreshEvent)
    window.addEventListener('ad:pull-to-refresh', onRefreshEvent)
    window.addEventListener('focus', onFocusOrVisible)
    document.addEventListener('visibilitychange', onFocusOrVisible)

    return () => {
      if (realtimeTimerRef.current) clearTimeout(realtimeTimerRef.current)
      window.clearInterval(interval)
      window.removeEventListener(PLAY_HUD_REFRESH_EVENT, onRefreshEvent)
      window.removeEventListener('ad:pull-to-refresh', onRefreshEvent)
      window.removeEventListener('focus', onFocusOrVisible)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
      void supabase.removeChannel(ch)
    }
  }, [shouldFetch, alunoId, fetchBadges])

  return useMemo(() => {
    if (!shouldFetch || counts.totalPendingCount <= 0) return EMPTY_STATE
    const parts: string[] = []
    if (counts.pendingDuelsCount > 0) {
      parts.push(`${counts.pendingDuelsCount} ${counts.pendingDuelsCount === 1 ? 'duelo' : 'duelos'}`)
    }
    if (counts.openRoomsCount > 0) {
      parts.push(`${counts.openRoomsCount} ${counts.openRoomsCount === 1 ? 'sala ao vivo' : 'salas ao vivo'}`)
    }
    if (counts.claimableMissionsCount > 0) {
      parts.push(
        `${counts.claimableMissionsCount} ${counts.claimableMissionsCount === 1 ? 'recompensa para resgatar' : 'recompensas para resgatar'}`
      )
    }
    return {
      ...counts,
      summaryLabel: `Impacto Play: ${parts.join(', ')}`,
    }
  }, [shouldFetch, counts])
}

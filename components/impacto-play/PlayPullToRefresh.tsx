'use client'

import React, { useEffect, useRef, useState } from 'react'
import { ArrowDown, Loader2, RefreshCw } from 'lucide-react'
import { playSfx } from '@/lib/impacto-play/soundEffects'
import { cn } from '@/lib/utils'

interface PlayPullToRefreshProps {
  scrollContainerRef: React.RefObject<HTMLElement | null>
  enabled?: boolean
  onRefresh: () => Promise<void> | void
}

const PULL_THRESHOLD_PX = 62
const MAX_PULL_PX = 108

function hasScrolledAncestor(
  target: EventTarget | null,
  boundary: HTMLElement | null
): boolean {
  let node = target instanceof HTMLElement ? target : null
  while (node && node !== boundary) {
    const style = window.getComputedStyle(node)
    const overflowY = style.overflowY
    if (
      (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
      node.scrollTop > 1
    ) {
      return true
    }
    node = node.parentElement
  }
  return false
}

function isInteractivePullExcluded(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(
    target.closest(
      'input, textarea, select, canvas, [contenteditable="true"], [data-no-pull-refresh]'
    )
  )
}

export const PlayPullToRefresh: React.FC<PlayPullToRefreshProps> = ({
  scrollContainerRef,
  enabled = true,
  onRefresh,
}) => {
  const [pullDist, setPullDist] = useState(0)
  const [refreshing, setRefreshing] = useState(false)

  const pullDistRef = useRef(0)
  const refreshingRef = useRef(false)
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh

  const gestureRef = useRef<{
    active: boolean
    committed: boolean
    startX: number
    startY: number
  }>({
    active: false,
    committed: false,
    startX: 0,
    startY: 0,
  })

  useEffect(() => {
    const el = scrollContainerRef.current
    if (!enabled || !el) {
      setPullDist(0)
      pullDistRef.current = 0
      return
    }

    const resetPull = () => {
      gestureRef.current.active = false
      gestureRef.current.committed = false
      if (!refreshingRef.current) {
        pullDistRef.current = 0
        setPullDist(0)
      }
    }

    const handleTouchStart = (e: TouchEvent) => {
      if (refreshingRef.current) return
      if (e.touches.length !== 1) {
        resetPull()
        return
      }
      if (el.scrollTop > 1) return
      if (document.querySelector('dialog[open], [role="dialog"]')) return
      if (isInteractivePullExcluded(e.target)) return
      if (hasScrolledAncestor(e.target, el)) return

      const touch = e.touches[0]
      gestureRef.current = {
        active: true,
        committed: false,
        startX: touch.clientX,
        startY: touch.clientY,
      }
    }

    const handleTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current
      if (!g.active || refreshingRef.current) return
      if (e.touches.length !== 1) {
        resetPull()
        return
      }
      if (el.scrollTop > 1) {
        resetPull()
        return
      }

      const touch = e.touches[0]
      const dy = touch.clientY - g.startY
      const dx = Math.abs(touch.clientX - g.startX)

      if (!g.committed) {
        if (dy < 0) {
          resetPull()
          return
        }
        if (dx > Math.max(10, dy * 0.85)) {
          resetPull()
          return
        }
        if (dy < 10) return
        g.committed = true
      }

      if (dy <= 10) {
        pullDistRef.current = 0
        setPullDist(0)
        return
      }

      if (e.cancelable) {
        e.preventDefault()
      }

      const damped = Math.min(MAX_PULL_PX, Math.pow(dy - 10, 0.82) * 1.45)
      pullDistRef.current = damped
      setPullDist(damped)
    }

    const handleTouchEnd = () => {
      const g = gestureRef.current
      if (!g.active) return
      const finalDist = pullDistRef.current
      g.active = false
      g.committed = false

      if (finalDist >= PULL_THRESHOLD_PX && !refreshingRef.current) {
        refreshingRef.current = true
        setRefreshing(true)
        pullDistRef.current = 58
        setPullDist(58)
        playSfx.click()

        const minHold = new Promise<void>(resolve => {
          window.setTimeout(resolve, 650)
        })

        Promise.allSettled([Promise.resolve(onRefreshRef.current()), minHold]).finally(() => {
          refreshingRef.current = false
          setRefreshing(false)
          pullDistRef.current = 0
          setPullDist(0)
        })
      } else {
        pullDistRef.current = 0
        setPullDist(0)
      }
    }

    el.addEventListener('touchstart', handleTouchStart, { passive: true })
    el.addEventListener('touchmove', handleTouchMove, { passive: false })
    el.addEventListener('touchend', handleTouchEnd, { passive: true })
    el.addEventListener('touchcancel', handleTouchEnd, { passive: true })

    return () => {
      el.removeEventListener('touchstart', handleTouchStart)
      el.removeEventListener('touchmove', handleTouchMove)
      el.removeEventListener('touchend', handleTouchEnd)
      el.removeEventListener('touchcancel', handleTouchEnd)
    }
  }, [enabled, scrollContainerRef])

  if (!enabled) return null

  const ready = pullDist >= PULL_THRESHOLD_PX
  const visible = refreshing || pullDist > 4
  const progress = Math.min(1, pullDist / PULL_THRESHOLD_PX)

  return (
    <div
      aria-live="polite"
      aria-hidden={!visible}
      className="pointer-events-none sticky top-0 z-40 flex justify-center overflow-hidden transition-[height,opacity] duration-200 ease-out"
      style={{
        height: visible ? `${Math.round(Math.max(44, pullDist))}px` : '0px',
        opacity: visible ? Math.min(1, 0.35 + progress * 0.65) : 0,
      }}
    >
      <div className="my-auto inline-flex items-center gap-2 rounded-full bg-slate-950/92 border border-cyan-400/40 px-3.5 py-1.5 shadow-[0_10px_30px_rgba(6,182,212,0.28)] backdrop-blur-xl">
        {refreshing ? (
          <>
            <Loader2 size={14} className="animate-spin text-cyan-300" aria-hidden="true" />
            <span className="text-[11px] font-black text-cyan-100">Atualizando...</span>
          </>
        ) : ready ? (
          <>
            <RefreshCw size={14} className="text-emerald-300" aria-hidden="true" />
            <span className="text-[11px] font-black text-emerald-200">Solte para atualizar</span>
          </>
        ) : (
          <>
            <ArrowDown
              size={14}
              className={cn('text-cyan-300 transition-transform duration-150')}
              style={{ transform: `rotate(${Math.round(progress * 180)}deg)` }}
              aria-hidden="true"
            />
            <span className="text-[11px] font-bold text-slate-200">Puxe para atualizar</span>
          </>
        )}
      </div>
    </div>
  )
}

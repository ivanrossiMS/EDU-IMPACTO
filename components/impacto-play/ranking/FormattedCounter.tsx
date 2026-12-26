'use client'

import React, { useEffect, useState } from 'react'
import { useReducedMotion } from 'framer-motion'

export function FormattedCounter({
  value,
  durationMs = 750,
  suffix = '',
  prefix = '',
}: {
  value: number
  durationMs?: number
  suffix?: string
  prefix?: string
}) {
  const reducedMotion = useReducedMotion()
  const target = Math.max(0, Math.round(Number(value || 0)))
  const [display, setDisplay] = useState(reducedMotion ? target : 0)

  useEffect(() => {
    if (reducedMotion || target <= 0) {
      setDisplay(target)
      return
    }
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs)
      const eased = 1 - Math.pow(1 - progress, 3)
      setDisplay(Math.round(target * eased))
      if (progress < 1) {
        raf = requestAnimationFrame(tick)
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, durationMs, reducedMotion])

  return (
    <span className="tabular-nums">
      {prefix}
      {display.toLocaleString('pt-BR')}
      {suffix}
    </span>
  )
}

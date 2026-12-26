'use client'

import React from 'react'
import { getTierByWins } from '@/lib/impacto-play/types'
import { cn } from '@/lib/utils'

export const TierBadge: React.FC<{
  wins: number
  size?: 'xs' | 'sm' | 'md' | 'lg'
  showLabel?: boolean
}> = ({ wins, size = 'sm', showLabel = true }) => {
  const { tier } = getTierByWins(wins)
  const sizes = {
    xs: 'text-[10px] px-2 py-0.5',
    sm: 'text-xs px-2.5 py-1',
    md: 'text-sm px-3 py-1.5',
    lg: 'text-base px-4 py-2',
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-xl font-black border transition-all',
        sizes[size],
        tier.border
      )}
      style={{ background: tier.bg, boxShadow: `0 0 12px ${tier.glow}` }}
    >
      <span>{tier.emoji}</span>
      {showLabel && <span className={tier.text}>{tier.name}</span>}
    </span>
  )
}

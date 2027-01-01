'use client'

import React from 'react'
import { Lock } from 'lucide-react'
import {
  GEO_DIFFICULTY_META,
  GEO_DIFFICULTY_ORDER,
} from '@/lib/impacto-play/geoguess/difficultyEngine'
import type { GeoDifficulty } from '@/lib/impacto-play/geoguess/types'
import { cn } from '@/lib/utils'

interface GeoDifficultySelectorProps {
  value: GeoDifficulty
  onChange: (next: GeoDifficulty) => void
  lockedDifficulty?: GeoDifficulty | null
  label?: string
  compact?: boolean
  className?: string
}

export const GeoDifficultySelector: React.FC<GeoDifficultySelectorProps> = ({
  value,
  onChange,
  lockedDifficulty = null,
  label = 'Dificuldade dos Locais',
  compact = false,
  className,
}) => {
  const effectiveValue = lockedDifficulty || value
  const isLocked = Boolean(lockedDifficulty)

  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
          {label}
        </span>
        {isLocked ? (
          <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-amber-300">
            <Lock size={10} /> Fixada pelo desafio
          </span>
        ) : (
          <span className="text-[9.5px] font-bold text-slate-400">
            {GEO_DIFFICULTY_META[effectiveValue].subtitle}
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label={label}
        className={cn(
          'grid grid-cols-3 gap-1.5',
          compact ? 'gap-1' : 'gap-1.5'
        )}
      >
        {GEO_DIFFICULTY_ORDER.map(diffId => {
          const meta = GEO_DIFFICULTY_META[diffId]
          const active = effectiveValue === diffId
          const disabled = isLocked && !active
          const multLabel =
            meta.xpMultiplier === 1
              ? '1× XP'
              : `${meta.xpMultiplier.toFixed(2).replace(/\.?0+$/, '')}× XP`

          return (
            <button
              key={diffId}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => {
                if (!isLocked) onChange(diffId)
              }}
              title={meta.description}
              className={cn(
                'relative rounded-xl border text-left transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300',
                compact ? 'px-2 py-2' : 'px-2.5 py-2.5',
                active
                  ? meta.cardActiveClass
                  : disabled
                    ? 'bg-slate-950/35 border-white/[0.05] text-slate-600 cursor-not-allowed opacity-50'
                    : 'bg-slate-950/65 border-white/[0.09] text-slate-300 hover:bg-slate-900/80 hover:border-white/20'
              )}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-black leading-none flex items-center gap-1 truncate">
                  <span aria-hidden="true">{meta.emoji}</span>
                  <span>{meta.shortLabel}</span>
                </span>
                <span
                  className={cn(
                    'px-1 py-[1px] rounded text-[8.5px] font-black tabular-nums leading-none border shrink-0',
                    active
                      ? 'bg-black/30 border-white/25 text-white'
                      : 'bg-white/[0.05] border-white/10 text-slate-400'
                  )}
                >
                  {multLabel}
                </span>
              </div>

              {/* 5-bar difficulty ramp mini chart */}
              <div className="mt-2 flex items-end justify-between gap-1.5">
                <div className="flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
                  {meta.rampBars.map((level, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${Math.max(24, level * 20)}%` }}
                      className={cn(
                        'w-[4px] rounded-[2px] transition-colors',
                        active ? meta.barColorClass : 'bg-slate-600/70'
                      )}
                    />
                  ))}
                </div>
                <span
                  className={cn(
                    'text-[8.5px] font-bold leading-none truncate',
                    active ? 'text-white/85' : 'text-slate-500'
                  )}
                >
                  {diffId === 'easy'
                    ? 'Turístico'
                    : diffId === 'medium'
                      ? 'Progressivo'
                      : 'Extremo'}
                </span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export const GeoDifficultyBadge: React.FC<{
  difficulty?: GeoDifficulty | string | null
  compact?: boolean
  className?: string
}> = ({ difficulty, compact = false, className }) => {
  const norm: GeoDifficulty =
    difficulty === 'easy' || difficulty === 'hard' ? difficulty : 'medium'
  const meta = GEO_DIFFICULTY_META[norm]
  return (
    <span
      title={meta.description}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border font-black leading-none shrink-0',
        compact ? 'px-1.5 py-0.5 text-[9.5px]' : 'px-2 py-1 text-[10px]',
        meta.badgeClass,
        className
      )}
    >
      <span aria-hidden="true">{meta.emoji}</span>
      <span>{meta.shortLabel}</span>
    </span>
  )
}

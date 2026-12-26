'use client'

import React, { useId } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { formatAdjustmentLabel } from '@/lib/impacto-play/playConfig'
import { cn } from '@/lib/utils'

interface PercentageAdjustControlProps {
  label: string
  description?: string
  value: number
  min?: number
  max?: number
  step?: number
  accentColor?: string
  presets?: number[]
  badgeText?: string
  compact?: boolean
  onChange: (next: number) => void
}

const DEFAULT_PRESETS = [-50, -25, 0, 25, 50, 100, 200]

export const PercentageAdjustControl: React.FC<PercentageAdjustControlProps> = ({
  label,
  description,
  value,
  min = -100,
  max = 400,
  step = 5,
  accentColor = '#22d3ee',
  presets = DEFAULT_PRESETS,
  badgeText,
  compact = false,
  onChange,
}) => {
  const sliderId = useId()
  const numberId = useId()
  const helpId = useId()

  const clamped = Math.min(max, Math.max(min, Math.round(Number(value) || 0)))
  const progressPct = ((clamped - min) / Math.max(1, max - min)) * 100

  const setSafe = (next: number) => {
    if (!Number.isFinite(next)) return
    onChange(Math.min(max, Math.max(min, Math.round(next))))
  }

  const toneBadge =
    clamped > 0
      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
      : clamped < 0
        ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
        : 'bg-white/10 border-white/15 text-slate-200'

  const effectiveColor = clamped < 0 ? '#f59e0b' : clamped > 0 ? accentColor : '#94a3b8'

  return (
    <div className={cn('play-subcard rounded-2xl border border-white/12', compact ? 'p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-3.5')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <label htmlFor={sliderId} className={cn('font-black text-white block', compact ? 'text-xs' : 'text-sm')}>
            {label}
          </label>
          {description && (
            <p id={helpId} className="text-[11px] text-slate-300 leading-snug">
              {description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {badgeText && (
            <span className="px-2.5 py-1 rounded-xl bg-violet-500/15 border border-violet-400/35 text-[11px] font-black text-violet-200 tabular-nums">
              {badgeText}
            </span>
          )}
          <span className={cn('px-2.5 py-1 rounded-xl border text-[11px] font-black tabular-nums', toneBadge)}>
            {formatAdjustmentLabel(clamped)}
          </span>
        </div>
      </div>

      {/* Slider + Stepper + Exact Number Input */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 min-w-0">
          <input
            id={sliderId}
            type="range"
            min={min}
            max={max}
            step={step}
            value={clamped}
            aria-describedby={description ? helpId : undefined}
            aria-valuetext={formatAdjustmentLabel(clamped)}
            onChange={e => setSafe(Number(e.target.value))}
            className="play-range-slider"
            style={
              {
                '--slider-fill-color': effectiveColor,
                '--slider-progress': `${progressPct}%`,
              } as React.CSSProperties
            }
          />
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 -mt-1 tabular-nums">
            <span>{min}% ({min === -100 ? 'Pausado 0×' : 'Mín.'})</span>
            <span>0% (Padrão)</span>
            <span>+{max}% ({((100 + max) / 100).toFixed(1).replace('.0', '')}×)</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSafe(clamped - 10)}
            disabled={clamped <= min}
            aria-label={`Diminuir 10% em ${label}`}
            className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
            title="-10%"
          >
            <Minus size={14} />
          </button>

          <div className="relative">
            <label htmlFor={numberId} className="sr-only">
              Valor percentual de {label}
            </label>
            <input
              id={numberId}
              type="number"
              min={min}
              max={max}
              step={1}
              value={clamped}
              onChange={e => setSafe(Number(e.target.value))}
              className="w-20 h-9 rounded-xl px-2.5 pr-6 text-center text-xs font-black tabular-nums focus:outline-none focus:border-cyan-400"
            />
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400">
              %
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSafe(clamped + 10)}
            disabled={clamped >= max}
            aria-label={`Aumentar 10% em ${label}`}
            className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
            title="+10%"
          >
            <Plus size={14} />
          </button>

          {clamped !== 0 && (
            <button
              type="button"
              onClick={() => setSafe(0)}
              aria-label={`Zerar ajuste de ${label}`}
              title="Voltar ao padrão (0%)"
              className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
            >
              <RotateCcw size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Presets */}
      {presets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {presets
            .filter(p => p >= min && p <= max)
            .map(preset => {
              const active = clamped === preset
              const pLabel =
                preset === 0
                  ? '0% Padrão'
                  : preset === 100
                    ? '+100% (2×)'
                    : preset === 200
                      ? '+200% (3×)'
                      : preset > 0
                        ? `+${preset}%`
                        : `${preset}%`
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setSafe(preset)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer transition-colors tabular-nums',
                    active
                      ? 'bg-cyan-500/25 border-cyan-400/70 text-white'
                      : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
                  )}
                >
                  {pLabel}
                </button>
              )
            })}
        </div>
      )}
    </div>
  )
}

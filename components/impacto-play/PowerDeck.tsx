'use client'

import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Check, Lock, Sparkles, Zap } from 'lucide-react'
import { PLAY_POWERS, type PlayPowerType } from '@/lib/impacto-play/types'
import { MAX_ENERGY, MAX_POWERS_PER_MATCH } from '@/lib/impacto-play/scoring'

interface PowerDeckProps {
  energy: number
  usedPowers: PlayPowerType[]
  activePowers?: PlayPowerType[]
  disabledAll?: boolean
  hasReserve?: boolean
  allowedPowerIds?: PlayPowerType[]
  variant?: 'rail' | 'bar'
  onActivate: (powerId: PlayPowerType) => void
}

const DEFAULT_ORDER: PlayPowerType[] = [
  'shield',
  'dica',
  'freeze',
  'turbo',
  'swap',
  'eliminate',
  'segunda_chance',
  'queima',
]

export const PowerDeck: React.FC<PowerDeckProps> = ({
  energy,
  usedPowers,
  activePowers = [],
  disabledAll = false,
  hasReserve = true,
  allowedPowerIds = DEFAULT_ORDER,
  variant = 'bar',
  onActivate,
}) => {
  const reducedMotion = useReducedMotion()
  const limitReached = usedPowers.length >= MAX_POWERS_PER_MATCH

  if (allowedPowerIds.length === 0) {
    return (
      <div className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-900/75 border border-white/10 text-xs font-bold text-slate-300">
        <span>🚫</span>
        <span>Poderes desativados nesta partida (Modo Clássico)</span>
      </div>
    )
  }

  const barGridCols =
    allowedPowerIds.length <= 2
      ? 'grid-cols-2 gap-2'
      : allowedPowerIds.length <= 3
        ? 'grid-cols-1 sm:grid-cols-3 gap-2'
        : 'grid-cols-2 sm:grid-cols-4 gap-2'

  return (
    <div className="space-y-3">
      {/* Energy Meter Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider text-amber-300 whitespace-nowrap">
            <Zap size={14} className="fill-amber-300 text-amber-300" /> Energia
          </span>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: MAX_ENERGY }).map((_, idx) => {
              const filled = idx < energy
              return (
                <motion.div
                  key={idx}
                  animate={filled && !reducedMotion ? { scale: [1, 1.15, 1] } : undefined}
                  transition={{ duration: 0.38, delay: idx * 0.04, ease: 'easeOut' }}
                  className={`h-2.5 w-6 sm:w-7 rounded-full border transition-all ${
                    filled
                      ? 'bg-gradient-to-r from-amber-400 to-yellow-300 border-yellow-200/80 shadow-[0_0_12px_rgba(250,204,21,0.8)]'
                      : 'bg-slate-900/90 border-white/15'
                  }`}
                />
              )
            })}
          </div>
          <span className="text-xs font-black text-amber-200 tabular-nums">
            {energy}/{MAX_ENERGY}
          </span>
        </div>

        <span
          className={`px-2.5 py-0.5 rounded-full text-[11px] font-black border whitespace-nowrap ${
            limitReached
              ? 'bg-slate-800/80 border-white/10 text-slate-300'
              : 'bg-violet-500/15 border-violet-400/35 text-violet-200'
          }`}
        >
          {usedPowers.length}/{MAX_POWERS_PER_MATCH} poderes
        </span>
      </div>

      {/* Power Tiles */}
      <div className={variant === 'rail' ? 'grid grid-cols-2 gap-2' : `grid ${barGridCols}`}>
        {allowedPowerIds.map(pid => {
          const p = PLAY_POWERS[pid]
          if (!p) return null

          const isUsed = usedPowers.includes(pid)
          const isActive = activePowers.includes(pid)
          const noReserveForSwap = pid === 'swap' && !hasReserve
          const enoughEnergy = energy >= p.cost
          const isDisabled = disabledAll || isUsed || limitReached || !enoughEnergy || noReserveForSwap
          const isReady = !isDisabled && !isActive

          return (
            <motion.button
              key={pid}
              type="button"
              disabled={isDisabled}
              whileHover={!isDisabled && !reducedMotion ? { y: -3, scale: 1.04 } : undefined}
              whileTap={!isDisabled && !reducedMotion ? { scale: 0.94 } : undefined}
              onClick={() => onActivate(pid)}
              title={`${p.label} (${p.cost}⚡): ${p.desc}`}
              className={`group relative rounded-2xl border p-2.5 text-left transition-all overflow-hidden ${
                isReady ? 'play-power-sheen' : ''
              } ${
                isActive
                  ? 'bg-gradient-to-br from-cyan-500/25 via-slate-900/90 to-indigo-500/20 border-cyan-300/85 shadow-[0_0_24px_rgba(34,211,238,0.4)]'
                  : !isDisabled
                    ? 'bg-slate-900/95 border-white/25 hover:border-amber-300/85 shadow-lg cursor-pointer'
                    : 'bg-slate-950/60 border-white/8 opacity-45 cursor-not-allowed'
              }`}
              style={
                !isDisabled && !isActive
                  ? { boxShadow: `0 8px 22px -6px ${p.glow}, inset 0 1px 0 rgba(255,255,255,0.12)` }
                  : undefined
              }
            >
              {/* Soft radial signature glow */}
              {!isDisabled && (
                <div
                  className="absolute inset-0 opacity-25 group-hover:opacity-45 transition-opacity pointer-events-none"
                  style={{ background: `radial-gradient(circle at 20% 20%, ${p.color}, transparent 75%)` }}
                />
              )}

              {/* Active rotating aurora halo */}
              {isActive && !reducedMotion && (
                <motion.div
                  animate={{ opacity: [0.35, 0.75, 0.35] }}
                  transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute inset-0 rounded-2xl border border-cyan-300/75 pointer-events-none"
                />
              )}

              <div className="relative z-10 flex items-center justify-between gap-1 mb-1">
                <motion.span
                  className="text-lg sm:text-xl leading-none select-none"
                  animate={isReady && !reducedMotion ? { scale: [1, 1.08, 1] } : undefined}
                  transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                >
                  {p.emoji}
                </motion.span>
                {isActive ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-cyan-400/25 border border-cyan-300/50 text-cyan-200 text-[9px] font-black uppercase">
                    <Sparkles size={8} /> Ativo
                  </span>
                ) : isUsed ? (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase">
                    <Check size={9} />
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                      enoughEnergy && !limitReached
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/45 shadow-[0_0_10px_rgba(251,191,36,0.3)]'
                        : 'bg-slate-800/90 text-slate-400 border border-white/10'
                    }`}
                  >
                    {!enoughEnergy && !isUsed && <Lock size={8} className="mr-0.5" />}
                    {p.cost}⚡
                  </span>
                )}
              </div>

              <div className="relative z-10 text-[11px] font-black text-white leading-tight truncate">
                {p.label}
              </div>

              <div className="relative z-10 text-[10px] text-slate-300 leading-snug line-clamp-2 mt-0.5">
                {p.shortDesc}
              </div>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}

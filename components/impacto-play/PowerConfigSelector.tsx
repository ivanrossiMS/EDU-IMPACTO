'use client'

import React, { useId, useState } from 'react'
import { Ban, Check, ChevronDown, Sparkles, Zap } from 'lucide-react'
import {
  ALL_PLAY_POWER_IDS,
  POWER_PRESETS,
  getDefaultEnabledPowersFromPool,
  sortPowersByEnergy,
} from '@/lib/impacto-play/powerConfig'
import { PLAY_POWERS, type PlayPowerType } from '@/lib/impacto-play/types'
import { getActivePowerDynamicCopy, type PlayPowerEffectsConfig } from '@/lib/impacto-play/powerEffects'
import { cn } from '@/lib/utils'

interface PowerConfigSelectorProps {
  powersEnabled: boolean
  allowedPowers: PlayPowerType[]
  availablePowers?: PlayPowerType[]
  maxPowersPerMatch?: number
  powerCosts?: Partial<Record<PlayPowerType, number>>
  powerEffects?: Partial<PlayPowerEffectsConfig>
  compact?: boolean
  variant?: 'card' | 'inline'
  defaultExpanded?: boolean
  onChange: (next: { powersEnabled: boolean; allowedPowers: PlayPowerType[] }) => void
}

export const PowerConfigSelector: React.FC<PowerConfigSelectorProps> = ({
  powersEnabled,
  allowedPowers,
  availablePowers = ALL_PLAY_POWER_IDS,
  maxPowersPerMatch = 3,
  powerCosts,
  powerEffects,
  compact = false,
  variant = 'card',
  defaultExpanded = false,
  onChange,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const panelId = useId()
  const switchLabelId = useId()

  const sortedAvailablePowers = sortPowersByEnergy(availablePowers, powerCosts)
  const poolSet = new Set<PlayPowerType>(sortedAvailablePowers)
  const selectedInPool = sortedAvailablePowers.filter(pid => allowedPowers.includes(pid))

  const handleToggleMaster = () => {
    if (powersEnabled) {
      setExpanded(false)
      onChange({ powersEnabled: false, allowedPowers: [] })
    } else {
      if (sortedAvailablePowers.length === 0) return
      onChange({
        powersEnabled: true,
        allowedPowers:
          selectedInPool.length > 0 ? selectedInPool : getDefaultEnabledPowersFromPool(sortedAvailablePowers),
      })
    }
  }

  const handleTogglePower = (pid: PlayPowerType) => {
    if (!powersEnabled) {
      onChange({ powersEnabled: true, allowedPowers: [pid] })
      return
    }
    const exists = selectedInPool.includes(pid)
    const next = exists ? selectedInPool.filter(p => p !== pid) : [...selectedInPool, pid]
    if (next.length === 0) {
      onChange({ powersEnabled: false, allowedPowers: [] })
      return
    }
    onChange({ powersEnabled: true, allowedPowers: next })
  }

  const handlePreset = (presetPowers: PlayPowerType[]) => {
    const valid = presetPowers.filter(p => poolSet.has(p))
    onChange({
      powersEnabled: valid.length > 0,
      allowedPowers: valid,
    })
  }

  const isInline = variant === 'inline'

  const selectionControls = (
    <fieldset className={cn('space-y-2.5', !isInline && 'pt-3 border-t border-white/10 space-y-3')}>
      <legend className="sr-only">Selecionar poderes ativos na partida</legend>

      {/* Atalhos rápidos */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
          {!isInline && <Sparkles size={12} className="text-amber-300" aria-hidden="true" />}
          <span>{isInline ? 'Atalhos:' : 'Selecionar poderes ativos • Custo em ⚡ por uso'}</span>
        </span>

        <div className="flex flex-wrap gap-1.5">
          {POWER_PRESETS.map(pr => {
            const presetValid = pr.powers.filter(p => poolSet.has(p))
            if (presetValid.length === 0) return null
            const isExact =
              selectedInPool.length === presetValid.length &&
              presetValid.every(p => selectedInPool.includes(p))
            return (
              <button
                key={pr.id}
                type="button"
                onClick={() => handlePreset(pr.powers)}
                className={cn(
                  'px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors',
                  isExact
                    ? 'bg-violet-600/35 border-violet-400/70 text-white'
                    : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
                )}
              >
                {pr.id === 'all' ? `${pr.label} (${presetValid.length})` : pr.label}
              </button>
            )
          })}
          {selectedInPool.length > 0 && (
            <button
              type="button"
              onClick={() => onChange({ powersEnabled: false, allowedPowers: [] })}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold border bg-white/[0.04] hover:bg-rose-500/15 border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 cursor-pointer transition-colors"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {/* Grid dos poderes */}
      <div
        className={cn(
          'grid gap-1.5',
          isInline
            ? 'grid-cols-1 sm:grid-cols-2'
            : compact
              ? 'grid-cols-1 sm:grid-cols-2 gap-2'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2.5'
        )}
      >
        {sortedAvailablePowers.map(pid => {
          const baseInfo = PLAY_POWERS[pid]
          if (!baseInfo) return null
          const dynamicCopy = getActivePowerDynamicCopy(pid, powerEffects)
          const info = dynamicCopy ? { ...baseInfo, ...dynamicCopy } : baseInfo
          const active = selectedInPool.includes(pid)
          const powerCost =
            typeof powerCosts?.[pid] === 'number' && Number.isFinite(powerCosts[pid])
              ? Math.max(0, Math.round(powerCosts[pid]!))
              : info.cost

          if (isInline) {
            return (
              <button
                key={pid}
                type="button"
                aria-pressed={active}
                onClick={() => handleTogglePower(pid)}
                title={`${info.label} (${powerCost}⚡): ${info.desc}`}
                className={cn(
                  'flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-violet-400',
                  active
                    ? 'bg-slate-800/90 border-violet-400/50 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-400 hover:border-white/25 hover:text-slate-200'
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span aria-hidden="true" className="text-base leading-none shrink-0">
                    {info.emoji}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight truncate flex items-center gap-1.5">
                      <span>{info.label}</span>
                      <span className="text-[10px] font-semibold text-amber-300/90 tabular-nums">
                        {powerCost}⚡
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate leading-tight mt-0.5">
                      {info.shortDesc}
                    </div>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={cn(
                    'w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors',
                    active
                      ? 'bg-violet-500 border-violet-400 text-white'
                      : 'bg-slate-900 border-white/15 text-transparent'
                  )}
                >
                  <Check size={11} strokeWidth={3} />
                </span>
              </button>
            )
          }

          return (
            <button
              key={pid}
              type="button"
              aria-pressed={active}
              onClick={() => handleTogglePower(pid)}
              title={`${info.label} (${powerCost}⚡): ${info.desc}`}
              className={`group relative overflow-hidden rounded-2xl border p-3 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                active
                  ? 'bg-slate-800/95 text-white'
                  : 'bg-slate-950/70 border-white/10 text-slate-300 opacity-85 hover:opacity-100 hover:border-white/25'
              }`}
              style={
                active
                  ? {
                      borderColor: `${info.color}88`,
                      boxShadow: `0 10px 24px -14px ${info.glow}, inset 0 1px 0 rgba(255,255,255,0.08)`,
                    }
                  : undefined
              }
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-25 group-hover:opacity-40 transition-opacity"
                  style={{
                    background: `radial-gradient(circle at 12% 18%, ${info.color}55, transparent 70%)`,
                  }}
                />
              )}

              <div className="relative z-10 flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-xl border flex items-center justify-center text-base leading-none shrink-0 select-none"
                    style={
                      active
                        ? {
                            backgroundColor: `${info.color}20`,
                            borderColor: `${info.color}55`,
                          }
                        : {
                            backgroundColor: 'rgba(15, 23, 42, 0.9)',
                            borderColor: 'rgba(255, 255, 255, 0.1)',
                          }
                    }
                  >
                    {info.emoji}
                  </span>
                  <div className="min-w-0">
                    <div className="text-xs font-black leading-tight text-white truncate">
                      {info.label}
                    </div>
                    <span
                      className={`inline-flex items-center gap-0.5 mt-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-black border ${
                        active
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          : 'bg-slate-900 border-white/10 text-slate-400'
                      }`}
                    >
                      {powerCost}⚡
                    </span>
                  </div>
                </div>

                <span
                  aria-hidden="true"
                  className={`w-5 h-5 rounded-lg flex items-center justify-center border shrink-0 transition-colors ${
                    active
                      ? 'bg-emerald-500 border-emerald-300 text-slate-950 shadow-sm'
                      : 'bg-slate-900 border-white/15 text-slate-500'
                  }`}
                >
                  {active ? <Check size={12} strokeWidth={3} /> : null}
                </span>
              </div>

              <p
                className={`relative z-10 text-[11px] leading-snug font-medium ${
                  active ? 'text-slate-200' : 'text-slate-400'
                }`}
              >
                {info.shortDesc}
              </p>
            </button>
          )
        })}
      </div>
    </fieldset>
  )

  if (isInline) {
    return selectionControls
  }

  return (
    <section
      aria-label="Configuração de poderes na partida"
      className="rounded-2xl bg-slate-900/80 border border-white/15 p-4 sm:p-5 space-y-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Cabeçalho recolhível + interruptor mestre */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded(v => !v)}
          className="flex-1 min-w-0 flex items-center justify-between gap-3 text-left cursor-pointer group rounded-xl focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              aria-hidden="true"
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                powersEnabled
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.18)]'
                  : 'bg-slate-800 border-white/10 text-slate-400'
              }`}
            >
              {powersEnabled ? <Zap size={18} className="fill-amber-300/70" /> : <Ban size={18} />}
            </div>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black text-white flex items-center gap-2 flex-wrap">
                <span id={switchLabelId}>Poderes na Partida</span>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border tabular-nums ${
                    powersEnabled
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                  }`}
                >
                  {powersEnabled
                    ? `Ativados (${selectedInPool.length}/${availablePowers.length})`
                    : `Desativados (0/${availablePowers.length})`}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                {sortedAvailablePowers.length === 0
                  ? 'Nenhum poder está ativo nas configurações.'
                  : powersEnabled
                    ? expanded
                      ? compact
                        ? 'Selecione abaixo os poderes liberados na partida.'
                        : `Acertos geram energia (⚡) para usar até ${maxPowersPerMatch} ${maxPowersPerMatch === 1 ? 'poder' : 'poderes'} durante o jogo. Marque quais liberar:`
                      : compact
                        ? 'Poderes liberados. Clique para personalizar ou recolher.'
                        : `Acertos geram energia (⚡) para usar até ${maxPowersPerMatch} ${maxPowersPerMatch === 1 ? 'poder' : 'poderes'} durante o jogo. Clique para personalizar.`
                    : expanded
                      ? 'Nenhum poder selecionado. Marque abaixo os poderes que deseja liberar na partida:'
                      : 'Modo clássico: disputa 100% focada em conhecimento e velocidade, sem poderes.'}
              </p>
            </div>
          </div>

          {sortedAvailablePowers.length > 0 && (
            <span className="px-2.5 py-1 rounded-lg bg-white/[0.06] group-hover:bg-white/12 border border-white/10 text-[11px] font-bold text-slate-200 inline-flex items-center gap-1 shrink-0 transition-colors">
              <span>{expanded ? 'Recolher' : powersEnabled ? 'Personalizar' : 'Selecionar'}</span>
              <ChevronDown
                size={12}
                className={cn(
                  'transition-transform duration-200 motion-reduce:transition-none',
                  expanded && 'rotate-180'
                )}
                aria-hidden="true"
              />
            </span>
          )}
        </button>

        <button
          type="button"
          role="switch"
          aria-checked={powersEnabled}
          aria-labelledby={switchLabelId}
          disabled={sortedAvailablePowers.length === 0}
          title={
            sortedAvailablePowers.length === 0
              ? 'Nenhum poder ativo nas configurações'
              : powersEnabled
                ? 'Desativar todos os poderes'
                : 'Ativar todos os poderes'
          }
          onClick={handleToggleMaster}
          className={`w-12 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-violet-400 focus-visible:outline-offset-2 ${
            powersEnabled ? 'bg-amber-500' : 'bg-slate-700'
          }`}
        >
          <span
            aria-hidden="true"
            className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
              powersEnabled ? 'translate-x-6' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Seleção individual recolhível */}
      {expanded && sortedAvailablePowers.length > 0 && <div id={panelId}>{selectionControls}</div>}
    </section>
  )
}

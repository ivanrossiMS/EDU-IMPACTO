'use client'

import React from 'react'
import { Minus, Plus, RotateCcw, Sparkles, Zap } from 'lucide-react'
import {
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_POWER_IDS,
  GEOGUESS_EVENTS,
  GEOGUESS_POWERS,
  type GeoEventId,
  type GeoPowerId,
} from '@/lib/impacto-play/geoguess/types'
import {
  GEO_EVENT_BONUS_PACE_IDS,
  GEO_EVENT_EFFECT_BOUNDS,
  GEO_EVENT_EFFECT_FIELDS,
  GEO_EVENT_MAP_VISION_IDS,
  GEO_POWER_CLUE_IDS,
  GEO_POWER_EFFECT_BOUNDS,
  GEO_POWER_EFFECT_FIELDS,
  GEO_POWER_MAP_IDS,
  GEO_POWER_TACTIC_IDS,
  createDefaultGeoEventEffects,
  createDefaultGeoPowerEffects,
  getGeoEventDynamicDescription,
  getGeoPowerDynamicDescription,
  normalizeGeoEventEffects,
  normalizeGeoPowerEffects,
  type GeoEventEffectsConfig,
  type GeoPowerEffectsConfig,
} from '@/lib/impacto-play/geoguess/geoEffectsConfig'
import type { ImpactoPlayConfig } from '@/lib/impacto-play/playConfig'
import { cn } from '@/lib/utils'

interface GeoStepperFieldProps {
  id: string
  label: string
  unit: string
  value: number
  defaultValue: number
  min: number
  max: number
  step: number
  accent: 'violet' | 'amber' | 'cyan'
  disabled?: boolean
  onChange: (nextValue: number) => void
}

const GeoStepperField: React.FC<GeoStepperFieldProps> = ({
  id,
  label,
  unit,
  value,
  defaultValue,
  min,
  max,
  step,
  accent,
  disabled = false,
  onChange,
}) => {
  const isModified = value !== defaultValue
  const borderAccent =
    accent === 'amber'
      ? 'border-amber-400/35 text-amber-200'
      : accent === 'violet'
        ? 'border-violet-400/35 text-violet-200'
        : 'border-cyan-400/35 text-cyan-200'
  const resetAccent =
    accent === 'amber'
      ? 'text-amber-300 hover:text-amber-200'
      : accent === 'violet'
        ? 'text-violet-300 hover:text-violet-200'
        : 'text-cyan-300 hover:text-cyan-200'

  const clampStep = (raw: number) => {
    const safe = Math.min(max, Math.max(min, raw))
    if (Number.isInteger(step)) return Math.round(safe)
    return Number((Math.round(safe / step) * step).toFixed(2))
  }

  return (
    <div className="flex items-center justify-between gap-2">
      <label
        htmlFor={id}
        className="text-[10px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1 min-w-0"
      >
        <span className="truncate">{label}</span>
        {isModified && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(defaultValue)}
            title={`Restaurar padrão (${defaultValue} ${unit})`}
            aria-label={`Restaurar ${label} para ${defaultValue} ${unit}`}
            className={cn(resetAccent, 'cursor-pointer shrink-0 disabled:opacity-40')}
          >
            <RotateCcw size={10} />
          </button>
        )}
      </label>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={disabled || value <= min}
          onClick={() => onChange(clampStep(value - step))}
          aria-label={`Diminuir ${label}`}
          className="w-6 h-6 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
        >
          <Minus size={11} />
        </button>
        <div className="flex items-center gap-1">
          <input
            id={id}
            type="number"
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            value={value}
            onChange={e => {
              const v = Number(e.target.value)
              if (Number.isFinite(v)) onChange(clampStep(v))
            }}
            className={cn(
              'w-14 h-6 rounded-lg bg-slate-950/95 border px-1 text-center text-[11px] font-black tabular-nums disabled:opacity-45',
              borderAccent
            )}
          />
          <span className="text-[10px] font-bold text-slate-400 whitespace-nowrap min-w-[2.2rem]">
            {unit}
          </span>
        </div>
        <button
          type="button"
          disabled={disabled || value >= max}
          onClick={() => onChange(clampStep(value + step))}
          aria-label={`Aumentar ${label}`}
          className="w-6 h-6 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
        >
          <Plus size={11} />
        </button>
      </div>
    </div>
  )
}

interface GeoPowersAndEventsConfigSectionProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
}

const RARITY_BADGE: Record<string, { label: string; className: string }> = {
  common: { label: 'Comum', className: 'bg-slate-500/20 border-slate-400/35 text-slate-200' },
  rare: { label: 'Raro', className: 'bg-sky-500/20 border-sky-300/45 text-sky-200' },
  epic: { label: 'Épico', className: 'bg-violet-500/25 border-violet-300/55 text-violet-200' },
  legendary: { label: 'Lendário', className: 'bg-amber-400/25 border-yellow-300/65 text-amber-100' },
}

export const GeoPowersAndEventsConfigSection: React.FC<
  GeoPowersAndEventsConfigSectionProps
> = ({ config, onChange }) => {
  const eventsEnabled = config.rules.geoguessEventsEnabled
  const allowedEvents = Array.isArray(config.rules.geoguessAllowedEvents)
    ? config.rules.geoguessAllowedEvents
    : []
  const eventEffects = normalizeGeoEventEffects(config.rules.geoguessEventEffects)
  const defaultEventEffects = createDefaultGeoEventEffects()
  const hasCustomEventEffects = (
    Object.keys(defaultEventEffects) as Array<keyof GeoEventEffectsConfig>
  ).some(k => eventEffects[k] !== defaultEventEffects[k])

  const powersEnabled = config.rules.geoguessPowersEnabled
  const allowedPowers = Array.isArray(config.rules.geoguessAllowedPowers)
    ? config.rules.geoguessAllowedPowers
    : []
  const powerEffects = normalizeGeoPowerEffects(config.rules.geoguessPowerEffects)
  const defaultPowerEffects = createDefaultGeoPowerEffects()
  const hasCustomPowerEffects = (
    Object.keys(defaultPowerEffects) as Array<keyof GeoPowerEffectsConfig>
  ).some(k => powerEffects[k] !== defaultPowerEffects[k])

  const setEventsEnabled = (next: boolean) => {
    onChange(prev => ({
      ...prev,
      rules: { ...prev.rules, geoguessEventsEnabled: next },
    }))
  }

  const setAllowedEvents = (next: GeoEventId[]) => {
    onChange(prev => ({
      ...prev,
      rules: { ...prev.rules, geoguessAllowedEvents: next },
    }))
  }

  const toggleEvent = (evId: GeoEventId) => {
    const exists = allowedEvents.includes(evId)
    setAllowedEvents(
      exists ? allowedEvents.filter(id => id !== evId) : [...allowedEvents, evId]
    )
  }

  const updateEventEffect = <K extends keyof GeoEventEffectsConfig>(
    key: K,
    nextVal: number
  ) => {
    const nextEffects = normalizeGeoEventEffects({
      ...eventEffects,
      [key]: nextVal,
    })
    onChange(prev => ({
      ...prev,
      rules: { ...prev.rules, geoguessEventEffects: nextEffects },
    }))
  }

  const setPowersEnabled = (next: boolean) => {
    onChange(prev => ({
      ...prev,
      rules: { ...prev.rules, geoguessPowersEnabled: next },
    }))
  }

  const setAllowedPowers = (next: GeoPowerId[]) => {
    onChange(prev => ({
      ...prev,
      rules: { ...prev.rules, geoguessAllowedPowers: next },
    }))
  }

  const togglePower = (pid: GeoPowerId) => {
    const exists = allowedPowers.includes(pid)
    setAllowedPowers(
      exists ? allowedPowers.filter(id => id !== pid) : [...allowedPowers, pid]
    )
  }

  const updatePowerEffect = <K extends keyof GeoPowerEffectsConfig>(
    key: K,
    nextVal: number
  ) => {
    const nextEffects = normalizeGeoPowerEffects({
      ...powerEffects,
      [key]: nextVal,
    })
    onChange(prev => ({
      ...prev,
      rules: { ...prev.rules, geoguessPowerEffects: nextEffects },
    }))
  }

  return (
    <div id="geo-effects-config" className="space-y-4 pt-3 border-t border-white/10 scroll-mt-24">
      {/* 1. EFEITOS DE ARENA (EVENTOS ESPECIAIS) */}
      <div className="rounded-2xl bg-slate-950/50 border border-violet-400/25 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Sparkles size={16} className="text-violet-300" />
              Efeitos de Arena no Impacto - Geo ({allowedEvents.length}/{ALL_GEOGUESS_EVENT_IDS.length})
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Vêm <strong className="text-white">sempre desativados por padrão</strong> em todos os modos. Ative ou desative aqui quais efeitos podem aparecer e ajuste sua intensidade.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={eventsEnabled}
              onChange={e => setEventsEnabled(e.target.checked)}
              className="w-4 h-4 accent-violet-400 cursor-pointer"
            />
            <span className="text-xs font-black text-white">Permitir Efeitos de Arena</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAllowedEvents([...ALL_GEOGUESS_EVENT_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Selecionar Todos ({ALL_GEOGUESS_EVENT_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => setAllowedEvents([...GEO_EVENT_MAP_VISION_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
            >
              Mapa &amp; Visão ({GEO_EVENT_MAP_VISION_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => setAllowedEvents([...GEO_EVENT_BONUS_PACE_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-amber-200 cursor-pointer"
            >
              Bônus &amp; Ritmo ({GEO_EVENT_BONUS_PACE_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => setAllowedEvents([])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Ocultar Todos
            </button>
          </div>

          {hasCustomEventEffects && (
            <button
              type="button"
              onClick={() =>
                onChange(prev => ({
                  ...prev,
                  rules: {
                    ...prev.rules,
                    geoguessEventEffects: createDefaultGeoEventEffects(),
                  },
                }))
              }
              className="px-3 py-1.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/35 text-xs font-black text-violet-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Restaurar Efeitos Padrão</span>
            </button>
          )}
        </div>

        {/* Global Event Frequency Settings */}
        <div className="rounded-2xl bg-slate-900/65 border border-violet-400/25 p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-black text-white">Frequência Geral de Aparição</div>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full border text-[10px] font-black tabular-nums',
                  !eventsEnabled || eventEffects.eventChancePct === 0
                    ? 'bg-slate-800/80 border-white/15 text-slate-300'
                    : eventEffects.eventChancePct >= 100
                      ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                      : 'bg-violet-500/20 border-violet-400/45 text-violet-100'
                )}
              >
                {!eventsEnabled || eventEffects.eventChancePct === 0
                  ? '0% • Desligado'
                  : eventEffects.eventChancePct >= 100
                    ? '100% • Todas'
                    : `${eventEffects.eventChancePct}%${eventEffects.eventChancePct === GEO_EVENT_EFFECT_BOUNDS.eventChancePct.defaultValue ? ' • Padrão' : ''}`}
              </span>
            </div>

            <div
              role="group"
              aria-label="Atalhos de porcentagem dos efeitos de arena"
              className="flex flex-wrap gap-1.5"
            >
              {[0, 25, 50, 75, 100].map(pct => {
                const isSelected = eventEffects.eventChancePct === pct
                return (
                  <button
                    key={pct}
                    type="button"
                    disabled={!eventsEnabled}
                    aria-pressed={isSelected}
                    onClick={() => updateEventEffect('eventChancePct', pct)}
                    className={cn(
                      'px-2.5 py-1 rounded-xl border text-[11px] font-black tabular-nums transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                      isSelected
                        ? 'bg-violet-500/35 border-violet-300 text-white shadow-[0_0_16px_rgba(139,92,246,0.35)]'
                        : 'bg-slate-950/75 hover:bg-slate-800 border-white/15 text-slate-300'
                    )}
                  >
                    {pct}%
                  </button>
                )
              })}
            </div>

            <input
              type="range"
              aria-label="Porcentagem de aparição dos efeitos de arena"
              min={GEO_EVENT_EFFECT_BOUNDS.eventChancePct.min}
              max={GEO_EVENT_EFFECT_BOUNDS.eventChancePct.max}
              step={GEO_EVENT_EFFECT_BOUNDS.eventChancePct.step}
              disabled={!eventsEnabled}
              value={eventEffects.eventChancePct}
              onChange={e => updateEventEffect('eventChancePct', Number(e.target.value))}
              className="w-full accent-violet-400 cursor-pointer disabled:opacity-40"
            />

            <GeoStepperField
              id="play-geo-ev-chance"
              label="Chance por rodada"
              unit="%"
              value={eventEffects.eventChancePct}
              defaultValue={GEO_EVENT_EFFECT_BOUNDS.eventChancePct.defaultValue}
              min={GEO_EVENT_EFFECT_BOUNDS.eventChancePct.min}
              max={GEO_EVENT_EFFECT_BOUNDS.eventChancePct.max}
              step={GEO_EVENT_EFFECT_BOUNDS.eventChancePct.step}
              accent="violet"
              disabled={!eventsEnabled}
              onChange={val => updateEventEffect('eventChancePct', val)}
            />

            <p className="text-[10px] text-slate-400 leading-snug">
              {!eventsEnabled
                ? 'Ative "Permitir Efeitos de Arena" acima para controlar a frequência.'
                : eventEffects.eventChancePct === 0
                  ? 'Nenhum efeito aleatório será sorteado nas partidas.'
                  : eventEffects.eventChancePct >= 100
                    ? 'Efeito garantido em todas as rodadas da partida, inclusive na 1ª rodada!'
                    : `Cada rodada a partir da 2ª tem ${eventEffects.eventChancePct}% de chance de receber um efeito de arena (mínimo 1 por partida quando ativado).`}
            </p>
          </div>
          <div className="space-y-2.5">
            <div className="text-[11px] font-black text-white">Rodada Final — Pontos Dobrados</div>
            <GeoStepperField
              id="play-geo-ev-final-double"
              label="Chance na final"
              unit="%"
              value={eventEffects.finalRoundDoublePointsChancePct}
              defaultValue={GEO_EVENT_EFFECT_BOUNDS.finalRoundDoublePointsChancePct.defaultValue}
              min={GEO_EVENT_EFFECT_BOUNDS.finalRoundDoublePointsChancePct.min}
              max={GEO_EVENT_EFFECT_BOUNDS.finalRoundDoublePointsChancePct.max}
              step={GEO_EVENT_EFFECT_BOUNDS.finalRoundDoublePointsChancePct.step}
              accent="violet"
              disabled={!eventsEnabled}
              onChange={val => updateEventEffect('finalRoundDoublePointsChancePct', val)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {ALL_GEOGUESS_EVENT_IDS.map(evId => {
            const ev = GEOGUESS_EVENTS[evId]
            const selected = allowedEvents.includes(evId)
            const active = selected && eventsEnabled
            const fields = GEO_EVENT_EFFECT_FIELDS[evId] || []
            const dynamicDesc = getGeoEventDynamicDescription(evId, eventEffects)
            const tags: string[] = []
            if (ev.isMapModifier) tags.push('Mapa')
            if (ev.isVisualModifier) tags.push('Visão')
            if (ev.isPoolFilter) tags.push('Filtro')
            if (ev.scoreMultiplier) tags.push('Bônus')
            if (ev.timeOverrideSec) tags.push('Tempo')

            return (
              <div
                key={evId}
                className={cn(
                  'rounded-2xl p-3 border transition-all flex flex-col justify-between gap-2.5',
                  active
                    ? 'bg-violet-500/14 border-violet-400/45 text-white'
                    : 'bg-slate-950/70 border-white/10 text-slate-400'
                )}
              >
                <button
                  type="button"
                  disabled={!eventsEnabled}
                  aria-pressed={selected}
                  onClick={() => toggleEvent(evId)}
                  className="text-left w-full cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-violet-400 rounded-lg"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-black text-white truncate">
                      {ev.emoji} {ev.name}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-black px-1.5 py-0.5 rounded-md border shrink-0',
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      )}
                    >
                      {active ? 'Aparece' : 'Oculto'}
                    </span>
                  </div>
                  {tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {tags.map(tag => (
                        <span
                          key={tag}
                          className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/8 text-slate-300"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">{dynamicDesc}</p>
                </button>

                {fields.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    {fields.map(field => {
                      const bound = GEO_EVENT_EFFECT_BOUNDS[field.key]
                      return (
                        <GeoStepperField
                          key={field.key}
                          id={`play-geo-event-effect-${evId}-${field.key}`}
                          label={field.label}
                          unit={field.unit}
                          value={eventEffects[field.key] ?? bound.defaultValue}
                          defaultValue={bound.defaultValue}
                          min={bound.min}
                          max={bound.max}
                          step={bound.step}
                          accent="violet"
                          disabled={!eventsEnabled}
                          onChange={val => updateEventEffect(field.key, val)}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* 2. PODERES ESTRATÉGICOS */}
      <div className="rounded-2xl bg-slate-950/50 border border-amber-400/25 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Zap size={16} className="text-amber-300" />
              Poderes Estratégicos no Impacto - Geo ({allowedPowers.length}/{ALL_GEOGUESS_POWER_IDS.length})
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Vêm <strong className="text-white">sempre desativados por padrão</strong> em todos os modos. Ative ou desative quais poderes aparecem e ajuste energia e parâmetros.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={powersEnabled}
              onChange={e => setPowersEnabled(e.target.checked)}
              className="w-4 h-4 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-black text-white">Permitir Poderes no Geo</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setAllowedPowers([...ALL_GEOGUESS_POWER_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Selecionar Todos ({ALL_GEOGUESS_POWER_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => setAllowedPowers([...GEO_POWER_MAP_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
            >
              Mapa ({GEO_POWER_MAP_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => setAllowedPowers([...GEO_POWER_CLUE_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-emerald-200 cursor-pointer"
            >
              Pistas ({GEO_POWER_CLUE_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => setAllowedPowers([...GEO_POWER_TACTIC_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-amber-200 cursor-pointer"
            >
              Táticos ({GEO_POWER_TACTIC_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => setAllowedPowers([])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Ocultar Todos
            </button>
          </div>

          {hasCustomPowerEffects && (
            <button
              type="button"
              onClick={() =>
                onChange(prev => ({
                  ...prev,
                  rules: {
                    ...prev.rules,
                    geoguessPowerEffects: createDefaultGeoPowerEffects(),
                  },
                }))
              }
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-black text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Restaurar Efeitos Padrão</span>
            </button>
          )}
        </div>

        {/* Global Energy Bar Settings */}
        <div className="rounded-2xl bg-slate-900/65 border border-white/12 p-3.5 grid grid-cols-1 lg:grid-cols-3 gap-3.5">
          <GeoStepperField
            id="play-geo-pow-start-energy"
            label="Energia inicial"
            unit="⚡"
            value={powerEffects.startingEnergy}
            defaultValue={GEO_POWER_EFFECT_BOUNDS.startingEnergy.defaultValue}
            min={GEO_POWER_EFFECT_BOUNDS.startingEnergy.min}
            max={GEO_POWER_EFFECT_BOUNDS.startingEnergy.max}
            step={GEO_POWER_EFFECT_BOUNDS.startingEnergy.step}
            accent="amber"
            disabled={!powersEnabled}
            onChange={val => updatePowerEffect('startingEnergy', val)}
          />
          <GeoStepperField
            id="play-geo-pow-round-energy"
            label="Recarga / rodada"
            unit="⚡"
            value={powerEffects.energyPerRound}
            defaultValue={GEO_POWER_EFFECT_BOUNDS.energyPerRound.defaultValue}
            min={GEO_POWER_EFFECT_BOUNDS.energyPerRound.min}
            max={GEO_POWER_EFFECT_BOUNDS.energyPerRound.max}
            step={GEO_POWER_EFFECT_BOUNDS.energyPerRound.step}
            accent="amber"
            disabled={!powersEnabled}
            onChange={val => updatePowerEffect('energyPerRound', val)}
          />
          <GeoStepperField
            id="play-geo-pow-max-energy"
            label="Energia máxima"
            unit="⚡"
            value={powerEffects.maxEnergy}
            defaultValue={GEO_POWER_EFFECT_BOUNDS.maxEnergy.defaultValue}
            min={GEO_POWER_EFFECT_BOUNDS.maxEnergy.min}
            max={GEO_POWER_EFFECT_BOUNDS.maxEnergy.max}
            step={GEO_POWER_EFFECT_BOUNDS.maxEnergy.step}
            accent="amber"
            disabled={!powersEnabled}
            onChange={val => updatePowerEffect('maxEnergy', val)}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {ALL_GEOGUESS_POWER_IDS.map(pid => {
            const p = GEOGUESS_POWERS[pid]
            const selected = allowedPowers.includes(pid)
            const active = selected && powersEnabled
            const fields = GEO_POWER_EFFECT_FIELDS[pid] || []
            const dynamicDesc = getGeoPowerDynamicDescription(pid, powerEffects)
            const rarityMeta = RARITY_BADGE[p.rarity] || RARITY_BADGE.common

            return (
              <div
                key={pid}
                className={cn(
                  'rounded-2xl p-3 border transition-all flex flex-col justify-between gap-2.5',
                  active
                    ? 'bg-amber-500/12 border-amber-400/45 text-white'
                    : 'bg-slate-950/70 border-white/10 text-slate-400'
                )}
              >
                <button
                  type="button"
                  disabled={!powersEnabled}
                  aria-pressed={selected}
                  onClick={() => togglePower(pid)}
                  className="text-left w-full cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-amber-400 rounded-lg"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-black text-white truncate">
                      {p.emoji} {p.name}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-black px-1.5 py-0.5 rounded-md border shrink-0',
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      )}
                    >
                      {active ? 'Aparece' : 'Oculto'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className={cn('text-[9px] font-black px-1.5 py-0.5 rounded border', rarityMeta.className)}>
                      {rarityMeta.label}
                    </span>
                    <span className="text-[10px] font-bold text-amber-300 tabular-nums">
                      {p.energyCost}⚡ · máx {p.maxPerMatch}×
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">{dynamicDesc}</p>
                </button>

                {fields.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    {fields.map(field => {
                      const bound = GEO_POWER_EFFECT_BOUNDS[field.key]
                      return (
                        <GeoStepperField
                          key={field.key}
                          id={`play-geo-power-effect-${pid}-${field.key}`}
                          label={field.label}
                          unit={field.unit}
                          value={powerEffects[field.key]}
                          defaultValue={bound.defaultValue}
                          min={bound.min}
                          max={bound.max}
                          step={bound.step}
                          accent="amber"
                          disabled={!powersEnabled}
                          onChange={val => updatePowerEffect(field.key, val)}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

'use client'

import React from 'react'
import { Flame, Minus, Plus, RotateCcw, Sparkles, Zap } from 'lucide-react'
import {
  ALL_SNAKE_POWER_IDS,
  SNAKE_POWERS,
  type SnakePowerId,
} from '@/lib/impacto-play/snake/types'
import {
  ALL_SNAKE_ARENA_ELEMENT_IDS,
  ALL_SNAKE_SPECIAL_EVENT_IDS,
  CLASSIC_SNAKE_ARENA_ELEMENT_IDS,
  NEW_SNAKE_ARENA_ELEMENT_IDS,
  SNAKE_ARENA_ELEMENTS_META,
  SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS,
  SNAKE_ARENA_ELEMENT_EFFECT_FIELDS,
  SNAKE_POWER_EFFECT_BOUNDS,
  SNAKE_POWER_EFFECT_FIELDS,
  SNAKE_SPECIAL_EVENTS_META,
  SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS,
  SNAKE_SPECIAL_EVENT_EFFECT_FIELDS,
  createDefaultSnakeArenaElements,
  createDefaultSnakePowerEffects,
  createDefaultSnakeSpecialEvents,
  getSnakeArenaElementDynamicCopy,
  getSnakePowerDynamicDescription,
  getSnakeSpecialEventDynamicCopy,
  normalizeSnakeArenaElements,
  normalizeSnakePowerEffects,
  normalizeSnakeSpecialEvents,
  type SnakeArenaElementEffectsConfig,
  type SnakeArenaElementId,
  type SnakeArenaElementsConfig,
  type SnakePowerEffectsConfig,
  type SnakeSpecialEventEffectsConfig,
  type SnakeSpecialEventId,
  type SnakeSpecialEventsConfig,
} from '@/lib/impacto-play/snake/snakeArenaConfig'
import { cn } from '@/lib/utils'

interface SnakeStepperFieldProps {
  id: string
  label: string
  unit: string
  value: number
  defaultValue: number
  min: number
  max: number
  step: number
  accent: 'cyan' | 'amber' | 'emerald' | 'violet'
  disabled?: boolean
  onChange: (nextValue: number) => void
}

const SnakeStepperField: React.FC<SnakeStepperFieldProps> = ({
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
      : accent === 'emerald'
        ? 'border-emerald-400/35 text-emerald-200'
        : accent === 'violet'
          ? 'border-violet-400/35 text-violet-200'
          : 'border-cyan-400/35 text-cyan-200'
  const resetAccent =
    accent === 'amber'
      ? 'text-amber-300 hover:text-amber-200'
      : accent === 'emerald'
        ? 'text-emerald-300 hover:text-emerald-200'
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

const SNAKE_MOBILITY_POWER_IDS: SnakePowerId[] = [
  'shield',
  'turbo',
  'magnet',
  'ghost',
  'teleport',
  'second_chance',
  'chrono_field',
  'midas_touch',
  'stealth_cloak',
]

const SNAKE_COMBAT_POWER_IDS: SnakePowerId[] = [
  'freeze',
  'split',
  'hurricane',
  'phoenix',
  'dominance',
  'lightning_dash',
  'bomb_trail',
  'vampire_bite',
  'prism_wall',
  'black_hole',
  'reverse_polarity',
]

interface SnakePowersGovernanceSectionProps {
  powersEnabled: boolean
  allowedPowers: SnakePowerId[]
  powerEffects: SnakePowerEffectsConfig | undefined
  powerDurationMs: number
  onTogglePowersEnabled: (enabled: boolean) => void
  onChangeAllowedPowers: (next: SnakePowerId[]) => void
  onChangePowerEffects: (next: SnakePowerEffectsConfig) => void
  durationCardsSlot: React.ReactNode
}

export const SnakePowersGovernanceSection: React.FC<SnakePowersGovernanceSectionProps> = ({
  powersEnabled,
  allowedPowers,
  powerEffects: rawPowerEffects,
  powerDurationMs,
  onTogglePowersEnabled,
  onChangeAllowedPowers,
  onChangePowerEffects,
  durationCardsSlot,
}) => {
  const powerEffects = normalizeSnakePowerEffects(rawPowerEffects, powerDurationMs)
  const defaultEffects = createDefaultSnakePowerEffects()

  const hasCustomEffects = (
    Object.keys(defaultEffects) as Array<keyof SnakePowerEffectsConfig>
  ).some(k => powerEffects[k] !== defaultEffects[k])

  const togglePower = (pid: SnakePowerId) => {
    const exists = allowedPowers.includes(pid)
    const next = exists ? allowedPowers.filter(p => p !== pid) : [...allowedPowers, pid]
    onChangeAllowedPowers(next)
  }

  const updatePowerEffect = <K extends keyof SnakePowerEffectsConfig>(key: K, nextVal: number) => {
    onChangePowerEffects(
      normalizeSnakePowerEffects({
        ...powerEffects,
        [key]: nextVal,
      })
    )
  }

  return (
    <div className="rounded-2xl bg-slate-950/50 border border-white/10 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Zap size={16} className="text-amber-300" />
            Poderes de Arena no IMPACTO - Snake ({allowedPowers.length}/{ALL_SNAKE_POWER_IDS.length})
          </h3>
          <p className="text-[11px] text-slate-300 mt-0.5">
            Ative ou desative cada um dos {ALL_SNAKE_POWER_IDS.length} poderes e edite seus efeitos, raios, bônus e duração individual.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
          <input
            type="checkbox"
            checked={powersEnabled}
            onChange={e => onTogglePowersEnabled(e.target.checked)}
            className="w-4 h-4 accent-emerald-400 cursor-pointer"
          />
          <span className="text-xs font-black text-white">Liberar Poderes no Snake</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onChangeAllowedPowers([...ALL_SNAKE_POWER_IDS])}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Selecionar Todos ({ALL_SNAKE_POWER_IDS.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeAllowedPowers([...SNAKE_MOBILITY_POWER_IDS])}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
          >
            Mobilidade &amp; Defesa ({SNAKE_MOBILITY_POWER_IDS.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeAllowedPowers([...SNAKE_COMBAT_POWER_IDS])}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-rose-200 cursor-pointer"
          >
            Combate &amp; Caça ({SNAKE_COMBAT_POWER_IDS.length})
          </button>
          <button
            type="button"
            onClick={() => onChangeAllowedPowers([])}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
          >
            Desmarcar Todos
          </button>
        </div>

        {hasCustomEffects && (
          <button
            type="button"
            onClick={() => onChangePowerEffects(createDefaultSnakePowerEffects())}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-black text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>Restaurar Efeitos Padrão</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {ALL_SNAKE_POWER_IDS.map(pid => {
          const p = SNAKE_POWERS[pid]
          const selected = allowedPowers.includes(pid)
          const fields = SNAKE_POWER_EFFECT_FIELDS[pid] || []
          const dynamicDesc = getSnakePowerDynamicDescription(pid, powerEffects, powerDurationMs)
          return (
            <div
              key={pid}
              className={cn(
                'rounded-2xl p-3 border transition-all flex flex-col justify-between gap-2.5',
                selected && powersEnabled
                  ? 'bg-emerald-500/14 border-emerald-400/45 text-white'
                  : 'bg-slate-950/70 border-white/10 text-slate-400'
              )}
            >
              <button
                type="button"
                disabled={!powersEnabled}
                aria-pressed={selected}
                onClick={() => togglePower(pid)}
                className="text-left w-full cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-emerald-400 rounded-lg"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-black text-white truncate">
                    {p.icon} {p.shortName}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-black px-1.5 py-0.5 rounded-md border shrink-0',
                      selected && powersEnabled
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    )}
                  >
                    {selected && powersEnabled ? 'Ativo' : 'Off'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1 leading-snug">{dynamicDesc}</p>
              </button>

              {fields.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  {fields.map(field => {
                    const bound = SNAKE_POWER_EFFECT_BOUNDS[field.key]
                    return (
                      <SnakeStepperField
                        key={field.key}
                        id={`play-snake-power-effect-${pid}-${field.key}`}
                        label={field.label}
                        unit={field.unit}
                        value={powerEffects[field.key]}
                        defaultValue={bound.defaultValue}
                        min={bound.min}
                        max={bound.max}
                        step={field.unit === 's' && bound.step === 0.5 ? 0.5 : bound.step}
                        accent="cyan"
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

      {durationCardsSlot}
    </div>
  )
}

interface SnakeArenaElementsGovernanceSectionProps {
  arenaElements: SnakeArenaElementsConfig | undefined
  weathersEnabledLegacy: boolean
  onChangeArenaElements: (next: SnakeArenaElementsConfig) => void
}

export const SnakeArenaElementsGovernanceSection: React.FC<
  SnakeArenaElementsGovernanceSectionProps
> = ({ arenaElements: rawArenaElements, weathersEnabledLegacy, onChangeArenaElements }) => {
  const arenaElements = normalizeSnakeArenaElements(rawArenaElements, weathersEnabledLegacy)
  const defaultCfg = createDefaultSnakeArenaElements()

  const hasCustomEffects = (
    Object.keys(defaultCfg.effects) as Array<keyof SnakeArenaElementEffectsConfig>
  ).some(k => arenaElements.effects[k] !== defaultCfg.effects[k])

  const toggleElement = (elId: SnakeArenaElementId) => {
    const exists = arenaElements.enabledElements.includes(elId)
    const nextElements = exists
      ? arenaElements.enabledElements.filter(id => id !== elId)
      : [...arenaElements.enabledElements, elId]
    onChangeArenaElements({
      ...arenaElements,
      enabledElements: nextElements,
    })
  }

  const updateElementEffect = <K extends keyof SnakeArenaElementEffectsConfig>(
    key: K,
    nextVal: number
  ) => {
    onChangeArenaElements(
      normalizeSnakeArenaElements({
        ...arenaElements,
        effects: {
          ...arenaElements.effects,
          [key]: nextVal,
        },
      })
    )
  }

  return (
    <div className="rounded-2xl bg-slate-950/50 border border-cyan-400/20 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Sparkles size={16} className="text-cyan-300" />
            Novos Elementos Interativos na Arena ({arenaElements.enabledElements.length}/
            {ALL_SNAKE_ARENA_ELEMENT_IDS.length})
          </h3>
          <p className="text-[11px] text-slate-300 mt-0.5">
            Ative ou desative cada elemento interativo da arena Snake e personalize intervalos, quantidades, bônus de massa e pontuação.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
          <input
            type="checkbox"
            checked={arenaElements.enabled}
            onChange={e =>
              onChangeArenaElements({
                ...arenaElements,
                enabled: e.target.checked,
              })
            }
            className="w-4 h-4 accent-cyan-400 cursor-pointer"
          />
          <span className="text-xs font-black text-white">Liberar Elementos na Arena</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              onChangeArenaElements({
                ...arenaElements,
                enabledElements: [...ALL_SNAKE_ARENA_ELEMENT_IDS],
              })
            }
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
          >
            Selecionar Todos ({ALL_SNAKE_ARENA_ELEMENT_IDS.length})
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeArenaElements({
                ...arenaElements,
                enabledElements: [...NEW_SNAKE_ARENA_ELEMENT_IDS],
              })
            }
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-cyan-200 cursor-pointer"
          >
            Somente Novos ({NEW_SNAKE_ARENA_ELEMENT_IDS.length})
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeArenaElements({
                ...arenaElements,
                enabledElements: [...CLASSIC_SNAKE_ARENA_ELEMENT_IDS],
              })
            }
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-amber-200 cursor-pointer"
          >
            Clássicos ({CLASSIC_SNAKE_ARENA_ELEMENT_IDS.length})
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeArenaElements({
                ...arenaElements,
                enabledElements: [],
              })
            }
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
          >
            Desmarcar Todos
          </button>
        </div>

        {hasCustomEffects && (
          <button
            type="button"
            onClick={() =>
              onChangeArenaElements({
                ...arenaElements,
                effects: createDefaultSnakeArenaElements().effects,
              })
            }
            className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-black text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>Restaurar Efeitos Padrão</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {SNAKE_ARENA_ELEMENTS_META.map(el => {
          const selected = arenaElements.enabledElements.includes(el.id)
          const fields = SNAKE_ARENA_ELEMENT_EFFECT_FIELDS[el.id] || []
          const dynamicCopy = getSnakeArenaElementDynamicCopy(el.id, arenaElements)
          return (
            <div
              key={el.id}
              className={cn(
                'rounded-2xl p-3 border transition-all flex flex-col justify-between gap-2.5',
                selected && arenaElements.enabled
                  ? 'bg-cyan-500/12 border-cyan-400/40 text-white'
                  : 'bg-slate-950/70 border-white/10 text-slate-400'
              )}
            >
              <button
                type="button"
                disabled={!arenaElements.enabled}
                aria-pressed={selected}
                onClick={() => toggleElement(el.id)}
                className="text-left w-full cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-cyan-400 rounded-lg"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-black text-white flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0">{el.icon}</span>
                    <span className="truncate">{el.title}</span>
                    {el.badge && (
                      <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 shrink-0">
                        {el.badge}
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-black px-1.5 py-0.5 rounded-md border shrink-0',
                      selected && arenaElements.enabled
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    )}
                  >
                    {selected && arenaElements.enabled ? 'Ativo' : 'Off'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 mt-1.5 leading-snug">{dynamicCopy}</p>
              </button>

              {fields.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-white/10">
                  {fields.map(field => {
                    const bound = SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS[field.key]
                    return (
                      <SnakeStepperField
                        key={field.key}
                        id={`play-snake-el-${el.id}-${field.key}`}
                        label={field.label}
                        unit={field.unit}
                        value={arenaElements.effects[field.key]}
                        defaultValue={bound.defaultValue}
                        min={bound.min}
                        max={bound.max}
                        step={bound.step}
                        accent="cyan"
                        disabled={!arenaElements.enabled}
                        onChange={val => updateElementEffect(field.key, val)}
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
  )
}

interface SnakeSpecialEventsGovernanceSectionProps {
  specialEvents: SnakeSpecialEventsConfig | undefined
  onChangeSpecialEvents: (next: SnakeSpecialEventsConfig) => void
}

export const SnakeSpecialEventsGovernanceSection: React.FC<
  SnakeSpecialEventsGovernanceSectionProps
> = ({ specialEvents: rawSpecialEvents, onChangeSpecialEvents }) => {
  const specialEvents = normalizeSnakeSpecialEvents(rawSpecialEvents)
  const defaultCfg = createDefaultSnakeSpecialEvents()

  const hasCustomEffects = (
    Object.keys(defaultCfg.effects) as Array<keyof SnakeSpecialEventEffectsConfig>
  ).some(k => specialEvents.effects[k] !== defaultCfg.effects[k])

  const toggleEvent = (evId: SnakeSpecialEventId) => {
    const exists = specialEvents.allowedEvents.includes(evId)
    const next = exists
      ? specialEvents.allowedEvents.filter(id => id !== evId)
      : [...specialEvents.allowedEvents, evId]
    onChangeSpecialEvents({
      ...specialEvents,
      allowedEvents: next,
    })
  }

  const updateEventEffect = <K extends keyof SnakeSpecialEventEffectsConfig>(
    key: K,
    nextVal: number
  ) => {
    onChangeSpecialEvents(
      normalizeSnakeSpecialEvents({
        ...specialEvents,
        effects: {
          ...specialEvents.effects,
          [key]: nextVal,
        },
      })
    )
  }

  const intervalBound = SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS.eventIntervalSec

  return (
    <div className="rounded-2xl bg-slate-950/50 border border-amber-400/20 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Flame size={16} className="text-orange-300" />
            Eventos Especiais Durante as Partidas ({specialEvents.allowedEvents.length}/
            {ALL_SNAKE_SPECIAL_EVENT_IDS.length})
          </h3>
          <p className="text-[11px] text-slate-300 mt-0.5">
            Controle quais eventos globais disparam durante as partidas do Snake e ajuste frequência, duração, quantidade de alvos e recompensas.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
          <input
            type="checkbox"
            checked={specialEvents.enabled}
            onChange={e =>
              onChangeSpecialEvents({
                ...specialEvents,
                enabled: e.target.checked,
              })
            }
            className="w-4 h-4 accent-amber-400 cursor-pointer"
          />
          <span className="text-xs font-black text-white">Liberar Eventos Especiais</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 play-subcard rounded-2xl p-3.5 border border-white/12">
        <div className="min-w-0">
          <div className="text-xs font-black text-white">
            Frequência entre Eventos Especiais ({specialEvents.effects.eventIntervalSec}s)
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5">
            Tempo médio entre o fim de um evento e o início do próximo na arena (no modo Chuva de Bônus dispara ~30% mais rápido).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-56">
            <SnakeStepperField
              id="play-snake-special-event-interval"
              label="Intervalo"
              unit="s"
              value={specialEvents.effects.eventIntervalSec}
              defaultValue={intervalBound.defaultValue}
              min={intervalBound.min}
              max={intervalBound.max}
              step={intervalBound.step}
              accent="amber"
              disabled={!specialEvents.enabled}
              onChange={val => updateEventEffect('eventIntervalSec', val)}
            />
          </div>
          {hasCustomEffects && (
            <button
              type="button"
              onClick={() =>
                onChangeSpecialEvents({
                  ...specialEvents,
                  effects: createDefaultSnakeSpecialEvents().effects,
                })
              }
              className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-black text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Restaurar Efeitos Padrão</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {SNAKE_SPECIAL_EVENTS_META.map(ev => {
          const selected = specialEvents.allowedEvents.includes(ev.id)
          const fields = SNAKE_SPECIAL_EVENT_EFFECT_FIELDS[ev.id] || []
          const dynamicCopy = getSnakeSpecialEventDynamicCopy(ev.id, specialEvents)
          return (
            <div
              key={ev.id}
              className={cn(
                'rounded-2xl p-3.5 border transition-all flex flex-col justify-between gap-3',
                selected && specialEvents.enabled
                  ? 'bg-amber-500/12 border-amber-400/40 text-white'
                  : 'bg-slate-950/70 border-white/10 text-slate-400'
              )}
            >
              <button
                type="button"
                disabled={!specialEvents.enabled}
                aria-pressed={selected}
                onClick={() => toggleEvent(ev.id)}
                className="text-left w-full cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-amber-400 rounded-lg"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white flex items-center gap-2">
                    <span className="text-lg">{ev.icon}</span>
                    <span>{ev.title}</span>
                    <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-200">
                      {ev.badge}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'text-[10px] font-black px-2 py-0.5 rounded-md border shrink-0',
                      selected && specialEvents.enabled
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        : 'bg-white/5 border-white/10 text-slate-400'
                    )}
                  >
                    {selected && specialEvents.enabled ? 'Ativo' : 'Off'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-200 mt-1.5 leading-relaxed">{dynamicCopy}</p>
              </button>

              <div className="space-y-1.5 pt-2.5 border-t border-white/10">
                {fields.map(field => {
                  const bound = SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS[field.key]
                  return (
                    <SnakeStepperField
                      key={field.key}
                      id={`play-snake-ev-${ev.id}-${field.key}`}
                      label={field.label}
                      unit={field.unit}
                      value={specialEvents.effects[field.key]}
                      defaultValue={bound.defaultValue}
                      min={bound.min}
                      max={bound.max}
                      step={bound.step}
                      accent="amber"
                      disabled={!specialEvents.enabled}
                      onChange={val => updateEventEffect(field.key, val)}
                    />
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

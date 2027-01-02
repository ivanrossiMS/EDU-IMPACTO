'use client'

import React, { useState } from 'react'
import { Bell, Bot, Clock, Eye, Gamepad2, Globe, Lock, Minus, Moon, Plus, RotateCcw, Shield, ShieldCheck, Sliders, Sparkles, Swords, Timer, Trophy, Tv, Users, Zap } from 'lucide-react'
import { ALL_PLAY_POWER_IDS, sortPowersByEnergy } from '@/lib/impacto-play/powerConfig'
import { PASSIVE_POWERS_LIST, type PassivePowerId } from '@/lib/impacto-play/passivePowers'
import {
  PASSIVE_POWER_EFFECT_BOUNDS,
  POWER_EFFECT_BOUNDS,
  createDefaultPassivePowerEffects,
  createDefaultPowerEffects,
  getActivePowerDynamicCopy,
  getPassivePowerDynamicCopy,
  normalizePassivePowerEffects,
  normalizePowerEffects,
  type PassivePowerEffectsConfig,
  type PlayPowerEffectsConfig,
} from '@/lib/impacto-play/powerEffects'
import { PLAY_POWERS, type PlayPowerType } from '@/lib/impacto-play/types'
import {
  ALL_SNAKE_POWER_IDS,
  SNAKE_BOT_DIFFICULTIES,
  SNAKE_MODES,
  SNAKE_MUSIC_TRACK_OPTIONS,
  normalizeSnakeMusicTrackId,
  type SnakeBotDifficulty,
  type SnakeGameMode,
} from '@/lib/impacto-play/snake/types'
import {
  TIMED_SNAKE_POWER_DURATION_KEYS,
  normalizeSnakeArenaElements,
  normalizeSnakePowerEffects,
} from '@/lib/impacto-play/snake/snakeArenaConfig'
import {
  SnakeArenaElementsGovernanceSection,
  SnakePowersGovernanceSection,
  SnakeSpecialEventsGovernanceSection,
} from './SnakeGovernanceSections'
import {
  ALL_SNAKE_GAME_MODES,
  DEFAULT_EQUIPPED_STICKERS,
  DEFAULT_PASSIVE_ANIMATION_MS,
  DEFAULT_PASSIVE_SLOTS,
  DEFAULT_POWERS_PER_MATCH,
  DEFAULT_POWER_ANIMATION_MS,
  DEFAULT_SNAKE_BANNER_DURATION_MS,
  DEFAULT_SNAKE_BOT_COUNT,
  DEFAULT_SNAKE_POWER_DURATION_MS,
  MAX_EQUIPPED_STICKERS,
  MAX_PASSIVE_ANIMATION_MS,
  MAX_PASSIVE_PRICE_COINS,
  MAX_PASSIVE_SLOTS,
  MAX_POWERS_PER_MATCH_LIMIT,
  MAX_POWER_ANIMATION_MS,
  MAX_POWER_ENERGY_COST,
  MAX_SNAKE_BANNER_DURATION_MS,
  MAX_SNAKE_BOT_COUNT,
  MAX_SNAKE_POWER_DURATION_MS,
  MIN_EQUIPPED_STICKERS,
  MIN_PASSIVE_ANIMATION_MS,
  MIN_PASSIVE_PRICE_COINS,
  MIN_PASSIVE_SLOTS,
  MIN_POWERS_PER_MATCH,
  MIN_POWER_ANIMATION_MS,
  MIN_POWER_ENERGY_COST,
  MIN_SNAKE_BANNER_DURATION_MS,
  MIN_SNAKE_BOT_COUNT,
  MIN_SNAKE_POWER_DURATION_MS,
  SNAKE_DURATION_OPTIONS_SEC,
  applyShopPriceMultiplier,
  createDefaultPassivePowerPrices,
  createDefaultPowerCosts,
  type ImpactoPlayConfig,
  type SnakeDefaultDurationSec,
} from '@/lib/impacto-play/playConfig'
import { SnakeMovementSpeedSection } from './SnakeMovementSpeedSection'
import { SnakeMusicConfigSection } from './SnakeMusicConfigSection'
import { cn } from '@/lib/utils'

interface AnimationDurationCardProps {
  idPrefix: string
  title: string
  description: string
  valueMs: number | undefined
  defaultMs: number
  minMs: number
  maxMs: number
  presetsMs: number[]
  accent: 'cyan' | 'amber'
  disabled?: boolean
  onChangeMs: (nextMs: number) => void
}

const AnimationDurationCard: React.FC<AnimationDurationCardProps> = ({
  idPrefix,
  title,
  description,
  valueMs,
  defaultMs,
  minMs,
  maxMs,
  presetsMs,
  accent,
  disabled = false,
  onChangeMs,
}) => {
  const rawMs = Number(valueMs ?? defaultMs)
  const animMs = Math.min(maxMs, Math.max(minMs, Number.isFinite(rawMs) ? Math.round(rawMs) : defaultMs))
  const animSeconds = animMs / 1000
  const formattedSeconds = `${animSeconds.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}s`
  const defaultSecLabel = `${(defaultMs / 1000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}s`
  const progressPct = ((animMs - minMs) / Math.max(1, maxMs - minMs)) * 100
  const setAnimMs = (nextMs: number) => {
    if (!Number.isFinite(nextMs)) return
    onChangeMs(Math.min(maxMs, Math.max(minMs, Math.round(nextMs))))
  }
  const fillColor = accent === 'amber' ? '#fbbf24' : '#22d3ee'
  const pillCls =
    accent === 'amber'
      ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
      : 'bg-cyan-500/20 border-cyan-400/45 text-cyan-200'
  const activePresetCls =
    accent === 'amber'
      ? 'bg-amber-500/25 border-amber-400/60 text-amber-100'
      : 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
  const iconCls = accent === 'amber' ? 'text-amber-300 shrink-0' : 'text-cyan-300 shrink-0'

  return (
    <div className={cn('play-subcard rounded-2xl p-4 sm:p-5 border border-white/12 space-y-3.5', disabled && 'opacity-50')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-0.5 min-w-0">
          <label htmlFor={`${idPrefix}-slider`} className="text-sm font-black text-white flex items-center gap-1.5">
            <Timer size={15} className={iconCls} />
            <span>{title}</span>
          </label>
          <p className="text-[11px] text-slate-300 leading-snug">{description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className={cn('px-2.5 py-1 rounded-xl border text-[11px] font-black tabular-nums', pillCls)}>
            {formattedSeconds} ({animMs} ms)
          </span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="flex-1 min-w-0">
          <input
            id={`${idPrefix}-slider`}
            type="range"
            min={minMs}
            max={maxMs}
            step={250}
            disabled={disabled}
            value={animMs}
            aria-valuetext={formattedSeconds}
            onChange={e => setAnimMs(Number(e.target.value))}
            className="play-range-slider"
            style={
              {
                '--slider-fill-color': fillColor,
                '--slider-progress': `${progressPct}%`,
              } as React.CSSProperties
            }
          />
          <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 -mt-1 tabular-nums">
            <span>{minMs / 1000}s (Rápido)</span>
            <span>{defaultSecLabel} (Padrão)</span>
            <span>{maxMs / 1000}s (Longo)</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAnimMs(animMs - 500)}
            disabled={disabled || animMs <= minMs}
            aria-label={`Diminuir 0,5s em ${title}`}
            className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
            title="-0,5s"
          >
            <Minus size={14} />
          </button>

          <div className="relative">
            <label htmlFor={`${idPrefix}-seconds`} className="sr-only">
              {title} em segundos
            </label>
            <input
              id={`${idPrefix}-seconds`}
              type="number"
              min={minMs / 1000}
              max={maxMs / 1000}
              step={0.25}
              disabled={disabled}
              value={Number(animSeconds.toFixed(2))}
              onChange={e => {
                const secs = Number(e.target.value)
                if (Number.isFinite(secs)) setAnimMs(secs * 1000)
              }}
              className="w-20 h-9 rounded-xl bg-slate-950/90 border border-white/15 px-2 pr-6 text-center text-xs font-black text-white tabular-nums disabled:opacity-45"
            />
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400 pointer-events-none">
              s
            </span>
          </div>

          <button
            type="button"
            onClick={() => setAnimMs(animMs + 500)}
            disabled={disabled || animMs >= maxMs}
            aria-label={`Aumentar 0,5s em ${title}`}
            className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
            title="+0,5s"
          >
            <Plus size={14} />
          </button>

          {animMs !== defaultMs && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => setAnimMs(defaultMs)}
              aria-label={`Restaurar duração padrão de ${defaultSecLabel}`}
              title={`Restaurar ${defaultSecLabel} (padrão)`}
              className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-300 flex items-center justify-center cursor-pointer transition-colors disabled:opacity-40"
            >
              <RotateCcw size={13} />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {presetsMs.map(preset => {
          const active = animMs === preset
          const label =
            preset === defaultMs
              ? `${defaultSecLabel} Padrão`
              : `${(preset / 1000).toFixed(1).replace('.0', '').replace('.', ',')}s`
          return (
            <button
              key={preset}
              type="button"
              disabled={disabled}
              onClick={() => setAnimMs(preset)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer tabular-nums disabled:opacity-45',
                active ? activePresetCls : 'bg-slate-900/75 hover:bg-slate-800 border-white/10 text-slate-300'
              )}
            >
              {label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

interface EffectStepperFieldProps {
  id: string
  label: string
  unit: string
  value: number
  defaultValue: number
  min: number
  max: number
  step: number
  accent: 'cyan' | 'amber'
  disabled?: boolean
  onChange: (nextValue: number) => void
}

const EffectStepperField: React.FC<EffectStepperFieldProps> = ({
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
  const borderAccent = accent === 'amber' ? 'border-amber-400/35 text-amber-200' : 'border-cyan-400/35 text-cyan-200'
  const resetAccent = accent === 'amber' ? 'text-amber-300 hover:text-amber-200' : 'text-cyan-300 hover:text-cyan-200'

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
          onClick={() => onChange(value - step)}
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
              if (Number.isFinite(v)) onChange(v)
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
          onClick={() => onChange(value + step)}
          aria-label={`Aumentar ${label}`}
          className="w-6 h-6 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
        >
          <Plus size={11} />
        </button>
      </div>
    </div>
  )
}

const ACTIVE_POWER_EFFECT_FIELDS: Partial<
  Record<PlayPowerType, Array<{ key: keyof PlayPowerEffectsConfig; label: string; unit: string }>>
> = {
  turbo: [{ key: 'turboHits', label: 'Acertos 2×', unit: 'acertos' }],
  reflexo_relampago: [{ key: 'reflexoPoints', label: 'Rapidez', unit: 'pts' }],
  freeze: [{ key: 'freezeSeconds', label: 'Congelar', unit: 's' }],
  queima: [{ key: 'supernovaBonusPct', label: 'Bônus', unit: '%' }],
  eliminate: [{ key: 'eliminateCount', label: 'Remover', unit: 'erradas' }],
  dupla_escolha: [{ key: 'duplaEscolhaPct', label: 'Pontos', unit: '%' }],
  bomba_relogio: [
    { key: 'bombaRelogioTarget', label: 'Seguidos', unit: 'acertos' },
    { key: 'bombaRelogioPoints', label: 'Prêmio', unit: 'pts' },
  ],
  aposta_maxima: [{ key: 'apostaMaximaBonusPct', label: 'Bônus', unit: '%' }],
}

const PASSIVE_POWER_EFFECT_FIELDS: Partial<
  Record<PassivePowerId, Array<{ key: keyof PassivePowerEffectsConfig; label: string; unit: string }>>
> = {
  zeus: [{ key: 'zeusStreakTarget', label: 'A cada', unit: 'acertos' }],
  poseidon: [{ key: 'poseidonCorrectTarget', label: 'A cada', unit: 'acertos' }],
  fenix_passiva: [{ key: 'fenixWrongStreakTarget', label: 'Após', unit: 'erros' }],
  dragao_ancestral: [{ key: 'dragaoAncestralBonusPct', label: 'Bônus', unit: '%' }],
  cronos: [{ key: 'cronosTimeBonusPct', label: 'Tempo +', unit: '%' }],
  midas: [{ key: 'midasBonusPct', label: 'Pts/🪙 +', unit: '%' }],
  horus: [{ key: 'horusIntervalQuestions', label: 'A cada', unit: 'questões' }],
  thor: [
    { key: 'thorCorrectTarget', label: 'A cada', unit: 'acertos' },
    { key: 'thorEnergyGain', label: 'Descarga', unit: '⚡' },
  ],
  aquiles: [{ key: 'aquilesBonusPct', label: 'Bônus', unit: '%' }],
  entidade_quantica: [{ key: 'entidadeQuanticaChancePct', label: 'Chance 2×', unit: '%' }],
  big_bang: [
    { key: 'bigBangMinAccuracyPct', label: 'Mínimo', unit: '%' },
    { key: 'bigBangEnergyGain', label: 'Energia', unit: '⚡' },
    { key: 'bigBangBonusPoints', label: 'Prêmio', unit: 'pts' },
  ],
  zero_absoluto: [{ key: 'zeroAbsolutoSeconds', label: 'Congelado', unit: 's' }],
  kraken: [
    { key: 'krakenCorrectTarget', label: 'A cada', unit: 'acertos' },
    { key: 'krakenDiscountCharges', label: 'Duração', unit: 'poderes' },
    { key: 'krakenDiscountEnergy', label: 'Desconto', unit: '⚡' },
  ],
  merlin: [{ key: 'merlinDistinctPowersTarget', label: 'A cada', unit: 'poderes' }],
  tesouro_pirata: [{ key: 'tesouroPirataTarget', label: 'Sequência', unit: 'acertos' }],
}

type RulesScope = 'all' | 'quiz' | 'snake' | 'account' | 'push'

interface RulesAndModesTabProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
}

export const RulesAndModesTab: React.FC<RulesAndModesTabProps> = ({ config, onChange }) => {
  const { rules, push } = config
  const [scope, setScope] = useState<RulesScope>('all')

  const showQuiz = scope === 'all' || scope === 'quiz'
  const showSnake = scope === 'all' || scope === 'snake'
  const showAccount = scope === 'all' || scope === 'account'
  const showPush = scope === 'all' || scope === 'push'

  const toggleSnakeMode = (modeId: SnakeGameMode) => {
    const exists = rules.snakeAllowedModes.includes(modeId)
    const next = exists
      ? rules.snakeAllowedModes.filter(m => m !== modeId)
      : [...rules.snakeAllowedModes, modeId]
    updateRule('snakeAllowedModes', next)
  }

  const updateRule = <K extends keyof ImpactoPlayConfig['rules']>(
    key: K,
    value: ImpactoPlayConfig['rules'][K]
  ) => {
    onChange(prev => ({ ...prev, rules: { ...prev.rules, [key]: value } }))
  }

  const updatePush = <K extends keyof ImpactoPlayConfig['push']>(
    key: K,
    value: ImpactoPlayConfig['push'][K]
  ) => {
    onChange(prev => ({ ...prev, push: { ...prev.push, [key]: value } }))
  }

  const togglePower = (pid: PlayPowerType) => {
    const exists = rules.allowedPowers.includes(pid)
    const next = exists ? rules.allowedPowers.filter(p => p !== pid) : [...rules.allowedPowers, pid]
    updateRule('allowedPowers', next)
  }

  const getPowerCost = (pid: PlayPowerType) => {
    const raw = rules.powerCosts?.[pid]
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : PLAY_POWERS[pid].cost
  }

  const updatePowerCost = (pid: PlayPowerType, nextCost: number) => {
    const clamped = Math.min(
      MAX_POWER_ENERGY_COST,
      Math.max(MIN_POWER_ENERGY_COST, Math.round(Number.isFinite(nextCost) ? nextCost : PLAY_POWERS[pid].cost))
    )
    updateRule('powerCosts', {
      ...(rules.powerCosts || createDefaultPowerCosts()),
      [pid]: clamped,
    })
  }

  const hasCustomPowerCosts = ALL_PLAY_POWER_IDS.some(pid => getPowerCost(pid) !== PLAY_POWERS[pid].cost)

  const getPassivePrice = (pid: PassivePowerId, fallback: number) => {
    const raw = rules.passivePowerPrices?.[pid]
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback
  }

  const updatePassivePrice = (pid: PassivePowerId, nextPrice: number, fallback: number) => {
    const clamped = Math.min(
      MAX_PASSIVE_PRICE_COINS,
      Math.max(MIN_PASSIVE_PRICE_COINS, Math.round(Number.isFinite(nextPrice) ? nextPrice : fallback))
    )
    updateRule('passivePowerPrices', {
      ...(rules.passivePowerPrices || createDefaultPassivePowerPrices()),
      [pid]: clamped,
    })
  }

  const hasCustomPassivePrices = PASSIVE_POWERS_LIST.some(
    p => getPassivePrice(p.id, p.priceCoins) !== p.priceCoins
  )

  const powerEffects = normalizePowerEffects(rules.powerEffects)
  const defaultPowerEffects = createDefaultPowerEffects()
  const updatePowerEffect = <K extends keyof PlayPowerEffectsConfig>(key: K, nextVal: number) => {
    const b = POWER_EFFECT_BOUNDS[key]
    const clamped = Math.min(
      b.max,
      Math.max(b.min, Math.round(Number.isFinite(nextVal) ? nextVal : b.defaultValue))
    )
    updateRule('powerEffects', {
      ...powerEffects,
      [key]: clamped,
    })
  }
  const hasCustomPowerEffects = (
    Object.keys(defaultPowerEffects) as Array<keyof PlayPowerEffectsConfig>
  ).some(k => powerEffects[k] !== defaultPowerEffects[k])

  const passivePowerEffects = normalizePassivePowerEffects(rules.passivePowerEffects)
  const defaultPassivePowerEffects = createDefaultPassivePowerEffects()
  const updatePassivePowerEffect = <K extends keyof PassivePowerEffectsConfig>(
    key: K,
    nextVal: number
  ) => {
    const b = PASSIVE_POWER_EFFECT_BOUNDS[key]
    const clamped = Math.min(
      b.max,
      Math.max(b.min, Math.round(Number.isFinite(nextVal) ? nextVal : b.defaultValue))
    )
    updateRule('passivePowerEffects', {
      ...passivePowerEffects,
      [key]: clamped,
    })
  }
  const hasCustomPassivePowerEffects = (
    Object.keys(defaultPassivePowerEffects) as Array<keyof PassivePowerEffectsConfig>
  ).some(k => passivePowerEffects[k] !== defaultPassivePowerEffects[k])

  const maxStickers =
    typeof rules.maxEquippedStickers === 'number' && Number.isFinite(rules.maxEquippedStickers)
      ? Math.min(MAX_EQUIPPED_STICKERS, Math.max(MIN_EQUIPPED_STICKERS, Math.round(rules.maxEquippedStickers)))
      : DEFAULT_EQUIPPED_STICKERS

  const maxPowersPerMatch =
    typeof rules.maxPowersPerMatch === 'number' && Number.isFinite(rules.maxPowersPerMatch)
      ? Math.min(MAX_POWERS_PER_MATCH_LIMIT, Math.max(MIN_POWERS_PER_MATCH, Math.round(rules.maxPowersPerMatch)))
      : DEFAULT_POWERS_PER_MATCH

  const modeToggles: Array<{
    key: keyof Pick<
      ImpactoPlayConfig['rules'],
      | 'soloEnabled'
      | 'duelsEnabled'
      | 'liveRoomsStudentCreateEnabled'
      | 'liveRoomsJoinEnabled'
      | 'snakeEnabled'
      | 'snakeBotsEnabled'
      | 'snakeAllowStudentCreateRoom'
      | 'snakeShopEnabled'
      | 'avatarShopEnabled'
      | 'rankingEnabled'
      | 'showCoinsInRanking'
      | 'guardianAccessEnabled'
      | 'restrictDuelsToSameGrade'
    >
    scope: 'quiz' | 'snake' | 'account'
    scopeLabel: string
    scopeBadgeClass: string
    title: string
    desc: string
    icon: React.ReactNode
  }> = [
    {
      key: 'soloEnabled',
      scope: 'quiz',
      scopeLabel: 'Quiz',
      scopeBadgeClass: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
      title: 'Treino Solo Adaptativo',
      desc: 'Permite aos alunos praticar sozinhos contra o cronômetro.',
      icon: <Zap size={16} className="text-cyan-300" />,
    },
    {
      key: 'duelsEnabled',
      scope: 'quiz',
      scopeLabel: 'Quiz',
      scopeBadgeClass: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
      title: 'Duelos 1v1 por Turno',
      desc: 'Permite que alunos desafiem colegas em batalhas assíncronas.',
      icon: <Swords size={16} className="text-rose-300" />,
    },
    {
      key: 'liveRoomsStudentCreateEnabled',
      scope: 'quiz',
      scopeLabel: 'Quiz',
      scopeBadgeClass: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
      title: 'Alunos Criarem Salas Ao Vivo',
      desc: 'Se desativado, alunos só entram em salas abertas pelo professor (via PIN).',
      icon: <Sparkles size={16} className="text-violet-300" />,
    },
    {
      key: 'liveRoomsJoinEnabled',
      scope: 'quiz',
      scopeLabel: 'Quiz',
      scopeBadgeClass: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
      title: 'Entrada em Salas Ao Vivo',
      desc: 'Libera entrada por PIN ou lobby em salas ao vivo abertas.',
      icon: <Users size={16} className="text-indigo-300" />,
    },
    {
      key: 'restrictDuelsToSameGrade',
      scope: 'quiz',
      scopeLabel: 'Quiz & Snake',
      scopeBadgeClass: 'bg-violet-500/20 border-violet-400/35 text-violet-200',
      title: 'Restringir Duelos 1v1 à Mesma Série',
      desc: 'Quando ativo, alunos só podem desafiar colegas da mesma série ou turma (Quiz e Snake).',
      icon: <Lock size={16} className="text-orange-300" />,
    },
    {
      key: 'snakeEnabled',
      scope: 'snake',
      scopeLabel: 'Snake',
      scopeBadgeClass: 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200',
      title: 'Arena IMPACTO - Snake',
      desc: 'Libera o jogo arcade multiplayer IMPACTO - Snake (7 modos, poderes e ranking integrado).',
      icon: <Gamepad2 size={16} className="text-emerald-300" />,
    },
    {
      key: 'snakeBotsEnabled',
      scope: 'snake',
      scopeLabel: 'Snake',
      scopeBadgeClass: 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200',
      title: 'Bots Inteligentes no IMPACTO - Snake',
      desc: 'Mantém a arena Snake sempre dinâmica preenchendo vagas com bots quando houver poucos alunos online.',
      icon: <Bot size={16} className="text-cyan-300" />,
    },
    {
      key: 'snakeAllowStudentCreateRoom',
      scope: 'snake',
      scopeLabel: 'Snake',
      scopeBadgeClass: 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200',
      title: 'Alunos Criarem Salas no Snake',
      desc: 'Se desativado, alunos jogam Partida Rápida ou entram por PIN em salas criadas por professores.',
      icon: <Sliders size={16} className="text-emerald-200" />,
    },
    {
      key: 'snakeShopEnabled',
      scope: 'snake',
      scopeLabel: 'Snake',
      scopeBadgeClass: 'bg-emerald-500/20 border-emerald-400/35 text-emerald-200',
      title: 'Compras na Garagem Snake',
      desc: 'Permite comprar novas Skins 3D, Cabeças, Acessórios e Rastros Turbo no Snake.',
      icon: <Sparkles size={16} className="text-teal-300" />,
    },
    {
      key: 'avatarShopEnabled',
      scope: 'account',
      scopeLabel: 'Conta',
      scopeBadgeClass: 'bg-cyan-500/20 border-cyan-400/35 text-cyan-200',
      title: 'Compras na Loja de Capivaras',
      desc: 'Permite gastar moedas em novos avatares, fundos, bordas e stickers.',
      icon: <ShieldCheck size={16} className="text-pink-300" />,
    },
    {
      key: 'rankingEnabled',
      scope: 'account',
      scopeLabel: 'Conta',
      scopeBadgeClass: 'bg-cyan-500/20 border-cyan-400/35 text-cyan-200',
      title: 'Ranking Escolar para Alunos',
      desc: 'Exibe o ranking geral (Quiz + Snake) e batalha de turmas para estudantes e famílias.',
      icon: <Trophy size={16} className="text-amber-300" />,
    },
    {
      key: 'showCoinsInRanking',
      scope: 'account',
      scopeLabel: 'Conta',
      scopeBadgeClass: 'bg-cyan-500/20 border-cyan-400/35 text-cyan-200',
      title: 'Exibir Moedas nos Dados do Ranking',
      desc: 'Desative se preferir manter o saldo de moedas privado de cada estudante.',
      icon: <Eye size={16} className="text-emerald-300" />,
    },
    {
      key: 'guardianAccessEnabled',
      scope: 'account',
      scopeLabel: 'Conta',
      scopeBadgeClass: 'bg-cyan-500/20 border-cyan-400/35 text-cyan-200',
      title: 'Acompanhamento dos Responsáveis',
      desc: 'Permite aos pais visualizar a evolução dos filhos no Impacto Play.',
      icon: <Users size={16} className="text-cyan-200" />,
    },
  ]

  const filteredModeToggles = modeToggles.filter(item =>
    scope === 'all' ? true : item.scope === scope
  )

  return (
    <div className="space-y-6">
      {/* Scope Filter Bar */}
      <div className="play-card rounded-2xl p-3 sm:p-4 border border-white/12 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar regras por jogo">
          {(
            [
              { id: 'all', label: '🌐 Visão Completa' },
              { id: 'quiz', label: '⚡ Impacto - Quiz' },
              { id: 'snake', label: '🐍 IMPACTO - Snake' },
              { id: 'account', label: '🛡️ Conta, Stickers & Passivos' },
              { id: 'push', label: '🔔 Notificações Push' },
            ] as Array<{ id: RulesScope; label: string }>
          ).map(opt => {
            const active = scope === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setScope(opt.id)}
                className={cn(
                  'px-3 py-2 rounded-xl text-xs font-black border cursor-pointer transition-colors',
                  active
                    ? 'bg-violet-500/25 border-violet-400/60 text-white shadow-sm'
                    : 'bg-slate-950/60 border-white/10 text-slate-300 hover:text-white hover:bg-white/5'
                )}
              >
                {opt.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span className="px-2.5 py-1 rounded-full bg-violet-500/15 border border-violet-400/35 text-violet-200 tabular-nums">
            ⚡ Quiz: {rules.allowStudentPowers ? `${rules.allowedPowers.length}/${ALL_PLAY_POWER_IDS.length} poderes` : 'Poderes OFF'}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 tabular-nums">
            🐍 Snake: {rules.snakeEnabled ? `${rules.snakeAllowedModes.length}/7 modos • ${rules.snakePowersEnabled ? `${rules.snakeAllowedPowers.length}/19 poderes` : 'Poderes OFF'} • ${rules.snakeArenaElements?.enabled !== false ? `${rules.snakeArenaElements?.enabledElements?.length ?? 15}/15 elementos` : 'Elementos OFF'} • ${rules.snakeSpecialEvents?.enabled !== false ? `${rules.snakeSpecialEvents?.allowedEvents?.length ?? 2}/2 eventos` : 'Eventos OFF'}` : 'Pausado'}
          </span>
        </div>
      </div>

      {/* Feature Access Toggles */}
      {scope !== 'push' && (
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
            <Sliders size={18} className="text-violet-300" />
            Modos, Visibilidade &amp; Regras de Acesso
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Controle em tempo real quais jogos e funcionalidades ficam liberados para estudantes e famílias. Professores e administradores mantêm acesso docente completo.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {filteredModeToggles.map(item => {
            const checked = Boolean(rules[item.key])
            return (
              <label
                key={item.key}
                className={cn(
                  'rounded-2xl p-3 sm:p-4 border flex items-start justify-between gap-3 cursor-pointer transition-colors',
                  checked
                    ? 'play-subcard border-emerald-400/35'
                    : 'bg-slate-950/60 border-white/10 opacity-85'
                )}
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-black text-white flex items-center gap-1.5 flex-wrap">
                    {item.icon}
                    <span>{item.title}</span>
                    <span className={cn('px-1.5 py-0.5 rounded-full border text-[9px] font-black', item.scopeBadgeClass)}>
                      {item.scopeLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={e => updateRule(item.key, e.target.checked)}
                  className="w-4 h-4 mt-0.5 shrink-0 accent-emerald-400 cursor-pointer"
                />
              </label>
            )
          })}
        </div>
      </section>
      )}

      {/* Powers Governance (Quiz) */}
      {showQuiz && (
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Zap size={18} className="text-amber-300" />
              Governança Global de Poderes (Alunos)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Defina se estudantes podem usar poderes especiais, quais poderes ficam disponíveis, quantos podem ser ativados por partida e o custo em energia de cada um.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={rules.allowStudentPowers}
              onChange={e => updateRule('allowStudentPowers', e.target.checked)}
              className="w-4 h-4 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-black text-white">Liberar Poderes para Alunos</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => updateRule('allowedPowers', [...ALL_PLAY_POWER_IDS])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Selecionar Todos ({ALL_PLAY_POWER_IDS.length})
            </button>
            <button
              type="button"
              onClick={() => updateRule('allowedPowers', ['shield', 'dica', 'freeze', 'eliminate'])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-slate-200 cursor-pointer"
            >
              Apenas Pedagógicos / Defesa
            </button>
            <button
              type="button"
              onClick={() => updateRule('allowedPowers', [])}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/15 border border-white/15 text-xs font-bold text-slate-300 cursor-pointer"
            >
              Desmarcar Todos
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasCustomPowerCosts && (
              <button
                type="button"
                onClick={() => updateRule('powerCosts', createDefaultPowerCosts())}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-black text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Restaurar Energias Padrão</span>
              </button>
            )}
            {hasCustomPowerEffects && (
              <button
                type="button"
                onClick={() => updateRule('powerEffects', createDefaultPowerEffects())}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-black text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Restaurar Efeitos Padrão</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
          {sortPowersByEnergy(ALL_PLAY_POWER_IDS, rules.powerCosts).map(pid => {
            const p = PLAY_POWERS[pid]
            const selected = rules.allowedPowers.includes(pid)
            const cost = getPowerCost(pid)
            const isModified = cost !== p.cost
            const dynamicCopy = getActivePowerDynamicCopy(pid, powerEffects)
            const effectFields = ACTIVE_POWER_EFFECT_FIELDS[pid] || []
            return (
              <div
                key={pid}
                className={cn(
                  'rounded-2xl p-2.5 sm:p-3 border transition-all flex flex-col justify-between gap-2.5',
                  selected && rules.allowStudentPowers
                    ? 'bg-violet-500/20 border-violet-400/55 text-white'
                    : 'bg-slate-950/60 border-white/10 text-slate-400'
                )}
              >
                <button
                  type="button"
                  disabled={!rules.allowStudentPowers}
                  aria-pressed={selected}
                  onClick={() => togglePower(pid)}
                  className="text-left w-full cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-violet-400 rounded-lg"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white">
                      {p.emoji} {p.label}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-black px-1.5 py-0.5 rounded-md border tabular-nums',
                        selected && rules.allowStudentPowers
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      )}
                    >
                      {selected && rules.allowStudentPowers ? 'Ativo' : 'Off'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                    {dynamicCopy?.shortDesc || p.shortDesc}
                  </p>
                </button>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  {effectFields.length > 0 && (
                    <div className="space-y-1.5 pb-1.5 border-b border-white/10">
                      {effectFields.map(field => {
                        const bound = POWER_EFFECT_BOUNDS[field.key]
                        return (
                          <EffectStepperField
                            key={field.key}
                            id={`play-power-effect-${pid}-${field.key}`}
                            label={field.label}
                            unit={field.unit}
                            value={powerEffects[field.key]}
                            defaultValue={bound.defaultValue}
                            min={bound.min}
                            max={bound.max}
                            step={bound.step}
                            accent="cyan"
                            onChange={val => updatePowerEffect(field.key, val)}
                          />
                        )
                      })}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`play-power-cost-${pid}`}
                    className="text-[10px] font-black uppercase tracking-wider text-slate-300 flex items-center gap-1"
                  >
                    <span>Energia</span>
                    {isModified && (
                      <button
                        type="button"
                        onClick={() => updatePowerCost(pid, p.cost)}
                        title={`Restaurar padrão (${p.cost}⚡)`}
                        aria-label={`Restaurar energia padrão de ${p.label} para ${p.cost}`}
                        className="text-amber-300 hover:text-amber-200 cursor-pointer"
                      >
                        <RotateCcw size={10} />
                      </button>
                    )}
                  </label>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={cost <= MIN_POWER_ENERGY_COST}
                      onClick={() => updatePowerCost(pid, cost - 1)}
                      aria-label={`Diminuir energia de ${p.label}`}
                      className="w-7 h-7 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Minus size={12} />
                    </button>
                    <div className="relative">
                      <input
                        id={`play-power-cost-${pid}`}
                        type="number"
                        min={MIN_POWER_ENERGY_COST}
                        max={MAX_POWER_ENERGY_COST}
                        value={cost}
                        onChange={e => {
                          const v = Number(e.target.value)
                          if (Number.isFinite(v)) updatePowerCost(pid, v)
                        }}
                        className="w-14 h-7 rounded-lg bg-slate-950/95 border border-amber-400/35 px-1.5 pr-5 text-center text-xs font-black text-amber-300 tabular-nums"
                      />
                      <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-black text-amber-300 pointer-events-none">
                        ⚡
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={cost >= MAX_POWER_ENERGY_COST}
                      onClick={() => updatePowerCost(pid, cost + 1)}
                      aria-label={`Aumentar energia de ${p.label}`}
                      className="w-7 h-7 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Max active powers per match control */}
        <div className="play-subcard rounded-2xl p-4 sm:p-5 border border-white/12 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <label htmlFor="play-max-powers-per-match-input" className="text-sm font-black text-white block">
                Quantidade Máxima de Poderes Ativos por Partida
              </label>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Define quantos poderes especiais cada jogador pode ativar por partida (Treino Solo, Duelos 1v1, Salas 1v1/2v2 e Arena Kahoot), entre {MIN_POWERS_PER_MATCH} e {MAX_POWERS_PER_MATCH_LIMIT}.
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={maxPowersPerMatch <= MIN_POWERS_PER_MATCH}
                onClick={() =>
                  updateRule('maxPowersPerMatch', Math.max(MIN_POWERS_PER_MATCH, maxPowersPerMatch - 1))
                }
                aria-label="Diminuir quantidade máxima de poderes por partida"
                className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Minus size={14} />
              </button>
              <input
                id="play-max-powers-per-match-input"
                type="number"
                min={MIN_POWERS_PER_MATCH}
                max={MAX_POWERS_PER_MATCH_LIMIT}
                value={maxPowersPerMatch}
                onChange={e => {
                  const raw = Number(e.target.value)
                  if (!Number.isFinite(raw)) return
                  updateRule(
                    'maxPowersPerMatch',
                    Math.min(MAX_POWERS_PER_MATCH_LIMIT, Math.max(MIN_POWERS_PER_MATCH, Math.round(raw)))
                  )
                }}
                className="w-16 h-9 rounded-xl bg-slate-950/90 border border-white/15 text-center text-xs font-black text-white tabular-nums"
              />
              <button
                type="button"
                disabled={maxPowersPerMatch >= MAX_POWERS_PER_MATCH_LIMIT}
                onClick={() =>
                  updateRule('maxPowersPerMatch', Math.min(MAX_POWERS_PER_MATCH_LIMIT, maxPowersPerMatch + 1))
                }
                aria-label="Aumentar quantidade máxima de poderes por partida"
                className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, 8, MAX_POWERS_PER_MATCH_LIMIT].map(preset => {
              const active = maxPowersPerMatch === preset
              const label =
                preset === MAX_POWERS_PER_MATCH_LIMIT
                  ? `Todos (${MAX_POWERS_PER_MATCH_LIMIT})`
                  : preset === DEFAULT_POWERS_PER_MATCH
                    ? `${preset} (Padrão)`
                    : `${preset} poder${preset > 1 ? 'es' : ''}`
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => updateRule('maxPowersPerMatch', preset)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer tabular-nums',
                    active
                      ? 'bg-amber-500/25 border-amber-400/60 text-amber-100'
                      : 'bg-slate-900/75 hover:bg-slate-800 border-white/10 text-slate-300'
                  )}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>

        {/* Power Animation Duration */}
        <AnimationDurationCard
          idPrefix="play-power-anim"
          title="Duração da Animação dos Poderes (Quiz)"
          description="Define por quanto tempo o card cinemático e os efeitos visuais ficam na tela ao ativar um poder (Treino Solo, Duelos 1v1 e Salas Ao Vivo)."
          valueMs={rules.powerAnimationDurationMs}
          defaultMs={DEFAULT_POWER_ANIMATION_MS}
          minMs={MIN_POWER_ANIMATION_MS}
          maxMs={MAX_POWER_ANIMATION_MS}
          presetsMs={[1500, 2000, 2500, 3000, 4000, 5000, 6000]}
          accent="cyan"
          onChangeMs={nextMs => updateRule('powerAnimationDurationMs', nextMs)}
        />
      </section>
      )}

      {/* Default Match Parameters (Quiz) */}
      {showQuiz && (
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-black text-white play-display">Padrões Iniciais das Partidas — Impacto - Quiz</h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Valores pré-selecionados quando o aluno inicia Treino Solo ou cria uma Sala Ao Vivo.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-default-qcount" className="text-xs font-black text-white block">
              Quantidade Padrão de Questões
            </label>
            <select
              id="play-default-qcount"
              value={rules.defaultQuestionCount}
              onChange={e => updateRule('defaultQuestionCount', Number(e.target.value) as 5 | 8 | 10)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold"
            >
              <option value={5}>5 questões (Rápida)</option>
              <option value={8}>8 questões (Equilibrada)</option>
              <option value={10}>10 questões (Completa)</option>
            </select>
          </div>

          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-default-time" className="text-xs font-black text-white block">
              Tempo Padrão por Questão
            </label>
            <select
              id="play-default-time"
              value={rules.defaultTimePerQuestion}
              onChange={e => updateRule('defaultTimePerQuestion', Number(e.target.value) as 15 | 20 | 30 | 45 | 60)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold"
            >
              <option value={15}>15 segundos (Turbo)</option>
              <option value={20}>20 segundos (Ágil)</option>
              <option value={30}>30 segundos (Padrão)</option>
              <option value={45}>45 segundos (Reflexivo)</option>
              <option value={60}>60 segundos (Avançado)</option>
            </select>
          </div>
        </div>
      </section>
      )}

      {/* IMPACTO - Snake Full Governance */}
      {showSnake && (
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-5 border border-emerald-400/25">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Gamepad2 size={18} className="text-emerald-300" />
              Regras, Modos &amp; Poderes — IMPACTO - Snake
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Gerencie os 7 modos do Snake, dificuldade e quantidade padrão de bots, mutadores cósmicos, minas e os 19 poderes de arena.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                document
                  .getElementById('snake-music-config')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
              }
              className={cn(
                'px-3 py-1 rounded-full border text-xs font-black transition cursor-pointer',
                rules.snakeMusicEnabled !== false
                  ? 'bg-cyan-500/18 border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/28'
                  : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
              )}
            >
              {rules.snakeMusicEnabled !== false
                ? `🎵 Música: ${
                    SNAKE_MUSIC_TRACK_OPTIONS.find(
                      o => o.id === normalizeSnakeMusicTrackId(rules.snakeMusicTrack)
                    )?.shortLabel || 'Neon Funk'
                  }`
                : '🔇 Música: OFF'}
            </button>

            <span
              className={cn(
                'px-3 py-1 rounded-full border text-xs font-black',
                rules.snakeEnabled
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                  : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
              )}
            >
              {rules.snakeEnabled ? '● Jogo Liberado' : 'Pausado para Alunos'}
            </span>
          </div>
        </div>

        {/* 7 Snake Modes */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-white">Modos Liberados para Alunos ({rules.snakeAllowedModes.length}/7)</h3>
              <p className="text-[11px] text-slate-400">
                Selecione quais modos aparecem para criação de salas e partida rápida dos estudantes.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => updateRule('snakeAllowedModes', [...ALL_SNAKE_GAME_MODES])}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-bold text-slate-200 cursor-pointer"
              >
                Todos (7)
              </button>
              <button
                type="button"
                onClick={() =>
                  updateRule(
                    'snakeAllowedModes',
                    ALL_SNAKE_GAME_MODES.filter(m => m !== 'duelo_1v1')
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-bold text-slate-200 cursor-pointer"
              >
                Sem Duelo 1×1
              </button>
              <button
                type="button"
                onClick={() => updateRule('snakeAllowedModes', ['arena_global', 'batalha_turmas', 'equipes'])}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-bold text-slate-200 cursor-pointer"
              >
                Somente Coletivos
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {SNAKE_MODES.map(m => {
              const active = rules.snakeAllowedModes.includes(m.id)
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleSnakeMode(m.id)}
                  className={cn(
                    'rounded-2xl p-3 border text-left transition-all cursor-pointer space-y-1',
                    active
                      ? 'bg-emerald-500/18 border-emerald-400/50 text-white'
                      : 'bg-slate-950/60 border-white/10 text-slate-400 opacity-75'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white flex items-center gap-1.5">
                      <span>{m.emoji}</span>
                      <span>{m.name}</span>
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-black px-1.5 py-0.5 rounded-md border',
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'bg-white/5 border-white/10 text-slate-400'
                      )}
                    >
                      {active ? 'Ativo' : 'Off'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug line-clamp-2">{m.rulesSummary}</p>
                </button>
              )
            })}
          </div>
        </div>

        {/* Bots & Match Defaults */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-snake-bot-diff" className="text-xs font-black text-white block">
              Dificuldade Padrão dos Bots
            </label>
            <select
              id="play-snake-bot-diff"
              value={rules.snakeDefaultBotDifficulty}
              onChange={e => updateRule('snakeDefaultBotDifficulty', e.target.value as SnakeBotDifficulty)}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold"
            >
              {(['easy', 'medium', 'hard'] as SnakeBotDifficulty[]).map(d => (
                <option key={d} value={d}>
                  {SNAKE_BOT_DIFFICULTIES[d].emoji} {SNAKE_BOT_DIFFICULTIES[d].label}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 leading-snug">
              Usado na Partida Rápida e como padrão ao criar novas salas.
            </p>
          </div>

          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-snake-bot-count" className="text-xs font-black text-white block">
              Bots Padrão por Sala ({rules.snakeDefaultBotCount})
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!rules.snakeBotsEnabled || rules.snakeDefaultBotCount <= MIN_SNAKE_BOT_COUNT}
                onClick={() =>
                  updateRule('snakeDefaultBotCount', Math.max(MIN_SNAKE_BOT_COUNT, rules.snakeDefaultBotCount - 1))
                }
                aria-label="Diminuir bots padrão do Snake"
                className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Minus size={13} />
              </button>
              <input
                id="play-snake-bot-count"
                type="number"
                min={MIN_SNAKE_BOT_COUNT}
                max={MAX_SNAKE_BOT_COUNT}
                disabled={!rules.snakeBotsEnabled}
                value={rules.snakeDefaultBotCount}
                onChange={e => {
                  const v = Number(e.target.value)
                  if (Number.isFinite(v)) {
                    updateRule(
                      'snakeDefaultBotCount',
                      Math.min(MAX_SNAKE_BOT_COUNT, Math.max(MIN_SNAKE_BOT_COUNT, Math.round(v)))
                    )
                  }
                }}
                className="w-16 h-8 rounded-lg bg-slate-950/90 border border-white/15 text-center text-xs font-black text-white tabular-nums disabled:opacity-45"
              />
              <button
                type="button"
                disabled={!rules.snakeBotsEnabled || rules.snakeDefaultBotCount >= MAX_SNAKE_BOT_COUNT}
                onClick={() =>
                  updateRule('snakeDefaultBotCount', Math.min(MAX_SNAKE_BOT_COUNT, rules.snakeDefaultBotCount + 1))
                }
                aria-label="Aumentar bots padrão do Snake"
                className="w-8 h-8 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Plus size={13} />
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {[0, 4, 8, DEFAULT_SNAKE_BOT_COUNT, 14].map(n => (
                <button
                  key={n}
                  type="button"
                  disabled={!rules.snakeBotsEnabled}
                  onClick={() => updateRule('snakeDefaultBotCount', n)}
                  className={cn(
                    'px-2 py-0.5 rounded-md text-[10px] font-black border cursor-pointer disabled:opacity-40',
                    rules.snakeDefaultBotCount === n
                      ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-100'
                      : 'bg-slate-900/70 border-white/10 text-slate-300'
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-snake-duration" className="text-xs font-black text-white block">
              Duração Padrão da Partida
            </label>
            <select
              id="play-snake-duration"
              value={rules.snakeDefaultDurationSec}
              onChange={e => updateRule('snakeDefaultDurationSec', Number(e.target.value) as SnakeDefaultDurationSec)}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold"
            >
              {SNAKE_DURATION_OPTIONS_SEC.map(sec => (
                <option key={sec} value={sec}>
                  {Math.floor(sec / 60)} min {sec % 60 > 0 ? `${sec % 60}s` : ''} {sec === 240 ? '(Padrão)' : ''}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-slate-400 leading-snug">
              Tempo padrão aplicado em Partida Rápida e criação de salas.
            </p>
          </div>

          <div className="play-subcard rounded-2xl p-4 space-y-2">
            <label htmlFor="play-snake-mass" className="text-xs font-black text-white block">
              Massa Inicial Padrão
            </label>
            <select
              id="play-snake-mass"
              value={rules.snakeDefaultStartingMass}
              onChange={e => updateRule('snakeDefaultStartingMass', Number(e.target.value) as 160 | 320 | 550)}
              className="w-full rounded-xl px-3 py-2 text-xs font-bold"
            >
              <option value={160}>160 massa (Clássico)</option>
              <option value={320}>320 massa (Intermediário)</option>
              <option value={550}>550 massa (Gigante Inicial)</option>
            </select>
            <p className="text-[10px] text-slate-400 leading-snug">
              Tamanho inicial das cobras ao entrar na arena.
            </p>
          </div>
        </div>

        {/* Arena Physics / Mutators Toggles */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="play-subcard rounded-2xl p-4 border border-white/12 flex items-start justify-between gap-3 cursor-pointer">
            <div className="space-y-1">
              <div className="text-xs font-black text-white flex items-center gap-1.5">
                <Shield size={15} className="text-cyan-300" />
                <span>Minas Elétricas Ativadas por Padrão</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Habilita obstáculos elétricos na arena Snake (destrutíveis com Escudo para bônus).
              </p>
            </div>
            <input
              type="checkbox"
              checked={rules.snakeMinesEnabledByDefault}
              onChange={e => updateRule('snakeMinesEnabledByDefault', e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-cyan-400 cursor-pointer"
            />
          </label>

          <label className="play-subcard rounded-2xl p-4 border border-white/12 flex items-start justify-between gap-3 cursor-pointer">
            <div className="space-y-1">
              <div className="text-xs font-black text-white flex items-center gap-1.5">
                <Sparkles size={15} className="text-violet-300" />
                <span>Mutadores Cósmicos (Climas da Arena)</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Ativa eventos climáticos periódicos: Apagão Neon, Gravidade Zero, Super Turbo e Febre de Gemas.
              </p>
            </div>
            <input
              type="checkbox"
              checked={rules.snakeWeathersEnabled}
              onChange={e => {
                const enabled = e.target.checked
                const curEls = normalizeSnakeArenaElements(rules.snakeArenaElements, rules.snakeWeathersEnabled)
                const nextEnabledElements = enabled
                  ? Array.from(new Set([...curEls.enabledElements, 'cosmic_weathers' as const]))
                  : curEls.enabledElements.filter(id => id !== 'cosmic_weathers')
                onChange(prev => ({
                  ...prev,
                  rules: {
                    ...prev.rules,
                    snakeWeathersEnabled: enabled,
                    snakeArenaElements: {
                      ...curEls,
                      enabledElements: nextEnabledElements,
                    },
                  },
                }))
              }}
              className="w-4 h-4 mt-0.5 accent-violet-400 cursor-pointer"
            />
          </label>
        </div>

        {/* Snake Dynamic Background Music */}
        <SnakeMusicConfigSection config={config} onChange={onChange} />

        {/* Snake Movement Speeds */}
        <SnakeMovementSpeedSection
          value={rules.snakeMovementSpeeds}
          onChange={nextSpeeds => updateRule('snakeMovementSpeeds', nextSpeeds)}
        />

        {/* 19 Snake Powers Governance (with editable effects & individual durations) */}
        <SnakePowersGovernanceSection
          powersEnabled={rules.snakePowersEnabled}
          allowedPowers={rules.snakeAllowedPowers}
          powerEffects={rules.snakePowerEffects}
          powerDurationMs={rules.snakePowerDurationMs}
          onTogglePowersEnabled={enabled => updateRule('snakePowersEnabled', enabled)}
          onChangeAllowedPowers={next => updateRule('snakeAllowedPowers', next)}
          onChangePowerEffects={next => updateRule('snakePowerEffects', next)}
          durationCardsSlot={
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <AnimationDurationCard
                idPrefix="play-snake-power-dur"
                title="Duração Padrão dos Poderes (Snake)"
                description="Ajuste global que sincroniza a duração dos 18 poderes temporizados na arena (você também pode ajustar cada poder individualmente acima)."
                valueMs={rules.snakePowerDurationMs}
                defaultMs={DEFAULT_SNAKE_POWER_DURATION_MS}
                minMs={MIN_SNAKE_POWER_DURATION_MS}
                maxMs={MAX_SNAKE_POWER_DURATION_MS}
                presetsMs={[6000, 8000, 10000, 12000, 15000, 20000]}
                accent="cyan"
                disabled={!rules.snakePowersEnabled}
                onChangeMs={nextMs => {
                  const nextSec = Math.round(nextMs / 1000)
                  const syncedEffects = {
                    ...normalizeSnakePowerEffects(rules.snakePowerEffects, rules.snakePowerDurationMs),
                  }
                  for (const key of TIMED_SNAKE_POWER_DURATION_KEYS) {
                    syncedEffects[key] = nextSec
                  }
                  onChange(prev => ({
                    ...prev,
                    rules: {
                      ...prev.rules,
                      snakePowerDurationMs: nextMs,
                      snakePowerEffects: normalizeSnakePowerEffects(syncedEffects, nextMs),
                    },
                  }))
                }}
              />

              <AnimationDurationCard
                idPrefix="play-snake-banner-dur"
                title="Duração do Banner Discreto (Snake)"
                description="Tempo em que o aviso compacto do poder ativado fica visível no topo da arena Snake."
                valueMs={rules.snakePowerBannerDurationMs}
                defaultMs={DEFAULT_SNAKE_BANNER_DURATION_MS}
                minMs={MIN_SNAKE_BANNER_DURATION_MS}
                maxMs={MAX_SNAKE_BANNER_DURATION_MS}
                presetsMs={[2000, 3000, 4500, 6000, 8000]}
                accent="amber"
                disabled={!rules.snakePowersEnabled}
                onChangeMs={nextMs => updateRule('snakePowerBannerDurationMs', nextMs)}
              />
            </div>
          }
        />

        {/* 15 Interactive Arena Elements Governance */}
        <SnakeArenaElementsGovernanceSection
          arenaElements={rules.snakeArenaElements}
          weathersEnabledLegacy={rules.snakeWeathersEnabled}
          onChangeArenaElements={nextArenaElements => {
            const weathersActive =
              nextArenaElements.enabled &&
              nextArenaElements.enabledElements.includes('cosmic_weathers')
            onChange(prev => ({
              ...prev,
              rules: {
                ...prev.rules,
                snakeArenaElements: nextArenaElements,
                snakeWeathersEnabled: weathersActive,
              },
            }))
          }}
        />

        {/* 2 Special Match Events Governance */}
        <SnakeSpecialEventsGovernanceSection
          specialEvents={rules.snakeSpecialEvents}
          onChangeSpecialEvents={nextSpecialEvents =>
            updateRule('snakeSpecialEvents', nextSpecialEvents)
          }
        />
      </section>
      )}

      {/* Stickers Governance */}
      {showAccount && (
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-cyan-400/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Sparkles size={18} className="text-cyan-300" />
              Stickers Equipáveis na Capivara (Estúdio &amp; Perfil)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Escolha quantos stickers cada estudante pode equipar simultaneamente no avatar (entre {MIN_EQUIPPED_STICKERS} e {MAX_EQUIPPED_STICKERS}). Defina 0 para desativar stickers no palco.
            </p>
          </div>

          <span className="px-3 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-xs font-black text-cyan-200 tabular-nums">
            {maxStickers === 0 ? 'Desativado (0)' : `Até ${maxStickers} sticker${maxStickers > 1 ? 's' : ''}`}
          </span>
        </div>

        <div className="play-subcard rounded-2xl p-4 sm:p-5 border border-white/12 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <label htmlFor="play-max-stickers-input" className="text-sm font-black text-white block">
                Quantidade Máxima de Stickers Equipados
              </label>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Aplica-se no Estúdio de Capivaras, Ranking, Hub, Duelos e Salas Ao Vivo.
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={maxStickers <= MIN_EQUIPPED_STICKERS}
                onClick={() =>
                  updateRule('maxEquippedStickers', Math.max(MIN_EQUIPPED_STICKERS, maxStickers - 1))
                }
                aria-label="Diminuir quantidade máxima de stickers"
                className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Minus size={14} />
              </button>
              <input
                id="play-max-stickers-input"
                type="number"
                min={MIN_EQUIPPED_STICKERS}
                max={MAX_EQUIPPED_STICKERS}
                value={maxStickers}
                onChange={e => {
                  const raw = Number(e.target.value)
                  if (!Number.isFinite(raw)) return
                  updateRule(
                    'maxEquippedStickers',
                    Math.min(MAX_EQUIPPED_STICKERS, Math.max(MIN_EQUIPPED_STICKERS, Math.round(raw)))
                  )
                }}
                className="w-16 h-9 rounded-xl bg-slate-950/90 border border-white/15 text-center text-xs font-black text-white tabular-nums"
              />
              <button
                type="button"
                disabled={maxStickers >= MAX_EQUIPPED_STICKERS}
                onClick={() =>
                  updateRule('maxEquippedStickers', Math.min(MAX_EQUIPPED_STICKERS, maxStickers + 1))
                }
                aria-label="Aumentar quantidade máxima de stickers"
                className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6, 8].map(preset => {
              const active = maxStickers === preset
              const label =
                preset === 0
                  ? '0 (Desativado)'
                  : preset === DEFAULT_EQUIPPED_STICKERS
                    ? `${preset} (Padrão)`
                    : preset === MAX_EQUIPPED_STICKERS
                      ? `${preset} (Máximo)`
                      : `${preset} sticker${preset > 1 ? 's' : ''}`
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => updateRule('maxEquippedStickers', preset)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer tabular-nums',
                    active
                      ? 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100'
                      : 'bg-slate-900/75 hover:bg-slate-800 border-white/10 text-slate-300'
                  )}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      </section>
      )}

      {/* Passive Legendary Powers Governance */}
      {showAccount && (
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-amber-400/25">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Sparkles size={18} className="text-amber-300" />
              Poderes Passivos Lendários (Capivara &amp; Loja)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Ative ou desative os poderes passivos equipáveis na Capivara e defina quantos podem ficar ativos simultaneamente por jogador. Nunca ativam na Arena Kahoot da Turma.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-amber-400/35 cursor-pointer">
            <input
              type="checkbox"
              checked={rules.passivePowersEnabled}
              onChange={e => updateRule('passivePowersEnabled', e.target.checked)}
              className="w-4 h-4 accent-amber-400 cursor-pointer"
            />
            <span className="text-xs font-black text-white">Ativar Poderes Passivos</span>
          </label>
        </div>

        {/* Max active slots control */}
        <div className="play-subcard rounded-2xl p-4 sm:p-5 border border-white/12 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <label htmlFor="play-passive-slots-input" className="text-sm font-black text-white block">
                Quantidade Máxima de Poderes Passivos Ativos na Capivara
              </label>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Define quantos poderes passivos cada estudante pode equipar ao mesmo tempo (entre {MIN_PASSIVE_SLOTS} e {MAX_PASSIVE_SLOTS}).
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!rules.passivePowersEnabled || rules.maxActivePassivePowers <= MIN_PASSIVE_SLOTS}
                onClick={() =>
                  updateRule(
                    'maxActivePassivePowers',
                    Math.max(MIN_PASSIVE_SLOTS, (rules.maxActivePassivePowers || DEFAULT_PASSIVE_SLOTS) - 1)
                  )
                }
                aria-label="Diminuir quantidade máxima de poderes passivos"
                className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Minus size={14} />
              </button>
              <input
                id="play-passive-slots-input"
                type="number"
                min={MIN_PASSIVE_SLOTS}
                max={MAX_PASSIVE_SLOTS}
                disabled={!rules.passivePowersEnabled}
                value={rules.maxActivePassivePowers}
                onChange={e => {
                  const nextVal = Math.min(
                    MAX_PASSIVE_SLOTS,
                    Math.max(MIN_PASSIVE_SLOTS, Math.round(Number(e.target.value) || DEFAULT_PASSIVE_SLOTS))
                  )
                  updateRule('maxActivePassivePowers', nextVal)
                }}
                className="w-16 h-9 rounded-xl bg-slate-950/90 border border-white/15 text-center text-xs font-black text-white tabular-nums disabled:opacity-45"
              />
              <button
                type="button"
                disabled={!rules.passivePowersEnabled || rules.maxActivePassivePowers >= MAX_PASSIVE_SLOTS}
                onClick={() =>
                  updateRule(
                    'maxActivePassivePowers',
                    Math.min(MAX_PASSIVE_SLOTS, (rules.maxActivePassivePowers || DEFAULT_PASSIVE_SLOTS) + 1)
                  )
                }
                aria-label="Aumentar quantidade máxima de poderes passivos"
                className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Plus size={14} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[1, 2, 3, 4, 5, MAX_PASSIVE_SLOTS].map(preset => {
              const active = rules.maxActivePassivePowers === preset
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={!rules.passivePowersEnabled}
                  onClick={() => updateRule('maxActivePassivePowers', preset)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer tabular-nums disabled:opacity-45',
                    active
                      ? 'bg-amber-500/25 border-amber-400/60 text-amber-100'
                      : 'bg-slate-900/75 hover:bg-slate-800 border-white/10 text-slate-300'
                  )}
                >
                  {preset === MAX_PASSIVE_SLOTS
                    ? `Todos (${MAX_PASSIVE_SLOTS})`
                    : preset === 2
                      ? '2 (Padrão)'
                      : `${preset} ativo${preset > 1 ? 's' : ''}`}
                </button>
              )
            })}
          </div>
        </div>

        {/* Passive Power Animation Duration */}
        <AnimationDurationCard
          idPrefix="play-passive-anim"
          title="Duração da Animação dos Poderes Passivos"
          description="Define por quanto tempo o card cinemático dos poderes passivos lendários fica na tela ao ativar (Treino Solo, Duelos 1v1, Salas 1v1/2v2 e Estúdio de Capivaras)."
          valueMs={rules.passiveAnimationDurationMs}
          defaultMs={DEFAULT_PASSIVE_ANIMATION_MS}
          minMs={MIN_PASSIVE_ANIMATION_MS}
          maxMs={MAX_PASSIVE_ANIMATION_MS}
          presetsMs={[1500, 2000, 2500, 3000, 4000, 5000, 6000]}
          accent="amber"
          disabled={!rules.passivePowersEnabled}
          onChangeMs={nextMs => updateRule('passiveAnimationDurationMs', nextMs)}
        />

        {/* Editable values & effects of all Legendary Passive Powers */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-300">
            Edite abaixo os parâmetros de efeito e o valor base em moedas (<strong className="text-amber-300">🪙</strong>) de cada poder passivo na Loja de Capivaras.
            {config.shopPriceAdjustPct !== 0 && (
              <span className="text-cyan-200 ml-1">
                (Ajuste global da loja ativo: {config.shopPriceAdjustPct > 0 ? `+${config.shopPriceAdjustPct}%` : `${config.shopPriceAdjustPct}%`})
              </span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {hasCustomPassivePrices && (
              <button
                type="button"
                onClick={() => updateRule('passivePowerPrices', createDefaultPassivePowerPrices())}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-black text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Restaurar Preços Padrão</span>
              </button>
            )}
            {hasCustomPassivePowerEffects && (
              <button
                type="button"
                onClick={() => updateRule('passivePowerEffects', createDefaultPassivePowerEffects())}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-black text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Restaurar Efeitos Padrão</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {PASSIVE_POWERS_LIST.map(p => {
            const currentPrice = getPassivePrice(p.id, p.priceCoins)
            const isModified = currentPrice !== p.priceCoins
            const effectiveShopPrice =
              currentPrice <= 0 ? 0 : applyShopPriceMultiplier(currentPrice, config.shopPriceAdjustPct)
            const dynamicCopy = getPassivePowerDynamicCopy(p.id, passivePowerEffects)
            const effectFields = PASSIVE_POWER_EFFECT_FIELDS[p.id] || []
            return (
              <div
                key={p.id}
                className={cn(
                  'rounded-2xl p-3 border text-left transition-opacity flex flex-col justify-between gap-2.5',
                  rules.passivePowersEnabled
                    ? 'bg-slate-950/65 border-amber-400/25'
                    : 'bg-slate-950/40 border-white/8 opacity-50'
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-white">
                      {p.emoji} {p.name}
                    </span>
                    {isModified && (
                      <button
                        type="button"
                        onClick={() => updatePassivePrice(p.id, p.priceCoins, p.priceCoins)}
                        title={`Restaurar padrão (${p.priceCoins} 🪙)`}
                        aria-label={`Restaurar valor padrão de ${p.name} para ${p.priceCoins} moedas`}
                        className="text-[10px] font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw size={10} />
                        <span>{p.priceCoins}</span>
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug">
                    {dynamicCopy?.description || p.description}
                  </p>
                </div>

                <div className="space-y-2 pt-2 border-t border-white/10">
                  {effectFields.length > 0 && (
                    <div className="space-y-1.5 pb-1.5 border-b border-white/10">
                      {effectFields.map(field => {
                        const bound = PASSIVE_POWER_EFFECT_BOUNDS[field.key]
                        return (
                          <EffectStepperField
                            key={field.key}
                            id={`play-passive-effect-${p.id}-${field.key}`}
                            label={field.label}
                            unit={field.unit}
                            value={passivePowerEffects[field.key]}
                            defaultValue={bound.defaultValue}
                            min={bound.min}
                            max={bound.max}
                            step={bound.step}
                            accent="cyan"
                            disabled={!rules.passivePowersEnabled}
                            onChange={val => updatePassivePowerEffect(field.key, val)}
                          />
                        )
                      })}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <label
                      htmlFor={`play-passive-price-${p.id}`}
                      className="text-[10px] font-black uppercase tracking-wider text-slate-300 block"
                    >
                      Valor na Loja
                    </label>
                    {config.shopPriceAdjustPct !== 0 && currentPrice > 0 && (
                      <span className="text-[10px] font-bold text-cyan-300 tabular-nums">
                        Final: {effectiveShopPrice} 🪙
                      </span>
                    )}
                    {currentPrice === 0 && (
                      <span className="text-[10px] font-bold text-emerald-300">Grátis</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={currentPrice <= MIN_PASSIVE_PRICE_COINS}
                      onClick={() => updatePassivePrice(p.id, currentPrice - 10, p.priceCoins)}
                      aria-label={`Diminuir valor de ${p.name} em 10 moedas`}
                      className="w-7 h-7 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Minus size={12} />
                    </button>
                    <div className="relative">
                      <input
                        id={`play-passive-price-${p.id}`}
                        type="number"
                        min={MIN_PASSIVE_PRICE_COINS}
                        max={MAX_PASSIVE_PRICE_COINS}
                        step={10}
                        value={currentPrice}
                        onChange={e => {
                          const v = Number(e.target.value)
                          if (Number.isFinite(v)) updatePassivePrice(p.id, v, p.priceCoins)
                        }}
                        className="w-20 h-7 rounded-lg bg-slate-950/95 border border-amber-400/35 px-1.5 pr-6 text-center text-xs font-black text-amber-300 tabular-nums"
                      />
                      <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] pointer-events-none">
                        🪙
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={currentPrice >= MAX_PASSIVE_PRICE_COINS}
                      onClick={() => updatePassivePrice(p.id, currentPrice + 10, p.priceCoins)}
                      aria-label={`Aumentar valor de ${p.name} em 10 moedas`}
                      className="w-7 h-7 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>
      )}

      {/* OneSignal Push Notifications Governance */}
      {showPush && (
      <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Bell size={18} className="text-cyan-300" />
              Notificações Push (OneSignal)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Controle os alertas push do Impacto Play. Alertas de <strong className="text-cyan-200">Arena da Turma</strong> são enviados apenas para contas de alunos e nunca para responsáveis.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-900/90 border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={push.enabled}
              onChange={e => updatePush('enabled', e.target.checked)}
              className="w-4 h-4 accent-cyan-400 cursor-pointer"
            />
            <span className="text-xs font-black text-white">Ativar Push do Impacto Play</span>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
          {(
            [
              {
                key: 'classroomRoomsEnabled',
                title: 'Arena da Turma (Somente Alunos)',
                desc: 'Notifica alunos da turma quando o professor abre uma Arena Kahoot. Responsáveis nunca recebem.',
                icon: <Tv size={16} className="text-rose-300" />,
              },
              {
                key: 'pvpRoomJoinEnabled',
                title: 'Adversário na Sala 1v1 / 2v2',
                desc: 'Avisa apenas o criador da sala quando um colega entra para jogar.',
                icon: <Users size={16} className="text-violet-300" />,
              },
              {
                key: 'duelsEnabled',
                title: 'Duelos 1v1 Quiz (Convite, Turno e Placar)',
                desc: 'Avisa novos desafios no Impacto - Quiz, quando for a vez de jogar e o resultado final.',
                icon: <Swords size={16} className="text-fuchsia-300" />,
              },
              {
                key: 'snakeDuelsEnabled',
                title: 'Duelos 1×1 no IMPACTO - Snake',
                desc: 'Notifica o aluno desafiado quando um colega cria um Duelo 1×1 exclusivo no Snake.',
                icon: <Gamepad2 size={16} className="text-emerald-300" />,
              },
              {
                key: 'geoDuelsEnabled',
                title: 'Duelos 1×1 no Impacto - Geo',
                desc: 'Notifica o colega convidado quando um Duelo 1×1 é criado no Geo e avisa o host quando ele entra no lobby.',
                icon: <Globe size={16} className="text-sky-300" />,
              },
              {
                key: 'missionsAndStreakEnabled',
                title: 'Lembrete de Missões & Ofensiva',
                desc: 'Envia 1 lembrete diário (fora do horário silencioso) se houver recompensas prontas ou streak em risco.',
                icon: <Sparkles size={16} className="text-emerald-300" />,
              },
              {
                key: 'eventsAndBonusesEnabled',
                title: 'Eventos Boost & Bônus em Lote',
                desc: 'Comunica quando a escola ativa Evento XP/Moedas ou premia uma turma.',
                icon: <Zap size={16} className="text-amber-300" />,
              },
              {
                key: 'includeGuardians',
                title: 'Enviar Duelos/Missões aos Responsáveis',
                desc: 'Quando ativo, pais também acompanham duelos, missões e bônus (Arena da Turma permanece exclusiva dos alunos).',
                icon: <ShieldCheck size={16} className="text-cyan-300" />,
              },
            ] as const
          ).map(item => {
            const checked = Boolean(push[item.key])
            return (
              <label
                key={item.key}
                className={cn(
                  'rounded-2xl p-3 sm:p-4 border flex items-start justify-between gap-3 cursor-pointer transition-colors',
                  !push.enabled && 'opacity-50 pointer-events-none',
                  checked
                    ? 'play-subcard border-cyan-400/35'
                    : 'bg-slate-950/60 border-white/10 opacity-85'
                )}
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-black text-white flex items-center gap-1.5">
                    {item.icon}
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">{item.desc}</p>
                </div>
                <input
                  type="checkbox"
                  disabled={!push.enabled}
                  checked={checked}
                  onChange={e => updatePush(item.key, e.target.checked)}
                  className="w-4 h-4 mt-0.5 shrink-0 accent-cyan-400 cursor-pointer"
                />
              </label>
            )
          })}
        </div>

        {/* Quiet Hours */}
        <div className="play-subcard rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-white/12">
          <label className="inline-flex items-start sm:items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              disabled={!push.enabled}
              checked={push.quietHoursEnabled}
              onChange={e => updatePush('quietHoursEnabled', e.target.checked)}
              className="w-4 h-4 mt-0.5 sm:mt-0 accent-violet-400 cursor-pointer"
            />
            <div>
              <div className="text-xs font-black text-white flex items-center gap-1.5">
                <Moon size={14} className="text-violet-300" />
                <span>Horário Silencioso para Lembretes Diários</span>
              </div>
              <p className="text-[11px] text-slate-300">
                Evita lembretes automáticos de missões e ofensiva durante a noite/madrugada (fuso da escola).
              </p>
            </div>
          </label>

          <div className="flex items-center gap-2 text-xs font-bold text-slate-200 shrink-0">
            <Clock size={14} className="text-cyan-300" />
            <input
              type="time"
              aria-label="Início do horário silencioso"
              disabled={!push.enabled || !push.quietHoursEnabled}
              value={push.quietHoursStart}
              onChange={e => updatePush('quietHoursStart', e.target.value)}
              className="rounded-xl px-2.5 py-1.5 text-xs font-bold"
            />
            <span className="text-slate-400">até</span>
            <input
              type="time"
              aria-label="Fim do horário silencioso"
              disabled={!push.enabled || !push.quietHoursEnabled}
              value={push.quietHoursEnd}
              onChange={e => updatePush('quietHoursEnd', e.target.value)}
              className="rounded-xl px-2.5 py-1.5 text-xs font-bold"
            />
          </div>
        </div>
      </section>
      )}
    </div>
  )
}

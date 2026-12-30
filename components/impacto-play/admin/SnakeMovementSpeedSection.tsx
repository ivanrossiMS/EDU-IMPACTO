'use client'

import React, { useMemo } from 'react'
import { Gauge, Info, RotateCcw } from 'lucide-react'
import {
  SNAKE_SPEED_BOUNDS,
  SNAKE_SPEED_PRESETS,
  createDefaultSnakeMovementSpeeds,
  normalizeSnakeMovementSpeeds,
  resolveSnakeMovementPhysics,
  type SnakeMovementSpeedConfig,
} from '@/lib/impacto-play/snake/physics'
import { PercentageAdjustControl } from './PercentageAdjustControl'
import { cn } from '@/lib/utils'

interface SnakeMovementSpeedSectionProps {
  value?: Partial<SnakeMovementSpeedConfig> | null
  onChange: (next: SnakeMovementSpeedConfig) => void
}

interface SpeedFieldSpec {
  key: keyof SnakeMovementSpeedConfig
  label: string
  description: string
  accentColor: string
  presets: number[]
  getBadgeText: (physics: ReturnType<typeof resolveSnakeMovementPhysics>) => string
}

const SPEED_FIELDS: SpeedFieldSpec[] = [
  {
    key: 'normalSpeedPct',
    label: 'Movimento Normal (Cruzeiro)',
    description:
      'Velocidade padrão de deslocamento da cobra sem Turbo ativo (aplicada proporcionalmente a jogadores e bots).',
    accentColor: '#22d3ee',
    presets: [-50, -25, 0, 25, 50, 100],
    getBadgeText: p => `${Math.round(p.baseSpeed * 60)} px/s`,
  },
  {
    key: 'turboSpeedPct',
    label: 'Movimento Turbo (Boost & Poder Turbo)',
    description:
      'Velocidade ao segurar o botão Turbo ou ativar os poderes Turbo e Corrida Relâmpago.',
    accentColor: '#f59e0b',
    presets: [-50, -25, 0, 25, 50, 100],
    getBadgeText: p => `${Math.round(p.turboSpeed * 60)} px/s`,
  },
  {
    key: 'boostPadSpeedPct',
    label: 'Esteiras Hiper-Turbo, Rebatedores & Dash',
    description:
      'Velocidade ao passar por Esteiras Hiper-Turbo, ricochetear em Pilares ou disparar o surto do Dash.',
    accentColor: '#a855f7',
    presets: [-50, -25, 0, 25, 50, 100],
    getBadgeText: p => `${Math.round(p.padBoostSpeed * 60)} px/s`,
  },
  {
    key: 'turnRatePct',
    label: 'Agilidade de Curva (Velocidade de Giro)',
    description:
      'Define o quão rápido a cobra vira em direção ao cursor/dedo. Aumente junto com velocidades altas para manter curvas fechadas.',
    accentColor: '#34d399',
    presets: [-40, -20, 0, 20, 40, 80],
    getBadgeText: p => `${Math.round((p.turnRate * 60 * 180) / Math.PI)}°/s`,
  },
  {
    key: 'turboDrainPct',
    label: 'Consumo da Barra de Turbo',
    description:
      'Controla a duração do Turbo contínuo: valores negativos fazem a energia durar mais; positivos deixam o Turbo mais curto e tático.',
    accentColor: '#fb7185',
    presets: [-60, -30, 0, 30, 60, 100],
    getBadgeText: p => {
      const secs = 100 / Math.max(0.05, p.turboDrainPerFrame) / 60
      return `~${secs.toFixed(2).replace(/\.?0+$/, '').replace('.', ',')}s contínuos`
    },
  },
]

export const SnakeMovementSpeedSection: React.FC<SnakeMovementSpeedSectionProps> = ({
  value,
  onChange,
}) => {
  const speeds = useMemo(() => normalizeSnakeMovementSpeeds(value), [value])
  const physics = useMemo(() => resolveSnakeMovementPhysics(speeds), [speeds])

  const hasCustomSpeeds = (Object.keys(speeds) as Array<keyof SnakeMovementSpeedConfig>).some(
    k => speeds[k] !== SNAKE_SPEED_BOUNDS[k].defaultValue
  )

  const turboToNormalRatio =
    physics.baseSpeed > 0 ? (physics.turboSpeed / physics.baseSpeed).toFixed(2).replace('.', ',') : '1,00'
  const turboDurationSec = (100 / Math.max(0.05, physics.turboDrainPerFrame) / 60)
    .toFixed(2)
    .replace(/\.?0+$/, '')
    .replace('.', ',')

  const updateField = (key: keyof SnakeMovementSpeedConfig, nextVal: number) => {
    const bound = SNAKE_SPEED_BOUNDS[key]
    const clamped = Math.min(bound.max, Math.max(bound.min, Math.round(nextVal)))
    onChange({
      ...speeds,
      [key]: clamped,
    })
  }

  return (
    <div className="rounded-2xl bg-slate-950/50 border border-cyan-400/20 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Gauge size={16} className="text-cyan-300" />
            <span>Velocidade dos Movimentos — Normal, Turbo, Esteiras &amp; Giro</span>
          </h3>
          <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
            Escolha um perfil rápido ou ajuste cada tipo de movimento do <strong className="text-emerald-200">IMPACTO - Snake</strong> individualmente. Aplicado em tempo real para jogadores e bots.
          </p>
        </div>

        {hasCustomSpeeds && (
          <button
            type="button"
            onClick={() => onChange(createDefaultSnakeMovementSpeeds())}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 text-xs font-black text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RotateCcw size={12} />
            <span>Restaurar Velocidades Padrão</span>
          </button>
        )}
      </div>

      {/* Quick Speed Presets */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 block">
          Perfis Rápidos de Movimento
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2" role="group" aria-label="Perfis rápidos de velocidade do Snake">
          {SNAKE_SPEED_PRESETS.map(preset => {
            const active = (Object.keys(preset.values) as Array<keyof SnakeMovementSpeedConfig>).every(
              k => speeds[k] === preset.values[k]
            )
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ ...preset.values })}
                className={cn(
                  'rounded-2xl p-2.5 border text-left transition-all cursor-pointer space-y-1',
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-white shadow-sm'
                    : 'bg-slate-950/65 hover:bg-white/5 border-white/10 text-slate-300'
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-black text-white truncate">
                    {preset.emoji} {preset.label}
                  </span>
                  {active && (
                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded-md bg-cyan-500/25 border border-cyan-400/45 text-cyan-100 shrink-0">
                      Ativo
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-300 leading-snug line-clamp-2">{preset.description}</p>
              </button>
            )
          })}
        </div>
      </div>

      {/* Live Physics Telemetry Bar */}
      <div
        aria-live="polite"
        className="rounded-2xl bg-slate-900/75 border border-white/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
      >
        <div className="flex flex-wrap items-center gap-2 font-black tabular-nums">
          <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/30 text-cyan-200">
            Normal: {Math.round(physics.baseSpeed * 60)} px/s
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-200">
            Turbo: {Math.round(physics.turboSpeed * 60)} px/s ({turboToNormalRatio}×)
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-violet-500/15 border border-violet-400/30 text-violet-200">
            Esteira/Dash: {Math.round(physics.padBoostSpeed * 60)} px/s
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-200">
            Curva: {Math.round((physics.turnRate * 60 * 180) / Math.PI)}°/s
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-400/30 text-rose-200">
            Turbo contínuo: ~{turboDurationSec}s
          </span>
        </div>

        {(physics.turboFlooredToBase || physics.padFlooredToTurbo) && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
            <Info size={13} className="shrink-0" />
            <span>
              {physics.turboFlooredToBase
                ? 'Turbo nivelado automaticamente ao mínimo da velocidade Normal.'
                : 'Esteira/Dash nivelado ao mínimo da velocidade Turbo.'}
            </span>
          </span>
        )}
      </div>

      {/* Individual Speed Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {SPEED_FIELDS.map((field, idx) => {
          const bound = SNAKE_SPEED_BOUNDS[field.key]
          const isLastOdd = SPEED_FIELDS.length % 2 === 1 && idx === SPEED_FIELDS.length - 1
          return (
            <div key={field.key} className={isLastOdd ? 'lg:col-span-2' : undefined}>
              <PercentageAdjustControl
                compact
                label={field.label}
                description={field.description}
                value={speeds[field.key]}
                min={bound.min}
                max={bound.max}
                step={bound.step}
                accentColor={field.accentColor}
                presets={field.presets}
                badgeText={field.getBadgeText(physics)}
                onChange={nextVal => updateField(field.key, nextVal)}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}

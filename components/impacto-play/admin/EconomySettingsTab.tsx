'use client'

import React, { useMemo } from 'react'
import {
  Award,
  CalendarClock,
  Coins,
  Flame,
  Gamepad2,
  Gift,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Swords,
  Target,
  TrendingDown,
  TrendingUp,
  Tv,
  Zap,
} from 'lucide-react'
import {
  DEFAULT_CRATE_DROP_CHANCE_PCT,
  MAX_CRATE_DROP_CHANCE_PCT,
  MAX_MISSION_DIFFICULTY_ADJUST_PCT,
  MAX_SHOP_ADJUST_PCT,
  MIN_CRATE_DROP_CHANCE_PCT,
  MIN_MISSION_DIFFICULTY_ADJUST_PCT,
  MIN_SHOP_ADJUST_PCT,
  PLAY_REWARD_SOURCES,
  buildAdjustedRewardsPreview,
  formatAdjustmentLabel,
  getBoostEventStatus,
  type ImpactoPlayConfig,
  type PlayRewardSource,
} from '@/lib/impacto-play/playConfig'
import { PercentageAdjustControl } from './PercentageAdjustControl'

interface EconomySettingsTabProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
  onOpenShopTab?: () => void
  onOpenGeoCareerTab?: () => void
}

const SOURCE_META: Array<{
  id: PlayRewardSource
  label: string
  subtitle: string
  gameTag: string
  gameBadgeClass: string
  icon: React.ReactNode
}> = [
  {
    id: 'solo',
    label: 'Treino Solo',
    subtitle: 'Partida concluída, acertos e bônus 100%',
    gameTag: 'Impacto - Quiz',
    gameBadgeClass: 'bg-violet-500/15 border-violet-400/35 text-violet-200',
    icon: <Zap size={16} className="text-cyan-300" />,
  },
  {
    id: 'duels',
    label: 'Duelos 1v1 (Turno)',
    subtitle: 'Vitória, empate, participação e acertos',
    gameTag: 'Impacto - Quiz',
    gameBadgeClass: 'bg-violet-500/15 border-violet-400/35 text-violet-200',
    icon: <Swords size={16} className="text-rose-300" />,
  },
  {
    id: 'live',
    label: 'Salas Ao Vivo & Kahoot',
    subtitle: '1v1, 2v2 e Arena projetada em sala',
    gameTag: 'Impacto - Quiz',
    gameBadgeClass: 'bg-violet-500/15 border-violet-400/35 text-violet-200',
    icon: <Tv size={16} className="text-violet-300" />,
  },
  {
    id: 'snake',
    label: 'IMPACTO - Snake',
    subtitle: 'Arena Global, Turmas, Sobrevivência, Duelo 1×1 e Equipes',
    gameTag: 'IMPACTO - Snake',
    gameBadgeClass: 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200',
    icon: <Gamepad2 size={16} className="text-emerald-300" />,
  },
  {
    id: 'geoguess',
    label: 'Impacto - Geo',
    subtitle: 'Exploração mundial 3D, Brasil, Duelos, Sobrevivência e Interclasses',
    gameTag: 'Impacto - Geo',
    gameBadgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
    icon: <Gamepad2 size={16} className="text-cyan-300" />,
  },
  {
    id: 'missions',
    label: 'Missões Diárias & Épicas',
    subtitle: 'Resgates no painel de Missões (Quiz, Snake & Geo)',
    gameTag: 'Conta Unificada',
    gameBadgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
    icon: <Target size={16} className="text-emerald-300" />,
  },
  {
    id: 'achievements',
    label: 'Conquistas & Troféus',
    subtitle: 'Desbloqueios automáticos no Mural (Quiz, Snake & Geo)',
    gameTag: 'Conta Unificada',
    gameBadgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
    icon: <Award size={16} className="text-amber-300" />,
  },
  {
    id: 'streak',
    label: 'Ofensiva (Streak Diário)',
    subtitle: 'Bônus de dias seguidos de atividade',
    gameTag: 'Conta Unificada',
    gameBadgeClass: 'bg-cyan-500/15 border-cyan-400/35 text-cyan-200',
    icon: <Flame size={16} className="text-orange-300" />,
  },
]

function toLocalInputValue(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromLocalInputValue(val: string): string | null {
  if (!val) return null
  const d = new Date(val)
  if (Number.isNaN(d.getTime())) return null
  return d.toISOString()
}

function formatDeltaBadge(baseVal: number, currentVal: number, unit: string) {
  const diff = currentVal - baseVal
  if (diff === 0) {
    return <span className="text-xs font-black text-white tabular-nums">{currentVal.toLocaleString('pt-BR')} {unit}</span>
  }
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap justify-end">
      <span className="text-[11px] text-slate-400 line-through tabular-nums">{baseVal.toLocaleString('pt-BR')}</span>
      <span
        className={`text-xs font-black tabular-nums inline-flex items-center gap-0.5 ${
          diff > 0 ? 'text-emerald-300' : 'text-amber-300'
        }`}
      >
        {diff > 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
        {currentVal.toLocaleString('pt-BR')} {unit}
      </span>
    </span>
  )
}

export const EconomySettingsTab: React.FC<EconomySettingsTabProps> = ({
  config,
  onChange,
  onOpenShopTab,
  onOpenGeoCareerTab,
}) => {
  const preview = useMemo(() => buildAdjustedRewardsPreview(config), [config])
  const evStatus = useMemo(() => getBoostEventStatus(config), [config])

  const applyQuickEventDuration = (hours: number) => {
    const now = new Date()
    const end = new Date(now.getTime() + hours * 3600 * 1000)
    onChange(prev => ({
      ...prev,
      event: {
        ...prev.event,
        enabled: true,
        startsAt: now.toISOString(),
        endsAt: end.toISOString(),
      },
    }))
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left 8 cols: Controls */}
      <div className="xl:col-span-8 space-y-6">
        {/* 1. Multiplicadores Globais */}
        <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-cyan-400/25">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
                <Zap size={18} className="text-cyan-300" />
                Ajuste Global de XP, Moedas &amp; Loja (%)
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Aumente ou diminua em porcentagem o ritmo de evolução em toda a escola. <strong className="text-white">0%</strong> mantém os valores originais.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <PercentageAdjustControl
              label="Ganho Global de XP (%)"
              description="Multiplica todo XP ganho em Treino Solo, Duelos, Salas Ao Vivo, Missões, Conquistas e Ofensiva."
              value={config.xpAdjustPct}
              accentColor="#22d3ee"
              onChange={next => onChange(prev => ({ ...prev, xpAdjustPct: next }))}
            />

            <PercentageAdjustControl
              label="Ganho Global de Moedas (%)"
              description="Multiplica todas as moedas ganhas pelos alunos nas partidas, missões, conquistas e sequência."
              value={config.coinsAdjustPct}
              accentColor="#fbbf24"
              onChange={next => onChange(prev => ({ ...prev, coinsAdjustPct: next }))}
            />

            <PercentageAdjustControl
              label="Preços da Loja de Capivaras (%)"
              description="Crie promoções escolares (-50%) ou reajuste os preços dos avatares, fundos, molduras e stickers."
              value={config.shopPriceAdjustPct}
              min={MIN_SHOP_ADJUST_PCT}
              max={MAX_SHOP_ADJUST_PCT}
              presets={[-50, -30, -15, 0, 25, 50, 100]}
              accentColor="#f472b6"
              onChange={next => onChange(prev => ({ ...prev, shopPriceAdjustPct: next }))}
            />

            <PercentageAdjustControl
              label="Preços da Garagem & Loja Snake (%)"
              description="Promoções (-50%) ou reajustes exclusivos para Skins 3D, Cabeças, Acessórios e Rastros do IMPACTO - Snake."
              value={config.rules.snakeShopPriceAdjustPct}
              min={MIN_SHOP_ADJUST_PCT}
              max={MAX_SHOP_ADJUST_PCT}
              presets={[-50, -30, -15, 0, 25, 50, 100]}
              accentColor="#34d399"
              onChange={next =>
                onChange(prev => ({
                  ...prev,
                  rules: { ...prev.rules, snakeShopPriceAdjustPct: next },
                }))
              }
            />

            <PercentageAdjustControl
              label="Dificuldade das Missões — Metas (%)"
              description="Escala as metas numéricas de todas as missões (Quiz, Snake e Geo). Exemplo: +50% torna missões 1,5× mais difíceis."
              value={config.rules.missionDifficultyAdjustPct ?? 0}
              min={MIN_MISSION_DIFFICULTY_ADJUST_PCT}
              max={MAX_MISSION_DIFFICULTY_ADJUST_PCT}
              presets={[-30, -15, 0, 25, 50, 100, 150]}
              accentColor="#a855f7"
              onChange={next =>
                onChange(prev => ({
                  ...prev,
                  rules: { ...prev.rules, missionDifficultyAdjustPct: next },
                }))
              }
            />

            {onOpenGeoCareerTab && (
              <div className="rounded-2xl bg-violet-500/10 border border-violet-400/30 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-violet-100">
                  <div className="font-black">
                    🌍 Carreira de Explorador (Geo • 12 patentes) — Preset:{' '}
                    <span className="uppercase text-amber-200">
                      {config.rules.geoguessCareer?.preset || 'dificil'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-300">
                    Ajuste Geo XP das patentes, ganho por partida, requisitos de maestria e valores individuais (NVL 01–12).
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenGeoCareerTab}
                  className="px-3.5 py-2 rounded-xl bg-violet-500/25 hover:bg-violet-500/35 border border-violet-300/45 text-white font-black cursor-pointer transition"
                >
                  Ajustar em Regras →
                </button>
              </div>
            )}

            {/* Chance de Caixa de Recompensas em Qualquer Partida */}
            {(() => {
              const crateChance = Math.min(
                MAX_CRATE_DROP_CHANCE_PCT,
                Math.max(
                  MIN_CRATE_DROP_CHANCE_PCT,
                  Math.round(Number(config.rewardCrateChancePct ?? DEFAULT_CRATE_DROP_CHANCE_PCT))
                )
              )
              const setCrateChance = (nextVal: number) => {
                if (!Number.isFinite(nextVal)) return
                const clamped = Math.min(
                  MAX_CRATE_DROP_CHANCE_PCT,
                  Math.max(MIN_CRATE_DROP_CHANCE_PCT, Math.round(nextVal))
                )
                onChange(prev => ({ ...prev, rewardCrateChancePct: clamped }))
              }
              const crateFillColor =
                crateChance === 0 ? '#94a3b8' : crateChance >= 50 ? '#34d399' : '#f59e0b'
              return (
                <div className="play-subcard rounded-2xl border border-amber-400/25 p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <label htmlFor="play-crate-chance-slider" className="text-sm font-black text-white flex items-center gap-2">
                        <Gift size={15} className="text-amber-300 shrink-0" />
                        <span>Chance de Caixa de Recompensas por Partida (%)</span>
                      </label>
                      <p className="text-[11px] text-slate-300 leading-snug">
                        Porcentagem de chance de sortear uma Caixa de Recompensa ao finalizar qualquer partida (Treino Solo, Duelos 1v1, Arena Ao Vivo, IMPACTO - Snake e Impacto - Geo), vencendo ou não, com proteção automática contra sequências de azar. Padrão: {DEFAULT_CRATE_DROP_CHANCE_PCT}%.
                      </p>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-xl border text-[11px] font-black tabular-nums ${
                        crateChance === 0
                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                          : crateChance === DEFAULT_CRATE_DROP_CHANCE_PCT
                            ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                            : 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                      }`}
                    >
                      {crateChance === 0
                        ? '0% (Desativado)'
                        : crateChance === 100
                          ? '100% (Toda partida)'
                          : crateChance === DEFAULT_CRATE_DROP_CHANCE_PCT
                            ? `${crateChance}% (Padrão)`
                            : `${crateChance}% por partida`}
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <input
                        id="play-crate-chance-slider"
                        type="range"
                        min={MIN_CRATE_DROP_CHANCE_PCT}
                        max={MAX_CRATE_DROP_CHANCE_PCT}
                        step={1}
                        value={crateChance}
                        aria-valuetext={`${crateChance}% por partida`}
                        onChange={e => setCrateChance(Number(e.target.value))}
                        className="play-range-slider"
                        style={
                          {
                            '--slider-fill-color': crateFillColor,
                            '--slider-progress': `${crateChance}%`,
                          } as React.CSSProperties
                        }
                      />
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 -mt-1 tabular-nums">
                        <span>0% (Nunca)</span>
                        <span>{DEFAULT_CRATE_DROP_CHANCE_PCT}% (Padrão)</span>
                        <span>100% (Sempre)</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setCrateChance(crateChance - 5)}
                        disabled={crateChance <= MIN_CRATE_DROP_CHANCE_PCT}
                        aria-label="Diminuir 5% na chance de caixa de recompensas"
                        className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
                        title="-5%"
                      >
                        <Minus size={14} />
                      </button>

                      <div className="relative">
                        <label htmlFor="play-crate-chance-number" className="sr-only">
                          Porcentagem de chance de caixa de recompensas por partida
                        </label>
                        <input
                          id="play-crate-chance-number"
                          type="number"
                          min={MIN_CRATE_DROP_CHANCE_PCT}
                          max={MAX_CRATE_DROP_CHANCE_PCT}
                          step={1}
                          value={crateChance}
                          onChange={e => setCrateChance(Number(e.target.value))}
                          className="w-20 h-9 rounded-xl px-2.5 pr-6 text-center text-xs font-black tabular-nums focus:outline-none focus:border-amber-400"
                        />
                        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400">
                          %
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setCrateChance(crateChance + 5)}
                        disabled={crateChance >= MAX_CRATE_DROP_CHANCE_PCT}
                        aria-label="Aumentar 5% na chance de caixa de recompensas"
                        className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/15 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors"
                        title="+5%"
                      >
                        <Plus size={14} />
                      </button>

                      {crateChance !== DEFAULT_CRATE_DROP_CHANCE_PCT && (
                        <button
                          type="button"
                          onClick={() => setCrateChance(DEFAULT_CRATE_DROP_CHANCE_PCT)}
                          aria-label={`Restaurar chance padrão de ${DEFAULT_CRATE_DROP_CHANCE_PCT}%`}
                          title={`Voltar ao padrão (${DEFAULT_CRATE_DROP_CHANCE_PCT}%)`}
                          className="w-9 h-9 rounded-xl bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <RotateCcw size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {[0, 10, 20, 35, 50, 75, 100].map(preset => {
                      const active = crateChance === preset
                      const pLabel =
                        preset === 0
                          ? '0% Desativado'
                          : preset === DEFAULT_CRATE_DROP_CHANCE_PCT
                            ? `${preset}% Padrão`
                            : preset === 100
                              ? '100% Sempre'
                              : `${preset}%`
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setCrateChance(preset)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border cursor-pointer transition-colors tabular-nums ${
                            active
                              ? 'bg-amber-500/25 border-amber-400/70 text-white'
                              : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
                          }`}
                        >
                          {pLabel}
                        </button>
                      )
                    })}
                  </div>

                  {/* Itens Elegíveis nas Caixas de Recompensa */}
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="text-xs font-black text-slate-200">
                      Itens Elegíveis nas Caixas de Recompensa
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-white/10 hover:border-amber-400/35 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={config.rewardCrateIncludeAvatarItems !== false}
                          onChange={e =>
                            onChange(prev => ({
                              ...prev,
                              rewardCrateIncludeAvatarItems: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 accent-amber-400 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white">
                            🦫 Itens dos Avatares
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            Inclui Capivaras, figurinhas, fundos de perfil e molduras nos sorteios.
                          </p>
                        </div>
                      </label>

                      <label className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-white/10 hover:border-emerald-400/35 cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={config.rewardCrateIncludeSnakeItems !== false}
                          onChange={e =>
                            onChange(prev => ({
                              ...prev,
                              rewardCrateIncludeSnakeItems: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-4 w-4 accent-emerald-400 rounded cursor-pointer shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white">
                            🐍 Personalização do Snake
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            Inclui Skins 3D, cabeças, acessórios e rastros turbo do IMPACTO - Snake.
                          </p>
                        </div>
                      </label>
                    </div>

                    {config.rewardCrateIncludeAvatarItems === false &&
                      config.rewardCrateIncludeSnakeItems === false && (
                        <p className="text-[11px] font-semibold text-amber-300/90">
                          Com ambos desativados, as caixas entregarão apenas XP, Moedas e Poderes Passivos.
                        </p>
                      )}
                  </div>

                  {/* Calibração Automática de Qualidade por Posição */}
                  <div className="pt-3 border-t border-white/10 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-black text-slate-200">
                        Calibração de Qualidade por Posição (Todos os Jogos)
                      </div>
                      <span className="text-[10px] font-bold text-amber-200/85">
                        Vitórias aumentam taxas de Ouro &amp; Diamante; posições abaixo reduzem gradualmente
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11px]">
                      {[
                        {
                          title: '🏆 1º Lugar / Vitória (Quiz, Snake & Geo)',
                          rates: '💎 até 55% • 🥇 34–45% • 🥈 9–36% • 📦 0%',
                          cls: 'border-amber-400/35 bg-amber-500/10 text-amber-100',
                        },
                        {
                          title: '🤝 Empate no Topo',
                          rates: '💎 7–18% • 🥇 23–36% • 🥈 34–42% • 🥉 12–25%',
                          cls: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-100',
                        },
                        {
                          title: '🥈 2º Lugar (Salas, Snake & Geo ≥3)',
                          rates: '💎 5–11% • 🥇 21–31% • 🥈 40–43% • 🥉 16–26%',
                          cls: 'border-sky-400/30 bg-sky-500/10 text-sky-100',
                        },
                        {
                          title: '🥉 3º Lugar / Top 50%',
                          rates: '💎 0–2% • 🥇 2–10% • 🥈 14–34% • 🥉 38–42%',
                          cls: 'border-orange-400/25 bg-orange-500/10 text-orange-100',
                        },
                        {
                          title: '📉 Últimas Posições / Derrota 1v1',
                          rates: '📦 42–84% • 🥉 16–42% • 🥇 0–2% (0% c/ 0 pts)',
                          cls: 'border-white/10 bg-slate-950/60 text-slate-300',
                        },
                        {
                          title: '⚡ Solo (Quiz/Geo) & 🏴‍☠️ Baú Pirata',
                          rates: 'Solo: até 🥈 Prata (90%) • Pirata: até 💎 54%',
                          cls: 'border-violet-400/25 bg-violet-500/10 text-violet-100',
                        },
                      ].map(row => (
                        <div key={row.title} className={`rounded-xl border px-3 py-2 space-y-0.5 ${row.cls}`}>
                          <div className="font-black text-[11px] leading-tight">{row.title}</div>
                          <div className="text-[10px] opacity-85 font-semibold tabular-nums">{row.rates}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })()}
          </div>
        </section>

        {/* 2. Evento Multiplicador Temporário */}
        <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-amber-400/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
                <Sparkles size={18} className="text-amber-300" />
                Campanha / Evento Multiplicador Temporário
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Programe campanhas especiais (ex.: Semana de Provas 2× XP) com banner automático no painel dos alunos.
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <span
                className={`px-3 py-1 rounded-full text-[11px] font-black border ${
                  evStatus.status === 'active'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : evStatus.status === 'scheduled'
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                      : evStatus.status === 'expired'
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                        : 'bg-white/10 border-white/15 text-slate-300'
                }`}
              >
                {evStatus.status === 'active'
                  ? '● Ativo Agora'
                  : evStatus.status === 'scheduled'
                    ? '◷ Agendado'
                    : evStatus.status === 'expired'
                      ? 'Expirado'
                      : 'Desativado'}
              </span>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none px-3 py-1.5 rounded-xl bg-slate-900/90 border border-white/15">
                <input
                  type="checkbox"
                  checked={config.event.enabled}
                  onChange={e =>
                    onChange(prev => ({ ...prev, event: { ...prev.event, enabled: e.target.checked } }))
                  }
                  className="w-4 h-4 accent-amber-400 cursor-pointer"
                />
                <span className="text-xs font-black text-white">Ativar Evento</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="play-event-name" className="text-xs font-bold text-slate-200 block">
                Nome da Campanha
              </label>
              <input
                id="play-event-name"
                type="text"
                maxLength={60}
                value={config.event.name}
                onChange={e =>
                  onChange(prev => ({ ...prev, event: { ...prev.event, name: e.target.value } }))
                }
                placeholder="Ex: Semana de Revisão 2× XP"
                className="w-full rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <span className="text-xs font-bold text-slate-200 block">Duração Rápida</span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '2 horas', hours: 2 },
                  { label: '24 horas', hours: 24 },
                  { label: 'Fim de Semana (48h)', hours: 48 },
                  { label: '7 dias', hours: 168 },
                ].map(opt => (
                  <button
                    key={opt.hours}
                    type="button"
                    onClick={() => applyQuickEventDuration(opt.hours)}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[11px] font-bold cursor-pointer transition-colors"
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    onChange(prev => ({ ...prev, event: { ...prev.event, startsAt: null, endsAt: null } }))
                  }
                  className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-300 text-[11px] font-bold cursor-pointer transition-colors"
                >
                  Sem prazo
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="play-event-start" className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <CalendarClock size={13} className="text-cyan-300" /> Início (opcional)
              </label>
              <input
                id="play-event-start"
                type="datetime-local"
                value={toLocalInputValue(config.event.startsAt)}
                onChange={e =>
                  onChange(prev => ({
                    ...prev,
                    event: { ...prev.event, startsAt: fromLocalInputValue(e.target.value) },
                  }))
                }
                className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="play-event-end" className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <CalendarClock size={13} className="text-rose-300" /> Término (opcional)
              </label>
              <input
                id="play-event-end"
                type="datetime-local"
                value={toLocalInputValue(config.event.endsAt)}
                onChange={e =>
                  onChange(prev => ({
                    ...prev,
                    event: { ...prev.event, endsAt: fromLocalInputValue(e.target.value) },
                  }))
                }
                className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <PercentageAdjustControl
              label="Bônus de XP do Evento (%)"
              value={config.event.xpBonusPct}
              presets={[0, 50, 100, 150, 200]}
              accentColor="#f59e0b"
              compact
              onChange={next =>
                onChange(prev => ({ ...prev, event: { ...prev.event, xpBonusPct: next } }))
              }
            />
            <PercentageAdjustControl
              label="Bônus de Moedas do Evento (%)"
              value={config.event.coinsBonusPct}
              presets={[0, 25, 50, 100, 200]}
              accentColor="#eab308"
              compact
              onChange={next =>
                onChange(prev => ({ ...prev, event: { ...prev.event, coinsBonusPct: next } }))
              }
            />
          </div>

          <fieldset className="space-y-2">
            <legend className="text-xs font-bold text-slate-300">Fontes incluídas no evento</legend>
            <div className="flex flex-wrap gap-2">
              {SOURCE_META.map(src => {
                const checked = config.event.appliesToModes.includes(src.id)
                return (
                  <label
                    key={src.id}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                      checked
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        onChange(prev => {
                          const exists = prev.event.appliesToModes.includes(src.id)
                          const next = exists
                            ? prev.event.appliesToModes.filter(m => m !== src.id)
                            : [...prev.event.appliesToModes, src.id]
                          return {
                            ...prev,
                            event: {
                              ...prev.event,
                              appliesToModes: next.length > 0 ? next : [src.id],
                            },
                          }
                        })
                      }
                      className="accent-amber-400 cursor-pointer"
                    />
                    <span>{src.label}</span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        </section>

        {/* 3. Ajustes Finos por Modo / Origem */}
        <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Gamepad2 size={18} className="text-violet-300" />
              Ajuste Fino por Modo de Jogo &amp; Origem (%)
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Combine com o multiplicador global para incentivar ou equilibrar modos específicos (ex.: valorizar Arena Ao Vivo em sala).
            </p>
          </div>

          <div className="space-y-4">
            {SOURCE_META.map(src => {
              const modeCfg = config.modes[src.id]
              const eff = preview.multipliers[src.id]
              return (
                <div key={src.id} className="rounded-2xl bg-slate-950/55 border border-white/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                        {src.icon}
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-white">{src.label}</span>
                          <span className={`px-2 py-0.5 rounded-full border text-[10px] font-black ${src.gameBadgeClass}`}>
                            {src.gameTag}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">{src.subtitle}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[11px] font-black tabular-nums">
                        XP Final: {eff.xpMultiplier.toFixed(2).replace('.', ',')}× ({eff.xpNetPct >= 0 ? `+${eff.xpNetPct}` : eff.xpNetPct}%)
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/35 text-amber-200 text-[11px] font-black tabular-nums">
                        Moedas Final: {eff.coinsMultiplier.toFixed(2).replace('.', ',')}× ({eff.coinsNetPct >= 0 ? `+${eff.coinsNetPct}` : eff.coinsNetPct}%)
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <PercentageAdjustControl
                      label={`${src.label} — XP (%)`}
                      value={modeCfg.xpAdjustPct}
                      presets={[-50, -25, 0, 25, 50, 100]}
                      accentColor="#22d3ee"
                      compact
                      onChange={next =>
                        onChange(prev => ({
                          ...prev,
                          modes: { ...prev.modes, [src.id]: { ...prev.modes[src.id], xpAdjustPct: next } },
                        }))
                      }
                    />
                    <PercentageAdjustControl
                      label={`${src.label} — Moedas (%)`}
                      value={modeCfg.coinsAdjustPct}
                      presets={[-50, -25, 0, 25, 50, 100]}
                      accentColor="#fbbf24"
                      compact
                      onChange={next =>
                        onChange(prev => ({
                          ...prev,
                          modes: { ...prev.modes, [src.id]: { ...prev.modes[src.id], coinsAdjustPct: next } },
                        }))
                      }
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* 4. Limites Diários, Saldo Inicial & Pódio da Turma */}
        <section className="play-card rounded-3xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-black text-white play-display flex items-center gap-2">
              <Coins size={18} className="text-amber-300" />
              Limites Diários, Saldo Inicial &amp; Pódio Kahoot
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Controle anti-farm do Treino Solo, moedas iniciais do estudante e bônus de pódio para o 2º e 3º lugar em sala.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="play-subcard rounded-2xl p-4 space-y-1.5">
              <label htmlFor="play-first-login-coins" className="text-xs font-black text-white block">
                Moedas no 1º Acesso do Aluno
              </label>
              <p className="text-[11px] text-slate-400">Saldo inicial ao entrar pela primeira vez (padrão: 200).</p>
              <input
                id="play-first-login-coins"
                type="number"
                min={0}
                max={5000}
                value={config.firstLoginCoins}
                onChange={e =>
                  onChange(prev => ({ ...prev, firstLoginCoins: Math.max(0, Math.min(5000, Math.round(Number(e.target.value) || 0))) }))
                }
                className="w-full rounded-xl px-3.5 py-2 text-sm font-black tabular-nums"
              />
            </div>

            <div className="play-subcard rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="play-solo-limit" className="text-xs font-black text-white block">
                  Limite Diário do Treino Solo
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-cyan-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.soloDailyLimit === 0}
                    onChange={e =>
                      onChange(prev => ({ ...prev, soloDailyLimit: e.target.checked ? 0 : 15 }))
                    }
                    className="accent-cyan-400"
                  />
                  <span>Ilimitado</span>
                </label>
              </div>
              <p className="text-[11px] text-slate-400">Partidas Solo por dia com recompensa integral (padrão: 15).</p>
              <input
                id="play-solo-limit"
                type="number"
                min={0}
                max={200}
                disabled={config.soloDailyLimit === 0}
                value={config.soloDailyLimit}
                onChange={e =>
                  onChange(prev => ({ ...prev, soloDailyLimit: Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0))) }))
                }
                className="w-full rounded-xl px-3.5 py-2 text-sm font-black tabular-nums disabled:opacity-50"
              />
            </div>

            <div className="play-subcard rounded-2xl p-4 space-y-1.5">
              <label htmlFor="play-solo-post-xp" className="text-xs font-black text-white block">
                XP Pós-Limite Diário (Solo)
              </label>
              <p className="text-[11px] text-slate-400">XP reduzido ao ultrapassar o limite diário (padrão: 10).</p>
              <input
                id="play-solo-post-xp"
                type="number"
                min={0}
                max={200}
                value={config.soloPostLimitXp}
                onChange={e =>
                  onChange(prev => ({ ...prev, soloPostLimitXp: Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0))) }))
                }
                className="w-full rounded-xl px-3.5 py-2 text-sm font-black tabular-nums"
              />
            </div>

            <div className="play-subcard rounded-2xl p-4 space-y-1.5">
              <label htmlFor="play-solo-post-coins" className="text-xs font-black text-white block">
                Moedas Pós-Limite Diário (Solo)
              </label>
              <p className="text-[11px] text-slate-400">Moedas reduzidas após o limite diário (padrão: 2).</p>
              <input
                id="play-solo-post-coins"
                type="number"
                min={0}
                max={100}
                value={config.soloPostLimitCoins}
                onChange={e =>
                  onChange(prev => ({ ...prev, soloPostLimitCoins: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) }))
                }
                className="w-full rounded-xl px-3.5 py-2 text-sm font-black tabular-nums"
              />
            </div>
          </div>

          {/* Classroom Top 3 Podium */}
          <div className="rounded-2xl bg-slate-950/60 border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-black text-white">Pódio Premiado na Arena Kahoot (Top 3 da Turma)</div>
                <div className="text-[11px] text-slate-400">
                  Define a porcentagem do prêmio do 1º lugar concedida ao 2º e 3º colocados em salas com 3+ alunos.
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.classroomPodiumBonusesEnabled}
                  onChange={e =>
                    onChange(prev => ({ ...prev, classroomPodiumBonusesEnabled: e.target.checked }))
                  }
                  className="accent-violet-400"
                />
                <span>Ativo</span>
              </label>
            </div>

            {config.classroomPodiumBonusesEnabled && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label htmlFor="play-podium-2nd" className="text-[11px] font-bold text-slate-300 block">
                    🥈 2º Lugar (% do 1º)
                  </label>
                  <input
                    id="play-podium-2nd"
                    type="number"
                    min={0}
                    max={100}
                    value={config.classroomPodium2ndPct}
                    onChange={e =>
                      onChange(prev => ({ ...prev, classroomPodium2ndPct: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) }))
                    }
                    className="w-full rounded-xl px-3 py-2 text-xs font-black tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="play-podium-3rd" className="text-[11px] font-bold text-slate-300 block">
                    🥉 3º Lugar (% do 1º)
                  </label>
                  <input
                    id="play-podium-3rd"
                    type="number"
                    min={0}
                    max={100}
                    value={config.classroomPodium3rdPct}
                    onChange={e =>
                      onChange(prev => ({ ...prev, classroomPodium3rdPct: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) }))
                    }
                    className="w-full rounded-xl px-3 py-2 text-xs font-black tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="play-forfeit-xp" className="text-[11px] font-bold text-slate-300 block">
                    XP por Desistência (base)
                  </label>
                  <input
                    id="play-forfeit-xp"
                    type="number"
                    min={0}
                    max={100}
                    value={config.forfeitXp}
                    onChange={e =>
                      onChange(prev => ({ ...prev, forfeitXp: Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))) }))
                    }
                    className="w-full rounded-xl px-3 py-2 text-xs font-black tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Right 4 cols: Live Simulator */}
      <aside className="xl:col-span-4 space-y-4 xl:sticky xl:top-6">
        <div className="play-card rounded-3xl p-5 sm:p-6 space-y-4 border border-violet-400/35">
          <div className="space-y-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-violet-300">
              Simulador em Tempo Real
            </span>
            <h3 className="text-lg font-black text-white play-display">Impacto nas Recompensas</h3>
            <p className="text-xs text-slate-300">
              Compare o ganho padrão vs. o ganho configurado (incluindo evento se ativo agora).
            </p>
          </div>

          <div className="space-y-2.5">
            <div className="play-subcard rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-cyan-200 flex items-center gap-1.5">
                  <Zap size={13} /> Treino Solo (6/8 acertos)
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">XP ganho:</span>
                {formatDeltaBadge(preview.solo.sample6of8.base.xpEarned, preview.solo.sample6of8.current.xpEarned, 'XP')}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Moedas ganhas:</span>
                {formatDeltaBadge(preview.solo.sample6of8.base.coinsEarned, preview.solo.sample6of8.current.coinsEarned, '🪙')}
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
                <span className="text-slate-400">Gabarito 8/8:</span>
                {formatDeltaBadge(preview.solo.samplePerfect8.base.xpEarned, preview.solo.samplePerfect8.current.xpEarned, 'XP')}
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-3.5 space-y-2">
              <div className="text-xs font-black text-rose-200 flex items-center gap-1.5">
                <Swords size={13} /> Duelo 1v1 (Médio 8q, 6 acertos)
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Vitória XP:</span>
                {formatDeltaBadge(preview.duels.base.winXpTotal, preview.duels.current.winXpTotal, 'XP')}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Vitória Moedas:</span>
                {formatDeltaBadge(preview.duels.base.winCoinsTotal, preview.duels.current.winCoinsTotal, '🪙')}
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-3.5 space-y-2">
              <div className="text-xs font-black text-violet-200 flex items-center gap-1.5">
                <Tv size={13} /> Arena Kahoot (Médio 8q)
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">🥇 1º Lugar (6 acertos):</span>
                <span className="text-xs font-black text-white tabular-nums">
                  {preview.live.firstXp} XP • {preview.live.firstCoins} 🪙
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">🥈 2º Lugar (5 acertos):</span>
                <span className="text-xs font-black text-slate-200 tabular-nums">
                  {preview.live.secondXp} XP • {preview.live.secondCoins} 🪙
                </span>
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-3.5 space-y-2">
              <div className="text-xs font-black text-emerald-200 flex items-center gap-1.5">
                <Gamepad2 size={13} /> IMPACTO - Snake (Partida 2 min)
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Vitória XP (3 abates):</span>
                {formatDeltaBadge(preview.snake.baseWinXp, preview.snake.winXp, 'XP')}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Vitória Moedas:</span>
                {formatDeltaBadge(preview.snake.baseWinCoins, preview.snake.winCoins, '🪙')}
              </div>
              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
                <span className="text-slate-400">Participação:</span>
                {formatDeltaBadge(preview.snake.baseParticipationXp, preview.snake.participationXp, 'XP')}
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-3.5 space-y-2">
              <div className="text-xs font-black text-emerald-200 flex items-center gap-1.5">
                <Target size={13} /> Missão Diária &amp; Conquista
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Missão (base {preview.missions.baseSampleXp} XP):</span>
                {formatDeltaBadge(preview.missions.baseSampleXp, preview.missions.currentSampleXp, 'XP')}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Troféu (base {preview.achievements.baseSampleXp} XP):</span>
                {formatDeltaBadge(preview.achievements.baseSampleXp, preview.achievements.currentSampleXp, 'XP')}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Ofensiva 7 dias:</span>
                {formatDeltaBadge(preview.streak.sample7dBase.xp, preview.streak.sample7dCurrent.xp, 'XP')}
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-black text-pink-200 flex items-center gap-1.5">
                  <ShoppingBag size={13} /> Lojas (Capivaras &amp; Snake)
                </div>
                {onOpenShopTab && (
                  <button
                    type="button"
                    onClick={onOpenShopTab}
                    className="text-[11px] font-black text-cyan-300 hover:text-cyan-200 underline cursor-pointer"
                  >
                    Gerenciar itens →
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Capivaras (item 200 🪙):</span>
                {formatDeltaBadge(preview.shop.baseSamplePrice, preview.shop.currentSamplePrice, '🪙')}
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Garagem Snake (item 200 🪙):</span>
                {formatDeltaBadge(preview.snakeShop.baseSamplePrice, preview.snakeShop.currentSamplePrice, '🪙')}
              </div>
              <div className="text-[11px] text-slate-400">
                Capivaras: <strong className="text-white">{formatAdjustmentLabel(config.shopPriceAdjustPct)}</strong> • Snake: <strong className="text-white">{formatAdjustmentLabel(config.rules.snakeShopPriceAdjustPct)}</strong>
              </div>
            </div>

            <div className="play-subcard rounded-2xl p-3.5 space-y-1.5">
              <div className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                <Gift size={13} /> Caixas de Recompensa
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Sorteio em qualquer partida:</span>
                <span className="text-xs font-black text-white tabular-nums">
                  {config.rewardCrateChancePct ?? DEFAULT_CRATE_DROP_CHANCE_PCT}%
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Itens de Avatar:</span>
                <span className={`text-xs font-black ${config.rewardCrateIncludeAvatarItems !== false ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {config.rewardCrateIncludeAvatarItems !== false ? 'Incluídos' : 'Ocultos'}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">Personalização Snake:</span>
                <span className={`text-xs font-black ${config.rewardCrateIncludeSnakeItems !== false ? 'text-emerald-300' : 'text-slate-400'}`}>
                  {config.rewardCrateIncludeSnakeItems !== false ? 'Incluída' : 'Oculta'}
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                Aplica-se a Treino Solo, Duelos 1v1, Arena Ao Vivo, Snake e Impacto - Geo.
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-cyan-500/10 border border-cyan-400/25 p-3 text-[11px] text-cyan-100 leading-relaxed">
            Os ajustes passam a valer imediatamente após clicar em <strong>Salvar Alterações</strong> para todos os estudantes em tempo real.
          </div>
        </div>
      </aside>
    </div>
  )
}

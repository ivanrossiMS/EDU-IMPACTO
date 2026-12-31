'use client'

import React, { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Crown, RotateCcw, ShieldCheck, Target, Compass } from 'lucide-react'
import {
  DEFAULT_GEO_CAREER_CONFIG,
  GEO_CAREER_ERA_META,
  GEO_CAREER_PRESETS,
  GEOGUESS_RANKS,
  getEffectiveGeoRanks,
  type GeoCareerDifficultyPreset,
  type GeoCareerProgressionConfig,
} from '@/lib/impacto-play/geoguess/types'
import {
  MAX_MISSION_DIFFICULTY_ADJUST_PCT,
  MIN_MISSION_DIFFICULTY_ADJUST_PCT,
  type ImpactoPlayConfig,
} from '@/lib/impacto-play/playConfig'
import { PercentageAdjustControl } from './PercentageAdjustControl'

interface GeoCareerAndMissionsConfigSectionProps {
  config: ImpactoPlayConfig
  onChange: (updater: (prev: ImpactoPlayConfig) => ImpactoPlayConfig) => void
}

const PRESET_ORDER: Array<Exclude<GeoCareerDifficultyPreset, 'personalizado'>> = [
  'padrao',
  'dificil',
  'extremo',
  'lendario',
]

function formatReqSummary(r: ReturnType<typeof getEffectiveGeoRanks>[number], requireMilestones: boolean) {
  if (!requireMilestones || r.level === 1) return 'Somente Geo XP'
  const parts: string[] = []
  if (r.minCountries) parts.push(`${r.minCountries} países`)
  if (r.minContinents) parts.push(`${r.minContinents} cont.`)
  if (r.minPerfectGuesses) parts.push(`${r.minPerfectGuesses} Perf.`)
  if (r.minMedals) {
    const label =
      r.minMedals.tier === 'platinum'
        ? 'Platina'
        : r.minMedals.tier === 'gold'
          ? 'Ouro+'
          : r.minMedals.tier === 'silver'
            ? 'Prata+'
            : 'Bronze+'
    parts.push(`${r.minMedals.count} ${label}`)
  }
  return parts.length > 0 ? parts.join(' • ') : 'Somente Geo XP'
}

export const GeoCareerAndMissionsConfigSection: React.FC<GeoCareerAndMissionsConfigSectionProps> = ({
  config,
  onChange,
}) => {
  const [showRankTable, setShowRankTable] = useState(false)
  const career: GeoCareerProgressionConfig = config.rules.geoguessCareer || DEFAULT_GEO_CAREER_CONFIG
  const missionDiffPct = Number(config.rules.missionDifficultyAdjustPct ?? 0)

  const effectiveRanks = useMemo(() => getEffectiveGeoRanks(career), [career])

  const avgGeoXpPerMatch = useMemo(() => {
    const factor = Math.max(0.1, (100 + career.geoXpGainAdjustPct) / 100)
    // Estimativa realista de partida média (~14.000 pts, 1 perfect, sem vitória garantida)
    return Math.max(15, Math.round(158 * factor))
  }, [career.geoXpGainAdjustPct])

  const updateCareer = (patch: Partial<GeoCareerProgressionConfig>, markCustom = true) => {
    onChange(prev => {
      const current = prev.rules.geoguessCareer || DEFAULT_GEO_CAREER_CONFIG
      const next: GeoCareerProgressionConfig = {
        ...current,
        ...patch,
        preset: markCustom ? 'personalizado' : patch.preset || current.preset,
      }
      return {
        ...prev,
        rules: {
          ...prev.rules,
          geoguessCareer: next,
        },
      }
    })
  }

  const applyPreset = (presetId: Exclude<GeoCareerDifficultyPreset, 'personalizado'>) => {
    const p = GEO_CAREER_PRESETS[presetId]
    updateCareer(
      {
        preset: presetId,
        xpScalePct: p.xpScalePct,
        geoXpGainAdjustPct: p.geoXpGainAdjustPct,
        requireMilestones: p.requireMilestones,
        milestoneScalePct: p.milestoneScalePct,
        customRankMinXp: {},
      },
      false
    )
  }

  const setCustomRankXp = (level: number, rawValue: string) => {
    const cleaned = rawValue.replace(/[^\d]/g, '')
    onChange(prev => {
      const current = prev.rules.geoguessCareer || DEFAULT_GEO_CAREER_CONFIG
      const nextCustom = { ...(current.customRankMinXp || {}) }
      if (!cleaned) {
        delete nextCustom[String(level)]
      } else {
        const parsed = Math.min(2_000_000, Math.max(50, Number(cleaned)))
        if (Number.isFinite(parsed)) nextCustom[String(level)] = Math.round(parsed)
      }
      return {
        ...prev,
        rules: {
          ...prev.rules,
          geoguessCareer: {
            ...current,
            preset: 'personalizado',
            customRankMinXp: nextCustom,
          },
        },
      }
    })
  }

  const customCount = Object.keys(career.customRankMinXp || {}).length
  const sampleLevels = [2, 6, 9, 12]

  return (
    <section
      id="geo-career-config"
      className="play-card rounded-3xl p-5 sm:p-6 border border-violet-400/35 space-y-5 scroll-mt-24"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-black text-white play-display flex items-center gap-2">
            <Crown size={18} className="text-amber-300" />
            Carreira de Explorador (Geo) &amp; Dificuldade das Missões
          </h2>
          <p className="text-xs text-slate-300 max-w-2xl">
            Ajuste o quão difícil é subir pelas <strong className="text-white">12 patentes do Passaporte Geo</strong> e
            escale as metas numéricas de todas as missões do Impacto Play (Quiz, Snake e Geo).
          </p>
        </div>

        <span className="px-3 py-1 rounded-full bg-violet-500/20 border border-violet-400/40 text-violet-100 text-[11px] font-black uppercase tracking-wider">
          Preset:{' '}
          {career.preset === 'personalizado'
            ? '⚙️ Personalizado'
            : `${GEO_CAREER_PRESETS[career.preset].emoji} ${GEO_CAREER_PRESETS[career.preset].label}`}
        </span>
      </div>

      {/* Presets */}
      <div className="space-y-2">
        <div className="text-xs font-black text-slate-200">
          Presets Rápidos de Dificuldade da Carreira Geo
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {PRESET_ORDER.map(id => {
            const p = GEO_CAREER_PRESETS[id]
            const active = career.preset === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                onClick={() => applyPreset(id)}
                className={`text-left rounded-2xl p-3.5 border transition cursor-pointer space-y-1.5 ${
                  active
                    ? 'bg-violet-500/22 border-violet-300 shadow-[0_0_24px_rgba(139,92,246,0.22)]'
                    : 'bg-slate-950/75 border-white/10 hover:border-white/25 hover:bg-slate-900/75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white inline-flex items-center gap-1.5">
                    <span>{p.emoji}</span>
                    <span>{p.label}</span>
                  </span>
                  {active && (
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[9px] font-black uppercase">
                      Ativo
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">{p.description}</p>
                <div className="text-[10px] font-bold text-cyan-200 tabular-nums">
                  Patentes {p.xpScalePct >= 0 ? `+${p.xpScalePct}%` : `${p.xpScalePct}%`} • Ganho{' '}
                  {p.geoXpGainAdjustPct >= 0 ? `+${p.geoXpGainAdjustPct}%` : `${p.geoXpGainAdjustPct}%`} • Reqs{' '}
                  {p.milestoneScalePct >= 0 ? `+${p.milestoneScalePct}%` : `${p.milestoneScalePct}%`}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Percentage Sliders */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <PercentageAdjustControl
          label="Escala de Geo XP das Patentes (%)"
          description="Multiplica o Geo XP necessário para subir do NVL 02 ao NVL 12 (ex.: +100% dobra a meta)."
          value={career.xpScalePct}
          min={-50}
          max={300}
          presets={[-40, -20, 0, 50, 100, 150, 200]}
          accentColor="#a855f7"
          compact
          onChange={next => updateCareer({ xpScalePct: next })}
        />

        <PercentageAdjustControl
          label="Ganho de Geo XP por Partida (%)"
          description="Reduza (-30%) para tornar a evolução mais lenta ou aumente (+50%) em semanas especiais."
          value={career.geoXpGainAdjustPct}
          min={-80}
          max={200}
          presets={[-50, -35, -20, 0, 25, 50, 100]}
          accentColor="#22d3ee"
          compact
          onChange={next => updateCareer({ geoXpGainAdjustPct: next })}
        />

        <PercentageAdjustControl
          label="Escala dos Requisitos de Maestria (%)"
          description="Escala países carimbados, continentes dominados, Perfect Guesses e medalhas Solo exigidos."
          value={career.milestoneScalePct}
          min={-50}
          max={200}
          presets={[-35, -20, 0, 30, 60, 100]}
          accentColor="#f59e0b"
          compact
          onChange={next => updateCareer({ milestoneScalePct: next })}
        />

        <PercentageAdjustControl
          label="Dificuldade das Missões — Metas (%)"
          description="Escala a quantidade exigida em todas as missões (Quiz, Snake e Geo). Metas de valor 1 permanecem 1."
          value={missionDiffPct}
          min={MIN_MISSION_DIFFICULTY_ADJUST_PCT}
          max={MAX_MISSION_DIFFICULTY_ADJUST_PCT}
          presets={[-30, -15, 0, 25, 50, 100, 150]}
          accentColor="#34d399"
          compact
          onChange={next =>
            onChange(prev => ({
              ...prev,
              rules: {
                ...prev.rules,
                missionDifficultyAdjustPct: next,
              },
            }))
          }
        />
      </div>

      {/* Toggles */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <label className="flex items-start gap-3 rounded-2xl bg-slate-950/75 border border-white/10 hover:border-amber-400/35 p-3.5 cursor-pointer transition">
          <input
            type="checkbox"
            checked={career.requireMilestones}
            onChange={e => updateCareer({ requireMilestones: e.target.checked })}
            className="mt-0.5 w-4 h-4 accent-amber-400 cursor-pointer shrink-0"
          />
          <div>
            <div className="font-black text-white flex items-center gap-1.5">
              <ShieldCheck size={14} className="text-amber-300" />
              Exigir Requisitos de Maestria por Patente
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              Quando ativo, acumular Geo XP sozinho não basta: o aluno precisa também carimbar países, dominar continentes, acertar Perfects e conquistar medalhas Solo.
            </p>
          </div>
        </label>

        <label className="flex items-start gap-3 rounded-2xl bg-slate-950/75 border border-white/10 hover:border-emerald-400/35 p-3.5 cursor-pointer transition">
          <input
            type="checkbox"
            checked={career.rankUpRewardsEnabled}
            onChange={e => updateCareer({ rankUpRewardsEnabled: e.target.checked })}
            className="mt-0.5 w-4 h-4 accent-emerald-400 cursor-pointer shrink-0"
          />
          <div>
            <div className="font-black text-white flex items-center gap-1.5">
              <Target size={14} className="text-emerald-300" />
              Bônus Único de XP &amp; Moedas ao Subir de Patente
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              Concede automaticamente recompensas exclusivas (de +80 XP/+35 🪙 no NVL 02 até +2.500 XP/+1.100 🪙 no NVL 12), uma única vez por patente.
            </p>
          </div>
        </label>
      </div>

      {/* Live Preview: Estimated matches to reach key ranks */}
      <div className="rounded-2xl bg-slate-950/75 border border-cyan-400/25 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-black text-cyan-200 inline-flex items-center gap-1.5">
            <Compass size={14} /> Prévia Realista (~{avgGeoXpPerMatch} Geo XP por partida média)
          </span>
          <span className="text-[11px] text-slate-400 font-semibold">
            Meta de missão exemplo (base 10):{' '}
            <strong className="text-emerald-300 tabular-nums">
              {Math.max(2, Math.round((10 * (100 + missionDiffPct)) / 100))}
            </strong>
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {sampleLevels.map(lvl => {
            const r = effectiveRanks.find(item => item.level === lvl)
            if (!r) return null
            const estMatches = Math.max(1, Math.ceil(r.minXp / Math.max(1, avgGeoXpPerMatch)))
            return (
              <div
                key={lvl}
                className="rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-1"
              >
                <div className="text-[10px] font-black text-slate-400 uppercase tabular-nums">
                  NVL {String(lvl).padStart(2, '0')} · {r.emoji}
                </div>
                <div className="text-xs font-black text-white truncate">{r.title}</div>
                <div className="text-xs font-black text-amber-300 tabular-nums">
                  {r.minXp.toLocaleString('pt-BR')} Geo XP
                </div>
                <div className="text-[10px] font-bold text-cyan-200 tabular-nums">
                  ≈ {estMatches.toLocaleString('pt-BR')} partidas
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Expandable Fine-Tuning Table (NVL 01..12) */}
      <div className="rounded-2xl bg-slate-950/60 border border-white/10 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            aria-expanded={showRankTable}
            onClick={() => setShowRankTable(prev => !prev)}
            className="flex-1 text-left flex items-center gap-2 text-xs font-black text-white cursor-pointer"
          >
            {showRankTable ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            <span>Ajuste Fino Individual por Patente (NVL 01–12)</span>
            {customCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-black">
                {customCount} personalizada{customCount === 1 ? '' : 's'}
              </span>
            )}
          </button>

          {customCount > 0 && (
            <button
              type="button"
              onClick={() => updateCareer({ customRankMinXp: {} })}
              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/12 border border-white/12 text-[10px] font-black text-slate-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw size={11} /> Limpar overrides
            </button>
          )}
        </div>

        {showRankTable && (
          <div className="border-t border-white/10 overflow-x-auto">
            <table className="w-full text-left text-[11px] min-w-[640px]">
              <thead className="bg-black/40 text-slate-400 uppercase text-[10px] font-black">
                <tr>
                  <th className="px-4 py-2.5">Patente</th>
                  <th className="px-3 py-2.5">Era</th>
                  <th className="px-3 py-2.5">XP Base</th>
                  <th className="px-3 py-2.5">XP Efetivo / Override</th>
                  <th className="px-3 py-2.5">Requisitos Extras</th>
                  <th className="px-4 py-2.5 text-right">Bônus Promoção</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {effectiveRanks.map(r => {
                  const baseRank = GEOGUESS_RANKS.find(b => b.level === r.level)!
                  const eraMeta = GEO_CAREER_ERA_META[r.era]
                  const overrideVal = career.customRankMinXp?.[String(r.level)]
                  return (
                    <tr key={r.level} className="hover:bg-white/[0.025]">
                      <td className="px-4 py-2.5 font-black text-white whitespace-nowrap">
                        <span className="text-slate-400 mr-1.5 tabular-nums">
                          NVL {String(r.level).padStart(2, '0')}
                        </span>
                        {r.emoji} {r.title}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full border text-[9px] font-black uppercase ${eraMeta.badgeClass}`}>
                          {eraMeta.label}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-slate-400 tabular-nums">
                        {baseRank.minXp.toLocaleString('pt-BR')} XP
                      </td>
                      <td className="px-3 py-2.5">
                        {r.level === 1 ? (
                          <span className="text-slate-500 font-bold">0 XP (fixo)</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={50}
                              max={2000000}
                              step={100}
                              placeholder={String(r.minXp)}
                              value={overrideVal ?? ''}
                              onChange={e => setCustomRankXp(r.level, e.target.value)}
                              aria-label={`Geo XP mínimo personalizado para NVL ${r.level}`}
                              className="w-28 rounded-lg px-2 py-1 text-xs font-black tabular-nums bg-slate-900 border border-white/15 focus:border-violet-400 focus:outline-none"
                            />
                            <span className="text-[10px] font-bold text-cyan-200 tabular-nums">
                              = {r.minXp.toLocaleString('pt-BR')}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">
                        {formatReqSummary(r, career.requireMilestones)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-amber-200 tabular-nums whitespace-nowrap">
                        {r.level === 1
                          ? '—'
                          : `+${r.rewardXp.toLocaleString('pt-BR')} XP · +${r.rewardCoins.toLocaleString('pt-BR')} 🪙`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  )
}

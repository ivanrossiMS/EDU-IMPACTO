'use client'

import React, { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Loader2, Sparkles, X, Zap } from 'lucide-react'
import {
  GEOGUESS_POWERS,
  type GeoEventId,
  type GeoPowerDefinition,
  type GeoPowerId,
  type GeoPowerResultPayload,
} from '@/lib/impacto-play/geoguess/types'
import {
  getGeoPowerDynamicDescription,
  normalizeGeoPowerEffects,
  type GeoPowerEffectsConfig,
} from '@/lib/impacto-play/geoguess/geoEffectsConfig'

interface GeoPowersBarProps {
  energy: number
  maxEnergy?: number
  powerEffects?: GeoPowerEffectsConfig
  allowedPowers: GeoPowerId[]
  usedCounts: Record<string, number>
  activePowers: Record<string, GeoPowerResultPayload>
  loadingPowerId: GeoPowerId | null
  disabled?: boolean
  floating?: boolean
  hasPin?: boolean
  isGlobalRace?: boolean
  activeEventId?: GeoEventId | null
  onActivate: (powerId: GeoPowerId) => void
}

type PowerCategory = 'all' | 'mapa' | 'pistas' | 'taticos'

const POWER_CATEGORY_MAP: Record<GeoPowerId, Exclude<PowerCategory, 'all'>> = {
  radar_continental: 'mapa',
  bussola_magica: 'mapa',
  distancia_fantasma: 'mapa',
  raio_geografico: 'mapa',
  palpite_duplo: 'mapa',
  detector_clima: 'pistas',
  dna_geografico: 'pistas',
  detetive_transito: 'pistas',
  rastreador_solar: 'pistas',
  passaporte_secreto: 'pistas',
  visao_historica: 'pistas',
  tempo_extra: 'taticos',
}

const CATEGORY_TABS: Array<{ id: PowerCategory; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'mapa', label: 'Mapa' },
  { id: 'pistas', label: 'Pistas' },
  { id: 'taticos', label: 'Táticos' },
]

const RARITY_STYLE: Record<string, { border: string; badge: string; label: string }> = {
  common: {
    border: 'border-slate-500/45 hover:border-slate-300/70',
    badge: 'bg-slate-500/20 text-slate-200',
    label: 'Comum',
  },
  rare: {
    border: 'border-sky-400/50 hover:border-sky-300',
    badge: 'bg-sky-500/20 text-sky-200',
    label: 'Raro',
  },
  epic: {
    border: 'border-violet-400/60 hover:border-violet-300',
    badge: 'bg-violet-500/25 text-violet-200',
    label: 'Épico',
  },
  legendary: {
    border: 'border-amber-400/80 hover:border-yellow-200 shadow-[0_0_20px_rgba(250,204,21,0.22)]',
    badge: 'bg-amber-400/25 text-amber-100',
    label: 'Lendário',
  },
}

const MAX_ENERGY = 8

export const GeoPowersBar: React.FC<GeoPowersBarProps> = ({
  energy,
  maxEnergy,
  powerEffects,
  allowedPowers,
  usedCounts,
  activePowers,
  loadingPowerId,
  disabled = false,
  floating = false,
  hasPin = true,
  isGlobalRace = false,
  activeEventId = null,
  onActivate,
}) => {
  const [open, setOpen] = useState(false)
  const [cat, setCat] = useState<PowerCategory>('all')
  const [hoveredPower, setHoveredPower] = useState<GeoPowerDefinition | null>(null)
  const normPowerEffects = useMemo(() => normalizeGeoPowerEffects(powerEffects), [powerEffects])
  const effectiveMaxEnergy = maxEnergy ?? normPowerEffects.maxEnergy

  const list = useMemo(() => {
    const ids = Array.isArray(allowedPowers) ? allowedPowers : []
    return ids
      .map(id => GEOGUESS_POWERS[id])
      .filter(Boolean)
      .filter(p => (cat === 'all' ? true : POWER_CATEGORY_MAP[p.id] === cat))
  }, [allowedPowers, cat])

  const revealedClues = Object.values(activePowers || {})

  const getDisableReason = (p: GeoPowerDefinition): string | null => {
    const used = Number(usedCounts?.[p.id] || 0)
    if (activePowers?.[p.id]) return 'Ativo'
    if (used >= p.maxPerMatch) return 'Esgotado'
    if (isGlobalRace && p.id === 'tempo_extra') return 'Indisponível'
    if (p.id === 'radar_continental' && activeEventId === 'expedicao_continental') return 'Já revelado'
    if ((p.id === 'bussola_magica' || p.id === 'distancia_fantasma') && !hasPin) return 'Marque 1 pin'
    if (energy < p.energyCost) return `Faltam ${p.energyCost - energy}⚡`
    return null
  }

  if (floating) {
    return (
      <div className="relative">
        <AnimatePresence>
          {open && (
            <>
              {/* Mobile Backdrop */}
              <motion.div
                key="powers-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px] sm:hidden"
                aria-hidden="true"
              />

              <motion.div
                key="powers-sheet"
                initial={{ opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.97 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="fixed inset-x-2.5 bottom-[max(0.75rem,env(safe-area-inset-bottom,0px))] max-h-[75dvh] flex flex-col sm:block sm:max-h-none sm:inset-x-auto sm:absolute sm:bottom-full sm:left-0 sm:mb-2.5 w-auto sm:w-[420px] sm:max-w-[calc(100vw-24px)] rounded-3xl bg-slate-950/98 sm:bg-slate-950/96 border border-cyan-400/40 p-3.5 shadow-[0_24px_64px_rgba(0,0,0,0.8),0_0_32px_rgba(34,211,238,0.16)] backdrop-blur-2xl space-y-3 z-50 sm:z-40"
              >
                {/* Header + Segmented Energy Bar */}
                <div className="space-y-2 shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black text-white">
                      <Sparkles size={14} className="text-amber-300" />
                      <span>Arsenal Tático</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-[10px] text-amber-200 tabular-nums">
                        {energy}/{effectiveMaxEnergy} ⚡
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      className="w-9 h-9 sm:w-6 sm:h-6 rounded-xl sm:rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer text-slate-200"
                      aria-label="Fechar poderes"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {/* Segmented Energy Cells */}
                  <div className="flex items-center gap-1">
                    {Array.from({ length: Math.max(1, effectiveMaxEnergy) }).map((_, idx) => {
                      const filled = idx < energy
                      return (
                        <div
                          key={idx}
                          className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                            filled
                              ? 'bg-gradient-to-r from-amber-300 to-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.75)]'
                              : 'bg-white/10'
                          }`}
                        />
                      )
                    })}
                    <span className="text-[9px] font-bold text-slate-400 pl-1 whitespace-nowrap">
                      +{normPowerEffects.energyPerRound}⚡/rodada
                    </span>
                  </div>
                </div>

                {/* Category Filters */}
                <div className="flex items-center gap-1.5 sm:gap-1 overflow-x-auto no-scrollbar shrink-0">
                  {CATEGORY_TABS.map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCat(tab.id)}
                      className={`px-3 sm:px-2.5 py-1.5 sm:py-1 min-h-[34px] sm:min-h-0 rounded-xl text-[11px] sm:text-[10px] font-black transition cursor-pointer whitespace-nowrap ${
                        cat === tab.id
                          ? 'bg-cyan-500/30 border border-cyan-300/70 text-white'
                          : 'bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Powers Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 flex-1 min-h-0 sm:max-h-[250px] overflow-y-auto overscroll-contain pr-0.5">
                  {list.map(p => {
                    const used = Number(usedCounts?.[p.id] || 0)
                    const remainingUses = Math.max(0, p.maxPerMatch - used)
                    const alreadyActive = Boolean(activePowers?.[p.id])
                    const reason = getDisableReason(p)
                    const isBusy = loadingPowerId === p.id
                    const isDisabled = disabled || Boolean(reason) || Boolean(loadingPowerId)
                    const rStyle = RARITY_STYLE[p.rarity] || RARITY_STYLE.common

                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={isDisabled}
                        onMouseEnter={() => setHoveredPower(p)}
                        onFocus={() => setHoveredPower(p)}
                        onMouseLeave={() => setHoveredPower(null)}
                        onClick={() => {
                          onActivate(p.id)
                          setOpen(false)
                        }}
                        title={`${p.name} (${p.energyCost}⚡) — ${getGeoPowerDynamicDescription(p.id, normPowerEffects)}`}
                        className={`relative px-2.5 py-2.5 min-h-[76px] sm:min-h-0 rounded-2xl border transition-all flex flex-col justify-between gap-1 text-left overflow-hidden ${
                          alreadyActive
                            ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-100'
                            : isDisabled
                              ? 'bg-slate-900/55 border-white/10 text-slate-500 cursor-not-allowed opacity-65'
                              : `bg-slate-900/95 hover:bg-slate-800/95 text-white cursor-pointer hover:-translate-y-0.5 ${rStyle.border}`
                        }`}
                      >
                        {p.rarity === 'legendary' && !isDisabled && (
                          <span
                            aria-hidden="true"
                            className="geo-hologram-foil pointer-events-none absolute inset-0 opacity-25"
                            style={{
                              backgroundImage:
                                'linear-gradient(125deg, transparent 20%, rgba(250,204,21,0.55) 50%, transparent 80%)',
                            }}
                          />
                        )}

                        <div className="relative z-10 flex items-center justify-between gap-1 w-full">
                          {isBusy ? (
                            <Loader2 size={15} className="animate-spin text-cyan-300 shrink-0" />
                          ) : (
                            <span className="text-base leading-none shrink-0">{p.emoji}</span>
                          )}
                          <span className="text-[10px] sm:text-[9px] font-black text-amber-300 tabular-nums shrink-0">
                            {alreadyActive ? '✓' : `${p.energyCost}⚡`}
                          </span>
                        </div>

                        <div className="relative z-10 min-w-0 leading-tight space-y-0.5">
                          <div className="text-[11px] sm:text-[10px] font-black truncate">{p.shortName}</div>
                          <p className="sm:hidden text-[9px] text-slate-300/90 leading-snug line-clamp-2">
                            {getGeoPowerDynamicDescription(p.id, normPowerEffects)}
                          </p>
                          <div className="flex items-center justify-between gap-1 pt-0.5">
                            <span
                              className={`text-[8px] font-black uppercase tracking-wide ${
                                alreadyActive
                                  ? 'text-emerald-300'
                                  : reason
                                    ? 'text-rose-300/90'
                                    : 'text-slate-400'
                              }`}
                            >
                              {reason || `${remainingUses}/${p.maxPerMatch}`}
                            </span>
                            {!reason && (
                              <span className={`px-1 rounded text-[7px] font-black ${rStyle.badge}`}>
                                {rStyle.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>

                {/* Instant description footer */}
                <div className="hidden sm:flex rounded-2xl bg-slate-900/90 border border-white/10 px-3 py-2 min-h-[46px] items-center gap-2 shrink-0">
                  {hoveredPower ? (
                    <>
                      <span className="text-lg shrink-0">{hoveredPower.emoji}</span>
                      <div className="min-w-0">
                        <div className="text-[10px] font-black text-white leading-tight">
                          {hoveredPower.name} ·{' '}
                          <span style={{ color: hoveredPower.color }}>
                            {hoveredPower.type === 'passive' ? 'Passivo' : 'Ativo'}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-300 leading-snug line-clamp-2">
                          {getGeoPowerDynamicDescription(hoveredPower.id, normPowerEffects)}
                        </p>
                      </div>
                    </>
                  ) : (
                    <p className="text-[10px] text-slate-400 font-semibold leading-snug">
                      Passe o mouse em um poder para ver o efeito tático. Use sua energia com estratégia!
                    </p>
                  )}
                </div>
                <p className="sm:hidden text-center text-[10px] text-slate-400 font-semibold shrink-0">
                  Toque em um poder para ativar agora
                </p>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!disabled) setOpen(v => !v)
          }}
          className={`play-power-sheen min-h-[44px] sm:min-h-[40px] px-3.5 py-2 rounded-2xl border backdrop-blur-md shadow-xl flex items-center gap-2 text-xs font-black transition disabled:opacity-50 disabled:cursor-not-allowed ${
            disabled
              ? 'bg-slate-950/75 border-white/15 text-slate-400'
              : loadingPowerId
                ? 'bg-cyan-500/30 border-cyan-300 text-cyan-50 shadow-[0_0_24px_rgba(34,211,238,0.4)] cursor-pointer'
                : open
                  ? 'bg-cyan-500/35 border-cyan-300 text-white shadow-[0_0_24px_rgba(34,211,238,0.35)] cursor-pointer'
                  : 'bg-slate-950/90 hover:bg-slate-900 border-amber-400/50 text-white cursor-pointer'
          }`}
        >
          {loadingPowerId ? (
            <>
              <Loader2 size={14} className="animate-spin text-cyan-300 shrink-0" />
              <span>Ativando {GEOGUESS_POWERS[loadingPowerId]?.shortName || 'poder'}...</span>
            </>
          ) : (
            <>
              <Zap size={14} className="text-amber-300 fill-amber-300" />
              <span className="tabular-nums text-amber-200">{energy}</span>
              <span>Poderes</span>
              {revealedClues.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/30 border border-emerald-400/50 text-[10px] text-emerald-200 tabular-nums">
                  {revealedClues.length}
                </span>
              )}
            </>
          )}
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      {/* Energy & horizontal power dock */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <div className="shrink-0 px-3 py-2 rounded-2xl bg-slate-950/90 border border-amber-400/45 flex items-center gap-1.5 shadow-lg">
          <Zap size={14} className="text-amber-300 fill-amber-300" />
          <span className="text-xs font-black text-amber-200 tabular-nums">{energy}</span>
        </div>

        {list.map(p => {
          const alreadyActive = Boolean(activePowers?.[p.id])
          const reason = getDisableReason(p)
          const isBusy = loadingPowerId === p.id
          const isDisabled = disabled || Boolean(reason) || Boolean(loadingPowerId)
          const rStyle = RARITY_STYLE[p.rarity] || RARITY_STYLE.common

          return (
            <button
              key={p.id}
              type="button"
              disabled={isDisabled}
              onClick={() => onActivate(p.id)}
              title={`${p.name} (${p.energyCost}⚡) — ${p.description}`}
              className={`shrink-0 px-2.5 py-1.5 rounded-2xl border transition-all flex items-center gap-1.5 text-left ${
                alreadyActive
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                  : isDisabled
                    ? 'bg-slate-950/60 border-white/10 text-slate-500 cursor-not-allowed opacity-60'
                    : `bg-slate-900/90 hover:bg-slate-800 text-white cursor-pointer hover:-translate-y-0.5 ${rStyle.border}`
              }`}
            >
              {isBusy ? (
                <Loader2 size={14} className="animate-spin text-cyan-300" />
              ) : (
                <span className="text-sm leading-none">{p.emoji}</span>
              )}
              <div className="leading-tight">
                <div className="text-[10px] font-black whitespace-nowrap">{p.shortName}</div>
                <div className="text-[9px] font-bold text-amber-300/90 tabular-nums">
                  {alreadyActive ? 'Ativo' : reason || `${p.energyCost}⚡`}
                </div>
              </div>
            </button>
          )
        })}
      </div>

      {/* Revealed tactical clues strip */}
      {revealedClues.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {revealedClues.map((clue, idx) => (
            <div
              key={`${clue.powerId}-${idx}`}
              className="px-2.5 py-1.5 rounded-xl bg-slate-950/88 border border-cyan-400/35 text-[11px] font-bold text-cyan-100 leading-snug max-w-full"
            >
              <span className="mr-1">{GEOGUESS_POWERS[clue.powerId]?.emoji}</span>
              {clue.message}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

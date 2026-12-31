'use client'

import React, { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Compass, Lock, Play, Shield, Sparkles, Zap } from 'lucide-react'
import {
  ALL_GEOGUESS_EVENT_IDS,
  ALL_GEOGUESS_POWER_IDS,
  GEOGUESS_EVENTS,
  GEOGUESS_POWERS,
  type GeoEventDefinition,
  type GeoEventId,
  type GeoPowerDefinition,
  type GeoPowerId,
  type GeoRarity,
} from '@/lib/impacto-play/geoguess/types'
import {
  getGeoEventDynamicDescription,
  getGeoPowerDynamicDescription,
  normalizeGeoPowerEffects,
  type GeoEventEffectsConfig,
  type GeoPowerEffectsConfig,
} from '@/lib/impacto-play/geoguess/geoEffectsConfig'
import { geoSfx } from '@/lib/impacto-play/geoguess/soundEngine'
import {
  GeoEventIntroSplash,
  GeoPowerActivationCinematic,
  type GeoPowerActivationFXState,
} from './GeoPowerEventFX'

interface GeoPowersEventsShowcaseProps {
  powersEnabled?: boolean
  eventsEnabled?: boolean
  allowedPowers?: GeoPowerId[]
  allowedEvents?: GeoEventId[]
  isStaff?: boolean
  eventEffects?: GeoEventEffectsConfig
  powerEffects?: GeoPowerEffectsConfig
}

type CategoryFilter = 'all' | 'mapa' | 'pistas' | 'taticos'
type RarityFilter = 'all' | GeoRarity

const POWER_CATEGORY: Record<GeoPowerId, Exclude<CategoryFilter, 'all'>> = {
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

const CATEGORY_LABEL: Record<Exclude<CategoryFilter, 'all'>, string> = {
  mapa: 'Mapa',
  pistas: 'Pistas',
  taticos: 'Táticos',
}

const RARITY_META: Record<
  GeoRarity,
  {
    label: string
    border: string
    badge: string
    cardBg: string
    glow: string
  }
> = {
  common: {
    label: 'Comum',
    border: 'border-slate-500/35 hover:border-slate-300/65',
    badge: 'bg-slate-500/20 border-slate-400/35 text-slate-200',
    cardBg: 'from-slate-800/60 via-slate-900/90 to-slate-950/95',
    glow: 'rgba(148,163,184,0.2)',
  },
  rare: {
    label: 'Raro',
    border: 'border-sky-400/45 hover:border-sky-300/85',
    badge: 'bg-sky-500/20 border-sky-300/45 text-sky-200',
    cardBg: 'from-sky-900/45 via-slate-900/90 to-slate-950/95',
    glow: 'rgba(56,189,248,0.28)',
  },
  epic: {
    label: 'Épico',
    border: 'border-violet-400/55 hover:border-violet-300/90',
    badge: 'bg-violet-500/25 border-violet-300/55 text-violet-200',
    cardBg: 'from-violet-900/50 via-slate-900/90 to-slate-950/95',
    glow: 'rgba(167,139,250,0.36)',
  },
  legendary: {
    label: 'Lendário',
    border: 'border-amber-400/80 hover:border-yellow-200',
    badge: 'bg-amber-400/25 border-yellow-300/70 text-amber-100',
    cardBg: 'from-amber-700/35 via-yellow-950/40 to-slate-950/95',
    glow: 'rgba(250,204,21,0.45)',
  },
}

const EVENT_CARD_STYLE: Record<GeoEventId, { bg: string; border: string; accent: string; tags: string[] }> = {
  misterio_noturno: {
    bg: 'from-indigo-950/95 via-slate-950 to-black',
    border: 'border-indigo-400/55 hover:border-indigo-300',
    accent: '#a5b4fc',
    tags: ['Filtro Tela Toda', 'Escuridão Intensa'],
  },
  sem_fronteiras: {
    bg: 'from-cyan-950/85 via-slate-900/90 to-slate-950',
    border: 'border-cyan-400/50 hover:border-cyan-300',
    accent: '#22d3ee',
    tags: ['Altera Mapa'],
  },
  mapa_silencioso: {
    bg: 'from-slate-800/85 via-slate-900/95 to-slate-950',
    border: 'border-slate-400/50 hover:border-slate-200',
    accent: '#cbd5e1',
    tags: ['Altera Mapa', 'Modo Stealth'],
  },
  destino_relampago: {
    bg: 'from-yellow-950/80 via-amber-950/55 to-slate-950',
    border: 'border-yellow-400/60 hover:border-yellow-200',
    accent: '#fde047',
    tags: ['20s Turbo'],
  },
  pontos_dobrados: {
    bg: 'from-amber-900/65 via-purple-950/55 to-slate-950',
    border: 'border-amber-400/75 hover:border-yellow-200',
    accent: '#facc15',
    tags: ['2× Pontos', 'Até 10.000 pts'],
  },
  imagem_fragmentada: {
    bg: 'from-orange-950/85 via-amber-950/50 to-slate-950',
    border: 'border-orange-400/55 hover:border-orange-300',
    accent: '#fdba74',
    tags: ['Altera Visão', 'Mosaico 4×3'],
  },
  nevoa_misteriosa: {
    bg: 'from-slate-700/80 via-slate-900/92 to-slate-950',
    border: 'border-slate-300/55 hover:border-white',
    accent: '#e2e8f0',
    tags: ['Altera Visão', 'Ritmo Igual'],
  },
  mundo_sem_cores: {
    bg: 'from-zinc-800/90 via-zinc-900/95 to-black',
    border: 'border-zinc-300/55 hover:border-white',
    accent: '#f4f4f5',
    tags: ['P&B → Cor', 'Metade da Rodada'],
  },
  expedicao_continental: {
    bg: 'from-emerald-950/85 via-teal-950/60 to-slate-950',
    border: 'border-emerald-400/55 hover:border-emerald-300',
    accent: '#34d399',
    tags: ['Continente Revelado', 'Precisão Máx'],
  },
  planeta_em_chamas: {
    bg: 'from-orange-950/90 via-red-950/70 to-black',
    border: 'border-orange-400/65 hover:border-amber-300',
    accent: '#fb923c',
    tags: ['Fogo Tela Toda', 'Canvas 60fps'],
  },
  sinal_intermitente: {
    bg: 'from-sky-950/90 via-cyan-950/55 to-slate-950',
    border: 'border-sky-400/60 hover:border-sky-200',
    accent: '#38bdf8',
    tags: ['10s • 20s • 30s', 'Simultâneo'],
  },
  chefao_geografico: {
    bg: 'from-red-950/85 via-amber-950/65 to-black',
    border: 'border-yellow-400/75 hover:border-yellow-200',
    accent: '#fde047',
    tags: ['Boss Round', 'Pistas Progressivas'],
  },
}

function playPowerPreviewSfx(powerId: GeoPowerId) {
  if (powerId === 'radar_continental') geoSfx.radarPing()
  else if (powerId === 'bussola_magica') geoSfx.compassSpin()
  else if (powerId === 'tempo_extra') geoSfx.timeBoost()
  else if (powerId === 'palpite_duplo') geoSfx.doublePin()
  else if (powerId === 'dna_geografico') geoSfx.dnaScan()
  else if (powerId === 'distancia_fantasma') geoSfx.ghostSonar()
  else if (powerId === 'detetive_transito') geoSfx.trafficChime()
  else if (powerId === 'rastreador_solar') geoSfx.solarChime()
  else if (
    powerId === 'detector_clima' ||
    powerId === 'passaporte_secreto' ||
    powerId === 'visao_historica'
  ) {
    geoSfx.intelDecode()
  } else {
    geoSfx.powerActivate()
  }
}

export const GeoPowersEventsShowcase: React.FC<GeoPowersEventsShowcaseProps> = ({
  powersEnabled = true,
  eventsEnabled = true,
  allowedPowers,
  allowedEvents,
  isStaff = false,
  eventEffects,
  powerEffects,
}) => {
  const [catFilter, setCatFilter] = useState<CategoryFilter>('all')
  const [rarityFilter, setRarityFilter] = useState<RarityFilter>('all')
  const [previewPowerFx, setPreviewPowerFx] = useState<GeoPowerActivationFXState | null>(null)
  const [previewEventId, setPreviewEventId] = useState<GeoEventId | null>(null)

  const normPowerEffects = useMemo(() => normalizeGeoPowerEffects(powerEffects), [powerEffects])

  const effectiveAllowedPowers = useMemo(
    () =>
      powersEnabled === false
        ? []
        : Array.isArray(allowedPowers)
          ? allowedPowers
          : ALL_GEOGUESS_POWER_IDS,
    [powersEnabled, allowedPowers]
  )
  const effectiveAllowedEvents = useMemo(
    () =>
      eventsEnabled === false
        ? []
        : Array.isArray(allowedEvents)
          ? allowedEvents
          : ALL_GEOGUESS_EVENT_IDS,
    [eventsEnabled, allowedEvents]
  )

  const allowedPowerSet = useMemo(() => new Set<GeoPowerId>(effectiveAllowedPowers), [effectiveAllowedPowers])
  const allowedEventSet = useMemo(() => new Set<GeoEventId>(effectiveAllowedEvents), [effectiveAllowedEvents])

  const showPowersSection = isStaff || effectiveAllowedPowers.length > 0
  const showEventsSection = isStaff || effectiveAllowedEvents.length > 0

  const filteredPowers = useMemo(() => {
    return ALL_GEOGUESS_POWER_IDS.map(id => GEOGUESS_POWERS[id]).filter(p => {
      if (!isStaff && !allowedPowerSet.has(p.id)) return false
      if (catFilter !== 'all' && POWER_CATEGORY[p.id] !== catFilter) return false
      if (rarityFilter !== 'all' && p.rarity !== rarityFilter) return false
      return true
    })
  }, [catFilter, rarityFilter, isStaff, allowedPowerSet])

  const visibleEvents = useMemo(() => {
    return ALL_GEOGUESS_EVENT_IDS.filter(eid => isStaff || allowedEventSet.has(eid))
  }, [isStaff, allowedEventSet])

  const triggerPowerPreview = (p: GeoPowerDefinition) => {
    playPowerPreviewSfx(p.id)
    setPreviewPowerFx({
      id: `preview-${p.id}-${Date.now()}`,
      powerId: p.id,
      isPreview: true,
      result:
        p.id === 'bussola_magica'
          ? { powerId: p.id, compassBearingDeg: 45, compassDirectionPt: 'Nordeste (NE)', message: 'Bússola aponta para Nordeste (NE) — 45°!' }
          : p.id === 'dna_geografico'
            ? {
                powerId: p.id,
                dnaClue: {
                  relief: 'Cordilheira / Alta Montanha',
                  populationDensity: 'Baixa (Região Preservada)',
                  vegetation: 'Floresta Nublada Andina',
                  language: 'Espanhol / Quéchua',
                  currency: 'Sol (PEN)',
                },
                message: 'Sequência geográfica completa revelada!',
              }
            : p.id === 'distancia_fantasma'
              ? {
                  powerId: p.id,
                  ghostDistance: {
                    minKm: 150,
                    maxKm: 400,
                    label: '150 km – 400 km',
                    tier: 'warm',
                    originLat: -23.55,
                    originLng: -46.63,
                  },
                  message: 'Distância Fantasma: 150 km – 400 km — Na mesma região! (sem direção!)',
                }
              : p.id === 'detetive_transito'
                ? {
                    powerId: p.id,
                    trafficClue: {
                      drivingSide: 'left',
                      drivingSideLabel: 'Mão inglesa (lado esquerdo)',
                      signFeature: 'Placas de parada triangulares invertidas em vermelho e postes com faixas refletivas.',
                    },
                    message: 'Mão inglesa (lado esquerdo) • Placas triangulares invertidas em vermelho!',
                  }
                  : p.id === 'rastreador_solar'
                    ? {
                        powerId: p.id,
                        solarClue: {
                          dominantDirection: 'Norte (N)',
                          dominantAzimuthDeg: 0,
                          shadowDirection: 'Sul (S)',
                          skyArcMode: 'north',
                          elevationBand: 'Alto (52°–72°)',
                          elevationNorm: 0.68,
                          thermalZone: 'Zona Tropical / Subtropical',
                          livePhaseLabel: 'Tarde agora no local',
                          livePhaseEmoji: '⛅',
                          liveDirectionPt: 'Noroeste (NO)',
                          liveAzimuthDeg: 315,
                          isNightNow: false,
                          detectiveTip: 'Sol predominante ao Norte na bússola — sombras apontam para o Sul!',
                        },
                        message: 'Sol: Norte (N) • Alto (52°–72°) • Tarde agora no local',
                      }
                    : null,
    })
  }

  const triggerEventPreview = (ev: GeoEventDefinition) => {
    if (ev.id === 'planeta_em_chamas') geoSfx.fireRoar()
    else if (ev.id === 'chefao_geografico') geoSfx.bossIntro()
    else if (ev.id === 'sinal_intermitente') geoSfx.signalTransmit()
    else geoSfx.eventAlert()
    setPreviewEventId(ev.id)
  }

  return (
    <div className="space-y-8">
      {/* Live Cinematic Preview Overlays */}
      <GeoPowerActivationCinematic
        state={previewPowerFx}
        onDone={() => setPreviewPowerFx(null)}
      />
      <GeoEventIntroSplash
        eventId={previewEventId}
        visible={Boolean(previewEventId)}
        isPreview
        eventContinent={previewEventId === 'expedicao_continental' ? 'Europa' : null}
        onDismiss={() => setPreviewEventId(null)}
      />

      {/* Cinematic Arsenal Hero */}
      <section className="relative overflow-hidden rounded-[2rem] border border-cyan-400/30 bg-gradient-to-br from-slate-900/95 via-slate-950 to-indigo-950/60 p-5 sm:p-7 shadow-2xl">
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -left-16 w-72 h-72 rounded-full bg-amber-500/15 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 right-0 w-72 h-72 rounded-full bg-cyan-500/18 blur-3xl" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200 text-[11px] font-black uppercase tracking-wider">
              <Sparkles size={12} /> Arsenal Estratégico Impacto - Geo
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white play-display tracking-tight">
              Domine <span className="play-text-gradient">{ALL_GEOGUESS_POWER_IDS.length} Poderes</span> &amp;{' '}
              <span className="text-cyan-300">{ALL_GEOGUESS_EVENT_IDS.length} Eventos</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Todos os efeitos foram projetados para equilibrar estratégia, diversão e aprendizado real. Clique em{' '}
              <strong className="text-amber-200">Testar Efeito</strong> ou{' '}
              <strong className="text-cyan-200">Simular Evento</strong> em qualquer card para ver a animação cinematográfica com áudio!
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 shrink-0">
            <div className="rounded-2xl bg-slate-950/80 border border-amber-400/35 px-3.5 py-2.5 text-center">
              <div className="text-lg font-black text-amber-300 tabular-nums">{normPowerEffects.startingEnergy}⚡</div>
              <div className="text-[10px] font-bold text-slate-400">Energia Inicial</div>
            </div>
            <div className="rounded-2xl bg-slate-950/80 border border-cyan-400/35 px-3.5 py-2.5 text-center">
              <div className="text-lg font-black text-cyan-300 tabular-nums">+{normPowerEffects.energyPerRound}⚡</div>
              <div className="text-[10px] font-bold text-slate-400">Por Rodada</div>
            </div>
            <div className="rounded-2xl bg-slate-950/80 border border-emerald-400/35 px-3.5 py-2.5 text-center">
              <div className="text-lg font-black text-emerald-300 tabular-nums">{normPowerEffects.maxEnergy}⚡</div>
              <div className="text-[10px] font-bold text-slate-400">Capacidade Máx</div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1: STRATEGIC POWERS */}
      {showPowersSection && (
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <h3 className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2">
            <Sparkles size={18} className="text-amber-300" /> {effectiveAllowedPowers.length} Poderes Estratégicos
            <span className="text-xs font-bold text-slate-400 tabular-nums">({filteredPowers.length})</span>
          </h3>

          {/* Interactive Filters */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 max-w-full">
            <div
              role="group"
              aria-label="Filtrar poderes por categoria"
              style={{ scrollSnapType: 'inline proximity' }}
              className="flex items-center p-1 rounded-2xl bg-slate-950/80 border border-white/10 gap-1 overflow-x-auto no-scrollbar play-scroll-fade max-w-full"
            >
              <span className="hidden sm:inline text-[10px] font-black uppercase tracking-wider text-slate-400 pl-2 pr-1 shrink-0">
                Categoria:
              </span>
              {(['all', 'mapa', 'pistas', 'taticos'] as const).map(c => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={catFilter === c}
                  style={{ scrollSnapAlign: 'start' }}
                  onClick={() => setCatFilter(c)}
                  className={`shrink-0 whitespace-nowrap min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                    catFilter === c
                      ? 'bg-cyan-500/25 border-cyan-400/60 text-white'
                      : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {c === 'all' ? 'Todos' : CATEGORY_LABEL[c]}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Filtrar poderes por raridade"
              style={{ scrollSnapType: 'inline proximity' }}
              className="flex items-center p-1 rounded-2xl bg-slate-950/80 border border-white/10 gap-1 overflow-x-auto no-scrollbar play-scroll-fade max-w-full"
            >
              <span className="hidden sm:inline text-[10px] font-black uppercase tracking-wider text-slate-400 pl-2 pr-1 shrink-0">
                Raridade:
              </span>
              {(['all', 'common', 'rare', 'epic'] as const).map(r => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={rarityFilter === r}
                  style={{ scrollSnapAlign: 'start' }}
                  onClick={() => setRarityFilter(r)}
                  className={`shrink-0 whitespace-nowrap min-h-[36px] sm:min-h-0 px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-xl border text-[11px] font-black transition cursor-pointer ${
                    rarityFilter === r
                      ? 'bg-white/15 border-white/30 text-white'
                      : 'border-transparent text-slate-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {r === 'all' ? 'Todas' : RARITY_META[r].label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {filteredPowers.map(p => {
            const meta = RARITY_META[p.rarity]
            const isEnabled = allowedPowerSet.has(p.id)
            const catLabel = CATEGORY_LABEL[POWER_CATEGORY[p.id]]

            return (
              <motion.div
                key={p.id}
                layout
                className={`geo-card-lift relative overflow-hidden rounded-3xl p-4 border bg-gradient-to-br flex flex-col justify-between gap-3 ${meta.cardBg} ${meta.border} ${
                  isEnabled ? '' : 'opacity-55 grayscale-[35%]'
                }`}
                style={{ boxShadow: `0 12px 32px -18px ${meta.glow}` }}
              >
                {/* Foil shimmer for Epic & Legendary */}
                {(p.rarity === 'legendary' || p.rarity === 'epic') && (
                  <span
                    aria-hidden="true"
                    className="geo-hologram-foil pointer-events-none absolute inset-0 opacity-25"
                    style={{
                      backgroundImage: `linear-gradient(125deg, transparent 15%, ${p.color}66 50%, transparent 85%)`,
                    }}
                  />
                )}

                <div className="relative z-10 space-y-2.5">
                  {/* Top Row: Icon Medallion + Energy Lightning Dots */}
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl border border-white/20 shadow-lg shrink-0"
                      style={{
                        background: `radial-gradient(circle at 30% 25%, ${p.color}44, rgba(15,23,42,0.92))`,
                        boxShadow: `0 0 22px -6px ${p.glow}`,
                      }}
                    >
                      {p.emoji}
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-slate-950/85 border border-amber-400/40 text-[10px] font-black text-amber-200 tabular-nums">
                        {Array.from({ length: p.energyCost }).map((_, i) => (
                          <Zap key={i} size={9} className="fill-amber-300 text-amber-300" />
                        ))}
                        <span className="ml-1">{p.maxPerMatch}×</span>
                      </span>
                      <div className="flex items-center gap-1">
                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-md border ${meta.badge}`}>
                          {meta.label}
                        </span>
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md bg-white/8 text-slate-300">
                          {p.type === 'passive' ? 'Passivo' : catLabel}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Title & Description */}
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-sm font-black text-white">{p.name}</h4>
                      {!isEnabled && (
                        <span title="Pausado pela coordenação escolar" className="text-amber-300">
                          <Lock size={12} />
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                      {getGeoPowerDynamicDescription(p.id, normPowerEffects)}
                    </p>
                  </div>
                </div>

                {/* Bottom Balance Note & Test Effect Button */}
                <div className="relative z-10 space-y-2.5 pt-2 border-t border-white/10">
                  <p className="text-[10px] text-cyan-200/85 leading-snug flex items-start gap-1">
                    <Shield size={11} className="shrink-0 mt-0.5 text-cyan-300" />
                    <span>{p.competitiveBalanceNote}</span>
                  </p>

                  <button
                    type="button"
                    onClick={() => triggerPowerPreview(p)}
                    className="w-full min-h-[40px] sm:min-h-0 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/15 text-[11px] font-black text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                    style={{ color: p.color }}
                  >
                    <Zap size={12} className="fill-current" />
                    Testar Efeito
                  </button>
                </div>
              </motion.div>
            )
          })}
        </div>
      </section>
      )}

      {/* SECTION 2: SPECIAL ROUND EVENTS */}
      {showEventsSection && (
      <section className="space-y-4">
        <div>
          <h3 className="text-lg sm:text-xl font-black text-white play-display flex items-center gap-2">
            <Compass size={18} className="text-cyan-300" /> {visibleEvents.length} Eventos Especiais de Rodada
          </h3>
          <p className="text-xs text-slate-400">
            Opcionais (vêm desativados por padrão): quando ativados na partida, aparecem a partir da 2ª rodada com atmosfera visual exclusiva!
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {visibleEvents.map(eid => {
            const ev = GEOGUESS_EVENTS[eid]
            const st = EVENT_CARD_STYLE[eid]
            const isEnabled = allowedEventSet.has(eid)

            return (
              <div
                key={eid}
                className={`geo-card-lift relative overflow-hidden rounded-3xl p-5 border bg-gradient-to-br flex flex-col justify-between gap-3.5 ${st.bg} ${st.border} ${
                  isEnabled ? '' : 'opacity-55 grayscale-[35%]'
                }`}
              >
                <div className="relative z-10 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl border border-white/20 shadow-lg shrink-0"
                      style={{
                        background: `radial-gradient(circle at 30% 25%, ${st.accent}40, rgba(15,23,42,0.9))`,
                      }}
                    >
                      {ev.emoji}
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      {st.tags.map(tag => (
                        <span
                          key={tag}
                          className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-950/75 border border-white/15"
                          style={{ color: st.accent }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-base font-black text-white">{ev.name}</h4>
                      {!isEnabled && <Lock size={12} className="text-amber-300" />}
                    </div>
                    <p className="text-[11px] font-black mt-0.5" style={{ color: st.accent }}>
                      {ev.tagline}
                    </p>
                    <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                      {getGeoEventDynamicDescription(eid, eventEffects)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => triggerEventPreview(ev)}
                  className="relative z-10 w-full min-h-[40px] sm:min-h-0 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-[11px] font-black text-white inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                  style={{ color: st.accent }}
                >
                  <Play size={11} className="fill-current" />
                  Simular Evento
                </button>
              </div>
            )
          })}
        </div>
      </section>
      )}
    </div>
  )
}

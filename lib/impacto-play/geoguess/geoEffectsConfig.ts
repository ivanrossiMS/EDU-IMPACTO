import {
  GEOGUESS_EVENTS,
  GEOGUESS_POWERS,
  type GeoEventId,
  type GeoPowerId,
} from './types'

export interface GeoEventEffectsConfig {
  eventChancePct: number
  finalRoundDoublePointsChancePct: number
  doublePointsMultiplier: number
  lightningDurationSec: number
  fragmentedInitialBlocks: number
}

export interface GeoPowerEffectsConfig {
  startingEnergy: number
  energyPerRound: number
  maxEnergy: number
  extraTimeSeconds: number
  geoRadiusKm: number
  doubleGuessKeepPct: number
}

export interface GeoEffectFieldBound {
  defaultValue: number
  min: number
  max: number
  step: number
}

export interface GeoEffectFieldDescriptor<K extends string = string> {
  key: K
  label: string
  unit: string
}

export const GEO_EVENT_MAP_VISION_IDS: readonly GeoEventId[] = [
  'misterio_noturno',
  'nevoa_misteriosa',
  'mundo_sem_cores',
  'planeta_em_chamas',
  'sem_fronteiras',
  'mapa_silencioso',
  'imagem_fragmentada',
  'expedicao_continental',
]

export const GEO_EVENT_BONUS_PACE_IDS: readonly GeoEventId[] = [
  'pontos_dobrados',
  'destino_relampago',
  'sinal_intermitente',
  'chefao_geografico',
]

export const GEO_POWER_MAP_IDS: readonly GeoPowerId[] = [
  'radar_continental',
  'bussola_magica',
  'distancia_fantasma',
  'raio_geografico',
  'palpite_duplo',
]

export const GEO_POWER_CLUE_IDS: readonly GeoPowerId[] = [
  'detector_clima',
  'dna_geografico',
  'detetive_transito',
  'rastreador_solar',
  'passaporte_secreto',
  'visao_historica',
]

export const GEO_POWER_TACTIC_IDS: readonly GeoPowerId[] = [
  'tempo_extra',
]

export const GEO_EVENT_EFFECT_BOUNDS: Record<
  keyof GeoEventEffectsConfig,
  GeoEffectFieldBound
> = {
  eventChancePct: { defaultValue: 55, min: 0, max: 100, step: 5 },
  finalRoundDoublePointsChancePct: { defaultValue: 75, min: 0, max: 100, step: 5 },
  doublePointsMultiplier: { defaultValue: 2, min: 1.5, max: 3, step: 0.5 },
  lightningDurationSec: { defaultValue: 20, min: 10, max: 45, step: 5 },
  fragmentedInitialBlocks: { defaultValue: 4, min: 1, max: 8, step: 1 },
}

export const GEO_POWER_EFFECT_BOUNDS: Record<
  keyof GeoPowerEffectsConfig,
  GeoEffectFieldBound
> = {
  startingEnergy: { defaultValue: 6, min: 1, max: 12, step: 1 },
  energyPerRound: { defaultValue: 1, min: 0, max: 4, step: 1 },
  maxEnergy: { defaultValue: 8, min: 4, max: 15, step: 1 },
  extraTimeSeconds: { defaultValue: 15, min: 5, max: 45, step: 5 },
  geoRadiusKm: { defaultValue: 1200, min: 400, max: 2500, step: 100 },
  doubleGuessKeepPct: { defaultValue: 92, min: 70, max: 100, step: 2 },
}

export const GEO_EVENT_EFFECT_FIELDS: Partial<
  Record<GeoEventId, Array<GeoEffectFieldDescriptor<keyof GeoEventEffectsConfig>>>
> = {
  pontos_dobrados: [
    { key: 'doublePointsMultiplier', label: 'Multiplicador', unit: '×' },
  ],
  destino_relampago: [
    { key: 'lightningDurationSec', label: 'Tempo', unit: 's' },
  ],
  imagem_fragmentada: [
    { key: 'fragmentedInitialBlocks', label: 'Blocos iniciais', unit: '/12' },
  ],
}

export const GEO_POWER_EFFECT_FIELDS: Partial<
  Record<GeoPowerId, Array<GeoEffectFieldDescriptor<keyof GeoPowerEffectsConfig>>>
> = {
  tempo_extra: [
    { key: 'extraTimeSeconds', label: 'Tempo extra', unit: 's' },
  ],
  raio_geografico: [
    { key: 'geoRadiusKm', label: 'Raio da área', unit: 'km' },
  ],
  palpite_duplo: [
    { key: 'doubleGuessKeepPct', label: 'Aproveitamento', unit: '%' },
  ],
}

function clampBound(raw: unknown, bound: GeoEffectFieldBound): number {
  const num = Number(raw)
  if (!Number.isFinite(num)) return bound.defaultValue
  const clamped = Math.min(bound.max, Math.max(bound.min, num))
  if (Number.isInteger(bound.step)) {
    return Math.round(clamped)
  }
  return Number((Math.round(clamped / bound.step) * bound.step).toFixed(2))
}

export function createDefaultGeoEventEffects(): GeoEventEffectsConfig {
  return {
    eventChancePct: GEO_EVENT_EFFECT_BOUNDS.eventChancePct.defaultValue,
    finalRoundDoublePointsChancePct:
      GEO_EVENT_EFFECT_BOUNDS.finalRoundDoublePointsChancePct.defaultValue,
    doublePointsMultiplier:
      GEO_EVENT_EFFECT_BOUNDS.doublePointsMultiplier.defaultValue,
    lightningDurationSec:
      GEO_EVENT_EFFECT_BOUNDS.lightningDurationSec.defaultValue,
    fragmentedInitialBlocks:
      GEO_EVENT_EFFECT_BOUNDS.fragmentedInitialBlocks.defaultValue,
  }
}

export function createDefaultGeoPowerEffects(): GeoPowerEffectsConfig {
  return {
    startingEnergy: GEO_POWER_EFFECT_BOUNDS.startingEnergy.defaultValue,
    energyPerRound: GEO_POWER_EFFECT_BOUNDS.energyPerRound.defaultValue,
    maxEnergy: GEO_POWER_EFFECT_BOUNDS.maxEnergy.defaultValue,
    extraTimeSeconds: GEO_POWER_EFFECT_BOUNDS.extraTimeSeconds.defaultValue,
    geoRadiusKm: GEO_POWER_EFFECT_BOUNDS.geoRadiusKm.defaultValue,
    doubleGuessKeepPct: GEO_POWER_EFFECT_BOUNDS.doubleGuessKeepPct.defaultValue,
  }
}

export function normalizeGeoEventEffects(raw?: unknown): GeoEventEffectsConfig {
  const src =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    eventChancePct: clampBound(
      src.eventChancePct,
      GEO_EVENT_EFFECT_BOUNDS.eventChancePct
    ),
    finalRoundDoublePointsChancePct: clampBound(
      src.finalRoundDoublePointsChancePct,
      GEO_EVENT_EFFECT_BOUNDS.finalRoundDoublePointsChancePct
    ),
    doublePointsMultiplier: clampBound(
      src.doublePointsMultiplier,
      GEO_EVENT_EFFECT_BOUNDS.doublePointsMultiplier
    ),
    lightningDurationSec: clampBound(
      src.lightningDurationSec,
      GEO_EVENT_EFFECT_BOUNDS.lightningDurationSec
    ),
    fragmentedInitialBlocks: clampBound(
      src.fragmentedInitialBlocks,
      GEO_EVENT_EFFECT_BOUNDS.fragmentedInitialBlocks
    ),
  }
}

export function normalizeGeoPowerEffects(raw?: unknown): GeoPowerEffectsConfig {
  const src =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const startingEnergy = clampBound(
    src.startingEnergy,
    GEO_POWER_EFFECT_BOUNDS.startingEnergy
  )
  const rawMax = clampBound(src.maxEnergy, GEO_POWER_EFFECT_BOUNDS.maxEnergy)
  const maxEnergy = Math.max(startingEnergy, rawMax)

  return {
    startingEnergy,
    energyPerRound: clampBound(
      src.energyPerRound,
      GEO_POWER_EFFECT_BOUNDS.energyPerRound
    ),
    maxEnergy,
    extraTimeSeconds: clampBound(
      src.extraTimeSeconds,
      GEO_POWER_EFFECT_BOUNDS.extraTimeSeconds
    ),
    geoRadiusKm: clampBound(
      src.geoRadiusKm,
      GEO_POWER_EFFECT_BOUNDS.geoRadiusKm
    ),
    doubleGuessKeepPct: clampBound(
      src.doubleGuessKeepPct,
      GEO_POWER_EFFECT_BOUNDS.doubleGuessKeepPct
    ),
  }
}

export function getGeoEventScoreMultiplier(
  eventId?: GeoEventId | null,
  effects?: GeoEventEffectsConfig | null
): number {
  if (!eventId) return 1
  if (eventId === 'pontos_dobrados') {
    return normalizeGeoEventEffects(effects).doublePointsMultiplier
  }
  return GEOGUESS_EVENTS[eventId]?.scoreMultiplier ?? 1
}

export function getGeoEventTimeOverrideSec(
  eventId?: GeoEventId | null,
  effects?: GeoEventEffectsConfig | null
): number | null {
  if (!eventId) return null
  if (eventId === 'destino_relampago') {
    return normalizeGeoEventEffects(effects).lightningDurationSec
  }
  return GEOGUESS_EVENTS[eventId]?.timeOverrideSec ?? null
}

export function getGeoFragmentedInitialBlocks(
  effects?: GeoEventEffectsConfig | null
): number {
  return normalizeGeoEventEffects(effects).fragmentedInitialBlocks
}

function fmtMult(n: number): string {
  return String(n).replace('.', ',')
}

export function getGeoEventDynamicDescription(
  eventId: GeoEventId,
  effects?: GeoEventEffectsConfig | null
): string {
  const eff = normalizeGeoEventEffects(effects)
  if (eventId === 'pontos_dobrados') {
    return `Rodada decisiva com todos os pontos multiplicados por ${fmtMult(eff.doublePointsMultiplier)}×!`
  }
  if (eventId === 'destino_relampago') {
    return `Tempo reduzido para ${eff.lightningDurationSec} segundos nesta rodada — confie no instinto!`
  }
  if (eventId === 'imagem_fragmentada') {
    return `Começa com ${eff.fragmentedInitialBlocks} de 12 blocos visíveis e revela o restante conforme o tempo passa!`
  }
  return GEOGUESS_EVENTS[eventId]?.description || ''
}

export function getGeoPowerDynamicDescription(
  powerId: GeoPowerId,
  effects?: GeoPowerEffectsConfig | null
): string {
  const eff = normalizeGeoPowerEffects(effects)
  if (powerId === 'tempo_extra') {
    return `Concede +${eff.extraTimeSeconds} segundos adicionais na rodada atual.`
  }
  if (powerId === 'raio_geografico') {
    return `Delimita uma área aproximada (raio ${eff.geoRadiusKm.toLocaleString('pt-BR')} km) que contém o destino.`
  }
  if (powerId === 'palpite_duplo') {
    return `Permite marcar 2 localizações no mapa — vale a mais próxima (${eff.doubleGuessKeepPct}% em equilíbrio).`
  }
  return GEOGUESS_POWERS[powerId]?.description || ''
}

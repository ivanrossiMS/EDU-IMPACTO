import type { SnakePowerId } from './types'

export interface SnakeNumericBound {
  min: number
  max: number
  step: number
  defaultValue: number
}

function clampSnakeBound(value: unknown, bound: SnakeNumericBound): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return bound.defaultValue
  const clamped = Math.min(bound.max, Math.max(bound.min, num))
  if (Number.isInteger(bound.step)) {
    return Math.round(clamped)
  }
  const snapped = Math.round(clamped / bound.step) * bound.step
  return Number(snapped.toFixed(2))
}

function formatPtDecimal(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',')
}

function pluralPt(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural
}

// ============================================================================
// 1. 20 PODERES DE ARENA NO IMPACTO - SNAKE (EFEITOS & DURAÇÕES EDITÁVEIS)
// ============================================================================

export interface SnakePowerEffectsConfig {
  shieldCollisions: number
  shieldDurationSec: number
  shieldMineBonusMass: number
  magnetDurationSec: number
  magnetRadius: number
  ghostDurationSec: number
  ghostSpeedBonusPct: number
  turboDurationSec: number
  turboSpeedBonusPct: number
  freezeDurationSec: number
  freezeSlowPct: number
  freezeRadius: number
  secondChanceDurationSec: number
  secondChanceKeepMassPct: number
  teleportInvincibilitySec: number
  splitDurationSec: number
  splitCloneMassPct: number
  hurricaneDurationSec: number
  hurricaneRadius: number
  phoenixDurationSec: number
  phoenixKeepMassPct: number
  phoenixBlastRadius: number
  dominanceDurationSec: number
  dominanceSpeedBonusPct: number
  dominanceGrowthPct: number
  lightningDurationSec: number
  lightningIntervalSec: number
  lightningReachPx: number
  bombTrailDurationSec: number
  bombDamageMass: number
  vampireDurationSec: number
  vampireRadius: number
  vampireDrainPct: number
  prismWallDurationSec: number
  prismWallLifeSec: number
  blackHoleDurationSec: number
  blackHoleRadius: number
  chronoDurationSec: number
  chronoSlowPct: number
  chronoRadius: number
  midasDurationSec: number
  midasScoreMultPct: number
  midasKillBonusPts: number
  stealthDurationSec: number
  stealthSpeedBonusPct: number
  stealthOpacityPct: number
  reversePolarityDurationSec: number
  reversePolarityRadius: number
  reversePolarityRepelRadius: number
}

export const SNAKE_POWER_EFFECT_BOUNDS: Record<keyof SnakePowerEffectsConfig, SnakeNumericBound> = {
  shieldCollisions: { min: 1, max: 5, step: 1, defaultValue: 1 },
  shieldDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  shieldMineBonusMass: { min: 10, max: 200, step: 10, defaultValue: 50 },
  magnetDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  magnetRadius: { min: 150, max: 650, step: 15, defaultValue: 315 },
  ghostDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  ghostSpeedBonusPct: { min: 0, max: 40, step: 5, defaultValue: 0 },
  turboDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  turboSpeedBonusPct: { min: 0, max: 50, step: 5, defaultValue: 0 },
  freezeDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  freezeSlowPct: { min: 15, max: 80, step: 5, defaultValue: 50 },
  freezeRadius: { min: 500, max: 2500, step: 50, defaultValue: 1650 },
  secondChanceDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  secondChanceKeepMassPct: { min: 30, max: 100, step: 5, defaultValue: 75 },
  teleportInvincibilitySec: { min: 1, max: 8, step: 1, defaultValue: 2 },
  splitDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  splitCloneMassPct: { min: 25, max: 100, step: 5, defaultValue: 55 },
  hurricaneDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  hurricaneRadius: { min: 240, max: 800, step: 20, defaultValue: 480 },
  phoenixDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  phoenixKeepMassPct: { min: 30, max: 100, step: 5, defaultValue: 65 },
  phoenixBlastRadius: { min: 150, max: 500, step: 15, defaultValue: 285 },
  dominanceDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  dominanceSpeedBonusPct: { min: 0, max: 50, step: 5, defaultValue: 15 },
  dominanceGrowthPct: { min: 25, max: 300, step: 25, defaultValue: 100 },
  lightningDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  lightningIntervalSec: { min: 1, max: 5, step: 1, defaultValue: 2 },
  lightningReachPx: { min: 180, max: 550, step: 20, defaultValue: 340 },
  bombTrailDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  bombDamageMass: { min: 10, max: 80, step: 5, defaultValue: 25 },
  vampireDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  vampireRadius: { min: 150, max: 550, step: 15, defaultValue: 300 },
  vampireDrainPct: { min: 50, max: 250, step: 25, defaultValue: 100 },
  prismWallDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  prismWallLifeSec: { min: 1.5, max: 8, step: 0.5, defaultValue: 3.5 },
  blackHoleDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  blackHoleRadius: { min: 220, max: 700, step: 20, defaultValue: 434 },
  chronoDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  chronoSlowPct: { min: 20, max: 80, step: 5, defaultValue: 55 },
  chronoRadius: { min: 220, max: 700, step: 15, defaultValue: 435 },
  midasDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  midasScoreMultPct: { min: 150, max: 500, step: 25, defaultValue: 250 },
  midasKillBonusPts: { min: 50, max: 400, step: 25, defaultValue: 100 },
  stealthDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  stealthSpeedBonusPct: { min: 0, max: 50, step: 5, defaultValue: 15 },
  stealthOpacityPct: { min: 50, max: 98, step: 2, defaultValue: 88 },
  reversePolarityDurationSec: { min: 3, max: 25, step: 1, defaultValue: 10 },
  reversePolarityRadius: { min: 260, max: 900, step: 20, defaultValue: 520 },
  reversePolarityRepelRadius: { min: 120, max: 360, step: 15, defaultValue: 225 },
}

export const TIMED_SNAKE_POWER_DURATION_KEYS: Array<keyof SnakePowerEffectsConfig> = [
  'shieldDurationSec',
  'magnetDurationSec',
  'ghostDurationSec',
  'turboDurationSec',
  'freezeDurationSec',
  'secondChanceDurationSec',
  'splitDurationSec',
  'hurricaneDurationSec',
  'phoenixDurationSec',
  'dominanceDurationSec',
  'lightningDurationSec',
  'bombTrailDurationSec',
  'vampireDurationSec',
  'prismWallDurationSec',
  'blackHoleDurationSec',
  'chronoDurationSec',
  'midasDurationSec',
  'stealthDurationSec',
  'reversePolarityDurationSec',
]

export function createDefaultSnakePowerEffects(): SnakePowerEffectsConfig {
  const out = {} as SnakePowerEffectsConfig
  for (const k of Object.keys(SNAKE_POWER_EFFECT_BOUNDS) as Array<keyof SnakePowerEffectsConfig>) {
    out[k] = SNAKE_POWER_EFFECT_BOUNDS[k].defaultValue
  }
  return out
}

export function normalizeSnakePowerEffects(
  raw: unknown,
  legacyDurationMs?: number
): SnakePowerEffectsConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const fallbackSec =
    typeof legacyDurationMs === 'number' && Number.isFinite(legacyDurationMs)
      ? Math.round(legacyDurationMs / 1000)
      : undefined
  const out = {} as SnakePowerEffectsConfig
  for (const k of Object.keys(SNAKE_POWER_EFFECT_BOUNDS) as Array<keyof SnakePowerEffectsConfig>) {
    const bound = SNAKE_POWER_EFFECT_BOUNDS[k]
    if (k in src && src[k] !== undefined && src[k] !== null) {
      out[k] = clampSnakeBound(src[k], bound)
    } else if (fallbackSec !== undefined && TIMED_SNAKE_POWER_DURATION_KEYS.includes(k)) {
      out[k] = clampSnakeBound(fallbackSec, bound)
    } else {
      out[k] = bound.defaultValue
    }
  }
  return out
}

export const SNAKE_POWER_EFFECT_FIELDS: Record<
  SnakePowerId,
  Array<{ key: keyof SnakePowerEffectsConfig; label: string; unit: string }>
> = {
  shield: [
    { key: 'shieldCollisions', label: 'Colisões bloqueadas', unit: 'col.' },
    { key: 'shieldMineBonusMass', label: 'Bônus destruir mina', unit: 'massa' },
    { key: 'shieldDurationSec', label: 'Duração / repelir', unit: 's' },
  ],
  magnet: [
    { key: 'magnetRadius', label: 'Raio de atração', unit: 'px' },
    { key: 'magnetDurationSec', label: 'Duração', unit: 's' },
  ],
  ghost: [
    { key: 'ghostSpeedBonusPct', label: 'Velocidade extra', unit: '%' },
    { key: 'ghostDurationSec', label: 'Duração', unit: 's' },
  ],
  turbo: [
    { key: 'turboSpeedBonusPct', label: 'Velocidade extra', unit: '%' },
    { key: 'turboDurationSec', label: 'Duração', unit: 's' },
  ],
  freeze: [
    { key: 'freezeSlowPct', label: 'Redução veloc.', unit: '%' },
    { key: 'freezeRadius', label: 'Raio da onda', unit: 'px' },
    { key: 'freezeDurationSec', label: 'Duração', unit: 's' },
  ],
  second_chance: [
    { key: 'secondChanceKeepMassPct', label: 'Massa mantida', unit: '%' },
    { key: 'secondChanceDurationSec', label: 'Duração armado', unit: 's' },
  ],
  teleport: [{ key: 'teleportInvincibilitySec', label: 'Invencibilidade', unit: 's' }],
  split: [
    { key: 'splitCloneMassPct', label: 'Tamanho do clone', unit: '%' },
    { key: 'splitDurationSec', label: 'Duração', unit: 's' },
  ],
  hurricane: [
    { key: 'hurricaneRadius', label: 'Raio de repulsão', unit: 'px' },
    { key: 'hurricaneDurationSec', label: 'Duração', unit: 's' },
  ],
  phoenix: [
    { key: 'phoenixKeepMassPct', label: 'Massa ao renascer', unit: '%' },
    { key: 'phoenixBlastRadius', label: 'Raio explosão', unit: 'px' },
    { key: 'phoenixDurationSec', label: 'Duração armado', unit: 's' },
  ],
  dominance: [
    { key: 'dominanceSpeedBonusPct', label: 'Bônus velocidade', unit: '%' },
    { key: 'dominanceGrowthPct', label: 'Taxa crescimento', unit: '%' },
    { key: 'dominanceDurationSec', label: 'Duração', unit: 's' },
  ],
  lightning_dash: [
    { key: 'lightningIntervalSec', label: 'Intervalo surtos', unit: 's' },
    { key: 'lightningReachPx', label: 'Alcance frontal', unit: 'px' },
    { key: 'lightningDurationSec', label: 'Duração', unit: 's' },
  ],
  bomb_trail: [
    { key: 'bombDamageMass', label: 'Dano na detonação', unit: 'massa' },
    { key: 'bombTrailDurationSec', label: 'Duração', unit: 's' },
  ],
  vampire_bite: [
    { key: 'vampireDrainPct', label: 'Taxa de dreno', unit: '%' },
    { key: 'vampireRadius', label: 'Raio dos feixes', unit: 'px' },
    { key: 'vampireDurationSec', label: 'Duração', unit: 's' },
  ],
  prism_wall: [
    { key: 'prismWallLifeSec', label: 'Vida da barreira', unit: 's' },
    { key: 'prismWallDurationSec', label: 'Duração do poder', unit: 's' },
  ],
  black_hole: [
    { key: 'blackHoleRadius', label: 'Raio gravitacional', unit: 'px' },
    { key: 'blackHoleDurationSec', label: 'Duração', unit: 's' },
  ],
  chrono_field: [
    { key: 'chronoSlowPct', label: 'Desaceleração', unit: '%' },
    { key: 'chronoRadius', label: 'Raio do campo', unit: 'px' },
    { key: 'chronoDurationSec', label: 'Duração', unit: 's' },
  ],
  midas_touch: [
    { key: 'midasScoreMultPct', label: 'Pontos orbe Ouro', unit: '%' },
    { key: 'midasKillBonusPts', label: 'Bônus por abate', unit: 'pts' },
    { key: 'midasDurationSec', label: 'Duração', unit: 's' },
  ],
  stealth_cloak: [
    { key: 'stealthOpacityPct', label: 'Camuflagem', unit: '%' },
    { key: 'stealthSpeedBonusPct', label: 'Bônus velocidade', unit: '%' },
    { key: 'stealthDurationSec', label: 'Duração', unit: 's' },
  ],
  reverse_polarity: [
    { key: 'reversePolarityRadius', label: 'Alcance em rivais', unit: 'px' },
    { key: 'reversePolarityRepelRadius', label: 'Raio repulsão', unit: 'px' },
    { key: 'reversePolarityDurationSec', label: 'Duração', unit: 's' },
  ],
}

export function getSnakePowerDurationSec(
  powerId: SnakePowerId,
  effects?: Partial<SnakePowerEffectsConfig> | null,
  fallbackDurationMs?: number
): number {
  const eff = normalizeSnakePowerEffects(effects, fallbackDurationMs)
  switch (powerId) {
    case 'shield':
      return eff.shieldDurationSec
    case 'magnet':
      return eff.magnetDurationSec
    case 'ghost':
      return eff.ghostDurationSec
    case 'turbo':
      return eff.turboDurationSec
    case 'freeze':
      return eff.freezeDurationSec
    case 'second_chance':
      return eff.secondChanceDurationSec
    case 'teleport':
      return eff.teleportInvincibilitySec
    case 'split':
      return eff.splitDurationSec
    case 'hurricane':
      return eff.hurricaneDurationSec
    case 'phoenix':
      return eff.phoenixDurationSec
    case 'dominance':
      return eff.dominanceDurationSec
    case 'lightning_dash':
      return eff.lightningDurationSec
    case 'bomb_trail':
      return eff.bombTrailDurationSec
    case 'vampire_bite':
      return eff.vampireDurationSec
    case 'prism_wall':
      return eff.prismWallDurationSec
    case 'black_hole':
      return eff.blackHoleDurationSec
    case 'chrono_field':
      return eff.chronoDurationSec
    case 'midas_touch':
      return eff.midasDurationSec
    case 'stealth_cloak':
      return eff.stealthDurationSec
    case 'reverse_polarity':
      return eff.reversePolarityDurationSec
  }
}

export function getSnakePowerDurationMs(
  powerId: SnakePowerId,
  effects?: Partial<SnakePowerEffectsConfig> | null,
  fallbackDurationMs?: number
): number {
  return getSnakePowerDurationSec(powerId, effects, fallbackDurationMs) * 1000
}

export function getSnakePowerDynamicDescription(
  powerId: SnakePowerId,
  effects?: Partial<SnakePowerEffectsConfig> | null,
  fallbackDurationMs?: number
): string {
  const eff = normalizeSnakePowerEffects(effects, fallbackDurationMs)
  switch (powerId) {
    case 'shield':
      return `Protege contra ${eff.shieldCollisions} ${pluralPt(eff.shieldCollisions, 'colisão letal', 'colisões letais')}, destrói minas por +${eff.shieldMineBonusMass} massa bônus e repele inimigos por ${eff.shieldDurationSec}s.`
    case 'magnet':
      return `Atrai orbes, espólio e gemas bônus em espiral (${eff.magnetRadius}px) para a sua boca por ${eff.magnetDurationSec}s.`
    case 'ghost':
      return eff.ghostSpeedBonusPct > 0
        ? `Fica etéreo, atravessa adversários sem colidir e ganha +${eff.ghostSpeedBonusPct}% de velocidade por ${eff.ghostDurationSec}s.`
        : `Fica etéreo e atravessa o corpo dos adversários sem colidir por ${eff.ghostDurationSec}s.`
    case 'turbo':
      return eff.turboSpeedBonusPct > 0
        ? `Velocidade sônica contínua (+${eff.turboSpeedBonusPct}%) sem gastar energia nem cooldown por ${eff.turboDurationSec}s.`
        : `Velocidade sônica contínua sem gastar energia nem cooldown por ${eff.turboDurationSec}s.`
    case 'freeze':
      return `Onda glacial (${eff.freezeRadius}px) congela e reduz em ${eff.freezeSlowPct}% a velocidade de adversários próximos por ${eff.freezeDurationSec}s.`
    case 'second_chance':
      return `Armado por ${eff.secondChanceDurationSec}s: se sofrer eliminação, ressuscita em área segura com ${eff.secondChanceKeepMassPct}% do tamanho!`
    case 'teleport':
      return `Dobra espacial instantânea para o setor mais seguro da arena com ${eff.teleportInvincibilitySec}s de invencibilidade ao usar!`
    case 'split':
      return `Cria uma cópia holográfica tática (${eff.splitCloneMassPct}% da sua massa) que desliza em flanco para confundir adversários por ${eff.splitDurationSec}s.`
    case 'hurricane':
      return `Vórtice ciclônico (${eff.hurricaneRadius}px) cria ondas de vento que repelem e afastam todos os inimigos no raio por ${eff.hurricaneDurationSec}s.`
    case 'phoenix':
      return `Chamas da Fênix por ${eff.phoenixDurationSec}s: ao cair, renasce mantendo ${eff.phoenixKeepMassPct}% do tamanho com explosão de fogo (${eff.phoenixBlastRadius}px)!`
    case 'dominance':
      return `Invencibilidade, magnetismo, +${eff.dominanceSpeedBonusPct}% velocidade e crescimento contínuo (${eff.dominanceGrowthPct}%) por ${eff.dominanceDurationSec}s!`
    case 'lightning_dash':
      return `Dispara surtos elétricos frontais (${eff.lightningReachPx}px) a cada ${eff.lightningIntervalSec}s que deixam rastro energizado e eletrocutam rivais por ${eff.lightningDurationSec}s.`
    case 'bomb_trail':
      return `Solta micro-bombas magnéticas pela cauda que detonam perseguidores (-${eff.bombDamageMass} massa) e geram espólio por ${eff.bombTrailDurationSec}s.`
    case 'vampire_bite':
      return `Emite feixes carmesim (${eff.vampireRadius}px) que drenam massa (${eff.vampireDrainPct}%) continuamente de adversários próximos por ${eff.vampireDurationSec}s!`
    case 'prism_wall':
      return `Cristaliza seu rastro em muralha sólida luminosa por ${formatPtDecimal(eff.prismWallLifeSec)}s para cercar e prender rivais durante ${eff.prismWallDurationSec}s!`
    case 'black_hole':
      return `Gera um vórtice gravitacional (${eff.blackHoleRadius}px) que suga orbes, gemas e puxa os pontos do corpo dos oponentes por ${eff.blackHoleDurationSec}s!`
    case 'chrono_field':
      return `Desacelera adversários dentro do campo temporal (${eff.chronoRadius}px) em ${eff.chronoSlowPct}% enquanto aumenta sua agilidade por ${eff.chronoDurationSec}s.`
    case 'midas_touch': {
      const multLabel = formatPtDecimal(Number((eff.midasScoreMultPct / 100).toFixed(2)))
      return `Alquimia 24K por ${eff.midasDurationSec}s: vira Ouro puro, converte orbes em Ouro (${multLabel}× pts + Turbo) e abates geram chuva de moedas (+${eff.midasKillBonusPts} pts)!`
    }
    case 'stealth_cloak':
      return `Fica ${eff.stealthOpacityPct}% translúcido, some do minimapa e ganha +${eff.stealthSpeedBonusPct}% de velocidade para emboscadas por ${eff.stealthDurationSec}s!`
    case 'reverse_polarity':
      return `Projeta repulsão (${eff.reversePolarityRadius}px) que afasta alimentos e gemas (${eff.reversePolarityRepelRadius}px) da boca dos adversários por ${eff.reversePolarityDurationSec}s!`
  }
}

export function getSnakePowerDynamicShortCue(
  powerId: SnakePowerId,
  effects?: Partial<SnakePowerEffectsConfig> | null
): string {
  const eff = normalizeSnakePowerEffects(effects)
  switch (powerId) {
    case 'shield':
      return `Protege ${eff.shieldCollisions}×, destrói minas (+${eff.shieldMineBonusMass}) e repele inimigos`
    case 'magnet':
      return `Atrai orbes e gemas em espiral (${eff.magnetRadius}px)`
    case 'ghost':
      return 'Atravessa adversários sem colidir'
    case 'turbo':
      return eff.turboSpeedBonusPct > 0
        ? `Velocidade sônica +${eff.turboSpeedBonusPct}% infinita`
        : 'Velocidade sônica infinita ativa'
    case 'freeze':
      return `Congela e reduz rivais em ${eff.freezeSlowPct}%`
    case 'second_chance':
      return `Ressuscita com ${eff.secondChanceKeepMassPct}% da massa em área segura`
    case 'teleport':
      return `Dobra espacial com ${eff.teleportInvincibilitySec}s de invencibilidade`
    case 'split':
      return `Clone holográfico (${eff.splitCloneMassPct}% massa) em campo`
    case 'hurricane':
      return `Vórtice ${eff.hurricaneRadius}px repele inimigos no raio`
    case 'phoenix':
      return `Renasce com ${eff.phoenixKeepMassPct}% da massa e explosão`
    case 'dominance':
      return `Invencível +${eff.dominanceSpeedBonusPct}% vel. e crescimento contínuo`
    case 'lightning_dash':
      return `Surtos a cada ${eff.lightningIntervalSec}s eletrocutam rivais`
    case 'bomb_trail':
      return `Micro-bombas causam -${eff.bombDamageMass} massa`
    case 'vampire_bite':
      return `Drena massa (${eff.vampireDrainPct}%) em ${eff.vampireRadius}px`
    case 'prism_wall':
      return `Muralha sólida luminosa por ${formatPtDecimal(eff.prismWallLifeSec)}s`
    case 'black_hole':
      return `Vórtice ${eff.blackHoleRadius}px puxa pontos rivais`
    case 'chrono_field':
      return `Desacelera inimigos em ${eff.chronoSlowPct}%`
    case 'midas_touch': {
      const multLabel = formatPtDecimal(Number((eff.midasScoreMultPct / 100).toFixed(2)))
      return `Ouro ${multLabel}× pts + bônus +${eff.midasKillBonusPts} pts`
    }
    case 'stealth_cloak':
      return `Camuflagem ${eff.stealthOpacityPct}% +${eff.stealthSpeedBonusPct}% vel.`
    case 'reverse_polarity':
      return `Repele orbes e gemas dos rivais (${eff.reversePolarityRepelRadius}px)`
  }
}

// ============================================================================
// 2. NOVOS ELEMENTOS INTERATIVOS NA ARENA (17 ELEMENTOS EDITÁVEIS & TOGGLEÁVEIS)
// ============================================================================

export type SnakeArenaElementId =
  | 'gem_train'
  | 'energy_volcanoes'
  | 'cosmic_chamber'
  | 'energy_butterflies'
  | 'mystery_shells'
  | 'abductor_ufo'
  | 'mega_core'
  | 'armored_vaults'
  | 'hyper_lanes'
  | 'bumper_pillars'
  | 'acid_clouds'
  | 'armored_boss'
  | 'snake_hearts'
  | 'cosmic_weathers'
  | 'golden_comet'
  | 'mystery_boxes'
  | 'crown_nearmiss_streak'

export const ALL_SNAKE_ARENA_ELEMENT_IDS: SnakeArenaElementId[] = [
  'gem_train',
  'energy_volcanoes',
  'cosmic_chamber',
  'energy_butterflies',
  'mystery_shells',
  'abductor_ufo',
  'mega_core',
  'armored_vaults',
  'hyper_lanes',
  'bumper_pillars',
  'acid_clouds',
  'armored_boss',
  'snake_hearts',
  'cosmic_weathers',
  'golden_comet',
  'mystery_boxes',
  'crown_nearmiss_streak',
]

export const NEW_SNAKE_ARENA_ELEMENT_IDS: SnakeArenaElementId[] = [
  'gem_train',
  'energy_volcanoes',
  'cosmic_chamber',
  'energy_butterflies',
  'mystery_shells',
  'abductor_ufo',
]

export const CLASSIC_SNAKE_ARENA_ELEMENT_IDS: SnakeArenaElementId[] =
  ALL_SNAKE_ARENA_ELEMENT_IDS.filter(id => !NEW_SNAKE_ARENA_ELEMENT_IDS.includes(id))

export type SnakeArenaCinematicKind =
  | 'gem_train'
  | 'volcano_eruption'
  | 'cosmic_chamber_open'
  | 'alien_invasion'
  | 'meteor_shower'

export interface SnakeArenaElementMeta {
  id: SnakeArenaElementId
  icon: string
  title: string
  shortName: string
  badge?: string
  accentColor?: string
  cinematic?: {
    kind: SnakeArenaCinematicKind
    headline: string
    subline: string
    color: string
    secondaryColor: string
    sfx: 'train_horn' | 'volcano_erupt' | 'chamber_open'
  }
}

export const SNAKE_ARENA_ELEMENTS_META: SnakeArenaElementMeta[] = [
  {
    id: 'gem_train',
    icon: '🚂',
    title: 'Trem de Gemas',
    shortName: 'Trem de Gemas',
    badge: 'NOVO',
    accentColor: '#38bdf8',
    cinematic: {
      kind: 'gem_train',
      headline: '🚂 TREM DE GEMAS À VISTA!',
      subline: 'Siga os trilhos holográficos e dispute a carga de energia!',
      color: '#38bdf8',
      secondaryColor: '#facc15',
      sfx: 'train_horn',
    },
  },
  {
    id: 'energy_volcanoes',
    icon: '🌋',
    title: 'Vulcões de Energia',
    shortName: 'Vulcões',
    badge: 'NOVO',
    accentColor: '#fb923c',
    cinematic: {
      kind: 'volcano_eruption',
      headline: '🌋 VULCÃO EM ERUPÇÃO!',
      subline: 'Cristais de energia 2.5D estão sendo lançados por toda a arena!',
      color: '#fb923c',
      secondaryColor: '#facc15',
      sfx: 'volcano_erupt',
    },
  },
  {
    id: 'cosmic_chamber',
    icon: '🗝️',
    title: 'Chaves Cósmicas & Câmara de Tesouros',
    shortName: 'Câmara Cósmica',
    badge: 'NOVO',
    accentColor: '#e879f9',
    cinematic: {
      kind: 'cosmic_chamber_open',
      headline: '🔓 CÂMARA CÓSMICA ABERTA!',
      subline: 'As 3 Chaves destravaram uma chuva lendária de tesouros!',
      color: '#facc15',
      secondaryColor: '#e879f9',
      sfx: 'chamber_open',
    },
  },
  {
    id: 'energy_butterflies',
    icon: '🦋',
    title: 'Borboletas Energéticas',
    shortName: 'Borboletas',
    badge: 'NOVO',
    accentColor: '#34d399',
  },
  {
    id: 'mystery_shells',
    icon: '🐚',
    title: 'Conchas Misteriosas',
    shortName: 'Conchas',
    badge: 'NOVO',
    accentColor: '#2dd4bf',
  },
  {
    id: 'abductor_ufo',
    icon: '🛸',
    title: 'Nave Abdutora',
    shortName: 'Nave Abdutora',
    badge: 'NOVO',
    accentColor: '#a855f7',
  },
  {
    id: 'mega_core',
    icon: '👾',
    title: 'Mega Núcleo Errante',
    shortName: 'Mega Núcleo',
    accentColor: '#34d399',
  },
  {
    id: 'armored_vaults',
    icon: '🏦',
    title: 'Cofres Blindados',
    shortName: 'Cofres',
    accentColor: '#fbbf24',
  },
  {
    id: 'hyper_lanes',
    icon: '⚡',
    title: 'Esteiras Hiper-Turbo',
    shortName: 'Esteiras Turbo',
    accentColor: '#22d3ee',
  },
  {
    id: 'bumper_pillars',
    icon: '🪩',
    title: 'Pilares Rebatedores',
    shortName: 'Pilares Pinball',
    accentColor: '#a78bfa',
  },
  {
    id: 'acid_clouds',
    icon: '☣️',
    title: 'Nuvens Ácidas Móveis',
    shortName: 'Nuvens Ácidas',
    accentColor: '#a3e635',
  },
  {
    id: 'armored_boss',
    icon: '👑',
    title: 'Chefão Blindado',
    shortName: 'Chefão',
    accentColor: '#facc15',
  },
  {
    id: 'snake_hearts',
    icon: '❤️‍🔥',
    title: 'Núcleos de Cobra',
    shortName: 'Núcleos Cobra',
    accentColor: '#fb7185',
  },
  {
    id: 'cosmic_weathers',
    icon: '🌌',
    title: 'Mutadores Cósmicos',
    shortName: 'Climas Cósmicos',
    accentColor: '#818cf8',
  },
  {
    id: 'golden_comet',
    icon: '☄️',
    title: 'Cometa Dourado',
    shortName: 'Cometa Dourado',
    accentColor: '#fbbf24',
  },
  {
    id: 'mystery_boxes',
    icon: '🎁',
    title: 'Caixas Bônus',
    shortName: 'Caixas Bônus',
    accentColor: '#e879f9',
  },
  {
    id: 'crown_nearmiss_streak',
    icon: '👑',
    title: 'Coroa, Raspão & Sequência',
    shortName: 'Raspão & Coroa',
    accentColor: '#38bdf8',
  },
]

export interface SnakeArenaElementEffectsConfig {
  gemTrainIntervalSec: number
  gemTrainGemMass: number
  gemTrainGemScore: number
  gemTrainGrazeScore: number
  volcanoCount: number
  volcanoIntervalSec: number
  volcanoCrystalCount: number
  volcanoCrystalMass: number
  volcanoCrystalScore: number
  volcanoRadiantPowers: number
  cosmicKeyScore: number
  cosmicChamberGemCount: number
  cosmicChamberGemMass: number
  cosmicChamberOpenSec: number
  cosmicChamberCooldownSec: number
  butterflyMaxCount: number
  butterflyEmeraldMass: number
  butterflyGoldScore: number
  butterflyCyanScore: number
  shellCount: number
  shellOpenSec: number
  shellPearlMass: number
  shellPearlScore: number
  abductorCount: number
  abductorCapacity: number
  abductorBonusPct: number
  megaCoreCount: number
  megaCoreMass: number
  megaCoreScore: number
  vaultCount: number
  vaultHp: number
  vaultGemMass: number
  vaultBreakScore: number
  hyperLaneCount: number
  boostPadCount: number
  bumperCount: number
  bumperTurboPct: number
  bumperScore: number
  acidCloudCount: number
  acidGemMass: number
  acidGemScore: number
  bossSpawnDelaySec: number
  bossBaseHp: number
  bossDefeatMass: number
  bossDefeatScore: number
  heartMinVictimMass: number
  heartTurboPct: number
  weatherIntervalSec: number
  weatherDurationSec: number
  cometIntervalSec: number
  cometMass: number
  cometScore: number
  mysteryBoxCount: number
  mysteryBoxMass: number
  mysteryBoxScore: number
  nearMissScore: number
  nearMissTurboPct: number
  bountyScore: number
}

export const SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS: Record<
  keyof SnakeArenaElementEffectsConfig,
  SnakeNumericBound
> = {
  gemTrainIntervalSec: { min: 20, max: 120, step: 2, defaultValue: 54 },
  gemTrainGemMass: { min: 10, max: 120, step: 2, defaultValue: 34 },
  gemTrainGemScore: { min: 30, max: 400, step: 10, defaultValue: 110 },
  gemTrainGrazeScore: { min: 10, max: 150, step: 2, defaultValue: 28 },
  volcanoCount: { min: 1, max: 6, step: 1, defaultValue: 3 },
  volcanoIntervalSec: { min: 8, max: 45, step: 1, defaultValue: 19 },
  volcanoCrystalCount: { min: 4, max: 20, step: 1, defaultValue: 10 },
  volcanoCrystalMass: { min: 15, max: 120, step: 5, defaultValue: 40 },
  volcanoCrystalScore: { min: 30, max: 400, step: 5, defaultValue: 115 },
  volcanoRadiantPowers: { min: 0, max: 4, step: 1, defaultValue: 1 },
  cosmicKeyScore: { min: 20, max: 250, step: 5, defaultValue: 65 },
  cosmicChamberGemCount: { min: 2, max: 12, step: 1, defaultValue: 6 },
  cosmicChamberGemMass: { min: 20, max: 150, step: 5, defaultValue: 65 },
  cosmicChamberOpenSec: { min: 5, max: 35, step: 1, defaultValue: 15 },
  cosmicChamberCooldownSec: { min: 15, max: 90, step: 2, defaultValue: 38 },
  butterflyMaxCount: { min: 1, max: 10, step: 1, defaultValue: 4 },
  butterflyEmeraldMass: { min: 20, max: 150, step: 5, defaultValue: 55 },
  butterflyGoldScore: { min: 60, max: 600, step: 20, defaultValue: 220 },
  butterflyCyanScore: { min: 40, max: 400, step: 10, defaultValue: 120 },
  shellCount: { min: 1, max: 6, step: 1, defaultValue: 3 },
  shellOpenSec: { min: 2, max: 8, step: 1, defaultValue: 4 },
  shellPearlMass: { min: 25, max: 160, step: 5, defaultValue: 68 },
  shellPearlScore: { min: 50, max: 500, step: 10, defaultValue: 180 },
  abductorCount: { min: 1, max: 4, step: 1, defaultValue: 2 },
  abductorCapacity: { min: 6, max: 28, step: 2, defaultValue: 14 },
  abductorBonusPct: { min: 0, max: 100, step: 5, defaultValue: 35 },
  megaCoreCount: { min: 1, max: 6, step: 1, defaultValue: 2 },
  megaCoreMass: { min: 20, max: 180, step: 5, defaultValue: 60 },
  megaCoreScore: { min: 50, max: 500, step: 10, defaultValue: 180 },
  vaultCount: { min: 1, max: 6, step: 1, defaultValue: 2 },
  vaultHp: { min: 2, max: 10, step: 1, defaultValue: 4 },
  vaultGemMass: { min: 15, max: 120, step: 5, defaultValue: 45 },
  vaultBreakScore: { min: 50, max: 500, step: 10, defaultValue: 180 },
  hyperLaneCount: { min: 1, max: 4, step: 1, defaultValue: 4 },
  boostPadCount: { min: 4, max: 16, step: 2, defaultValue: 12 },
  bumperCount: { min: 2, max: 12, step: 1, defaultValue: 6 },
  bumperTurboPct: { min: 5, max: 50, step: 1, defaultValue: 14 },
  bumperScore: { min: 5, max: 100, step: 2, defaultValue: 18 },
  acidCloudCount: { min: 1, max: 8, step: 1, defaultValue: 3 },
  acidGemMass: { min: 20, max: 150, step: 4, defaultValue: 48 },
  acidGemScore: { min: 40, max: 500, step: 10, defaultValue: 160 },
  bossSpawnDelaySec: { min: 20, max: 180, step: 5, defaultValue: 60 },
  bossBaseHp: { min: 4, max: 30, step: 1, defaultValue: 12 },
  bossDefeatMass: { min: 30, max: 300, step: 10, defaultValue: 100 },
  bossDefeatScore: { min: 100, max: 1200, step: 25, defaultValue: 400 },
  heartMinVictimMass: { min: 120, max: 800, step: 20, defaultValue: 280 },
  heartTurboPct: { min: 10, max: 100, step: 5, defaultValue: 45 },
  weatherIntervalSec: { min: 20, max: 120, step: 2, defaultValue: 42 },
  weatherDurationSec: { min: 8, max: 45, step: 1, defaultValue: 20 },
  cometIntervalSec: { min: 4, max: 35, step: 1, defaultValue: 12 },
  cometMass: { min: 15, max: 120, step: 2, defaultValue: 38 },
  cometScore: { min: 25, max: 300, step: 5, defaultValue: 90 },
  mysteryBoxCount: { min: 4, max: 36, step: 2, defaultValue: 16 },
  mysteryBoxMass: { min: 10, max: 100, step: 2, defaultValue: 32 },
  mysteryBoxScore: { min: 30, max: 350, step: 10, defaultValue: 110 },
  nearMissScore: { min: 10, max: 150, step: 5, defaultValue: 35 },
  nearMissTurboPct: { min: 5, max: 50, step: 1, defaultValue: 18 },
  bountyScore: { min: 40, max: 400, step: 10, defaultValue: 120 },
}

export interface SnakeArenaElementsConfig {
  enabled: boolean
  enabledElements: SnakeArenaElementId[]
  effects: SnakeArenaElementEffectsConfig
}

export function createDefaultSnakeArenaElementEffects(): SnakeArenaElementEffectsConfig {
  const out = {} as SnakeArenaElementEffectsConfig
  for (const k of Object.keys(SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS) as Array<
    keyof SnakeArenaElementEffectsConfig
  >) {
    out[k] = SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS[k].defaultValue
  }
  return out
}

export function createDefaultSnakeArenaElements(): SnakeArenaElementsConfig {
  return {
    enabled: true,
    enabledElements: [...ALL_SNAKE_ARENA_ELEMENT_IDS],
    effects: createDefaultSnakeArenaElementEffects(),
  }
}

export function normalizeSnakeArenaElements(
  raw: unknown,
  legacyWeathersEnabled?: boolean
): SnakeArenaElementsConfig {
  const def = createDefaultSnakeArenaElements()
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const rawEffects =
    src.effects && typeof src.effects === 'object'
      ? (src.effects as Record<string, unknown>)
      : {}

  const effects = {} as SnakeArenaElementEffectsConfig
  for (const k of Object.keys(SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS) as Array<
    keyof SnakeArenaElementEffectsConfig
  >) {
    effects[k] = clampSnakeBound(rawEffects[k], SNAKE_ARENA_ELEMENT_EFFECT_BOUNDS[k])
  }

  let enabledElements: SnakeArenaElementId[] = Array.isArray(src.enabledElements)
    ? Array.from(
        new Set(
          src.enabledElements
            .map(v => String(v) as SnakeArenaElementId)
            .filter(v => ALL_SNAKE_ARENA_ELEMENT_IDS.includes(v))
        )
      )
    : [...ALL_SNAKE_ARENA_ELEMENT_IDS]

  if (typeof legacyWeathersEnabled === 'boolean' && !Array.isArray(src.enabledElements)) {
    if (!legacyWeathersEnabled) {
      enabledElements = enabledElements.filter(id => id !== 'cosmic_weathers')
    } else if (!enabledElements.includes('cosmic_weathers')) {
      enabledElements.push('cosmic_weathers')
    }
  }

  return {
    enabled: src.enabled !== false,
    enabledElements,
    effects,
  }
}

export const SNAKE_ARENA_ELEMENT_EFFECT_FIELDS: Record<
  SnakeArenaElementId,
  Array<{ key: keyof SnakeArenaElementEffectsConfig; label: string; unit: string }>
> = {
  gem_train: [
    { key: 'gemTrainIntervalSec', label: 'Intervalo trens', unit: 's' },
    { key: 'gemTrainGemMass', label: 'Massa da gema', unit: 'massa' },
    { key: 'gemTrainGemScore', label: 'Pontos da gema', unit: 'pts' },
    { key: 'gemTrainGrazeScore', label: 'Saque por vagão', unit: 'pts' },
  ],
  energy_volcanoes: [
    { key: 'volcanoCount', label: 'Qtd. de vulcões', unit: 'un.' },
    { key: 'volcanoIntervalSec', label: 'Ciclo erupção', unit: 's' },
    { key: 'volcanoCrystalCount', label: 'Cristais / erupção', unit: 'un.' },
    { key: 'volcanoCrystalMass', label: 'Massa / cristal', unit: 'massa' },
    { key: 'volcanoCrystalScore', label: 'Pontos / cristal', unit: 'pts' },
    { key: 'volcanoRadiantPowers', label: 'Cristais c/ Poder', unit: 'un.' },
  ],
  cosmic_chamber: [
    { key: 'cosmicKeyScore', label: 'Pontos por chave', unit: 'pts' },
    { key: 'cosmicChamberGemCount', label: 'Gemas no tesouro', unit: 'un.' },
    { key: 'cosmicChamberGemMass', label: 'Massa por gema', unit: 'massa' },
    { key: 'cosmicChamberOpenSec', label: 'Tempo câmara aberta', unit: 's' },
    { key: 'cosmicChamberCooldownSec', label: 'Recarga das chaves', unit: 's' },
  ],
  energy_butterflies: [
    { key: 'butterflyMaxCount', label: 'Máx. na arena', unit: 'un.' },
    { key: 'butterflyEmeraldMass', label: 'Massa Esmeralda', unit: 'massa' },
    { key: 'butterflyGoldScore', label: 'Pontos Dourada', unit: 'pts' },
    { key: 'butterflyCyanScore', label: 'Pontos Ciano', unit: 'pts' },
  ],
  mystery_shells: [
    { key: 'shellCount', label: 'Qtd. de conchas', unit: 'un.' },
    { key: 'shellOpenSec', label: 'Janela aberta', unit: 's' },
    { key: 'shellPearlMass', label: 'Massa da pérola', unit: 'massa' },
    { key: 'shellPearlScore', label: 'Pontos da pérola', unit: 'pts' },
  ],
  abductor_ufo: [
    { key: 'abductorCount', label: 'Qtd. de naves', unit: 'naves' },
    { key: 'abductorCapacity', label: 'Carga máxima', unit: 'itens' },
    { key: 'abductorBonusPct', label: 'Bônus ao depositar', unit: '%' },
  ],
  mega_core: [
    { key: 'megaCoreCount', label: 'Quantidade', unit: 'un.' },
    { key: 'megaCoreMass', label: 'Massa ganha', unit: 'massa' },
    { key: 'megaCoreScore', label: 'Pontos ganhos', unit: 'pts' },
  ],
  armored_vaults: [
    { key: 'vaultCount', label: 'Qtd. de cofres', unit: 'un.' },
    { key: 'vaultHp', label: 'Resistência (HP)', unit: 'HP' },
    { key: 'vaultGemMass', label: 'Massa das gemas', unit: 'massa' },
    { key: 'vaultBreakScore', label: 'Pontos ao abrir', unit: 'pts' },
  ],
  hyper_lanes: [
    { key: 'hyperLaneCount', label: 'Corredores ativos', unit: 'un.' },
    { key: 'boostPadCount', label: 'Pads de impulso', unit: 'un.' },
  ],
  bumper_pillars: [
    { key: 'bumperCount', label: 'Qtd. de pilares', unit: 'un.' },
    { key: 'bumperTurboPct', label: 'Recarga Turbo', unit: '%' },
    { key: 'bumperScore', label: 'Pontos por quique', unit: 'pts' },
  ],
  acid_clouds: [
    { key: 'acidCloudCount', label: 'Qtd. de nuvens', unit: 'un.' },
    { key: 'acidGemMass', label: 'Massa Gema Tóxica', unit: 'massa' },
    { key: 'acidGemScore', label: 'Pontos Gema Tóxica', unit: 'pts' },
  ],
  armored_boss: [
    { key: 'bossSpawnDelaySec', label: 'Tempo p/ surgir', unit: 's' },
    { key: 'bossBaseHp', label: 'Vida base (HP)', unit: 'HP' },
    { key: 'bossDefeatMass', label: 'Massa ao derrotar', unit: 'massa' },
    { key: 'bossDefeatScore', label: 'Jackpot pontos', unit: 'pts' },
  ],
  snake_hearts: [
    { key: 'heartMinVictimMass', label: 'Massa mín. queda', unit: 'massa' },
    { key: 'heartTurboPct', label: 'Recarga Turbo', unit: '%' },
  ],
  cosmic_weathers: [
    { key: 'weatherIntervalSec', label: 'Intervalo climas', unit: 's' },
    { key: 'weatherDurationSec', label: 'Duração do clima', unit: 's' },
  ],
  golden_comet: [
    { key: 'cometIntervalSec', label: 'Intervalo queda', unit: 's' },
    { key: 'cometMass', label: 'Massa ganha', unit: 'massa' },
    { key: 'cometScore', label: 'Pontos ganhos', unit: 'pts' },
  ],
  mystery_boxes: [
    { key: 'mysteryBoxCount', label: 'Qtd. na arena', unit: 'un.' },
    { key: 'mysteryBoxMass', label: 'Massa extra', unit: 'massa' },
    { key: 'mysteryBoxScore', label: 'Pontos extras', unit: 'pts' },
  ],
  crown_nearmiss_streak: [
    { key: 'nearMissScore', label: 'Pontos raspão', unit: 'pts' },
    { key: 'nearMissTurboPct', label: 'Turbo raspão', unit: '%' },
    { key: 'bountyScore', label: 'Bônus recompensa', unit: 'pts' },
  ],
}

export function getSnakeArenaElementDynamicCopy(
  elementId: SnakeArenaElementId,
  config?: Partial<SnakeArenaElementsConfig> | null
): string {
  const eff = normalizeSnakeArenaElements(config).effects
  switch (elementId) {
    case 'gem_train':
      return `A cada ${eff.gemTrainIntervalSec}s um trem futurista atravessa a arena seguindo trilhos holográficos avisados com antecedência, soltando orbes e gemas (+${eff.gemTrainGemMass} massa / +${eff.gemTrainGemScore} pts). Pegue o vácuo atrás do último vagão para acelerar ou encoste nos vagões laterais para saquear carga extra (+${eff.gemTrainGrazeScore} pts)!`
    case 'energy_volcanoes': {
      const radiantTag =
        eff.volcanoRadiantPowers > 0
          ? ` e ${eff.volcanoRadiantPowers} ${pluralPt(eff.volcanoRadiantPowers, 'cristal radiante com Poder', 'cristais radiantes com Poder')}!`
          : '!'
      return `${eff.volcanoCount} ${pluralPt(eff.volcanoCount, 'vulcão entra', 'vulcões entram')} em erupção periodicamente (${eff.volcanoIntervalSec}s) em espiral, lançando ${eff.volcanoCrystalCount} Cristais de Energia 2.5D pelo ar (+${eff.volcanoCrystalMass} massa / +${eff.volcanoCrystalScore} pts${radiantTag} Observe a sombra no chão para disputar onde cada cristal vai pousar.`
    }
    case 'cosmic_chamber':
      return `Três chaves (+${eff.cosmicKeyScore} pts cada: Solar, Lunar e Estelar) ficam espalhadas pela arena e orbitam quem as carrega (e caem se o portador morrer!). Encaixe as 3 na Câmara Cósmica para abrir por ${eff.cosmicChamberOpenSec}s um tesouro lendário com Mega Núcleo, ${eff.cosmicChamberGemCount} Gemas (+${eff.cosmicChamberGemMass} massa), Poderes e fonte de orbes (recarga ${eff.cosmicChamberCooldownSec}s)!`
    case 'energy_butterflies':
      return `Até ${eff.butterflyMaxCount} criaturas luminosas que fogem das cobras e dão salto espacial se cercadas. Capturar concede bônus por cor: Ciano (Turbo 100% +${eff.butterflyCyanScore} pts), Esmeralda (+${eff.butterflyEmeraldMass} massa & multiplicador 2×), Dourada (+${eff.butterflyGoldScore} pts & chuva de ouro) ou Prismática (Poder instantâneo)!`
    case 'mystery_shells':
      return `${eff.shellCount} ${pluralPt(eff.shellCount, 'concha gigante abre', 'conchas gigantes abrem')} por ${eff.shellOpenSec}s revelando Pérolas Cósmicas (+${eff.shellPearlMass} massa / +${eff.shellPearlScore} pts e poderes raros). Exige precisão para entrar e sair antes que as valvas se fechem!`
    case 'abductor_ufo':
      return `${eff.abductorCount} ${pluralPt(eff.abductorCount, 'nave abdutora recolhe', 'naves abdutoras recolhem')} até ${eff.abductorCapacity} alimentos e gemas do chão com seu feixe trator e os depositam enriquecidos (+${eff.abductorBonusPct}%) em outra região da arena!`
    case 'mega_core':
      return `${eff.megaCoreCount} ${pluralPt(eff.megaCoreCount, 'núcleo viaja', 'núcleos viajam')} pelo centro da arena. Devore para ganhar +${eff.megaCoreMass} de massa calibrada, +${eff.megaCoreScore} pts, largura e Turbo 100%.`
    case 'armored_vaults':
      return `${eff.vaultCount} ${pluralPt(eff.vaultCount, 'cofre blindado', 'cofres blindados')} (${eff.vaultHp} HP): acerte para rachar as placas de blindagem até explodirem em chuva de gemas (+${eff.vaultGemMass} massa / +${eff.vaultBreakScore} pts) e poder!`
    case 'hyper_lanes':
      return `${eff.hyperLaneCount} corredores luminosos e ${eff.boostPadCount} pads de alta velocidade para manobras rápidas e interceptações.`
    case 'bumper_pillars':
      return `${eff.bumperCount} pilares estilo pinball: ricocheteie em alta velocidade com faíscas (+${eff.bumperScore} pts) e recarregue +${eff.bumperTurboPct}% de Turbo.`
    case 'acid_clouds':
      return `${eff.acidCloudCount} ${pluralPt(eff.acidCloudCount, 'nuvem ácida drena', 'nuvens ácidas drenam')} massa ao entrar, mas ${pluralPt(eff.acidCloudCount, 'esconde', 'escondem')} Gemas Tóxicas Lendárias (+${eff.acidGemMass} massa / +${eff.acidGemScore} pts)!`
    case 'armored_boss':
      return `Cobra chefe evolutiva (${eff.bossBaseHp} HP base, surge em ${eff.bossSpawnDelaySec}s) com Sifão Gravitacional, Onda Repulsora, Anel de Minas, Tempestade Elétrica, Disparo Meteoro e Blindagem Cristal — use Turbo para quebrar placas e estourar em Jackpot (+${eff.bossDefeatMass} massa / +${eff.bossDefeatScore} pts)!`
    case 'snake_hearts':
      return `Titãs abatidos (≥${eff.heartMinVictimMass} massa) deixam um coração pulsante com massa concentrada e +${eff.heartTurboPct}% de Turbo para disputar.`
    case 'cosmic_weathers':
      return `A cada ${eff.weatherIntervalSec}s a arena muda de clima por ${eff.weatherDurationSec}s: Apagão Neon, Gravidade Zero, Super Turbo ou Febre de Gemas!`
    case 'golden_comet':
      return `Chove a cada ${eff.cometIntervalSec}s na arena garantindo +${eff.cometMass} massa, +${eff.cometScore} pontos e salto rápido de tamanho.`
    case 'mystery_boxes':
      return `${eff.mysteryBoxCount} caixas pela arena que explodem em +${eff.mysteryBoxMass} massa, +${eff.mysteryBoxScore} pts e ativação instantânea de um Poder.`
    case 'crown_nearmiss_streak':
      return `Passe raspando no Turbo para ganhar +${eff.nearMissScore} pts e +${eff.nearMissTurboPct}% de energia, acumule sequências (+${eff.bountyScore} pts ao derrubar líderes) e cace o #1!`
  }
}

// ============================================================================
// 3. EVENTOS ESPECIAIS DURANTE AS PARTIDAS (INVASÃO ALIENÍGENA & METEOROS)
// ============================================================================

export type SnakeSpecialEventId = 'alien_invasion' | 'meteor_shower'

export const ALL_SNAKE_SPECIAL_EVENT_IDS: SnakeSpecialEventId[] = [
  'alien_invasion',
  'meteor_shower',
]

export interface SnakeSpecialEventMeta {
  id: SnakeSpecialEventId
  icon: string
  title: string
  badge: string
  accentColor: string
  cinematic: {
    kind: 'alien_invasion' | 'meteor_shower'
    headline: string
    subline: string
    color: string
    secondaryColor: string
    sfx: 'ufo_spawn' | 'meteor_fall'
  }
}

export const SNAKE_SPECIAL_EVENTS_META: SnakeSpecialEventMeta[] = [
  {
    id: 'alien_invasion',
    icon: '🛸',
    title: 'Invasão Alienígena',
    badge: 'EVENTO',
    accentColor: '#34d399',
    cinematic: {
      kind: 'alien_invasion',
      headline: '🛸 INVASÃO ALIENÍGENA!',
      subline: 'Naves largam recursos raros — use Turbo no feixe para abatê-las!',
      color: '#34d399',
      secondaryColor: '#a855f7',
      sfx: 'ufo_spawn',
    },
  },
  {
    id: 'meteor_shower',
    icon: '☄️',
    title: 'Chuva de Meteoros',
    badge: 'EVENTO',
    accentColor: '#fb923c',
    cinematic: {
      kind: 'meteor_shower',
      headline: '☄️ CHUVA DE METEOROS!',
      subline: 'Desvie das miras vermelhas e dispute os Cristais Estelares!',
      color: '#fb923c',
      secondaryColor: '#f43f5e',
      sfx: 'meteor_fall',
    },
  },
]

export interface SnakeSpecialEventEffectsConfig {
  eventIntervalSec: number
  alienDurationSec: number
  alienUfoCount: number
  alienUfoHp: number
  alienPlasmaMass: number
  alienJackpotMass: number
  alienJackpotScore: number
  meteorDurationSec: number
  meteorPerWave: number
  meteorCrystalCount: number
  meteorCrystalMass: number
  meteorCrystalScore: number
  meteorImpactMassLoss: number
}

export const SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS: Record<
  keyof SnakeSpecialEventEffectsConfig,
  SnakeNumericBound
> = {
  eventIntervalSec: { min: 25, max: 150, step: 2, defaultValue: 62 },
  alienDurationSec: { min: 10, max: 45, step: 2, defaultValue: 22 },
  alienUfoCount: { min: 1, max: 6, step: 1, defaultValue: 3 },
  alienUfoHp: { min: 1, max: 6, step: 1, defaultValue: 3 },
  alienPlasmaMass: { min: 15, max: 140, step: 5, defaultValue: 50 },
  alienJackpotMass: { min: 25, max: 200, step: 5, defaultValue: 70 },
  alienJackpotScore: { min: 80, max: 600, step: 20, defaultValue: 240 },
  meteorDurationSec: { min: 8, max: 40, step: 1, defaultValue: 15 },
  meteorPerWave: { min: 1, max: 5, step: 1, defaultValue: 2 },
  meteorCrystalCount: { min: 1, max: 6, step: 1, defaultValue: 3 },
  meteorCrystalMass: { min: 15, max: 120, step: 2, defaultValue: 44 },
  meteorCrystalScore: { min: 40, max: 400, step: 10, defaultValue: 130 },
  meteorImpactMassLoss: { min: 0, max: 60, step: 2, defaultValue: 18 },
}

export interface SnakeSpecialEventsConfig {
  enabled: boolean
  allowedEvents: SnakeSpecialEventId[]
  effects: SnakeSpecialEventEffectsConfig
}

export function createDefaultSnakeSpecialEventEffects(): SnakeSpecialEventEffectsConfig {
  const out = {} as SnakeSpecialEventEffectsConfig
  for (const k of Object.keys(SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS) as Array<
    keyof SnakeSpecialEventEffectsConfig
  >) {
    out[k] = SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS[k].defaultValue
  }
  return out
}

export function createDefaultSnakeSpecialEvents(): SnakeSpecialEventsConfig {
  return {
    enabled: true,
    allowedEvents: [...ALL_SNAKE_SPECIAL_EVENT_IDS],
    effects: createDefaultSnakeSpecialEventEffects(),
  }
}

export function normalizeSnakeSpecialEvents(raw: unknown): SnakeSpecialEventsConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const rawEffects =
    src.effects && typeof src.effects === 'object'
      ? (src.effects as Record<string, unknown>)
      : {}

  const effects = {} as SnakeSpecialEventEffectsConfig
  for (const k of Object.keys(SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS) as Array<
    keyof SnakeSpecialEventEffectsConfig
  >) {
    effects[k] = clampSnakeBound(rawEffects[k], SNAKE_SPECIAL_EVENT_EFFECT_BOUNDS[k])
  }

  const allowedEvents: SnakeSpecialEventId[] = Array.isArray(src.allowedEvents)
    ? Array.from(
        new Set(
          src.allowedEvents
            .map(v => String(v) as SnakeSpecialEventId)
            .filter(v => ALL_SNAKE_SPECIAL_EVENT_IDS.includes(v))
        )
      )
    : [...ALL_SNAKE_SPECIAL_EVENT_IDS]

  return {
    enabled: src.enabled !== false,
    allowedEvents,
    effects,
  }
}

export const SNAKE_SPECIAL_EVENT_EFFECT_FIELDS: Record<
  SnakeSpecialEventId,
  Array<{ key: keyof SnakeSpecialEventEffectsConfig; label: string; unit: string }>
> = {
  alien_invasion: [
    { key: 'alienDurationSec', label: 'Duração da invasão', unit: 's' },
    { key: 'alienUfoCount', label: 'Qtd. de OVNIs', unit: 'naves' },
    { key: 'alienUfoHp', label: 'Golpes p/ abater', unit: 'golpes' },
    { key: 'alienPlasmaMass', label: 'Massa Plasma Alien', unit: 'massa' },
    { key: 'alienJackpotMass', label: 'Massa Núcleo OVNI', unit: 'massa' },
    { key: 'alienJackpotScore', label: 'Jackpot abate', unit: 'pts' },
  ],
  meteor_shower: [
    { key: 'meteorDurationSec', label: 'Duração da chuva', unit: 's' },
    { key: 'meteorPerWave', label: 'Meteoros por onda', unit: 'un.' },
    { key: 'meteorCrystalCount', label: 'Cristais por cratera', unit: 'un.' },
    { key: 'meteorCrystalMass', label: 'Massa do cristal', unit: 'massa' },
    { key: 'meteorCrystalScore', label: 'Pontos do cristal', unit: 'pts' },
    { key: 'meteorImpactMassLoss', label: 'Dano no impacto', unit: 'massa' },
  ],
}

export function getSnakeSpecialEventDynamicCopy(
  eventId: SnakeSpecialEventId,
  config?: Partial<SnakeSpecialEventsConfig> | null
): string {
  const eff = normalizeSnakeSpecialEvents(config).effects
  if (eventId === 'alien_invasion') {
    return `${eff.alienUfoCount} ${pluralPt(eff.alienUfoCount, 'nave OVNI cruza', 'naves OVNIs cruzam')} a arena por ${eff.alienDurationSec}s com feixes tratores liberando Cápsulas Alienígenas, Caixas Bônus e Plasma (+${eff.alienPlasmaMass} massa). Passe pelo feixe no chão usando Turbo, Dash ou Poder ativo para atingir a nave — ${eff.alienUfoHp} ${pluralPt(eff.alienUfoHp, 'golpe derruba', 'golpes derrubam')} o OVNI com Jackpot (+${eff.alienJackpotMass} massa / +${eff.alienJackpotScore} pts + Poder)!`
  }
  return `${eff.meteorPerWave} ${pluralPt(eff.meteorPerWave, 'meteoro cai', 'meteoros caem')} por onda durante ${eff.meteorDurationSec}s em locais previamente sinalizados por miras vermelhas pulsantes! Desvie do centro da explosão${eff.meteorImpactMassLoss > 0 ? ` (-${eff.meteorImpactMassLoss} massa)` : ''} e corra até a cratera incandescente para coletar até ${eff.meteorCrystalCount} Cristais Estelares (+${eff.meteorCrystalMass} massa / +${eff.meteorCrystalScore} pts)!`
}

import {
  ALL_SNAKE_POWER_IDS,
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  SNAKE_POWERS,
  SNAKE_SKINS,
  SNAKE_TEAM_COLORS,
  SNAKE_TEAM_META,
  normalizeSnakeBotDifficulty,
  type SnakeBotDifficulty,
  type SnakeCosmeticsSelection,
  type SnakeGameMode,
  type SnakeMovementSpeedConfig,
  type SnakePowerId,
  type SnakeSkinDef,
  type SnakeTeamColor,
} from './types'

export type { SnakeMovementSpeedConfig }

// Arena muito maior (6.400 x 6.400 px) para manobras amplas e batalhas gigantes
export const SNAKE_WORLD_RADIUS = 3200
export const SNAKE_DUEL_WORLD_RADIUS = 2000

export function getWorldRadiusForMode(mode: SnakeGameMode): number {
  return mode === 'duelo_1v1' ? SNAKE_DUEL_WORLD_RADIUS : SNAKE_WORLD_RADIUS
}
export const SNAKE_BASE_SPEED = 2.165625
export const SNAKE_TURBO_SPEED = 3.898125
export const SNAKE_PAD_BOOST_SPEED = 6.09
export const SNAKE_TURN_RATE = 0.148

export interface SnakeSpeedBound {
  min: number
  max: number
  step: number
  defaultValue: number
}

export const SNAKE_SPEED_BOUNDS: Record<keyof SnakeMovementSpeedConfig, SnakeSpeedBound> = {
  normalSpeedPct: { min: -50, max: 100, step: 5, defaultValue: 0 },
  turboSpeedPct: { min: -50, max: 100, step: 5, defaultValue: 0 },
  boostPadSpeedPct: { min: -50, max: 100, step: 5, defaultValue: 0 },
  turnRatePct: { min: -40, max: 80, step: 5, defaultValue: 0 },
  turboDrainPct: { min: -60, max: 100, step: 5, defaultValue: 0 },
}

export interface SnakeSpeedPreset {
  id: string
  emoji: string
  label: string
  description: string
  values: SnakeMovementSpeedConfig
}

export const SNAKE_SPEED_PRESETS: SnakeSpeedPreset[] = [
  {
    id: 'tactical',
    emoji: '🐢',
    label: 'Tático / Calmo',
    description: 'Movimentos mais suaves e fáceis de controlar para turmas menores.',
    values: {
      normalSpeedPct: -25,
      turboSpeedPct: -20,
      boostPadSpeedPct: -20,
      turnRatePct: -10,
      turboDrainPct: -25,
    },
  },
  {
    id: 'standard',
    emoji: '⚖️',
    label: 'Padrão Oficial',
    description: 'Velocidade original equilibrada do IMPACTO - Snake (0% • 1,00×).',
    values: {
      normalSpeedPct: 0,
      turboSpeedPct: 0,
      boostPadSpeedPct: 0,
      turnRatePct: 0,
      turboDrainPct: 0,
    },
  },
  {
    id: 'agile',
    emoji: '⚡',
    label: 'Ágil',
    description: 'Ritmo acelerado com curvas mais responsivas sem perder controle.',
    values: {
      normalSpeedPct: 20,
      turboSpeedPct: 25,
      boostPadSpeedPct: 20,
      turnRatePct: 15,
      turboDrainPct: 0,
    },
  },
  {
    id: 'arcade',
    emoji: '🚀',
    label: 'Arcade Frenético',
    description: 'Alta velocidade em tudo, curvas ágeis e Turbo mais duradouro.',
    values: {
      normalSpeedPct: 45,
      turboSpeedPct: 55,
      boostPadSpeedPct: 45,
      turnRatePct: 30,
      turboDrainPct: -20,
    },
  },
  {
    id: 'hyper_turbo',
    emoji: '☄️',
    label: 'Hiper Turbo',
    description: 'Cruzeiro confortável com explosões radicais no Turbo e Esteiras.',
    values: {
      normalSpeedPct: 15,
      turboSpeedPct: 80,
      boostPadSpeedPct: 65,
      turnRatePct: 25,
      turboDrainPct: -40,
    },
  },
]

export function createDefaultSnakeMovementSpeeds(): SnakeMovementSpeedConfig {
  return {
    normalSpeedPct: SNAKE_SPEED_BOUNDS.normalSpeedPct.defaultValue,
    turboSpeedPct: SNAKE_SPEED_BOUNDS.turboSpeedPct.defaultValue,
    boostPadSpeedPct: SNAKE_SPEED_BOUNDS.boostPadSpeedPct.defaultValue,
    turnRatePct: SNAKE_SPEED_BOUNDS.turnRatePct.defaultValue,
    turboDrainPct: SNAKE_SPEED_BOUNDS.turboDrainPct.defaultValue,
  }
}

function clampSnakeSpeedPct(raw: unknown, bound: SnakeSpeedBound): number {
  const num = Number(raw)
  if (!Number.isFinite(num)) return bound.defaultValue
  return Math.min(bound.max, Math.max(bound.min, Math.round(num)))
}

export function normalizeSnakeMovementSpeeds(raw: unknown): SnakeMovementSpeedConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    normalSpeedPct: clampSnakeSpeedPct(src.normalSpeedPct, SNAKE_SPEED_BOUNDS.normalSpeedPct),
    turboSpeedPct: clampSnakeSpeedPct(src.turboSpeedPct, SNAKE_SPEED_BOUNDS.turboSpeedPct),
    boostPadSpeedPct: clampSnakeSpeedPct(src.boostPadSpeedPct, SNAKE_SPEED_BOUNDS.boostPadSpeedPct),
    turnRatePct: clampSnakeSpeedPct(src.turnRatePct, SNAKE_SPEED_BOUNDS.turnRatePct),
    turboDrainPct: clampSnakeSpeedPct(src.turboDrainPct, SNAKE_SPEED_BOUNDS.turboDrainPct),
  }
}

export interface ResolvedSnakeMovementPhysics {
  config: SnakeMovementSpeedConfig
  baseSpeed: number
  turboSpeed: number
  padBoostSpeed: number
  turnRate: number
  turboDrainMultiplier: number
  turboDrainPerFrame: number
  turboFlooredToBase: boolean
  padFlooredToTurbo: boolean
}

/**
 * Resolves effective Snake movement physics from percentage adjustments while
 * preserving monotonic speed hierarchy (normal <= turbo <= boost pad).
 */
export function resolveSnakeMovementPhysics(
  raw?: Partial<SnakeMovementSpeedConfig> | null
): ResolvedSnakeMovementPhysics {
  const config = normalizeSnakeMovementSpeeds(raw)
  const baseSpeed = Number((SNAKE_BASE_SPEED * ((100 + config.normalSpeedPct) / 100)).toFixed(6))
  const rawTurboSpeed = Number((SNAKE_TURBO_SPEED * ((100 + config.turboSpeedPct) / 100)).toFixed(6))
  const turboFlooredToBase = rawTurboSpeed < baseSpeed
  const turboSpeed = turboFlooredToBase ? baseSpeed : rawTurboSpeed
  const rawPadSpeed = Number((SNAKE_PAD_BOOST_SPEED * ((100 + config.boostPadSpeedPct) / 100)).toFixed(6))
  const padFlooredToTurbo = rawPadSpeed < turboSpeed
  const padBoostSpeed = padFlooredToTurbo ? turboSpeed : rawPadSpeed
  const turnRate = Number((SNAKE_TURN_RATE * ((100 + config.turnRatePct) / 100)).toFixed(6))
  const turboDrainMultiplier = Number(((100 + config.turboDrainPct) / 100).toFixed(4))
  const turboDrainPerFrame = Number((TURBO_DRAIN_PER_FRAME * turboDrainMultiplier).toFixed(4))

  return {
    config,
    baseSpeed,
    turboSpeed,
    padBoostSpeed,
    turnRate,
    turboDrainMultiplier,
    turboDrainPerFrame,
    turboFlooredToBase,
    padFlooredToTurbo,
  }
}

export function normalizeSnakeAngle(angle: number): number {
  let a = angle
  while (a > Math.PI) a -= Math.PI * 2
  while (a < -Math.PI) a += Math.PI * 2
  return a
}

// Botão Turbo: uso estratégico mais curto (~1.85s contínuo) e cooldown maior (6.0s ao esgotar)
export const TURBO_DRAIN_PER_FRAME = 0.9 // ~111 frames = 1.85s a 60fps
export const TURBO_PASSIVE_RECHARGE_PER_FRAME = 0.55 // ~3.0s para recarga parcial completa
export const TURBO_OVERHEAT_COOLDOWN_FRAMES = 360 // 6.0 segundos de cooldown ao esgotar!
export const TURBO_ORB_RECHARGE = 5.0
export const TURBO_GEM_RECHARGE = 42

/**
 * Raios canônicos dos poderes em área (+50% aplicados nos poderes solicitados).
 * Única fonte de verdade compartilhada entre simulação, bots e renderizador.
 */
export const SNAKE_POWER_RADII = {
  magnet: 315, // +50% (anterior: 210)
  freezeLocal: 1650, // +50% (anterior: 1100)
  hurricane: 480, // +50% (anterior: 320)
  vampireBite: 300, // -15% (anterior: 353)
  blackHolePull: 434, // -15% (anterior: 510)
  blackHoleAttract: 485, // -15% (anterior: 570)
  chronoField: 435, // +50% (anterior: 290)
  midasTouch: 390, // +50% (anterior: 260)
  reversePolarityField: 520,
  reversePolarityRepel: 225,
  dominanceMagnet: 240,
  lightningDashShock: 165,
  lightningDashWhip: 340,
} as const

export const LIGHTNING_WHIP_SURGE_INTERVAL_TICKS = 120
export const LIGHTNING_WHIP_SURGE_DURATION_TICKS = 22
export const LIGHTNING_WHIP_CONE_HALF_ANGLE = 1.05

export interface Vec2 {
  x: number
  y: number
}

export type SnakeBossSkillId =
  | 'siphon'
  | 'seismic_pulse'
  | 'meteor_dash'
  | 'prism_shell'
  | 'pinata_mines'
  | 'thunder_vortex'

export type SnakeBossSkillPhase = 'telegraph' | 'active' | 'recover'

export const SNAKE_BOSS_SKILL_RADII = {
  siphon: 576, // +20% (anterior: 480)
  seismicPulse: 420,
  thunderStrike: 108,
} as const

export interface SnakeBossThunderZone {
  id: number
  bossId: string
  x: number
  y: number
  r: number
  ttlTicks: number
  maxTtlTicks: number
  detonatedTicks?: number
}

export interface BossArmorTierDef {
  tier: 0 | 1 | 2 | 3
  minMass: number
  label: string
  badge: string
  maxPlates: number
  hpBonus: number
  radiusMult: number
  cooldownMult: number
}

export const BOSS_ARMOR_TIERS: readonly BossArmorTierDef[] = [
  { tier: 0, minMass: 0, label: 'Padrão', badge: '', maxPlates: 0, hpBonus: 0, radiusMult: 1, cooldownMult: 1 },
  { tier: 1, minMass: 650, label: 'Blindado Pesado', badge: '🛡️ Nv.1', maxPlates: 1, hpBonus: 2, radiusMult: 1.1, cooldownMult: 0.9 },
  { tier: 2, minMass: 1000, label: 'Colosso Blindado', badge: '🔱 COLOSSO', maxPlates: 2, hpBonus: 3, radiusMult: 1.2, cooldownMult: 0.82 },
  { tier: 3, minMass: 1450, label: 'Titã Dourado', badge: '👑 TITÃ', maxPlates: 3, hpBonus: 4, radiusMult: 1.3, cooldownMult: 0.72 },
]

export function getBossArmorTier(mass: number): BossArmorTierDef {
  for (let i = BOSS_ARMOR_TIERS.length - 1; i >= 0; i--) {
    if (mass >= BOSS_ARMOR_TIERS[i].minMass) return BOSS_ARMOR_TIERS[i]
  }
  return BOSS_ARMOR_TIERS[0]
}

export interface SnakeBossSkillMeta {
  id: SnakeBossSkillId
  icon: string
  label: string
  telegraphLabel: string
  color: string
  secondaryColor: string
}

export const SNAKE_BOSS_SKILL_META: Record<SnakeBossSkillId, SnakeBossSkillMeta> = {
  siphon: {
    id: 'siphon',
    icon: '🧲',
    label: 'SIFÃO GRAVITACIONAL',
    telegraphLabel: 'SUGANDO PONTOS!',
    color: '#c084fc',
    secondaryColor: '#facc15',
  },
  seismic_pulse: {
    id: 'seismic_pulse',
    icon: '⚡',
    label: 'ONDA REPULSORA',
    telegraphLabel: 'ONDA REPULSORA!',
    color: '#38bdf8',
    secondaryColor: '#facc15',
  },
  meteor_dash: {
    id: 'meteor_dash',
    icon: '🚀',
    label: 'DISPARO METEORO',
    telegraphLabel: 'MIRANDO METEORO!',
    color: '#fb923c',
    secondaryColor: '#fde047',
  },
  prism_shell: {
    id: 'prism_shell',
    icon: '🛡️',
    label: 'BLINDAGEM CRISTAL',
    telegraphLabel: 'ATIVANDO BLINDAGEM!',
    color: '#2dd4bf',
    secondaryColor: '#e0f2fe',
  },
  pinata_mines: {
    id: 'pinata_mines',
    icon: '💣',
    label: 'ANEL DE MINAS',
    telegraphLabel: 'MINAS EM VOLTA!',
    color: '#fb7185',
    secondaryColor: '#facc15',
  },
  thunder_vortex: {
    id: 'thunder_vortex',
    icon: '🌩️',
    label: 'TEMPESTADE ELÉTRICA',
    telegraphLabel: 'CHAMANDO RAIOS!',
    color: '#fde047',
    secondaryColor: '#38bdf8',
  },
}

export interface SnakeEntity {
  id: string
  name: string
  level: number
  turma?: string
  team?: string
  isBot: boolean
  isLocal: boolean
  isClone?: boolean
  isGoldenPinata?: boolean
  pinataHp?: number
  pinataMaxHp?: number
  pinataHitFlashTicks?: number
  pinataBumpCooldownTicks?: number
  bossPhase?: 1 | 2 | 3
  bossSkill?: SnakeBossSkillId | null
  bossSkillPhase?: SnakeBossSkillPhase | null
  bossSkillTicks?: number
  bossSkillTotalTicks?: number
  bossSkillCooldownTicks?: number
  bossTreasuryMass?: number
  bossSiphonCycleMass?: number
  bossStunTicks?: number
  bossDashAngle?: number
  bossArmorTier?: 0 | 1 | 2 | 3
  bossArmorPlates?: number
  bossMaxArmorPlates?: number
  bossPhase2Triggered?: boolean
  bossPhase3Triggered?: boolean
  isCrownedLeader?: boolean
  skin: SnakeSkinDef
  cosmetics: SnakeCosmeticsSelection
  avatarUrl?: string
  x: number
  y: number
  angle: number
  targetAngle: number
  mass: number
  alive: boolean
  respawnTicks: number
  spawnShieldTicks: number
  boost: boolean
  padBoostTicks: number
  dashTicks?: number
  path: Vec2[]
  gulpWave: number
  blinkSeed: number
  kills: number
  killStreak?: number
  regicides: number
  deaths: number
  score: number
  maxMass: number
  maxWidthScale: number
  multi: number
  multiTicks: number
  heldPower: SnakePowerId | null
  activePower: SnakePowerId | null
  powerTicks: number
  shieldCharges: number
  secondChanceArmed: boolean
  phoenixArmed: boolean
  frozenTicks: number
  chronoSlowTicks?: number
  shockedTicks?: number
  wallBounceTicks?: number
  portalCooldownTicks?: number
  lastPortalExitFrame?: number
  cloneOwnerId?: string
  eliminationSeq?: number
  leftMatch?: boolean
}

export interface SnakeFoodOrb {
  id: number
  x: number
  y: number
  r: number
  color: string
  value: number
  isLoot: boolean
  phase: number
  sourceSnakeId?: string
  sourceIgnoreTicks?: number
}

export interface SnakeBonusGem {
  id: number
  x: number
  y: number
  r: number
  icon: string
  label: string
  massValue: number
  scoreValue: number
  multiBonus: number
  phase: number
}

export interface SnakePowerCapsule {
  id: number
  powerId: SnakePowerId
  x: number
  y: number
  r: number
  phase: number
}

export interface SnakeMysteryBox {
  id: number
  x: number
  y: number
  r: number
  phase: number
}

export interface SnakeBoostPad {
  x: number
  y: number
  angle: number
  r: number
}

export interface SnakeWormhole {
  id: number
  pairId: number
  x: number
  y: number
  r: number
  color: string
  phase: number
}

export interface SnakeElectricMine {
  id: number
  x: number
  y: number
  r: number
  phase: number
}

export interface SnakeMegaCore {
  x: number
  y: number
  angle: number
  r: number
  phase: number
}

export interface SnakeFrenzyZone {
  x: number
  y: number
  r: number
  multiplier: 2 | 3
  phase: number
}

export interface SnakeBumperPillar {
  id: number
  x: number
  y: number
  r: number
  color: string
  pulseTicks: number
  phase: number
}

export interface SnakeAcidCloud {
  id: number
  x: number
  y: number
  vx: number
  vy: number
  r: number
  phase: number
}

export interface SnakeArmoredVault {
  id: number
  x: number
  y: number
  r: number
  hp: number
  maxHp: number
  hitFlashTicks: number
  phase: number
}

export interface SnakeHyperLane {
  id: number
  x1: number
  y1: number
  x2: number
  y2: number
  width: number
  color: string
  phase: number
}

export interface SnakeTrailBomb {
  id: number
  ownerId: string
  ownerTeam?: string
  ownerTurma?: string
  x: number
  y: number
  r: number
  ttlTicks: number
  color: string
  phase: number
  isBossBomb?: boolean
}

export interface SnakePrismSegment {
  id: number
  ownerId: string
  ownerTeam?: string
  ownerTurma?: string
  x: number
  y: number
  r: number
  ttlTicks: number
  maxTtlTicks: number
  color: string
}

export interface SnakeHeartLoot {
  id: number
  x: number
  y: number
  r: number
  massValue: number
  scoreValue: number
  color: string
  ttlTicks: number
  phase: number
}

export interface SnakeVampireBeam {
  fromX: number
  fromY: number
  toX: number
  toY: number
  color: string
}

export interface SnakePolarityRepelZone {
  x: number
  y: number
  r: number
  casterX: number
  casterY: number
}

export interface SnakeShockwaveRing {
  active: boolean
  x: number
  y: number
  r: number
  maxR: number
  color: string
  life: number
  lineWidth: number
}

export type SnakeTrailParticleShape =
  | 'orb'
  | 'star'
  | 'crystal'
  | 'bolt'
  | 'petal'
  | 'ring'
  | 'coin'
  | 'glitch'
  | 'heart'

export interface SnakeParticle {
  active: boolean
  x: number
  y: number
  vx: number
  vy: number
  r: number
  color: string
  life: number
  decay: number
  kind?: 'dot' | 'streak' | 'ring'
  shape?: SnakeTrailParticleShape
  rot?: number
}

export interface SnakeFloatingText {
  active: boolean
  x: number
  y: number
  vy: number
  text: string
  color: string
  life: number
  decay: number
  scale: number
}

export interface SnakeArenaEvent {
  type:
    | 'power_activated'
    | 'kill'
    | 'regicide'
    | 'mega_core'
    | 'comet'
    | 'mystery_box'
    | 'wormhole'
    | 'phoenix_revive'
    | 'second_chance_revive'
    | 'shield_block'
    | 'mine_hit'
    | 'mine_destroyed'
    | 'vault_broken'
    | 'weather_shift'
    | 'golden_pinata'
    | 'near_miss'
    | 'player_died'
  headline: string
  detail: string
  color: string
  icon: string
  powerId?: SnakePowerId
  killerName?: string
  victimName?: string
}

/**
 * Resolve colisão elástica contra pilares rebatedores internos (estilo pinball) ou cofre blindado.
 */
export function resolveCircularBumperBounce(params: {
  x: number
  y: number
  angle: number
  centerX: number
  centerY: number
  obstacleRadius: number
  headRadius: number
}): {
  bounced: boolean
  x: number
  y: number
  angle: number
  impactX: number
  impactY: number
} {
  const dx = params.x - params.centerX
  const dy = params.y - params.centerY
  const dist = Math.hypot(dx, dy)
  const minDist = params.obstacleRadius + params.headRadius + 2
  if (dist >= minDist || dist === 0) {
    return {
      bounced: false,
      x: params.x,
      y: params.y,
      angle: params.angle,
      impactX: params.x,
      impactY: params.y,
    }
  }

  const nx = dx / dist
  const ny = dy / dist
  const pushDist = minDist + 8
  const nextX = params.centerX + nx * pushDist
  const nextY = params.centerY + ny * pushDist
  const impactX = params.centerX + nx * params.obstacleRadius
  const impactY = params.centerY + ny * params.obstacleRadius

  const vx = Math.cos(params.angle)
  const vy = Math.sin(params.angle)
  const dot = vx * nx + vy * ny
  const nextAngle =
    dot < 0
      ? Math.atan2(vy - 2 * dot * ny + ny * 0.25, vx - 2 * dot * nx + nx * 0.25)
      : Math.atan2(ny, nx)

  return {
    bounced: true,
    x: nextX,
    y: nextY,
    angle: nextAngle,
    impactX,
    impactY,
  }
}

export const GOLDEN_PINATA_MAX_HP = 12

/**
 * Resolve colisão de trombada (ram/bump) contra a Capy Dourada:
 * - Quem tromba NUNCA morre: ricocheteia elasticamente com impulso e empurra a Capy Dourada.
 * - Turbo / Dash / Dominância aplicam golpe pesado (2 de dano em vez de 1).
 */
export function resolvePinataRamBounce(params: {
  attackerX: number
  attackerY: number
  attackerAngle: number
  attackerHeadRadius: number
  attackerIsHeavy: boolean
  pinataX: number
  pinataY: number
  pinataAngle: number
  pinataHp: number
  pinataMaxHp: number
  impactSegX: number
  impactSegY: number
  impactSegRadius: number
  stormRadius?: number
}): {
  bounced: boolean
  attackerX: number
  attackerY: number
  attackerAngle: number
  pinataX: number
  pinataY: number
  pinataAngle: number
  impactX: number
  impactY: number
  damage: number
  heavy: boolean
  nextHp: number
  defeated: boolean
} {
  const res = resolveCircularBumperBounce({
    x: params.attackerX,
    y: params.attackerY,
    angle: params.attackerAngle,
    centerX: params.impactSegX,
    centerY: params.impactSegY,
    obstacleRadius: params.impactSegRadius,
    headRadius: params.attackerHeadRadius,
  })

  if (!res.bounced) {
    return {
      bounced: false,
      attackerX: params.attackerX,
      attackerY: params.attackerY,
      attackerAngle: params.attackerAngle,
      pinataX: params.pinataX,
      pinataY: params.pinataY,
      pinataAngle: params.pinataAngle,
      impactX: params.impactSegX,
      impactY: params.impactSegY,
      damage: 0,
      heavy: false,
      nextHp: params.pinataHp,
      defeated: false,
    }
  }

  // Push Capy Dourada away from the impact vector so she jolts & scrambles in panic
  const pushDx = params.pinataX - params.attackerX
  const pushDy = params.pinataY - params.attackerY
  const pushDist = Math.hypot(pushDx, pushDy) || 1
  const nx = pushDx / pushDist
  const ny = pushDy / pushDist
  const knockDist = params.attackerIsHeavy ? 26 : 16
  let nextPinataX = params.pinataX + nx * knockDist
  let nextPinataY = params.pinataY + ny * knockDist

  if (params.stormRadius && params.stormRadius > 120) {
    const maxR = params.stormRadius - 48
    const distFromCenter = Math.hypot(nextPinataX, nextPinataY)
    if (distFromCenter > maxR && distFromCenter > 0) {
      nextPinataX = (nextPinataX / distFromCenter) * maxR
      nextPinataY = (nextPinataY / distFromCenter) * maxR
    }
  }

  const awayAngle = Math.atan2(ny, nx)
  const nextPinataAngle = normalizeSnakeAngle(
    awayAngle + (Math.sin(params.attackerX * 0.1 + params.pinataY * 0.1) * 0.35)
  )

  const damage = params.attackerIsHeavy ? 2 : 1
  const nextHp = Math.max(0, params.pinataHp - damage)

  return {
    bounced: true,
    attackerX: res.x,
    attackerY: res.y,
    attackerAngle: res.angle,
    pinataX: nextPinataX,
    pinataY: nextPinataY,
    pinataAngle: nextPinataAngle,
    impactX: res.impactX,
    impactY: res.impactY,
    damage,
    heavy: params.attackerIsHeavy,
    nextHp,
    defeated: nextHp <= 0,
  }
}

/**
 * Distância de ponto até segmento de reta (usado para Esteiras Hiper-Turbo).
 */
export function distanceToLineSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; dirAngle: number } {
  const vx = x2 - x1
  const vy = y2 - y1
  const lenSq = vx * vx + vy * vy
  if (lenSq <= 0.0001) {
    return { dist: Math.hypot(px - x1, py - y1), dirAngle: 0 }
  }
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq))
  const projX = x1 + t * vx
  const projY = y1 + t * vy
  return {
    dist: Math.hypot(px - projX, py - projY),
    dirAngle: Math.atan2(vy, vx),
  }
}

/**
 * Crescimento equilibrado e progressivo em LARGURA:
 * - Massa 160  -> raio ~15.2px (1.1x - ágil no início)
 * - Massa 500  -> raio ~21.8px (1.6x)
 * - Massa 1000 -> raio ~29.6px (2.1x)
 * - Massa 2500 -> raio ~48.7px (3.5x)
 * - Massa 5500 -> raio ~80.2px (5.7x gigante, teto 86px!)
 */
export function getSnakeWidthRadius(mass: number): number {
  const safe = Math.max(40, mass)
  return Math.min(86, 10.5 + Math.pow(safe, 0.76) * 0.1)
}

export function getSnakeWidthScale(mass: number): number {
  return Number((getSnakeWidthRadius(mass) / 14).toFixed(2))
}

/**
 * Comprimento cresce de forma progressiva e proporcional até 320 segmentos em cobras colossais.
 */
export function getSnakeSegmentCount(mass: number): number {
  const safe = Math.max(40, mass)
  return Math.min(320, Math.max(20, Math.floor(12 + Math.pow(safe, 0.78) * 0.36)))
}

export function getSnakeCameraZoom(mass: number, isTurboActive: boolean): number {
  const base = (isTurboActive ? 0.84 : 0.92) - Math.pow(Math.max(50, mass), 0.38) * 0.022
  return Math.max(0.28, Math.min(0.88, base))
}

/**
 * Calibra o ganho de massa conforme o tamanho atual da cobra:
 * - Início ágil e recompensador (100% até massa 400)
 * - Progressão suave e equilibrada em massas altas para evitar crescimento instantâneo
 */
export function computeCalibratedMassGain(
  currentMass: number,
  baseMassGain: number,
  frenzyMultiplier = 1
): number {
  const safeMass = Math.max(40, currentMass)
  const scale = safeMass <= 400 ? 1 : Math.max(0.45, 1 - Math.log10(safeMass / 400) * 0.42)
  return Math.max(0.4, baseMassGain * frenzyMultiplier * scale)
}

/**
 * Colisão elástica com a parede da arena:
 * A cobra NÃO morre ao bater na borda — ela tromba, solta faíscas e rebate de volta no mesmo local.
 */
export function resolveArenaWallBounce(params: {
  x: number
  y: number
  angle: number
  boundaryRadius: number
  headRadius: number
}): {
  bounced: boolean
  x: number
  y: number
  angle: number
  impactX: number
  impactY: number
} {
  const maxDist = Math.max(100, params.boundaryRadius - params.headRadius - 4)
  const dist = Math.hypot(params.x, params.y)
  if (dist <= maxDist || dist === 0) {
    return {
      bounced: false,
      x: params.x,
      y: params.y,
      angle: params.angle,
      impactX: params.x,
      impactY: params.y,
    }
  }

  const nx = params.x / dist
  const ny = params.y / dist
  const recoilDist = Math.max(80, maxDist - 6)
  const clampedX = nx * recoilDist
  const clampedY = ny * recoilDist
  const impactX = nx * params.boundaryRadius
  const impactY = ny * params.boundaryRadius

  const vx = Math.cos(params.angle)
  const vy = Math.sin(params.angle)
  const dot = vx * nx + vy * ny

  let nextAngle: number
  if (dot > 0) {
    const rx = vx - 2 * dot * nx
    const ry = vy - 2 * dot * ny
    // Deflexão interna suave para evitar que raspe indefinidamente na parede
    nextAngle = Math.atan2(ry - ny * 0.42, rx - nx * 0.42)
  } else {
    nextAngle = Math.atan2(-ny, -nx)
  }

  return {
    bounced: true,
    x: clampedX,
    y: clampedY,
    angle: nextAngle,
    impactX,
    impactY,
  }
}

export function getSnakeSegments(
  snake: Pick<SnakeEntity, 'x' | 'y' | 'mass' | 'path'>,
  out?: { segs: Vec2[]; r: number }
): {
  segs: Vec2[]
  r: number
} {
  const r = getSnakeWidthRadius(snake.mass)
  const count = getSnakeSegmentCount(snake.mass)
  const spacing = r * 0.52
  const segs: Vec2[] = out ? out.segs : []
  let segIdx = 0

  const writeSeg = (sx: number, sy: number) => {
    const slot = segs[segIdx]
    if (slot) {
      slot.x = sx
      slot.y = sy
    } else {
      segs.push({ x: sx, y: sy })
    }
    segIdx += 1
  }

  writeSeg(snake.x, snake.y)

  let prevX = snake.x
  let prevY = snake.y
  let nextDist = spacing

  for (let i = 0; i < snake.path.length && segIdx < count; i++) {
    const cur = snake.path[i]
    const dx = cur.x - prevX
    const dy = cur.y - prevY
    const edgeLen = Math.hypot(dx, dy)
    if (edgeLen > 1e-6) {
      const ux = dx / edgeLen
      const uy = dy / edgeLen
      let traveled = 0
      while (traveled + nextDist <= edgeLen && segIdx < count) {
        traveled += nextDist
        writeSeg(prevX + ux * traveled, prevY + uy * traveled)
        nextDist = spacing
      }
      nextDist -= edgeLen - traveled
    }
    prevX = cur.x
    prevY = cur.y
  }

  segs.length = segIdx
  if (out) {
    out.r = r
    return out
  }
  return { segs, r }
}

/**
 * Appends a snake head sample to `path` anchored against `path[1]` (never drifting `path[0]`),
 * subdividing large continuous steps and recycling tail nodes to prevent per-frame allocations.
 */
export function pushSnakePathPoint(path: Vec2[], x: number, y: number, mass: number): void {
  const r = getSnakeWidthRadius(mass)
  const segCount = getSnakeSegmentCount(mass)
  const minStep = Math.max(2, Math.min(7, r * 0.14))
  const maxPoints = Math.min(
    5600,
    Math.max(200, Math.ceil((segCount * r * 0.65) / Math.min(minStep, 3.0)) + 60)
  )

  const head = path[0]
  if (!head) {
    path.push({ x, y })
    return
  }

  if (path.length === 1) {
    const dx = x - head.x
    const dy = y - head.y
    if (dx * dx + dy * dy > 1e-6) {
      path.unshift({ x, y })
    }
    return
  }

  // Guard against un-rebuilt discontinuities: keep body attached rather than stretching across the arena
  const hdx = x - head.x
  const hdy = y - head.y
  const headDistSq = hdx * hdx + hdy * hdy
  if (headDistSq > 450 * 450) {
    for (let i = 0; i < path.length; i++) {
      path[i].x += hdx
      path[i].y += hdy
    }
    return
  }

  // Anchor distance check against `path[1]` so `path[0]` stays within `minStep` of `path[1]`
  const anchor = path[1]
  const adx = x - anchor.x
  const ady = y - anchor.y
  if (adx * adx + ady * ady < minStep * minStep) {
    head.x = x
    head.y = y
    return
  }

  const pushSample = (px: number, py: number) => {
    let node: Vec2
    if (path.length >= maxPoints) {
      while (path.length > maxPoints) path.pop()
      node = path.pop() || { x: px, y: py }
      node.x = px
      node.y = py
    } else {
      node = { x: px, y: py }
    }
    path.unshift(node)
  }

  // Subdivide rare multi-pixel jumps (bounces, knockbacks, lag catch-up) so curves stay smooth
  const maxSubstep = 18
  if (headDistSq > maxSubstep * maxSubstep) {
    const headDist = Math.sqrt(headDistSq)
    const steps = Math.min(24, Math.ceil(headDist / maxSubstep))
    const startX = head.x
    const startY = head.y
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      pushSample(startX + hdx * t, startY + hdy * t)
    }
    return
  }

  pushSample(x, y)
}

/**
 * Spatial Hash Grid O(1) para centenas de orbes e segmentos sem quedas de FPS.
 */
export class SpatialHashGrid<T extends { x: number; y: number }> {
  private readonly cellSize: number
  private readonly cells = new Map<number, T[]>()

  constructor(cellSize = 240) {
    this.cellSize = cellSize
  }

  private hash(cx: number, cy: number): number {
    return ((cx + 512) << 12) ^ (cy + 512)
  }

  clear(): void {
    if (this.cells.size > 600) {
      this.cells.clear()
      return
    }
    this.cells.forEach(bucket => {
      bucket.length = 0
    })
  }

  insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize)
    const cy = Math.floor(item.y / this.cellSize)
    const key = this.hash(cx, cy)
    let bucket = this.cells.get(key)
    if (!bucket) {
      bucket = []
      this.cells.set(key, bucket)
    }
    bucket.push(item)
  }

  queryRadius(x: number, y: number, radius: number, out: T[] = []): T[] {
    out.length = 0
    const minCx = Math.floor((x - radius) / this.cellSize)
    const maxCx = Math.floor((x + radius) / this.cellSize)
    const minCy = Math.floor((y - radius) / this.cellSize)
    const maxCy = Math.floor((y + radius) / this.cellSize)
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(this.hash(cx, cy))
        if (!bucket) continue
        for (let i = 0; i < bucket.length; i++) {
          out.push(bucket[i])
        }
      }
    }
    return out
  }
}

export function stepTurboState(params: {
  turboRequested: boolean
  energy: number
  cooldownTicks: number
  infiniteTurbo: boolean
  padBoostTicks: number
  drainMultiplier?: number
}): {
  isBoosting: boolean
  energy: number
  cooldownTicks: number
} {
  if (params.infiniteTurbo || params.padBoostTicks > 0) {
    return {
      isBoosting: true,
      energy: 100,
      cooldownTicks: 0,
    }
  }
  if (params.cooldownTicks > 0) {
    const nextCd = params.cooldownTicks - 1
    return {
      isBoosting: false,
      energy: nextCd === 0 ? 100 : 0,
      cooldownTicks: nextCd,
    }
  }
  if (params.turboRequested && params.energy > 0) {
    const mult =
      typeof params.drainMultiplier === 'number' && Number.isFinite(params.drainMultiplier) && params.drainMultiplier > 0
        ? params.drainMultiplier
        : 1
    const nextEnergy = Math.max(0, params.energy - TURBO_DRAIN_PER_FRAME * mult)
    return {
      isBoosting: true,
      energy: nextEnergy,
      cooldownTicks: nextEnergy === 0 ? TURBO_OVERHEAT_COOLDOWN_FRAMES : 0,
    }
  }
  return {
    isBoosting: false,
    energy: Math.min(100, params.energy + TURBO_PASSIVE_RECHARGE_PER_FRAME),
    cooldownTicks: 0,
  }
}

export function findSafeTeleportSpot(
  worldRadius: number,
  snakes: SnakeEntity[],
  stormRadius: number
): Vec2 {
  const maxR = Math.max(250, Math.min(worldRadius, stormRadius) - 280)
  let bestPoint: Vec2 = { x: 0, y: 0 }
  let bestMinDist = -1

  for (let attempt = 0; attempt < 18; attempt++) {
    const a = Math.random() * Math.PI * 2
    const d = Math.sqrt(Math.random()) * maxR
    const px = Math.cos(a) * d
    const py = Math.sin(a) * d
    let minEnemyDist = Infinity
    for (const s of snakes) {
      if (!s.alive) continue
      const dist = Math.hypot(s.x - px, s.y - py)
      if (dist < minEnemyDist) minEnemyDist = dist
    }
    if (minEnemyDist > bestMinDist) {
      bestMinDist = minEnemyDist
      bestPoint = { x: px, y: py }
    }
  }
  return bestPoint
}

const BOT_NAMES = [
  'CapyBot Vega',
  'NeoSerpent',
  'TitanX',
  'Astra',
  'KobraKai',
  'Orion',
  'PixelFang',
  'Zefiro',
  'Vortex',
  'HyperCapy',
  'Luna',
  'Maverick',
]

const BOT_TURMAS = ['6º Ano A', '7º Ano B', '8º Ano A', '9º Ano A', '1º EM', '2º EM']

function normalizeTurmaForCompare(raw?: string | null): string {
  return String(raw || '')
    .split('•')[0]
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function getBotInitialMassRange(difficulty: SnakeBotDifficulty): { min: number; span: number } {
  if (difficulty === 'easy') return { min: 95, span: 50 }
  if (difficulty === 'hard') return { min: 145, span: 120 }
  return { min: 110, span: 65 }
}

export function createInitialBots(
  count: number,
  mode: SnakeGameMode,
  worldRadius = SNAKE_WORLD_RADIUS,
  options?: {
    excludedTurma?: string
    allowedTurmas?: string[]
    activeTeams?: SnakeTeamColor[]
    botDifficulty?: SnakeBotDifficulty
  }
): SnakeEntity[] {
  const bots: SnakeEntity[] = []
  const difficulty = normalizeSnakeBotDifficulty(options?.botDifficulty ?? DEFAULT_SNAKE_BOT_DIFFICULTY)
  const massRange = getBotInitialMassRange(difficulty)
  const activeTeams: SnakeTeamColor[] =
    options?.activeTeams && options.activeTeams.length > 0 ? options.activeTeams : SNAKE_TEAM_COLORS
  const excludedNorm = normalizeTurmaForCompare(options?.excludedTurma)
  const allowedClean = (options?.allowedTurmas || []).map(t => String(t || '').trim()).filter(Boolean)
  const rivalTurmas = BOT_TURMAS.filter(t => normalizeTurmaForCompare(t) !== excludedNorm)
  const turmaPool =
    allowedClean.length >= 2
      ? allowedClean
      : rivalTurmas.length > 0
        ? rivalTurmas
        : ['Turma Rival Alfa', 'Turma Rival Beta', 'Turma Rival Gama']

  for (let i = 0; i < count; i++) {
    const a = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.4
    const d = Math.min(worldRadius - 320, 420 + Math.random() * Math.max(240, worldRadius - 820))
    const x = Math.cos(a) * d
    const y = Math.sin(a) * d
    const assignedTeam = mode === 'equipes' ? activeTeams[i % activeTeams.length] : undefined
    const assignedTurma = mode === 'batalha_turmas' ? turmaPool[i % turmaPool.length] : BOT_TURMAS[i % BOT_TURMAS.length]
    const preferredSkin = assignedTeam
      ? SNAKE_SKINS.find(s => s.id === SNAKE_TEAM_META[assignedTeam].preferredSkinId)
      : undefined
    const skin = preferredSkin || SNAKE_SKINS[(i + 1) % SNAKE_SKINS.length]
    const mass = massRange.min + Math.floor(Math.random() * massRange.span)
    const startAngle = normalizeSnakeAngle(a + Math.PI)
    const path = buildSnakeTailPath(x, y, startAngle, mass, 120)
    const headChoices = [
      'classic',
      'capybara',
      'cat',
      'fox',
      'axolotl',
      'panda',
      'shark',
      'cyber_bot',
      'owl',
    ] as const
    const hatChoices = [
      'none',
      'visor',
      'ninja',
      'capy_ears',
      'headphones',
      'star_glasses',
      'crown',
    ] as const
    bots.push({
      id: `bot-${i + 1}`,
      name: `[BOT] ${BOT_NAMES[i % BOT_NAMES.length]}`,
      level: 3 + ((i * 4) % 24),
      turma: assignedTurma,
      team: assignedTeam,
      isBot: true,
      isLocal: false,
      skin,
      cosmetics: {
        skinId: skin.id,
        headId: headChoices[i % headChoices.length],
        hatId: hatChoices[i % hatChoices.length],
        trailId: 'neon_sparks',
      },
      x,
      y,
      angle: startAngle,
      targetAngle: startAngle,
      mass,
      alive: true,
      respawnTicks: 0,
      spawnShieldTicks: 90,
      boost: false,
      padBoostTicks: 0,
      path,
      gulpWave: 0,
      blinkSeed: (i * 37) % 180,
      kills: 0,
      regicides: 0,
      deaths: 0,
      score: mass,
      maxMass: mass,
      maxWidthScale: getSnakeWidthScale(mass),
      multi: 1,
      multiTicks: 0,
      heldPower: null,
      activePower: null,
      powerTicks: 0,
      shieldCharges: 0,
      secondChanceArmed: false,
      phoenixArmed: false,
      frozenTicks: 0,
      wallBounceTicks: 0,
    })
  }
  return bots
}

export function pickRandomPower(allowedPowers?: SnakePowerId[]): SnakePowerId {
  const pool = allowedPowers && allowedPowers.length > 0 ? allowedPowers : ALL_SNAKE_POWER_IDS
  return pool[Math.floor(Math.random() * pool.length)]
}

export function getPowerMeta(id: SnakePowerId) {
  return SNAKE_POWERS[id]
}

export function isFriendlySnakePair(
  a: Pick<SnakeEntity, 'team' | 'turma'>,
  b: Pick<SnakeEntity, 'team' | 'turma'>,
  friendlyFireOff: boolean,
  isTurmaMode: boolean,
  normalizeTurma: (raw?: string | null) => string
): boolean {
  if (friendlyFireOff && a.team && b.team && a.team === b.team) return true
  if (isTurmaMode) {
    const tA = normalizeTurma(a.turma)
    const tB = normalizeTurma(b.turma)
    if (tA && tB && tA === tB) return true
  }
  return false
}

/**
 * Reconstrói a cauda da cobra proporcionalmente à massa atual após teleporte, portal ou renascimento.
 */
export function buildSnakeTailPath(
  x: number,
  y: number,
  angle: number,
  mass: number,
  minPoints = 320
): Vec2[] {
  const r = getSnakeWidthRadius(mass)
  const segCount = getSnakeSegmentCount(mass)
  const step = Math.max(2, Math.min(7, r * 0.16))
  const totalLen = segCount * r * 0.56
  const points = Math.min(3000, Math.max(minPoints, Math.ceil(totalLen / step) + 24))
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return Array.from({ length: points }, (_, k) => ({
    x: x - cos * k * step,
    y: y - sin * k * step,
  }))
}

export function getSnakeAttractRadius(
  activePower: SnakePowerId | null,
  headRadius: number,
  overrides?: {
    blackHoleRadius?: number
    hurricaneRadius?: number
    magnetRadius?: number
  }
): number {
  if (activePower === 'black_hole') {
    return overrides?.blackHoleRadius
      ? Math.round(overrides.blackHoleRadius * 1.12)
      : SNAKE_POWER_RADII.blackHoleAttract
  }
  if (activePower === 'magnet') {
    return overrides?.magnetRadius ?? SNAKE_POWER_RADII.magnet
  }
  if (activePower === 'dominance') return SNAKE_POWER_RADII.dominanceMagnet
  if (activePower === 'lightning_dash') return headRadius + 68
  return headRadius + 26
}

function clampSnakeInsideBoundary(snake: SnakeEntity, boundaryRadius: number): void {
  const maxD = Math.max(100, boundaryRadius - getSnakeWidthRadius(snake.mass) - 6)
  const dist = Math.hypot(snake.x, snake.y)
  if (dist > maxD && dist > 0) {
    snake.x = (snake.x / dist) * maxD
    snake.y = (snake.y / dist) * maxD
  }
}

export function applyFreezeWave(params: {
  caster: SnakeEntity
  targets: SnakeEntity[]
  radius: number
  durationTicks: number
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
}): number {
  const { caster, targets, radius, durationTicks, friendlyFireOff, isTurmaMode, normalizeTurma } = params
  let frozenCount = 0
  for (const other of targets) {
    if (!other.alive || other.id === caster.id || other.isClone) continue
    if (isFriendlySnakePair(caster, other, friendlyFireOff, isTurmaMode, normalizeTurma)) continue
    if (Math.hypot(other.x - caster.x, other.y - caster.y) < radius) {
      other.frozenTicks = Math.max(other.frozenTicks, durationTicks)
      frozenCount += 1
    }
  }
  return frozenCount
}

export function applyHurricanePush(params: {
  caster: SnakeEntity
  targets: SnakeEntity[]
  stormRadius: number
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
  radiusOverride?: number
  burstMult?: number
  frame?: number
  snakeLayouts?: Map<string, { segs: Vec2[]; r: number }>
  trailBombs?: SnakeTrailBomb[]
  onEnemyRepelled?: (enemy: SnakeEntity, ux: number, uy: number, force: number) => void
}): number {
  const {
    caster,
    targets,
    stormRadius,
    friendlyFireOff,
    isTurmaMode,
    normalizeTurma,
    radiusOverride,
    burstMult = 1,
    frame = 0,
    snakeLayouts,
    trailBombs,
    onEnemyRepelled,
  } = params
  const radius = radiusOverride ?? SNAKE_POWER_RADII.hurricane
  let repelledCount = 0

  for (const other of targets) {
    if (!other.alive || other.id === caster.id || other.isClone) continue
    if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') continue
    if (isFriendlySnakePair(caster, other, friendlyFireOff, isTurmaMode, normalizeTurma)) continue

    const dx = other.x - caster.x
    const dy = other.y - caster.y
    const headDist = Math.hypot(dx, dy)
    let hitDist = headDist

    if (headDist >= radius && headDist < radius + 220 && snakeLayouts) {
      const layout = snakeLayouts.get(other.id)
      if (layout && layout.segs.length > 0) {
        const step = Math.max(2, Math.floor(layout.segs.length / 8))
        for (let si = 0; si < layout.segs.length; si += step) {
          const seg = layout.segs[si]
          const sd = Math.hypot(seg.x - caster.x, seg.y - caster.y)
          if (sd < hitDist) hitDist = sd
        }
      }
    }

    if (hitDist > 0.5 && hitDist < radius) {
      const ux = headDist > 0.5 ? dx / headDist : Math.cos(caster.angle + Math.PI)
      const uy = headDist > 0.5 ? dy / headDist : Math.sin(caster.angle + Math.PI)
      const tx = -uy
      const ty = ux

      const proximity = 1 - Math.min(1, hitDist / radius)
      const falloff = 0.58 + 0.96 * proximity
      const sizeScale = other.isGoldenPinata
        ? 0.34
        : other.mass > caster.mass * 1.65
          ? 0.85
          : 1.0
      const basePush = (caster.isBot && other.isLocal ? 3.8 : 6.4) * burstMult
      const radialPush = basePush * falloff * sizeScale
      const swirlPush = radialPush * 0.42

      other.x += ux * radialPush + tx * swirlPush
      other.y += uy * radialPush + ty * swirlPush

      if (!other.isGoldenPinata && proximity > 0.1) {
        const windOutAngle = Math.atan2(uy * 0.84 + ty * 0.54, ux * 0.84 + tx * 0.54)
        const angleDiff = normalizeSnakeAngle(windOutAngle - other.angle)
        const steerForce = (caster.isBot && other.isLocal ? 0.055 : 0.115) * proximity
        other.angle = normalizeSnakeAngle(other.angle + angleDiff * steerForce)
        other.targetAngle = normalizeSnakeAngle(
          other.targetAngle + normalizeSnakeAngle(windOutAngle - other.targetAngle) * (steerForce * 0.75)
        )
        other.wallBounceTicks = Math.max(other.wallBounceTicks || 0, 5)
      }

      clampSnakeInsideBoundary(other, stormRadius)
      pushSnakePathPoint(other.path, other.x, other.y, other.mass)
      repelledCount += 1

      if (onEnemyRepelled && (burstMult > 1.1 || frame % 3 === 0)) {
        onEnemyRepelled(other, ux, uy, radialPush)
      }
    }
  }

  // Blow enemy bombs / hazards outward out of the storm eye
  if (trailBombs && trailBombs.length > 0) {
    const casterTurma = normalizeTurma(caster.turma)
    const isTurma = isTurmaMode
    for (let bi = 0; bi < trailBombs.length; bi++) {
      const tb = trailBombs[bi]
      if (tb.ownerId === caster.id) continue
      const sameTeam = friendlyFireOff && caster.team && tb.ownerTeam && caster.team === tb.ownerTeam
      const sameTurma = isTurma && casterTurma && casterTurma === normalizeTurma(tb.ownerTurma)
      if (sameTeam || sameTurma) continue
      const bdx = tb.x - caster.x
      const bdy = tb.y - caster.y
      const bd = Math.hypot(bdx, bdy)
      if (bd > 1 && bd < radius) {
        const bux = bdx / bd
        const buy = bdy / bd
        const push = (5.2 + 4.8 * (1 - bd / radius)) * burstMult
        tb.x += bux * push + -buy * push * 0.35
        tb.y += buy * push + bux * push * 0.35
      }
    }
  }

  return repelledCount
}

const BLACK_HOLE_MIN_MASS = 95
const _blackHoleCaughtSegs: Vec2[] = []

/**
 * Buraco Negro: NÃO puxa o corpo nem a cabeça das cobras rivais;
 * em vez disso, arranca pontos/orbes de comida diretamente dos segmentos do corpo
 * dos oponentes dentro do raio e os lança na arena para serem sugados pelo vórtice.
 */
export function applyBlackHolePull(params: {
  caster: SnakeEntity
  targets: SnakeEntity[]
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
  snakeLayouts?: Map<string, { segs: Vec2[]; r: number }>
  frame?: number
  outOrbs?: SnakeFoodOrb[]
  orbGrid?: SpatialHashGrid<SnakeFoodOrb>
  allocateOrbId?: () => number
  maxOrbs?: number
  outBeams?: SnakeVampireBeam[]
  onOrbExtracted?: (x: number, y: number, color: string, source: SnakeEntity) => void
  stormRadius?: number
  radiusOverride?: number
}): { extractedCount: number; extractedMass: number } {
  const {
    caster,
    targets,
    friendlyFireOff,
    isTurmaMode,
    normalizeTurma,
    snakeLayouts,
    frame = 0,
    outOrbs,
    orbGrid,
    allocateOrbId,
    maxOrbs = 1580,
    outBeams,
    onOrbExtracted,
    radiusOverride,
  } = params

  const radius = radiusOverride ?? SNAKE_POWER_RADII.blackHolePull
  const shouldExtract = frame % 5 === 0
  let extractedCount = 0
  let extractedMass = 0

  for (const other of targets) {
    if (!other.alive || other.id === caster.id || other.isClone) continue
    if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') continue
    if (isFriendlySnakePair(caster, other, friendlyFireOff, isTurmaMode, normalizeTurma)) continue
    if (other.mass <= BLACK_HOLE_MIN_MASS) continue

    const layout = snakeLayouts?.get(other.id) ?? getSnakeSegments(other)
    const segs = layout.segs
    if (segs.length === 0) continue

    const effRadius = radius + layout.r * 0.45
    const maxReach = segs.length * layout.r * 0.65 + effRadius + 120
    if (Math.hypot(caster.x - other.x, caster.y - other.y) > maxReach) continue

    const step = segs.length > 60 ? 2 : 1
    _blackHoleCaughtSegs.length = 0
    let firstSeg: Vec2 | null = null
    let lastSeg: Vec2 | null = null
    let closestSeg: Vec2 | null = null
    let closestDist = Infinity

    for (let si = 0; si < segs.length; si += step) {
      const seg = segs[si]
      const d = Math.hypot(caster.x - seg.x, caster.y - seg.y)
      if (d < effRadius) {
        _blackHoleCaughtSegs.push(seg)
        if (!firstSeg) firstSeg = seg
        lastSeg = seg
        if (d < closestDist) {
          closestDist = d
          closestSeg = seg
        }
      }
    }

    if (_blackHoleCaughtSegs.length === 0 || !closestSeg) continue

    if (outBeams) {
      const beamAnchors: Vec2[] = [closestSeg]
      if (firstSeg && Math.hypot(firstSeg.x - closestSeg.x, firstSeg.y - closestSeg.y) > layout.r * 1.6) {
        beamAnchors.push(firstSeg)
      }
      if (
        lastSeg &&
        Math.hypot(lastSeg.x - closestSeg.x, lastSeg.y - closestSeg.y) > layout.r * 1.6 &&
        (!firstSeg || Math.hypot(lastSeg.x - firstSeg.x, lastSeg.y - firstSeg.y) > layout.r * 1.6)
      ) {
        beamAnchors.push(lastSeg)
      }
      for (let bi = 0; bi < beamAnchors.length; bi++) {
        const anchor = beamAnchors[bi]
        outBeams.push({
          fromX: anchor.x,
          fromY: anchor.y,
          toX: caster.x,
          toY: caster.y,
          color: '#a855f7',
        })
      }
    }

    if (!shouldExtract) continue

    const totalSampled = Math.max(1, Math.ceil(segs.length / step))
    const coverage = Math.min(1, _blackHoleCaughtSegs.length / totalSampled)
    const canDoubleExtract = _blackHoleCaughtSegs.length >= 5 && coverage >= 0.3 && other.mass > 140
    const burstOrbs = canDoubleExtract ? 2 : 1
    const baseDrain = (caster.isBot && other.isLocal ? 1.15 : 2.3) * (1 + coverage * 0.35)
    const cycleTick = Math.floor(frame / 5)

    for (let oi = 0; oi < burstOrbs; oi++) {
      const available = Math.max(0, other.mass - BLACK_HOLE_MIN_MASS)
      if (available <= 0.15) break
      const drain = Math.min(baseDrain, available)
      other.mass = Math.max(BLACK_HOLE_MIN_MASS, other.mass - drain)
      extractedMass += drain
      extractedCount += 1

      const segCount = _blackHoleCaughtSegs.length
      const pickIdx =
        segCount > 1 && oi === 0
          ? 1 + (cycleTick % (segCount - 1))
          : (cycleTick + oi * Math.max(1, Math.floor(segCount / 2))) % segCount
      const seg = _blackHoleCaughtSegs[pickIdx] || closestSeg

      const toCasterX = caster.x - seg.x
      const toCasterY = caster.y - seg.y
      const toCasterDist = Math.hypot(toCasterX, toCasterY) || 1
      const ux = toCasterX / toCasterDist
      const uy = toCasterY / toCasterDist
      const jitter = (oi === 0 ? 1 : -1) * Math.min(8, layout.r * 0.25)
      const offsetDist = Math.min(toCasterDist * 0.35, Math.max(12, layout.r * 0.6))
      const spawnX = seg.x + ux * offsetDist - uy * jitter
      const spawnY = seg.y + uy * offsetDist + ux * jitter

      const orbColor = other.isGoldenPinata
        ? '#facc15'
        : (cycleTick + oi) % 2 === 0
          ? other.skin.c1
          : other.skin.c3
      const orbValue = Number(Math.max(2.6, Math.min(9.5, drain * 1.45)).toFixed(2))
      const orbRadius = Math.max(8.8, Math.min(13.5, 8.2 + drain * 1.35))

      if (outOrbs && outOrbs.length < maxOrbs) {
        const orbId = allocateOrbId ? allocateOrbId() : Math.floor(frame * 100 + extractedCount)
        const orb: SnakeFoodOrb = {
          id: orbId,
          x: spawnX,
          y: spawnY,
          r: orbRadius,
          color: orbColor,
          value: orbValue,
          isLoot: true,
          phase: ((frame + oi * 13) % 62) * 0.1,
          sourceSnakeId: other.id,
          sourceIgnoreTicks: 24,
        }
        outOrbs.push(orb)
        orbGrid?.insert(orb)
      }

      onOrbExtracted?.(spawnX, spawnY, orbColor, other)
    }
  }

  return { extractedCount, extractedMass }
}

export function applyChronoFieldSlow(params: {
  caster: SnakeEntity
  targets: SnakeEntity[]
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
  radiusOverride?: number
}): void {
  const { caster, targets, friendlyFireOff, isTurmaMode, normalizeTurma, radiusOverride } = params
  const radius = radiusOverride ?? SNAKE_POWER_RADII.chronoField
  for (const other of targets) {
    if (!other.alive || other.id === caster.id || other.isClone) continue
    if (isFriendlySnakePair(caster, other, friendlyFireOff, isTurmaMode, normalizeTurma)) continue
    if (Math.hypot(other.x - caster.x, other.y - caster.y) < radius) {
      other.chronoSlowTicks = Math.max(other.chronoSlowTicks || 0, 12)
    }
  }
}

export function applyVampireSiphon(params: {
  caster: SnakeEntity
  targets: SnakeEntity[]
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
  outBeams: SnakeVampireBeam[]
  snakeLayouts?: Map<string, { segs: Vec2[]; r: number }>
  radiusOverride?: number
  drainMultiplier?: number
}): void {
  const {
    caster,
    targets,
    friendlyFireOff,
    isTurmaMode,
    normalizeTurma,
    outBeams,
    snakeLayouts,
    radiusOverride,
    drainMultiplier = 1,
  } = params
  const radius = radiusOverride ?? SNAKE_POWER_RADII.vampireBite
  for (const other of targets) {
    if (!other.alive || other.id === caster.id || other.isClone) continue
    if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') continue
    if (isFriendlySnakePair(caster, other, friendlyFireOff, isTurmaMode, normalizeTurma)) continue

    const layout = snakeLayouts?.get(other.id) ?? getSnakeSegments(other)
    const segs = layout.segs
    const effRadius = radius + layout.r * 0.45
    const maxReach = segs.length * layout.r * 0.65 + effRadius + 120
    if (Math.hypot(other.x - caster.x, other.y - caster.y) > maxReach) continue

    const step = segs.length > 60 ? 2 : 1
    let inRangeCount = 0
    let firstSeg: Vec2 | null = null
    let lastSeg: Vec2 | null = null
    let closestSeg: Vec2 | null = null
    let closestDist = Infinity

    for (let si = 0; si < segs.length; si += step) {
      const seg = segs[si]
      const d = Math.hypot(seg.x - caster.x, seg.y - caster.y)
      if (d < effRadius) {
        inRangeCount += 1
        if (!firstSeg) firstSeg = seg
        lastSeg = seg
        if (d < closestDist) {
          closestDist = d
          closestSeg = seg
        }
      }
    }

    if (inRangeCount === 0 || !closestSeg) continue

    const totalSampled = Math.max(1, Math.ceil(segs.length / step))
    const coverage = Math.min(1, inRangeCount / totalSampled)
    const coverageMult = 1 + coverage * 0.5
    const rawDrain = (caster.isBot && other.isLocal ? 0.14 : 0.32) * coverageMult * drainMultiplier
    const drained = other.mass > 110 ? rawDrain : 0.06
    other.mass = Math.max(95, other.mass - drained)
    caster.mass += computeCalibratedMassGain(caster.mass, drained * 1.15, 1)
    caster.score += 0.6 * coverageMult
    caster.maxMass = Math.max(caster.maxMass, caster.mass)
    caster.maxWidthScale = Math.max(caster.maxWidthScale, getSnakeWidthScale(caster.mass))

    // Emit siphon beams from up to 3 distinct body points inside the area of effect
    const beamAnchors: Vec2[] = [closestSeg]
    if (firstSeg && Math.hypot(firstSeg.x - closestSeg.x, firstSeg.y - closestSeg.y) > layout.r * 1.6) {
      beamAnchors.push(firstSeg)
    }
    if (
      lastSeg &&
      Math.hypot(lastSeg.x - closestSeg.x, lastSeg.y - closestSeg.y) > layout.r * 1.6 &&
      (!firstSeg || Math.hypot(lastSeg.x - firstSeg.x, lastSeg.y - firstSeg.y) > layout.r * 1.6)
    ) {
      beamAnchors.push(lastSeg)
    }

    for (let bi = 0; bi < beamAnchors.length; bi++) {
      const anchor = beamAnchors[bi]
      outBeams.push({
        fromX: anchor.x,
        fromY: anchor.y,
        toX: caster.x,
        toY: caster.y,
        color: '#fb7185',
      })
    }
  }
}

const BOSS_SIPHON_MIN_MASS = 102
const _bossSiphonCaughtSegs: Vec2[] = []

/**
 * Sifão Gravitacional do Chefão:
 * - Puxa suavemente cobras no raio e aplica arrasto gravitacional + dreno de energia.
 * - Arranca orbes dos corpos das cobras próximas e faz o Chefão CRESCER com o que absorve!
 */
export function applyBossSiphon(params: {
  boss: SnakeEntity
  targets: SnakeEntity[]
  snakeLayouts?: Map<string, { segs: Vec2[]; r: number }>
  frame: number
  phaseMultiplier?: number
  radiusMultiplier?: number
  stormRadius?: number
  outOrbs: SnakeFoodOrb[]
  orbGrid?: SpatialHashGrid<SnakeFoodOrb>
  allocateOrbId: () => number
  maxOrbs?: number
  outBeams: SnakeVampireBeam[]
  onOrbExtracted?: (x: number, y: number, color: string, source: SnakeEntity) => void
}): {
  extractedCount: number
  extractedMass: number
  drainedTargets: SnakeEntity[]
  affectedTargets: SnakeEntity[]
} {
  const {
    boss,
    targets,
    snakeLayouts,
    frame,
    phaseMultiplier = 1,
    radiusMultiplier = 1,
    stormRadius = SNAKE_WORLD_RADIUS,
    outOrbs,
    orbGrid,
    allocateOrbId,
    maxOrbs = 1580,
    outBeams,
    onOrbExtracted,
  } = params

  const radius = SNAKE_BOSS_SKILL_RADII.siphon * radiusMultiplier
  const shouldExtract = frame % 5 === 0
  let extractedCount = 0
  let extractedMass = 0
  const drainedTargets: SnakeEntity[] = []
  const affectedTargets: SnakeEntity[] = []

  const bossLayout = snakeLayouts?.get(boss.id) ?? getSnakeSegments(boss)
  const bossSegs = bossLayout.segs.length > 0 ? bossLayout.segs : [{ x: boss.x, y: boss.y }]
  const bossR = bossLayout.r
  const bossStep = bossSegs.length > 48 ? 3 : bossSegs.length > 24 ? 2 : 1
  const bossExtent = bossSegs.length * bossR * 0.65

  for (const other of targets) {
    if (!other.alive || other.id === boss.id || other.isClone || other.isGoldenPinata) continue
    if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') continue

    const layout = snakeLayouts?.get(other.id) ?? getSnakeSegments(other)
    const segs = layout.segs
    if (segs.length === 0) continue

    const effRadius = radius + bossR * 0.5 + layout.r * 0.45
    const maxReach = bossExtent + segs.length * layout.r * 0.65 + effRadius + 120
    if (Math.hypot(boss.x - other.x, boss.y - other.y) > maxReach) continue

    const step = segs.length > 60 ? 2 : 1
    _bossSiphonCaughtSegs.length = 0
    let firstSeg: Vec2 | null = null
    let firstBossSeg: Vec2 | null = null
    let lastSeg: Vec2 | null = null
    let lastBossSeg: Vec2 | null = null
    let closestSeg: Vec2 | null = null
    let closestBossSeg: Vec2 = bossSegs[0]
    let closestDist = Infinity

    for (let si = 0; si < segs.length; si += step) {
      const seg = segs[si]
      let localBestDist = Infinity
      let localBestBossSeg = bossSegs[0]
      for (let bi = 0; bi < bossSegs.length; bi += bossStep) {
        const bSeg = bossSegs[bi]
        const d = Math.hypot(bSeg.x - seg.x, bSeg.y - seg.y)
        if (d < localBestDist) {
          localBestDist = d
          localBestBossSeg = bSeg
        }
      }
      if (localBestDist < effRadius) {
        _bossSiphonCaughtSegs.push(seg)
        if (!firstSeg) {
          firstSeg = seg
          firstBossSeg = localBestBossSeg
        }
        lastSeg = seg
        lastBossSeg = localBestBossSeg
        if (localBestDist < closestDist) {
          closestDist = localBestDist
          closestSeg = seg
          closestBossSeg = localBestBossSeg
        }
      }
    }

    if (_bossSiphonCaughtSegs.length === 0 || !closestSeg) continue

    affectedTargets.push(other)
    // Negative effect: mild gravitational pull toward nearest Boss body segment + drag while inside the vortex!
    const pullDx = closestBossSeg.x - other.x
    const pullDy = closestBossSeg.y - other.y
    const pullDist = Math.hypot(pullDx, pullDy)
    if (pullDist > bossR + layout.r + 36 && pullDist < effRadius) {
      const pullStrength = (other.isLocal ? 0.95 : 1.15) * (0.65 + 0.35 * (1 - pullDist / effRadius))
      other.x += (pullDx / pullDist) * pullStrength
      other.y += (pullDy / pullDist) * pullStrength
      clampSnakeInsideBoundary(other, stormRadius)
      pushSnakePathPoint(other.path, other.x, other.y, other.mass)
    }
    other.chronoSlowTicks = Math.max(other.chronoSlowTicks || 0, 5)

    const beamPairs: Array<{ from: Vec2; to: Vec2 }> = [{ from: closestSeg, to: closestBossSeg }]
    if (firstSeg && firstBossSeg && Math.hypot(firstSeg.x - closestSeg.x, firstSeg.y - closestSeg.y) > layout.r * 1.6) {
      beamPairs.push({ from: firstSeg, to: firstBossSeg })
    }
    if (
      lastSeg &&
      lastBossSeg &&
      Math.hypot(lastSeg.x - closestSeg.x, lastSeg.y - closestSeg.y) > layout.r * 1.6 &&
      (!firstSeg || Math.hypot(lastSeg.x - firstSeg.x, lastSeg.y - firstSeg.y) > layout.r * 1.6)
    ) {
      beamPairs.push({ from: lastSeg, to: lastBossSeg })
    }
    for (let bi = 0; bi < beamPairs.length; bi++) {
      const pair = beamPairs[bi]
      outBeams.push({
        fromX: pair.from.x,
        fromY: pair.from.y,
        toX: pair.to.x,
        toY: pair.to.y,
        color: bi % 2 === 0 ? '#facc15' : '#c084fc',
      })
    }

    if (!shouldExtract || other.mass <= BOSS_SIPHON_MIN_MASS) continue

    const available = Math.max(0, other.mass - BOSS_SIPHON_MIN_MASS)
    if (available <= 0.25) continue

    const baseDrain = (other.isLocal ? 2.95 : 3.45) * phaseMultiplier
    const drain = Math.min(baseDrain, available)
    other.mass = Math.max(BOSS_SIPHON_MIN_MASS, other.mass - drain)
    extractedMass += drain
    extractedCount += 1
    drainedTargets.push(other)

    // Boss visibly grows larger from sucking nearby snakes!
    boss.mass = Math.min(2600, boss.mass + drain * 0.92)
    boss.maxMass = Math.max(boss.maxMass, boss.mass)
    boss.maxWidthScale = Math.max(boss.maxWidthScale, getSnakeWidthScale(boss.mass))
    boss.gulpWave = Math.min(1, boss.gulpWave + 0.35)

    const segCount = _bossSiphonCaughtSegs.length
    const pickIdx = Math.floor(frame / 5) % segCount
    const seg = _bossSiphonCaughtSegs[pickIdx] || closestSeg
    // Pull extracted orb toward nearest Boss body segment
    let targetBossSeg = closestBossSeg
    let bestOrbSegDist = Infinity
    for (let bi = 0; bi < bossSegs.length; bi += bossStep) {
      const bSeg = bossSegs[bi]
      const d = Math.hypot(bSeg.x - seg.x, bSeg.y - seg.y)
      if (d < bestOrbSegDist) {
        bestOrbSegDist = d
        targetBossSeg = bSeg
      }
    }
    const toBossX = targetBossSeg.x - seg.x
    const toBossY = targetBossSeg.y - seg.y
    const toBossDist = Math.hypot(toBossX, toBossY) || 1
    const offsetDist = Math.min(toBossDist * 0.42, Math.max(14, layout.r * 0.7))
    const spawnX = seg.x + (toBossX / toBossDist) * offsetDist
    const spawnY = seg.y + (toBossY / toBossDist) * offsetDist
    const orbColor = frame % 10 === 0 ? '#facc15' : '#c084fc'

    if (outOrbs.length < maxOrbs) {
      const orb: SnakeFoodOrb = {
        id: allocateOrbId(),
        x: spawnX,
        y: spawnY,
        r: Math.max(10, Math.min(14, 9 + drain * 0.95)),
        color: orbColor,
        value: Number(Math.max(3.5, Math.min(10, drain * 1.35)).toFixed(2)),
        isLoot: true,
        phase: (frame % 62) * 0.1,
        sourceSnakeId: other.id,
        sourceIgnoreTicks: 32,
      }
      outOrbs.push(orb)
      orbGrid?.insert(orb)
    }

    onOrbExtracted?.(spawnX, spawnY, orbColor, other)
  }

  return { extractedCount, extractedMass, drainedTargets, affectedTargets }
}

/**
 * Onda Repulsora / Pulso Sísmico do Chefão:
 * Empurra com força cobras próximas para fora, aplica choque (lentidão) e derruba orbes.
 */
export function applyBossSeismicPulse(params: {
  boss: SnakeEntity
  targets: SnakeEntity[]
  stormRadius: number
  radiusMultiplier?: number
}): { pushedSnakes: SnakeEntity[]; drainedMassTotal: number } {
  const { boss, targets, stormRadius, radiusMultiplier = 1 } = params
  const radius = SNAKE_BOSS_SKILL_RADII.seismicPulse * radiusMultiplier
  const pushedSnakes: SnakeEntity[] = []
  let drainedMassTotal = 0

  for (const other of targets) {
    if (!other.alive || other.id === boss.id || other.isClone || other.isGoldenPinata) continue
    if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') continue

    const dx = other.x - boss.x
    const dy = other.y - boss.y
    const dist = Math.hypot(dx, dy)
    if (dist >= radius) continue

    const nx = dist > 0.01 ? dx / dist : Math.cos(other.angle + Math.PI)
    const ny = dist > 0.01 ? dy / dist : Math.sin(other.angle + Math.PI)
    const falloff = 0.62 + 0.38 * (1 - dist / radius)
    const pushDist = (other.isLocal ? 165 : 195) * falloff
    other.x += nx * pushDist
    other.y += ny * pushDist
    clampSnakeInsideBoundary(other, stormRadius)

    const awayAngle = Math.atan2(ny, nx)
    other.angle = awayAngle
    other.targetAngle = awayAngle
    other.wallBounceTicks = Math.max(other.wallBounceTicks || 0, 14)
    other.shockedTicks = Math.max(other.shockedTicks || 0, 75)
    other.gulpWave = Math.min(1, other.gulpWave + 0.7)

    const hitMassLoss = Math.min(12, Math.max(0, other.mass - BOSS_SIPHON_MIN_MASS))
    if (hitMassLoss > 0) {
      other.mass -= hitMassLoss
      drainedMassTotal += hitMassLoss
    }

    pushSnakePathPoint(other.path, other.x, other.y, other.mass)
    pushedSnakes.push(other)
  }

  return { pushedSnakes, drainedMassTotal }
}

const LIGHTNING_WHIP_MIN_MASS = 100

/**
 * Determina se um novo surto periódico (a cada 2s) do Chicote Elétrico deve disparar.
 */
export function shouldTriggerLightningWhipSurge(
  powerTicks: number,
  totalPowerTicks: number,
  intervalTicks = LIGHTNING_WHIP_SURGE_INTERVAL_TICKS
): boolean {
  if (powerTicks <= 20 || totalPowerTicks <= powerTicks) return false
  return (totalPowerTicks - powerTicks) % Math.max(30, intervalTicks) === 0
}

/**
 * Chicote Elétrico (lightning_dash):
 * Varre o cone frontal (~120°, alcance ~340px) + núcleo próximo ao redor da cabeça,
 * verificando cabeça e segmentos do corpo de rivais. Eletrocuta, rouba massa calibrada,
 * lança orbes energizados e emite feixes elétricos no ponto exato do impacto.
 */
export function applyLightningWhipStrike(params: {
  caster: SnakeEntity
  targets: SnakeEntity[]
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
  snakeLayouts?: Map<string, { segs: Vec2[]; r: number }>
  frame?: number
  outOrbs?: SnakeFoodOrb[]
  orbGrid?: SpatialHashGrid<SnakeFoodOrb>
  allocateOrbId?: () => number
  maxOrbs?: number
  outBeams?: SnakeVampireBeam[]
  whipReachOverride?: number
}): {
  hitTargets: Array<{
    target: SnakeEntity
    hitX: number
    hitY: number
    stolenMass: number
    isBoss: boolean
  }>
} {
  const {
    caster,
    targets,
    friendlyFireOff,
    isTurmaMode,
    normalizeTurma,
    snakeLayouts,
    frame = 0,
    outOrbs,
    orbGrid,
    allocateOrbId,
    maxOrbs = 1580,
    outBeams,
    whipReachOverride,
  } = params

  const hitTargets: Array<{
    target: SnakeEntity
    hitX: number
    hitY: number
    stolenMass: number
    isBoss: boolean
  }> = []

  if (!caster.alive || (caster.dashTicks || 0) <= 0) {
    return { hitTargets }
  }

  const casterHeadR = getSnakeWidthRadius(caster.mass)
  const shockRadius = SNAKE_POWER_RADII.lightningDashShock
  const whipReach = (whipReachOverride ?? SNAKE_POWER_RADII.lightningDashWhip) + casterHeadR * 1.1

  for (const other of targets) {
    if (!other.alive || other.id === caster.id || other.isClone) continue
    if (other.spawnShieldTicks > 0 || other.activePower === 'dominance' || other.activePower === 'ghost') {
      continue
    }
    if (isFriendlySnakePair(caster, other, friendlyFireOff, isTurmaMode, normalizeTurma)) {
      continue
    }
    if ((other.shockedTicks || 0) > 0) continue

    const layout = snakeLayouts?.get(other.id) ?? getSnakeSegments(other)
    const segs = layout.segs
    if (segs.length === 0) continue

    const segR = layout.r
    const maxBodyReach = segs.length * segR * 0.65 + whipReach + 90
    if (Math.hypot(other.x - caster.x, other.y - caster.y) > maxBodyReach) continue

    const step = segs.length > 60 ? 2 : 1
    let bestSeg: Vec2 | null = null
    let bestScore = Infinity

    for (let si = 0; si < segs.length; si += step) {
      const seg = segs[si]
      const dx = seg.x - caster.x
      const dy = seg.y - caster.y
      const dist = Math.hypot(dx, dy)
      if (dist > whipReach + segR) continue

      let inShockCore = dist <= shockRadius + segR
      let inFrontalWhip = false
      if (!inShockCore && dist <= whipReach + segR) {
        let angleDiff = Math.atan2(dy, dx) - caster.angle
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2
        if (Math.abs(angleDiff) <= LIGHTNING_WHIP_CONE_HALF_ANGLE) {
          inFrontalWhip = true
        }
      }

      if (inShockCore || inFrontalWhip) {
        const priority = si === 0 ? dist * 0.8 : dist
        if (priority < bestScore) {
          bestScore = priority
          bestSeg = seg
        }
      }
    }

    if (!bestSeg) continue

    const isBoss = Boolean(other.isGoldenPinata)
    let stolenMass = 0

    if (isBoss) {
      other.shockedTicks = 50
      other.pinataHitFlashTicks = Math.max(other.pinataHitFlashTicks || 0, 10)
      caster.score += 45
    } else {
      other.shockedTicks = 78
      other.frozenTicks = Math.max(other.frozenTicks, 45)
      const available = Math.max(0, other.mass - LIGHTNING_WHIP_MIN_MASS)
      const steal = Math.min(22, available)
      other.mass = Math.max(LIGHTNING_WHIP_MIN_MASS, other.mass - steal)
      stolenMass = steal
      if (steal > 0) {
        caster.mass += computeCalibratedMassGain(caster.mass, steal * 0.88, 1)
        caster.maxMass = Math.max(caster.maxMass, caster.mass)
        caster.maxWidthScale = Math.max(caster.maxWidthScale, getSnakeWidthScale(caster.mass))
      }
      caster.score += 55
    }

    if (outBeams) {
      outBeams.push({
        fromX: caster.x,
        fromY: caster.y,
        toX: bestSeg.x,
        toY: bestSeg.y,
        color: '#fde047',
      })
      outBeams.push({
        fromX: caster.x,
        fromY: caster.y,
        toX: bestSeg.x,
        toY: bestSeg.y,
        color: '#38bdf8',
      })
    }

    if (outOrbs && outOrbs.length < maxOrbs) {
      const sparkCount = isBoss ? 2 : stolenMass >= 8 ? 2 : 1
      for (let oi = 0; oi < sparkCount; oi++) {
        if (outOrbs.length >= maxOrbs) break
        const jitterAngle = caster.angle + (oi === 0 ? 0.55 : -0.55)
        const ox = bestSeg.x + Math.cos(jitterAngle) * 18
        const oy = bestSeg.y + Math.sin(jitterAngle) * 18
        const orbId = allocateOrbId ? allocateOrbId() : Math.floor(frame * 100 + hitTargets.length * 10 + oi + 1)
        const orb: SnakeFoodOrb = {
          id: orbId,
          x: ox,
          y: oy,
          r: isBoss ? 11.5 : 10.5,
          color: oi % 2 === 0 ? '#fde047' : '#38bdf8',
          value: isBoss ? 6 : Math.max(3.5, Number((stolenMass * 0.35).toFixed(2))),
          isLoot: true,
          phase: ((frame + oi * 17) % 62) * 0.1,
          sourceSnakeId: other.id,
          sourceIgnoreTicks: 24,
        }
        outOrbs.push(orb)
        orbGrid?.insert(orb)
      }
    }

    hitTargets.push({
      target: other,
      hitX: bestSeg.x,
      hitY: bestSeg.y,
      stolenMass,
      isBoss,
    })
  }

  return { hitTargets }
}

const _reversePolarityNearOrbs: SnakeFoodOrb[] = []

/**
 * Polaridade Reversa (reverse_polarity):
 * Projeta um campo eletromagnético repulsor ao redor dos adversários dentro do alcance,
 * afastando orbes de comida e gemas bônus da boca dos oponentes para dificultar sua coleta.
 */
export function applyReversePolarityRepel(params: {
  caster: SnakeEntity
  targets: SnakeEntity[]
  orbs: SnakeFoodOrb[]
  orbGrid: SpatialHashGrid<SnakeFoodOrb>
  bonusGems: SnakeBonusGem[]
  stormRadius: number
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
  fieldRadiusOverride?: number
  repelRadiusOverride?: number
  outRepelZones?: SnakePolarityRepelZone[]
  onRepelSpark?: (x: number, y: number, color: string) => void
  frame?: number
}): { affectedEnemies: number; repelledItems: number } {
  const {
    caster,
    targets,
    orbGrid,
    bonusGems,
    stormRadius,
    friendlyFireOff,
    isTurmaMode,
    normalizeTurma,
    fieldRadiusOverride,
    repelRadiusOverride,
    outRepelZones,
    onRepelSpark,
    frame = 0,
  } = params

  const fieldRadius = fieldRadiusOverride ?? SNAKE_POWER_RADII.reversePolarityField
  const repelRadius = repelRadiusOverride ?? SNAKE_POWER_RADII.reversePolarityRepel
  const safeMaxR = Math.max(200, stormRadius - 85)
  let affectedEnemies = 0
  let repelledItems = 0

  for (const enemy of targets) {
    if (!enemy.alive || enemy.id === caster.id || enemy.isClone || enemy.isGoldenPinata) continue
    if (enemy.activePower === 'dominance' || enemy.activePower === 'ghost') continue
    if (isFriendlySnakePair(caster, enemy, friendlyFireOff, isTurmaMode, normalizeTurma)) continue

    const distToEnemy = Math.hypot(enemy.x - caster.x, enemy.y - caster.y)
    if (distToEnemy > fieldRadius) continue

    affectedEnemies += 1
    if (outRepelZones) {
      outRepelZones.push({
        x: enemy.x,
        y: enemy.y,
        r: repelRadius,
        casterX: caster.x,
        casterY: caster.y,
      })
    }

    const nearOrbs = orbGrid.queryRadius(enemy.x, enemy.y, repelRadius, _reversePolarityNearOrbs)
    for (let i = 0; i < nearOrbs.length; i++) {
      const orb = nearOrbs[i]
      const dx = orb.x - enemy.x
      const dy = orb.y - enemy.y
      const d = Math.hypot(dx, dy)
      if (d > repelRadius) continue
      // Don't yank food away from the caster's own mouth if caster is closer!
      const dCaster = Math.hypot(orb.x - caster.x, orb.y - caster.y)
      if (dCaster < getSnakeWidthRadius(caster.mass) + 70) continue

      const ux = d > 0.5 ? dx / d : Math.cos(enemy.angle + ((i % 2 === 0 ? 1 : -1) * Math.PI) / 2)
      const uy = d > 0.5 ? dy / d : Math.sin(enemy.angle + ((i % 2 === 0 ? 1 : -1) * Math.PI) / 2)
      const falloff = 0.48 + 0.62 * (1 - d / repelRadius)
      const push = 11.8 * falloff
      let nx = orb.x + ux * push
      let ny = orb.y + uy * push
      const nd = Math.hypot(nx, ny)
      if (nd > safeMaxR && nd > 0) {
        nx = (nx / nd) * safeMaxR
        ny = (ny / nd) * safeMaxR
      }
      orb.x = nx
      orb.y = ny
      repelledItems += 1
      if (frame % 5 === 0 && i % 3 === 0) {
        onRepelSpark?.(nx, ny, i % 2 === 0 ? '#fb7185' : '#38bdf8')
      }
    }

    for (let gi = 0; gi < bonusGems.length; gi++) {
      const gem = bonusGems[gi]
      const dx = gem.x - enemy.x
      const dy = gem.y - enemy.y
      const d = Math.hypot(dx, dy)
      if (d > repelRadius) continue
      const dCaster = Math.hypot(gem.x - caster.x, gem.y - caster.y)
      if (dCaster < getSnakeWidthRadius(caster.mass) + 85) continue

      const ux = d > 0.5 ? dx / d : Math.cos(enemy.angle + Math.PI / 2)
      const uy = d > 0.5 ? dy / d : Math.sin(enemy.angle + Math.PI / 2)
      const falloff = 0.48 + 0.62 * (1 - d / repelRadius)
      let nx = gem.x + ux * 9.0 * falloff
      let ny = gem.y + uy * 9.0 * falloff
      const nd = Math.hypot(nx, ny)
      if (nd > safeMaxR && nd > 0) {
        nx = (nx / nd) * safeMaxR
        ny = (ny / nd) * safeMaxR
      }
      gem.x = nx
      gem.y = ny
      repelledItems += 1
      if (frame % 4 === 0) {
        onRepelSpark?.(nx, ny, '#38bdf8')
      }
    }
  }

  return { affectedEnemies, repelledItems }
}

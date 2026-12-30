import {
  SNAKE_WORLD_RADIUS,
  computeCalibratedMassGain,
  getSnakeWidthRadius,
  getSnakeWidthScale,
  normalizeSnakeAngle,
  pushSnakePathPoint,
  resolveCircularBumperBounce,
  type SnakeBonusGem,
  type SnakeEntity,
  type SnakeFoodOrb,
  type SnakeMegaCore,
  type SnakeMysteryBox,
  type SnakePowerCapsule,
  type Vec2,
} from './physics'
import type { SnakeGameMode, SnakePowerId } from './types'
import {
  normalizeSnakeArenaElements,
  normalizeSnakeSpecialEvents,
  type SnakeArenaElementsConfig,
  type SnakeSpecialEventsConfig,
} from './snakeArenaConfig'

export type SnakeArenaCinematicKind =
  | 'gem_train'
  | 'volcano_eruption'
  | 'cosmic_chamber_open'
  | 'alien_invasion'
  | 'meteor_shower'

export interface SnakeArenaCinematicEvent {
  kind: SnakeArenaCinematicKind
  headline: string
  subline: string
  icon: string
  color: string
  secondaryColor: string
}

export interface SnakeGemTrain {
  id: number
  phase: 'telegraph' | 'running' | 'exiting'
  telegraphTicks: number
  maxTelegraphTicks: number
  progress: number
  speedPerTick: number
  p0: Vec2
  p1: Vec2
  p2: Vec2
  headX: number
  headY: number
  headAngle: number
  cars: Array<{ x: number; y: number; angle: number; color: string }>
  trailHistory: Vec2[]
  dropCooldown: number
  gemDropCooldown: number
  hitCooldownBySnake: Record<string, number>
}

export interface SnakeEnergyVolcano {
  id: number
  x: number
  y: number
  r: number
  state: 'charging' | 'warning' | 'erupting'
  stateTicks: number
  maxStateTicks: number
  eruptionAngle: number
  crystalsLeft: number
  color: string
  phase: number
}

export interface SnakeAirborneCrystal {
  id: number
  kind: 'volcano' | 'meteor' | 'alien' | 'cosmic'
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  r: number
  icon: string
  label: string
  massValue: number
  scoreValue: number
  multiBonus: number
  color: string
  powerId?: SnakePowerId
}

export type SnakeCosmicKeyVariant = 'solar' | 'lunar' | 'stellar'

export interface SnakeCosmicKey {
  id: number
  variant: SnakeCosmicKeyVariant
  label: string
  color: string
  secondaryColor: string
  x: number
  y: number
  r: number
  state: 'on_ground' | 'carried' | 'socketed'
  carrierId: string | null
  pickupCooldownTicks: number
  orbitPhase: number
}

export interface SnakeCosmicChamber {
  x: number
  y: number
  r: number
  state: 'locked' | 'open' | 'cooldown'
  socketedVariants: SnakeCosmicKeyVariant[]
  openTicks: number
  maxOpenTicks: number
  cooldownTicks: number
  fountainTicks: number
  openProgress: number
  pulseTicks: number
  disabled?: boolean
}

export type SnakeButterflyMorph = 'cyan_turbo' | 'emerald_growth' | 'gold_fortune' | 'prism_power'

export interface SnakeEnergyButterfly {
  id: number
  morph: SnakeButterflyMorph
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  r: number
  color: string
  secondaryColor: string
  wingPhase: number
  wanderPhase: number
  corneredTicks: number
  blinkCooldownTicks: number
}

export interface SnakeUfoShip {
  id: number
  x: number
  y: number
  z: number
  angle: number
  speed: number
  turnBias: number
  hp: number
  maxHp: number
  beamRadius: number
  beamActive: boolean
  dropCooldownTicks: number
  hitFlashTicks: number
  ttlTicks: number
  color: string
  damageCooldownBySnake: Record<string, number>
}

export interface SnakeMeteorStrike {
  id: number
  x: number
  y: number
  r: number
  phase: 'telegraph' | 'falling'
  ticks: number
  maxTicks: number
  startX: number
  startY: number
  color: string
}

export interface SnakeMeteorCrater {
  id: number
  x: number
  y: number
  r: number
  ttlTicks: number
  maxTtlTicks: number
  color: string
}

export type SnakeSpecialMatchEventKind = 'alien_invasion' | 'meteor_shower'

export interface SnakeMysteryShell {
  id: number
  x: number
  y: number
  r: number
  state: 'closed' | 'opening' | 'open' | 'closing'
  stateTicks: number
  maxStateTicks: number
  openRatio: number
  pearlAvailable: boolean
  pearlKind: 'pearl' | 'golden_pearl' | 'power_pearl'
  powerId?: SnakePowerId
  color: string
  phase: number
  hitCooldownBySnake: Record<string, number>
}

export interface SnakeAbductorCargoOrb {
  color: string
  value: number
  r: number
}

export interface SnakeAbductorCargoGem {
  icon: string
  label: string
  massValue: number
  scoreValue: number
  multiBonus: number
}

export interface SnakeAbductorLiftingItem {
  x: number
  y: number
  z: number
  color: string
  isGem?: boolean
}

export interface SnakeAbductorUfo {
  id: number
  x: number
  y: number
  z: number
  angle: number
  speed: number
  state: 'abducting' | 'relocating' | 'depositing'
  stateTicks: number
  maxStateTicks: number
  targetX: number
  targetY: number
  beamRadius: number
  maxCargo: number
  cargoOrbs: SnakeAbductorCargoOrb[]
  cargoGems: SnakeAbductorCargoGem[]
  liftingItems: SnakeAbductorLiftingItem[]
  dropCooldownTicks: number
  color: string
  phase: number
}

export interface SnakeArenaEventsState {
  seed: number
  rngState: number
  nextEventId: number
  gemTrains: SnakeGemTrain[]
  nextTrainFrame: number
  volcanoes: SnakeEnergyVolcano[]
  airborneCrystals: SnakeAirborneCrystal[]
  cosmicKeys: SnakeCosmicKey[]
  cosmicChamber: SnakeCosmicChamber
  butterflies: SnakeEnergyButterfly[]
  butterflyRespawnTicks: number
  maxButterflies: number
  mysteryShells: SnakeMysteryShell[]
  abductorUfos: SnakeAbductorUfo[]
  ufoShips: SnakeUfoShip[]
  meteorStrikes: SnakeMeteorStrike[]
  meteorCraters: SnakeMeteorCrater[]
  activeSpecialEvent: SnakeSpecialMatchEventKind | null
  specialEventEndFrame: number
  nextSpecialEventFrame: number
  nextSpecialEventKind: SnakeSpecialMatchEventKind
  meteorWaveCooldown: number
}

export interface SnakeArenaEventCallbacks {
  allocateWorldId: () => number
  mode: SnakeGameMode
  worldRadius: number
  stormRadius: number
  frame: number
  baseGemCount: number
  powersEnabled: boolean
  powerPool: SnakePowerId[]
  arenaElements?: Partial<SnakeArenaElementsConfig> | null
  specialEvents?: Partial<SnakeSpecialEventsConfig> | null
  localSnakeId: string
  camX: number
  camY: number
  emitShockwave: (x: number, y: number, maxR: number, color: string, lineWidth: number) => void
  emitParticles: (
    x: number,
    y: number,
    color: string,
    count: number,
    shape?: 'orb' | 'star' | 'crystal' | 'bolt' | 'petal' | 'ring' | 'coin' | 'glitch' | 'heart'
  ) => void
  emitFloatingText: (x: number, y: number, text: string, color: string, scale?: number) => void
  addCameraShake?: (ticks: number, intensity: number) => void
  rechargeLocalTurbo?: (amount: number) => void
  grantLocalSpeedBoost?: (ticks: number) => void
  grantLocalPower?: (powerId: SnakePowerId) => void
  pushToast?: (payload: { headline: string; detail: string; icon: string; color: string }) => void
  pushKillFeed?: (text: string, color: string) => void
  triggerCinematic?: (ev: SnakeArenaCinematicEvent) => void
  playSfx?: (
    kind:
      | 'train_horn'
      | 'volcano_warn'
      | 'volcano_erupt'
      | 'key_pickup'
      | 'chamber_open'
      | 'butterfly_catch'
      | 'ufo_spawn'
      | 'ufo_hit'
      | 'ufo_down'
      | 'meteor_fall'
      | 'meteor_impact'
      | 'gem'
      | 'shell_open'
      | 'shell_pearl'
      | 'shell_snap'
      | 'abductor_drop'
  ) => void
  onStatIncrement?: (
    snake: SnakeEntity,
    stat:
      | 'butterfly'
      | 'cosmic_key'
      | 'chamber_open'
      | 'ufo_down'
      | 'train_gem'
      | 'volcano_crystal'
      | 'shell_pearl'
      | 'shell_dodge'
  ) => void
  onLocalDodgeShell?: (shellX: number, shellY: number) => void
  onLocalNearMissMeteor?: (meteorX: number, meteorY: number) => void
}

export function hashRoomSeed(roomId: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < roomId.length; i++) {
    h ^= roomId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0 || 0x9e3779b9
}

export function nextSeededRandom(state: SnakeArenaEventsState): number {
  let t = (state.rngState += 0x6d2b79f5)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

function seededPointInArena(
  state: SnakeArenaEventsState,
  maxRadius: number,
  minRadius = 0
): Vec2 {
  const angle = nextSeededRandom(state) * Math.PI * 2
  const u = nextSeededRandom(state)
  const r = minRadius + Math.sqrt(u) * Math.max(40, maxRadius - minRadius)
  return { x: Math.cos(angle) * r, y: Math.sin(angle) * r }
}

const COSMIC_KEY_SPECS: Array<{
  variant: SnakeCosmicKeyVariant
  label: string
  color: string
  secondaryColor: string
}> = [
  { variant: 'solar', label: 'Chave Solar', color: '#facc15', secondaryColor: '#fb923c' },
  { variant: 'lunar', label: 'Chave Lunar', color: '#22d3ee', secondaryColor: '#38bdf8' },
  { variant: 'stellar', label: 'Chave Estelar', color: '#e879f9', secondaryColor: '#a855f7' },
]

const BUTTERFLY_SPECS: Array<{
  morph: SnakeButterflyMorph
  color: string
  secondaryColor: string
}> = [
  { morph: 'cyan_turbo', color: '#22d3ee', secondaryColor: '#e0f2fe' },
  { morph: 'emerald_growth', color: '#34d399', secondaryColor: '#fef08a' },
  { morph: 'gold_fortune', color: '#facc15', secondaryColor: '#fb923c' },
  { morph: 'prism_power', color: '#f472b6', secondaryColor: '#a855f7' },
]

export function createInitialArenaEventsState(params: {
  roomId: string
  mode: SnakeGameMode
  worldRadius?: number
  arenaElements?: Partial<SnakeArenaElementsConfig> | null
  specialEvents?: Partial<SnakeSpecialEventsConfig> | null
}): SnakeArenaEventsState {
  const worldRadius = params.worldRadius ?? SNAKE_WORLD_RADIUS
  const seed = hashRoomSeed(params.roomId || 'impacto-snake-arena')
  const elCfg = normalizeSnakeArenaElements(params.arenaElements)
  const spCfg = normalizeSnakeSpecialEvents(params.specialEvents)
  const elActive = (id: Parameters<typeof elCfg.enabledElements.includes>[0]) =>
    elCfg.enabled && elCfg.enabledElements.includes(id)
  const eff = elCfg.effects
  const spEff = spCfg.effects

  const trainIntervalTicks = Math.round(
    (params.mode === 'chuva_bonus' ? eff.gemTrainIntervalSec * 0.65 : eff.gemTrainIntervalSec) * 60
  )
  const firstEventSec = Math.max(
    18,
    Math.round(spEff.eventIntervalSec * (params.mode === 'chuva_bonus' ? 0.6 : 0.84))
  )
  const allowedSpecial = spCfg.enabled ? spCfg.allowedEvents : []
  const initialSpecialKind: SnakeSpecialMatchEventKind =
    allowedSpecial.length === 1
      ? allowedSpecial[0]
      : seed % 2 === 0
        ? 'meteor_shower'
        : 'alien_invasion'

  const maxButterflies = elActive('energy_butterflies')
    ? params.mode === 'duelo_1v1'
      ? Math.min(2, eff.butterflyMaxCount)
      : params.mode === 'chuva_bonus'
        ? Math.max(eff.butterflyMaxCount, Math.min(10, eff.butterflyMaxCount + 2))
        : eff.butterflyMaxCount
    : 0

  const state: SnakeArenaEventsState = {
    seed,
    rngState: seed,
    nextEventId: 1,
    gemTrains: [],
    nextTrainFrame: Math.round(trainIntervalTicks * 0.6),
    volcanoes: [],
    airborneCrystals: [],
    cosmicKeys: [],
    cosmicChamber: {
      x: 0,
      y: -Math.round(worldRadius * 0.14),
      r: 96,
      state: 'locked',
      socketedVariants: [],
      openTicks: 0,
      maxOpenTicks: eff.cosmicChamberOpenSec * 60,
      cooldownTicks: 0,
      fountainTicks: 0,
      openProgress: 0,
      pulseTicks: 0,
      disabled: !elActive('cosmic_chamber'),
    },
    butterflies: [],
    butterflyRespawnTicks: 0,
    maxButterflies,
    mysteryShells: [],
    abductorUfos: [],
    ufoShips: [],
    meteorStrikes: [],
    meteorCraters: [],
    activeSpecialEvent: null,
    specialEventEndFrame: 0,
    nextSpecialEventFrame: firstEventSec * 60,
    nextSpecialEventKind: initialSpecialKind,
    meteorWaveCooldown: 0,
  }

  // Volcanoes
  if (elActive('energy_volcanoes')) {
    const customVolcanoCount = (params.arenaElements?.effects as any)?.volcanoCount
    const volcanoCount =
      params.mode === 'duelo_1v1'
        ? customVolcanoCount !== undefined
          ? Math.min(2, eff.volcanoCount)
          : 1
        : eff.volcanoCount
    const volcanoDist = worldRadius * (params.mode === 'duelo_1v1' ? 0.42 : 0.54)
    for (let i = 0; i < volcanoCount; i++) {
      const baseAngle = (i / volcanoCount) * Math.PI * 2 + 0.55
      state.volcanoes.push({
        id: state.nextEventId++,
        x: Math.cos(baseAngle) * volcanoDist,
        y: Math.sin(baseAngle) * volcanoDist,
        r: 72,
        state: 'charging',
        stateTicks: Math.round((i * 5 + 4) * 60),
        maxStateTicks: Math.max(8, eff.volcanoIntervalSec) * 60,
        eruptionAngle: baseAngle,
        crystalsLeft: 0,
        color: '#fb923c',
        phase: i * 1.4,
      })
    }
  }

  // 3 Cosmic Keys spread around outer-mid ring
  if (elActive('cosmic_chamber')) {
    spawnCosmicKeys(state, worldRadius, worldRadius)
  }

  // Initial Quantum Butterflies
  for (let i = 0; i < state.maxButterflies; i++) {
    state.butterflies.push(createButterfly(state, worldRadius, i))
  }

  // Mystery Shells (Conchas Misteriosas)
  if (elActive('mystery_shells')) {
    const shellCount =
      params.mode === 'duelo_1v1' ? Math.min(2, eff.shellCount) : eff.shellCount
    const shellDist = worldRadius * (params.mode === 'duelo_1v1' ? 0.36 : 0.44)
    const shellColors = ['#2dd4bf', '#38bdf8', '#e879f9', '#facc15', '#34d399', '#f472b6']
    for (let i = 0; i < shellCount; i++) {
      const ang = (i / Math.max(1, shellCount)) * Math.PI * 2 + 1.05
      const initialClosed = Math.round((3 + i * 2.1) * 60)
      state.mysteryShells.push({
        id: state.nextEventId++,
        x: Math.cos(ang) * shellDist,
        y: Math.sin(ang) * shellDist,
        r: 58,
        state: 'closed',
        stateTicks: initialClosed,
        maxStateTicks: initialClosed,
        openRatio: 0,
        pearlAvailable: false,
        pearlKind: i % 3 === 0 ? 'golden_pearl' : 'pearl',
        color: shellColors[i % shellColors.length],
        phase: i * 1.3,
        hitCooldownBySnake: {},
      })
    }
  }

  // Abductor UFOs (Naves Abdutoras)
  if (elActive('abductor_ufo')) {
    const abductorCount =
      params.mode === 'duelo_1v1' ? 1 : eff.abductorCount
    const abductorColors = ['#a855f7', '#22d3ee', '#34d399', '#f472b6']
    for (let i = 0; i < abductorCount; i++) {
      const ang = (i / Math.max(1, abductorCount)) * Math.PI * 2 + 0.4
      const dist = worldRadius * 0.45
      const tgt = seededPointInArena(state, Math.max(360, worldRadius - 320), 160)
      state.abductorUfos.push({
        id: state.nextEventId++,
        x: Math.cos(ang) * dist,
        y: Math.sin(ang) * dist,
        z: 66,
        angle: ang + Math.PI * 0.5,
        speed: 2.35,
        state: 'abducting',
        stateTicks: (6 + i * 2) * 60,
        maxStateTicks: 8 * 60,
        targetX: tgt.x,
        targetY: tgt.y,
        beamRadius: 120,
        maxCargo: eff.abductorCapacity,
        cargoOrbs: [],
        cargoGems: [],
        liftingItems: [],
        dropCooldownTicks: 0,
        color: abductorColors[i % abductorColors.length],
        phase: i * 1.7,
      })
    }
  }

  return state
}

function spawnCosmicKeys(
  state: SnakeArenaEventsState,
  worldRadius: number,
  stormRadius: number
): void {
  const safeMax = Math.max(380, Math.min(worldRadius, stormRadius) - 340)
  const keyDist = safeMax * 0.68
  state.cosmicKeys = COSMIC_KEY_SPECS.map((spec, idx) => {
    const ang = (idx / 3) * Math.PI * 2 + nextSeededRandom(state) * 0.55
    return {
      id: state.nextEventId++,
      variant: spec.variant,
      label: spec.label,
      color: spec.color,
      secondaryColor: spec.secondaryColor,
      x: Math.cos(ang) * keyDist,
      y: Math.sin(ang) * keyDist,
      r: 24,
      state: 'on_ground',
      carrierId: null,
      pickupCooldownTicks: 0,
      orbitPhase: idx * ((Math.PI * 2) / 3),
    }
  })
}

function createButterfly(
  state: SnakeArenaEventsState,
  maxRadius: number,
  indexHint = 0
): SnakeEnergyButterfly {
  const spec = BUTTERFLY_SPECS[(indexHint + Math.floor(nextSeededRandom(state) * 4)) % BUTTERFLY_SPECS.length]
  const pt = seededPointInArena(state, Math.max(320, maxRadius - 280), 140)
  const angle = nextSeededRandom(state) * Math.PI * 2
  return {
    id: state.nextEventId++,
    morph: spec.morph,
    x: pt.x,
    y: pt.y,
    vx: Math.cos(angle) * 2.4,
    vy: Math.sin(angle) * 2.4,
    angle,
    r: 22,
    color: spec.color,
    secondaryColor: spec.secondaryColor,
    wingPhase: nextSeededRandom(state) * Math.PI * 2,
    wanderPhase: nextSeededRandom(state) * Math.PI * 2,
    corneredTicks: 0,
    blinkCooldownTicks: 0,
  }
}

export function spawnGemTrain(
  state: SnakeArenaEventsState,
  worldRadius: number,
  stormRadius: number
): SnakeGemTrain {
  const activeR = Math.max(600, Math.min(worldRadius, stormRadius) - 200)
  const entryAng = nextSeededRandom(state) * Math.PI * 2
  const exitOffset = Math.PI + (nextSeededRandom(state) - 0.5) * 0.9
  const exitAng = entryAng + exitOffset
  const p0 = { x: Math.cos(entryAng) * (activeR + 40), y: Math.sin(entryAng) * (activeR + 40) }
  const p2 = { x: Math.cos(exitAng) * (activeR + 40), y: Math.sin(exitAng) * (activeR + 40) }
  const ctrlAng = (entryAng + exitAng) * 0.5 + (nextSeededRandom(state) > 0.5 ? 0.8 : -0.8)
  const ctrlDist = activeR * (0.18 + nextSeededRandom(state) * 0.25)
  const p1 = { x: Math.cos(ctrlAng) * ctrlDist, y: Math.sin(ctrlAng) * ctrlDist }

  const carPalette = ['#38bdf8', '#a855f7', '#ec4899', '#facc15', '#34d399', '#22d3ee']
  const carCount = activeR < 1700 ? 5 : 6

  return {
    id: state.nextEventId++,
    phase: 'telegraph',
    telegraphTicks: 210, // 3.5s warning track on the floor
    maxTelegraphTicks: 210,
    progress: 0,
    speedPerTick: activeR < 1700 ? 0.00145 : 0.00112,
    p0,
    p1,
    p2,
    headX: p0.x,
    headY: p0.y,
    headAngle: Math.atan2(p1.y - p0.y, p1.x - p0.x),
    cars: Array.from({ length: carCount }, (_, idx) => ({
      x: p0.x,
      y: p0.y,
      angle: 0,
      color: carPalette[idx % carPalette.length],
    })),
    trailHistory: [{ x: p0.x, y: p0.y }],
    dropCooldown: 10,
    gemDropCooldown: 45,
    hitCooldownBySnake: {},
  }
}

export function evalQuadraticBezier(p0: Vec2, p1: Vec2, p2: Vec2, t: number): { x: number; y: number; angle: number } {
  const u = 1 - t
  const x = u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x
  const y = u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y
  const dx = 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x)
  const dy = 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y)
  return { x, y, angle: Math.atan2(dy, dx) }
}

export function dropSnakeCosmicKeys(
  victim: SnakeEntity,
  state: SnakeArenaEventsState,
  stormRadius: number
): number {
  let dropped = 0
  const maxR = Math.max(200, stormRadius - 120)
  for (const key of state.cosmicKeys) {
    if (key.state === 'carried' && key.carrierId === victim.id) {
      const ang = (dropped / 3) * Math.PI * 2 + 0.4
      let nx = victim.x + Math.cos(ang) * 58
      let ny = victim.y + Math.sin(ang) * 58
      const d = Math.hypot(nx, ny)
      if (d > maxR && d > 0) {
        nx = (nx / d) * maxR
        ny = (ny / d) * maxR
      }
      key.state = 'on_ground'
      key.carrierId = null
      key.x = nx
      key.y = ny
      key.pickupCooldownTicks = 48
      dropped += 1
    }
  }
  return dropped
}

export function getSnakeCarriedKeyCount(snakeId: string, state: SnakeArenaEventsState): number {
  let c = 0
  for (let i = 0; i < state.cosmicKeys.length; i++) {
    const k = state.cosmicKeys[i]
    if (k.state === 'carried' && k.carrierId === snakeId) c += 1
  }
  return c
}

function addOrbSafe(
  orbs: SnakeFoodOrb[],
  orb: SnakeFoodOrb,
  maxOrbs = 1580
): void {
  if (orbs.length >= maxOrbs) {
    const idx = orbs.findIndex(o => o.isLoot)
    if (idx >= 0) orbs.splice(idx, 1)
    else return
  }
  orbs.push(orb)
}

function addGemSafe(
  bonusGems: SnakeBonusGem[],
  gem: SnakeBonusGem,
  maxGems: number
): void {
  if (bonusGems.length >= maxGems) {
    bonusGems.shift()
  }
  bonusGems.push(gem)
}

export function triggerAlienInvasion(
  state: SnakeArenaEventsState,
  mode: SnakeGameMode,
  worldRadius: number,
  stormRadius: number,
  options?: { ufoCount?: number; ufoHp?: number; durationSec?: number }
): void {
  const activeR = Math.max(480, Math.min(worldRadius, stormRadius) - 240)
  const defaultCount = mode === 'duelo_1v1' ? 2 : mode === 'chuva_bonus' ? 4 : 3
  const count =
    typeof options?.ufoCount === 'number' && options.ufoCount > 0
      ? mode === 'duelo_1v1'
        ? Math.min(options.ufoCount, 2)
        : options.ufoCount
      : defaultCount
  const hp = Math.max(1, Math.round(options?.ufoHp ?? 3))
  const ttlTicks = Math.max(10, Math.round(options?.durationSec ?? 22)) * 60
  const colors = ['#34d399', '#a855f7', '#22d3ee', '#facc15']
  state.ufoShips = []
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + nextSeededRandom(state) * 0.4
    const startR = activeR * 0.85
    const targetAng = ang + Math.PI + (nextSeededRandom(state) - 0.5) * 0.6
    state.ufoShips.push({
      id: state.nextEventId++,
      x: Math.cos(ang) * startR,
      y: Math.sin(ang) * startR,
      z: 74,
      angle: targetAng,
      speed: activeR < 1600 ? 3.2 : 3.9,
      turnBias: (i % 2 === 0 ? 1 : -1) * (0.004 + nextSeededRandom(state) * 0.004),
      hp,
      maxHp: hp,
      beamRadius: 68,
      beamActive: true,
      dropCooldownTicks: 75 + i * 35,
      hitFlashTicks: 0,
      ttlTicks,
      color: colors[i % colors.length],
      damageCooldownBySnake: {},
    })
  }
}

export function spawnMeteorWave(
  state: SnakeArenaEventsState,
  worldRadius: number,
  stormRadius: number,
  snakes: SnakeEntity[],
  count: number
): void {
  const safeMax = Math.max(320, Math.min(worldRadius, stormRadius) - 180)
  const aliveSnakes = snakes.filter(s => s.alive && !s.isClone && !s.isGoldenPinata)
  for (let i = 0; i < count; i++) {
    let tx: number
    let ty: number
    if (aliveSnakes.length > 0 && i === 0) {
      // One meteor aims near a contested player cluster (not directly on head so it's dodgeable!)
      const target = aliveSnakes[Math.floor(nextSeededRandom(state) * aliveSnakes.length)]
      const offsetAng = nextSeededRandom(state) * Math.PI * 2
      const offsetDist = 175 + nextSeededRandom(state) * 190
      tx = target.x + Math.cos(offsetAng) * offsetDist
      ty = target.y + Math.sin(offsetAng) * offsetDist
      const d = Math.hypot(tx, ty)
      if (d > safeMax && d > 0) {
        tx = (tx / d) * safeMax
        ty = (ty / d) * safeMax
      }
    } else {
      const pt = seededPointInArena(state, safeMax, 80)
      tx = pt.x
      ty = pt.y
    }
    state.meteorStrikes.push({
      id: state.nextEventId++,
      x: tx,
      y: ty,
      r: 108,
      phase: 'telegraph',
      ticks: 90,
      maxTicks: 90,
      startX: tx + 340,
      startY: ty - 520,
      color: i % 2 === 0 ? '#fb923c' : '#f43f5e',
    })
  }
}

export function stepArenaEvents(params: {
  state: SnakeArenaEventsState
  snakes: SnakeEntity[]
  orbs: SnakeFoodOrb[]
  bonusGems: SnakeBonusGem[]
  powerCapsules: SnakePowerCapsule[]
  mysteryBoxes: SnakeMysteryBox[]
  megaCores: SnakeMegaCore[]
  cb: SnakeArenaEventCallbacks
}): void {
  const { state, snakes, orbs, bonusGems, powerCapsules, mysteryBoxes, megaCores, cb } = params
  const { frame, worldRadius, stormRadius, mode } = cb
  const isFrenzy = mode === 'chuva_bonus'
  const maxGemsCap = cb.baseGemCount + (isFrenzy ? 28 : 20)
  const nearCam = (x: number, y: number, dist = 1150) => Math.hypot(x - cb.camX, y - cb.camY) < dist
  const bossAlive = snakes.some(s => s.alive && s.isGoldenPinata)
  const elCfg = normalizeSnakeArenaElements(cb.arenaElements)
  const spCfg = normalizeSnakeSpecialEvents(cb.specialEvents)
  const elEff = elCfg.effects
  const spEff = spCfg.effects
  const trainEnabled = elCfg.enabled && elCfg.enabledElements.includes('gem_train')
  const volcanoesEnabled = elCfg.enabled && elCfg.enabledElements.includes('energy_volcanoes')
  const chamberEnabled = elCfg.enabled && elCfg.enabledElements.includes('cosmic_chamber')
  const butterfliesEnabled = elCfg.enabled && elCfg.enabledElements.includes('energy_butterflies')
  const shellsEnabled = elCfg.enabled && elCfg.enabledElements.includes('mystery_shells')
  const abductorEnabled = elCfg.enabled && elCfg.enabledElements.includes('abductor_ufo')

  // -----------------------------------------------------------------------
  // 1. MATCH DIRECTOR: Gem Train + Special Events (Alien / Meteor)
  // -----------------------------------------------------------------------
  if (trainEnabled && frame >= state.nextTrainFrame && state.gemTrains.length === 0) {
    const train = spawnGemTrain(state, worldRadius, stormRadius)
    state.gemTrains.push(train)
    const trainCooldownSec = isFrenzy
      ? Math.max(15, Math.round(elEff.gemTrainIntervalSec * 0.7))
      : elEff.gemTrainIntervalSec
    state.nextTrainFrame = frame + trainCooldownSec * 60
    cb.playSfx?.('train_horn')
    cb.triggerCinematic?.({
      kind: 'gem_train',
      headline: '🚂 TREM DE GEMAS À VISTA!',
      subline: 'Siga os trilhos holográficos e dispute a carga de energia!',
      icon: '🚂',
      color: '#38bdf8',
      secondaryColor: '#facc15',
    })
    cb.pushKillFeed?.('🚂 O Trem de Gemas Futurista está entrando na arena!', '#38bdf8')
  }

  if (state.activeSpecialEvent && frame >= state.specialEventEndFrame) {
    state.activeSpecialEvent = null
  }

  const allowedSpecialEvents = spCfg.enabled ? spCfg.allowedEvents : []
  if (
    allowedSpecialEvents.length > 0 &&
    !state.activeSpecialEvent &&
    !bossAlive &&
    frame >= state.nextSpecialEventFrame
  ) {
    const kind = allowedSpecialEvents.includes(state.nextSpecialEventKind)
      ? state.nextSpecialEventKind
      : allowedSpecialEvents[0]
    state.activeSpecialEvent = kind
    const nextIdx = (allowedSpecialEvents.indexOf(kind) + 1) % allowedSpecialEvents.length
    state.nextSpecialEventKind = allowedSpecialEvents[nextIdx]
    const intervalSec = isFrenzy
      ? Math.max(18, Math.round(spEff.eventIntervalSec * 0.68))
      : spEff.eventIntervalSec
    state.nextSpecialEventFrame = frame + intervalSec * 60

    if (kind === 'alien_invasion') {
      state.specialEventEndFrame = frame + spEff.alienDurationSec * 60
      triggerAlienInvasion(state, mode, worldRadius, stormRadius, {
        ufoCount: spEff.alienUfoCount,
        ufoHp: spEff.alienUfoHp,
        durationSec: spEff.alienDurationSec,
      })
      cb.playSfx?.('ufo_spawn')
      cb.triggerCinematic?.({
        kind: 'alien_invasion',
        headline: '🛸 INVASÃO ALIENÍGENA!',
        subline: 'Naves largam recursos raros — use Turbo no feixe para abatê-las!',
        icon: '🛸',
        color: '#34d399',
        secondaryColor: '#a855f7',
      })
      cb.pushKillFeed?.('🛸 Naves alienígenas invadiram a arena com cargas especiais!', '#34d399')
    } else {
      state.specialEventEndFrame = frame + spEff.meteorDurationSec * 60
      state.meteorWaveCooldown = 0
      cb.playSfx?.('meteor_fall')
      cb.triggerCinematic?.({
        kind: 'meteor_shower',
        headline: '☄️ CHUVA DE METEOROS!',
        subline: 'Desvie das miras vermelhas e dispute os Cristais Estelares!',
        icon: '☄️',
        color: '#fb923c',
        secondaryColor: '#f43f5e',
      })
      cb.pushKillFeed?.('☄️ Alerta de Chuva de Meteoros — cristais espaciais caindo!', '#fb923c')
    }
  }

  // -----------------------------------------------------------------------
  // 2. GEM TRAIN UPDATE
  // -----------------------------------------------------------------------
  for (let ti = state.gemTrains.length - 1; ti >= 0; ti--) {
    const tr = state.gemTrains[ti]
    for (const k of Object.keys(tr.hitCooldownBySnake)) {
      if (tr.hitCooldownBySnake[k] > 0) tr.hitCooldownBySnake[k] -= 1
    }

    if (tr.phase === 'telegraph') {
      tr.telegraphTicks -= 1
      if (tr.telegraphTicks <= 0) {
        tr.phase = 'running'
        cb.playSfx?.('train_horn')
      }
      continue
    }

    tr.progress += tr.speedPerTick
    const clampedT = Math.min(1, tr.progress)
    const pt = evalQuadraticBezier(tr.p0, tr.p1, tr.p2, clampedT)
    tr.headX = pt.x
    tr.headY = pt.y
    tr.headAngle = pt.angle
    tr.trailHistory.unshift({ x: pt.x, y: pt.y })
    if (tr.trailHistory.length > 260) tr.trailHistory.pop()

    // Position articulated cars along trail history
    const carSpacing = 62
    let histIdx = 0
    let accDist = 0
    let prevX = tr.headX
    let prevY = tr.headY
    for (let ci = 0; ci < tr.cars.length; ci++) {
      const targetDist = (ci + 1) * carSpacing
      while (histIdx < tr.trailHistory.length - 1 && accDist < targetDist) {
        const nextPt = tr.trailHistory[histIdx + 1]
        const segLen = Math.hypot(nextPt.x - prevX, nextPt.y - prevY)
        accDist += segLen
        prevX = nextPt.x
        prevY = nextPt.y
        histIdx += 1
      }
      const car = tr.cars[ci]
      const lookAnchor = tr.trailHistory[Math.max(0, histIdx - 1)] || { x: tr.headX, y: tr.headY }
      car.x = prevX
      car.y = prevY
      car.angle = Math.atan2(lookAnchor.y - prevY, lookAnchor.x - prevX)
    }

    // Wake drops from the caboose
    const caboose = tr.cars[tr.cars.length - 1] || { x: tr.headX, y: tr.headY }
    if (Math.hypot(caboose.x, caboose.y) < stormRadius - 90) {
      tr.dropCooldown -= 1
      if (tr.dropCooldown <= 0) {
        tr.dropCooldown = isFrenzy ? 9 : 13
        addOrbSafe(orbs, {
          id: cb.allocateWorldId(),
          x: caboose.x + (nextSeededRandom(state) - 0.5) * 32,
          y: caboose.y + (nextSeededRandom(state) - 0.5) * 32,
          r: 12,
          color: caboose.color || '#38bdf8',
          value: 7.5,
          isLoot: true,
          phase: frame * 0.1,
        })
      }
      tr.gemDropCooldown -= 1
      if (tr.gemDropCooldown <= 0) {
        tr.gemDropCooldown = isFrenzy ? 38 : 54
        addGemSafe(
          bonusGems,
          {
            id: cb.allocateWorldId(),
            x: caboose.x + (nextSeededRandom(state) - 0.5) * 44,
            y: caboose.y + (nextSeededRandom(state) - 0.5) * 44,
            r: 34,
            icon: '💠',
            label: `+${elEff.gemTrainGemMass} TREM`,
            massValue: elEff.gemTrainGemMass,
            scoreValue: elEff.gemTrainGemScore,
            multiBonus: 1,
            phase: frame * 0.08,
          },
          maxGemsCap
        )
        cb.emitParticles(caboose.x, caboose.y, '#38bdf8', 6, 'star')
      }
    }

    // Snake interactions with Train
    for (const s of snakes) {
      if (!s.alive || s.isClone || s.isGoldenPinata) continue
      const headR = getSnakeWidthRadius(s.mass)

      // Slipstream boost behind caboose
      if (Math.hypot(s.x - caboose.x, s.y - caboose.y) < 115) {
        s.padBoostTicks = Math.max(s.padBoostTicks, 5)
      }

      // Locomotive elastic bounce (non-lethal, intense spark impact)
      if ((tr.hitCooldownBySnake[s.id] || 0) <= 0) {
        const locoBounce = resolveCircularBumperBounce({
          x: s.x,
          y: s.y,
          angle: s.angle,
          centerX: tr.headX,
          centerY: tr.headY,
          obstacleRadius: 30,
          headRadius: headR,
        })
        if (locoBounce.bounced) {
          s.x = locoBounce.x
          s.y = locoBounce.y
          s.angle = locoBounce.angle
          s.targetAngle = locoBounce.angle
          s.wallBounceTicks = 12
          tr.hitCooldownBySnake[s.id] = 28
          pushSnakePathPoint(s.path, s.x, s.y, s.mass)
          cb.emitShockwave(locoBounce.impactX, locoBounce.impactY, 150, '#38bdf8', 3.5)
          cb.emitParticles(locoBounce.impactX, locoBounce.impactY, '#fde047', 12, 'bolt')
          if (s.isLocal) {
            cb.addCameraShake?.(6, 5)
            cb.playSfx?.('ufo_hit')
            cb.emitFloatingText(s.x, s.y, '⚡ TREM BLINDADO!', '#38bdf8', 1.05)
          }
          continue
        }

        // Grazing cargo cars pops bonus gems + score!
        for (let ci = 0; ci < tr.cars.length; ci++) {
          const car = tr.cars[ci]
          if (Math.hypot(s.x - car.x, s.y - car.y) < 24 + headR) {
            tr.hitCooldownBySnake[s.id] = 36
            s.score += elEff.gemTrainGrazeScore
            cb.onStatIncrement?.(s, 'train_gem')
            cb.emitParticles(car.x, car.y, car.color, 10, 'crystal')
            for (let k = 0; k < 2; k++) {
              const ang = s.angle + (k === 0 ? 1.2 : -1.2)
              addOrbSafe(orbs, {
                id: cb.allocateWorldId(),
                x: car.x + Math.cos(ang) * 34,
                y: car.y + Math.sin(ang) * 34,
                r: 12.5,
                color: car.color,
                value: 10,
                isLoot: true,
                phase: k,
              })
            }
            if (s.isLocal) {
              cb.playSfx?.('gem')
              cb.emitFloatingText(
                car.x,
                car.y,
                `💎 CARGA SAQUEADA +${elEff.gemTrainGrazeScore}`,
                car.color,
                1.05
              )
            }
            break
          }
        }
      }
    }

    if (tr.progress >= 1.12) {
      state.gemTrains.splice(ti, 1)
    }
  }

  // -----------------------------------------------------------------------
  // 3. ENERGY VOLCANOES + 2.5D AIRBORNE CRYSTALS
  // -----------------------------------------------------------------------
  const safeVolcanoMaxR = Math.max(240, stormRadius - 210)
  for (const v of volcanoesEnabled ? state.volcanoes : []) {
    // Keep inside shrinking storm in Sobrevivência
    const vd = Math.hypot(v.x, v.y)
    if (vd > safeVolcanoMaxR && vd > 0) {
      v.x = (v.x / vd) * safeVolcanoMaxR
      v.y = (v.y / vd) * safeVolcanoMaxR
    }

    v.stateTicks -= 1
    if (v.state === 'charging' && v.stateTicks <= 0) {
      v.state = 'warning'
      v.stateTicks = 180 // 3s rumble warning
      v.maxStateTicks = 180
      if (nearCam(v.x, v.y, 1400)) cb.playSfx?.('volcano_warn')
      cb.emitShockwave(v.x, v.y, v.r + 120, '#fb923c', 3.5)
    } else if (v.state === 'warning' && v.stateTicks <= 0) {
      v.state = 'erupting'
      v.stateTicks = 210 // 3.5s spiral eruption
      v.maxStateTicks = 210
      v.crystalsLeft = isFrenzy
        ? Math.min(24, Math.round(elEff.volcanoCrystalCount * 1.4))
        : elEff.volcanoCrystalCount
      if (nearCam(v.x, v.y, 1850)) {
        cb.playSfx?.('volcano_erupt')
        cb.addCameraShake?.(8, 4.5)
      }
      cb.emitShockwave(v.x, v.y, 260, '#f97316', 5.2)
      cb.emitParticles(v.x, v.y, '#fb923c', 22, 'star')
      if (nearCam(v.x, v.y, 1300)) {
        cb.pushToast?.({
          headline: '🌋 Vulcão em Erupção!',
          detail: 'Cristais de energia estão sendo lançados pelo ar!',
          icon: '🌋',
          color: '#fb923c',
        })
      }
    } else if (v.state === 'erupting') {
      const fireStep = Math.max(8, Math.floor(195 / Math.max(1, elEff.volcanoCrystalCount)))
      if (v.crystalsLeft > 0 && v.stateTicks % fireStep === 0 && state.airborneCrystals.length < 44) {
        v.crystalsLeft -= 1
        v.eruptionAngle += 0.85
        const launchSpeed = 4.2 + nextSeededRandom(state) * 3.8
        const radiantCap = cb.powersEnabled && cb.powerPool.length > 0 ? elEff.volcanoRadiantPowers : 0
        const isRare = v.crystalsLeft < radiantCap
        state.airborneCrystals.push({
          id: cb.allocateWorldId(),
          kind: 'volcano',
          x: v.x,
          y: v.y,
          z: 18,
          vx: Math.cos(v.eruptionAngle) * launchSpeed,
          vy: Math.sin(v.eruptionAngle) * launchSpeed,
          vz: 5.8 + nextSeededRandom(state) * 2.4,
          r: isRare ? 34 : 30,
          icon: isRare ? '⚡' : '🌋',
          label: isRare ? 'CRISTAL RADIANTE' : `+${elEff.volcanoCrystalMass} VULCÃO`,
          massValue: isRare ? Math.round(elEff.volcanoCrystalMass * 1.2) : elEff.volcanoCrystalMass,
          scoreValue: isRare ? Math.round(elEff.volcanoCrystalScore * 1.3) : elEff.volcanoCrystalScore,
          multiBonus: 2,
          color: isRare ? '#facc15' : '#fb923c',
          powerId: isRare ? cb.powerPool[Math.floor(nextSeededRandom(state) * cb.powerPool.length)] : undefined,
        })
      }
      if (frame % 6 === 0) {
        cb.emitParticles(v.x, v.y, '#f97316', 2, 'orb')
      }
      if (v.stateTicks <= 0) {
        v.state = 'charging'
        const intervalSec = isFrenzy
          ? Math.max(6, Math.round(elEff.volcanoIntervalSec * 0.68))
          : elEff.volcanoIntervalSec
        v.maxStateTicks = intervalSec * 60
        v.stateTicks = v.maxStateTicks
      }
    }

    // Caldera rim elastic bounce + thermal boost during eruption
    for (const s of snakes) {
      if (!s.alive || s.isClone) continue
      const headR = getSnakeWidthRadius(s.mass)
      const bounce = resolveCircularBumperBounce({
        x: s.x,
        y: s.y,
        angle: s.angle,
        centerX: v.x,
        centerY: v.y,
        obstacleRadius: v.r * 0.72,
        headRadius: headR,
      })
      if (bounce.bounced) {
        s.x = bounce.x
        s.y = bounce.y
        s.angle = bounce.angle
        s.targetAngle = bounce.angle
        s.wallBounceTicks = 10
        if (v.state === 'erupting') {
          s.padBoostTicks = Math.max(s.padBoostTicks, 24)
          s.score += 15
        }
        pushSnakePathPoint(s.path, s.x, s.y, s.mass)
        cb.emitParticles(bounce.impactX, bounce.impactY, '#fb923c', 10, 'star')
      }
    }
  }

  // Step 2.5D Airborne Crystals (shared by Volcanoes, Meteors, UFOs)
  for (let ai = state.airborneCrystals.length - 1; ai >= 0; ai--) {
    const ac = state.airborneCrystals[ai]
    ac.x += ac.vx
    ac.y += ac.vy
    ac.z += ac.vz
    ac.vz -= 0.24 // gravity
    // Keep landing inside storm boundary
    const dCenter = Math.hypot(ac.x, ac.y)
    if (dCenter > stormRadius - 80 && dCenter > 0) {
      ac.x = (ac.x / dCenter) * (stormRadius - 80)
      ac.y = (ac.y / dCenter) * (stormRadius - 80)
      ac.vx *= -0.5
      ac.vy *= -0.5
    }
    if (ac.z <= 0) {
      state.airborneCrystals.splice(ai, 1)
      cb.emitShockwave(ac.x, ac.y, 85, ac.color, 2.5)
      cb.emitParticles(ac.x, ac.y, ac.color, 8, 'crystal')
      if (ac.powerId && cb.powersEnabled) {
        powerCapsules.push({
          id: ac.id,
          powerId: ac.powerId,
          x: ac.x,
          y: ac.y,
          r: 40,
          phase: 0,
        })
      } else {
        addGemSafe(
          bonusGems,
          {
            id: ac.id,
            x: ac.x,
            y: ac.y,
            r: ac.r,
            icon: ac.icon,
            label: ac.label,
            massValue: ac.massValue,
            scoreValue: ac.scoreValue,
            multiBonus: ac.multiBonus,
            phase: (frame % 62) * 0.1,
          },
          maxGemsCap
        )
      }
    }
  }

  // -----------------------------------------------------------------------
  // 4. COSMIC KEYS (3) & SPECIAL TREASURE CHAMBER
  // -----------------------------------------------------------------------
  const ch = state.cosmicChamber
  ch.disabled = !chamberEnabled
  if (chamberEnabled) {
  if (ch.pulseTicks > 0) ch.pulseTicks -= 1
  // Keep chamber inside safe zone
  const chMaxR = Math.max(120, stormRadius - 240)
  const chDist = Math.hypot(ch.x, ch.y)
  if (chDist > chMaxR && chDist > 0) {
    ch.x = (ch.x / chDist) * chMaxR
    ch.y = (ch.y / chDist) * chMaxR
  }

  if (ch.state === 'open') {
    ch.openTicks -= 1
    ch.openProgress = Math.min(1, ch.openProgress + 0.08)
    ch.fountainTicks -= 1
    if (ch.fountainTicks <= 0) {
      ch.fountainTicks = 12
      const fAng = frame * 0.42
      const fDist = 36 + nextSeededRandom(state) * 75
      addOrbSafe(orbs, {
        id: cb.allocateWorldId(),
        x: ch.x + Math.cos(fAng) * fDist,
        y: ch.y + Math.sin(fAng) * fDist,
        r: 13.5,
        color: frame % 24 < 12 ? '#facc15' : '#e879f9',
        value: 14,
        isLoot: true,
        phase: fAng,
      })
    }
    if (ch.openTicks <= 0) {
      ch.state = 'cooldown'
      ch.cooldownTicks = isFrenzy
        ? Math.max(12, Math.round(elEff.cosmicChamberCooldownSec * 0.68)) * 60
        : elEff.cosmicChamberCooldownSec * 60
      ch.socketedVariants = []
    }
  } else if (ch.state === 'cooldown') {
    ch.openProgress = Math.max(0, ch.openProgress - 0.05)
    ch.cooldownTicks -= 1
    if (ch.cooldownTicks <= 0) {
      ch.state = 'locked'
      spawnCosmicKeys(state, worldRadius, stormRadius)
      cb.pushKillFeed?.('🗝️ 3 novas Chaves Cósmicas apareceram na arena!', '#e879f9')
    }
  } else {
    ch.openProgress = 0
  }

  // Update Cosmic Keys (pickup, carrier orbit, chamber socketing)
  for (const key of state.cosmicKeys) {
    if (key.pickupCooldownTicks > 0) key.pickupCooldownTicks -= 1

    if (key.state === 'on_ground') {
      const kd = Math.hypot(key.x, key.y)
      if (kd > stormRadius - 100 && kd > 0) {
        key.x = (key.x / kd) * (stormRadius - 100)
        key.y = (key.y / kd) * (stormRadius - 100)
      }
      if (key.pickupCooldownTicks === 0) {
        for (const s of snakes) {
          if (!s.alive || s.isClone || s.isGoldenPinata) continue
          const headR = getSnakeWidthRadius(s.mass)
          if (Math.hypot(s.x - key.x, s.y - key.y) < headR + key.r + 14) {
            key.state = 'carried'
            key.carrierId = s.id
            s.score += elEff.cosmicKeyScore
            cb.onStatIncrement?.(s, 'cosmic_key')
            cb.emitShockwave(key.x, key.y, 140, key.color, 3.2)
            cb.emitParticles(key.x, key.y, key.color, 14, 'star')
            cb.emitFloatingText(s.x, s.y, `🗝️ ${key.label.toUpperCase()}!`, key.color, 1.12)
            if (s.isLocal) {
              cb.playSfx?.('key_pickup')
              cb.pushToast?.({
                headline: `🗝️ ${key.label} Coletada!`,
                detail: 'Leve até a Câmara Cósmica para destravar o Tesouro!',
                icon: '🗝️',
                color: key.color,
              })
            }
            break
          }
        }
      }
    } else if (key.state === 'carried') {
      const carrier = snakes.find(s => s.id === key.carrierId && s.alive)
      if (!carrier) {
        key.state = 'on_ground'
        key.carrierId = null
        key.pickupCooldownTicks = 30
        continue
      }
      const headR = getSnakeWidthRadius(carrier.mass)
      const orbitR = headR + 24
      const orbitAng = frame * 0.08 + key.orbitPhase
      key.x = carrier.x + Math.cos(orbitAng) * orbitR
      key.y = carrier.y + Math.sin(orbitAng) * orbitR

      // Check delivery into Cosmic Chamber
      if (
        ch.state === 'locked' &&
        Math.hypot(carrier.x - ch.x, carrier.y - ch.y) < ch.r + headR + 34
      ) {
        key.state = 'socketed'
        key.carrierId = null
        if (!ch.socketedVariants.includes(key.variant)) {
          ch.socketedVariants.push(key.variant)
        }
        ch.pulseTicks = 18
        carrier.score += 140
        carrier.mass += computeCalibratedMassGain(carrier.mass, 26, 1)
        carrier.maxMass = Math.max(carrier.maxMass, carrier.mass)
        carrier.maxWidthScale = Math.max(carrier.maxWidthScale, getSnakeWidthScale(carrier.mass))
        carrier.spawnShieldTicks = Math.max(carrier.spawnShieldTicks, 90)
        cb.emitShockwave(ch.x, ch.y, ch.r + 120, key.color, 4.2)
        cb.emitParticles(ch.x, ch.y, key.color, 18, 'star')
        cb.emitFloatingText(
          ch.x,
          ch.y - 24,
          `🗝️ ENCAIXADA (${ch.socketedVariants.length}/3)!`,
          key.color,
          1.18
        )
        cb.playSfx?.('key_pickup')

        // 3/3 Keys -> UNLOCK COSMIC TREASURE CHAMBER!
        if (ch.socketedVariants.length >= 3) {
          ch.state = 'open'
          ch.maxOpenTicks = elEff.cosmicChamberOpenSec * 60
          ch.openTicks = ch.maxOpenTicks
          ch.fountainTicks = 4
          cb.onStatIncrement?.(carrier, 'chamber_open')
          cb.playSfx?.('chamber_open')
          cb.addCameraShake?.(10, 6)
          cb.emitShockwave(ch.x, ch.y, 420, '#facc15', 6.5)
          cb.emitShockwave(ch.x, ch.y, 300, '#e879f9', 4.8)
          cb.emitParticles(ch.x, ch.y, '#facc15', 32, 'coin')
          cb.emitParticles(ch.x, ch.y, '#e879f9', 24, 'star')
          cb.triggerCinematic?.({
            kind: 'cosmic_chamber_open',
            headline: '🔓 CÂMARA CÓSMICA ABERTA!',
            subline: 'As 3 Chaves destravaram uma chuva lendária de tesouros!',
            icon: '🗝️',
            color: '#facc15',
            secondaryColor: '#e879f9',
          })
          cb.pushKillFeed?.('🔓 As 3 Chaves Cósmicas abriram a Câmara de Tesouros!', '#facc15')

          // Spawn treasure explosion!
          megaCores.push({
            x: ch.x + 55,
            y: ch.y,
            angle: 0,
            r: 42,
            phase: 0,
          })
          const gemCount = elEff.cosmicChamberGemCount
          for (let g = 0; g < gemCount; g++) {
            const ang = (g / gemCount) * Math.PI * 2
            addGemSafe(
              bonusGems,
              {
                id: cb.allocateWorldId(),
                x: ch.x + Math.cos(ang) * 95,
                y: ch.y + Math.sin(ang) * 95,
                r: 36,
                icon: '👑',
                label: `+${elEff.cosmicChamberGemMass} CÂMARA`,
                massValue: elEff.cosmicChamberGemMass,
                scoreValue: 220,
                multiBonus: 2,
                phase: g,
              },
              maxGemsCap + gemCount
            )
          }
          if (cb.powersEnabled && cb.powerPool.length > 0) {
            for (let p = 0; p < 2; p++) {
              const pAng = p * Math.PI + 0.7
              powerCapsules.push({
                id: cb.allocateWorldId(),
                powerId: cb.powerPool[Math.floor(nextSeededRandom(state) * cb.powerPool.length)],
                x: ch.x + Math.cos(pAng) * 78,
                y: ch.y + Math.sin(pAng) * 78,
                r: 40,
                phase: p,
              })
            }
          }
        }
      }
    }
  }
  }

  // -----------------------------------------------------------------------
  // 5. QUANTUM BUTTERFLIES (Fleeing luminous bonus creatures)
  // -----------------------------------------------------------------------
  if (butterfliesEnabled && state.butterflies.length < state.maxButterflies) {
    state.butterflyRespawnTicks += 1
    if (state.butterflyRespawnTicks >= (isFrenzy ? 240 : 420)) {
      state.butterflyRespawnTicks = 0
      state.butterflies.push(createButterfly(state, Math.min(worldRadius, stormRadius), frame))
    }
  }

  for (let bi = (butterfliesEnabled ? state.butterflies.length : 0) - 1; bi >= 0; bi--) {
    const bf = state.butterflies[bi]
    bf.wingPhase += 0.34
    bf.wanderPhase += 0.045
    if (bf.blinkCooldownTicks > 0) bf.blinkCooldownTicks -= 1

    // Scan nearest chasing snake head within 265px
    let fleeX = 0
    let fleeY = 0
    let nearestThreatDist = Infinity
    for (const s of snakes) {
      if (!s.alive || s.isClone || s.isGoldenPinata) continue
      const dx = bf.x - s.x
      const dy = bf.y - s.y
      const d = Math.hypot(dx, dy)
      if (d < 265 && d > 0.01) {
        if (d < nearestThreatDist) nearestThreatDist = d
        const w = (1 - d / 265) * 2.2
        fleeX += (dx / d) * w
        fleeY += (dy / d) * w
      }
    }

    const bfDistCenter = Math.hypot(bf.x, bf.y)
    const safeBfBound = Math.max(240, stormRadius - 140)
    if (bfDistCenter > safeBfBound && bfDistCenter > 0) {
      fleeX -= (bf.x / bfDistCenter) * 2.6
      fleeY -= (bf.y / bfDistCenter) * 2.6
    }

    let desiredAngle = bf.angle + Math.sin(bf.wanderPhase) * 0.12
    let speed = 2.45
    if (nearestThreatDist < 265 && Math.hypot(fleeX, fleeY) > 0.01) {
      desiredAngle = Math.atan2(fleeY, fleeX) + Math.sin(bf.wingPhase * 0.25) * 0.22
      speed = 2.9 + (1 - nearestThreatDist / 265) * 1.45 // 2.9..4.35 (catchable with Turbo/Cut!)
      if (nearestThreatDist < 110) bf.corneredTicks += 1
      else bf.corneredTicks = Math.max(0, bf.corneredTicks - 1)
    } else {
      bf.corneredTicks = Math.max(0, bf.corneredTicks - 2)
    }

    // Anti-stall blink dash if cornered for > 1.8s
    if (bf.corneredTicks > 108 && bf.blinkCooldownTicks === 0) {
      bf.corneredTicks = 0
      bf.blinkCooldownTicks = 240
      const jumpAng = desiredAngle + Math.PI * 0.35
      cb.emitParticles(bf.x, bf.y, bf.color, 10, 'petal')
      bf.x += Math.cos(jumpAng) * 165
      bf.y += Math.sin(jumpAng) * 165
      const dAfter = Math.hypot(bf.x, bf.y)
      if (dAfter > safeBfBound && dAfter > 0) {
        bf.x = (bf.x / dAfter) * safeBfBound
        bf.y = (bf.y / dAfter) * safeBfBound
      }
      cb.emitParticles(bf.x, bf.y, bf.secondaryColor, 10, 'star')
    }

    const angleDiff = normalizeSnakeAngle(desiredAngle - bf.angle)
    bf.angle = normalizeSnakeAngle(bf.angle + Math.sign(angleDiff) * Math.min(Math.abs(angleDiff), 0.16))
    bf.vx = Math.cos(bf.angle) * speed
    bf.vy = Math.sin(bf.angle) * speed
    bf.x += bf.vx
    bf.y += bf.vy

    if (frame % 7 === 0) {
      cb.emitParticles(bf.x, bf.y, bf.color, 1, 'petal')
    }

    // Capture check
    for (const s of snakes) {
      if (!s.alive || s.isClone || s.isGoldenPinata) continue
      const headR = getSnakeWidthRadius(s.mass)
      if (Math.hypot(s.x - bf.x, s.y - bf.y) < headR + bf.r + 6) {
        state.butterflies.splice(bi, 1)
        cb.onStatIncrement?.(s, 'butterfly')
        cb.emitShockwave(bf.x, bf.y, 165, bf.color, 3.6)
        cb.emitParticles(bf.x, bf.y, bf.color, 18, 'petal')
        cb.emitParticles(bf.x, bf.y, bf.secondaryColor, 10, 'star')

        let rewardText = '🦋 BÔNUS!'
        if (bf.morph === 'cyan_turbo') {
          s.padBoostTicks = Math.max(s.padBoostTicks, 180)
          s.score += elEff.butterflyCyanScore
          if (s.isLocal) cb.rechargeLocalTurbo?.(100)
          rewardText = `🦋 TURBO MÁXIMO +${elEff.butterflyCyanScore}`
        } else if (bf.morph === 'emerald_growth') {
          const gain = computeCalibratedMassGain(s.mass, elEff.butterflyEmeraldMass, 1)
          s.mass += gain
          s.maxMass = Math.max(s.maxMass, s.mass)
          s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
          s.multi = Math.min(6, s.multi + 2)
          s.multiTicks = Math.max(s.multiTicks, 360)
          s.score += 140
          rewardText = `🦋 +${Math.round(gain)} MASSA & 2×`
        } else if (bf.morph === 'gold_fortune') {
          s.score += elEff.butterflyGoldScore
          for (let go = 0; go < 8; go++) {
            const gAng = (go / 8) * Math.PI * 2
            addOrbSafe(orbs, {
              id: cb.allocateWorldId(),
              x: bf.x + Math.cos(gAng) * 44,
              y: bf.y + Math.sin(gAng) * 44,
              r: 13,
              color: '#facc15',
              value: 14,
              isLoot: true,
              phase: go,
            })
          }
          rewardText = `🦋 CHUVA DE OURO +${elEff.butterflyGoldScore}`
        } else {
          // prism_power
          s.score += 160
          if (cb.powersEnabled && cb.powerPool.length > 0) {
            const picked = cb.powerPool[Math.floor(nextSeededRandom(state) * cb.powerPool.length)]
            if (s.isLocal) {
              cb.grantLocalPower?.(picked)
            } else {
              s.activePower = picked
              s.powerTicks = 480
            }
            rewardText = '🦋 PODER PRISMÁTICO!'
          } else {
            s.mass += computeCalibratedMassGain(s.mass, 48, 1)
            rewardText = '🦋 CRISTAL PRISMÁTICO!'
          }
        }

        cb.emitFloatingText(bf.x, bf.y, rewardText, bf.color, 1.15)
        if (s.isLocal) {
          cb.playSfx?.('butterfly_catch')
          cb.pushToast?.({
            headline: '🦋 Borboleta Energética Capturada!',
            detail: rewardText,
            icon: '🦋',
            color: bf.color,
          })
        }
        break
      }
    }
  }

  // -----------------------------------------------------------------------
  // 6. ALIEN INVASION (UFO Ships dropping special resources + interceptable!)
  // -----------------------------------------------------------------------
  for (let ui = state.ufoShips.length - 1; ui >= 0; ui--) {
    const ufo = state.ufoShips[ui]
    ufo.ttlTicks -= 1
    if (ufo.hitFlashTicks > 0) ufo.hitFlashTicks -= 1
    for (const k of Object.keys(ufo.damageCooldownBySnake)) {
      if (ufo.damageCooldownBySnake[k] > 0) ufo.damageCooldownBySnake[k] -= 1
    }

    // Patrol sweeping curves inside active arena
    ufo.angle = normalizeSnakeAngle(ufo.angle + ufo.turnBias)
    if (Math.hypot(ufo.x, ufo.y) > stormRadius - 220) {
      const inward = Math.atan2(-ufo.y, -ufo.x)
      const diff = normalizeSnakeAngle(inward - ufo.angle)
      ufo.angle = normalizeSnakeAngle(ufo.angle + Math.sign(diff) * 0.08)
    }
    ufo.x += Math.cos(ufo.angle) * ufo.speed
    ufo.y += Math.sin(ufo.angle) * ufo.speed

    // Periodic special resource beam drop
    ufo.dropCooldownTicks -= 1
    if (ufo.dropCooldownTicks <= 0) {
      ufo.dropCooldownTicks = isFrenzy ? 110 : 150
      const dropPower = cb.powersEnabled && nextSeededRandom(state) < 0.42
      if (dropPower && cb.powerPool.length > 0) {
        state.airborneCrystals.push({
          id: cb.allocateWorldId(),
          kind: 'alien',
          x: ufo.x,
          y: ufo.y,
          z: ufo.z,
          vx: (nextSeededRandom(state) - 0.5) * 1.4,
          vy: (nextSeededRandom(state) - 0.5) * 1.4,
          vz: 0.4,
          r: 36,
          icon: '🛸',
          label: 'CÁPSULA ALIEN',
          massValue: 45,
          scoreValue: 150,
          multiBonus: 2,
          color: ufo.color,
          powerId: cb.powerPool[Math.floor(nextSeededRandom(state) * cb.powerPool.length)],
        })
      } else if (nextSeededRandom(state) < 0.35) {
        mysteryBoxes.push({
          id: cb.allocateWorldId(),
          x: ufo.x,
          y: ufo.y,
          r: 34,
          phase: frame * 0.1,
        })
        cb.emitShockwave(ufo.x, ufo.y, 120, ufo.color, 2.5)
      } else {
        state.airborneCrystals.push({
          id: cb.allocateWorldId(),
          kind: 'alien',
          x: ufo.x,
          y: ufo.y,
          z: ufo.z,
          vx: (nextSeededRandom(state) - 0.5) * 1.8,
          vy: (nextSeededRandom(state) - 0.5) * 1.8,
          vz: 0.6,
          r: 34,
          icon: '👽',
          label: `+${spEff.alienPlasmaMass} PLASMA ALIEN`,
          massValue: spEff.alienPlasmaMass,
          scoreValue: 160,
          multiBonus: 2,
          color: '#34d399',
        })
      }
    }

    // Intercepting UFO beam with Turbo/Dash/Active Power damages & downs the ship!
    let destroyed = false
    for (const s of snakes) {
      if (!s.alive || s.isClone || s.isGoldenPinata) continue
      if ((ufo.damageCooldownBySnake[s.id] || 0) > 0) continue
      const isAggressive = Boolean(
        s.boost || s.padBoostTicks > 0 || (s.dashTicks || 0) > 0 || s.activePower === 'dominance'
      )
      if (!isAggressive) continue
      const headR = getSnakeWidthRadius(s.mass)
      if (Math.hypot(s.x - ufo.x, s.y - ufo.y) < ufo.beamRadius + headR) {
        ufo.hp -= 1
        ufo.hitFlashTicks = 12
        ufo.damageCooldownBySnake[s.id] = 26
        cb.emitShockwave(ufo.x, ufo.y, 150, '#a855f7', 3.5)
        cb.emitParticles(ufo.x, ufo.y, ufo.color, 12, 'bolt')
        if (s.isLocal) cb.playSfx?.('ufo_hit')

        if (ufo.hp <= 0) {
          destroyed = true
          s.score += spEff.alienJackpotScore
          cb.onStatIncrement?.(s, 'ufo_down')
          cb.playSfx?.('ufo_down')
          cb.addCameraShake?.(8, 5.5)
          cb.emitShockwave(ufo.x, ufo.y, 310, '#34d399', 5.5)
          cb.emitParticles(ufo.x, ufo.y, '#34d399', 26, 'star')
          cb.emitParticles(ufo.x, ufo.y, '#a855f7', 18, 'glitch')
          cb.emitFloatingText(
            ufo.x,
            ufo.y,
            `🛸 NAVE ABATIDA! +${spEff.alienJackpotScore}`,
            '#34d399',
            1.25
          )
          // Jackpot drop!
          addGemSafe(
            bonusGems,
            {
              id: cb.allocateWorldId(),
              x: ufo.x,
              y: ufo.y,
              r: 38,
              icon: '🛸',
              label: `+${spEff.alienJackpotMass} NÚCLEO OVNI`,
              massValue: spEff.alienJackpotMass,
              scoreValue: 220,
              multiBonus: 2,
              phase: 0,
            },
            maxGemsCap + 4
          )
          if (cb.powersEnabled && cb.powerPool.length > 0) {
            powerCapsules.push({
              id: cb.allocateWorldId(),
              powerId: cb.powerPool[Math.floor(nextSeededRandom(state) * cb.powerPool.length)],
              x: ufo.x + 42,
              y: ufo.y,
              r: 40,
              phase: 0,
            })
          }
          state.ufoShips.splice(ui, 1)
          break
        }
      }
    }
    if (destroyed) continue

    if (ufo.ttlTicks <= 0) {
      cb.emitParticles(ufo.x, ufo.y, ufo.color, 12, 'star')
      state.ufoShips.splice(ui, 1)
    }
  }

  // -----------------------------------------------------------------------
  // 7. METEOR SHOWER (Telegraphed Strikes -> Diagonal Fall -> Crater + Crystals)
  // -----------------------------------------------------------------------
  if (state.activeSpecialEvent === 'meteor_shower') {
    state.meteorWaveCooldown -= 1
    if (state.meteorWaveCooldown <= 0) {
      state.meteorWaveCooldown = isFrenzy ? 75 : 105
      const waveCount = isFrenzy
        ? Math.min(6, spEff.meteorPerWave + 1)
        : spEff.meteorPerWave
      spawnMeteorWave(state, worldRadius, stormRadius, snakes, waveCount)
    }
  }

  for (let mi = state.meteorStrikes.length - 1; mi >= 0; mi--) {
    const ms = state.meteorStrikes[mi]
    ms.ticks -= 1
    if (ms.phase === 'telegraph') {
      if (ms.ticks <= 0) {
        ms.phase = 'falling'
        ms.maxTicks = 24
        ms.ticks = 24
        if (nearCam(ms.x, ms.y, 1200)) cb.playSfx?.('meteor_fall')
      }
      continue
    }

    if (ms.ticks <= 0) {
      state.meteorStrikes.splice(mi, 1)
      if (nearCam(ms.x, ms.y, 1300)) {
        cb.playSfx?.('meteor_impact')
        cb.addCameraShake?.(9, 6)
      }
      cb.emitShockwave(ms.x, ms.y, ms.r * 2.1, ms.color, 5.2)
      cb.emitParticles(ms.x, ms.y, '#fb923c', 22, 'star')
      cb.emitParticles(ms.x, ms.y, '#fde047', 12, 'crystal')

      // Crater on the floor
      state.meteorCraters.push({
        id: cb.allocateWorldId(),
        x: ms.x,
        y: ms.y,
        r: ms.r * 0.78,
        ttlTicks: 12 * 60,
        maxTtlTicks: 12 * 60,
        color: ms.color,
      })
      if (state.meteorCraters.length > 14) state.meteorCraters.shift()

      // Non-lethal tactical impact on snakes caught dead-center
      for (const s of snakes) {
        if (!s.alive || s.isClone || s.isGoldenPinata) continue
        if (
          s.spawnShieldTicks > 0 ||
          s.shieldCharges > 0 ||
          s.activePower === 'dominance' ||
          s.activePower === 'ghost'
        ) {
          continue
        }
        const headR = getSnakeWidthRadius(s.mass)
        const d = Math.hypot(s.x - ms.x, s.y - ms.y)
        if (d < ms.r * 0.56 + headR) {
          const pushAng = d > 0.1 ? Math.atan2(s.y - ms.y, s.x - ms.x) : s.angle + Math.PI
          s.x = ms.x + Math.cos(pushAng) * (ms.r * 0.65 + headR + 10)
          s.y = ms.y + Math.sin(pushAng) * (ms.r * 0.65 + headR + 10)
          s.angle = pushAng
          s.targetAngle = pushAng
          s.wallBounceTicks = 12
          s.shockedTicks = Math.max(s.shockedTicks || 0, 42)
          const loss = Math.min(spEff.meteorImpactMassLoss, Math.max(0, s.mass - 105))
          s.mass -= loss
          pushSnakePathPoint(s.path, s.x, s.y, s.mass)
          if (s.isLocal) {
            cb.emitFloatingText(s.x, s.y, '☄️ IMPACTO DE METEORO!', '#fb923c', 1.1)
          }
        }
      }

      // Release Meteor Crystals around the crater!
      const crystalCount = Math.max(1, spEff.meteorCrystalCount)
      for (let c = 0; c < crystalCount; c++) {
        const cAng = (c / crystalCount) * Math.PI * 2 + nextSeededRandom(state) * 0.6
        const cDist = 28 + nextSeededRandom(state) * 52
        addGemSafe(
          bonusGems,
          {
            id: cb.allocateWorldId(),
            x: ms.x + Math.cos(cAng) * cDist,
            y: ms.y + Math.sin(cAng) * cDist,
            r: 34,
            icon: '🌠',
            label: `+${spEff.meteorCrystalMass} CRISTAL ESTELAR`,
            massValue: spEff.meteorCrystalMass,
            scoreValue: spEff.meteorCrystalScore,
            multiBonus: 2,
            phase: c,
          },
          maxGemsCap
        )
      }

      // Check local snake razor-close meteor dodge for Perfect Dodge combo!
      if (cb.onLocalNearMissMeteor) {
        const ls = snakes.find(sn => sn.isLocal && sn.alive)
        if (ls) {
          const headR = getSnakeWidthRadius(ls.mass)
          const dLocal = Math.hypot(ls.x - ms.x, ls.y - ms.y)
          if (dLocal >= ms.r * 0.56 + headR && dLocal < ms.r + headR + 48) {
            cb.onLocalNearMissMeteor(ms.x, ms.y)
          }
        }
      }
    }
  }

  for (let ci = state.meteorCraters.length - 1; ci >= 0; ci--) {
    state.meteorCraters[ci].ttlTicks -= 1
    if (state.meteorCraters[ci].ttlTicks <= 0) {
      state.meteorCraters.splice(ci, 1)
    }
  }

  // -----------------------------------------------------------------------
  // 8. MYSTERY SHELLS (Conchas Misteriosas que abrem e fecham com precisão)
  // -----------------------------------------------------------------------
  const safeShellMaxR = Math.max(240, stormRadius - 220)
  for (const sh of shellsEnabled ? state.mysteryShells : []) {
    const sd = Math.hypot(sh.x, sh.y)
    if (sd > safeShellMaxR && sd > 0) {
      sh.x = (sh.x / sd) * safeShellMaxR
      sh.y = (sh.y / sd) * safeShellMaxR
    }
    for (const k of Object.keys(sh.hitCooldownBySnake)) {
      if (sh.hitCooldownBySnake[k] > 0) sh.hitCooldownBySnake[k] -= 1
    }

    sh.stateTicks -= 1
    if (sh.state === 'closed') {
      sh.openRatio = Math.max(0, sh.openRatio - 0.12)
      if (sh.stateTicks <= 0) {
        sh.state = 'opening'
        sh.maxStateTicks = 66 // 1.1s opening
        sh.stateTicks = 66
        sh.pearlAvailable = true
        const roll = nextSeededRandom(state)
        sh.pearlKind =
          cb.powersEnabled && cb.powerPool.length > 0 && roll < 0.28
            ? 'power_pearl'
            : roll < 0.62
              ? 'golden_pearl'
              : 'pearl'
        sh.powerId =
          sh.pearlKind === 'power_pearl' && cb.powerPool.length > 0
            ? cb.powerPool[Math.floor(nextSeededRandom(state) * cb.powerPool.length)]
            : undefined
        if (nearCam(sh.x, sh.y, 1100)) cb.playSfx?.('shell_open')
        cb.emitShockwave(sh.x, sh.y, sh.r + 75, sh.color, 2.8)
      }
    } else if (sh.state === 'opening') {
      sh.openRatio = Math.min(1, 1 - sh.stateTicks / Math.max(1, sh.maxStateTicks))
      if (sh.stateTicks <= 0) {
        sh.state = 'open'
        sh.openRatio = 1
        sh.maxStateTicks = Math.max(2, elEff.shellOpenSec) * 60
        sh.stateTicks = sh.maxStateTicks
      }
    } else if (sh.state === 'open') {
      sh.openRatio = 1
      if (frame % 12 === 0 && sh.pearlAvailable) {
        cb.emitParticles(sh.x, sh.y, sh.pearlKind === 'golden_pearl' ? '#facc15' : sh.color, 1, 'star')
      }
      if (sh.stateTicks <= 0) {
        sh.state = 'closing'
        sh.maxStateTicks = 54 // 0.9s warning before snapping shut!
        sh.stateTicks = 54
      }
    } else if (sh.state === 'closing') {
      sh.openRatio = Math.max(0.22, sh.stateTicks / Math.max(1, sh.maxStateTicks))
      if (sh.stateTicks <= 0) {
        sh.state = 'closed'
        sh.openRatio = 0
        sh.pearlAvailable = false
        sh.maxStateTicks = (isFrenzy ? 4 : 6) * 60
        sh.stateTicks = sh.maxStateTicks
        if (nearCam(sh.x, sh.y, 1000)) cb.playSfx?.('shell_snap')
        cb.emitShockwave(sh.x, sh.y, sh.r + 85, '#fb7185', 3.4)

        // Snap pinch check on snakes caught inside!
        for (const s of snakes) {
          if (!s.alive || s.isClone || s.isGoldenPinata) continue
          const headR = getSnakeWidthRadius(s.mass)
          const d = Math.hypot(s.x - sh.x, s.y - sh.y)
          if (d < sh.r * 0.88 + headR * 0.45) {
            const pushAng = d > 0.5 ? Math.atan2(s.y - sh.y, s.x - sh.x) : s.angle + Math.PI
            s.x = sh.x + Math.cos(pushAng) * (sh.r + headR + 14)
            s.y = sh.y + Math.sin(pushAng) * (sh.r + headR + 14)
            s.angle = pushAng
            s.targetAngle = pushAng
            s.wallBounceTicks = 10
            pushSnakePathPoint(s.path, s.x, s.y, s.mass)
            if (
              s.spawnShieldTicks === 0 &&
              s.shieldCharges === 0 &&
              s.activePower !== 'dominance' &&
              s.activePower !== 'ghost'
            ) {
              const pinchLoss = Math.min(22, Math.max(0, s.mass - 102))
              s.mass -= pinchLoss
              s.shockedTicks = Math.max(s.shockedTicks || 0, 32)
              if (s.isLocal) {
                cb.emitFloatingText(s.x, s.y, '🐚 CONCHA FECHOU!', '#fb7185', 1.1)
              }
            } else if (s.isLocal) {
              cb.emitFloatingText(s.x, s.y, '🛡️ BLOQUEOU A CONCHA!', '#22d3ee', 1.05)
            }
            cb.emitParticles(sh.x, sh.y, '#fb7185', 12, 'crystal')
          } else if (s.isLocal && !sh.pearlAvailable && d < sh.r + headR + 65) {
            // Escaped right as the shell snapped shut after grabbing the pearl!
            cb.onLocalDodgeShell?.(sh.x, sh.y)
          }
        }
      }
    }

    // Precision pearl pickup while open (or >55% open) OR armored bounce when closed
    for (const s of snakes) {
      if (!s.alive || s.isClone || s.isGoldenPinata) continue
      const headR = getSnakeWidthRadius(s.mass)
      if (sh.openRatio >= 0.55 && sh.pearlAvailable) {
        if (Math.hypot(s.x - sh.x, s.y - sh.y) < sh.r * 0.72 + headR * 0.55) {
          sh.pearlAvailable = false
          cb.onStatIncrement?.(s, 'shell_pearl')
          const isGolden = sh.pearlKind === 'golden_pearl'
          const massGain = computeCalibratedMassGain(
            s.mass,
            isGolden ? Math.round(elEff.shellPearlMass * 1.35) : elEff.shellPearlMass,
            1
          )
          const scoreGain = isGolden ? Math.round(elEff.shellPearlScore * 1.4) : elEff.shellPearlScore
          s.mass += massGain
          s.score += scoreGain
          s.maxMass = Math.max(s.maxMass, s.mass)
          s.maxWidthScale = Math.max(s.maxWidthScale, getSnakeWidthScale(s.mass))
          s.gulpWave = 1
          cb.emitShockwave(sh.x, sh.y, 175, isGolden ? '#facc15' : '#2dd4bf', 4)
          cb.emitParticles(sh.x, sh.y, isGolden ? '#facc15' : '#f8fafc', 18, 'star')

          if (sh.pearlKind === 'power_pearl' && sh.powerId && cb.powersEnabled) {
            if (s.isLocal) {
              cb.grantLocalPower?.(sh.powerId)
            } else if (!s.activePower || s.powerTicks <= 0) {
              s.activePower = sh.powerId
              s.powerTicks = 480
            }
          }

          if (s.isLocal) {
            cb.playSfx?.('shell_pearl')
            cb.rechargeLocalTurbo?.(30)
            cb.emitFloatingText(
              sh.x,
              sh.y,
              `🐚 PÉROLA +${Math.round(massGain)} MASSA!`,
              isGolden ? '#facc15' : '#5eead4',
              1.18
            )
            cb.pushToast?.({
              headline: '🐚 Pérola da Concha Coletada!',
              detail: `+${Math.round(massGain)} massa, +${scoreGain} pts — saia antes que feche!`,
              icon: '🐚',
              color: '#2dd4bf',
            })
          }
          // Start closing slightly sooner after pearl is taken to heighten tension!
          if (sh.state === 'open' && sh.stateTicks > 65) {
            sh.stateTicks = 65
          }
          break
        }
      } else if (sh.state === 'closed' && (sh.hitCooldownBySnake[s.id] || 0) <= 0) {
        const bounce = resolveCircularBumperBounce({
          x: s.x,
          y: s.y,
          angle: s.angle,
          centerX: sh.x,
          centerY: sh.y,
          obstacleRadius: sh.r * 0.78,
          headRadius: headR,
        })
        if (bounce.bounced) {
          s.x = bounce.x
          s.y = bounce.y
          s.angle = bounce.angle
          s.targetAngle = bounce.angle
          s.wallBounceTicks = 8
          sh.hitCooldownBySnake[s.id] = 20
          pushSnakePathPoint(s.path, s.x, s.y, s.mass)
          cb.emitParticles(bounce.impactX, bounce.impactY, sh.color, 8, 'crystal')
        }
      }
    }
  }

  // -----------------------------------------------------------------------
  // 9. ABDUCTOR UFOs (Naves Abdutoras recolhem comida e depositam em outra região)
  // -----------------------------------------------------------------------
  const safeAbductorMaxR = Math.max(260, stormRadius - 220)
  for (const ab of abductorEnabled ? state.abductorUfos : []) {
    ab.stateTicks -= 1

    // Animate lifting particles into cargo bay
    for (let li = ab.liftingItems.length - 1; li >= 0; li--) {
      const item = ab.liftingItems[li]
      item.x += (ab.x - item.x) * 0.18
      item.y += (ab.y - item.y) * 0.18
      item.z += 3.8
      if (item.z >= ab.z) {
        ab.liftingItems.splice(li, 1)
      }
    }

    if (ab.state === 'abducting') {
      // Cruise smoothly across arena vacuuming up nearby ground orbs & occasional gem
      ab.angle = normalizeSnakeAngle(ab.angle + Math.sin(frame * 0.02 + ab.phase) * 0.025)
      if (Math.hypot(ab.x, ab.y) > safeAbductorMaxR && Math.hypot(ab.x, ab.y) > 0) {
        const inward = Math.atan2(-ab.y, -ab.x)
        const diff = normalizeSnakeAngle(inward - ab.angle)
        ab.angle = normalizeSnakeAngle(ab.angle + Math.sign(diff) * 0.1)
      }
      ab.x += Math.cos(ab.angle) * ab.speed
      ab.y += Math.sin(ab.angle) * ab.speed

      // Pull orbs inside tractor beam every 10 frames
      if (frame % 10 === 0 && ab.cargoOrbs.length < ab.maxCargo) {
        for (let oi = orbs.length - 1; oi >= 0; oi--) {
          const orb = orbs[oi]
          if (Math.hypot(orb.x - ab.x, orb.y - ab.y) < ab.beamRadius) {
            ab.cargoOrbs.push({ color: orb.color, value: orb.value, r: orb.r })
            ab.liftingItems.push({ x: orb.x, y: orb.y, z: 4, color: orb.color })
            if (orb.isLoot) {
              orbs.splice(oi, 1)
            } else {
              const rp = seededPointInArena(state, safeAbductorMaxR, 80)
              orb.x = rp.x
              orb.y = rp.y
            }
            if (ab.cargoOrbs.length >= ab.maxCargo) break
          }
        }
      }

      // Also abduct up to 1 nearby bonus gem if space remains
      if (frame % 24 === 0 && ab.cargoGems.length < 2 && bonusGems.length > 4) {
        for (let gi = bonusGems.length - 1; gi >= 0; gi--) {
          const g = bonusGems[gi]
          if (Math.hypot(g.x - ab.x, g.y - ab.y) < ab.beamRadius * 0.85) {
            ab.cargoGems.push({
              icon: g.icon,
              label: g.label,
              massValue: g.massValue,
              scoreValue: g.scoreValue,
              multiBonus: g.multiBonus,
            })
            ab.liftingItems.push({ x: g.x, y: g.y, z: 6, color: '#facc15', isGem: true })
            const rp = seededPointInArena(state, safeAbductorMaxR, 140)
            g.x = rp.x
            g.y = rp.y
            break
          }
        }
      }

      if (ab.cargoOrbs.length >= ab.maxCargo || ab.stateTicks <= 0) {
        // Pick a distant region on the opposite side of the arena!
        const oppAngle = Math.atan2(-ab.y, -ab.x) + (nextSeededRandom(state) - 0.5) * 1.4
        const tgtDist = Math.min(safeAbductorMaxR * 0.78, Math.max(360, stormRadius * 0.45))
        ab.targetX = Math.cos(oppAngle) * tgtDist
        ab.targetY = Math.sin(oppAngle) * tgtDist
        ab.state = 'relocating'
        ab.maxStateTicks = 7 * 60
        ab.stateTicks = ab.maxStateTicks
      }
    } else if (ab.state === 'relocating') {
      const dx = ab.targetX - ab.x
      const dy = ab.targetY - ab.y
      const dist = Math.hypot(dx, dy)
      if (dist > 36 && ab.stateTicks > 0) {
        const desired = Math.atan2(dy, dx)
        const diff = normalizeSnakeAngle(desired - ab.angle)
        ab.angle = normalizeSnakeAngle(ab.angle + Math.sign(diff) * Math.min(Math.abs(diff), 0.14))
        ab.x += Math.cos(ab.angle) * 5.8
        ab.y += Math.sin(ab.angle) * 5.8
        if (frame % 6 === 0) {
          cb.emitParticles(ab.x, ab.y, ab.color, 1, 'star')
        }
      } else {
        ab.state = 'depositing'
        ab.maxStateTicks = 2.5 * 60
        ab.stateTicks = ab.maxStateTicks
        ab.dropCooldownTicks = 2
        if (nearCam(ab.x, ab.y, 1300)) cb.playSfx?.('abductor_drop')
        cb.emitShockwave(ab.x, ab.y, 190, ab.color, 3.6)
      }
    } else if (ab.state === 'depositing') {
      ab.dropCooldownTicks -= 1
      const enrichMult = 1 + elEff.abductorBonusPct / 100
      if (ab.dropCooldownTicks <= 0 && (ab.cargoOrbs.length > 0 || ab.cargoGems.length > 0)) {
        ab.dropCooldownTicks = 6
        if (ab.cargoGems.length > 0) {
          const cg = ab.cargoGems.pop()!
          const ang = nextSeededRandom(state) * Math.PI * 2
          const d = 25 + nextSeededRandom(state) * 55
          addGemSafe(
            bonusGems,
            {
              id: cb.allocateWorldId(),
              x: ab.x + Math.cos(ang) * d,
              y: ab.y + Math.sin(ang) * d,
              r: 34,
              icon: cg.icon,
              label: `🛸 +${Math.round(cg.massValue * enrichMult)}`,
              massValue: Math.round(cg.massValue * enrichMult),
              scoreValue: Math.round(cg.scoreValue * enrichMult),
              multiBonus: cg.multiBonus,
              phase: frame * 0.1,
            },
            maxGemsCap + 3
          )
          cb.emitParticles(ab.x, ab.y, '#facc15', 10, 'star')
        }
        const batch = Math.min(3, ab.cargoOrbs.length)
        for (let bi = 0; bi < batch; bi++) {
          const co = ab.cargoOrbs.pop()!
          const ang = nextSeededRandom(state) * Math.PI * 2
          const d = 18 + nextSeededRandom(state) * 78
          addOrbSafe(orbs, {
            id: cb.allocateWorldId(),
            x: ab.x + Math.cos(ang) * d,
            y: ab.y + Math.sin(ang) * d,
            r: Math.min(15, co.r * 1.18),
            color: co.color,
            value: Number((co.value * enrichMult).toFixed(2)),
            isLoot: true,
            phase: frame * 0.09 + bi,
          })
          cb.emitParticles(ab.x + Math.cos(ang) * d, ab.y + Math.sin(ang) * d, ab.color, 2, 'orb')
        }
      }
      if (ab.stateTicks <= 0 || (ab.cargoOrbs.length === 0 && ab.cargoGems.length === 0 && ab.stateTicks < 90)) {
        // Ensure leftover cargo drops cleanly before resuming abduction
        while (ab.cargoOrbs.length > 0) {
          const co = ab.cargoOrbs.pop()!
          const ang = nextSeededRandom(state) * Math.PI * 2
          const d = 20 + nextSeededRandom(state) * 75
          addOrbSafe(orbs, {
            id: cb.allocateWorldId(),
            x: ab.x + Math.cos(ang) * d,
            y: ab.y + Math.sin(ang) * d,
            r: Math.min(15, co.r * 1.15),
            color: co.color,
            value: Number((co.value * enrichMult).toFixed(2)),
            isLoot: true,
            phase: ang,
          })
        }
        ab.state = 'abducting'
        ab.maxCargo = elEff.abductorCapacity
        ab.maxStateTicks = 8 * 60
        ab.stateTicks = ab.maxStateTicks
      }
    }
  }
}

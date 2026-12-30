import {
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  normalizeSnakeBotDifficulty,
  type SnakeBotDifficulty,
} from './types'
import {
  getSnakeCarriedKeyCount,
  type SnakeArenaEventsState,
} from './arenaEvents'
import {
  SNAKE_BASE_SPEED,
  SNAKE_TURBO_SPEED,
  SNAKE_TURN_RATE,
  SpatialHashGrid,
  getSnakeWidthRadius,
  normalizeSnakeAngle,
  stepTurboState,
  type SnakeAcidCloud,
  type SnakeArmoredVault,
  type SnakeBonusGem,
  type SnakeBoostPad,
  type SnakeBossThunderZone,
  type SnakeBumperPillar,
  type SnakeElectricMine,
  type SnakeEntity,
  type SnakeFoodOrb,
  type SnakeFrenzyZone,
  type SnakeHeartLoot,
  type SnakeMegaCore,
  type SnakeMysteryBox,
  type SnakePowerCapsule,
  type SnakePrismSegment,
  type SnakeTrailBomb,
  type Vec2,
} from './physics'

export interface BotAiDifficultyProfile {
  id: SnakeBotDifficulty
  speedMult: number
  turnRateMult: number
  threatScanInterval: number
  replanInterval: number
  lookDistScale: number
  visionConeRad: number
  urgentThreshold: number
  evasionCandidateCount: 3 | 5 | 7
  enableHeadOnSkip: boolean
  huntEnabled: boolean
  huntMinMass: number
  huntRange: number
  huntPriority: number
  huntMinEnergy: number
  turboRushMinEnergy: number
  turboEscapeThreshold: number
  turboRechargeMult: number
  powerSearchPriority: number
  megaCorePriority: number
  orbSearchRadius: number
  respawnMass: number
  powerDurationTicks: number
  freezeRadius: number
}

export const BOT_AI_DIFFICULTY_PROFILES: Record<SnakeBotDifficulty, BotAiDifficultyProfile> = {
  easy: {
    id: 'easy',
    speedMult: 0.76,
    turnRateMult: 0.62,
    threatScanInterval: 18,
    replanInterval: 16,
    lookDistScale: 0.32,
    visionConeRad: 1.05,
    urgentThreshold: 0.56,
    evasionCandidateCount: 3,
    enableHeadOnSkip: false,
    huntEnabled: false,
    huntMinMass: 9999,
    huntRange: 0,
    huntPriority: 0,
    huntMinEnergy: 100,
    turboRushMinEnergy: 999,
    turboEscapeThreshold: 0.96,
    turboRechargeMult: 0.3,
    powerSearchPriority: 95,
    megaCorePriority: 190,
    orbSearchRadius: 320,
    respawnMass: 110,
    powerDurationTicks: 300,
    freezeRadius: 450, // +50% (anterior: 300)
  },
  medium: {
    id: 'medium',
    speedMult: 0.85,
    turnRateMult: 0.74,
    threatScanInterval: 10,
    replanInterval: 10,
    lookDistScale: 0.46,
    visionConeRad: 1.25,
    urgentThreshold: 0.44,
    evasionCandidateCount: 3,
    enableHeadOnSkip: true,
    huntEnabled: true,
    huntMinMass: 550,
    huntRange: 230,
    huntPriority: 80,
    huntMinEnergy: 82,
    turboRushMinEnergy: 78,
    turboEscapeThreshold: 0.8,
    turboRechargeMult: 0.52,
    powerSearchPriority: 180,
    megaCorePriority: 360,
    orbSearchRadius: 380,
    respawnMass: 130,
    powerDurationTicks: 420,
    freezeRadius: 570, // +50% (anterior: 380)
  },
  hard: {
    id: 'hard',
    speedMult: 0.96,
    turnRateMult: 0.9,
    threatScanInterval: 3,
    replanInterval: 7,
    lookDistScale: 0.78,
    visionConeRad: 1.55,
    urgentThreshold: 0.3,
    evasionCandidateCount: 7,
    enableHeadOnSkip: true,
    huntEnabled: true,
    huntMinMass: 240,
    huntRange: 380,
    huntPriority: 220,
    huntMinEnergy: 55,
    turboRushMinEnergy: 52,
    turboEscapeThreshold: 0.58,
    turboRechargeMult: 0.85,
    powerSearchPriority: 360,
    megaCorePriority: 620,
    orbSearchRadius: 440,
    respawnMass: 155,
    powerDurationTicks: 540,
    freezeRadius: 750, // +50% (anterior: 500)
  },
}

export function getBotAiDifficultyProfile(difficulty?: unknown): BotAiDifficultyProfile {
  return BOT_AI_DIFFICULTY_PROFILES[normalizeSnakeBotDifficulty(difficulty)]
}

export interface BotAiState {
  turboEnergy: number
  turboCooldownTicks: number
  continuousSpinTicks: number
  lastTurnSign: number
  lastAngle: number
  anchorX: number
  anchorY: number
  anchorTicks: number
  escapeTicks: number
  escapeAngle: number
  cachedTargetAngle: number
  nextDecisionFrame: number
  nextThreatScanFrame: number
  cachedThreatUrgency: number
  cachedEvasionAngle: number | null
  cachedEvasionWantsTurbo: boolean
  roamSign: number
}

export function createBotAiState(initialAngle = 0, seed = 0): BotAiState {
  return {
    turboEnergy: 100,
    turboCooldownTicks: 0,
    continuousSpinTicks: 0,
    lastTurnSign: 0,
    lastAngle: initialAngle,
    anchorX: 0,
    anchorY: 0,
    anchorTicks: 0,
    escapeTicks: 0,
    escapeAngle: initialAngle,
    cachedTargetAngle: initialAngle,
    nextDecisionFrame: 0,
    nextThreatScanFrame: 0,
    cachedThreatUrgency: 0,
    cachedEvasionAngle: null,
    cachedEvasionWantsTurbo: false,
    roamSign: seed % 2 === 0 ? 1 : -1,
  }
}

export interface SnakeLayoutSnapshot {
  segs: Vec2[]
  r: number
}

export interface StepBotAiParams {
  bot: SnakeEntity
  state: BotAiState
  frame: number
  difficulty?: SnakeBotDifficulty
  worldRadius: number
  stormRadius: number
  allSnakes: SnakeEntity[]
  snakeLayouts: Map<string, SnakeLayoutSnapshot>
  orbGrid: SpatialHashGrid<SnakeFoodOrb>
  nearbyOrbsBuf: SnakeFoodOrb[]
  bonusGems: SnakeBonusGem[]
  powerCapsules: SnakePowerCapsule[]
  mysteryBoxes: SnakeMysteryBox[]
  boostPads: SnakeBoostPad[]
  mines: SnakeElectricMine[]
  megaCores: SnakeMegaCore[]
  frenzyZone: SnakeFrenzyZone | null
  bumperPillars?: SnakeBumperPillar[]
  acidClouds?: SnakeAcidCloud[]
  armoredVaults?: SnakeArmoredVault[]
  trailBombs?: SnakeTrailBomb[]
  prismSegments?: SnakePrismSegment[]
  heartLoots?: SnakeHeartLoot[]
  thunderZones?: SnakeBossThunderZone[]
  arenaEvents?: SnakeArenaEventsState | null
  friendlyFireOff: boolean
  isTurmaMode: boolean
  normalizeTurma: (raw?: string | null) => string
  baseSpeed?: number
  turboSpeed?: number
  turnRate?: number
  turboDrainMultiplier?: number
}

export interface StepBotAiResult {
  targetAngle: number
  isBoosting: boolean
  turboEnergy: number
  turboCooldownTicks: number
}

function isFriendlySnake(
  a: SnakeEntity,
  b: SnakeEntity,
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
 * Evaluates local clearance along a candidate heading angle against enemy segments, mines, and arena boundary.
 * Higher score means safer / more open space.
 */
function scoreHeadingClearance(
  candAngle: number,
  botX: number,
  botY: number,
  headR: number,
  safeBoundary: number,
  threats: Array<{ x: number; y: number; r: number; weight: number }>
): number {
  const probe1 = 115 + headR
  const probe2 = 225 + headR * 1.4
  const cosA = Math.cos(candAngle)
  const sinA = Math.sin(candAngle)
  const p1x = botX + cosA * probe1
  const p1y = botY + sinA * probe1
  const p2x = botX + cosA * probe2
  const p2y = botY + sinA * probe2

  let score = 1000

  const dWall1 = Math.hypot(p1x, p1y)
  const dWall2 = Math.hypot(p2x, p2y)
  if (dWall1 > safeBoundary) score -= (dWall1 - safeBoundary) * 6.5
  if (dWall2 > safeBoundary) score -= (dWall2 - safeBoundary) * 4.2

  for (let i = 0; i < threats.length; i++) {
    const t = threats[i]
    const minClear = headR + t.r + 36
    const d1 = Math.hypot(p1x - t.x, p1y - t.y)
    const d2 = Math.hypot(p2x - t.x, p2y - t.y)
    const dMin = Math.min(d1, d2 * 1.15)
    if (dMin < minClear * 2.2) {
      const penalty = ((minClear * 2.2 - dMin) / minClear) * 320 * t.weight
      score -= penalty
    }
  }

  return score
}

export function stepBotAi(params: StepBotAiParams): StepBotAiResult {
  const {
    bot,
    state,
    frame,
    difficulty = DEFAULT_SNAKE_BOT_DIFFICULTY,
    worldRadius,
    stormRadius,
    allSnakes,
    snakeLayouts,
    orbGrid,
    nearbyOrbsBuf,
    bonusGems,
    powerCapsules,
    mysteryBoxes,
    boostPads,
    mines,
    megaCores,
    frenzyZone,
    bumperPillars = [],
    acidClouds = [],
    armoredVaults = [],
    trailBombs = [],
    prismSegments = [],
    heartLoots = [],
    thunderZones = [],
    arenaEvents = null,
    friendlyFireOff,
    isTurmaMode,
    normalizeTurma,
  } = params

  const profile = getBotAiDifficultyProfile(difficulty)
  const headR = getSnakeWidthRadius(bot.mass)
  const effectiveBoundary = Math.min(worldRadius, stormRadius)
  const safeBoundary = Math.max(220, effectiveBoundary - Math.max(200, headR * 2.4 + 130))

  // 1. Track spin / orbit stagnation so bots NEVER stay trapped circling in place
  const deltaAngle = normalizeSnakeAngle(bot.angle - state.lastAngle)
  state.lastAngle = bot.angle
  const turnSign = deltaAngle > 0.055 ? 1 : deltaAngle < -0.055 ? -1 : 0
  if (turnSign !== 0 && turnSign === state.lastTurnSign) {
    state.continuousSpinTicks += 1
  } else if (turnSign !== 0) {
    state.continuousSpinTicks = 1
    state.lastTurnSign = turnSign
  } else {
    state.continuousSpinTicks = Math.max(0, state.continuousSpinTicks - 2)
  }

  state.anchorTicks += 1
  const anchorDisp = Math.hypot(bot.x - state.anchorX, bot.y - state.anchorY)
  if (anchorDisp > 135) {
    state.anchorX = bot.x
    state.anchorY = bot.y
    state.anchorTicks = 0
  } else if (state.anchorTicks > 85) {
    // Been hovering inside a tiny 135px bubble for ~1.4s -> force breakout
    state.continuousSpinTicks = 40
    state.anchorX = bot.x
    state.anchorY = bot.y
    state.anchorTicks = 0
  }

  if (state.escapeTicks > 0) {
    state.escapeTicks -= 1
  } else if (state.continuousSpinTicks >= 34) {
    // Break orbit: fly straight toward a safe open direction (biased inward if near edge)
    const distFromCenter = Math.hypot(bot.x, bot.y)
    const baseBreakAngle =
      distFromCenter > safeBoundary * 0.68
        ? Math.atan2(-bot.y, -bot.x) + state.roamSign * 0.35
        : bot.angle + state.roamSign * 0.25
    state.escapeAngle = normalizeSnakeAngle(baseBreakAngle)
    state.escapeTicks = 34
    state.continuousSpinTicks = 0
    state.roamSign = state.roamSign === 1 ? -1 : 1
  }

  // 2. Threat Scan (cadence calibrated by difficulty for natural reaction latency)
  const isInvulnerableToSnakes = bot.activePower === 'ghost' || bot.activePower === 'dominance'
  const isShieldedFromMines =
    isInvulnerableToSnakes || bot.shieldCharges > 0

  const effectiveBaseSpeed = params.baseSpeed ?? SNAKE_BASE_SPEED
  const effectiveTurboSpeed = params.turboSpeed ?? SNAKE_TURBO_SPEED
  const effectiveTurnRate = params.turnRate ?? SNAKE_TURN_RATE
  const speedLookScale = Math.max(0.85, Math.min(1.4, effectiveBaseSpeed / SNAKE_BASE_SPEED))
  const baseLookDist = (bot.boost || bot.padBoostTicks > 0 ? 275 : 205) * profile.lookDistScale * speedLookScale
  const lookDist = baseLookDist + headR * 1.25
  const nearbyThreats: Array<{ x: number; y: number; r: number; weight: number }> = []
  let urgentThreatWeight = state.cachedThreatUrgency
  let repulseX = 0
  let repulseY = 0
  const shouldScanThreats = frame >= state.nextThreatScanFrame

  if (shouldScanThreats) {
    state.nextThreatScanFrame = frame + profile.threatScanInterval
    urgentThreatWeight = 0

    if (!isInvulnerableToSnakes) {
      for (let i = 0; i < allSnakes.length; i++) {
        const other = allSnakes[i]
        if (!other.alive || other.id === bot.id || other.isClone) continue
        if (other.activePower === 'ghost') continue
        // Golden Capybara is a ram-to-defeat piñata boss, never a lethal threat to other bots
        // (except bots softly evade its active Siphon or charging Seismic Pulse!)
        if (other.isGoldenPinata) {
          const isSiphonDanger =
            other.bossSkill === 'siphon' &&
            (other.bossSkillPhase === 'active' || other.bossSkillPhase === 'telegraph')
          const bossDangerR =
            other.bossSkill === 'seismic_pulse' && other.bossSkillPhase === 'telegraph'
              ? 430
              : isSiphonDanger
                ? 576
                : 0
          if (bossDangerR > 0) {
            let refX = other.x
            let refY = other.y
            let bd = Math.hypot(refX - bot.x, refY - bot.y)
            if (isSiphonDanger) {
              const bossSegs = snakeLayouts.get(other.id)?.segs
              if (bossSegs && bossSegs.length > 0) {
                const bStep = bossSegs.length > 30 ? 3 : 2
                for (let bsi = 0; bsi < bossSegs.length; bsi += bStep) {
                  const bSeg = bossSegs[bsi]
                  const dSeg = Math.hypot(bSeg.x - bot.x, bSeg.y - bot.y)
                  if (dSeg < bd) {
                    bd = dSeg
                    refX = bSeg.x
                    refY = bSeg.y
                  }
                }
              }
            }
            if (bd > 0.001 && bd < bossDangerR) {
              const bw = (1 - bd / bossDangerR) * 1.35
              nearbyThreats.push({ x: refX, y: refY, r: bossDangerR * 0.55, weight: 1.0 })
              if (bw > urgentThreatWeight) urgentThreatWeight = bw
              repulseX -= ((refX - bot.x) / bd) * bw
              repulseY -= ((refY - bot.y) / bd) * bw
            }
          }
          continue
        }
        if (isFriendlySnake(bot, other, friendlyFireOff, isTurmaMode, normalizeTurma)) continue

        const layout = snakeLayouts.get(other.id)
        const otherR = layout ? layout.r : getSnakeWidthRadius(other.mass)
        const segs = layout ? layout.segs : [{ x: other.x, y: other.y }]

        // Fast bounding sphere reject
        const maxExtent = segs.length * otherR * 0.62 + lookDist + 160
        if (Math.hypot(bot.x - other.x, bot.y - other.y) > maxExtent) continue

        // Check head + sampled body segments
        const step = segs.length > 80 ? 3 : 2
        for (let si = 0; si < segs.length; si += step) {
          const seg = segs[si]
          const dx = seg.x - bot.x
          const dy = seg.y - bot.y
          const d = Math.hypot(dx, dy)
          const dangerRange = lookDist + otherR + headR
          if (d > dangerRange || d < 0.001) continue

          // Skip head if we're clearly bigger and can crush them head-on
          if (
            profile.enableHeadOnSkip &&
            si === 0 &&
            bot.mass > other.mass * 1.25 &&
            other.shieldCharges === 0 &&
            other.activePower !== 'dominance'
          ) {
            continue
          }

          const relAngle = Math.abs(normalizeSnakeAngle(Math.atan2(dy, dx) - bot.angle))
          const isAhead = relAngle < profile.visionConeRad
          const isTooClose = d < headR + otherR + 58 * profile.lookDistScale
          if (!isAhead && !isTooClose) continue

          const closeness = Math.max(0, 1 - d / dangerRange)
          const forwardBias = isAhead ? 1.35 - relAngle * 0.45 : 0.7
          const w = closeness * forwardBias * (si === 0 ? 1.25 : 1.0)
          nearbyThreats.push({ x: seg.x, y: seg.y, r: otherR, weight: si === 0 ? 1.3 : 1.0 })

          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
    }

    // Electric mine threats (unless shielded/ghost/dominance)
    if (!isShieldedFromMines) {
      const mineDangerR = Math.max(145, 165 * profile.lookDistScale) + headR
      for (let i = 0; i < mines.length; i++) {
        const m = mines[i]
        const dx = m.x - bot.x
        const dy = m.y - bot.y
        const d = Math.hypot(dx, dy)
        if (d > mineDangerR || d < 0.001) continue
        const relAngle = Math.abs(normalizeSnakeAngle(Math.atan2(dy, dx) - bot.angle))
        if (relAngle < 1.35 || d < headR + m.r + 48) {
          const w = (1 - d / mineDangerR) * 1.25
          nearbyThreats.push({ x: m.x, y: m.y, r: m.r + 12, weight: 1.1 })
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
    }

    // Enemy trail bombs & prism wall segments
    if (!isInvulnerableToSnakes) {
      const bombDangerR = 160 * profile.lookDistScale + headR
      for (let i = 0; i < trailBombs.length; i++) {
        const b = trailBombs[i]
        if (b.ownerId === bot.id) continue
        if (friendlyFireOff && bot.team && b.ownerTeam && bot.team === b.ownerTeam) continue
        if (isTurmaMode && bot.turma && b.ownerTurma && normalizeTurma(bot.turma) === normalizeTurma(b.ownerTurma)) continue
        const dx = b.x - bot.x
        const dy = b.y - bot.y
        const d = Math.hypot(dx, dy)
        if (d < bombDangerR && d > 0.001) {
          const w = (1 - d / bombDangerR) * 1.2
          nearbyThreats.push({ x: b.x, y: b.y, r: b.r + 14, weight: 1.2 })
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
      const prismDangerR = 180 * profile.lookDistScale + headR
      for (let i = 0; i < prismSegments.length; i += 2) {
        const ps = prismSegments[i]
        if (ps.ownerId === bot.id) continue
        if (friendlyFireOff && bot.team && ps.ownerTeam && bot.team === ps.ownerTeam) continue
        if (isTurmaMode && bot.turma && ps.ownerTurma && normalizeTurma(bot.turma) === normalizeTurma(ps.ownerTurma)) continue
        const dx = ps.x - bot.x
        const dy = ps.y - bot.y
        const d = Math.hypot(dx, dy)
        if (d < prismDangerR && d > 0.001) {
          const w = (1 - d / prismDangerR) * 1.25
          nearbyThreats.push({ x: ps.x, y: ps.y, r: ps.r + 12, weight: 1.2 })
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
    }

    // Acid clouds (avoid unless shielded/dominance/ghost)
    if (!isShieldedFromMines) {
      for (let i = 0; i < acidClouds.length; i++) {
        const ac = acidClouds[i]
        const dx = ac.x - bot.x
        const dy = ac.y - bot.y
        const d = Math.hypot(dx, dy)
        if (d < ac.r + headR + 60 * profile.lookDistScale && d > 0.001) {
          const w = 0.65
          nearbyThreats.push({ x: ac.x, y: ac.y, r: ac.r, weight: 0.7 })
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
    }

    // Boss Thunder Vortex Ground Zones (evade incoming lightning strikes!)
    if (!bot.isGoldenPinata && !isInvulnerableToSnakes && thunderZones.length > 0) {
      for (let i = 0; i < thunderZones.length; i++) {
        const tz = thunderZones[i]
        if (tz.ttlTicks <= 0) continue
        const dx = tz.x - bot.x
        const dy = tz.y - bot.y
        const d = Math.hypot(dx, dy)
        const dangerR = tz.r + headR + 48
        if (d < dangerR && d > 0.001) {
          const w = (1 - d / dangerR) * 1.55
          nearbyThreats.push({ x: tz.x, y: tz.y, r: tz.r + 16, weight: 1.3 })
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
    }

    // Meteor strikes & Gem Train locomotive evasion
    if (arenaEvents && !bot.isGoldenPinata && !isInvulnerableToSnakes) {
      for (let i = 0; i < arenaEvents.meteorStrikes.length; i++) {
        const ms = arenaEvents.meteorStrikes[i]
        const isImminent = ms.phase === 'falling' || ms.ticks < 45
        if (!isImminent) continue
        const dx = ms.x - bot.x
        const dy = ms.y - bot.y
        const d = Math.hypot(dx, dy)
        const dangerR = ms.r + headR + 36
        if (d < dangerR && d > 0.001) {
          const w = (1 - d / dangerR) * 1.45
          nearbyThreats.push({ x: ms.x, y: ms.y, r: ms.r, weight: 1.2 })
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
      for (let i = 0; i < arenaEvents.gemTrains.length; i++) {
        const tr = arenaEvents.gemTrains[i]
        if (tr.phase !== 'running') continue
        const dx = tr.headX - bot.x
        const dy = tr.headY - bot.y
        const d = Math.hypot(dx, dy)
        const dangerR = 135 + headR
        if (d < dangerR && d > 0.001) {
          const w = (1 - d / dangerR) * 1.2
          nearbyThreats.push({ x: tr.headX, y: tr.headY, r: 44, weight: 1.0 })
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
    }

    // Golden Piñata fugitive bot behavior: flee aggressively from nearby snakes!
    if (bot.isGoldenPinata) {
      for (let i = 0; i < allSnakes.length; i++) {
        const s = allSnakes[i]
        if (!s.alive || s.id === bot.id || s.isClone) continue
        const dx = s.x - bot.x
        const dy = s.y - bot.y
        const d = Math.hypot(dx, dy)
        if (d < 480 && d > 0.001) {
          const w = (1 - d / 480) * 1.85
          if (w > urgentThreatWeight) urgentThreatWeight = w
          repulseX -= (dx / d) * w
          repulseY -= (dy / d) * w
        }
      }
    }

    state.cachedThreatUrgency = urgentThreatWeight
    if (urgentThreatWeight > profile.urgentThreshold) {
      const awayAngle =
        Math.hypot(repulseX, repulseY) > 0.01 ? Math.atan2(repulseY, repulseX) : bot.angle + Math.PI * 0.5
      const candidates =
        profile.evasionCandidateCount === 3
          ? [awayAngle, bot.angle - 0.75, bot.angle + 0.75]
          : profile.evasionCandidateCount === 5
            ? [awayAngle, bot.angle - 0.85, bot.angle + 0.85, bot.angle - 1.45, bot.angle + 1.45]
            : [
                awayAngle,
                bot.angle - 0.85,
                bot.angle + 0.85,
                bot.angle - 1.45,
                bot.angle + 1.45,
                bot.angle - 0.4,
                bot.angle + 0.4,
              ]
      let bestAngle = awayAngle
      let bestScore = -Infinity
      for (let ci = 0; ci < candidates.length; ci++) {
        const ca = normalizeSnakeAngle(candidates[ci])
        const sScore = scoreHeadingClearance(ca, bot.x, bot.y, headR, safeBoundary, nearbyThreats)
        const turnCost = Math.abs(normalizeSnakeAngle(ca - bot.angle)) * 45
        const total = sScore - turnCost
        if (total > bestScore) {
          bestScore = total
          bestAngle = ca
        }
      }
      state.cachedEvasionAngle = bestAngle
      state.cachedEvasionWantsTurbo = bot.isGoldenPinata
        ? urgentThreatWeight > 0.42 && state.turboEnergy > 24
        : urgentThreatWeight > profile.turboEscapeThreshold && state.turboEnergy > 18
    } else {
      state.cachedEvasionAngle = null
      state.cachedEvasionWantsTurbo = false
    }
  }

  // 3. Determine Final Desired Angle & Turbo Intent
  let targetAngle = state.cachedTargetAngle
  let wantsTurbo = false

  const distCenter = Math.hypot(bot.x, bot.y)
  const nearWall = distCenter > safeBoundary

  if (nearWall) {
    // Smooth inward deflection from boundary or closing storm
    const inward = Math.atan2(-bot.y, -bot.x)
    const diffIn = normalizeSnakeAngle(inward - bot.angle)
    // Pick gentler turn toward interior if still well inside absolute boundary
    if (distCenter > effectiveBoundary - headR - 90) {
      targetAngle = inward
      wantsTurbo = distCenter > effectiveBoundary - 140 && state.turboEnergy > 15 && profile.id !== 'easy'
    } else {
      targetAngle = normalizeSnakeAngle(bot.angle + Math.sign(diffIn || 1) * Math.min(Math.abs(diffIn), 1.35))
    }
    state.cachedTargetAngle = targetAngle
  } else if (urgentThreatWeight > profile.urgentThreshold && state.cachedEvasionAngle !== null) {
    targetAngle = state.cachedEvasionAngle
    state.cachedTargetAngle = targetAngle
    wantsTurbo = state.cachedEvasionWantsTurbo && state.turboEnergy > 14
  } else if (
    bot.isGoldenPinata &&
    bot.bossSkill === 'meteor_dash' &&
    (bot.bossSkillPhase === 'telegraph' || bot.bossSkillPhase === 'active') &&
    bot.bossDashAngle !== undefined
  ) {
    targetAngle = bot.bossDashAngle
    state.cachedTargetAngle = targetAngle
    wantsTurbo = bot.bossSkillPhase === 'active'
  } else if (state.escapeTicks > 0) {
    targetAngle = state.escapeAngle
    state.cachedTargetAngle = targetAngle
  } else {
    // 4. Tactical Target Selection (refresh per difficulty interval)
    const shouldReplan =
      frame >= state.nextDecisionFrame ||
      Math.abs(normalizeSnakeAngle(state.cachedTargetAngle - bot.angle)) > 2.4

    const currentSpeed = (bot.boost ? effectiveTurboSpeed : effectiveBaseSpeed) * profile.speedMult
    const turnRadius = currentSpeed / (effectiveTurnRate * profile.turnRateMult)

    if (shouldReplan) {
      state.nextDecisionFrame = frame + profile.replanInterval

      let bestScore = -Infinity
      let bestTargetAngle: number | null = null
      let bestIsHighValueRush = false

      const considerTarget = (
        tx: number,
        ty: number,
        baseValue: number,
        maxRange: number,
        highValueRush = false
      ) => {
        if (Math.hypot(tx, ty) > safeBoundary + 40) return
        const dx = tx - bot.x
        const dy = ty - bot.y
        const d = Math.hypot(dx, dy)
        if (d > maxRange || d < 4) return

        const ang = Math.atan2(dy, dx)
        const rel = Math.abs(normalizeSnakeAngle(ang - bot.angle))

        // CRITICAL ANTI-ORBIT FILTER: Skip targets inside turning blind spot!
        if (d < turnRadius * 2.15 && rel > 0.95) return

        // Avoid steering straight through nearby threats for food
        if (nearbyThreats.length > 0) {
          for (let ti = 0; ti < nearbyThreats.length; ti++) {
            const thr = nearbyThreats[ti]
            const tAng = Math.atan2(thr.y - bot.y, thr.x - bot.x)
            const tDist = Math.hypot(thr.x - bot.x, thr.y - bot.y)
            if (tDist < d + 40 && Math.abs(normalizeSnakeAngle(ang - tAng)) < 0.45) {
              return
            }
          }
        }

        const turnPenalty = rel * 105
        const score = (baseValue * 100) / (d + 75 + turnPenalty)
        if (score > bestScore) {
          bestScore = score
          bestTargetAngle = ang
          bestIsHighValueRush = highValueRush && d < 390 && rel < 0.65
        }
      }

      // Mega Cores (+60 mass & full turbo!) — Boss also hunts these eagerly to grow & evolve armor!
      for (let i = 0; i < megaCores.length; i++) {
        const mc = megaCores[i]
        considerTarget(
          mc.x,
          mc.y,
          bot.isGoldenPinata ? 920 : profile.megaCorePriority,
          bot.isGoldenPinata ? 1150 : 950,
          bot.isGoldenPinata || profile.id !== 'easy'
        )
      }

      // Snake Hearts (concentrated mass from fallen giants)
      for (let i = 0; i < heartLoots.length; i++) {
        const hl = heartLoots[i]
        considerTarget(
          hl.x,
          hl.y,
          bot.isGoldenPinata ? 860 : profile.id === 'easy' ? 340 : 680,
          900,
          bot.isGoldenPinata || profile.id !== 'easy'
        )
      }

      // Armored Vaults (hit to break for jackpot!)
      for (let i = 0; i < armoredVaults.length; i++) {
        const av = armoredVaults[i]
        considerTarget(av.x, av.y, profile.id === 'easy' ? 240 : 490, 740, profile.id === 'hard')
      }

      // Golden Piñata boss target
      for (let i = 0; i < allSnakes.length; i++) {
        const s = allSnakes[i]
        if (s.alive && s.isGoldenPinata && s.id !== bot.id) {
          considerTarget(s.x, s.y, profile.id === 'easy' ? 320 : 640, 880, profile.id === 'hard')
        }
      }

      // Arena Events Objectives (Cosmic Keys, Chamber, Butterflies, Train Caboose, UFOs)
      if (arenaEvents && !bot.isGoldenPinata) {
        const carriedKeys = getSnakeCarriedKeyCount(bot.id, arenaEvents)
        if (carriedKeys > 0 && arenaEvents.cosmicChamber.state === 'locked') {
          considerTarget(
            arenaEvents.cosmicChamber.x,
            arenaEvents.cosmicChamber.y,
            980,
            2400,
            profile.id !== 'easy'
          )
        } else if (arenaEvents.cosmicChamber.state === 'open') {
          considerTarget(arenaEvents.cosmicChamber.x, arenaEvents.cosmicChamber.y, 760, 1250, true)
        }

        for (let i = 0; i < arenaEvents.cosmicKeys.length; i++) {
          const key = arenaEvents.cosmicKeys[i]
          if (key.state === 'on_ground' && key.pickupCooldownTicks === 0) {
            considerTarget(key.x, key.y, 780, 1100, profile.id !== 'easy')
          }
        }

        for (let i = 0; i < arenaEvents.butterflies.length; i++) {
          const bf = arenaEvents.butterflies[i]
          considerTarget(bf.x, bf.y, profile.id === 'easy' ? 280 : 540, 680, state.turboEnergy > 45)
        }

        for (let i = 0; i < arenaEvents.gemTrains.length; i++) {
          const tr = arenaEvents.gemTrains[i]
          if (tr.phase === 'running' && tr.cars.length > 0) {
            const tailCar = tr.cars[tr.cars.length - 1]
            considerTarget(tailCar.x, tailCar.y, 580, 920, profile.id !== 'easy')
          }
        }

        if (profile.id !== 'easy' && state.turboEnergy > 48) {
          for (let i = 0; i < arenaEvents.ufoShips.length; i++) {
            const ufo = arenaEvents.ufoShips[i]
            considerTarget(ufo.x, ufo.y, 560, 780, true)
          }
        }

        // Open Mystery Shells (rush pearl when open, step clear when closing!)
        for (let i = 0; i < (arenaEvents.mysteryShells || []).length; i++) {
          const sh = arenaEvents.mysteryShells[i]
          if (sh.openRatio >= 0.65 && sh.pearlAvailable && sh.state !== 'closing') {
            considerTarget(sh.x, sh.y, profile.id === 'easy' ? 420 : 760, 920, profile.id !== 'easy')
          } else if (sh.state === 'closing' || (sh.state === 'open' && !sh.pearlAvailable)) {
            const dShell = Math.hypot(sh.x - bot.x, sh.y - bot.y)
            if (dShell < sh.r + headR + 55) {
              nearbyThreats.push({ x: sh.x, y: sh.y, r: sh.r + 16, weight: 1.3 })
            }
          }
        }

        // Abductor UFO Drop Zones
        for (let i = 0; i < (arenaEvents.abductorUfos || []).length; i++) {
          const ab = arenaEvents.abductorUfos[i]
          if (ab.state === 'depositing') {
            considerTarget(ab.x, ab.y, 520, 820, false)
          }
        }
      }

      // Bumper Pillars slight nudge to avoid getting stuck straight on
      for (let i = 0; i < bumperPillars.length; i++) {
        const bp = bumperPillars[i]
        if (Math.hypot(bp.x - bot.x, bp.y - bot.y) < bp.r + headR + 40) {
          nearbyThreats.push({ x: bp.x, y: bp.y, r: bp.r, weight: 0.4 })
        }
      }

      // Power Capsules (only when bot has no active power)
      if (!bot.activePower || bot.powerTicks <= 0) {
        for (let i = 0; i < powerCapsules.length; i++) {
          const cap = powerCapsules[i]
          considerTarget(cap.x, cap.y, profile.powerSearchPriority, 680, profile.id === 'hard')
        }
      }

      // Mystery Boxes
      for (let i = 0; i < mysteryBoxes.length; i++) {
        const mb = mysteryBoxes[i]
        considerTarget(mb.x, mb.y, profile.id === 'easy' ? 190 : 380, 620, profile.id === 'hard')
      }

      // Bonus Gems
      for (let i = 0; i < bonusGems.length; i++) {
        const g = bonusGems[i]
        considerTarget(
          g.x,
          g.y,
          140 + g.massValue * (profile.id === 'easy' ? 4 : 7),
          profile.id === 'easy' ? 520 : 740,
          profile.id === 'hard' && g.massValue >= 28
        )
      }

      // Electric Mines as bonus food when shielded/dominance/ghost!
      if (isShieldedFromMines) {
        for (let i = 0; i < mines.length; i++) {
          const m = mines[i]
          considerTarget(m.x, m.y, 340, 420, false)
        }
      }

      // Boost Pads if roughly ahead
      if (bot.padBoostTicks === 0 && profile.id !== 'easy') {
        for (let i = 0; i < boostPads.length; i++) {
          const bp = boostPads[i]
          const rel = Math.abs(normalizeSnakeAngle(Math.atan2(bp.y - bot.y, bp.x - bot.x) - bot.angle))
          if (rel < 0.7) {
            considerTarget(bp.x, bp.y, 210, 360, false)
          }
        }
      }

      // Orbs & Dead-Snake Loot Piles (uniformly sampled across grid results!)
      const searchR =
        bot.activePower === 'magnet' ||
        bot.activePower === 'black_hole'
          ? profile.orbSearchRadius + 120
          : profile.orbSearchRadius
      const nearOrbs = orbGrid.queryRadius(bot.x, bot.y, searchR, nearbyOrbsBuf)
      if (nearOrbs.length > 0) {
        const stride = Math.max(1, Math.floor(nearOrbs.length / 40))
        for (let k = 0; k < nearOrbs.length; k += stride) {
          const orb = nearOrbs[k]
          const inFrenzy =
            frenzyZone && Math.hypot(orb.x - frenzyZone.x, orb.y - frenzyZone.y) < frenzyZone.r
          const mult = inFrenzy ? 1.35 : 1
          if (orb.isLoot) {
            considerTarget(
              orb.x,
              orb.y,
              (190 + orb.value * 11) * mult,
              searchR,
              profile.id === 'hard'
            )
          } else {
            considerTarget(orb.x, orb.y, (48 + orb.value * 9) * mult, searchR, false)
          }
        }
      }

      // Tactical Cut-off / Hunt Enemy Snake (calibrated by difficulty!)
      if (
        profile.huntEnabled &&
        bot.mass >= profile.huntMinMass &&
        state.turboEnergy > profile.huntMinEnergy &&
        !bot.isGoldenPinata
      ) {
        for (let i = 0; i < allSnakes.length; i++) {
          const prey = allSnakes[i]
          if (!prey.alive || prey.id === bot.id || prey.isClone) continue
          if (
            prey.activePower === 'ghost' ||
            prey.activePower === 'dominance' ||
            prey.activePower === 'stealth_cloak' ||
            prey.shieldCharges > 0
          ) {
            continue
          }
          if (isFriendlySnake(bot, prey, friendlyFireOff, isTurmaMode, normalizeTurma)) continue

          const dPrey = Math.hypot(prey.x - bot.x, prey.y - bot.y)
          if (dPrey < 120 || dPrey > profile.huntRange) continue

          const leadDist = Math.min(185, dPrey * 0.45)
          const interceptX = prey.x + Math.cos(prey.angle) * leadDist
          const interceptY = prey.y + Math.sin(prey.angle) * leadDist
          const relToIntercept = Math.abs(
            normalizeSnakeAngle(Math.atan2(interceptY - bot.y, interceptX - bot.x) - bot.angle)
          )
          if (relToIntercept < 0.72) {
            considerTarget(
              interceptX,
              interceptY,
              profile.huntPriority,
              profile.huntRange + 20,
              profile.id === 'hard'
            )
          }
        }
      }

      if (bestTargetAngle !== null) {
        targetAngle = bestTargetAngle
        wantsTurbo = bestIsHighValueRush && state.turboEnergy > profile.turboRushMinEnergy
      } else {
        // Patrol smoothly toward Frenzy Zone or gentle forward weave (never tight circle!)
        if (frenzyZone && Math.hypot(frenzyZone.x, frenzyZone.y) < safeBoundary - 120) {
          const dFrenzy = Math.hypot(frenzyZone.x - bot.x, frenzyZone.y - bot.y)
          if (dFrenzy > frenzyZone.r * 0.75) {
            const frenzyAng = Math.atan2(frenzyZone.y - bot.y, frenzyZone.x - bot.x)
            const diff = normalizeSnakeAngle(frenzyAng - bot.angle)
            targetAngle = normalizeSnakeAngle(bot.angle + Math.sign(diff || 1) * Math.min(Math.abs(diff), 0.55))
          } else {
            targetAngle = normalizeSnakeAngle(bot.angle + Math.sin(frame * 0.025 + bot.blinkSeed) * 0.22)
          }
        } else {
          targetAngle = normalizeSnakeAngle(bot.angle + Math.sin(frame * 0.025 + bot.blinkSeed) * 0.22)
        }
      }

      state.cachedTargetAngle = targetAngle
    } else {
      targetAngle = state.cachedTargetAngle
    }
  }

  // 5. Step Bot Turbo State (fair parity with player turbo drain/cooldown)
  const turboRes = stepTurboState({
    turboRequested: wantsTurbo && state.turboCooldownTicks === 0,
    energy: state.turboEnergy,
    cooldownTicks: state.turboCooldownTicks,
    infiniteTurbo: bot.activePower === 'turbo' || bot.activePower === 'lightning_dash',
    padBoostTicks: bot.padBoostTicks,
    drainMultiplier: params.turboDrainMultiplier,
  })
  state.turboEnergy = turboRes.energy
  state.turboCooldownTicks = turboRes.cooldownTicks

  return {
    targetAngle,
    isBoosting: turboRes.isBoosting,
    turboEnergy: turboRes.energy,
    turboCooldownTicks: turboRes.cooldownTicks,
  }
}

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  SNAKE_BASE_SPEED,
  SNAKE_PAD_BOOST_SPEED,
  SNAKE_SPEED_BOUNDS,
  SNAKE_SPEED_PRESETS,
  SNAKE_TURBO_SPEED,
  SNAKE_TURN_RATE,
  TURBO_DRAIN_PER_FRAME,
  createDefaultSnakeMovementSpeeds,
  normalizeSnakeMovementSpeeds,
  resolveSnakeMovementPhysics,
  stepTurboState,
} from '../lib/impacto-play/snake/physics.ts'
import {
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('createDefaultSnakeMovementSpeeds e playConfig iniciam zerados e preservam valores originais', () => {
  const defaults = createDefaultSnakeMovementSpeeds()
  assert.deepEqual(defaults, {
    normalSpeedPct: 0,
    turboSpeedPct: 0,
    boostPadSpeedPct: 0,
    turnRatePct: 0,
    turboDrainPct: 0,
  })

  const cfg = createDefaultImpactoPlayConfig()
  assert.deepEqual(cfg.rules.snakeMovementSpeeds, defaults)

  const physics = resolveSnakeMovementPhysics(cfg.rules.snakeMovementSpeeds)
  assert.equal(physics.baseSpeed, SNAKE_BASE_SPEED)
  assert.equal(physics.turboSpeed, SNAKE_TURBO_SPEED)
  assert.equal(physics.padBoostSpeed, SNAKE_PAD_BOOST_SPEED)
  assert.equal(physics.turnRate, SNAKE_TURN_RATE)
  assert.equal(physics.turboDrainMultiplier, 1)
  assert.equal(physics.turboFlooredToBase, false)
  assert.equal(physics.padFlooredToTurbo, false)
})

test('normalizeSnakeMovementSpeeds e normalizeImpactoPlayConfig aplicam clamping seguro e retrocompatibilidade', () => {
  const clamped = normalizeSnakeMovementSpeeds({
    normalSpeedPct: 999,
    turboSpeedPct: -999,
    boostPadSpeedPct: 45.4,
    turnRatePct: -100,
    turboDrainPct: 'invalid',
  })

  assert.equal(clamped.normalSpeedPct, SNAKE_SPEED_BOUNDS.normalSpeedPct.max)
  assert.equal(clamped.turboSpeedPct, SNAKE_SPEED_BOUNDS.turboSpeedPct.min)
  assert.equal(clamped.boostPadSpeedPct, 45)
  assert.equal(clamped.turnRatePct, SNAKE_SPEED_BOUNDS.turnRatePct.min)
  assert.equal(clamped.turboDrainPct, 0)

  // Legacy config missing snakeMovementSpeeds
  const legacyCfg = normalizeImpactoPlayConfig({ xpAdjustPct: 10 })
  assert.deepEqual(legacyCfg.rules.snakeMovementSpeeds, createDefaultSnakeMovementSpeeds())

  // Public summary exposes snakeMovementSpeeds
  const customCfg = normalizeImpactoPlayConfig({
    rules: {
      snakeMovementSpeeds: {
        normalSpeedPct: 25,
        turboSpeedPct: 50,
        boostPadSpeedPct: 30,
        turnRatePct: 15,
        turboDrainPct: -20,
      },
    },
  })
  const summary = buildPublicPlayConfigSummary(customCfg, false)
  assert.deepEqual(summary.rules.snakeMovementSpeeds, {
    normalSpeedPct: 25,
    turboSpeedPct: 50,
    boostPadSpeedPct: 30,
    turnRatePct: 15,
    turboDrainPct: -20,
  })
})

test('resolveSnakeMovementPhysics garante hierarquia normal <= turbo <= esteira e presets validos', () => {
  // Normal +100% (4.33125) > Turbo -50% (1.949) => turbo floored to baseSpeed
  const inverted = resolveSnakeMovementPhysics({
    normalSpeedPct: 100,
    turboSpeedPct: -50,
    boostPadSpeedPct: -50,
  })
  assert.equal(inverted.turboFlooredToBase, true)
  assert.equal(inverted.padFlooredToTurbo, true)
  assert.equal(inverted.turboSpeed, inverted.baseSpeed)
  assert.equal(inverted.padBoostSpeed, inverted.turboSpeed)

  // All presets stay within bounds and never trigger unintended speed inversions
  for (const preset of SNAKE_SPEED_PRESETS) {
    const normalized = normalizeSnakeMovementSpeeds(preset.values)
    assert.deepEqual(normalized, preset.values, `Preset ${preset.id} deve estar dentro dos limites`)
    const p = resolveSnakeMovementPhysics(preset.values)
    assert.ok(p.baseSpeed <= p.turboSpeed && p.turboSpeed <= p.padBoostSpeed)
  }
})

test('stepTurboState respeita drainMultiplier configuravel sem quebrar comportamento padrao', () => {
  const normalDrain = stepTurboState({
    turboRequested: true,
    energy: 100,
    cooldownTicks: 0,
    infiniteTurbo: false,
    padBoostTicks: 0,
  })
  assert.equal(normalDrain.energy, 100 - TURBO_DRAIN_PER_FRAME)

  const halfDrain = stepTurboState({
    turboRequested: true,
    energy: 100,
    cooldownTicks: 0,
    infiniteTurbo: false,
    padBoostTicks: 0,
    drainMultiplier: 0.5,
  })
  assert.equal(halfDrain.energy, 100 - TURBO_DRAIN_PER_FRAME * 0.5)
})

test('UI de configuracoes, API e SnakeArenaClient estao conectados ponta a ponta', () => {
  const rulesTab = readRepo('components/impacto-play/admin/RulesAndModesTab.tsx')
  const speedSection = readRepo('components/impacto-play/admin/SnakeMovementSpeedSection.tsx')
  const joinApi = readRepo('app/api/impacto-play/snake/rooms/join/route.ts')
  const configApi = readRepo('app/api/impacto-play/config/route.ts')
  const matchPage = readRepo('app/impacto-play/snake/[matchId]/page.tsx')
  const arenaClient = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  const botAi = readRepo('lib/impacto-play/snake/botAi.ts')

  assert.ok(rulesTab.includes('<SnakeMovementSpeedSection'))
  assert.ok(rulesTab.includes('snakeMovementSpeeds'))
  assert.ok(speedSection.includes('SNAKE_SPEED_PRESETS'))
  assert.ok(speedSection.includes('resolveSnakeMovementPhysics'))
  assert.ok(joinApi.includes('movementSpeeds: cfg.rules.snakeMovementSpeeds'))
  assert.ok(configApi.includes('snakeMovementSpeeds'))
  assert.ok(matchPage.includes('movementSpeeds?:'))
  assert.ok(arenaClient.includes('resolveSnakeMovementPhysics'))
  assert.ok(arenaClient.includes('movementPhysics.baseSpeed'))
  assert.ok(arenaClient.includes('movementPhysics.turboSpeed'))
  assert.ok(arenaClient.includes('movementPhysics.padBoostSpeed'))
  assert.ok(arenaClient.includes('movementPhysics.turnRate'))
  assert.ok(arenaClient.includes('movementPhysics.turboDrainMultiplier'))
  assert.ok(botAi.includes('params.turboDrainMultiplier'))
})

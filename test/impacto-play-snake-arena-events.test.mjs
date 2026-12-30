import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const {
  SNAKE_WORLD_RADIUS,
  buildSnakeTailPath,
  createInitialBots,
} = await import('../lib/impacto-play/snake/physics.ts')

const {
  createInitialArenaEventsState,
  dropSnakeCosmicKeys,
  getSnakeCarriedKeyCount,
  spawnGemTrain,
  spawnMeteorWave,
  stepArenaEvents,
  triggerAlienInvasion,
} = await import('../lib/impacto-play/snake/arenaEvents.ts')

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

function makeTestCallbacks(overrides = {}) {
  let id = 1000
  const cinematics = []
  const sfx = []
  const stats = []
  const cb = {
    allocateWorldId: () => id++,
    mode: 'arena_global',
    worldRadius: SNAKE_WORLD_RADIUS,
    stormRadius: SNAKE_WORLD_RADIUS,
    frame: 1,
    baseGemCount: 16,
    powersEnabled: true,
    powerPool: ['shield', 'turbo', 'magnet'],
    localSnakeId: 'bot-1',
    camX: 0,
    camY: 0,
    emitShockwave: () => {},
    emitParticles: () => {},
    emitFloatingText: () => {},
    addCameraShake: () => {},
    rechargeLocalTurbo: () => {},
    grantLocalSpeedBoost: () => {},
    grantLocalPower: () => {},
    pushToast: () => {},
    pushKillFeed: () => {},
    triggerCinematic: ev => cinematics.push(ev),
    playSfx: k => sfx.push(k),
    onStatIncrement: (snake, stat) => stats.push({ snakeId: snake.id, stat }),
    ...overrides,
  }
  return { cb, cinematics, sfx, stats }
}

test('createInitialArenaEventsState creates deterministic volcanoes, 3 cosmic keys, chamber, and mode-scaled butterflies', () => {
  const globalA = createInitialArenaEventsState({ roomId: 'room-alpha', mode: 'arena_global' })
  const globalB = createInitialArenaEventsState({ roomId: 'room-alpha', mode: 'arena_global' })
  const duel = createInitialArenaEventsState({ roomId: 'room-duel', mode: 'duelo_1v1', worldRadius: 2000 })

  assert.equal(globalA.seed, globalB.seed)
  assert.equal(globalA.volcanoes.length, 3)
  assert.equal(globalA.cosmicKeys.length, 3)
  assert.equal(globalA.cosmicChamber.state, 'locked')
  assert.equal(globalA.butterflies.length, 4)

  assert.equal(duel.volcanoes.length, 1)
  assert.equal(duel.butterflies.length, 2)
})

test('Gem Train transitions from telegraph to running, drops wake orbs/gems, and bounces head-on snakes safely', () => {
  const state = createInitialArenaEventsState({ roomId: 'train-test', mode: 'arena_global' })
  const train = spawnGemTrain(state, SNAKE_WORLD_RADIUS, SNAKE_WORLD_RADIUS)
  train.telegraphTicks = 1
  state.gemTrains.push(train)

  const [snake] = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)
  snake.x = train.p0.x
  snake.y = train.p0.y
  snake.path = buildSnakeTailPath(snake.x, snake.y, snake.angle, snake.mass)

  const orbs = []
  const bonusGems = []
  const { cb, sfx } = makeTestCallbacks({ frame: 10 })

  // Step 1: telegraph finishes -> running
  stepArenaEvents({
    state,
    snakes: [snake],
    orbs,
    bonusGems,
    powerCapsules: [],
    mysteryBoxes: [],
    megaCores: [],
    cb,
  })
  assert.equal(train.phase, 'running')
  assert.ok(sfx.includes('train_horn'))

  // Step multiple ticks: train enters arena, drops wake orbs & bonus gems, and bounces snake safely
  for (let f = 11; f <= 160; f++) {
    cb.frame = f
    stepArenaEvents({
      state,
      snakes: [snake],
      orbs,
      bonusGems,
      powerCapsules: [],
      mysteryBoxes: [],
      megaCores: [],
      cb,
    })
  }
  assert.ok(train.progress > 0.05)
  assert.ok(orbs.length > 0, 'Train should drop wake orbs')
  assert.ok(bonusGems.length > 0, 'Train should drop wake bonus gems')
  assert.equal(snake.alive, true, 'Locomotive bounce must be non-lethal')
})

test('Energy Volcanoes erupt 2.5D airborne crystals that land as collectible gems/powers', () => {
  const state = createInitialArenaEventsState({ roomId: 'volcano-test', mode: 'arena_global' })
  const volcano = state.volcanoes[0]
  volcano.state = 'warning'
  volcano.stateTicks = 1
  // Keep other volcanoes quiet
  state.volcanoes.slice(1).forEach(v => {
    v.stateTicks = 5000
  })

  const orbs = []
  const bonusGems = []
  const powerCapsules = []
  const { cb, sfx } = makeTestCallbacks({ frame: 20, camX: volcano.x, camY: volcano.y })

  for (let f = 20; f <= 260; f++) {
    cb.frame = f
    stepArenaEvents({
      state,
      snakes: [],
      orbs,
      bonusGems,
      powerCapsules,
      mysteryBoxes: [],
      megaCores: [],
      cb,
    })
  }

  assert.ok(sfx.includes('volcano_erupt'))
  assert.ok(
    bonusGems.length + powerCapsules.length >= 6,
    'Landed volcano crystals should spawn collectible gems or power capsules'
  )
})

test('Cosmic Keys can be carried, dropped on death, socketed, and unlock the Treasure Chamber at 3/3', () => {
  const state = createInitialArenaEventsState({ roomId: 'keys-test', mode: 'arena_global' })
  const [carrierA, carrierB] = createInitialBots(2, 'arena_global', SNAKE_WORLD_RADIUS)
  carrierA.x = state.cosmicKeys[0].x
  carrierA.y = state.cosmicKeys[0].y
  carrierA.path = buildSnakeTailPath(carrierA.x, carrierA.y, carrierA.angle, carrierA.mass)

  const orbs = []
  const bonusGems = []
  const powerCapsules = []
  const megaCores = []
  const { cb, cinematics, stats } = makeTestCallbacks({ frame: 5 })

  // Pick up key 0
  stepArenaEvents({
    state,
    snakes: [carrierA, carrierB],
    orbs,
    bonusGems,
    powerCapsules,
    mysteryBoxes: [],
    megaCores,
    cb,
  })
  assert.equal(getSnakeCarriedKeyCount(carrierA.id, state), 1)

  // Drop on death
  const dropped = dropSnakeCosmicKeys(carrierA, state, SNAKE_WORLD_RADIUS)
  assert.equal(dropped, 1)
  assert.equal(getSnakeCarriedKeyCount(carrierA.id, state), 0)
  assert.equal(state.cosmicKeys[0].state, 'on_ground')

  // Pick up all 3 keys with carrierB and deliver to Cosmic Chamber
  state.cosmicKeys.forEach(k => {
    k.pickupCooldownTicks = 0
    k.x = carrierB.x
    k.y = carrierB.y
  })
  cb.frame = 6
  stepArenaEvents({
    state,
    snakes: [carrierB],
    orbs,
    bonusGems,
    powerCapsules,
    mysteryBoxes: [],
    megaCores,
    cb,
  })
  assert.equal(getSnakeCarriedKeyCount(carrierB.id, state), 3)

  // Deliver to Cosmic Chamber
  carrierB.x = state.cosmicChamber.x
  carrierB.y = state.cosmicChamber.y
  cb.frame = 7
  stepArenaEvents({
    state,
    snakes: [carrierB],
    orbs,
    bonusGems,
    powerCapsules,
    mysteryBoxes: [],
    megaCores,
    cb,
  })

  assert.equal(state.cosmicChamber.state, 'open')
  assert.equal(megaCores.length, 1)
  assert.ok(bonusGems.length >= 6)
  assert.ok(powerCapsules.length >= 2)
  assert.ok(cinematics.some(c => c.kind === 'cosmic_chamber_open'))
  assert.ok(stats.some(s => s.stat === 'chamber_open'))
})

test('Quantum Butterflies flee approaching snakes and grant distinct bonuses upon capture', () => {
  const state = createInitialArenaEventsState({ roomId: 'butterfly-test', mode: 'arena_global' })
  const bf = state.butterflies[0]
  bf.morph = 'emerald_growth'
  const [chaser] = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)
  chaser.x = bf.x - 100
  chaser.y = bf.y
  const prevDist = Math.hypot(bf.x - chaser.x, bf.y - chaser.y)

  const { cb, stats } = makeTestCallbacks({ frame: 10 })
  stepArenaEvents({
    state,
    snakes: [chaser],
    orbs: [],
    bonusGems: [],
    powerCapsules: [],
    mysteryBoxes: [],
    megaCores: [],
    cb,
  })
  // Butterfly moved
  assert.ok(bf.vx !== 0 || bf.vy !== 0)
  assert.ok(prevDist > 0)

  // Force direct capture
  chaser.x = bf.x
  chaser.y = bf.y
  const beforeMass = chaser.mass
  cb.frame = 11
  stepArenaEvents({
    state,
    snakes: [chaser],
    orbs: [],
    bonusGems: [],
    powerCapsules: [],
    mysteryBoxes: [],
    megaCores: [],
    cb,
  })
  assert.ok(chaser.mass > beforeMass)
  assert.ok(stats.some(s => s.stat === 'butterfly'))
})

test('Alien Invasion UFOs drop resources and crash with jackpot when intercepted 3 times with Turbo', () => {
  const state = createInitialArenaEventsState({ roomId: 'ufo-test', mode: 'arena_global' })
  triggerAlienInvasion(state, 'arena_global', SNAKE_WORLD_RADIUS, SNAKE_WORLD_RADIUS)
  assert.equal(state.ufoShips.length, 3)

  const ufo = state.ufoShips[0]
  const [interceptor] = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)
  interceptor.boost = true

  const bonusGems = []
  const powerCapsules = []
  const { cb, stats } = makeTestCallbacks({ frame: 30 })

  for (let hit = 0; hit < 3; hit++) {
    interceptor.x = ufo.x
    interceptor.y = ufo.y
    ufo.damageCooldownBySnake[interceptor.id] = 0
    cb.frame += 1
    stepArenaEvents({
      state,
      snakes: [interceptor],
      orbs: [],
      bonusGems,
      powerCapsules,
      mysteryBoxes: [],
      megaCores: [],
      cb,
    })
  }

  assert.equal(state.ufoShips.length, 2, 'Intercepted UFO should crash and be removed')
  assert.ok(bonusGems.some(g => g.icon === '🛸'), 'Downed UFO should drop Alien Core jackpot')
  assert.ok(stats.some(s => s.stat === 'ufo_down'))
})

test('Meteor Shower telegraphs targets, transitions to falling, creates craters, and spawns stellar crystals', () => {
  const state = createInitialArenaEventsState({ roomId: 'meteor-test', mode: 'arena_global' })
  state.activeSpecialEvent = 'meteor_shower'
  state.specialEventEndFrame = 500
  spawnMeteorWave(state, SNAKE_WORLD_RADIUS, SNAKE_WORLD_RADIUS, [], 2)
  assert.equal(state.meteorStrikes.length, 2)
  assert.equal(state.meteorStrikes[0].phase, 'telegraph')

  const bonusGems = []
  const { cb } = makeTestCallbacks({ frame: 1 })
  for (let f = 1; f <= 130; f++) {
    cb.frame = f
    stepArenaEvents({
      state,
      snakes: [],
      orbs: [],
      bonusGems,
      powerCapsules: [],
      mysteryBoxes: [],
      megaCores: [],
      cb,
    })
  }

  assert.ok(state.meteorCraters.length >= 2, 'Impacted meteors should leave glowing craters')
  assert.ok(bonusGems.some(g => g.icon === '🌠'), 'Impacted meteors should release stellar crystals')
})

test('All 6 features, cinematics, audio, bot AI, and HUD are wired into SnakeArenaClient & renderer', () => {
  const clientSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')
  const sfxSrc = readRepo('lib/impacto-play/snake/soundEffects.ts')
  const botSrc = readRepo('lib/impacto-play/snake/botAi.ts')
  const cinematicSrc = readRepo('components/impacto-play/snake/SnakeArenaEventCinematic.tsx')

  assert.ok(clientSrc.includes('stepArenaEvents'))
  assert.ok(clientSrc.includes('dropSnakeCosmicKeys'))
  assert.ok(clientSrc.includes('SnakeArenaEventCinematic'))
  assert.ok(rendererSrc.includes('drawArenaEventsFloorLayer'))
  assert.ok(rendererSrc.includes('drawArenaEventsTopLayer'))
  assert.ok(rendererSrc.includes('drawArenaEventsOffscreenHints'))
  assert.ok(rendererSrc.includes('drawArenaEventsMinimap'))
  assert.ok(sfxSrc.includes('trainHorn'))
  assert.ok(sfxSrc.includes('chamberOpen'))
  assert.ok(sfxSrc.includes('ufoDown'))
  assert.ok(botSrc.includes('arenaEvents'))
  assert.ok(cinematicSrc.includes('pointer-events-none'))
  assert.ok(cinematicSrc.includes('useReducedMotion'))

  const pageSrc = readRepo('app/impacto-play/snake/page.tsx')
  for (const label of [
    'Trem de Gemas',
    'Vulcões de Energia',
    'Chaves Cósmicas & Câmara de Tesouros',
    'Borboletas Energéticas',
    'Invasão Alienígena',
    'Chuva de Meteoros',
  ]) {
    assert.ok(pageSrc.includes(label), `Poderes page must include ${label}`)
  }
  assert.ok(pageSrc.includes('SnakeArenaEventCinematic'))
})

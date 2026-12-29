import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const {
  SNAKE_BASE_SPEED,
  SNAKE_PAD_BOOST_SPEED,
  SNAKE_TURBO_SPEED,
  SNAKE_TURN_RATE,
  SNAKE_WORLD_RADIUS,
  SpatialHashGrid,
  createInitialBots,
  getSnakeSegments,
  normalizeSnakeAngle,
} = await import('../lib/impacto-play/snake/physics.ts')

const {
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  SNAKE_BOT_DIFFICULTIES,
  normalizeSnakeBotDifficulty,
} = await import('../lib/impacto-play/snake/types.ts')

const {
  createBotAiState,
  getBotAiDifficultyProfile,
  stepBotAi,
} = await import('../lib/impacto-play/snake/botAi.ts')

function advanceBotTick(bot, aiState, ctx) {
  const layouts = new Map()
  for (const s of ctx.allSnakes) {
    if (s.alive) layouts.set(s.id, getSnakeSegments(s))
  }
  const orbGrid = new SpatialHashGrid(260)
  for (const o of ctx.orbs) orbGrid.insert(o)

  const profile = getBotAiDifficultyProfile(ctx.difficulty)
  const res = stepBotAi({
    bot,
    state: aiState,
    frame: ctx.frame,
    difficulty: ctx.difficulty,
    worldRadius: SNAKE_WORLD_RADIUS,
    stormRadius: SNAKE_WORLD_RADIUS,
    allSnakes: ctx.allSnakes,
    snakeLayouts: layouts,
    orbGrid,
    nearbyOrbsBuf: [],
    bonusGems: ctx.bonusGems || [],
    powerCapsules: ctx.powerCapsules || [],
    mysteryBoxes: ctx.mysteryBoxes || [],
    boostPads: ctx.boostPads || [],
    mines: ctx.mines || [],
    megaCores: ctx.megaCores || [],
    frenzyZone: ctx.frenzyZone || null,
    friendlyFireOff: Boolean(ctx.friendlyFireOff),
    isTurmaMode: Boolean(ctx.isTurmaMode),
    normalizeTurma: r => String(r || '').toLowerCase().trim(),
  })

  bot.targetAngle = res.targetAngle
  bot.boost = res.isBoosting
  const diff = normalizeSnakeAngle(bot.targetAngle - bot.angle)
  const turnRate = SNAKE_TURN_RATE * profile.turnRateMult
  bot.angle += Math.max(-turnRate, Math.min(turnRate, diff))
  const spd = (bot.boost ? SNAKE_TURBO_SPEED : SNAKE_BASE_SPEED) * profile.speedMult
  bot.x += Math.cos(bot.angle) * spd
  bot.y += Math.sin(bot.angle) * spd
  bot.path.unshift({ x: bot.x, y: bot.y })
}

test('Snake normal and turbo speeds are reduced by 25%', () => {
  assert.equal(SNAKE_BASE_SPEED, 3.09375)
  assert.equal(SNAKE_TURBO_SPEED, 5.56875)
  assert.equal(SNAKE_PAD_BOOST_SPEED, 8.7)
})

test('Bot AI does not spin in place around side/blind-spot orbs and moves actively across the arena', () => {
  const [bot] = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)
  bot.x = 0
  bot.y = 0
  bot.angle = 0
  bot.targetAngle = 0
  bot.path = Array.from({ length: 60 }, (_, k) => ({ x: -k * 3, y: 0 }))

  const aiState = createBotAiState(bot.angle, bot.blinkSeed)
  // Place an orb right in the turning blind spot (sideways at 42px) and another far ahead
  const orbs = [
    { id: 1, x: 0, y: 42, r: 7, color: '#22d3ee', value: 3, isLoot: false, phase: 0 },
    { id: 2, x: 340, y: 15, r: 7, color: '#34d399', value: 3, isLoot: false, phase: 0 },
  ]

  for (let frame = 1; frame <= 90; frame++) {
    advanceBotTick(bot, aiState, { frame, allSnakes: [bot], orbs })
  }

  const traveled = Math.hypot(bot.x, bot.y)
  assert.ok(traveled > 210, `Bot must travel forward cleanly instead of spinning (traveled=${traveled.toFixed(1)})`)
})

test('Bot AI seeks Mega Core with turbo and avoids enemy snake body ahead', () => {
  const bots = createInitialBots(2, 'arena_global', SNAKE_WORLD_RADIUS)
  const hunter = bots[0]
  const wallSnake = bots[1]

  hunter.x = 0
  hunter.y = 0
  hunter.angle = 0
  hunter.targetAngle = 0
  hunter.path = Array.from({ length: 80 }, (_, k) => ({ x: -k * 3, y: 0 }))

  // MegaCore ahead -> should steer toward it and engage turbo
  const aiHunter = createBotAiState(hunter.angle, hunter.blinkSeed)
  advanceBotTick(hunter, aiHunter, {
    frame: 1,
    allSnakes: [hunter],
    orbs: [],
    megaCores: [{ x: 260, y: 30, angle: 0, r: 44, phase: 0 }],
  })
  assert.equal(hunter.boost, true, 'Bot should activate turbo when rushing a nearby MegaCore')

  // Now place an enemy snake forming a vertical barrier directly ahead at x=120
  wallSnake.x = 120
  wallSnake.y = 160
  wallSnake.mass = 900
  wallSnake.path = Array.from({ length: 120 }, (_, k) => ({ x: 120, y: 160 - k * 3 }))

  const aiAvoid = createBotAiState(0, hunter.blinkSeed)
  hunter.x = 0
  hunter.y = 0
  hunter.angle = 0
  hunter.targetAngle = 0
  hunter.boost = false

  for (let frame = 1; frame <= 25; frame++) {
    advanceBotTick(hunter, aiAvoid, {
      frame,
      allSnakes: [hunter, wallSnake],
      orbs: [],
    })
  }

  // Bot must have turned sharply away from the barrier (not moving straight into x=120, y=0)
  assert.ok(
    Math.abs(hunter.angle) > 0.45,
    `Bot must steer away from enemy body ahead (angle=${hunter.angle.toFixed(2)})`
  )
})

test('Bot AI evades electric mines when unshielded and treats them as bonus when shielded', () => {
  const [bot] = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)
  bot.x = 0
  bot.y = 0
  bot.angle = 0
  bot.path = Array.from({ length: 60 }, (_, k) => ({ x: -k * 3, y: 0 }))

  const mines = [{ id: 99, x: 110, y: 2, r: 28, phase: 0 }]
  const aiUnshielded = createBotAiState(0, bot.blinkSeed)
  for (let f = 1; f <= 15; f++) {
    advanceBotTick(bot, aiUnshielded, { frame: f, allSnakes: [bot], orbs: [], mines })
  }
  assert.ok(Math.abs(bot.angle) > 0.35, `Unshielded bot should evade mine ahead (angle=${bot.angle.toFixed(2)})`)

  // Shielded bot should not flee from mine
  bot.x = 0
  bot.y = 0
  bot.angle = 0
  bot.shieldCharges = 1
  const aiShielded = createBotAiState(0, bot.blinkSeed)
  advanceBotTick(bot, aiShielded, { frame: 1, allSnakes: [bot], orbs: [], mines })
  assert.ok(Math.abs(bot.targetAngle) < 0.2, 'Shielded bot should target mine bonus instead of fleeing')
})

test('Arena item density and bot AI wiring checks in SnakeArenaClient', () => {
  const arenaSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/impacto-play/snake/SnakeArenaClient.tsx'),
    'utf8'
  )
  assert.match(arenaSrc, /stepBotAi/)
  assert.match(arenaSrc, /applyBotPowerPickup/)
  assert.match(arenaSrc, /initialOrbCount =\s*room\.mode === 'duelo_1v1' \? 360 : isChuvaBonus \? 1050 : isFrenzy \? 880 : 720/)
  assert.match(arenaSrc, /megaCoreCount = room\.mode === 'duelo_1v1' \? 1 : isChuvaBonus \? 3 : 2/)
  assert.match(arenaSrc, /normalizeSnakeBotDifficulty/)
  assert.match(arenaSrc, /getBotAiDifficultyProfile/)
})

test('Bot difficulty defaults to medium, scales profiles cleanly, and wires UI + API end-to-end', () => {
  assert.equal(DEFAULT_SNAKE_BOT_DIFFICULTY, 'medium')
  assert.equal(normalizeSnakeBotDifficulty(undefined), 'medium')
  assert.equal(normalizeSnakeBotDifficulty('fácil'), 'easy')
  assert.equal(normalizeSnakeBotDifficulty('difícil'), 'hard')
  assert.equal(normalizeSnakeBotDifficulty('invalid'), 'medium')

  assert.equal(SNAKE_BOT_DIFFICULTIES.easy.label, 'Fácil')
  assert.equal(SNAKE_BOT_DIFFICULTIES.medium.label, 'Médio')
  assert.equal(SNAKE_BOT_DIFFICULTIES.hard.label, 'Difícil')

  const easy = getBotAiDifficultyProfile('easy')
  const medium = getBotAiDifficultyProfile('medium')
  const hard = getBotAiDifficultyProfile('hard')

  assert.ok(easy.speedMult < medium.speedMult && medium.speedMult < hard.speedMult)
  assert.ok(easy.turnRateMult < medium.turnRateMult && medium.turnRateMult < hard.turnRateMult)
  assert.ok(easy.threatScanInterval > medium.threatScanInterval && medium.threatScanInterval > hard.threatScanInterval)
  assert.equal(easy.huntEnabled, false)
  assert.equal(medium.huntEnabled, true)
  assert.equal(hard.huntEnabled, true)
  assert.ok(medium.huntMinMass > hard.huntMinMass)

  // Initial bot mass reflects difficulty
  const easyBots = createInitialBots(8, 'arena_global', SNAKE_WORLD_RADIUS, { botDifficulty: 'easy' })
  const hardBots = createInitialBots(8, 'arena_global', SNAKE_WORLD_RADIUS, { botDifficulty: 'hard' })
  assert.ok(easyBots.every(b => b.mass >= 95 && b.mass < 145))
  assert.ok(hardBots.every(b => b.mass >= 145 && b.mass < 265))

  // Easy bot does NOT rush MegaCore with turbo, whereas medium/hard bots do
  const [easyBot] = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS, { botDifficulty: 'easy' })
  easyBot.x = 0
  easyBot.y = 0
  easyBot.angle = 0
  easyBot.path = Array.from({ length: 60 }, (_, k) => ({ x: -k * 3, y: 0 }))
  const aiEasy = createBotAiState(0, 1)
  advanceBotTick(easyBot, aiEasy, {
    frame: 1,
    difficulty: 'easy',
    allSnakes: [easyBot],
    orbs: [],
    megaCores: [{ x: 260, y: 30, angle: 0, r: 44, phase: 0 }],
  })
  assert.equal(easyBot.boost, false, 'Easy bot should not turbo-rush MegaCore')

  // Verify UI & API routes expose botDifficulty and default to medium
  const dialogSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/impacto-play/snake/SnakeCreateRoomDialog.tsx'),
    'utf8'
  )
  assert.match(dialogSrc, /Dificuldade dos bots/)
  assert.match(dialogSrc, /DEFAULT_SNAKE_BOT_DIFFICULTY/)
  assert.match(dialogSrc, /botDifficulty/)

  const lobbyPageSrc = fs.readFileSync(
    path.join(process.cwd(), 'app/impacto-play/snake/page.tsx'),
    'utf8'
  )
  assert.match(lobbyPageSrc, /quickBotDifficulty/)
  assert.match(lobbyPageSrc, /Dificuldade dos bots/)

  const roomsRouteSrc = fs.readFileSync(
    path.join(process.cwd(), 'app/api/impacto-play/snake/rooms/route.ts'),
    'utf8'
  )
  assert.match(roomsRouteSrc, /normalizeSnakeBotDifficulty/)

  const joinRouteSrc = fs.readFileSync(
    path.join(process.cwd(), 'app/api/impacto-play/snake/rooms/join/route.ts'),
    'utf8'
  )
  assert.match(joinRouteSrc, /DEFAULT_SNAKE_BOT_DIFFICULTY/)
  assert.match(joinRouteSrc, /normalizeSnakeBotDifficulty/)
})

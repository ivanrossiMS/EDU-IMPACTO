import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  pickAdjacentSpectateTargetId,
  resolveSpectateTarget,
} from '../lib/impacto-play/snake/spectator.ts'

function makeSnake(overrides) {
  return {
    id: 'snake-1',
    name: 'Snake',
    level: 1,
    isBot: false,
    isLocal: false,
    skin: { id: 'default', name: 'Default', c1: '#22d3ee', c2: '#06b6d4', c3: '#0891b2' },
    x: 0,
    y: 0,
    angle: 0,
    targetAngle: 0,
    mass: 160,
    alive: true,
    respawnTicks: 0,
    spawnShieldTicks: 0,
    boost: false,
    padBoostTicks: 0,
    path: [],
    gulpWave: 0,
    blinkSeed: 1,
    kills: 0,
    regicides: 0,
    deaths: 0,
    score: 160,
    maxMass: 160,
    maxWidthScale: 1.1,
    multi: 1,
    multiTicks: 0,
    heldPower: null,
    activePower: null,
    powerTicks: 0,
    shieldCharges: 0,
    secondChanceArmed: false,
    phoenixArmed: false,
    frozenTicks: 0,
    ...overrides,
  }
}

test('resolveSpectateTarget respects selected bot or remote human when spectating', () => {
  const localDead = makeSnake({ id: 'staff-1', name: 'Docente', isLocal: true, alive: false })
  const remoteA = makeSnake({ id: 'student-a', name: 'Ana', alive: true })
  const remoteB = makeSnake({ id: 'student-b', name: 'Bruno', alive: true })
  const bot1 = makeSnake({ id: 'bot-1', name: '[BOT] TitanX', isBot: true, alive: true })
  const bot2 = makeSnake({ id: 'bot-2', name: '[BOT] Orion', isBot: true, alive: true })

  // Even with alive human players present, selecting a specific bot must follow that bot
  const pickedBot = resolveSpectateTarget({
    localSnake: localDead,
    spectateTargetId: 'bot-2',
    remoteSnakes: [remoteA, remoteB],
    bots: [bot1, bot2],
  })
  assert.equal(pickedBot.id, 'bot-2')

  // Selecting the second remote human player must follow that specific student
  const pickedStudent = resolveSpectateTarget({
    localSnake: localDead,
    spectateTargetId: 'student-b',
    remoteSnakes: [remoteA, remoteB],
    bots: [bot1, bot2],
  })
  assert.equal(pickedStudent.id, 'student-b')

  // If selected target dies, falls back to alive remote human before bots
  const bot2Dead = { ...bot2, alive: false }
  const fallback = resolveSpectateTarget({
    localSnake: localDead,
    spectateTargetId: 'bot-2',
    remoteSnakes: [remoteA, remoteB],
    bots: [bot1, bot2Dead],
  })
  assert.equal(fallback.id, 'student-a')

  // Clones and Golden Pinata are ignored as spectate fallback targets
  const pinata = makeSnake({ id: 'pinata', name: 'Piñata', isBot: true, isGoldenPinata: true, alive: true })
  const clone = makeSnake({ id: 'clone', name: 'Clone', isBot: true, isClone: true, alive: true })
  const botFallback = resolveSpectateTarget({
    localSnake: localDead,
    spectateTargetId: 'missing',
    remoteSnakes: [],
    bots: [pinata, clone, bot1],
  })
  assert.equal(botFallback.id, 'bot-1')

  // Alive local snake always takes priority over spectateTargetId
  const localAlive = { ...localDead, alive: true }
  const followSelf = resolveSpectateTarget({
    localSnake: localAlive,
    spectateTargetId: 'bot-1',
    remoteSnakes: [remoteA],
    bots: [bot1],
  })
  assert.equal(followSelf.id, 'staff-1')
})

test('pickAdjacentSpectateTargetId cycles forward/backward across alive non-local snakes', () => {
  const list = [
    { id: 'staff', alive: false, isLocal: true },
    { id: 'student-1', alive: true, isLocal: false },
    { id: 'bot-dead', alive: false, isLocal: false },
    { id: 'bot-1', alive: true, isLocal: false },
    { id: 'bot-2', alive: true, isLocal: false },
  ]

  assert.equal(pickAdjacentSpectateTargetId(list, 'student-1', 1), 'bot-1')
  assert.equal(pickAdjacentSpectateTargetId(list, 'bot-2', 1), 'student-1')
  assert.equal(pickAdjacentSpectateTargetId(list, 'student-1', -1), 'bot-2')
  assert.equal(pickAdjacentSpectateTargetId(list, 'unknown', 1), 'student-1')
  assert.equal(pickAdjacentSpectateTargetId(list, 'unknown', -1), 'bot-2')
  assert.equal(pickAdjacentSpectateTargetId([{ id: 'bot-dead', alive: false }], 'bot-dead', 1), null)
})

test('SnakeArenaClient wires spectator player selection controls', () => {
  const arenaSrc = fs.readFileSync(
    path.join(process.cwd(), 'components/impacto-play/snake/SnakeArenaClient.tsx'),
    'utf8'
  )
  assert.match(arenaSrc, /resolveSpectateTarget/)
  assert.match(arenaSrc, /pickAdjacentSpectateTargetId/)
  assert.match(arenaSrc, /selectSpectateTarget/)
  assert.match(arenaSrc, /cycleSpectateTarget/)
  assert.match(arenaSrc, /Painel de status do jogador/)
})

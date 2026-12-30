import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  buildSnakeFinalLeaderboard,
  sortSnakeRacers,
  toDepartedSnakeEntity,
} from '../lib/impacto-play/snake/leaderboard.ts'
import { DEFAULT_SNAKE_COSMETICS, SNAKE_SKINS } from '../lib/impacto-play/snake/types.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

function makeSnake(overrides) {
  return {
    id: 'snake-1',
    name: 'Snake',
    level: 5,
    isBot: false,
    isLocal: false,
    skin: SNAKE_SKINS[0],
    cosmetics: DEFAULT_SNAKE_COSMETICS,
    x: 0,
    y: 0,
    angle: 0,
    targetAngle: 0,
    mass: 200,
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
    score: 200,
    maxMass: 200,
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

test('buildSnakeFinalLeaderboard preserves all participants without truncating to Top 5', () => {
  const racers = Array.from({ length: 12 }, (_, idx) =>
    makeSnake({
      id: `p-${idx + 1}`,
      name: `Jogador ${idx + 1}`,
      level: idx + 1,
      mass: 3000 - idx * 150,
      score: 4000 - idx * 150,
      kills: idx % 4,
      isLocal: idx === 8,
    })
  )

  const sorted = sortSnakeRacers(racers, 'arena_global')
  const board = buildSnakeFinalLeaderboard(sorted, 'p-9')

  assert.equal(board.length, 12)
  assert.equal(board[0].name, 'Jogador 1')
  assert.equal(board[8].isLocal, true)
  assert.equal(board[11].name, 'Jogador 12')
  assert.equal(board[11].mass, 1350)
})

test('Sobrevivência keeps killed and departed players ordered by survival duration', () => {
  const survivor = makeSnake({ id: 's-1', name: 'Sobrevivente', alive: true, mass: 1200, kills: 3 })
  const deadSpectating = makeSnake({
    id: 's-2',
    name: 'Espectador',
    alive: false,
    mass: 2400,
    kills: 2,
    eliminationSeq: 3,
  })
  const departedSecond = toDepartedSnakeEntity({
    id: 's-3',
    name: 'Saiu Segundo',
    level: 11,
    skin: SNAKE_SKINS[1],
    cosmetics: DEFAULT_SNAKE_COSMETICS,
    mass: 1800,
    kills: 4,
    score: 2600,
    alive: false,
    leftMatch: true,
    eliminationSeq: 2,
  })
  const departedFirst = toDepartedSnakeEntity({
    id: 's-4',
    name: 'Saiu Primeiro',
    level: 7,
    skin: SNAKE_SKINS[2],
    cosmetics: DEFAULT_SNAKE_COSMETICS,
    mass: 3500,
    kills: 1,
    score: 3900,
    alive: false,
    leftMatch: true,
    eliminationSeq: 1,
  })

  const sorted = sortSnakeRacers(
    [departedFirst, deadSpectating, departedSecond, survivor],
    'sobrevivencia'
  )
  const board = buildSnakeFinalLeaderboard(sorted, 's-1')

  assert.deepEqual(
    board.map(e => ({
      id: e.id,
      alive: e.alive,
      leftMatch: e.leftMatch,
      kills: e.kills,
      mass: e.mass,
    })),
    [
      { id: 's-1', alive: true, leftMatch: false, kills: 3, mass: 1200 },
      { id: 's-2', alive: false, leftMatch: false, kills: 2, mass: 2400 },
      { id: 's-3', alive: false, leftMatch: true, kills: 4, mass: 1800 },
      { id: 's-4', alive: false, leftMatch: true, kills: 1, mass: 3500 },
    ]
  )
})

test('Placar final rola com todos os participantes, placar da partida mostra apenas os primeiros e sobrevivência preserva eliminados que saíram', () => {
  const finishSrc = readRepo('components/impacto-play/snake/SnakeMatchFinishCinematic.tsx')
  assert.doesNotMatch(finishSrc, /finalLeaderboard\.slice\(0,\s*5\)/)
  assert.match(finishSrc, /overflow-y-auto play-snake-scroll/)
  assert.match(finishSrc, /Morto • Saiu/)
  assert.match(finishSrc, /Eliminado/)

  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(arenaSrc, /racers\.slice\(0,\s*5\)/)
  assert.doesNotMatch(arenaSrc, /racersSnapshot\.slice\(0,\s*5\)/)
  assert.match(arenaSrc, /archiveDepartedSurvivalPlayer/)
  assert.match(arenaSrc, /departedParticipants/)

  const cssSrc = readRepo('app/globals.css')
  assert.match(cssSrc, /\.play-snake-scroll/)
  assert.match(cssSrc, /scrollbar-color:/)
  assert.match(cssSrc, /scrollbar-width: thin/)
})

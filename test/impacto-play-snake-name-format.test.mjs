import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  formatSnakeShortName,
  formatSnakeShortTurma,
  parseSnakeParticipantName,
  resolveSnakeShortNames,
} from '../lib/impacto-play/snake/nameFormat.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('parseSnakeParticipantName extracts [BOT] prefix and (Clone) suffix cleanly', () => {
  assert.deepEqual(parseSnakeParticipantName('[BOT] KobraKai'), {
    raw: '[BOT] KobraKai',
    cleanName: 'KobraKai',
    isBot: true,
    isClone: false,
  })

  assert.deepEqual(parseSnakeParticipantName('José Fernando Alves Ortiz (Clone)'), {
    raw: 'José Fernando Alves Ortiz (Clone)',
    cleanName: 'José Fernando Alves Ortiz',
    isBot: false,
    isClone: true,
  })

  assert.deepEqual(parseSnakeParticipantName('   '), {
    raw: '   ',
    cleanName: 'Jogador',
    isBot: false,
    isClone: false,
  })
})

test('formatSnakeShortName abbreviates Brazilian multi-word names naturally', () => {
  assert.equal(formatSnakeShortName('José Fernando Alves Ortiz', { maxLength: 14 }), 'José Ortiz')
  assert.equal(formatSnakeShortName('Maria Eduarda da Silva Santos', { maxLength: 14 }), 'Maria Santos')
  assert.equal(formatSnakeShortName('Ana Beatriz de Oliveira', { maxLength: 14 }), 'Ana Oliveira')
  assert.equal(formatSnakeShortName('Pedro Henrique Albuquerque', { maxLength: 14 }), 'Pedro A.')
  assert.equal(formatSnakeShortName('[BOT] NeoSerpent', { maxLength: 14 }), 'NeoSerpent')
  assert.equal(formatSnakeShortName('[BOT] CapyBot Vega', { maxLength: 14 }), 'CapyBot Vega')
  assert.equal(formatSnakeShortName('Gabriel', { maxLength: 14 }), 'Gabriel')
})

test('resolveSnakeShortNames disambiguates colliding short names in the same match', () => {
  const resolved = resolveSnakeShortNames(
    [
      { id: '1', name: 'João Pedro Silva', isBot: false },
      { id: '2', name: 'João Lucas Silva', isBot: false },
      { id: '3', name: 'Ana Costa', isBot: false },
      { id: '4', name: 'Ana Castro', isBot: false },
      { id: '5', name: '[BOT] Orion', isBot: true },
    ],
    13
  )

  assert.equal(resolved.get('1')?.shortName, 'João P. Silva')
  assert.equal(resolved.get('2')?.shortName, 'João L. Silva')
  assert.equal(resolved.get('3')?.shortName, 'Ana Costa')
  assert.equal(resolved.get('4')?.shortName, 'Ana Castro')
  assert.equal(resolved.get('5')?.shortName, 'Orion')
  assert.equal(resolved.get('5')?.isBot, true)
})

test('resolveSnakeShortNames handles 2-word surname collisions when maxLength forces initial', () => {
  const resolved = resolveSnakeShortNames(
    [
      { id: 'a', name: 'Guilherme Costa', isBot: false },
      { id: 'b', name: 'Guilherme Castro', isBot: false },
    ],
    14
  )

  assert.equal(resolved.get('a')?.shortName, 'Guilherme Co.')
  assert.equal(resolved.get('b')?.shortName, 'Guilherme Ca.')
})

test('formatSnakeShortTurma compacts long classroom labels without losing key info', () => {
  assert.equal(formatSnakeShortTurma('1° EM'), '1° EM')
  assert.equal(formatSnakeShortTurma('9º Ano A • Matutino'), '9º Ano A')
  assert.equal(formatSnakeShortTurma('NÍVEL 1 - MATUTINO', 12), 'Nív.1 Mat')
  assert.equal(formatSnakeShortTurma('Ensino Médio - 2ª Série B', 12), 'EM 2ª B')
  assert.equal(formatSnakeShortTurma(''), '')
})

test('Snake renderer and UI surfaces wire modern nameplate and short-name formatting', () => {
  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')
  assert.match(rendererSrc, /drawSnakeNameplate\(/)
  assert.match(rendererSrc, /getArenaShortNameMap\(/)
  assert.match(rendererSrc, /formatSnakeShortTurma/)

  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(arenaSrc, /resolveSnakeShortNames\(leaderboard/)
  assert.match(arenaSrc, /title=\{entry\.name\}/)

  const finishSrc = readRepo('components/impacto-play/snake/SnakeMatchFinishCinematic.tsx')
  assert.match(finishSrc, /resolveSnakeShortNames\(finalLeaderboard/)
  assert.match(finishSrc, /title=\{entry\.name\}/)
})

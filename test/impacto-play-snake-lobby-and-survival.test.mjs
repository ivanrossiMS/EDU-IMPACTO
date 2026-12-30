import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  DEFAULT_SNAKE_BOT_DIFFICULTY,
  SNAKE_MODES,
  isSnakeTimedMode,
  normalizeSnakeBotDifficulty,
} from '../lib/impacto-play/snake/types.ts'
import {
  computeSnakeRoomTiming,
  getRoomDurationSeconds,
  isSnakeRoomExpired,
} from '../lib/impacto-play/snake/snakeRoomServer.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('Sobrevivência não tem tempo nem expiração por cronômetro', () => {
  assert.equal(isSnakeTimedMode('sobrevivencia'), false)
  for (const mode of SNAKE_MODES) {
    if (mode.id === 'sobrevivencia') {
      assert.equal(mode.defaultDurationSec, 0)
    } else {
      assert.equal(isSnakeTimedMode(mode.id), true)
    }
  }

  const survivalRoom = {
    id: 'surv-1',
    mode: 'sobrevivencia',
    status: 'playing',
    started_at: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
    duration_seconds: 240,
  }
  assert.equal(getRoomDurationSeconds(survivalRoom), 0)
  const timing = computeSnakeRoomTiming(survivalRoom)
  assert.equal(timing.endsAtMs, null)
  assert.equal(timing.remainingSeconds, 0)
  assert.equal(isSnakeRoomExpired(survivalRoom), false)

  const dialogSrc = readRepo('components/impacto-play/snake/SnakeCreateRoomDialog.tsx')
  assert.match(dialogSrc, /Sem limite de tempo/)
  assert.match(dialogSrc, /Sem tempo limite/)

  const roomsPanelSrc = readRepo('components/impacto-play/snake/SnakeRoomsTabPanel.tsx')
  assert.match(roomsPanelSrc, /r\.mode === 'sobrevivencia'/)

  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(arenaSrc, /Sem limite de tempo/)
})

test('Dificuldade dos bots vem selecionada como fácil em todos os modos do Snake', () => {
  assert.equal(DEFAULT_SNAKE_BOT_DIFFICULTY, 'easy')
  assert.equal(normalizeSnakeBotDifficulty(undefined), 'easy')

  const snakeLobbySrc = readRepo('app/impacto-play/snake/page.tsx')
  assert.match(snakeLobbySrc, /defaultBotDifficulty=\{DEFAULT_SNAKE_BOT_DIFFICULTY\}/)

  const dialogSrc = readRepo('components/impacto-play/snake/SnakeCreateRoomDialog.tsx')
  assert.match(dialogSrc, /defaultBotDifficulty = DEFAULT_SNAKE_BOT_DIFFICULTY/)
})

test('Toda sala criada no Snake abre em lobby waiting com bots e alunos até o organizador iniciar', () => {
  const roomsPostSrc = readRepo('app/api/impacto-play/snake/rooms/route.ts')
  assert.match(roomsPostSrc, /const startsInLobby = true/)
  assert.match(roomsPostSrc, /writeSnakeLobbyState/)

  const joinSrc = readRepo('app/api/impacto-play/snake/rooms/join/route.ts')
  assert.match(joinSrc, /\.eq\('status', 'playing'\)/)
  assert.match(joinSrc, /if \(room\.status === 'waiting' \|\| mode === 'equipes'\)/)

  const lobbyRouteSrc = readRepo('app/api/impacto-play/snake/rooms/lobby/route.ts')
  assert.match(lobbyRouteSrc, /action === 'start_match'/)
  assert.match(lobbyRouteSrc, /action === 'leave_lobby'/)

  const matchPageSrc = readRepo('app/impacto-play/snake/[matchId]/page.tsx')
  assert.match(matchPageSrc, /if \(readyData\.room\.status === 'waiting'\)/)

  const lobbyPanelSrc = readRepo('components/impacto-play/snake/SnakeTeamLobbyPanel.tsx')
  assert.match(lobbyPanelSrc, /createInitialBots/)
  assert.match(lobbyPanelSrc, /Alunos na Sala/)
  assert.match(lobbyPanelSrc, /Bots na Arena/)
  assert.match(lobbyPanelSrc, /Iniciar Partida!/)
})

test('Impacto Play possui função de puxar tela e atualizar conectada ao layout e às páginas', () => {
  const layoutSrc = readRepo('app/impacto-play/layout.tsx')
  assert.match(layoutSrc, /PlayPullToRefresh/)
  assert.match(layoutSrc, /triggerPlayPullRefresh/)

  const ptrSrc = readRepo('components/impacto-play/PlayPullToRefresh.tsx')
  assert.match(ptrSrc, /Puxe para atualizar/)
  assert.match(ptrSrc, /Solte para atualizar/)
  assert.match(ptrSrc, /Atualizando\.\.\./)
  assert.match(ptrSrc, /touchstart/)
  assert.match(ptrSrc, /touchmove/)

  const hudEventsSrc = readRepo('lib/impacto-play/hudEvents.ts')
  assert.match(hudEventsSrc, /useImpactoPlayRefresh/)

  for (const pagePath of [
    'app/impacto-play/page.tsx',
    'app/impacto-play/snake/page.tsx',
    'app/impacto-play/quiz/page.tsx',
    'app/impacto-play/ranking/page.tsx',
    'app/impacto-play/duelos/page.tsx',
    'app/impacto-play/missoes/page.tsx',
    'app/impacto-play/arena/page.tsx',
    'app/impacto-play/avatar/page.tsx',
    'app/impacto-play/banco/page.tsx',
    'app/impacto-play/professor/page.tsx',
    'app/impacto-play/configuracoes/page.tsx',
    'components/impacto-play/history/UnifiedHistoryPanel.tsx',
  ]) {
    assert.ok(readRepo(pagePath).includes('useImpactoPlayRefresh'), `${pagePath} deve escutar pull-to-refresh`)
  }
})

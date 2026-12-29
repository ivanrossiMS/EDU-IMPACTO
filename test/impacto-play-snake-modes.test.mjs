import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://mock.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'mock-service-role-key'

const ROOT = process.cwd()

const {
  SNAKE_TEAM_COLORS,
  SNAKE_TEAM_META,
} = await import('../lib/impacto-play/snake/types.ts')

const {
  SNAKE_DUEL_WORLD_RADIUS,
  SNAKE_WORLD_RADIUS,
  createInitialBots,
  getWorldRadiusForMode,
} = await import('../lib/impacto-play/snake/physics.ts')

const {
  assignBalancedSnakeTeam,
  canActorJoinSnakeRoom,
  doesStudentTurmaMatchRoom,
  isSnakeRoomVisibleToActor,
  normalizeSnakeTurmaName,
} = await import('../lib/impacto-play/snake/snakeRoomServer.ts')

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('Batalha de Turmas: visibilidade, trava de entrada por turma normalizada e bots rivais', () => {
  assert.equal(normalizeSnakeTurmaName('8º Ano A • Manhã'), '8º ano a')
  assert.equal(normalizeSnakeTurmaName('8º Ano A'), '8º ano a')

  const roomTurma = {
    id: 'room-turma-1',
    mode: 'batalha_turmas',
    host_player_id: 'alu-host',
    turma_nome: '8º Ano A • Manhã',
    is_private: false,
    room_config: { allowedTurmas: ['8º Ano A • Manhã'] },
  }

  assert.equal(doesStudentTurmaMatchRoom('8º Ano A', roomTurma), true)
  assert.equal(doesStudentTurmaMatchRoom('8º Ano A • Tarde', roomTurma), true)
  assert.equal(doesStudentTurmaMatchRoom('7º Ano B • Manhã', roomTurma), false)

  // Aluno da mesma turma vê e entra; aluno de outra turma NÃO vê e é barrado
  assert.equal(
    isSnakeRoomVisibleToActor(roomTurma, { playerId: 'alu-2', isStaff: false, turma: '8º Ano A' }),
    true
  )
  assert.equal(
    isSnakeRoomVisibleToActor(roomTurma, { playerId: 'alu-3', isStaff: false, turma: '7º Ano B' }),
    false
  )
  assert.equal(
    canActorJoinSnakeRoom(roomTurma, { playerId: 'alu-3', isStaff: false, turma: '7º Ano B' }).allowed,
    false
  )
  assert.equal(
    canActorJoinSnakeRoom(roomTurma, { playerId: 'staff-1', isStaff: true, turma: '' }).allowed,
    true
  )

  // Bots criados para batalha_turmas de uma turma não entram na mesma turma do aluno
  const bots = createInitialBots(10, 'batalha_turmas', SNAKE_WORLD_RADIUS, {
    excludedTurma: '8º Ano A • Manhã',
  })
  assert.equal(bots.length, 10)
  assert.ok(
    bots.every(b => normalizeSnakeTurmaName(b.turma) !== '8º ano a'),
    'Nenhum bot deve cair na mesma turma do aluno'
  )
})

test('Duelo 1v1: visibilidade exclusiva, bloqueio de terceiros, arena tática e push notification', () => {
  assert.equal(getWorldRadiusForMode('duelo_1v1'), SNAKE_DUEL_WORLD_RADIUS)
  assert.equal(SNAKE_DUEL_WORLD_RADIUS < SNAKE_WORLD_RADIUS, true)

  const duelRoom = {
    id: 'room-duel-1',
    mode: 'duelo_1v1',
    host_player_id: 'alu-a',
    is_private: true,
    room_config: {
      invitedPlayerId: 'alu-b',
      invitedPlayerName: 'Beatriz',
    },
  }

  assert.equal(isSnakeRoomVisibleToActor(duelRoom, { playerId: 'alu-a', isStaff: false }), true)
  assert.equal(isSnakeRoomVisibleToActor(duelRoom, { playerId: 'alu-b', isStaff: false }), true)
  assert.equal(isSnakeRoomVisibleToActor(duelRoom, { playerId: 'alu-c', isStaff: false }), false)
  assert.equal(canActorJoinSnakeRoom(duelRoom, { playerId: 'alu-b', isStaff: false }).allowed, true)
  assert.equal(canActorJoinSnakeRoom(duelRoom, { playerId: 'alu-c', isStaff: false }).allowed, false)

  const roomsPost = readRepo('app/api/impacto-play/snake/rooms/route.ts')
  assert.match(roomsPost, /notifySnakeDuelCreated/)
  assert.match(roomsPost, /invitedPlayerId/)

  const dialogSrc = readRepo('components/impacto-play/snake/SnakeCreateRoomDialog.tsx')
  assert.match(dialogSrc, /\/api\/impacto-play\/snake\/students/)
  assert.match(dialogSrc, /\/api\/impacto-play\/snake\/turmas/)
  assert.match(dialogSrc, /Desafiar Aluno/)
})

test('Equipes: 4 cores reais, balanceamento automático e painel de lobby pré-partida', () => {
  assert.deepEqual(SNAKE_TEAM_COLORS, ['azul', 'vermelho', 'verde', 'ouro'])
  for (const c of SNAKE_TEAM_COLORS) {
    assert.ok(SNAKE_TEAM_META[c]?.color)
  }

  const assigned1 = assignBalancedSnakeTeam(
    [
      { playerId: 'p1', displayName: 'A', level: 1, team: 'azul', joinedAt: 1 },
      { playerId: 'p2', displayName: 'B', level: 1, team: 'vermelho', joinedAt: 2 },
    ],
    ['azul', 'vermelho', 'verde', 'ouro']
  )
  assert.equal(assigned1, 'verde')

  const joinSrc = readRepo('app/api/impacto-play/snake/rooms/join/route.ts')
  assert.equal(joinSrc.includes("'alpha'"), false)
  assert.equal(joinSrc.includes("'omega'"), false)
  assert.match(joinSrc, /upsertPlayerInSnakeLobby/)

  const matchPageSrc = readRepo('app/impacto-play/snake/[matchId]/page.tsx')
  assert.match(matchPageSrc, /SnakeTeamLobbyPanel/)

  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(arenaSrc, /simAndRemoteBodies/)
  assert.match(arenaSrc, /ev\.killerId === w\.localSnake\.id/)
  assert.match(arenaSrc, /contraTempoFrenzyAnnounced/)
  assert.match(arenaSrc, /survivalEliminatedRank/)
  assert.match(arenaSrc, /buildTeamStandings/)
})

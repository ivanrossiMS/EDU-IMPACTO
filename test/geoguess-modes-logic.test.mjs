import test from 'node:test'
import assert from 'node:assert/strict'

import {
  GEOGUESS_MODES,
  roomUsesTeams,
} from '../lib/impacto-play/geoguess/types.ts'
import {
  BR_STATE_TO_REGION,
  computeBotRaceProgress,
  computeRoundScore,
  normalizeLongitude,
  resolveBrazilRegion,
  turmaMatchesAllowed,
} from '../lib/impacto-play/geoguess/scoring.ts'
import {
  applyParticipantLeave,
  buildRematchRoomSummary,
  canReuseRematchRoom,
  createRoundSyncBarrier,
  GEO_ROOM_LIFECYCLE_LIMITS,
  getParticipantRaceRemainingMs,
  hasUnresolvedSurvivalBotMatch,
  isGeoRoomVisibleInLobby,
  isGlobalRaceRoomExpired,
  isParticipantRaceExpired,
  reconcileGeoRoomState,
  reconcileRoundSyncBarrier,
  resolveRematchInvitedOpponent,
  selectParticipantTeamForJoin,
  shouldAdvanceRevealingRound,
  shouldAdvanceSurvivalBots,
  shouldAutoResolveWaitingRound,
  sortGeoMatchParticipants,
  syncExpiredRaceParticipants,
} from '../lib/impacto-play/geoguess/roomLifecycle.ts'
import { DEFAULT_IMPACTO_PLAY_CONFIG } from '../lib/impacto-play/playConfig.ts'

test('normalizeLongitude wraps antimeridian and arbitrary longitudes into [-180, 180)', () => {
  assert.equal(normalizeLongitude(0), 0)
  assert.equal(normalizeLongitude(180), -180)
  assert.equal(normalizeLongitude(-180), -180)
  assert.equal(normalizeLongitude(181), -179)
  assert.equal(normalizeLongitude(-181), 179)
  assert.equal(normalizeLongitude(540), -180)
  assert.equal(normalizeLongitude(-540), -180)
  assert.ok(Math.abs(normalizeLongitude(370) - 10) < 1e-9)
  assert.ok(Math.abs(normalizeLongitude(-370) + 10) < 1e-9)
})

test('resolveBrazilRegion resolves all 27 UFs, full state names, and compound strings', () => {
  const twoLetterUfs = Object.keys(BR_STATE_TO_REGION).filter(k => k.length === 2)
  assert.equal(twoLetterUfs.length, 27)
  for (const uf of twoLetterUfs) {
    assert.equal(resolveBrazilRegion(uf), BR_STATE_TO_REGION[uf], `UF ${uf} mismatch`)
  }
  assert.equal(resolveBrazilRegion('São Paulo'), 'Sudeste')
  assert.equal(resolveBrazilRegion('Rio Grande do Norte'), 'Nordeste')
  assert.equal(resolveBrazilRegion('Mato Grosso do Sul'), 'Centro-Oeste')
  assert.equal(resolveBrazilRegion('PR • Sul'), 'Sul')
  assert.equal(resolveBrazilRegion('Manaus, Amazonas'), 'Norte')
  assert.equal(resolveBrazilRegion(''), null)
  assert.equal(resolveBrazilRegion('Unknown Place'), null)
})

test('computeRoundScore has no cliff drop across perfectKm and respects modifiers', () => {
  const atPerfect = computeRoundScore({
    distanceKm: 25,
    mapScope: 'world',
    mode: 'explorador_mundial',
  })
  const justPastPerfect = computeRoundScore({
    distanceKm: 25.5,
    mapScope: 'world',
    mode: 'explorador_mundial',
  })
  assert.equal(atPerfect.finalScore, 5000)
  assert.ok(
    justPastPerfect.finalScore >= 4990,
    `Expected smooth decay just past 25km, got ${justPastPerfect.finalScore}`
  )

  const brPerfect = computeRoundScore({
    distanceKm: 5,
    mapScope: 'brazil',
    mode: 'brasil_explorer',
  })
  const brJustPast = computeRoundScore({
    distanceKm: 5.5,
    mapScope: 'brazil',
    mode: 'brasil_explorer',
  })
  assert.equal(brPerfect.finalScore, 5000)
  assert.ok(
    brJustPast.finalScore >= 4980,
    `Expected smooth BR decay just past 5km, got ${brJustPast.finalScore}`
  )

  const doublePts = computeRoundScore({
    distanceKm: 10,
    mapScope: 'world',
    eventId: 'pontos_dobrados',
    mode: 'explorador_mundial',
  })
  assert.equal(doublePts.finalScore, 10000)

  const zoomStandard = computeRoundScore({
    distanceKm: 300,
    mapScope: 'world',
    mode: 'maravilhas_mundo',
    zoomScaleAtLock: 3.5,
  })
  assert.equal(zoomStandard.zoomBonus, 0)

  const doubleGuess = computeRoundScore({
    distanceKm: 10,
    mapScope: 'world',
    mode: 'explorador_mundial',
    doubleGuessUsed: true,
  })
  assert.ok(doubleGuess.finalScore >= 4500 && doubleGuess.finalScore <= 5000)
})

test('roomUsesTeams behaves correctly across all 54 modes and teamFormat variants', () => {
  assert.equal(GEOGUESS_MODES.length, 54)
  const formats = [null, undefined, 'ffa', '1v1', '2v2', '3v3', '4v4', '5v5', '6v6']

  for (const modeDef of GEOGUESS_MODES) {
    for (const fmt of formats) {
      const result = roomUsesTeams(modeDef.id, fmt)
      if (modeDef.id === 'expedicao_cooperativa' || modeDef.id === 'interclasses' || modeDef.id === 'world_battle') {
        const expected = fmt !== 'ffa' && fmt !== '1v1'
        assert.equal(result, expected, `${modeDef.id} with format=${String(fmt)} mismatch`)
      } else {
        assert.equal(result, false, `${modeDef.id} with format=${String(fmt)} must NOT use teams`)
      }
    }
  }
})

test('computeBotRaceProgress supports >60 rounds in 15 minutes without capping at 60', () => {
  const completed = computeBotRaceProgress({
    botId: 'bot_1',
    difficulty: 'hard',
    elapsedSec: 900,
    seed: 'race-seed-900',
  })
  assert.ok(completed > 60, `Expected >60 rounds in 15m, got ${completed}`)
})

test('turmaMatchesAllowed normalizes accents, case, and whitespace', () => {
  assert.equal(turmaMatchesAllowed('6º Ano A', ['6o ano a']), true)
  assert.equal(turmaMatchesAllowed('  3ª  Série   EM - B ', ['3a serie em - b']), true)
  assert.equal(turmaMatchesAllowed('7º Ano B - Manhã', ['7º Ano B']), true)
  assert.equal(turmaMatchesAllowed('8º Ano A', ['9º Ano A']), false)
  assert.equal(turmaMatchesAllowed('8º Ano A', []), true)
})

test('roomLifecycle protects staff hosts, solo rooms, survival leavers, and tempo_extra', () => {
  const nowMs = Date.UTC(2026, 11, 31, 12, 0, 0)
  const past40s = new Date(nowMs - 40_000).toISOString()
  const past120s = new Date(nowMs - 120_000).toISOString()

  // Staff host away for 120s in waiting room must NOT be demoted or closed
  const staffRoom = {
    id: 'r-staff',
    mode: 'world_battle',
    host_player_id: 'teacher-1',
    host_name: 'Prof Ana',
    host_role: 'teacher',
    status: 'waiting',
    current_round: 0,
    round_count: 5,
    round_duration_sec: 60,
    started_at: null,
    ended_at: null,
    created_at: past120s,
    room_config: {
      isLobbyRoom: true,
      hostLastSeenAt: past120s,
      hostAwaySince: past120s,
      participants: [
        {
          playerId: 'student-1',
          playerName: 'João',
          isBot: false,
          isHost: false,
          lastSeenAt: new Date(nowMs - 5_000).toISOString(),
          awaySince: null,
          hasLeft: false,
        },
      ],
    },
  }
  const staffRec = reconcileGeoRoomState(staffRoom, nowMs)
  assert.equal(staffRec.shouldClose, false)
  assert.equal(staffRoom.host_player_id, 'teacher-1')
  assert.equal(staffRoom.status, 'waiting')

  // Solo room with player away for 40s (>25s) must NOT close
  const soloRoom = {
    id: 'r-solo',
    mode: 'explorador_mundial',
    host_player_id: 'student-solo',
    host_name: 'Maria',
    host_role: 'student',
    status: 'playing',
    current_round: 0,
    round_count: 5,
    round_duration_sec: 60,
    started_at: past40s,
    ended_at: null,
    created_at: past40s,
    room_config: {
      isLobbyRoom: false,
      hostLastSeenAt: past40s,
      hostAwaySince: past40s,
      participants: [
        {
          playerId: 'student-solo',
          playerName: 'Maria',
          isBot: false,
          isHost: true,
          lastSeenAt: past40s,
          awaySince: past40s,
          hasLeft: false,
          eliminatedRound: null,
        },
      ],
    },
  }
  const soloRec = reconcileGeoRoomState(soloRoom, nowMs)
  assert.equal(soloRec.shouldClose, false)
  assert.equal(soloRoom.status, 'playing')

  // Survival leaver gets eliminatedRound set to current_round
  const survRoom = {
    id: 'r-surv',
    mode: 'sobrevivencia',
    host_player_id: 'p1',
    host_name: 'P1',
    host_role: 'student',
    status: 'playing',
    current_round: 3,
    round_count: 6,
    round_duration_sec: 40,
    started_at: past120s,
    ended_at: null,
    created_at: past120s,
    room_config: {
      isLobbyRoom: true,
      participants: [
        { playerId: 'p1', playerName: 'P1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null },
        { playerId: 'p2', playerName: 'P2', isBot: false, isHost: false, hasLeft: false, eliminatedRound: null },
      ],
    },
  }
  applyParticipantLeave(survRoom, { playerId: 'p2', isStaff: false }, nowMs)
  assert.equal(survRoom.room_config.participants[1].hasLeft, true)
  assert.equal(survRoom.room_config.participants[1].eliminatedRound, 3)

  // shouldAutoResolveWaitingRound honors tempo_extra and resolves even with 0 locked humans
  const roundStartIso = new Date(nowMs - 80_000).toISOString()
  const timeoutRoom = {
    id: 'r-timeout',
    mode: 'world_battle',
    status: 'playing',
    current_round: 0,
    round_duration_sec: 60,
    round_started_at: roundStartIso,
    rounds_payload: [{ roundIndex: 0, destinationId: 'd1', eventId: null }],
    room_config: {
      participants: [
        {
          playerId: 'h1',
          isBot: false,
          hasLeft: false,
          eliminatedRound: null,
          lastSeenAt: new Date(nowMs).toISOString(),
          roundSubmissions: {},
          activeRoundPowers: { '0': { tempo_extra: { extraSeconds: 30 } } },
        },
      ],
    },
  }
  // 120s elapsed < 60 + 30 + 45s buffer -> must NOT auto-resolve yet
  timeoutRoom.round_started_at = new Date(nowMs - 120_000).toISOString()
  assert.equal(shouldAutoResolveWaitingRound(timeoutRoom, nowMs), false)

  // Clear tempo_extra & simulate 110s elapsed (> 60 + 45s buffer) -> resolves even with 0 humans locked
  timeoutRoom.room_config.participants[0].activeRoundPowers = {}
  timeoutRoom.round_started_at = new Date(nowMs - 110_000).toISOString()
  assert.equal(shouldAutoResolveWaitingRound(timeoutRoom, nowMs), true)
})

test('createGeoMediaToken / verifyGeoMediaToken preserves stepPlayerId and rejects tampering', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role-key'
  const { createGeoMediaToken, verifyGeoMediaToken } = await import(
    '../lib/impacto-play/geoguess/storageServer.ts'
  )
  const token = createGeoMediaToken('dest-123', 'primary', 'room-abc', 2, 'node-5', 'player-99')
  const parsed = verifyGeoMediaToken(token)
  assert.ok(parsed)
  assert.equal(parsed.destId, 'dest-123')
  assert.equal(parsed.slot, 'primary')
  assert.equal(parsed.roomId, 'room-abc')
  assert.equal(parsed.stepIdx, 2)
  assert.equal(parsed.nodeId, 'node-5')
  assert.equal(parsed.stepPlayerId, 'player-99')

  // Without stepPlayerId
  const simpleToken = createGeoMediaToken('dest-456', 'satellite', 'room-xyz', 0)
  const parsedSimple = verifyGeoMediaToken(simpleToken)
  assert.ok(parsedSimple)
  assert.equal(parsedSimple.destId, 'dest-456')
  assert.equal(parsedSimple.slot, 'satellite')
  assert.equal(parsedSimple.stepPlayerId, undefined)

  // Tampering must fail verification
  const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a')
  assert.equal(verifyGeoMediaToken(tampered), null)
})

test('applyParticipantLeave handles deferred settlement, survival end conditions, host transfer, and race unpause', () => {
  const nowMs = Date.UTC(2026, 11, 31, 14, 0, 0)
  const past60s = new Date(nowMs - 60_000).toISOString()

  // 1. Sobrevivência: eliminated player leaves while >=2 alive & >=1 alive human remain -> stays OPEN, preserves eliminatedRound & sets eliminated_left
  const survElimLeave = {
    id: 'surv-1',
    mode: 'sobrevivencia',
    host_player_id: 'h1',
    host_name: 'H1',
    host_role: 'student',
    status: 'playing',
    current_round: 3,
    round_duration_sec: 40,
    started_at: past60s,
    created_at: past60s,
    room_config: {
      isLobbyRoom: true,
      participants: [
        { playerId: 'h1', playerName: 'H1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null },
        { playerId: 'h2', playerName: 'H2', isBot: false, isHost: false, hasLeft: false, eliminatedRound: 1 },
        { playerId: 'b1', playerName: 'Bot', isBot: true, isHost: false, hasLeft: false, eliminatedRound: null },
      ],
    },
  }
  const r1 = applyParticipantLeave(survElimLeave, { playerId: 'h2', isStaff: false }, nowMs)
  assert.equal(r1.closed, false)
  assert.equal(survElimLeave.status, 'playing')
  assert.equal(survElimLeave.room_config.participants[1].eliminatedRound, 1)
  assert.equal(survElimLeave.room_config.participants[1].leftReason, 'eliminated_left')

  // 2. Sobrevivência: alive player leaves reducing alive count to 1 -> closes immediately with survival_last_standing
  const survLastStanding = {
    id: 'surv-2',
    mode: 'sobrevivencia',
    host_player_id: 'h1',
    host_name: 'H1',
    host_role: 'student',
    status: 'playing',
    current_round: 2,
    round_duration_sec: 40,
    started_at: past60s,
    created_at: past60s,
    room_config: {
      isLobbyRoom: true,
      participants: [
        { playerId: 'h1', playerName: 'H1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null },
        { playerId: 'h2', playerName: 'H2', isBot: false, isHost: false, hasLeft: false, eliminatedRound: null },
      ],
    },
  }
  const r2 = applyParticipantLeave(survLastStanding, { playerId: 'h2', isStaff: false }, nowMs)
  assert.equal(r2.closed, true)
  assert.equal(survLastStanding.status, 'finished')
  assert.equal(survLastStanding.room_config.closedReason, 'survival_last_standing')
  assert.equal(survLastStanding.room_config.participants[1].leftReason, 'voluntary_left')

  // 3. Sobrevivência: host leaves while an eliminated spectator and an alive human remain -> transfers host to ALIVE human
  const survHostTransfer = {
    id: 'surv-3',
    mode: 'sobrevivencia',
    host_player_id: 'h1',
    host_name: 'H1',
    host_role: 'student',
    status: 'playing',
    current_round: 2,
    round_duration_sec: 40,
    started_at: past60s,
    created_at: past60s,
    room_config: {
      isLobbyRoom: true,
      participants: [
        { playerId: 'h1', playerName: 'H1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null },
        { playerId: 'elim', playerName: 'Elim', isBot: false, isHost: false, hasLeft: false, eliminatedRound: 0 },
        { playerId: 'alive', playerName: 'Alive', isBot: false, isHost: false, hasLeft: false, eliminatedRound: null },
        { playerId: 'b1', playerName: 'Bot', isBot: true, isHost: false, hasLeft: false, eliminatedRound: null },
      ],
    },
  }
  const r3 = applyParticipantLeave(survHostTransfer, { playerId: 'h1', isStaff: false }, nowMs)
  assert.equal(r3.closed, false)
  assert.equal(survHostTransfer.host_player_id, 'alive')
  assert.equal(survHostTransfer.host_name, 'Alive')
  assert.equal(survHostTransfer.room_config.participants[2].isHost, true)
  assert.equal(survHostTransfer.room_config.participants[1].isHost, false)

  // 4. Corrida Global: player leaves while another human remains -> stays OPEN, voluntary_left, unpauses racePauseStartedAt
  const pauseStartedIso = new Date(nowMs - 10_000).toISOString()
  const originalEndsAtMs = nowMs + 90_000
  const raceLeave = {
    id: 'race-1',
    mode: 'corrida_global',
    host_player_id: 'h1',
    host_name: 'H1',
    host_role: 'student',
    status: 'playing',
    current_round: 0,
    round_duration_sec: 180,
    started_at: past60s,
    created_at: past60s,
    room_config: {
      isLobbyRoom: true,
      raceClockStartedAt: past60s,
      racePauseStartedAt: pauseStartedIso,
      racePausedTotalMs: 5_000,
      raceEndsAt: new Date(originalEndsAtMs).toISOString(),
      participants: [
        { playerId: 'h1', playerName: 'H1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null },
        { playerId: 'h2', playerName: 'H2', isBot: false, isHost: false, hasLeft: false, eliminatedRound: null },
      ],
    },
  }
  const r4 = applyParticipantLeave(raceLeave, { playerId: 'h1', isStaff: false }, nowMs)
  assert.equal(r4.closed, false)
  assert.equal(raceLeave.status, 'playing')
  assert.equal(raceLeave.room_config.participants[0].leftReason, 'voluntary_left')
  assert.equal(raceLeave.room_config.racePauseStartedAt, null)
  assert.equal(raceLeave.room_config.racePausedTotalMs, 15_000)
  assert.equal(new Date(raceLeave.room_config.raceEndsAt).getTime(), originalEndsAtMs + 10_000)

  // 5. Duelo / World Battle / Cooperativa / Interclasses: stays open until last human leaves
  for (const mode of ['duelo_geografico', 'world_battle', 'expedicao_cooperativa', 'interclasses']) {
    const mRoom = {
      id: `m-${mode}`,
      mode,
      host_player_id: 'p1',
      host_name: 'P1',
      host_role: 'student',
      status: 'playing',
      current_round: 0,
      round_duration_sec: 45,
      started_at: past60s,
      created_at: past60s,
      room_config: {
        isLobbyRoom: true,
        participants: [
          { playerId: 'p1', playerName: 'P1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null },
          { playerId: 'p2', playerName: 'P2', isBot: false, isHost: false, hasLeft: false, eliminatedRound: null },
        ],
      },
    }
    const first = applyParticipantLeave(mRoom, { playerId: 'p1', isStaff: false }, nowMs)
    assert.equal(first.closed, false, `${mode} should stay open while p2 remains`)
    assert.equal(first.checkRoundResolution, true, `${mode} should check round resolution`)
    assert.equal(mRoom.room_config.participants[0].leftReason, 'voluntary_left')

    const second = applyParticipantLeave(mRoom, { playerId: 'p2', isStaff: false }, nowMs)
    assert.equal(second.closed, true, `${mode} should close when last human leaves`)
    assert.equal(mRoom.status, 'finished')
  }
})

test('sortGeoMatchParticipants orders sobrevivencia and corrida_global deterministically', () => {
  const survivalParts = [
    { playerId: 'elim-r0-hi', eliminatedRound: 0, hasLeft: false, totalScore: 9999, roundSubmissions: { '0': {} } },
    { playerId: 'alive-low', eliminatedRound: null, hasLeft: false, totalScore: 2000, roundSubmissions: { '0': {}, '1': {}, '2': {} } },
    { playerId: 'elim-r2-lo', eliminatedRound: 2, hasLeft: false, totalScore: 1000, roundSubmissions: { '0': {}, '1': {}, '2': {} } },
    { playerId: 'elim-r2-hi', eliminatedRound: 2, hasLeft: false, totalScore: 4500, roundSubmissions: { '0': {}, '1': {}, '2': {} } },
    { playerId: 'left-r2', eliminatedRound: 2, hasLeft: true, totalScore: 4500, roundSubmissions: { '0': {}, '1': {}, '2': {}, '3': {} } },
    { playerId: 'alive-hi', eliminatedRound: null, hasLeft: false, totalScore: 6000, roundSubmissions: { '0': {}, '1': {}, '2': {} } },
  ]
  assert.deepEqual(
    sortGeoMatchParticipants(survivalParts, 'sobrevivencia').map(p => p.playerId),
    ['alive-hi', 'alive-low', 'left-r2', 'elim-r2-hi', 'elim-r2-lo', 'elim-r0-hi']
  )

  const raceParts = [
    { playerId: 'p-left', hasLeft: true, totalScore: 5000, roundSubmissions: { '0': {}, '1': {} } },
    { playerId: 'p-stay', hasLeft: false, totalScore: 5000, roundSubmissions: { '0': {}, '1': {} } },
    { playerId: 'p-more-rounds', hasLeft: false, totalScore: 5000, roundSubmissions: { '0': {}, '1': {}, '2': {} } },
    { playerId: 'p-top', hasLeft: false, totalScore: 7200, roundSubmissions: { '0': {}, '1': {} } },
  ]
  assert.deepEqual(
    sortGeoMatchParticipants(raceParts, 'corrida_global').map(p => p.playerId),
    ['p-top', 'p-more-rounds', 'p-stay', 'p-left']
  )
})

test('syncExpiredRaceParticipants prevents deadlocks while protecting active racers', () => {
  const nowMs = Date.UTC(2026, 11, 31, 16, 0, 0)
  const totalSec = 180
  const room = {
    id: 'race-sync-1',
    mode: 'corrida_global',
    host_player_id: 'p1',
    host_name: 'P1',
    host_role: 'student',
    status: 'playing',
    current_round: 0,
    round_duration_sec: totalSec,
    started_at: new Date(nowMs - 200_000).toISOString(),
    created_at: new Date(nowMs - 200_000).toISOString(),
    room_config: {
      isLobbyRoom: true,
      totalTimeSec: totalSec,
      participants: [
        // Finished already
        {
          playerId: 'p1',
          playerName: 'P1',
          isBot: false,
          hasLeft: false,
          raceClockStartedAt: new Date(nowMs - 190_000).toISOString(),
          raceFinishedAt: new Date(nowMs - 5_000).toISOString(),
          lastSeenAt: new Date(nowMs).toISOString(),
        },
        // Active player still playing with 60s left -> MUST NOT be cut off
        {
          playerId: 'p-active',
          playerName: 'Active',
          isBot: false,
          hasLeft: false,
          raceClockStartedAt: new Date(nowMs - 120_000).toISOString(),
          raceFinishedAt: null,
          lastSeenAt: new Date(nowMs - 5_000).toISOString(),
          awaySince: null,
          racePauseStartedAt: null,
        },
        // Clock expired (200s elapsed >= 180s) but missing raceFinishedAt -> MUST be stamped
        {
          playerId: 'p-expired',
          playerName: 'Expired',
          isBot: false,
          hasLeft: false,
          raceClockStartedAt: new Date(nowMs - 200_000).toISOString(),
          raceFinishedAt: null,
          lastSeenAt: new Date(nowMs - 1_000).toISOString(),
        },
        // Away > 45s while p1 waits -> MUST be auto-finished
        {
          playerId: 'p-away',
          playerName: 'Away',
          isBot: false,
          hasLeft: false,
          raceClockStartedAt: new Date(nowMs - 100_000).toISOString(),
          raceFinishedAt: null,
          awaySince: new Date(nowMs - 50_000).toISOString(),
          lastSeenAt: new Date(nowMs - 50_000).toISOString(),
        },
        // Paused > 60s while p1 waits -> MUST be auto-resumed (not killed yet)
        {
          playerId: 'p-paused',
          playerName: 'Paused',
          isBot: false,
          hasLeft: false,
          raceClockStartedAt: new Date(nowMs - 120_000).toISOString(),
          racePauseStartedAt: new Date(nowMs - 65_000).toISOString(),
          racePausedTotalMs: 0,
          raceFinishedAt: null,
          lastSeenAt: new Date(nowMs - 2_000).toISOString(),
        },
        // Never started clock after 200s while p1 waits -> MUST auto-start clock
        {
          playerId: 'p-unstarted',
          playerName: 'Unstarted',
          isBot: false,
          hasLeft: false,
          raceClockStartedAt: null,
          raceFinishedAt: null,
          lastSeenAt: new Date(nowMs - 2_000).toISOString(),
        },
      ],
    },
  }

  const res = syncExpiredRaceParticipants(room, nowMs)
  assert.equal(res.mutated, true)

  const byId = Object.fromEntries(room.room_config.participants.map(p => [p.playerId, p]))
  assert.equal(byId['p-active'].raceFinishedAt, null)
  assert.ok(byId['p-expired'].raceFinishedAt)
  assert.ok(byId['p-away'].raceFinishedAt)
  assert.equal(byId['p-paused'].racePauseStartedAt, null)
  assert.equal(byId['p-paused'].raceFinishedAt, null)
  assert.ok(byId['p-paused'].racePausedTotalMs >= 65_000)
  assert.ok(byId['p-unstarted'].raceClockStartedAt)
  assert.equal(isGlobalRaceRoomExpired(room, nowMs, 0), false)

  // If the only remaining active player leaves while p1 already finished -> room MUST close immediately
  const leaveRes = applyParticipantLeave(room, { playerId: 'p-active', isStaff: false }, nowMs)
  assert.equal(leaveRes.closed, false) // p-paused & p-unstarted still active
  assert.equal(byId['p-active'].leftReason, 'voluntary_left')
  assert.ok(byId['p-active'].raceFinishedAt)

  applyParticipantLeave(room, { playerId: 'p-paused', isStaff: false }, nowMs)
  const finalLeave = applyParticipantLeave(room, { playerId: 'p-unstarted', isStaff: false }, nowMs)
  assert.equal(finalLeave.closed, true)
  assert.equal(room.status, 'finished')
  assert.equal(room.room_config.closedReason, 'race_expired')
})

test('survival keeps room alive with bots after human elimination/leave and simulates to single champion', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://example.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role-key'

  const {
    advanceSurvivalBots,
    buildGeoMatchSummaryReadOnly,
    getPlayedRoundIndices,
    resolveMultiplayerRound,
  } = await import('../lib/impacto-play/geoguess/storageServer.ts')
  const { GEOGUESS_DESTINATIONS_SEED } = await import('../lib/impacto-play/geoguess/destinationsSeed.ts')

  const makeMockSb = () => {
    const emptyQuery = {
      select: () => emptyQuery,
      eq: () => emptyQuery,
      neq: () => emptyQuery,
      in: () => emptyQuery,
      limit: () => Promise.resolve({ data: [], error: null }),
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      then: (resolve) => Promise.resolve({ data: [], error: null }).then(resolve),
    }
    return {
      from: () => emptyQuery,
    }
  }
  const sb = makeMockSb()
  const nowMs = Date.UTC(2026, 11, 31, 18, 0, 0)
  const past30s = new Date(nowMs - 30_000).toISOString()

  // 1. Lifecycle pure helpers: last alive human leaves while eliminated human spectator + 2 bots remain
  const survLeaveOpen = {
    id: 'surv-bots-alive',
    mode: 'sobrevivencia',
    host_player_id: 'h-alive',
    host_name: 'Alive',
    host_role: 'student',
    status: 'playing',
    current_round: 2,
    round_duration_sec: 40,
    started_at: past30s,
    created_at: past30s,
    room_config: {
      isLobbyRoom: true,
      participants: [
        { playerId: 'h-alive', playerName: 'Alive', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null, roundSubmissions: { '0': {} } },
        { playerId: 'h-elim', playerName: 'Elim', isBot: false, isHost: false, hasLeft: false, eliminatedRound: 0, roundSubmissions: { '0': {} } },
        { playerId: 'b1', playerName: 'Bot 1', isBot: true, isHost: false, hasLeft: false, eliminatedRound: null, roundSubmissions: { '0': {} } },
        { playerId: 'b2', playerName: 'Bot 2', isBot: true, isHost: false, hasLeft: false, eliminatedRound: null, roundSubmissions: { '0': {} } },
      ],
    },
  }
  const leaveKeepOpen = applyParticipantLeave(survLeaveOpen, { playerId: 'h-alive', isStaff: false }, nowMs)
  assert.equal(leaveKeepOpen.closed, false)
  assert.equal(survLeaveOpen.status, 'playing')
  assert.equal(survLeaveOpen.room_config.survivalBotAutoplay, true)
  assert.ok(survLeaveOpen.room_config.survivalNextBotRoundAt)
  assert.equal(hasUnresolvedSurvivalBotMatch(survLeaveOpen), true)
  assert.equal(shouldAdvanceSurvivalBots(survLeaveOpen, nowMs), false)
  assert.equal(
    shouldAdvanceSurvivalBots(survLeaveOpen, nowMs + GEO_ROOM_LIFECYCLE_LIMITS.SURVIVAL_BOT_STEP_INTERVAL_MS + 100),
    true
  )

  // 2. Lifecycle pure helper: last active human leaves leaving 2+ bots alive -> signals needsSurvivalBotSimulation
  const survNeedSim = {
    id: 'surv-need-sim',
    mode: 'sobrevivencia',
    host_player_id: 'h1',
    host_name: 'H1',
    host_role: 'student',
    status: 'playing',
    current_round: 1,
    round_duration_sec: 40,
    started_at: past30s,
    created_at: past30s,
    room_config: {
      isLobbyRoom: true,
      participants: [
        { playerId: 'h1', playerName: 'H1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null, roundSubmissions: { '0': {} } },
        { playerId: 'b1', playerName: 'Bot 1', isBot: true, isHost: false, hasLeft: false, eliminatedRound: null, roundSubmissions: { '0': {} } },
        { playerId: 'b2', playerName: 'Bot 2', isBot: true, isHost: false, hasLeft: false, eliminatedRound: null, roundSubmissions: { '0': {} } },
      ],
    },
  }
  const leaveNeedSim = applyParticipantLeave(survNeedSim, { playerId: 'h1', isStaff: false }, nowMs)
  assert.equal(leaveNeedSim.closed, true)
  assert.equal(leaveNeedSim.needsSurvivalBotSimulation, true)

  // 3. sortGeoMatchParticipants puts non-voluntary_left above voluntary_left at the same eliminatedRound
  const survTie = [
    { playerId: 'vol', eliminatedRound: 2, hasLeft: true, leftReason: 'voluntary_left', totalScore: 9000, roundSubmissions: { '0': {}, '1': {}, '2': {} } },
    { playerId: 'fought', eliminatedRound: 2, hasLeft: false, leftReason: null, totalScore: 3000, roundSubmissions: { '0': {}, '1': {}, '2': {} } },
    { playerId: 'champ', eliminatedRound: null, hasLeft: false, leftReason: null, totalScore: 5000, roundSubmissions: { '0': {}, '1': {}, '2': {}, '3': {} } },
  ]
  assert.deepEqual(
    sortGeoMatchParticipants(survTie, 'sobrevivencia').map(p => p.playerId),
    ['champ', 'fought', 'vol']
  )

  // 4. Integration: 1 human + 4 bots — human eliminated in R0 -> room stays OPEN, bots advance step-by-step then fastForward to single champion
  const seeds = GEOGUESS_DESTINATIONS_SEED.slice(0, 10)
  const room = {
    id: 'surv-int-5',
    code: '123456',
    host_player_id: 'human-1',
    host_name: 'Cecília',
    host_role: 'student',
    mode: 'sobrevivencia',
    title: 'Sobrevivência Teste',
    turma_nome: '6º A',
    serie_nome: '6º',
    segment: 'ef2',
    is_private: false,
    allow_bots: true,
    bot_difficulty: 'medium',
    max_players: 100,
    round_count: 6,
    round_duration_sec: 40,
    status: 'playing',
    current_round: 0,
    round_started_at: past30s,
    rounds_payload: seeds.slice(0, 6).map((d, idx) => ({
      roundIndex: idx,
      destinationId: d.id,
      eventId: null,
    })),
    room_config: {
      mode: 'sobrevivencia',
      segment: 'ef2',
      isLobbyRoom: true,
      unlimitedRounds: true,
      participants: [
        {
          playerId: 'human-1',
          playerName: 'Cecília',
          turma: '6º A',
          serie: '6º',
          team: null,
          avatarUrl: '/play/avatars/default-impacto.png',
          markerId: 'marker_pin_cyan',
          effectId: 'effect_pulse',
          isBot: false,
          isHost: true,
          energy: 0,
          totalScore: 0,
          eliminatedRound: null,
          powersUsedCount: {},
          activeRoundPowers: {},
          roundSubmissions: {
            '0': {
              lat: null,
              lng: null,
              distanceKm: 20015,
              roundScore: 0,
              hitCountry: false,
              hitCity: false,
              moments: [],
              timedOut: true,
              lockedAt: new Date(nowMs).toISOString(),
            },
          },
        },
        ...['b1', 'b2', 'b3', 'b4'].map((bid, i) => ({
          playerId: bid,
          playerName: `Bot ${i + 1}`,
          turma: 'Arena',
          serie: '',
          team: null,
          avatarUrl: '/play/avatars/default-impacto.png',
          markerId: 'marker_pin_cyan',
          effectId: 'effect_pulse',
          isBot: true,
          isHost: false,
          energy: 0,
          totalScore: 0,
          eliminatedRound: null,
          powersUsedCount: {},
          activeRoundPowers: {},
          roundSubmissions: {},
        })),
      ],
    },
    started_at: past30s,
    ended_at: null,
    created_at: past30s,
  }

  const r0Res = await resolveMultiplayerRound({
    sb,
    room,
    roundIndex: 0,
    destination: seeds[0],
    applyTimeoutToMissing: true,
    nowMs,
  })
  assert.equal(r0Res.shouldFinish, false, 'Survival MUST NOT finish when 4 bots are still alive after human elimination')
  assert.equal(room.status, 'revealing')
  assert.equal(room.room_config.survivalBotAutoplay, true)
  assert.deepEqual(r0Res.eliminatedPlayerIds, ['human-1'])

  // Advance 1 step (after timer elapses) -> eliminates 1 bot (R1), 3 remain alive
  const step1 = await advanceSurvivalBots(
    sb,
    room,
    nowMs + GEO_ROOM_LIFECYCLE_LIMITS.SURVIVAL_BOT_STEP_INTERVAL_MS + 5000
  )
  assert.equal(step1.roundsSimulated, 1)
  assert.equal(step1.finished, false)
  assert.equal(room.current_round, 1)
  assert.equal(room.room_config.participants.filter(p => p.eliminatedRound === null).length, 3)

  // Fast-forward remaining bots to single champion
  const ff = await advanceSurvivalBots(sb, room, nowMs + 10_000, { fastForward: true })
  assert.equal(ff.finished, true)
  assert.equal(room.status, 'finished')
  assert.equal(room.room_config.closedReason, 'survival_last_standing')
  const survivors = room.room_config.participants.filter(p => p.eliminatedRound === null && !p.hasLeft)
  assert.equal(survivors.length, 1)
  assert.equal(survivors[0].isBot, true)

  // getPlayedRoundIndices returns ONLY the human's submitted rounds (fair maxPossibleScore)
  assert.deepEqual(getPlayedRoundIndices(room, room.room_config.participants[0]), [0])

  // Summary contains totalMatchRounds, full survivalArenaTimeline, and winner stats
  const summary = await buildGeoMatchSummaryReadOnly({
    sb,
    room,
    viewerPlayerId: 'human-1',
  })
  assert.ok(summary)
  assert.equal(summary.totalMatchRounds, 4)
  assert.equal(summary.survivalArenaTimeline.length, 4)
  assert.equal(summary.survivalArenaTimeline[0].playedByViewer, true)
  assert.equal(summary.survivalArenaTimeline[3].playedByViewer, false)
  assert.equal(summary.podium[0].playerId, survivors[0].playerId)
  assert.equal(summary.podium[0].survivedAll, true)
  assert.equal(summary.podium[0].roundsCompleted, 4)
  assert.ok(typeof summary.podium[0].avgErrorKm === 'number' && summary.podium[0].avgErrorKm >= 0)
  assert.ok(typeof summary.podium[0].bestErrorKm === 'number' && summary.podium[0].bestErrorKm >= 0)
  assert.equal(summary.podium[summary.podium.length - 1].playerId, 'human-1')
  assert.equal(summary.podium[summary.podium.length - 1].eliminatedRound, 0)

  // 5. Buffer extension: 1 human + 8 bots with only 3 initial rounds in rounds_payload -> fastForward extends curated buffer cleanly to single champion
  const room8 = structuredClone(room)
  room8.id = 'surv-int-9'
  room8.rounds_payload = seeds.slice(0, 3).map((d, idx) => ({
    roundIndex: idx,
    destinationId: d.id,
    eventId: null,
  }))
  room8.round_count = 3
  room8.current_round = 0
  room8.status = 'revealing'
  room8.ended_at = null
  room8.room_config.closedReason = null
  room8.room_config.survivalBotAutoplay = true
  room8.room_config.participants = [
    {
      ...room.room_config.participants[0],
      eliminatedRound: 0,
      roundSubmissions: {
        '0': { lat: null, lng: null, distanceKm: 20015, roundScore: 0, hitCountry: false, hitCity: false, moments: [], timedOut: true, lockedAt: new Date(nowMs).toISOString() },
      },
    },
    ...['b1', 'b2', 'b3', 'b4', 'b5', 'b6', 'b7', 'b8'].map((bid, i) => ({
      playerId: bid,
      playerName: `Bot ${i + 1}`,
      turma: 'Arena',
      serie: '',
      team: null,
      avatarUrl: '/play/avatars/default-impacto.png',
      markerId: 'marker_pin_cyan',
      effectId: 'effect_pulse',
      isBot: true,
      isHost: false,
      energy: 0,
      totalScore: 0,
      eliminatedRound: null,
      powersUsedCount: {},
      activeRoundPowers: {},
      roundSubmissions: {
        '0': { lat: 0, lng: 0, distanceKm: 100 + i * 20, roundScore: 4500 - i * 100, hitCountry: true, hitCity: false, moments: [], timedOut: false, lockedAt: new Date(nowMs).toISOString() },
      },
    })),
  ]
  const ff8 = await advanceSurvivalBots(sb, room8, nowMs + 10_000, { fastForward: true })
  assert.equal(ff8.finished, true)
  assert.equal(ff8.roundsSimulated, 7)
  assert.equal(room8.room_config.participants.filter(p => p.eliminatedRound === null).length, 1)
  assert.ok(room8.rounds_payload.length >= 8, `Expected buffer >= 8, got ${room8.rounds_payload.length}`)
})

test('roundSync barrier synchronizes match/round starts, prevents premature timeout, and releases on ready/leave/timeout', () => {
  const nowMs = Date.UTC(2026, 11, 31, 19, 0, 0)

  // Solo (< 2 humans): no barrier needed
  assert.equal(createRoundSyncBarrier(0, ['p1'], nowMs), null)

  // 2-human Corrida Global Round 0 barrier
  const barrier = createRoundSyncBarrier(0, ['p1', 'p2'], nowMs)
  assert.ok(barrier)
  const raceRoom = {
    id: 'race-sync-barrier',
    mode: 'corrida_global',
    host_player_id: 'p1',
    host_name: 'P1',
    host_role: 'student',
    status: 'playing',
    current_round: 0,
    round_duration_sec: 180,
    round_started_at: null,
    started_at: new Date(nowMs).toISOString(),
    created_at: new Date(nowMs).toISOString(),
    room_config: {
      isLobbyRoom: true,
      totalTimeSec: 180,
      roundSync: barrier,
      participants: [
        { playerId: 'p1', playerName: 'P1', isBot: false, hasLeft: false, eliminatedRound: null, lastSeenAt: new Date(nowMs).toISOString() },
        { playerId: 'p2', playerName: 'P2', isBot: false, hasLeft: false, eliminatedRound: null, lastSeenAt: new Date(nowMs).toISOString() },
      ],
    },
  }

  // Only p1 ready -> stays unreleased
  raceRoom.room_config.roundSync.readyPlayerIds.push('p1')
  const rWait = reconcileRoundSyncBarrier(raceRoom, nowMs + 1000)
  assert.equal(rWait.released, false)
  assert.equal(rWait.mutated, false)
  assert.equal(raceRoom.room_config.raceEndsAt, undefined)

  // p2 ready -> releases simultaneously for all humans and stamps shared race clock
  raceRoom.room_config.roundSync.readyPlayerIds.push('p2')
  const releaseNow = nowMs + 2500
  const rGo = reconcileRoundSyncBarrier(raceRoom, releaseNow)
  assert.equal(rGo.released, true)
  assert.equal(rGo.mutated, true)
  const expectedGoMs = releaseNow + GEO_ROOM_LIFECYCLE_LIMITS.ROUND_SYNC_COUNTDOWN_MS
  assert.equal(new Date(raceRoom.room_config.roundSync.goAt).getTime(), expectedGoMs)
  assert.equal(new Date(raceRoom.round_started_at).getTime(), expectedGoMs)
  assert.equal(new Date(raceRoom.room_config.raceClockStartedAt).getTime(), expectedGoMs)
  assert.equal(new Date(raceRoom.room_config.raceEndsAt).getTime(), expectedGoMs + 180_000)
  assert.equal(raceRoom.room_config.participants[0].raceClockStartedAt, raceRoom.room_config.raceClockStartedAt)
  assert.equal(raceRoom.room_config.participants[1].raceEndsAt, raceRoom.room_config.raceEndsAt)

  // Classic round-based barrier prevents shouldAutoResolveWaitingRound while loading
  const duelBarrier = createRoundSyncBarrier(1, ['d1', 'd2'], nowMs)
  const duelRoom = {
    id: 'duel-sync',
    mode: 'duelo_geografico',
    host_player_id: 'd1',
    host_name: 'D1',
    host_role: 'student',
    status: 'playing',
    current_round: 1,
    round_duration_sec: 45,
    round_started_at: new Date(nowMs - 120_000).toISOString(),
    rounds_payload: [{ roundIndex: 0, destinationId: 'a' }, { roundIndex: 1, destinationId: 'b' }],
    created_at: new Date(nowMs - 120_000).toISOString(),
    room_config: {
      isLobbyRoom: true,
      roundSync: duelBarrier,
      participants: [
        { playerId: 'd1', playerName: 'D1', isBot: false, hasLeft: false, eliminatedRound: null, roundSubmissions: {} },
        { playerId: 'd2', playerName: 'D2', isBot: false, hasLeft: false, eliminatedRound: null, roundSubmissions: {} },
      ],
    },
  }
  assert.equal(shouldAutoResolveWaitingRound(duelRoom, nowMs), false)

  // Timeout auto-release after 15s even if nobody reported ready
  const rTimeout = reconcileRoundSyncBarrier(duelRoom, nowMs + GEO_ROOM_LIFECYCLE_LIMITS.ROUND_SYNC_TIMEOUT_MS + 100)
  assert.equal(rTimeout.released, true)
  assert.ok(duelRoom.room_config.roundSync.countdownStartAt)

  // Leaving while barrier is unreleased triggers immediate release for remaining ready player
  const leaveBarrier = createRoundSyncBarrier(0, ['l1', 'l2'], nowMs)
  leaveBarrier.readyPlayerIds.push('l1')
  const leaveRoom = {
    id: 'leave-sync',
    mode: 'world_battle',
    host_player_id: 'l1',
    host_name: 'L1',
    host_role: 'student',
    status: 'playing',
    current_round: 0,
    round_duration_sec: 45,
    started_at: new Date(nowMs).toISOString(),
    created_at: new Date(nowMs).toISOString(),
    room_config: {
      isLobbyRoom: true,
      roundSync: leaveBarrier,
      participants: [
        { playerId: 'l1', playerName: 'L1', isBot: false, isHost: true, hasLeft: false, eliminatedRound: null },
        { playerId: 'l2', playerName: 'L2', isBot: false, isHost: false, hasLeft: false, eliminatedRound: null },
      ],
    },
  }
  applyParticipantLeave(leaveRoom, { playerId: 'l2', isStaff: false }, nowMs + 500)
  assert.ok(leaveRoom.room_config.roundSync.countdownStartAt)
  assert.ok(leaveRoom.room_config.roundSync.goAt)
})

test('resolveMultiplayerRound initializes nextRoundReady and shouldAdvanceRevealingRound enforces collaborative readiness', async () => {
  const { resolveMultiplayerRound } = await import('../lib/impacto-play/geoguess/storageServer.ts')
  const { GEOGUESS_DESTINATIONS_SEED } = await import('../lib/impacto-play/geoguess/destinationsSeed.ts')
  const nowMs = Date.UTC(2026, 11, 31, 20, 0, 0)
  const past30s = new Date(nowMs - 30_000).toISOString()
  const dest = GEOGUESS_DESTINATIONS_SEED[0]

  const room = {
    id: 'multi-ready-test',
    mode: 'duelo_geografico',
    segment: 'ef2',
    host_player_id: 'p1',
    host_name: 'P1',
    host_role: 'student',
    is_private: false,
    max_players: 2,
    round_count: 5,
    round_duration_sec: 60,
    status: 'playing',
    current_round: 0,
    round_started_at: past30s,
    rounds_payload: [
      { roundIndex: 0, destinationId: dest.id, eventId: null },
      { roundIndex: 1, destinationId: GEOGUESS_DESTINATIONS_SEED[1].id, eventId: null },
    ],
    room_config: {
      isLobbyRoom: true,
      participants: [
        {
          playerId: 'p1',
          playerName: 'Ana',
          isBot: false,
          isHost: true,
          hasLeft: false,
          eliminatedRound: null,
          totalScore: 0,
          roundSubmissions: {
            '0': { lat: dest.lat, lng: dest.lng, distanceKm: 0, roundScore: 5000, hitCountry: true, hitCity: true, moments: [], lockedAt: new Date(nowMs).toISOString() },
          },
          lastSeenAt: new Date(nowMs).toISOString(),
          awaySince: null,
        },
        {
          playerId: 'p2',
          playerName: 'Beto',
          isBot: false,
          isHost: false,
          hasLeft: false,
          eliminatedRound: null,
          totalScore: 0,
          roundSubmissions: {
            '0': { lat: dest.lat, lng: dest.lng, distanceKm: 100, roundScore: 4500, hitCountry: true, hitCity: false, moments: [], lockedAt: new Date(nowMs).toISOString() },
          },
          lastSeenAt: new Date(nowMs).toISOString(),
          awaySince: past30s,
        },
      ],
    },
    started_at: past30s,
    ended_at: null,
    created_at: past30s,
  }

  const res = await resolveMultiplayerRound({
    sb: {},
    room,
    roundIndex: 0,
    destination: dest,
    applyTimeoutToMissing: false,
    nowMs,
  })
  assert.equal(res.shouldFinish, false)
  assert.equal(room.status, 'revealing')
  assert.ok(room.room_config.nextRoundReady)
  assert.equal(room.room_config.nextRoundReady.roundIndex, 0)
  assert.deepEqual(room.room_config.nextRoundReady.readyPlayerIds, [])

  // 0/2 ready (even with p2 away > 25s) -> MUST NOT advance
  assert.equal(shouldAdvanceRevealingRound(room, nowMs), false)

  // Reset p2 to present, p1 marks ready -> 1/2 ready -> MUST NOT advance
  room.room_config.participants[1].awaySince = null
  room.room_config.nextRoundReady.readyPlayerIds = ['p1']
  assert.equal(shouldAdvanceRevealingRound(room, nowMs), false)

  // 2/2 ready -> MUST advance
  room.room_config.nextRoundReady.readyPlayerIds = ['p1', 'p2']
  assert.equal(shouldAdvanceRevealingRound(room, nowMs), true)

  // Mismatched roundIndex -> MUST NOT advance
  room.room_config.nextRoundReady.roundIndex = 1
  assert.equal(shouldAdvanceRevealingRound(room, nowMs), false)
  room.room_config.nextRoundReady.roundIndex = 0

  // 1/2 ready + second player away > 25s -> MUST advance
  room.room_config.nextRoundReady.readyPlayerIds = ['p1']
  room.room_config.participants[1].awaySince = new Date(
    nowMs - GEO_ROOM_LIFECYCLE_LIMITS.AWAY_GRACE_MS - 1_000
  ).toISOString()
  assert.equal(shouldAdvanceRevealingRound(room, nowMs), true)

  // 1/2 ready + second player leaves -> MUST advance
  room.room_config.participants[1].awaySince = null
  room.room_config.participants[1].hasLeft = true
  assert.equal(shouldAdvanceRevealingRound(room, nowMs), true)

  // Eliminated survival player is ignored when checking active humans
  room.mode = 'sobrevivencia'
  room.room_config.participants[1].hasLeft = false
  room.room_config.participants[1].eliminatedRound = 0
  room.room_config.nextRoundReady.readyPlayerIds = ['p1']
  assert.equal(shouldAdvanceRevealingRound(room, nowMs), true)
})

test('corrida_global personal pause/resume takes precedence even when room_config.raceEndsAt is set', () => {
  const nowMs = Date.now()
  const totalMs = 180_000
  const startIso = new Date(nowMs - 60_000).toISOString()
  const pauseIso = new Date(nowMs - 10_000).toISOString()
  const room = {
    id: 'race-personal-pause',
    mode: 'corrida_global',
    host_player_id: 'p1',
    host_name: 'P1',
    host_role: 'student',
    status: 'playing',
    current_round: 0,
    round_duration_sec: 180,
    started_at: startIso,
    created_at: startIso,
    room_config: {
      isLobbyRoom: true,
      totalTimeSec: 180,
      raceClockStartedAt: startIso,
      raceEndsAt: new Date(nowMs - 5_000).toISOString(),
      participants: [
        {
          playerId: 'p1',
          playerName: 'P1',
          isBot: false,
          hasLeft: false,
          eliminatedRound: null,
          lastSeenAt: new Date(nowMs).toISOString(),
          raceClockStartedAt: startIso,
          raceEndsAt: new Date(nowMs + 120_000).toISOString(),
          racePauseStartedAt: pauseIso,
          racePausedTotalMs: 5_000,
          raceFinishedAt: null,
        },
        {
          playerId: 'p2',
          playerName: 'P2',
          isBot: false,
          hasLeft: false,
          eliminatedRound: null,
          lastSeenAt: new Date(nowMs).toISOString(),
          raceClockStartedAt: startIso,
          raceEndsAt: new Date(nowMs - 5_000).toISOString(),
          racePauseStartedAt: null,
          racePausedTotalMs: 0,
          raceFinishedAt: new Date(nowMs - 5_000).toISOString(),
        },
      ],
    },
  }

  const p1 = room.room_config.participants[0]
  // Elapsed while paused = (pauseIso - startIso) - pausedTotalMs = 50s - 5s = 45s -> 135s remaining
  assert.equal(getParticipantRaceRemainingMs(p1, totalMs, nowMs), 135_000)
  assert.equal(isParticipantRaceExpired(p1, totalMs, nowMs, 0), false)
  // Room MUST NOT be considered expired while p1 still has a paused personal clock
  assert.equal(isGlobalRaceRoomExpired(room, nowMs, 0), false)

  // Resume p1 after 10s pause -> pausedTotalMs becomes 15s, remaining stays 135s
  p1.racePausedTotalMs += 10_000
  p1.racePauseStartedAt = null
  assert.equal(getParticipantRaceRemainingMs(p1, totalMs, nowMs), 135_000)
  assert.equal(isParticipantRaceExpired(p1, totalMs, nowMs, 0), false)
  assert.equal(isGlobalRaceRoomExpired(room, nowMs, 0), false)
})

function createMockRematchSupabase() {
  const rooms = new Map()
  const configRows = new Map()
  const clone = obj => (obj === undefined ? undefined : structuredClone(obj))

  const makeQuery = table => {
    let op = 'select'
    let payload = null
    const eqFilters = []
    const inFilters = []
    const neqFilters = []

    const applyFilters = rows =>
      rows.filter(row => {
        for (const [k, v] of eqFilters) {
          if (row[k] !== v) return false
        }
        for (const [k, arr] of inFilters) {
          if (!arr.includes(row[k])) return false
        }
        for (const [k, v] of neqFilters) {
          if (row[k] === v) return false
        }
        return true
      })

    const getStore = () => {
      if (table === 'play_geoguess_rooms') return rooms
      if (table === 'configuracoes') return configRows
      return new Map()
    }

    const execute = async () => {
      const store = getStore()
      if (op === 'insert') {
        const key = table === 'configuracoes' ? payload.chave : payload.id
        if (store.has(key)) {
          return { data: null, error: { code: '23505', message: 'duplicate key value' } }
        }
        store.set(key, clone(payload))
        return { data: clone(payload), error: null }
      }
      if (op === 'upsert') {
        const key = table === 'configuracoes' ? payload.chave : payload.id
        store.set(key, clone(payload))
        return { data: clone(payload), error: null }
      }
      if (op === 'update') {
        const matched = applyFilters(Array.from(store.values()))
        for (const r of matched) {
          Object.assign(r, clone(payload))
        }
        return { data: clone(matched), error: null }
      }
      if (op === 'delete') {
        const matched = applyFilters(Array.from(store.values()))
        for (const r of matched) {
          const key = table === 'configuracoes' ? r.chave : r.id
          store.delete(key)
        }
        return { data: null, error: null }
      }
      // select
      const matched = applyFilters(Array.from(store.values()))
      return { data: clone(matched), error: null }
    }

    const q = {
      select() {
        return q
      },
      insert(v) {
        op = 'insert'
        payload = v
        return q
      },
      upsert(v) {
        op = 'upsert'
        payload = v
        return q
      },
      update(v) {
        op = 'update'
        payload = v
        return q
      },
      delete() {
        op = 'delete'
        return q
      },
      eq(k, v) {
        eqFilters.push([k, v])
        return q
      },
      in(k, arr) {
        inFilters.push([k, arr])
        return q
      },
      neq(k, v) {
        neqFilters.push([k, v])
        return q
      },
      order() {
        return q
      },
      limit() {
        return q
      },
      async maybeSingle() {
        const res = await execute()
        if (res.error) return res
        const arr = Array.isArray(res.data) ? res.data : res.data ? [res.data] : []
        return { data: arr[0] ?? null, error: null }
      },
      then(resolve, reject) {
        return execute().then(resolve, reject)
      },
    }
    return q
  }

  return {
    rooms,
    configRows,
    from(table) {
      return makeQuery(table)
    },
  }
}

test('rematch helpers: canReuseRematchRoom, resolveRematchInvitedOpponent, selectParticipantTeamForJoin, visibility & summary', () => {
  const nowMs = Date.UTC(2026, 11, 31, 16, 0, 0)
  const nowIso = new Date(nowMs).toISOString()

  const waitingRoom = {
    id: 'rematch-1',
    code: '654321',
    host_player_id: 'p1',
    host_name: 'Cecília Fonseca',
    host_role: 'student',
    mode: 'duelo_geografico',
    is_private: true,
    max_players: 2,
    round_duration_sec: 45,
    status: 'waiting',
    current_round: 0,
    created_at: nowIso,
    room_config: {
      isLobbyRoom: true,
      hostLastSeenAt: nowIso,
      lastActivityAt: nowIso,
      rematchSourceRoomId: 'old-1',
      rematchParticipantIds: ['p1', 'p2'],
      participants: [
        { playerId: 'p1', playerName: 'Cecília Fonseca', isBot: false, hasLeft: false, lastSeenAt: nowIso },
      ],
    },
  }

  // Waiting room with space is reusable for p2 and idempotent for p1
  assert.equal(canReuseRematchRoom(waitingRoom, 'p2', false, nowMs).joinable, true)
  assert.equal(canReuseRematchRoom(waitingRoom, 'p1', false, nowMs).isAlreadyIn, true)

  // Private rematch room visible to invited former participant, hidden from stranger
  assert.equal(isGeoRoomVisibleInLobby(waitingRoom, { playerId: 'p2' }, nowMs), true)
  assert.equal(isGeoRoomVisibleInLobby(waitingRoom, { playerId: 'stranger' }, nowMs), false)

  // Full room rejects stranger/p3, allows already-in participant and staff
  waitingRoom.room_config.participants.push({
    playerId: 'p2',
    playerName: 'José Ortiz',
    isBot: false,
    hasLeft: false,
    lastSeenAt: nowIso,
  })
  const fullForThird = canReuseRematchRoom(waitingRoom, 'p3', false, nowMs)
  assert.equal(fullForThird.isFull, true)
  assert.equal(fullForThird.joinable, false)
  assert.equal(canReuseRematchRoom(waitingRoom, 'p2', false, nowMs).joinable, true)
  assert.equal(canReuseRematchRoom(waitingRoom, 'staff-1', true, nowMs).joinable, true)

  // Playing / finished / expired room is not reusable and summary returns null
  const oldRoom = {
    ...waitingRoom,
    id: 'old-1',
    status: 'finished',
    room_config: {
      ...waitingRoom.room_config,
      invitedPlayerId: 'p2',
      invitedPlayerName: 'José Ortiz',
      rematchRoomId: 'rematch-1',
      rematchCode: '654321',
      rematchCreatedByPlayerId: 'p1',
      rematchCreatedByName: 'Cecília Fonseca',
      participants: [
        { playerId: 'p1', playerName: 'Cecília Fonseca', isBot: false },
        { playerId: 'p2', playerName: 'José Ortiz', isBot: false },
      ],
    },
  }
  const summary = buildRematchRoomSummary(oldRoom, waitingRoom, nowMs)
  assert.ok(summary)
  assert.equal(summary.roomId, 'rematch-1')
  assert.equal(summary.waitingCount, 2)
  assert.equal(summary.isFull, true)

  const playingRoom = { ...waitingRoom, status: 'playing' }
  assert.equal(canReuseRematchRoom(playingRoom, 'p2', false, nowMs).joinable, false)
  assert.equal(buildRematchRoomSummary(oldRoom, playingRoom, nowMs), null)

  // Expired waiting room is not reusable
  const expiredRoom = {
    ...waitingRoom,
    created_at: new Date(nowMs - 20 * 60_000).toISOString(),
  }
  assert.equal(canReuseRematchRoom(expiredRoom, 'p2', false, nowMs).joinable, false)
  assert.equal(buildRematchRoomSummary(oldRoom, expiredRoom, nowMs), null)

  // resolveRematchInvitedOpponent inverts invite when original invitee creates rematch
  assert.deepEqual(resolveRematchInvitedOpponent(oldRoom, 'p2'), {
    invitedPlayerId: 'p1',
    invitedPlayerName: 'Cecília Fonseca',
  })
  assert.deepEqual(resolveRematchInvitedOpponent(oldRoom, 'p1'), {
    invitedPlayerId: 'p2',
    invitedPlayerName: 'José Ortiz',
  })
  assert.deepEqual(
    resolveRematchInvitedOpponent(
      { ...oldRoom, room_config: { ...oldRoom.room_config, invitedPlayerId: null } },
      'p2'
    ),
    { invitedPlayerId: null, invitedPlayerName: null }
  )

  // selectParticipantTeamForJoin preserves preferredTeam when space exists, falls back when full
  const teamParticipants = [
    { isBot: false, hasLeft: false, team: 'Equipe Azul' },
    { isBot: false, hasLeft: false, team: 'Equipe Azul' },
  ]
  assert.equal(
    selectParticipantTeamForJoin({
      participants: [{ isBot: false, hasLeft: false, team: 'Equipe Azul' }],
      mode: 'world_battle',
      teamFormat: '2v2',
      teamSize: 2,
      preferredTeam: 'Equipe Âmbar',
    }),
    'Equipe Âmbar'
  )
  assert.equal(
    selectParticipantTeamForJoin({
      participants: teamParticipants,
      mode: 'world_battle',
      teamFormat: '2v2',
      teamSize: 2,
      preferredTeam: 'Equipe Azul',
    }),
    'Equipe Âmbar'
  )
  assert.equal(
    selectParticipantTeamForJoin({
      participants: teamParticipants,
      mode: 'duelo_geografico',
      teamFormat: '1v1',
      preferredTeam: 'Equipe Âmbar',
    }),
    null
  )
})

test('resolveOrCreateGeoRematchRoom handles concurrent rematch, idempotency, and closed generation rollover', async () => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321'
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role-key-000000000000'
  const { resolveOrCreateGeoRematchRoom } = await import('../lib/impacto-play/geoguess/storageServer.ts')
  const sb = createMockRematchSupabase()
  const nowIso = new Date().toISOString()
  const oldRoomId = '11111111-1111-4111-8111-111111111111'
  const oldRoom = {
    id: oldRoomId,
    code: '512089',
    host_player_id: '4697',
    host_name: 'Cecília Graziela Marinho Fonseca',
    host_role: 'student',
    mode: 'duelo_geografico',
    title: 'Duelo Geográfico · Cecília',
    turma_nome: '7º Ano A',
    serie_nome: '7º Ano',
    segment: 'ef2',
    is_private: true,
    allow_bots: false,
    bot_difficulty: 'medium',
    max_players: 2,
    round_count: 5,
    round_duration_sec: 45,
    status: 'finished',
    current_round: 4,
    round_started_at: nowIso,
    rounds_payload: [],
    started_at: nowIso,
    ended_at: nowIso,
    created_at: nowIso,
    room_config: {
      mode: 'duelo_geografico',
      segment: 'ef2',
      isLobbyRoom: true,
      invitedPlayerId: '4978',
      invitedPlayerName: 'José Fernando Alves Ortiz',
      powersEnabled: false,
      eventsEnabled: false,
      useInfiniteEngine: false,
      participants: [
        {
          playerId: '4697',
          playerName: 'Cecília Graziela Marinho Fonseca',
          turma: '7º Ano A',
          serie: '7º Ano',
          team: null,
          avatarUrl: '/play/avatars/default-impacto.png',
          markerId: 'marker_pin_cyan',
          effectId: 'effect_pulse',
          isBot: false,
          isHost: true,
          energy: 0,
          totalScore: 15000,
          eliminatedRound: null,
          powersUsedCount: {},
          activeRoundPowers: {},
          roundSubmissions: {},
        },
        {
          playerId: '4978',
          playerName: 'José Fernando Alves Ortiz',
          turma: '7º Ano A',
          serie: '7º Ano',
          team: null,
          avatarUrl: '/play/avatars/default-impacto.png',
          markerId: 'marker_pin_cyan',
          effectId: 'effect_pulse',
          isBot: false,
          isHost: false,
          energy: 0,
          totalScore: 12000,
          eliminatedRound: null,
          powersUsedCount: {},
          activeRoundPowers: {},
          roundSubmissions: {},
        },
      ],
    },
  }
  sb.rooms.set(oldRoomId, structuredClone(oldRoom))

  const cfg = structuredClone(DEFAULT_IMPACTO_PLAY_CONFIG)
  cfg.rules.geoguessEnabled = true
  cfg.rules.geoguessHoursEnabled = false
  cfg.rules.geoguessAllowStudentCreateRoom = true
  cfg.rules.geoguessInfiniteModeEnabled = false

  const profileLoader = async actor => ({
    profile: { selected_avatar_url: `/avatars/${actor.playerId}.png` },
    cosmetics: {
      backpackId: 'pack_classic',
      hatId: 'hat_none',
      frameId: 'frame_classic',
      markerId: 'marker_pin_cyan',
      effectId: 'effect_pulse',
      titleId: 'title_auto',
    },
  })

  const actorCecilia = {
    playerId: '4697',
    displayName: 'Cecília Graziela Marinho Fonseca',
    turma: '7º Ano A',
    serie: '7º Ano',
  }
  const actorJose = {
    playerId: '4978',
    displayName: 'José Fernando Alves Ortiz',
    turma: '7º Ano A',
    serie: '7º Ano',
  }

  // Concurrent rematch from both players (simulating two serverless instances without outer lock)
  const [resA, resB] = await Promise.all([
    resolveOrCreateGeoRematchRoom({
      sb,
      oldRoom: structuredClone(oldRoom),
      actor: actorCecilia,
      cfg,
      profileLoader,
    }),
    resolveOrCreateGeoRematchRoom({
      sb,
      oldRoom: structuredClone(oldRoom),
      actor: actorJose,
      cfg,
      profileLoader,
    }),
  ])

  assert.equal(resA.statusError, undefined)
  assert.equal(resB.statusError, undefined)
  assert.equal(resA.room.id, resB.room.id)
  assert.equal(resA.room.code, resB.room.code)
  assert.equal(Number(resA.rematchCreated) + Number(resB.rematchCreated), 1)
  assert.equal(Number(resA.joinedExistingRematch) + Number(resB.joinedExistingRematch), 1)

  const sharedRoom = sb.rooms.get(resA.room.id)
  assert.ok(sharedRoom)
  const humanIds = sharedRoom.room_config.participants.map(p => p.playerId).sort()
  assert.deepEqual(humanIds, ['4697', '4978'])

  // Idempotent repeat call by Cecília does NOT duplicate her
  const latestOld = sb.rooms.get(oldRoomId)
  const resRepeat = await resolveOrCreateGeoRematchRoom({
    sb,
    oldRoom: structuredClone(latestOld),
    actor: actorCecilia,
    cfg,
    profileLoader,
  })
  assert.equal(resRepeat.room.id, sharedRoom.id)
  assert.equal(resRepeat.rematchCreated, false)
  assert.equal(resRepeat.joinedExistingRematch, true)
  assert.equal(sb.rooms.get(sharedRoom.id).room_config.participants.length, 2)

  // If generation 1 closes, next call rolls cleanly to generation 2
  sb.rooms.get(sharedRoom.id).status = 'finished'
  const resGen2 = await resolveOrCreateGeoRematchRoom({
    sb,
    oldRoom: structuredClone(sb.rooms.get(oldRoomId)),
    actor: actorJose,
    cfg,
    profileLoader,
  })
  assert.equal(resGen2.rematchCreated, true)
  assert.notEqual(resGen2.room.id, sharedRoom.id)
  assert.equal(sb.rooms.get(oldRoomId).room_config.rematchGeneration, 2)
  assert.equal(sb.rooms.get(oldRoomId).room_config.rematchRoomId, resGen2.room.id)
  // José clicked first on gen 2, so the invited opponent MUST be inverted to Cecília!
  assert.equal(resGen2.room.room_config.invitedPlayerId, '4697')
})

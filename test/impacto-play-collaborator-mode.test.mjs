import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildRouletteStrip,
  evaluateCrateTier,
  rollCrateReward,
} from '../lib/impacto-play/rewardCrate.ts'
import { PLAY_AVATAR_CATALOG_SEEDS } from '../lib/impacto-play/avatarCatalogSeed.ts'
import { PASSIVE_POWER_IDS } from '../lib/impacto-play/passivePowers.ts'
import { applyParticipantLeave } from '../lib/impacto-play/geoguess/roomLifecycle.ts'

const ROOT = process.cwd()
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const ALL_CATALOG_IDS = new Set(PLAY_AVATAR_CATALOG_SEEDS.map(i => i.id))
const ALL_PASSIVE_IDS = new Set(PASSIVE_POWER_IDS)

test('reward crate with xpMultiplier=0 never awards or displays XP rewards or "+0 XP"', () => {
  const evaluation = evaluateCrateTier({
    source: 'duel',
    outcome: 'victory',
    correctCount: 5,
    totalQuestions: 5,
    detailedScore: 950,
    playerLevel: 1,
    difficulty: 'hard',
  })

  for (let i = 0; i < 150; i++) {
    const winner = rollCrateReward({
      evaluation,
      source: 'duel',
      catalog: PLAY_AVATAR_CATALOG_SEEDS,
      ownedItemIds: ALL_CATALOG_IDS,
      ownedPassiveIds: ALL_PASSIVE_IDS,
      passivePowersEnabled: false,
      xpMultiplier: 0,
      coinsMultiplier: 1,
    })

    assert.notEqual(winner.kind, 'xp', 'Staff crate roll must never return an XP prize')
    assert.ok(!String(winner.subtitle || '').includes('+0 XP'), 'Subtitle must omit "+0 XP"')

    const strip = buildRouletteStrip({
      winner,
      evaluation,
      source: 'duel',
      catalog: PLAY_AVATAR_CATALOG_SEEDS,
      passivePowersEnabled: false,
      xpMultiplier: 0,
      coinsMultiplier: 1,
    })

    assert.ok(
      strip.items.every(item => item.kind !== 'xp'),
      'Staff roulette strip must never contain XP decoy prizes'
    )
    assert.ok(
      strip.items.every(item => !String(item.subtitle || '').includes('+0 XP')),
      'Staff roulette strip subtitles must omit "+0 XP"'
    )
  }
})

test('applyParticipantLeave closes Geo room when collaborator player leaves last, but not when spectator leaves with active students', () => {
  const nowIso = new Date().toISOString()

  const roomWithStaffPlayerOnly = {
    id: 'geo-staff-solo',
    code: '123456',
    mode: 'classico',
    status: 'playing',
    host_player_id: 'staff:1',
    host_name: 'Prof. Teste',
    host_role: 'teacher',
    current_round: 1,
    total_rounds: 5,
    room_config: {
      mode: 'classico',
      participants: [
        {
          playerId: 'staff:1',
          playerName: 'Prof. Teste',
          isBot: false,
          isHost: true,
          hasLeft: false,
          joinedAt: nowIso,
          roundSubmissions: {},
        },
      ],
    },
  }

  const leavePlayerRes = applyParticipantLeave(roomWithStaffPlayerOnly, {
    playerId: 'staff:1',
    isStaff: true,
  })
  assert.equal(leavePlayerRes.closed, true)
  assert.equal(roomWithStaffPlayerOnly.status, 'finished')

  const roomWithStudentAndSpectator = {
    id: 'geo-spectator-room',
    code: '654321',
    mode: 'classico',
    status: 'playing',
    host_player_id: 'staff:1',
    host_name: 'Prof. Teste',
    host_role: 'teacher',
    current_round: 1,
    total_rounds: 5,
    room_config: {
      mode: 'classico',
      participants: [
        {
          playerId: 'student:1',
          playerName: 'Aluno 1',
          isBot: false,
          isHost: false,
          hasLeft: false,
          joinedAt: nowIso,
          roundSubmissions: {},
        },
      ],
    },
  }

  const leaveSpectatorRes = applyParticipantLeave(roomWithStudentAndSpectator, {
    playerId: 'staff:1',
    isStaff: true,
  })
  assert.equal(leaveSpectatorRes.closed, false)
  assert.equal(roomWithStudentAndSpectator.status, 'playing')
})

test('serverAuth awardPlayProgress keeps coins only and skips XP/streak/missions for non-students', () => {
  const src = read('lib/impacto-play/serverAuth.ts')
  assert.match(src, /profile\.role\s*!==\s*'student'/)
  assert.match(src, /isStaffNoXp:\s*true/)
})

test('ranking and admin players stats exclude non-student collaborators', () => {
  const rankingSrc = read('app/api/impacto-play/ranking/route.ts')
  assert.match(rankingSrc, /\.eq\('role',\s*'student'\)/)

  const adminPlayersSrc = read('app/api/impacto-play/admin/players/route.ts')
  assert.match(adminPlayersSrc, /studentIdsSet/)
})

test('all game reward handlers enforce zero XP and skip game stats for non-student collaborators', () => {
  const snakeSrc = read('lib/impacto-play/snake/snakeStatsServer.ts')
  assert.match(snakeSrc, /xpToAdd:\s*effectiveIsStaff\s*\?\s*0\s*:\s*xpAwarded/)
  assert.match(snakeSrc, /isStaffNoXp/)

  const geoSrc = read('lib/impacto-play/geoguess/storageServer.ts')
  assert.match(geoSrc, /isStaffNoXp/)
  assert.match(geoSrc, /xpToAdd:\s*isStaffNoXp\s*\?\s*0\s*:|xpToAdd:\s*0/)
  assert.match(geoSrc, /geo_explorer_xp:\s*0/)

  const liveRoomSrc = read('lib/impacto-play/liveRoomRewards.ts')
  assert.match(liveRoomSrc, /isStaffNoXp/)
  assert.match(liveRoomSrc, /if \(isStaffNoXp\) return null/)

  const soloAnsSrc = read('app/api/impacto-play/solo/answer/route.ts')
  assert.match(soloAnsSrc, /isStaffNoXp/)
  assert.match(soloAnsSrc, /const xpEarned = isStaffNoXp \? 0 : scaled\.xpEarned/)

  const duelSrc = read('app/api/impacto-play/duels/[duelId]/route.ts')
  assert.match(duelSrc, /isSideStaffNoXp/)
  assert.match(duelSrc, /xp:\s*sideNoXp\s*\?\s*0\s*:/)

  const crateSrc = read('app/api/impacto-play/reward-crate/route.ts')
  assert.match(crateSrc, /effectiveXpMult\s*=\s*actor\.isStaff\s*\?\s*0\s*:/)
})

test('layout allows collaborator play routes while keeping missions student-only', () => {
  const layoutSrc = read('app/impacto-play/layout.tsx')
  assert.match(layoutSrc, /\['\/impacto-play\/missoes'\]/)
  assert.ok(!layoutSrc.includes("'/impacto-play/solo'"))
  assert.ok(!layoutSrc.includes("'/impacto-play/duelos'"))
  assert.ok(!layoutSrc.includes("'/impacto-play/avatar'"))
})

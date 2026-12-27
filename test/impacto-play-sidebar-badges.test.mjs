import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://mock.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'mock-service-role-key'

const {
  getPlaySidebarBadgeCounts,
  isDuelPendingForPlayer,
  isLiveRoomActionableForActor,
} = await import('../lib/impacto-play/sidebarBadges.ts')
const { createDefaultImpactoPlayConfig } = await import('../lib/impacto-play/playConfig.ts')
const { getPeriodKey } = await import('../lib/impacto-play/serverAuth.ts')

const ROOT = process.cwd()

function createMockSupabase(tables) {
  return {
    from(tableName) {
      const rows = Array.isArray(tables[tableName]) ? tables[tableName] : []
      let filtered = [...rows]
      const builder = {
        select() {
          return builder
        },
        eq(col, val) {
          filtered = filtered.filter(r => r?.[col] === val)
          return builder
        },
        neq(col, val) {
          filtered = filtered.filter(r => r?.[col] !== val)
          return builder
        },
        in(col, vals) {
          const set = new Set(vals)
          filtered = filtered.filter(r => set.has(r?.[col]))
          return builder
        },
        gte(col, val) {
          filtered = filtered.filter(r => String(r?.[col] || '') >= String(val))
          return builder
        },
        lt(col, val) {
          filtered = filtered.filter(r => String(r?.[col] || '') < String(val))
          return builder
        },
        or(expr) {
          const matches = Array.from(String(expr).matchAll(/(\w+)\.eq\."?([^",]+)"?/g))
          if (matches.length > 0) {
            filtered = filtered.filter(r => matches.some(([, col, val]) => String(r?.[col] ?? '') === String(val)))
          }
          return builder
        },
        order() {
          return builder
        },
        limit(n) {
          filtered = filtered.slice(0, n)
          return builder
        },
        delete() {
          return builder
        },
        then(resolve, reject) {
          return Promise.resolve({ data: filtered, error: null }).then(resolve, reject)
        },
      }
      return builder
    },
  }
}

test('isDuelPendingForPlayer identifica corretamente apenas duelos 1v1 pendentes da vez do jogador', () => {
  const playerId = 'aluno-1'

  assert.equal(
    isDuelPendingForPlayer(
      {
        mode: 'challenge',
        status: 'pending',
        challenger_id: 'aluno-2',
        challenged_id: 'aluno-1',
        challenger_turn_completed: false,
        challenged_turn_completed: false,
      },
      playerId
    ),
    true
  )

  assert.equal(
    isDuelPendingForPlayer(
      {
        mode: 'challenge',
        status: 'active',
        challenger_id: 'aluno-1',
        challenged_id: 'aluno-2',
        challenger_turn_completed: true,
        challenged_turn_completed: false,
      },
      playerId
    ),
    false,
    'Não deve contar quando o jogador já concluiu seu turno e aguarda o rival'
  )

  assert.equal(
    isDuelPendingForPlayer(
      {
        mode: 'solo',
        status: 'active',
        challenger_id: 'aluno-1',
        challenger_turn_completed: false,
      },
      playerId
    ),
    false,
    'Partidas solo abandonadas nunca devem contar como duelo pendente'
  )

  for (const terminalStatus of ['completed', 'declined', 'expired', 'cancelled']) {
    assert.equal(
      isDuelPendingForPlayer(
        {
          mode: 'challenge',
          status: terminalStatus,
          challenger_id: 'aluno-2',
          challenged_id: 'aluno-1',
          challenged_turn_completed: false,
        },
        playerId
      ),
      false
    )
  }
})

test('isLiveRoomActionableForActor respeita lotação, modo de leitura familiar e regra da coordenação', () => {
  const cfg = createDefaultImpactoPlayConfig()
  const studentActor = {
    authUserId: 'u1',
    playerId: 'aluno-1',
    actorRole: 'student',
    isStaff: false,
    isGuardianReadOnly: false,
    canHostClassroom: false,
    displayName: 'Aluno 1',
  }

  assert.equal(
    isLiveRoomActionableForActor({ mode: '1v1', status: 'waiting', isFull: false, isParticipant: false }, studentActor, cfg),
    true
  )
  assert.equal(
    isLiveRoomActionableForActor({ mode: '1v1', status: 'waiting', isFull: true, isParticipant: false }, studentActor, cfg),
    false
  )
  assert.equal(
    isLiveRoomActionableForActor({ mode: '1v1', status: 'waiting', isFull: true, isParticipant: true }, studentActor, cfg),
    true
  )
  assert.equal(
    isLiveRoomActionableForActor({ mode: 'classroom', status: 'question_open', isFull: false, isParticipant: false }, studentActor, cfg),
    true
  )

  const guardianReadOnlyActor = { ...studentActor, actorRole: 'guardian', isGuardianReadOnly: true }
  assert.equal(
    isLiveRoomActionableForActor({ mode: '1v1', status: 'waiting', isFull: false, isParticipant: false }, guardianReadOnlyActor, cfg),
    false
  )

  const disabledJoinCfg = { ...cfg, rules: { ...cfg.rules, liveRoomsJoinEnabled: false } }
  assert.equal(
    isLiveRoomActionableForActor({ mode: '1v1', status: 'waiting', isFull: false, isParticipant: false }, studentActor, disabledJoinCfg),
    false
  )
  assert.equal(
    isLiveRoomActionableForActor({ mode: '1v1', status: 'waiting', isFull: false, isParticipant: true }, studentActor, disabledJoinCfg),
    true
  )
})

test('getPlaySidebarBadgeCounts agrega salas ao vivo, duelos pendentes e missões prontas com precisão', async () => {
  const cfg = createDefaultImpactoPlayConfig()
  const nowIso = new Date().toISOString()
  const twoHoursOldIso = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
  const dailyKey = getPeriodKey('daily')

  const sb = createMockSupabase({
    play_live_rooms: [
      { id: 'room-1', mode: '1v1', status: 'waiting', is_private: false, host_player_id: 'aluno-2', created_at: nowIso },
      { id: 'room-2', mode: 'classroom', status: 'question_open', is_private: false, host_player_id: 'prof-1', created_at: nowIso },
      { id: 'room-priv', mode: '1v1', status: 'waiting', is_private: true, host_player_id: 'aluno-3', created_at: nowIso },
      { id: 'room-stale', mode: '1v1', status: 'waiting', is_private: false, host_player_id: 'aluno-2', created_at: twoHoursOldIso },
    ],
    play_live_players: [
      { room_id: 'room-1', player_id: 'aluno-2', has_forfeit: false },
    ],
    play_duels: [
      { id: 'd1', mode: 'challenge', status: 'pending', challenger_id: 'aluno-2', challenged_id: 'aluno-1', challenger_turn_completed: true, challenged_turn_completed: false },
      { id: 'd2', mode: 'challenge', status: 'active', challenger_id: 'aluno-1', challenged_id: 'aluno-3', challenger_turn_completed: true, challenged_turn_completed: false },
      { id: 'd-solo', mode: 'solo', status: 'active', challenger_id: 'aluno-1', challenged_id: null, challenger_turn_completed: false, challenged_turn_completed: false },
    ],
    play_missions: [
      { id: 'm1', type: 'daily', target_count: 3, is_active: true },
      { id: 'm2', type: 'daily', target_count: 1, is_active: true },
      { id: 'm3', type: 'daily', target_count: 5, is_active: true },
    ],
    play_student_missions: [
      { mission_id: 'm1', player_id: 'aluno-1', period_key: dailyKey, current_count: 3, completed_at: null, claimed_at: null },
      { mission_id: 'm2', player_id: 'aluno-1', period_key: dailyKey, current_count: 1, completed_at: nowIso, claimed_at: nowIso },
      { mission_id: 'm3', player_id: 'aluno-1', period_key: dailyKey, current_count: 2, completed_at: null, claimed_at: null },
    ],
  })

  const studentActor = {
    authUserId: 'u1',
    playerId: 'aluno-1',
    actorRole: 'student',
    isStaff: false,
    isGuardianReadOnly: false,
    canHostClassroom: false,
    displayName: 'Cecília',
  }

  const res = await getPlaySidebarBadgeCounts(sb, studentActor, {
    cfg,
    missions: [
      { id: 'm1', type: 'daily', target_count: 3, is_active: true },
      { id: 'm2', type: 'daily', target_count: 1, is_active: true },
      { id: 'm3', type: 'daily', target_count: 5, is_active: true },
    ],
  })

  assert.equal(res.openRoomsCount, 2, 'Deve contar room-1 (waiting) e room-2 (classroom ativa), ignorando privada de outro e expirada')
  assert.equal(res.pendingDuelsCount, 1, 'Deve contar apenas d1, ignorando d2 já jogado e d-solo')
  assert.equal(res.claimableMissionsCount, 1, 'Deve contar m1 pronta para resgate, ignorando m2 já resgatada e m3 incompleta')
  assert.equal(res.totalPendingCount, 4)

  const disabledGuardianCfg = { ...cfg, rules: { ...cfg.rules, guardianAccessEnabled: false } }
  const blockedRes = await getPlaySidebarBadgeCounts(
    sb,
    { ...studentActor, isGuardianUser: true, isGuardianReadOnly: true, actorRole: 'guardian' },
    {
      cfg: disabledGuardianCfg,
      missions: [{ id: 'm1', type: 'daily', target_count: 3, is_active: true }],
    }
  )
  assert.equal(blockedRes.totalPendingCount, 0)
  assert.equal(blockedRes.guardianDisabledByAdmin, true)
})

test('Sidebar do Impacto Play e da Agenda Digital integram eventos, realtime e badge vermelho', () => {
  const playSidebar = fs.readFileSync(path.join(ROOT, 'components/impacto-play/SidebarImpactoPlay.tsx'), 'utf8')
  const agendaSidebar = fs.readFileSync(path.join(ROOT, 'app/agenda-digital/components/Sidebar.tsx'), 'utf8')
  const badgeHook = fs.readFileSync(path.join(ROOT, 'app/agenda-digital/hooks/useImpactoPlayBadge.ts'), 'utf8')

  assert.match(playSidebar, /\/api\/impacto-play\/badges\?/)
  assert.match(playSidebar, /play_live_rooms/)
  assert.match(playSidebar, /PLAY_HUD_REFRESH_EVENT/)

  assert.match(agendaSidebar, /useImpactoPlayBadge/)
  assert.match(agendaSidebar, /#ef4444/)
  assert.match(agendaSidebar, /ad-play-badge/)

  assert.match(badgeHook, /\/api\/impacto-play\/badges\?alunoId=/)
  assert.match(badgeHook, /play_live_rooms/)
  assert.match(badgeHook, /PLAY_HUD_REFRESH_EVENT/)
})

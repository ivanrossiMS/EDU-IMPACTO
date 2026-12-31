import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://mock.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'mock-service-role-key'

const { normalizeImpactoPlayConfig } = await import('../lib/impacto-play/playConfig.ts')
const { isAnyIdentifierOptedOut } = await import('../lib/impacto-play/pushPreferences.ts')
const {
  isWithinPlayQuietHours,
  resolveDirectStudentOnlyTargets,
  resolveGuardianOnlyTargets,
} = await import('../lib/impacto-play/pushEngine.ts')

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
        in(col, vals) {
          const set = new Set(vals)
          filtered = filtered.filter(r => set.has(r?.[col]))
          return builder
        },
        limit(n) {
          filtered = filtered.slice(0, n)
          return builder
        },
        maybeSingle() {
          return Promise.resolve({ data: filtered[0] ?? null, error: null })
        },
        then(resolve, reject) {
          return Promise.resolve({ data: filtered, error: null }).then(resolve, reject)
        },
      }
      return builder
    },
  }
}

test('normalizeImpactoPlayConfig inicializa e valida configurações de Push e Quiet Hours', () => {
  const def = normalizeImpactoPlayConfig({})
  assert.equal(def.push.enabled, true)
  assert.equal(def.push.classroomRoomsEnabled, true)
  assert.equal(def.push.pvpRoomJoinEnabled, true)
  assert.equal(def.push.duelsEnabled, true)
  assert.equal(def.push.snakeDuelsEnabled, true)
  assert.equal(def.push.geoDuelsEnabled, true)
  assert.equal(def.push.missionsAndStreakEnabled, true)
  assert.equal(def.push.eventsAndBonusesEnabled, true)
  assert.equal(def.push.includeGuardians, true)
  assert.equal(def.push.quietHoursEnabled, true)
  assert.equal(def.push.quietHoursStart, '21:00')
  assert.equal(def.push.quietHoursEnd, '07:30')

  const custom = normalizeImpactoPlayConfig({
    push: {
      enabled: true,
      classroomRoomsEnabled: false,
      geoDuelsEnabled: false,
      quietHoursStart: '9:05',
      quietHoursEnd: '99:99',
    },
  })
  assert.equal(custom.push.classroomRoomsEnabled, false)
  assert.equal(custom.push.geoDuelsEnabled, false)
  assert.equal(custom.push.quietHoursStart, '09:05')
  assert.equal(custom.push.quietHoursEnd, '07:30')
})

test('isWithinPlayQuietHours respeita intervalo noturno no fuso da escola', () => {
  const pushCfg = {
    enabled: true,
    classroomRoomsEnabled: true,
    pvpRoomJoinEnabled: true,
    duelsEnabled: true,
    snakeDuelsEnabled: true,
    geoDuelsEnabled: true,
    missionsAndStreakEnabled: true,
    eventsAndBonusesEnabled: true,
    includeGuardians: true,
    quietHoursEnabled: true,
    quietHoursStart: '21:00',
    quietHoursEnd: '07:30',
  }

  // America/Campo_Grande is UTC-4:
  // 22:00 local == 02:00 UTC next day
  assert.equal(isWithinPlayQuietHours(pushCfg, new Date('2026-12-28T02:00:00Z')), true)
  // 06:30 local == 10:30 UTC
  assert.equal(isWithinPlayQuietHours(pushCfg, new Date('2026-12-28T10:30:00Z')), true)
  // 18:00 local == 22:00 UTC (cron time)
  assert.equal(isWithinPlayQuietHours(pushCfg, new Date('2026-12-27T22:00:00Z')), false)
  // 08:00 local == 12:00 UTC
  assert.equal(isWithinPlayQuietHours(pushCfg, new Date('2026-12-28T12:00:00Z')), false)
  // Disabled quietHours
  assert.equal(
    isWithinPlayQuietHours({ ...pushCfg, quietHoursEnabled: false }, new Date('2026-12-28T02:00:00Z')),
    false
  )
})

test('resolveDirectStudentOnlyTargets exclui estritamente responsáveis (garante que Arena da Turma nunca chegue aos pais)', async () => {
  const sb = createMockSupabase({
    alunos: [
      {
        id: 'alu-1',
        nome: 'Cecília Silva',
        email: 'cecilia@aluno.test',
        status: 'ativo',
        dados: { auth_id: 'auth-alu-1' },
      },
      {
        id: 'alu-2',
        nome: 'João Souza',
        email: 'pai.joao@familia.test',
        status: 'ativo',
        dados: { auth_id: 'auth-pai-2' },
      },
      {
        id: 'alu-3',
        nome: 'OptOut Aluno',
        email: 'optout@aluno.test',
        status: 'ativo',
        dados: {},
      },
    ],
    aluno_responsavel: [
      { aluno_id: 'alu-1', responsavel_id: 'resp-1' },
      { aluno_id: 'alu-2', responsavel_id: 'resp-2' },
    ],
    responsaveis: [
      { id: 'resp-1', auth_id: 'auth-resp-1', email: 'mae.cecilia@familia.test', dados: {} },
      { id: 'resp-2', auth_id: 'auth-pai-2', email: 'pai.joao@familia.test', dados: {} },
    ],
    system_users: [],
  })

  const optOutMap = { 'alu:alu-3': '2026-12-27T00:00:00Z' }
  const map = await resolveDirectStudentOnlyTargets(sb, ['alu-1', 'alu-2', 'alu-3'], { optOutMap })

  // Cecília deve receber em suas credenciais de aluna, nunca nas da mãe
  const cecilia = map.get('alu-1')
  assert.ok(cecilia)
  assert.equal(cecilia.targetIds.includes('alu-1'), true)
  assert.equal(cecilia.targetIds.includes('auth-alu-1'), true)
  assert.equal(cecilia.targetIds.includes('cecilia@aluno.test'), true)
  assert.equal(cecilia.targetIds.includes('resp-1'), false)
  assert.equal(cecilia.targetIds.includes('auth-resp-1'), false)
  assert.equal(cecilia.targetIds.includes('mae.cecilia@familia.test'), false)

  // João: se o email/auth_id na ficha de aluno coincidir com o do responsável, eles devem ser barrados!
  const joao = map.get('alu-2')
  assert.ok(joao)
  assert.equal(joao.targetIds.includes('alu-2'), true)
  assert.equal(joao.targetIds.includes('auth-pai-2'), false)
  assert.equal(joao.targetIds.includes('pai.joao@familia.test'), false)
  assert.equal(joao.targetIds.includes('resp-2'), false)

  // alu-3 fez opt-out -> não recebe
  assert.equal(map.has('alu-3'), false)
})

test('resolveGuardianOnlyTargets respeita opt-out de responsável e isAnyIdentifierOptedOut é case-insensitive', async () => {
  assert.equal(isAnyIdentifierOptedOut(['MAE@TEST.COM'], { 'mae@test.com': '2026-12-27T00:00:00Z' }), true)
  assert.equal(isAnyIdentifierOptedOut(['outro@test.com'], { 'mae@test.com': '2026-12-27T00:00:00Z' }), false)

  const sb = createMockSupabase({
    aluno_responsavel: [
      { aluno_id: 'alu-1', responsavel_id: 'resp-1' },
      { aluno_id: 'alu-1', responsavel_id: 'resp-2' },
    ],
    responsaveis: [
      { id: 'resp-1', auth_id: 'auth-resp-1', email: 'mae@familia.test', dados: {} },
      { id: 'resp-2', auth_id: 'auth-resp-2', email: 'pai@familia.test', dados: {} },
    ],
    system_users: [],
  })

  const gMap = await resolveGuardianOnlyTargets(sb, ['alu-1'], {
    optOutMap: { 'resp:resp-2': '2026-12-27T00:00:00Z' },
  })
  const ids = gMap.get('alu-1') || []
  assert.equal(ids.includes('resp-1'), true)
  assert.equal(ids.includes('auth-resp-1'), true)
  assert.equal(ids.includes('resp-2'), false)
  assert.equal(ids.includes('auth-resp-2'), false)
})

test('Integrações de push nos endpoints, GlobalNotificationProvider, Configurações e Cron estão conectadas', () => {
  const pushEngine = fs.readFileSync(path.join(ROOT, 'lib/impacto-play/pushEngine.ts'), 'utf8')
  const roomsPost = fs.readFileSync(path.join(ROOT, 'app/api/impacto-play/rooms/route.ts'), 'utf8')
  const roomsJoin = fs.readFileSync(path.join(ROOT, 'app/api/impacto-play/rooms/join/route.ts'), 'utf8')
  const duelsPost = fs.readFileSync(path.join(ROOT, 'app/api/impacto-play/duels/route.ts'), 'utf8')
  const duelsIdPost = fs.readFileSync(path.join(ROOT, 'app/api/impacto-play/duels/[duelId]/route.ts'), 'utf8')
  const geoRoomsPost = fs.readFileSync(path.join(ROOT, 'app/api/impacto-play/geoguess/rooms/route.ts'), 'utf8')
  const geoRoomsJoin = fs.readFileSync(path.join(ROOT, 'app/api/impacto-play/geoguess/rooms/join/route.ts'), 'utf8')
  const globalPush = fs.readFileSync(path.join(ROOT, 'components/providers/GlobalNotificationProvider.tsx'), 'utf8')
  const rulesTab = fs.readFileSync(path.join(ROOT, 'components/impacto-play/admin/RulesAndModesTab.tsx'), 'utf8')
  const vercelJson = fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')

  // Arena da Turma só usa resolveDirectStudentOnlyTargets (nunca resolveGuardianOnlyTargets)
  const arenaFnBody = pushEngine.slice(
    pushEngine.indexOf('export async function notifyClassroomRoomOpened'),
    pushEngine.indexOf('export async function notifyPvpRoomOpponentJoined')
  )
  assert.match(arenaFnBody, /resolveDirectStudentOnlyTargets/)
  assert.doesNotMatch(arenaFnBody, /resolveGuardianOnlyTargets/)
  assert.doesNotMatch(arenaFnBody, /sendToStudentAndOptionalGuardian/)

  assert.match(pushEngine, /export async function notifyGeoDuelCreated/)
  assert.match(pushEngine, /export async function notifyGeoDuelOpponentJoined/)
  assert.match(roomsPost, /notifyClassroomRoomOpened/)
  assert.match(roomsJoin, /notifyPvpRoomOpponentJoined/)
  assert.match(duelsPost, /notifyDuelCreated/)
  assert.match(duelsIdPost, /notifyDuelTurnOrCompleted/)
  assert.match(geoRoomsPost, /notifyGeoDuelCreated/)
  assert.match(geoRoomsJoin, /notifyGeoDuelOpponentJoined/)

  assert.match(globalPush, /notifyPlayHudRefresh/)
  assert.match(globalPush, /modulo === 'impacto-play'/)
  assert.match(rulesTab, /classroomRoomsEnabled/)
  assert.match(rulesTab, /geoDuelsEnabled/)
  assert.match(vercelJson, /impacto-play-lembretes/)
})

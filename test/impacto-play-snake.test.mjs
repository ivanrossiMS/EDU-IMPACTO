import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const {
  ALL_SNAKE_POWER_IDS,
  SNAKE_ARENA_WEATHERS,
  SNAKE_HATS,
  SNAKE_HEADS,
  SNAKE_MODES,
  SNAKE_POWERS,
  SNAKE_POWER_BANNER_MS,
  SNAKE_POWER_DURATION_MS,
  SNAKE_SKINS,
  SNAKE_TRAILS,
} = await import('../lib/impacto-play/snake/types.ts')

const {
  SNAKE_POWER_RADII,
  SNAKE_WORLD_RADIUS,
  SpatialHashGrid,
  TURBO_DRAIN_PER_FRAME,
  TURBO_OVERHEAT_COOLDOWN_FRAMES,
  applyBlackHolePull,
  applyChronoFieldSlow,
  applyFreezeWave,
  applyHurricanePush,
  applyVampireSiphon,
  buildSnakeTailPath,
  computeCalibratedMassGain,
  createInitialBots,
  distanceToLineSegment,
  findSafeTeleportSpot,
  getSnakeAttractRadius,
  getSnakeCameraZoom,
  getSnakeSegmentCount,
  getSnakeSegments,
  getSnakeWidthRadius,
  getSnakeWidthScale,
  resolveArenaWallBounce,
  resolveCircularBumperBounce,
  stepTurboState,
} = await import('../lib/impacto-play/snake/physics.ts')

const {
  BOT_AI_DIFFICULTY_PROFILES,
} = await import('../lib/impacto-play/snake/botAi.ts')

const {
  createSnakeSessionToken,
  verifySnakeSessionToken,
} = await import('../lib/impacto-play/snake/snakeStatsServer.ts')

const {
  PLAY_ACHIEVEMENTS_CATALOG,
  PLAY_MISSIONS_CATALOG,
  evaluateAchievementMetric,
  inferPlayCatalogGameId,
} = await import('../lib/impacto-play/achievementsEngine.ts')

const {
  DEFAULT_IMPACTO_PLAY_CONFIG,
  normalizeImpactoPlayConfig,
} = await import('../lib/impacto-play/playConfig.ts')

const {
  buildSnakeMatchHistoryItem,
  computeUnifiedHistoryStats,
} = await import('../lib/impacto-play/unifiedHistory.ts')

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

test('IMPACTO Snake: 7 modos, 19 poderes de 10s, mutadores cósmicos, banner discreto 4.5s e catálogo rico de cosméticos', () => {
  assert.equal(SNAKE_MODES.length, 7)
  const modeIds = new Set(SNAKE_MODES.map(m => m.id))
  for (const required of [
    'arena_global',
    'batalha_turmas',
    'sobrevivencia',
    'chuva_bonus',
    'duelo_1v1',
    'equipes',
    'contra_tempo',
  ]) {
    assert.ok(modeIds.has(required), `Modo obrigatório ausente: ${required}`)
  }

  assert.equal(ALL_SNAKE_POWER_IDS.length, 19)
  assert.equal(SNAKE_POWER_DURATION_MS, 10_000)
  assert.equal(SNAKE_POWER_BANNER_MS, 4_500)
  for (const pid of ALL_SNAKE_POWER_IDS) {
    assert.equal(SNAKE_POWERS[pid].durationMs, pid === 'teleport' ? 2_000 : 10_000)
  }
  for (const newPid of [
    'lightning_dash',
    'bomb_trail',
    'vampire_bite',
    'prism_wall',
    'black_hole',
    'chrono_field',
    'midas_touch',
    'stealth_cloak',
  ]) {
    assert.ok(ALL_SNAKE_POWER_IDS.includes(newPid), `Novo poder ausente: ${newPid}`)
  }
  assert.ok(SNAKE_ARENA_WEATHERS.blackout_neon && SNAKE_ARENA_WEATHERS.zero_gravity)
  assert.ok(SNAKE_ARENA_WEATHERS.super_turbo && SNAKE_ARENA_WEATHERS.gem_fever)

  assert.ok(SNAKE_SKINS.length >= 14, 'Deve oferecer ao menos 14 skins variadas')
  assert.ok(SNAKE_HEADS.length >= 8, 'Deve oferecer ao menos 8 cabeças/personagens')
  assert.ok(SNAKE_HEADS.some(h => h.id === 'capybara'), 'Deve incluir cabeça Capivara Piloto')
  assert.ok(SNAKE_HATS.length >= 8, 'Deve oferecer ao menos 8 acessórios')
  assert.ok(SNAKE_TRAILS.length >= 6, 'Deve oferecer ao menos 6 efeitos de rastro')
})

test('IMPACTO Snake Physics: arena 3200, crescimento proporcional em largura/comprimento e turbo estratégico', () => {
  assert.equal(SNAKE_WORLD_RADIUS, 3200)

  const rSmall = getSnakeWidthRadius(140)
  const rMid = getSnakeWidthRadius(1000)
  const rGiant = getSnakeWidthRadius(5500)
  assert.ok(rSmall < rMid && rMid < rGiant && rGiant <= 86)
  assert.ok(getSnakeWidthScale(5500) >= 5.5)

  const segSmall = getSnakeSegmentCount(140)
  const segGiant = getSnakeSegmentCount(5500)
  assert.ok(segSmall < segGiant && segGiant <= 320)

  assert.ok(getSnakeCameraZoom(140, false) > getSnakeCameraZoom(5000, false))
  assert.ok(getSnakeCameraZoom(5000, false) >= 0.28)

  // Turbo: consumo mais rápido (~1.85s) e cooldown longo de 6.0s (360 frames)
  assert.equal(TURBO_OVERHEAT_COOLDOWN_FRAMES, 360)
  assert.ok(TURBO_DRAIN_PER_FRAME >= 0.85)
  const deplete = stepTurboState({
    turboRequested: true,
    energy: 0.5,
    cooldownTicks: 0,
    infiniteTurbo: false,
    padBoostTicks: 0,
  })
  assert.equal(deplete.energy, 0)
  assert.equal(deplete.cooldownTicks, 360)

  const duringCooldown = stepTurboState({
    turboRequested: true,
    energy: 0,
    cooldownTicks: 100,
    infiniteTurbo: false,
    padBoostTicks: 0,
  })
  assert.equal(duringCooldown.isBoosting, false)
  assert.equal(duringCooldown.cooldownTicks, 99)

  // SpatialHashGrid + Safe Teleport
  const grid = new SpatialHashGrid(240)
  grid.insert({ x: 100, y: 120, id: 1 })
  grid.insert({ x: 1800, y: 1800, id: 2 })
  const found = grid.queryRadius(110, 110, 200)
  assert.ok(found.some(item => item.id === 1))

  const bots = createInitialBots(6, 'arena_global', SNAKE_WORLD_RADIUS)
  assert.equal(bots.length, 6)
  const safePt = findSafeTeleportSpot(SNAKE_WORLD_RADIUS, bots, 1800)
  assert.ok(Math.hypot(safePt.x, safePt.y) <= 1800)

  // Calibrated mass gain: sleek start (~1.1x at 160) & smooth diminishing returns at high mass
  assert.ok(getSnakeWidthScale(160) <= 1.25, 'Cobra inicial deve começar esbelta e ágil')
  assert.ok(getSnakeSegmentCount(160) <= 35, 'Comprimento inicial deve ser calibrado')
  const gainSmall = computeCalibratedMassGain(160, 10, 1)
  const gainHuge = computeCalibratedMassGain(3500, 10, 1)
  assert.ok(gainSmall === 10 && gainHuge < gainSmall && gainHuge >= 4.5)

  // Elastic wall collision: never dies on wall, bounces back at same spot toward interior
  const inside = resolveArenaWallBounce({
    x: 500,
    y: 200,
    angle: 0.3,
    boundaryRadius: 3200,
    headRadius: 16,
  })
  assert.equal(inside.bounced, false)

  const hitRight = resolveArenaWallBounce({
    x: 3195,
    y: 0,
    angle: 0,
    boundaryRadius: 3200,
    headRadius: 16,
  })
  assert.equal(hitRight.bounced, true)
  assert.ok(hitRight.x < 3185 && hitRight.x > 3150, 'Deve permanecer no mesmo local da colisão, dentro da borda')
  assert.ok(Math.cos(hitRight.angle) < 0, 'Deve rebater apontando para o interior da arena')

  const hitGrazing = resolveArenaWallBounce({
    x: 0,
    y: 3192,
    angle: 0.15,
    boundaryRadius: 3200,
    headRadius: 18,
  })
  assert.equal(hitGrazing.bounced, true)
  assert.ok(Math.sin(hitGrazing.angle) < 0, 'Colisão diagonal deve desviar para dentro da arena')

  // Circular Bumper Pillar Bounce & Hyper-Lane distance helper
  const bumperHit = resolveCircularBumperBounce({
    x: 1030,
    y: 0,
    angle: Math.PI,
    centerX: 1000,
    centerY: 0,
    obstacleRadius: 44,
    headRadius: 16,
  })
  assert.equal(bumperHit.bounced, true)
  assert.ok(bumperHit.x > 1055, 'Deve empurrar para fora do pilar rebatedor')
  const laneSeg = distanceToLineSegment(50, 25, 0, 0, 100, 0)
  assert.equal(Math.round(laneSeg.dist), 25)
})

test('IMPACTO Snake Security & Hub Integrity: tokens HMAC, missões/conquistas e preservação do Quiz', () => {
  const token = createSnakeSessionToken({
    playerId: 'student-123',
    roomId: 'room-abc',
    mode: 'sobrevivencia',
    issuedAt: 1700000000000,
  })
  const verified = verifySnakeSessionToken(token, 'student-123')
  assert.ok(verified?.valid)
  assert.equal(verified?.roomId, 'room-abc')
  assert.equal(verified?.mode, 'sobrevivencia')
  assert.equal(verifySnakeSessionToken(token, 'other-student'), null)

  // Snake & Cross-game missions + achievements
  const snakeMissions = PLAY_MISSIONS_CATALOG.filter(m => inferPlayCatalogGameId(m) === 'snake')
  const snakeAchievements = PLAY_ACHIEVEMENTS_CATALOG.filter(
    a => inferPlayCatalogGameId(a) === 'snake' || a.category === 'cross_game'
  )
  assert.ok(snakeMissions.length >= 10)
  assert.ok(snakeAchievements.length >= 17)

  const evalSample = evaluateAchievementMetric('snake_eliminations', {
    xp: 500,
    coins: 200,
    level: 5,
    streakBest: 2,
    duelWins: 3,
    totalCorrect: 20,
    correctByTheme: {},
    distinctThemesCorrect: 1,
    duelCompletedTotal: 4,
    duelSoloCompleted: 2,
    duelChallengeCompleted: 1,
    duelRealtimeCompleted: 1,
    missionsCompletedTotal: 3,
    epicMissionsCompleted: 0,
    itemsOwnedTotal: 2,
    itemsPurchasedTotal: 1,
    hasRareItem: false,
    hasLegendaryItem: false,
    avatarCustomized: true,
    fullAvatarEquipped: false,
    stickersEquippedCount: 0,
    earlyBirdCount: 0,
    nightOwlCount: 0,
    weekendStudyCount: 0,
    rankingPosition: null,
    activeRankedPlayers: 0,
    unlockedNonSupremeCount: 5,
    snakeMatchesPlayed: 4,
    snakeWins: 2,
    snakeEliminationsTotal: 27,
  })
  assert.equal(evalSample, 27)

  // playConfig defaults preserve Quiz + enable Snake
  assert.equal(DEFAULT_IMPACTO_PLAY_CONFIG.rules.snakeEnabled, true)
  const cfgDisabled = normalizeImpactoPlayConfig({ rules: { snakeEnabled: false } })
  assert.equal(cfgDisabled.rules.snakeEnabled, false)
  assert.equal(cfgDisabled.rules.soloEnabled, true)

  // Unified History merges Snake items without polluting Quiz stats
  const snakeItem = buildSnakeMatchHistoryItem({
    id: 'm1',
    player_id: 'p1',
    player_name: 'Ana',
    mode: 'arena_global',
    is_winner: true,
    final_rank: 1,
    final_score: 1400,
    max_mass: 1200,
    max_width_scale: 3.2,
    eliminations: 6,
    xp_awarded: 120,
    coins_awarded: 45,
  })
  assert.equal(snakeItem.gameId, 'snake')
  assert.equal(snakeItem.snakeMeta?.eliminations, 6)
  const stats = computeUnifiedHistoryStats([snakeItem])
  assert.equal(stats.totalQuestionsAnswered, 0)

  // Quiz portal & Hub preservation checks
  assert.ok(fs.existsSync(path.join(ROOT, 'app/impacto-play/quiz/page.tsx')))
  assert.ok(fs.existsSync(path.join(ROOT, 'app/impacto-play/snake/page.tsx')))
  assert.ok(fs.existsSync(path.join(ROOT, 'app/impacto-play/snake/[matchId]/page.tsx')))
  const layoutSrc = readRepo('app/impacto-play/layout.tsx')
  assert.ok(layoutSrc.includes('/impacto-play\\/snake\\/'))
  const overlaySrc = readRepo('components/impacto-play/snake/SnakePowerCinematicOverlay.tsx')
  assert.ok(
    (overlaySrc.includes('top-3.5') || overlaySrc.includes('top-3 sm:top-4')) &&
      overlaySrc.includes('-translate-x-1/2')
  )

  // Hub limpa: não mistura jogos nem embute PIN/salas no Hub inicial
  const hubSrc = readRepo('app/impacto-play/page.tsx')
  assert.ok(hubSrc.includes('MultiGameHubView'))
  assert.ok(hubSrc.includes('/impacto-play/quiz') && hubSrc.includes('/impacto-play/snake'))
  const multiHubSrc = readRepo('components/impacto-play/hub/MultiGameHubView.tsx')
  assert.ok(multiHubSrc.includes('/impacto-play/quiz') && multiHubSrc.includes('/impacto-play/snake'))
  assert.equal(multiHubSrc.includes('openSnakeRooms'), false)
  assert.equal(multiHubSrc.includes('StudentHubHero'), false)

  // Sidebar: nav global não exibe links diretos para Impacto - Quiz nem IMPACTO - Snake (nem sub-modos Solo/Arena/Duelos na nav global do aluno); links do Quiz aparecem na sidebar apenas dentro da seção Quiz
  const sidebarSrc = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  const sidebarConfigSrc = readRepo('components/impacto-play/sidebar/playSidebarConfig.ts')
  assert.ok(sidebarSrc.includes("label: 'Hub dos Jogos'"))
  assert.equal(sidebarSrc.includes("href: '/impacto-play/snake'"), false)
  assert.equal(sidebarConfigSrc.includes("'/impacto-play/snake'"), false)
  assert.ok(sidebarConfigSrc.includes("'/impacto-play/quiz'"))
  const navItemsBlock = sidebarSrc.slice(
    sidebarSrc.indexOf('const navItems: NavItem[]'),
    sidebarSrc.indexOf('const quizNavItems: NavItem[]')
  )
  const studentNavSection = navItemsBlock.slice(navItemsBlock.indexOf('      : ['))
  assert.ok(studentNavSection.includes("label: 'Hub dos Jogos'"))
  assert.equal(studentNavSection.includes('/impacto-play/quiz'), false)
  assert.equal(studentNavSection.includes('/impacto-play/arena'), false)
  assert.equal(studentNavSection.includes('/impacto-play/solo'), false)
  assert.equal(studentNavSection.includes('/impacto-play/duelos'), false)
  assert.ok(studentNavSection.includes('/impacto-play/avatar'))
  assert.ok(studentNavSection.includes('/impacto-play/missoes'))
  assert.ok(studentNavSection.includes('/impacto-play/ranking'))
  assert.ok(studentNavSection.includes('/impacto-play/historico'))
  const quizNavBlock = sidebarSrc.slice(
    sidebarSrc.indexOf('const quizNavItems: NavItem[]'),
    sidebarSrc.indexOf('const getBadgeCount')
  )
  assert.ok(quizNavBlock.includes('isQuizSection'))
  assert.ok(quizNavBlock.includes('/impacto-play/quiz'))
  assert.ok(quizNavBlock.includes('/impacto-play/arena'))
  assert.ok(quizNavBlock.includes('/impacto-play/solo'))
  assert.ok(quizNavBlock.includes('/impacto-play/duelos'))
  const portalsSrc = readRepo('components/impacto-play/hub/HubModePortals.tsx')
  assert.equal(portalsSrc.includes('/impacto-play/avatar'), false)
  assert.equal(portalsSrc.includes('/impacto-play/missoes'), false)
  assert.equal(portalsSrc.includes('/impacto-play/ranking'), false)
  const activityPanelsSrc = readRepo('components/impacto-play/hub/HubActivityPanels.tsx')
  assert.ok(
    activityPanelsSrc.indexOf('Salas Abertas') < activityPanelsSrc.indexOf('Missões Ativas'),
    'Card de Missões Ativas deve ficar abaixo de Salas Abertas'
  )
  const quizPageSrc = readRepo('app/impacto-play/quiz/page.tsx')
  assert.ok(quizPageSrc.includes('TeacherDashboardHub'))
  assert.equal(quizPageSrc.includes('HubModePortals'), false)

  // Lobby Snake sem cards de modo espalhados + Hero Snake sem card de PIN + Modal ultra moderno de criação de sala
  const snakeLobbySrc = readRepo('app/impacto-play/snake/page.tsx')
  assert.ok(snakeLobbySrc.includes('<SnakeCreateRoomDialog'))
  assert.equal(snakeLobbySrc.includes('Jogar {mode.name}'), false)
  const snakeHeroSrc = readRepo('components/impacto-play/snake/SnakeHubHero.tsx')
  assert.equal(snakeHeroSrc.includes('Entrar com PIN da Sala'), false)
  assert.equal(snakeHeroSrc.includes('snake_room_pin'), false)
  const createDialogSrc = readRepo('components/impacto-play/snake/SnakeCreateRoomDialog.tsx')
  assert.ok(createDialogSrc.includes('startingMass') && createDialogSrc.includes('bonusDensity') && createDialogSrc.includes('minesEnabled'))
})


import { test as snakeLifecycleTest } from 'node:test'
import snakeLifecycleAssert from 'node:assert/strict'
import { existsSync as snakeExistsSync, readFileSync as snakeReadFileSync } from 'node:fs'
import { resolve as snakeResolvePath } from 'node:path'
import {
  computeSnakeRoomTiming,
  isSnakeRoomExpired,
  enrichSnakeRoomWithTiming,
  closeSnakeRoomInStore,
  pruneAndEnrichSnakeRooms,
} from '../lib/impacto-play/snake/snakeRoomServer.ts'

function createChainableMockSupabase() {
  const operations = []
  const makeChain = (table, action = 'select', payload = null) => {
    const chain = {
      select: () => makeChain(table, action === 'select' ? 'select' : action, payload),
      update: data => {
        operations.push({ table, action: 'update', data })
        return makeChain(table, 'update', data)
      },
      delete: () => {
        operations.push({ table, action: 'delete' })
        return makeChain(table, 'delete', null)
      },
      upsert: data => {
        operations.push({ table, action: 'upsert', data })
        return makeChain(table, 'upsert', data)
      },
      eq: (col, val) => {
        operations.push({ table, action, filter: { eq: [col, val] } })
        return chain
      },
      in: (col, vals) => {
        operations.push({ table, action, filter: { in: [col, vals] } })
        return chain
      },
      neq: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: null, error: null }),
      then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
    }
    return chain
  }
  return {
    operations,
    from: table => makeChain(table),
  }
}

snakeLifecycleTest('snakeRoomServer timing, expiration, pruning, and closure work accurately', async () => {
  const nowMs = Date.UTC(2026, 11, 28, 22, 0, 0)
  const startedTwoMinAgo = new Date(nowMs - 120_000).toISOString()
  const startedFiveMinAgo = new Date(nowMs - 300_000).toISOString()

  const activeRoom = {
    id: '11111111-1111-4111-8111-111111111111',
    code: '123456',
    mode: 'arena_global',
    status: 'playing',
    duration_seconds: 180,
    started_at: startedTwoMinAgo,
  }
  const expiredRoom = {
    id: '22222222-2222-4222-8222-222222222222',
    code: '654321',
    mode: 'arena_global',
    status: 'playing',
    duration_seconds: 180,
    started_at: startedFiveMinAgo,
  }
  const finishedRoom = {
    id: '33333333-3333-4333-8333-333333333333',
    code: '111222',
    mode: 'arena_global',
    status: 'finished',
    duration_seconds: 180,
    started_at: startedTwoMinAgo,
    ended_at: new Date(nowMs - 5_000).toISOString(),
  }

  const timing = computeSnakeRoomTiming(activeRoom, nowMs)
  snakeLifecycleAssert.equal(timing.remainingSeconds, 60)
  snakeLifecycleAssert.equal(timing.serverNowMs, nowMs)
  snakeLifecycleAssert.equal(timing.endsAtMs, nowMs + 60_000)

  snakeLifecycleAssert.equal(isSnakeRoomExpired(activeRoom, nowMs), false)
  snakeLifecycleAssert.equal(isSnakeRoomExpired(expiredRoom, nowMs), true)
  snakeLifecycleAssert.equal(isSnakeRoomExpired(finishedRoom, nowMs), true)

  const enriched = enrichSnakeRoomWithTiming(activeRoom, nowMs)
  snakeLifecycleAssert.equal(enriched.remaining_seconds, 60)
  snakeLifecycleAssert.equal(enriched.server_now_ms, nowMs)
  snakeLifecycleAssert.equal(typeof enriched.ends_at, 'string')

  const mockSb = createChainableMockSupabase()
  const liveList = await pruneAndEnrichSnakeRooms(mockSb, [activeRoom, expiredRoom, finishedRoom], nowMs)
  snakeLifecycleAssert.equal(liveList.length, 1)
  snakeLifecycleAssert.equal(liveList[0].id, '11111111-1111-4111-8111-111111111111')
  snakeLifecycleAssert.equal(liveList[0].remaining_seconds, 60)

  await closeSnakeRoomInStore(mockSb, '11111111-1111-4111-8111-111111111111')
  snakeLifecycleAssert.ok(
    mockSb.operations.some(op => op.table === 'play_snake_rooms' && op.action === 'update'),
    'closeSnakeRoomInStore must update play_snake_rooms status'
  )
})

snakeLifecycleTest('Snake arena enforces non-stacking auto powers, full stop on finish, persistent room on host leave, and room termination', () => {
  const root = snakeResolvePath(process.cwd())

  const arenaSrc = snakeReadFileSync(
    snakeResolvePath(root, 'components/impacto-play/snake/SnakeArenaClient.tsx'),
    'utf8'
  )
  // Auto-activated non-stacking powers (no manual hold/E slot)
  snakeLifecycleAssert.equal(arenaSrc.includes('setHeldPower'), false)
  snakeLifecycleAssert.equal(arenaSrc.includes('handleUseHeldPower'), false)
  snakeLifecycleAssert.equal(arenaSrc.includes('Ativar (E)'), false)
  snakeLifecycleAssert.match(arenaSrc, /activatePowerNow/)

  // Elastic wall bounce (never dies on wall), centered top clock, modernized player card, and end-of-match Reward Crate
  snakeLifecycleAssert.match(arenaSrc, /resolveArenaWallBounce/)
  snakeLifecycleAssert.equal(arenaSrc.includes('atingiu a barreira da arena'), false)
  snakeLifecycleAssert.match(arenaSrc, /role="timer"/)
  snakeLifecycleAssert.match(arenaSrc, /Painel de status do jogador/)
  snakeLifecycleAssert.match(arenaSrc, /RewardCrateModal/)
  snakeLifecycleAssert.match(arenaSrc, /source="snake"/)
  snakeLifecycleAssert.match(arenaSrc, /if\s*\([^)]*activePower[^)]*powerTicks/)

  // Complete stop, cinematic finish modal, new room on play again, early host leave without closing room
  snakeLifecycleAssert.match(arenaSrc, /if\s*\(\s*!w\s*\|\|\s*w\.finished\s*\)\s*return/)
  snakeLifecycleAssert.match(arenaSrc, /SnakeMatchFinishCinematic/)
  snakeLifecycleAssert.match(arenaSrc, /quickMatch:\s*true/)
  snakeLifecycleAssert.match(arenaSrc, /leaveConfirmOpen/)
  snakeLifecycleAssert.match(arenaSrc, /handleLeaveRoomOnly/)
  snakeLifecycleAssert.match(arenaSrc, /forceNewRoom:\s*true/)
  snakeLifecycleAssert.match(arenaSrc, /excludeRoomId:\s*room\.id/)
  snakeLifecycleAssert.match(arenaSrc, /roomClosedPromiseRef/)
  snakeLifecycleAssert.match(arenaSrc, /if\s*\(\s*finishSubmittedRef\.current\s*\)\s*return/)

  // Top-center simplified power overlay and full-screen finish cinematic
  const overlaySrc = snakeReadFileSync(
    snakeResolvePath(root, 'components/impacto-play/snake/SnakePowerCinematicOverlay.tsx'),
    'utf8'
  )
  snakeLifecycleAssert.match(overlaySrc, /PODER ATIVO/)
  snakeLifecycleAssert.match(overlaySrc, /powerActivationSeq/)
  snakeLifecycleAssert.match(overlaySrc, /SHORT_POWER_CUES/)

  const finishSrc = snakeReadFileSync(
    snakeResolvePath(root, 'components/impacto-play/snake/SnakeMatchFinishCinematic.tsx'),
    'utf8'
  )
  snakeLifecycleAssert.match(finishSrc, /<dialog/)
  snakeLifecycleAssert.match(finishSrc, /showModal\(\)/)
  snakeLifecycleAssert.match(finishSrc, /stageRef/)
  snakeLifecycleAssert.match(finishSrc, /actionsReady/)
  snakeLifecycleAssert.match(finishSrc, /playAgainDisabled/)
  snakeLifecycleAssert.match(finishSrc, /Sair para Início do Snake/)
  snakeLifecycleAssert.match(finishSrc, /useReducedMotion/)
  snakeLifecycleAssert.match(finishSrc, /AnimatedNumber/)
  snakeLifecycleAssert.match(finishSrc, /finalLeaderboard/)

  const matchPageSrc = snakeReadFileSync(
    snakeResolvePath(root, 'app/impacto-play/snake/[matchId]/page.tsx'),
    'utf8'
  )
  snakeLifecycleAssert.match(matchPageSrc, /loadedRoomIdRef/)
  snakeLifecycleAssert.match(matchPageSrc, /key=\{readyData\.room\.id\}/)

  const joinRouteSrc = snakeReadFileSync(
    snakeResolvePath(root, 'app/api/impacto-play/snake/rooms/join/route.ts'),
    'utf8'
  )
  snakeLifecycleAssert.match(joinRouteSrc, /forceNewRoom/)
  snakeLifecycleAssert.match(joinRouteSrc, /excludeRoomId/)

  // Close route & live lobby room tracking
  const closeRoutePath = snakeResolvePath(root, 'app/api/impacto-play/snake/rooms/close/route.ts')
  snakeLifecycleAssert.equal(snakeExistsSync(closeRoutePath), true)
  const closeRouteSrc = snakeReadFileSync(closeRoutePath, 'utf8')
  snakeLifecycleAssert.match(closeRouteSrc, /closeSnakeRoomInStore/)

  const lobbySrc = snakeReadFileSync(
    snakeResolvePath(root, 'app/impacto-play/snake/page.tsx'),
    'utf8'
  )
  snakeLifecycleAssert.match(lobbySrc, /visibleRooms/)
  snakeLifecycleAssert.match(lobbySrc, /play_snake_rooms/)
  snakeLifecycleAssert.match(lobbySrc, /_remainingSeconds/)
})

test('Sidebar game context persists across shared links and clears only on Hub Jogos', async () => {
  const {
    getRouteGameContext,
    isPlayHubRoot,
    isSharedPlayRoute,
    resolveNextStoredGameContext,
  } = await import('../components/impacto-play/sidebar/playSidebarConfig.ts')

  // Direct game routes
  assert.equal(getRouteGameContext('/impacto-play/quiz'), 'quiz')
  assert.equal(getRouteGameContext('/impacto-play/arena'), 'quiz')
  assert.equal(getRouteGameContext('/impacto-play/arena/room-1'), 'quiz')
  assert.equal(getRouteGameContext('/impacto-play/solo'), 'quiz')
  assert.equal(getRouteGameContext('/impacto-play/duelos'), 'quiz')
  assert.equal(getRouteGameContext('/impacto-play/duelos/duel-1'), 'quiz')
  assert.equal(getRouteGameContext('/impacto-play/snake'), 'snake')
  assert.equal(getRouteGameContext('/impacto-play/snake/match-1'), 'snake')
  assert.equal(getRouteGameContext('/impacto-play/avatar'), null)

  // Shared routes preserve previous game context
  for (const shared of [
    '/impacto-play/avatar',
    '/impacto-play/missoes',
    '/impacto-play/ranking',
    '/impacto-play/historico',
    '/impacto-play/historico/room-abc',
  ]) {
    assert.equal(isSharedPlayRoute(shared), true)
    assert.equal(resolveNextStoredGameContext('quiz', shared), 'quiz')
    assert.equal(resolveNextStoredGameContext('snake', shared), 'snake')
    assert.equal(resolveNextStoredGameContext(null, shared), null)
  }

  // Clicking Jogos (/impacto-play) clears active game context
  assert.equal(isPlayHubRoot('/impacto-play'), true)
  assert.equal(resolveNextStoredGameContext('quiz', '/impacto-play'), null)
  assert.equal(resolveNextStoredGameContext('snake', '/impacto-play'), null)

  // Switching directly from one game to another updates context
  assert.equal(resolveNextStoredGameContext('quiz', '/impacto-play/snake'), 'snake')
  assert.equal(resolveNextStoredGameContext('snake', '/impacto-play/quiz'), 'quiz')

  // Read-only guardian mode disables game context
  assert.equal(resolveNextStoredGameContext('quiz', '/impacto-play/avatar', { disabled: true }), null)

  // Sidebar renders both Quiz and Snake game links in desktop and mobile
  const sidebarSrc = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.match(sidebarSrc, /snakeNavItems\.length > 0/)
  assert.match(sidebarSrc, /quizNavItems\.length > 0/)
  assert.match(sidebarSrc, /PLAY_ACTIVE_GAME_STORAGE_KEY/)
  assert.match(sidebarSrc, /clearActiveGameContext/)
  assert.match(sidebarSrc, /tab\.id !== 'missoes'/)
  assert.equal(sidebarSrc.includes("key: 'snake:create'"), false)
  assert.equal(sidebarSrc.includes("key: 'snake:quick-play'"), false)
  assert.match(sidebarSrc, /isRoomsTab \? 'Salas'/)
  assert.match(sidebarSrc, /tab\.id === 'salas'/)

  const lobbyTabsMod = await import('../lib/impacto-play/snake/lobbyTabs.ts')
  assert.ok(lobbyTabsMod.SNAKE_LOBBY_TAB_IDS.includes('salas'))
  assert.equal(lobbyTabsMod.normalizeSnakeLobbyTab('salas'), 'salas')

  const snakePageSrc = readRepo('app/impacto-play/snake/page.tsx')
  assert.match(snakePageSrc, /SNAKE_CREATE_ROOM_OPEN_EVENT/)
  assert.match(snakePageSrc, /urlCreateParam/)
  assert.match(snakePageSrc, /activeTab === 'salas'/)
  assert.match(snakePageSrc, /<SnakeRoomsTabPanel/)
  assert.ok(
    snakePageSrc.indexOf("activeTab === 'jogar'") <
      snakePageSrc.indexOf('aria-labelledby="snake-preview-title"'),
    'Pré-visualização ao vivo deve aparecer apenas na aba Início (não em Salas)'
  )
  assert.match(
    snakePageSrc,
    /aria-labelledby="snake-instant-entry-title"\s+className="hidden md:flex/,
    'Card de Acesso Rápido deve ficar oculto no mobile'
  )
  assert.ok(
    snakePageSrc.indexOf('<div className="md:hidden">') >
      snakePageSrc.indexOf("activeTab === 'jogar'") &&
      snakePageSrc.indexOf('<div className="md:hidden">') <
        snakePageSrc.indexOf("activeTab === 'salas'"),
    'Card Salas Ao Vivo Abertas deve aparecer no mobile na aba Início'
  )

  const roomsPanelSrc = readRepo('components/impacto-play/snake/SnakeRoomsTabPanel.tsx')
  assert.match(roomsPanelSrc, /Salas Ao Vivo Abertas/)
  assert.match(roomsPanelSrc, /Criar Sala/)
  assert.match(roomsPanelSrc, /Entrar com PIN/)
  assert.match(roomsPanelSrc, /Partida Rápida/)
  assert.match(roomsPanelSrc, /grid-cols-3/)
  assert.equal(roomsPanelSrc.includes('Jogar Arena Global'), false)
  assert.equal(roomsPanelSrc.includes('Dificuldade dos bots'), false)
})

test('IMPACTO Snake Power Radii (+50%), field mechanics, tail preservation, and arena wiring', () => {
  // 1. Exact +50% radius values across all 7 requested powers
  assert.equal(SNAKE_POWER_RADII.magnet, 315) // 210 * 1.5
  assert.equal(SNAKE_POWER_RADII.freezeLocal, 1650) // 1100 * 1.5
  assert.equal(SNAKE_POWER_RADII.hurricane, 480) // 320 * 1.5
  assert.equal(SNAKE_POWER_RADII.vampireBite, 300) // Math.round(353 * 0.85)
  assert.equal(SNAKE_POWER_RADII.blackHolePull, 434) // Math.round(510 * 0.85)
  assert.equal(SNAKE_POWER_RADII.blackHoleAttract, 485) // Math.round(570 * 0.85)
  assert.equal(SNAKE_POWER_RADII.chronoField, 435) // 290 * 1.5
  assert.equal(SNAKE_POWER_RADII.midasTouch, 390) // 260 * 1.5

  // Bot freeze radii also increased by +50%
  assert.equal(BOT_AI_DIFFICULTY_PROFILES.easy.freezeRadius, 450)
  assert.equal(BOT_AI_DIFFICULTY_PROFILES.medium.freezeRadius, 570)
  assert.equal(BOT_AI_DIFFICULTY_PROFILES.hard.freezeRadius, 750)

  // Attract radius includes Dominance magnetism and +50% radii
  assert.equal(getSnakeAttractRadius('magnet', 16), 315)
  assert.equal(getSnakeAttractRadius('hurricane', 16), 480)
  assert.equal(getSnakeAttractRadius('black_hole', 16), 485)
  assert.equal(getSnakeAttractRadius('dominance', 16), 240)
  assert.equal(getSnakeAttractRadius(null, 16), 42)

  // 2. Functional field tests at the newly expanded (+50%) distances
  const [caster, enemy, allyTeam, allyTurma] = createInitialBots(4, 'arena_global', SNAKE_WORLD_RADIUS)
  const normTurma = r => String(r || '').split('•')[0].toLowerCase().trim()

  caster.id = 'caster'
  caster.x = 0
  caster.y = 0
  caster.mass = 400
  caster.maxMass = 400
  caster.team = 'azul'
  caster.turma = '8A'
  caster.spawnShieldTicks = 0

  enemy.id = 'enemy'
  enemy.team = 'vermelho'
  enemy.turma = '9B'
  enemy.mass = 220
  enemy.spawnShieldTicks = 0
  enemy.frozenTicks = 0
  enemy.chronoSlowTicks = 0

  allyTeam.id = 'ally-team'
  allyTeam.team = 'azul'
  allyTeam.turma = '9B'
  allyTeam.mass = 220
  allyTeam.spawnShieldTicks = 0
  allyTeam.frozenTicks = 0
  allyTeam.chronoSlowTicks = 0

  allyTurma.id = 'ally-turma'
  allyTurma.team = 'verde'
  allyTurma.turma = '8A'
  allyTurma.mass = 220
  allyTurma.spawnShieldTicks = 0
  allyTurma.frozenTicks = 0
  allyTurma.chronoSlowTicks = 0

  // Zero Absoluto reaches 1450px (< 1650) and respects friendly-fire in team/turma modes
  enemy.x = 1450
  enemy.y = 0
  allyTeam.x = 300
  allyTeam.y = 0
  allyTurma.x = 300
  allyTurma.y = 0
  const frozenCnt = applyFreezeWave({
    caster,
    targets: [enemy, allyTeam, allyTurma],
    radius: SNAKE_POWER_RADII.freezeLocal,
    durationTicks: 600,
    friendlyFireOff: true,
    isTurmaMode: true,
    normalizeTurma: normTurma,
  })
  assert.equal(frozenCnt, 1)
  assert.equal(enemy.frozenTicks, 600)
  assert.equal(allyTeam.frozenTicks, 0)
  assert.equal(allyTurma.frozenTicks, 0)

  // Furacão Cósmico pushes smaller enemy at 430px (< 480) outward, ignores allies & larger snakes
  enemy.x = 430
  enemy.y = 0
  applyHurricanePush({
    caster,
    targets: [enemy, allyTeam, allyTurma],
    stormRadius: SNAKE_WORLD_RADIUS,
    friendlyFireOff: true,
    isTurmaMode: true,
    normalizeTurma: normTurma,
  })
  assert.ok(enemy.x > 430, 'Furacão Cósmico deve afastar rival menor dentro de 480px')
  assert.equal(allyTeam.x, 300)

  // Buraco Negro NÃO puxa o corpo/cabeça das cobras dentro de 434px, mas arranca pontos (orbes de comida) do oponente e respeita aliados
  enemy.x = 390
  enemy.y = 0
  enemy.path = buildSnakeTailPath(enemy.x, enemy.y, 0, enemy.mass, 120)
  const enemyMassBeforeBH = enemy.mass
  const enemyTailBeforeBH = { ...enemy.path[20] }
  const bhOrbs = []
  const bhBeams = []
  const bhOrbGrid = new SpatialHashGrid(260)
  const bhRes = applyBlackHolePull({
    caster,
    targets: [enemy, allyTeam, allyTurma],
    friendlyFireOff: true,
    isTurmaMode: true,
    normalizeTurma: normTurma,
    frame: 0,
    outOrbs: bhOrbs,
    orbGrid: bhOrbGrid,
    allocateOrbId: () => bhOrbs.length + 1,
    outBeams: bhBeams,
  })
  assert.equal(enemy.x, 390, 'Buraco Negro NÃO deve puxar a cabeça da cobra rival')
  assert.equal(enemy.y, 0, 'Buraco Negro NÃO deve deslocar a cobra rival')
  assert.deepEqual(enemy.path[20], enemyTailBeforeBH, 'Buraco Negro NÃO deve puxar nem deformar os pontos do corpo da cobra rival')
  assert.ok(bhRes.extractedCount >= 1 && bhOrbs.length >= 1, 'Buraco Negro deve extrair orbes/pontos de comida do corpo do oponente dentro de 434px')
  assert.ok(enemy.mass < enemyMassBeforeBH, 'Oponente deve perder massa proporcional aos pontos arrancados pelo Buraco Negro')
  assert.equal(bhOrbs[0].isLoot, true)
  assert.equal(bhOrbs[0].sourceSnakeId, enemy.id)
  assert.ok(bhOrbs[0].sourceIgnoreTicks > 0, 'Orb extraído deve ter trava breve para a vítima não re-engolir imediatamente')
  assert.ok(bhBeams.length >= 1 && bhBeams.every(b => b.color === '#a855f7'), 'Buraco Negro deve emitir feixes gravitacionais até os segmentos afetados')
  assert.equal(allyTeam.x, 300)
  assert.equal(allyTeam.mass, 220)
  assert.equal(allyTurma.x, 300)
  assert.equal(allyTurma.mass, 220)

  // Bolha Temporal slows enemy at 390px (< 435) and respects turma + team allies
  enemy.x = 390
  enemy.y = 0
  applyChronoFieldSlow({
    caster,
    targets: [enemy, allyTeam, allyTurma],
    friendlyFireOff: true,
    isTurmaMode: true,
    normalizeTurma: normTurma,
  })
  assert.equal(enemy.chronoSlowTicks, 12)
  assert.equal(allyTeam.chronoSlowTicks, 0)
  assert.equal(allyTurma.chronoSlowTicks, 0)

  // Sifão Vampírico drains enemy at 270px (< 300), updates maxMass/maxWidthScale, and emits beam
  enemy.x = 270
  enemy.y = 0
  const beforeCasterMass = caster.mass
  const beforeEnemyMass = enemy.mass
  const beams = []
  applyVampireSiphon({
    caster,
    targets: [enemy, allyTeam],
    friendlyFireOff: true,
    isTurmaMode: false,
    normalizeTurma: normTurma,
    outBeams: beams,
  })
  assert.ok(beams.length >= 1)
  assert.ok(enemy.mass < beforeEnemyMass)
  assert.ok(caster.mass > beforeCasterMass)
  assert.equal(caster.maxMass, caster.mass)

  // Sifão Vampírico & Buraco Negro também afetam qualquer segmento do corpo dentro da área, mesmo com a cabeça fora!
  const bodyEnemy = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)[0]
  bodyEnemy.id = 'body-enemy'
  bodyEnemy.team = 'vermelho'
  bodyEnemy.turma = '9B'
  bodyEnemy.mass = 900
  bodyEnemy.spawnShieldTicks = 0
  // Cabeça bem fora do raio de vampiro (300) e buraco negro (434), mas cauda estendida até perto de (180, 0)
  bodyEnemy.x = 760
  bodyEnemy.y = 0
  bodyEnemy.angle = 0
  bodyEnemy.path = buildSnakeTailPath(bodyEnemy.x, bodyEnemy.y, 0, bodyEnemy.mass, 400)
  const bodySegs = getSnakeSegments(bodyEnemy).segs
  assert.ok(
    bodySegs.some(seg => Math.hypot(seg.x - caster.x, seg.y - caster.y) < SNAKE_POWER_RADII.vampireBite),
    'Cauda do rival deve estar dentro do raio do Sifão Vampírico enquanto a cabeça está fora'
  )
  const bodyBeams = []
  const bodyMassBefore = bodyEnemy.mass
  applyVampireSiphon({
    caster,
    targets: [bodyEnemy],
    friendlyFireOff: true,
    isTurmaMode: false,
    normalizeTurma: normTurma,
    outBeams: bodyBeams,
  })
  assert.ok(bodyBeams.length >= 1, 'Sifão Vampírico deve conectar raios nos segmentos do corpo dentro do raio')
  assert.ok(
    bodyBeams.every(b => Math.hypot(b.fromX - caster.x, b.fromY - caster.y) <= SNAKE_POWER_RADII.vampireBite + 40),
    'Raios devem partir dos segmentos dentro da área e não da cabeça distante'
  )
  assert.ok(bodyEnemy.mass < bodyMassBefore, 'Sifão Vampírico deve sugar massa mesmo quando só o corpo está na área')

  const headXBeforePull = bodyEnemy.x
  const tailPtBeforePull = { ...bodyEnemy.path[Math.min(bodyEnemy.path.length - 1, 80)] }
  const bodyMassBeforeBH = bodyEnemy.mass
  const bodyBhOrbs = []
  const bodyBhBeams = []
  const bodyBhGrid = new SpatialHashGrid(260)
  const bodyBhRes = applyBlackHolePull({
    caster,
    targets: [bodyEnemy],
    friendlyFireOff: true,
    isTurmaMode: false,
    normalizeTurma: normTurma,
    frame: 0,
    outOrbs: bodyBhOrbs,
    orbGrid: bodyBhGrid,
    allocateOrbId: () => bodyBhOrbs.length + 1,
    outBeams: bodyBhBeams,
  })
  assert.equal(bodyEnemy.x, headXBeforePull, 'Buraco Negro NÃO deve puxar a cabeça do rival mesmo quando o corpo está dentro da área')
  const tailPtAfterPull = bodyEnemy.path[Math.min(bodyEnemy.path.length - 1, 80)]
  assert.deepEqual(
    tailPtAfterPull,
    tailPtBeforePull,
    'Buraco Negro NÃO deve puxar os pontos do corpo da cobra para o centro'
  )
  assert.ok(bodyBhRes.extractedCount >= 1 && bodyBhOrbs.length >= 1, 'Buraco Negro deve arrancar comidas/pontos dos segmentos do corpo dentro do raio mesmo com a cabeça fora')
  assert.ok(bodyEnemy.mass < bodyMassBeforeBH, 'Buraco Negro deve drenar massa ao arrancar pontos do corpo dentro da área')
  assert.ok(
    bodyBhOrbs.every(o => Math.hypot(o.x - caster.x, o.y - caster.y) <= SNAKE_POWER_RADII.blackHolePull + 80),
    'Orbes arrancados devem surgir próximos aos segmentos do corpo dentro da área do Buraco Negro'
  )
  assert.ok(
    bodyBhGrid.queryRadius(caster.x, caster.y, SNAKE_POWER_RADII.blackHoleAttract).length >= 1,
    'Orbes arrancados devem ser inseridos no orbGrid para serem puxados imediatamente no mesmo frame'
  )

  // Respeita piso mínimo de massa (95): cobra no piso não perde massa extra nem gera orbes infinitos
  const minMassEnemy = createInitialBots(1, 'arena_global', SNAKE_WORLD_RADIUS)[0]
  minMassEnemy.id = 'min-mass-enemy'
  minMassEnemy.team = 'vermelho'
  minMassEnemy.turma = '9B'
  minMassEnemy.mass = 95
  minMassEnemy.spawnShieldTicks = 0
  minMassEnemy.x = 220
  minMassEnemy.y = 0
  minMassEnemy.path = buildSnakeTailPath(minMassEnemy.x, minMassEnemy.y, 0, minMassEnemy.mass, 120)
  const minOrbs = []
  const minBeams = []
  const minRes = applyBlackHolePull({
    caster,
    targets: [minMassEnemy],
    friendlyFireOff: true,
    isTurmaMode: false,
    normalizeTurma: normTurma,
    frame: 0,
    outOrbs: minOrbs,
    outBeams: minBeams,
  })
  assert.equal(minMassEnemy.mass, 95)
  assert.equal(minRes.extractedCount, 0)
  assert.equal(minOrbs.length, 0)
  assert.equal(minBeams.length, 0)

  // 3. Tail path preservation on teleport/revive/wormhole for giant snakes
  const giantTailPath = buildSnakeTailPath(0, 0, 0, 4500)
  const giantSegs = getSnakeSegments({ x: 0, y: 0, mass: 4500, path: giantTailPath })
  assert.ok(
    giantSegs.segs.length >= getSnakeSegmentCount(4500) - 2,
    `Cobra gigante deve manter cauda completa após teleporte (segs=${giantSegs.segs.length})`
  )

  // 4. Arena & Renderer integration checks
  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(arenaSrc, /SNAKE_POWER_RADII\.midasTouch/)
  assert.match(arenaSrc, /orbQueryR/)
  assert.match(arenaSrc, /applyHurricanePush/)
  assert.match(arenaSrc, /applyBlackHolePull/)
  assert.match(arenaSrc, /sourceIgnoreTicks/)
  assert.match(arenaSrc, /outOrbs: w\.orbs/)
  assert.match(arenaSrc, /applyChronoFieldSlow/)
  assert.match(arenaSrc, /applyVampireSiphon/)
  assert.match(arenaSrc, /applyFreezeWave/)
  assert.match(arenaSrc, /seenRemoteFreezeIds/)
  assert.match(arenaSrc, /if \(s\.isClone\) continue/)
  assert.match(arenaSrc, /!b\.isClone && !b\.isGoldenPinata/)
  assert.match(arenaSrc, /gemFeverMassMult = w\.weatherId === 'gem_fever' \? 2 : 1/)
  assert.match(arenaSrc, /powersEnabledInRoom && \(!s\.activePower/)

  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')
  assert.match(rendererSrc, /SNAKE_POWER_RADII\.midasTouch/)
  assert.match(rendererSrc, /SNAKE_POWER_RADII\.blackHolePull/)
  assert.match(rendererSrc, /SNAKE_POWER_RADII\.chronoField/)
  assert.match(rendererSrc, /SNAKE_POWER_RADII\.hurricane/)
  assert.match(rendererSrc, /SNAKE_POWER_RADII\.vampireBite/)
  assert.match(rendererSrc, /SNAKE_POWER_RADII\.magnet/)
  assert.equal(rendererSrc.includes('FORA DA ZONA'), false)
  assert.equal(arenaSrc.includes('Portal Dimensional atravessado'), false)
  assert.match(arenaSrc, /teleportInvincibilityTicks = 120/)
  assert.match(rendererSrc, /touchSteer\.alpha/)
  assert.equal(arenaSrc.includes('joystickBaseRef'), false)
  assert.equal(arenaSrc.includes('handleJoystickMove'), false)
  assert.match(arenaSrc, /beginTouchSteer/)
  assert.match(arenaSrc, /updateTouchSteer/)
  assert.match(arenaSrc, /endTouchSteer/)
  assert.match(arenaSrc, /computeDirectSteerAngle/)
})

test('IMPACTO Snake: controle direto por toque/deslize na tela (sem joystick) e flick preservado', async () => {
  const {
    TOUCH_STEER_HEAD_DEADZONE_PX,
    beginTouchSteer,
    computeDirectSteerAngle,
    createTouchSteerState,
    endTouchSteer,
    stepTouchSteerVisual,
    updateTouchSteer,
  } = await import('../lib/impacto-play/snake/touchSteer.ts')

  const steer = createTouchSteerState()
  assert.equal(steer.active, false)
  assert.equal(steer.pendingX, null)
  assert.equal(steer.pendingY, null)

  // Toque direto em qualquer posição da tela guia na direção relativa à cabeça da cobra
  beginTouchSteer(steer, 7, 500, 300)
  assert.equal(steer.active, true)
  assert.equal(steer.pointerId, 7)
  assert.equal(computeDirectSteerAngle(500, 300, 500, 300), null)
  assert.equal(
    computeDirectSteerAngle(500 + TOUCH_STEER_HEAD_DEADZONE_PX, 300, 500, 300),
    null
  )
  assert.ok(Math.abs((computeDirectSteerAngle(500, 120, 500, 300) ?? 99) + Math.PI / 2) < 1e-6)

  // Deslize contínuo atualiza a posição alvo em 360° sem âncora oculta
  updateTouchSteer(steer, 260, 300) // esquerda (PI)
  const leftAng = computeDirectSteerAngle(steer.knobX, steer.knobY, 500, 300)
  assert.ok(leftAng !== null && Math.abs(Math.abs(leftAng) - Math.PI) < 1e-6)

  updateTouchSteer(steer, 500, 480) // baixo (+PI/2)
  const downAng = computeDirectSteerAngle(steer.knobX, steer.knobY, 500, 300)
  assert.ok(downAng !== null && Math.abs(downAng - Math.PI / 2) < 1e-6)

  // Visual fade-in / fade-out e toque rápido preservado via pendingX/pendingY após soltar
  stepTouchSteerVisual(steer, 1)
  assert.ok(steer.alpha > 0.25)
  endTouchSteer(steer)
  assert.equal(steer.active, false)
  assert.equal(steer.pointerId, null)
  assert.equal(steer.pendingX, 500)
  assert.equal(steer.pendingY, 480)
  for (let i = 0; i < 10; i++) stepTouchSteerVisual(steer, 1)
  assert.equal(steer.alpha, 0)

  const countdownSrc = readRepo('components/impacto-play/snake/SnakeStartCountdownCinematic.tsx')
  assert.equal(countdownSrc.toLowerCase().includes('joystick'), false)
})

test('IMPACTO Snake: Chefão aparece grande, pulsando e chamativo no minimapa', async () => {
  const { drawMinimapGoldenPinata } = await import('../lib/impacto-play/snake/renderer.ts')

  const makeMockMiniCtx = () => {
    const arcs = []
    const gradients = []
    const rotations = []
    return {
      arcs,
      gradients,
      rotations,
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      save() {},
      restore() {},
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      fill() {},
      stroke() {},
      translate() {},
      rotate(angle) {
        rotations.push(angle)
      },
      arc(x, y, r) {
        arcs.push({ x, y, r })
      },
      createRadialGradient(x0, y0, r0, x1, y1, r1) {
        const stops = []
        gradients.push({ x0, y0, r0, x1, y1, r1, stops })
        return {
          addColorStop(offset, color) {
            stops.push({ offset, color })
          },
        }
      },
    }
  }

  const ctxFrame0 = makeMockMiniCtx()
  drawMinimapGoldenPinata(ctxFrame0, 62, 44, 0)
  // Expect halo + 2 sonar ping rings + outer core + inner rim = 5 arcs
  assert.equal(ctxFrame0.arcs.length, 5)
  assert.equal(ctxFrame0.gradients.length, 2)
  const radii0 = ctxFrame0.arcs.map(a => a.r)
  // Core radius must be well above regular snake dot (2.5) and player dot (4)
  assert.ok(radii0[3] >= 7, `Core radius deve ser grande (>=7), recebido ${radii0[3]}`)
  // Halo and sonar rings expand well beyond core
  assert.ok(radii0[0] >= 15, `Halo deve ser amplo (>=15), recebido ${radii0[0]}`)
  assert.ok(radii0[2] > radii0[1], 'Segunda onda de sonar deve estar em fase diferente da primeira')

  // Pulse & rotation advance over frames
  const ctxFrame8 = makeMockMiniCtx()
  drawMinimapGoldenPinata(ctxFrame8, 62, 44, 8)
  const radii8 = ctxFrame8.arcs.map(a => a.r)
  assert.notEqual(radii8[3], radii0[3], 'Raio do núcleo deve pulsar entre quadros')
  assert.notEqual(ctxFrame8.rotations[0], ctxFrame0.rotations[0], 'Brilho central deve rotacionar')

  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')
  assert.match(rendererSrc, /drawMinimapGoldenPinata\(miniCtx, center \+ rs\.x \* sc, center \+ rs\.y \* sc, frame\)/)
  const pinataDrawIdx = rendererSrc.indexOf('drawMinimapGoldenPinata(miniCtx')
  const localDotIdx = rendererSrc.indexOf("miniCtx.fillStyle = '#ffffff'")
  assert.ok(pinataDrawIdx > localDotIdx, 'Chefão deve ser desenhado por cima dos demais pontos no minimapa')

  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(arenaSrc, /goldenPinataActive/)
  assert.match(arenaSrc, /👑 CHEFÃO/)
})

test('IMPACTO Snake: Chefão é derrotado por múltiplas trombadas (sem matar quem bate) e tem modelo exclusivo', async () => {
  const {
    GOLDEN_PINATA_MAX_HP,
    resolvePinataRamBounce,
  } = await import('../lib/impacto-play/snake/physics.ts')

  assert.ok(GOLDEN_PINATA_MAX_HP >= 12, 'Chefão deve exigir o dobro de trombadas (12 HP)')

  // 1. Trombada normal causa 1 de dano, ricocheteia o atacante e empurra a Capy Dourada
  const normalHit = resolvePinataRamBounce({
    attackerX: 90,
    attackerY: 0,
    attackerAngle: 0,
    attackerHeadRadius: 16,
    attackerIsHeavy: false,
    pinataX: 120,
    pinataY: 0,
    pinataAngle: 0.2,
    pinataHp: GOLDEN_PINATA_MAX_HP,
    pinataMaxHp: GOLDEN_PINATA_MAX_HP,
    impactSegX: 112,
    impactSegY: 0,
    impactSegRadius: 20,
    stormRadius: 3200,
  })
  assert.equal(normalHit.bounced, true)
  assert.equal(normalHit.damage, 1)
  assert.equal(normalHit.heavy, false)
  assert.equal(normalHit.nextHp, GOLDEN_PINATA_MAX_HP - 1)
  assert.equal(normalHit.defeated, false)
  assert.ok(normalHit.attackerX < 90, 'Atacante deve ricochetear para trás na trombada')
  assert.ok(normalHit.pinataX > 120, 'Capy Dourada deve ser empurrada pelo impacto')

  // 2. Trombada com Turbo / Dash causa dano dobrado (2) e derrota quando HP chega a 0
  const heavyKo = resolvePinataRamBounce({
    attackerX: 100,
    attackerY: 0,
    attackerAngle: 0,
    attackerHeadRadius: 16,
    attackerIsHeavy: true,
    pinataX: 122,
    pinataY: 0,
    pinataAngle: 0,
    pinataHp: 2,
    pinataMaxHp: GOLDEN_PINATA_MAX_HP,
    impactSegX: 120,
    impactSegY: 0,
    impactSegRadius: 20,
    stormRadius: 3200,
  })
  assert.equal(heavyKo.bounced, true)
  assert.equal(heavyKo.damage, 2)
  assert.equal(heavyKo.heavy, true)
  assert.equal(heavyKo.nextHp, 0)
  assert.equal(heavyKo.defeated, true)

  // 3. Integração na arena, Bot AI, áudio e renderizador
  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(arenaSrc, /resolvePinataRamBounce/)
  assert.match(arenaSrc, /applyPinataBump/)
  assert.match(arenaSrc, /if \(b\.activePower === 'ghost' \|\| b\.isClone \|\| b\.isGoldenPinata\) continue/)
  assert.match(arenaSrc, /TROMBADA!/)

  const botAiSrc = readRepo('lib/impacto-play/snake/botAi.ts')
  assert.match(botAiSrc, /if \(other\.isGoldenPinata\) continue/)

  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')
  assert.match(rendererSrc, /pinataHitFlash/)
  assert.match(rendererSrc, /drawBossSnakeHead/)
  assert.match(rendererSrc, /👑 CHEFÃO/)
  assert.match(rendererSrc, /floatingTexts/)

  const sfxSrc = readRepo('lib/impacto-play/snake/soundEffects.ts')
  assert.match(sfxSrc, /pinataBump\(/)
  assert.match(sfxSrc, /pinataBreak\(/)
})

test('IMPACTO Snake: Explosão cinematográfica em tela cheia ao acionar poder Fênix', () => {
  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  const overlaySrc = readRepo('components/impacto-play/snake/SnakePowerCinematicOverlay.tsx')
  const phoenixCinematicSrc = readRepo('components/impacto-play/snake/SnakePhoenixExplosionCinematic.tsx')
  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')

  assert.match(arenaSrc, /triggerPhoenixExplosion/)
  assert.match(arenaSrc, /emitScreenExplosion/)
  assert.match(arenaSrc, /EXPLOSÃO FÊNIX!/)
  assert.match(arenaSrc, /phoenixExplosion=\{phoenixExplosion\}/)
  assert.match(overlaySrc, /SnakePhoenixExplosionCinematic/)
  assert.match(phoenixCinematicSrc, /EXPLOSÃO DA FÊNIX!/)
  assert.match(phoenixCinematicSrc, /useReducedMotion/)
  assert.match(phoenixCinematicSrc, /pointer-events-none fixed inset-0/)
  assert.match(rendererSrc, /if \(power === 'phoenix'\)/)
})

test('IMPACTO Snake: Toque de Midas com ícone moderno, pele dourada e cinematic em tela cheia', () => {
  const arenaSrc = readRepo('components/impacto-play/snake/SnakeArenaClient.tsx')
  const overlaySrc = readRepo('components/impacto-play/snake/SnakePowerCinematicOverlay.tsx')
  const midasCinematicSrc = readRepo('components/impacto-play/snake/SnakeMidasCinematic.tsx')
  const rendererSrc = readRepo('lib/impacto-play/snake/renderer.ts')

  assert.equal(SNAKE_POWERS.midas_touch.icon, '✨')
  assert.match(arenaSrc, /triggerMidasCinematic/)
  assert.match(arenaSrc, /midasCinematic=\{midasCinematic\}/)
  assert.match(arenaSrc, /JACKPOT DE MIDAS!/)
  assert.match(overlaySrc, /SnakeMidasCinematic/)
  assert.match(midasCinematicSrc, /TOQUE DE MIDAS!/)
  assert.match(midasCinematicSrc, /useReducedMotion/)
  assert.match(rendererSrc, /const isMidas = snake\.activePower === 'midas_touch'/)
})

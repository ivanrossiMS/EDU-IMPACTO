import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const {
  PLAY_ACHIEVEMENTS_CATALOG,
  PLAY_MISSIONS_CATALOG,
  computeExpectedMissionCount,
  evaluateAchievementMetric,
  getMissionDifficultyTier,
  getMissionSlotGroup,
  inferPlayCatalogGameId,
  isQualifiedGeoWin,
  isValidCompletedGeoMatch,
  isValidCompletedSnakeMatch,
  selectActiveMissionsForPeriod,
  selectNextUnlockableAchievements,
} = await import('../lib/impacto-play/achievementsEngine.ts')

const { getEffectiveMissionTarget } = await import('../lib/impacto-play/playConfig.ts')

const { calculateLevel, getXPForLevel } = await import('../lib/impacto-play/rewards.ts')

const {
  getMissionActionTarget,
  getMissionCycleInfo,
  getMissionDifficultyMeta,
  getMissionProgressState,
  groupAndSortMissions,
} = await import('../lib/impacto-play/missionUtils.ts')

function readRepo(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

function emptyCounters(overrides = {}) {
  return {
    soloToday: 0,
    challengeToday: 0,
    realtimeToday: 0,
    quizCorrectToday: 0,
    quizWinsToday: 0,
    quizPerfectToday: 0,
    quizDistinctThemesToday: 0,
    snakeMatchesToday: 0,
    snakeWinsToday: 0,
    snakeKillsToday: 0,
    snakeBestMassToday: 0,
    snakePowersToday: 0,
    snakeGemsToday: 0,
    soloWeek: 0,
    challengeWeek: 0,
    realtimeWeek: 0,
    quizCorrectWeek: 0,
    quizWinsWeek: 0,
    quizPerfectWeek: 0,
    quizDistinctThemesWeek: 0,
    snakeMatchesWeek: 0,
    snakeWinsWeek: 0,
    snakeKillsWeek: 0,
    snakeGemsWeek: 0,
    snakePowersWeek: 0,
    snakeMegaCoresWeek: 0,
    activeDaysWeek: 0,
    avatarCustomized: false,
    quizCorrectTotal: 0,
    quizMatchesTotal: 0,
    quizSoloTotal: 0,
    quizChallengeTotal: 0,
    quizRealtimeTotal: 0,
    quizWinsTotal: 0,
    quizPerfectTotal: 0,
    snakeMatchesTotal: 0,
    snakeWinsTotal: 0,
    snakeMaxMassBest: 0,
    snakeKillsTotal: 0,
    snakeSurvivorWins: 0,
    snakeRegicidesTotal: 0,
    ...overrides,
  }
}

test('Catálogo de Missões recalibrado: IDs únicos, escopo completo e todos os critérios suportados', () => {
  assert.ok(PLAY_MISSIONS_CATALOG.length >= 35, 'Catálogo deve conter amplo conjunto de missões calibradas')

  const seenIds = new Set()
  const byGame = { quiz: 0, snake: 0, geoguess: 0, global: 0 }
  const byType = { daily: 0, weekly: 0, epic: 0 }
  const sampleCounters = emptyCounters()

  for (const m of PLAY_MISSIONS_CATALOG) {
    assert.ok(!seenIds.has(m.id), `ID duplicado: ${m.id}`)
    seenIds.add(m.id)
    assert.ok(m.target_count >= 1, `${m.id} deve ter target_count >= 1`)
    assert.ok(m.reward_xp > 0, `${m.id} deve conceder XP positivo`)
    assert.ok(m.reward_coins >= 0, `${m.id} deve conceder moedas válidas`)

    const g = inferPlayCatalogGameId(m)
    byGame[g]++
    byType[m.type]++

    const evalCount = computeExpectedMissionCount(m.type, m.criteria, sampleCounters, m.target_count)
    assert.notEqual(
      evalCount,
      null,
      `Critério "${m.criteria}" (${m.type}) em ${m.id} deve estar implementado em computeExpectedMissionCount`
    )
  }

  assert.ok(byGame.quiz >= 18, 'Deve haver >= 18 missões de Quiz')
  assert.ok(byGame.snake >= 22, 'Deve haver >= 22 missões de Snake')
  assert.ok(byGame.geoguess >= 20, 'Deve haver >= 20 missões de Impacto - Geo')
  assert.ok(byGame.global >= 12, 'Deve haver >= 12 missões Multi-Jogos')
  assert.ok(byType.daily >= 25 && byType.weekly >= 22 && byType.epic >= 23)
  assert.ok(PLAY_ACHIEVEMENTS_CATALOG.length >= 150, 'Catálogo expandido deve ter >= 150 conquistas')
  const achIds = new Set(PLAY_ACHIEVEMENTS_CATALOG.map(a => a.id))
  assert.equal(achIds.size, PLAY_ACHIEVEMENTS_CATALOG.length, 'IDs das conquistas devem ser únicos')
})

test('Rotação determinística de missões evita sobrecarga e calibra orçamento diário/semanal de XP e Moedas', () => {
  const active = selectActiveMissionsForPeriod(PLAY_MISSIONS_CATALOG, {
    daily: '2026-12-29',
    weekly: '2026-W53',
  })
  const dailies = active.filter(m => m.type === 'daily')
  const weeklies = active.filter(m => m.type === 'weekly')
  const epics = active.filter(m => m.type === 'epic')

  assert.equal(dailies.length, 7, 'Deve ativar exatamente 7 missões diárias por dia (2 Quiz + 2 Snake + 2 Geo + 1 Multi)')
  assert.equal(weeklies.length, 8, 'Deve ativar exatamente 8 missões semanais por semana (2 Quiz + 2 Snake + 2 Geo + 2 Multi)')
  assert.equal(epics.length, 23, 'Deve manter as 23 missões épicas permanentes')

  const dailySlots = new Set(dailies.map(m => getMissionSlotGroup(m)))
  const weeklySlots = new Set(weeklies.map(m => getMissionSlotGroup(m)))
  assert.equal(dailySlots.size, 7, 'Não deve haver dois slots sobrepostos no mesmo dia')
  assert.equal(weeklySlots.size, 8, 'Não deve haver dois slots sobrepostos na mesma semana')

  const dailyMaxXp = dailies.reduce((s, m) => s + m.reward_xp, 0)
  const dailyMaxCoins = dailies.reduce((s, m) => s + m.reward_coins, 0)
  const weeklyMaxXp = weeklies.reduce((s, m) => s + m.reward_xp, 0)
  const weeklyMaxCoins = weeklies.reduce((s, m) => s + m.reward_coins, 0)

  assert.ok(dailyMaxXp <= 750, `Orçamento diário de XP deve ser equilibrado (<=750), veio ${dailyMaxXp}`)
  assert.ok(dailyMaxCoins <= 300, `Orçamento diário de moedas deve ser equilibrado (<=300), veio ${dailyMaxCoins}`)
  assert.ok(weeklyMaxXp <= 2400, `Orçamento semanal de XP deve ser equilibrado (<=2400), veio ${weeklyMaxXp}`)
  assert.ok(weeklyMaxCoins <= 980, `Orçamento semanal de moedas deve ser equilibrado (<=980), veio ${weeklyMaxCoins}`)

  // Mesma semente gera exatamente a mesma seleção; dias diferentes variam
  const sameDay = selectActiveMissionsForPeriod(PLAY_MISSIONS_CATALOG, {
    daily: '2026-12-29',
    weekly: '2026-W53',
  })
  assert.deepEqual(
    active.map(m => m.id),
    sameDay.map(m => m.id)
  )
  assert.ok(['easy', 'medium', 'hard', 'epic'].includes(getMissionDifficultyTier(dailies[0])))
  assert.equal(getMissionDifficultyMeta('hard', 'daily').label, 'Difícil')
})

test('Anti-explosão de conquistas: 1ª partida e critérios multi-jogos são progressivos e sem cascata', () => {
  // Simula 1º Treino Solo: 8/8 acertos, nível 2, 165 XP, 250 moedas, manhã de sábado
  const firstMatchMetrics = {
    xp: 165,
    coins: 250,
    level: 2,
    streakBest: 1,
    duelWins: 0,
    totalCorrect: 8,
    correctByTheme: { matematica: 8 },
    distinctThemesCorrect: 1,
    duelCompletedTotal: 1,
    duelSoloCompleted: 1,
    duelChallengeCompleted: 0,
    duelRealtimeCompleted: 0,
    missionsCompletedTotal: 0,
    epicMissionsCompleted: 0,
    itemsOwnedTotal: 0,
    itemsPurchasedTotal: 0,
    hasRareItem: false,
    hasLegendaryItem: false,
    avatarCustomized: false,
    fullAvatarEquipped: false,
    stickersEquippedCount: 0,
    earlyBirdCount: 1,
    nightOwlCount: 0,
    weekendStudyCount: 1,
    rankingPosition: null,
    activeRankedPlayers: 0,
    unlockedNonSupremeCount: 0,
    snakeMatchesPlayed: 0,
    snakeWins: 0,
    snakeEliminationsTotal: 0,
    snakeBestEliminationsMatch: 0,
    snakeMaxMassBest: 0,
    snakePowersUsedTotal: 0,
    snakeGemsEaten: 0,
    snakeMegaCoresEaten: 0,
    snakeSurvivorWins: 0,
    snakePhoenixUsed: 0,
    snakeRegicidesTotal: 0,
  }

  const unlockedOnFirstMatch = PLAY_ACHIEVEMENTS_CATALOG.filter(a => {
    if (a.criteria === 'all_achievements') return false
    return evaluateAchievementMetric(a.criteria, firstMatchMetrics) >= a.required_count
  })
  assert.deepEqual(
    unlockedOnFirstMatch.map(a => a.id),
    ['ach-first-play', 'ach-correct-1', 'ach-solo-1'],
    `1ª partida não deve estourar 6+ conquistas simultâneas; desbloqueou: ${unlockedOnFirstMatch.map(x => x.id).join(', ')}`
  )

  // Campeão Multi-Jogos exige ao menos 1 vitória em CADA jogo (Quiz e Snake)
  assert.ok(
    evaluateAchievementMetric('cross_game_wins', { ...firstMatchMetrics, duelWins: 10, snakeWins: 0 }) < 8
  )
  assert.equal(
    evaluateAchievementMetric('cross_game_wins', { ...firstMatchMetrics, duelWins: 5, snakeWins: 3 }),
    8
  )
})

test('Calibração: 1 partida típica (e mesmo forte) de IMPACTO - Snake NÃO completa quase todas as missões', () => {
  // Simula 1 partida forte de 4m: 2.800 massa, 12 abates, 15 gemas, 17 poderes, 2 mega núcleos, 2 caixas, 1 borboleta, #2 lugar
  const afterOneSnakeMatch = emptyCounters({
    snakeMatchesToday: 1,
    snakeMatchesWeek: 1,
    snakeMatchesTotal: 1,
    snakeKillsToday: 12,
    snakeKillsWeek: 12,
    snakeKillsTotal: 12,
    snakeBestMassToday: 2800,
    snakeMaxMassBest: 2800,
    snakePowersToday: 17,
    snakePowersWeek: 17,
    snakeGemsToday: 15,
    snakeGemsWeek: 15,
    snakeMegaCoresToday: 2,
    snakeMegaCoresWeek: 2,
    snakeBoxesToday: 2,
    snakeButterfliesToday: 1,
    snakePodiumsToday: 1,
    snakePodiumsWeek: 1,
    activeDaysWeek: 1,
  })

  const completedAfterOne = PLAY_MISSIONS_CATALOG.filter(m => {
    const val = computeExpectedMissionCount(m.type, m.criteria, afterOneSnakeMatch, m.target_count) ?? 0
    return val >= m.target_count
  })

  assert.equal(
    completedAfterOne.length,
    0,
    `Nenhuma missão deveria completar em 1 única partida padrão (#2); completaram: ${completedAfterOne.map(x => x.id).join(', ')}`
  )

  // Mesmo se vencer em #1 na 1ª partida, apenas a missão diária de vitória deve completar
  const afterOneWinMatch = {
    ...afterOneSnakeMatch,
    snakeWinsToday: 1,
    snakeWinsWeek: 1,
    snakeWinsTotal: 1,
  }
  const completedAfterOneWin = PLAY_MISSIONS_CATALOG.filter(m => {
    const val = computeExpectedMissionCount(m.type, m.criteria, afterOneWinMatch, m.target_count) ?? 0
    return val >= m.target_count
  })
  assert.deepEqual(
    completedAfterOneWin.map(m => m.id),
    ['daily-snake-win-1']
  )
})

test('Calibração: 1 partida típica de Impacto - Quiz NÃO completa quase todas as missões', () => {
  // Simula 1 Treino Solo de 8 questões com 7 acertos em Matemática
  const afterOneQuizMatch = emptyCounters({
    soloToday: 1,
    soloWeek: 1,
    quizSoloTotal: 1,
    quizMatchesTotal: 1,
    quizCorrectToday: 7,
    quizCorrectWeek: 7,
    quizCorrectTotal: 7,
    quizDistinctThemesToday: 1,
    quizDistinctThemesWeek: 1,
    activeDaysWeek: 1,
  })

  const completed = PLAY_MISSIONS_CATALOG.filter(m => {
    const val = computeExpectedMissionCount(m.type, m.criteria, afterOneQuizMatch, m.target_count) ?? 0
    return val >= m.target_count
  })
  assert.equal(completed.length, 0)

  // Com 8/8 (100% gabarito), apenas a missão de mérito Gabarito Impecável deve completar
  const afterPerfectSolo = {
    ...afterOneQuizMatch,
    quizCorrectToday: 8,
    quizCorrectWeek: 8,
    quizCorrectTotal: 8,
    quizPerfectToday: 1,
    quizPerfectWeek: 1,
    quizPerfectTotal: 1,
  }
  const completedPerfect = PLAY_MISSIONS_CATALOG.filter(m => {
    const val = computeExpectedMissionCount(m.type, m.criteria, afterPerfectSolo, m.target_count) ?? 0
    return val >= m.target_count
  })
  assert.deepEqual(
    completedPerfect.map(m => m.id),
    ['daily-quiz-perfect-1']
  )
})

test('Missões Multi-Jogos e Presença Semanal exigem ambos os jogos / múltiplos dias', () => {
  // Jogar 50 partidas de Quiz e 0 de Snake em 1 único dia nunca completa combos nem 4 dias ativos
  const quizOnly = emptyCounters({
    soloToday: 50,
    soloWeek: 50,
    quizMatchesTotal: 50,
    quizWinsTotal: 25,
    quizCorrectToday: 400,
    activeDaysWeek: 1,
  })

  const comboDaily = PLAY_MISSIONS_CATALOG.find(m => m.id === 'daily-combo-quiz-snake-v2')
  const precisionDaily = PLAY_MISSIONS_CATALOG.find(m => m.id === 'daily-cross-precision')
  const comboWeekly = PLAY_MISSIONS_CATALOG.find(m => m.id === 'weekly-combo-quiz-snake')
  const daysWeekly = PLAY_MISSIONS_CATALOG.find(m => m.id === 'weekly-active-days-4')
  const epicVeteran = PLAY_MISSIONS_CATALOG.find(m => m.id === 'epic-cross-veteran-50')
  const epicWins = PLAY_MISSIONS_CATALOG.find(m => m.id === 'epic-cross-wins-30')

  assert.equal(computeExpectedMissionCount('daily', comboDaily.criteria, quizOnly, comboDaily.target_count), 2)
  assert.equal(computeExpectedMissionCount('daily', precisionDaily.criteria, quizOnly, precisionDaily.target_count), 12)
  assert.equal(computeExpectedMissionCount('weekly', comboWeekly.criteria, quizOnly, comboWeekly.target_count), 6)
  assert.equal(computeExpectedMissionCount('weekly', daysWeekly.criteria, quizOnly, daysWeekly.target_count), 1)
  assert.equal(computeExpectedMissionCount('epic', epicVeteran.criteria, quizOnly, epicVeteran.target_count), 35)
  assert.equal(computeExpectedMissionCount('epic', epicWins.criteria, quizOnly, epicWins.target_count), 20)

  // Quando joga ambos os jogos e 4 dias distintos, todas concluem!
  const balancedMulti = emptyCounters({
    soloToday: 2,
    snakeMatchesToday: 2,
    quizCorrectToday: 13,
    snakeKillsToday: 12,
    soloWeek: 6,
    snakeMatchesWeek: 6,
    activeDaysWeek: 4,
    quizMatchesTotal: 35,
    snakeMatchesTotal: 35,
    quizWinsTotal: 20,
    snakeWinsTotal: 20,
  })
  assert.equal(computeExpectedMissionCount('daily', comboDaily.criteria, balancedMulti, comboDaily.target_count), 4)
  assert.equal(computeExpectedMissionCount('daily', precisionDaily.criteria, balancedMulti, precisionDaily.target_count), 24)
  assert.equal(computeExpectedMissionCount('weekly', comboWeekly.criteria, balancedMulti, balancedMulti && comboWeekly.target_count), 12)
  assert.equal(computeExpectedMissionCount('weekly', daysWeekly.criteria, balancedMulti, daysWeekly.target_count), 4)
  assert.equal(computeExpectedMissionCount('epic', epicVeteran.criteria, balancedMulti, epicVeteran.target_count), 70)
  assert.equal(computeExpectedMissionCount('epic', epicWins.criteria, balancedMulti, epicWins.target_count), 40)
})

test('Anti-farm Snake: desistências rápidas não contam como partida concluída', () => {
  assert.equal(isValidCompletedSnakeMatch({ mode: 'arena_global', duration_seconds: 15, is_winner: false }), false)
  assert.equal(isValidCompletedSnakeMatch({ mode: 'arena_global', duration_seconds: 40, early_exit: true, is_winner: false }), false)
  assert.equal(isValidCompletedSnakeMatch({ mode: 'arena_global', duration_seconds: 65, early_exit: true, is_winner: false }), true)
  assert.equal(isValidCompletedSnakeMatch({ mode: 'arena_global', duration_seconds: 120, is_winner: false }), true)
  assert.equal(isValidCompletedSnakeMatch({ mode: 'sobrevivencia', duration_seconds: 25, is_winner: true }), true)
})

test('Helpers de Missão (missionUtils): progresso seguro, ordenação, ciclo e deep-links', () => {
  // Nunca marca como pronta se rawCurrent < target mesmo com completed_at legado
  const stale = getMissionProgressState({
    current_count: 5,
    target_count: 18,
    completed_at: '2026-12-28T10:00:00.000Z',
    claimed_at: null,
  })
  assert.equal(stale.completed, false)
  assert.equal(stale.claimable, false)
  assert.equal(stale.pct, 28)

  const ready = getMissionProgressState({
    current_count: 18,
    target_count: 18,
    completed_at: null,
    claimed_at: null,
  })
  assert.equal(ready.completed, true)
  assert.equal(ready.claimable, true)
  assert.equal(ready.pct, 100)

  const grouped = groupAndSortMissions([
    { id: 'c1', type: 'daily', current_count: 3, target_count: 3, claimed_at: '2026-12-28T12:00:00Z' },
    { id: 'a1', type: 'daily', current_count: 2, target_count: 10 },
    { id: 'a2', type: 'weekly', current_count: 8, target_count: 10 },
    { id: 'r1', type: 'daily', current_count: 4, target_count: 4 },
  ])
  assert.deepEqual(grouped.claimable.map(m => m.id), ['r1'])
  assert.deepEqual(grouped.inProgress.map(m => m.id), ['a2', 'a1'])
  assert.deepEqual(grouped.claimed.map(m => m.id), ['c1'])

  const dailyCycle = getMissionCycleInfo('daily', Date.UTC(2026, 11, 28, 15, 0, 0))
  const weeklyCycle = getMissionCycleInfo('weekly', Date.UTC(2026, 11, 28, 15, 0, 0))
  const epicCycle = getMissionCycleInfo('epic', Date.UTC(2026, 11, 28, 15, 0, 0))
  assert.ok(dailyCycle.label.startsWith('Renova em '))
  assert.ok(weeklyCycle.label.startsWith('Renova em '))
  assert.equal(epicCycle.shortLabel, 'Permanente')

  assert.equal(getMissionActionTarget({ criteria: 'snake_elimination', game_id: 'snake' }).path, '/impacto-play/snake')
  assert.equal(getMissionActionTarget({ criteria: 'duel_solo_completed', game_id: 'quiz' }).path, '/impacto-play/solo')
  assert.equal(getMissionActionTarget({ criteria: 'quiz_and_snake_today', game_id: 'global' }).path, '/impacto-play')
})

test('Integridade de UI & APIs de Missões (filtros, anti-stale e sequência de cinemáticas)', () => {
  const missoesPage = readRepo('app/impacto-play/missoes/page.tsx')
  assert.ok(
    missoesPage.includes('[scopedAchievements, searchQuery, statusFilter]'),
    'Filtro de jogo em Conquistas deve atualizar reativamente via scopedAchievements'
  )
  assert.ok(missoesPage.includes('<MissionCard'), 'Página de Missões deve usar MissionCard compartilhado')

  const snakePage = readRepo('app/impacto-play/snake/page.tsx')
  assert.ok(snakePage.includes('groupAndSortMissions'), 'Aba Missões do Snake deve agrupar Prontas/Em Andamento/Resgatadas')
  assert.ok(snakePage.includes('pendingLevelUpRef'), 'Aba Missões do Snake deve encadear Level Up após fechar celebração')

  const missionsApi = readRepo('app/api/impacto-play/missions/route.ts')
  assert.ok(missionsApi.includes('ensurePlayCatalogSeeded'), 'API de resgate deve sincronizar catálogo ativo')
  assert.ok(missionsApi.includes('getMissionProgressState'), 'API de resgate deve validar progresso real')
})

test('Cinemática fullscreen de Resgate de Missões & Conquistas (Top-Layer <dialog>, Canvas 2D, 3 atos e SFX)', () => {
  const cinematic = readRepo('components/impacto-play/RewardAchievementCinematic.tsx')
  assert.ok(cinematic.includes('<dialog'), 'Deve usar <dialog> nativo no Top Layer para cobrir toda a viewport')
  assert.ok(cinematic.includes('dialog.showModal()'), 'Deve promover celebração ao Top Layer via showModal()')
  assert.ok(cinematic.includes('play-reward-dialog'), 'Deve aplicar classe CSS top-layer play-reward-dialog')
  assert.ok(cinematic.includes('useReducedMotion'), 'Deve respeitar prefers-reduced-motion')
  assert.ok(cinematic.includes('CinematicRewardCanvas'), 'Deve integrar engine Canvas 2D para fogos, moedas e confetes')
  assert.ok(cinematic.includes('Recompensa Resgatada!'), 'Deve exibir headline de resgate de missão')
  assert.ok(cinematic.includes('Conquista Desbloqueada!'), 'Deve exibir headline de conquista única')
  assert.ok(cinematic.includes('Próxima Conquista'), 'Deve apresentar conquistas por vez em destaque individual')
  assert.ok(!cinematic.includes('Nova Coleção de Troféus!'), 'Não deve despejar grade com múltiplas conquistas de uma só vez')
  assert.ok(cinematic.includes('playSfx.rewardAnticipation('), 'Deve tocar antecipação de abertura da recompensa')
  assert.ok(cinematic.includes('playSfx.rewardBurst('), 'Deve tocar explosão sonora ao revelar recompensas')
  assert.ok(cinematic.includes('playSfx.achievementFanfare('), 'Deve tocar fanfarra épica ao revelar conquista')
  assert.ok(cinematic.includes('playSfx.celebrationPop('), 'Deve tocar áudio interativo ao soltar fogos na tela')

  const canvasSrc = readRepo('components/impacto-play/CinematicRewardCanvas.tsx')
  assert.ok(canvasSrc.includes('<canvas'), 'Engine deve renderizar em <canvas> fullscreen')
  assert.ok(canvasSrc.includes('document.hidden'), 'Engine Canvas 2D deve pausar quando a aba estiver oculta')
  assert.ok(canvasSrc.includes("kind === 'firework'") && canvasSrc.includes("kind === 'coins'"), 'Engine deve suportar fogos e chuva de moedas 3D')

  const css = readRepo('app/impacto-play/play.css')
  assert.ok(css.includes('dialog.play-reward-dialog'), 'play.css deve estilizar dialog.play-reward-dialog')
  assert.ok(css.includes('@starting-style'), 'play.css deve incluir entrada suave @starting-style no Top Layer')
  assert.ok(css.includes('playRewardImpactShake'), 'play.css deve definir impacto cinematográfico playRewardImpactShake')

  const sfx = readRepo('lib/impacto-play/soundEffects.ts')
  for (const fn of ['rewardAnticipation', 'rewardBurst', 'achievementFanfare', 'celebrationPop']) {
    assert.ok(sfx.includes(`${fn}(`), `soundEffects.ts deve exportar playSfx.${fn}()`)
  }
})

test('Conquistas por vez e calibração de nível: sem cascata de massa/abates e sem salto para Nível 5 na 1ª partida de Snake', () => {
  assert.equal(getXPForLevel(1), 0)
  assert.equal(getXPForLevel(2), 250)
  assert.equal(getXPForLevel(3), 600)
  assert.equal(getXPForLevel(4), 1050)
  assert.equal(getXPForLevel(5), 1600)

  // Mesmo em uma 1ª partida de Snake extraordinária (8.000 massa, 16 abates, vitória),
  // o motor desbloqueia apenas 1 degrau por cadeia e no máximo 2 conquistas por evento.
  const crazyFirstSnakeMetrics = {
    xp: 175,
    coins: 265,
    level: 1,
    streakBest: 1,
    duelWins: 0,
    totalCorrect: 0,
    correctByTheme: {},
    distinctThemesCorrect: 0,
    duelCompletedTotal: 0,
    duelSoloCompleted: 0,
    duelChallengeCompleted: 0,
    duelRealtimeCompleted: 0,
    missionsCompletedTotal: 0,
    epicMissionsCompleted: 0,
    itemsOwnedTotal: 0,
    itemsPurchasedTotal: 0,
    hasRareItem: false,
    hasLegendaryItem: false,
    avatarCustomized: false,
    fullAvatarEquipped: false,
    stickersEquippedCount: 0,
    earlyBirdCount: 0,
    nightOwlCount: 0,
    weekendStudyCount: 0,
    rankingPosition: null,
    activeRankedPlayers: 0,
    unlockedNonSupremeCount: 0,
    snakeMatchesPlayed: 1,
    snakeWins: 1,
    snakeEliminationsTotal: 16,
    snakeBestEliminationsMatch: 16,
    snakeMaxMassBest: 8000,
    snakePowersUsedTotal: 15,
    snakeGemsEaten: 20,
    snakeMegaCoresEaten: 3,
    snakeSurvivorWins: 0,
    snakePhoenixUsed: 0,
    snakeRegicidesTotal: 2,
  }

  const unlockedBefore = new Set(['ach-first-play'])
  const firstPass = selectNextUnlockableAchievements(
    PLAY_ACHIEVEMENTS_CATALOG.filter(a => a.criteria !== 'all_achievements'),
    unlockedBefore,
    crazyFirstSnakeMetrics,
    { maxUnlock: 2 }
  )

  assert.equal(firstPass.length, 2, 'Deve limitar desbloqueios simultâneos a no máximo 2 por partida')
  assert.deepEqual(
    firstPass.map(a => a.id),
    ['ach-snake-first', 'ach-snake-win-1'],
    'Deve priorizar conquistas inaugurais antes de marcos de massa/abate'
  )

  // Sem cascata na cadeia de massa: mesmo com 10.000 de massa, só libera 3.500 antes de 6.500 e 10.000
  const massPass1 = selectNextUnlockableAchievements(
    PLAY_ACHIEVEMENTS_CATALOG.filter(a => a.criteria === 'snake_max_mass'),
    new Set(),
    { ...crazyFirstSnakeMetrics, snakeMaxMassBest: 10500 },
    { maxUnlock: 10 }
  )
  assert.deepEqual(massPass1.map(a => a.id), ['ach-snake-mass-1000'])

  const massPass2 = selectNextUnlockableAchievements(
    PLAY_ACHIEVEMENTS_CATALOG.filter(a => a.criteria === 'snake_max_mass'),
    new Set(['ach-snake-mass-1000']),
    { ...crazyFirstSnakeMetrics, snakeMaxMassBest: 10500 },
    { maxUnlock: 10 }
  )
  assert.deepEqual(massPass2.map(a => a.id), ['ach-snake-mass-3000'])

  // Uma partida comum/forte de Snake (12 abates, 2.800 massa, 17 poderes, 2 mega núcleos, 1 fênix)
  // NÃO desbloqueia conquistas intermediárias nem de combate intenso de primeira!
  const realisticStrongFirstSnake = {
    ...crazyFirstSnakeMetrics,
    snakeEliminationsTotal: 12,
    snakeBestEliminationsMatch: 12,
    snakeMaxMassBest: 2800,
    snakePowersUsedTotal: 17,
    snakeMegaCoresEaten: 2,
    snakePhoenixUsed: 1,
  }
  const unlockedOnStrongFirst = selectNextUnlockableAchievements(
    PLAY_ACHIEVEMENTS_CATALOG.filter(a => a.criteria !== 'all_achievements'),
    unlockedBefore,
    realisticStrongFirstSnake,
    { maxUnlock: 10 }
  )
  assert.deepEqual(
    unlockedOnStrongFirst.map(a => a.id),
    ['ach-snake-first', 'ach-snake-win-1'],
    `Apenas Primeira Rastejada e Coroa Inaugural deveriam liberar na 1ª partida forte; vieram: ${unlockedOnStrongFirst.map(a => a.id).join(', ')}`
  )

  // Novas conquistas de habilidade no Quiz, Snake e Multi-Jogos avaliam corretamente
  assert.equal(evaluateAchievementMetric('quiz_perfect_matches', { ...crazyFirstSnakeMetrics, quizPerfectMatches: 3 }), 3)
  assert.equal(evaluateAchievementMetric('quiz_hard_wins', { ...crazyFirstSnakeMetrics, quizHardWins: 5 }), 5)
  assert.equal(evaluateAchievementMetric('quiz_best_match_streak', { ...crazyFirstSnakeMetrics, quizBestMatchStreak: 10 }), 10)
  assert.equal(evaluateAchievementMetric('snake_undefeated_wins', { ...crazyFirstSnakeMetrics, snakeUndefeatedWins: 3 }), 3)
  assert.equal(evaluateAchievementMetric('snake_duel1v1_wins', { ...crazyFirstSnakeMetrics, snakeDuel1v1Wins: 5 }), 5)
  assert.equal(evaluateAchievementMetric('snake_butterflies', { ...crazyFirstSnakeMetrics, snakeButterfliesCaught: 15 }), 15)
  assert.equal(evaluateAchievementMetric('snake_chambers_opened', { ...crazyFirstSnakeMetrics, snakeChambersOpened: 3 }), 3)
  assert.equal(evaluateAchievementMetric('snake_ufos_intercepted', { ...crazyFirstSnakeMetrics, snakeUfosIntercepted: 5 }), 5)
  assert.equal(evaluateAchievementMetric('snake_mystery_boxes', { ...crazyFirstSnakeMetrics, snakeMysteryBoxesOpened: 25 }), 25)
  assert.equal(evaluateAchievementMetric('snake_distinct_powers', { ...crazyFirstSnakeMetrics, snakeDistinctPowersCount: 12 }), 12)
  assert.equal(
    evaluateAchievementMetric('cross_game_elite', { ...crazyFirstSnakeMetrics, totalCorrect: 300, snakeEliminationsTotal: 50 }),
    200
  )
  assert.equal(
    evaluateAchievementMetric('cross_game_elite', { ...crazyFirstSnakeMetrics, totalCorrect: 150, snakeEliminationsTotal: 150 }),
    300
  )

  // XP total da 1ª partida extraordinária do Snake (175 partida + 15 streak + 25 + 45 conquistas = 260 XP)
  // Fica no máximo no Nível 2 (250 XP), jamais Nível 3, 4 ou 5!
  const totalXpAfterCrazyFirstMatch =
    15 + // ach-first-play
    175 + // max snake match XP
    15 + // day 1 streak
    firstPass.reduce((sum, a) => sum + a.reward_xp, 0)
  assert.ok(
    calculateLevel(totalXpAfterCrazyFirstMatch) <= 2,
    `1ª partida do Snake não deve passar do Nível 2; XP=${totalXpAfterCrazyFirstMatch}, Nível=${calculateLevel(totalXpAfterCrazyFirstMatch)}`
  )

  // Valida novas missões diárias, semanais e épicas (Quiz Hard, Snake Eventos, Multi-Jogos)
  assert.equal(getMissionActionTarget({ criteria: 'quiz_hard_win', game_id: 'quiz' }).path, '/impacto-play/duelos')
  assert.equal(getMissionActionTarget({ criteria: 'snake_chambers_opened', game_id: 'snake' }).path, '/impacto-play/snake')
  assert.equal(getMissionActionTarget({ criteria: 'quiz_win_and_snake_podium_today', game_id: 'global' }).path, '/impacto-play')

  const crossPodiumMission = PLAY_MISSIONS_CATALOG.find(m => m.id === 'daily-cross-podium-win')
  assert.equal(
    computeExpectedMissionCount(
      'daily',
      crossPodiumMission.criteria,
      emptyCounters({ quizWinsToday: 3, snakePodiumsToday: 0 }),
      crossPodiumMission.target_count
    ),
    1,
    'Dupla Glória do Dia não deve completar só com vitórias no Quiz'
  )
  assert.equal(
    computeExpectedMissionCount(
      'daily',
      crossPodiumMission.criteria,
      emptyCounters({ quizWinsToday: 1, snakePodiumsToday: 1 }),
      crossPodiumMission.target_count
    ),
    2
  )

  const hardWinWeekly = PLAY_MISSIONS_CATALOG.find(m => m.id === 'weekly-quiz-hard-wins-3')
  assert.equal(
    computeExpectedMissionCount('weekly', hardWinWeekly.criteria, emptyCounters({ quizHardWinsWeek: 3 }), hardWinWeekly.target_count),
    3
  )
  const undefeatedEpic = PLAY_MISSIONS_CATALOG.find(m => m.id === 'epic-snake-undefeated-5')
  assert.equal(
    computeExpectedMissionCount('epic', undefeatedEpic.criteria, emptyCounters({ snakeUndefeatedWinsTotal: 5 }), undefeatedEpic.target_count),
    5
  )
})

test('Calibração Geo & Tríade: anti-farm, escala de metas e cadeias de conquistas sem cascata', () => {
  // Partida Geo vazia / só timeouts não é válida
  assert.equal(
    isValidCompletedGeoMatch({
      mode: 'explorador_mundial',
      total_score: 0,
      countries_hit: 0,
      rounds_data: { '0': { timedOut: true, lat: null, lng: null } },
    }),
    false
  )
  assert.equal(
    isValidCompletedGeoMatch({
      mode: 'explorador_mundial',
      total_score: 12000,
      countries_hit: 3,
      rounds_data: { '0': { timedOut: false, lat: -22.9, lng: -43.2 } },
    }),
    true
  )

  // Vitória solo exige Ouro/Platina (80%+ / 20.000+ pts em 5 rodadas), evitando farm fácil
  assert.equal(
    isQualifiedGeoWin(
      { mode: 'explorador_mundial', is_winner: true, total_score: 19999, countries_hit: 3, rounds_data: { '0': { lat: 1, lng: 1 }, '1': { lat: 1, lng: 1 }, '2': { lat: 1, lng: 1 }, '3': { lat: 1, lng: 1 }, '4': { lat: 1, lng: 1 } } },
      25000
    ),
    false
  )
  assert.equal(
    isQualifiedGeoWin(
      { mode: 'explorador_mundial', is_winner: true, total_score: 20000, countries_hit: 5, rounds_data: { '0': { lat: 1, lng: 1 }, '1': { lat: 1, lng: 1 }, '2': { lat: 1, lng: 1 }, '3': { lat: 1, lng: 1 }, '4': { lat: 1, lng: 1 } } },
      25000
    ),
    true
  )

  // Desafio Diário aceita >= 60% (15k / 25k) como vitória qualificada
  assert.equal(
    isQualifiedGeoWin(
      { mode: 'desafio_diario', is_winner: true, total_score: 14999, countries_hit: 3 },
      25000
    ),
    false
  )
  assert.equal(
    isQualifiedGeoWin(
      { mode: 'desafio_diario', is_winner: true, total_score: 15000, countries_hit: 4 },
      25000
    ),
    true
  )

  // 1 partida típica de Geo (3 países, 1 cidade, 0 perfect) não completa missões difíceis
  const afterOneGeoMatch = emptyCounters({
    geoguessMatchesToday: 1,
    geoguessCountriesHitToday: 3,
    geoguessCitiesHitToday: 1,
    geoguessPerfectToday: 0,
    geoguessWinsToday: 0,
  })
  const completedGeo = PLAY_MISSIONS_CATALOG.filter(m => {
    if (inferPlayCatalogGameId(m) !== 'geoguess') return false
    const val = computeExpectedMissionCount(m.type, m.criteria, afterOneGeoMatch, m.target_count) ?? 0
    return val >= m.target_count
  })
  assert.equal(completedGeo.length, 0)

  // Missão da Tríade exige os 3 jogos
  const triadDaily = PLAY_MISSIONS_CATALOG.find(m => m.id === 'daily-triad-play')
  assert.equal(
    computeExpectedMissionCount('daily', triadDaily.criteria, emptyCounters({ soloToday: 10, snakeMatchesToday: 10, geoguessMatchesToday: 0 }), triadDaily.target_count),
    2
  )
  assert.equal(
    computeExpectedMissionCount('daily', triadDaily.criteria, emptyCounters({ soloToday: 1, snakeMatchesToday: 1, geoguessMatchesToday: 1 }), triadDaily.target_count),
    3
  )

  // Escala de dificuldade de metas configurável no Admin
  assert.equal(getEffectiveMissionTarget(1, 100), 1)
  assert.equal(getEffectiveMissionTarget(10, 0), 10)
  assert.equal(getEffectiveMissionTarget(10, 50), 15)
  assert.equal(getEffectiveMissionTarget(10, -50), 5)
  assert.equal(getEffectiveMissionTarget(2, -50), 2)

  // Cadeia de medalhas Geo não dispara em cascata
  const medalChain1 = selectNextUnlockableAchievements(
    PLAY_ACHIEVEMENTS_CATALOG.filter(a => a.id.startsWith('ach-geo-medals-')),
    new Set(),
    {
      xp: 0, coins: 0, level: 1, streakBest: 0, duelWins: 0, totalCorrect: 0,
      correctByTheme: {}, distinctThemesCorrect: 0, duelCompletedTotal: 0, duelSoloCompleted: 0,
      duelChallengeCompleted: 0, duelRealtimeCompleted: 0, missionsCompletedTotal: 0,
      epicMissionsCompleted: 0, itemsOwnedTotal: 0, itemsPurchasedTotal: 0,
      hasRareItem: false, hasLegendaryItem: false, avatarCustomized: false, fullAvatarEquipped: false,
      stickersEquippedCount: 0, earlyBirdCount: 0, nightOwlCount: 0, weekendStudyCount: 0,
      rankingPosition: null, activeRankedPlayers: 0, unlockedNonSupremeCount: 0,
      geoguessSilverPlusMedals: 20, geoguessGoldPlusMedals: 20, geoguessPlatinumMedals: 20,
    },
    { maxUnlock: 10 }
  )
  assert.deepEqual(medalChain1.map(a => a.id), ['ach-geo-medals-silver-5'])
})

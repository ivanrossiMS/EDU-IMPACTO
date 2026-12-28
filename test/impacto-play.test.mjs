import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  buildQuestionScoreBreakdown,
  calcQuestionScore,
  calcSpeedBonus,
  calcTotalDetailed,
  computeRestorableFenixStreak,
  getSpeedBonusThresholds,
  getSpeedBonusTier,
} from '../lib/impacto-play/scoring.ts'
import { calculateLevel, getLevelProgress, getXPForLevel } from '../lib/impacto-play/rewards.ts'
import { PLAY_POWERS, PLAY_THEMES, getTierByWins } from '../lib/impacto-play/types.ts'
import {
  loadDuelBalanceConfigsBatch,
  resolveDuelQuestionBalancing,
  resolveLowestGradeFromSeries,
  sanitizeRoomForClient,
} from '../lib/impacto-play/roomBalancing.ts'
import { sanitizeQuestionForClient } from '../lib/impacto-play/questionEngine.ts'
import {
  cleanQuestionImageUrl,
  packOptionsWithQuestionImages,
  parseQuestionTextAndImages,
  unpackOptionsAndQuestionImages,
} from '../lib/impacto-play/questionMedia.ts'
import { searchActiveClassmates } from '../lib/impacto-play/classmatesSearch.ts'
import {
  PLAY_ACHIEVEMENTS_CATALOG,
  PLAY_MISSIONS_CATALOG,
  evaluateAchievementMetric,
} from '../lib/impacto-play/achievementsEngine.ts'
import { PLAY_AVATAR_CATALOG_SEEDS, BUILTIN_PLAY_SHOP_ASSETS } from '../lib/impacto-play/avatarCatalogSeed.ts'
import {
  buildComboPlan,
  getHighestRarity,
  pickRandomOwnedLook,
} from '../lib/impacto-play/avatarStudioMeta.ts'
import {
  computeSafeEliminateOptionIds,
  doesDisciplineMatchFilter,
  extractNormalizedSimuladoQuestion,
  inferGradeRangeFromSeries,
  inferPlayThemeFromDiscipline,
} from '../lib/impacto-play/simuladosImporter.ts'
import {
  normalizeManualQuestionsBatch,
  validateManualQuestionInput,
} from '../lib/impacto-play/manualQuestions.ts'
import {
  groupTurmasByAnoLetivo,
  sortAndNormalizeTurmasByAnoLetivo,
} from '../lib/impacto-play/turmasGrouping.ts'
import {
  ALL_PLAY_POWER_IDS,
  CLASSROOM_POWER_IDS,
  DEFAULT_ENABLED_CLASSROOM_POWER_IDS,
  DEFAULT_ENABLED_POWER_IDS,
  DISABLED_BY_DEFAULT_POWER_IDS,
  getConfiguredPowerPoolForMode,
  getDefaultEnabledPowersFromPool,
  isPowerAllowedInMatch,
  normalizeMatchPowerConfig,
  sanitizeModifiersByPowerConfig,
} from '../lib/impacto-play/powerConfig.ts'
import { pickMostPlausibleTrapOption } from '../lib/impacto-play/trapDetector.ts'
import {
  buildRoomHistoryDetail,
  buildRoomHistoryListItem,
  computePlayerBestStreak,
  computePlayerMatchStats,
  resolveRoomWinners,
} from '../lib/impacto-play/roomHistory.ts'
import { GUARDIAN_PLAY_COOKIE, parseCookieValue } from '../lib/impacto-play/serverAuth.ts'
import {
  buildUnifiedDuelDetail,
  buildUnifiedDuelHistoryItem,
  buildUnifiedRoomHistoryItem,
  computeUnifiedHistoryStats,
  isSyntheticLiveRoomDuelRow,
} from '../lib/impacto-play/unifiedHistory.ts'
import {
  getSafeGradeCycleBounds,
  isNearDuplicateQuestion,
  matchesTopicFilter,
  normalizeQuestionFingerprint,
  selectQuestionsFromPool,
} from '../lib/impacto-play/questionSelection.ts'
import {
  computeBankStatsSummary,
  formatGradeRangeLabel,
} from '../lib/impacto-play/questionBankUtils.ts'
import {
  FREEZE_TOTAL_EXTRA_MS,
  QUESTION_INTRO_ALLOWANCE_MS,
  ROOM_ANSWER_NETWORK_GRACE_MS,
  computeRoomRemainingSeconds,
  isRoomQuestionTimeExpiredServer,
} from '../lib/impacto-play/roomTiming.ts'
import {
  applyRewardMultiplier,
  applyRulesToPowerSelection,
  applyShopPriceMultiplier,
  buildAdjustedRewardsPreview,
  calcScaledDuelRewards,
  calcScaledSoloRewards,
  createDefaultImpactoPlayConfig,
  getBoostEventStatus,
  getEffectiveRewardMultipliers,
  isPlayAdminRole,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'
import { getInitialRouteForUser, getUserModuleAccess } from '../lib/auth/moduleRouting.ts'

const ROOT = process.cwd()
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('Scoring engine calcula bônus de velocidade, combo e proteção de Escudo', () => {
  const fast = calcQuestionScore({ isCorrect: true, timeUsed: 3, streakBefore: 4 })
  assert.equal(fast.newStreak, 5)
  assert.equal(fast.comboMultiplier, 1.2)
  assert.equal(fast.speedBonus, 45)
  assert.equal(fast.streakBonus, 40)
  assert.equal(fast.points, 205)

  const shielded = calcQuestionScore({ isCorrect: false, timeUsed: 12, streakBefore: 3, shieldAbsorbed: true })
  assert.equal(shielded.points, 0)
  assert.equal(shielded.newStreak, 4)

  const skipped = calcQuestionScore({ isCorrect: false, timeUsed: 30, streakBefore: 5, wasSkipped: true })
  assert.equal(skipped.points, 0)
  assert.equal(skipped.newStreak, 0)

  const totals = calcTotalDetailed([
    { questionId: '1', selectedOptionId: 'a', isCorrect: true, timeUsed: 4, timeMax: 30, pointsEarned: 155, speedBonus: 45, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0 },
    { questionId: '2', selectedOptionId: 'b', isCorrect: false, timeUsed: 10, timeMax: 30, pointsEarned: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 1 },
  ])
  assert.equal(totals.totalPoints, 155)
  assert.equal(totals.correctCount, 1)
  assert.equal(totals.accuracy, 50)

  const shotCase = buildQuestionScoreBreakdown({
    pointsEarned: 145,
    speedBonus: 15,
    streakBonus: 20,
    comboMultiplier: 1.1,
  })
  assert.ok(shotCase)
  assert.equal(shotCase.basePoints, 100)
  assert.equal(shotCase.comboBasePoints, 110)
  assert.equal(shotCase.comboBonusPoints, 10)
  assert.equal(shotCase.formulaText, '(100 × 1.1 = 110) + 15 rapidez + 20 sequência = 145 pts')

  const baseOnly = buildQuestionScoreBreakdown({
    pointsEarned: 100,
    speedBonus: 0,
    streakBonus: 0,
    comboMultiplier: 1,
  })
  assert.equal(baseOnly?.formulaText, '100 base = 100 pts')

  const withSupernova = buildQuestionScoreBreakdown({
    pointsEarned: 181,
    speedBonus: 15,
    streakBonus: 20,
    comboMultiplier: 1.1,
    burnBonusPct: 25,
  })
  assert.equal(withSupernova?.burnBonusPoints, 36)
  assert.equal(
    withSupernova?.formulaText,
    '[(100 × 1.1 = 110) + 15 rapidez + 20 sequência] + 36 Supernova (+25%) = 181 pts'
  )

  assert.equal(buildQuestionScoreBreakdown({ pointsEarned: 0 }), null)
})

test('Bônus de velocidade escala proporcionalmente ao tempo total da questão (15s, 20s, 30s, 45s, 60s)', () => {
  assert.deepEqual(getSpeedBonusThresholds(15), { relampagoMax: 3, velozMax: 5, agilMax: 8 })
  assert.deepEqual(getSpeedBonusThresholds(20), { relampagoMax: 4, velozMax: 7, agilMax: 11 })
  assert.deepEqual(getSpeedBonusThresholds(30), { relampagoMax: 5, velozMax: 10, agilMax: 16 })
  assert.deepEqual(getSpeedBonusThresholds(45), { relampagoMax: 8, velozMax: 15, agilMax: 24 })
  assert.deepEqual(getSpeedBonusThresholds(60), { relampagoMax: 10, velozMax: 20, agilMax: 32 })

  // 45s: responder aos 7s ainda garante +45 Relâmpago; 15s dá +30 Veloz; 24s dá +15 Ágil; 25s dá 0
  assert.equal(calcSpeedBonus(7, 45), 45)
  assert.equal(calcSpeedBonus(8, 45), 45)
  assert.equal(calcSpeedBonus(9, 45), 30)
  assert.equal(calcSpeedBonus(15, 45), 30)
  assert.equal(calcSpeedBonus(24, 45), 15)
  assert.equal(calcSpeedBonus(25, 45), 0)

  // 60s: 10s ainda é Relâmpago (+45), 20s é Veloz (+30), 32s é Ágil (+15)
  assert.equal(calcQuestionScore({ isCorrect: true, timeUsed: 10, timeMax: 60, streakBefore: 0 }).speedBonus, 45)
  assert.equal(calcQuestionScore({ isCorrect: true, timeUsed: 20, timeMax: 60, streakBefore: 0 }).speedBonus, 30)
  assert.equal(calcQuestionScore({ isCorrect: true, timeUsed: 32, timeMax: 60, streakBefore: 0 }).speedBonus, 15)
  assert.equal(calcQuestionScore({ isCorrect: true, timeUsed: 33, timeMax: 60, streakBefore: 0 }).speedBonus, 0)

  // 15s: 4s já cai para Veloz (+30), 8s é Ágil (+15), 9s zera
  assert.equal(calcSpeedBonus(3, 15), 45)
  assert.equal(calcSpeedBonus(4, 15), 30)
  assert.equal(calcSpeedBonus(8, 15), 15)
  assert.equal(calcSpeedBonus(9, 15), 0)

  assert.equal(getSpeedBonusTier(5, 30).tier, 'relampago')
  assert.equal(getSpeedBonusTier(10, 30).tier, 'veloz')
  assert.equal(getSpeedBonusTier(16, 30).tier, 'agil')
  assert.equal(getSpeedBonusTier(17, 30).tier, 'precisao')

  const overlay = readRepo('components/impacto-play/PowerEffectsOverlay.tsx')
  assert.ok(overlay.includes('getSpeedBonusTier('), 'HeroTimerBar deve reutilizar getSpeedBonusTier como fonte única')

  for (const routePath of [
    'app/api/impacto-play/solo/answer/route.ts',
    'app/api/impacto-play/rooms/[roomId]/answer/route.ts',
    'app/api/impacto-play/duels/[duelId]/route.ts',
  ]) {
    const content = readRepo(routePath)
    assert.ok(content.includes('timeMax,'), `${routePath} deve repassar timeMax para calcQuestionScore`)
  }
})

test('Rewards e Tiers calculam níveis parabólicos e promoção corretamente', () => {
  assert.equal(getXPForLevel(1), 0)
  assert.equal(getXPForLevel(2), 135)
  assert.equal(calculateLevel(15), 1)
  assert.equal(getXPForLevel(5), 960)
  assert.equal(calculateLevel(960), 5)
  const prog = getLevelProgress(1020)
  assert.equal(prog.level, 5)

  assert.equal(getTierByWins(0).tier.id, 'bronze')
  assert.equal(getTierByWins(25).tier.id, 'ouro')
  assert.equal(getTierByWins(300).tier.id, 'grao_mestre')
})

test('Anti-cheat: sanitizeQuestionForClient remove isCorrect, explanation e mantém ordem determinística no polling', () => {
  const full = {
    id: 'q-stable-1',
    questionText: 'Quanto é 2+2?',
    options: [
      { id: 'a', text: '4', isCorrect: true },
      { id: 'b', text: '5', isCorrect: false },
      { id: 'c', text: '6', isCorrect: false },
      { id: 'd', text: '7', isCorrect: false },
    ],
    explanation: 'Soma básica',
    hint: 'Menor que 6',
  }
  const first = sanitizeQuestionForClient(full)
  const second = sanitizeQuestionForClient(full)
  assert.equal('explanation' in first, false)
  assert.equal('hint' in first, false)
  assert.equal(first.options.length, 4)
  assert.deepEqual(
    first.options.map(o => o.id),
    second.options.map(o => o.id),
    'Ordem das alternativas deve permanecer estável durante polling em tempo real'
  )
  for (const opt of first.options) {
    assert.equal('isCorrect' in opt, false)
  }
})

test('Roteamento & Navegação: Alunos e Responsáveis NUNCA caem em Trocar Módulo e têm Impacto Play na Agenda Digital', () => {
  const studentRoute = getInitialRouteForUser({ perfil: 'Aluno', cargo: 'Aluno', aluno_id: '123' })
  assert.equal(studentRoute, '/agenda-digital/123/comunicados')

  const guardianRoute = getInitialRouteForUser({ perfil: 'Família', cargo: 'Responsável', responsavel_id: 'r1' })
  assert.equal(guardianRoute, '/agenda-digital/selecionar-aluno')

  const profAccess = getUserModuleAccess({ perfil: 'Professor', cargo: 'Professor' })
  assert.equal(profAccess.hasImpactoPlay, true)

  const blockedProfAccess = getUserModuleAccess(
    { perfil: 'Professor', cargo: 'Professor' },
    { bloqueadoImpactoPlay: true }
  )
  assert.equal(blockedProfAccess.hasImpactoPlay, false)

  const agendaSidebar = readRepo('app/agenda-digital/components/Sidebar.tsx')
  assert.ok(agendaSidebar.includes('Impacto Play'), 'Sidebar da Agenda Digital deve conter link para Impacto Play')
  assert.ok(agendaSidebar.includes('/impacto-play?alunoId='), 'Link deve preservar alunoId')

  const playSidebar = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.ok(playSidebar.includes('{!isFamily &&'), 'TrocarModuloModal não pode aparecer para alunos/responsáveis')

  const provasSidebar = readRepo('components/layout/SidebarProvasOnline.tsx')
  assert.ok(provasSidebar.includes('{isStudent || isResponsible ?'), 'Provas Online também deve ocultar Trocar Módulo para alunos/responsáveis')

  const mw = readRepo('middleware.ts')
  assert.ok(mw.includes("'/impacto-play'"), 'Middleware deve liberar /impacto-play para famílias/alunos')
  assert.ok(mw.includes("'/impacto-play/professor'"), 'Middleware deve bloquear /impacto-play/professor para famílias/alunos')
})

test('Desafiar Colega: não lista ninguém sem busca, busca alunos ativos de TODOS os anos letivos, resolve turma e encontra por sobrenomes', () => {
  const turmasList = [
    { id: '7246', codigo: '6A-M', nome: '6º Ano A', serie: '6º Ano', turno: 'Manhã', ano: 2026 },
    { id: '8805', codigo: '6B-M', nome: '6º Ano B', serie: '6º Ano', turno: 'Manhã', ano: 2026 },
    { id: '9999', codigo: 'N27', nome: 'Novos-2027', serie: '7º Ano', turno: '- -', ano: 2027 },
  ]
  const students = [
    { id: '4697', nome: 'Cecília Graziela Marinho Fonseca', turma: '7246', serie: '6º Ano', status: 'ativo', anoLetivo: '2026' },
    { id: '1001', nome: 'João Pedro da Silva Fonseca', turma: '7246', serie: '6º Ano', status: 'matriculado', anoLetivo: '2026' },
    { id: '1002', nome: 'Maria Fernanda Fonseca Lopes', turma: '8805', serie: '6º Ano', status: 'ativo', anoLetivo: '2026' },
    { id: '1003', nome: 'Carlos Inativo Fonseca', turma: '7246', serie: '6º Ano', status: 'inativo', anoLetivo: '2026' },
    { id: '1004', nome: 'Ana Transferida Fonseca', turma: '7246', serie: '6º Ano', status: 'ativo', dados: { situacao: 'Transferido' }, anoLetivo: '2026' },
    { id: '1005', nome: 'Alana Fonseca Futura', turma: '9999', serie: '7º Ano', status: 'ativo', anoLetivo: '2027' },
  ]

  const empty = searchActiveClassmates({
    students,
    turmasList,
    myPlayerId: '4697',
    myTurma: '6º Ano A • Manhã',
    mySerie: '6º Ano',
    anoVigente: '2027',
    query: '',
  })
  assert.equal(empty.matches.length, 0)

  const shortQ = searchActiveClassmates({
    students,
    turmasList,
    myPlayerId: '4697',
    myTurma: '6º Ano A • Manhã',
    mySerie: '6º Ano',
    anoVigente: '2027',
    query: 'f',
  })
  assert.equal(shortQ.matches.length, 0)

  const bySurname = searchActiveClassmates({
    students,
    turmasList,
    myPlayerId: '4697',
    myTurma: '6º Ano A • Manhã',
    mySerie: '6º Ano',
    anoVigente: '2027',
    query: 'fonseca',
  })
  assert.equal(bySurname.totalMatched, 3)
  assert.deepEqual(bySurname.matches.map(m => m.id), ['1001', '1002', '1005'])
  assert.equal(bySurname.matches[0].turma, '6º Ano A • Manhã')
  assert.equal(bySurname.matches[0].sameTurma, true)
  assert.equal(bySurname.matches[1].turma, '6º Ano B • Manhã')
  assert.equal(bySurname.matches[1].sameSerie, true)
  assert.equal(bySurname.matches[2].turma, 'Novos-2027')

  const multiTokenNoAccent = searchActiveClassmates({
    students,
    turmasList,
    myPlayerId: '4697',
    myTurma: '6º Ano A • Manhã',
    mySerie: '6º Ano',
    anoVigente: '2027',
    query: 'joao fonseca',
  })
  assert.equal(multiTokenNoAccent.totalMatched, 1)
  assert.equal(multiTokenNoAccent.matches[0].id, '1001')
})

test('Conquistas & Missões: catálogo completo de 75 conquistas e avaliação automática de métricas', () => {
  assert.ok(PLAY_ACHIEVEMENTS_CATALOG.length >= 70, 'Deve conter catálogo completo de conquistas')
  assert.ok(PLAY_MISSIONS_CATALOG.length >= 10, 'Deve incluir missões para Solo, Duelos, Ao Vivo e Avatar')

  const metrics = {
    xp: 1200,
    coins: 250,
    level: 6,
    streakBest: 4,
    duelWins: 2,
    totalCorrect: 30,
    correctByTheme: { matematica: 12, portugues: 10, ciencias: 5, historia: 2, geografia: 1 },
    distinctThemesCorrect: 5,
    duelCompletedTotal: 6,
    duelSoloCompleted: 4,
    duelChallengeCompleted: 1,
    duelRealtimeCompleted: 1,
    missionsCompletedTotal: 2,
    epicMissionsCompleted: 1,
    itemsOwnedTotal: 5,
    itemsPurchasedTotal: 1,
    hasRareItem: true,
    hasLegendaryItem: false,
    avatarCustomized: true,
    fullAvatarEquipped: true,
    stickersEquippedCount: 1,
    earlyBirdCount: 1,
    nightOwlCount: 0,
    weekendStudyCount: 1,
    rankingPosition: 2,
    activeRankedPlayers: 12,
    unlockedNonSupremeCount: 31,
  }

  assert.equal(evaluateAchievementMetric('math_correct', metrics), 12)
  assert.equal(evaluateAchievementMetric('subjects_mastered', metrics), 5)
  assert.equal(evaluateAchievementMetric('duel_challenge_completed', metrics), 1)
  assert.equal(evaluateAchievementMetric('ranking_top3', metrics), 1)
  assert.equal(evaluateAchievementMetric('ranking_first', metrics), 0)
  assert.equal(evaluateAchievementMetric('all_achievements', metrics), 31)

  // Sem partidas concluídas ou sem competidores ativos suficientes, ranking e moedas não liberam
  const zeroMatchMetrics = {
    ...metrics,
    xp: 15,
    coins: 210,
    duelCompletedTotal: 0,
    rankingPosition: 1,
    activeRankedPlayers: 3,
  }
  assert.equal(evaluateAchievementMetric('ranking_position', zeroMatchMetrics), 0)
  assert.equal(evaluateAchievementMetric('ranking_top3', zeroMatchMetrics), 0)
  assert.equal(evaluateAchievementMetric('ranking_first', zeroMatchMetrics), 0)
  assert.equal(evaluateAchievementMetric('coins', zeroMatchMetrics), 0)
})

test('Arena Ao Vivo: categoria Séries/TV, salas públicas sem PIN e balanceamento IA pela menor série', () => {
  const tvTheme = PLAY_THEMES.find(t => t.id === 'series_tv')
  assert.ok(tvTheme, 'PLAY_THEMES deve conter a categoria Séries/TV')
  assert.equal(tvTheme.label, 'Séries/TV')

  const publicRoom = sanitizeRoomForClient({
    id: 'r1',
    mode: '1v1',
    is_private: false,
    code: 'OPEN-1234',
  })
  assert.equal(publicRoom.code, null, 'Sala pública aberta não deve expor código PIN')

  const privateRoom = sanitizeRoomForClient({
    id: 'r2',
    mode: '1v1',
    is_private: true,
    code: '4829',
  })
  assert.equal(privateRoom.code, '4829', 'Sala privada mantém código PIN de acesso')

  const lowestEF = resolveLowestGradeFromSeries(['9º Ano', '4º Ano', '6º Ano'])
  assert.equal(lowestEF?.minYear, 4)
  assert.equal(lowestEF?.label, '4º Ano')

  const lowestEMvsEF = resolveLowestGradeFromSeries(['2º Médio', '8º Ano'])
  assert.equal(lowestEMvsEF?.minYear, 8)
  assert.equal(lowestEMvsEF?.label, '8º Ano')
})

test('Catálogo Capivara & Loja contém todos 51 itens com assets válidos no disco e SQL sincronizado', () => {
  assert.equal(PLAY_AVATAR_CATALOG_SEEDS.length, 51)

  const counts = PLAY_AVATAR_CATALOG_SEEDS.reduce((acc, item) => {
    acc[item.type] = (acc[item.type] || 0) + 1
    return acc
  }, {})
  assert.deepEqual(counts, { avatar: 34, background: 6, border: 5, sticker: 6 })

  const ids = new Set(PLAY_AVATAR_CATALOG_SEEDS.map(i => i.id))
  const urls = new Set(PLAY_AVATAR_CATALOG_SEEDS.map(i => i.asset_url))
  assert.equal(ids.size, 51, 'IDs do catálogo devem ser únicos')
  assert.equal(urls.size, 51, 'URLs de assets do catálogo devem ser únicas')

  const validRarities = new Set(['common', 'rare', 'epic', 'legendary'])
  const sql = readRepo('supabase-impacto-play.sql')
  for (const item of PLAY_AVATAR_CATALOG_SEEDS) {
    assert.ok(validRarities.has(item.rarity), `Raridade inválida em ${item.id}: ${item.rarity}`)
    const rel = item.asset_url.replace(/^\//, '')
    const fullPath = path.join(ROOT, 'public', rel)
    assert.ok(fs.existsSync(fullPath), `Asset ausente em public/: ${fullPath}`)
    assert.ok(fs.statSync(fullPath).size > 0, `Asset vazio: ${fullPath}`)
    assert.ok(sql.includes(`'${item.id}'`), `SQL schema seed deve incluir ${item.id}`)
  }
})

test('Estúdio de Capivaras: cálculo de combinação no palco, raridade máxima e sorteio de visual', () => {
  const profile = {
    player_id: '4697',
    display_name: 'Cecília',
    level: 4,
    xp: 500,
    coins: 1200,
    duel_wins: 12,
    selected_avatar_url: '/play/avatars/default-impacto.png',
    selected_background_url: '/play/avatars/bg/blue_gradient.svg',
    selected_border_url: '/play/avatars/borders/simple.svg',
    equipped_sticker_urls: [],
  }

  const draft = {
    avatarUrl: '/play/avatars/3d/capy_3d_ninja.png',
    backgroundUrl: '/play/avatars/bg/galaxy.svg',
    borderUrl: '/play/avatars/borders/simple.svg',
    stickerUrls: ['/play/avatars/stickers/star.svg'],
  }

  const plan = buildComboPlan({
    catalog: PLAY_AVATAR_CATALOG_SEEDS,
    ownedIds: ['capy-default', 'bg-blue-gradient', 'border-simple', 'sticker-star'],
    profile,
    draft,
  })

  assert.equal(plan.hasChanges, true)
  assert.equal(plan.paidItems.length, 2)
  assert.equal(plan.totalCost, 860)
  assert.equal(getHighestRarity(plan.selectedItems), 'legendary')

  const randomLook = pickRandomOwnedLook({
    catalog: PLAY_AVATAR_CATALOG_SEEDS,
    ownedIds: ['capy-default', 'capy-base', 'bg-blue-gradient', 'border-simple'],
    currentDraft: {
      avatarUrl: '/play/avatars/default-impacto.png',
      backgroundUrl: null,
      borderUrl: null,
      stickerUrls: [],
    },
  })
  assert.notEqual(randomLook.avatarUrl, '/play/avatars/default-impacto.png')
  assert.ok(
    ['/play/avatars/capy_impacto_joinha.png', '/play/avatars/3d/capy_base.png'].includes(randomLook.avatarUrl),
    `Avatar sorteado inesperado: ${randomLook.avatarUrl}`
  )
  assert.equal(randomLook.backgroundUrl, '/play/avatars/bg/blue_gradient.svg')
  assert.equal(randomLook.borderUrl, '/play/avatars/borders/simple.svg')
})

test('Importador de Simulados/Provas: extrai 3-5 alternativas, filtra disciplinas, ignora texto apoio e protege 50/50', () => {
  const adaptedArte = extractNormalizedSimuladoQuestion(
    {
      numero: 21,
      _internalId: 'q-art-21',
      disciplina: 'Arte',
      gabarito: 'B',
      enunciado: '<p>Qual era uma das principais caracter&iacute;sticas do Modernismo brasileiro?</p>',
      imagens: [],
      alternativas: [
        { letter: 'A', text: 'Seguir modelos tradicionais europeus.', correct: false },
        { letter: 'B', text: 'Valorizar a cultura brasileira com linguagem pr&oacute;pria.', correct: true },
        { letter: 'C', text: 'Ignorar movimentos art&iacute;sticos do s&eacute;culo XX.', correct: false },
      ],
    },
    {
      source: 'simulados_upload',
      sourceLabel: 'Simulado',
      docId: 'sim-1',
      docTitle: 'SIMULADO - LINGUAGENS 2º EM ADAPTADO',
      series: ['2ª Série EM'],
    }
  )

  assert.ok(adaptedArte)
  assert.equal(adaptedArte.disciplina, 'Arte')
  assert.equal(adaptedArte.suggestedTheme, 'arte')
  assert.equal(adaptedArte.options.length, 3)
  assert.equal(adaptedArte.options[1].isCorrect, true)
  assert.equal(adaptedArte.gradeMin, 11)
  assert.equal(adaptedArte.gradeMax, 11)
  assert.equal(adaptedArte.hasImage, false)

  const enemFive = extractNormalizedSimuladoQuestion(
    {
      numero: 3,
      id: 'q-enem-3',
      disciplina: 'Matemática I',
      gabarito: 'E',
      enunciado: 'Observe o gr&aacute;fico e calcule a raz&atilde;o:',
      imagens: [{ src: 'data:image/png;base64,AAA' }],
      alternativas: [
        { letra: 'A', texto: '1' },
        { letra: 'B', texto: '2' },
        { letra: 'C', texto: '3' },
        { letra: 'D', texto: '4' },
        { letra: 'E', texto: '5' },
      ],
    },
    {
      source: 'simulados_upload',
      sourceLabel: 'Simulado',
      docId: 'sim-2',
      docTitle: 'SIMULADO - MATEMÁTICA 1º EM',
      series: ['1ª Série EM'],
    }
  )

  assert.ok(enemFive)
  assert.equal(enemFive.options.length, 5)
  assert.equal(enemFive.options[4].id, 'e')
  assert.equal(enemFive.options[4].isCorrect, true)
  assert.equal(enemFive.hasImage, true)

  assert.equal(
    extractNormalizedSimuladoQuestion(
      { tipo_questao: 'texto_apoio', enunciado: 'Texto base longo', alternativas: [] },
      { source: 'simulados_upload', sourceLabel: 'Simulado', docId: 'd', docTitle: 'T' }
    ),
    null
  )

  assert.equal(doesDisciplineMatchFilter('Educação Física', 'Ed. Física'), true)
  assert.equal(doesDisciplineMatchFilter('Matemática', 'Matemática I'), true)
  assert.equal(doesDisciplineMatchFilter('Arte', 'Arte'), true)
  assert.equal(doesDisciplineMatchFilter('Arte', 'Química'), false)

  assert.equal(inferPlayThemeFromDiscipline('Educação Física'), 'esportes')
  assert.deepEqual(inferGradeRangeFromSeries(['7º Ano EF']), {
    gradeMin: 7,
    gradeMax: 7,
    seriesLabel: '7º Ano EF',
  })

  assert.equal(computeSafeEliminateOptionIds(enemFive.options).length, 2)
  assert.equal(computeSafeEliminateOptionIds(adaptedArte.options).length, 1)
  assert.equal(
    computeSafeEliminateOptionIds([
      { id: 'a', isCorrect: true },
      { id: 'b', isCorrect: false },
    ]).length,
    0
  )
})

test('Questões Manuais: valida enunciado, 2-5 alternativas, duplicidade e lote para criar sala', () => {
  const validVF = validateManualQuestionInput({
    questionText: 'A água ferve a 100 graus Celsius ao nível do mar.',
    options: [
      { text: 'Verdadeiro', isCorrect: true },
      { text: 'Falso', isCorrect: false },
    ],
    difficulty: 'easy',
    theme: 'ciencias',
  })
  assert.equal(validVF.ok, true)

  const duplicateOpts = validateManualQuestionInput({
    questionText: 'Quanto é 2 + 2?',
    options: [
      { text: '4', isCorrect: true },
      { text: '4', isCorrect: false },
    ],
  })
  assert.equal(duplicateOpts.ok, false)

  const batchErr = normalizeManualQuestionsBatch([
    {
      questionText: 'Qual é a capital do Brasil?',
      options: [
        { text: 'Brasília', isCorrect: true },
        { text: 'Rio de Janeiro', isCorrect: false },
      ],
    },
    {
      questionText: 'Qual é a capital do Brasil?',
      options: [
        { text: 'Brasília', isCorrect: true },
        { text: 'São Paulo', isCorrect: false },
      ],
    },
  ])
  assert.equal(batchErr.ok, false)

  const batchOk = normalizeManualQuestionsBatch([
    {
      questionText: 'Qual o resultado de 7 x 8?',
      options: [
        { text: '54', isCorrect: false },
        { text: '56', isCorrect: true },
        { text: '48', isCorrect: false },
        { text: '64', isCorrect: false },
        { text: '49', isCorrect: false },
      ],
    },
  ])
  assert.equal(batchOk.ok, true)
  if (batchOk.ok) {
    assert.equal(batchOk.questions[0].options.length, 5)
    assert.equal(batchOk.questions[0].options[1].id, 'b')
    assert.equal(batchOk.questions[0].options[1].isCorrect, true)
  }
})

test('Configuração de Poderes: ativar/desativar, selecionar específicos, todos disponíveis vêm selecionados por padrão e proteção no servidor', () => {
  const defClassroom = normalizeMatchPowerConfig({ mode: 'classroom' })
  assert.equal(defClassroom.powersEnabled, true)
  assert.deepEqual(defClassroom.allowedPowers, CLASSROOM_POWER_IDS)
  assert.deepEqual(DEFAULT_ENABLED_CLASSROOM_POWER_IDS, CLASSROOM_POWER_IDS)
  assert.equal(defClassroom.allowedPowers.length, 11)
  assert.equal(isPowerAllowedInMatch(defClassroom, 'swap'), false)

  for (const mode of ['solo', '1v1', '2v2', 'challenge']) {
    const defMode = normalizeMatchPowerConfig({ mode })
    assert.equal(defMode.powersEnabled, true)
    assert.deepEqual(defMode.allowedPowers, ALL_PLAY_POWER_IDS)
    assert.equal(defMode.allowedPowers.length, 12)
  }

  assert.deepEqual(DEFAULT_ENABLED_POWER_IDS, ALL_PLAY_POWER_IDS)
  assert.deepEqual(DISABLED_BY_DEFAULT_POWER_IDS, [])
  assert.deepEqual(getDefaultEnabledPowersFromPool(ALL_PLAY_POWER_IDS), ALL_PLAY_POWER_IDS)
  assert.deepEqual(getDefaultEnabledPowersFromPool(CLASSROOM_POWER_IDS), CLASSROOM_POWER_IDS)
  assert.deepEqual(getDefaultEnabledPowersFromPool(['shield', 'fenix']), ['shield', 'fenix'])

  // Todos os poderes disponíveis ficam habilitados por padrão tanto em partidas quanto na config global
  const globalDef = createDefaultImpactoPlayConfig()
  assert.deepEqual(globalDef.rules.allowedPowers, ALL_PLAY_POWER_IDS)
  for (const pid of ALL_PLAY_POWER_IDS) {
    assert.equal(isPowerAllowedInMatch(normalizeMatchPowerConfig({ mode: 'solo' }), pid), true)
    assert.equal(globalDef.rules.allowedPowers.includes(pid), true)
  }
  for (const pid of CLASSROOM_POWER_IDS) {
    assert.equal(isPowerAllowedInMatch(defClassroom, pid), true)
  }

  const explicitAll = normalizeMatchPowerConfig({
    powersEnabled: true,
    allowedPowers: ALL_PLAY_POWER_IDS,
    mode: 'solo',
  })
  assert.equal(explicitAll.allowedPowers.length, 12)
  assert.equal(isPowerAllowedInMatch(explicitAll, 'aposta_maxima'), true)
  assert.equal(isPowerAllowedInMatch(explicitAll, 'reflexo_relampago'), true)
  assert.equal(isPowerAllowedInMatch(explicitAll, 'fenix'), true)
  assert.equal(isPowerAllowedInMatch(explicitAll, 'detector_pegadinha'), true)

  const explicitClassroomAll = normalizeMatchPowerConfig({
    powersEnabled: true,
    allowedPowers: CLASSROOM_POWER_IDS,
    mode: 'classroom',
  })
  assert.equal(explicitClassroomAll.allowedPowers.length, 11)
  assert.equal(isPowerAllowedInMatch(explicitClassroomAll, 'swap'), false)
  assert.equal(isPowerAllowedInMatch(explicitClassroomAll, 'detector_pegadinha'), true)

  const disabled = normalizeMatchPowerConfig({
    powersEnabled: false,
    allowedPowers: ['shield', 'dica'],
    mode: 'solo',
  })
  assert.equal(disabled.powersEnabled, false)
  assert.deepEqual(disabled.allowedPowers, [])
  assert.equal(isPowerAllowedInMatch(disabled, 'shield'), false)

  const selective = normalizeMatchPowerConfig({
    powersEnabled: true,
    allowedPowers: ['shield', 'freeze', 'swap'],
    mode: 'classroom', // swap não pertence à sala de turma síncrona
  })
  assert.equal(selective.powersEnabled, true)
  assert.deepEqual(selective.allowedPowers, ['shield', 'freeze'])
  assert.equal(isPowerAllowedInMatch(selective, 'shield'), true)
  assert.equal(isPowerAllowedInMatch(selective, 'turbo'), false)

  // Seleção vazia com flag true desativa poderes automaticamente
  const emptyList = normalizeMatchPowerConfig({
    powersEnabled: true,
    allowedPowers: [],
    mode: '1v1',
  })
  assert.equal(emptyList.powersEnabled, false)

  // Sanitização no servidor remove bônus de poderes não liberados e impede defesa com Aposta Máxima
  const safeMods = sanitizeModifiersByPowerConfig(
    {
      shieldActive: true,
      secondChanceArmed: true,
      turboActive: true,
      burnBonusPct: 25,
      maxBetActive: true,
      lightningReflexActive: true,
      fenixActive: true,
      powerUsed: 'queima',
    },
    selective
  )
  assert.equal(safeMods.shieldActive, true)
  assert.equal(safeMods.secondChanceArmed, false)
  assert.equal(safeMods.turboActive, false)
  assert.equal(safeMods.burnBonusPct, 0)
  assert.equal(safeMods.maxBetActive, false)
  assert.equal(safeMods.lightningReflexActive, false)
  assert.equal(safeMods.fenixActive, false)
  assert.equal(safeMods.powerUsed, undefined)

  const maxBetStripMods = sanitizeModifiersByPowerConfig(
    {
      shieldActive: true,
      secondChanceArmed: true,
      maxBetActive: true,
      powerUsed: 'aposta_maxima',
    },
    explicitAll
  )
  assert.equal(maxBetStripMods.maxBetActive, true)
  assert.equal(maxBetStripMods.shieldActive, false)
  assert.equal(maxBetStripMods.secondChanceArmed, false)

  // Todos os 12 poderes possuem resumo curto legível para exibição nos cards
  for (const pid of ALL_PLAY_POWER_IDS) {
    const info = PLAY_POWERS[pid]
    assert.ok(info.shortDesc && info.shortDesc.trim().length >= 8 && info.shortDesc.trim().length <= 42)
  }
})

test('Novos Poderes: pontuação Aposta Máxima (2×), Reflexo Relâmpago (+45), Fênix e Detector de Pegadinha', () => {
  // 1. Aposta Máxima: dobra pontos ao acertar; ignora escudo e zera combo ao errar
  const maxBetWin = calcQuestionScore({
    isCorrect: true,
    timeUsed: 20, // sem speedBonus
    streakBefore: 2, // newStreak = 3 -> 1.1x + 20 seq = 130
    maxBetActive: true,
  })
  assert.equal(maxBetWin.points, 260)
  const maxBetBreakdown = buildQuestionScoreBreakdown({
    pointsEarned: maxBetWin.points,
    speedBonus: maxBetWin.speedBonus,
    streakBonus: maxBetWin.streakBonus,
    comboMultiplier: maxBetWin.comboMultiplier,
    maxBetActive: true,
  })
  assert.equal(maxBetBreakdown?.maxBetActive, true)
  assert.equal(maxBetBreakdown?.burnBonusPoints, 130)
  assert.match(maxBetBreakdown?.formulaText || '', /Aposta Máxima \(2×\)/)

  const maxBetLossWithShield = calcQuestionScore({
    isCorrect: false,
    timeUsed: 5,
    streakBefore: 4,
    shieldAbsorbed: true,
    maxBetActive: true,
  })
  assert.equal(maxBetLossWithShield.points, 0)
  assert.equal(maxBetLossWithShield.newStreak, 0)

  // 2. Reflexo Relâmpago: garante +45 pts mesmo respondendo aos 28s
  const reflexScore = calcQuestionScore({
    isCorrect: true,
    timeUsed: 28,
    streakBefore: 0,
    lightningReflexActive: true,
  })
  assert.equal(reflexScore.speedBonus, 45)
  assert.equal(reflexScore.points, 145)

  // 3. Fênix: restaura maior sequência >= 2 perdida apenas quando combo atual é menor
  const mkAns = (isCorrect, shieldActivated = false) => ({
    questionId: 'q',
    selectedOptionId: 'a',
    isCorrect,
    timeUsed: 5,
    timeMax: 30,
    pointsEarned: isCorrect ? 100 : 0,
    speedBonus: 0,
    streakBonus: 0,
    comboMultiplier: 1,
    streakAtAnswer: 0,
    shieldActivated,
  })
  const historyWithLost4 = [mkAns(true), mkAns(true), mkAns(true), mkAns(true), mkAns(false)]
  assert.equal(computeRestorableFenixStreak(historyWithLost4, 0), 4)
  assert.equal(computeRestorableFenixStreak(historyWithLost4, 1), 4)
  assert.equal(computeRestorableFenixStreak(historyWithLost4, 4), 0)
  assert.equal(computeRestorableFenixStreak([mkAns(true), mkAns(false)], 0), 0)

  // 4. Detector de Pegadinha: nunca escolhe a alternativa correta nem opções excluídas
  const trap = pickMostPlausibleTrapOption({
    questionText: 'Qual organela realiza a fotossíntese nas células vegetais?',
    options: [
      { id: 'a', text: 'Mitocôndria', isCorrect: false },
      { id: 'b', text: 'Cloroplasto', isCorrect: true },
      { id: 'c', text: 'Ribossomo vegetal', isCorrect: false },
      { id: 'd', text: 'Núcleo', isCorrect: false },
    ],
    excludeOptionIds: ['c', 'd'],
  })
  assert.equal(trap?.id, 'a')
})

test('Imagens em Simulados/Provas e na Sala: extração, empacotamento seguro sem migração SQL, parser inline e anti-cheat', () => {
  // 1. Limpeza de fragmentos #w= / #a= mantendo SVG inline intacto
  assert.equal(
    cleanQuestionImageUrl('https://cdn.example.com/img.png#w=350'),
    'https://cdn.example.com/img.png'
  )
  assert.equal(
    cleanQuestionImageUrl('data:image/png;base64,AAA#w=380'),
    'data:image/png;base64,AAA'
  )
  assert.equal(
    cleanQuestionImageUrl('data:image/svg+xml;utf8,<svg fill="#fff"></svg>#w=200'),
    'data:image/svg+xml;utf8,<svg fill="#fff"></svg>'
  )

  // 2. Questão com imagem sem marcador [IMAGEM 1] no enunciado (como "Encontre o valor de E")
  const qNoMask = extractNormalizedSimuladoQuestion(
    {
      numero: 1,
      enunciado: 'Encontre o valor de E',
      imagens: [{ src: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' }],
      gabarito: 'A',
      alternativas: [
        { letter: 'A', text: '50', correct: true },
        { letter: 'B', text: '51', correct: false },
        { letter: 'C', text: '53', correct: false },
      ],
    },
    { source: 'simulados_upload', sourceLabel: 'Simulado', docId: 'd1', docTitle: 'Simulado 1' }
  )
  assert.ok(qNoMask)
  assert.equal(qNoMask.hasImage, true)
  assert.deepEqual(qNoMask.questionImages, ['data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='])
  const partsNoMask = parseQuestionTextAndImages(qNoMask.questionText, qNoMask.questionImages)
  assert.deepEqual(partsNoMask, [
    { type: 'text', content: 'Encontre o valor de E' },
    { type: 'image', url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', index: 0 },
  ])

  // 3. Questão com [IMAGEM 1] inline e hash #w=350
  const qWithMask = extractNormalizedSimuladoQuestion(
    {
      numero: 2,
      enunciado: 'A equação logarítmica \n\n[IMAGEM 1]\n\n resulta em:',
      imagens: [{ src: 'https://example.supabase.co/storage/v1/object/public/comunicados-midia/uploads/eq.png#w=350' }],
      gabarito: 'C',
      alternativas: [
        { letter: 'A', text: 'x = 1', correct: false },
        { letter: 'B', text: 'x = 2', correct: false },
        { letter: 'C', text: 'x = 4', correct: true },
      ],
    },
    { source: 'simulados_upload', sourceLabel: 'Simulado', docId: 'd1', docTitle: 'Simulado 1' }
  )
  assert.ok(qWithMask)
  assert.deepEqual(qWithMask.questionImages, [
    'https://example.supabase.co/storage/v1/object/public/comunicados-midia/uploads/eq.png',
  ])
  const partsWithMask = parseQuestionTextAndImages(qWithMask.questionText, qWithMask.questionImages)
  assert.deepEqual(partsWithMask, [
    { type: 'text', content: 'A equação logarítmica' },
    { type: 'image', url: 'https://example.supabase.co/storage/v1/object/public/comunicados-midia/uploads/eq.png', index: 0 },
    { type: 'text', content: 'resulta em:' },
  ])

  // 4. Questão com <img> em HTML no enunciado e alternativas com imagens (sem texto)
  const qHtmlAndAltImgs = extractNormalizedSimuladoQuestion(
    {
      id: 'pq-1',
      enunciado: '<p>Observe o gráfico abaixo:</p><div data-posicao="final"><img src="https://example.com/graf.png#w=400" /></div>',
      alternativas: [
        { letra: 'A', texto: '<p><img src="https://example.com/a.png"></p>', eh_correta: false },
        { letra: 'B', texto: '', imagem_url: 'https://example.com/b.png#w=150', eh_correta: true },
      ],
    },
    { source: 'provas_questoes', sourceLabel: 'Banco Provas', docId: 'p1', docTitle: 'Prova 1' }
  )
  assert.ok(qHtmlAndAltImgs)
  assert.deepEqual(qHtmlAndAltImgs.questionImages, ['https://example.com/graf.png'])
  assert.equal(qHtmlAndAltImgs.options.length, 2)
  assert.equal(qHtmlAndAltImgs.options[0].imageUrl, 'https://example.com/a.png')
  assert.equal(qHtmlAndAltImgs.options[1].imageUrl, 'https://example.com/b.png')
  assert.equal(qHtmlAndAltImgs.options[1].isCorrect, true)

  // 5. Empacotamento/desempacotamento e anti-cheat na sala preservam imagens sem vazar _qImgs ou isCorrect
  const packed = packOptionsWithQuestionImages(qHtmlAndAltImgs.options, qHtmlAndAltImgs.questionImages)
  assert.equal(packed.length, 2)
  const unpacked = unpackOptionsAndQuestionImages(packed)
  assert.deepEqual(unpacked.questionImages, ['https://example.com/graf.png'])
  assert.equal(unpacked.options[1].imageUrl, 'https://example.com/b.png')

  const clientQ = sanitizeQuestionForClient({
    id: 'room-q-1',
    questionText: qHtmlAndAltImgs.questionText,
    options: packed,
  })
  assert.deepEqual(clientQ.questionImages, ['https://example.com/graf.png'])
  assert.equal(clientQ.options.length, 2)
  for (const opt of clientQ.options) {
    assert.equal('isCorrect' in opt, false)
    assert.equal('_qImgs' in opt, false)
    assert.ok(opt.imageUrl)
  }

  // 6. Validação manual aceita questão apenas com imagem e alternativas com imagem
  const validImgOnly = validateManualQuestionInput({
    questionText: '',
    questionImages: ['https://example.com/q.png'],
    options: [
      { text: '', imageUrl: 'https://example.com/opt1.png', isCorrect: true },
      { text: '', imageUrl: 'https://example.com/opt2.png', isCorrect: false },
    ],
  })
  assert.equal(validImgOnly.ok, true)
  if (validImgOnly.ok) {
    assert.equal(validImgOnly.question.questionText, '[IMAGEM 1]')
    assert.equal(validImgOnly.question.options.length, 2)
  }
})

test('Histórico de Salas: calcula vencedores, empates, 2v2, estatísticas, perguntas/respostas e protege salas em andamento', () => {
  const activeRoom = {
    id: 'room-open',
    mode: 'classroom',
    status: 'question_open',
    total_questions: 2,
  }
  assert.equal(
    buildRoomHistoryDetail({
      room: activeRoom,
      players: [],
      questions: [],
      actorPlayerId: 't1',
      canViewAllParticipantAnswers: true,
      powerConfig: { powersEnabled: true, allowedPowers: CLASSROOM_POWER_IDS },
    }),
    null,
    'Não deve expor perguntas e respostas antes de a sala estar finalizada'
  )

  const finishedRoom = {
    id: 'room-fin-1',
    code: '948120',
    mode: 'classroom',
    title: 'Revisão de Ciências',
    theme: 'ciencias',
    difficulty: 'medium',
    turma_nome: '7º Ano A',
    serie_nome: '7º Ano',
    host_player_id: 'prof-1',
    host_name: 'Prof. Helena',
    host_role: 'teacher',
    status: 'finished',
    total_questions: 2,
    time_per_question: 30,
    created_at: '2026-12-26T09:00:00.000Z',
  }

  const questions = [
    {
      id: 'q-1',
      sort_order: 0,
      question_text: 'Qual organela realiza a fotossíntese?',
      options: [
        { id: 'a', text: 'Mitocôndria', isCorrect: false },
        { id: 'b', text: 'Cloroplasto', isCorrect: true },
        { id: 'c', text: 'Ribossomo', isCorrect: false },
      ],
      explanation: 'Os cloroplastos contêm clorofila e realizam fotossíntese.',
    },
    {
      id: 'q-2',
      sort_order: 1,
      question_text: 'Qual gás é liberado na fotossíntese?',
      options: [
        { id: 'a', text: 'Oxigênio', isCorrect: true },
        { id: 'b', text: 'Metano', isCorrect: false },
      ],
      explanation: 'As plantas liberam O2.',
    },
    {
      id: 'q-swap',
      sort_order: 2,
      question_text: 'Questão reserva usada no Swap',
      options: [
        { id: 'a', text: 'Certa reserva', isCorrect: true },
        { id: 'b', text: 'Errada reserva', isCorrect: false },
      ],
      explanation: 'Explicação da reserva.',
    },
  ]

  const players = [
    {
      player_id: 'alu-1',
      player_name: 'Lucas Andrade',
      class_name: '7º Ano A',
      level: 4,
      team: 'A',
      score: 2,
      detailed_score: 340,
      streak: 2,
      has_forfeit: false,
      answer_data: [
        { questionId: 'q-1', selectedOptionId: 'b', isCorrect: true, timeUsed: 4, timeMax: 30, pointsEarned: 160, speedBonus: 40, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0, powerUsed: 'dica' },
        { questionId: 'q-2', selectedOptionId: 'a', isCorrect: true, timeUsed: 6, timeMax: 30, pointsEarned: 180, speedBonus: 35, streakBonus: 20, comboMultiplier: 1.1, streakAtAnswer: 1 },
      ],
    },
    {
      player_id: 'alu-2',
      player_name: 'Marina Costa',
      class_name: '7º Ano A',
      level: 3,
      team: 'A',
      score: 1,
      detailed_score: 165,
      streak: 0,
      has_forfeit: false,
      answer_data: [
        { questionId: 'q-1', selectedOptionId: 'a', isCorrect: false, timeUsed: 8, timeMax: 30, pointsEarned: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0, shieldActivated: true, powerUsed: 'shield' },
        { questionId: 'q-swap', selectedOptionId: 'a', isCorrect: true, timeUsed: 5, timeMax: 30, pointsEarned: 165, speedBonus: 40, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 1 },
      ],
    },
    {
      player_id: 'alu-3',
      player_name: 'Pedro Desistente',
      class_name: '7º Ano A',
      level: 2,
      team: 'A',
      score: 2,
      detailed_score: 400, // desistiu mesmo com pontos maiores
      streak: 0,
      has_forfeit: true,
      answer_data: [{ isCorrect: false, pointsEarned: 0, timeout: true, forfeit: true }],
    },
  ]

  assert.equal(computePlayerBestStreak(players[0].answer_data), 2)
  const mStats = computePlayerMatchStats(players[1], 2)
  assert.equal(mStats.accuracyPct, 50)
  assert.equal(mStats.shieldsActivated, 1)
  assert.deepEqual(mStats.powersUsed, ['shield'])

  const winRes = resolveRoomWinners(players, 'classroom')
  assert.equal(winRes.winners.length, 1)
  assert.equal(winRes.winners[0].playerId, 'alu-1', 'Jogador que desistiu (has_forfeit) não vence')
  assert.equal(winRes.isDraw, false)

  // Teste de empate
  const drawPlayers = [
    { player_id: 'a', player_name: 'Ana', detailed_score: 200, score: 2, has_forfeit: false, answer_data: [] },
    { player_id: 'b', player_name: 'Bia', detailed_score: 200, score: 2, has_forfeit: false, answer_data: [] },
  ]
  const drawRes = resolveRoomWinners(drawPlayers, '1v1')
  assert.equal(drawRes.isDraw, true)
  assert.equal(drawRes.winners.length, 2)

  // Teste 2v2 equipes
  const teamPlayers = [
    { player_id: 'a1', player_name: 'A1', team: 'A', detailed_score: 180, score: 2, has_forfeit: false, answer_data: [] },
    { player_id: 'a2', player_name: 'A2', team: 'A', detailed_score: 120, score: 1, has_forfeit: false, answer_data: [] },
    { player_id: 'b1', player_name: 'B1', team: 'B', detailed_score: 350, score: 3, has_forfeit: false, answer_data: [] },
  ]
  const teamRes = resolveRoomWinners(teamPlayers, '2v2')
  assert.equal(teamRes.teamSummary?.teamAScore, 300)
  assert.equal(teamRes.teamSummary?.teamBScore, 350)
  assert.equal(teamRes.teamSummary?.winningTeam, 'B')

  // List item para o aluno Marina (alu-2)
  const listItem = buildRoomHistoryListItem({
    room: finishedRoom,
    players,
    actorPlayerId: 'alu-2',
    powerConfig: { powersEnabled: true, allowedPowers: CLASSROOM_POWER_IDS },
  })
  assert.equal(listItem.participantCount, 3)
  assert.equal(listItem.myResult?.rank, 2)
  assert.equal(listItem.myResult?.detailedScore, 165)
  assert.equal(listItem.myResult?.isWinner, false)
  assert.equal(listItem.code, '948120')

  // Detalhe para Professor (vê respostas de todos os alunos + questão reserva usada no swap)
  const teacherDetail = buildRoomHistoryDetail({
    room: finishedRoom,
    players,
    questions,
    actorPlayerId: 'prof-1',
    canViewAllParticipantAnswers: true,
    powerConfig: { powersEnabled: true, allowedPowers: CLASSROOM_POWER_IDS },
  })
  assert.ok(teacherDetail)
  assert.equal(teacherDetail.questions.length, 3, 'Inclui questão reserva utilizada via Swap')
  assert.equal(teacherDetail.questions[2].isReserveSwap, true)
  assert.equal(teacherDetail.questions[0].correctOptionId, 'b')
  assert.equal(teacherDetail.questions[0].participantAnswers.length, 3)
  assert.equal(teacherDetail.questions[0].participantAnswers[0].selectedOptionText, 'Cloroplasto')

  // Detalhe para Aluno (vê gabarito, explicação e a PRÓPRIA resposta, sem expor escolhas individuais dos colegas)
  const studentDetail = buildRoomHistoryDetail({
    room: finishedRoom,
    players,
    questions,
    actorPlayerId: 'alu-2',
    canViewAllParticipantAnswers: false,
    powerConfig: { powersEnabled: true, allowedPowers: CLASSROOM_POWER_IDS },
  })
  assert.ok(studentDetail)
  assert.equal(studentDetail.myResult?.playerId, 'alu-2')
  assert.equal(studentDetail.questions[0].myAnswer?.selectedOptionId, 'a')
  assert.equal(studentDetail.questions[0].myAnswer?.shieldActivated, true)
  assert.equal(studentDetail.questions[0].participantAnswers.length, 0)
  assert.equal(studentDetail.questions[0].correctOptionText, 'Cloroplasto')
  assert.equal(studentDetail.questions[0].options[1].selectedCount, 1)

  const profPage = readRepo('app/impacto-play/professor/page.tsx')
  assert.equal(profPage.includes('Histórico de Salas'), false, 'Estúdio do Professor não deve exibir botão/aba Histórico de Salas na página')
  assert.equal(profPage.includes('RoomHistoryPanel'), false, 'Estúdio do Professor não deve embutir RoomHistoryPanel na página')

  const arenaPage = readRepo('app/impacto-play/arena/page.tsx')
  assert.ok(arenaPage.includes('Histórico das Salas'), 'Arena Ao Vivo do aluno deve ter aba Histórico das Salas')
  assert.ok(arenaPage.includes('RoomHistoryPanel'), 'Arena Ao Vivo deve renderizar RoomHistoryPanel')

  const playSidebar = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.equal(playSidebar.includes('Duelos & Histórico'), false, 'Link antigo Duelos & Histórico deve ser renomeado para apenas Duelos')
  assert.ok(playSidebar.includes("label: 'Duelos'"), 'Sidebar deve exibir link Duelos')
  assert.ok(playSidebar.includes("href: '/impacto-play/historico'") && playSidebar.includes("label: 'Histórico'"), 'Sidebar deve exibir novo link Histórico')

  const mw = readRepo('middleware.ts')
  assert.ok(mw.includes("'/impacto-play'"), 'Middleware mantém /impacto-play/historico acessível para alunos e famílias')
})

test('Engine Anti-Repetição & Economia de Tokens: prioriza banco unificado, evita repetição recente, expande ciclo e chama IA só no déficit', () => {
  const nowMs = Date.UTC(2026, 11, 26, 12, 0, 0)
  const dayMs = 86_400_000

  const makeQ = (id, overrides = {}) => ({
    id,
    theme: 'ciencias',
    subtopic: null,
    disciplina_nome: 'Ciências',
    grade_min: 6,
    grade_max: 8,
    difficulty: 'medium',
    question_text: `Pergunta única ${id} sobre fenômenos naturais`,
    options: [
      { id: 'a', text: 'Correta', isCorrect: true },
      { id: 'b', text: 'Errada', isCorrect: false },
    ],
    origin: 'ai',
    usage_count: 0,
    is_active: true,
    ...overrides,
  })

  // 1. Não cai na armadilha de .limit(count): se as primeiras 5 já foram vistas ontem, puxa as 5 inéditas seguintes sem chamar IA
  const pool10 = Array.from({ length: 10 }, (_, i) => makeQ(`q-${i}`, { usage_count: i < 5 ? 0 : 1 }))
  const historySeenFirst5 = new Map(
    pool10.slice(0, 5).map(q => [q.id, { lastSeenMs: nowMs - 1 * dayMs, anyIncorrect: false, seenCount: 1 }])
  )
  const sel1 = selectQuestionsFromPool({
    candidates: pool10,
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    gradeYear: 7,
    count: 5,
    historyByQuestionId: historySeenFirst5,
    nowMs,
  })
  assert.equal(sel1.selected.length, 5)
  assert.equal(sel1.freshUsed, 5)
  assert.equal(sel1.shouldCallAi, false, 'Deve reaproveitar questões inéditas do banco sem gastar tokens IA')
  assert.ok(sel1.selected.every(q => !historySeenFirst5.has(q.id)), 'Nenhuma questão vista ontem pode repetir')

  // 2. Tema "simulados" (Banco Escolar) encontra questões importadas de simulados e manuais mesmo quando categorizadas por matéria
  const mixedOrigins = [
    makeQ('sim-bio', { theme: 'ciencias', origin: 'simulados', grade_min: 10, grade_max: 10 }),
    makeQ('sim-geo', { theme: 'geografia', origin: 'simulados', grade_min: 10, grade_max: 12 }),
    makeQ('man-hist', { theme: 'historia', origin: 'manual', grade_min: 10, grade_max: 11 }),
    makeQ('ai-bio', { theme: 'ciencias', origin: 'ai', grade_min: 10, grade_max: 12 }),
  ]
  const selSim = selectQuestionsFromPool({
    candidates: mixedOrigins,
    theme: 'simulados',
    effectiveDifficulty: 'medium',
    gradeYear: 11, // 2º EM deve aproveitar 1º EM (10) do mesmo ciclo EM
    count: 3,
    historyByQuestionId: new Map(),
    nowMs,
  })
  assert.equal(selSim.selected.length, 3)
  assert.equal(selSim.shouldCallAi, false)
  assert.ok(selSim.selected.every(q => q.origin !== 'ai'), 'Banco Escolar deve priorizar simulados e manuais')

  // 3. Segurança de ciclo escolar: nunca mistura EF1 (<=5) com Ensino Médio (10..12)
  assert.deepEqual(getSafeGradeCycleBounds(11), { min: 10, max: 12 })
  assert.deepEqual(getSafeGradeCycleBounds(3), { min: 1, max: 5 })
  const selCrossCycle = selectQuestionsFromPool({
    candidates: [makeQ('ef1-only', { grade_min: 1, grade_max: 3 })],
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    gradeYear: 11,
    count: 4,
    historyByQuestionId: new Map(),
    nowMs,
  })
  assert.equal(selCrossCycle.selected.length, 0)
  assert.equal(selCrossCycle.shouldCallAi, true)

  // 4. Dificuldade adaptativa "hard" reaproveita questões "medium" inéditas do banco antes de gastar IA
  const selDiffFallback = selectQuestionsFromPool({
    candidates: [makeQ('m1', { difficulty: 'medium' }), makeQ('m2', { difficulty: 'medium' })],
    theme: 'ciencias',
    effectiveDifficulty: 'hard',
    gradeYear: 7,
    count: 2,
    historyByQuestionId: new Map(),
    nowMs,
  })
  assert.equal(selDiffFallback.selected.length, 2)
  assert.equal(selDiffFallback.shouldCallAi, false)

  // 5. Cooldown anti-repetição: pool saudável (>=36) recicla apenas questões antigas (>14d ou erro >7d), nunca vistas há 2 dias
  const largePool = Array.from({ length: 40 }, (_, i) => makeQ(`big-${i}`))
  const histCooldown = new Map()
  for (let i = 0; i < 38; i++) {
    histCooldown.set(`big-${i}`, { lastSeenMs: nowMs - 2 * dayMs, anyIncorrect: false, seenCount: 1 })
  }
  histCooldown.set('big-38', { lastSeenMs: nowMs - 20 * dayMs, anyIncorrect: false, seenCount: 1 }) // > 14d
  histCooldown.set('big-39', { lastSeenMs: nowMs - 9 * dayMs, anyIncorrect: true, seenCount: 1 }) // erro > 7d
  const selCooldown = selectQuestionsFromPool({
    candidates: largePool,
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    gradeYear: 7,
    count: 4,
    historyByQuestionId: histCooldown,
    nowMs,
  })
  assert.equal(selCooldown.selected.length, 2, 'Só deve reciclar big-38 e big-39 fora da janela recente')
  assert.equal(selCooldown.cooledUsed, 2)
  assert.equal(selCooldown.shouldCallAi, true, 'Déficit restante de 2 questões aciona geração automática por IA')
  assert.equal(selCooldown.aiBatchSize, 4)

  // 6. Tópico específico em sala de aula + rotação anti-repetição entre turmas
  const topicPool = [
    makeQ('t-1', { subtopic: 'Fotossíntese', question_text: 'Como a clorofila absorve luz na fotossíntese?' }),
    makeQ('t-2', { subtopic: 'Fotossíntese', question_text: 'Qual gás é produzido na fotossíntese?' }),
    makeQ('t-3', { subtopic: 'Mitose', question_text: 'Quais são as fases da mitose celular?' }),
  ]
  assert.equal(matchesTopicFilter(topicPool[0], 'Fotossíntese'), true)
  assert.equal(matchesTopicFilter(topicPool[2], 'Fotossíntese'), false)
  const selClassroom = selectQuestionsFromPool({
    candidates: topicPool,
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    gradeYear: 7,
    count: 2,
    historyByQuestionId: new Map(),
    recentRoomQuestionIds: new Set(['t-1']),
    topic: 'Fotossíntese',
    nowMs,
  })
  assert.deepEqual(selClassroom.selected.map(q => q.id), ['t-2'], 'Sala seguinte da turma deve evitar t-1 já usada')
  assert.equal(selClassroom.shouldCallAi, true)

  // 7. Deduplicação normalizada evita inserir variações quase idênticas da IA
  const fps = new Set([normalizeQuestionFingerprint('Qual é a capital administrativa do Brasil?')])
  const toks = [new Set(normalizeQuestionFingerprint('Qual é a capital administrativa do Brasil?').split(' ').filter(t => t.length >= 3))]
  assert.equal(isNearDuplicateQuestion('Qual e a capital administrativa do Brasil', fps, toks), true)
  assert.equal(isNearDuplicateQuestion('Qual o maior bioma do Brasil em extensão?', fps, toks), false)
})

test('Visão Docente - Banco de Questões Unificado: estatísticas, rotas protegidas e navegação', () => {
  const stats = computeBankStatsSummary(
    [
      { origin: 'ai', theme: 'ciencias', disciplina_nome: 'Ciências', is_active: true, usage_count: 5 },
      { origin: 'simulados', theme: 'ciencias', disciplina_nome: 'Biologia', is_active: true, usage_count: 12 },
      { origin: 'manual', theme: 'matematica', disciplina_nome: 'Matemática', is_active: true, usage_count: 3 },
      { origin: 'teacher', theme: 'historia', disciplina_nome: 'História', is_active: false, usage_count: 2 },
    ],
    { cacheHits: 18, aiCalls: 4 }
  )
  assert.equal(stats.totalActive, 3)
  assert.equal(stats.totalInactive, 1)
  assert.deepEqual(stats.byOrigin, { ai: 1, simulados: 1, manual: 1 })
  assert.equal(stats.totalReuses, 22)
  assert.equal(stats.cacheHits, 18)
  assert.deepEqual(stats.disciplinas, ['Biologia', 'Ciências', 'História', 'Matemática'])
  assert.equal(formatGradeRangeLabel(10, 10), '1º EM')
  assert.equal(formatGradeRangeLabel(6, 8), '6º Ano – 8º Ano')

  const playSidebar = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.ok(playSidebar.includes("href: '/impacto-play/banco'"), 'Sidebar docente deve exibir link para Banco de Questões')
  assert.ok(playSidebar.includes('Banco de Questões'), 'Label visível deve ser Banco de Questões')

  const hubPage = readRepo('app/impacto-play/page.tsx')
  assert.ok(hubPage.includes('/impacto-play/banco'), 'Painel Docente deve linkar para /impacto-play/banco')

  const profPage = readRepo('app/impacto-play/professor/page.tsx')
  assert.ok(profPage.includes('/impacto-play/banco'), 'Estúdio do Professor deve linkar para /impacto-play/banco')
  assert.ok(profPage.includes('bankIds'), 'Estúdio do Professor deve aceitar questões enviadas do Banco')

  const bankPage = readRepo('app/impacto-play/banco/page.tsx')
  assert.ok(bankPage.includes('Suspense'), 'Página Banco de Questões deve usar Suspense para query params no Next 16')
  assert.ok(bankPage.includes('<search>'), 'Página Banco de Questões deve usar landmark semântico <search>')

  const mw = readRepo('middleware.ts')
  assert.ok(mw.includes("'/impacto-play/banco'"), 'Middleware deve bloquear /impacto-play/banco para alunos e famílias')
  assert.ok(mw.includes("'/api/impacto-play/questions/bank'"), 'Middleware deve bloquear API do banco para alunos e famílias')
})

test('Arena Cinematográfica & Revelação Sincronizada: gráfico de acertos, resposta e explicação para professor e aluno', () => {
  const roomRoute = readRepo('app/api/impacto-play/rooms/[roomId]/route.ts')
  assert.ok(
    roomRoute.includes("room.status === 'question_reveal'"),
    'API da sala deve liberar gabarito, explicação e answerDistribution no status question_reveal'
  )
  assert.ok(
    roomRoute.includes("isHost && room.status === 'question_open'"),
    'Durante question_open, answerDistribution fica restrito ao professor para evitar cola'
  )

  const cinema = readRepo('components/impacto-play/ArenaGameplayCinema.tsx')
  assert.ok(cinema.includes('export const QuestionIntroSplash'), 'Deve exportar intro cinematográfica da questão')
  assert.ok(cinema.includes('QUESTION_INTRO_SECONDS = 5'), 'Intro da questão deve ter contagem regressiva de 5 segundos')
  assert.ok(cinema.includes('QUESTION_INTRO_DURATION_MS'), 'Intro deve exportar duração total sincronizada em ms')
  assert.ok(cinema.includes('fixed inset-0') && cinema.includes('VALENDO!'), 'Intro deve ocupar a tela toda com clímax VALENDO!')
  assert.ok(cinema.includes('export const KineticOptionTile'), 'Deve exportar botão animado de alternativa')
  assert.ok(cinema.includes('export const StudentLockedInStage'), 'Deve exportar tela de resposta travada para aluno')
  assert.ok(cinema.includes('export const AnswerDistributionChart'), 'Deve exportar gráfico animado de acertos')
  assert.ok(cinema.includes('export const ClassroomRevealStage'), 'Deve exportar palco de revelação para professor e aluno')
  assert.ok(cinema.includes('useReducedMotion'), 'Componentes animados devem respeitar prefers-reduced-motion')
  assert.ok(cinema.includes('Gráfico de Acertos da Turma'), 'Gráfico de acertos deve aparecer na revelação')
  assert.ok(cinema.includes('Resposta Correta'), 'Resposta correta deve aparecer na revelação')
  assert.ok(cinema.includes('Por que essa é a resposta?'), 'Explicação deve aparecer na revelação')

  const arenaPage = readRepo('app/impacto-play/arena/[roomId]/page.tsx')
  assert.ok(arenaPage.includes('variant="host"'), 'Professor deve renderizar ClassroomRevealStage host')
  assert.ok(arenaPage.includes('variant="student"'), 'Aluno deve renderizar ClassroomRevealStage student quando professor revelar')
  assert.ok(arenaPage.includes("room.mode === 'classroom' && room.status === 'question_reveal'"), 'Tela do aluno deve reagir a question_reveal')
  assert.ok(arenaPage.includes('StudentLockedInStage'), 'Aluno deve ver a alternativa travada enquanto aguarda revelação')
  assert.ok(arenaPage.includes('handleIntroComplete') && arenaPage.includes('introActive'), 'Arena deve sincronizar cronômetro com o fim da contagem de 5s')

  const soloPage = readRepo('app/impacto-play/solo/page.tsx')
  assert.ok(soloPage.includes('QuestionIntroSplash') && soloPage.includes('KineticOptionTile'))
  assert.ok(soloPage.includes('introActive') && soloPage.includes('handleIntroComplete'), 'Solo deve pausar cronômetro durante intro de 5s')

  const duelPage = readRepo('app/impacto-play/duelos/[duelId]/page.tsx')
  assert.ok(duelPage.includes('QuestionIntroSplash') && duelPage.includes('KineticOptionTile'))
  assert.ok(duelPage.includes('introActive') && duelPage.includes('handleIntroComplete'), 'Duelo deve pausar cronômetro durante intro de 5s')

  const sfx = readRepo('lib/impacto-play/soundEffects.ts')
  assert.ok(sfx.includes('introCountdownTick'), 'Efeitos sonoros devem suportar ticks musicais da contagem de 5s')

  const breakdown = readRepo('components/impacto-play/ScoreCalculationBreakdown.tsx')
  assert.ok(breakdown.includes('buildQuestionScoreBreakdown'), 'Breakdown deve reutilizar buildQuestionScoreBreakdown')
  assert.ok(cinema.includes('ScoreCalculationBreakdown') && cinema.includes('ScoreFormulaNote'), 'ClassroomRevealStage deve exibir cálculo detalhado da pontuação')

  const feedbackOverlay = readRepo('components/impacto-play/AnswerFeedbackOverlay.tsx')
  assert.ok(feedbackOverlay.includes('ScoreCalculationBreakdown'), 'AnswerFeedbackOverlay deve exibir cálculo detalhado da pontuação')
})

test('Bloqueio ao acabar o tempo: helper de tempo, backend da sala e bloqueio na UI (Arena, Solo e Duelos)', () => {
  const startMs = Date.UTC(2026, 11, 26, 10, 0, 0)
  const startedAt = new Date(startMs).toISOString()

  // 1) Cliente: calcula segundos restantes considerando intro (5s), pausa e bônus
  assert.equal(
    computeRoomRemainingSeconds({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + 5_000,
      introOffsetMs: 5_000,
    }),
    30
  )
  assert.equal(
    computeRoomRemainingSeconds({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + 34_900,
      introOffsetMs: 5_000,
    }),
    1
  )
  assert.equal(
    computeRoomRemainingSeconds({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + 35_000,
      introOffsetMs: 5_000,
    }),
    0
  )
  assert.equal(
    computeRoomRemainingSeconds({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + 45_000,
      introOffsetMs: 5_000,
      pausedMs: 10_000,
      bonusMs: 10_000,
    }),
    10
  )

  // 2) Servidor: aceita dentro da janela (30s + 5s intro + 2.5s tolerância) e bloqueia após expirar
  const baseWindowMs = 30_000 + QUESTION_INTRO_ALLOWANCE_MS + ROOM_ANSWER_NETWORK_GRACE_MS
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + baseWindowMs,
      freezeUsed: false,
    }),
    false
  )
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + baseWindowMs + 1,
      freezeUsed: false,
    }),
    true
  )
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + baseWindowMs + FREEZE_TOTAL_EXTRA_MS,
      freezeUsed: true,
    }),
    false
  )
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: startMs + baseWindowMs + FREEZE_TOTAL_EXTRA_MS + 1,
      freezeUsed: true,
    }),
    true
  )

  // 3) Backend da sala deve validar tempo expirado no servidor e liberar apenas timeout_skip
  const roomAnswerApi = readRepo('app/api/impacto-play/rooms/[roomId]/answer/route.ts')
  assert.ok(roomAnswerApi.includes('isRoomQuestionTimeExpiredServer'), 'API da sala deve validar expiração no servidor')
  assert.ok(roomAnswerApi.includes('skipElapsedCheck: wasSkipped'), 'Apenas timeout_skip pode ser registrado após expiração')
  assert.ok(roomAnswerApi.includes('room_freeze_power'), 'API deve rastrear uso do poder Congelar para validar extensão de tempo')

  // 4) Telas Arena, Solo e Duelos devem bloquear opções/poderes, esmaecer opções com overlay central e animar últimos 10s
  const cinema = readRepo('components/impacto-play/ArenaGameplayCinema.tsx')
  assert.ok(cinema.includes('export const TimedOutOptionsStage'), 'Deve exportar TimedOutOptionsStage')
  assert.ok(cinema.includes('inert={timedOut || undefined}'), 'TimedOutOptionsStage deve usar atributo inert para travar seleção e foco')
  assert.ok(cinema.includes('opacity-25') && cinema.includes('pointer-events-none'), 'Opções devem esmaecer e bloquear cliques')
  assert.ok(cinema.includes('urgent-screen-cinema') && cinema.includes('urgentTimeLeft <= 10'), 'Deve renderizar animação na tela toda nos últimos 10 segundos')

  const arenaPage = readRepo('app/impacto-play/arena/[roomId]/page.tsx')
  assert.ok(arenaPage.includes('isTimeExpired'), 'Arena deve calcular isTimeExpired')
  assert.ok(arenaPage.includes("void handleAnswer('timeout_skip')"), 'Arena deve encerrar jogada via timeout_skip ao zerar')
  assert.ok(arenaPage.includes('timedOut={myAnswerEntry?.selectedOptionId'), 'Arena deve exibir tela de Tempo Esgotado')
  assert.ok(arenaPage.includes('TimedOutOptionsStage') && arenaPage.includes('urgentTimeLeft={playerUrgentTime}'), 'Arena deve usar TimedOutOptionsStage e animação de 10s')

  const soloPage = readRepo('app/impacto-play/solo/page.tsx')
  assert.ok(soloPage.includes('isTimeExpired') && soloPage.includes('Tempo esgotado!'))
  assert.ok(soloPage.includes('TimedOutOptionsStage') && soloPage.includes('urgentTimeLeft={urgentTimeLeft}'))

  const duelPage = readRepo('app/impacto-play/duelos/[duelId]/page.tsx')
  assert.ok(duelPage.includes('isTimeExpired') && duelPage.includes('Tempo esgotado!'))
  assert.ok(duelPage.includes('TimedOutOptionsStage') && duelPage.includes('urgentTimeLeft={urgentTimeLeft}'))

  const overlay = readRepo('components/impacto-play/PowerEffectsOverlay.tsx')
  assert.ok(overlay.includes('Tempo Esgotado') && overlay.includes('não é mais possível responder'))
  assert.ok(overlay.includes('export const AnimatedHourglass') && overlay.includes('timeLeft <= 10'), 'HeroTimerBar deve ampliar ampulheta e segundos a partir de 10s')
})

test('Configurações Admin Impacto Play: ajuste percentual de XP e Moedas, eventos, regras e controle de acesso', () => {
  // 1) Papéis administrativos vs docentes/família
  assert.equal(isPlayAdminRole({ perfil: 'Diretor Geral', cargo: 'Diretor Geral', isStaff: true }), true)
  assert.equal(isPlayAdminRole({ perfil: 'Administrador', cargo: 'Administrador', isStaff: true }), true)
  assert.equal(isPlayAdminRole({ perfil: 'Coordenador', cargo: 'Coordenadora', isStaff: true }), true)
  assert.equal(isPlayAdminRole({ perfil: 'Professor', cargo: 'Professor', isStaff: true }), false)
  assert.equal(isPlayAdminRole({ perfil: 'Aluno', cargo: 'Aluno', isStaff: false }), false)
  assert.equal(isPlayAdminRole({ perfil: 'Família', cargo: 'Responsável', isStaff: false }), false)
  assert.equal(isPlayAdminRole({ perfil: 'Diretor Geral', cargo: 'Aluno', isStaff: false }), false)

  // 2) Normalização e clamping seguro de porcentagens
  const clamped = normalizeImpactoPlayConfig({
    xpAdjustPct: 999,
    coinsAdjustPct: -250,
    shopPriceAdjustPct: -99,
    firstLoginCoins: -50,
    soloDailyLimit: 500,
    modes: {
      solo: { xpAdjustPct: 50, coinsAdjustPct: -50 },
    },
    rules: {
      powerAnimationDurationMs: 4500,
    },
  })
  assert.equal(clamped.xpAdjustPct, 400)
  assert.equal(clamped.coinsAdjustPct, -100)
  assert.equal(clamped.shopPriceAdjustPct, -80)
  assert.equal(clamped.firstLoginCoins, 0)
  assert.equal(clamped.soloDailyLimit, 200)
  assert.equal(clamped.modes.solo.xpAdjustPct, 50)
  assert.equal(clamped.modes.solo.coinsAdjustPct, -50)
  assert.equal(clamped.rules.powerAnimationDurationMs, 4500)
  assert.equal(normalizeImpactoPlayConfig({ rules: { powerAnimationDurationMs: 99999 } }).rules.powerAnimationDurationMs, 6000)
  assert.equal(normalizeImpactoPlayConfig({ rules: { powerAnimationDurationMs: 200 } }).rules.powerAnimationDurationMs, 1000)
  assert.equal(createDefaultImpactoPlayConfig().rules.powerAnimationDurationMs, 3000)

  // 3) Multiplicadores em % (diminuir e aumentar) e composição com evento ativo
  const cfg = createDefaultImpactoPlayConfig()
  cfg.xpAdjustPct = 50 // +50% global (1.5x)
  cfg.coinsAdjustPct = -25 // -25% global (0.75x)
  cfg.modes.solo = { xpAdjustPct: 0, coinsAdjustPct: -20 } // 0.75 * 0.8 = 0.60x (-40%)
  cfg.shopPriceAdjustPct = -30 // 30% desconto na loja

  const soloMultNoEvent = getEffectiveRewardMultipliers(cfg, 'solo')
  assert.equal(soloMultNoEvent.xpMultiplier, 1.5)
  assert.equal(soloMultNoEvent.coinsMultiplier, 0.6)
  assert.equal(soloMultNoEvent.xpNetPct, 50)
  assert.equal(soloMultNoEvent.coinsNetPct, -40)

  const soloScaled = calcScaledSoloRewards({ correctCount: 6, totalQuestions: 8, withinDailyCap: true }, cfg)
  // Base 6/8 solo: 65 + 6*22 = 197 XP -> * 1.5 = 295.5 -> 296 XP
  // Base coins: 18 + 6*4 = 42 -> * 0.6 = 25.2 -> 25 moedas
  assert.equal(soloScaled.xpEarned, 296)
  assert.equal(soloScaled.coinsEarned, 25)

  // Pausa total (-100% -> 0x)
  const pausedCfg = createDefaultImpactoPlayConfig()
  pausedCfg.xpAdjustPct = -100
  const pausedMult = getEffectiveRewardMultipliers(pausedCfg, 'duels')
  assert.equal(pausedMult.xpMultiplier, 0)
  assert.equal(applyRewardMultiplier(150, pausedMult.xpMultiplier), 0)

  // Desconto de loja em %
  assert.equal(applyShopPriceMultiplier(200, -30), 140)
  assert.equal(applyShopPriceMultiplier(200, 50), 300)

  // 4) Eventos multiplicadores agendados (ativo / agendado / expirado)
  const now = Date.UTC(2026, 11, 26, 12, 0, 0)
  cfg.event = {
    enabled: true,
    name: 'Maratona 2×',
    xpBonusPct: 100, // dobra (+100%)
    coinsBonusPct: 50,
    startsAt: new Date(now - 3600_000).toISOString(),
    endsAt: new Date(now + 3600_000).toISOString(),
    appliesToModes: ['solo', 'duels'],
  }
  assert.equal(getBoostEventStatus(cfg, now).status, 'active')
  assert.equal(getBoostEventStatus(cfg, now - 7200_000).status, 'scheduled')
  assert.equal(getBoostEventStatus(cfg, now + 7200_000).status, 'expired')

  const soloWithEvent = getEffectiveRewardMultipliers(cfg, 'solo', now)
  assert.equal(soloWithEvent.eventApplied, true)
  assert.equal(soloWithEvent.xpMultiplier, 3) // 1.5 * 2.0 = 3.0x

  const duelScaled = calcScaledDuelRewards('medium', 8, cfg, 'duels', now)
  assert.ok(duelScaled.winXP > 600)
  const preview = buildAdjustedRewardsPreview(cfg, now)
  assert.equal(preview.shop.currentSamplePrice, 140)

  // 5) Governança de poderes para alunos vs staff
  cfg.rules.allowStudentPowers = false
  const blockedStudentPowers = applyRulesToPowerSelection({ powersEnabled: true, allowedPowers: ['shield'] }, cfg, false)
  assert.equal(blockedStudentPowers.powersEnabled, false)
  assert.deepEqual(blockedStudentPowers.allowedPowers, [])
  const staffPowers = applyRulesToPowerSelection({ powersEnabled: true, allowedPowers: ['shield'] }, cfg, true)
  assert.equal(staffPowers.powersEnabled, true)

  // 6) Link e proteção de rotas administrativas
  const sidebar = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.ok(sidebar.includes('/impacto-play/configuracoes'), 'Sidebar do Admin deve conter link /impacto-play/configuracoes')
  assert.ok(sidebar.includes('isPlayAdminRole'), 'Sidebar deve verificar papel admin antes de exibir Configurações')

  const hub = readRepo('app/impacto-play/page.tsx')
  assert.ok(hub.includes('/impacto-play/configuracoes'), 'Hub do Admin deve exibir acesso rápido a Configurações')

  const mw = readRepo('middleware.ts')
  assert.ok(mw.includes("'/impacto-play/configuracoes'"), 'Middleware deve bloquear /impacto-play/configuracoes para alunos/família')
  assert.ok(mw.includes("'/api/impacto-play/admin'"), 'Middleware deve bloquear /api/impacto-play/admin para alunos/família')

  const cfgApi = readRepo('app/api/impacto-play/config/route.ts')
  assert.ok(cfgApi.includes("actor.actorRole !== 'admin'"), 'PUT /api/impacto-play/config deve exigir actorRole admin')

  const playersApi = readRepo('app/api/impacto-play/admin/players/route.ts')
  assert.ok(playersApi.includes("actor.actorRole !== 'admin'"), 'API admin/players deve exigir actorRole admin')
})

test('Histórico Unificado (Todos os Modos): agrega Solo, Duelos 1v1 e Salas, calcula estatísticas e protege anti-cheat no Q&A', () => {
  // 1. Filtra registros sintéticos criados por liveRoomRewards
  assert.equal(
    isSyntheticLiveRoomDuelRow(
      {
        id: 'syn-1',
        mode: 'challenge',
        status: 'completed',
        challenger_answer_data: [],
        challenged_answer_data: [],
      },
      0
    ),
    true
  )
  assert.equal(
    isSyntheticLiveRoomDuelRow(
      {
        id: 'real-1',
        mode: 'challenge',
        status: 'completed',
        challenger_answer_data: [{ questionId: 'q1', isCorrect: true }],
        challenged_answer_data: [{ questionId: 'q1', isCorrect: false }],
      },
      2
    ),
    false
  )

  const soloDuel = {
    id: 'solo-1',
    mode: 'solo',
    challenger_id: 'alu-1',
    challenger_name: 'Cecília',
    theme: 'matematica',
    difficulty: 'medium',
    question_count: 2,
    status: 'completed',
    challenger_score: 2,
    challenger_detailed_score: 330,
    challenger_turn_completed: true,
    challenger_answer_data: [
      { questionId: 'sq1', selectedOptionId: 'a', isCorrect: true, timeUsed: 4, timeMax: 30, pointsEarned: 160, speedBonus: 40, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0, powerUsed: 'dica' },
      { questionId: 'sq2', selectedOptionId: 'b', isCorrect: true, timeUsed: 6, timeMax: 30, pointsEarned: 170, speedBonus: 30, streakBonus: 20, comboMultiplier: 1.1, streakAtAnswer: 1 },
    ],
    created_at: '2026-12-26T08:00:00.000Z',
    completed_at: '2026-12-26T08:02:00.000Z',
  }

  const challengeDuel = {
    id: 'chal-1',
    mode: 'challenge',
    challenger_id: 'alu-1',
    challenger_name: 'Cecília',
    challenged_id: 'alu-2',
    challenged_name: 'João',
    theme: 'ciencias',
    difficulty: 'hard',
    question_count: 2,
    status: 'completed',
    winner_id: 'alu-1',
    challenger_score: 1,
    challenged_score: 0,
    challenger_detailed_score: 185,
    challenged_detailed_score: 0,
    challenger_turn_completed: true,
    challenged_turn_completed: true,
    challenger_answer_data: [
      { questionId: 'cq1', selectedOptionId: 'a', isCorrect: true, timeUsed: 5, timeMax: 30, pointsEarned: 185, speedBonus: 35, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0, powerUsed: 'queima', energyBurnBonus: 25 },
      { questionId: 'cq-swap', selectedOptionId: 'b', isCorrect: false, timeUsed: 12, timeMax: 30, pointsEarned: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 1, shieldActivated: true, powerUsed: 'shield' },
    ],
    challenged_answer_data: [
      { questionId: 'cq1', selectedOptionId: 'b', isCorrect: false, timeUsed: 9, timeMax: 30, pointsEarned: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0 },
      { questionId: 'cq2', selectedOptionId: 'timeout_skip', isCorrect: false, timeUsed: 30, timeMax: 30, pointsEarned: 0, speedBonus: 0, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0 },
    ],
    created_at: '2026-12-26T09:00:00.000Z',
    completed_at: '2026-12-26T09:10:00.000Z',
  }

  const soloItem = buildUnifiedDuelHistoryItem({
    duel: soloDuel,
    actorPlayerId: 'alu-1',
    powerConfig: { powersEnabled: true, allowedPowers: ALL_PLAY_POWER_IDS },
  })
  assert.equal(soloItem.mode, 'solo')
  assert.equal(soloItem.outcome, 'completed')
  assert.equal(soloItem.accuracyPct, 100)
  assert.equal(soloItem.detailedScore, 330)
  assert.equal(soloItem.hasDetailsAvailable, true)

  const chalItem = buildUnifiedDuelHistoryItem({
    duel: challengeDuel,
    actorPlayerId: 'alu-1',
    powerConfig: { powersEnabled: true, allowedPowers: ALL_PLAY_POWER_IDS },
  })
  assert.equal(chalItem.mode, 'challenge')
  assert.equal(chalItem.outcome, 'victory')
  assert.equal(chalItem.opponentName, 'João')
  assert.equal(chalItem.accuracyPct, 50)
  assert.deepEqual(chalItem.powersUsed, ['queima', 'shield'])

  // Sala ao vivo convertida para item unificado
  const roomListItem = buildRoomHistoryListItem({
    room: {
      id: 'rm-1',
      code: '123456',
      mode: 'classroom',
      title: 'Kahoot História',
      theme: 'historia',
      difficulty: 'medium',
      host_player_id: 'prof-1',
      host_name: 'Prof. Ana',
      host_role: 'teacher',
      status: 'finished',
      total_questions: 2,
      time_per_question: 30,
      created_at: '2026-12-26T10:00:00.000Z',
    },
    players: [
      {
        player_id: 'alu-1',
        player_name: 'Cecília',
        score: 2,
        detailed_score: 360,
        streak: 2,
        has_forfeit: false,
        answer_data: [
          { questionId: 'rq1', selectedOptionId: 'a', isCorrect: true, timeUsed: 3, timeMax: 30, pointsEarned: 180, speedBonus: 45, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0 },
          { questionId: 'rq2', selectedOptionId: 'a', isCorrect: true, timeUsed: 4, timeMax: 30, pointsEarned: 180, speedBonus: 40, streakBonus: 20, comboMultiplier: 1.1, streakAtAnswer: 1 },
        ],
      },
      {
        player_id: 'alu-2',
        player_name: 'João',
        score: 1,
        detailed_score: 150,
        streak: 1,
        has_forfeit: false,
        answer_data: [
          { questionId: 'rq1', selectedOptionId: 'a', isCorrect: true, timeUsed: 8, timeMax: 30, pointsEarned: 150, speedBonus: 25, streakBonus: 0, comboMultiplier: 1, streakAtAnswer: 0 },
        ],
      },
    ],
    actorPlayerId: 'alu-1',
    powerConfig: { powersEnabled: true, allowedPowers: CLASSROOM_POWER_IDS },
  })
  const unifiedRoom = buildUnifiedRoomHistoryItem(roomListItem, 'alu-1')
  assert.equal(unifiedRoom.mode, 'classroom')
  assert.equal(unifiedRoom.outcome, 'victory')
  assert.equal(unifiedRoom.myRank, 1)

  const stats = computeUnifiedHistoryStats([unifiedRoom, chalItem, soloItem])
  assert.equal(stats.totalMatches, 3)
  assert.equal(stats.completedMatches, 3)
  assert.equal(stats.winsCount, 2)
  assert.equal(stats.totalQuestionsAnswered, 6)
  assert.equal(stats.totalCorrect, 5)
  assert.equal(stats.overallAccuracyPct, 83)
  assert.equal(stats.bestScore, 360)
  assert.equal(stats.modeBreakdown.solo.count, 1)
  assert.equal(stats.modeBreakdown.challenge.winsCount, 1)
  assert.equal(stats.modeBreakdown.classroom.winsCount, 1)
  assert.equal(stats.themeBreakdown.length, 3)
  assert.equal(stats.recentTrend.length, 3)

  // Anti-cheat: duelo não concluído não expõe gabarito/explicação
  assert.equal(
    buildUnifiedDuelDetail({
      duel: { ...challengeDuel, status: 'active' },
      questions: [],
      actorPlayerId: 'alu-1',
      powerConfig: { powersEnabled: true, allowedPowers: ALL_PLAY_POWER_IDS },
    }),
    null
  )

  // Duelo concluído expõe perguntas, alternativas assinaladas, rival, swap e explicação
  const duelDetail = buildUnifiedDuelDetail({
    duel: challengeDuel,
    questions: [
      {
        id: 'cq1',
        sort_order: 0,
        question_text: 'O que é mitose?',
        options: [
          { id: 'a', text: 'Divisão celular equacional', isCorrect: true },
          { id: 'b', text: 'Respiração celular', isCorrect: false },
        ],
        explanation: 'Mitose gera duas células-filhas idênticas.',
      },
      {
        id: 'cq2',
        sort_order: 1,
        question_text: 'Questão original pulada',
        options: [
          { id: 'a', text: 'Sim', isCorrect: true },
          { id: 'b', text: 'Não', isCorrect: false },
        ],
        explanation: 'Original.',
      },
      {
        id: 'cq-swap',
        sort_order: 2,
        question_text: 'Questão reserva via Swap',
        options: [
          { id: 'a', text: 'Correta reserva', isCorrect: true },
          { id: 'b', text: 'Errada reserva', isCorrect: false },
        ],
        explanation: 'Explicação da reserva.',
      },
    ],
    actorPlayerId: 'alu-1',
    powerConfig: { powersEnabled: true, allowedPowers: ALL_PLAY_POWER_IDS },
  })
  assert.ok(duelDetail)
  assert.equal(duelDetail.questions.length, 3, 'Inclui questão reserva usada via Swap')
  assert.equal(duelDetail.questions[2].isReserveSwap, true)
  assert.equal(duelDetail.questions[0].myAnswer?.selectedOptionId, 'a')
  assert.equal(duelDetail.questions[0].myAnswer?.energyBurnBonus, 25)
  assert.equal(duelDetail.questions[0].opponentAnswer?.selectedOptionId, 'b')
  assert.equal(duelDetail.questions[1].opponentAnswer?.isTimeout, true)
  assert.equal(duelDetail.questions[2].myAnswer?.shieldActivated, true)
})

test('Resiliência de autenticação e carregamento no Ranking (Edge fetch retry + DataProvider isolado para Família)', () => {
  const mw = readRepo('middleware.ts')
  assert.ok(mw.includes('const edgeSupabaseFetch: typeof fetch'), 'Middleware deve usar edgeSupabaseFetch com retry para Supabase Auth')
  assert.ok(mw.includes('global: { fetch: edgeSupabaseFetch }'), 'createServerClient no middleware deve usar edgeSupabaseFetch')

  const playLayout = readRepo('app/impacto-play/layout.tsx')
  assert.ok(
    playLayout.includes('const shouldLoadErpData = Boolean(currentUser) && !isFamilyOrStudent(currentUser)') &&
      playLayout.includes('<DataProvider enabled={shouldLoadErpData}>'),
    'Layout do Impacto Play deve desabilitar DataProvider do ERP para Família/Aluno'
  )

  const rankingPage = readRepo('app/impacto-play/ranking/page.tsx')
  assert.ok(
    rankingPage.includes('{(initialLoading || refreshing) && !data ? ('),
    'Ranking deve exibir skeleton enquanto tenta recarregar após erro inicial'
  )
})

test('Modo Jogar com o Aluno (Visão Família -> Visão Completa do Aluno)', () => {
  assert.equal(GUARDIAN_PLAY_COOKIE, 'impacto_play_guardian_play_aluno')
  assert.equal(parseCookieValue(null, GUARDIAN_PLAY_COOKIE), null)
  assert.equal(
    parseCookieValue(`foo=bar; ${GUARDIAN_PLAY_COOKIE}=4697; baz=1`, GUARDIAN_PLAY_COOKIE),
    '4697'
  )
  assert.equal(
    parseCookieValue(`${GUARDIAN_PLAY_COOKIE}=alu%204697`, GUARDIAN_PLAY_COOKIE),
    'alu 4697'
  )
  assert.equal(parseCookieValue('other=123', GUARDIAN_PLAY_COOKIE), null)

  const serverAuth = readRepo('lib/impacto-play/serverAuth.ts')
  assert.ok(serverAuth.includes('isGuardianPlayMode'), 'serverAuth deve expor isGuardianPlayMode')
  assert.ok(serverAuth.includes('isGuardianUser'), 'serverAuth deve expor isGuardianUser')
  assert.ok(
    serverAuth.includes('cfg.rules.guardianAccessEnabled'),
    'serverAuth deve respeitar guardianAccessEnabled antes de liberar modo jogar'
  )

  const guardianRoute = readRepo('app/api/impacto-play/guardian-mode/route.ts')
  assert.ok(guardianRoute.includes('allowedAlunoIds.includes'), 'API deve validar que alunoId pertence à família')
  assert.ok(guardianRoute.includes('httpOnly: true'), 'Cookie de modo aluno deve ser HttpOnly')

  const hubPage = readRepo('app/impacto-play/page.tsx')
  assert.ok(hubPage.includes('Jogar com o aluno'), 'Hub da família deve exibir botão Jogar com o aluno')

  const sidebar = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  assert.ok(sidebar.includes('Voltar à Visão Família'), 'Sidebar deve permitir voltar à Visão Família')
  assert.ok(sidebar.includes('Jogar com o aluno'), 'Sidebar deve oferecer atalho para Jogar com o aluno')
})

test('Celebração Cinematográfica em Tela Cheia para Resgate de Missões e Desbloqueio de Conquistas', () => {
  const cinematic = readRepo('components/impacto-play/RewardAchievementCinematic.tsx')
  assert.ok(cinematic.includes('useReducedMotion'), 'Celebração deve respeitar prefers-reduced-motion')
  assert.ok(cinematic.includes('Recompensa Resgatada!'), 'Celebração deve exibir estágio de resgate de missão')
  assert.ok(cinematic.includes('Conquista Desbloqueada!'), 'Celebração deve exibir estágio de conquista única')
  assert.ok(cinematic.includes('Nova Coleção de Troféus!'), 'Celebração deve organizar múltiplas conquistas em grade')

  const missionsApi = readRepo('app/api/impacto-play/missions/route.ts')
  assert.ok(missionsApi.includes('newlyUnlockedAchievementDetails'), 'API de missões deve retornar detalhes de conquistas desbloqueadas')
  assert.ok(missionsApi.includes('leveledUp'), 'API de missões deve informar level up no resgate')

  const missoesPage = readRepo('app/impacto-play/missoes/page.tsx')
  assert.ok(missoesPage.includes('RewardAchievementCinematic'), 'Página de Missões deve renderizar celebração em tela cheia')

  const hubPage = readRepo('app/impacto-play/page.tsx')
  assert.ok(hubPage.includes('RewardAchievementCinematic'), 'Hub Impacto Play deve renderizar celebração em tela cheia')
})

test('Gestão Administrativa Completa da Loja de Capivaras em Configurações (CRUD, Lote, Seed e UI)', () => {
  assert.ok(BUILTIN_PLAY_SHOP_ASSETS.length >= PLAY_AVATAR_CATALOG_SEEDS.length)
  for (const asset of BUILTIN_PLAY_SHOP_ASSETS) {
    const diskPath = path.join(process.cwd(), 'public', asset.url.replace(/^\//, ''))
    assert.ok(fs.existsSync(diskPath), `Asset embutido ausente no disco: ${asset.url}`)
  }

  const seedModule = readRepo('lib/impacto-play/avatarCatalogSeed.ts')
  assert.ok(seedModule.includes('IMPACTO_PLAY_SHOP_SEED_STATE_KEY'), 'Seed deve persistir lista de itens padrão excluídos')
  assert.ok(seedModule.includes('markSeedItemsDeleted'), 'Seed deve exportar markSeedItemsDeleted')
  assert.ok(seedModule.includes('restoreDefaultShopCatalog'), 'Seed deve exportar restoreDefaultShopCatalog')

  const shopApi = readRepo('app/api/impacto-play/admin/shop/route.ts')
  assert.ok(shopApi.includes("actor.actorRole !== 'admin'"), 'API da loja admin deve restringir acesso a administradores')
  assert.ok(shopApi.includes('export async function GET'), 'API deve expor GET')
  assert.ok(shopApi.includes('export async function POST'), 'API deve expor POST')
  assert.ok(shopApi.includes('export async function PATCH'), 'API deve expor PATCH')
  assert.ok(shopApi.includes('export async function DELETE'), 'API deve expor DELETE')
  assert.ok(shopApi.includes('cleanupProfilesAfterAssetDelete'), 'Exclusão deve limpar referências equipadas nos perfis')
  assert.ok(shopApi.includes('syncProfilesOnAssetUrlChange'), 'Edição de imagem deve sincronizar perfis equipados')
  assert.ok(shopApi.includes('invalidateStaticPlayCatalogsCache'), 'Mutações devem invalidar cache de catálogo')

  const configPage = readRepo('app/impacto-play/configuracoes/page.tsx')
  assert.ok(configPage.includes("id: 'shop'"), 'Página de Configurações deve incluir aba da Loja de Capivaras')
  assert.ok(configPage.includes('<ShopManagementTab'), 'Página de Configurações deve renderizar ShopManagementTab')

  const shopTab = readRepo('components/impacto-play/admin/ShopManagementTab.tsx')
  assert.ok(shopTab.includes('ShopItemFormDialog'), 'Tab da loja deve integrar modal de criação/edição')
  assert.ok(shopTab.includes('handleSaveInlinePrice'), 'Tab da loja deve permitir edição rápida de preço inline')
  assert.ok(shopTab.includes('handleBulkOperation'), 'Tab da loja deve suportar ações em lote')
  assert.ok(shopTab.includes('handleHideInsteadOfDelete'), 'Confirmação de exclusão deve oferecer opção segura de ocultar')

  const shopDialog = readRepo('components/impacto-play/admin/ShopItemFormDialog.tsx')
  assert.ok(shopDialog.includes('uploadFileToSupabase'), 'Modal de item deve suportar upload de imagem customizada')
  assert.ok(shopDialog.includes('AvatarComposer'), 'Modal de item deve exibir pré-visualização na Capivara')
})

test('Reset Completo do Estudante (Zerar todos os dados e reiniciar do 0)', () => {
  const playersApi = readRepo('app/api/impacto-play/admin/players/route.ts')
  assert.ok(playersApi.includes("action === 'reset_player'"), 'API admin/players deve suportar action reset_player')
  assert.ok(playersApi.includes("profile.role !== 'student'"), 'Reset deve proteger perfis não-estudante')
  assert.ok(playersApi.includes("play_student_question_history"), 'Reset deve apagar histórico de questões do aluno')
  assert.ok(playersApi.includes("play_student_avatars"), 'Reset deve apagar itens comprados e re-vincular iniciais')
  assert.ok(playersApi.includes("play_student_missions"), 'Reset deve apagar progresso de missões')
  assert.ok(playersApi.includes("play_student_achievements"), 'Reset deve apagar conquistas desbloqueadas')
  assert.ok(playersApi.includes("play_live_players"), 'Reset deve remover participações em salas ao vivo')
  assert.ok(playersApi.includes("play_duels"), 'Reset deve apagar histórico de partidas solo e duelos')
  assert.ok(playersApi.includes("action: 'reset_player'"), 'Reset deve registrar entrada na auditoria administrativa')

  const playersTab = readRepo('components/impacto-play/admin/PlayersManagementTab.tsx')
  assert.ok(playersTab.includes('Zerar Tudo (Reiniciar do 0)'), 'Modal de ajuste deve exibir ação Zerar Tudo')
  assert.ok(playersTab.includes('grantStarterCoins'), 'Diálogo de confirmação deve permitir escolher entre 0 moedas ou moedas iniciais')
  assert.ok(playersTab.includes('resetConfirmChecked'), 'Diálogo de confirmação deve exigir confirmação explícita antes de zerar')
})

test('Visão Docente & Admin: permite Entrar por PIN (somente visualização), bloqueia criação de salas/duelos/perfil/XP/moedas/medalhas e habilita Histórico das Salas', () => {
  const sidebar = readRepo('components/impacto-play/SidebarImpactoPlay.tsx')
  const staffNavSection = sidebar.slice(sidebar.indexOf(': isStaff'), sidebar.indexOf(": [\n          { label: 'Início Arena'"))
  assert.ok(
    staffNavSection.includes("href: '/impacto-play/arena'") && staffNavSection.includes('Entrar por PIN'),
    'Sidebar docente deve exibir Entrar por PIN'
  )
  assert.ok(
    staffNavSection.includes("href: '/impacto-play/historico'") && staffNavSection.includes('Histórico das Salas'),
    'Sidebar docente deve exibir link para Histórico das Salas'
  )

  const serverAuth = readRepo('lib/impacto-play/serverAuth.ts')
  assert.ok(serverAuth.includes('if (actor.isStaff)'), 'ensurePlayProfile deve bloquear criação de perfil para staff')
  assert.ok(serverAuth.includes("profile.role !== 'student'"), 'awardPlayProgress deve conceder progresso apenas a estudantes')

  const meApi = readRepo('app/api/impacto-play/me/route.ts')
  assert.ok(meApi.includes('if (actor.isStaff)') && meApi.includes('profile: null'), '/me deve retornar profile: null para docentes e admins')

  for (const apiPath of [
    'app/api/impacto-play/solo/start/route.ts',
    'app/api/impacto-play/solo/answer/route.ts',
    'app/api/impacto-play/duels/route.ts',
    'app/api/impacto-play/duels/[duelId]/route.ts',
    'app/api/impacto-play/avatar/route.ts',
    'app/api/impacto-play/missions/route.ts',
  ]) {
    const src = readRepo(apiPath)
    assert.ok(src.includes('actor.isStaff'), `${apiPath} deve bloquear ações de jogador para docentes/admins`)
  }

  const roomsJoinApi = readRepo('app/api/impacto-play/rooms/join/route.ts')
  assert.ok(roomsJoinApi.includes('isStaffObserver: true'), 'rooms/join deve permitir staff entrar como observador sem perfil de jogador')

  const roomsApi = readRepo('app/api/impacto-play/rooms/route.ts')
  assert.ok(roomsApi.includes("if (mode !== 'classroom' && actor.isStaff)"), 'rooms POST deve bloquear criação de salas 1v1/2v2 para staff')

  const arenaPage = readRepo('app/impacto-play/arena/page.tsx')
  assert.ok(arenaPage.includes('<ArenaPinPortal'), 'Arena deve exibir Teletransporte por PIN para docentes/admins')
  assert.ok(arenaPage.includes('{isStaff ? ('), 'Arena deve ocultar criação de salas 1v1/2v2 e Treino Solo para docentes/admins')

  const arenaHero = readRepo('components/impacto-play/arena/ArenaHeroBanner.tsx')
  assert.ok(arenaHero.includes('const profile = isStaff ? null : me?.profile'), 'ArenaHeroBanner não deve exibir perfil/medalha/nível para docentes/admins')
  assert.ok(!arenaHero.includes('Abrir Estúdio Kahoot'), 'ArenaHeroBanner não deve exibir botão de criar sala na página Entrar por PIN')

  const mw = readRepo('middleware.ts')
  assert.ok(mw.includes("'/impacto-play/solo'") && mw.includes("'/impacto-play/missoes'"), 'Middleware deve redirecionar staff fora das rotas de jogador')

  const historyApi = readRepo('app/api/impacto-play/history/route.ts')
  assert.ok(historyApi.includes("actor.isStaff && scopeParam !== 'mine'"), 'Histórico unificado deve liberar todas as salas para docentes e admins')
  assert.equal(historyApi.includes(".eq('mode', 'classroom')"), false, 'Histórico da escola deve incluir todos os modos de sala (Turma, 1v1, 2v2)')

  const unifiedHistoryPanel = readRepo('components/impacto-play/history/UnifiedHistoryPanel.tsx')
  assert.ok(unifiedHistoryPanel.includes('Todas da Escola') && unifiedHistoryPanel.includes('{isStaff && ('), 'Histórico das Salas deve oferecer Todas da Escola / Criadas por Mim para docentes e admins')
})

test('Estúdio do Professor: agrupa turmas por ano letivo e ordena séries sem colisão de nomes homônimos', () => {
  const sampleTurmas = [
    { id: 't-2026-em1', nome: '1ª SÉRIE - ENSINO MÉDIO', serie: '1ª Série', turno: 'Matutino', ano: 2026 },
    { id: 't-2027-1a', nome: '1º ANO A - MATUTINO', serie: '1º Ano', turno: 'Matutino', ano: 2027 },
    { id: 't-2026-1b', nome: '1º ANO B - VESPERTINO', serie: '1º Ano', turno: 'Vespertino', dados: { anoLetivo: '2026' } },
    { id: 't-2027-em1', nome: '1ª SÉRIE - ENSINO MÉDIO', serie: '1ª Série', turno: 'Matutino', ano: 2027 },
    { id: 't-2026-1a', nome: '1º ANO A - MATUTINO', serie: '1º Ano', turno: 'Matutino', ano: 2026 },
    { id: 't-sem-ano', nome: 'TURMA EXTRA', serie: '', turno: '' },
  ]

  const sorted = sortAndNormalizeTurmasByAnoLetivo(sampleTurmas)
  assert.equal(sorted.length, 6)
  assert.equal(sorted[0].anoLetivo, '2027')
  assert.equal(sorted[0].nome, '1º ANO A - MATUTINO')
  assert.equal(sorted[1].nome, '1ª SÉRIE - ENSINO MÉDIO')

  const groups = groupTurmasByAnoLetivo(sampleTurmas)
  assert.deepEqual(
    groups.map(g => g.label),
    ['Ano Letivo 2027', 'Ano Letivo 2026', 'Sem Ano Letivo']
  )
  assert.deepEqual(
    groups[0].turmas.map(t => t.id),
    ['t-2027-1a', 't-2027-em1']
  )
  assert.deepEqual(
    groups[1].turmas.map(t => t.id),
    ['t-2026-1a', 't-2026-1b', 't-2026-em1']
  )
  assert.deepEqual(
    groups[2].turmas.map(t => t.id),
    ['t-sem-ano']
  )

  const colliding = sortAndNormalizeTurmasByAnoLetivo([
    { nome: 'NÍVEL 5 - VESPERTINO', serie: 'Nível 5', ano: 2026 },
    { nome: 'NÍVEL 5 - VESPERTINO', serie: 'Nível 5', ano: 2027 },
    { nome: 'NÍVEL 5 - VESPERTINO', serie: 'Nível 5', ano: 2027 },
  ])
  assert.equal(new Set(colliding.map(t => t.id)).size, 3, 'IDs gerados devem ser sempre únicos mesmo sem id explícito')

  const importRoute = readRepo('app/api/impacto-play/questions/import-simulados/route.ts')
  assert.ok(
    importRoute.includes("select('id, nome, codigo, ano, serie, turno, dados')"),
    'API import-simulados deve buscar ano e dados das turmas'
  )
  assert.ok(
    importRoute.includes('sortAndNormalizeTurmasByAnoLetivo'),
    'API import-simulados deve normalizar e ordenar turmas por ano letivo'
  )

  const formControls = readRepo('components/impacto-play/PlayFormControls.tsx')
  assert.ok(
    formControls.includes('Select.Group') && formControls.includes('Select.Label'),
    'PlaySelect deve renderizar grupos com Select.Group e Select.Label'
  )

  const profPage = readRepo('app/impacto-play/professor/page.tsx')
  assert.ok(
    profPage.includes('groupTurmasByAnoLetivo'),
    'Estúdio do Professor deve agrupar turmas por ano letivo no seletor'
  )
})

test('Duelos 1v1: opção de equilibrar perguntas pela turma dos alunos ajusta nível quando ativo e preserva turma do desafiante quando desativado', () => {
  // 1. Equilibrar ativado entre séries diferentes (8º Ano desafia 6º Ano -> equilibra para 6º Ano)
  const balancedCrossGrade = resolveDuelQuestionBalancing({
    autoBalance: true,
    challenger: { serie: '8º Ano', turma: '8º ANO A - MATUTINO' },
    challenged: { serie: '6º Ano', turma: '6º ANO A - MATUTINO' },
  })
  assert.equal(balancedCrossGrade.autoBalance, true)
  assert.equal(balancedCrossGrade.resolvedGrade, '6º Ano')
  assert.equal(balancedCrossGrade.resolvedTurma, '6º ANO A - MATUTINO')
  assert.equal(balancedCrossGrade.balancedGradeLabel, '6º Ano')
  assert.equal(balancedCrossGrade.hasGradeDifference, true)

  // 2. Equilibrar ativado entre Ensino Médio e Fundamental (2ª Série EM vs 9º Ano -> equilibra para 9º Ano)
  const balancedEmVsEf = resolveDuelQuestionBalancing({
    autoBalance: true,
    challenger: { serie: '2ª Série', turma: '2ª SÉRIE EM - MATUTINO' },
    challenged: { serie: '9º Ano', turma: '9º ANO B - VESPERTINO' },
  })
  assert.equal(balancedEmVsEf.resolvedGrade, '9º Ano')
  assert.equal(balancedEmVsEf.balancedGradeLabel, '9º Ano')
  assert.equal(balancedEmVsEf.hasGradeDifference, true)

  // 3. Equilibrar desativado (8º Ano desafia 6º Ano -> mantém nível do desafiante 8º Ano)
  const unBalanced = resolveDuelQuestionBalancing({
    autoBalance: false,
    challenger: { serie: '8º Ano', turma: '8º ANO A - MATUTINO' },
    challenged: { serie: '6º Ano', turma: '6º ANO A - MATUTINO' },
  })
  assert.equal(unBalanced.autoBalance, false)
  assert.equal(unBalanced.resolvedGrade, '8º Ano')
  assert.equal(unBalanced.resolvedTurma, '8º ANO A - MATUTINO')
  assert.equal(unBalanced.balancedGradeLabel, null)
  assert.equal(unBalanced.hasGradeDifference, true)

  // 4. Mesma série em turmas diferentes
  const sameGradeDiffTurma = resolveDuelQuestionBalancing({
    autoBalance: true,
    challenger: { serie: '6º Ano', turma: '6º ANO A - MATUTINO' },
    challenged: { serie: '6º Ano', turma: '6º ANO B - VESPERTINO' },
  })
  assert.equal(sameGradeDiffTurma.resolvedGrade, '6º Ano')
  assert.equal(sameGradeDiffTurma.hasGradeDifference, false)

  // 5. UI e API conectados
  const duelsPage = readRepo('app/impacto-play/duelos/page.tsx')
  assert.ok(duelsPage.includes('Equilibrar pela turma'), 'Modal de duelo deve exibir opção de equilibrar pela turma')
  assert.ok(duelsPage.includes('autoBalance'), 'Modal de duelo deve enviar autoBalance ao criar desafio')

  const duelsApi = readRepo('app/api/impacto-play/duels/route.ts')
  assert.ok(duelsApi.includes('resolveDuelQuestionBalancing'), 'API de duelos deve resolver balanceamento por turma')
  assert.ok(duelsApi.includes('saveDuelBalanceConfig'), 'API de duelos deve persistir configuração de balanceamento')
  assert.ok(duelsApi.includes('loadDuelBalanceConfigsBatch'), 'API de duelos deve carregar status de balanceamento')
})

test('Arena Kahoot: exibe e permite apenas poderes ativos nas configurações', () => {
  // 1. Pool da Arena Kahoot respeita exatamente os poderes ativos (ignorando swap, exclusivo de 1v1/2v2/solo)
  assert.deepEqual(
    getConfiguredPowerPoolForMode(['shield', 'dica', 'swap', 'freeze'], 'classroom'),
    ['shield', 'dica', 'freeze']
  )
  assert.deepEqual(getConfiguredPowerPoolForMode([], 'classroom'), [])
  assert.deepEqual(getConfiguredPowerPoolForMode(null, 'classroom'), CLASSROOM_POWER_IDS)

  // 2. applyRulesToPowerSelection filtra poderes desativados nas configurações mesmo para staff
  const cfg = createDefaultImpactoPlayConfig()
  cfg.rules.allowedPowers = ['shield', 'dica']
  const filteredForStaff = applyRulesToPowerSelection(
    { powersEnabled: true, allowedPowers: ['shield', 'turbo', 'dica'] },
    cfg,
    true
  )
  assert.equal(filteredForStaff.powersEnabled, true)
  assert.deepEqual(filteredForStaff.allowedPowers, ['shield', 'dica'])

  cfg.rules.allowedPowers = []
  const emptyForStaff = applyRulesToPowerSelection(
    { powersEnabled: true, allowedPowers: ['shield'] },
    cfg,
    true
  )
  assert.equal(emptyForStaff.powersEnabled, false)
  assert.deepEqual(emptyForStaff.allowedPowers, [])

  // 3. Estúdio do Professor e Arena Kahoot Rápida filtram poderes pelas configurações
  const profPage = readRepo('app/impacto-play/professor/page.tsx')
  assert.ok(profPage.includes('getConfiguredPowerPoolForMode'), 'Estúdio do Professor deve filtrar poderes pelas configurações')
  assert.ok(profPage.includes('availablePowers={availableClassroomPowers}'), 'PowerConfigSelector do Estúdio deve usar pool filtrado')

  const hubTeacher = readRepo('components/impacto-play/hub/TeacherDashboardHub.tsx')
  assert.ok(hubTeacher.includes('getConfiguredPowerPoolForMode'), 'Hub Docente deve filtrar poderes para Sala Rápida')

  const quickDialog = readRepo('components/impacto-play/hub/QuickKahootDialog.tsx')
  assert.ok(quickDialog.includes('effectiveAvailablePowers'), 'QuickKahootDialog deve usar poderes ativos das configurações')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  PASSIVE_POWER_EFFECT_BOUNDS,
  POWER_EFFECT_BOUNDS,
  createDefaultPassivePowerEffects,
  createDefaultPowerEffects,
  getActivePowerDynamicCopy,
  getPassivePowerDynamicCopy,
  normalizePassivePowerEffects,
  normalizePowerEffects,
} from '../lib/impacto-play/powerEffects.ts'
import {
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'
import {
  buildQuestionScoreBreakdown,
  calcQuestionScore,
} from '../lib/impacto-play/scoring.ts'
import {
  activateTimeBomb,
  advanceTimeBombOnAnswer,
  createInitialTimeBombState,
  normalizeTimeBombState,
} from '../lib/impacto-play/timeBomb.ts'
import {
  applyMidasCoinBonus,
  applyPowerActivationToPassiveState,
  createInitialPassiveMatchState,
  evaluateAnswerPassives,
  evaluateWrongAnswerRetryPassives,
  getCronosExtraMs,
  getCronosTimePerQuestion,
  getEffectiveActivePowerCost,
  getZeroAbsolutoFreezeSeconds,
  normalizePassiveMatchState,
  shouldTriggerHorusOnQuestion,
} from '../lib/impacto-play/passivePowers.ts'
import { isRoomQuestionTimeExpiredServer } from '../lib/impacto-play/roomTiming.ts'
import { computeSafeEliminateOptionIds } from '../lib/impacto-play/simuladosImporter.ts'

function readSrc(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('playConfig normaliza powerEffects e passivePowerEffects com limites seguros e expõe no resumo público', () => {
  const def = createDefaultImpactoPlayConfig()
  assert.deepEqual(def.rules.powerEffects, createDefaultPowerEffects())
  assert.deepEqual(def.rules.passivePowerEffects, createDefaultPassivePowerEffects())

  const custom = normalizeImpactoPlayConfig({
    rules: {
      powerEffects: {
        bombaRelogioPoints: 100,
        bombaRelogioTarget: 4,
        freezeSeconds: 15,
        supernovaBonusPct: 40,
        duplaEscolhaPct: 75,
        reflexoPoints: 80,
        apostaMaximaBonusPct: 200,
        turboHits: 5,
        eliminateCount: 1,
      },
      passivePowerEffects: {
        zeusStreakTarget: 4,
        dragaoAncestralBonusPct: 10,
        midasBonusPct: 15,
        bigBangBonusPoints: 500,
        zeroAbsolutoSeconds: 8,
      },
    },
  })

  assert.equal(custom.rules.powerEffects.bombaRelogioPoints, 100)
  assert.equal(custom.rules.powerEffects.bombaRelogioTarget, 4)
  assert.equal(custom.rules.passivePowerEffects.zeusStreakTarget, 4)
  assert.equal(custom.rules.passivePowerEffects.dragaoAncestralBonusPct, 10)
  assert.equal(custom.rules.passivePowerEffects.bigBangBonusPoints, 500)

  const summary = buildPublicPlayConfigSummary(custom, false)
  assert.equal(summary.rules.powerEffects.bombaRelogioPoints, 100)
  assert.equal(summary.rules.passivePowerEffects.zeusStreakTarget, 4)

  // Clamping out-of-range values
  const clamped = normalizeImpactoPlayConfig({
    rules: {
      powerEffects: {
        bombaRelogioPoints: 99999,
        freezeSeconds: 0,
        eliminateCount: 10,
      },
      passivePowerEffects: {
        zeusStreakTarget: 0,
        dragaoAncestralBonusPct: 999,
      },
    },
  })
  assert.equal(clamped.rules.powerEffects.bombaRelogioPoints, POWER_EFFECT_BOUNDS.bombaRelogioPoints.max)
  assert.equal(clamped.rules.powerEffects.freezeSeconds, POWER_EFFECT_BOUNDS.freezeSeconds.min)
  assert.equal(clamped.rules.powerEffects.eliminateCount, POWER_EFFECT_BOUNDS.eliminateCount.max)
  assert.equal(
    clamped.rules.passivePowerEffects.zeusStreakTarget,
    PASSIVE_POWER_EFFECT_BOUNDS.zeusStreakTarget.min
  )
  assert.equal(
    clamped.rules.passivePowerEffects.dragaoAncestralBonusPct,
    PASSIVE_POWER_EFFECT_BOUNDS.dragaoAncestralBonusPct.max
  )
})

test('Poderes ativos editáveis: Bomba Relógio (100 pts / 4 acertos), Dupla Escolha, Reflexo, Supernova, Aposta Máxima, Congelar e 50/50', () => {
  // Bomba Relógio configurada para 4 acertos seguidos e +100 pts
  const customBombCfg = { bombaRelogioTarget: 4, bombaRelogioPoints: 100 }
  let bomb = createInitialTimeBombState(customBombCfg)
  assert.equal(bomb.target, 4)
  assert.equal(bomb.bonusPoints, 100)

  // Com apenas 3 questões restantes não pode armar quando target = 4
  assert.equal(
    activateTimeBomb({ state: bomb, remainingQuestions: 3, ...customBombCfg }).ok,
    false
  )
  const armed = activateTimeBomb({ state: bomb, remainingQuestions: 4, ...customBombCfg })
  assert.equal(armed.ok, true)
  if (!armed.ok) return
  bomb = armed.nextState

  for (let i = 1; i <= 3; i++) {
    const step = advanceTimeBombOnAnswer({ state: bomb, isCorrect: true, wasSkipped: false })
    assert.equal(step.justDetonated, false)
    assert.equal(step.bonusAwarded, 0)
    assert.equal(step.nextState.hits, i)
    bomb = step.nextState
  }
  const detonated = advanceTimeBombOnAnswer({ state: bomb, isCorrect: true, wasSkipped: false })
  assert.equal(detonated.justDetonated, true)
  assert.equal(detonated.bonusAwarded, 100)
  assert.equal(detonated.nextState.status, 'detonated')

  // Idle state syncs with updated config; active state preserves match snapshot
  const idleSynced = normalizeTimeBombState(
    { status: 'idle', hits: 0, target: 3, bonusPoints: 300 },
    customBombCfg
  )
  assert.equal(idleSynced.target, 4)
  assert.equal(idleSynced.bonusPoints, 100)

  // Reflexo (+80 pts), Supernova (+50%), Dupla Escolha (80%)
  const customEffects = normalizePowerEffects({
    reflexoPoints: 80,
    supernovaBonusPct: 50,
    duplaEscolhaPct: 80,
    apostaMaximaBonusPct: 200,
  })
  // 100 base + 80 reflexo = 180; * 1.5 supernova = 270; * 80% dupla = 216
  const score = calcQuestionScore({
    isCorrect: true,
    timeUsed: 25,
    timeMax: 30,
    streakBefore: 0,
    lightningReflexActive: true,
    burnBonusPct: customEffects.supernovaBonusPct,
    doubleChoiceActive: true,
    powerEffects: customEffects,
  })
  assert.equal(score.speedBonus, 80)
  assert.equal(score.points, 216)

  const breakdown = buildQuestionScoreBreakdown({
    pointsEarned: 216 + 100,
    speedBonus: 80,
    streakBonus: 0,
    comboMultiplier: 1,
    burnBonusPct: 50,
    doubleChoiceActive: true,
    doubleChoicePct: 80,
    bombaRelogioBonusPoints: 100,
  })
  assert.equal(breakdown?.doubleChoicePct, 80)
  assert.match(breakdown?.formulaText || '', /80% Dupla Escolha/)
  assert.match(breakdown?.formulaText || '', /100 Bomba Relógio/)

  // Aposta Máxima configurada para +200% (3×)
  const maxBet3x = calcQuestionScore({
    isCorrect: true,
    timeUsed: 25,
    timeMax: 30,
    streakBefore: 0,
    maxBetActive: true,
    powerEffects: customEffects,
  })
  assert.equal(maxBet3x.points, 300)

  // Congelar customizado (+15s => 30s extras no servidor)
  const startedAt = new Date(2_000_000).toISOString()
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: 2_000_000 + 62_000,
      freezeUsed: true,
      freezeExtraMs: 30_000,
    }),
    false
  )

  // 50/50 configurável para 1 ou 3 alternativas
  const opts = [
    { id: 'a', isCorrect: true },
    { id: 'b', isCorrect: false },
    { id: 'c', isCorrect: false },
    { id: 'd', isCorrect: false },
  ]
  assert.equal(computeSafeEliminateOptionIds(opts, [], 1).length, 1)
  assert.equal(computeSafeEliminateOptionIds(opts, [], 3).length, 2) // preserva 1 errada + correta
})

test('Poderes passivos editáveis: Zeus (4 acertos), Dragão Ancestral (10%) e demais passivos', () => {
  const passiveEffects = normalizePassivePowerEffects({
    zeusStreakTarget: 4,
    dragaoAncestralBonusPct: 10,
    poseidonCorrectTarget: 2,
    fenixWrongStreakTarget: 3,
    cronosTimeBonusPct: 50,
    midasBonusPct: 10,
    horusIntervalQuestions: 2,
    thorCorrectTarget: 2,
    thorEnergyGain: 3,
    aquilesBonusPct: 35,
    entidadeQuanticaChancePct: 50,
    bigBangMinAccuracyPct: 60,
    bigBangEnergyGain: 2,
    bigBangBonusPoints: 500,
    zeroAbsolutoSeconds: 8,
    krakenCorrectTarget: 2,
    krakenDiscountCharges: 4,
    krakenDiscountEnergy: 2,
    merlinDistinctPowersTarget: 2,
    tesouroPirataTarget: 5,
  })

  // Dragão Ancestral: +10% (em vez de +30%)
  const dragao = evaluateAnswerPassives({
    state: createInitialPassiveMatchState(),
    activePassives: ['dragao_ancestral'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 5,
    maxEnergy: 5,
    totalQuestions: 8,
    passiveEffects,
  })
  assert.equal(dragao.passivePctBonusTotal, 10)
  assert.equal(dragao.finalPoints, 110)

  // Zeus: 3 acertos ainda NÃO ativa; 4º acerto ativa!
  let zState = createInitialPassiveMatchState()
  for (let i = 1; i <= 3; i++) {
    zState = evaluateAnswerPassives({
      state: zState,
      activePassives: ['zeus'],
      isCorrect: true,
      wasSkipped: false,
      basePoints: 100,
      energyBefore: 1,
      maxEnergy: 5,
      totalQuestions: 8,
      passiveEffects,
    }).nextState
    assert.equal(zState.zeusFreeCharges, 0)
  }
  const z4 = evaluateAnswerPassives({
    state: zState,
    activePassives: ['zeus'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 2,
    maxEnergy: 5,
    totalQuestions: 8,
    passiveEffects,
  })
  assert.equal(z4.nextState.zeusFreeCharges, 1)

  // Cronos +50%, Zero Absoluto 8s, Hórus a cada 2 questões
  assert.equal(getCronosTimePerQuestion(30, ['cronos'], passiveEffects), 45)
  assert.equal(getCronosExtraMs(30, ['cronos'], passiveEffects), 15_000)
  assert.equal(getZeroAbsolutoFreezeSeconds(['zero_absoluto'], passiveEffects), 8)
  assert.equal(shouldTriggerHorusOnQuestion(2, ['horus'], passiveEffects), true)
  assert.equal(shouldTriggerHorusOnQuestion(3, ['horus'], passiveEffects), false)

  // Midas +10% moedas
  assert.deepEqual(applyMidasCoinBonus(100, ['midas'], passiveEffects), {
    finalCoins: 110,
    midasBonusCoins: 10,
  })

  // Fênix Passiva com 3 erros consecutivos
  let fState = createInitialPassiveMatchState()
  fState = evaluateAnswerPassives({
    state: fState,
    activePassives: ['fenix_passiva'],
    isCorrect: false,
    wasSkipped: false,
    basePoints: 0,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 8,
    passiveEffects,
  }).nextState
  // 2º erro ainda não dispara quando target = 3
  assert.equal(
    evaluateWrongAnswerRetryPassives({
      state: fState,
      activePassives: ['fenix_passiva'],
      secondChanceArmed: false,
      wasSkipped: false,
      remainingWrongOptionsCount: 2,
      passiveEffects,
    }).shouldRetry,
    false
  )
  fState = evaluateAnswerPassives({
    state: fState,
    activePassives: ['fenix_passiva'],
    isCorrect: false,
    wasSkipped: false,
    basePoints: 0,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 8,
    passiveEffects,
  }).nextState
  assert.equal(
    evaluateWrongAnswerRetryPassives({
      state: fState,
      activePassives: ['fenix_passiva'],
      secondChanceArmed: false,
      wasSkipped: false,
      remainingWrongOptionsCount: 2,
      passiveEffects,
    }).shouldRetry,
    true
  )

  // Kraken (-2⚡ por 4 poderes a cada 2 acertos) + Thor (+3⚡ a cada 2 acertos) + Big Bang (60% = +2⚡ e +500 pts)
  let comboState = createInitialPassiveMatchState()
  for (let i = 1; i <= 2; i++) {
    const r = evaluateAnswerPassives({
      state: comboState,
      activePassives: ['kraken', 'thor', 'poseidon'],
      isCorrect: true,
      wasSkipped: false,
      basePoints: 100,
      energyBefore: 0,
      maxEnergy: 5,
      totalQuestions: 5,
      allowedActivePowers: ['shield', 'freeze', 'eliminate'],
      passiveEffects,
      rng: () => 0.2,
    })
    comboState = r.nextState
    if (i === 2) {
      assert.equal(r.energyBonusFromPassives, 3)
      assert.equal(r.forceMaxEnergy, false) // 3 < maxEnergy 5
      assert.equal(comboState.krakenDiscountCharges, 4)
      assert.equal(comboState.grantedFreePowers.length, 1)
    }
  }
  assert.equal(
    getEffectiveActivePowerCost({ powerId: 'eliminate', state: comboState, passiveEffects }).cost,
    1 // base 3 - 2 = 1
  )

  // Big Bang na metade de 5Q (=3Q) com 2/3 = 66.7% (>= 60%)
  const bbStep = evaluateAnswerPassives({
    state: { ...createInitialPassiveMatchState(), answeredCount: 2, totalCorrect: 1 },
    activePassives: ['big_bang'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 5,
    passiveEffects,
  })
  assert.equal(bbStep.bigBangBonusPoints, 500)
  assert.equal(bbStep.energyBonusFromPassives, 2)
  assert.equal(bbStep.finalPoints, 600)

  // Merlin a cada 2 poderes distintos
  let mState = applyPowerActivationToPassiveState({
    state: createInitialPassiveMatchState(),
    powerId: 'shield',
    activePassives: ['merlin'],
    allowedActivePowers: ['shield', 'freeze'],
    passiveEffects,
  }).nextState
  const m2 = applyPowerActivationToPassiveState({
    state: mState,
    powerId: 'freeze',
    activePassives: ['merlin'],
    allowedActivePowers: ['shield', 'freeze'],
    passiveEffects,
  })
  assert.ok(m2.merlinTriggeredPower)

  // Tesouro Pirata com meta 5
  const normPirate = normalizePassiveMatchState({ pirateTreasureStatus: 'active', pirateTreasureHits: 5 }, 5)
  assert.equal(normPirate.pirateTreasureHits, 5)
})

test('Textos dinâmicos e integração completa em Admin, APIs e UIs de jogo', () => {
  const bombCopy = getActivePowerDynamicCopy('bomba_relogio', {
    bombaRelogioTarget: 4,
    bombaRelogioPoints: 100,
  })
  assert.equal(bombCopy?.shortDesc, '4 acertos seguidos = +100 pts')

  const zeusCopy = getPassivePowerDynamicCopy('zeus', { zeusStreakTarget: 4 })
  assert.match(zeusCopy?.description || '', /A cada 4 acertos consecutivos/)

  const dragaoCopy = getPassivePowerDynamicCopy('dragao_ancestral', { dragaoAncestralBonusPct: 10 })
  assert.match(dragaoCopy?.description || '', /Recebe 10% de pontos extras/)

  const rulesTab = readSrc('components/impacto-play/admin/RulesAndModesTab.tsx')
  assert.match(rulesTab, /play-power-effect-/)
  assert.match(rulesTab, /play-passive-effect-/)
  assert.match(rulesTab, /Restaurar Efeitos Padrão/)

  for (const rel of [
    'app/api/impacto-play/solo/start/route.ts',
    'app/api/impacto-play/solo/answer/route.ts',
    'app/api/impacto-play/duels/[duelId]/route.ts',
    'app/api/impacto-play/rooms/[roomId]/route.ts',
    'app/api/impacto-play/rooms/[roomId]/answer/route.ts',
    'app/api/impacto-play/avatar/route.ts',
  ]) {
    const src = readSrc(rel)
    assert.match(src, /powerEffects|passivePowerEffects/, `${rel} deve propagar efeitos configurados`)
  }

  for (const rel of [
    'app/impacto-play/solo/page.tsx',
    'app/impacto-play/duelos/[duelId]/page.tsx',
    'app/impacto-play/arena/[roomId]/page.tsx',
  ]) {
    const src = readSrc(rel)
    assert.match(src, /powerEffects=\{powerEffects\}/, `${rel} deve passar powerEffects`)
    assert.match(src, /passivePowerEffects=\{/, `${rel} deve passar passivePowerEffects`)
  }
})

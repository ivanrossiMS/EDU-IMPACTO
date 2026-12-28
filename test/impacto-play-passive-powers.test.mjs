import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  PASSIVE_POWERS_CATALOG,
  PASSIVE_POWERS_LIST,
  PASSIVE_POWER_IDS,
  ZERO_ABSOLUTO_FREEZE_MS,
  ZERO_ABSOLUTO_FREEZE_SECONDS,
  applyMidasCoinBonus,
  applyPowerActivationToPassiveState,
  createInitialPassiveMatchState,
  evaluateAnswerPassives,
  evaluateWrongAnswerRetryPassives,
  getCronosExtraMs,
  getCronosTimePerQuestion,
  getEffectiveActivePowerCost,
  getZeroAbsolutoFreezeSeconds,
  isPassiveAllowedInMode,
  isValidPassivePowerId,
  normalizePassiveMatchState,
  normalizePassivePowerIds,
  shouldTriggerHorusOnQuestion,
} from '../lib/impacto-play/passivePowers.ts'
import {
  DEFAULT_PASSIVE_SLOTS,
  MAX_PASSIVE_SLOTS,
  MIN_PASSIVE_SLOTS,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'
import { buildRouletteStrip, evaluateCrateTier, rollCrateReward } from '../lib/impacto-play/rewardCrate.ts'
import { PLAY_AVATAR_CATALOG_SEEDS } from '../lib/impacto-play/avatarCatalogSeed.ts'
import { computeSafeEliminateOptionIds } from '../lib/impacto-play/simuladosImporter.ts'
import { isRoomQuestionTimeExpiredServer } from '../lib/impacto-play/roomTiming.ts'

const REPO_ROOT = process.cwd()

function readSrc(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
}

test('Passive Catalog defines all 16 legendary passives with unique metadata', () => {
  assert.equal(PASSIVE_POWER_IDS.length, 16)
  assert.equal(PASSIVE_POWERS_LIST.length, 16)

  const expectedIds = [
    'zeus',
    'poseidon',
    'fenix_passiva',
    'dragao_ancestral',
    'cronos',
    'midas',
    'horus',
    'thor',
    'aquiles',
    'entidade_quantica',
    'big_bang',
    'zero_absoluto',
    'kraken',
    'merlin',
    'milagre',
    'tesouro_pirata',
  ]
  for (const id of expectedIds) {
    assert.equal(isValidPassivePowerId(id), true, `Missing passive id ${id}`)
    const def = PASSIVE_POWERS_CATALOG[id]
    assert.equal(def.rarity, 'legendary')
    assert.ok(def.priceCoins >= 500, `${id} price should be >= 500`)
    assert.ok(def.emoji.length > 0)
    assert.ok(def.name.length > 0)
    assert.ok(def.heroTitle.length > 0)
  }

  const names = new Set(PASSIVE_POWERS_LIST.map(p => p.name))
  assert.equal(names.size, 16)
  assert.deepEqual(normalizePassivePowerIds(['zeus', 'zeus', 'invalid', 'merlin', 'cronos'], 2), [
    'zeus',
    'merlin',
  ])
})

test('Arena Kahoot mode exclusion strictly blocks passives while solo/duels/1v1/2v2 allow them', () => {
  assert.equal(isPassiveAllowedInMode('classroom'), false)
  assert.equal(isPassiveAllowedInMode('CLASSROOM'), false)
  assert.equal(isPassiveAllowedInMode('kahoot'), false)
  assert.equal(isPassiveAllowedInMode('solo'), true)
  assert.equal(isPassiveAllowedInMode('challenge'), true)
  assert.equal(isPassiveAllowedInMode('duel'), true)
  assert.equal(isPassiveAllowedInMode('1v1'), true)
  assert.equal(isPassiveAllowedInMode('2v2'), true)
})

test('Zeus grants 0-energy active power after 3 consecutive correct answers (and resets on miss)', () => {
  let state = createInitialPassiveMatchState()
  for (let i = 0; i < 2; i++) {
    const r = evaluateAnswerPassives({
      state,
      activePassives: ['zeus'],
      isCorrect: true,
      wasSkipped: false,
      basePoints: 100,
      energyBefore: 1,
      maxEnergy: 5,
      totalQuestions: 8,
    })
    state = r.nextState
    assert.equal(state.zeusFreeCharges, 0)
  }

  // Miss breaks consecutive streak
  state = evaluateAnswerPassives({
    state,
    activePassives: ['zeus'],
    isCorrect: false,
    wasSkipped: false,
    basePoints: 0,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 8,
  }).nextState
  assert.equal(state.consecutiveCorrect, 0)
  assert.equal(state.zeusFreeCharges, 0)

  // Now hit 3 consecutive
  let thirdResult
  for (let i = 0; i < 3; i++) {
    thirdResult = evaluateAnswerPassives({
      state,
      activePassives: ['zeus'],
      isCorrect: true,
      wasSkipped: false,
      basePoints: 100,
      energyBefore: 2,
      maxEnergy: 5,
      totalQuestions: 8,
    })
    state = thirdResult.nextState
  }
  assert.equal(state.zeusFreeCharges, 1)
  assert.ok(thirdResult.triggeredEvents.some(e => e.passiveId === 'zeus'))

  const pricing = getEffectiveActivePowerCost({ powerId: 'eliminate', state })
  assert.equal(pricing.cost, 0)
  assert.equal(pricing.source, 'zeus')
  assert.equal(pricing.consumesNormalSlot, true)

  const afterUse = applyPowerActivationToPassiveState({
    state,
    powerId: 'eliminate',
    activePassives: ['zeus'],
  })
  assert.equal(afterUse.costPaid, 0)
  assert.equal(afterUse.nextState.zeusFreeCharges, 0)
})

test('Poseidon grants a free active power every 4 total correct answers (even non-consecutive)', () => {
  let state = createInitialPassiveMatchState()
  const seq = [true, true, false, true, true] // 4 total trues at the end
  let lastRes
  for (const ok of seq) {
    lastRes = evaluateAnswerPassives({
      state,
      activePassives: ['poseidon'],
      isCorrect: ok,
      wasSkipped: false,
      basePoints: ok ? 100 : 0,
      energyBefore: 1,
      maxEnergy: 5,
      totalQuestions: 8,
      allowedActivePowers: ['shield', 'freeze', 'dica'],
      rng: () => 0.4,
    })
    state = lastRes.nextState
  }

  assert.equal(state.totalCorrect, 4)
  assert.equal(state.grantedFreePowers.length, 1)
  const granted = state.grantedFreePowers[0]
  assert.ok(lastRes.triggeredEvents.some(e => e.passiveId === 'poseidon' && e.grantedPowerId === granted))

  const pricing = getEffectiveActivePowerCost({ powerId: granted, state })
  assert.equal(pricing.cost, 0)
  assert.equal(pricing.source, 'free_grant')
  assert.equal(pricing.consumesNormalSlot, false)

  const afterGrantUse = applyPowerActivationToPassiveState({
    state,
    powerId: granted,
    activePassives: ['poseidon'],
  })
  assert.equal(afterGrantUse.costPaid, 0)
  assert.equal(afterGrantUse.consumesNormalSlot, false)
  assert.equal(afterGrantUse.nextState.grantedFreePowers.length, 0)
})

test('Fenix Passiva grants 1 retry after 2 consecutive wrongs and Milagre protects 1st error', () => {
  let state = createInitialPassiveMatchState()

  // First wrong without Milagre: no Fenix retry yet (only 1st wrong)
  const firstWrongRetry = evaluateWrongAnswerRetryPassives({
    state,
    activePassives: ['fenix_passiva'],
    secondChanceArmed: false,
    wasSkipped: false,
    remainingWrongOptionsCount: 2,
  })
  assert.equal(firstWrongRetry.shouldRetry, false)

  // Commit first wrong to state
  state = evaluateAnswerPassives({
    state,
    activePassives: ['fenix_passiva'],
    isCorrect: false,
    wasSkipped: false,
    basePoints: 0,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 5,
  }).nextState
  assert.equal(state.consecutiveWrong, 1)

  // Second consecutive wrong: Fenix triggers!
  const secondWrongRetry = evaluateWrongAnswerRetryPassives({
    state,
    activePassives: ['fenix_passiva'],
    secondChanceArmed: false,
    wasSkipped: false,
    remainingWrongOptionsCount: 2,
  })
  assert.equal(secondWrongRetry.shouldRetry, true)
  assert.equal(secondWrongRetry.retrySource, 'fenix_passiva')
  assert.equal(secondWrongRetry.nextState.fenixPassiveUsed, true)
  assert.equal(secondWrongRetry.triggeredEvent?.passiveId, 'fenix_passiva')

  // Only once per match
  const replayRetry = evaluateWrongAnswerRetryPassives({
    state: secondWrongRetry.nextState,
    activePassives: ['fenix_passiva'],
    secondChanceArmed: false,
    wasSkipped: false,
    remainingWrongOptionsCount: 2,
  })
  assert.equal(replayRetry.shouldRetry, false)

  // Milagre: protects very first error of the match
  const fresh = createInitialPassiveMatchState()
  const milagreFirst = evaluateWrongAnswerRetryPassives({
    state: fresh,
    activePassives: ['milagre'],
    secondChanceArmed: false,
    wasSkipped: false,
    remainingWrongOptionsCount: 2,
  })
  assert.equal(milagreFirst.shouldRetry, true)
  assert.equal(milagreFirst.retrySource, 'milagre')
  assert.equal(milagreFirst.nextState.milagreUsed, true)

  // Active 2a Chance takes precedence over Milagre
  const secondChancePriority = evaluateWrongAnswerRetryPassives({
    state: fresh,
    activePassives: ['milagre'],
    secondChanceArmed: true,
    wasSkipped: false,
    remainingWrongOptionsCount: 2,
  })
  assert.equal(secondChancePriority.retrySource, 'segunda_chance')
  assert.equal(secondChancePriority.nextState.milagreUsed, false)
})

test('Dragao Ancestral, Aquiles, Midas, and Entidade Quantica point & coin multipliers stack cleanly', () => {
  const state = createInitialPassiveMatchState()

  // Full energy (5/5), no prior errors, Midas active, Quantum triggers (rng=0.05 < 0.15)
  const fullStack = evaluateAnswerPassives({
    state,
    activePassives: ['dragao_ancestral', 'aquiles', 'midas', 'entidade_quantica'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 5,
    maxEnergy: 5,
    totalQuestions: 5,
    rng: () => 0.05,
  })
  // +30% + 20% + 20% = +70% -> 170 * 2 (Quantum) = 340
  assert.equal(fullStack.passivePctBonusTotal, 70)
  assert.equal(fullStack.quantumDuplicated, true)
  assert.equal(fullStack.finalPoints, 340)

  // Below max energy -> Dragao Ancestral does not apply
  const lowEnergy = evaluateAnswerPassives({
    state,
    activePassives: ['dragao_ancestral'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 4,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(lowEnergy.passivePctBonusTotal, 0)
  assert.equal(lowEnergy.finalPoints, 100)

  // After an error, Aquiles turns off while Midas stays on
  const afterErrorState = evaluateAnswerPassives({
    state,
    activePassives: ['aquiles', 'midas'],
    isCorrect: false,
    wasSkipped: false,
    basePoints: 0,
    energyBefore: 5,
    maxEnergy: 5,
    totalQuestions: 5,
  }).nextState
  const postErrorWin = evaluateAnswerPassives({
    state: afterErrorState,
    activePassives: ['aquiles', 'midas'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 5,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(postErrorWin.passivePctBonusTotal, 20)
  assert.equal(postErrorWin.finalPoints, 120)

  // Quantum miss (rng >= 0.15) does not duplicate
  const quantumMiss = evaluateAnswerPassives({
    state,
    activePassives: ['entidade_quantica'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 5,
    rng: () => 0.16,
  })
  assert.equal(quantumMiss.quantumDuplicated, false)
  assert.equal(quantumMiss.finalPoints, 100)

  // Midas +20% coins (min +1)
  assert.deepEqual(applyMidasCoinBonus(100, ['midas']), { finalCoins: 120, midasBonusCoins: 20 })
  assert.deepEqual(applyMidasCoinBonus(5, ['midas']), { finalCoins: 6, midasBonusCoins: 1 })
  assert.deepEqual(applyMidasCoinBonus(100, ['zeus']), { finalCoins: 100, midasBonusCoins: 0 })
})

test('Thor, Kraken, Big Bang, Merlin, Cronos, Zero Absoluto, and Horus work as specified', () => {
  // Thor (+5⚡ every 4 correct) + Kraken (-1⚡ next 3 powers every 3 correct) + Big Bang (halfway of 8Q = Q4, 4/4 = 100% >= 80%)
  let state = createInitialPassiveMatchState()
  let q3Res
  let q4Res
  for (let q = 1; q <= 4; q++) {
    q4Res = evaluateAnswerPassives({
      state,
      activePassives: ['thor', 'kraken', 'big_bang'],
      isCorrect: true,
      wasSkipped: false,
      basePoints: 100,
      energyBefore: 1,
      maxEnergy: 5,
      totalQuestions: 8,
    })
    if (q === 3) q3Res = q4Res
    state = q4Res.nextState
  }
  assert.equal(state.totalCorrect, 4)
  assert.ok(q3Res.triggeredEvents.some(e => e.passiveId === 'kraken'))
  assert.equal(state.krakenDiscountCharges, 3)
  assert.equal(state.bigBangUsed, true)
  assert.equal(q4Res.bigBangBonusPoints, 300)
  assert.equal(q4Res.forceMaxEnergy, true)
  assert.equal(q4Res.energyBonusFromPassives, 10) // +5 Thor +5 Big Bang
  assert.equal(q4Res.finalPoints, 400) // 100 + 300

  // Kraken reduces power cost by 1 (shield costs 1 -> 0, eliminate costs 3 -> 2)
  assert.equal(getEffectiveActivePowerCost({ powerId: 'shield', state }).cost, 0)
  assert.equal(getEffectiveActivePowerCost({ powerId: 'eliminate', state }).cost, 2)

  // Big Bang fails when accuracy at halfway < 80% (3/4 = 75%)
  let failBbState = createInitialPassiveMatchState()
  for (const ok of [true, true, false, true]) {
    failBbState = evaluateAnswerPassives({
      state: failBbState,
      activePassives: ['big_bang'],
      isCorrect: ok,
      wasSkipped: false,
      basePoints: ok ? 100 : 0,
      energyBefore: 1,
      maxEnergy: 5,
      totalQuestions: 8,
    }).nextState
  }
  assert.equal(failBbState.bigBangUsed, false)

  // Merlin: every 3 DIFFERENT powers used grants 1 free power
  let mState = createInitialPassiveMatchState()
  mState = applyPowerActivationToPassiveState({
    state: mState,
    powerId: 'shield',
    activePassives: ['merlin'],
    allowedActivePowers: ['shield', 'freeze', 'dica', 'eliminate'],
    rng: () => 0.1,
  }).nextState
  // Re-using 'shield' doesn't increase distinct count
  mState = applyPowerActivationToPassiveState({
    state: mState,
    powerId: 'shield',
    activePassives: ['merlin'],
    allowedActivePowers: ['shield', 'freeze', 'dica', 'eliminate'],
    rng: () => 0.1,
  }).nextState
  assert.equal(mState.distinctPowersUsed.length, 1)
  assert.equal(mState.merlinTriggersCount, 0)

  mState = applyPowerActivationToPassiveState({
    state: mState,
    powerId: 'freeze',
    activePassives: ['merlin'],
    allowedActivePowers: ['shield', 'freeze', 'dica', 'eliminate'],
    rng: () => 0.1,
  }).nextState
  const merlin3 = applyPowerActivationToPassiveState({
    state: mState,
    powerId: 'dica',
    activePassives: ['merlin'],
    allowedActivePowers: ['shield', 'freeze', 'dica', 'eliminate'],
    rng: () => 0.1,
  })
  assert.equal(merlin3.nextState.distinctPowersUsed.length, 3)
  assert.equal(merlin3.nextState.merlinTriggersCount, 1)
  assert.ok(merlin3.merlinTriggeredPower)
  assert.equal(merlin3.nextState.grantedFreePowers.length, 1)

  // Cronos +30% time & Zero Absoluto 5s initial freeze + server roomTiming support
  assert.equal(getCronosTimePerQuestion(30, ['cronos']), 39)
  assert.equal(getCronosExtraMs(30, ['cronos']), 9000)
  assert.equal(getZeroAbsolutoFreezeSeconds(['zero_absoluto']), ZERO_ABSOLUTO_FREEZE_SECONDS)
  assert.equal(ZERO_ABSOLUTO_FREEZE_MS, 5000)
  const startedAt = new Date(1_000_000).toISOString()
  // Base 30s + 5s intro + 2.5s grace = 37.5s; at +44s without passives it is expired, with Cronos (+9s) + Zero Absoluto (+5s) it is NOT expired
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: 1_000_000 + 44_000,
      passiveExtraMs: 0,
    }),
    true
  )
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      nowMs: 1_000_000 + 44_000,
      passiveExtraMs: getCronosExtraMs(30, ['cronos']) + ZERO_ABSOLUTO_FREEZE_MS,
    }),
    false
  )

  // Horus triggers every 3rd question and eliminates safely 1 wrong option
  assert.equal(shouldTriggerHorusOnQuestion(1, ['horus']), false)
  assert.equal(shouldTriggerHorusOnQuestion(3, ['horus']), true)
  assert.equal(shouldTriggerHorusOnQuestion(6, ['horus']), true)
  assert.equal(shouldTriggerHorusOnQuestion(3, ['zeus']), false)
  const horusElim = computeSafeEliminateOptionIds(
    [
      { id: 'a', text: 'A', isCorrect: true },
      { id: 'b', text: 'B', isCorrect: false },
      { id: 'c', text: 'C', isCorrect: false },
      { id: 'd', text: 'D', isCorrect: false },
    ],
    ['b'],
    1
  )
  assert.equal(horusElim.length, 1)
  assert.ok(['c', 'd'].includes(horusElim[0]))
})

test('Admin config toggles passive powers cleanly and clamps active slots to [1..15]', () => {
  const def = createDefaultImpactoPlayConfig()
  assert.equal(def.rules.passivePowersEnabled, true)
  assert.equal(def.rules.maxActivePassivePowers, DEFAULT_PASSIVE_SLOTS)

  const disabled = normalizeImpactoPlayConfig({
    rules: { passivePowersEnabled: false, maxActivePassivePowers: 99 },
  })
  assert.equal(disabled.rules.passivePowersEnabled, false)
  assert.equal(disabled.rules.maxActivePassivePowers, MAX_PASSIVE_SLOTS)

  const floorClamped = normalizeImpactoPlayConfig({
    rules: { maxActivePassivePowers: 0 },
  })
  assert.equal(floorClamped.rules.maxActivePassivePowers, MIN_PASSIVE_SLOTS)

  const normalizedRuntime = normalizePassiveMatchState({
    zeusFreeCharges: -2,
    grantedFreePowers: ['shield', 'nonexistent_power'],
    distinctPowersUsed: ['shield', 'shield', 'freeze'],
  })
  assert.equal(normalizedRuntime.zeusFreeCharges, 0)
  assert.deepEqual(normalizedRuntime.grantedFreePowers, ['shield'])
  assert.deepEqual(normalizedRuntime.distinctPowersUsed, ['shield', 'freeze'])
})

test('Reward Crates drop passive powers when enabled and respect disable flag & owned set', () => {
  const evalDiamond = evaluateCrateTier({
    source: 'duel',
    outcome: 'victory',
    correctCount: 8,
    totalQuestions: 8,
    detailedScore: 1600,
    playerLevel: 10,
    difficulty: 'hard',
  })
  assert.equal(evalDiamond.tier, 'diamond')

  let droppedPassive = false
  for (let i = 0; i < 300; i++) {
    const reward = rollCrateReward({
      evaluation: evalDiamond,
      source: 'duel',
      catalog: PLAY_AVATAR_CATALOG_SEEDS,
      ownedItemIds: new Set(),
      ownedPassiveIds: new Set(),
      passivePowersEnabled: true,
    })
    if (reward.kind === 'passive_power') {
      droppedPassive = true
      assert.equal(reward.rarity, 'legendary')
      assert.ok(isValidPassivePowerId(reward.passivePowerId))
      assert.ok(reward.passiveEmoji)

      const strip = buildRouletteStrip({
        winner: reward,
        evaluation: evalDiamond,
        catalog: PLAY_AVATAR_CATALOG_SEEDS,
        passiveCatalog: PASSIVE_POWERS_LIST,
        passivePowersEnabled: true,
      })
      assert.ok(strip.items.length >= 15)
      assert.equal(strip.items[strip.winnerIndex]?.id, reward.id)
      assert.equal(strip.items[strip.winnerIndex]?.kind, 'passive_power')
      break
    }
  }
  assert.equal(droppedPassive, true, 'Expected passive_power to be rollable in diamond duel crates')

  // Never drop passive_power when disabled or all owned
  for (let i = 0; i < 80; i++) {
    const rewardDisabled = rollCrateReward({
      evaluation: evalDiamond,
      source: 'duel',
      catalog: PLAY_AVATAR_CATALOG_SEEDS,
      ownedItemIds: new Set(),
      ownedPassiveIds: new Set(),
      passivePowersEnabled: false,
    })
    assert.notEqual(rewardDisabled.kind, 'passive_power')

    const rewardAllOwned = rollCrateReward({
      evaluation: evalDiamond,
      source: 'duel',
      catalog: PLAY_AVATAR_CATALOG_SEEDS,
      ownedItemIds: new Set(),
      ownedPassiveIds: new Set(PASSIVE_POWER_IDS),
      passivePowersEnabled: true,
    })
    assert.notEqual(rewardAllOwned.kind, 'passive_power')
  }
})

test('Classroom Kahoot exclusion, Admin settings, Shop, and Gameplay UI wiring remain intact', () => {
  const roomRoute = readSrc('app/api/impacto-play/rooms/[roomId]/route.ts')
  assert.match(roomRoute, /isPassiveAllowedInMode\(room\.mode\)/)
  assert.match(roomRoute, /if \(compose && isClassroomMode\)\s*\{\s*compose\.passivePowers = \[\]/s)

  const roomAnswerRoute = readSrc('app/api/impacto-play/rooms/[roomId]/answer/route.ts')
  assert.match(roomAnswerRoute, /isPassiveAllowedInMode\(room\.mode\)/)
  assert.match(roomAnswerRoute, /consumesNormalSlot/)

  const arenaPage = readSrc('app/impacto-play/arena/\[roomId\]/page.tsx'.replace(/\\\[/g, '[').replace(/\\\]/g, ']'))
  assert.match(arenaPage, /PassivePowerCinematicOverlay/)
  assert.match(arenaPage, /PassiveHudBar/)
  assert.match(arenaPage, /disabledInKahoot=\{isClassroomRoom\}/)
  assert.match(arenaPage, /passivePowerIds=\{room\.mode === 'classroom' \? \[\] :/)

  const duelPage = readSrc('app/impacto-play/duelos/[duelId]/page.tsx')
  assert.match(duelPage, /PassivePowerCinematicOverlay/)
  assert.match(duelPage, /PassiveHudBar/)
  assert.match(duelPage, /action: 'passive_horus'/)
  assert.match(duelPage, /action: 'power_activate'/)

  const soloPage = readSrc('app/impacto-play/solo/page.tsx')
  assert.match(soloPage, /PassivePowerCinematicOverlay/)
  assert.match(soloPage, /PassiveHudBar/)
  assert.match(soloPage, /getEffectiveActivePowerCost/)

  const avatarPage = readSrc('app/impacto-play/avatar/page.tsx')
  assert.match(avatarPage, /PassivePowerCinematicOverlay/)
  assert.match(avatarPage, /PassivePowerShopCard/)

  const badgesSrc = readSrc('components/impacto-play/PassivePowerBadges.tsx')
  assert.match(badgesSrc, /PASSIVE_EMBLEM_CHOREOGRAPHIES/)
  assert.match(badgesSrc, /PassiveSignatureEmblem/)
  assert.match(badgesSrc, /-top-4 -left-3\.5/)
  assert.match(badgesSrc, /-top-2\.5 -right-2\.5/)
  const auraMatches = [...badgesSrc.matchAll(/auraEffect:\s*'([^']+)'/g)].map(m => m[1])
  assert.equal(new Set(auraMatches).size, 16, 'All 16 passives must have distinct avatar emblem animations')

  const avatarComposerSrc = readSrc('components/impacto-play/AvatarComposer.tsx')
  assert.match(avatarComposerSrc, /rounded-\[inherit\]/)
  assert.match(avatarComposerSrc, /<\/div>\s*\{passivePowerIds\.length > 0/)

  const shopCardSrc = readSrc('components/impacto-play/avatar-studio/PassivePowerShopCard.tsx')
  assert.match(shopCardSrc, /PassiveSignatureEmblem/)

  const stageSrc = readSrc('components/impacto-play/avatar-studio/StudioHeroStage.tsx')
  assert.match(stageSrc, /PassiveSignatureEmblem/)

  const rulesTab = readSrc('components/impacto-play/admin/RulesAndModesTab.tsx')
  assert.match(rulesTab, /passivePowersEnabled/)
  assert.match(rulesTab, /maxActivePassivePowers/)

  const liveRewards = readSrc('lib/impacto-play/liveRoomRewards.ts')
  assert.match(liveRewards, /applyMidasCoinBonus/)
  assert.match(liveRewards, /isPassiveAllowedInMode\(room\.mode\)/)

  // Every avatar surface across Impacto Play passes equipped passivePowerIds when equipped
  for (const uiFile of [
    'components/impacto-play/DuelResultCinematic.tsx',
    'components/impacto-play/LevelUpCinematicOverlay.tsx',
    'components/impacto-play/SidebarImpactoPlay.tsx',
    'components/impacto-play/arena/ArenaHeroBanner.tsx',
    'components/impacto-play/arena/ArenaRoomCard.tsx',
    'components/impacto-play/avatar-studio/StudioDialogs.tsx',
    'components/impacto-play/history/DuelHistoryDetailView.tsx',
    'components/impacto-play/history/UnifiedHistoryPanel.tsx',
    'components/impacto-play/history/RoomStatsDashboard.tsx',
    'components/impacto-play/RoomHistoryDetailView.tsx',
    'components/impacto-play/RoomHistoryPanel.tsx',
    'components/impacto-play/admin/PlayersManagementTab.tsx',
    'app/impacto-play/duelos/page.tsx',
    'app/impacto-play/avatar/page.tsx',
  ]) {
    const src = readSrc(uiFile)
    assert.match(src, /passivePowerIds=/, `Expected passivePowerIds prop on AvatarComposer in ${uiFile}`)
  }
})

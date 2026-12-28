import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { PLAY_POWERS } from '../lib/impacto-play/types.ts'
import { ALL_PLAY_POWER_IDS, CLASSROOM_POWER_IDS } from '../lib/impacto-play/powerConfig.ts'
import {
  PASSIVE_POWERS_CATALOG,
  PASSIVE_POWER_IDS,
  PIRATE_TREASURE_TARGET,
  createInitialPassiveMatchState,
  evaluateAnswerPassives,
  isPassiveAllowedInMode,
  isValidPassivePowerId,
  normalizePassiveMatchState,
} from '../lib/impacto-play/passivePowers.ts'
import { evaluateCrateTier, rollCrateReward } from '../lib/impacto-play/rewardCrate.ts'
import { PLAY_AVATAR_CATALOG_SEEDS } from '../lib/impacto-play/avatarCatalogSeed.ts'

const REPO_ROOT = process.cwd()

function readSrc(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
}

test('Tesouro Pirata is registered as the 16th Legendary Passive Power (and NOT in active PowerDeck)', () => {
  assert.equal(isValidPassivePowerId('tesouro_pirata'), true)
  assert.equal(PASSIVE_POWER_IDS.length, 16)
  const meta = PASSIVE_POWERS_CATALOG.tesouro_pirata
  assert.ok(meta)
  assert.equal(meta.name, 'Tesouro Pirata')
  assert.equal(meta.emoji, '🏴‍☠️')
  assert.equal(meta.rarity, 'legendary')
  assert.equal(PIRATE_TREASURE_TARGET, 3)

  // Strictly passive: never an active PowerDeck button and never allowed in Kahoot
  assert.equal(ALL_PLAY_POWER_IDS.includes('tesouro_pirata'), false)
  assert.equal(CLASSROOM_POWER_IDS.includes('tesouro_pirata'), false)
  assert.equal('tesouro_pirata' in PLAY_POWERS, false)
  assert.equal(isPassiveAllowedInMode('classroom'), false)
})

test('Tesouro Pirata unlocks Pirate Reward Crate after 3 consecutive right answers from start of match', () => {
  let state = createInitialPassiveMatchState()
  assert.equal(state.pirateTreasureStatus, 'idle')

  const r1 = evaluateAnswerPassives({
    state,
    activePassives: ['tesouro_pirata'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(r1.pirateCrateUnlocked, false)
  assert.equal(r1.pirateProgressedHits, 1)
  assert.equal(r1.nextState.pirateTreasureStatus, 'active')
  assert.equal(r1.nextState.pirateTreasureHits, 1)
  state = r1.nextState

  const r2 = evaluateAnswerPassives({
    state,
    activePassives: ['tesouro_pirata'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 2,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(r2.pirateCrateUnlocked, false)
  assert.equal(r2.pirateProgressedHits, 2)
  assert.equal(r2.nextState.pirateTreasureHits, 2)
  state = r2.nextState

  const r3 = evaluateAnswerPassives({
    state,
    activePassives: ['tesouro_pirata'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 3,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(r3.pirateCrateUnlocked, true)
  assert.equal(r3.nextState.pirateTreasureStatus, 'unlocked')
  assert.equal(r3.nextState.pirateTreasureHits, 3)
  assert.ok(r3.triggeredEvents.some(e => e.passiveId === 'tesouro_pirata'))

  // Wrong answer after unlock keeps unlocked status
  const r4 = evaluateAnswerPassives({
    state: r3.nextState,
    activePassives: ['tesouro_pirata'],
    isCorrect: false,
    wasSkipped: false,
    basePoints: 0,
    energyBefore: 4,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(r4.pirateCrateUnlocked, false)
  assert.equal(r4.nextState.pirateTreasureStatus, 'unlocked')
})

test('Tesouro Pirata fails quest cleanly on wrong answer or timeout skip before 3/3', () => {
  let state = createInitialPassiveMatchState()
  state = evaluateAnswerPassives({
    state,
    activePassives: ['tesouro_pirata'],
    isCorrect: true,
    wasSkipped: false,
    basePoints: 100,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 5,
  }).nextState

  const failed = evaluateAnswerPassives({
    state,
    activePassives: ['tesouro_pirata'],
    isCorrect: false,
    wasSkipped: false,
    basePoints: 0,
    energyBefore: 2,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(failed.pirateJustFailed, true)
  assert.equal(failed.pirateCrateUnlocked, false)
  assert.equal(failed.nextState.pirateTreasureStatus, 'failed')

  // Skip on Q1 also fails
  const skipped = evaluateAnswerPassives({
    state: createInitialPassiveMatchState(),
    activePassives: ['tesouro_pirata'],
    isCorrect: true,
    wasSkipped: true,
    basePoints: 0,
    energyBefore: 1,
    maxEnergy: 5,
    totalQuestions: 5,
  })
  assert.equal(skipped.pirateJustFailed, true)
  assert.equal(skipped.nextState.pirateTreasureStatus, 'failed')

  const normalized = normalizePassiveMatchState({ pirateTreasureStatus: 'active', pirateTreasureHits: 99 })
  assert.equal(normalized.pirateTreasureStatus, 'active')
  assert.equal(normalized.pirateTreasureHits, 3)
})

test('Pirate Reward Crate calibrates tier by mode, difficulty, and score without always granting Diamond/high rarity', () => {
  // Solo Easy/Medium stays Bronze/Silver and NEVER jumps to Diamond just from playerLevel >= 12
  const soloEasy = evaluateCrateTier({
    source: 'pirate',
    pirateMatchMode: 'solo',
    outcome: 'solo',
    correctCount: 3,
    totalQuestions: 3,
    detailedScore: 390,
    playerLevel: 25,
    difficulty: 'easy',
  })
  assert.equal(soloEasy.tier, 'bronze')

  const soloMedium = evaluateCrateTier({
    source: 'pirate',
    pirateMatchMode: 'solo',
    outcome: 'solo',
    correctCount: 3,
    totalQuestions: 3,
    detailedScore: 440,
    playerLevel: 20,
    difficulty: 'medium',
  })
  assert.equal(soloMedium.tier, 'silver')

  // Even Solo Hard with huge boosted score caps at Gold (never Diamond in Solo)
  const soloHardMax = evaluateCrateTier({
    source: 'pirate',
    pirateMatchMode: 'solo',
    outcome: 'solo',
    correctCount: 3,
    totalQuestions: 3,
    detailedScore: 900,
    playerLevel: 50,
    difficulty: 'hard',
  })
  assert.equal(soloHardMax.tier, 'gold')

  // Duel Medium gives Silver/Gold depending on score (not auto-Diamond)
  const duelMedium = evaluateCrateTier({
    source: 'pirate',
    pirateMatchMode: 'duel',
    outcome: 'victory',
    correctCount: 3,
    totalQuestions: 3,
    detailedScore: 420,
    playerLevel: 12,
    difficulty: 'medium',
  })
  assert.equal(duelMedium.tier, 'silver')

  // Arena Hard with fast/high-score performance reaches Diamond
  const arenaHardElite = evaluateCrateTier({
    source: 'pirate',
    pirateMatchMode: 'arena',
    outcome: 'victory',
    correctCount: 3,
    totalQuestions: 3,
    detailedScore: 660,
    playerLevel: 30,
    difficulty: 'hard',
  })
  assert.equal(arenaHardElite.tier, 'diamond')

  // Statistical calibration check: Solo/Duel pirate crates must yield mostly Common/Rare (not mostly Epic/Legendary),
  // even when player owns all Common borders/backgrounds.
  const ownedStarterAndCommonBorders = new Set(['capy-default', 'capy-impacto-joinha', 'capy-base', 'bg-blue-gradient', 'border-simple'])
  const counts = { common: 0, rare: 0, epic: 0, legendary: 0 }
  const trials = 1000
  for (let i = 0; i < trials; i++) {
    const reward = rollCrateReward({
      evaluation: duelMedium,
      source: 'pirate',
      catalog: PLAY_AVATAR_CATALOG_SEEDS,
      ownedItemIds: ownedStarterAndCommonBorders,
      passivePowersEnabled: true,
    })
    counts[reward.rarity]++
  }
  const lowMidShare = (counts.common + counts.rare) / trials
  const highShare = (counts.epic + counts.legendary) / trials
  assert.ok(lowMidShare >= 0.72, `Expected >=72% common+rare in Silver pirate crate, got ${(lowMidShare * 100).toFixed(1)}%`)
  assert.ok(highShare <= 0.28, `Expected <=28% epic+legendary in Silver pirate crate, got ${(highShare * 100).toFixed(1)}%`)
  assert.ok(counts.legendary / trials <= 0.08, `Expected <=8% legendary in Silver pirate crate, got ${counts.legendary}/${trials}`)

  // Even when player already owns ALL common cosmetics, common rolls preserve common rarity via currency instead of upgrading to epic/legendary
  const allCommonOwned = new Set(PLAY_AVATAR_CATALOG_SEEDS.filter(i => i.rarity === 'common').map(i => i.id))
  const soloCounts = { common: 0, rare: 0, epic: 0, legendary: 0 }
  for (let i = 0; i < trials; i++) {
    const reward = rollCrateReward({
      evaluation: soloEasy,
      source: 'pirate',
      catalog: PLAY_AVATAR_CATALOG_SEEDS,
      ownedItemIds: allCommonOwned,
      passivePowersEnabled: true,
    })
    soloCounts[reward.rarity]++
  }
  assert.ok(soloCounts.common / trials >= 0.48, `Expected common fallback to preserve >=48% common in Bronze crate, got ${soloCounts.common}/${trials}`)
  assert.ok(soloCounts.legendary / trials <= 0.04, `Expected <=4% legendary in Bronze crate, got ${soloCounts.legendary}/${trials}`)
})

test('Tesouro Pirata passive VFX, avatar emblem, APIs, and RewardCrateModal wiring are intact', () => {
  const badgesSrc = readSrc('components/impacto-play/PassivePowerBadges.tsx')
  assert.match(badgesSrc, /pirate_compass/)
  assert.match(badgesSrc, /tesouro_pirata/)

  const overlaySrc = readSrc('components/impacto-play/PassivePowerCinematicOverlay.tsx')
  assert.match(overlaySrc, /case 'tesouro_pirata'/)

  const deckSrc = readSrc('components/impacto-play/PowerDeck.tsx')
  assert.doesNotMatch(deckSrc, /tesouro_pirata/)

  for (const rel of [
    'app/api/impacto-play/solo/answer/route.ts',
    'app/api/impacto-play/duels/[duelId]/route.ts',
    'app/api/impacto-play/rooms/[roomId]/answer/route.ts',
  ]) {
    const src = readSrc(rel)
    assert.match(src, /passiveEval\.pirateCrateUnlocked/, `${rel} missing passiveEval.pirateCrateUnlocked`)
    assert.match(src, /grantPirateTreasureUnlock/, `${rel} missing grantPirateTreasureUnlock`)
    assert.doesNotMatch(src, /pid === 'tesouro_pirata'/, `${rel} should not treat tesouro_pirata as active power`)
  }

  for (const rel of [
    'app/impacto-play/solo/page.tsx',
    'app/impacto-play/duelos/[duelId]/page.tsx',
    'app/impacto-play/arena/[roomId]/page.tsx',
  ]) {
    const src = readSrc(rel)
    assert.match(src, /source="pirate"/, `${rel} missing source="pirate" crate modal`)
    assert.match(src, /pirateHuntActive/, `${rel} missing pirateHuntActive glow prop`)
    assert.match(src, /pirateProgress/, `${rel} missing pirateProgress handler`)
  }

  const crateApi = readSrc('app/api/impacto-play/reward-crate/route.ts')
  assert.match(crateApi, /hasPirateTreasureUnlock/)
  assert.match(crateApi, /'pirate'/)
})

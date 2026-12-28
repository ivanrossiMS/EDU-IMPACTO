import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CRATE_COIN_RANGES,
  CRATE_XP_RANGES,
  buildRouletteStrip,
  evaluateCrateTier,
  rollCrateReward,
} from '../lib/impacto-play/rewardCrate.ts'
import { PLAY_AVATAR_CATALOG_SEEDS } from '../lib/impacto-play/avatarCatalogSeed.ts'
import { PASSIVE_POWER_IDS } from '../lib/impacto-play/passivePowers.ts'
import {
  createDefaultImpactoPlayConfig,
  getCrateRewardMultipliers,
} from '../lib/impacto-play/playConfig.ts'

const ALL_CATALOG_IDS = new Set(PLAY_AVATAR_CATALOG_SEEDS.map(i => i.id))
const ALL_PASSIVE_IDS = new Set(PASSIVE_POWER_IDS)

function sampleRolls({ evaluation, source, xpMultiplier = 1, coinsMultiplier = 1, count = 120 }) {
  const xps = []
  const coins = []
  for (let i = 0; i < count; i++) {
    const reward = rollCrateReward({
      evaluation,
      source,
      catalog: [],
      ownedItemIds: ALL_CATALOG_IDS,
      ownedPassiveIds: ALL_PASSIVE_IDS,
      passivePowersEnabled: false,
      xpMultiplier,
      coinsMultiplier,
    })
    if (reward.kind === 'xp') xps.push(reward.amount || 0)
    if (reward.kind === 'coins' && !reward.duplicateFallback) coins.push(reward.amount || 0)
  }
  return { xps, coins }
}

test('Crate XP and Coin ranges scale monotonically across all 5 tiers', () => {
  const tiers = ['wood', 'bronze', 'silver', 'gold', 'diamond']
  for (let i = 1; i < tiers.length; i++) {
    const prev = tiers[i - 1]
    const curr = tiers[i]
    assert.ok(CRATE_XP_RANGES[curr][0] > CRATE_XP_RANGES[prev][1], `${curr} XP min should exceed ${prev} XP max`)
    assert.ok(
      CRATE_COIN_RANGES[curr][0] > CRATE_COIN_RANGES[prev][1],
      `${curr} Coin min should exceed ${prev} Coin max`
    )
  }
})

test('evaluateCrateTier scores 5-question matches fairly and unlocks Solo Bronze at >=75% accuracy', () => {
  const soloWood = evaluateCrateTier({
    source: 'solo',
    outcome: 'solo',
    correctCount: 2,
    totalQuestions: 5,
    detailedScore: 280,
    playerLevel: 1,
    difficulty: 'medium',
  })
  assert.equal(soloWood.tier, 'wood')

  const soloBronze5q = evaluateCrateTier({
    source: 'solo',
    outcome: 'solo',
    correctCount: 4,
    totalQuestions: 5,
    detailedScore: 720,
    playerLevel: 1,
    difficulty: 'medium',
  })
  assert.equal(soloBronze5q.tier, 'bronze')

  const duel5qPerfectHard = evaluateCrateTier({
    source: 'duel',
    outcome: 'victory',
    correctCount: 5,
    totalQuestions: 5,
    detailedScore: 950,
    playerLevel: 4,
    difficulty: 'hard',
  })
  assert.equal(duel5qPerfectHard.tier, 'diamond')

  const zeroDefeat = evaluateCrateTier({
    source: 'duel',
    outcome: 'defeat',
    correctCount: 0,
    totalQuestions: 8,
    detailedScore: 0,
    playerLevel: 30,
    difficulty: 'hard',
  })
  assert.equal(zeroDefeat.tier, 'wood')
})

test('Balanced Solo, Duel, and Diamond crates yield meaningful XP and Coins without micro-rewards', () => {
  const soloWoodEval = evaluateCrateTier({
    source: 'solo',
    outcome: 'solo',
    correctCount: 3,
    totalQuestions: 5,
    detailedScore: 420,
    playerLevel: 1,
    difficulty: 'medium',
  })
  const soloSamples = sampleRolls({ evaluation: soloWoodEval, source: 'solo', count: 160 })
  assert.ok(soloSamples.xps.length > 0)
  assert.ok(soloSamples.coins.length > 0)
  assert.ok(Math.min(...soloSamples.xps) >= 40, `Solo wood min XP too low: ${Math.min(...soloSamples.xps)}`)
  assert.ok(Math.min(...soloSamples.coins) >= 20, `Solo wood min Coins too low: ${Math.min(...soloSamples.coins)}`)

  const duelGoldEval = evaluateCrateTier({
    source: 'duel',
    outcome: 'victory',
    correctCount: 7,
    totalQuestions: 8,
    detailedScore: 1320,
    playerLevel: 10,
    difficulty: 'medium',
  })
  assert.equal(duelGoldEval.tier, 'gold')
  const goldSamples = sampleRolls({ evaluation: duelGoldEval, source: 'duel', count: 160 })
  assert.ok(Math.min(...goldSamples.xps) >= 400, `Duel gold min XP too low: ${Math.min(...goldSamples.xps)}`)
  assert.ok(Math.min(...goldSamples.coins) >= 200, `Duel gold min Coins too low: ${Math.min(...goldSamples.coins)}`)

  const arenaDiamondEval = evaluateCrateTier({
    source: 'arena',
    outcome: 'victory',
    correctCount: 8,
    totalQuestions: 8,
    detailedScore: 1750,
    playerLevel: 20,
    difficulty: 'hard',
  })
  assert.equal(arenaDiamondEval.tier, 'diamond')
  const diamondSamples = sampleRolls({ evaluation: arenaDiamondEval, source: 'arena', count: 160 })
  assert.ok(
    Math.min(...diamondSamples.xps) >= 950,
    `Arena diamond Lvl 20 min XP too low: ${Math.min(...diamondSamples.xps)}`
  )
  assert.ok(
    Math.min(...diamondSamples.coins) >= 500,
    `Arena diamond Lvl 20 min Coins too low: ${Math.min(...diamondSamples.coins)}`
  )
})

test('Duplicate fallback & Roulette strip reflect tier, mode, and config multipliers cleanly', () => {
  const evalGold = evaluateCrateTier({
    source: 'duel',
    outcome: 'victory',
    correctCount: 8,
    totalQuestions: 8,
    detailedScore: 1500,
    playerLevel: 12,
    difficulty: 'medium',
  })

  // Force cosmetic path to hit duplicateFallback by giving all items owned and zeroing currency weights via config
  const dupReward = rollCrateReward({
    evaluation: evalGold,
    source: 'duel',
    catalog: PLAY_AVATAR_CATALOG_SEEDS,
    ownedItemIds: ALL_CATALOG_IDS,
    ownedPassiveIds: ALL_PASSIVE_IDS,
    passivePowersEnabled: true,
    xpMultiplier: 0,
    coinsMultiplier: 0,
  })
  assert.equal(dupReward.kind, 'coins')
  assert.equal(dupReward.amount, 0)
  assert.ok(dupReward.duplicateFallback)

  const cfg = createDefaultImpactoPlayConfig()
  cfg.xpAdjustPct = 50
  cfg.event.enabled = true
  cfg.event.xpBonusPct = 100
  cfg.event.coinsBonusPct = 50
  const mults = getCrateRewardMultipliers(cfg, 'pirate')
  assert.equal(mults.xpMultiplier, 3)
  assert.equal(mults.coinsMultiplier, 1.5)
  assert.equal(mults.eventApplied, true)

  const boostedWinner = rollCrateReward({
    evaluation: evalGold,
    source: 'pirate',
    catalog: [],
    ownedItemIds: ALL_CATALOG_IDS,
    ownedPassiveIds: ALL_PASSIVE_IDS,
    passivePowersEnabled: false,
    xpMultiplier: mults.xpMultiplier,
    coinsMultiplier: mults.coinsMultiplier,
  })
  const strip = buildRouletteStrip({
    winner: boostedWinner,
    evaluation: evalGold,
    source: 'pirate',
    catalog: PLAY_AVATAR_CATALOG_SEEDS,
    passivePowersEnabled: true,
    xpMultiplier: mults.xpMultiplier,
    coinsMultiplier: mults.coinsMultiplier,
  })
  assert.equal(strip.items.length, 36)
  assert.equal(strip.items[strip.winnerIndex]?.id, boostedWinner.id)
  const xpDecoys = strip.items.filter((it, idx) => idx !== strip.winnerIndex && it.kind === 'xp')
  for (const d of xpDecoys) {
    assert.ok((d.amount || 0) >= 900, `Boosted roulette XP decoy should reflect 3x multiplier, got ${d.amount}`)
  }
})

import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'

import {
  CRATE_COIN_RANGES,
  CRATE_TIERS_ORDER,
  CRATE_XP_RANGES,
  SOLO_CRATE_WIN_MIN_ACCURACY_PCT,
  applyRolledTier,
  buildRouletteStrip,
  evaluateCrateTier,
  isSoloCrateVictory,
  resolveGeoCrateOutcome,
  rollCrateReward,
  rollCrateTier,
} from '../lib/impacto-play/rewardCrate.ts'
import { resolveRoomWinners } from '../lib/impacto-play/roomHistory.ts'
import { PLAY_AVATAR_CATALOG_SEEDS } from '../lib/impacto-play/avatarCatalogSeed.ts'
import { PASSIVE_POWER_IDS } from '../lib/impacto-play/passivePowers.ts'
import {
  DEFAULT_CRATE_DROP_CHANCE_PCT,
  createDefaultImpactoPlayConfig,
  getCrateRewardMultipliers,
  normalizeImpactoPlayConfig,
  buildPublicPlayConfigSummary,
} from '../lib/impacto-play/playConfig.ts'
import {
  computeEffectiveCrateChancePct,
  makeCratePityKey,
  resolveOrRollCrateDrop,
} from '../lib/impacto-play/rewardCrateServer.ts'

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
    includeSnakeItems: false,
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

test('Snake matches evaluate crate tiers fairly from Wood to Diamond and roll unified rewards', () => {
  const snakeWood = evaluateCrateTier({
    source: 'snake',
    outcome: 'defeat',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 170,
    playerLevel: 2,
    snakeStats: {
      mode: 'arena_global',
      finalRank: 8,
      isWinner: false,
      maxMass: 170,
      eliminations: 0,
      bonusGemsEaten: 0,
      megaCoresEaten: 0,
      durationSeconds: 45,
    },
  })
  assert.equal(snakeWood.tier, 'wood')

  const snakeSilver = evaluateCrateTier({
    source: 'snake',
    outcome: 'podium',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 1400,
    playerLevel: 12,
    snakeStats: {
      mode: 'arena_global',
      finalRank: 2,
      isWinner: false,
      maxMass: 1100,
      eliminations: 3,
      bonusGemsEaten: 6,
      megaCoresEaten: 1,
      durationSeconds: 180,
    },
  })
  assert.equal(snakeSilver.tier, 'silver')

  const snakeGold = evaluateCrateTier({
    source: 'snake',
    outcome: 'victory',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 1800,
    playerLevel: 10,
    snakeStats: {
      mode: 'arena_global',
      finalRank: 1,
      isWinner: true,
      maxMass: 1200,
      eliminations: 4,
      bonusGemsEaten: 6,
      megaCoresEaten: 1,
      durationSeconds: 180,
    },
  })
  assert.equal(snakeGold.tier, 'gold')

  const snakeDiamond = evaluateCrateTier({
    source: 'snake',
    outcome: 'victory',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 3400,
    playerLevel: 20,
    snakeStats: {
      mode: 'arena_global',
      finalRank: 1,
      isWinner: true,
      maxMass: 2200,
      eliminations: 6,
      bonusGemsEaten: 8,
      megaCoresEaten: 2,
      durationSeconds: 210,
    },
  })
  assert.equal(snakeDiamond.tier, 'diamond')

  const cfg = createDefaultImpactoPlayConfig()
  cfg.modes.snake.xpAdjustPct = 25
  const mults = getCrateRewardMultipliers(cfg, 'snake')
  assert.equal(mults.xpMultiplier, 1.25)

  const winner = rollCrateReward({
    evaluation: snakeDiamond,
    source: 'snake',
    catalog: PLAY_AVATAR_CATALOG_SEEDS,
    ownedItemIds: new Set(),
    ownedPassiveIds: new Set(),
    passivePowersEnabled: true,
    xpMultiplier: mults.xpMultiplier,
    coinsMultiplier: mults.coinsMultiplier,
  })
  const strip = buildRouletteStrip({
    winner,
    evaluation: snakeDiamond,
    source: 'snake',
    catalog: PLAY_AVATAR_CATALOG_SEEDS,
    passivePowersEnabled: true,
    xpMultiplier: mults.xpMultiplier,
    coinsMultiplier: mults.coinsMultiplier,
  })
  assert.equal(strip.items.length, 36)
  assert.equal(strip.items[strip.winnerIndex]?.id, winner.id)
})

test('Solo crate victory requires >= 70% accuracy across 5, 8, and 10 question matches', () => {
  assert.equal(SOLO_CRATE_WIN_MIN_ACCURACY_PCT, 70)
  // 5 questions: 3/5 = 60% (no), 4/5 = 80% (yes)
  assert.equal(isSoloCrateVictory(3, 5), false)
  assert.equal(isSoloCrateVictory(4, 5), true)
  // 8 questions: 5/8 = 63% (no), 6/8 = 75% (yes)
  assert.equal(isSoloCrateVictory(5, 8), false)
  assert.equal(isSoloCrateVictory(6, 8), true)
  // 10 questions: 6/10 = 60% (no), 7/10 = 70% (yes)
  assert.equal(isSoloCrateVictory(6, 10), false)
  assert.equal(isSoloCrateVictory(7, 10), true)
  // Clamping & edge safety
  assert.equal(isSoloCrateVictory(0, 5), false)
  assert.equal(isSoloCrateVictory(5, 5), true)
})

test('resolveRoomWinners identifies exclusive 1v1/classroom winners, 2v2 winning teams, and draws', () => {
  // 1v1 win vs loss
  const res1v1 = resolveRoomWinners(
    [
      { player_id: 'p1', player_name: 'Alice', detailed_score: 900, score: 5, has_forfeit: false, team: 'A' },
      { player_id: 'p2', player_name: 'Bob', detailed_score: 650, score: 4, has_forfeit: false, team: 'A' },
    ],
    '1v1'
  )
  assert.equal(res1v1.isDraw, false)
  assert.deepEqual(res1v1.winners.map(w => w.playerId), ['p1'])

  // 1v1 draw -> isDraw = true
  const resDraw = resolveRoomWinners(
    [
      { player_id: 'p1', player_name: 'Alice', detailed_score: 800, score: 4, has_forfeit: false, team: 'A' },
      { player_id: 'p2', player_name: 'Bob', detailed_score: 800, score: 4, has_forfeit: false, team: 'A' },
    ],
    '1v1'
  )
  assert.equal(resDraw.isDraw, true)

  // 2v2 team win (Team B wins total even if Team A has highest individual scorer)
  const res2v2 = resolveRoomWinners(
    [
      { player_id: 'a1', player_name: 'A1', detailed_score: 1000, score: 5, has_forfeit: false, team: 'A' },
      { player_id: 'a2', player_name: 'A2', detailed_score: 200, score: 1, has_forfeit: false, team: 'A' },
      { player_id: 'b1', player_name: 'B1', detailed_score: 700, score: 4, has_forfeit: false, team: 'B' },
      { player_id: 'b2', player_name: 'B2', detailed_score: 650, score: 4, has_forfeit: false, team: 'B' },
    ],
    '2v2'
  )
  assert.equal(res2v2.teamSummary?.winningTeam, 'B')

  // 2v2 team draw
  const res2v2Draw = resolveRoomWinners(
    [
      { player_id: 'a1', player_name: 'A1', detailed_score: 600, score: 3, has_forfeit: false, team: 'A' },
      { player_id: 'b1', player_name: 'B1', detailed_score: 600, score: 3, has_forfeit: false, team: 'B' },
    ],
    '2v2'
  )
  assert.equal(res2v2Draw.teamSummary?.winningTeam, 'draw')
})

test('rewardCrateChancePct defaults to 20%, clamps between 0 and 100, and exposes summary', () => {
  const def = createDefaultImpactoPlayConfig()
  assert.equal(DEFAULT_CRATE_DROP_CHANCE_PCT, 20)
  assert.equal(def.rewardCrateChancePct, 20)
  assert.equal(buildPublicPlayConfigSummary(def, false).rewardCrateChancePct, 20)

  const clampedLow = normalizeImpactoPlayConfig({ rewardCrateChancePct: -35 })
  assert.equal(clampedLow.rewardCrateChancePct, 0)

  const clampedHigh = normalizeImpactoPlayConfig({ rewardCrateChancePct: 180 })
  assert.equal(clampedHigh.rewardCrateChancePct, 100)

  const custom = normalizeImpactoPlayConfig({ rewardCrateChancePct: 37.6 })
  assert.equal(custom.rewardCrateChancePct, 38)
})

test('resolveOrRollCrateDrop rolls idempotently per player and match for 0%, 100%, and persisted rolls', async () => {
  const store = new Map()
  const makeMockSb = () => ({
    from: () => ({
      select: () => ({
        in: async (_col, keys) => ({
          data: keys
            .filter(k => store.has(k))
            .map(k => ({ chave: k, valor: store.get(k) })),
        }),
        eq: (_col, key) => ({
          maybeSingle: async () => ({
            data: store.has(key) ? { valor: store.get(key) } : null,
          }),
        }),
      }),
      insert: async row => {
        if (store.has(row.chave)) {
          return { error: { message: 'duplicate' } }
        }
        store.set(row.chave, row.valor)
        return { error: null }
      },
    }),
  })
  const sb = makeMockSb()

  const never = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p1',
    source: 'solo',
    matchId: 'm0',
    chancePct: 0,
  })
  assert.equal(never.eligible, false)
  assert.equal(never.chancePct, 0)
  assert.equal(never.alreadyRolled, false)

  // Subsequent check preserves persisted false even if config later becomes 100%
  const persistedFalse = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p1',
    source: 'solo',
    matchId: 'm0',
    chancePct: 100,
  })
  assert.equal(persistedFalse.eligible, false)
  assert.equal(persistedFalse.alreadyRolled, true)

  const always = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p1',
    source: 'duel',
    matchId: 'm100',
    chancePct: 100,
  })
  assert.equal(always.eligible, true)
  assert.equal(always.chancePct, 100)

  // Legacy/already-claimed crate always counts as eligible
  store.set('play_crate:p1:arena:m_claimed', { winner: { id: 'xp-common-50' } })
  const claimed = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p1',
    source: 'arena',
    matchId: 'm_claimed',
    chancePct: 0,
  })
  assert.equal(claimed.eligible, true)
  assert.equal(claimed.alreadyClaimed, true)
})

test('Quiz, Snake, and Admin settings enforce % crate drops on any match while preserving Pirate passive crate', () => {
  const read = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

  const crateApi = read('app/api/impacto-play/reward-crate/route.ts')
  assert.match(crateApi, /resolveOrRollCrateDrop\(/)
  assert.doesNotMatch(crateApi, /duel\.winner_id !== actor\.playerId/)
  assert.doesNotMatch(crateApi, /if \(!isSoloCrateVictory\(correctCount, totalQuestions\)\)/)
  assert.match(crateApi, /hasPirateTreasureUnlock\(sb, actor\.playerId, matchId\)/)

  const soloAnswerApi = read('app/api/impacto-play/solo/answer/route.ts')
  assert.match(soloAnswerApi, /resolveOrRollCrateDrop/)
  assert.match(soloAnswerApi, /crateEligible:\s*crateDrop\.eligible/)

  const duelApi = read('app/api/impacto-play/duels/[duelId]/route.ts')
  assert.match(duelApi, /resolveOrRollCrateDrop/)
  assert.match(duelApi, /crateEligible:\s*duelCrateDrop\?\.eligible/)

  const roomApi = read('app/api/impacto-play/rooms/[roomId]/route.ts')
  assert.match(roomApi, /resolveOrRollCrateDrop/)
  assert.match(roomApi, /myCrateEligible/)
  assert.match(roomApi, /isClassroomHost/)
  assert.doesNotMatch(roomApi, /room\.status === 'finished' &&\s*!isHost &&/)

  const snakeStats = read('lib/impacto-play/snake/snakeStatsServer.ts')
  assert.match(snakeStats, /resolveOrRollCrateDrop/)
  assert.match(snakeStats, /const crateEligible = crateDrop\.eligible/)
  assert.match(snakeStats, /getImpactoPlayConfig\(\{\s*bypassCache:\s*true\s*\}\)/)

  const snakeFinishApi = read('app/api/impacto-play/snake/matches/finish/route.ts')
  assert.doesNotMatch(snakeFinishApi, /alreadyRecorded:\s*true[\s\S]*crateEligible:\s*true/)
  assert.doesNotMatch(snakeFinishApi, /receiptVal\?\.crateEligible && receiptVal\?\.isWinner/)

  const snakeClient = read('components/impacto-play/snake/SnakeArenaClient.tsx')
  assert.match(snakeClient, /survivalEliminatedRankRef/)
  assert.match(snakeClient, /hasTeamDraw/)
  assert.match(snakeClient, /hasIndividualTopTie/)
  assert.doesNotMatch(snakeClient, /isWinner:\s*isCrateEligible/)

  const snakeCinematic = read('components/impacto-play/snake/SnakeMatchFinishCinematic.tsx')
  assert.doesNotMatch(snakeCinematic, /Boolean\(summary\.isWinner\) \|\| (?:rank|summary\.finalRank) === 1/)

  const duelPage = read('app/impacto-play/duelos/[duelId]/page.tsx')
  assert.match(duelPage, /canClaimDuelCrate/)

  const arenaPage = read('app/impacto-play/arena/[roomId]/page.tsx')
  assert.match(arenaPage, /canClaimArenaCrate/)
  assert.match(arenaPage, /roomCrateEligible/)
  assert.match(arenaPage, /isClassroomHost/)
  assert.doesNotMatch(arenaPage, /canClaimArenaCrate = Boolean\(\s*!isHost &&/)

  const soloPage = read('app/impacto-play/solo/page.tsx')
  assert.match(soloPage, /canClaimSoloCrate/)

  const economyTab = read('components/impacto-play/admin/EconomySettingsTab.tsx')
  assert.match(economyTab, /rewardCrateChancePct/)
  assert.match(economyTab, /play-crate-chance-slider/)
})

test('computeEffectiveCrateChancePct and pity counter prevent unlucky streaks across modes while respecting 0% and 100%', async () => {
  assert.equal(computeEffectiveCrateChancePct(0, 0), 0)
  assert.equal(computeEffectiveCrateChancePct(0, 10), 0)
  assert.equal(computeEffectiveCrateChancePct(100, 0), 100)

  // At 60%: 1st try is 60%, after 1 miss guaranteed 100%
  assert.equal(computeEffectiveCrateChancePct(60, 0), 60)
  assert.equal(computeEffectiveCrateChancePct(60, 1), 100)

  // At 35%: 1st try 35%, 2nd escalated, 3rd (after 2 misses) guaranteed 100%
  assert.equal(computeEffectiveCrateChancePct(35, 0), 35)
  assert.ok(computeEffectiveCrateChancePct(35, 1) > 35)
  assert.equal(computeEffectiveCrateChancePct(35, 2), 100)

  // At 20%: guaranteed by 5th match (after 4 misses)
  assert.equal(computeEffectiveCrateChancePct(20, 0), 20)
  assert.equal(computeEffectiveCrateChancePct(20, 4), 100)

  // Simulated pity flow across mixed modes using upsert-capable mock store
  const store = new Map()
  const sb = {
    from: () => ({
      select: () => ({
        in: async (_col, keys) => ({
          data: keys
            .filter(k => store.has(k))
            .map(k => ({ chave: k, valor: store.get(k) })),
        }),
        eq: (_col, key) => ({
          maybeSingle: async () => ({
            data: store.has(key) ? { valor: store.get(key) } : null,
          }),
        }),
      }),
      insert: async row => {
        if (store.has(row.chave)) return { error: { message: 'duplicate' } }
        store.set(row.chave, row.valor)
        return { error: null }
      },
      upsert: async row => {
        store.set(row.chave, row.valor)
        return { error: null }
      },
    }),
  }

  // Seed 1 prior miss at 60%: next match across ANY mode must guarantee a crate and reset pity to 0
  const pityKey = makeCratePityKey('p_streak')
  store.set(pityKey, { misses: 1 })

  const guaranteed = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p_streak',
    source: 'snake',
    matchId: 'm_pity_1',
    chancePct: 60,
  })
  assert.equal(guaranteed.eligible, true)
  assert.equal(guaranteed.effectiveChancePct, 100)
  assert.equal(store.get(pityKey)?.misses, 0)

  // Re-reading the same matchId must remain idempotent and not change pity
  const rerun = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p_streak',
    source: 'snake',
    matchId: 'm_pity_1',
    chancePct: 60,
  })
  assert.equal(rerun.eligible, true)
  assert.equal(rerun.alreadyRolled, true)
  assert.equal(store.get(pityKey)?.misses, 0)
})

function expectedTierQuality(weights) {
  return (
    weights.wood * 1 +
    weights.bronze * 2 +
    weights.silver * 3 +
    weights.gold * 4 +
    weights.diamond * 5
  ) / 100
}

function sumTierWeights(weights) {
  return CRATE_TIERS_ORDER.reduce((s, t) => s + weights[t], 0)
}

test('Calibrated tierWeights sum to 100, reward Victory with higher Gold/Diamond %, and decay monotonically by position', () => {
  // 10-player Classroom Arena: ranks 1..10 should strictly decrease in expected crate quality
  const arenaEvals = []
  for (let rank = 1; rank <= 10; rank++) {
    const outcome = rank === 1 ? 'victory' : rank <= 3 ? 'podium' : 'defeat'
    const correctCount = Math.max(1, 9 - Math.floor(rank * 0.7))
    const ev = evaluateCrateTier({
      source: 'arena',
      outcome,
      correctCount,
      totalQuestions: 8,
      detailedScore: Math.max(150, 1600 - rank * 130),
      playerLevel: 10,
      difficulty: 'medium',
      rank,
      totalParticipants: 10,
    })
    assert.equal(sumTierWeights(ev.tierWeights), 100, `Arena rank ${rank} weights must sum to 100`)
    arenaEvals.push({ rank, ev, q: expectedTierQuality(ev.tierWeights) })
  }

  // Victory has 0% Wood and high Gold + Diamond rate
  assert.equal(arenaEvals[0].ev.tierWeights.wood, 0)
  assert.ok(arenaEvals[0].ev.tierWeights.gold + arenaEvals[0].ev.tierWeights.diamond >= 50)

  for (let i = 1; i < arenaEvals.length; i++) {
    assert.ok(
      arenaEvals[i - 1].q > arenaEvals[i].q,
      `Arena rank ${arenaEvals[i - 1].rank} (${arenaEvals[i - 1].q.toFixed(2)}) must exceed rank ${arenaEvals[i].rank} (${arenaEvals[i].q.toFixed(2)})`
    )
  }

  // Duel 1v1: Victory > Draw > Defeat (and 2-player defeat is NOT podium)
  const duelWin = evaluateCrateTier({
    source: 'duel',
    outcome: 'victory',
    correctCount: 7,
    totalQuestions: 8,
    detailedScore: 1300,
    playerLevel: 5,
    difficulty: 'medium',
    rank: 1,
    totalParticipants: 2,
  })
  const duelDraw = evaluateCrateTier({
    source: 'duel',
    outcome: 'draw',
    correctCount: 7,
    totalQuestions: 8,
    detailedScore: 1300,
    playerLevel: 5,
    difficulty: 'medium',
    rank: 1,
    totalParticipants: 2,
  })
  const duelLoss = evaluateCrateTier({
    source: 'duel',
    outcome: 'defeat',
    correctCount: 6,
    totalQuestions: 8,
    detailedScore: 1000,
    playerLevel: 5,
    difficulty: 'medium',
    rank: 2,
    totalParticipants: 2,
  })
  assert.equal(sumTierWeights(duelWin.tierWeights), 100)
  assert.equal(sumTierWeights(duelDraw.tierWeights), 100)
  assert.equal(sumTierWeights(duelLoss.tierWeights), 100)
  assert.ok(expectedTierQuality(duelWin.tierWeights) > expectedTierQuality(duelDraw.tierWeights))
  assert.ok(expectedTierQuality(duelDraw.tierWeights) > expectedTierQuality(duelLoss.tierWeights))
  assert.ok(duelLoss.tierWeights.wood >= 30, '1v1 defeat should mostly roll Wood/Bronze')

  // Snake 10-player arena: 1st > 2nd > 3rd > 5th > 9th; Snake 1v1 loss < 10-player 2nd place
  const snakeRanks = [1, 2, 3, 5, 9].map(rank => {
    const ev = evaluateCrateTier({
      source: 'snake',
      outcome: rank === 1 ? 'victory' : rank <= 3 ? 'podium' : 'defeat',
      correctCount: 1,
      totalQuestions: 1,
      detailedScore: Math.max(180, 2200 - rank * 200),
      playerLevel: 8,
      rank,
      totalParticipants: 10,
      snakeStats: {
        mode: 'arena_global',
        finalRank: rank,
        totalParticipants: 10,
        isWinner: rank === 1,
        maxMass: Math.max(180, 1800 - rank * 160),
        eliminations: Math.max(0, 6 - rank),
        bonusGemsEaten: Math.max(0, 6 - rank),
        megaCoresEaten: rank <= 3 ? 1 : 0,
        durationSeconds: 180,
      },
    })
    assert.equal(sumTierWeights(ev.tierWeights), 100)
    return { rank, ev, q: expectedTierQuality(ev.tierWeights) }
  })
  for (let i = 1; i < snakeRanks.length; i++) {
    assert.ok(snakeRanks[i - 1].q > snakeRanks[i].q)
  }

  const snake1v1Loss = evaluateCrateTier({
    source: 'snake',
    outcome: 'defeat',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 600,
    playerLevel: 8,
    rank: 2,
    totalParticipants: 2,
    snakeStats: {
      mode: 'duelo_1v1',
      finalRank: 2,
      totalParticipants: 2,
      isWinner: false,
      maxMass: 600,
      eliminations: 1,
      durationSeconds: 140,
    },
  })
  assert.ok(snakeRanks[1].q > expectedTierQuality(snake1v1Loss.tierWeights))

  // Snake Team mode: 1st team > 2nd team > 4th team
  const team1 = evaluateCrateTier({
    source: 'snake',
    outcome: 'victory',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 1200,
    playerLevel: 5,
    rank: 2,
    totalParticipants: 12,
    teamBased: true,
    teamRank: 1,
    totalTeams: 4,
    snakeStats: { mode: 'equipes', maxMass: 1000, eliminations: 3, durationSeconds: 180 },
  })
  const team2 = evaluateCrateTier({
    source: 'snake',
    outcome: 'podium',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 950,
    playerLevel: 5,
    rank: 4,
    totalParticipants: 12,
    teamBased: true,
    teamRank: 2,
    totalTeams: 4,
    snakeStats: { mode: 'equipes', maxMass: 850, eliminations: 2, durationSeconds: 180 },
  })
  const team4 = evaluateCrateTier({
    source: 'snake',
    outcome: 'defeat',
    correctCount: 1,
    totalQuestions: 1,
    detailedScore: 400,
    playerLevel: 5,
    rank: 11,
    totalParticipants: 12,
    teamBased: true,
    teamRank: 4,
    totalTeams: 4,
    snakeStats: { mode: 'equipes', maxMass: 350, eliminations: 0, durationSeconds: 180 },
  })
  assert.ok(expectedTierQuality(team1.tierWeights) > expectedTierQuality(team2.tierWeights))
  assert.ok(expectedTierQuality(team2.tierWeights) > expectedTierQuality(team4.tierWeights))

  // Solo never grants Gold or Diamond, and 100% accuracy has higher quality than 80% > 40%
  const solo40 = evaluateCrateTier({
    source: 'solo',
    outcome: 'solo',
    correctCount: 2,
    totalQuestions: 5,
    detailedScore: 260,
    playerLevel: 10,
    difficulty: 'medium',
  })
  const solo80 = evaluateCrateTier({
    source: 'solo',
    outcome: 'solo',
    correctCount: 4,
    totalQuestions: 5,
    detailedScore: 700,
    playerLevel: 10,
    difficulty: 'medium',
  })
  const solo100 = evaluateCrateTier({
    source: 'solo',
    outcome: 'solo',
    correctCount: 8,
    totalQuestions: 8,
    detailedScore: 1500,
    playerLevel: 10,
    difficulty: 'hard',
  })
  assert.equal(solo100.tierWeights.gold, 0)
  assert.equal(solo100.tierWeights.diamond, 0)
  assert.ok(expectedTierQuality(solo100.tierWeights) > expectedTierQuality(solo80.tierWeights))
  assert.ok(expectedTierQuality(solo80.tierWeights) > expectedTierQuality(solo40.tierWeights))

  // Pirate: Hard Duel > Solo
  const pirateSolo = evaluateCrateTier({
    source: 'pirate',
    outcome: 'solo',
    correctCount: 3,
    totalQuestions: 3,
    detailedScore: 420,
    playerLevel: 10,
    difficulty: 'medium',
    pirateMatchMode: 'solo',
  })
  const pirateHardArena = evaluateCrateTier({
    source: 'pirate',
    outcome: 'victory',
    correctCount: 3,
    totalQuestions: 3,
    detailedScore: 750,
    playerLevel: 10,
    difficulty: 'hard',
    pirateMatchMode: 'arena',
  })
  assert.equal(sumTierWeights(pirateSolo.tierWeights), 100)
  assert.equal(sumTierWeights(pirateHardArena.tierWeights), 100)
  assert.ok(expectedTierQuality(pirateHardArena.tierWeights) > expectedTierQuality(pirateSolo.tierWeights))
})

test('rollCrateTier, applyRolledTier, and resolveOrRollCrateDrop persist rolled tier idempotently', async () => {
  const winEval = evaluateCrateTier({
    source: 'duel',
    outcome: 'victory',
    correctCount: 8,
    totalQuestions: 8,
    detailedScore: 1650,
    playerLevel: 15,
    difficulty: 'hard',
    rank: 1,
    totalParticipants: 2,
  })

  for (let i = 0; i < 40; i++) {
    const t = rollCrateTier(winEval, i / 40)
    assert.notEqual(t, 'wood', 'Victory must never roll wood tier')
    const applied = applyRolledTier(winEval, t, 15, 'victory')
    assert.equal(applied.tier, t)
    assert.deepEqual(applied.tierWeights, winEval.tierWeights)
  }

  const store = new Map()
  const sb = {
    from: () => ({
      select: () => ({
        in: async (_col, keys) => ({
          data: keys
            .filter(k => store.has(k))
            .map(k => ({ chave: k, valor: store.get(k) })),
        }),
        eq: (_col, key) => ({
          maybeSingle: async () => ({
            data: store.has(key) ? { valor: store.get(key) } : null,
          }),
        }),
      }),
      insert: async row => {
        if (store.has(row.chave)) return { error: { message: 'duplicate' } }
        store.set(row.chave, row.valor)
        return { error: null }
      },
      upsert: async row => {
        store.set(row.chave, row.valor)
        return { error: null }
      },
    }),
  }

  const first = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p_tier_1',
    source: 'arena',
    matchId: 'room_1',
    chancePct: 100,
    evaluationInput: {
      source: 'arena',
      outcome: 'victory',
      correctCount: 8,
      totalQuestions: 8,
      detailedScore: 1650,
      playerLevel: 12,
      difficulty: 'hard',
      rank: 1,
      totalParticipants: 12,
    },
  })
  assert.equal(first.eligible, true)
  assert.ok(first.tier && first.tier !== 'wood')
  assert.equal(sumTierWeights(first.tierWeights), 100)

  const second = await resolveOrRollCrateDrop({
    sb,
    playerId: 'p_tier_1',
    source: 'arena',
    matchId: 'room_1',
    chancePct: 100,
  })
  assert.equal(second.eligible, true)
  assert.equal(second.alreadyRolled, true)
  assert.equal(second.tier, first.tier)
  assert.deepEqual(second.tierWeights, first.tierWeights)
})

test('resolveGeoCrateOutcome handles solo, victory, draw, podium, teams, and defeat cleanly', () => {
  assert.equal(
    resolveGeoCrateOutcome({ isSolo: true, isWinner: true, rank: 1, totalParticipants: 1 }),
    'solo'
  )
  assert.equal(
    resolveGeoCrateOutcome({ isSolo: false, isWinner: true, rank: 1, totalParticipants: 2 }),
    'victory'
  )
  assert.equal(
    resolveGeoCrateOutcome({ isSolo: false, isWinner: false, isDraw: true, rank: 1, totalParticipants: 2 }),
    'draw'
  )
  assert.equal(
    resolveGeoCrateOutcome({ isSolo: false, isWinner: false, rank: 2, totalParticipants: 2 }),
    'defeat'
  )
  assert.equal(
    resolveGeoCrateOutcome({ isSolo: false, isWinner: false, rank: 2, totalParticipants: 6 }),
    'podium'
  )
  assert.equal(
    resolveGeoCrateOutcome({ isSolo: false, isWinner: false, rank: 3, totalParticipants: 3 }),
    'defeat'
  )
  assert.equal(
    resolveGeoCrateOutcome({ isSolo: false, isWinner: false, rank: 3, totalParticipants: 4 }),
    'podium'
  )
  assert.equal(
    resolveGeoCrateOutcome({
      isSolo: false,
      isWinner: false,
      rank: 5,
      totalParticipants: 10,
      teamBased: true,
      teamRank: 2,
      totalTeams: 4,
    }),
    'podium'
  )
})

test('Impacto - Geo Solo crates cap at Silver, scale monotonically by score %, and reward hardcore/daily', () => {
  const zero = evaluateCrateTier({
    source: 'geoguess',
    outcome: 'solo',
    correctCount: 0,
    totalQuestions: 5,
    detailedScore: 0,
    playerLevel: 5,
    totalParticipants: 1,
    geoStats: { mode: 'explorador_mundial', isSolo: true, totalScore: 0, maxPossibleScore: 25000, roundsPlayed: 5 },
  })
  assert.equal(zero.tier, 'wood')
  assert.equal(zero.isSolo, true)
  assert.equal(zero.tierWeights.wood, 100)

  const bands = [5000, 8500, 10000, 15000, 20000, 24500].map(score => {
    const ev = evaluateCrateTier({
      source: 'geoguess',
      outcome: 'solo',
      correctCount: Math.round((score / 25000) * 5),
      totalQuestions: 5,
      detailedScore: score,
      playerLevel: 8,
      totalParticipants: 1,
      geoStats: {
        mode: 'explorador_mundial',
        isSolo: true,
        totalScore: score,
        maxPossibleScore: 25000,
        roundsPlayed: 5,
        countriesHit: Math.round((score / 25000) * 5),
      },
    })
    assert.equal(ev.isSolo, true)
    assert.equal(ev.tierWeights.gold, 0, 'Geo Solo must never grant Gold')
    assert.equal(ev.tierWeights.diamond, 0, 'Geo Solo must never grant Diamond')
    assert.equal(sumTierWeights(ev.tierWeights), 100)
    return { score, ev, q: expectedTierQuality(ev.tierWeights) }
  })

  for (let i = 1; i < bands.length; i++) {
    assert.ok(
      bands[i].q > bands[i - 1].q,
      `Geo Solo ${bands[i].score} (${bands[i].q.toFixed(2)}) must exceed ${bands[i - 1].score} (${bands[i - 1].q.toFixed(2)})`
    )
  }

  assert.match(bands.find(b => b.score === 10000).ev.positionLabel, /\(Bronze\)/)
  assert.match(bands.find(b => b.score === 15000).ev.positionLabel, /\(Prata\)/)
  assert.match(bands.find(b => b.score === 20000).ev.positionLabel, /\(Ouro\)/)
  assert.match(bands.find(b => b.score === 24500).ev.positionLabel, /\(Platina!\)/)

  const dailyHigh = evaluateCrateTier({
    source: 'geoguess',
    outcome: 'solo',
    correctCount: 5,
    totalQuestions: 5,
    detailedScore: 24500,
    playerLevel: 8,
    totalParticipants: 1,
    geoStats: {
      mode: 'desafio_diario',
      isSolo: true,
      totalScore: 24500,
      maxPossibleScore: 25000,
      roundsPlayed: 5,
      countriesHit: 5,
    },
  })
  assert.equal(dailyHigh.tierWeights.gold, 0)
  assert.equal(dailyHigh.tierWeights.diamond, 0)
  assert.ok(expectedTierQuality(dailyHigh.tierWeights) > bands[bands.length - 1].q)

  // Solo applyRolledTier uses Solo rarity base for Wood/Bronze (no Legendary leak on Wood)
  const appliedWood = applyRolledTier(zero, 'wood', 5, 'solo')
  assert.equal(appliedWood.rarityWeights.legendary, 0)
})

test('Impacto - Geo Multiplayer crates calibrate Victory > Draw > Defeat, decay by rank, and support teams/zero-country score', () => {
  // Anti-AFK: 0 pts in multiplayer is strictly 100% Wood
  const zeroMp = evaluateCrateTier({
    source: 'geoguess',
    outcome: 'defeat',
    correctCount: 0,
    totalQuestions: 5,
    detailedScore: 0,
    playerLevel: 10,
    rank: 2,
    totalParticipants: 2,
    geoStats: { mode: 'duelo_geografico', isSolo: false, totalScore: 0, maxPossibleScore: 25000, roundsPlayed: 5 },
  })
  assert.equal(zeroMp.tier, 'wood')
  assert.equal(zeroMp.tierWeights.wood, 100)

  // Real score with 0 countriesHit must NOT be punished as AFK 100% Wood
  const scoredNoCountry = evaluateCrateTier({
    source: 'geoguess',
    outcome: 'defeat',
    correctCount: 0,
    totalQuestions: 5,
    detailedScore: 11000,
    playerLevel: 10,
    rank: 2,
    totalParticipants: 2,
    geoStats: {
      mode: 'duelo_geografico',
      isSolo: false,
      totalScore: 11000,
      maxPossibleScore: 25000,
      roundsPlayed: 5,
      countriesHit: 0,
    },
  })
  assert.ok(scoredNoCountry.tierWeights.bronze > 0 || scoredNoCountry.tierWeights.silver > 0)
  assert.ok(scoredNoCountry.tierWeights.wood < 100)

  // Duel 1v1: Victory > Draw > Defeat
  const duelWin = evaluateCrateTier({
    source: 'geoguess',
    outcome: 'victory',
    correctCount: 4,
    totalQuestions: 5,
    detailedScore: 20000,
    playerLevel: 8,
    rank: 1,
    totalParticipants: 2,
    geoStats: { mode: 'duelo_geografico', isSolo: false, totalScore: 20000, maxPossibleScore: 25000, roundsPlayed: 5, countriesHit: 4 },
  })
  const duelDraw = evaluateCrateTier({
    source: 'geoguess',
    outcome: 'draw',
    correctCount: 4,
    totalQuestions: 5,
    detailedScore: 20000,
    playerLevel: 8,
    rank: 1,
    totalParticipants: 2,
    geoStats: { mode: 'duelo_geografico', isSolo: false, isDraw: true, totalScore: 20000, maxPossibleScore: 25000, roundsPlayed: 5, countriesHit: 4 },
  })
  const duelLoss = evaluateCrateTier({
    source: 'geoguess',
    outcome: 'defeat',
    correctCount: 3,
    totalQuestions: 5,
    detailedScore: 15000,
    playerLevel: 8,
    rank: 2,
    totalParticipants: 2,
    geoStats: { mode: 'duelo_geografico', isSolo: false, totalScore: 15000, maxPossibleScore: 25000, roundsPlayed: 5, countriesHit: 3 },
  })
  assert.equal(duelWin.tierWeights.wood, 0)
  assert.ok(expectedTierQuality(duelWin.tierWeights) > expectedTierQuality(duelDraw.tierWeights))
  assert.ok(expectedTierQuality(duelDraw.tierWeights) > expectedTierQuality(duelLoss.tierWeights))

  // 10-player World Battle monotonic rank decay
  const ranks = Array.from({ length: 10 }, (_, idx) => idx + 1).map(rank => {
    const score = Math.max(2000, 24000 - rank * 2100)
    const outcome = resolveGeoCrateOutcome({ isSolo: false, isWinner: rank === 1, rank, totalParticipants: 10 })
    const ev = evaluateCrateTier({
      source: 'geoguess',
      outcome,
      correctCount: Math.max(0, 6 - Math.ceil(rank * 0.5)),
      totalQuestions: 5,
      detailedScore: score,
      playerLevel: 8,
      rank,
      totalParticipants: 10,
      geoStats: {
        mode: 'world_battle',
        isSolo: false,
        totalScore: score,
        maxPossibleScore: 25000,
        roundsPlayed: 5,
        countriesHit: Math.max(0, 6 - Math.ceil(rank * 0.5)),
      },
    })
    assert.equal(sumTierWeights(ev.tierWeights), 100)
    return { rank, q: expectedTierQuality(ev.tierWeights) }
  })
  for (let i = 1; i < ranks.length; i++) {
    assert.ok(ranks[i - 1].q > ranks[i].q, `Rank ${ranks[i - 1].rank} must exceed rank ${ranks[i].rank}`)
  }

  // Interclasses team mode: 1st team > 2nd team > 4th team
  const teamScores = [1, 2, 4].map(teamRank => {
    const outcome = resolveGeoCrateOutcome({
      isSolo: false,
      isWinner: teamRank === 1,
      rank: teamRank * 2,
      totalParticipants: 12,
      teamBased: true,
      teamRank,
      totalTeams: 4,
    })
    return expectedTierQuality(
      evaluateCrateTier({
        source: 'geoguess',
        outcome,
        correctCount: Math.max(1, 5 - teamRank),
        totalQuestions: 5,
        detailedScore: Math.max(6000, 22000 - teamRank * 3500),
        playerLevel: 8,
        rank: teamRank * 2,
        totalParticipants: 12,
        teamBased: true,
        teamRank,
        totalTeams: 4,
        geoStats: {
          mode: 'interclasses',
          isSolo: false,
          totalScore: Math.max(6000, 22000 - teamRank * 3500),
          maxPossibleScore: 25000,
          roundsPlayed: 5,
          countriesHit: Math.max(1, 5 - teamRank),
          teamBased: true,
          teamRank,
          totalTeams: 4,
        },
      }).tierWeights
    )
  })
  assert.ok(teamScores[0] > teamScores[1] && teamScores[1] > teamScores[2])
})

test('Impacto - Geo wiring aligns storageServer, reward-crate API, modal, lobby, admin, and history', () => {
  const read = rel => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8')

  const storageSrc = read('lib/impacto-play/geoguess/storageServer.ts')
  assert.match(storageSrc, /getImpactoPlayConfig\(\{\s*bypassCache:\s*true\s*\}\)/)
  assert.match(storageSrc, /resolveGeoCrateOutcome/)
  assert.match(storageSrc, /isValidGeoMatch && !isVoluntaryEarlyExit/)
  assert.match(storageSrc, /crateTierWeights/)
  assert.match(storageSrc, /cratePositionLabel/)
  assert.match(storageSrc, /geoStats:\s*\{/)

  const crateApi = read('app/api/impacto-play/reward-crate/route.ts')
  assert.match(crateApi, /resolveGeoCrateOutcome/)
  assert.match(crateApi, /voluntary_left/)
  assert.match(crateApi, /geoStats/)
  assert.doesNotMatch(crateApi, /Math\.max\(1,\s*Number\(resolved\.countriesHit/)

  const modalSrc = read('components/impacto-play/RewardCrateModal.tsx')
  assert.match(modalSrc, /Expedição Solo!/)

  const podiumSrc = read('components/impacto-play/geoguess/GeoPodiumCeremony.tsx')
  assert.match(podiumSrc, /summary\.isSpectatorSummary/)
  assert.match(podiumSrc, /summary\.cratePositionLabel/)

  const economySrc = read('components/impacto-play/admin/EconomySettingsTab.tsx')
  assert.match(economySrc, /Impacto - Geo/)
  assert.match(economySrc, /Quiz, Snake & Geo/)

  const historySrc = read('components/impacto-play/history/RewardCratesHistoryView.tsx')
  assert.match(historySrc, /Impacto - Geo/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  ALL_SNAKE_GAME_MODES,
  DEFAULT_SNAKE_BANNER_DURATION_MS,
  DEFAULT_SNAKE_BOT_COUNT,
  DEFAULT_SNAKE_POWER_DURATION_MS,
  MAX_SNAKE_BANNER_DURATION_MS,
  MAX_SNAKE_BOT_COUNT,
  MAX_SNAKE_POWER_DURATION_MS,
  MIN_SNAKE_BANNER_DURATION_MS,
  MIN_SNAKE_POWER_DURATION_MS,
  PLAY_REWARD_SOURCES,
  buildAdjustedRewardsPreview,
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  getCrateRewardMultipliers,
  getEffectiveRewardMultipliers,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'
import { ALL_SNAKE_POWER_IDS } from '../lib/impacto-play/snake/types.ts'
import { buildSnakeCatalog } from '../lib/impacto-play/snake/cosmeticsMeta.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('playConfig inclui origem snake independente e defaults completos multi-jogos', () => {
  assert.ok(PLAY_REWARD_SOURCES.includes('snake'))

  const def = createDefaultImpactoPlayConfig()
  assert.deepEqual(def.modes.snake, { xpAdjustPct: 0, coinsAdjustPct: 0 })
  assert.equal(def.rules.snakeEnabled, true)
  assert.equal(def.rules.snakeBotsEnabled, true)
  assert.equal(def.rules.snakeAllowStudentCreateRoom, true)
  assert.deepEqual(def.rules.snakeAllowedModes, ALL_SNAKE_GAME_MODES)
  assert.equal(def.rules.snakeAllowedModes.length, 7)
  assert.equal(def.rules.snakePowersEnabled, true)
  assert.deepEqual(def.rules.snakeAllowedPowers, ALL_SNAKE_POWER_IDS)
  assert.equal(def.rules.snakeAllowedPowers.length, 19)
  assert.equal(def.rules.snakePowerDurationMs, DEFAULT_SNAKE_POWER_DURATION_MS)
  assert.equal(def.rules.snakePowerBannerDurationMs, DEFAULT_SNAKE_BANNER_DURATION_MS)
  assert.equal(def.rules.snakeDefaultBotDifficulty, 'medium')
  assert.equal(def.rules.snakeDefaultBotCount, DEFAULT_SNAKE_BOT_COUNT)
  assert.equal(def.rules.snakeDefaultDurationSec, 240)
  assert.equal(def.rules.snakeDefaultStartingMass, 160)
  assert.equal(def.rules.snakeMinesEnabledByDefault, true)
  assert.equal(def.rules.snakeWeathersEnabled, true)
  assert.equal(def.rules.snakeShopEnabled, true)
  assert.equal(def.rules.snakeShopPriceAdjustPct, 0)
  assert.equal(def.push.snakeDuelsEnabled, true)
})

test('normalizeImpactoPlayConfig aplica clamping seguro para todas as regras do IMPACTO - Snake', () => {
  const normalized = normalizeImpactoPlayConfig({
    modes: {
      live: { xpAdjustPct: -20, coinsAdjustPct: 0 },
      snake: { xpAdjustPct: 50, coinsAdjustPct: 100 },
    },
    rules: {
      snakeEnabled: false,
      snakeBotsEnabled: false,
      snakeAllowStudentCreateRoom: false,
      snakeAllowedModes: ['arena_global', 'invalid_mode', 'equipes', 'arena_global'],
      snakePowersEnabled: false,
      snakeAllowedPowers: ['shield', 'fake_power', 'black_hole'],
      snakePowerDurationMs: 99999,
      snakePowerBannerDurationMs: 100,
      snakeDefaultBotDifficulty: 'Difícil',
      snakeDefaultBotCount: 99,
      snakeDefaultDurationSec: 300,
      snakeDefaultStartingMass: 550,
      snakeMinesEnabledByDefault: false,
      snakeWeathersEnabled: false,
      snakeShopEnabled: false,
      snakeShopPriceAdjustPct: -999,
    },
    push: {
      snakeDuelsEnabled: false,
    },
  })

  assert.equal(normalized.modes.live.xpAdjustPct, -20)
  assert.equal(normalized.modes.snake.xpAdjustPct, 50)
  assert.equal(normalized.modes.snake.coinsAdjustPct, 100)
  assert.equal(normalized.rules.snakeEnabled, false)
  assert.equal(normalized.rules.snakeBotsEnabled, false)
  assert.equal(normalized.rules.snakeAllowStudentCreateRoom, false)
  assert.deepEqual(normalized.rules.snakeAllowedModes, ['arena_global', 'equipes'])
  assert.equal(normalized.rules.snakePowersEnabled, false)
  assert.deepEqual(normalized.rules.snakeAllowedPowers, ['shield', 'black_hole'])
  assert.equal(normalized.rules.snakePowerDurationMs, MAX_SNAKE_POWER_DURATION_MS)
  assert.equal(normalized.rules.snakePowerBannerDurationMs, MIN_SNAKE_BANNER_DURATION_MS)
  assert.equal(normalized.rules.snakeDefaultBotDifficulty, 'hard')
  assert.equal(normalized.rules.snakeDefaultBotCount, MAX_SNAKE_BOT_COUNT)
  assert.equal(normalized.rules.snakeDefaultDurationSec, 300)
  assert.equal(normalized.rules.snakeDefaultStartingMass, 550)
  assert.equal(normalized.rules.snakeMinesEnabledByDefault, false)
  assert.equal(normalized.rules.snakeWeathersEnabled, false)
  assert.equal(normalized.rules.snakeShopEnabled, false)
  assert.equal(normalized.rules.snakeShopPriceAdjustPct, -80)
  assert.equal(normalized.push.snakeDuelsEnabled, false)

  // Backward compatibility with legacy configs missing Snake fields
  const legacy = normalizeImpactoPlayConfig({ xpAdjustPct: 25 })
  assert.equal(legacy.rules.snakeEnabled, true)
  assert.equal(legacy.rules.snakeAllowedModes.length, 7)
  assert.equal(legacy.rules.snakeAllowedPowers.length, 19)
  assert.equal(legacy.rules.snakePowerDurationMs, 10_000)
  assert.equal(legacy.rules.snakePowerBannerDurationMs, 4_500)
  assert.ok(MIN_SNAKE_POWER_DURATION_MS < MAX_SNAKE_POWER_DURATION_MS)
  assert.ok(MIN_SNAKE_BANNER_DURATION_MS < MAX_SNAKE_BANNER_DURATION_MS)
})

test('multiplicadores e simulador diferenciam Impacto - Quiz (live) de IMPACTO - Snake (snake)', () => {
  const cfg = normalizeImpactoPlayConfig({
    xpAdjustPct: 0,
    modes: {
      live: { xpAdjustPct: 0, coinsAdjustPct: 0 },
      snake: { xpAdjustPct: 100, coinsAdjustPct: 50 },
    },
    rules: {
      snakeShopPriceAdjustPct: -50,
    },
  })

  const liveMult = getEffectiveRewardMultipliers(cfg, 'live')
  const snakeMult = getEffectiveRewardMultipliers(cfg, 'snake')
  const snakeCrateMult = getCrateRewardMultipliers(cfg, 'snake')

  assert.equal(liveMult.xpMultiplier, 1)
  assert.equal(snakeMult.xpMultiplier, 2)
  assert.equal(snakeMult.coinsMultiplier, 1.5)
  assert.equal(snakeCrateMult.xpMultiplier, 2)

  const preview = buildAdjustedRewardsPreview(cfg)
  assert.equal(preview.snake.winXp, preview.snake.baseWinXp * 2)
  assert.equal(preview.snakeShop.currentSamplePrice, 100)

  const summary = buildPublicPlayConfigSummary(cfg, false)
  assert.equal(summary.multipliers.snake.xpMultiplier, 2)
  assert.equal(summary.rules.snakeShopPriceAdjustPct, -50)
})

test('buildSnakeCatalog aplica ajuste percentual da Garagem Snake preservando itens gratuitos', () => {
  const promoCatalog = buildSnakeCatalog(-50)
  const freeSkin = promoCatalog.find(c => c.id === 'aurora_cyber')
  const paidSkin = promoCatalog.find(c => c.id === 'emerald_prism')

  assert.ok(freeSkin && freeSkin.isFree)
  assert.equal(freeSkin.priceCoins, 0)
  assert.ok(paidSkin && !paidSkin.isFree)
  assert.equal(paidSkin.basePriceCoins, 90)
  assert.equal(paidSkin.priceCoins, 45)
})

test('APIs e UIs de configuracao e jogos estao conectadas sem referencias antigas quebradas', () => {
  const snakeRoomsApi = readRepo('app/api/impacto-play/snake/rooms/route.ts')
  const snakeJoinApi = readRepo('app/api/impacto-play/snake/rooms/join/route.ts')
  const snakeCustomizeApi = readRepo('app/api/impacto-play/snake/customize/route.ts')
  const snakeStatsServer = readRepo('lib/impacto-play/snake/snakeStatsServer.ts')
  const playersAdminApi = readRepo('app/api/impacto-play/admin/players/route.ts')
  const configPage = readRepo('app/impacto-play/configuracoes/page.tsx')
  const rulesTab = readRepo('components/impacto-play/admin/RulesAndModesTab.tsx')
  const economyTab = readRepo('components/impacto-play/admin/EconomySettingsTab.tsx')
  const snakeShopPanel = readRepo('components/impacto-play/admin/SnakeShopOverviewPanel.tsx')

  // Bug fix: no more (cfg as any).snakeRules disconnect
  assert.equal(snakeRoomsApi.includes('snakeRules'), false)
  assert.equal(snakeJoinApi.includes('snakeRules'), false)
  assert.ok(snakeRoomsApi.includes('cfg.rules.snakeEnabled'))
  assert.ok(snakeRoomsApi.includes('cfg.rules.snakeAllowStudentCreateRoom'))
  assert.ok(snakeRoomsApi.includes('cfg.rules.snakeAllowedModes'))
  assert.ok(snakeJoinApi.includes('cfg.rules.snakeEnabled'))
  assert.ok(snakeJoinApi.includes('snakeRuntimeRules'))

  // Snake stats uses 'snake' reward source, not 'live'
  assert.ok(snakeStatsServer.includes("getEffectiveRewardMultipliers(cfg, 'snake')"))

  // Snake shop customization enforces toggle & % adjustment
  assert.ok(snakeCustomizeApi.includes('cfg.rules.snakeShopEnabled'))
  assert.ok(snakeCustomizeApi.includes('applyShopPriceMultiplier'))

  // Stale rooms cleanup covers both Quiz and Snake rooms
  assert.ok(playersAdminApi.includes('play_live_rooms'))
  assert.ok(playersAdminApi.includes('play_snake_rooms'))

  // Admin UI exposes multi-game controls
  assert.ok(configPage.includes('<SnakeShopOverviewPanel'))
  assert.ok(configPage.includes('<ShopManagementTab'))
  assert.ok(economyTab.includes("id: 'snake'"))
  assert.ok(economyTab.includes('snakeShopPriceAdjustPct'))
  assert.ok(rulesTab.includes('snakeAllowedModes'))
  assert.ok(rulesTab.includes('snakeAllowedPowers'))
  assert.ok(rulesTab.includes('snakePowerDurationMs'))
  assert.ok(rulesTab.includes('snakeDuelsEnabled'))
  assert.ok(snakeShopPanel.includes('snakeShopPriceAdjustPct'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  DEFAULT_POWERS_PER_MATCH,
  MAX_POWERS_PER_MATCH_LIMIT,
  MIN_POWERS_PER_MATCH,
  buildPublicPlayConfigSummary,
  createDefaultImpactoPlayConfig,
  normalizeImpactoPlayConfig,
} from '../lib/impacto-play/playConfig.ts'
import {
  ALL_PLAY_POWER_IDS,
  assertMatchPowerSlotAvailable,
  loadMatchNormalPowersUsed,
  recordMatchPowerSlotUsed,
} from '../lib/impacto-play/powerConfig.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

function createFakeSupabase(initialRows = []) {
  const rows = [...initialRows]
  return {
    rows,
    from(table) {
      assert.equal(table, 'play_ai_logs')
      return {
        select() {
          const filters = {}
          const q = {
            eq(col, val) {
              filters[col] = val
              return q
            },
            order() {
              const data = rows.filter(r =>
                Object.entries(filters).every(([k, v]) => r[k] === v)
              )
              return Promise.resolve({ data })
            },
          }
          return q
        },
        insert(row) {
          rows.push({ ...row, created_at: new Date().toISOString() })
          return Promise.resolve({ error: null })
        },
      }
    },
  }
}

test('playConfig: maxPowersPerMatch usa padrão 3, respeita faixa [MIN..MAX] e aparece no resumo público', () => {
  const def = createDefaultImpactoPlayConfig()
  assert.equal(def.rules.maxPowersPerMatch, DEFAULT_POWERS_PER_MATCH)
  assert.equal(DEFAULT_POWERS_PER_MATCH, 3)
  assert.equal(MIN_POWERS_PER_MATCH, 1)
  assert.equal(MAX_POWERS_PER_MATCH_LIMIT, ALL_PLAY_POWER_IDS.length)

  const custom5 = normalizeImpactoPlayConfig({ rules: { maxPowersPerMatch: 5 } })
  assert.equal(custom5.rules.maxPowersPerMatch, 5)

  const summary = buildPublicPlayConfigSummary(custom5, false)
  assert.equal(summary.rules.maxPowersPerMatch, 5)

  const clampedLow = normalizeImpactoPlayConfig({ rules: { maxPowersPerMatch: 0 } })
  assert.equal(clampedLow.rules.maxPowersPerMatch, MIN_POWERS_PER_MATCH)

  const clampedHigh = normalizeImpactoPlayConfig({ rules: { maxPowersPerMatch: 99 } })
  assert.equal(clampedHigh.rules.maxPowersPerMatch, MAX_POWERS_PER_MATCH_LIMIT)

  const fallbackInvalid = normalizeImpactoPlayConfig({ rules: { maxPowersPerMatch: 'abc' } })
  assert.equal(fallbackInvalid.rules.maxPowersPerMatch, DEFAULT_POWERS_PER_MATCH)
})

test('assertMatchPowerSlotAvailable e recordMatchPowerSlotUsed aplicam limite dinâmico e preservam poder gratuito', async () => {
  const sb = createFakeSupabase()
  const matchId = `match-test-${Date.now()}`
  const playerId = 'player-test-1'

  const check1 = await assertMatchPowerSlotAvailable(sb, {
    matchId,
    playerId,
    powerId: 'shield',
    isFreeGrant: false,
    maxPowersPerMatch: 2,
  })
  assert.equal(check1.ok, true)

  await recordMatchPowerSlotUsed(sb, {
    matchId,
    playerId,
    powerId: 'shield',
    consumesNormalSlot: true,
  })

  // Poder duplicado não pode ser usado novamente
  const dupCheck = await assertMatchPowerSlotAvailable(sb, {
    matchId,
    playerId,
    powerId: 'shield',
    isFreeGrant: false,
    maxPowersPerMatch: 2,
  })
  assert.equal(dupCheck.ok, false)

  // Poder gratuito (ex: Merlin) não consome slot normal
  await recordMatchPowerSlotUsed(sb, {
    matchId,
    playerId,
    powerId: 'dica',
    consumesNormalSlot: false,
  })

  const usedAfterFree = await loadMatchNormalPowersUsed(sb, matchId, playerId)
  assert.deepEqual(usedAfterFree, ['shield'])

  // Segundo poder normal ainda cabe no limite 2
  const check2 = await assertMatchPowerSlotAvailable(sb, {
    matchId,
    playerId,
    powerId: 'turbo',
    isFreeGrant: false,
    maxPowersPerMatch: 2,
  })
  assert.equal(check2.ok, true)

  await recordMatchPowerSlotUsed(sb, {
    matchId,
    playerId,
    powerId: 'turbo',
    consumesNormalSlot: true,
  })

  // Terceiro poder normal deve ser bloqueado com limite = 2
  const check3 = await assertMatchPowerSlotAvailable(sb, {
    matchId,
    playerId,
    powerId: 'freeze',
    isFreeGrant: false,
    maxPowersPerMatch: 2,
  })
  assert.equal(check3.ok, false)

  // Mas um poder gratuito continua permitido mesmo após atingir o limite normal
  const freeCheck = await assertMatchPowerSlotAvailable(sb, {
    matchId,
    playerId,
    powerId: 'freeze',
    isFreeGrant: true,
    maxPowersPerMatch: 2,
  })
  assert.equal(freeCheck.ok, true)

  // Se o limite configurado for maior (ex: 5), o terceiro poder normal passa
  const checkWithHigherLimit = await assertMatchPowerSlotAvailable(sb, {
    matchId,
    playerId,
    powerId: 'freeze',
    isFreeGrant: false,
    maxPowersPerMatch: 5,
  })
  assert.equal(checkWithHigherLimit.ok, true)
})

test('Configurações, PowerDeck e modos de partida (Solo, Duelos, Salas) propagam maxPowersPerMatch', () => {
  const rulesTab = readRepo('components/impacto-play/admin/RulesAndModesTab.tsx')
  assert.match(rulesTab, /play-max-powers-per-match-input/)
  assert.match(rulesTab, /maxPowersPerMatch/)

  const deck = readRepo('components/impacto-play/PowerDeck.tsx')
  assert.match(deck, /maxPowersPerMatch\?: number/)
  assert.match(deck, /usedPowers\.length >= effectiveMaxPowers/)
  assert.doesNotMatch(deck, /usedPowers\.length >= MAX_POWERS_PER_MATCH/)

  const soloPage = readRepo('app/impacto-play/solo/page.tsx')
  assert.match(soloPage, /usedPowers\.length >= maxPowersPerMatch/)
  assert.doesNotMatch(soloPage, /usedPowers\.length >= 3\b/)

  const duelPage = readRepo('app/impacto-play/duelos/[duelId]/page.tsx')
  assert.match(duelPage, /usedPowers\.length >= maxPowersPerMatch/)
  assert.doesNotMatch(duelPage, /usedPowers\.length >= MAX_POWERS_PER_MATCH/)

  const arenaPage = readRepo('app/impacto-play/arena/[roomId]/page.tsx')
  assert.match(arenaPage, /usedPowers\.length >= maxPowersPerMatch/)
  assert.doesNotMatch(arenaPage, /usedPowers\.length >= MAX_POWERS_PER_MATCH/)

  for (const apiPath of [
    'app/api/impacto-play/solo/start/route.ts',
    'app/api/impacto-play/duels/[duelId]/route.ts',
    'app/api/impacto-play/rooms/[roomId]/route.ts',
  ]) {
    const src = readRepo(apiPath)
    assert.match(src, /maxPowersPerMatch/, `${apiPath} deve expor maxPowersPerMatch`)
  }
})

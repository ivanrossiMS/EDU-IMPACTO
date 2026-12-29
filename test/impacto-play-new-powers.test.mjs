import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import { PLAY_POWERS } from '../lib/impacto-play/types.ts'
import {
  ALL_PLAY_POWER_IDS,
  CLASSROOM_POWER_IDS,
  DEFAULT_ENABLED_CLASSROOM_POWER_IDS,
  DEFAULT_ENABLED_POWER_IDS,
  POWER_PRESETS,
  getConfiguredPowerCost,
  normalizeMatchPowerConfig,
  sanitizeModifiersByPowerConfig,
  sortPowersByEnergy,
} from '../lib/impacto-play/powerConfig.ts'
import {
  DOUBLE_CHOICE_SCORE_RATIO,
  buildQuestionScoreBreakdown,
  calcQuestionScore,
} from '../lib/impacto-play/scoring.ts'
import {
  TIME_BOMB_BONUS_POINTS,
  TIME_BOMB_TARGET,
  activateTimeBomb,
  advanceTimeBombOnAnswer,
  createInitialTimeBombState,
  normalizeTimeBombState,
} from '../lib/impacto-play/timeBomb.ts'
import {
  computeRoomRemainingSeconds,
  isRoomQuestionTimeExpiredServer,
} from '../lib/impacto-play/roomTiming.ts'

const REPO_ROOT = process.cwd()

function readSrc(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8')
}

test('Dupla Escolha e Bomba Relógio estão registradas em PLAY_POWERS e nos pools de partidas', () => {
  const dupla = PLAY_POWERS.dupla_escolha
  assert.ok(dupla)
  assert.equal(dupla.emoji, '🎯')
  assert.equal(dupla.label, 'Dupla Escolha')
  assert.equal(dupla.cost, 3)
  assert.ok(dupla.shortDesc.length >= 8 && dupla.shortDesc.length <= 42)
  assert.match(dupla.desc, /60%/)

  const bomba = PLAY_POWERS.bomba_relogio
  assert.ok(bomba)
  assert.equal(bomba.emoji, '💣')
  assert.equal(bomba.label, 'Bomba Relógio')
  assert.equal(bomba.cost, 3)
  assert.ok(bomba.shortDesc.length >= 8 && bomba.shortDesc.length <= 42)
  assert.match(bomba.shortDesc, /seguidos|consecutivos/i)
  assert.match(bomba.desc, /consecutiv/i)
  assert.match(bomba.desc, /300 pontos extras/)

  for (const pid of ['dupla_escolha', 'bomba_relogio']) {
    assert.ok(ALL_PLAY_POWER_IDS.includes(pid))
    assert.ok(CLASSROOM_POWER_IDS.includes(pid))
    assert.ok(DEFAULT_ENABLED_POWER_IDS.includes(pid))
    assert.ok(DEFAULT_ENABLED_CLASSROOM_POWER_IDS.includes(pid))
  }

  const allPresetPowers = new Set(POWER_PRESETS.flatMap(p => p.powers))
  assert.ok(allPresetPowers.has('dupla_escolha'))
  assert.ok(allPresetPowers.has('bomba_relogio'))
})

test('Dupla Escolha calcula 60% dos pontos e respeita exclusividade com Aposta Máxima e 2ª Chance', () => {
  assert.equal(DOUBLE_CHOICE_SCORE_RATIO, 0.6)

  // 100 base + 30 veloz = 130 -> 60% = 78 pts
  const res = calcQuestionScore({
    isCorrect: true,
    timeUsed: 8,
    timeMax: 30,
    streakBefore: 0,
    doubleChoiceActive: true,
  })
  assert.equal(res.points, 78)

  const breakdown = buildQuestionScoreBreakdown({
    pointsEarned: res.points,
    speedBonus: res.speedBonus,
    streakBonus: res.streakBonus,
    comboMultiplier: res.comboMultiplier,
    doubleChoiceActive: true,
  })
  assert.equal(breakdown?.doubleChoiceActive, true)
  assert.equal(breakdown?.totalPoints, 78)
  assert.match(breakdown?.formulaText || '', /60% Dupla Escolha/)

  // Combined with Supernova (+25%): 100 * 1.25 = 125 -> 60% = 75
  const burnDouble = calcQuestionScore({
    isCorrect: true,
    timeUsed: 25,
    timeMax: 30,
    streakBefore: 0,
    burnBonusPct: 25,
    doubleChoiceActive: true,
  })
  assert.equal(burnDouble.points, 75)

  // Combined with Bomba Relógio (+300): 78 + 300 = 378
  const combinedBreakdown = buildQuestionScoreBreakdown({
    pointsEarned: 378,
    speedBonus: 30,
    streakBonus: 0,
    comboMultiplier: 1,
    doubleChoiceActive: true,
    bombaRelogioBonusPoints: 300,
  })
  assert.equal(combinedBreakdown?.doubleChoiceActive, true)
  assert.equal(combinedBreakdown?.bombaRelogioBonusPoints, 300)
  assert.match(combinedBreakdown?.formulaText || '', /60% Dupla Escolha/)
  assert.match(combinedBreakdown?.formulaText || '', /300 Bomba Relógio/)

  // Server modifier sanitization
  const allCfg = normalizeMatchPowerConfig({ mode: 'solo' })
  const allowedMods = sanitizeModifiersByPowerConfig(
    { doubleChoiceActive: true, secondChanceArmed: true, maxBetActive: false, powerUsed: 'dupla_escolha' },
    allCfg
  )
  assert.equal(allowedMods.doubleChoiceActive, true)
  assert.equal(allowedMods.secondChanceArmed, false)

  const maxBetOverrides = sanitizeModifiersByPowerConfig(
    { doubleChoiceActive: true, maxBetActive: true, powerUsed: 'aposta_maxima' },
    allCfg
  )
  assert.equal(maxBetOverrides.maxBetActive, true)
  assert.equal(maxBetOverrides.doubleChoiceActive, false)

  const disabledCfg = normalizeMatchPowerConfig({ powersEnabled: true, allowedPowers: ['shield'], mode: 'solo' })
  const stripped = sanitizeModifiersByPowerConfig(
    { doubleChoiceActive: true, powerUsed: 'dupla_escolha' },
    disabledCfg
  )
  assert.equal(stripped.doubleChoiceActive, false)
  assert.equal(stripped.powerUsed, undefined)
})

test('Bomba Relógio exige >= 3 questões, detona +300 pontos em 3/3 e desarma se errar ou pular', () => {
  assert.equal(TIME_BOMB_TARGET, 3)
  assert.equal(TIME_BOMB_BONUS_POINTS, 300)

  const idle = createInitialTimeBombState()
  assert.equal(idle.status, 'idle')

  const tooLate = activateTimeBomb({ state: idle, remainingQuestions: 2 })
  assert.equal(tooLate.ok, false)

  const armed = activateTimeBomb({ state: idle, remainingQuestions: 3 })
  assert.equal(armed.ok, true)
  if (!armed.ok) return
  assert.equal(armed.nextState.status, 'active')

  // Duplicate blocked
  assert.equal(activateTimeBomb({ state: armed.nextState, remainingQuestions: 3 }).ok, false)

  const s1 = advanceTimeBombOnAnswer({ state: armed.nextState, isCorrect: true, wasSkipped: false })
  assert.equal(s1.justProgressed, true)
  assert.equal(s1.justDetonated, false)
  assert.equal(s1.bonusAwarded, 0)
  assert.equal(s1.nextState.hits, 1)

  const s2 = advanceTimeBombOnAnswer({ state: s1.nextState, isCorrect: true, wasSkipped: false })
  assert.equal(s2.justProgressed, true)
  assert.equal(s2.justDetonated, false)
  assert.equal(s2.bonusAwarded, 0)
  assert.equal(s2.nextState.hits, 2)

  const s3 = advanceTimeBombOnAnswer({ state: s2.nextState, isCorrect: true, wasSkipped: false })
  assert.equal(s3.justProgressed, true)
  assert.equal(s3.justDetonated, true)
  assert.equal(s3.justFailed, false)
  assert.equal(s3.bonusAwarded, 300)
  assert.equal(s3.nextState.status, 'detonated')
  assert.equal(s3.nextState.hits, 3)

  // Subsequent error does not undo detonation nor award again
  const after = advanceTimeBombOnAnswer({ state: s3.nextState, isCorrect: true, wasSkipped: false })
  assert.equal(after.bonusAwarded, 0)
  assert.equal(after.nextState.status, 'detonated')

  // Failure path on wrong answer breaks consecutive sequence and resets hits to 0
  const armed2 = activateTimeBomb({ state: createInitialTimeBombState(), remainingQuestions: 5 })
  assert.equal(armed2.ok, true)
  if (!armed2.ok) return
  const step1 = advanceTimeBombOnAnswer({ state: armed2.nextState, isCorrect: true, wasSkipped: false })
  assert.equal(step1.nextState.hits, 1)
  const failed = advanceTimeBombOnAnswer({ state: step1.nextState, isCorrect: false, wasSkipped: false })
  assert.equal(failed.justFailed, true)
  assert.equal(failed.bonusAwarded, 0)
  assert.equal(failed.nextState.status, 'failed')
  assert.equal(failed.nextState.hits, 0)

  // Non-consecutive hits after missing do NOT detonate the bomb
  const afterMissHit1 = advanceTimeBombOnAnswer({ state: failed.nextState, isCorrect: true, wasSkipped: false })
  const afterMissHit2 = advanceTimeBombOnAnswer({ state: afterMissHit1.nextState, isCorrect: true, wasSkipped: false })
  assert.equal(afterMissHit2.justDetonated, false)
  assert.equal(afterMissHit2.bonusAwarded, 0)
  assert.equal(afterMissHit2.nextState.status, 'failed')

  // Normalizer clamps hits cleanly
  const normalized = normalizeTimeBombState({ status: 'active', hits: 99 })
  assert.equal(normalized.status, 'active')
  assert.equal(normalized.hits, 3)
})

test('VFX cinematográfico, SFX, PowerDeck, APIs e telas de Solo/Duelos/Arena integrados', () => {
  const deck = readSrc('components/impacto-play/PowerDeck.tsx')
  assert.match(deck, /dupla_escolha/)
  assert.match(deck, /bomba_relogio/)
  assert.match(deck, /duplaNotEnoughOptions/)

  const overlay = readSrc('components/impacto-play/PowerEffectsOverlay.tsx')
  assert.match(overlay, /case 'dupla_escolha'/)
  assert.match(overlay, /case 'bomba_relogio'/)
  assert.match(overlay, /DETONAÇÃO \+(?:300|\{detonatePoints\}) PTS!/)
  assert.match(overlay, /doubleChoiceActive/)
  assert.match(overlay, /timeBombState/)

  const cinema = readSrc('components/impacto-play/ArenaGameplayCinema.tsx')
  assert.match(cinema, /DoubleChoiceStatusBanner/)
  assert.match(cinema, /doublePickOrder/)

  const sfx = readSrc('lib/impacto-play/soundEffects.ts')
  assert.match(sfx, /doubleChoiceActivate/)
  assert.match(sfx, /timeBombDetonate/)

  for (const rel of [
    'app/api/impacto-play/solo/answer/route.ts',
    'app/api/impacto-play/duels/[duelId]/route.ts',
    'app/api/impacto-play/rooms/[roomId]/answer/route.ts',
  ]) {
    const src = readSrc(rel)
    assert.match(src, /activateTimeBomb/, `${rel} missing activateTimeBomb`)
    assert.match(src, /advanceTimeBombOnAnswer/, `${rel} missing advanceTimeBombOnAnswer`)
    assert.match(src, /doubleChoiceActive/, `${rel} missing doubleChoiceActive`)
    assert.match(src, /selectedOptionIds/, `${rel} missing selectedOptionIds`)
  }

  for (const rel of [
    'app/impacto-play/solo/page.tsx',
    'app/impacto-play/duelos/[duelId]/page.tsx',
    'app/impacto-play/arena/[roomId]/page.tsx',
  ]) {
    const src = readSrc(rel)
    assert.match(src, /DoubleChoiceStatusBanner/, `${rel} missing DoubleChoiceStatusBanner`)
    assert.match(src, /timeBombDetonateBurstKey/, `${rel} missing timeBombDetonateBurstKey`)
    assert.match(src, /doubleChoicePicks/, `${rel} missing doubleChoicePicks`)
  }
})

test('Poderes são ordenados por custo de energia crescente nas configurações e nas partidas', () => {
  // Pools base devem estar ordenados por energia padrão crescente
  for (const pool of [ALL_PLAY_POWER_IDS, CLASSROOM_POWER_IDS]) {
    for (let i = 1; i < pool.length; i++) {
      const prevCost = PLAY_POWERS[pool[i - 1]].cost
      const currCost = PLAY_POWERS[pool[i]].cost
      assert.ok(prevCost <= currCost, `Ordem de energia violada entre ${pool[i - 1]} (${prevCost}) e ${pool[i]} (${currCost})`)
    }
  }

  // Ordenação dinâmica respeita custos customizados (ex: Reflexo 1⚡ vai para o topo, Aposta Máxima 4⚡ no final)
  const customOrdered = sortPowersByEnergy(ALL_PLAY_POWER_IDS, {
    reflexo_relampago: 1,
    bomba_relogio: 5,
  })
  assert.equal(getConfiguredPowerCost(customOrdered[0], { reflexo_relampago: 1, bomba_relogio: 5 }), 1)
  assert.ok(customOrdered.indexOf('reflexo_relampago') < customOrdered.indexOf('dica'))
  assert.equal(customOrdered[customOrdered.length - 1], 'bomba_relogio')

  const rulesTab = readSrc('components/impacto-play/admin/RulesAndModesTab.tsx')
  assert.match(rulesTab, /sortPowersByEnergy\(ALL_PLAY_POWER_IDS/)

  const selector = readSrc('components/impacto-play/PowerConfigSelector.tsx')
  assert.match(selector, /sortPowersByEnergy\(availablePowers/)

  const deck = readSrc('components/impacto-play/PowerDeck.tsx')
  assert.match(deck, /sortPowersByEnergy\(allowedPowerIds/)
  assert.match(deck, /groupedPowersByEnergy/)
})

test('Relógio da partida pausa durante a animação de todos os poderes e retoma depois (cliente + servidor)', () => {
  const startedAt = new Date('2026-12-28T03:00:00.000Z').toISOString()

  // Simula 17s decorridos (5s intro + 5s em animação pausada = 7s jogando) -> 30 - 7 = 23s restantes
  const pausedRemaining = computeRoomRemainingSeconds({
    questionStartedAt: startedAt,
    timePerQuestion: 30,
    introOffsetMs: 5000,
    pausedMs: 5000,
    nowMs: new Date('2026-12-28T03:00:17.000Z').getTime(),
  })
  assert.equal(pausedRemaining, 23)

  // Servidor deve honrar tempo em animação de poderes (powerAnimationPausedMs) ao validar expiração
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      introAllowanceMs: 5000,
      graceMs: 2500,
      powerAnimationPausedMs: 10000,
      nowMs: new Date('2026-12-28T03:00:45.000Z').getTime(), // 45s decorridos <= 30 + 5 + 10 + 2.5 = 47.5s
    }),
    false
  )
  assert.equal(
    isRoomQuestionTimeExpiredServer({
      questionStartedAt: startedAt,
      timePerQuestion: 30,
      introAllowanceMs: 5000,
      graceMs: 2500,
      powerAnimationPausedMs: 0,
      nowMs: new Date('2026-12-28T03:00:45.000Z').getTime(), // sem pausa -> expirado
    }),
    true
  )

  for (const rel of [
    'app/impacto-play/solo/page.tsx',
    'app/impacto-play/duelos/[duelId]/page.tsx',
    'app/impacto-play/arena/[roomId]/page.tsx',
  ]) {
    const src = readSrc(rel)
    assert.match(src, /powerAnimationPaused\s*=\s*Boolean\(burstPower \|\| activePassiveBurst\)/, `${rel} deve pausar em qualquer burstPower ou activePassiveBurst`)
    assert.match(src, /powerAnimationPaused=\{powerAnimationPaused\}/, `${rel} deve informar HeroTimerBar durante pausa de animação`)
  }

  const arenaSrc = readSrc('app/impacto-play/arena/[roomId]/page.tsx')
  assert.match(arenaSrc, /pauseStartedAtRef/)
  assert.match(arenaSrc, /isClockPaused/)

  const timerUi = readSrc('components/impacto-play/PowerEffectsOverlay.tsx')
  assert.match(timerUi, /powerAnimationPaused\?: boolean/)
  assert.match(timerUi, /Relógio Pausado/)

  const roomAnswerApi = readSrc('app/api/impacto-play/rooms/[roomId]/answer/route.ts')
  assert.match(roomAnswerApi, /room_power_anim_pause/)
  assert.match(roomAnswerApi, /powerAnimationPausedMs/)
})

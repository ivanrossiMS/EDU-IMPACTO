import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  parseGradeContext,
  resolveStudentGradeInfo,
  yearToCanonicalGradeLabel,
} from '../lib/impacto-play/gradeResolution.ts'
import {
  resolveDuelQuestionBalancing,
  resolveLowestGradeFromParticipants,
  resolveLowestGradeFromSeries,
} from '../lib/impacto-play/roomBalancing.ts'
import {
  calibrateMatchDifficultyAndGrade,
  computeBayesianStudentAbility,
  computeEmpiricalQuestionDifficultyScore,
  normalizePlayDifficulty,
} from '../lib/impacto-play/matchCalibration.ts'
import { selectQuestionsFromPool } from '../lib/impacto-play/questionSelection.ts'

function readRepo(relPath) {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

test('Grade Resolution: segment-only labels fall through to turma and compact/room codes parse accurately', () => {
  const em3 = resolveStudentGradeInfo({
    serie: 'Ensino Médio',
    turma: '3ª SÉRIE A - MATUTINO',
    profileSerie: 'Ensino Médio',
  })
  assert.equal(em3.year, 12)
  assert.equal(em3.stage, 'em')
  assert.equal(em3.label, '3ª Série EM')
  assert.equal(em3.isExplicit, true)

  const em2 = resolveStudentGradeInfo({
    serie: '',
    turma: '2EM - MANHÃ',
  })
  assert.equal(em2.year, 11)
  assert.equal(em2.label, '2ª Série EM')

  const roomWithNumber = parseGradeContext('Sala 12 - 2º Ano B')
  assert.equal(roomWithNumber.year, 2)
  assert.equal(roomWithNumber.stage, 'ef1')

  const compactEf = parseGradeContext('6A - Matutino')
  assert.equal(compactEf.year, 6)
  assert.equal(compactEf.stage, 'ef2')

  const efSerie = parseGradeContext('1ª Série Fundamental')
  assert.equal(efSerie.year, 1)
  assert.equal(efSerie.stage, 'ef1')

  assert.equal(yearToCanonicalGradeLabel(10, false), '1ª Série EM')
  const lowestEm = resolveLowestGradeFromSeries(['3ª Série EM', '2ª Série'])
  assert.equal(lowestEm?.label, '2ª Série EM')
})

test('resolveLowestGradeFromParticipants inspects turma/className and distinguishes EI vs 1º Ano EF', () => {
  const lowest = resolveLowestGradeFromParticipants([
    { serie: 'Ensino Médio', turma: '2ª SÉRIE A' },
    { serie: '', className: '7º ANO B - VESPERTINO' },
  ])
  assert.ok(lowest)
  assert.equal(lowest.minYear, 7)
  assert.equal(lowest.maxYear, 11)
  assert.equal(lowest.gradeGap, 4)
  assert.equal(lowest.label, '7º Ano')

  const eiVsFirst = resolveLowestGradeFromParticipants([
    { serie: '1º Ano' },
    { className: 'Nível 5 - Educação Infantil' },
  ])
  assert.ok(eiVsFirst)
  assert.equal(eiVsFirst.isEarlyChildhood, true)
  assert.equal(eiVsFirst.label, 'Educação Infantil')
  assert.equal(eiVsFirst.gradeGap, 1)
})

test('ML Bayesian Ability & Empirical Difficulty Calibration behave smoothly and protect younger/weaker students', () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0)

  // Tiny sample size shrinks toward prior (0.60) instead of jumping to 0.0 or 1.0
  const oneMiss = computeBayesianStudentAbility([{ wasCorrect: false, difficulty: 'medium', seenAtMs: now }], now)
  assert.ok(oneMiss.theta > 0.45 && oneMiss.theta < 0.60, `Expected shrunk theta, got ${oneMiss.theta}`)
  assert.ok(oneMiss.confidence < 0.25)

  // Hard unassisted streak outperforms assisted easy streak
  const strongHard = computeBayesianStudentAbility(
    Array.from({ length: 12 }, () => ({ wasCorrect: true, difficulty: 'hard', seenAtMs: now })),
    now
  )
  const assistedEasy = computeBayesianStudentAbility(
    Array.from({ length: 12 }, () => ({ wasCorrect: true, difficulty: 'easy', assisted: true, seenAtMs: now })),
    now
  )
  assert.ok(strongHard.theta > assistedEasy.theta + 0.2)

  // Empirical question difficulty smoothly blends prior + observed attempts
  const newHard = computeEmpiricalQuestionDifficultyScore({ difficulty: 'hard', attemptsCount: 0, correctCount: 0 })
  assert.equal(newHard.effectiveDifficulty, 'hard')
  const actuallyEasy = computeEmpiricalQuestionDifficultyScore({ difficulty: 'hard', attemptsCount: 30, correctCount: 28 })
  assert.equal(actuallyEasy.effectiveDifficulty, 'easy')

  // Fixed-level duel (autoBalance: false) ignores opponent's lower ability & grade
  const fixedCalib = calibrateMatchDifficultyAndGrade({
    mode: 'challenge',
    autoBalance: false,
    baseDifficulty: 'medium',
    anchorGradeYear: 8,
    gradeGap: 2,
    creatorAbility: { theta: 0.6, confidence: 0.7, effectiveSamples: 14 },
    participants: [
      { playerId: 'host8', gradeYear: 8, ability: { theta: 0.6, confidence: 0.7, effectiveSamples: 14 } },
      { playerId: 'opp6', gradeYear: 6, ability: { theta: 0.2, confidence: 0.9, effectiveSamples: 25 } },
    ],
  })
  assert.equal(fixedCalib.strictGradeMatch, true)
  assert.equal(fixedCalib.gapCompensation, 0)
  assert.equal(fixedCalib.effectiveDifficulty, 'medium')

  // Balanced cross-grade duel with healthy younger player adds gentle cognitive compensation inside younger grade
  const balancedSolid = calibrateMatchDifficultyAndGrade({
    mode: 'challenge',
    autoBalance: true,
    baseDifficulty: 'medium',
    anchorGradeYear: 6,
    gradeGap: 2,
    participants: [
      { playerId: 'host8', gradeYear: 8, ability: { theta: 0.85, confidence: 0.8, effectiveSamples: 20 } },
      { playerId: 'opp6', gradeYear: 6, ability: { theta: 0.68, confidence: 0.7, effectiveSamples: 14 } },
    ],
  })
  assert.ok(balancedSolid.gapCompensation > 0)
  assert.ok(balancedSolid.targetDifficultyScore > 1.0)

  // Balanced cross-grade duel with struggling younger player does NOT add gap compensation and lowers target
  const balancedStruggling = calibrateMatchDifficultyAndGrade({
    mode: 'challenge',
    autoBalance: true,
    baseDifficulty: 'medium',
    anchorGradeYear: 6,
    gradeGap: 2,
    participants: [
      { playerId: 'host8', gradeYear: 8, ability: { theta: 0.9, confidence: 0.9, effectiveSamples: 30 } },
      { playerId: 'opp6', gradeYear: 6, ability: { theta: 0.25, confidence: 0.85, effectiveSamples: 25 } },
    ],
  })
  assert.equal(balancedStruggling.gapCompensation, 0)
  assert.ok(balancedStruggling.targetDifficultyScore < 0.75)
})

test('Strict grade selection prevents 6º Ano or unverified 1..12 catch-all questions from suppressing AI in 8º Ano matches', () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0)
  const makeQ = (id, gMin, gMax, verified = true, extra = {}) => ({
    id,
    theme: 'ciencias',
    grade_min: gMin,
    grade_max: gMax,
    difficulty: 'medium',
    question_text: `Questão ${id} sobre ciências naturais`,
    options: [
      { id: 'a', text: `Resposta ${id}`, isCorrect: true },
      { id: 'b', text: 'Errada 1', isCorrect: false },
      { id: 'c', text: 'Errada 2', isCorrect: false },
      { id: 'd', text: 'Errada 3', isCorrect: false },
    ],
    concept_tag: `conceito_${id}`,
    grade_verified: verified,
    is_concise: true,
    is_active: true,
    ...extra,
  })

  const candidates = [
    makeQ('exact8-1', 8, 8, true),
    makeQ('exact8-2', 7, 8, true),
    makeQ('grade6-only', 5, 6, true),
    makeQ('broad-unverified', 1, 12, false),
  ]

  const res = selectQuestionsFromPool({
    candidates,
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    targetDifficultyScore: 1.0,
    strictGradeMatch: true,
    gradeYear: 8,
    count: 5,
    historyByQuestionId: new Map(),
    nowMs: now,
  })

  const ids = res.selected.map(q => q.id)
  assert.deepEqual(new Set(ids), new Set(['exact8-1', 'exact8-2']))
  assert.equal(ids.includes('grade6-only'), false, '6º Ano não deve vazar para partida fixa de 8º Ano')
  assert.equal(ids.includes('broad-unverified'), false, 'Questão 1..12 não verificada não deve bloquear IA')
  assert.equal(res.shouldCallAi, true)
  assert.equal(res.missingCount, 3)
})

test('Duelos, Salas, QuickKahoot e Professor Studio aplicam equilibrar por turma corretamente quando ativo e desativado', () => {
  // Duel balancing keeps challenger grade when disabled and lowers when enabled
  const off = resolveDuelQuestionBalancing({
    autoBalance: false,
    challenger: { serie: 'Ensino Médio', turma: '3ª SÉRIE A' },
    challenged: { serie: '6º Ano', turma: '6º ANO B' },
  })
  assert.equal(off.autoBalance, false)
  assert.equal(off.resolvedGrade, '3ª Série EM')
  assert.equal(off.balancedGradeLabel, null)

  const on = resolveDuelQuestionBalancing({
    autoBalance: true,
    challenger: { serie: 'Ensino Médio', turma: '3ª SÉRIE A' },
    challenged: { serie: '6º Ano', turma: '6º ANO B' },
  })
  assert.equal(on.autoBalance, true)
  assert.equal(on.resolvedGrade, '6º Ano')
  assert.equal(on.balancedGradeLabel, '6º Ano')

  const duelsRoute = readRepo('app/api/impacto-play/duels/route.ts')
  assert.ok(duelsRoute.includes('balancing.autoBalance\n      ?'))
  assert.ok(duelsRoute.includes('strictGradeMatch: true'))

  const roomsRoute = readRepo('app/api/impacto-play/rooms/route.ts')
  assert.equal(
    (roomsRoute.match(/getQuestionsForMatch\(/g) || []).length,
    1,
    'rooms/route.ts não deve chamar getQuestionsForMatch duas vezes na criação de sala'
  )
  assert.ok(roomsRoute.includes('strictGradeMatch: true'))

  const readyRoute = readRepo('app/api/impacto-play/rooms/[roomId]/ready/route.ts')
  assert.ok(readyRoute.includes('resolveLowestGradeFromParticipants'))
  assert.ok(readyRoute.includes('hasOpponentSeenOverlap'))
  assert.ok(readyRoute.includes('isEarlyChildhood !== initialCtx.isEarlyChildhood'))

  const quickDialog = readRepo('components/impacto-play/hub/QuickKahootDialog.tsx')
  assert.ok(quickDialog.includes('Equilibrar pela turma (IA)'))
  assert.ok(quickDialog.includes('autoBalance'))

  const profPage = readRepo('app/impacto-play/professor/page.tsx')
  assert.ok(profPage.includes('Equilibrar pela turma (IA)'))
  assert.ok(profPage.includes('autoBalance:'))
})

test('Difficulty selection: explicit easy/hard never flip bands and strictDifficultyMatch triggers AI instead of serving wrong difficulty', () => {
  assert.equal(normalizePlayDifficulty('easy'), 'easy')
  assert.equal(normalizePlayDifficulty('HARD'), 'hard')
  assert.equal(normalizePlayDifficulty('Fácil'), 'easy')
  assert.equal(normalizePlayDifficulty('Difícil'), 'hard')
  assert.equal(normalizePlayDifficulty('invalid-value'), 'medium')

  // Expert student selecting 'easy' still stays in 'easy' band
  const expertPickingEasy = calibrateMatchDifficultyAndGrade({
    mode: 'challenge',
    autoBalance: true,
    baseDifficulty: 'easy',
    anchorGradeYear: 6,
    gradeGap: 3,
    creatorAbility: { theta: 0.96, confidence: 0.95, effectiveSamples: 30 },
    participants: [
      { playerId: 'p1', gradeYear: 9, ability: { theta: 0.96, confidence: 0.95, effectiveSamples: 30 } },
      { playerId: 'p2', gradeYear: 6, ability: { theta: 0.92, confidence: 0.9, effectiveSamples: 25 } },
    ],
  })
  assert.equal(expertPickingEasy.effectiveDifficulty, 'easy')
  assert.ok(expertPickingEasy.targetDifficultyScore <= 0.55)

  // Struggling student selecting 'hard' still stays in 'hard' band
  const weakPickingHard = calibrateMatchDifficultyAndGrade({
    mode: 'challenge',
    autoBalance: true,
    baseDifficulty: 'hard',
    anchorGradeYear: 6,
    gradeGap: 2,
    participants: [
      { playerId: 'p1', gradeYear: 8, ability: { theta: 0.25, confidence: 0.9, effectiveSamples: 25 } },
      { playerId: 'p2', gradeYear: 6, ability: { theta: 0.2, confidence: 0.9, effectiveSamples: 25 } },
    ],
  })
  assert.equal(weakPickingHard.effectiveDifficulty, 'hard')
  assert.ok(weakPickingHard.targetDifficultyScore >= 1.45)

  // Strict difficulty selection: selecting 'hard' with only 'easy'/'medium' in bank must NOT suppress AI
  const now = Date.UTC(2026, 11, 28, 12, 0, 0)
  const makeQ = (id, diff) => ({
    id,
    theme: 'matematica',
    grade_min: 7,
    grade_max: 7,
    difficulty: diff,
    question_text: `Questão ${id} (${diff}) de matemática`,
    options: [
      { id: 'a', text: `Resp ${id}`, isCorrect: true },
      { id: 'b', text: 'Errada 1', isCorrect: false },
      { id: 'c', text: 'Errada 2', isCorrect: false },
      { id: 'd', text: 'Errada 3', isCorrect: false },
    ],
    concept_tag: `conceito_${id}`,
    grade_verified: true,
    is_concise: true,
    is_active: true,
  })

  const pool = [
    makeQ('h1', 'hard'),
    makeQ('m1', 'medium'),
    makeQ('m2', 'medium'),
    makeQ('e1', 'easy'),
    makeQ('e2', 'easy'),
  ]

  const strictHard = selectQuestionsFromPool({
    candidates: pool,
    theme: 'matematica',
    effectiveDifficulty: 'hard',
    targetDifficultyScore: 2.0,
    strictGradeMatch: true,
    strictDifficultyMatch: true,
    gradeYear: 7,
    count: 5,
    historyByQuestionId: new Map(),
    nowMs: now,
  })
  assert.deepEqual(strictHard.selected.map(q => q.id), ['h1'])
  assert.equal(strictHard.shouldCallAi, true)
  assert.equal(strictHard.missingCount, 4)

  // Emergency fallback still fills if AI is unavailable
  const fallbackHard = selectQuestionsFromPool({
    candidates: pool,
    theme: 'matematica',
    effectiveDifficulty: 'hard',
    targetDifficultyScore: 2.0,
    strictGradeMatch: true,
    strictDifficultyMatch: true,
    gradeYear: 7,
    count: 5,
    historyByQuestionId: new Map(),
    allowRecentFallback: true,
    nowMs: now,
  })
  assert.equal(fallbackHard.selected.length, 5)
  assert.equal(fallbackHard.selected[0].id, 'h1')

  // Verify all match-creation routes normalize difficulty and engine enforces strictDifficultyMatch
  for (const routeFile of [
    'app/api/impacto-play/solo/start/route.ts',
    'app/api/impacto-play/duels/route.ts',
    'app/api/impacto-play/rooms/route.ts',
    'app/api/impacto-play/ai/route.ts',
  ]) {
    assert.ok(readRepo(routeFile).includes('normalizePlayDifficulty'), `${routeFile} deve normalizar difficulty`)
  }
  assert.ok(readRepo('app/impacto-play/duelos/page.tsx').includes("setDifficulty('medium')"))
})

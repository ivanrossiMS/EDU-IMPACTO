import test from 'node:test'
import assert from 'node:assert/strict'

import {
  getStrictAdjacentGradeBounds,
  parseGradeContext,
  resolveStudentGradeInfo,
} from '../lib/impacto-play/gradeResolution.ts'
import {
  buildReadabilityPromptRules,
  evaluateQuestionReadability,
  normalizeTargetAnswer,
} from '../lib/impacto-play/questionReadability.ts'
import {
  computeCosineSimilarity,
  computeNextReviewPlan,
  isSemanticEmbeddingDuplicate,
  selectQuestionsFromPool,
} from '../lib/impacto-play/questionSelection.ts'
import { pickUnderrepresentedSubtopics } from '../lib/impacto-play/curriculumCatalog.ts'
import { auditBankQuestionRow, computeEmpiricalDifficulty } from '../lib/impacto-play/bankAuditService.ts'
import { inferGradeRangeFromSeries } from '../lib/impacto-play/simuladosImporter.ts'

test('Resolução de turma/série diferencia 1ª Série EM, Educação Infantil, EF1/EF2 e anos letivos', () => {
  const em1 = parseGradeContext('1ª Série')
  assert.equal(em1.year, 10)
  assert.equal(em1.stage, 'em')
  assert.equal(em1.isExplicit, true)

  const em2 = parseGradeContext('2ª SÉRIE A - MATUTINO')
  assert.equal(em2.year, 11)
  assert.equal(em2.stage, 'em')

  const ei = parseGradeContext('NÍVEL 5 - VESPERTINO')
  assert.equal(ei.stage, 'ei')
  assert.equal(ei.isEarlyChildhood, true)
  assert.equal(ei.year, 1)

  const ef2 = resolveStudentGradeInfo({ serie: '', turma: '8º ANO B • 2027', profileSerie: '' })
  assert.equal(ef2.year, 8)
  assert.equal(ef2.stage, 'ef2')

  assert.deepEqual(getStrictAdjacentGradeBounds(6), { min: 6, max: 7 })
  assert.deepEqual(getStrictAdjacentGradeBounds(1), { min: 1, max: 2 })

  const simEm = inferGradeRangeFromSeries(['1ª Série', '2ª Série'])
  assert.equal(simEm.gradeMin, 10)
  assert.equal(simEm.gradeMax, 11)
})

test('Legibilidade: avalia tamanho de enunciado/alternativas, 5 opções e desequilíbrio de resposta correta', () => {
  const good = evaluateQuestionReadability({
    questionText: 'Qual organela produz ATP na respiração celular?',
    options: [
      { id: 'a', text: 'Mitocôndria', isCorrect: true },
      { id: 'b', text: 'Ribossomo', isCorrect: false },
      { id: 'c', text: 'Lisossomo', isCorrect: false },
      { id: 'd', text: 'Centríolo', isCorrect: false },
    ],
    gradeMin: 7,
    gradeMax: 8,
  })
  assert.equal(good.isConcise, true)
  assert.deepEqual(good.issues, [])

  const verboseAndSkewed = evaluateQuestionReadability({
    questionText: 'A'.repeat(280),
    options: [
      {
        id: 'a',
        text: 'Esta alternativa correta traz uma explicação muito longa e detalhada para entregar a resposta',
        isCorrect: true,
      },
      { id: 'b', text: 'Opção B curta', isCorrect: false },
      { id: 'c', text: 'Opção C curta', isCorrect: false },
      { id: 'd', text: 'Opção D curta', isCorrect: false },
      { id: 'e', text: 'Quinta opção extra', isCorrect: false },
    ],
    gradeMin: 6,
    gradeMax: 7,
  })
  assert.equal(verboseAndSkewed.isConcise, false)
  assert.ok(verboseAndSkewed.issues.length >= 4)

  const rulesEf1 = buildReadabilityPromptRules(2)
  assert.ok(rulesEf1.includes('165 caracteres'))
  assert.equal(normalizeTargetAnswer([{ text: 'Mitocôndria!', isCorrect: true }]), 'mitocondria')
})

test('Repetição Espaçada, Teto 80/20 por Partida, Fadiga de Conceito e Embeddings Semânticos', () => {
  const dayMs = 86_400_000
  const nowMs = Date.UTC(2026, 11, 27, 12, 0, 0)

  // Curva exponencial de revisão
  const errPlan = computeNextReviewPlan({ wasCorrect: false, previousConsecutiveCorrect: 2, nowMs })
  assert.equal(errPlan.consecutiveCorrect, 0)
  assert.equal(errPlan.mastered, false)
  assert.equal(errPlan.nextReviewMs, nowMs + 3 * dayMs)

  const assistedPlan = computeNextReviewPlan({
    wasCorrect: true,
    assisted: true,
    previousConsecutiveCorrect: 1,
    nowMs,
  })
  assert.equal(assistedPlan.consecutiveCorrect, 0)
  assert.equal(assistedPlan.nextReviewMs, nowMs + 3 * dayMs)

  const hit1 = computeNextReviewPlan({ wasCorrect: true, previousConsecutiveCorrect: 0, nowMs })
  assert.equal(hit1.nextReviewMs, nowMs + 21 * dayMs)
  const hit2 = computeNextReviewPlan({ wasCorrect: true, previousConsecutiveCorrect: 1, nowMs })
  assert.equal(hit2.nextReviewMs, nowMs + 60 * dayMs)
  const hit3 = computeNextReviewPlan({ wasCorrect: true, previousConsecutiveCorrect: 2, nowMs })
  assert.equal(hit3.mastered, true)

  const makeQ = (id, overrides = {}) => ({
    id,
    theme: 'ciencias',
    grade_min: 7,
    grade_max: 7,
    difficulty: 'medium',
    question_text: `Pergunta curta ${id} sobre biologia`,
    options: [
      { id: 'a', text: `Resposta única ${id}`, isCorrect: true },
      { id: 'b', text: 'Distrator X', isCorrect: false },
      { id: 'c', text: 'Distrator Y', isCorrect: false },
      { id: 'd', text: 'Distrator Z', isCorrect: false },
    ],
    origin: 'ai',
    grade_verified: true,
    is_concise: true,
    is_active: true,
    ...overrides,
  })

  // Quebra do ciclo eterno: se todas as 40 já passaram do cooldown e não há inéditas, limita reciclagem a 2/8 (<=25%) e aciona IA
  const all40Cooled = Array.from({ length: 40 }, (_, i) => makeQ(`q-${i}`))
  const oldHist = new Map(
    all40Cooled.map(q => [
      q.id,
      {
        lastSeenMs: nowMs - 25 * dayMs,
        anyIncorrect: false,
        seenCount: 1,
        nextReviewMs: nowMs - 2 * dayMs,
        mastered: false,
      },
    ])
  )
  const capped = selectQuestionsFromPool({
    candidates: all40Cooled,
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    gradeYear: 7,
    count: 8,
    historyByQuestionId: oldHist,
    nowMs,
  })
  assert.equal(capped.cooledUsed, 2, 'Deve limitar revisão a no máximo 2 questões em uma partida de 8')
  assert.equal(capped.selected.length, 2)
  assert.equal(capped.shouldCallAi, true, 'Deve chamar IA para manter ~75-80% de questões inéditas')

  // Questões dominadas (mastered) não voltam em partidas normais
  const masteredPool = [makeQ('m1'), makeQ('m2')]
  const masteredHist = new Map([
    ['m1', { lastSeenMs: nowMs - 30 * dayMs, anyIncorrect: false, seenCount: 3, mastered: true }],
  ])
  const selMastered = selectQuestionsFromPool({
    candidates: masteredPool,
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    gradeYear: 7,
    count: 2,
    historyByQuestionId: masteredHist,
    nowMs,
  })
  assert.deepEqual(selMastered.selected.map(q => q.id), ['m2'])

  // Fadiga de conceito e deduplicação de resposta correta dentro da mesma partida
  const conceptPool = [
    makeQ('c-fatigued', {
      concept_tag: 'mitocondria',
      options: [
        { id: 'a', text: 'Mitocôndria', isCorrect: true },
        { id: 'b', text: 'Núcleo', isCorrect: false },
      ],
    }),
    makeQ('c-same-ans', {
      concept_tag: 'respiracao',
      options: [
        { id: 'a', text: 'Mitocôndria', isCorrect: true },
        { id: 'b', text: 'Cloroplasto', isCorrect: false },
      ],
    }),
    makeQ('c-fresh-1', {
      concept_tag: 'camadas_terra',
      options: [
        { id: 'a', text: 'Manto terrestre', isCorrect: true },
        { id: 'b', text: 'Núcleo interno', isCorrect: false },
      ],
    }),
    makeQ('c-fresh-2', {
      concept_tag: 'ciclo_agua',
      options: [
        { id: 'a', text: 'Evaporação', isCorrect: true },
        { id: 'b', text: 'Sublimação', isCorrect: false },
      ],
    }),
  ]
  const recentConceptHist = new Map([
    [
      'seen-yesterday',
      { lastSeenMs: nowMs - 1 * dayMs, anyIncorrect: false, seenCount: 1, conceptTag: 'mitocondria' },
    ],
  ])
  const selConcept = selectQuestionsFromPool({
    candidates: conceptPool,
    theme: 'ciencias',
    effectiveDifficulty: 'medium',
    gradeYear: 7,
    count: 3,
    historyByQuestionId: recentConceptHist,
    nowMs,
  })
  const pickedIds = selConcept.selected.map(s => s.id)
  assert.ok(pickedIds.includes('c-fresh-1') && pickedIds.includes('c-fresh-2'))
  assert.equal(
    pickedIds.includes('c-fatigued') && pickedIds.includes('c-same-ans'),
    false,
    'Não deve juntar duas questões com a mesma resposta factual ("Mitocôndria") na mesma partida'
  )

  // Similaridade de cosseno para deduplicação semântica via embeddings
  const v1 = [1, 0, 0, 0]
  const vNear = [0.95, 0.31, 0, 0]
  const vDiff = [0, 1, 0, 0]
  assert.ok(computeCosineSimilarity(v1, vNear) > 0.9)
  assert.equal(isSemanticEmbeddingDuplicate(vNear, [v1], 0.85), true)
  assert.equal(isSemanticEmbeddingDuplicate(vDiff, [v1], 0.85), false)
})

test('Catálogo Anti-Collapse e Auditoria do Banco identificam pendências reais', () => {
  const sub = pickUnderrepresentedSubtopics({
    theme: 'ciencias',
    stage: 'ef2',
    usedTextsOrSubtopics: [
      'Qual organela produz energia nas misturas homogêneas?',
      'Como funciona o sistema digestório?',
    ],
    count: 3,
  })
  assert.equal(sub.chosen.length, 3)
  assert.ok(!sub.chosen.includes('sistema digestório e respiratório'))

  const emp = computeEmpiricalDifficulty(20, 19)
  assert.equal(emp.recommended, 'easy')
  assert.equal(emp.accuracyPct, 95)

  const audited = auditBankQuestionRow({
    id: 'row-1',
    theme: 'ciencias',
    grade_min: 1,
    grade_max: 12,
    grade_verified: false,
    difficulty: 'hard',
    attempts_count: 20,
    correct_count: 19,
    question_text: 'Enunciado muito longo '.repeat(22),
    options: [
      { id: 'a', text: 'Correta', isCorrect: true },
      { id: 'b', text: 'Errada 1', isCorrect: false },
      { id: 'c', text: 'Errada 2', isCorrect: false },
      { id: 'd', text: 'Errada 3', isCorrect: false },
      { id: 'e', text: 'Errada 4', isCorrect: false },
    ],
    origin: 'simulados',
  })

  assert.ok(audited.issues.includes('broad_grade'))
  assert.ok(audited.issues.includes('too_long_stem'))
  assert.ok(audited.issues.includes('five_options'))
  assert.ok(audited.issues.includes('missing_concept_tag'))
  assert.ok(audited.issues.includes('empirical_difficulty_mismatch'))
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {
  areConceptsSimilar,
  selectQuestionsFromPool,
} from '../lib/impacto-play/questionSelection.ts'

const NOW = Date.UTC(2026, 11, 28, 12, 0, 0)
const DAY = 86_400_000

function row(id, concept, extra = {}) {
  return {
    id,
    theme: 'conhecimentos_gerais',
    grade_min: 5,
    grade_max: 7,
    difficulty: 'medium',
    question_text: `Pergunta ${id} sobre ${concept || id}`,
    options: [
      { id: 'a', text: `resposta ${id}`, isCorrect: true },
      { id: 'b', text: 'x', isCorrect: false },
      { id: 'c', text: 'y', isCorrect: false },
      { id: 'd', text: 'z', isCorrect: false },
    ],
    concept_tag: concept,
    grade_verified: true,
    is_concise: true,
    usage_count: 0,
    is_active: true,
    ...extra,
  }
}

function seen(daysAgo, extra = {}) {
  return {
    lastSeenMs: NOW - daysAgo * DAY,
    anyIncorrect: false,
    seenCount: 1,
    consecutiveCorrect: 1,
    correctCount: 1,
    wrongCount: 0,
    nextReviewMs: NOW + 21 * DAY,
    mastered: false,
    ...extra,
  }
}

const base = {
  theme: 'conhecimentos_gerais',
  effectiveDifficulty: 'medium',
  gradeYear: 6,
  nowMs: NOW,
  randomizeSeed: 42,
}

test('areConceptsSimilar catches rewordings but not unrelated concepts', () => {
  assert.equal(areConceptsSimilar('prensa_de_gutenberg', 'prensa_de_gutenberg_invencao'), true)
  assert.equal(areConceptsSimilar('eclipse_solar', 'eclipse_solar_alinhamento'), true)
  assert.equal(areConceptsSimilar('cores_coleta_seletiva', 'coleta_seletiva_lixo'), true)
  assert.equal(areConceptsSimilar('capital_argentina', 'capital_australia_camberra'), false)
  assert.equal(areConceptsSimilar('aneis_de_saturno', 'velocidade_guepardo'), false)
  assert.equal(areConceptsSimilar('', 'qualquer'), false)
})

test('a conceptual twin of something already seen is served only after genuinely new questions', () => {
  const candidates = [
    row('seen1', 'eclipse_solar'),
    row('twin', 'eclipse_solar_alinhamento'),
    row('new1', 'vulcoes_erupcao'),
    row('new2', 'ciclo_da_agua'),
    row('new3', 'bandeira_do_japao'),
  ]
  const historyByQuestionId = new Map([['seen1', seen(10, { conceptTag: 'eclipse_solar' })]])
  const res = selectQuestionsFromPool({ ...base, candidates, count: 3, historyByQuestionId })
  const ids = res.selected.map(r => r.id)
  assert.deepEqual(new Set(ids), new Set(['new1', 'new2', 'new3']))
  assert.equal(res.freshPoolSize, 3)
  assert.equal(res.conceptDuplicatePoolSize, 1)
})

test('twins are NOT used while AI can still supply (shouldCallAi) but are the first emergency resort', () => {
  const candidates = [row('seen1', 'eclipse_solar'), row('twin', 'eclipse_solar_alinhamento'), row('new1', 'vulcoes')]
  const historyByQuestionId = new Map([['seen1', seen(1, { conceptTag: 'eclipse_solar' })]])

  const normal = selectQuestionsFromPool({ ...base, candidates, count: 3, historyByQuestionId })
  assert.deepEqual(normal.selected.map(r => r.id), ['new1'])
  assert.equal(normal.shouldCallAi, true)
  assert.equal(normal.missingCount, 2)

  const emergency = selectQuestionsFromPool({
    ...base,
    candidates,
    count: 3,
    historyByQuestionId,
    allowRecentFallback: true,
  })
  const ids = emergency.selected.map(r => r.id)
  assert.equal(ids[0], 'new1')
  assert.equal(ids[1], 'twin') // unseen id beats re-showing the exact same question
  assert.equal(ids[2], 'seen1')
})

test('semantic embedding twin is detected even without concept tags', () => {
  const v = [1, 0, 0, 0]
  const candidates = [
    row('seen1', null, { embedding: v }),
    row('twin', null, { embedding: [0.99, 0.05, 0, 0] }),
    row('new1', null, { embedding: [0, 1, 0, 0] }),
  ]
  const historyByQuestionId = new Map([['seen1', seen(20)]])
  const res = selectQuestionsFromPool({ ...base, candidates, count: 1, historyByQuestionId })
  assert.deepEqual(res.selected.map(r => r.id), ['new1'])
  assert.equal(res.conceptDuplicatePoolSize, 1)
})

test('emergency recycling shows the least-exposed questions first, not the same favourites', () => {
  const candidates = ['a', 'b', 'c', 'd'].map(id => row(id, `conceito_${id}_unico`))
  const historyByQuestionId = new Map([
    ['a', seen(1, { seenCount: 5 })],
    ['b', seen(1, { seenCount: 1 })],
    ['c', seen(1, { seenCount: 3 })],
    ['d', seen(1, { seenCount: 2 })],
  ])
  const res = selectQuestionsFromPool({
    ...base,
    candidates,
    count: 3,
    historyByQuestionId,
    allowRecentFallback: true,
  })
  assert.deepEqual(res.selected.map(r => r.id), ['b', 'd', 'c'])
})

test('same-match twins are never picked together', () => {
  const candidates = [
    row('n1', 'prensa_de_gutenberg'),
    row('n2', 'prensa_gutenberg_invencao'),
    row('n3', 'vulcoes'),
  ]
  const res = selectQuestionsFromPool({ ...base, candidates, count: 2, historyByQuestionId: new Map() })
  const tags = res.selected.map(r => r.concept_tag)
  assert.equal(tags.includes('vulcoes'), true)
  assert.equal(tags.filter(t => t.includes('gutenberg')).length, 1)
})

test('mastered questions are never served before fresh ones and wrong answers come back first when due', () => {
  const candidates = [row('m', 'm_conceito_alpha'), row('w', 'w_conceito_beta'), row('f', 'f_conceito_gamma')]
  const historyByQuestionId = new Map([
    ['m', seen(40, { mastered: true, consecutiveCorrect: 3, nextReviewMs: NOW + 100 * DAY })],
    ['w', seen(5, { anyIncorrect: true, wrongCount: 1, correctCount: 0, nextReviewMs: NOW - DAY })],
  ])
  const res = selectQuestionsFromPool({
    ...base,
    candidates: [
      ...candidates,
      ...Array.from({ length: 40 }, (_, i) => row(`pad${i}`, `pad_unico_${i}_${i * 7}`, { grade_verified: true })),
    ],
    count: 4,
    historyByQuestionId,
  })
  const ids = res.selected.map(r => r.id)
  assert.equal(ids.includes('m'), false)
})

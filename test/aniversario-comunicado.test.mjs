import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseBirthDateParts,
  matchesBirthdayOnDate,
  calculateAgeOnDate,
  extractFirstName,
  buildBirthdayComunicadoId,
  applyAniversarioTemplateVars,
  isHourMinuteReached,
  isStudentEligibleForAniversario,
} from '../lib/aniversario/aniversarioUtils.ts'

test('parseBirthDateParts suporta YYYY-MM-DD, ISO e DD/MM/YYYY', () => {
  assert.deepEqual(parseBirthDateParts('2014-05-09'), { year: 2014, month: 5, day: 9 })
  assert.deepEqual(parseBirthDateParts('2014-05-09T00:00:00.000Z'), { year: 2014, month: 5, day: 9 })
  assert.deepEqual(parseBirthDateParts('09/05/2014'), { year: 2014, month: 5, day: 9 })
  assert.deepEqual(parseBirthDateParts('29/02/2016'), { year: 2016, month: 2, day: 29 })
  assert.equal(parseBirthDateParts(''), null)
  assert.equal(parseBirthDateParts('99/99/2020'), null)
})

test('matchesBirthdayOnDate identifica aniversariantes exatos e regra de 29/02 em ano não bissexto', () => {
  assert.equal(matchesBirthdayOnDate('2014-12-25', '2026-12-25'), true)
  assert.equal(matchesBirthdayOnDate('25/12/2014', '2026-12-25'), true)
  assert.equal(matchesBirthdayOnDate('24/12/2014', '2026-12-25'), false)

  // Nascidos em 29/02 comemoram em 28/02 nos anos não bissextos (ex: 2026) e em 29/02 nos bissextos (ex: 2024)
  assert.equal(matchesBirthdayOnDate('2016-02-29', '2026-02-28'), true)
  assert.equal(matchesBirthdayOnDate('2016-02-29', '2024-02-28'), false)
  assert.equal(matchesBirthdayOnDate('2016-02-29', '2024-02-29'), true)
})

test('calculateAgeOnDate calcula idade correta na data alvo', () => {
  assert.equal(calculateAgeOnDate('2014-12-25', '2026-12-25'), 12)
  assert.equal(calculateAgeOnDate('25/12/2010', '2026-12-25'), 16)
  assert.equal(calculateAgeOnDate('', '2026-12-25'), null)
})

test('buildBirthdayComunicadoId gera chave anual idempotente sem prefixos legados', () => {
  assert.equal(buildBirthdayComunicadoId(2026, 'a_12345'), 'AD-COM-ANIV-2026-12345')
  assert.equal(buildBirthdayComunicadoId(2027, '_ALU987'), 'AD-COM-ANIV-2027-987')
})

test('applyAniversarioTemplateVars substitui todas as variáveis dinâmicas', () => {
  const rendered = applyAniversarioTemplateVars(
    'Parabéns, {primeiro_nome}! {nome_responsavel}, {nome_aluno} ({turma}) completa {idade} em {ano_letivo}.',
    {
      nomeAluno: 'Lucas Gabriel Silva',
      nomeResponsavel: 'Mariana e João',
      turma: '6º Ano A',
      idade: 12,
      anoLetivo: '2026',
    }
  )
  assert.equal(
    rendered,
    'Parabéns, Lucas! Mariana e João, Lucas Gabriel Silva (6º Ano A) completa 12 anos em 2026.'
  )
  assert.equal(extractFirstName('  Ana Clara Souza '), 'Ana')
})

test('isHourMinuteReached respeita horário configurado para disparo automático', () => {
  assert.equal(isHourMinuteReached(7, 59, '08:00'), false)
  assert.equal(isHourMinuteReached(8, 0, '08:00'), true)
  assert.equal(isHourMinuteReached(14, 15, '08:00'), true)
  assert.equal(isHourMinuteReached(8, 30, '09:00'), false)
})

test('isStudentEligibleForAniversario bloqueia alunos inativos/transferidos/cancelados', () => {
  assert.equal(isStudentEligibleForAniversario('matriculado'), true)
  assert.equal(isStudentEligibleForAniversario('ativo'), true)
  assert.equal(isStudentEligibleForAniversario('inativo'), false)
  assert.equal(isStudentEligibleForAniversario('transferido'), false)
  assert.equal(isStudentEligibleForAniversario('cancelado'), false)
})

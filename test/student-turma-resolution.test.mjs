import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTurmaPostgrestOrClauses,
  isAlunoCursandoTurma,
  isTurmaIntegral,
  resolveTurmaFromList,
} from '../lib/studentTurmaUtils.ts'

test('Resolução de turma por ID/ano e vínculo de alunos cursando', async (t) => {
  const turmas = [
    { id: '1216', nome: '2ª SÉRIE - ENSINO MÉDIO', codigo: '1216', ano: 2027, serie: '2ª Série', turno: 'Matutino', dados: { segmento: 'Ensino Médio' } },
    { id: '5948', nome: '2ª SÉRIE - ENSINO MÉDIO', codigo: '5948', ano: 2026, serie: '2ª Série', turno: 'Matutino', dados: { segmento: 'Ensino Médio' } },
    { id: '1789', nome: '1º ANO D - INTEGRAL/INTERMEDIÁRIO', codigo: '1789', ano: 2026, serie: '1º Ano', turno: 'Integral/Intermediário', dados: { segmento: 'Ensino Fundamental I' } },
    { id: '1479', nome: '1º ANO A - MATUTINO', codigo: '1479', ano: 2026, serie: '1º Ano', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental I' } },
  ]

  await t.test('resolveTurmaFromList desambigua turmas com mesmo nome entre anos diferentes', () => {
    const t2026ById = resolveTurmaFromList(turmas, '5948', 2026)
    assert.equal(t2026ById?.id, '5948')
    assert.equal(t2026ById?.ano, 2026)

    const t2026ByName = resolveTurmaFromList(turmas, '2ª SÉRIE - ENSINO MÉDIO', 2026)
    assert.equal(t2026ByName?.id, '5948')
    assert.equal(t2026ByName?.ano, 2026)

    const t2027ByName = resolveTurmaFromList(turmas, '2ª SÉRIE - ENSINO MÉDIO', 2027)
    assert.equal(t2027ByName?.id, '1216')
    assert.equal(t2027ByName?.ano, 2027)
  })

  await t.test('isAlunoCursandoTurma mantém vínculo do ano 2026 mesmo após rematrícula para 2027', () => {
    const alunoRematriculado = {
      id: '5450',
      nome: 'Breno Abdonor Casemiro',
      status: 'matriculado',
      turma: '3828',
      dados: {
        anoLetivo: '2027',
        historicoTurmas: [
          {
            id: 'HIST-1797358105771',
            serie: '2ª Série',
            status: 'Anterior',
            segmento: 'Ensino Médio',
            anoLetivo: '2026',
            serieTurma: '5948',
          },
          {
            id: 'HIST-1797648905133-m4sl',
            serie: '3ª Série',
            status: 'Cursando',
            turmaId: '3828',
            anoLetivo: '2027',
            serieTurma: '3828',
          },
        ],
      },
    }

    assert.equal(isAlunoCursandoTurma(alunoRematriculado, turmas[1], 2026, turmas), true)
    assert.equal(isAlunoCursandoTurma(alunoRematriculado, turmas[0], 2027, turmas), false)
  })

  await t.test('isAlunoCursandoTurma continua ocultando turma anterior de transferência no mesmo ano', () => {
    const alunoTrocadoNoMesmoAno = {
      id: '201',
      nome: 'Aluno Trocado',
      status: 'matriculado',
      turma: '5949',
      dados: {
        anoLetivo: '2026',
        historicoTurmas: [
          { anoLetivo: '2026', serieTurma: '5948', status: 'Anterior' },
          { anoLetivo: '2026', serieTurma: '5949', status: 'Cursando' },
        ],
      },
    }

    assert.equal(isAlunoCursandoTurma(alunoTrocadoNoMesmoAno, turmas[1], 2026, turmas), false)
  })

  await t.test('buildTurmaPostgrestOrClauses inclui turmaId/turma_id, cota caracteres especiais e inclui Integral', () => {
    assert.equal(isTurmaIntegral(turmas[2]), true)
    assert.equal(isTurmaIntegral(turmas[1]), false)

    const clauses = buildTurmaPostgrestOrClauses(['1789', '1º ANO D (INTEGRAL), 2026'], true)
    assert.ok(clauses.some(c => c.includes('turmaId')))
    assert.ok(clauses.some(c => c.includes('turma_id')))
    assert.ok(clauses.some(c => c.startsWith('dados->historicoTurmas.cs."')))
    assert.ok(clauses.includes('dados->isIntegralIntermediario.eq.true'))
  })
})

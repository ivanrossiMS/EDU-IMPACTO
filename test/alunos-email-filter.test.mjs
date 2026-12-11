import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  getStudentRefKeys,
  hasGuardianEmail,
  hasStudentEmail,
  hasValidEmail,
  matchesEmailFilters,
  normalizeEmailFilter,
} from '../lib/alunosEmailFilter.ts'

test('hasValidEmail: distingue e-mails válidos de vazios e placeholders', () => {
  assert.equal(hasValidEmail('aluno@escola.com.br'), true)
  assert.equal(hasValidEmail('  PAI@GMAIL.COM '), true)
  assert.equal(hasValidEmail(''), false)
  assert.equal(hasValidEmail('   '), false)
  assert.equal(hasValidEmail(null), false)
  assert.equal(hasValidEmail(undefined), false)
  assert.equal(hasValidEmail('null'), false)
  assert.equal(hasValidEmail('undefined'), false)
  assert.equal(hasValidEmail('N/A'), false)
  assert.equal(hasValidEmail('Sem e-mail'), false)
})

test('normalizeEmailFilter: aceita apenas com_email e sem_email', () => {
  assert.equal(normalizeEmailFilter('com_email'), 'com_email')
  assert.equal(normalizeEmailFilter('sem_email'), 'sem_email')
  assert.equal(normalizeEmailFilter('todos'), 'todos')
  assert.equal(normalizeEmailFilter('invalid'), 'todos')
  assert.equal(normalizeEmailFilter(null), 'todos')
})

test('hasStudentEmail: verifica coluna principal e campos JSONB do aluno', () => {
  assert.equal(hasStudentEmail({ email: 'maria@aluno.com' }), true)
  assert.equal(hasStudentEmail({ email: '', dados_email: 'maria@aluno.com' }), true)
  assert.equal(hasStudentEmail({ email: null, dados: { emailAluno: 'maria@aluno.com' } }), true)
  assert.equal(hasStudentEmail({ email: null, dados: { email_aluno: 'maria@aluno.com' } }), true)
  assert.equal(hasStudentEmail({ email: '', dados: { email: '  ' } }), false)
  assert.equal(hasStudentEmail({ email: 'null', dados: {} }), false)
})

test('hasGuardianEmail: prioriza responsáveis vinculados e faz fallback para legado apenas sem vínculos', () => {
  // Caso 1: possui responsável vinculado com e-mail e outro sem e-mail
  assert.equal(
    hasGuardianEmail({ id: 'AL-1', dados: {} }, [
      { id: 'R-1', nome: 'Mãe', email: 'mae@familia.com' },
      { id: 'R-2', nome: 'Pai', email: '' },
    ]),
    true
  )

  // Caso 2: responsável vinculado sem e-mail prevalece sobre campo legado antigo em dados
  assert.equal(
    hasGuardianEmail(
      { id: 'AL-2', dados_email_resp: 'antigo@legado.com', dados: { emailResponsavel: 'antigo@legado.com' } },
      [{ id: 'R-3', nome: 'Mãe', email: null }]
    ),
    false
  )

  // Caso 3: sem vínculos na tabela aluno_responsavel, usa JSONB ou campos legados
  assert.equal(
    hasGuardianEmail(
      { id: 'AL-3', dados_responsaveis: [{ nome: 'Pai', email: 'pai@familia.com' }] },
      []
    ),
    true
  )
  assert.equal(
    hasGuardianEmail(
      { id: 'AL-4', dados_email_resp_fin: 'fin@familia.com' },
      []
    ),
    true
  )
  assert.equal(
    hasGuardianEmail({ id: 'AL-5', dados: {} }, []),
    false
  )
})

test('matchesEmailFilters: combina filtros de aluno e responsável corretamente', () => {
  const alunoComAmbos = { id: '1', email: 'aluno@x.com' }
  const respComEmail = [{ id: 'R1', nome: 'Resp', email: 'resp@x.com' }]
  const respSemEmail = [{ id: 'R2', nome: 'Resp', email: '' }]

  assert.equal(matchesEmailFilters(alunoComAmbos, respComEmail, 'com_email', 'com_email'), true)
  assert.equal(matchesEmailFilters(alunoComAmbos, respSemEmail, 'com_email', 'com_email'), false)
  assert.equal(matchesEmailFilters(alunoComAmbos, respSemEmail, 'com_email', 'sem_email'), true)
  assert.equal(matchesEmailFilters({ id: '2', email: '' }, respSemEmail, 'sem_email', 'sem_email'), true)
  assert.equal(matchesEmailFilters({ id: '2', email: '' }, respComEmail, 'sem_email', 'com_email'), true)
})

test('getStudentRefKeys: extrai todas as referências únicas do aluno', () => {
  assert.deepEqual(
    getStudentRefKeys({ id: 'AL-1', matricula: '00123', dados_codigo: '00123', dados_id: 'AL-1' }),
    ['AL-1', '00123']
  )
})

test('contrato API e UI de Gestão de Alunos inclui filtros de e-mail do aluno e dos responsáveis', () => {
  const apiRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/alunos/route.ts'),
    'utf8'
  )
  assert.match(apiRoute, /url\.searchParams\.get\('emailAluno'\)/)
  assert.match(apiRoute, /url\.searchParams\.get\('emailResponsavel'\)/)
  assert.match(apiRoute, /matchesEmailFilters/)

  const alunosPage = fs.readFileSync(
    path.join(process.cwd(), 'app/(app)/academico/alunos/page.tsx'),
    'utf8'
  )
  assert.match(alunosPage, /emailAluno:\s*'todos'/)
  assert.match(alunosPage, /emailResponsavel:\s*'todos'/)
  assert.match(alunosPage, /E-mail do Aluno/)
  assert.match(alunosPage, /E-mail dos Responsáveis/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

import {
  normalizeEmail,
  isValidRealEmail,
  extractStudentEmail,
  extractResponsavelEmail,
  findEmailConflict,
} from '../lib/server/emailUniqueness.ts'

function createMockAdminClient(tables = {}, liveAuthUsers = {}) {
  return {
    from(tableName) {
      const rows = tables[tableName] || []
      const builder = {
        select() { return builder },
        or() { return builder },
        ilike() { return builder },
        limit() { return builder },
        then(resolve, reject) {
          return Promise.resolve({ data: rows, error: null }).then(resolve, reject)
        },
      }
      return builder
    },
    auth: {
      admin: {
        async getUserById(id) {
          return { data: { user: liveAuthUsers[id] || null }, error: null }
        },
      },
    },
  }
}

test('normalizeEmail e isValidRealEmail validam e normalizam corretamente', () => {
  assert.equal(normalizeEmail('  Aluno2@Aluno2.COM.BR '), 'aluno2@aluno2.com.br')
  assert.equal(normalizeEmail(null), '')
  assert.equal(isValidRealEmail('aluno2@aluno2.com.br'), true)
  assert.equal(isValidRealEmail('aluno.4697@impactoedu.local'), false)
  assert.equal(isValidRealEmail('invalido'), false)
  assert.equal(isValidRealEmail(''), false)
})

test('extractStudentEmail e extractResponsavelEmail extraem e-mails de coluna ou dados JSONB', () => {
  assert.equal(extractStudentEmail({ email: '  A@B.COM ' }), 'a@b.com')
  assert.equal(extractStudentEmail({ email: '', dados: { emailAluno: 'C@D.COM' } }), 'c@d.com')
  assert.equal(extractStudentEmail({ dados: { email_aluno: 'E@F.COM' } }), 'e@f.com')
  assert.equal(extractResponsavelEmail({ email: null, dados: { email: 'RESP@X.COM' } }), 'resp@x.com')
})

test('findEmailConflict: aceita somente novos e-mails não vinculados', async () => {
  const adminClient = createMockAdminClient({
    alunos: [{ id: '4697', nome: 'Aluno Atual', email: 'atual@aluno.com', dados: {} }],
    responsaveis: [{ id: 'R1', nome: 'Responsável 1', email: 'resp@familia.com', dados: {} }],
    system_users: [{ id: 'U1', nome: 'Colab 1', email: 'colab@escola.com', dados: {} }],
    funcionarios: [{ id: 'F1', nome: 'Func 1', email: 'func@escola.com', dados: {} }],
    mantenedores: [{ id: 'M1', nome: 'Mantenedor', email: 'mant@escola.com' }],
  })

  const res = await findEmailConflict(
    'novo.email@escola.com',
    { alunoId: '4697' },
    { adminClient, findAuthByEmail: async () => null }
  )
  assert.equal(res.conflict, false)
})

test('findEmailConflict: bloqueia e-mail já vinculado a outro aluno, responsável, colaborador, mantenedor ou auth', async () => {
  const adminClient = createMockAdminClient(
    {
      alunos: [
        { id: '4697', nome: 'Aluno 1', email: 'aluno1@escola.com', dados: {} },
        { id: '4698', nome: 'Aluno 2', email: '', dados: { emailAluno: 'aluno2@aluno2.com.br' } },
      ],
      responsaveis: [{ id: 'R1', nome: 'Mãe', email: 'mae@familia.com', dados: {} }],
      system_users: [{ id: 'U1', nome: 'Professor', email: 'prof@escola.com', dados: {} }],
      funcionarios: [{ id: 'F1', nome: 'Secretária', email: 'sec@escola.com', dados: {} }],
      mantenedores: [{ id: 'M1', nome: 'Mantenedor', email: 'diretor@mant.com' }],
    },
    {
      'auth-99': { id: 'auth-99', email: 'orfao@auth.com', user_metadata: {} },
    }
  )

  const cAluno = await findEmailConflict(
    'ALUNO2@aluno2.com.br',
    { alunoId: '4697' },
    { adminClient, findAuthByEmail: async () => null }
  )
  assert.equal(cAluno.conflict, true)
  assert.equal(cAluno.entityType, 'aluno')

  const cResp = await findEmailConflict(
    'mae@familia.com',
    { alunoId: '4697' },
    { adminClient, findAuthByEmail: async () => null }
  )
  assert.equal(cResp.conflict, true)
  assert.equal(cResp.entityType, 'responsavel')

  const cSys = await findEmailConflict(
    'prof@escola.com',
    { alunoId: '4697' },
    { adminClient, findAuthByEmail: async () => null }
  )
  assert.equal(cSys.conflict, true)
  assert.equal(cSys.entityType, 'colaborador')

  const cFunc = await findEmailConflict(
    'sec@escola.com',
    { alunoId: '4697' },
    { adminClient, findAuthByEmail: async () => null }
  )
  assert.equal(cFunc.conflict, true)
  assert.equal(cFunc.entityType, 'colaborador')

  const cMant = await findEmailConflict(
    'diretor@mant.com',
    { alunoId: '4697' },
    { adminClient, findAuthByEmail: async () => null }
  )
  assert.equal(cMant.conflict, true)
  assert.equal(cMant.entityType, 'mantenedor')

  const cAuth = await findEmailConflict(
    'orfao@auth.com',
    { alunoId: '4697' },
    {
      adminClient,
      findAuthByEmail: async () => ({ id: 'auth-99', email: 'orfao@auth.com', user_metadata: {} }),
    }
  )
  assert.equal(cAuth.conflict, true)
  assert.equal(cAuth.entityType, 'auth')
})

test('findEmailConflict: ignora falso-positivo de wildcard SQL e cache Auth obsoleto', async () => {
  const adminClient = createMockAdminClient(
    {
      alunos: [{ id: '999', nome: 'Wildcard', email: 'a_b@x.com', dados: {} }],
    },
    {
      'auth-stale': { id: 'auth-stale', email: 'mudou@x.com', user_metadata: {} },
    }
  )

  const res = await findEmailConflict(
    'axb@x.com',
    { alunoId: '4697' },
    {
      adminClient,
      findAuthByEmail: async () => ({ id: 'auth-stale', email: 'axb@x.com', user_metadata: {} }),
    }
  )
  assert.equal(res.conflict, false)
})

test('contrato de unicidade de e-mail nas rotas e na UI do Perfil', () => {
  const patchAlunoRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/alunos/[id]/route.ts'),
    'utf8'
  )
  assert.match(patchAlunoRoute, /findEmailConflict/)
  assert.match(patchAlunoRoute, /syncAlunoAuthOnEmailChange/)

  const alunosRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/alunos/route.ts'),
    'utf8'
  )
  assert.match(alunosRoute, /findEmailConflict/)

  const respRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/responsaveis/route.ts'),
    'utf8'
  )
  assert.match(respRoute, /findEmailConflict/)

  const funcRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/rh/funcionarios/route.ts'),
    'utf8'
  )
  assert.match(funcRoute, /findEmailConflict/)

  const usuariosIdRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/configuracoes/usuarios/[id]/route.ts'),
    'utf8'
  )
  assert.match(usuariosIdRoute, /findEmailConflict/)

  const firstAccessRoute = fs.readFileSync(
    path.join(process.cwd(), 'app/api/auth/create-first-access/route.ts'),
    'utf8'
  )
  assert.match(firstAccessRoute, /findEmailConflict/)

  const perfilPage = fs.readFileSync(
    path.join(process.cwd(), 'app/agenda-digital/[slug]/perfil/page.tsx'),
    'utf8'
  )
  assert.match(perfilPage, /emailError/)
  assert.match(perfilPage, /toast\.error/)
})

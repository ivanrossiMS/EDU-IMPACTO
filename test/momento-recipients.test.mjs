import test from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveMomentoRecipientGroups,
  formatMomentoTargetLabel,
  formatFamilyMomentoTargetLabel,
} from '../lib/agenda/momentoRecipients.ts'
import {
  buildMomentoResendScopeKey,
  canStaffManageMomentoResend,
  computeMomentoResendCooldownSeconds,
  stripDisambiguationYearSuffix,
} from '../lib/agenda/momentoResendHelpers.ts'

const turmas = [
  { id: 101, codigo: 'T101', nome: '1º Ano A', ano: '2026', professorId: '55' },
  { id: 102, codigo: 'T102', nome: '2º Ano B', ano: '2026', professorId: '56' },
  { id: 201, codigo: 'T201', nome: '1º Ano A', ano: '2025', professorId: '57' },
]

const alunos = [
  { id: '1', nome: 'Ana Clara Silva', turma: '101', anoLetivo: '2026' },
  { id: '2', nome: 'Bruno Souza', turma: '101', anoLetivo: '2026' },
  { id: '3', nome: 'Carla Mendes', turma: '102', anoLetivo: '2026' },
  { id: '4', nome: 'Daniel Rocha', turma: '201', anoLetivo: '2025' },
]

const colaboradores = [
  { id: '55', nome: 'Prof. Mariana', cargo: 'Professora' },
  { id: '56', nome: 'Prof. Carlos', cargo: 'Professor' },
  { id: '99', nome: 'Coord. Beatriz', cargo: 'Coordenadora' },
  { id: '100', nome: 'Dir. Roberto', cargo: 'Diretor' },
]

const chatGroups = [
  { id: 'sync-101', syncId: 'sync-101', nome: '1º Ano A', ano: '2026', colaboradoresIds: ['55'], alunosIds: ['1', '2'] },
  { id: '101', nome: 'Ballet Infantil', ano: '2026', alunosIds: ['1', '3'], colaboradoresIds: [] },
  { id: '300', nome: 'Coordenação', ano: 'Equipe Escolar', isEquipeEscolar: true, colaboradoresIds: ['99', '100'], alunosIds: [] },
]

const equipes = [
  { id: 'eq-1', nome: 'Equipe Diretiva', membrosIds: ['100'] },
]

test('resolveMomentoRecipientGroups: evita colisão entre t_101 (turma) e g_101 (grupo com mesmo ID numérico)', () => {
  const post = {
    id: 'm1',
    author: 'Prof. Mariana',
    targetClasses: ['1º Ano A'],
    targetClassesIds: ['t_101', '101'],
    funcionariosIds: ['55'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, alunos, colaboradores, equipes)
  assert.equal(res.isAllSchool, false)
  assert.equal(res.groups.length, 1)
  assert.equal(res.groups[0].name, '1º Ano A (2026)')
  assert.equal(res.groups[0].kind, 'turma')
  assert.deepEqual(res.groups[0].students, ['Ana Clara Silva', 'Bruno Souza'])
})

test('resolveMomentoRecipientGroups: momento enviado apenas para colaboradores não vira Toda a Escola', () => {
  const post = {
    id: 'm2',
    author: 'Ivan',
    targetClasses: [],
    targetClassesIds: [],
    alunosIds: [],
    funcionariosIds: ['99', '100'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, alunos, colaboradores, equipes)
  assert.equal(res.isAllSchool, false)
  assert.equal(res.groups.length, 1)
  assert.equal(res.groups[0].kind, 'colaboradores')
  assert.deepEqual(res.groups[0].students, ['Coord. Beatriz', 'Dir. Roberto'])
  assert.equal(formatMomentoTargetLabel(res.isAllSchool, res.groups), '2 Colaboradores')
})

test('resolveMomentoRecipientGroups: momento enviado para 1 colaborador mostra nome do colaborador no label', () => {
  const post = {
    id: 'm2b',
    author: 'Ivan',
    targetClasses: [],
    targetClassesIds: [],
    alunosIds: [],
    funcionariosIds: ['99'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, alunos, colaboradores, equipes)
  assert.equal(res.isAllSchool, false)
  assert.equal(formatMomentoTargetLabel(res.isAllSchool, res.groups), 'Coord. Beatriz')
})

test('resolveMomentoRecipientGroups: resolve grupo de Equipe Escolar com seus colaboradores (não 0 alunos)', () => {
  const post = {
    id: 'm3',
    author: 'Ivan',
    targetClasses: ['Coordenação'],
    targetClassesIds: ['g_300', '300'],
    funcionariosIds: ['99', '100'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
    dados: {
      grupos: ['Coordenação'],
      gruposIds: ['300'],
    },
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, alunos, colaboradores, equipes)
  assert.equal(res.isAllSchool, false)
  assert.equal(res.groups.length, 1)
  assert.equal(res.groups[0].name, 'Coordenação')
  assert.equal(res.groups[0].kind, 'equipe')
  assert.equal(res.groups[0].memberType, 'colaborador')
  assert.deepEqual(res.groups[0].students, ['Coord. Beatriz', 'Dir. Roberto'])
  assert.equal(formatMomentoTargetLabel(res.isAllSchool, res.groups), 'Coordenação')
})

test('resolveMomentoRecipientGroups: preserva fallback de nome quando ID não existe mais no catálogo', () => {
  const post = {
    id: 'm4',
    author: 'Ivan',
    targetClasses: ['Turma Arquivada 2024'],
    targetClassesIds: ['t_9999', '9999'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, alunos, colaboradores, equipes)
  assert.equal(res.isAllSchool, false)
  assert.equal(res.groups.length, 1)
  assert.equal(res.groups[0].name, 'Turma Arquivada 2024')
})

test('resolveMomentoRecipientGroups: global explícito retorna Toda a Escola', () => {
  const post = {
    id: 'm5',
    author: 'Admin',
    targetClasses: ['Toda a Escola'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, alunos, colaboradores, equipes)
  assert.equal(res.isAllSchool, true)
  assert.equal(formatMomentoTargetLabel(res.isAllSchool, res.groups), 'Toda a Escola')
})

test('formatFamilyMomentoTargetLabel: nunca vaza nomes de outros alunos nem mostra Turma vazia', () => {
  const postIndividual = {
    id: 'm6',
    author: 'Prof',
    targetClasses: [],
    alunosIds: ['1', '3'],
    alunosNomes: ['Ana Clara Silva', 'Carla Mendes'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }
  const label = formatFamilyMomentoTargetLabel(postIndividual, alunos[0], turmas, chatGroups)
  assert.equal(label, 'Para: Ana Clara')
  assert.ok(!label.includes('Carla'))

  const postTurma = {
    id: 'm7',
    author: 'Prof',
    targetClasses: ['1º Ano A', '2º Ano B'],
    targetClassesIds: ['t_101', '101', 't_102', '102'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }
  assert.equal(formatFamilyMomentoTargetLabel(postTurma, alunos[0], turmas, chatGroups), 'Turma: 1º Ano A')

  const postEmpty = {
    id: 'm8',
    author: 'Prof',
    targetClasses: [],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }
  assert.equal(formatFamilyMomentoTargetLabel(postEmpty, alunos[0], turmas, chatGroups), 'Mural Escolar')
})

test('resolveMomentoRecipientGroups: 54 turmas/grupos mantém todos os 54 sem perda nem colapso', () => {
  const manyTurmas = Array.from({ length: 54 }, (_, i) => ({
    id: String(1000 + i),
    nome: `Turma ${i + 1}`,
    ano: '2026',
  }))
  const post = {
    id: 'm54',
    author: 'Ivan Rossi',
    targetClasses: manyTurmas.map(t => t.nome),
    targetClassesIds: manyTurmas.flatMap(t => [`t_${t.id}`, t.id]),
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, manyTurmas, [], [], [], [])
  assert.equal(res.isAllSchool, false)
  assert.equal(res.groups.length, 54)
  assert.equal(formatMomentoTargetLabel(res.isAllSchool, res.groups), '54 Turmas/Grupos')
})

test('resolveMomentoRecipientGroups: turma + colaborador extra exibe colaborador extra sem duplicar professor da turma', () => {
  const post = {
    id: 'm_mix',
    author: 'Ivan',
    targetClasses: ['1º Ano A'],
    targetClassesIds: ['t_101', '101'],
    funcionariosIds: ['55', '99'], // 55 é Prof. Mariana da 1º Ano A; 99 é Coord. Beatriz (extra)
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, alunos, colaboradores, equipes)
  assert.equal(res.isAllSchool, false)
  assert.equal(res.groups.length, 2)
  assert.equal(res.groups[0].name, '1º Ano A (2026)')
  assert.equal(res.groups[1].name, 'Colaboradores Selecionados')
  assert.deepEqual(res.groups[1].students, ['Coord. Beatriz'])
})

test('resolveMomentoRecipientGroups: alunosIds com alunosNomes de fallback funciona mesmo sem lista de alunos carregada', () => {
  const post = {
    id: 'm_alunos_fb',
    author: 'Prof',
    targetClasses: [],
    alunosIds: ['901', '902'],
    alunosNomes: ['Lucas Pereira', 'Marina Costa'],
    media: [],
    desc: '',
    status: 'approved',
    time: 'Agora',
    likes: [],
    comments: [],
  }

  const res = resolveMomentoRecipientGroups(post, turmas, chatGroups, [], colaboradores, equipes)
  assert.equal(res.isAllSchool, false)
  assert.equal(res.groups.length, 1)
  assert.equal(res.groups[0].name, 'Alunos Selecionados')
  assert.deepEqual(res.groups[0].students, ['Lucas Pereira', 'Marina Costa'])
})

test('momentoResendHelpers: valida permissão de autor/gestão, sufixo de ano e cooldown por escopo', () => {
  assert.equal(stripDisambiguationYearSuffix('NÍVEL 1 - MATUTINO (2026)'), 'NÍVEL 1 - MATUTINO')
  assert.equal(stripDisambiguationYearSuffix('Coordenação'), 'Coordenação')

  assert.equal(
    canStaffManageMomentoResend({
      user: { id: 'u1', cargo: 'Professor' },
      momentoDados: { authorId: 'u1' },
    }),
    true
  )
  assert.equal(
    canStaffManageMomentoResend({
      user: { id: 'u2', cargo: 'Professor' },
      momentoDados: { authorId: 'u1', author: 'Prof. A' },
    }),
    false
  )
  assert.equal(
    canStaffManageMomentoResend({
      user: { id: 'u2', cargo: 'Coordenadora Pedagógica' },
      momentoDados: { authorId: 'u1' },
    }),
    true
  )

  const keyAll = buildMomentoResendScopeKey({ scope: 'all' })
  const keyGroup1 = buildMomentoResendScopeKey({ scope: 'group', groupId: '101' })
  const keyGroup2 = buildMomentoResendScopeKey({ scope: 'group', groupId: '102' })
  const keyMember = buildMomentoResendScopeKey({ scope: 'member', memberKind: 'aluno', memberId: '1' })

  const now = 1_700_000_000_000
  const history = [
    { scopeKey: keyGroup1, sentAt: new Date(now - 5_000).toISOString() },
  ]
  assert.equal(computeMomentoResendCooldownSeconds(history, keyGroup1, now), 10)
  assert.equal(computeMomentoResendCooldownSeconds(history, keyGroup2, now), 0)
  assert.equal(computeMomentoResendCooldownSeconds(history, keyAll, now), 0)
  assert.equal(computeMomentoResendCooldownSeconds(history, keyMember, now), 0)
})



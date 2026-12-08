import test from 'node:test'
import assert from 'node:assert/strict'
import {
  extractEquipesEscolares,
  resolveEquipeMenuAccess,
  getColaboradorPageKeyFromPath,
  getAdminPageKeyFromPath,
  getSidebarMenuPageKey,
  getColaboradorSidebarPageKey,
} from '../lib/agenda/equipePerfis.ts'

test('extractEquipesEscolares merges agenda/grupos and agenda/equipes and excludes regular turmas', () => {
  const grupos = [
    { id: 'sync-101', nome: '6º Ano A', ano: '2026', colaboradoresIds: ['c1'] },
    { id: 'eq-1', nome: 'Coordenação Pedagógica', isEquipeEscolar: true, cor: '#4f46e5', colaboradoresIds: ['c1'] },
    { id: 'eq-2', nome: 'Inspetores', ano: 'Equipe Escolar', colaboradoresIds: ['c2'] },
  ]
  const equipes = [
    { id: 'eq-1', nome: 'Coordenação Pedagógica', icone: 'GraduationCap', membrosIds: ['c3'] },
    { id: 'eq-3', nome: 'Financeiro', cor: '#10b981', membrosIds: ['f_c4'] },
  ]

  const result = extractEquipesEscolares(grupos, equipes)
  assert.equal(result.length, 3)

  const coord = result.find(e => e.id === 'eq-1')
  assert.ok(coord)
  assert.deepEqual(coord.membrosIds.sort(), ['c1', 'c3'])
  assert.equal(coord.icone, 'GraduationCap')

  const fin = result.find(e => e.id === 'eq-3')
  assert.ok(fin)
  assert.deepEqual(fin.membrosIds, ['f_c4'])
})

test('resolveEquipeMenuAccess restricts collaborator pages and skips restricted comunicados for firstAllowedColaboradorPage', () => {
  const equipesEscolares = [
    { id: 'eq-insp', nome: 'Inspetores', cor: '#f97316', membrosIds: ['c10'] },
  ]
  const colaboradores = [
    { id: 'c10', auth_id: 'auth-10', email: 'insp@escola.com', nome: 'Marcos Silva', perfil: 'Inspetor', cargo: 'Inspetor' },
  ]
  const perfisEquipes = {
    'eq-insp': {
      paginas: {
        comunicados: false,
        momentos: false,
        calendario: true,
        frequencia: false,
        notas: false,
        ocorrencias: true,
        perfil: true,
      },
    },
  }

  const access = resolveEquipeMenuAccess({
    user: { id: 'auth-10', email: 'insp@escola.com', nome: 'Marcos Silva', perfil: 'Inspetor', cargo: 'Inspetor' },
    equipesEscolares,
    colaboradores,
    perfisEquipes,
  })

  assert.equal(access.isRoleAdmin, false)
  assert.equal(access.userEquipes.length, 1)
  assert.equal(access.canAccessColaboradorPage('comunicados'), false)
  assert.equal(access.canAccessColaboradorPage('notas'), false)
  assert.equal(access.canAccessColaboradorPage('ocorrencias'), true)
  assert.equal(access.canAccessColaboradorPage('calendario'), true)
  assert.equal(access.firstAllowedColaboradorPage?.key, 'calendario')
  assert.equal(access.hasAnyAdminPageAccess, false)
})

test('resolveEquipeMenuAccess uses permissive union when collaborator is in multiple teams', () => {
  const equipesEscolares = [
    { id: 'eq-insp', nome: 'Inspetores', cor: '#f97316', membrosIds: ['c20'] },
    { id: 'eq-coord', nome: 'Coordenação', cor: '#4f46e5', membrosIds: ['f_c20'] },
  ]
  const perfisEquipes = {
    'eq-insp': { paginas: { notas: false, frequencia: false, ocorrencias: true } },
    'eq-coord': { paginas: { notas: true, frequencia: false, 'admin:autorizacoes': true, 'admin:cobrancas': false } },
  }

  const access = resolveEquipeMenuAccess({
    user: { id: 'c20', nome: 'Ana Costa', perfil: 'Coordenador', cargo: 'Coordenador' },
    equipesEscolares,
    perfisEquipes,
  })

  assert.equal(access.canAccessColaboradorPage('notas'), true)
  assert.equal(access.canAccessColaboradorPage('frequencia'), false)
  assert.equal(access.canAccessColaboradorPage('ocorrencias'), true)
  assert.equal(access.hasAnyAdminPageAccess, true)
  assert.equal(access.canAccessAdminPage('admin:autorizacoes'), true)
  assert.equal(access.canAccessAdminPage('admin:cobrancas'), false)
  assert.equal(access.canAccessAdminPage('admin:ajustes'), false)
  assert.equal(access.firstAllowedAdminPage?.key, 'admin:autorizacoes')
})

test('resolveEquipeMenuAccess applies team restrictions in mirror mode even if viewer is Master Admin', () => {
  const equipesEscolares = [
    { id: 'eq-rec', nome: 'Recepção', cor: '#f59e0b', membrosIds: ['c30'] },
  ]
  const colaboradores = [
    { id: 'c30', nome: 'Julia Recepção', perfil: 'Recepção', cargo: 'Recepcionista' },
  ]
  const perfisEquipes = {
    'eq-rec': { paginas: { notas: false, frequencia: false, ocorrencias: false } },
  }

  const mirrorAccess = resolveEquipeMenuAccess({
    user: { id: 'c30', nome: 'Julia Recepção', perfil: 'Recepção', cargo: 'Recepcionista' },
    equipesEscolares,
    colaboradores,
    perfisEquipes,
    isMirrorMode: true,
    espelharColabId: 'c30',
    mirroredColab: colaboradores[0],
  })

  assert.equal(mirrorAccess.isRoleAdmin, false)
  assert.equal(mirrorAccess.canAccessColaboradorPage('notas'), false)
  assert.equal(mirrorAccess.canAccessColaboradorPage('comunicados'), true)

  const masterAccess = resolveEquipeMenuAccess({
    user: { id: 'c30', nome: 'Diretor', perfil: 'Administrador Master', cargo: 'Diretor Geral' },
    equipesEscolares,
    colaboradores,
    perfisEquipes,
    isMirrorMode: false,
  })
  assert.equal(masterAccess.isRoleAdmin, true)
  assert.equal(masterAccess.canAccessColaboradorPage('notas'), true)
  assert.equal(masterAccess.canAccessAdminPage('admin:ajustes'), true)
})

test('route and sidebar key helpers map all paths accurately', () => {
  assert.equal(getColaboradorPageKeyFromPath('/agenda-digital/colaborador/comunicados'), 'comunicados')
  assert.equal(getColaboradorPageKeyFromPath('/agenda-digital/colaborador/momentos'), 'momentos')
  assert.equal(getColaboradorPageKeyFromPath('/agenda-digital/colaborador/notas'), 'notas')
  assert.equal(getColaboradorPageKeyFromPath('/agenda-digital/colaborador/perfil'), 'perfil')

  assert.equal(getAdminPageKeyFromPath('/agenda-digital/admin'), 'admin:dashboard')
  assert.equal(getAdminPageKeyFromPath('/agenda-digital/admin/turmas/123'), 'admin:turmas')
  assert.equal(getAdminPageKeyFromPath('/agenda-digital/admin/ajustes'), 'admin:ajustes')
  assert.equal(getAdminPageKeyFromPath('/agenda-digital/admin/cobrancas'), 'admin:cobrancas')

  assert.equal(getSidebarMenuPageKey('autorizacoes'), 'admin:autorizacoes')
  assert.equal(getSidebarMenuPageKey('push-teste'), 'admin:push-teste')
  assert.equal(getColaboradorSidebarPageKey('Galeria'), 'momentos')
  assert.equal(getColaboradorSidebarPageKey('Agenda'), 'calendario')
  assert.equal(getColaboradorSidebarPageKey('Meu Perfil'), 'perfil')
})

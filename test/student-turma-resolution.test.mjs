import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTurmaPostgrestOrClauses,
  canStudentReceiveTurmaContent,
  canStudentViewComunicado,
  canStudentViewMomento,
  doesBirthdayCandidateMatchUltimaTurma,
  getAlunoNomesUltimaTurma,
  getAlunoTodasTurmasEGrupos,
  getAlunoTodasTurmasEGruposComHistorico,
  getAlunoTurmasEGruposUltimaVinculacao,
  getAlunoVinculosComPeriodo,
  isAlunoCursandoTurma,
  isCalendarEventVisibleToStudent,
  isTurmaIntegral,
  isTurmaOrGroupMatch,
  resolveAlunoUltimaTurmaContext,
  resolveGrupoForTurma,
  resolveTurmaForGrupo,
  resolveTurmaFromList,
} from '../lib/studentTurmaUtils.ts'
import { computeReconciledAgendaGrupos, copyCollaboratorsBetweenYears } from '../lib/turmaGrupoSyncPlanner.ts'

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

test('Isolamento rigoroso entre turmas e grupos homônimos de 2026 e 2027', async (t) => {
  // Ordem proposital: 2026 antes de 2027 (exatamente como vem ordenado por nome no banco)
  const turmas = [
    { id: '6496', nome: 'NÍVEL 1 - VESPERTINO', codigo: '6496', ano: 2026, serie: 'Nível 1', turno: 'Vespertino', dados: { segmento: 'Educação Infantil' } },
    { id: '5944', nome: 'NÍVEL 1 - VESPERTINO', codigo: '5944', ano: 2027, serie: 'Nível 1', turno: 'Vespertino', dados: { segmento: 'Educação Infantil' } },
    { id: '9022', nome: 'NÍVEL 3 - INTEGRAL/INTERMEDIÁRIO', codigo: '9022', ano: 2026, serie: 'Nível 3', turno: 'Integral/Intermediário', dados: { segmento: 'Educação Infantil' } },
    { id: '3981', nome: 'NÍVEL 3 - INTEGRAL/INTERMEDIÁRIO', codigo: '3981', ano: 2027, serie: 'Nível 3', turno: 'Integral/Intermediário', dados: { segmento: 'Educação Infantil' } },
    { id: '5742', nome: 'NÍVEL 3 - VESPERTINO', codigo: '5742', ano: 2026, serie: 'Nível 3', turno: 'Vespertino', dados: { segmento: 'Educação Infantil' } },
    { id: '3828', nome: 'Novos-2027', codigo: '3828', ano: 2027, serie: '---', turno: 'Matutino', dados: { segmento: '---' } },
  ]

  const grupos = [
    { id: 'g-2026-n1v', nome: 'NÍVEL 1 - VESPERTINO', ano: '2026', syncId: 'sync-6496', alunosIds: ['5366'] },
    { id: 'g-2027-n1v', nome: 'NÍVEL 1 - VESPERTINO', ano: '2027', syncId: 'sync-5944', alunosIds: [] },
    { id: 'g-2027-n3i', nome: 'NÍVEL 3 - INTEGRAL/INTERMEDIÁRIO', ano: '2027', syncId: 'sync-3981', alunosIds: [] },
    { id: 'g-equipe', nome: 'NÍVEL 1 - VESPERTINO', ano: 'Equipe Escolar', isEquipeEscolar: true, alunosIds: [] },
  ]

  await t.test('resolveTurmaForGrupo não confunde turma 2026 com grupo 2027 de mesmo nome', () => {
    const resolved2027 = resolveTurmaForGrupo(grupos[1], turmas)
    assert.equal(resolved2027?.id, '5944')
    assert.equal(resolved2027?.ano, 2027)

    const resolved2026 = resolveTurmaForGrupo(grupos[0], turmas)
    assert.equal(resolved2026?.id, '6496')
    assert.equal(resolved2026?.ano, 2026)

    // Grupo sincronizado cuja turma foi removida não deve cair por fallback no nome de outro ano
    const deletedSync = resolveTurmaForGrupo({ id: 'g-del', nome: 'NÍVEL 1 - VESPERTINO', ano: '2027', syncId: 'sync-9999' }, turmas)
    assert.equal(deletedSync, null)

    // Grupo de Equipe Escolar nunca resolve turma acadêmica
    assert.equal(resolveTurmaForGrupo(grupos[3], turmas), null)
  })

  await t.test('resolveGrupoForTurma não vaza grupo de 2026 para turma homônima de 2027', () => {
    const grp2027 = resolveGrupoForTurma(turmas[1], grupos)
    assert.equal(grp2027?.id, 'g-2027-n1v')

    // Se ainda não existe grupo para a turma de 2027, não pode retornar o grupo de 2026 homônimo
    const turmaSemGrupo2027 = { id: '8833', nome: 'NÍVEL 1 - VESPERTINO', ano: 2027 }
    assert.equal(resolveGrupoForTurma(turmaSemGrupo2027, grupos), null)

    // Grupo manual sem syncId respeita ano letivo
    const gruposComManual = [
      { id: 'manual-2026', nome: 'NÍVEL 1 - VESPERTINO', ano: '2026', alunosIds: ['5366'] },
      { id: 'manual-2027', nome: 'NÍVEL 1 - VESPERTINO', ano: '2027', alunosIds: [] },
    ]
    assert.equal(resolveGrupoForTurma(turmas[1], gruposComManual)?.id, 'manual-2027')
    assert.equal(resolveGrupoForTurma(turmas[0], gruposComManual)?.id, 'manual-2026')
  })

  await t.test('isAlunoCursandoTurma bloqueia alunos de 2026 em turmas de 2027 mesmo sem anoLetivo na raiz ou com modalidade Integral', () => {
    const aluno2026SemAnoRaiz = {
      id: '5366',
      nome: 'Isabela Muller Zago',
      status: 'matriculado',
      turma: '6496',
      anoLetivo: '',
      historicoTurmas: [
        { id: 'HIST-1', serie: 'Nível 1', segmento: 'Educação Infantil', anoLetivo: '2026', serieTurma: '6496' },
      ],
    }

    assert.equal(isAlunoCursandoTurma(aluno2026SemAnoRaiz, turmas[0], 2026, turmas), true)
    assert.equal(isAlunoCursandoTurma(aluno2026SemAnoRaiz, turmas[1], 2027, turmas), false)
    // Mesmo se passar objeto da turma de 2026 com anoLetivo 2027 explicitado, deve retornar false
    assert.equal(isAlunoCursandoTurma(aluno2026SemAnoRaiz, turmas[0], 2027, turmas), false)

    const alunoIntegral2026SemHist = {
      id: '4728',
      nome: 'Aluno Integral 2026',
      status: 'matriculado',
      turma: '5742',
      anoLetivo: '',
      isIntegralIntermediario: true,
      serie: 'Nível 3',
      segmento: 'Educação Infantil',
      historicoTurmas: [],
    }
    assert.equal(isAlunoCursandoTurma(alunoIntegral2026SemHist, turmas[2], 2026, turmas), true)
    assert.equal(isAlunoCursandoTurma(alunoIntegral2026SemHist, turmas[3], 2027, turmas), false)
  })

  await t.test('Novos-2027 com dados.anoLetivo legado 2026 só pertencem a 2027', () => {
    const alunoNovo2027 = {
      id: '5446',
      nome: 'Ana Luiza Pinto Scapin',
      status: 'matriculado',
      turma: '3828',
      anoLetivo: '2026',
      historicoTurmas: [
        { id: 'HIST-2027', serie: '---', status: 'Cursando', turmaId: '3828', serieTurma: '3828', anoLetivo: '2027' },
      ],
    }
    assert.equal(isAlunoCursandoTurma(alunoNovo2027, turmas[5], 2027, turmas), true)
    assert.equal(isAlunoCursandoTurma(alunoNovo2027, turmas[0], 2026, turmas), false)
  })

  await t.test('getAlunoTodasTurmasEGrupos e isTurmaOrGroupMatch não misturam grupos de 2026 e 2027', () => {
    const aluno2026 = {
      id: '5366',
      nome: 'Isabela Muller Zago',
      status: 'matriculado',
      turma: '6496',
      anoLetivo: '2026',
      historicoTurmas: [
        { id: 'HIST-1', serie: 'Nível 1', segmento: 'Educação Infantil', anoLetivo: '2026', serieTurma: '6496' },
      ],
    }
    const grupos2026 = getAlunoTodasTurmasEGrupos(aluno2026, turmas, grupos, 2026)
    assert.ok(grupos2026.includes('g-2026-n1v'))
    assert.ok(!grupos2026.includes('g-2027-n1v'))

    const grupos2027 = getAlunoTodasTurmasEGrupos(aluno2026, turmas, grupos, 2027)
    assert.ok(!grupos2027.includes('g-2027-n1v'))

    assert.equal(isTurmaOrGroupMatch('g-2027-n1v', aluno2026, turmas, grupos, 2027), false)
    assert.equal(isTurmaOrGroupMatch('g-2026-n1v', aluno2026, turmas, grupos, 2026), true)
  })
})

test('Reconciliação automática entre turmas do ERP e agenda_grupos', async (t) => {
  const allTurmas = [
    { id: '6496', nome: 'NÍVEL 1 - VESPERTINO', ano: 2026, serie: 'Nível 1', turno: 'Vespertino' },
    { id: '5944', nome: 'NÍVEL 1 - VESPERTINO', ano: 2027, serie: 'Nível 1', turno: 'Vespertino' },
    { id: '6599', nome: 'NÍVEL 1 - MATUTINO', ano: 2027, serie: 'Nível 1', turno: 'Matutino' },
    { id: '3828', nome: 'Novos-2027', ano: 2027, serie: '---', turno: 'Matutino' },
  ]

  const activeAlunos = [
    {
      id: '5366',
      nome: 'Aluno 2026',
      status: 'matriculado',
      turma: '6496',
      dados: { anoLetivo: '2026', historicoTurmas: [{ anoLetivo: '2026', serieTurma: '6496' }] },
    },
    {
      id: '5446',
      nome: 'Aluno 2027',
      status: 'matriculado',
      turma: '3828',
      dados: { anoLetivo: '2026', historicoTurmas: [{ anoLetivo: '2027', serieTurma: '3828', status: 'Cursando' }] },
    },
  ]

  const existingRows = [
    {
      id: 'g-2026-6496',
      dados: { nome: 'NÍVEL 1 - VESPERTINO', ano: '2026', syncId: 'sync-6496', colaboradoresIds: ['col-1'], alunosIds: [] },
    },
    {
      id: 'g-orfao-2942',
      dados: { nome: 'turma teste', ano: '2027', syncId: 'sync-2942', alunosIds: [] },
    },
    {
      id: 'g-manual-custom',
      dados: { nome: 'Projeto Robótica', ano: '2027', colaboradoresIds: ['col-2'], alunosIds: ['5446'] },
    },
    {
      id: 'equipe-1',
      dados: { nome: 'Direção', ano: 'Equipe Escolar', isEquipeEscolar: true, colaboradoresIds: ['dir-1'], alunosIds: [] },
    },
  ]

  await t.test('cria turmas faltantes sem sobrescrever homônimas, remove órfãs e preserva manuais/equipes', () => {
    const plan = computeReconciledAgendaGrupos({ allTurmas, existingRows, activeAlunos, pruneOrphans: true })

    assert.equal(plan.syncedCount, 4)
    assert.equal(plan.createdCount, 3)
    assert.equal(plan.updatedCount, 1)
    assert.equal(plan.removedOrphansCount, 1)
    assert.deepEqual(plan.idsToDelete, ['g-orfao-2942'])

    // Grupo órfão removido e manual + equipe preservados
    assert.equal(plan.finalRows.some(r => r.id === 'g-orfao-2942'), false)
    assert.equal(plan.finalRows.some(r => r.id === 'g-manual-custom'), true)
    assert.equal(plan.finalRows.some(r => r.id === 'equipe-1'), true)

    // 2026 e 2027 NÍVEL 1 - VESPERTINO existem separadamente
    const g2026 = plan.finalRows.find(r => r.dados?.syncId === 'sync-6496')
    const g2027 = plan.finalRows.find(r => r.dados?.syncId === 'sync-5944')
    const g2027Mat = plan.finalRows.find(r => r.dados?.syncId === 'sync-6599')
    const gNovos = plan.finalRows.find(r => r.dados?.syncId === 'sync-3828')

    assert.ok(g2026)
    assert.ok(g2027)
    assert.ok(g2027Mat)
    assert.ok(gNovos)

    assert.deepEqual(g2026.dados.colaboradoresIds, ['col-1'])
    assert.deepEqual(g2026.dados.alunosIds, ['5366'])
    assert.deepEqual(g2027.dados.alunosIds, [])
    assert.deepEqual(gNovos.dados.alunosIds, ['5446'])
  })

  await t.test('filtro por ano 2027 não remove nem altera grupos de 2026', () => {
    const existingWith2026Orphan = [
      ...existingRows,
      { id: 'g-orfao-2026', dados: { nome: 'Antiga 2026', ano: '2026', syncId: 'sync-7777', alunosIds: [] } },
    ]
    const plan = computeReconciledAgendaGrupos({ allTurmas, existingRows: existingWith2026Orphan, activeAlunos, ano: '2027', pruneOrphans: true })

    assert.equal(plan.syncedCount, 3) // 5944, 6599, 3828
    assert.deepEqual(plan.idsToDelete, ['g-orfao-2942'])
    assert.equal(plan.finalRows.some(r => r.id === 'g-2026-6496'), true)
    assert.equal(plan.finalRows.some(r => r.id === 'g-orfao-2026'), true)
  })

  await t.test('nova turma 2027 criada via sync começa sem colaboradores e não absorve grupo manual de outro ano', () => {
    const existingWithManualOtherYear = [
      ...existingRows,
      { id: 'g-manual-2026', dados: { nome: '1º ANO C - MATUTINO', ano: '2026', colaboradoresIds: ['prof-1'], alunosIds: [] } },
      { id: 'g-manual-sem-ano', dados: { nome: 'NÍVEL 2 - MATUTINO', colaboradoresIds: ['prof-2'], alunosIds: [] } },
    ]
    const turmasComNovas2027 = [
      ...allTurmas,
      { id: '7001', nome: '1º ANO C - MATUTINO', ano: '2027' },
      { id: '7002', nome: 'NÍVEL 2 - MATUTINO', ano: '2027' },
    ]

    const plan = computeReconciledAgendaGrupos({
      allTurmas: turmasComNovas2027,
      existingRows: existingWithManualOtherYear,
      activeAlunos,
      ano: '2027',
      pruneOrphans: false,
    })

    const created1Ano = plan.rowsToUpsert.find(r => r.dados.syncId === 'sync-7001')
    const createdNivel2 = plan.rowsToUpsert.find(r => r.dados.syncId === 'sync-7002')
    assert.ok(created1Ano)
    assert.ok(createdNivel2)
    assert.deepEqual(created1Ano.dados.colaboradoresIds, [])
    assert.deepEqual(createdNivel2.dados.colaboradoresIds, [])
    const manual2026After = plan.finalRows.find(r => r.id === 'g-manual-2026')
    const manualSemAnoAfter = plan.finalRows.find(r => r.id === 'g-manual-sem-ano')
    assert.equal(manual2026After?.dados?.syncId, undefined)
    assert.equal(manualSemAnoAfter?.dados?.syncId, undefined)
    assert.deepEqual(manual2026After?.dados?.colaboradoresIds, ['prof-1'])
    assert.deepEqual(manualSemAnoAfter?.dados?.colaboradoresIds, ['prof-2'])
  })
})

test('Cópia de vínculos de colaboradores entre anos letivos (copyCollaboratorsBetweenYears)', async (t) => {
  const baseGrupos = [
    {
      id: 'g-2026-n1',
      nome: 'NÍVEL 1 - MATUTINO',
      ano: '2026',
      syncId: 'sync-1001',
      tipo: 'academico',
      colaboradoresIds: ['c1', 'c2'],
      alunosIds: ['a1'],
    },
    {
      id: 'g-2026-so-2026',
      nome: 'TURMA EXCLUSIVA 2026',
      ano: '2026',
      syncId: 'sync-1002',
      tipo: 'academico',
      colaboradoresIds: ['c1'],
      alunosIds: [],
    },
    {
      id: 'g-2027-n1',
      nome: 'Nivel 1  - Matutino',
      ano: '2027',
      syncId: 'sync-2001',
      tipo: 'academico',
      colaboradoresIds: ['c3'],
      alunosIds: [],
    },
    {
      id: 'g-2027-sem-origem',
      nome: '2º ANO A - VESPERTINO',
      ano: '2027',
      syncId: 'sync-2002',
      tipo: 'academico',
      colaboradoresIds: ['c4'],
      alunosIds: [],
    },
    {
      id: 'g-equipe',
      nome: 'Coordenação',
      ano: '',
      tipo: 'equipe',
      colaboradoresIds: ['c1', 'c9'],
      alunosIds: [],
    },
  ]

  await t.test('mode merge copia de 2026 para 2027 preservando colaboradores existentes e reportando turmas sem destino', () => {
    const res = copyCollaboratorsBetweenYears({
      grupos: baseGrupos,
      sourceAno: '2026',
      targetAno: '2027',
      mode: 'merge',
    })

    assert.equal(res.matchedTurmasCount, 1)
    assert.equal(res.updatedGroupsCount, 1)
    assert.equal(res.copiedLinksCount, 2)
    assert.deepEqual(res.unmatchedSourceTurmas, ['TURMA EXCLUSIVA 2026'])

    const targetN1 = res.updatedGrupos.find(g => g.id === 'g-2027-n1')
    assert.deepEqual(targetN1.colaboradoresIds, ['c3', 'c1', 'c2'])

    // Não altera 2026 nem equipe escolar
    assert.deepEqual(res.updatedGrupos.find(g => g.id === 'g-2026-n1').colaboradoresIds, ['c1', 'c2'])
    assert.deepEqual(res.updatedGrupos.find(g => g.id === 'g-equipe').colaboradoresIds, ['c1', 'c9'])
  })

  await t.test('mode replace para todos os colaboradores substitui os vínculos do ano destino', () => {
    const res = copyCollaboratorsBetweenYears({
      grupos: baseGrupos,
      sourceAno: '2026',
      targetAno: '2027',
      mode: 'replace',
    })

    const targetN1 = res.updatedGrupos.find(g => g.id === 'g-2027-n1')
    const targetSemOrigem = res.updatedGrupos.find(g => g.id === 'g-2027-sem-origem')
    assert.deepEqual(targetN1.colaboradoresIds, ['c1', 'c2'])
    assert.deepEqual(targetSemOrigem.colaboradoresIds, [])
    assert.equal(res.updatedGroupsCount, 2)
  })

  await t.test('mode replace filtrado por collaboratorIds substitui apenas os colaboradores selecionados', () => {
    const gruposComC1 = baseGrupos.map(g =>
      g.id === 'g-2027-sem-origem' ? { ...g, colaboradoresIds: ['c1', 'c4'] } : g
    )

    const res = copyCollaboratorsBetweenYears({
      grupos: gruposComC1,
      sourceAno: '2026',
      targetAno: '2027',
      mode: 'replace',
      collaboratorIds: ['c1'],
    })

    const targetN1 = res.updatedGrupos.find(g => g.id === 'g-2027-n1')
    const targetSemOrigem = res.updatedGrupos.find(g => g.id === 'g-2027-sem-origem')

    // c3 mantido porque não foi filtrado; c1 adicionado em Nível 1 e removido de 2º ANO A (que não existe em 2026 para c1)
    assert.deepEqual(targetN1.colaboradoresIds, ['c3', 'c1'])
    assert.deepEqual(targetSemOrigem.colaboradoresIds, ['c4'])
    assert.deepEqual(res.updatedGrupos.find(g => g.id === 'g-equipe').colaboradoresIds, ['c1', 'c9'])
  })
})

test('Isolamento estrito de Momentos entre turmas homônimas de 2026 e 2027', async (t) => {
  const turmas = [
    { id: '3688', nome: '6º ANO A - MATUTINO', codigo: '3688', ano: 2026, serie: '6º Ano', turno: 'Matutino' },
    { id: '9001', nome: '6º ANO A - MATUTINO', codigo: '9001', ano: 2027, serie: '6º Ano', turno: 'Matutino' },
    { id: '9500', nome: '7º ANO A - MATUTINO', codigo: '9500', ano: 2027, serie: '7º Ano', turno: 'Matutino' },
    { id: '36', nome: '3º ANO A - MATUTINO', codigo: '36', ano: 2026, serie: '3º Ano', turno: 'Matutino' },
  ]
  const grupos = [
    { id: 'sync-3688', syncId: 'sync-3688', nome: '6º ANO A - MATUTINO', ano: 2026, alunosIds: ['2001'] },
    { id: 'sync-9001', syncId: 'sync-9001', nome: '6º ANO A - MATUTINO', ano: 2027, alunosIds: ['2002'] },
    { id: 'g-ballet', nome: 'Ballet Extracurricular', ano: '', alunosIds: ['2001'] },
  ]

  const aluno2026 = {
    id: '2001',
    nome: 'Aluno 2026',
    status: 'matriculado',
    turma: '3688',
    dados: {
      anoLetivo: '2026',
      data_matricula: '2026-02-01T08:00:00.000Z',
      historicoTurmas: [
        { id: 'HIST-1770000000000', anoLetivo: '2026', serieTurma: '3688', status: 'Cursando', dataInicio: '2026-02-01T08:00:00.000Z' },
      ],
    },
  }

  const alunoRematriculadoOutraTurma2027 = {
    id: '2003',
    nome: 'Aluno Rematriculado 7A',
    status: 'matriculado',
    turma: '9500',
    dados: {
      anoLetivo: '2027',
      historicoTurmas: [
        { id: 'HIST-1770000000000', anoLetivo: '2026', serieTurma: '3688', status: 'Anterior', dataInicio: '2026-02-01T08:00:00.000Z', dataFim: '2026-12-10T08:00:00.000Z' },
        { id: 'HIST-1797000000000', anoLetivo: '2027', serieTurma: '9500', status: 'Cursando', dataInicio: '2026-12-11T08:00:00.000Z' },
      ],
    },
  }

  const aluno2027 = {
    id: '2002',
    nome: 'Aluno 2027',
    status: 'matriculado',
    turma: '9001',
    dados: {
      anoLetivo: '2027',
      data_matricula: '2026-12-01T08:00:00.000Z',
      historicoTurmas: [
        { id: 'HIST-1796100000000', anoLetivo: '2027', serieTurma: '9001', status: 'Cursando', dataInicio: '2026-12-01T08:00:00.000Z' },
      ],
    },
  }

  const momento2027 = {
    id: 'mom-2027',
    created_at: '2026-12-22T19:17:00.000Z',
    dados: {
      targetClasses: ['6º ANO A - MATUTINO'],
      targetClassesIds: ['t_9001', '9001'],
      alunosIds: [],
      date: '2026-12-22T19:17:00.000Z',
    },
  }

  const momento2026 = {
    id: 'mom-2026',
    created_at: '2026-12-22T19:17:00.000Z',
    dados: {
      targetClasses: ['6º ANO A - MATUTINO'],
      targetClassesIds: ['t_3688', '3688'],
      alunosIds: [],
      date: '2026-12-22T19:17:00.000Z',
    },
  }

  await t.test('canStudentReceiveTurmaContent bloqueia ID da turma 2027 para aluno de 2026 na mesma turma homônima', () => {
    assert.equal(
      canStudentReceiveTurmaContent(aluno2026, '9001', '2026-12-22T19:17:00.000Z', turmas),
      false
    )
    assert.equal(
      canStudentReceiveTurmaContent(aluno2026, '3688', '2026-12-22T19:17:00.000Z', turmas),
      true
    )
    assert.equal(
      canStudentReceiveTurmaContent(aluno2027, '9001', '2026-12-22T19:17:00.000Z', turmas),
      true
    )
    assert.equal(
      canStudentReceiveTurmaContent(aluno2027, '3688', '2026-12-22T19:17:00.000Z', turmas),
      false
    )
  })

  await t.test('getAlunoTodasTurmasEGruposComHistorico não inclui grupo sincronizado de 2027 para aluno de 2026', () => {
    const targets2026 = getAlunoTodasTurmasEGruposComHistorico(aluno2026, turmas, grupos)
    assert.equal(targets2026.includes('sync-3688'), true)
    assert.equal(targets2026.includes('sync-9001'), false)
    assert.equal(targets2026.includes('9001'), false)
  })

  await t.test('canStudentViewMomento impede que aluno de 2026 (ou rematriculado para 7º Ano 2027) veja momento do 6º Ano A de 2027', () => {
    assert.equal(
      canStudentViewMomento(momento2027, '2001', ['6º ANO A - MATUTINO'], ['3688'], ['6º ANO A - MATUTINO'], ['sync-3688'], aluno2026, turmas),
      false
    )
    assert.equal(
      canStudentViewMomento(momento2027, '2003', ['6º ANO A - MATUTINO', '7º ANO A - MATUTINO'], ['3688', '9500'], [], [], alunoRematriculadoOutraTurma2027, turmas),
      false
    )
    assert.equal(
      canStudentViewMomento(momento2027, '2002', ['6º ANO A - MATUTINO'], ['9001'], ['6º ANO A - MATUTINO'], ['sync-9001'], aluno2027, turmas),
      true
    )
    assert.equal(
      canStudentViewMomento(momento2026, '2001', ['6º ANO A - MATUTINO'], ['3688'], ['6º ANO A - MATUTINO'], ['sync-3688'], aluno2026, turmas),
      true
    )
    assert.equal(
      canStudentViewMomento(momento2026, '2002', ['6º ANO A - MATUTINO'], ['9001'], ['6º ANO A - MATUTINO'], ['sync-9001'], aluno2027, turmas),
      false
    )
  })

  await t.test('canStudentViewMomento não sofre colisão de substring em IDs (ex: 36 vs 3688) e suporta grupo extracurricular e todos:ANO', () => {
    assert.equal(
      canStudentViewMomento(momento2026, '2999', ['3º ANO A - MATUTINO'], ['36'], [], [], undefined, turmas),
      false
    )

    const momentoBallet = {
      id: 'mom-ballet',
      created_at: '2026-12-22T19:17:00.000Z',
      dados: {
        targetClasses: ['Ballet Extracurricular'],
        targetClassesIds: ['g_g-ballet', 'g-ballet'],
        grupos: ['Ballet Extracurricular'],
        gruposIds: ['g-ballet'],
      },
    }
    assert.equal(
      canStudentViewMomento(momentoBallet, '2001', ['6º ANO A - MATUTINO'], ['3688'], ['Ballet Extracurricular'], ['g-ballet'], aluno2026, turmas),
      true
    )

    const momentoTodos2027 = {
      id: 'mom-todos-2027',
      created_at: '2026-12-22T19:17:00.000Z',
      dados: {
        targetClasses: ['TODOS:2027'],
        targetClassesIds: [],
      },
    }
    assert.equal(
      canStudentViewMomento(momentoTodos2027, '2001', ['6º ANO A - MATUTINO'], ['3688'], [], [], aluno2026, turmas),
      false
    )
    assert.equal(
      canStudentViewMomento(momentoTodos2027, '2002', ['6º ANO A - MATUTINO'], ['9001'], [], [], aluno2027, turmas),
      true
    )
  })
})

test('Calendário e Aniversariantes: exibir e filtrar apenas pela última turma vinculada do aluno', async (t) => {
  const turmas = [
    { id: '104', nome: '4º ANO A - MATUTINO', codigo: '104', ano: 2026, serie: '4º Ano', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental I' } },
    { id: '109', nome: '4º ANO D - INTEGRAL/INTERMEDIÁRIO', codigo: '109', ano: 2026, serie: '4º Ano', turno: 'Integral/Intermediário', dados: { segmento: 'Ensino Fundamental I' } },
    { id: '106', nome: '6º ANO A - MATUTINO', codigo: '106', ano: 2026, serie: '6º Ano', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental II' } },
    { id: '206', nome: '6º ANO A - MATUTINO', codigo: '206', ano: 2027, serie: '6º Ano', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental II' } },
    { id: '209', nome: '6º ANO D - INTEGRAL/INTERMEDIÁRIO', codigo: '209', ano: 2027, serie: '6º Ano', turno: 'Integral/Intermediário', dados: { segmento: 'Ensino Fundamental II' } },
    { id: '207', nome: '6º ANO B - MATUTINO', codigo: '207', ano: 2027, serie: '6º Ano', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental II' } },
  ]

  const grupos = [
    { id: 'sync-104', syncId: 'sync-104', nome: '4º ANO A - MATUTINO', ano: '2026', alunosIds: ['4697', '3001'] },
    { id: 'sync-206', syncId: 'sync-206', nome: '6º ANO A - MATUTINO', ano: '2027', alunosIds: [] },
    { id: 'grp-futsal-2026', nome: 'Futsal', ano: '2026', alunosIds: ['4697'] },
    { id: 'grp-futsal-2027', nome: 'Coral 2027', ano: '2027', alunosIds: ['4697'] },
    { id: 'grp-equipe', nome: 'Coordenação', isEquipeEscolar: true, alunosIds: ['4697'] },
  ]

  const aluno4697 = {
    id: '4697',
    nome: 'Aluno Promovido',
    status: 'matriculado',
    turma: '206',
    anoLetivo: '2027',
    dados: {
      isIntegralIntermediario: true,
      historicoTurmas: [
        {
          id: 'HIST-2026',
          anoLetivo: '2026',
          serie: '4º Ano',
          segmento: 'Ensino Fundamental I',
          turmaId: '104',
          serieTurma: '104',
          status: 'Anterior',
          isIntegralIntermediario: true,
        },
        {
          id: 'HIST-2027',
          anoLetivo: '2027',
          serie: '6º Ano',
          segmento: 'Ensino Fundamental II',
          turmaId: '206',
          serieTurma: '206',
          status: 'Cursando',
          isIntegralIntermediario: true,
        },
      ],
    },
  }

  await t.test('getAlunoNomesUltimaTurma não mistura 4º Ano anterior com 6º Ano atual e ignora grupos sincronizados antigos', () => {
    const names = getAlunoNomesUltimaTurma(aluno4697, turmas, grupos)
    assert.deepEqual(names, [
      '6º ANO A - MATUTINO',
      '6º ANO D - INTEGRAL/INTERMEDIÁRIO',
      'Coral 2027',
    ])

    const tokens = getAlunoTurmasEGruposUltimaVinculacao(aluno4697, turmas, grupos)
    assert.ok(tokens.includes('206'))
    assert.ok(tokens.includes('209'))
    assert.ok(!tokens.includes('104'))
    assert.ok(!tokens.includes('109'))
    assert.ok(!tokens.includes('sync-104'))
    assert.ok(!tokens.includes('grp-futsal-2026'))
  })

  await t.test('Aluno que deixou Integral/Intermediário no último vínculo não recebe turma Integral antiga nem do novo ano', () => {
    const alunoSemIntegralAgora = {
      id: '4700',
      status: 'matriculado',
      turma: '206',
      dados: {
        isIntegralIntermediario: true,
        historicoTurmas: [
          { anoLetivo: '2026', serie: '4º Ano', turmaId: '104', status: 'Anterior', isIntegralIntermediario: true },
          { anoLetivo: '2027', serie: '6º Ano', turmaId: '206', status: 'Cursando', isIntegralIntermediario: false, modalidade: '' },
        ],
      },
    }
    const ctx = resolveAlunoUltimaTurmaContext(alunoSemIntegralAgora, turmas, grupos)
    assert.deepEqual(ctx.turmaIds, ['206'])
    assert.deepEqual(ctx.displayNames, ['6º ANO A - MATUTINO'])
  })

  await t.test('isCalendarEventVisibleToStudent bloqueia turma antiga, turma homônima de outro ano e respeita turmasIds/TODOS', () => {
    const evOld4A = { id: 'ev-1', turmas: ['4º ANO A - MATUTINO'], dados: { turmasIds: ['104'], anoLetivo: '2026' } }
    const evLegacyOld4A = { id: 'ev-2', turmas: ['4º ANO A - MATUTINO'] }
    const evHomonymous6A2026 = { id: 'ev-3', turmas: ['6º ANO A - MATUTINO'], dados: { turmasIds: ['106'], anoLetivo: '2026' } }
    const evCurrent6A2027 = { id: 'ev-4', turmas: ['6º ANO A - MATUTINO'], dados: { turmasIds: ['206'], anoLetivo: '2027' } }
    const evCurrent6DInt2027 = { id: 'ev-5', turmas: ['6º ANO D - INTEGRAL/INTERMEDIÁRIO'], dados: { turmasIds: ['209'], anoLetivo: '2027' } }
    const evInterno = { id: 'ev-6', turmas: [], dados: { destino: 'interno' } }
    const evTodos2027 = { id: 'ev-7', turmas: ['TODOS:2027'], dados: { destino: 'todos' } }

    assert.equal(isCalendarEventVisibleToStudent(evOld4A, aluno4697, turmas, grupos), false)
    assert.equal(isCalendarEventVisibleToStudent(evLegacyOld4A, aluno4697, turmas, grupos), false)
    assert.equal(isCalendarEventVisibleToStudent(evHomonymous6A2026, aluno4697, turmas, grupos), false)
    assert.equal(isCalendarEventVisibleToStudent(evCurrent6A2027, aluno4697, turmas, grupos), true)
    assert.equal(isCalendarEventVisibleToStudent(evCurrent6DInt2027, aluno4697, turmas, grupos), true)
    assert.equal(isCalendarEventVisibleToStudent(evInterno, aluno4697, turmas, grupos), false)
    assert.equal(isCalendarEventVisibleToStudent(evTodos2027, aluno4697, turmas, grupos), true)
  })

  await t.test('doesBirthdayCandidateMatchUltimaTurma exibe apenas colegas da última turma e bloqueia turmas antigas ou homônimas de outro ano', () => {
    const colegaAtual6A2027 = {
      id: '5001',
      nome: 'Lívia 6A',
      status: 'matriculado',
      turma: '206',
      dados: { historicoTurmas: [{ anoLetivo: '2027', turmaId: '206', serie: '6º Ano', status: 'Cursando' }] },
    }
    const colegaIntegral6D2027 = {
      id: '5002',
      nome: 'Rafael 6B+Integral',
      status: 'matriculado',
      turma: '207',
      dados: {
        isIntegralIntermediario: true,
        historicoTurmas: [{ anoLetivo: '2027', turmaId: '207', serie: '6º Ano', status: 'Cursando', isIntegralIntermediario: true }],
      },
    }
    const colegaAntigo4A2026 = {
      id: '3001',
      nome: 'Natália 4A',
      status: 'matriculado',
      turma: '104',
      dados: { historicoTurmas: [{ anoLetivo: '2026', turmaId: '104', serie: '4º Ano', status: 'Cursando' }] },
    }
    const exColegaQueSaiuDo6A = {
      id: '5003',
      nome: 'Ex-6A agora 6B',
      status: 'matriculado',
      turma: '207',
      dados: {
        historicoTurmas: [
          { anoLetivo: '2027', turmaId: '206', serie: '6º Ano', status: 'Anterior' },
          { anoLetivo: '2027', turmaId: '207', serie: '6º Ano', status: 'Cursando' },
        ],
      },
    }
    const colegaHomônima6A2026 = {
      id: '5004',
      nome: 'Aluno 6A 2026',
      status: 'matriculado',
      turma: '106',
      dados: { historicoTurmas: [{ anoLetivo: '2026', turmaId: '106', serie: '6º Ano', status: 'Cursando' }] },
    }

    assert.equal(doesBirthdayCandidateMatchUltimaTurma(colegaAtual6A2027, aluno4697, turmas, grupos), true)
    assert.equal(doesBirthdayCandidateMatchUltimaTurma(colegaIntegral6D2027, aluno4697, turmas, grupos), true)
    assert.equal(doesBirthdayCandidateMatchUltimaTurma(colegaAntigo4A2026, aluno4697, turmas, grupos), false)
    assert.equal(doesBirthdayCandidateMatchUltimaTurma(exColegaQueSaiuDo6A, aluno4697, turmas, grupos), false)
    assert.equal(doesBirthdayCandidateMatchUltimaTurma(colegaHomônima6A2026, aluno4697, turmas, grupos), false)

    // Payload pré-resolvido vindo de /api/agenda/aniversariantes
    assert.equal(
      doesBirthdayCandidateMatchUltimaTurma({ id: '5001', turmasIds: ['206'], gruposIds: [], anoLetivo: '2027', turma: '206', turmaNome: '6º ANO A - MATUTINO' }, aluno4697, turmas, grupos),
      true
    )
    assert.equal(
      doesBirthdayCandidateMatchUltimaTurma({ id: '5004', turmasIds: ['106'], gruposIds: [], anoLetivo: '2026', turma: '106', turmaNome: '6º ANO A - MATUTINO' }, aluno4697, turmas, grupos),
      false
    )
  })
})

test('Comunicados: preservação do histórico após mudança de ano letivo e turma', async (t) => {
  const turmas = [
    { id: '6188', nome: '4º ANO A - MATUTINO', codigo: '6188', ano: 2026, serie: '4º ANO', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental I' } },
    { id: '4389', nome: '4º ANO A - MATUTINO', codigo: '4389', ano: 2027, serie: '4º ANO', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental I' } },
    { id: '2493', nome: '4º ANO D - INTEGRAL/INTERMEDIÁRIO', codigo: '2493', ano: 2026, serie: '4º ANO', turno: 'Integral/Intermediário', dados: { segmento: 'Ensino Fundamental I' } },
    { id: '3675', nome: '6º ANO A - MATUTINO', codigo: '3675', ano: 2026, serie: '6º Ano', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental II' } },
    { id: '9457', nome: '6º ANO A - MATUTINO', codigo: '9457', ano: 2027, serie: '6º Ano', turno: 'Matutino', dados: { segmento: 'Ensino Fundamental II' } },
    { id: '1503', nome: '1ª SÉRIE - ENSINO MÉDIO', codigo: '1503', ano: 2027, serie: '1ª Série', turno: 'Matutino', dados: { segmento: 'Ensino Médio' } },
    { id: '9424', nome: '1ª SÉRIE - ENSINO MÉDIO', codigo: '9424', ano: 2026, serie: '1ª Série', turno: 'Matutino', dados: { segmento: 'Ensino Médio' } },
  ]

  // Cenário real: aluna com created_at em maio/2026, vínculo 2026 com HIST id de agosto/2026 sem dataInicio,
  // e mudança para 6º ANO A (2027) em 22/12/2026 com isIntegralIntermediario=true apenas em 2027.
  const cecilia = {
    id: '4697',
    nome: 'Cecília Graziela Marinho Fonseca',
    status: 'matriculado',
    turma: '9457',
    created_at: '2026-05-17T19:51:55.030103+00:00',
    dados: {
      anoLetivo: '2027',
      isIntegralIntermediario: true,
      historicoTurmas: [
        {
          id: 'HIST-1797977453171',
          serie: '1ª Série',
          status: 'Anterior',
          dataFim: '2026-12-22T22:10:54.171Z',
          turmaId: '1503',
          segmento: 'Ensino Médio',
          anoLetivo: '2027',
          dataSaida: '2026-12-22T22:10:54.171Z',
          dataInicio: '2026-05-17T19:51:55.030103+00:00',
          modalidade: 'INTEGRAL/INTERMEDIÁRIO',
          serieTurma: '1503',
          isIntegralIntermediario: true,
        },
        {
          id: 'HIST-1785960304601-3hsi', // timestamp de 05/08/2026 (migração) sem dataInicio explícita
          serie: '4º ANO',
          status: 'Anterior',
          dataFim: '2026-12-22T22:06:56.552Z',
          segmento: 'Ensino Fundamental I',
          anoLetivo: '2026',
          dataSaida: '2026-12-22T22:06:56.552Z',
          modalidade: '',
          serieTurma: '6188',
          isIntegralIntermediario: false,
        },
        {
          id: 'HIST-1797977195638',
          serie: '6º Ano',
          status: 'Cursando',
          dataFim: null,
          segmento: 'Ensino Fundamental II',
          anoLetivo: '2027',
          dataSaida: null,
          dataInicio: '2026-12-22T22:06:56.552Z',
          modalidade: 'INTEGRAL/INTERMEDIÁRIO',
          serieTurma: '9457',
          isIntegralIntermediario: true,
        },
      ],
    },
  }

  await t.test('getAlunoVinculosComPeriodo usa created_at quando vínculo inicial não tem dataInicio e ID HIST é posterior', () => {
    const vinculos = getAlunoVinculosComPeriodo(cecilia, undefined, turmas)
    const v4Ano = vinculos.find(v => v.turmaId === '6188')
    assert.ok(v4Ano)
    assert.equal(v4Ano.dataInicio, '2026-05-17T19:51:55.030Z')
    assert.equal(v4Ano.dataFim, '2026-12-22T22:06:56.552Z')
  })

  await t.test('isAlunoCursandoTurma não vaza isIntegralIntermediario de 2027 para vínculo 2026 explicitamente false', () => {
    assert.equal(isAlunoCursandoTurma(cecilia, turmas[0], 2026, turmas), true)
    assert.equal(isAlunoCursandoTurma(cecilia, turmas[2], 2026, turmas), false)
  })

  await t.test('canStudentViewComunicado mantém comunicados da turma anterior (inclusive antes do timestamp HIST) e bloqueia homônimas de 2026', () => {
    // Comunicado da turma anterior em junho/2026 (antes do HIST-1785960304601 de agosto/2026, depois do created_at de maio/2026)
    const com4AnoJunho = {
      id: 'COM-4ANO-JUN',
      data: '2026-06-15T14:00:00.000Z',
      destino: 'selecionados',
      turmas: ['4º ANO A - MATUTINO'],
      turmasIds: [],
      status: 'enviado',
    }
    assert.equal(
      canStudentViewComunicado({ comunicado: com4AnoJunho, aluno: cecilia, cleanAlunoId: '4697', turmasList: turmas }),
      true
    )

    // Comunicado da turma anterior em novembro/2026
    const com4AnoNov = {
      id: 'COM-4ANO-NOV',
      data: '2026-11-12T18:39:51.434Z',
      destino: 'selecionados',
      turmas: ['4º ANO A - MATUTINO'],
      turmasIds: [],
      status: 'enviado',
    }
    assert.equal(
      canStudentViewComunicado({ comunicado: com4AnoNov, aluno: cecilia, cleanAlunoId: '4697', turmasList: turmas }),
      true
    )

    // Comunicado legado de 6º ANO A em 2026 (turma homônima do ano anterior que ela NÃO cursou)
    const com6Ano2026 = {
      id: 'COM-6ANO-2026',
      data: '2026-12-11T20:48:03.291Z',
      destino: 'selecionados',
      turmas: ['6º ANO A - MATUTINO'],
      turmasIds: [],
      status: 'enviado',
    }
    assert.equal(
      canStudentViewComunicado({ comunicado: com6Ano2026, aluno: cecilia, cleanAlunoId: '4697', turmasList: turmas }),
      false
    )

    // Comunicado de dezembro/2026 direcionado explicitamente à nova turma de 2027 (turmasIds: ['9457']) após entrada em 22/12
    const com6Ano2027PosEntrada = {
      id: 'COM-6ANO-2027-NEW',
      data: '2026-12-23T14:00:00.000Z',
      destino: 'selecionados',
      turmas: ['6º ANO A - MATUTINO'],
      turmasIds: ['9457'],
      status: 'enviado',
    }
    assert.equal(
      canStudentViewComunicado({ comunicado: com6Ano2027PosEntrada, aluno: cecilia, cleanAlunoId: '4697', turmasList: turmas }),
      true
    )

    // Relatório individual STU da própria aluna vs de outro aluno
    assert.equal(
      canStudentViewComunicado({
        comunicado: { id: 'AD-COM-REL-STU-1790115098531-4697-qt557', data: '2026-09-22T22:11:38Z', alunosIds: ['4697'], status: 'enviado' },
        aluno: cecilia,
        cleanAlunoId: '4697',
        turmasList: turmas,
      }),
      true
    )
    assert.equal(
      canStudentViewComunicado({
        comunicado: { id: 'AD-COM-REL-STU-1790115098531-9999-abcde', data: '2026-09-22T22:11:38Z', alunosIds: ['9999'], status: 'enviado' },
        aluno: cecilia,
        cleanAlunoId: '4697',
        turmasList: turmas,
      }),
      false
    )

    // Grupo personalizado (ex: Ballet) em que a aluna participa
    assert.equal(
      canStudentViewComunicado({
        comunicado: { id: 'COM-BALLET', data: '2026-10-10T12:00:00Z', destino: 'selecionados', grupos: ['Ballet'], status: 'enviado' },
        aluno: cecilia,
        cleanAlunoId: '4697',
        turmasList: turmas,
        studentCustomGroupNames: ['Ballet'],
      }),
      true
    )

    // Rascunho/agendado e interno continuam ocultos para aluno/família
    assert.equal(
      canStudentViewComunicado({
        comunicado: { id: 'COM-DRAFT', data: '2026-11-10T12:00:00Z', destino: 'todos', status: 'rascunho' },
        aluno: cecilia,
        cleanAlunoId: '4697',
        turmasList: turmas,
      }),
      false
    )
    assert.equal(
      canStudentViewComunicado({
        comunicado: { id: 'COM-INTERNO', data: '2026-11-10T12:00:00Z', destino: 'interno', status: 'enviado' },
        aluno: cecilia,
        cleanAlunoId: '4697',
        turmasList: turmas,
      }),
      false
    )
  })

  await t.test('canStudentReceiveTurmaContent preserva histórico mesmo quando entrada anterior não possui dataFim', () => {
    const alunoSemDataFim = {
      id: '777',
      turma: '9457',
      created_at: '2026-02-01T10:00:00.000Z',
      dados: {
        historicoTurmas: [
          { serieTurma: '6188', anoLetivo: '2026', status: 'Anterior', dataInicio: '2026-02-01T10:00:00.000Z' },
          { serieTurma: '9457', anoLetivo: '2027', status: 'Cursando', dataInicio: '2026-12-26T10:00:00.000Z' },
        ],
      },
    }
    assert.equal(
      canStudentReceiveTurmaContent(alunoSemDataFim, '4º ANO A - MATUTINO', '2026-09-15T12:00:00.000Z', turmas),
      true
    )
  })
})

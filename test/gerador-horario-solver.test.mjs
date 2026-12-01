import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DISCIPLINAS_PADRAO_BNCC,
  buildDemoProjeto,
  buildProjetoFromSchoolData,
  gerarSiglaDisciplina,
  hasDemoDataInProjeto,
  removeDisciplinaFromProjeto,
  sanitizeProjeto,
  stripDemoDataFromProjeto,
  updateDisciplinaInProjeto,
} from '../lib/horario/presets.ts'
import {
  analisarViabilidade,
  avaliarGradeCompleta,
  avaliarSlotParaNovaAula,
  executarGeradorHorarioAsync,
} from '../lib/horario/solver.ts'

test('gerarSiglaDisciplina e sanitizeProjeto produzem siglas limpas sem espaços residuais', () => {
  assert.equal(gerarSiglaDisciplina('Educação Física'), 'EDF')
  assert.equal(gerarSiglaDisciplina('Língua Portuguesa'), 'PORT')
  assert.equal(gerarSiglaDisciplina('Ensino Religioso'), 'EREL')
  assert.equal(gerarSiglaDisciplina('Matemática'), 'MAT')

  const proj = buildDemoProjeto('2026')
  proj.disciplinas[0].sigla = 'ED. '
  const clean = sanitizeProjeto(proj)
  assert.ok(!clean.disciplinas.some(d => d.sigla.endsWith(' ')))
})

test('buildProjetoFromSchoolData deduplica disciplinas repetidas do ERP e mapeia turmas/docentes', () => {
  const projeto = buildProjetoFromSchoolData({
    anoLetivo: '2026',
    mantenedores: [{ unidades: [{ id: 'U1', nomeFantasia: 'Sede A' }] }],
    turmasRaw: [{ id: 'T1', nome: '1ª Série EM', segmento: 'Ensino Médio', turno: 'Matutino', ano: '2026', unidade: 'U1' }],
    funcionariosRaw: [{ id: 'P1', nome: 'Ana Souza', cargo: 'Professora', status: 'ativo' }],
    disciplinasRaw: [
      { id: 'D1', nome: 'Matemática', situacao: 'ativa' },
      { id: 'D2', nome: 'Matemática', situacao: 'ativa' },
      { id: 'D3', nome: 'Educação Física', situacao: 'ativa' },
    ],
  })

  assert.equal(projeto.disciplinas.length, 2)
  assert.equal(projeto.turmas[0].modeloHorarioId, 'MOD-MAT-6')
  assert.equal(projeto.professores[0].maxDiasSemana, 5)
})

test('hasDemoDataInProjeto e stripDemoDataFromProjeto identificam e removem cenário demo', () => {
  const demo = buildDemoProjeto('2026')
  assert.equal(hasDemoDataInProjeto(demo), true)
  const stripped = stripDemoDataFromProjeto(demo)
  assert.equal(hasDemoDataInProjeto(stripped), false)
  assert.equal(stripped.turmas.length, 0)
})

test('executarGeradorHorarioAsync gera grade completa do cenário Demo com 0 choques e 100% alocada', async () => {
  const demo = buildDemoProjeto('2026')
  demo.parametros.esforcoOtimizacao = 'equilibrado'
  const diag = analisarViabilidade(demo)
  assert.equal(diag.status, 'viavel')

  const res = await executarGeradorHorarioAsync(demo, [])
  assert.equal(res.naoAlocadas.length, 0)
  assert.equal(res.metricas.choquesProfessor, 0)
  assert.equal(res.metricas.totalAulasAlocadas, res.metricas.totalAulasPrevistas)
  assert.ok(res.metricas.scoreGeral >= 60, `Score esperado >= 60, obtido ${res.metricas.scoreGeral}`)

  // Verifica preservação de Aula em Dupla
  const aulaInglesDupla = res.aulas.find(a => a.alocacaoId === 'AL-6')
  assert.ok(aulaInglesDupla && aulaInglesDupla.professoresIds.length === 2)
})

test('updateDisciplinaInProjeto propaga novo nome, sigla e cor para alocações e aulas de cenários', () => {
  const demo = buildDemoProjeto('2026')
  const discOrig = demo.disciplinas.find(d => d.id === 'D-MAT')
  assert.ok(discOrig)

  // Simula cenário com aulas alocadas
  demo.cenarios = [
    {
      id: 'CEN-1',
      nome: 'Cenário Teste',
      criadoEm: new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
      aulas: [
        {
          id: 'A-1',
          alocacaoId: 'AL-1',
          turmaId: 'T-6A',
          unidadeId: 'SEDE-CENTRO',
          dia: 1,
          faixaId: 'f1',
          ordem: 1,
          inicio: '07:00',
          fim: '07:50',
          inicioMin: 420,
          fimMin: 470,
          disciplinaId: 'D-MAT',
          disciplinaNome: 'Matemática',
          disciplinaSigla: 'MAT',
          professoresIds: ['PR-ANA'],
          cor: '#3b82f6',
        },
      ],
      naoAlocadas: [],
      metricas: {},
    },
  ]

  const updated = updateDisciplinaInProjeto(demo, {
    ...discOrig,
    nome: 'Matemática Avançada',
    sigla: 'MAT-ADV',
    cor: '#ff0055',
    pesoCognitivo: 'alto',
    evitarUltimosHorarios: true,
  })

  // Disciplinas
  const dUpdated = updated.disciplinas.find(d => d.id === 'D-MAT')
  assert.equal(dUpdated?.nome, 'Matemática Avançada')
  assert.equal(dUpdated?.sigla, 'MAT-ADV')
  assert.equal(dUpdated?.cor, '#ff0055')

  // Alocações
  const alocMat = updated.alocacoes.find(a => a.disciplinaId === 'D-MAT')
  assert.equal(alocMat?.cor, '#ff0055')

  // Aulas do Cenário
  const aulaMat = updated.cenarios[0].aulas[0]
  assert.equal(aulaMat.disciplinaNome, 'Matemática Avançada')
  assert.equal(aulaMat.disciplinaSigla, 'MAT-ADV')
  assert.equal(aulaMat.cor, '#ff0055')
})

test('removeDisciplinaFromProjeto limpa disciplina, alocações e aulas dos cenários', () => {
  const demo = buildDemoProjeto('2026')
  const totalAlocOrig = demo.alocacoes.length
  assert.ok(demo.alocacoes.some(a => a.disciplinaId === 'D-MAT'))

  demo.cenarios = [
    {
      id: 'CEN-1',
      nome: 'Cenário Teste',
      criadoEm: new Date().toISOString(),
      atualizadoEm: new Date().toISOString(),
      aulas: [
        {
          id: 'A-1',
          alocacaoId: 'AL-1',
          turmaId: 'T-6A',
          unidadeId: 'SEDE-CENTRO',
          dia: 1,
          faixaId: 'f1',
          ordem: 1,
          inicio: '07:00',
          fim: '07:50',
          inicioMin: 420,
          fimMin: 470,
          disciplinaId: 'D-MAT',
          disciplinaNome: 'Matemática',
          disciplinaSigla: 'MAT',
          professoresIds: ['PR-ANA'],
          cor: '#3b82f6',
        },
        {
          id: 'A-2',
          alocacaoId: 'AL-2',
          turmaId: 'T-6A',
          unidadeId: 'SEDE-CENTRO',
          dia: 1,
          faixaId: 'f2',
          ordem: 2,
          inicio: '07:50',
          fim: '08:40',
          inicioMin: 470,
          fimMin: 520,
          disciplinaId: 'D-POR',
          disciplinaNome: 'Língua Portuguesa',
          disciplinaSigla: 'POR',
          professoresIds: ['PR-BRUNO'],
          cor: '#f59e0b',
        },
      ],
      naoAlocadas: [],
      metricas: {},
    },
  ]

  const cleaned = removeDisciplinaFromProjeto(demo, 'D-MAT')

  assert.equal(cleaned.disciplinas.some(d => d.id === 'D-MAT'), false)
  assert.equal(cleaned.alocacoes.some(a => a.disciplinaId === 'D-MAT'), false)
  assert.ok(cleaned.alocacoes.length < totalAlocOrig)
  assert.equal(cleaned.cenarios[0].aulas.length, 1)
  assert.equal(cleaned.cenarios[0].aulas[0].disciplinaId, 'D-POR')
})

test('gerarSiglaDisciplina e DISCIPLINAS_PADRAO_BNCC cobrem componentes curriculares especiais', () => {
  assert.equal(gerarSiglaDisciplina('Linguagens e Movimento'), 'LING')
  assert.equal(gerarSiglaDisciplina('Natureza e Sociedade'), 'NATU')
  assert.equal(gerarSiglaDisciplina('Empreendedorismo'), 'EMPR')
  assert.equal(gerarSiglaDisciplina('Literatura'), 'LIT')
  assert.equal(gerarSiglaDisciplina('Projeto de Vida'), 'PVID')

  assert.ok(DISCIPLINAS_PADRAO_BNCC.length >= 20)
  const edf = DISCIPLINAS_PADRAO_BNCC.find(d => d.nome === 'Educação Física')
  assert.equal(edf?.ambienteTipo, 'quadra')
  assert.equal(edf?.pesoCognitivo, 'baixo')

  const mat = DISCIPLINAS_PADRAO_BNCC.find(d => d.nome === 'Matemática')
  assert.equal(mat?.pesoCognitivo, 'alto')
  assert.equal(mat?.evitarUltimosHorarios, true)
})

test('avaliarSlotParaNovaAula valida encaixe manual e avaliarGradeCompleta detecta maxDiasSemana', () => {
  const demo = buildDemoProjeto('2026')
  const prof = demo.professores.find(p => p.id === 'PR-ANA')
  assert.ok(prof)
  prof.maxDiasSemana = 2

  const aloc = demo.alocacoes.find(a => a.id === 'AL-1')
  const turma = demo.turmas.find(t => t.id === 'T-6A')
  const mod = demo.modelosHorario.find(m => m.id === turma.modeloHorarioId)
  const faixa = mod.faixas.find(f => f.tipo === 'aula')
  assert.ok(aloc && turma && mod && faixa)

  const aval = avaliarSlotParaNovaAula(demo, [], aloc, turma, 2, faixa)
  assert.equal(aval.status, 'valido')

  const aulas = [1, 2, 3].map((dia, i) => ({
    id: `M-${i}`,
    alocacaoId: aloc.id,
    turmaId: turma.id,
    unidadeId: turma.unidadeId,
    dia: dia,
    faixaId: faixa.id,
    ordem: faixa.ordem,
    inicio: faixa.inicio,
    fim: faixa.fim,
    inicioMin: 420,
    fimMin: 470,
    disciplinaId: aloc.disciplinaId,
    disciplinaNome: 'Matemática',
    disciplinaSigla: 'MAT',
    professoresIds: ['PR-ANA'],
    cor: '#2563eb',
  }))

  const evaluated = avaliarGradeCompleta(demo, aulas)
  assert.ok(evaluated.metricas.violacoesDistribuicao >= 1)
})

test('pilha de desfazer e refazer (Undo/Redo) com structuredClone preserva integridade histórica', () => {
  let undoStack = []
  let redoStack = []
  let currentAulas = [{ id: 'A1', dia: 1, faixaId: 'F1', fixa: false }]

  // 1. Simula primeira edição (A1 movida para dia 2)
  const edit1 = [{ id: 'A1', dia: 2, faixaId: 'F1', fixa: false }]
  undoStack.push(structuredClone(currentAulas))
  redoStack = []
  currentAulas = edit1

  assert.equal(undoStack.length, 1)
  assert.equal(redoStack.length, 0)
  assert.equal(currentAulas[0].dia, 2)
  assert.equal(undoStack[0][0].dia, 1)

  // 2. Simula segunda edição (A1 travada)
  const edit2 = [{ id: 'A1', dia: 2, faixaId: 'F1', fixa: true }]
  undoStack.push(structuredClone(currentAulas))
  redoStack = []
  currentAulas = edit2

  assert.equal(undoStack.length, 2)
  assert.equal(redoStack.length, 0)
  assert.equal(currentAulas[0].fixa, true)

  // 3. Simula Desfazer 1 (volta para edit1)
  const prev1 = undoStack.pop()
  redoStack.push(structuredClone(currentAulas))
  currentAulas = prev1

  assert.equal(undoStack.length, 1)
  assert.equal(redoStack.length, 1)
  assert.equal(currentAulas[0].fixa, false)
  assert.equal(currentAulas[0].dia, 2)
  assert.equal(redoStack[0][0].fixa, true)

  // 4. Simula Desfazer 2 (volta para initial)
  const prev2 = undoStack.pop()
  redoStack.push(structuredClone(currentAulas))
  currentAulas = prev2

  assert.equal(undoStack.length, 0)
  assert.equal(redoStack.length, 2)
  assert.equal(currentAulas[0].dia, 1)

  // 5. Simula Refazer 1 (volta para edit1)
  const next1 = redoStack.pop()
  undoStack.push(structuredClone(currentAulas))
  currentAulas = next1

  assert.equal(undoStack.length, 1)
  assert.equal(redoStack.length, 1)
  assert.equal(currentAulas[0].dia, 2)
  assert.equal(currentAulas[0].fixa, false)

  // 6. Simula Refazer 2 (volta para edit2)
  const next2 = redoStack.pop()
  undoStack.push(structuredClone(currentAulas))
  currentAulas = next2

  assert.equal(undoStack.length, 2)
  assert.equal(redoStack.length, 0)
  assert.equal(currentAulas[0].fixa, true)

  // 7. Teste de isolamento de mutação acidental
  currentAulas[0].fixa = false
  assert.equal(undoStack[1][0].fixa, false) // edit1 snapshot
  assert.equal(undoStack[0][0].dia, 1) // initial snapshot
})

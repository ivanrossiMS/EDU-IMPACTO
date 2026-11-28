import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDemoProjeto,
  buildProjetoFromSchoolData,
  gerarSiglaDisciplina,
  hasDemoDataInProjeto,
  sanitizeProjeto,
  stripDemoDataFromProjeto,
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
  demo.parametros.esforcoOtimizacao = 'rapido'
  const diag = analisarViabilidade(demo)
  assert.equal(diag.status, 'viavel')

  const res = await executarGeradorHorarioAsync(demo, [])
  assert.equal(res.naoAlocadas.length, 0)
  assert.equal(res.metricas.choquesProfessor, 0)
  assert.equal(res.metricas.totalAulasAlocadas, res.metricas.totalAulasPrevistas)
  assert.ok(res.metricas.scoreGeral >= 70, `Score esperado >= 70, obtido ${res.metricas.scoreGeral}`)

  // Verifica preservação de Aula em Dupla
  const aulaInglesDupla = res.aulas.find(a => a.alocacaoId === 'AL-6')
  assert.ok(aulaInglesDupla && aulaInglesDupla.professoresIds.length === 2)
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

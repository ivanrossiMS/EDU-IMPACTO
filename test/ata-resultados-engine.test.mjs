import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildAtaRowsForTurma,
  DEFAULT_ATA_GLOBAL_CONFIG,
  formatDataPorExtensoPTBR,
  formatNotaAta,
  interpolateAtaText,
  isPrimeiroAnoEF,
  mergeAtaGlobalConfig,
  resolveCabecalhoParaTurma,
  resolveDisciplinasParaTurma,
  resolveVinculoAlunoTurma,
} from '../lib/ataResultadosEngine.ts'

test('Ata de Resultados Engine - Regras de aprovação, ordenação e formatação', async (t) => {
  const disciplinas = [
    { id: 'mat', nome: 'MATEMÁTICA', ordem: 0 },
    { id: 'port', nome: 'LÍNGUA PORTUGUESA', ordem: 1 },
    { id: 'cien', nome: 'CIÊNCIAS', ordem: 2 },
    { id: 'geo', nome: 'GEOGRAFIA', ordem: 3 },
    { id: 'hist', nome: 'HISTÓRIA', ordem: 4 },
    { id: 'ps', nome: 'PRINCÍPIOS SOCIOLÓGICOS DE CONVIVÊNCIA', ordem: 5, naoReprobatoria: true },
  ]

  await t.test('1. Ordena alfabeticamente incluindo inativos/transferidos/remanejados e usa o resultado importado de Notas', () => {
    const alunos = [
      {
        id: '3',
        nome: 'Carlos Eduardo',
        matricula: '103',
        status: 'ativo',
        vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
        boletins: [
          {
            bimestre: 'Média Anual',
            dados: {
              tipo: 'media_anual',
              resultado: 'Reprovado(a)',
              disciplinas: [
                { nome: 'Matemática', mediaFinal: '4.0' },
                { nome: 'Português', mediaFinal: '4.5' },
                { nome: 'Ciências', mediaFinal: '3.5' },
                { nome: 'Geografia', mediaFinal: '4.0' },
                { nome: 'História', mediaFinal: '8.0' },
                { nome: 'Princípios Sociológicos', mediaFinal: '9.0' },
              ],
            },
          },
        ],
      },
      {
        id: '1',
        nome: 'Alice Rondão Rodrigues',
        matricula: '101',
        status: 'inativo',
        vinculoTurma: { status: 'transferido', situacaoLabel: 'Transferido(a)' },
        boletins: [],
      },
      {
        id: '2',
        nome: 'Arthur Pegolo',
        matricula: '102',
        status: 'ativo',
        vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
        boletins: [
          {
            bimestre: 'Média Anual',
            dados: {
              tipo: 'media_anual',
              resultado: 'Aprovado(a) P.P.',
              disciplinas: [
                { nome: 'Matemática', mediaFinal: '4.0' },
                { nome: 'Língua Portuguesa', mediaFinal: '6.0' },
                { nome: 'Ciências', mediaFinal: '4.5' },
                { nome: 'Geografia', mediaFinal: '5.0' },
                { nome: 'História', mediaFinal: '4.0' },
                { nome: 'Princípios Sociológicos de Convivência', mediaFinal: '3.0' },
              ],
            },
          },
        ],
      },
      {
        id: '4',
        nome: 'Bruna Lima',
        matricula: '104',
        status: 'ativo',
        vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
        boletins: [
          {
            bimestre: 'Média Anual',
            dados: {
              tipo: 'media_anual',
              resultado: 'Aprovado(a)',
              disciplinas: [
                { nome: 'Matemática', mediaFinal: '10.0' },
                { nome: 'Língua Portuguesa', mediaFinal: '9.5' },
                { nome: 'Ciências', mediaFinal: '8.5' },
                { nome: 'Geografia', mediaFinal: '5.0' },
                { nome: 'História', mediaFinal: '7.5' },
                { nome: 'Princípios Sociológicos de Convivência', mediaFinal: '10.0' },
              ],
            },
          },
        ],
      },
      {
        id: '5',
        nome: 'Maria Luiza',
        matricula: '105',
        status: 'ativo',
        vinculoTurma: { status: 'remanejado', situacaoLabel: 'Remanejado(a)', destinoTurma: '7º Ano B' },
        boletins: [],
      },
      {
        id: '6',
        nome: 'Zeca Sem Resultado',
        matricula: '106',
        status: 'ativo',
        vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
        boletins: [
          {
            bimestre: 'Média Anual',
            dados: {
              tipo: 'media_anual',
              disciplinas: [{ nome: 'Matemática', mediaFinal: '9.0' }],
            },
          },
        ],
      },
    ]

    const rows = buildAtaRowsForTurma({
      alunos,
      disciplinas,
      globalConfig: DEFAULT_ATA_GLOBAL_CONFIG,
    })

    assert.equal(rows.length, 6)
    assert.deepEqual(
      rows.map((r) => [r.numeroChamada, r.nome, r.resultadoFinal]),
      [
        ['01', 'Alice Rondão Rodrigues', 'Transferido(a)'],
        ['02', 'Arthur Pegolo', 'Apr. c/ PP'],
        ['03', 'Bruna Lima', 'Aprovado(a)'],
        ['04', 'Carlos Eduardo', 'Reprovado(a)'],
        ['05', 'Maria Luiza', 'Remanejado(a)'],
        ['06', 'Zeca Sem Resultado', 'Sem Resultado'],
      ]
    )

    // Verifica formatação "Dez" para 10.0 e "8.50"
    assert.equal(rows[2].notasPorDisciplina.mat.valorDisplay, 'Dez')
    assert.equal(rows[2].notasPorDisciplina.cien.valorDisplay, '8.50')
    assert.equal(rows[1].resultadoFinal, 'Apr. c/ PP')
    // Verifica ocultação de notas para Transferido e Remanejado
    assert.equal(rows[0].notasPorDisciplina.mat.valorDisplay, '—')
    assert.equal(rows[4].notasPorDisciplina.mat.valorDisplay, '—')
  })

  await t.test('2. Fallback para cálculo de notas dos 4 bimestres e preserva resultado customizado do boletim', () => {
    const alunos = [
      {
        id: '10',
        nome: 'Daniel Souza',
        matricula: '210',
        status: 'ativo',
        vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
        boletins: [
          { bimestre: '1º Bimestre', dados: { bimestre: '1º Bimestre', disciplinas: [{ nome: 'MATEMÁTICA', mediaG: '6,0' }] } },
          { bimestre: '2º Bimestre', dados: { bimestre: '2º Bimestre', disciplinas: [{ nome: 'MATEMÁTICA', mediaG: '6,0' }] } },
          { bimestre: '3º Bimestre', dados: { bimestre: '3º Bimestre', disciplinas: [{ nome: 'MATEMÁTICA', mediaG: '6,0' }] } },
          { bimestre: '4º Bimestre', dados: { bimestre: '4º Bimestre', resultado: 'Aprovado(a) pelo Conselho', disciplinas: [{ nome: 'MATEMÁTICA', mediaG: '6,0' }] } },
        ],
      },
    ]

    const rows = buildAtaRowsForTurma({
      alunos,
      disciplinas: [{ id: 'mat', nome: 'MATEMÁTICA', ordem: 0 }],
      globalConfig: DEFAULT_ATA_GLOBAL_CONFIG,
    })

    assert.equal(rows[0].notasPorDisciplina.mat.fonte, 'bimestres')
    assert.equal(rows[0].notasPorDisciplina.mat.valorDisplay, '6.00')
    assert.equal(rows[0].resultadoFinal, 'Aprovado(a) pelo Conselho')
  })

  await t.test('3. Formatação de data por extenso e interpolação de texto da Ata', () => {
    assert.equal(formatDataPorExtensoPTBR('2025-12-19'), 'dezenove dias do mês de dezembro de 2025')
    assert.equal(formatDataPorExtensoPTBR('2026-01-01'), 'primeiro dia do mês de janeiro de 2026')
    const txt = interpolateAtaText(DEFAULT_ATA_GLOBAL_CONFIG.cabecalho.textoAberturaTemplate, {
      ano: 2025,
      serie: '7º Ano',
      segmento: 'Ensino Fundamental',
      turno: 'Matutino',
      turma: 'A',
      dataExtenso: formatDataPorExtensoPTBR('2025-12-19'),
    })
    assert.ok(txt.includes('Aos dezenove dias do mês de dezembro de 2025'))
    assert.ok(txt.includes('7º Ano do Ensino Fundamental, Turno Matutino, turma A'))
  })

  await t.test('4. Resolução de disciplinas por Série e Segmento com fallback', () => {
    const turma = { id: 'T1', nome: '7º Ano A', serie: '7º Ano', dados: { segmento: 'EF2' } }
    const res = resolveDisciplinasParaTurma({
      turma,
      gradesPorSerieSegmento: {
        'ef2::7º ano': {
          key: 'ef2::7º ano',
          segmento: 'EF2',
          serie: '7º Ano',
          disciplinas: [{ id: 'd1', nome: 'MATEMÁTICA', ordem: 0 }],
        },
      },
    })
    assert.equal(res.source, 'serie_segmento')
    assert.equal(res.disciplinas[0].nome, 'MATEMÁTICA')
  })

  await t.test('5. Formatação de notas', () => {
    assert.equal(formatNotaAta(10, DEFAULT_ATA_GLOBAL_CONFIG.regraAprovacao), 'Dez')
    assert.equal(formatNotaAta(8.5, DEFAULT_ATA_GLOBAL_CONFIG.regraAprovacao), '8.50')
    assert.equal(formatNotaAta(null, DEFAULT_ATA_GLOBAL_CONFIG.regraAprovacao), '—')
  })

  await t.test('6. Filtra SAE+C MHUND e deduplica disciplinas com variações de hífen/espaço', () => {
    const turma = { id: 'T2', nome: '2º Ano A', serie: '2º Ano', dados: { segmento: 'EF1' } }
    const res = resolveDisciplinasParaTurma({
      turma,
      gradesPorSerieSegmento: {},
      disciplinasDetectadas: [
        'MATEMÁTICA',
        'PSC - PRINCÍPIOS SOCIOLÓGICOS DE CONVIVÊNCIA',
        'PSC-PRINCÍPIOS SOCIOLÓGICOS DE CONVIVÊNCIA',
        'SAE+C MHUND',
        'SAE + C Mhund',
      ],
    })
    assert.deepEqual(
      res.disciplinas.map((d) => d.nome),
      ['MATEMÁTICA', 'PSC - PRINCÍPIOS SOCIOLÓGICOS DE CONVIVÊNCIA']
    )
    assert.equal(res.disciplinas[1].naoReprobatoria, true)
  })

  await t.test('7. Não mistura disciplina regular (Língua Portuguesa / Matemática) com disciplina PP (6º Ano PP) ou Unidade Curricular', () => {
    const discs = [
      { id: 'lp', nome: 'LÍNGUA PORTUGUESA', ordem: 0 },
      { id: 'mat', nome: 'MATEMÁTICA', ordem: 1 },
      { id: 'lp_pp', nome: 'LÍNGUA PORTUGUESA 6º ANO (PP)', ordem: 2 },
      { id: 'mat_pp', nome: 'MATEMÁTICA 6º ANO (PP)', ordem: 3 },
      { id: 'uc_mat', nome: 'UNIDADE CURRICULAR MATEMÁTICA', ordem: 4 },
    ]
    const alunos = [
      {
        id: 'ana',
        nome: 'Ana Lívia Zanetti Gonçalves',
        matricula: '4864',
        status: 'ativo',
        vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
        boletins: [
          {
            bimestre: 'Média Anual',
            dados: {
              tipo: 'media_anual',
              resultado: 'Aprovado(a)',
              disciplinas: [
                { nome: 'LÍNGUA PORTUGUESA', mediaFinal: '7.50' },
                { nome: 'MATEMÁTICA', mediaFinal: '7.50' },
              ],
            },
          },
        ],
      },
      {
        id: 'joao',
        nome: 'João Com PP',
        matricula: '4900',
        status: 'ativo',
        vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
        boletins: [
          {
            bimestre: 'Média Anual',
            dados: {
              tipo: 'media_anual',
              resultado: 'Aprovado(a)',
              disciplinas: [
                { nome: 'LÍNGUA PORTUGUESA', mediaFinal: '8.00' },
                { nome: 'MATEMÁTICA', mediaFinal: '7.00' },
                { nome: 'LÍNGUA PORTUGUESA 6º ANO (PP)', mediaFinal: '6.50' },
                { nome: 'MATEMÁTICA 6º ANO (PP)', mediaFinal: '6.00' },
              ],
            },
          },
        ],
      },
    ]

    const rows = buildAtaRowsForTurma({
      alunos,
      disciplinas: discs,
      globalConfig: DEFAULT_ATA_GLOBAL_CONFIG,
    })

    // Ana Lívia: tem apenas Língua Portuguesa e Matemática, NÃO deve puxar nota para PP nem UC
    assert.equal(rows[0].notasPorDisciplina.lp.valorDisplay, '7.50')
    assert.equal(rows[0].notasPorDisciplina.mat.valorDisplay, '7.50')
    assert.equal(rows[0].notasPorDisciplina.lp_pp.valorDisplay, '—')
    assert.equal(rows[0].notasPorDisciplina.mat_pp.valorDisplay, '—')
    assert.equal(rows[0].notasPorDisciplina.uc_mat.valorDisplay, '—')

    // João: tem as notas individuais corretas em cada coluna
    assert.equal(rows[1].notasPorDisciplina.lp.valorDisplay, '8.00')
    assert.equal(rows[1].notasPorDisciplina.mat.valorDisplay, '7.00')
    assert.equal(rows[1].notasPorDisciplina.lp_pp.valorDisplay, '6.50')
    assert.equal(rows[1].notasPorDisciplina.mat_pp.valorDisplay, '6.00')
    assert.equal(rows[1].notasPorDisciplina.uc_mat.valorDisplay, '—')
  })

  await t.test('8. Troca de turma (Remanejado na antiga, notas na atual) e aluno inativo sempre Transferido', () => {
    const turmaA = { id: 'T-7A', codigo: '7A', nome: '7º ANO A', ano: 2026 }
    const turmaB = { id: 'T-7B', codigo: '7B', nome: '7º ANO B', ano: 2026 }
    const turma2027 = { id: 'T-8A', codigo: '8A', nome: '8º ANO A', ano: 2027 }
    const turmasYearMap = new Map([
      ['t-7a', '2026'],
      ['7º ano a', '2026'],
      ['t-7b', '2026'],
      ['7º ano b', '2026'],
      ['t-8a', '2027'],
      ['8º ano a', '2027'],
    ])
    const turmasNameMap = new Map([
      ['t-7a', '7º ANO A'],
      ['t-7b', '7º ANO B'],
      ['t-8a', '8º ANO A'],
    ])

    // 1. Aluno trocado de T-7A para T-7B no mesmo ano (2026)
    const alunoTrocado = {
      id: '201',
      nome: 'Pedro Trocado',
      status: 'matriculado',
      turma: 'T-7B',
      dados: {
        anoLetivo: '2026',
        historicoTurmas: [
          { serieTurma: 'T-7A', turmaId: 'T-7A', anoLetivo: '2026', status: 'Anterior' },
          { serieTurma: 'T-7B', turmaId: 'T-7B', anoLetivo: '2026', status: 'Cursando' },
        ],
      },
    }

    const vincAntiga = resolveVinculoAlunoTurma({
      aluno: alunoTrocado,
      turma: turmaA,
      anoStr: '2026',
      turmasYearMap,
      turmasNameMap,
    })
    assert.equal(vincAntiga.belongsToTurmaInYear, true)
    assert.equal(vincAntiga.status, 'remanejado')
    assert.equal(vincAntiga.destinoTurma, '7º ANO B')

    const vincAtual = resolveVinculoTurmaCheck(alunoTrocado, turmaB, '2026', turmasYearMap, turmasNameMap)
    assert.equal(vincAtual.belongsToTurmaInYear, true)
    assert.equal(vincAtual.status, 'cursando')

    // 2. Aluno trocado somente via campo direto (sem historicoTurmas completo) mas com boletim na turma antiga
    const alunoTrocadoDireto = {
      id: '202',
      nome: 'Lucas Direto',
      status: 'ativo',
      turma: 'T-7B',
      dados: { anoLetivo: '2026' },
    }
    const vincDiretoAntiga = resolveVinculoAlunoTurma({
      aluno: alunoTrocadoDireto,
      turma: turmaA,
      anoStr: '2026',
      turmasYearMap,
      turmasNameMap,
      hasBoletimNaTurma: true,
    })
    assert.equal(vincDiretoAntiga.status, 'remanejado')
    assert.equal(vincDiretoAntiga.destinoTurma, '7º ANO B')

    // 3. Aluno promovido para ano seguinte (2027) NÃO deve virar Remanejado na turma de 2026
    const alunoPromovido = {
      id: '203',
      nome: 'Mariana Promovida',
      status: 'matriculado',
      turma: 'T-8A',
      dados: {
        anoLetivo: '2027',
        historicoTurmas: [
          { serieTurma: 'T-7A', turmaId: 'T-7A', anoLetivo: '2026', status: 'Anterior' },
          { serieTurma: 'T-8A', turmaId: 'T-8A', anoLetivo: '2027', status: 'Cursando' },
        ],
      },
    }
    const vinc2026 = resolveVinculoAlunoTurma({
      aluno: alunoPromovido,
      turma: turmaA,
      anoStr: '2026',
      turmasYearMap,
      turmasNameMap,
    })
    assert.equal(vinc2026.status, 'cursando')

    // 4. Aluno inativo com boletim antigo ainda deve aparecer como Transferido(a) e notas ocultas (—)
    const alunoInativoComBoletim = {
      id: '204',
      nome: 'Rafael Inativo',
      matricula: '999',
      status: 'inativo',
      turma: 'T-7A',
      dados: { motivoInativacao: 'Remanejado ou desistente' },
    }
    const vincInativo = resolveVinculoAlunoTurma({
      aluno: alunoInativoComBoletim,
      turma: turmaA,
      anoStr: '2026',
      turmasYearMap,
      turmasNameMap,
    })
    assert.equal(vincInativo.status, 'transferido')

    const ataRowsInativo = buildAtaRowsForTurma({
      alunos: [
        {
          ...alunoInativoComBoletim,
          vinculoTurma: vincInativo,
          boletins: [
            {
              bimestre: 'Média Anual',
              dados: {
                tipo: 'media_anual',
                resultado: 'Aprovado(a)',
                disciplinas: [{ nome: 'MATEMÁTICA', mediaFinal: '8.00' }],
              },
            },
          ],
        },
      ],
      disciplinas: [{ id: 'mat', nome: 'MATEMÁTICA', ordem: 0 }],
      globalConfig: DEFAULT_ATA_GLOBAL_CONFIG,
    })
    assert.equal(ataRowsInativo[0].resultadoFinal, 'Transferido(a)')
    assert.equal(ataRowsInativo[0].notasPorDisciplina.mat.valorDisplay, '—')
  })

  await t.test('9. Seleção automática de cabeçalho por segmento e escolha manual por turma', () => {
    const configComPerfis = {
      ...DEFAULT_ATA_GLOBAL_CONFIG,
      cabecalhosPerfis: [
        {
          id: 'cab-ef',
          nomePerfil: 'Colégio Impacto EF',
          segmentos: ['EF1', 'EF2'],
          isDefault: true,
          cabecalho: {
            ...DEFAULT_ATA_GLOBAL_CONFIG.cabecalho,
            nomeEscola: 'COLÉGIO IMPACTO DE EF',
          },
        },
        {
          id: 'cab-em',
          nomePerfil: 'Colégio Impacto EM',
          segmentos: ['EM'],
          isDefault: false,
          cabecalho: {
            ...DEFAULT_ATA_GLOBAL_CONFIG.cabecalho,
            nomeEscola: 'COLÉGIO IMPACTO DE EM',
          },
        },
      ],
    }

    const resEF2 = resolveCabecalhoParaTurma({
      turma: { id: 't1', nome: '7º Ano A', segmento: 'EF2' },
      globalConfig: configComPerfis,
    })
    assert.equal(resEF2.perfilId, 'cab-ef')
    assert.equal(resEF2.origem, 'segmento')
    assert.equal(resEF2.cabecalho.nomeEscola, 'COLÉGIO IMPACTO DE EF')

    const resEM = resolveCabecalhoParaTurma({
      turma: { id: 't2', nome: '1ª Série A', segmento: 'Ensino Médio' },
      globalConfig: configComPerfis,
      cfgNiveisEnsino: [{ codigo: 'EM', nome: 'Ensino Médio' }],
    })
    assert.equal(resEM.perfilId, 'cab-em')
    assert.equal(resEM.origem, 'segmento')
    assert.equal(resEM.cabecalho.nomeEscola, 'COLÉGIO IMPACTO DE EM')

    // Escolha explícita na turma sobrepõe o segmento
    const resOverridePerfil = resolveCabecalhoParaTurma({
      turma: { id: 't3', nome: '7º Ano B', segmento: 'EF2' },
      globalConfig: configComPerfis,
      turmaOverride: {
        turmaId: 't3',
        ano: 2026,
        cabecalhoIdOverride: 'cab-em',
        notasManuais: {},
        resultadosManuais: {},
      },
    })
    assert.equal(resOverridePerfil.perfilId, 'cab-em')
    assert.equal(resOverridePerfil.origem, 'turma_perfil')
    assert.equal(resOverridePerfil.cabecalho.nomeEscola, 'COLÉGIO IMPACTO DE EM')

    // Segmento sem perfil vinculado cai no padrão
    const resFallback = resolveCabecalhoParaTurma({
      turma: { id: 't4', nome: 'Infantil V', segmento: 'EI' },
      globalConfig: configComPerfis,
    })
    assert.equal(resFallback.perfilId, 'cab-ef')
    assert.equal(resFallback.origem, 'padrao')
  })

  await t.test('10. 1º Ano do Ensino Fundamental: resultado automático Prog. Continuada e sem notas nas disciplinas', () => {
    assert.equal(
      isPrimeiroAnoEF({ id: 't1', nome: '1º ANO A - MATUTINO', serie: '1º Ano', segmento: 'EF1' }),
      true
    )
    assert.equal(
      isPrimeiroAnoEF({ id: 't2', nome: '2º ANO A - MATUTINO', serie: '2º Ano', segmento: 'EF1' }),
      false
    )
    assert.equal(
      isPrimeiroAnoEF({ id: 't3', nome: '1ª SÉRIE A', serie: '1ª Série', segmento: 'EM' }),
      false
    )

    // Mesmo que config salva antiga não tenha st-prog-continuada, mergeAtaGlobalConfig garante inclusão
    const merged = mergeAtaGlobalConfig({
      statusOptions: DEFAULT_ATA_GLOBAL_CONFIG.statusOptions.filter(
        (s) => s.tipo !== 'progressao_continuada'
      ),
    })
    assert.equal(
      merged.statusOptions.some((s) => s.label === 'Prog. Continuada'),
      true
    )

    const rows1Ano = buildAtaRowsForTurma({
      turma: { id: 't1', nome: '1º ANO A - MATUTINO', serie: '1º Ano', segmento: 'EF1' },
      disciplinas: [
        { id: 'lp', nome: 'LÍNGUA PORTUGUESA', ordem: 0 },
        { id: 'mat', nome: 'MATEMÁTICA', ordem: 1 },
      ],
      globalConfig: merged,
      alunos: [
        {
          id: 'a1',
          nome: 'Alice Primeiro Ano',
          status: 'ativo',
          vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
          boletins: [
            {
              bimestre: 'Média Anual',
              dados: {
                tipo: 'media_anual',
                resultado: 'Aprovado(a)',
                disciplinas: [
                  { nome: 'LÍNGUA PORTUGUESA', mediaFinal: '9.00' },
                  { nome: 'MATEMÁTICA', mediaFinal: '8.50' },
                ],
              },
            },
          ],
        },
        {
          id: 'a2',
          nome: 'Bruno Sem Boletim',
          status: 'ativo',
          vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
          boletins: [],
        },
        {
          id: 'a3',
          nome: 'Clara Transferida',
          status: 'inativo',
          vinculoTurma: { status: 'transferido', situacaoLabel: 'Transferido(a)' },
          boletins: [],
        },
      ],
    })

    assert.equal(rows1Ano[0].resultadoFinal, 'Prog. Continuada')
    assert.equal(rows1Ano[0].notasPorDisciplina.lp.valorDisplay, '—')
    assert.equal(rows1Ano[0].notasPorDisciplina.mat.valorDisplay, '—')

    assert.equal(rows1Ano[1].resultadoFinal, 'Prog. Continuada')
    assert.equal(rows1Ano[1].notasPorDisciplina.lp.valorDisplay, '—')
    assert.equal(rows1Ano[1].notasPorDisciplina.mat.valorDisplay, '—')

    assert.equal(rows1Ano[2].resultadoFinal, 'Transferido(a)')
    assert.equal(rows1Ano[2].notasPorDisciplina.lp.valorDisplay, '—')
  })

  await t.test('11. Média Anual com Exame Final usa corte 5,0 para isAbaixoCorte', () => {
    const rowsExame = buildAtaRowsForTurma({
      disciplinas: [
        { id: 'mat', nome: 'MATEMÁTICA', ordem: 0 },
        { id: 'qui', nome: 'QUÍMICA', ordem: 1 },
      ],
      globalConfig: DEFAULT_ATA_GLOBAL_CONFIG,
      alunos: [
        {
          id: 'ex1',
          nome: 'Arthur Exame',
          status: 'ativo',
          vinculoTurma: { status: 'cursando', situacaoLabel: 'Cursando' },
          boletins: [
            {
              bimestre: 'Média Anual',
              dados: {
                tipo: 'media_anual',
                resultado: 'Aprovado(a) P.P.',
                disciplinas: [
                  { nome: 'MATEMÁTICA', exameFinal: '4,10', mediaFinal: '5,50' },
                  { nome: 'QUÍMICA', exameFinal: '4,00', mediaFinal: '4,50' },
                ],
              },
            },
          ],
        },
      ],
    })

    assert.equal(rowsExame[0].notasPorDisciplina.mat.isAbaixoCorte, false)
    assert.equal(rowsExame[0].notasPorDisciplina.qui.isAbaixoCorte, true)
    assert.equal(rowsExame[0].qtdAbaixoCorte, 1)
  })
})

function resolveVinculoTurmaCheck(aluno, turma, anoStr, turmasYearMap, turmasNameMap) {
  return resolveVinculoAlunoTurma({ aluno, turma, anoStr, turmasYearMap, turmasNameMap })
}

import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMediaAnualPdfData } from '../lib/server/boletimPdfExtractor.ts'
import {
  extractResultadoFromBoletim,
  isBoletimMediaAnual,
  resolveDisciplinaMediaAnualImportada,
  resolveResultadoBoletim,
} from '../lib/notasEngine.ts'
import { avaliarAlunosParaComunicacao } from '../lib/notasWhatsapp.ts'

function pdfText(x, y, str, w = 12) {
  return { x, y, w, R: [{ T: encodeURIComponent(str) }] }
}

test('Importação de Média Anual - Extração PDF e Exibição Direta (sem soma/cálculo)', async (t) => {
  await t.test('1. Extrai todos os campos anuais corretamente do layout SAE+C sem calcular nem misturar faltas', () => {
    // Colunas baseadas na imagem oficial do Boletim de Média Anual
    const mockPdfData = {
      Pages: [
        {
          Texts: [
            pdfText(10, 2, 'BOLETIM DE AVALIAÇÃO ESCOLAR'),
            pdfText(5, 3, 'Curso: 899 - 1º/EM/26 - 1ª SÉRIE - ENSINO MÉDIO - Média Anual - Ano: 2026 - Turno: Matutino'),
            pdfText(2, 4, 'Nº de Chamada: 25 - Código: 5314 Aluno(a): João Pedro Bittencourt Fernandes'),
            // Cabeçalho principal (y=6)
            pdfText(1, 6, 'Componentes Curriculares'),
            pdfText(14, 6, '1º Bimestre'),
            pdfText(18, 6, '2º Bimestre'),
            pdfText(21.5, 6, 'MS1'),
            pdfText(23.5, 6, 'RS1'),
            pdfText(25.5, 6, 'MSF1'),
            pdfText(28, 6, '3º Bimestre'),
            pdfText(32, 6, '4º Bimestre'),
            pdfText(35.5, 6, 'MS2'),
            pdfText(37.5, 6, 'RS2'),
            pdfText(39.5, 6, 'MSF2'),
            pdfText(42, 6, 'Média'),
            pdfText(44.5, 6, 'Exame'),
            pdfText(47, 6, 'Ex.Final'),
            pdfText(49.5, 6, 'Falta'),
            pdfText(52, 6, 'Média'),
            // Subcabeçalho (y=6.8)
            pdfText(13.5, 6.8, 'Nota'),
            pdfText(15.5, 6.8, 'Falta'),
            pdfText(17.5, 6.8, 'Nota'),
            pdfText(19.5, 6.8, 'Falta'),
            pdfText(27.5, 6.8, 'Nota'),
            pdfText(29.5, 6.8, 'Falta'),
            pdfText(31.5, 6.8, 'Nota'),
            pdfText(33.5, 6.8, 'Falta'),
            pdfText(42, 6.8, 'Anual'),
            pdfText(44.5, 6.8, 'Final'),
            pdfText(49.5, 6.8, 'Anual'),
            pdfText(52, 6.8, 'Final'),
            // Linha 1: MATEMÁTICA (y=8)
            pdfText(1, 8, 'MATEMÁTICA', 80),
            pdfText(13.5, 8, '6,00*'),
            pdfText(15.5, 8, '2'),
            pdfText(17.5, 8, '7,00'),
            pdfText(19.5, 8, '2'),
            pdfText(21.5, 8, '6,50*'),
            pdfText(23.5, 8, '5,25'),
            pdfText(25.5, 8, '6,50'),
            pdfText(27.5, 8, '8,00'),
            pdfText(29.5, 8, '0'),
            pdfText(31.5, 8, '7,50'),
            pdfText(33.5, 8, '0'),
            pdfText(35.5, 8, '7,50'),
            pdfText(37.5, 8, '---'),
            pdfText(39.5, 8, '7,50'),
            pdfText(42, 8, '7,00'),
            pdfText(44.5, 8, '---*'),
            pdfText(47, 8, '---*'),
            pdfText(49.5, 8, '4'),
            pdfText(52, 8, '7,00'),
            // Linha 2: FÍSICA (y=9)
            pdfText(1, 9, 'FÍSICA', 60),
            pdfText(13.5, 9, '5,00*'),
            pdfText(15.5, 9, '0'),
            pdfText(17.5, 9, '5,00*'),
            pdfText(19.5, 9, '0'),
            pdfText(21.5, 9, '5,00'),
            pdfText(23.5, 9, '6,00'),
            pdfText(25.5, 9, '5,50'),
            pdfText(27.5, 9, '6,50*'),
            pdfText(29.5, 9, '0'),
            pdfText(31.5, 9, '6,00*'),
            pdfText(33.5, 9, '0'),
            pdfText(35.5, 9, '6,00*'),
            pdfText(37.5, 9, '7,00'),
            pdfText(39.5, 9, '6,50'),
            pdfText(42, 9, '6,00*'),
            pdfText(44.5, 9, '---*'),
            pdfText(47, 9, '---*'),
            pdfText(49.5, 9, '0'),
            pdfText(52, 9, '6,00*'),
            // Linha 3: Nome quebrado em 2 linhas + Disp. (y=10 e y=10.5)
            pdfText(1, 10, 'UNIDADE CURRICULAR LÍNGUA', 120),
            pdfText(13.5, 10, '8,50'),
            pdfText(15.5, 10, '0'),
            pdfText(17.5, 10, '9,00'),
            pdfText(19.5, 10, '0'),
            pdfText(21.5, 10, '8,50'),
            pdfText(23.5, 10, '---'),
            pdfText(25.5, 10, '8,50'),
            pdfText(27.5, 10, 'Disp.'),
            pdfText(29.5, 10, '0'),
            pdfText(31.5, 10, 'Disp.'),
            pdfText(33.5, 10, '0'),
            pdfText(35.5, 10, 'Disp.'),
            pdfText(37.5, 10, '---'),
            pdfText(39.5, 10, 'Disp.'),
            pdfText(42, 10, '8,50'),
            pdfText(44.5, 10, '---*'),
            pdfText(47, 10, '---*'),
            pdfText(49.5, 10, '0'),
            pdfText(52, 10, '8,50'),
            pdfText(1, 10.5, 'PORTUGUESA', 80),
          ],
        },
      ],
    }

    const result = parseMediaAnualPdfData(mockPdfData)
    assert.equal(result.length, 1)
    assert.equal(result[0].codigo, '5314')
    assert.equal(result[0].nomeArquivo, 'João Pedro Bittencourt Fernandes')
    assert.equal(result[0].tipo, 'media_anual')
    assert.equal(result[0].bimestre, 'Média Anual')
    assert.equal(result[0].ano, 2026)
    assert.equal(result[0].disciplinas.length, 3)

    const mat = result[0].disciplinas[0]
    assert.equal(mat.nome, 'MATEMÁTICA')
    assert.equal(mat.bim1, '6,00')
    assert.equal(mat.bim2, '7,00')
    assert.equal(mat.ms1, '6,50')
    assert.equal(mat.rs1, '5,25')
    assert.equal(mat.mf1, '6,50')
    assert.equal(mat.bim3, '8,00')
    assert.equal(mat.bim4, '7,50')
    assert.equal(mat.ms2, '7,50')
    assert.equal(mat.rf2, '---')
    assert.equal(mat.mf2, '7,50')
    assert.equal(mat.mediaFinal, '7,00')

    const fis = result[0].disciplinas[1]
    assert.equal(fis.nome, 'FÍSICA')
    assert.equal(fis.bim1, '5,00')
    assert.equal(fis.bim2, '5,00')
    assert.equal(fis.ms1, '5,00')
    assert.equal(fis.rs1, '6,00')
    assert.equal(fis.mf1, '5,50')
    assert.equal(fis.bim3, '6,50')
    assert.equal(fis.bim4, '6,00')
    assert.equal(fis.ms2, '6,00')
    assert.equal(fis.rf2, '7,00')
    assert.equal(fis.mf2, '6,50')
    assert.equal(fis.mediaFinal, '6,00')

    const uc = result[0].disciplinas[2]
    assert.equal(uc.nome, 'UNIDADE CURRICULAR LÍNGUA PORTUGUESA')
    assert.equal(uc.bim3, 'Disp.')
    assert.equal(uc.mf2, 'Disp.')
    assert.equal(uc.mediaFinal, '8,50')
  })

  await t.test('1b. Extrai Média Final mesmo quando "Média" e "Final" estão em linhas Y diferentes de MS1 e Nota/Falta', () => {
    const splitHeaderPdf = {
      Pages: [
        {
          Texts: [
            pdfText(5, 2, 'BOLETIM DE AVALIAÇÃO ESCOLAR'),
            pdfText(2, 3, 'Código: 5314 Aluno(a): João Pedro Bittencourt Fernandes'),
            // Linha superior do cabeçalho (y=5.5): "Média", "Exame", "Falta", "Média"
            pdfText(42, 5.5, 'Média'),
            pdfText(44.5, 5.5, 'Exame'),
            pdfText(49.5, 5.5, 'Falta'),
            pdfText(52, 5.5, 'Média'),
            // Linha central do cabeçalho (y=6.0): MS1..Ex.Final
            pdfText(14, 6.0, '1º Bimestre'),
            pdfText(18, 6.0, '2º Bimestre'),
            pdfText(21.5, 6.0, 'MS1'),
            pdfText(23.5, 6.0, 'RS1'),
            pdfText(25.5, 6.0, 'MSF1'),
            pdfText(28, 6.0, '3º Bimestre'),
            pdfText(32, 6.0, '4º Bimestre'),
            pdfText(35.5, 6.0, 'MS2'),
            pdfText(37.5, 6.0, 'RS2'),
            pdfText(39.5, 6.0, 'MSF2'),
            pdfText(47, 6.0, 'Ex.Final'),
            // Linha intermediária (y=6.35): "Anual", "Final", "Anual", "Final"
            pdfText(42, 6.35, 'Anual'),
            pdfText(44.5, 6.35, 'Final'),
            pdfText(49.5, 6.35, 'Anual'),
            pdfText(52, 6.35, 'Final'),
            // Sublinha Nota/Falta (y=6.8)
            pdfText(13.5, 6.8, 'Nota'),
            pdfText(15.5, 6.8, 'Falta'),
            pdfText(17.5, 6.8, 'Nota'),
            pdfText(19.5, 6.8, 'Falta'),
            pdfText(27.5, 6.8, 'Nota'),
            pdfText(29.5, 6.8, 'Falta'),
            pdfText(31.5, 6.8, 'Nota'),
            pdfText(33.5, 6.8, 'Falta'),
            // Linha de dados (y=8.0)
            pdfText(1, 8.0, 'MATEMÁTICA', 80),
            pdfText(13.5, 8.0, '6,00*'),
            pdfText(15.5, 8.0, '2'),
            pdfText(17.5, 8.0, '7,00'),
            pdfText(19.5, 8.0, '2'),
            pdfText(21.5, 8.0, '6,50*'),
            pdfText(23.5, 8.0, '5,25'),
            pdfText(25.5, 8.0, '6,50'),
            pdfText(27.5, 8.0, '8,00'),
            pdfText(29.5, 8.0, '0'),
            pdfText(31.5, 8.0, '7,50'),
            pdfText(33.5, 8.0, '0'),
            pdfText(35.5, 8.0, '7,50'),
            pdfText(37.5, 8.0, '---'),
            pdfText(39.5, 8.0, '7,50'),
            pdfText(42, 8.0, '7,00'),
            pdfText(44.5, 8.0, '---*'),
            pdfText(47, 8.0, '---*'),
            pdfText(49.5, 8.0, '4'),
            pdfText(52, 8.0, '7,00'),
          ],
        },
      ],
    }

    const res = parseMediaAnualPdfData(splitHeaderPdf)
    assert.equal(res.length, 1)
    assert.equal(res[0].disciplinas.length, 1)
    assert.equal(res[0].disciplinas[0].mediaFinal, '7,00')
    assert.equal(res[0].disciplinas[0].mf2, '7,50')
  })

  await t.test('2. resolveDisciplinaMediaAnualImportada preserva valores sem calcular ou arredondar', () => {
    const fisica = resolveDisciplinaMediaAnualImportada({
      nome: 'FÍSICA',
      bim1: '5,00*',
      bim2: '5,00',
      ms1: '5,00',
      rs1: '6,00',
      mf1: '5,50',
      bim3: '6,50*',
      bim4: '6,00*',
      ms2: '6,00*',
      rf2: '7,00',
      mf2: '6,50',
      mediaFinal: '6,00*',
    })
    assert.equal(fisica.mediaFinalDisplay, '6,00')
    assert.equal(fisica.mediaFNum, 6.0)
    assert.equal(fisica.isPassed, false)
    assert.equal(fisica.isDispensado, false)

    const dez = resolveDisciplinaMediaAnualImportada({
      nome: 'UNIDADE CURRICULAR MATEMÁTICA',
      bim1: 'Disp.',
      bim2: 'Disp.',
      ms1: 'Disp.',
      rs1: '---',
      mf1: 'Disp.',
      bim3: '8,50',
      bim4: '8,50',
      ms2: '8,50',
      rf2: '---',
      mf2: '17,00',
      mediaFinal: 'Dez',
    })
    assert.equal(dez.mediaFinalDisplay, 'Dez')
    assert.equal(dez.mediaFNum, 10)
    assert.equal(dez.isPassed, true)
    assert.equal(dez.mf2, '17,00')
  })

  await t.test('3. isBoletimMediaAnual distingue Média Anual de boletins bimestrais', () => {
    assert.equal(isBoletimMediaAnual({ bimestre: 'Média Anual', dados: { tipo: 'media_anual' } }), true)
    assert.equal(isBoletimMediaAnual({ bimestre: '4º Bimestre', dados: { bimestre: '4º Bimestre' } }), false)
  })

  await t.test('4. Comunicação WhatsApp em Média Anual não soma bimestres e usa apenas o envio de Média Anual', () => {
    const turmas = [{ id: 'T1', nome: '1ª SÉRIE - ENSINO MÉDIO', ano: 2026, dados: { segmento: 'EM' } }]
    const alunos = [{ id: '10', nome: 'João Pedro', matricula: '5314', turma: 'T1', telefone_responsavel: '67999998888' }]

    // Apenas bimestres lançados (sem envio de Média Anual) -> não deve somar nada
    const somenteBimestres = [
      {
        id: 'B1',
        aluno_id: '10',
        turma_id: 'T1',
        bimestre: '1º Bimestre',
        dados: { ano: 2026, bimestre: '1º Bimestre', disciplinas: [{ nome: 'FÍSICA', mediaF: '5,00', mediaG: '5,00' }] },
      },
      {
        id: 'B2',
        aluno_id: '10',
        turma_id: 'T1',
        bimestre: '2º Bimestre',
        dados: { ano: 2026, bimestre: '2º Bimestre', disciplinas: [{ nome: 'FÍSICA', mediaF: '5,00', mediaG: '5,00' }] },
      },
    ]

    const semAnual = avaliarAlunosParaComunicacao({
      alunos,
      boletins: somenteBimestres,
      turmas,
      anoLetivo: 2026,
      periodo: 'media_anual',
      notaMinimaFaixa: 0,
      notaMaximaCorte: 7.0,
    })
    assert.equal(semAnual.length, 0)

    // Com envio de Média Anual lançado -> usa exclusivamente os dados do envio anual
    const comAnual = [
      ...somenteBimestres,
      {
        id: 'MA1',
        aluno_id: '10',
        turma_id: 'T1',
        bimestre: 'Média Anual',
        dados: {
          tipo: 'media_anual',
          ano: 2026,
          bimestre: 'Média Anual',
          disciplinas: [
            { nome: 'MATEMÁTICA', bim1: '6,00', bim2: '7,00', ms1: '6,50', rs1: '5,25', mf1: '6,50', bim3: '8,00', bim4: '7,50', ms2: '7,50', rf2: '---', mf2: '7,50', mediaFinal: '7,00' },
            { nome: 'FÍSICA', bim1: '5,00', bim2: '5,00', ms1: '5,00', rs1: '6,00', mf1: '5,50', bim3: '6,50', bim4: '6,00', ms2: '6,00', rf2: '7,00', mf2: '6,50', mediaFinal: '6,00' },
          ],
        },
      },
    ]

    const comEnvio = avaliarAlunosParaComunicacao({
      alunos,
      boletins: comAnual,
      turmas,
      anoLetivo: 2026,
      periodo: 'media_anual',
      notaMinimaFaixa: 0,
      notaMaximaCorte: 7.0,
    })
    assert.equal(comEnvio.length, 1)
    assert.equal(comEnvio[0].disciplinasAlerta.length, 1)
    assert.equal(comEnvio[0].disciplinasAlerta[0].nome, 'FÍSICA')
    assert.equal(comEnvio[0].disciplinasAlerta[0].notaFormatada, '6,00')
    assert.equal(comEnvio[0].disciplinasAlerta[0].notaNum, 6.0)
  })

  await t.test('5. Extrai "Resultado: Aprovado(a) P.P." do PDF de Média Anual sem misturar com disciplinas', () => {
    const pdfComResultado = {
      Pages: [
        {
          Texts: [
            pdfText(10, 2, 'BOLETIM DE AVALIAÇÃO ESCOLAR'),
            pdfText(5, 3, 'Curso: 899 - 1°/EM/26 - 1ª SÉRIE - ENSINO MÉDIO - Média Final - Ano: 2026 - Turno: Matutino'),
            pdfText(2, 4, 'N° de Chamada: 0 - Código: 5420 Aluno(a): Felipe Buainain Balbuena Filho'),
            pdfText(1, 6, 'Componentes Curriculares'),
            pdfText(14, 6, '1° Bimestre'),
            pdfText(18, 6, '2° Bimestre'),
            pdfText(21.5, 6, 'MS1'),
            pdfText(23.5, 6, 'RS1'),
            pdfText(25.5, 6, 'MSF1'),
            pdfText(28, 6, '3° Bimestre'),
            pdfText(32, 6, '4° Bimestre'),
            pdfText(35.5, 6, 'MS2'),
            pdfText(37.5, 6, 'RS2'),
            pdfText(39.5, 6, 'MSF2'),
            pdfText(42, 6, 'Média Anual'),
            pdfText(46, 6, 'Exame Final'),
            pdfText(49.5, 6, 'Falta Anual'),
            pdfText(52, 6, 'Média Final'),
            pdfText(13.5, 6.8, 'Nota'),
            pdfText(15.5, 6.8, 'Falta'),
            pdfText(17.5, 6.8, 'Nota'),
            pdfText(19.5, 6.8, 'Falta'),
            pdfText(27.5, 6.8, 'Nota'),
            pdfText(29.5, 6.8, 'Falta'),
            pdfText(31.5, 6.8, 'Nota'),
            pdfText(33.5, 6.8, 'Falta'),
            // Linha 1: MATEMÁTICA
            pdfText(1, 8, 'MATEMÁTICA', 80),
            pdfText(13.5, 8, '4,50*'),
            pdfText(15.5, 8, '0'),
            pdfText(17.5, 8, '5,00*'),
            pdfText(19.5, 8, '0'),
            pdfText(21.5, 8, '4,50*'),
            pdfText(23.5, 8, '---'),
            pdfText(25.5, 8, '4,50'),
            pdfText(27.5, 8, '4,50*'),
            pdfText(29.5, 8, '0'),
            pdfText(31.5, 8, '9,00'),
            pdfText(33.5, 8, '0'),
            pdfText(35.5, 8, '6,50*'),
            pdfText(37.5, 8, 'Dez'),
            pdfText(39.5, 8, '8,50'),
            pdfText(42, 8, '6,50*'),
            pdfText(46, 8, '---*'),
            pdfText(49.5, 8, '0'),
            pdfText(52, 8, '6,50*'),
            // Linha de Resultado no rodapé (tokens separados na mesma linha Y)
            pdfText(1, 10, 'Resultado:', 40),
            pdfText(4.5, 10, 'Aprovado(a) P.P.', 70),
            pdfText(1, 11, '"A educação é a arma mais poderosa que você pode usar para mudar o mundo." — Nelson Mandela', 200),
          ],
        },
      ],
    }

    const res = parseMediaAnualPdfData(pdfComResultado)
    assert.equal(res.length, 1)
    assert.equal(res[0].codigo, '5420')
    assert.equal(res[0].nomeArquivo, 'Felipe Buainain Balbuena Filho')
    assert.equal(res[0].resultado, 'Aprovado(a) P.P.')
    assert.equal(res[0].disciplinas.length, 1)
    assert.equal(res[0].disciplinas[0].nome, 'MATEMÁTICA')
    assert.equal(res[0].disciplinas[0].mediaFinal, '6,50')
  })

  await t.test('6. resolveResultadoBoletim classifica status e extrai de boletins com dados em JSON/string', () => {
    const pp = resolveResultadoBoletim({
      dados: JSON.stringify({ tipo: 'media_anual', resultado: 'Aprovado(a) P.P.' }),
    })
    assert.ok(pp)
    assert.equal(pp.label, 'Aprovado(a) P.P.')
    assert.equal(pp.status, 'aprovado_pp')
    assert.equal(pp.hint, 'Progressão Parcial')

    const apr = resolveResultadoBoletim('Resultado: Aprovado(a)')
    assert.ok(apr)
    assert.equal(apr.label, 'Aprovado(a)')
    assert.equal(apr.status, 'aprovado')

    const rep = resolveResultadoBoletim({ resultado: 'Reprovado(a)' })
    assert.ok(rep)
    assert.equal(rep.status, 'reprovado')

    const ex = resolveResultadoBoletim({ resultado: 'Exame Final' })
    assert.ok(ex)
    assert.equal(ex.status, 'exame')

    const rec = resolveResultadoBoletim({ resultado: 'Recuperação' })
    assert.ok(rec)
    assert.equal(rec.label, 'Recuperação')
    assert.equal(rec.status, 'recuperacao')
    assert.equal(rec.hint, 'Em Recuperação')

    assert.equal(extractResultadoFromBoletim({ resultado: '---' }), null)
    assert.equal(resolveResultadoBoletim({ dados: {} }), null)
  })
})

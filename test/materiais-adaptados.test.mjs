import test from 'node:test'
import assert from 'node:assert/strict'
import PizZip from 'pizzip'

import { generatePedagogicalSvg, svgToDataUrl } from '../lib/materiais-adaptados/svgPedagogicalLibrary.ts'
import { sanitizePerfilParaIA } from '../lib/materiais-adaptados/aiService.ts'
import { buildEditableDocxBuffer } from '../lib/materiais-adaptados/docxExporter.ts'
import { classifyStaffTier, canReviewOrApprove, canViewAiCosts } from '../lib/materiais-adaptados/permissions.ts'
import { DEFAULT_CONFIG_VISUAL_BY_LEVEL, MaterialGeradoIASchema } from '../types/materiais-adaptados.ts'

test('LGPD: sanitizePerfilParaIA remove dados identificáveis e preserva indicadores pedagógicos', () => {
  const input = {
    id_aluno: 'aluno-123',
    nome_aluno: 'João da Silva',
    cpf: '123.456.789-00',
    laudo_medico: 'CID F84.0 completo',
    codigo_anonimo: 'EST-999',
    condicoes: ['TEA'],
    nivel_aprendizagem: 'em_desenvolvimento',
    capacidade_leitura: 'frases_curtas',
    capacidade_escrita: 'com_apoio',
    capacidade_interpretacao: 'concreta_visual',
    raciocinio_matematico: 'operacoes_guiadas',
    coordenacao_motora: 'adequada',
    nivel_autonomia: 'parcial',
    interesses: 'astronomia',
    dificuldades_especificas: 'enunciados longos',
    recomendacoes_pedagogicas: 'usar apoio visual',
    observacoes_adicionais: 'sensível a ruído',
  }

  const sanitized = sanitizePerfilParaIA(input)
  const serialized = JSON.stringify(sanitized)
  assert.equal(serialized.includes('João da Silva'), false)
  assert.equal(serialized.includes('123.456.789-00'), false)
  assert.equal(serialized.includes('CID F84.0'), false)
  assert.equal(sanitized.codigoReferencia, 'EST-999')
  assert.equal(sanitized.interesses, 'astronomia')
})

test('SVG Pedagógico: gera vetores válidos para cenários da Educação Infantil ao Ensino Médio', () => {
  const scenarios = [
    { categoria: 'formas_geometricas', parametros: { formas: ['circulo', 'quadrado', 'triangulo'] } },
    { categoria: 'pontilhado', parametros: { texto: 'A B C' } },
    { categoria: 'frutas', parametros: { grupos: 3, itensPorGrupo: 4, item: 'maca' } },
    { categoria: 'fracoes', parametros: { numerador: 3, denominador: 4 } },
    { categoria: 'reta_numerica', parametros: { inicio: 0, fim: 10, passo: 1, destaque: 7 } },
    { categoria: 'relogio', parametros: { hora: 3, minuto: 30 } },
    { categoria: 'material_dourado', parametros: { centenas: 1, dezenas: 2, unidades: 4 } },
    { categoria: 'labirinto', parametros: {} },
    { categoria: 'grafico', parametros: { dados: [{ label: 'A', valor: 5 }, { label: 'B', valor: 8 }] } },
  ]

  for (const s of scenarios) {
    const svg = generatePedagogicalSvg({ categoria: s.categoria, parametros: s.parametros })
    assert.ok(svg.startsWith('<svg'), `SVG inválido para ${s.categoria}`)
    assert.ok(svg.includes('</svg>'), `SVG não fechado para ${s.categoria}`)
    const dataUrl = svgToDataUrl(svg)
    assert.ok(dataUrl.startsWith('data:image/svg+xml;base64,'))
  }
})

test('DOCX Export: gera arquivo OOXML válido com versão do aluno e do professor separadas', () => {
  const conteudo = {
    titulo: 'Aprendendo a Multiplicar',
    subtitulo: 'Atividade de Matemática — 3º Ano',
    instrucoesGerais: 'Conte os grupos com atenção.',
    paginas: [{ id: 'pag-1', numero: 1, titulo: 'Página 1', ehCapa: false }],
    questoes: [
      {
        id: 'q-1',
        paginaId: 'pag-1',
        ordem: 0,
        tipoQuestao: 'matematica_visual',
        enunciado: 'Conte as maçãs nos 3 grupos.',
        espacoResposta: { tipo: 'linhas', linhas: 2, alturaPx: 56 },
        figuras: [],
        dificuldade: 'leve',
        respostaEsperada: '3 x 4 = 12',
      },
    ],
  }

  const gabarito = {
    respostasCompletas: [{ numeroQuestao: 1, questaoId: 'q-1', respostaCorreta: '12', explicacao: '3 grupos de 4' }],
    objetivosPorAtividade: [{ numeroQuestao: 1, objetivo: 'Multiplicação como adição de parcelas iguais' }],
    habilidadesTrabalhadas: ['EF03MA07'],
    orientacoesAplicacao: 'Permitir contagem concreta.',
    sugestoesMediacao: 'Destacar os 3 grupos.',
    criteriosAvaliacao: 'Compreensão do agrupamento.',
    recursosComplementares: 'Material dourado.',
    acompanhamentoEvolucao: 'Registrar autonomia.',
  }

  const alunoBuf = buildEditableDocxBuffer({
    titulo: 'Aprendendo a Multiplicar',
    disciplina: 'Matemática',
    serie: '3º Ano EF',
    conteudo,
    configVisual: DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_2_moderado,
    gabarito,
    versaoDestino: 'aluno',
  })

  const profBuf = buildEditableDocxBuffer({
    titulo: 'Aprendendo a Multiplicar',
    disciplina: 'Matemática',
    serie: '3º Ano EF',
    conteudo,
    configVisual: DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_2_moderado,
    gabarito,
    versaoDestino: 'professor',
  })

  const zipAluno = new PizZip(alunoBuf)
  const docAlunoXml = zipAluno.file('word/document.xml').asText()
  assert.ok(docAlunoXml.includes('Aprendendo a Multiplicar'))
  assert.equal(docAlunoXml.includes('USO EXCLUSIVO DO PROFESSOR'), false)

  const zipProf = new PizZip(profBuf)
  const docProfXml = zipProf.file('word/document.xml').asText()
  assert.ok(docProfXml.includes('USO EXCLUSIVO DO PROFESSOR'))
  assert.ok(docProfXml.includes('Permitir contagem concreta.'))
})

test('Permissões: professor não aprova nem vê custos; coordenador aprova; admin vê custos', () => {
  const prof = classifyStaffTier('Professor', 'Professor de Matemática')
  const coord = classifyStaffTier('Coordenação', 'Coordenador Pedagógico')
  const admin = classifyStaffTier('Direção', 'Diretor Geral')

  assert.equal(prof, 'professor')
  assert.equal(canReviewOrApprove(prof), false)
  assert.equal(canViewAiCosts(prof), false)

  assert.equal(coord, 'coordenador')
  assert.equal(canReviewOrApprove(coord), true)
  assert.equal(canViewAiCosts(coord), false)

  assert.equal(admin, 'admin')
  assert.equal(canReviewOrApprove(admin), true)
  assert.equal(canViewAiCosts(admin), true)
})

test('Schema Zod: valida JSON estruturado retornado pela IA', () => {
  const sample = {
    titulo: 'Interpretação de Texto — Ensino Médio',
    questoes: [
      {
        tipoQuestao: 'multipla_escolha',
        enunciado: 'Leia o trecho e identifique a tese central do autor.',
        alternativas: [
          { letra: 'A', texto: 'A preservação digital depende de políticas públicas.', correta: true },
          { letra: 'B', texto: 'A tecnologia dispensa mediação humana.', correta: false },
        ],
        respostaEsperada: 'Alternativa A',
      },
    ],
    gabaritoOrientacoes: {
      orientacoesAplicacao: 'Leitura em voz alta opcional.',
      sugestoesMediacao: 'Grifar palavras-chave.',
      criteriosAvaliacao: 'Identificação da ideia principal.',
      recursosComplementares: 'Texto impresso em fonte 16pt.',
      acompanhamentoEvolucao: 'Observar redução de apoio nas próximas atividades.',
      habilidadesTrabalhadas: ['EM13LP01'],
    },
  }
  const parsed = MaterialGeradoIASchema.parse(sample)
  assert.equal(parsed.questoes.length, 1)
})

test('Livro Didático: suporta bloco explicacao com pontosChave e exemploResolvido no schema e no DOCX', () => {
  const sampleLivro = {
    titulo: 'Frações no Dia a Dia',
    disciplinaDetectada: 'Matemática',
    serieDetectada: '5º Ano EF',
    conteudoDetectado: 'Frações equivalentes',
    questoes: [
      {
        tipoQuestao: 'explicacao',
        enunciado: 'O que é uma fração?',
        pontosChave: ['O numerador fica em cima.', 'O denominador fica embaixo.'],
        exemploResolvido: 'Dividir 1 pizza em 4 fatias iguais e pegar 1 fatia = 1/4.',
        respostaEsperada: 'Bloco explicativo',
      },
      {
        tipoQuestao: 'multipla_escolha',
        enunciado: 'Qual fração representa metade?',
        alternativas: [
          { letra: 'A', texto: '1/2', correta: true },
          { letra: 'B', texto: '1/4', correta: false },
        ],
        respostaEsperada: '1/2',
      },
    ],
    gabaritoOrientacoes: {
      orientacoesAplicacao: 'Ler o quadro explicativo antes dos exercícios.',
      sugestoesMediacao: 'Usar desenho de pizza.',
      criteriosAvaliacao: 'Identificação de numerador e denominador.',
      recursosComplementares: 'Figuras SVG de frações.',
      acompanhamentoEvolucao: 'Registrar compreensão.',
      habilidadesTrabalhadas: ['EF05MA03'],
    },
  }

  const parsed = MaterialGeradoIASchema.parse(sampleLivro)
  assert.equal(parsed.disciplinaDetectada, 'Matemática')
  assert.equal(parsed.questoes[0].pontosChave?.length, 2)

  const docxBuf = buildEditableDocxBuffer({
    titulo: parsed.titulo,
    disciplina: 'Matemática',
    serie: '5º Ano EF',
    conteudo: {
      titulo: parsed.titulo,
      paginas: [{ id: 'pag-1', numero: 1, ehCapa: false }],
      questoes: [
        {
          id: 'q-exp',
          paginaId: 'pag-1',
          ordem: 0,
          tipoQuestao: 'explicacao',
          enunciado: 'O que é uma fração?',
          pontosChave: ['O numerador fica em cima.', 'O denominador fica embaixo.'],
          exemploResolvido: '1 fatia de 4 = 1/4.',
          espacoResposta: { tipo: 'sem_espaco', linhas: 0, alturaPx: 0 },
          figuras: [],
          dificuldade: 'leve',
          respostaEsperada: '',
        },
        {
          id: 'q-1',
          paginaId: 'pag-1',
          ordem: 1,
          tipoQuestao: 'multipla_escolha',
          enunciado: 'Qual fração representa metade?',
          espacoResposta: { tipo: 'sem_espaco', linhas: 0, alturaPx: 0 },
          figuras: [],
          dificuldade: 'leve',
          respostaEsperada: '1/2',
        },
      ],
    },
    configVisual: DEFAULT_CONFIG_VISUAL_BY_LEVEL.nivel_2_moderado,
    versaoDestino: 'aluno',
  })

  const zip = new PizZip(docxBuf)
  const xml = zip.file('word/document.xml').asText()
  assert.ok(xml.includes('O numerador fica em cima.'))
  assert.ok(xml.includes('1. Qual fração representa metade?'))
})

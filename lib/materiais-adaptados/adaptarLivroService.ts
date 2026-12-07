import { GoogleGenAI } from '@google/genai'
import {
  CategoriaFigura,
  ConfigVisualMaterial,
  ConteudoEstruturadoMaterial,
  FiguraPedagogica,
  GabaritoOrientacoes,
  MaterialGeradoIASchema,
  NivelAdaptacao,
  PerfilPedagogicoInput,
  QuestaoAdaptada,
  TipoQuestao,
} from '@/types/materiais-adaptados'
import {
  PRIMARY_TEXT_MODEL,
  generatePedagogicalImageOrSvg,
  sanitizePerfilParaIA,
} from './aiService'

export interface PaginaLivroInput {
  nome: string
  base64: string
  mimeType: string
}

export interface OpcoesAdaptacaoLivro {
  incluirExplicacaoDidatica: boolean
  simplificarEnunciados: boolean
  dividirEmEtapas: boolean
  inserirApoioVisual: boolean
  converterFormatosAcessiveis: boolean
  formatosPreferidos: TipoQuestao[]
  reduzirQuantidadeQuestoes: boolean
  quantidadeMaximaQuestoes?: number
  espacoAmpliadoResposta: boolean
  gerarGabaritoProfessor: boolean
  allowAiImages?: boolean
}

export async function adaptarPaginasLivroComIA(params: {
  paginasLivro: PaginaLivroInput[]
  opcoes: OpcoesAdaptacaoLivro
  disciplina?: string
  serie?: string
  segmento?: string
  nivelAdaptacao: NivelAdaptacao
  perfilPedagogico?: PerfilPedagogicoInput | null
  observacoesProfessor?: string
  configVisual: ConfigVisualMaterial
  signal?: AbortSignal
}): Promise<{
  conteudoEstruturado: ConteudoEstruturadoMaterial
  gabarito: GabaritoOrientacoes
  disciplinaDetectada: string
  serieDetectada: string
  conteudoDetectado: string
  tokensEntrada: number
  tokensSaida: number
  duracaoMs: number
}> {
  const start = Date.now()
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada no servidor.')

  if (!params.paginasLivro || params.paginasLivro.length === 0) {
    throw new Error('Envie pelo menos uma foto de página do livro.')
  }

  if (params.signal?.aborted) {
    throw new Error('Geração cancelada pelo usuário.')
  }

  const ai = new GoogleGenAI({ apiKey })
  const perfilAnon = sanitizePerfilParaIA(params.perfilPedagogico)

  const systemInstruction = `Você é um especialista em Educação Inclusiva, Psicopedagogia e Adaptação Curricular (BNCC).
O professor enviou ${params.paginasLivro.length} foto(s) de páginas de um livro didático comum.
Sua missão é ler integralmente o conteúdo visual e textual dessas páginas e produzir um MATERIAL PEDAGÓGICO ADAPTADO, DIDÁTICO e PRONTO PARA IMPRESSÃO em JSON estruturado.

INSTRUÇÕES OBRIGATÓRIAS:
1. Analise TODAS as imagens na ordem enviada (Página 1, Página 2, etc.). Identifique o tema central, explicações teóricas, exemplos e exercícios.
2. ${
    params.opcoes.incluirExplicacaoDidatica
      ? 'INCLUA 1 ou 2 blocos iniciais com tipoQuestao="explicacao" resumindo a teoria do livro de forma clara, didática, visual e acessível (use "pontosChave" com 3-5 tópicos curtos e "exemploResolvido" com um passo a passo simples).'
      : 'Foque diretamente nas atividades/exercícios adaptados das páginas enviadas.'
  }
3. ${
    params.opcoes.simplificarEnunciados
      ? 'Simplifique todos os enunciados: frases curtas, diretas, sem ambiguidades e com comando claro ("comandoCurto").'
      : 'Preserve a estrutura dos enunciados tornando a leitura mais organizada.'
  }
4. ${
    params.opcoes.dividirEmEtapas
      ? 'Divida problemas complexos em etapas sequenciais na propriedade "etapas" (Passo 1, Passo 2...).'
      : ''
  }
5. ${
    params.opcoes.converterFormatosAcessiveis && params.opcoes.formatosPreferidos.length > 0
      ? `Converta ou diversifique os exercícios usando preferencialmente estes formatos: ${params.opcoes.formatosPreferidos.join(', ')}.`
      : ''
  }
6. ${
    params.opcoes.reduzirQuantidadeQuestoes
      ? `Selecione e adapte no máximo ${params.opcoes.quantidadeMaximaQuestoes || 5} atividades essenciais (priorizando os objetivos centrais das páginas).`
      : 'Adapte todas as atividades principais presentes nas páginas enviadas.'
  }
7. ${
    params.opcoes.inserirApoioVisual
      ? 'Para cada conceito ou exercício que se beneficie de apoio visual, inclua um item em "figuras" com categoria válida (frutas, quantidades, formas_geometricas, fracoes, reta_numerica, relogio, material_dourado, pontilhado, labirinto, sequencia_visual, grafico, tabuada, ilustrativa) e "parametrosSvg" precisos.'
      : ''
  }
8. NUNCA infantilize adolescentes ou jovens do Ensino Fundamental II / Médio. NUNCA use emojis.
9. Mantenha rigor matemático/conceitual e coerência absoluta entre enunciados, figuras e gabarito.`

  const contextSummary = {
    disciplinaInformada: params.disciplina || 'Detectar automaticamente pelas páginas',
    serieInformada: params.serie || 'Detectar automaticamente pelas páginas',
    segmento: params.segmento || 'Detectar automaticamente',
    nivelAdaptacao: params.nivelAdaptacao,
    observacoesProfessor: params.observacoesProfessor || '',
    perfilPedagogicoAnonimizado: perfilAnon,
  }

  const multimodalInput: any[] = [
    {
      type: 'text',
      text: `Contexto e preferências do professor:\n${JSON.stringify(contextSummary, null, 2)}\n\nLeia as ${params.paginasLivro.length} página(s) do livro a seguir e gere o material adaptado completo em JSON:`,
    },
    ...params.paginasLivro.map(p => ({
      type: 'image',
      data: p.base64,
      mime_type: p.mimeType,
    })),
  ]

  const interaction = await ai.interactions.create({
    model: PRIMARY_TEXT_MODEL,
    system_instruction: systemInstruction,
    input: multimodalInput,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          titulo: { type: 'string' },
          subtitulo: { type: 'string' },
          disciplinaDetectada: { type: 'string' },
          serieDetectada: { type: 'string' },
          conteudoDetectado: { type: 'string' },
          instrucoesGerais: { type: 'string' },
          questoes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tipoQuestao: { type: 'string' },
                enunciado: { type: 'string' },
                comandoCurto: { type: 'string' },
                pontosChave: { type: 'array', items: { type: 'string' } },
                exemploResolvido: { type: 'string' },
                etapas: { type: 'array', items: { type: 'string' } },
                alternativas: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      letra: { type: 'string' },
                      texto: { type: 'string' },
                      correta: { type: 'boolean' },
                    },
                    required: ['letra', 'texto', 'correta'],
                  },
                },
                colunasLigar: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      esquerda: { type: 'string' },
                      direita: { type: 'string' },
                    },
                    required: ['esquerda', 'direita'],
                  },
                },
                espacoResposta: {
                  type: 'object',
                  properties: {
                    tipo: { type: 'string', enum: ['linhas', 'caixa', 'quadriculado', 'pontilhado', 'sem_espaco'] },
                    linhas: { type: 'integer' },
                    textoPontilhado: { type: 'string' },
                  },
                  required: ['tipo', 'linhas'],
                },
                figuras: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      categoria: { type: 'string' },
                      altText: { type: 'string' },
                      promptIlustracao: { type: 'string' },
                      parametrosSvg: { type: 'object' },
                    },
                    required: ['categoria', 'altText'],
                  },
                },
                dificuldade: { type: 'string', enum: ['leve', 'moderada', 'desafiadora'] },
                objetivoEspecifico: { type: 'string' },
                habilidadeBncc: { type: 'string' },
                respostaEsperada: { type: 'string' },
                explicacaoGabarito: { type: 'string' },
              },
              required: ['tipoQuestao', 'enunciado', 'respostaEsperada'],
            },
          },
          gabaritoOrientacoes: {
            type: 'object',
            properties: {
              orientacoesAplicacao: { type: 'string' },
              sugestoesMediacao: { type: 'string' },
              criteriosAvaliacao: { type: 'string' },
              recursosComplementares: { type: 'string' },
              acompanhamentoEvolucao: { type: 'string' },
              habilidadesTrabalhadas: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'orientacoesAplicacao',
              'sugestoesMediacao',
              'criteriosAvaliacao',
              'recursosComplementares',
              'acompanhamentoEvolucao',
              'habilidadesTrabalhadas',
            ],
          },
        },
        required: ['titulo', 'questoes', 'gabaritoOrientacoes'],
      },
    },
  })

  if (params.signal?.aborted) {
    throw new Error('Geração cancelada pelo usuário.')
  }

  const rawText = String((interaction as any)?.output_text || '').trim()
  const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const validated = MaterialGeradoIASchema.parse(JSON.parse(cleaned))

  const qpp = Math.max(1, params.configVisual.questoesPorPagina || 3)
  const paginas = []
  if (params.configVisual.capaPersonalizada) {
    paginas.push({ id: 'pag-capa', numero: 1, titulo: 'Capa', ehCapa: true })
  }
  const totalContentPages = Math.max(1, Math.ceil(validated.questoes.length / qpp))
  for (let p = 0; p < totalContentPages; p++) {
    paginas.push({
      id: `pag-${p + 1}`,
      numero: paginas.length + 1,
      titulo: `Página ${p + 1}`,
      ehCapa: false,
    })
  }

  const contentPages = paginas.filter(p => !p.ehCapa)
  const questoes: QuestaoAdaptada[] = []

  for (let idx = 0; idx < validated.questoes.length; idx++) {
    const q = validated.questoes[idx]
    const pageIdx = Math.min(contentPages.length - 1, Math.floor(idx / qpp))
    const qId = `q-livro-${idx + 1}-${Math.random().toString(36).slice(2, 6)}`

    const figuras: FiguraPedagogica[] = []
    if (params.opcoes.inserirApoioVisual && Array.isArray(q.figuras)) {
      for (const f of q.figuras.slice(0, 2)) {
        figuras.push(
          await generatePedagogicalImageOrSvg({
            categoria: f.categoria as CategoriaFigura,
            altText: f.altText,
            promptIlustracao: f.promptIlustracao,
            parametrosSvg: f.parametrosSvg,
            configVisual: params.configVisual,
            allowAiImage: Boolean(params.opcoes.allowAiImages),
          })
        )
      }
    }

    const isExplicacao = q.tipoQuestao === 'explicacao'
    const linhasPadrao = isExplicacao
      ? 0
      : params.opcoes.espacoAmpliadoResposta
        ? 5
        : 3
    const linhas = isExplicacao ? 0 : q.espacoResposta?.linhas ?? linhasPadrao

    questoes.push({
      id: qId,
      paginaId: contentPages[pageIdx]?.id,
      ordem: idx,
      tipoQuestao: (q.tipoQuestao as TipoQuestao) || 'discursiva',
      enunciado: q.enunciado,
      comandoCurto: q.comandoCurto,
      pontosChave: q.pontosChave,
      exemploResolvido: q.exemploResolvido || null,
      etapas: q.etapas,
      alternativas: q.alternativas?.map((a, i) => ({
        id: `alt-${qId}-${i}`,
        letra: a.letra || String.fromCharCode(65 + i),
        texto: a.texto,
        correta: a.correta,
      })),
      colunasLigar: q.colunasLigar?.map((c, i) => ({
        id: `col-${qId}-${i}`,
        esquerda: c.esquerda,
        direita: c.direita,
      })),
      espacoResposta: {
        tipo: isExplicacao ? 'sem_espaco' : q.espacoResposta?.tipo || 'linhas',
        linhas,
        alturaPx: Math.max(48, linhas * 28),
        textoPontilhado: q.espacoResposta?.textoPontilhado,
      },
      figuras,
      dificuldade: q.dificuldade || 'moderada',
      objetivoEspecifico: q.objetivoEspecifico,
      habilidadeBncc: q.habilidadeBncc,
      respostaEsperada: q.respostaEsperada,
    })
  }

  let qNumber = 0
  const gabarito: GabaritoOrientacoes = {
    respostasCompletas: questoes
      .map((q, idx) => {
        if (q.tipoQuestao === 'explicacao') return null
        qNumber += 1
        return {
          numeroQuestao: qNumber,
          questaoId: q.id,
          respostaCorreta: q.respostaEsperada,
          explicacao: validated.questoes[idx]?.explicacaoGabarito || q.respostaEsperada,
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null),
    objetivosPorAtividade: questoes.map((q, idx) => ({
      numeroQuestao: idx + 1,
      objetivo: q.objetivoEspecifico || 'Compreender e aplicar o conteúdo da página do livro.',
    })),
    habilidadesTrabalhadas: validated.gabaritoOrientacoes.habilidadesTrabalhadas,
    orientacoesAplicacao: validated.gabaritoOrientacoes.orientacoesAplicacao,
    sugestoesMediacao: validated.gabaritoOrientacoes.sugestoesMediacao,
    criteriosAvaliacao: validated.gabaritoOrientacoes.criteriosAvaliacao,
    recursosComplementares: validated.gabaritoOrientacoes.recursosComplementares,
    acompanhamentoEvolucao: validated.gabaritoOrientacoes.acompanhamentoEvolucao,
  }

  const usage = (interaction as any)?.usage || {}
  return {
    conteudoEstruturado: {
      titulo: validated.titulo,
      subtitulo: validated.subtitulo,
      instrucoesGerais: validated.instrucoesGerais,
      paginas,
      questoes,
    },
    gabarito,
    disciplinaDetectada: validated.disciplinaDetectada || params.disciplina || 'Geral',
    serieDetectada: validated.serieDetectada || params.serie || 'Ensino Fundamental',
    conteudoDetectado: validated.conteudoDetectado || validated.titulo,
    tokensEntrada: Number(usage.input_tokens || 0),
    tokensSaida: Number(usage.output_tokens || 0),
    duracaoMs: Date.now() - start,
  }
}

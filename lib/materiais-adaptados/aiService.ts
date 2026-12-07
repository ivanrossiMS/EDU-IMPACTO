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
  QuestaoGeradaSchema,
  TipoMaterial,
  TipoQuestao,
} from '@/types/materiais-adaptados'
import { generatePedagogicalSvg, svgToDataUrl } from './svgPedagogicalLibrary'

export const PRIMARY_TEXT_MODEL = 'gemini-4-hydrogen'
export const PRIMARY_IMAGE_MODEL = 'gemini-nano-banana-2.1'

const SVG_PRECISION_CATEGORIES = new Set<CategoriaFigura>([
  'frutas',
  'quantidades',
  'formas_geometricas',
  'fracoes',
  'reta_numerica',
  'relogio',
  'material_dourado',
  'pontilhado',
  'labirinto',
  'sequencia_visual',
  'grafico',
  'tabuada',
])

export function sanitizePerfilParaIA(perfil?: PerfilPedagogicoInput | null): Record<string, any> | null {
  if (!perfil) return null
  // LGPD: NUNCA enviar nome do aluno, CPF, laudos médicos ou dados identificáveis.
  return {
    codigoReferencia: perfil.codigo_anonimo || 'EST-ANON',
    areasApoioPedagogico: Array.isArray(perfil.condicoes) ? perfil.condicoes : [],
    nivelAprendizagem: perfil.nivel_aprendizagem,
    capacidadeLeitura: perfil.capacidade_leitura,
    capacidadeEscrita: perfil.capacidade_escrita,
    capacidadeInterpretacao: perfil.capacidade_interpretacao,
    raciocinioMatematico: perfil.raciocinio_matematico,
    coordenacaoMotora: perfil.coordenacao_motora,
    nivelAutonomia: perfil.nivel_autonomia,
    interesses: (perfil.interesses || '').slice(0, 300),
    dificuldadesEspecificas: (perfil.dificuldades_especificas || '').slice(0, 500),
    recomendacoesPedagogicas: (perfil.recomendacoes_pedagogicas || '').slice(0, 500),
  }
}

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor.')
  }
  return new GoogleGenAI({ apiKey })
}

function extractTextFromInteraction(interaction: any): string {
  if (interaction?.output_text) return String(interaction.output_text)
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : []
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i]
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const texts = step.content
        .filter((c: any) => c?.type === 'text' && c?.text)
        .map((c: any) => c.text)
      if (texts.length > 0) return texts.join('\n')
    }
  }
  return ''
}

function extractImageDataUrlFromInteraction(interaction: any): string | null {
  const steps = Array.isArray(interaction?.steps) ? interaction.steps : []
  for (const step of steps) {
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const content of step.content) {
        if (content?.type === 'image' && content?.data) {
          const mime = content.mime_type || 'image/png'
          return `data:${mime};base64,${content.data}`
        }
      }
    }
  }
  return null
}

function cleanJsonResponse(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  }
  return trimmed
}

export async function generatePedagogicalImageOrSvg(params: {
  categoria: CategoriaFigura
  altText: string
  promptIlustracao?: string
  parametrosSvg?: Record<string, any>
  configVisual: ConfigVisualMaterial
  allowAiImage?: boolean
}): Promise<FiguraPedagogica> {
  const id = `fig-${Math.random().toString(36).slice(2, 10)}`
  const sizePx =
    params.configVisual.tamanhoFiguras === 'grande'
      ? 320
      : params.configVisual.tamanhoFiguras === 'pequeno'
        ? 160
        : 240

  // Priorizar SVG programático para precisão matemática, diagramas, formas e pontilhados
  if (SVG_PRECISION_CATEGORIES.has(params.categoria) || !params.allowAiImage) {
    const svg = generatePedagogicalSvg({
      categoria: params.categoria,
      parametros: { ...(params.parametrosSvg || {}), titulo: params.altText },
      pretoEBranco: params.configVisual.modoImpressao === 'preto_branco',
      altoContraste: params.configVisual.altoContraste,
    })
    return {
      id,
      tipoFigura: 'svg_programatico',
      categoria: params.categoria,
      svgContent: svg,
      dataUrl: svgToDataUrl(svg),
      larguraPx: sizePx,
      alturaPx: Math.round(sizePx * 0.65),
      posicao: 'apos_enunciado',
      altText: params.altText,
      parametros: params.parametrosSvg,
    }
  }

  // Tentar gerar ilustração com Gemini Nano Banana 2.1 quando configurado
  try {
    const ai = getAiClient()
    const styleNote =
      params.configVisual.modoImpressao === 'preto_branco'
        ? 'clean black and white line art coloring book style, white background, no text'
        : 'clean flat educational illustration, soft colors, white background, no text, accessible and clear'
    const prompt = `${params.promptIlustracao || params.altText}. Style: ${styleNote}.`

    const interaction = await ai.interactions.create({
      model: PRIMARY_IMAGE_MODEL,
      response_modalities: ['image'],
      input: prompt,
      store: false,
    })

    const dataUrl = extractImageDataUrlFromInteraction(interaction)
    if (dataUrl) {
      return {
        id,
        tipoFigura: 'ia_ilustracao',
        categoria: params.categoria,
        dataUrl,
        promptUsado: prompt,
        larguraPx: sizePx,
        alturaPx: Math.round(sizePx * 0.7),
        posicao: 'apos_enunciado',
        altText: params.altText,
      }
    }
  } catch (err) {
    console.warn('[AI Image] Fallback para SVG programático:', (err as Error).message)
  }

  // Fallback seguro: SVG programático incorporado (nunca links externos quebrados)
  const fallbackSvg = generatePedagogicalSvg({
    categoria: params.categoria,
    parametros: { ...(params.parametrosSvg || {}), titulo: params.altText },
    pretoEBranco: params.configVisual.modoImpressao === 'preto_branco',
    altoContraste: params.configVisual.altoContraste,
  })
  return {
    id,
    tipoFigura: 'svg_programatico',
    categoria: params.categoria,
    svgContent: fallbackSvg,
    dataUrl: svgToDataUrl(fallbackSvg),
    larguraPx: sizePx,
    alturaPx: Math.round(sizePx * 0.65),
    posicao: 'apos_enunciado',
    altText: params.altText,
  }
}

export interface GenerateMaterialParams {
  titulo?: string
  anoLetivo: string
  segmento: string
  serie: string
  turma?: string
  disciplina: string
  bimestre?: string
  conteudo: string
  objetivosAprendizagem: string[]
  habilidadesBncc: string[]
  conhecimentosPrevios?: string
  tipoMaterial: TipoMaterial
  tiposQuestoesCombinados: TipoQuestao[]
  nivelAdaptacao: NivelAdaptacao
  quantidadeQuestoes: number
  perfilPedagogico?: PerfilPedagogicoInput | null
  configVisual: ConfigVisualMaterial
  allowAiImages?: boolean
  signal?: AbortSignal
}

export async function generateAdaptedMaterialWithAI(params: GenerateMaterialParams): Promise<{
  conteudoEstruturado: ConteudoEstruturadoMaterial
  gabarito: GabaritoOrientacoes
  tokensEntrada: number
  tokensSaida: number
  duracaoMs: number
}> {
  const start = Date.now()
  const ai = getAiClient()
  const perfilAnon = sanitizePerfilParaIA(params.perfilPedagogico)

  const systemPrompt = `Você é um especialista sênior em Educação Inclusiva, Acessibilidade Pedagógica, Psicopedagogia e Adaptação Curricular no Brasil (BNCC).
Sua tarefa é gerar um material pedagógico adaptado completo em JSON estruturado.

REGRAS PEDAGÓGICAS INEGOCIÁVEIS:
1. O diagnóstico NÃO determina automaticamente o nível de adaptação; considere principalmente as habilidades, dificuldades e recomendações pedagógicas informadas.
2. NUNCA infantilize adolescentes (Ensino Fundamental II) ou jovens (Ensino Médio), mesmo quando estiverem desenvolvendo habilidades básicas. Use linguagem respeitosa, madura e contextualizada à faixa etária.
3. NÃO use emojis em nenhuma hipótese. Para apoio visual, especifique objetos na propriedade "figuras" usando categorias válidas (frutas, quantidades, formas_geometricas, fracoes, reta_numerica, relogio, material_dourado, pontilhado, labirinto, sequencia_visual, grafico, tabuada, ilustrativa, pictograma, animais, objetos_cotidianos).
4. Para figuras matemáticas/quantitativas, forneça "parametrosSvg" precisos:
   - frutas/quantidades: { "grupos": 3, "itensPorGrupo": 4, "item": "maca" }
   - fracoes: { "numerador": 2, "denominador": 4 }
   - reta_numerica: { "inicio": 0, "fim": 10, "passo": 1, "destaque": 6 }
   - relogio: { "hora": 3, "minuto": 30 }
   - material_dourado: { "centenas": 1, "dezenas": 2, "unidades": 4 }
   - formas_geometricas: { "formas": ["circulo", "quadrado", "triangulo"] }
   - pontilhado: { "texto": "A B C" }
   - tabuada: { "numero": 4 }
   - grafico: { "dados": [{"label": "Jan", "valor": 5}, {"label": "Fev", "valor": 8}] }
5. Garanta rigor matemático e coerência absoluta entre enunciado, figuras e gabarito.
6. Retorne APENAS JSON válido seguindo exatamente o schema solicitado.`

  const userPrompt = JSON.stringify({
    contextoEscolar: {
      anoLetivo: params.anoLetivo,
      segmento: params.segmento,
      serie: params.serie,
      disciplina: params.disciplina,
      bimestre: params.bimestre || '',
      conteudo: params.conteudo,
      objetivosAprendizagem: params.objetivosAprendizagem,
      habilidadesBncc: params.habilidadesBncc,
      conhecimentosPrevios: params.conhecimentosPrevios || '',
    },
    configuracaoMaterial: {
      tituloSugerido: params.titulo || `${params.disciplina} — ${params.conteudo}`,
      tipoMaterial: params.tipoMaterial,
      tiposQuestoesCombinados: params.tiposQuestoesCombinados,
      nivelAdaptacao: params.nivelAdaptacao,
      quantidadeQuestoes: params.quantidadeQuestoes,
      quantidadeFiguras: params.configVisual.quantidadeFiguras,
    },
    perfilPedagogicoAnonimizado: perfilAnon,
  })

  if (params.signal?.aborted) {
    throw new Error('Geração cancelada pelo usuário.')
  }

  const interaction = await ai.interactions.create({
    model: PRIMARY_TEXT_MODEL,
    system_instruction: systemPrompt,
    input: `Gere ${params.quantidadeQuestoes} atividades/questões pedagogicamente coerentes e o gabarito completo do professor para o seguinte contexto:\n${userPrompt}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          titulo: { type: 'string' },
          subtitulo: { type: 'string' },
          instrucoesGerais: { type: 'string' },
          questoes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                tipoQuestao: { type: 'string' },
                enunciado: { type: 'string' },
                comandoCurto: { type: 'string' },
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

  const rawText = extractTextFromInteraction(interaction)
  const parsedJson = JSON.parse(cleanJsonResponse(rawText))
  const validated = MaterialGeradoIASchema.parse(parsedJson)

  // Paginar questões conforme configVisual.questoesPorPagina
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
    const qId = `q-${idx + 1}-${Math.random().toString(36).slice(2, 7)}`

    const figuras: FiguraPedagogica[] = []
    if (params.configVisual.quantidadeFiguras !== 'nenhuma' && Array.isArray(q.figuras)) {
      for (const f of q.figuras.slice(0, 2)) {
        const fig = await generatePedagogicalImageOrSvg({
          categoria: f.categoria as CategoriaFigura,
          altText: f.altText,
          promptIlustracao: f.promptIlustracao,
          parametrosSvg: f.parametrosSvg,
          configVisual: params.configVisual,
          allowAiImage: params.allowAiImages,
        })
        figuras.push(fig)
      }
    }

    const linhasPadrao =
      params.configVisual.tamanhoEspacoResposta === 'extra_amplo'
        ? 6
        : params.configVisual.tamanhoEspacoResposta === 'amplo'
          ? 5
          : params.configVisual.tamanhoEspacoResposta === 'compacto'
            ? 2
            : 3

    const linhas = q.espacoResposta?.linhas ?? linhasPadrao

    questoes.push({
      id: qId,
      paginaId: contentPages[pageIdx]?.id,
      ordem: idx,
      tipoQuestao: (q.tipoQuestao as TipoQuestao) || 'discursiva',
      enunciado: q.enunciado,
      comandoCurto: q.comandoCurto,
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
        tipo: q.espacoResposta?.tipo || 'linhas',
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

  const gabarito: GabaritoOrientacoes = {
    respostasCompletas: questoes.map((q, idx) => ({
      numeroQuestao: idx + 1,
      questaoId: q.id,
      respostaCorreta: q.respostaEsperada,
      explicacao: validated.questoes[idx]?.explicacaoGabarito || q.respostaEsperada,
    })),
    objetivosPorAtividade: questoes.map((q, idx) => ({
      numeroQuestao: idx + 1,
      objetivo: q.objetivoEspecifico || params.objetivosAprendizagem[0] || 'Consolidar aprendizagem.',
    })),
    habilidadesTrabalhadas: validated.gabaritoOrientacoes.habilidadesTrabalhadas,
    orientacoesAplicacao: validated.gabaritoOrientacoes.orientacoesAplicacao,
    sugestoesMediacao: validated.gabaritoOrientacoes.sugestoesMediacao,
    criteriosAvaliacao: validated.gabaritoOrientacoes.criteriosAvaliacao,
    recursosComplementares: validated.gabaritoOrientacoes.recursosComplementares,
    acompanhamentoEvolucao: validated.gabaritoOrientacoes.acompanhamentoEvolucao,
  }

  const usage = (interaction as any)?.usage || {}
  const tokensEntrada = Number(usage.input_tokens || usage.prompt_tokens || 0)
  const tokensSaida = Number(usage.output_tokens || usage.completion_tokens || 0)

  return {
    conteudoEstruturado: {
      titulo: validated.titulo,
      subtitulo: validated.subtitulo,
      instrucoesGerais: validated.instrucoesGerais,
      paginas,
      questoes,
    },
    gabarito,
    tokensEntrada,
    tokensSaida,
    duracaoMs: Date.now() - start,
  }
}

export type AcaoQuestaoIA =
  | 'simplificar'
  | 'aumentar_dificuldade'
  | 'reduzir_dificuldade'
  | 'apoio_visual'
  | 'reescrever'
  | 'questao_semelhante'
  | 'transformar_mc'
  | 'transformar_associacao'
  | 'gerar_imagem'

export async function transformSingleQuestionWithAI(params: {
  questao: QuestaoAdaptada
  acao: AcaoQuestaoIA
  disciplina: string
  serie: string
  nivelAdaptacao: NivelAdaptacao
  configVisual: ConfigVisualMaterial
  perfilPedagogico?: PerfilPedagogicoInput | null
}): Promise<{ questaoAtualizada: QuestaoAdaptada; tokensEntrada: number; tokensSaida: number }> {
  if (params.acao === 'gerar_imagem') {
    const firstFig = params.questao.figuras?.[0]
    const newFig = await generatePedagogicalImageOrSvg({
      categoria: firstFig?.categoria || 'ilustrativa',
      altText: firstFig?.altText || params.questao.enunciado.slice(0, 80),
      promptIlustracao: `Educational illustration for: ${params.questao.enunciado.slice(0, 140)}`,
      parametrosSvg: firstFig?.parametros,
      configVisual: params.configVisual,
      allowAiImage: true,
    })
    return {
      questaoAtualizada: {
        ...params.questao,
        figuras: [newFig, ...(params.questao.figuras?.slice(1) || [])],
      },
      tokensEntrada: 0,
      tokensSaida: 0,
    }
  }

  const ai = getAiClient()
  const acaoDesc: Record<Exclude<AcaoQuestaoIA, 'gerar_imagem'>, string> = {
    simplificar: 'Simplifique o enunciado em frases curtas e diretas, dividindo em etapas se ajudar.',
    aumentar_dificuldade: 'Aumente gradualmente a complexidade cognitiva mantendo a acessibilidade.',
    reduzir_dificuldade: 'Reduza a dificuldade tornando os dados mais concretos e acessíveis.',
    apoio_visual: 'Mantenha o foco pedagógico e adicione uma figura de apoio visual pedagógico coerente.',
    reescrever: 'Reescreva a questão com abordagem nova, mantendo o mesmo objetivo de aprendizagem.',
    questao_semelhante: 'Crie uma questão semelhante, inédita, trabalhando a mesma habilidade.',
    transformar_mc: 'Transforme esta questão em múltipla escolha com 4 alternativas claras (A-D) e apenas 1 correta.',
    transformar_associacao: 'Transforme esta questão em atividade de ligar colunas / associação com 3 a 4 pares.',
  }

  const interaction = await ai.interactions.create({
    model: PRIMARY_TEXT_MODEL,
    system_instruction: `Você é um especialista em educação inclusiva. Modifique APENAS a questão fornecida conforme o comando: "${acaoDesc[params.acao]}". Nunca use emojis. Não infantilize estudantes mais velhos (${params.serie}). Retorne JSON válido.`,
    input: JSON.stringify({
      disciplina: params.disciplina,
      serie: params.serie,
      nivelAdaptacao: params.nivelAdaptacao,
      perfil: sanitizePerfilParaIA(params.perfilPedagogico),
      questaoAtual: params.questao,
    }),
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          tipoQuestao: { type: 'string' },
          enunciado: { type: 'string' },
          comandoCurto: { type: 'string' },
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
          respostaEsperada: { type: 'string' },
        },
        required: ['tipoQuestao', 'enunciado', 'respostaEsperada'],
      },
    },
  })

  const rawText = extractTextFromInteraction(interaction)
  const parsed = QuestaoGeradaSchema.parse(JSON.parse(cleanJsonResponse(rawText)))

  let figuras = params.questao.figuras || []
  if ((params.acao === 'apoio_visual' || (parsed.figuras && parsed.figuras.length > 0)) && parsed.figuras?.length) {
    const newFig = await generatePedagogicalImageOrSvg({
      categoria: parsed.figuras[0].categoria as CategoriaFigura,
      altText: parsed.figuras[0].altText,
      promptIlustracao: parsed.figuras[0].promptIlustracao,
      parametrosSvg: parsed.figuras[0].parametrosSvg,
      configVisual: params.configVisual,
      allowAiImage: false,
    })
    figuras = [newFig]
  }

  const usage = (interaction as any)?.usage || {}
  return {
    questaoAtualizada: {
      ...params.questao,
      tipoQuestao: parsed.tipoQuestao as TipoQuestao,
      enunciado: parsed.enunciado,
      comandoCurto: parsed.comandoCurto ?? params.questao.comandoCurto,
      etapas: parsed.etapas ?? params.questao.etapas,
      alternativas: parsed.alternativas?.map((a, i) => ({
        id: `alt-${params.questao.id}-${i}`,
        letra: a.letra || String.fromCharCode(65 + i),
        texto: a.texto,
        correta: a.correta,
      })),
      colunasLigar: parsed.colunasLigar?.map((c, i) => ({
        id: `col-${params.questao.id}-${i}`,
        esquerda: c.esquerda,
        direita: c.direita,
      })),
      figuras,
      respostaEsperada: parsed.respostaEsperada,
    },
    tokensEntrada: Number(usage.input_tokens || 0),
    tokensSaida: Number(usage.output_tokens || 0),
  }
}

export function estimateGeminiCostUsd(tokensIn: number, tokensOut: number): number {
  return Number(((tokensIn * 0.0000003) + (tokensOut * 0.0000025)).toFixed(6))
}

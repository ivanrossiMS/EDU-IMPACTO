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

export type OpcaoAdaptacaoExistente =
  | 'somente_enunciados'
  | 'complexidade'
  | 'apoio_visual'
  | 'reduzir_questoes'
  | 'ampliar_fontes'
  | 'reorganizar_diagramacao'
  | 'questoes_especificas'
  | 'material_completo'

export async function adaptExistingMaterialWithAI(params: {
  textoOriginal: string
  imagemBase64?: { data: string; mimeType: string } | null
  opcoesAdaptacao: OpcaoAdaptacaoExistente[]
  disciplina: string
  serie: string
  segmento: string
  nivelAdaptacao: NivelAdaptacao
  perfilPedagogico?: PerfilPedagogicoInput | null
  configVisual: ConfigVisualMaterial
  questoesEspecificasIndices?: number[]
}): Promise<{
  conteudoEstruturado: ConteudoEstruturadoMaterial
  gabarito: GabaritoOrientacoes
  resumoOriginalIdentificado: {
    objetivosIdentificados: string[]
    quantidadeQuestoesOriginais: number
    trechosOriginais: string[]
  }
  tokensEntrada: number
  tokensSaida: number
}> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada.')

  const ai = new GoogleGenAI({ apiKey })
  const perfilAnon = sanitizePerfilParaIA(params.perfilPedagogico)

  const systemInstruction = `Você é um especialista em Educação Inclusiva e Adaptação Curricular.
Analise o material pedagógico original enviado (texto ou imagem) e produza uma versão adaptada em JSON estruturado, preservando os objetivos de aprendizagem centrais.

Opções de adaptação selecionadas: ${params.opcoesAdaptacao.join(', ')}.
${params.questoesEspecificasIndices?.length ? `Foque especialmente nas questões de índice: ${params.questoesEspecificasIndices.join(', ')}.` : ''}
Nível de adaptação: ${params.nivelAdaptacao}.
Série/Segmento: ${params.serie} (${params.segmento}).
NUNCA infantilize adolescentes ou estudantes do Ensino Médio.
NÃO use emojis. Use a propriedade "figuras" com categorias SVG válidas quando inserir apoio visual.
Retorne JSON válido.`

  const inputPayload: any = params.imagemBase64
    ? [
        {
          type: 'text',
          text: `Adapte o material da imagem/documento para o perfil pedagógico anonimizado:\n${JSON.stringify(perfilAnon)}\nTexto extraído adicional:\n${params.textoOriginal.slice(0, 8000)}`,
        },
        {
          type: 'image',
          data: params.imagemBase64.data,
          mime_type: params.imagemBase64.mimeType,
        },
      ]
    : `Material original:\n"""\n${params.textoOriginal.slice(0, 14000)}\n"""\n\nPerfil pedagógico anonimizado:\n${JSON.stringify(perfilAnon)}\n\nAdapte o material conforme as opções solicitadas.`

  const interaction = await ai.interactions.create({
    model: PRIMARY_TEXT_MODEL,
    system_instruction: systemInstruction,
    input: inputPayload,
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
                figuras: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      categoria: { type: 'string' },
                      altText: { type: 'string' },
                      parametrosSvg: { type: 'object' },
                    },
                    required: ['categoria', 'altText'],
                  },
                },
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

  const rawText = (interaction as any)?.output_text || ''
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
  const validated = MaterialGeradoIASchema.parse(JSON.parse(cleaned))

  const qpp = Math.max(1, params.configVisual.questoesPorPagina || 3)
  const totalPages = Math.max(1, Math.ceil(validated.questoes.length / qpp))
  const paginas = Array.from({ length: totalPages }, (_, i) => ({
    id: `pag-${i + 1}`,
    numero: i + 1,
    titulo: `Página ${i + 1}`,
    ehCapa: false,
  }))

  const questoes: QuestaoAdaptada[] = []
  for (let i = 0; i < validated.questoes.length; i++) {
    const q = validated.questoes[i]
    const qId = `q-adapt-${i + 1}-${Math.random().toString(36).slice(2, 6)}`
    const pageIdx = Math.min(paginas.length - 1, Math.floor(i / qpp))

    const figuras: FiguraPedagogica[] = []
    if (
      (params.opcoesAdaptacao.includes('apoio_visual') || params.configVisual.quantidadeFiguras !== 'nenhuma') &&
      q.figuras?.length
    ) {
      figuras.push(
        await generatePedagogicalImageOrSvg({
          categoria: q.figuras[0].categoria as CategoriaFigura,
          altText: q.figuras[0].altText,
          parametrosSvg: q.figuras[0].parametrosSvg,
          configVisual: params.configVisual,
          allowAiImage: false,
        })
      )
    }

    questoes.push({
      id: qId,
      paginaId: paginas[pageIdx].id,
      ordem: i,
      tipoQuestao: (q.tipoQuestao as TipoQuestao) || 'discursiva',
      enunciado: q.enunciado,
      comandoCurto: q.comandoCurto,
      etapas: q.etapas,
      alternativas: q.alternativas?.map((a, idx) => ({
        id: `alt-${qId}-${idx}`,
        letra: a.letra || String.fromCharCode(65 + idx),
        texto: a.texto,
        correta: a.correta,
      })),
      espacoResposta: {
        tipo: 'linhas',
        linhas: 4,
        alturaPx: 112,
      },
      figuras,
      dificuldade: 'moderada',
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
    objetivosPorAtividade: questoes.map((_, idx) => ({
      numeroQuestao: idx + 1,
      objetivo: validated.gabaritoOrientacoes.habilidadesTrabalhadas[0] || 'Objetivo preservado do material original',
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
    resumoOriginalIdentificado: {
      objetivosIdentificados: validated.gabaritoOrientacoes.habilidadesTrabalhadas,
      quantidadeQuestoesOriginais: questoes.length,
      trechosOriginais: params.textoOriginal
        .split(/\n+/)
        .map(s => s.trim())
        .filter(Boolean)
        .slice(0, 20),
    },
    tokensEntrada: Number(usage.input_tokens || 0),
    tokensSaida: Number(usage.output_tokens || 0),
  }
}

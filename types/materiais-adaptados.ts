import { z } from 'zod'

export type NivelAdaptacao =
  | 'nivel_1_leve'
  | 'nivel_2_moderado'
  | 'nivel_3_intensivo'
  | 'nivel_4_personalizado'

export type StatusMaterial =
  | 'rascunho'
  | 'aguardando_revisao'
  | 'correcao_solicitada'
  | 'aprovado'
  | 'arquivado'

export type TipoMaterial =
  | 'apostila_completa'
  | 'lista_exercicios'
  | 'atividade_individual'
  | 'avaliacao_adaptada'
  | 'simulado_adaptado'
  | 'alfabetizacao'
  | 'matematica'
  | 'interpretacao_texto'
  | 'coordenacao_motora'
  | 'associacao'
  | 'pintura'
  | 'recorte_colagem'
  | 'pontilhados'
  | 'sequencias_logicas'
  | 'verdadeiro_falso'
  | 'multipla_escolha'
  | 'discursivas'
  | 'completar'
  | 'ligar_colunas'
  | 'revisao'
  | 'enriquecimento_curricular'

export type TipoQuestao =
  | 'explicacao'
  | 'multipla_escolha'
  | 'discursiva'
  | 'verdadeiro_falso'
  | 'completar'
  | 'ligar_colunas'
  | 'associacao'
  | 'coordenacao_motora'
  | 'pontilhado'
  | 'pintura'
  | 'recorte_colagem'
  | 'sequencia_logica'
  | 'alfabetizacao'
  | 'matematica_visual'
  | 'interpretacao_texto'

export type CategoriaFigura =
  | 'ilustrativa'
  | 'pictograma'
  | 'animais'
  | 'objetos_cotidianos'
  | 'frutas'
  | 'formas_geometricas'
  | 'quantidades'
  | 'material_dourado'
  | 'relogio'
  | 'calendario'
  | 'grafico'
  | 'mapa'
  | 'diagrama'
  | 'reta_numerica'
  | 'fracoes'
  | 'tabuada'
  | 'pontilhado'
  | 'labirinto'
  | 'sequencia_visual'

export type OrientacaoPagina = 'retrato' | 'paisagem'
export type EstiloCaixaLetra = 'misto' | 'maiuscula' | 'minuscula' | 'bastao' | 'cursiva'
export type TamanhoFigura = 'pequeno' | 'medio' | 'grande'
export type TamanhoEspacoResposta = 'compacto' | 'medio' | 'amplo' | 'extra_amplo'

export interface ConfigVisualMaterial {
  formato: 'A4'
  orientacao: OrientacaoPagina
  tamanhoFontePt: number // 10..48
  familiaTipografica: string
  estiloLetra: EstiloCaixaLetra
  espacamentoLetrasPx: number // 0..8
  espacamentoLinhas: number // 1.2..2.5
  espacamentoQuestoesPx: number // 8..48
  margemSuperiorMm: number
  margemInferiorMm: number
  margemEsquerdaMm: number
  margemDireitaMm: number
  questoesPorPagina: number // 1..8
  tamanhoFiguras: TamanhoFigura
  quantidadeFiguras: 'nenhuma' | 'baixa' | 'media' | 'alta'
  tamanhoEspacoResposta: TamanhoEspacoResposta
  linhasAuxiliaresEscrita: boolean
  letrasNumerosPontilhados: boolean
  altoContraste: boolean
  reducaoEstimulosVisuais: boolean
  modoImpressao: 'colorido' | 'preto_branco'
  numeracaoPaginas: boolean
  cabecalhoInstitucional: boolean
  logotipoColegio: boolean
  capaPersonalizada: boolean
}

export interface FiguraPedagogica {
  id: string
  tipoFigura: 'svg_programatico' | 'ia_ilustracao' | 'upload'
  categoria: CategoriaFigura
  svgContent?: string | null
  dataUrl?: string | null
  storagePath?: string | null
  promptUsado?: string
  larguraPx: number
  alturaPx: number
  posicao: 'antes_enunciado' | 'apos_enunciado' | 'ao_lado'
  altText: string
  parametros?: Record<string, any>
}

export interface AlternativaQuestao {
  id: string
  letra: string
  texto: string
  correta: boolean
}

export interface ParLigarColunas {
  id: string
  esquerda: string
  direita: string
}

export interface QuestaoAdaptada {
  id: string
  paginaId?: string
  ordem: number
  tipoQuestao: TipoQuestao
  enunciado: string
  comandoCurto?: string
  etapas?: string[]
  alternativas?: AlternativaQuestao[]
  colunasLigar?: ParLigarColunas[]
  tabelaDados?: { colunas: string[]; linhas: string[][] } | null
  pontosChave?: string[]
  exemploResolvido?: string | null
  espacoResposta: {
    tipo: 'linhas' | 'caixa' | 'quadriculado' | 'pontilhado' | 'sem_espaco'
    linhas: number
    alturaPx: number
    textoPontilhado?: string
  }
  figuras: FiguraPedagogica[]
  dificuldade: 'leve' | 'moderada' | 'desafiadora'
  objetivoEspecifico?: string
  habilidadeBncc?: string
  respostaEsperada: string
}

export interface PaginaMaterial {
  id: string
  numero: number
  titulo?: string
  ehCapa?: boolean
  observacaoTopo?: string
}

export interface GabaritoOrientacoes {
  respostasCompletas: Array<{
    numeroQuestao: number
    questaoId: string
    respostaCorreta: string
    explicacao: string
  }>
  objetivosPorAtividade: Array<{
    numeroQuestao: number
    objetivo: string
  }>
  habilidadesTrabalhadas: string[]
  orientacoesAplicacao: string
  sugestoesMediacao: string
  criteriosAvaliacao: string
  recursosComplementares: string
  acompanhamentoEvolucao: string
}

export interface ConteudoEstruturadoMaterial {
  titulo: string
  subtitulo?: string
  instrucoesGerais?: string
  paginas: PaginaMaterial[]
  questoes: QuestaoAdaptada[]
}

export interface PerfilPedagogicoInput {
  id?: string
  id_aluno?: string | null
  codigo_anonimo?: string
  condicoes: string[]
  nivel_aprendizagem: string
  capacidade_leitura: string
  capacidade_escrita: string
  capacidade_interpretacao: string
  raciocinio_matematico: string
  coordenacao_motora: string
  nivel_autonomia: string
  interesses: string
  dificuldades_especificas: string
  recomendacoes_pedagogicas: string
  observacoes_adicionais: string
  pei_referencia?: Record<string, any> | null
}

export interface MaterialAdaptadoRecord {
  id: string
  titulo: string
  subtitulo: string
  ano_letivo: string
  segmento: string
  serie: string
  turma: string
  disciplina: string
  bimestre: string
  conteudo: string
  objetivos_aprendizagem: string[]
  habilidades_bncc: string[]
  conhecimentos_previos: string
  tipo_material: TipoMaterial
  tipos_questoes_combinados: TipoQuestao[]
  nivel_adaptacao: NivelAdaptacao
  status: StatusMaterial
  id_aluno: string | null
  aluno_nome_cache: string | null
  id_perfil_pedagogico: string | null
  id_professor: string | null
  professor_nome: string
  coordenador_revisor_id: string | null
  parecer_revisao: string
  aprovado_em: string | null
  config_visual: ConfigVisualMaterial
  conteudo_estruturado: ConteudoEstruturadoMaterial
  gabarito?: GabaritoOrientacoes | null
  origem_tipo: string
  origem_referencia_id: string | null
  conteudo_original: any
  versao_atual: number
  eh_modelo: boolean
  eh_anonimizado: boolean
  compartilhado_biblioteca: boolean
  favorito_por: string[]
  created_at: string
  updated_at: string
}

export const CONDICOES_PEDAGOGICAS = [
  'Transtorno do Espectro Autista (TEA)',
  'TDAH',
  'Síndrome de Down',
  'Deficiência intelectual',
  'Dislexia',
  'Discalculia',
  'TOD',
  'Deficiência visual',
  'Deficiência auditiva',
  'Dificuldades motoras',
  'Dificuldades de alfabetização',
  'Altas habilidades',
  'Outras necessidades educacionais',
] as const

export const TIPOS_MATERIAIS_OPCOES: Array<{ value: TipoMaterial; label: string; desc: string }> = [
  { value: 'apostila_completa', label: 'Apostila completa', desc: 'Material estruturado com teoria acessível e blocos de atividades.' },
  { value: 'lista_exercicios', label: 'Lista de exercícios', desc: 'Sequência progressiva de prática orientada.' },
  { value: 'atividade_individual', label: 'Atividade individual', desc: 'Folha objetiva focada em uma habilidade central.' },
  { value: 'avaliacao_adaptada', label: 'Avaliação adaptada', desc: 'Prova com critérios e mediação visual adequados.' },
  { value: 'simulado_adaptado', label: 'Simulado adaptado', desc: 'Simulado em formato acessível com gabarito separado.' },
  { value: 'alfabetizacao', label: 'Atividade de alfabetização', desc: 'Consciência fonológica, sílabas e associação palavra-imagem.' },
  { value: 'matematica', label: 'Atividade de matemática', desc: 'Operações, quantidades, material dourado e frações visuais.' },
  { value: 'interpretacao_texto', label: 'Interpretação de texto', desc: 'Leitura guiada com blocos curtos e apoio visual.' },
  { value: 'coordenacao_motora', label: 'Coordenação motora', desc: 'Traçados, pontilhados e labirintos progressivos.' },
  { value: 'associacao', label: 'Atividades de associação', desc: 'Relacionar conceitos, figuras e categorias.' },
  { value: 'pintura', label: 'Atividades de pintura', desc: 'Colorir por legenda, contagem ou forma geométrica.' },
  { value: 'recorte_colagem', label: 'Recorte e colagem', desc: 'Sequenciação e classificação concreta.' },
  { value: 'pontilhados', label: 'Atividades pontilhadas', desc: 'Letras, números e formas em traçado pontilhado.' },
  { value: 'sequencias_logicas', label: 'Sequências lógicas', desc: 'Padrões visuais, numéricos e ordenação temporal.' },
  { value: 'verdadeiro_falso', label: 'Verdadeiro ou falso', desc: 'Afirmações diretas com validação objetiva.' },
  { value: 'multipla_escolha', label: 'Questões de múltipla escolha', desc: 'Alternativas claras e reduzida sobrecarga cognitiva.' },
  { value: 'discursivas', label: 'Questões discursivas', desc: 'Perguntas abertas com linhas ou caixas ampliadas.' },
  { value: 'completar', label: 'Atividades de completar', desc: 'Lacunas guiadas com banco de palavras opcional.' },
  { value: 'ligar_colunas', label: 'Atividades de ligar colunas', desc: 'Correspondência direta entre colunas.' },
  { value: 'revisao', label: 'Atividades de revisão', desc: 'Consolidação de conteúdos essenciais do bimestre.' },
  { value: 'enriquecimento_curricular', label: 'Enriquecimento curricular', desc: 'Desafios investigativos para altas habilidades.' },
]

export const DEFAULT_CONFIG_VISUAL_BY_LEVEL: Record<NivelAdaptacao, ConfigVisualMaterial> = {
  nivel_1_leve: {
    formato: 'A4',
    orientacao: 'retrato',
    tamanhoFontePt: 14,
    familiaTipografica: 'Arial, Helvetica, sans-serif',
    estiloLetra: 'misto',
    espacamentoLetrasPx: 0.3,
    espacamentoLinhas: 1.5,
    espacamentoQuestoesPx: 18,
    margemSuperiorMm: 15,
    margemInferiorMm: 15,
    margemEsquerdaMm: 15,
    margemDireitaMm: 15,
    questoesPorPagina: 4,
    tamanhoFiguras: 'medio',
    quantidadeFiguras: 'media',
    tamanhoEspacoResposta: 'medio',
    linhasAuxiliaresEscrita: false,
    letrasNumerosPontilhados: false,
    altoContraste: false,
    reducaoEstimulosVisuais: true,
    modoImpressao: 'colorido',
    numeracaoPaginas: true,
    cabecalhoInstitucional: true,
    logotipoColegio: true,
    capaPersonalizada: false,
  },
  nivel_2_moderado: {
    formato: 'A4',
    orientacao: 'retrato',
    tamanhoFontePt: 18,
    familiaTipografica: 'Verdana, Geneva, sans-serif',
    estiloLetra: 'misto',
    espacamentoLetrasPx: 0.6,
    espacamentoLinhas: 1.7,
    espacamentoQuestoesPx: 26,
    margemSuperiorMm: 16,
    margemInferiorMm: 16,
    margemEsquerdaMm: 16,
    margemDireitaMm: 16,
    questoesPorPagina: 3,
    tamanhoFiguras: 'medio',
    quantidadeFiguras: 'alta',
    tamanhoEspacoResposta: 'amplo',
    linhasAuxiliaresEscrita: true,
    letrasNumerosPontilhados: false,
    altoContraste: false,
    reducaoEstimulosVisuais: true,
    modoImpressao: 'colorido',
    numeracaoPaginas: true,
    cabecalhoInstitucional: true,
    logotipoColegio: true,
    capaPersonalizada: false,
  },
  nivel_3_intensivo: {
    formato: 'A4',
    orientacao: 'retrato',
    tamanhoFontePt: 26,
    familiaTipografica: '"Comic Sans MS", "Trebuchet MS", Arial, sans-serif',
    estiloLetra: 'bastao',
    espacamentoLetrasPx: 1.2,
    espacamentoLinhas: 1.9,
    espacamentoQuestoesPx: 34,
    margemSuperiorMm: 18,
    margemInferiorMm: 18,
    margemEsquerdaMm: 18,
    margemDireitaMm: 18,
    questoesPorPagina: 2,
    tamanhoFiguras: 'grande',
    quantidadeFiguras: 'alta',
    tamanhoEspacoResposta: 'extra_amplo',
    linhasAuxiliaresEscrita: true,
    letrasNumerosPontilhados: true,
    altoContraste: true,
    reducaoEstimulosVisuais: true,
    modoImpressao: 'colorido',
    numeracaoPaginas: true,
    cabecalhoInstitucional: true,
    logotipoColegio: true,
    capaPersonalizada: true,
  },
  nivel_4_personalizado: {
    formato: 'A4',
    orientacao: 'retrato',
    tamanhoFontePt: 16,
    familiaTipografica: 'Arial, Helvetica, sans-serif',
    estiloLetra: 'misto',
    espacamentoLetrasPx: 0.4,
    espacamentoLinhas: 1.6,
    espacamentoQuestoesPx: 22,
    margemSuperiorMm: 15,
    margemInferiorMm: 15,
    margemEsquerdaMm: 15,
    margemDireitaMm: 15,
    questoesPorPagina: 3,
    tamanhoFiguras: 'medio',
    quantidadeFiguras: 'media',
    tamanhoEspacoResposta: 'medio',
    linhasAuxiliaresEscrita: false,
    letrasNumerosPontilhados: false,
    altoContraste: false,
    reducaoEstimulosVisuais: false,
    modoImpressao: 'colorido',
    numeracaoPaginas: true,
    cabecalhoInstitucional: true,
    logotipoColegio: true,
    capaPersonalizada: false,
  },
}

// ============================================================================
// ZOD SCHEMAS FOR AI STRUCTURED OUTPUT & VALIDATION
// ============================================================================
export const FiguraSchema = z.object({
  categoria: z.enum([
    'ilustrativa',
    'pictograma',
    'animais',
    'objetos_cotidianos',
    'frutas',
    'formas_geometricas',
    'quantidades',
    'material_dourado',
    'relogio',
    'calendario',
    'grafico',
    'mapa',
    'diagrama',
    'reta_numerica',
    'fracoes',
    'tabuada',
    'pontilhado',
    'labirinto',
    'sequencia_visual',
  ]),
  altText: z.string(),
  promptIlustracao: z.string().optional(),
  parametrosSvg: z.record(z.string(), z.any()).optional(),
})

export const QuestaoGeradaSchema = z.object({
  tipoQuestao: z.string(),
  enunciado: z.string().min(3),
  comandoCurto: z.string().optional(),
  etapas: z.array(z.string()).optional(),
  pontosChave: z.array(z.string()).optional(),
  exemploResolvido: z.string().optional(),
  alternativas: z
    .array(
      z.object({
        letra: z.string(),
        texto: z.string(),
        correta: z.boolean(),
      })
    )
    .optional(),
  colunasLigar: z
    .array(
      z.object({
        esquerda: z.string(),
        direita: z.string(),
      })
    )
    .optional(),
  espacoResposta: z
    .object({
      tipo: z.enum(['linhas', 'caixa', 'quadriculado', 'pontilhado', 'sem_espaco']),
      linhas: z.number().int().min(0).max(12),
      textoPontilhado: z.string().optional(),
    })
    .optional(),
  figuras: z.array(FiguraSchema).optional(),
  dificuldade: z.enum(['leve', 'moderada', 'desafiadora']).optional(),
  objetivoEspecifico: z.string().optional(),
  habilidadeBncc: z.string().optional(),
  respostaEsperada: z.string(),
  explicacaoGabarito: z.string().optional(),
})

export const MaterialGeradoIASchema = z.object({
  titulo: z.string().min(3),
  subtitulo: z.string().optional(),
  disciplinaDetectada: z.string().optional(),
  serieDetectada: z.string().optional(),
  conteudoDetectado: z.string().optional(),
  instrucoesGerais: z.string().optional(),
  questoes: z.array(QuestaoGeradaSchema).min(1),
  gabaritoOrientacoes: z.object({
    orientacoesAplicacao: z.string(),
    sugestoesMediacao: z.string(),
    criteriosAvaliacao: z.string(),
    recursosComplementares: z.string(),
    acompanhamentoEvolucao: z.string(),
    habilidadesTrabalhadas: z.array(z.string()),
  }),
})

export interface SerieConfig {
  id: string
  nome: string
  detalhe?: string
  segmento: string
  mensalidadeBase: number
  anuidadeBase: number
  anuidadeAutomatica?: boolean
  taxaMaterial?: number
  taxaMaterialDesc?: string
  materiaisSugeridosIds?: string[]
  keywordsAutoDetect?: string[]
  temaCard?: 'integral' | 'intermediario' | 'padrao'
  ordem: number
  ativo: boolean
}

export interface ResponsavelOption {
  id: string
  tipo: string
  nome: string
  telefone: string
}

export interface StudentSearchResult {
  id: string
  rawId?: string
  nomeAluno: string
  turma: string
  origem: 'aluno' | 'responsavel'
  responsaveis: ResponsavelOption[]
}

export interface ValoresWhatsAppTemplate {
  id: string
  titulo: string
  descricao?: string
  conteudo: string
}

export interface DescontoAtalhoConfig {
  id: string
  val: number
  label: string
  isConvenio?: boolean
}

export interface ConvenioConfig {
  id: string
  nome: string
  desconto: number
  desc: string
  ativo: boolean
}

export interface GradeDescontoColunaConfig {
  id: string
  pct: number
  label: string
  destaqueConvenio?: boolean
  badgeTexto?: string
}

export type CampanhaCorTema = 'emerald' | 'blue' | 'amber' | 'slate'

export interface CampanhaEtapaConfig {
  id: string
  mes: string
  labelProposta?: string
  mesCalendario: number | null // 0=Jan .. 9=Out, 10=Nov, 11=Dez, null=Regular/sem expiração
  tag: string
  aVistaPct: number
  parceladoPct: number
  maxParcelas: number
  destaque: string
  descricao: string
  corTema: CampanhaCorTema
  ordem: number
  ativo: boolean
}

export interface MaterialConfig {
  id: string
  nome: string
  segmento: string
  valor: number
  tipo: 'anual' | 'semestral' | 'avulso'
  ativo: boolean
}

export interface DiariaConfig {
  id: string
  nome: string
  valor: number
  ativo: boolean
}

export interface IdadeCorteItem {
  id: string
  nivel: string
  idade: string
  obs?: string
}

export interface ServicosAnoConfig {
  maxParcelasMaterial: number
  materiais: MaterialConfig[]
  diarias: DiariaConfig[]
  dp: {
    ativo: boolean
    valorPorMateria: number
    maxMaterias: number
    descricao: string
  }
  extracurriculares: {
    ativo: boolean
    valorMensal: number
    frequenciaTexto: string
    observacao: string
    modalidades: string[]
  }
  idadesCorte: {
    dataCorteTexto: string
    itens: IdadeCorteItem[]
  }
}

export interface SegmentoTurnoData {
  id: string
  segmento: string
  subtitulo: string
  iconType: 'baby' | 'infantil' | 'fund1' | 'fund2' | 'medio' | 'custom'
  meioPeriodoBase: number
  doisDias: {
    intermediario: { adicional: number; totalMensal: number }
    integral: { adicional: number; totalMensal: number }
  }
  tresDias: {
    intermediario: { adicional: number; totalMensal: number }
    integral: { adicional: number; totalMensal: number }
  }
}

export interface PropostaAnoConfig {
  nomeInstituicao: string
  subtituloProposta: string
  seloProposta: string
  observacaoTabelaMatriculas: string
  observacaoGradeMensalidades: string
}

export interface ValoresAnoConfig {
  id: string // Igual ao ano letivo, ex: '2027'
  ano: string
  atualizadoEm: string
  atualizadoPor?: string
  proposta: PropostaAnoConfig
  series: SerieConfig[]
  descontos: {
    maxSliderPct: number
    atalhos: DescontoAtalhoConfig[]
    gradeColunas: GradeDescontoColunaConfig[]
    convenios: ConvenioConfig[]
  }
  campanha: {
    nomeCampanha: string
    maxParcelasGeral: number
    desmarcarMesesPassados: boolean
    etapas: CampanhaEtapaConfig[]
  }
  servicos: ServicosAnoConfig
  ampliacaoPeriodo: SegmentoTurnoData[]
  templatesWhatsApp: ValoresWhatsAppTemplate[]
}

export type CloneSectionKey =
  | 'series'
  | 'descontos'
  | 'campanha'
  | 'servicos'
  | 'ampliacaoPeriodo'
  | 'templatesWhatsApp'
  | 'proposta'

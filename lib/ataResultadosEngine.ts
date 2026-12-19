import {
  calcularMediaAnualDisciplina,
  extractResultadoFromBoletim,
  isBoletimMediaAnual,
  isNotaDispensada,
  isNotaPendente,
  parseNotaValor,
  resolveDisciplinaMediaAnualImportada,
  resolveMediaExibicao,
  resolveResultadoBoletim,
  type BimestreNotaInfo,
} from './notasEngine'
import { IMPACTO_LOGO_DATA_URI } from '@/components/ui/impactoLogoBase64'

export interface AtaCabecalhoConfig {
  logoDataUrl: string | null
  logoHeightPx: number
  nomeEscola: string
  linhasAtos: string[]
  endereco: string
  titulo: string
  subtituloTemplate: string
  textoAberturaTemplate: string
}

export interface AtaAssinatura {
  id: string
  nome: string
  cargo: string
  portaria?: string
  imagemDataUrl?: string | null
}

export interface AtaRodapeConfig {
  mostrarNotaTabela: boolean
  notaTabela: string
  mostrarNotaPP?: boolean
  notaPP?: string
  mostrarNotaProgressao?: boolean
  notaProgressao?: string
  textoEncerramento: string
  localData: string
}

export interface AtaDisciplinaItem {
  id: string
  nome: string
  aliases?: string[]
  naoReprobatoria?: boolean
  ordem: number
}

export interface AtaGradeKeyConfig {
  key: string // `${segmento}::${serie}` ou `${segmento}::__default__`
  segmento: string
  serie: string // '__default__' para padrão do segmento
  disciplinas: AtaDisciplinaItem[]
}

export type AtaStatusTipo =
  | 'aprovado'
  | 'pp'
  | 'reprovado'
  | 'remanejado'
  | 'transferido'
  | 'progressao_continuada'
  | 'custom'

export interface AtaStatusOption {
  id: string
  label: string
  tipo: AtaStatusTipo
  corBg: string
  corTexto: string
  corBorda: string
  ocultarNotas: boolean
  isSystem?: boolean
}

export interface AtaRegraAprovacao {
  notaCorte: number // padrão: 5
  incluirIgualNoAprovado: boolean // true => >= 5 passa (< 5 reprova); false => > 5 passa (<= 5 reprova)
  maxPpDisciplinas: number // padrão: 3 (1..3 abaixo da média = Apr. c/ PP; 4+ = Reprovado)
  formatoNota: 'ponto_2' | 'virgula_2' | 'virgula_1' | 'ponto_1'
  exibirDezPorExtenso: boolean // true => 10 vira "Dez"
  simboloVazio: string // ex: "—" ou "---"
}

export interface AtaCabecalhoPerfil {
  id: string
  nomePerfil: string
  segmentos: string[]
  isDefault?: boolean
  cabecalho: AtaCabecalhoConfig
}

export interface AtaGlobalConfig {
  cabecalho: AtaCabecalhoConfig
  cabecalhosPerfis: AtaCabecalhoPerfil[]
  rodape: AtaRodapeConfig
  assinaturas: AtaAssinatura[]
  gradesPorSerieSegmento: Record<string, AtaGradeKeyConfig>
  statusOptions: AtaStatusOption[]
  regraAprovacao: AtaRegraAprovacao
  orientacaoImpressao: 'portrait' | 'landscape'
  fonteTabelaPx: number
}

export interface AtaTurmaOverride {
  turmaId: string
  ano: number
  cabecalhoIdOverride?: string | null
  cabecalhoOverride?: Partial<AtaCabecalhoConfig>
  rodapeOverride?: Partial<AtaRodapeConfig>
  assinaturasOverride?: AtaAssinatura[]
  disciplinasOverride?: AtaDisciplinaItem[]
  orientacaoOverride?: 'portrait' | 'landscape'
  fonteTabelaOverride?: number
  // alunoId -> disciplinaId -> valor textual (ex: "8.50" ou "Dez" ou "—")
  notasManuais: Record<string, Record<string, string>>
  // alunoId -> label do status (ex: "Aprovado(a) p/ Conselho")
  resultadosManuais: Record<string, string>
  ocultarAlunosIds?: string[]
  alunosExtras?: Array<{
    id: string
    nome: string
    status?: string
  }>
  updatedAt?: string
  updatedBy?: string
}

export const ATA_GLOBAL_CONFIG_KEY = 'ata_resultados_global_v1'
export const ataTurmaConfigKey = (ano: number | string, turmaId: string) =>
  `ata_resultados_doc_${ano}_${turmaId}`

export const DEFAULT_ATA_STATUS_OPTIONS: AtaStatusOption[] = [
  {
    id: 'st-aprovado',
    label: 'Aprovado(a)',
    tipo: 'aprovado',
    corBg: '#dcfce7',
    corTexto: '#166534',
    corBorda: '#86efac',
    ocultarNotas: false,
    isSystem: true,
  },
  {
    id: 'st-pp',
    label: 'Apr. c/ PP',
    tipo: 'pp',
    corBg: '#e0f2fe',
    corTexto: '#0369a1',
    corBorda: '#7dd3fc',
    ocultarNotas: false,
    isSystem: true,
  },
  {
    id: 'st-reprovado',
    label: 'Reprovado(a)',
    tipo: 'reprovado',
    corBg: '#fee2e2',
    corTexto: '#b91c1c',
    corBorda: '#fca5a5',
    ocultarNotas: false,
    isSystem: true,
  },
  {
    id: 'st-remanejado',
    label: 'Remanejado(a)',
    tipo: 'remanejado',
    corBg: '#fef3c7',
    corTexto: '#92400e',
    corBorda: '#fcd34d',
    ocultarNotas: true,
    isSystem: true,
  },
  {
    id: 'st-transferido',
    label: 'Transferido(a)',
    tipo: 'transferido',
    corBg: '#f1f5f9',
    corTexto: '#475569',
    corBorda: '#cbd5e1',
    ocultarNotas: true,
    isSystem: true,
  },
  {
    id: 'st-prog-continuada',
    label: 'Prog. Continuada',
    tipo: 'progressao_continuada',
    corBg: '#f0fdf4',
    corTexto: '#15803d',
    corBorda: '#86efac',
    ocultarNotas: true,
    isSystem: true,
  },
  {
    id: 'st-conselho',
    label: 'Aprovado(a) p/ Conselho',
    tipo: 'custom',
    corBg: '#e0e7ff',
    corTexto: '#3730a3',
    corBorda: '#a5b4fc',
    ocultarNotas: false,
  },
  {
    id: 'st-desistente',
    label: 'Desistente',
    tipo: 'custom',
    corBg: '#ffedd5',
    corTexto: '#9a3412',
    corBorda: '#fdba74',
    ocultarNotas: true,
  },
]

export const DEFAULT_ATA_GLOBAL_CONFIG: AtaGlobalConfig = {
  cabecalho: {
    logoDataUrl: IMPACTO_LOGO_DATA_URI,
    logoHeightPx: 72,
    nomeEscola: 'COLÉGIO IMPACTO DE EF',
    linhasAtos: [
      'Criação: Ata nº 01, de 11 de agosto de 1994.',
      'Ato de denominação: Ata nº 07/2015, de 29/09/2015.',
      'Aut. de funcionamento: Ens. Fundamental-Del. CEE/MS nº 12.195, de 07/10/2021.',
    ],
    endereco: 'Rua Alagoas, 1081 - B. Suíça - CAMPO GRANDE/MS',
    titulo: 'Ata de Resultados Finais',
    subtituloTemplate: 'Ano Letivo de {ano}',
    textoAberturaTemplate:
      'Aos {data_extenso}, terminou-se o processo de apuração dos Resultados Finais dos alunos do {serie} do {segmento}, Turno {turno}, turma {turma}, deste Estabelecimento de Ensino com os seguintes resultados:',
  },
  cabecalhosPerfis: [
    {
      id: 'cab-ef',
      nomePerfil: 'Ensino Fundamental (Padrão)',
      segmentos: ['EF1', 'EF2'],
      isDefault: true,
      cabecalho: {
        logoDataUrl: IMPACTO_LOGO_DATA_URI,
        logoHeightPx: 72,
        nomeEscola: 'COLÉGIO IMPACTO DE EF',
        linhasAtos: [
          'Criação: Ata nº 01, de 11 de agosto de 1994.',
          'Ato de denominação: Ata nº 07/2015, de 29/09/2015.',
          'Aut. de funcionamento: Ens. Fundamental-Del. CEE/MS nº 12.195, de 07/10/2021.',
        ],
        endereco: 'Rua Alagoas, 1081 - B. Suíça - CAMPO GRANDE/MS',
        titulo: 'Ata de Resultados Finais',
        subtituloTemplate: 'Ano Letivo de {ano}',
        textoAberturaTemplate:
          'Aos {data_extenso}, terminou-se o processo de apuração dos Resultados Finais dos alunos do {serie} do {segmento}, Turno {turno}, turma {turma}, deste Estabelecimento de Ensino com os seguintes resultados:',
      },
    },
  ],
  rodape: {
    mostrarNotaTabela: true,
    notaTabela:
      'O componente curricular Princípios Sociológicos de Convivência é de caráter não reprobatório, com presença obrigatória conforme o § 1º do Art. 70 do Regimento Escolar.',
    mostrarNotaPP: false,
    notaPP:
      'Aprovado com P.P: possibilita ao aluno avançar para o ano seguinte, suprindo, ao mesmo tempo, o ano para o qual foi promovido e o(s) componente(s) curriculare(s) da reprovação. (Inciso III do artigo 59 do Regimento Escolar).',
    mostrarNotaProgressao: false,
    notaProgressao:
      'Progressão Continuada, possibilita ao estudante a progressão do 1º (primeiro) para o 2º (segundo) ano do Ensino Fundamental, sem interrupções (Inciso I do Artigo 59 do Regimento Escolar). A avaliação é realizada através de Parecer descritivo.',
    textoEncerramento:
      'E, para constar, eu {assinatura_1_nome}, {assinatura_1_cargo}, lavrei a presente ata que vai assinada por mim e pela {assinatura_2_nome}, {assinatura_2_cargo} deste Colégio.',
    localData: 'Campo Grande-MS, {data_hoje}',
  },
  assinaturas: [
    {
      id: 'sig-1',
      nome: 'Giovana Lucila Chena Spironelli',
      cargo: 'Secretária',
      portaria: 'Portaria 005/2021',
      imagemDataUrl: null,
    },
    {
      id: 'sig-2',
      nome: 'Maria Aparecida G. Machado',
      cargo: 'Diretora',
      portaria: 'Portaria 001/2021',
      imagemDataUrl: null,
    },
  ],
  gradesPorSerieSegmento: {},
  statusOptions: DEFAULT_ATA_STATUS_OPTIONS,
  regraAprovacao: {
    notaCorte: 5.0,
    incluirIgualNoAprovado: true,
    maxPpDisciplinas: 3,
    formatoNota: 'ponto_2',
    exibirDezPorExtenso: true,
    simboloVazio: '—',
  },
  orientacaoImpressao: 'portrait',
  fonteTabelaPx: 10.5,
}

export function mergeAtaGlobalConfig(raw: any): AtaGlobalConfig {
  if (!raw || typeof raw !== 'object') return DEFAULT_ATA_GLOBAL_CONFIG
  const mergedBaseCab: AtaCabecalhoConfig = {
    ...DEFAULT_ATA_GLOBAL_CONFIG.cabecalho,
    ...(raw.cabecalho || {}),
    linhasAtos: Array.isArray(raw.cabecalho?.linhasAtos)
      ? raw.cabecalho.linhasAtos
      : DEFAULT_ATA_GLOBAL_CONFIG.cabecalho.linhasAtos,
  }

  const rawPerfis = Array.isArray(raw.cabecalhosPerfis) ? raw.cabecalhosPerfis : []
  const cabecalhosPerfis: AtaCabecalhoPerfil[] =
    rawPerfis.length > 0
      ? rawPerfis.map((p: any, idx: number) => ({
          id: String(p?.id || `cab-${idx}`),
          nomePerfil: String(p?.nomePerfil || `Cabeçalho ${idx + 1}`),
          segmentos: Array.isArray(p?.segmentos) ? p.segmentos.map(String) : [],
          isDefault: Boolean(p?.isDefault),
          cabecalho: {
            ...mergedBaseCab,
            ...(p?.cabecalho || {}),
            linhasAtos: Array.isArray(p?.cabecalho?.linhasAtos)
              ? p.cabecalho.linhasAtos
              : mergedBaseCab.linhasAtos,
          },
        }))
      : [
          {
            id: 'cab-ef',
            nomePerfil: 'Padrão Geral',
            segmentos: [],
            isDefault: true,
            cabecalho: mergedBaseCab,
          },
        ]

  return {
    cabecalho: mergedBaseCab,
    cabecalhosPerfis,
    rodape: {
      ...DEFAULT_ATA_GLOBAL_CONFIG.rodape,
      ...(raw.rodape || {}),
    },
    assinaturas:
      Array.isArray(raw.assinaturas) && raw.assinaturas.length > 0
        ? raw.assinaturas
        : DEFAULT_ATA_GLOBAL_CONFIG.assinaturas,
    gradesPorSerieSegmento:
      raw.gradesPorSerieSegmento && typeof raw.gradesPorSerieSegmento === 'object'
        ? raw.gradesPorSerieSegmento
        : {},
    statusOptions: (() => {
      if (Array.isArray(raw.statusOptions) && raw.statusOptions.length > 0) {
        const list: AtaStatusOption[] = [...raw.statusOptions]
        const hasProg = list.some(
          (s) =>
            s?.tipo === 'progressao_continuada' ||
            normStr(s?.label).includes('prog continuada') ||
            normStr(s?.label).includes('progressao continuada')
        )
        if (!hasProg) {
          const progDefault = DEFAULT_ATA_STATUS_OPTIONS.find(
            (s) => s.tipo === 'progressao_continuada'
          )
          if (progDefault) list.push(progDefault)
        }
        return list
      }
      return DEFAULT_ATA_STATUS_OPTIONS
    })(),
    regraAprovacao: {
      ...DEFAULT_ATA_GLOBAL_CONFIG.regraAprovacao,
      ...(raw.regraAprovacao || {}),
    },
    orientacaoImpressao:
      raw.orientacaoImpressao === 'landscape' ? 'landscape' : 'portrait',
    fonteTabelaPx:
      typeof raw.fonteTabelaPx === 'number' && raw.fonteTabelaPx >= 7 && raw.fonteTabelaPx <= 14
        ? raw.fonteTabelaPx
        : DEFAULT_ATA_GLOBAL_CONFIG.fonteTabelaPx,
  }
}

export function normStr(v: any): string {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

export function normalizeSubjectKey(name: string): string {
  return normStr(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function isIgnoredSubjectName(name: string): boolean {
  const n = normalizeSubjectKey(name)
  if (!n) return true
  if (n.includes('mhund') || n.includes('sae c') || n === 'sae' || n === 'saec') return true
  if (
    n.includes('colegio impacto') ||
    n.includes('boletim de avalia') ||
    n === 'componentes curriculares' ||
    n.includes('lcto notas') ||
    n === 'resultado' ||
    n === 'resultado final'
  ) {
    return true
  }
  return false
}

// Sinônimos comuns entre nomes no boletim e nomes na grade oficial da Ata
const SUBJECT_SYNONYM_GROUPS: string[][] = [
  ['lingua portuguesa', 'portugues', 'l portuguesa', 'lp'],
  ['matematica', 'mat'],
  ['ciencias', 'ciencias da natureza'],
  ['geografia', 'geo'],
  ['historia', 'hist'],
  ['redacao', 'producao de texto', 'producao textual'],
  ['arte', 'artes', 'educacao artistica'],
  [
    'principios sociologicos de convivencia',
    'psc principios sociologicos de convivencia',
    'psc principios sociologicos',
    'principios sociologicos',
    'princ sociologicos',
    'principios sociologicos e convivencia',
    'sociologia convivencia',
  ],
  ['educacao fisica', 'ed fisica', 'ed. fisica'],
  ['lingua inglesa', 'ingles', 'l inglesa'],
  ['lingua espanhola', 'espanhol', 'l espanhola'],
  ['ensino religioso', 'religiao'],
  ['biologia', 'bio'],
  ['fisica', 'fis'],
  ['quimica', 'qui'],
  ['filosofia', 'fil'],
  ['sociologia', 'soc'],
  ['literatura', 'lit'],
  ['projeto de vida', 'proj de vida'],
]

export function areSubjectsEquivalent(nameA: string, nameB: string, aliases: string[] = []): boolean {
  const a = normalizeSubjectKey(nameA)
  const b = normalizeSubjectKey(nameB)
  if (!a || !b) return false
  if (a === b) return true

  for (const al of aliases) {
    if (normalizeSubjectKey(al) === b) return true
  }

  for (const group of SUBJECT_SYNONYM_GROUPS) {
    const aIn = group.includes(a)
    const bIn = group.includes(b)
    if (aIn && bIn) return true
  }

  return false
}

export function buildGradeKey(segmento: string, serie: string): string {
  return `${normStr(segmento) || 'geral'}::${normStr(serie) || '__default__'}`
}

export function resolveTurmaMeta(turma: any, cfgNiveisEnsino: any[] = [], cfgSeries: any[] = []) {
  const serieRaw = String(turma?.serie || turma?.dados?.serie || '').trim()
  const segRaw = String(turma?.segmento || turma?.dados?.segmento || '').trim()
  const turnoRaw = String(turma?.turno || turma?.dados?.turno || '').trim()
  const nomeRaw = String(turma?.nome || '').trim()

  // Tenta descobrir o segmento completo caso venha abreviado (EF2 -> Ensino Fundamental)
  let segmentoDisplay = segRaw
  const nivelObj = (cfgNiveisEnsino || []).find(
    (n: any) =>
      normStr(n.codigo) === normStr(segRaw) ||
      normStr(n.nome) === normStr(segRaw) ||
      normStr(n.id) === normStr(segRaw)
  )
  if (nivelObj?.nome) {
    segmentoDisplay = nivelObj.nome
  } else {
    const segUp = segRaw.toUpperCase()
    if (segUp === 'EI') segmentoDisplay = 'Educação Infantil'
    else if (segUp === 'EF1' || segUp === 'EF I') segmentoDisplay = 'Ensino Fundamental I'
    else if (segUp === 'EF2' || segUp === 'EF II') segmentoDisplay = 'Ensino Fundamental II'
    else if (segUp === 'EF') segmentoDisplay = 'Ensino Fundamental'
    else if (segUp === 'EM') segmentoDisplay = 'Ensino Médio'
  }

  // Extrai letra/sufixo da turma se nome contiver série (ex: "7º Ano A" -> "A")
  let turmaLetra = nomeRaw
  if (serieRaw && nomeRaw.toLowerCase().startsWith(serieRaw.toLowerCase())) {
    const rest = nomeRaw.slice(serieRaw.length).replace(/^[\s\-–]+/, '').trim()
    if (rest) turmaLetra = rest
  }

  const serieObj = (cfgSeries || []).find(
    (s: any) => s.id === turma?.serieId || normStr(s.nome) === normStr(serieRaw)
  )

  return {
    serie: serieObj?.nome || serieRaw || nomeRaw,
    segmento: segRaw || nivelObj?.codigo || nivelObj?.nome || '',
    segmentoDisplay: segmentoDisplay || segRaw || 'Ensino Regular',
    turno: turnoRaw || 'Matutino',
    turmaNome: nomeRaw,
    turmaLetra,
  }
}

export function isPrimeiroAnoEF(
  turma: any,
  cfgNiveisEnsino: any[] = [],
  cfgSeries: any[] = []
): boolean {
  if (!turma) return false
  const meta = resolveTurmaMeta(turma, cfgNiveisEnsino, cfgSeries)
  const segNorm = normStr(meta.segmento)
  const segDispNorm = normStr(meta.segmentoDisplay)
  const serieNorm = normStr(meta.serie)
  const nomeNorm = normStr(meta.turmaNome)

  // Exclui explicitamente Ensino Médio, Educação Infantil e Fundamental II
  const nonEf1Segments = [
    'em',
    'ensino medio',
    'ei',
    'educacao infantil',
    'ef2',
    'ef ii',
    'ensino fundamental ii',
    'ensino fundamental 2',
  ]
  if (nonEf1Segments.includes(segNorm) || nonEf1Segments.includes(segDispNorm)) {
    return false
  }
  if (serieNorm.includes('serie') || nomeNorm.includes('serie') || nomeNorm.includes('medio') || nomeNorm.includes('infantil')) {
    return false
  }

  const isEfSeg =
    segNorm === 'ef1' ||
    segNorm === 'ef i' ||
    segNorm === 'ef' ||
    segNorm.includes('fundamental') ||
    segDispNorm === 'ef1' ||
    segDispNorm === 'ef i' ||
    segDispNorm === 'ef' ||
    segDispNorm.includes('fundamental') ||
    (!segNorm && !segDispNorm)

  if (!isEfSeg) return false

  const firstYearRegex = /(?:^|[^0-9])1\s*(?:o|º|°)?\s*ano(?:[^a-z0-9]|$)/
  return (
    firstYearRegex.test(serieNorm) ||
    firstYearRegex.test(nomeNorm) ||
    serieNorm === '1' ||
    serieNorm === '1o' ||
    serieNorm === '1º'
  )
}

function collectSegmentAliases(segValue: string, cfgNiveisEnsino: any[] = []): Set<string> {
  const aliases = new Set<string>()
  const add = (v?: string | null) => {
    const n = normStr(v)
    if (n) aliases.add(n)
  }

  add(segValue)
  const rawNorm = normStr(segValue)
  if (!rawNorm) return aliases

  for (const n of cfgNiveisEnsino || []) {
    if (
      normStr(n?.codigo) === rawNorm ||
      normStr(n?.nome) === rawNorm ||
      normStr(n?.id) === rawNorm
    ) {
      add(n.codigo)
      add(n.nome)
      add(n.id)
    }
  }

  if (rawNorm === 'ei' || rawNorm === 'educacao infantil') {
    add('ei')
    add('educacao infantil')
  } else if (
    rawNorm === 'ef1' ||
    rawNorm === 'ef i' ||
    rawNorm === 'ensino fundamental i' ||
    rawNorm === 'ensino fundamental 1' ||
    rawNorm === 'fundamental i' ||
    rawNorm === 'fundamental 1'
  ) {
    add('ef1')
    add('ef i')
    add('ensino fundamental i')
    add('ensino fundamental 1')
  } else if (
    rawNorm === 'ef2' ||
    rawNorm === 'ef ii' ||
    rawNorm === 'ensino fundamental ii' ||
    rawNorm === 'ensino fundamental 2' ||
    rawNorm === 'fundamental ii' ||
    rawNorm === 'fundamental 2'
  ) {
    add('ef2')
    add('ef ii')
    add('ensino fundamental ii')
    add('ensino fundamental 2')
  } else if (rawNorm === 'ef' || rawNorm === 'ensino fundamental') {
    add('ef')
    add('ensino fundamental')
  } else if (rawNorm === 'em' || rawNorm === 'ensino medio') {
    add('em')
    add('ensino medio')
  } else if (rawNorm === 'eja') {
    add('eja')
  }

  return aliases
}

export function resolveCabecalhoParaTurma(params: {
  turma?: any | null
  globalConfig: AtaGlobalConfig
  turmaOverride?: AtaTurmaOverride | null
  cfgNiveisEnsino?: any[]
}): {
  cabecalho: AtaCabecalhoConfig
  perfilId: string
  perfilNome: string
  origem: 'turma_custom' | 'turma_perfil' | 'segmento' | 'padrao'
} {
  const { turma, globalConfig, turmaOverride, cfgNiveisEnsino = [] } = params

  const perfis: AtaCabecalhoPerfil[] =
    globalConfig.cabecalhosPerfis && globalConfig.cabecalhosPerfis.length > 0
      ? globalConfig.cabecalhosPerfis
      : [
          {
            id: 'cabecalho-padrao',
            nomePerfil: 'Padrão da Escola',
            segmentos: [],
            isDefault: true,
            cabecalho: globalConfig.cabecalho,
          },
        ]

  const defaultPerfil = perfis.find((p) => p.isDefault) || perfis[0]

  // Determina qual perfil base seria aplicado pelo segmento da turma
  let segmentMatchedPerfil: AtaCabecalhoPerfil | undefined
  if (turma) {
    const segRaw = String(turma?.segmento || turma?.dados?.segmento || '').trim()
    const turmaAliases = collectSegmentAliases(segRaw, cfgNiveisEnsino)

    if (turmaAliases.size > 0) {
      // 1) Correspondência exata / por sinônimo direto (ex: EF1, EF2, EM, EI)
      segmentMatchedPerfil = perfis.find((perfil) =>
        (perfil.segmentos || []).some((seg) => {
          const perfilAliases = collectSegmentAliases(seg, cfgNiveisEnsino)
          for (const a of turmaAliases) {
            if (perfilAliases.has(a)) return true
          }
          return false
        })
      )

      // 2) Fallback: perfil marcado genericamente como "Ensino Fundamental" / "EF" para turmas EF1/EF2
      if (
        !segmentMatchedPerfil &&
        (turmaAliases.has('ef1') ||
          turmaAliases.has('ef2') ||
          turmaAliases.has('ensino fundamental i') ||
          turmaAliases.has('ensino fundamental ii'))
      ) {
        segmentMatchedPerfil = perfis.find((perfil) =>
          (perfil.segmentos || []).some((seg) => {
            const s = normStr(seg)
            return s === 'ef' || s === 'ensino fundamental'
          })
        )
      }
    }
  }

  // Perfil escolhido manualmente para a turma
  const manualPerfil = turmaOverride?.cabecalhoIdOverride
    ? perfis.find((p) => p.id === turmaOverride.cabecalhoIdOverride)
    : undefined

  const basePerfil = manualPerfil || segmentMatchedPerfil || defaultPerfil

  if (
    turmaOverride?.cabecalhoOverride &&
    Object.keys(turmaOverride.cabecalhoOverride).length > 0
  ) {
    return {
      cabecalho: {
        ...basePerfil.cabecalho,
        ...turmaOverride.cabecalhoOverride,
      },
      perfilId: basePerfil.id,
      perfilNome: basePerfil.nomePerfil,
      origem: 'turma_custom',
    }
  }

  if (manualPerfil) {
    return {
      cabecalho: manualPerfil.cabecalho,
      perfilId: manualPerfil.id,
      perfilNome: manualPerfil.nomePerfil,
      origem: 'turma_perfil',
    }
  }

  if (segmentMatchedPerfil) {
    return {
      cabecalho: segmentMatchedPerfil.cabecalho,
      perfilId: segmentMatchedPerfil.id,
      perfilNome: segmentMatchedPerfil.nomePerfil,
      origem: 'segmento',
    }
  }

  return {
    cabecalho: defaultPerfil.cabecalho || globalConfig.cabecalho,
    perfilId: defaultPerfil.id,
    perfilNome: defaultPerfil.nomePerfil,
    origem: 'padrao',
  }
}

export function resolveDisciplinasParaTurma(params: {
  turma: any
  gradesPorSerieSegmento: Record<string, AtaGradeKeyConfig>
  disciplinasOverride?: AtaDisciplinaItem[]
  disciplinasDetectadas?: string[]
  cfgDisciplinas?: any[]
  cfgNiveisEnsino?: any[]
}): {
  disciplinas: AtaDisciplinaItem[]
  source: 'turma_override' | 'serie_segmento' | 'segmento_padrao' | 'boletins_detectadas' | 'turma_cadastro' | 'erp_padrao'
} {
  const {
    turma,
    gradesPorSerieSegmento,
    disciplinasOverride,
    disciplinasDetectadas = [],
    cfgDisciplinas = [],
    cfgNiveisEnsino = [],
  } = params

  if (Array.isArray(disciplinasOverride) && disciplinasOverride.length > 0) {
    return {
      disciplinas: [...disciplinasOverride]
        .filter((d) => d?.nome && !isIgnoredSubjectName(d.nome))
        .sort((a, b) => a.ordem - b.ordem),
      source: 'turma_override',
    }
  }

  const meta = resolveTurmaMeta(turma, cfgNiveisEnsino)
  const segVariants = Array.from(
    new Set([meta.segmento, meta.segmentoDisplay].map(normStr).filter(Boolean))
  )
  const serieNorm = normStr(meta.serie)

  const entries = Object.values(gradesPorSerieSegmento || {})

  // 1. Match exato Segmento + Série
  if (serieNorm) {
    const exact = entries.find(
      (g) =>
        g.disciplinas?.length > 0 &&
        normStr(g.serie) === serieNorm &&
        (segVariants.length === 0 || segVariants.includes(normStr(g.segmento)))
    )
    if (exact) {
      return {
        disciplinas: [...exact.disciplinas]
          .filter((d) => d?.nome && !isIgnoredSubjectName(d.nome))
          .sort((a, b) => a.ordem - b.ordem),
        source: 'serie_segmento',
      }
    }
  }

  // 2. Match Padrão do Segmento
  const segDefault = entries.find(
    (g) =>
      g.disciplinas?.length > 0 &&
      (g.serie === '__default__' || !g.serie) &&
      segVariants.includes(normStr(g.segmento))
  )
  if (segDefault) {
    return {
      disciplinas: [...segDefault.disciplinas]
        .filter((d) => d?.nome && !isIgnoredSubjectName(d.nome))
        .sort((a, b) => a.ordem - b.ordem),
      source: 'segmento_padrao',
    }
  }

  // 3. Fallback: Disciplinas detectadas nos boletins importados/lançados da turma
  if (disciplinasDetectadas.length > 0) {
    const seen = new Set<string>()
    const deduped: AtaDisciplinaItem[] = []
    for (const rawNome of disciplinasDetectadas) {
      if (!rawNome || isIgnoredSubjectName(rawNome)) continue
      const key = normalizeSubjectKey(rawNome)
      if (!key || seen.has(key)) continue
      seen.add(key)
      deduped.push({
        id: `det-${deduped.length}-${key.replace(/\s+/g, '-')}`,
        nome: rawNome.trim().toUpperCase(),
        ordem: deduped.length,
        naoReprobatoria: normStr(rawNome).includes('principios sociologicos'),
      })
    }
    return {
      disciplinas: deduped,
      source: 'boletins_detectadas',
    }
  }

  // 4. Fallback: Disciplinas cadastradas na própria Turma
  if (Array.isArray(turma?.disciplinas) && turma.disciplinas.length > 0) {
    return {
      disciplinas: turma.disciplinas.map((d: any, idx: number) => ({
        id: d.id || `turma-disc-${idx}`,
        nome: String(d.nome || '').toUpperCase(),
        ordem: idx,
        naoReprobatoria: normStr(d.nome).includes('principios sociologicos'),
      })),
      source: 'turma_cadastro',
    }
  }

  // 5. Fallback: Disciplinas ativas do ERP filtradas pelo segmento
  const nivelCodigo =
    (cfgNiveisEnsino || []).find(
      (n: any) => segVariants.includes(normStr(n.nome)) || segVariants.includes(normStr(n.codigo))
    )?.codigo || meta.segmento

  const filteredCfg = (cfgDisciplinas || []).filter((d: any) => {
    if (d.situacao === 'inativa') return false
    if (!nivelCodigo || !Array.isArray(d.niveisEnsino) || d.niveisEnsino.length === 0) return true
    return d.niveisEnsino.some((ne: string) => normStr(ne) === normStr(nivelCodigo))
  })

  return {
    disciplinas: filteredCfg.map((d: any, idx: number) => ({
      id: d.id || `cfg-${idx}`,
      nome: String(d.nome || '').toUpperCase(),
      ordem: idx,
      naoReprobatoria: normStr(d.nome).includes('principios sociologicos'),
    })),
    source: 'erp_padrao',
  }
}

export interface NotaDisciplinaAtaResolved {
  disciplinaId: string
  disciplinaNome: string
  valorNum: number | null
  valorDisplay: string
  isManual: boolean
  isDispensado: boolean
  isAbaixoCorte: boolean
  naoReprobatoria: boolean
  fonte: 'media_anual' | 'bimestres' | 'manual' | 'oculto' | 'vazio'
  autoDisplay: string
  autoNum: number | null
}

export interface AlunoAtaRow {
  numeroChamada: string
  alunoId: string
  nome: string
  matricula: string
  statusCadastro: string
  vinculoStatus: 'cursando' | 'transferido' | 'remanejado' | 'inativo'
  vinculoLabel: string
  destinoTurma?: string
  notasPorDisciplina: Record<string, NotaDisciplinaAtaResolved>
  qtdAbaixoCorte: number
  disciplinasAbaixoCorte: string[]
  resultadoAutomatico: string
  resultadoFinal: string
  isResultadoManual: boolean
  statusMeta: AtaStatusOption
}

function parseDadosSafe(raw: any): Record<string, any> {
  if (!raw) return {}
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) || {}
    } catch {
      return {}
    }
  }
  return typeof raw === 'object' ? raw : {}
}

function extractBimNumber(raw: any): number {
  const m = String(raw || '').match(/([1-4])/)
  return m ? parseInt(m[1], 10) : 0
}

export function formatNotaAta(
  val: number | string | null | undefined,
  regra: AtaRegraAprovacao
): string {
  if (val === null || val === undefined || val === '') return regra.simboloVazio || '—'
  if (typeof val === 'string') {
    const trimmed = val.trim()
    if (!trimmed || isNotaPendente(trimmed)) return regra.simboloVazio || '—'
    if (isNotaDispensada(trimmed)) return 'Disp.'
    const num = parseNotaValor(trimmed)
    if (isNaN(num) || (!/[\d]/.test(trimmed) && trimmed.toLowerCase() !== 'dez')) {
      return trimmed
    }
    return formatNumericNotaAta(num, regra)
  }
  if (isNaN(val)) return regra.simboloVazio || '—'
  return formatNumericNotaAta(val, regra)
}

function formatNumericNotaAta(num: number, regra: AtaRegraAprovacao): string {
  const rounded = Math.round(num * 100) / 100
  if (regra.exibirDezPorExtenso && Math.abs(rounded - 10) < 0.001) {
    return 'Dez'
  }
  switch (regra.formatoNota) {
    case 'virgula_2':
      return rounded.toFixed(2).replace('.', ',')
    case 'virgula_1':
      return rounded.toFixed(1).replace('.', ',')
    case 'ponto_1':
      return rounded.toFixed(1)
    case 'ponto_2':
    default:
      return rounded.toFixed(2)
  }
}

export function isNotaAbaixoCorte(num: number, regra: AtaRegraAprovacao): boolean {
  const eps = 1e-6
  if (regra.incluirIgualNoAprovado) {
    // Passa quem tem >= notaCorte; reprova quem tem < notaCorte
    return num < regra.notaCorte - eps
  }
  // Passa estritamente > notaCorte; reprova quem tem <= notaCorte
  return num <= regra.notaCorte + eps
}

export function buildAtaRowsForTurma(params: {
  alunos: any[]
  disciplinas: AtaDisciplinaItem[]
  globalConfig: AtaGlobalConfig
  turmaOverride?: AtaTurmaOverride | null
  turma?: any | null
  cfgNiveisEnsino?: any[]
  cfgSeries?: any[]
}): AlunoAtaRow[] {
  const {
    alunos,
    disciplinas,
    globalConfig,
    turmaOverride,
    turma = null,
    cfgNiveisEnsino = [],
    cfgSeries = [],
  } = params
  const regra = globalConfig.regraAprovacao
  const statusOptions = globalConfig.statusOptions
  const ocultarSet = new Set(turmaOverride?.ocultarAlunosIds || [])
  const turmaIs1AnoEF = isPrimeiroAnoEF(turma, cfgNiveisEnsino, cfgSeries)

  // Combinar alunos do banco + eventuais alunos extras adicionados manualmente
  const extraAlunos = (turmaOverride?.alunosExtras || []).map((ex) => ({
    id: ex.id,
    nome: ex.nome,
    matricula: 'Manual',
    status: ex.status || 'ativo',
    vinculoTurma: { status: 'cursando', situacaoLabel: ex.status || 'Cursando' },
    boletins: [],
  }))

  const todosAlunos = [...(alunos || []), ...extraAlunos]
    .filter((a) => a && a.nome && !ocultarSet.has(String(a.id)))
    .sort((a, b) =>
      String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', {
        sensitivity: 'base',
      })
    )

  const findStatusOption = (label: string): AtaStatusOption => {
    const found = statusOptions.find((s) => normStr(s.label) === normStr(label))
    if (found) return found
    const info = resolveResultadoBoletim(label)
    if (info && label !== 'Sem Resultado') {
      return {
        id: `imported-${normStr(label)}`,
        label,
        tipo: 'custom',
        corBg: info.pillBg,
        corTexto: info.pillText,
        corBorda: info.borderColor,
        ocultarNotas: false,
      }
    }
    return {
      id: `custom-${normStr(label)}`,
      label,
      tipo: 'custom',
      corBg: '#f1f5f9',
      corTexto: '#475569',
      corBorda: '#cbd5e1',
      ocultarNotas: false,
    }
  }

  const getDefaultStatusLabel = (tipo: AtaStatusTipo, fallback: string) =>
    statusOptions.find((s) => s.tipo === tipo)?.label || fallback

  return todosAlunos.map((aluno, index) => {
    const numeroChamada = String(index + 1).padStart(2, '0')
    const alunoId = String(aluno.id)
    const vinculoStatus: AlunoAtaRow['vinculoStatus'] =
      aluno.vinculoTurma?.status || (aluno.status === 'inativo' ? 'transferido' : 'cursando')

    // Deduplica boletins do aluno (Média Anual + 1º..4º bimestre)
    const rawBoletins: any[] = Array.isArray(aluno.boletins) ? aluno.boletins : []
    let boletimAnual: any = null
    const bimsMap = new Map<number, any>()

    for (const b of rawBoletins) {
      const dados = parseDadosSafe(b.dados)
      const time = new Date(b.updated_at || b.created_at || 0).getTime()
      if (isBoletimMediaAnual({ ...b, parsedDados: dados })) {
        const prevTime = boletimAnual
          ? new Date(boletimAnual.updated_at || boletimAnual.created_at || 0).getTime()
          : -1
        if (!boletimAnual || time >= prevTime) {
          boletimAnual = { ...b, parsedDados: dados }
        }
      } else {
        const bimNum = extractBimNumber(b.bimestre || dados.bimestre)
        if (bimNum >= 1 && bimNum <= 4) {
          const prev = bimsMap.get(bimNum)
          const prevTime = prev ? new Date(prev.updated_at || prev.created_at || 0).getTime() : -1
          if (!prev || time >= prevTime) {
            bimsMap.set(bimNum, { ...b, parsedDados: dados, bimNum })
          }
        }
      }
    }

    const notasPorDisciplina: Record<string, NotaDisciplinaAtaResolved> = {}
    const manualNotasAluno = turmaOverride?.notasManuais?.[alunoId] || {}

    let qtdAbaixoCorte = 0
    const disciplinasAbaixoCorte: string[] = []
    let qtdAvaliadas = 0

    for (const disc of disciplinas) {
      let autoNum: number | null = null
      let autoDisplay = regra.simboloVazio || '—'
      let isDispensado = false
      let hasExameFinalAnual = false
      let fonte: NotaDisciplinaAtaResolved['fonte'] = 'vazio'

      const hasBoletimAnual = Boolean(
        boletimAnual && Array.isArray(boletimAnual.parsedDados?.disciplinas)
      )

      // 1. Tenta buscar do boletim de Média Anual (fonte exclusiva quando o aluno possui Média Anual)
      if (hasBoletimAnual) {
        const anualDiscs: any[] = boletimAnual.parsedDados.disciplinas
        const matched = anualDiscs.find(
          (bd) => bd?.nome && areSubjectsEquivalent(disc.nome, bd.nome, disc.aliases)
        )
        if (matched) {
          const resolved = resolveDisciplinaMediaAnualImportada(matched)
          if (resolved.isDispensado) {
            isDispensado = true
            autoDisplay = 'Disp.'
            fonte = 'media_anual'
          } else if (!resolved.isPending && resolved.mediaFNum !== null) {
            autoNum = resolved.mediaFNum
            autoDisplay = formatNotaAta(autoNum, regra)
            hasExameFinalAnual = Boolean(resolved.hasExameFinal)
            fonte = 'media_anual'
          }
        }
      } else if (bimsMap.size > 0) {
        // 2. Fallback: Calcula a partir dos bimestres lançados SOMENTE se o aluno não possuir Média Anual
        const bimList: BimestreNotaInfo[] = []
        for (const [bimNum, bol] of bimsMap.entries()) {
          const discsBol: any[] = Array.isArray(bol.parsedDados?.disciplinas)
            ? bol.parsedDados.disciplinas
            : []
          const matched = discsBol.find(
            (bd) => bd?.nome && areSubjectsEquivalent(disc.nome, bd.nome, disc.aliases)
          )
          if (matched) {
            const rawMedia = resolveMediaExibicao(matched.mediaG, matched.mediaF)
            if (isNotaDispensada(rawMedia)) {
              isDispensado = true
            } else if (rawMedia !== 'Pendente') {
              bimList.push({
                bimNum,
                valorStr: rawMedia,
                valorNum: parseNotaValor(rawMedia),
                lancado: true,
                rec: matched.rec,
              })
            }
          }
        }

        if (bimList.length > 0) {
          const calc = calcularMediaAnualDisciplina(bimList)
          autoNum = calc.mediaFNum
          autoDisplay = formatNotaAta(autoNum, regra)
          fonte = 'bimestres'
        } else if (isDispensado) {
          autoDisplay = 'Disp.'
          fonte = 'bimestres'
        }
      }

      // 3. Verifica edição manual pontual
      const manualRaw = manualNotasAluno[disc.id]
      const hasManual = manualRaw !== undefined
      let valorNum = autoNum
      let valorDisplay = autoDisplay
      let finalFonte: NotaDisciplinaAtaResolved['fonte'] = fonte

      if (hasManual) {
        finalFonte = 'manual'
        const trimmed = String(manualRaw).trim()
        if (!trimmed || isNotaPendente(trimmed)) {
          valorNum = null
          valorDisplay = regra.simboloVazio || '—'
        } else if (isNotaDispensada(trimmed)) {
          valorNum = null
          valorDisplay = 'Disp.'
          isDispensado = true
        } else if (trimmed.toLowerCase() === 'dez') {
          valorNum = 10
          valorDisplay = regra.exibirDezPorExtenso ? 'Dez' : formatNumericNotaAta(10, regra)
        } else {
          const parsed = parseNotaValor(trimmed)
          if (!isNaN(parsed) && /\d/.test(trimmed)) {
            valorNum = parsed
            valorDisplay = formatNotaAta(parsed, regra)
          } else {
            valorNum = null
            valorDisplay = trimmed
          }
        }
      }

      const effectiveRegra =
        !hasManual && hasExameFinalAnual
          ? { ...regra, notaCorte: 5.0 }
          : regra

      const isAbaixo =
        valorNum !== null && !disc.naoReprobatoria && isNotaAbaixoCorte(valorNum, effectiveRegra)

      if (valorNum !== null) {
        qtdAvaliadas++
        if (isAbaixo) {
          qtdAbaixoCorte++
          disciplinasAbaixoCorte.push(disc.nome)
        }
      }

      notasPorDisciplina[disc.id] = {
        disciplinaId: disc.id,
        disciplinaNome: disc.nome,
        valorNum,
        valorDisplay,
        isManual: hasManual,
        isDispensado,
        isAbaixoCorte: isAbaixo,
        naoReprobatoria: Boolean(disc.naoReprobatoria),
        fonte: finalFonte,
        autoDisplay,
        autoNum,
      }
    }

    // 4. Determinar Resultado Final diretamente da importação de Acadêmico > Notas
    const mapImportedResultado = (rawText: string): string => {
      const exactMatch = statusOptions.find((s) => normStr(s.label) === normStr(rawText))
      if (exactMatch) return exactMatch.label
      const info = resolveResultadoBoletim(rawText)
      if (!info) return rawText
      if (info.status === 'aprovado' || info.status === 'aprovado_exame') {
        return getDefaultStatusLabel('aprovado', rawText)
      }
      if (info.status === 'aprovado_pp') return getDefaultStatusLabel('pp', rawText)
      if (info.status === 'reprovado') return getDefaultStatusLabel('reprovado', rawText)
      return info.raw
    }

    const anualRawResultado = boletimAnual ? extractResultadoFromBoletim(boletimAnual) : null
    const anualInfo = anualRawResultado ? resolveResultadoBoletim(anualRawResultado) : null

    let bimRawResultado: string | null = null
    if (!anualRawResultado) {
      for (const bimNum of [4, 3, 2, 1]) {
        const b = bimsMap.get(bimNum)
        const cand = b ? extractResultadoFromBoletim(b) : null
        if (cand) {
          bimRawResultado = cand
          break
        }
      }
    }

    const rawImportedResultado = anualRawResultado || bimRawResultado
    const importedLabel = rawImportedResultado ? mapImportedResultado(rawImportedResultado) : null

    let resultadoAutomatico = ''
    if (vinculoStatus === 'transferido' || vinculoStatus === 'inativo') {
      resultadoAutomatico = getDefaultStatusLabel('transferido', 'Transferido(a)')
    } else if (vinculoStatus === 'remanejado') {
      resultadoAutomatico = getDefaultStatusLabel('remanejado', 'Remanejado(a)')
    } else if (turmaIs1AnoEF) {
      resultadoAutomatico = getDefaultStatusLabel('progressao_continuada', 'Prog. Continuada')
    } else if (importedLabel) {
      resultadoAutomatico = importedLabel
    } else {
      resultadoAutomatico = 'Sem Resultado'
    }

    const manualResultado = turmaOverride?.resultadosManuais?.[alunoId]
    const isResultadoManual = Boolean(manualResultado && manualResultado.trim() !== '')
    const resultadoFinal = isResultadoManual ? manualResultado!.trim() : resultadoAutomatico
    const statusMeta = findStatusOption(resultadoFinal)

    // Se o status final oculta notas (ex: Transferido, Remanejado, Desistente, Prog. Continuada), zera exibição para '—' (exceto se houver override manual explícito de nota)
    if (statusMeta.ocultarNotas) {
      qtdAbaixoCorte = 0
      disciplinasAbaixoCorte.length = 0
      for (const disc of disciplinas) {
        const cell = notasPorDisciplina[disc.id]
        if (cell && !cell.isManual) {
          cell.valorNum = null
          cell.valorDisplay = regra.simboloVazio || '—'
          cell.fonte = 'oculto'
          cell.isAbaixoCorte = false
        }
      }
    }

    return {
      numeroChamada,
      alunoId,
      nome: String(aluno.nome || '').trim(),
      matricula: String(aluno.matricula || aluno.id || '').trim(),
      statusCadastro: aluno.status || 'ativo',
      vinculoStatus,
      vinculoLabel: aluno.vinculoTurma?.situacaoLabel || '',
      destinoTurma: aluno.vinculoTurma?.destinoTurma,
      notasPorDisciplina,
      qtdAbaixoCorte,
      disciplinasAbaixoCorte,
      resultadoAutomatico,
      resultadoFinal,
      isResultadoManual,
      statusMeta,
    }
  })
}

const DIAS_EXTENSO: Record<number, string> = {
  1: 'primeiro',
  2: 'dois',
  3: 'três',
  4: 'quatro',
  5: 'cinco',
  6: 'seis',
  7: 'sete',
  8: 'oito',
  9: 'nove',
  10: 'dez',
  11: 'onze',
  12: 'doze',
  13: 'treze',
  14: 'quatorze',
  15: 'quinze',
  16: 'dezesseis',
  17: 'dezessete',
  18: 'dezoito',
  19: 'dezenove',
  20: 'vinte',
  21: 'vinte e um',
  22: 'vinte e dois',
  23: 'vinte e três',
  24: 'vinte e quatro',
  25: 'vinte e cinco',
  26: 'vinte e seis',
  27: 'vinte e sete',
  28: 'vinte e oito',
  29: 'vinte e nove',
  30: 'trinta',
  31: 'trinta e um',
}

const MESES_EXTENSO = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

export function formatDataPorExtensoPTBR(isoDate?: string): string {
  const target = isoDate ? new Date(`${isoDate}T12:00:00`) : new Date()
  if (isNaN(target.getTime())) return 'dezenove dias do mês de dezembro de ' + new Date().getFullYear()
  const dia = target.getDate()
  const mes = MESES_EXTENSO[target.getMonth()]
  const ano = target.getFullYear()
  const diaTxt = DIAS_EXTENSO[dia] || String(dia)
  const plural = dia === 1 ? 'dia' : 'dias'
  return `${diaTxt} ${plural} do mês de ${mes} de ${ano}`
}

export function formatDataSimplesPTBR(isoDate?: string): string {
  const target = isoDate ? new Date(`${isoDate}T12:00:00`) : new Date()
  if (isNaN(target.getTime())) return ''
  const dia = target.getDate()
  const mes = MESES_EXTENSO[target.getMonth()]
  const ano = target.getFullYear()
  return `${dia} de ${mes} de ${ano}`
}

export function interpolateAtaText(
  template: string,
  ctx: {
    ano: number | string
    serie: string
    segmento: string
    turno: string
    turma: string
    dataExtenso?: string
    dataHoje?: string
    assinaturas?: AtaAssinatura[]
    disciplinasNaoReprobatorias?: string[]
  }
): string {
  const sig1 = ctx.assinaturas?.[0]
  const sig2 = ctx.assinaturas?.[1]
  const naoRepr = (ctx.disciplinasNaoReprobatorias || []).join(', ')

  return String(template || '')
    .replaceAll('{ano}', String(ctx.ano || ''))
    .replaceAll('{serie}', ctx.serie || '')
    .replaceAll('{segmento}', ctx.segmento || '')
    .replaceAll('{turno}', ctx.turno || '')
    .replaceAll('{turma}', ctx.turma || '')
    .replaceAll('{data_extenso}', ctx.dataExtenso || formatDataPorExtensoPTBR())
    .replaceAll('{data_hoje}', ctx.dataHoje || formatDataSimplesPTBR())
    .replaceAll('{assinatura_1_nome}', sig1?.nome || 'Secretária')
    .replaceAll('{assinatura_1_cargo}', (sig1?.cargo || 'secretária').toLowerCase())
    .replaceAll('{assinatura_2_nome}', sig2?.nome || 'Diretora')
    .replaceAll('{assinatura_2_cargo}', sig2?.cargo || 'Diretora')
    .replaceAll('{disciplinas_nao_reprobatorias}', naoRepr || '—')
}

export interface VinculoTurmaResult {
  belongsToTurmaInYear: boolean
  status: 'cursando' | 'transferido' | 'remanejado' | 'inativo'
  situacaoLabel: string
  destinoTurma?: string
}

export function resolveVinculoAlunoTurma(params: {
  aluno: any
  turma: { id?: any; codigo?: any; nome?: any; ano?: any }
  anoStr: string
  turmasYearMap?: Map<string, string>
  turmasNameMap?: Map<string, string>
  hasBoletimNaTurma?: boolean
}): VinculoTurmaResult {
  const { aluno, turma, anoStr, turmasYearMap, turmasNameMap, hasBoletimNaTurma = false } = params
  const d = parseDadosSafe(aluno?.dados)

  const turmaIdNorm = normStr(turma?.id)
  const turmaCodNorm = normStr(turma?.codigo)
  const turmaNomeNorm = normStr(turma?.nome)
  const targetTokens = new Set([turmaIdNorm, turmaCodNorm, turmaNomeNorm].filter(Boolean))

  const matchesTurmaToken = (val: any): boolean => {
    const t = normStr(val)
    return Boolean(t && targetTokens.has(t))
  }

  const resolveTurmaLabel = (rawVal: any): string => {
    const s = String(rawVal ?? '').trim()
    if (!s) return ''
    return turmasNameMap?.get(normStr(s)) || s
  }

  const resolveEntryAno = (h: any): string => {
    const explicit = String(h?.anoLetivo || h?.ano || '').trim()
    if (explicit) return explicit
    const tok = h?.turmaId || h?.turma_id || h?.serieTurma || h?.turma
    if (tok && turmasYearMap) {
      return turmasYearMap.get(normStr(tok)) || ''
    }
    return ''
  }

  const hist: any[] = Array.isArray(d.historicoTurmas)
    ? d.historicoTurmas
    : Array.isArray(aluno?.historicoTurmas)
      ? aluno.historicoTurmas
      : []

  const histForYear = hist.filter((h: any) => {
    if (!h) return false
    const hAno = resolveEntryAno(h)
    return !anoStr || !hAno || hAno === anoStr
  })

  const matchedIndices: number[] = []
  histForYear.forEach((h: any, idx: number) => {
    const tok = h.turmaId || h.turma_id || h.serieTurma || h.turma
    const tokNome = h.serieTurma || h.turma
    if (matchesTurmaToken(tok) || matchesTurmaToken(tokNome)) {
      matchedIndices.push(idx)
    }
  })

  const studentStatusLower = normStr(aluno?.status)
  const directTok = aluno?.turma || aluno?.turma_id || d.turma || ''
  const directTurmaMatch =
    matchesTurmaToken(aluno?.turma) ||
    matchesTurmaToken(aluno?.turma_id) ||
    matchesTurmaToken(d.turma)
  const directAnoFromMap = directTok && turmasYearMap ? turmasYearMap.get(normStr(directTok)) || '' : ''
  const directAno = String(
    directAnoFromMap || aluno?.anoLetivo || aluno?.ano_letivo || d.anoLetivo || d.ano_letivo || ''
  ).trim()
  const directMatchById =
    (turmaIdNorm && (normStr(aluno?.turma) === turmaIdNorm || normStr(d.turma) === turmaIdNorm)) ||
    (turmaCodNorm && (normStr(aluno?.turma) === turmaCodNorm || normStr(d.turma) === turmaCodNorm))

  const directIsCurrentYear = !anoStr || !directAno || directAno === anoStr
  const belongsByHist = matchedIndices.length > 0
  const belongsByDirect = directTurmaMatch && (directMatchById || directIsCurrentYear)

  if (!belongsByHist && !belongsByDirect && !hasBoletimNaTurma) {
    return {
      belongsToTurmaInYear: false,
      status: 'cursando',
      situacaoLabel: '',
    }
  }

  const lastMatchedIdx = matchedIndices.length > 0 ? matchedIndices[matchedIndices.length - 1] : -1
  const matchedEntry = lastMatchedIdx >= 0 ? histForYear[lastMatchedIdx] : null
  const entrySituacao = String(matchedEntry?.situacao || matchedEntry?.status || '').trim()
  const entrySituacaoNorm = normStr(entrySituacao)

  const isExplicitExitSituacao =
    entrySituacaoNorm.includes('transferid') ||
    entrySituacaoNorm.includes('desistent') ||
    entrySituacaoNorm.includes('evadid') ||
    entrySituacaoNorm.includes('cancelad') ||
    entrySituacaoNorm.includes('trancad')

  // 1. Verifica se há vínculo POSTERIOR no mesmo ano em OUTRA turma -> Remanejado(a)
  if (lastMatchedIdx >= 0 && lastMatchedIdx < histForYear.length - 1) {
    const laterEntries = histForYear.slice(lastMatchedIdx + 1)
    const laterOther = laterEntries.find((le: any) => {
      const leTok = le?.turmaId || le?.turma_id || le?.serieTurma || le?.turma
      return leTok && !matchesTurmaToken(leTok)
    })
    if (laterOther) {
      if (isExplicitExitSituacao) {
        return {
          belongsToTurmaInYear: true,
          status: 'transferido',
          situacaoLabel: entrySituacaoNorm.includes('transferid') ? 'Transferido(a)' : entrySituacao,
        }
      }
      return {
        belongsToTurmaInYear: true,
        status: 'remanejado',
        situacaoLabel: 'Remanejado(a)',
        destinoTurma: resolveTurmaLabel(laterOther.serieTurma || laterOther.turma || laterOther.turmaId),
      }
    }
  }

  // 2. Situação explícita de remanejamento no vínculo desta turma
  if (entrySituacaoNorm.includes('remanejad')) {
    return {
      belongsToTurmaInYear: true,
      status: 'remanejado',
      situacaoLabel: entrySituacao || 'Remanejado(a)',
    }
  }

  // 3. Caso o aluno tenha vínculo/boletim nesta turma, mas seu campo direto `aluno.turma`
  // já aponta para OUTRA turma DO MESMO ANO -> foi trocado de turma (Remanejado(a))
  if (
    !directTurmaMatch &&
    directTok &&
    directIsCurrentYear &&
    (belongsByHist || hasBoletimNaTurma) &&
    !isExplicitExitSituacao
  ) {
    return {
      belongsToTurmaInYear: true,
      status: 'remanejado',
      situacaoLabel: 'Remanejado(a)',
      destinoTurma: resolveTurmaLabel(directTok),
    }
  }

  // 4. Situação explícita de saída / transferência no histórico
  if (isExplicitExitSituacao) {
    return {
      belongsToTurmaInYear: true,
      status: 'transferido',
      situacaoLabel: entrySituacaoNorm.includes('transferid') ? 'Transferido(a)' : entrySituacao,
    }
  }

  // 5. Aluno inativo (ou status transferido) -> SEMPRE aparece como Transferido(a)
  if (
    studentStatusLower === 'inativo' ||
    entrySituacaoNorm === 'inativo' ||
    studentStatusLower === 'transferido'
  ) {
    return {
      belongsToTurmaInYear: true,
      status: 'transferido',
      situacaoLabel: 'Transferido(a)',
    }
  }

  return {
    belongsToTurmaInYear: true,
    status: 'cursando',
    situacaoLabel: entrySituacao || 'Cursando',
  }
}

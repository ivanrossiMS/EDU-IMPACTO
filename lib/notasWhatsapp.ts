import {
  arredondarMediaImpacto,
  calcularMediaAnualDisciplina,
  isNotaPendente,
  parseNotaValor,
  resolveMediaExibicao,
  type BimestreNotaInfo,
  type ResultadoCalculoMediaAnual,
} from './notasEngine'
import { getWhatsAppShareUrl } from './whatsapp'

export type ModoComunicacaoNotas = 'nota_baixa' | 'recuperacao' | 'exame'

export type PeriodoReferenciaNotas =
  | '1º Bimestre'
  | '2º Bimestre'
  | '3º Bimestre'
  | '4º Bimestre'
  | 'media_anual'

export interface TemplateConfigNotas {
  nota_baixa: string
  recuperacao: string
  exame: string
}

export const DEFAULT_NOTAS_WHATSAPP_TEMPLATES: TemplateConfigNotas = {
  nota_baixa: `Olá, {responsavel}! 👋

O *{escola}* informa que, no fechamento de *{periodo}* ({ano}), o(a) estudante *{aluno}* ({turma}) ficou com nota abaixo da média (*{nota_corte}*) na(s) seguinte(s) disciplina(s):

{disciplinas}

{observacao_bloco}Contamos com a parceria da família para acompanhar os estudos e fortalecer o desempenho escolar. Nossa Coordenação Pedagógica está à disposição! 💙`,

  recuperacao: `Olá, {responsavel}! 📚

O *{escola}* informa que, com base na *Média Anual ({ano})*, o(a) estudante *{aluno}* ({turma}) deverá realizar *RECUPERAÇÃO* na(s) seguinte(s) disciplina(s):

{disciplinas}

{observacao_bloco}Pedimos atenção especial aos horários de revisão e às datas das avaliações. Em caso de dúvidas, entre em contato com a Coordenação Pedagógica! 💙`,

  exame: `Olá, {responsavel}! 📝

O *{escola}* informa que, com base na *Média Anual ({ano})*, o(a) estudante *{aluno}* ({turma}) encontra-se em *EXAME FINAL* na(s) seguinte(s) disciplina(s):

{disciplinas}

{observacao_bloco}Contamos com o apoio da família na organização dos estudos e pontualidade para a realização do Exame Final. Qualquer dúvida, nossa Coordenação Pedagógica está à disposição! 💙`,
}

export const MODOS_COMUNICACAO_META: Record<
  ModoComunicacaoNotas,
  {
    id: ModoComunicacaoNotas
    titulo: string
    subtitulo: string
    badge: string
    cor: string
    corBg: string
    corBorder: string
    forcaMediaAnual: boolean
  }
> = {
  nota_baixa: {
    id: 'nota_baixa',
    titulo: 'Notas Baixas',
    subtitulo: 'Bimestre específico ou Média Anual',
    badge: 'Desempenho',
    cor: '#dc2626',
    corBg: '#fef2f2',
    corBorder: '#fecaca',
    forcaMediaAnual: false,
  },
  recuperacao: {
    id: 'recuperacao',
    titulo: 'Recuperação',
    subtitulo: 'Baseado na Média Anual',
    badge: 'Média Anual',
    cor: '#d97706',
    corBg: '#fffbeb',
    corBorder: '#fde68a',
    forcaMediaAnual: true,
  },
  exame: {
    id: 'exame',
    titulo: 'Exame Final',
    subtitulo: 'Baseado na Média Anual',
    badge: 'Média Anual',
    cor: '#7c3aed',
    corBg: '#f5f3ff',
    corBorder: '#ddd6fe',
    forcaMediaAnual: true,
  },
}

export const VARIAVEIS_TEMPLATE_NOTAS: Array<{ tag: string; desc: string }> = [
  { tag: '{responsavel}', desc: 'Nome do responsável' },
  { tag: '{primeiro_nome_responsavel}', desc: '1º nome do responsável' },
  { tag: '{aluno}', desc: 'Nome completo do aluno' },
  { tag: '{primeiro_nome_aluno}', desc: '1º nome do aluno' },
  { tag: '{turma}', desc: 'Turma do aluno' },
  { tag: '{ano}', desc: 'Ano letivo' },
  { tag: '{periodo}', desc: 'Bimestre ou Média Anual' },
  { tag: '{nota_corte}', desc: 'Média mínima (ex: 7,0)' },
  { tag: '{qtd_disciplinas}', desc: 'Qtd. de disciplinas' },
  { tag: '{disciplinas}', desc: 'Lista detalhada das disciplinas' },
  { tag: '{disciplinas_simples}', desc: 'Disciplinas separadas por vírgula' },
  { tag: '{media_global}', desc: 'Média global do aluno' },
  { tag: '{observacao_bloco}', desc: 'Bloco com datas/orientações' },
  { tag: '{escola}', desc: 'Nome da escola' },
]

export interface StudentWhatsappContact {
  id: string
  nome: string
  papel: string
  telefoneRaw: string
  telefoneNorm: string
  telefoneDisplay: string
  prioridade: number
}

export interface DisciplinaEmAlerta {
  nome: string
  notaNum: number
  notaFormatada: string
  recStr?: string | null
  bimestersResumo?: Array<{ bimNum: number; valorStr: string; lancado: boolean }>
  calculoAnual?: ResultadoCalculoMediaAnual
}

export interface AvaliacaoAlunoComunicacao {
  aluno: any
  alunoIdNorm: string
  turmaId: string
  turmaNome: string
  segmento: string
  periodoLabel: string
  isAnual: boolean
  disciplinasAlerta: DisciplinaEmAlerta[]
  totalDisciplinasAvaliadas: number
  mediaGlobal: number
  contatos: StudentWhatsappContact[]
  contatoPrincipal: StudentWhatsappContact | null
  bimestresLancados: number[]
}

export interface RegistroEnvioNotasWhatsapp {
  chave: string
  alunoId: string
  alunoNome: string
  modo: ModoComunicacaoNotas
  periodo: PeriodoReferenciaNotas
  enviadoEm: string
  enviadoPor: string
  telefone: string
  responsavel: string
  disciplinas: string[]
}

export function normalizeStudentRefId(val: any): string {
  const str = String(val ?? '').trim()
  if (!str) return ''
  return str.replace(/^0+/, '') || str
}

export function normalizeBimestreNumero(raw: any): number {
  if (!raw) return 0
  const m = String(raw).match(/([1-4])/)
  return m ? parseInt(m[1], 10) : 0
}

export function normalizeBrWhatsappPhone(raw: any): string {
  let digits = String(raw ?? '').replace(/\D/g, '')
  if (!digits) return ''
  // Remove 0 à esquerda de DDD (ex: 067999999999 -> 67999999999)
  if (digits.startsWith('0') && digits.length >= 11 && digits.length <= 12) {
    digits = digits.slice(1)
  }
  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`
  }
  // Número brasileiro válido: 55 + DDD (2) + 8 ou 9 dígitos = 12 ou 13 dígitos
  // Também aceita números internacionais >= 10 dígitos
  if (digits.length < 10 || digits.length > 15) return ''
  return digits
}

export function formatBrPhoneDisplay(raw: any): string {
  const norm = normalizeBrWhatsappPhone(raw)
  if (!norm) return String(raw ?? '').trim()
  const local = norm.startsWith('55') && (norm.length === 12 || norm.length === 13) ? norm.slice(2) : norm
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`
  }
  return `+${norm}`
}

export function extractStudentWhatsappContacts(aluno: any): StudentWhatsappContact[] {
  if (!aluno) return []

  const candidates: Array<{
    nome: string
    papel: string
    telefone: string
    prioridade: number
  }> = []

  const resps = Array.isArray(aluno.responsaveis) ? aluno.responsaveis : []
  for (const r of resps) {
    if (!r) continue
    const tel = r.telefone || r.celular || r.whatsapp || ''
    if (!tel) continue
    const parentescoLower = String(r.parentesco || '').toLowerCase()
    let prioridade = 50
    let papel = r.parentesco || 'Responsável'
    if (r.isPedagogico || r.respPedagogico) {
      prioridade = 10
      papel = r.parentesco ? `${r.parentesco} (Pedagógico)` : 'Resp. Pedagógico'
    } else if (parentescoLower.includes('mãe') || parentescoLower.includes('mae')) {
      prioridade = 20
    } else if (parentescoLower.includes('pai')) {
      prioridade = 25
    } else if (r.isFinanceiro || r.respFinanceiro) {
      prioridade = 30
      papel = r.parentesco ? `${r.parentesco} (Financeiro)` : 'Resp. Financeiro'
    }
    candidates.push({
      nome: String(r.nome || 'Responsável').trim(),
      papel,
      telefone: String(tel).trim(),
      prioridade,
    })
  }

  const d = aluno.dados || {}
  const fallbacks: Array<{ nome: string; papel: string; tel: any; prioridade: number }> = [
    {
      nome: aluno.responsavelPedagogico || d.responsavelPedagogico || aluno.responsavel || 'Responsável',
      papel: 'Resp. Cadastrado',
      tel: aluno.celular_responsavel || d.celular_responsavel || d.telResponsavel || d.telefoneResponsavel,
      prioridade: 40,
    },
    {
      nome: aluno.mae || d.nomeMae || d.mae || 'Mãe',
      papel: 'Mãe',
      tel: d.telMae || d.celularMae || d.telefone_mae,
      prioridade: 22,
    },
    {
      nome: aluno.pai || d.nomePai || d.pai || 'Pai',
      papel: 'Pai',
      tel: d.telPai || d.celularPai || d.telefone_pai,
      prioridade: 28,
    },
    {
      nome: aluno.nome || 'Aluno(a)',
      papel: 'Telefone do Aluno',
      tel: aluno.telefone || d.telefone || d.celular,
      prioridade: 90,
    },
  ]

  for (const fb of fallbacks) {
    if (fb.tel) {
      candidates.push({
        nome: String(fb.nome || 'Responsável').trim(),
        papel: fb.papel,
        telefone: String(fb.tel).trim(),
        prioridade: fb.prioridade,
      })
    }
  }

  candidates.sort((a, b) => a.prioridade - b.prioridade)

  const seenPhones = new Set<string>()
  const result: StudentWhatsappContact[] = []

  for (const c of candidates) {
    const norm = normalizeBrWhatsappPhone(c.telefone)
    if (!norm || seenPhones.has(norm)) continue
    seenPhones.add(norm)
    result.push({
      id: `${norm}-${result.length}`,
      nome: c.nome || 'Responsável',
      papel: c.papel,
      telefoneRaw: c.telefone,
      telefoneNorm: norm,
      telefoneDisplay: formatBrPhoneDisplay(norm),
      prioridade: c.prioridade,
    })
  }

  return result
}

export function isAlunoAtivoParaComunicacao(aluno: any): boolean {
  const status = String(aluno?.status || 'ativo').trim().toLowerCase()
  return (
    status !== 'inativo' &&
    status !== 'cancelado' &&
    status !== 'transferido' &&
    status !== 'desistente' &&
    status !== 'trancado'
  )
}

export function formatNotaPtBr(val: number, casas = 1): string {
  if (isNaN(val)) return '0,0'
  return val.toFixed(casas).replace('.', ',')
}

export function getFirstName(fullName: string | undefined | null, fallback = ''): string {
  const clean = String(fullName || '').trim()
  if (!clean) return fallback
  const first = clean.split(/\s+/)[0]
  if (!first) return fallback
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
}

export function formatarListaDisciplinasWhatsApp(
  disciplinas: DisciplinaEmAlerta[],
  opts: {
    incluirNota?: boolean
    detalharBimestres?: boolean
    isAnual?: boolean
  } = {}
): string {
  const { incluirNota = true, detalharBimestres = false, isAnual = false } = opts
  if (!disciplinas || disciplinas.length === 0) return '• Nenhuma disciplina listada'

  return disciplinas
    .map((d) => {
      if (!incluirNota) {
        return `• *${d.nome}*`
      }
      const labelMedia = isAnual ? 'Média Anual' : 'Média'
      let line = `• *${d.nome}* — ${labelMedia}: *${d.notaFormatada}*`
      if (isAnual && detalharBimestres && d.bimestersResumo && d.bimestersResumo.length > 0) {
        const bimsText = d.bimestersResumo
          .filter((b) => b.lancado)
          .map((b) => `${b.bimNum}ºB: ${b.valorStr}`)
          .join(' | ')
        if (bimsText) {
          line += ` _(${bimsText})_`
        }
      } else if (!isAnual && d.recStr && !isNotaPendente(d.recStr)) {
        line += ` _(Rec: ${d.recStr})_`
      }
      return line
    })
    .join('\n')
}

export function formatarMensagemNotasWhatsApp(
  template: string,
  params: {
    responsavel?: string
    aluno: string
    turma: string
    ano: string | number
    periodoLabel: string
    notaCorte: number
    disciplinas: DisciplinaEmAlerta[]
    mediaGlobal: number
    observacaoExtra?: string
    escola?: string
    incluirNota?: boolean
    detalharBimestres?: boolean
    isAnual?: boolean
  }
): string {
  const rawTemplate = (template || '').trim() || DEFAULT_NOTAS_WHATSAPP_TEMPLATES.nota_baixa
  const responsavel = (params.responsavel || 'Responsável').trim()
  const primeiroResp = getFirstName(responsavel, 'Responsável')
  const aluno = (params.aluno || 'Estudante').trim()
  const primeiroAluno = getFirstName(aluno, 'Estudante')
  const turma = (params.turma || '').trim()
  const ano = String(params.ano || new Date().getFullYear()).trim()
  const periodo = (params.periodoLabel || 'Bimestre').trim()
  const notaCorte = formatNotaPtBr(params.notaCorte, 1)
  const qtdDisciplinas = String(params.disciplinas.length)
  const disciplinasLista = formatarListaDisciplinasWhatsApp(params.disciplinas, {
    incluirNota: params.incluirNota ?? true,
    detalharBimestres: params.detalharBimestres ?? false,
    isAnual: params.isAnual ?? false,
  })
  const disciplinasSimples = params.disciplinas.map((d) => d.nome).join(', ')
  const mediaGlobal = formatNotaPtBr(params.mediaGlobal, 1)
  const obsClean = (params.observacaoExtra || '').trim()
  const observacaoBloco = obsClean ? `📌 *Informações / Datas:* ${obsClean}\n\n` : ''
  const escola = (params.escola || 'Colégio Impacto').trim()

  const replacements: Record<string, string> = {
    '{responsavel}': responsavel,
    '{primeiro_nome_responsavel}': primeiroResp,
    '{aluno}': aluno,
    '{primeiro_nome_aluno}': primeiroAluno,
    '{turma}': turma,
    '{ano}': ano,
    '{periodo}': periodo,
    '{nota_corte}': notaCorte,
    '{qtd_disciplinas}': qtdDisciplinas,
    '{disciplinas}': disciplinasLista,
    '{disciplinas_simples}': disciplinasSimples,
    '{media_global}': mediaGlobal,
    '{observacao}': obsClean,
    '{observacao_bloco}': observacaoBloco,
    '{escola}': escola,
  }

  let msg = rawTemplate
  for (const [tag, value] of Object.entries(replacements)) {
    msg = msg.replaceAll(tag, value)
  }

  return msg
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

export function buildNotasWhatsappUrl(phone: string, message: string): string {
  const norm = normalizeBrWhatsappPhone(phone)
  return getWhatsAppShareUrl(norm, message)
}

export interface AvaliarTurmaParams {
  alunos: any[]
  boletins: any[]
  turmas: any[]
  anoLetivo: number | string
  periodo: PeriodoReferenciaNotas
  notaMinimaFaixa: number // ex: 0.0
  notaMaximaCorte: number // ex: 7.0 (estritamente menor que notaMaximaCorte)
  turmaFiltroId?: string | null
  segmentoFiltro?: string
  preferirMediaGeralBimestre?: boolean
  incluirInativos?: boolean
}

export function avaliarAlunosParaComunicacao(
  params: AvaliarTurmaParams
): AvaliacaoAlunoComunicacao[] {
  const {
    alunos,
    boletins,
    turmas,
    anoLetivo,
    periodo,
    notaMinimaFaixa,
    notaMaximaCorte,
    turmaFiltroId,
    segmentoFiltro = 'todos',
    preferirMediaGeralBimestre = false,
    incluirInativos = false,
  } = params

  const anoStr = String(anoLetivo).trim()
  const turmasDoAno = (turmas || []).filter((t) => String(t.ano) === anoStr)
  const turmasMap = new Map<string, any>()
  for (const t of turmasDoAno) {
    if (t.id) turmasMap.set(String(t.id), t)
    if (t.codigo) turmasMap.set(String(t.codigo), t)
    if (t.nome) turmasMap.set(String(t.nome).toLowerCase(), t)
  }

  const turmaFiltroObj = turmaFiltroId
    ? turmas.find((t) => String(t.id) === String(turmaFiltroId) || String(t.nome) === String(turmaFiltroId))
    : null

  // Indexa e deduplica boletins do ano por aluno_id normalizado + bimNum
  const boletinsPorAluno = new Map<string, Map<number, any>>()

  for (const b of boletins || []) {
    if (!b) continue
    let dados = b.dados
    if (typeof dados === 'string') {
      try {
        dados = JSON.parse(dados)
      } catch {
        dados = {}
      }
    } else if (!dados) {
      dados = {}
    }

    const turmaDoBoletim = turmasMap.get(String(b.turma_id || b.turma || ''))
    const boletimAno = dados.ano ? String(dados.ano).trim() : (turmaDoBoletim?.ano ? String(turmaDoBoletim.ano) : '')
    if (boletimAno && boletimAno !== anoStr) continue
    if (!boletimAno && !turmaDoBoletim) continue

    const bimNum = normalizeBimestreNumero(b.bimestre || dados.bimestre)
    if (bimNum < 1 || bimNum > 4) continue

    const alunoRef = normalizeStudentRefId(b.aluno_id || b.alunoId)
    if (!alunoRef) continue

    let bimsMap = boletinsPorAluno.get(alunoRef)
    if (!bimsMap) {
      bimsMap = new Map<number, any>()
      boletinsPorAluno.set(alunoRef, bimsMap)
    }

    const prev = bimsMap.get(bimNum)
    if (!prev) {
      bimsMap.set(bimNum, { ...b, parsedDados: dados, bimNum })
    } else {
      const prevTime = new Date(prev.updated_at || prev.created_at || 0).getTime()
      const curTime = new Date(b.updated_at || b.created_at || 0).getTime()
      if (curTime >= prevTime) {
        bimsMap.set(bimNum, { ...b, parsedDados: dados, bimNum })
      }
    }
  }

  const isAnual = periodo === 'media_anual'
  const targetBimNum = isAnual ? 0 : normalizeBimestreNumero(periodo)
  const periodoLabel = isAnual ? 'Média Anual' : periodo
  const eps = 1e-6

  const resultados: AvaliacaoAlunoComunicacao[] = []
  const seenAlunos = new Set<string>()

  for (const aluno of alunos || []) {
    if (!aluno) continue
    if (!incluirInativos && !isAlunoAtivoParaComunicacao(aluno)) continue

    const idNorm = normalizeStudentRefId(aluno.id)
    const matNorm = normalizeStudentRefId(aluno.matricula || aluno.codigo)
    const alunoKey = idNorm || matNorm
    if (!alunoKey || seenAlunos.has(alunoKey)) continue

    const bimsMap =
      boletinsPorAluno.get(idNorm) ||
      (matNorm ? boletinsPorAluno.get(matNorm) : undefined)

    if (!bimsMap || bimsMap.size === 0) continue

    // Resolve turma do aluno no ano letivo
    const firstBoletim = Array.from(bimsMap.values())[0]
    const alunoTurmaRef = String(aluno.turma || aluno.turma_id || firstBoletim?.turma_id || '').trim()
    const turmaObj =
      turmasMap.get(alunoTurmaRef) ||
      turmasMap.get(alunoTurmaRef.toLowerCase()) ||
      turmasMap.get(String(firstBoletim?.turma_id || '')) ||
      null

    // Se estamos filtrando por turma específica, garante correspondência
    if (turmaFiltroObj) {
      const targetTid = String(turmaFiltroObj.id)
      const matchesAlunoTurma =
        String(aluno.turma || '') === targetTid ||
        String(aluno.turma_id || '') === targetTid ||
        String(aluno.turma_nome || '').toLowerCase() === String(turmaFiltroObj.nome || '').toLowerCase()
      const matchesBoletimTurma = Array.from(bimsMap.values()).some(
        (b) => String(b.turma_id || '') === targetTid
      )
      if (!matchesAlunoTurma && !matchesBoletimTurma) continue
    } else if (turmasDoAno.length > 0 && !turmaObj) {
      // Se o aluno tem boletim só de outro ano/turma não listada no ano selecionado
      const anyBoletimInYear = Array.from(bimsMap.values()).some((b) =>
        turmasMap.has(String(b.turma_id || ''))
      )
      if (!anyBoletimInYear) continue
    }

    const segmento = String(turmaObj?.dados?.segmento || aluno.segmento || '').trim()
    if (segmentoFiltro !== 'todos' && segmento !== segmentoFiltro) continue

    const turmaNome =
      turmaObj?.nome || firstBoletim?.turmaNome || aluno.turma_nome || 'Sem Turma'
    const turmaId = String(turmaObj?.id || firstBoletim?.turma_id || aluno.turma || '')

    const bimestresLancados = Array.from(bimsMap.keys()).sort((a, b) => a - b)

    let disciplinasAlerta: DisciplinaEmAlerta[] = []
    let totalDisciplinasAvaliadas = 0
    let mediaGlobal = 0

    if (isAnual) {
      const discMap = new Map<string, { nome: string; bimesters: BimestreNotaInfo[] }>()
      const sortedBimsRecords = Array.from(bimsMap.values()).sort((a, b) => a.bimNum - b.bimNum)

      for (const b of sortedBimsRecords) {
        const discList = b.parsedDados?.disciplinas || []
        for (const d of discList) {
          if (!d?.nome) continue
          const normKey = String(d.nome).trim().toUpperCase()
          if (!discMap.has(normKey)) {
            discMap.set(normKey, { nome: String(d.nome).trim(), bimesters: [] })
          }
          const entry = discMap.get(normKey)!
          const rawVal = preferirMediaGeralBimestre
            ? resolveMediaExibicao(d.mediaG, d.mediaF)
            : resolveMediaExibicao(d.mediaF, d.mediaG)
          const isLancado = rawVal !== 'Pendente'
          const num = isLancado ? parseNotaValor(rawVal) : 0

          entry.bimesters.push({
            bimNum: b.bimNum,
            bimNome: `${b.bimNum}º Bimestre`,
            valorStr: isLancado ? rawVal : '—',
            valorNum: num,
            lancado: isLancado,
            avm: d.avm,
            avb: d.avb,
            simulado: d.simulado,
            bonus: d.pntBonu || d.bonus,
            rec: d.rec,
          })
        }
      }

      const mediasValidas: number[] = []
      discMap.forEach((entry) => {
        const sorted = [...entry.bimesters].sort((a, b) => a.bimNum - b.bimNum)
        const lancados = sorted.filter((x) => x.lancado)
        if (lancados.length === 0) return

        const calculo = calcularMediaAnualDisciplina(sorted)
        mediasValidas.push(calculo.mediaFNum)
        totalDisciplinasAvaliadas++

        if (
          calculo.mediaFNum >= notaMinimaFaixa - eps &&
          calculo.mediaFNum < notaMaximaCorte - eps
        ) {
          disciplinasAlerta.push({
            nome: entry.nome,
            notaNum: calculo.mediaFNum,
            notaFormatada: calculo.mediaAnualFormatada,
            bimestersResumo: sorted.map((x) => ({
              bimNum: x.bimNum,
              valorStr: x.valorStr,
              lancado: x.lancado,
            })),
            calculoAnual: calculo,
          })
        }
      })

      if (mediasValidas.length > 0) {
        const avg = mediasValidas.reduce((acc, v) => acc + v, 0) / mediasValidas.length
        mediaGlobal = arredondarMediaImpacto(avg)
      }
    } else {
      const b = bimsMap.get(targetBimNum)
      if (!b) continue
      const discList = b.parsedDados?.disciplinas || []
      const mediasValidas: number[] = []

      for (const d of discList) {
        if (!d?.nome) continue
        const rawVal = preferirMediaGeralBimestre
          ? resolveMediaExibicao(d.mediaG, d.mediaF)
          : resolveMediaExibicao(d.mediaF, d.mediaG)
        if (rawVal === 'Pendente') continue

        const notaNum = parseNotaValor(rawVal)
        mediasValidas.push(notaNum)
        totalDisciplinasAvaliadas++

        if (notaNum >= notaMinimaFaixa - eps && notaNum < notaMaximaCorte - eps) {
          disciplinasAlerta.push({
            nome: String(d.nome).trim(),
            notaNum,
            notaFormatada: formatNotaPtBr(notaNum, 1),
            recStr: !isNotaPendente(d.rec) ? String(d.rec).trim() : null,
          })
        }
      }

      if (mediasValidas.length > 0) {
        const avg = mediasValidas.reduce((acc, v) => acc + v, 0) / mediasValidas.length
        mediaGlobal = parseFloat(avg.toFixed(1))
      }
    }

    if (disciplinasAlerta.length === 0) continue

    disciplinasAlerta.sort((a, b) => a.notaNum - b.notaNum || a.nome.localeCompare(b.nome, 'pt-BR'))

    const contatos = extractStudentWhatsappContacts(aluno)
    seenAlunos.add(alunoKey)

    resultados.push({
      aluno,
      alunoIdNorm: alunoKey,
      turmaId,
      turmaNome,
      segmento,
      periodoLabel,
      isAnual,
      disciplinasAlerta,
      totalDisciplinasAvaliadas,
      mediaGlobal,
      contatos,
      contatoPrincipal: contatos[0] || null,
      bimestresLancados,
    })
  }

  resultados.sort(
    (a, b) =>
      a.turmaNome.localeCompare(b.turmaNome, 'pt-BR') ||
      String(a.aluno.nome || '').localeCompare(String(b.aluno.nome || ''), 'pt-BR')
  )

  return resultados
}

export function buildEnvioKey(
  alunoId: string,
  modo: ModoComunicacaoNotas,
  periodo: PeriodoReferenciaNotas
): string {
  const effectivePeriodo = modo === 'nota_baixa' ? periodo : 'media_anual'
  return `${normalizeStudentRefId(alunoId)}__${modo}__${effectivePeriodo}`
}

export function exportComunicacoesCsv(
  itens: AvaliacaoAlunoComunicacao[],
  modo: ModoComunicacaoNotas,
  periodo: PeriodoReferenciaNotas,
  enviosMap: Record<string, RegistroEnvioNotasWhatsapp>
) {
  const headers = [
    'Turma',
    'Matrícula',
    'Aluno',
    'Tipo Comunicação',
    'Período',
    'Qtd. Disciplinas',
    'Disciplinas e Médias',
    'Média Global',
    'Responsável',
    'WhatsApp',
    'Status Envio',
    'Enviado Em',
  ]

  const rows = itens.map((item) => {
    const key = buildEnvioKey(item.alunoIdNorm, modo, periodo)
    const envio = enviosMap[key]
    const discs = item.disciplinasAlerta.map((d) => `${d.nome} (${d.notaFormatada})`).join(' | ')
    return [
      item.turmaNome,
      item.aluno.matricula || item.aluno.id || '',
      item.aluno.nome || '',
      MODOS_COMUNICACAO_META[modo].titulo,
      item.periodoLabel,
      String(item.disciplinasAlerta.length),
      discs,
      formatNotaPtBr(item.mediaGlobal, 1),
      item.contatoPrincipal?.nome || '',
      item.contatoPrincipal?.telefoneDisplay || '',
      envio ? 'Enviado' : 'Pendente',
      envio?.enviadoEm ? new Date(envio.enviadoEm).toLocaleString('pt-BR') : '',
    ]
  })

  const escapeCsv = (cell: string) => `"${String(cell || '').replace(/"/g, '""')}"`
  const csvContent =
    '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCsv).join(';')).join('\r\n')

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `comunicacao_${modo}_${periodo.replace(/\s+/g, '_').toLowerCase()}.csv`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

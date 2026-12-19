import {
  formatBrPhoneDisplay,
  getFirstName,
  normalizeBrWhatsappPhone,
} from './notasWhatsapp'
import { getWhatsAppShareUrl } from './whatsapp'

export type ModoLinkComunidade = 'unico' | 'por_segmento'
export type ModoAberturaWhatsapp = 'web' | 'app'

export interface SegmentLinkEntry {
  link: string
  nomeComunidade: string
}

export interface WhatsAppComunidadeConfig {
  modoLink: ModoLinkComunidade
  linkGlobal: string
  nomeComunidadeGlobal: string
  linksPorSegmento: Record<string, SegmentLinkEntry>
  fallbackParaGlobal: boolean
  templateMensagem: string
  modoAbertura: ModoAberturaWhatsapp
  updatedAt?: string
  updatedBy?: string
}

export interface RegistroEnvioComunidade {
  id?: string
  responsavel_id: string
  campanha_chave: string
  segmento?: string | null
  link_comunidade: string
  telefone_normalizado: string
  telefone_exibicao?: string | null
  responsavel_nome?: string | null
  status: 'enviado' | 'ignorado'
  enviado_por?: string | null
  enviado_em: string
  observacao?: string | null
}

export type PhoneQualityStatus = 'valid_mobile' | 'possible_landline' | 'missing_or_invalid'

export interface ResolvedResponsavelPhone {
  raw: string
  norm: string
  display: string
  status: PhoneQualityStatus
  canSend: boolean
}

export interface StudentLinkSummary {
  id: string
  nome: string
  turmaNome: string
  segmento: string
  inativo: boolean
  parentesco: string
  isFinanceiro: boolean
  isPedagogico: boolean
  isOutro: boolean
}

export interface ComunidadeDispatchItem {
  itemKey: string
  responsavel: any
  responsavelId: string
  responsavelNome: string
  cpf: string
  createdAt: string | null
  ultimoVinculoEm: string | null
  isResponsavelInativo: boolean
  isFinanceiro: boolean
  isPedagogico: boolean
  isOutro: boolean
  phone: ResolvedResponsavelPhone
  alunosResumo: StudentLinkSummary[]
  turmasLabels: string[]
  segmentoAlvo: string | null
  isFallbackGlobal: boolean
  campanhaChave: string
  linkComunidade: string
  nomeComunidade: string
  envio: RegistroEnvioComunidade | null
}

export const CONFIG_WHATSAPP_COMUNIDADE_KEY = 'cfgWhatsAppComunidade'
export const LOCAL_WHATSAPP_COMUNIDADE_STORAGE_KEY = 'impacto_whatsapp_comunidade_cfg_v1'

export const DEFAULT_WHATSAPP_COMUNIDADE_TEMPLATE = `Olá, {primeiro_nome}! 👋💙

O *{escola}* convida você, responsável por *{alunos}*, para entrar na nossa *{nome_comunidade}* no WhatsApp!

Por lá compartilhamos comunicados oficiais, avisos importantes, eventos e informações do dia a dia escolar com mais praticidade. 📢

🔗 *Toque no link abaixo para entrar:*

{link_comunidade}

Qualquer dúvida, nossa Secretaria está à disposição! ✨`

export const DEFAULT_WHATSAPP_COMUNIDADE_CONFIG: WhatsAppComunidadeConfig = {
  modoLink: 'unico',
  linkGlobal: '',
  nomeComunidadeGlobal: 'Comunidade Oficial de Pais e Responsáveis',
  linksPorSegmento: {},
  fallbackParaGlobal: true,
  templateMensagem: DEFAULT_WHATSAPP_COMUNIDADE_TEMPLATE,
  modoAbertura: 'web',
}

export const VARIAVEIS_TEMPLATE_COMUNIDADE: Array<{ tag: string; desc: string }> = [
  { tag: '{primeiro_nome}', desc: '1º nome do responsável' },
  { tag: '{responsavel}', desc: 'Nome completo do responsável' },
  { tag: '{alunos}', desc: 'Nome(s) do(s) aluno(s)' },
  { tag: '{primeiro_nome_alunos}', desc: '1º nome dos alunos' },
  { tag: '{turmas}', desc: 'Turma(s) vinculada(s)' },
  { tag: '{segmento}', desc: 'Segmento escolar' },
  { tag: '{nome_comunidade}', desc: 'Nome da comunidade' },
  { tag: '{link_comunidade}', desc: 'Link de convite do WhatsApp' },
  { tag: '{escola}', desc: 'Nome da escola' },
]

export function makeEnvioMapKey(responsavelId: string, campanhaChave: string): string {
  return `${String(responsavelId).trim()}::${String(campanhaChave || 'geral').trim()}`
}

export function validateWhatsappCommunityUrl(raw: string): {
  valid: boolean
  isOfficialWhatsappLink: boolean
  normalized: string
  message?: string
} {
  const trimmed = String(raw || '').trim()
  if (!trimmed) {
    return {
      valid: false,
      isOfficialWhatsappLink: false,
      normalized: '',
      message: 'Informe o link da comunidade.',
    }
  }
  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      isOfficialWhatsappLink: false,
      normalized: trimmed,
      message: 'O link não pode conter espaços.',
    }
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        isOfficialWhatsappLink: false,
        normalized: trimmed,
        message: 'O link deve começar com https://',
      }
    }
    const host = parsed.hostname.toLowerCase()
    const isWhatsappHost =
      host === 'chat.whatsapp.com' ||
      host === 'whatsapp.com' ||
      host.endsWith('.whatsapp.com')
    return {
      valid: true,
      isOfficialWhatsappLink: isWhatsappHost,
      normalized: trimmed,
      message: isWhatsappHost
        ? undefined
        : 'Link válido, mas não pertence ao domínio oficial chat.whatsapp.com / whatsapp.com.',
    }
  } catch {
    return {
      valid: false,
      isOfficialWhatsappLink: false,
      normalized: trimmed,
      message: 'URL inválida. Ex.: https://chat.whatsapp.com/AbCdEf123456',
    }
  }
}

export function classifyResponsavelPhone(resp: any): ResolvedResponsavelPhone {
  const d = resp?.dados || {}
  const raw = String(
    resp?.telefone ||
      resp?.celular ||
      d?.telefone ||
      d?.celular ||
      d?.whatsapp ||
      ''
  ).trim()

  if (!raw) {
    return {
      raw: '',
      norm: '',
      display: '',
      status: 'missing_or_invalid',
      canSend: false,
    }
  }

  const norm = normalizeBrWhatsappPhone(raw)
  if (!norm) {
    return {
      raw,
      norm: '',
      display: raw,
      status: 'missing_or_invalid',
      canSend: false,
    }
  }

  const display = formatBrPhoneDisplay(norm)

  // Verifica se é possível telefone fixo brasileiro (55 + DDD(2) + 8 dígitos sem o 9 inicial)
  if (norm.startsWith('55') && norm.length === 12) {
    const localNum = norm.slice(4) // 8 dígitos após DDD
    const firstDigit = localNum.charAt(0)
    if (['2', '3', '4', '5'].includes(firstDigit)) {
      return {
        raw,
        norm,
        display,
        status: 'possible_landline',
        canSend: true,
      }
    }
  }

  return {
    raw,
    norm,
    display,
    status: 'valid_mobile',
    canSend: true,
  }
}

function normalizeLookupText(val: any): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function resolveTurmaESegmentoAluno(
  aluno: any,
  turmas: any[]
): { turmaNome: string; segmento: string } {
  const rawTurma = String(aluno?.turma || aluno?.dados?.turma || '').trim()
  const rawTurmaId = String(aluno?.turma_id || aluno?.dados?.turma_id || '').trim()
  const rawSeg = String(aluno?.segmento || aluno?.dados?.segmento || '').trim()

  const normTurma = normalizeLookupText(rawTurma)
  const normTurmaId = normalizeLookupText(rawTurmaId)

  let matchedTurma: any = null
  if (Array.isArray(turmas) && turmas.length > 0 && (normTurma || normTurmaId)) {
    matchedTurma = turmas.find((t: any) => {
      if (!t) return false
      const tId = normalizeLookupText(t.id)
      const tCod = normalizeLookupText(t.codigo)
      const tNome = normalizeLookupText(t.nome)
      return (
        (normTurmaId && (tId === normTurmaId || tCod === normTurmaId)) ||
        (normTurma && (tId === normTurma || tCod === normTurma || tNome === normTurma))
      )
    })
  }

  const turmaNome = String(matchedTurma?.nome || rawTurma || '').trim()
  const segmento = String(
    matchedTurma?.dados?.segmento || matchedTurma?.segmento || rawSeg || ''
  ).trim()

  return { turmaNome, segmento }
}

export function formatListPtBr(items: string[]): string {
  const clean = Array.from(new Set(items.map((i) => i.trim()).filter(Boolean)))
  if (clean.length === 0) return ''
  if (clean.length === 1) return clean[0]
  if (clean.length === 2) return `${clean[0]} e ${clean[1]}`
  return `${clean.slice(0, -1).join(', ')} e ${clean[clean.length - 1]}`
}

export function buildCampanhaChave(
  modoLink: ModoLinkComunidade,
  segmento?: string | null
): string {
  if (modoLink === 'por_segmento' && segmento && segmento.trim()) {
    return `segmento:${segmento.trim()}`
  }
  return 'geral'
}

export function buildDispatchTargets(params: {
  responsaveis: any[]
  turmas: any[]
  config: WhatsAppComunidadeConfig
  enviosMap: Record<string, RegistroEnvioComunidade>
  incluirAlunosInativos?: boolean
}): ComunidadeDispatchItem[] {
  const { responsaveis, turmas, config, enviosMap, incluirAlunosInativos = false } = params
  const result: ComunidadeDispatchItem[] = []

  for (const resp of responsaveis || []) {
    if (!resp?.id) continue
    const respId = String(resp.id).trim()
    const rawLinks: any[] =
      (incluirAlunosInativos ? resp.todosAlunosVinculados : resp.alunosVinculados) ||
      resp.alunosVinculados ||
      resp.todosAlunosVinculados ||
      []

    const alunosResumo: StudentLinkSummary[] = rawLinks
      .filter((a: any) => (incluirAlunosInativos ? true : !a?.inativo))
      .map((a: any) => {
        const { turmaNome, segmento } = resolveTurmaESegmentoAluno(a, turmas)
        return {
          id: String(a?.id || ''),
          nome: String(a?.nome || 'Estudante').trim(),
          turmaNome,
          segmento,
          inativo: a?.inativo === true,
          parentesco: String(a?.parentesco || '').trim(),
          isFinanceiro: a?.isFinanceiro === true,
          isPedagogico: a?.isPedagogico === true,
          isOutro: a?.isOutro === true,
        }
      })

    const allSourceLinks = rawLinks.length > 0 ? rawLinks : resp.todosAlunosVinculados || []
    const isFinanceiro =
      resp.isFinanceiro === true || allSourceLinks.some((a: any) => a?.isFinanceiro === true)
    const isPedagogico =
      resp.isPedagogico === true || allSourceLinks.some((a: any) => a?.isPedagogico === true)
    const isOutro = resp.isOutro === true || allSourceLinks.some((a: any) => a?.isOutro === true)

    const phone = classifyResponsavelPhone(resp)
    const cpf = String(resp.cpf || resp.dados?.cpf || '').trim()
    const baseFields = {
      responsavel: resp,
      responsavelId: respId,
      responsavelNome: String(resp.nome || 'Responsável').trim(),
      cpf,
      createdAt: resp.created_at || null,
      ultimoVinculoEm: resp.ultimoVinculoEm || null,
      isResponsavelInativo: resp.status === 'inativo' || resp.acessoInativo === true,
      isFinanceiro,
      isPedagogico,
      isOutro,
      phone,
    }

    if (config.modoLink === 'unico') {
      const campanhaChave = 'geral'
      const envio = enviosMap[makeEnvioMapKey(respId, campanhaChave)] || null
      const segs = Array.from(new Set(alunosResumo.map((a) => a.segmento).filter(Boolean)))
      const turmasLabels = Array.from(
        new Set(alunosResumo.map((a) => a.turmaNome).filter(Boolean))
      )
      result.push({
        ...baseFields,
        itemKey: `${respId}::${campanhaChave}`,
        alunosResumo,
        turmasLabels,
        segmentoAlvo: segs.length > 0 ? formatListPtBr(segs) : null,
        isFallbackGlobal: false,
        campanhaChave,
        linkComunidade: String(config.linkGlobal || '').trim(),
        nomeComunidade:
          String(config.nomeComunidadeGlobal || '').trim() ||
          'Comunidade Oficial de Pais e Responsáveis',
        envio,
      })
      continue
    }

    // Modo 'por_segmento': agrupa os alunos por segmento/campanha efetiva
    const gruposPorCampanha = new Map<
      string,
      {
        segmentoLabel: string | null
        isFallbackGlobal: boolean
        link: string
        nomeComunidade: string
        alunos: StudentLinkSummary[]
      }
    >()

    const ensureBucket = (
      campanhaChave: string,
      info: {
        segmentoLabel: string | null
        isFallbackGlobal: boolean
        link: string
        nomeComunidade: string
      },
      aluno?: StudentLinkSummary
    ) => {
      const existing = gruposPorCampanha.get(campanhaChave)
      if (existing) {
        if (aluno) existing.alunos.push(aluno)
        return
      }
      gruposPorCampanha.set(campanhaChave, {
        ...info,
        alunos: aluno ? [aluno] : [],
      })
    }

    if (alunosResumo.length === 0) {
      ensureBucket('geral', {
        segmentoLabel: null,
        isFallbackGlobal: true,
        link: config.fallbackParaGlobal ? String(config.linkGlobal || '').trim() : '',
        nomeComunidade:
          String(config.nomeComunidadeGlobal || '').trim() ||
          'Comunidade Oficial de Pais e Responsáveis',
      })
    } else {
      for (const alu of alunosResumo) {
        const seg = alu.segmento
        const segCfg = seg ? config.linksPorSegmento?.[seg] : undefined
        const segLink = String(segCfg?.link || '').trim()

        if (seg && segLink) {
          const ch = buildCampanhaChave('por_segmento', seg)
          ensureBucket(
            ch,
            {
              segmentoLabel: seg,
              isFallbackGlobal: false,
              link: segLink,
              nomeComunidade:
                String(segCfg?.nomeComunidade || '').trim() || `Comunidade ${seg}`,
            },
            alu
          )
        } else if (config.fallbackParaGlobal && String(config.linkGlobal || '').trim()) {
          ensureBucket(
            'geral',
            {
              segmentoLabel: seg || null,
              isFallbackGlobal: true,
              link: String(config.linkGlobal || '').trim(),
              nomeComunidade:
                String(config.nomeComunidadeGlobal || '').trim() ||
                'Comunidade Oficial de Pais e Responsáveis',
            },
            alu
          )
        } else {
          // Sem link configurado para este segmento (mostra na fila como pendente de configuração)
          const ch = seg ? buildCampanhaChave('por_segmento', seg) : 'geral'
          ensureBucket(
            ch,
            {
              segmentoLabel: seg || null,
              isFallbackGlobal: false,
              link: '',
              nomeComunidade: seg ? `Comunidade ${seg}` : config.nomeComunidadeGlobal,
            },
            alu
          )
        }
      }
    }

    for (const [campanhaChave, bucket] of gruposPorCampanha.entries()) {
      const envio = enviosMap[makeEnvioMapKey(respId, campanhaChave)] || null
      const turmasLabels = Array.from(
        new Set(bucket.alunos.map((a) => a.turmaNome).filter(Boolean))
      )
      result.push({
        ...baseFields,
        itemKey: `${respId}::${campanhaChave}`,
        alunosResumo: bucket.alunos,
        turmasLabels,
        segmentoAlvo: bucket.segmentoLabel,
        isFallbackGlobal: bucket.isFallbackGlobal,
        campanhaChave,
        linkComunidade: bucket.link,
        nomeComunidade: bucket.nomeComunidade,
        envio,
      })
    }
  }

  return result
}

export function formatarMensagemComunidadeWhatsapp(
  template: string | null | undefined,
  params: {
    responsavel: string
    alunos: string[]
    turmas: string[]
    segmento?: string | null
    nomeComunidade: string
    linkComunidade: string
    escola?: string
  }
): string {
  let msg = (template || '').trim() || DEFAULT_WHATSAPP_COMUNIDADE_TEMPLATE
  const responsavel = (params.responsavel || 'Responsável').trim()
  const primeiroNome = getFirstName(responsavel, 'Responsável')
  const alunosClean = params.alunos.map((a) => a.trim()).filter(Boolean)
  const alunosTexto = alunosClean.length > 0 ? formatListPtBr(alunosClean) : ''
  const primeiroNomeAlunos =
    alunosClean.length > 0
      ? formatListPtBr(alunosClean.map((a) => getFirstName(a, a)))
      : ''
  const turmasTexto =
    params.turmas.length > 0 ? formatListPtBr(params.turmas) : 'nossa escola'
  const segmento = (params.segmento || 'Comunidade Escolar').trim()
  const nomeComunidade =
    (params.nomeComunidade || '').trim() || 'Comunidade Oficial de Pais e Responsáveis'
  const linkComunidade = (params.linkComunidade || '').trim()
  const escola = (params.escola || 'Colégio Impacto').trim()

  if (!alunosTexto) {
    msg = msg
      .replace(/,\s*responsável por\s*\*?\{alunos\}\*?/gi, '')
      .replace(/,\s*responsável por\s*\*?\{primeiro_nome_alunos\}\*?/gi, '')
      .replace(/\s*referente ao\(à\) estudante\s*\*?\{alunos\}\*?/gi, '')
  }

  const replacements: Record<string, string> = {
    '{primeiro_nome}': primeiroNome,
    '{responsavel}': responsavel,
    '{alunos}': alunosTexto || 'seu(sua) filho(a)',
    '{primeiro_nome_alunos}': primeiroNomeAlunos || 'seu(sua) filho(a)',
    '{turmas}': turmasTexto,
    '{segmento}': segmento,
    '{nome_comunidade}': nomeComunidade,
    '{link_comunidade}': linkComunidade || '[Configure o link da comunidade]',
    '{escola}': escola,
  }

  for (const [tag, val] of Object.entries(replacements)) {
    msg = msg.replaceAll(tag, val)
  }

  return msg.replace(/\n{3,}/g, '\n\n').trim()
}

export function buildWhatsappCommunitySendUrl(
  phone: string,
  text: string,
  modoAbertura: ModoAberturaWhatsapp = 'web'
): string {
  const norm = normalizeBrWhatsappPhone(phone)
  if (!norm) return ''
  if (modoAbertura === 'app') {
    return `whatsapp://send?phone=${norm}&text=${encodeURIComponent(text)}`
  }
  return getWhatsAppShareUrl(norm, text)
}

export function getLocalDateRangeIsoBounds(
  dataInicio?: string,
  dataFim?: string
): { startIso: string; endIso: string } {
  let startIso = ''
  let endIso = ''

  if (dataInicio && /^\d{4}-\d{2}-\d{2}$/.test(dataInicio)) {
    const [y, m, d] = dataInicio.split('-').map(Number)
    startIso = new Date(y, m - 1, d, 0, 0, 0, 0).toISOString()
  }
  if (dataFim && /^\d{4}-\d{2}-\d{2}$/.test(dataFim)) {
    const [y, m, d] = dataFim.split('-').map(Number)
    endIso = new Date(y, m - 1, d, 23, 59, 59, 999).toISOString()
  }

  return { startIso, endIso }
}

export function getTodayLocalYyyyMmDd(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function shiftLocalDaysYyyyMmDd(daysDelta: number): string {
  const now = new Date()
  now.setDate(now.getDate() + daysDelta)
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getFirstDayOfCurrentMonthYyyyMmDd(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  return `${y}-${m}-01`
}

export function exportComunidadeCsv(items: ComunidadeDispatchItem[]): string {
  const headers = [
    'ID Responsavel',
    'Responsavel',
    'Telefone Exibicao',
    'WhatsApp (+55)',
    'Qualidade Telefone',
    'Tipos',
    'Alunos Vinculados',
    'Turmas',
    'Segmento Alvo',
    'Link Comunidade',
    'Status Convite',
    'Enviado Em',
    'Enviado Por',
    'Data Cadastro',
  ]

  const escapeCsv = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`

  const rows = items.map((it) => {
    const tipos = [
      it.isPedagogico ? 'Pedagógico' : '',
      it.isFinanceiro ? 'Financeiro' : '',
      it.isOutro ? 'Outro' : '',
    ]
      .filter(Boolean)
      .join(' / ')

    const statusLabel =
      it.envio?.status === 'enviado'
        ? 'Enviado'
        : it.envio?.status === 'ignorado'
          ? 'Ignorado'
          : 'Pendente'

    const qualLabel =
      it.phone.status === 'valid_mobile'
        ? 'Celular válido'
        : it.phone.status === 'possible_landline'
          ? 'Possível fixo'
          : 'Sem WhatsApp'

    return [
      escapeCsv(it.responsavelId),
      escapeCsv(it.responsavelNome),
      escapeCsv(it.phone.display || ''),
      escapeCsv(it.phone.norm ? `+${it.phone.norm}` : ''),
      escapeCsv(qualLabel),
      escapeCsv(tipos || '-'),
      escapeCsv(it.alunosResumo.map((a) => a.nome).join('; ')),
      escapeCsv(it.turmasLabels.join('; ')),
      escapeCsv(it.segmentoAlvo || 'Geral'),
      escapeCsv(it.linkComunidade),
      escapeCsv(statusLabel),
      escapeCsv(it.envio?.enviado_em ? new Date(it.envio.enviado_em).toLocaleString('pt-BR') : ''),
      escapeCsv(it.envio?.enviado_por || ''),
      escapeCsv(it.createdAt ? new Date(it.createdAt).toLocaleDateString('pt-BR') : ''),
    ].join(',')
  })

  return '\uFEFF' + [headers.join(','), ...rows].join('\n')
}

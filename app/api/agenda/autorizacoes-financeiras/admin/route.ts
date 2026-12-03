import { NextResponse } from 'next/server'
import crypto from 'crypto'
import { requireStaff } from '@/lib/server/authGuard'
import { createAdminClient } from '@/lib/server/supabaseServerFactory'
import { getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { clearPerfilAcessoCache } from '@/lib/server/perfilAcessoCache'
import { sendPushNotification } from '@/lib/server/pushService'
import { isValidStudentPhoto } from '@/lib/utils'
import {
  SCHOOL_TIMEZONE,
  formatDateTimeSchoolBR,
  maskCpfDisplay,
} from '@/lib/autorizacoes/saidaSozinhoUtils'

export const dynamic = 'force-dynamic'

export type FinanceiroAcaoTipo = 'AUTORIZAR' | 'REVOGAR'
export type FinanceiroOrigemTipo = 'agenda_digital' | 'gestao_escolar'

export interface AdminFinanceiroMovimento {
  id: string
  protocolo: string
  hashVerificacao: string
  acao: FinanceiroAcaoTipo
  autorizado: boolean
  atualRespFinanceiro: boolean
  isRegistroVigente: boolean
  isHoje: boolean
  is7Dias: boolean
  dataHoraIso: string
  dataHoraFormatada: string
  alunoId: string
  alunoNome: string
  alunoMatricula: string
  alunoTurma: string
  alunoFoto: string | null
  titularNome: string
  concessorId: string
  concessorNome: string
  concessorParentesco: string
  concessorEmail: string
  concessorTelefone: string
  concessorCpfMascarado: string
  concessorIsTitular: boolean
  autorizadoId: string
  autorizadoNome: string
  autorizadoParentesco: string
  autorizadoEmail: string
  autorizadoTelefone: string
  autorizadoCpfMascarado: string
  autorizadoFoto: string | null
  autorizadoIsTitular: boolean
  motivo: string
  ip: string
  userAgent: string
  dispositivoResumo: string
  origem: FinanceiroOrigemTipo
  outrosAlunosCompartilhados: { id: string; nome: string; turma: string }[]
}

export interface AdminFinanceiroDelegadoItem {
  responsavelId: string
  nome: string
  parentesco: string
  email: string
  telefone: string
  cpfMascarado: string
  foto: string | null
  ativoAtualmente: boolean
  isTitular: boolean
  ultimaAcao: FinanceiroAcaoTipo | 'VINCULO_DIRETO'
  ultimaDataIso: string
  ultimaDataFormatada: string
  ultimoConcessorNome: string
  ultimoConcessorParentesco: string
  ultimoProtocolo: string
  ultimoMotivo: string
  origem: FinanceiroOrigemTipo
  totalMovimentacoes: number
  ultimoMovimento: AdminFinanceiroMovimento | null
  historico: AdminFinanceiroMovimento[]
}

export interface AdminFinanceiroAlunoResumo {
  alunoId: string
  alunoNome: string
  alunoMatricula: string
  alunoTurma: string
  alunoFoto: string | null
  titularNome: string
  titularParentesco: string
  titularEmail: string
  titularTelefone: string
  titularCpfMascarado: string
  ativosCount: number
  revogadosCount: number
  ultimaMovimentacaoIso: string
  ultimaMovimentacaoFormatada: string
  delegados: AdminFinanceiroDelegadoItem[]
}

function normalizeTextKey(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function parseUserAgentResumo(uaRaw?: string | null): string {
  const ua = String(uaRaw || '').trim()
  if (!ua) return 'Dispositivo não identificado'
  const lower = ua.toLowerCase()
  if (lower.includes('capacitor') || lower.includes('impacto')) {
    if (lower.includes('android')) return 'App Impacto • Android'
    if (lower.includes('iphone') || lower.includes('ipad') || lower.includes('ios')) return 'App Impacto • iOS'
    return 'App Agenda Digital'
  }
  let browser = 'Navegador Web'
  if (lower.includes('edg/')) browser = 'Edge'
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera'
  else if (lower.includes('chrome/') && !lower.includes('edg/')) browser = 'Chrome'
  else if (lower.includes('safari/') && !lower.includes('chrome/')) browser = 'Safari'
  else if (lower.includes('firefox/')) browser = 'Firefox'

  let os = ''
  if (lower.includes('iphone')) os = 'iPhone'
  else if (lower.includes('ipad')) os = 'iPad'
  else if (lower.includes('android')) os = 'Android'
  else if (lower.includes('mac os x') || lower.includes('macintosh')) os = 'macOS'
  else if (lower.includes('windows')) os = 'Windows'
  else if (lower.includes('linux')) os = 'Linux'

  return os ? `${browser} • ${os}` : browser
}

function resolveGuardianPhone(resp: any): string {
  if (!resp) return ''
  return String(
    resp.celular ||
      resp.telefone ||
      resp.dados?.celular ||
      resp.dados?.telefone ||
      resp.dados?.whatsapp ||
      ''
  ).trim()
}

function resolveGuardianPhoto(resp: any): string | null {
  if (!resp) return null
  const cand =
    resp.dados?.foto ||
    resp.dados?.avatarUrl ||
    resp.dados?.fotoUrl ||
    resp.foto ||
    null
  return isValidStudentPhoto(cand) ? cand : null
}

function resolveGuardianCpfMasked(resp: any): string {
  if (!resp) return ''
  return maskCpfDisplay(resp.cpf || resp.dados?.cpf || '')
}

function buildProtocolo(seedId: string, isoDate?: string | null): string {
  let ymd = ''
  try {
    if (isoDate) {
      ymd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE })
        .format(new Date(isoDate))
        .replace(/-/g, '')
    }
  } catch {}
  const cleanId = String(seedId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
  const suffix = cleanId.slice(0, 6).padEnd(6, '0')
  return ymd ? `FIN-AUT-${ymd}-${suffix}` : `FIN-AUT-${suffix}`
}

function buildVerificationHash(parts: string[]): string {
  return crypto
    .createHash('sha256')
    .update(parts.join('|'))
    .digest('hex')
    .slice(0, 16)
    .toUpperCase()
}

function getSchoolYmd(isoDate?: string | null): string {
  if (!isoDate) return ''
  try {
    const d = new Date(isoDate)
    if (isNaN(d.getTime())) return ''
    return new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(d)
  } catch {
    return ''
  }
}

async function fetchAllRows<T = any>(
  buildQuery: (from: number, to: number) => any,
  pageSize = 1000,
  maxRows = 15000
): Promise<T[]> {
  const out: T[] = []
  let from = 0
  while (from < maxRows) {
    const to = from + pageSize - 1
    const { data, error } = await buildQuery(from, to)
    if (error || !Array.isArray(data) || data.length === 0) break
    out.push(...(data as T[]))
    if (data.length < pageSize) break
    from += pageSize
  }
  return out
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const url = new URL(request.url)
    const incluirSecretaria = url.searchParams.get('incluir_secretaria') === 'true'
    const singleAlunoId = url.searchParams.get('aluno_id')?.trim() || ''

    const supabase = createAdminClient()

    // Modo específico de consulta por aluno (usado no modal "Nova Delegação")
    if (singleAlunoId) {
      const [{ data: aluno }, { data: links }, turmasGrupos] = await Promise.all([
        supabase
          .from('alunos')
          .select('id, nome, matricula, turma, foto, foto_url, dados, responsavel, responsavel_financeiro')
          .eq('id', singleAlunoId)
          .maybeSingle(),
        supabase
          .from('aluno_responsavel')
          .select('id, responsavel_id, parentesco, tipo, resp_financeiro, resp_pedagogico, created_at, updated_at')
          .eq('aluno_id', singleAlunoId),
        getCachedTurmasAndGrupos(),
      ])

      if (!aluno) {
        return NextResponse.json({ error: 'Aluno não encontrado.' }, { status: 404 })
      }

      const respIds = Array.from(new Set((links || []).map((l: any) => String(l.responsavel_id)).filter(Boolean)))
      let respRows: any[] = []
      if (respIds.length > 0) {
        const { data } = await supabase
          .from('responsaveis')
          .select('id, nome, email, telefone, celular, cpf, parentesco, dados')
          .in('id', respIds)
        respRows = data || []
      }

      const respMap = new Map<string, any>()
      for (const r of respRows) {
        if (r?.id) respMap.set(String(r.id).trim(), r)
      }

      const titularNome = String(aluno.responsavel_financeiro || aluno.responsavel || '').trim()
      const titularNorm = normalizeTextKey(titularNome)

      const turmaNameMap = new Map<string, string>()
      for (const t of turmasGrupos?.allTurmas || []) {
        const tNome = String(t?.nome || t?.dados?.nome || '').trim()
        if (!tNome) continue
        if (t.id) turmaNameMap.set(String(t.id).trim(), tNome)
        if (t.codigo) turmaNameMap.set(String(t.codigo).trim(), tNome)
        turmaNameMap.set(tNome, tNome)
      }
      const rawTurma = String(aluno.turma || aluno.dados?.turma || '').trim()
      const alunoTurma = turmaNameMap.get(rawTurma) || rawTurma.split('-')[0].trim() || 'Sem Turma'

      const responsaveis = (links || []).map((l: any) => {
        const rid = String(l.responsavel_id).trim()
        const resp = respMap.get(rid) || {}
        const nome = String(resp.nome || 'Responsável').trim()
        const isTitular = Boolean(titularNorm && normalizeTextKey(nome) === titularNorm)
        return {
          id: rid,
          nome,
          parentesco: String(l.parentesco || resp.parentesco || 'Responsável').trim(),
          email: String(resp.email || '').trim(),
          telefone: resolveGuardianPhone(resp),
          cpfMascarado: resolveGuardianCpfMasked(resp),
          foto: resolveGuardianPhoto(resp),
          respFinanceiro: Boolean(l.resp_financeiro),
          respPedagogico: Boolean(l.resp_pedagogico),
          isTitular,
        }
      })

      return NextResponse.json({
        aluno: {
          id: String(aluno.id),
          nome: String(aluno.nome || '').trim(),
          matricula: String(aluno.matricula || aluno.dados?.codigo || aluno.id).trim(),
          turma: alunoTurma,
          titularNome,
        },
        responsaveis,
      })
    }

    // Modo completo do painel administrativo
    const [auditRes, dedicatedRes, alunosRows, linksRows, respsRows, staffRes, turmasGrupos] = await Promise.all([
      supabase
        .from('logs_auditoria')
        .select('id, registro_id, acao, dados_novos, usuario_id, data_hora')
        .eq('tabela_nome', 'autorizacao_financeira')
        .order('data_hora', { ascending: false })
        .limit(1000),
      (async () => {
        try {
          const res = await supabase
            .from('autorizacoes_financeiras_logs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(1000)
          return res
        } catch {
          return { data: [] as any[], error: null }
        }
      })(),
      fetchAllRows((from, to) =>
        supabase
          .from('alunos')
          .select('id, nome, matricula, turma, status, foto, foto_url, dados, responsavel, responsavel_financeiro')
          .or('status.neq.inativo,status.is.null')
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('aluno_responsavel')
          .select('id, aluno_id, responsavel_id, parentesco, tipo, resp_financeiro, resp_pedagogico, created_at, updated_at')
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllRows((from, to) =>
        supabase
          .from('responsaveis')
          .select('id, nome, email, telefone, celular, cpf, parentesco, auth_id, dados')
          .order('id', { ascending: true })
          .range(from, to)
      ),
      supabase
        .from('system_users')
        .select('id, nome, email, auth_id, perfil, cargo')
        .limit(1000),
      getCachedTurmasAndGrupos(),
    ])

    if (auditRes.error) {
      throw new Error(auditRes.error.message)
    }

    const turmaNameMap = new Map<string, string>()
    for (const t of turmasGrupos?.allTurmas || []) {
      const tNome = String(t?.nome || t?.dados?.nome || '').trim()
      if (!tNome) continue
      if (t.id) turmaNameMap.set(String(t.id).trim(), tNome)
      if (t.codigo) turmaNameMap.set(String(t.codigo).trim(), tNome)
      if (t.dados?.codigo) turmaNameMap.set(String(t.dados.codigo).trim(), tNome)
      turmaNameMap.set(tNome, tNome)
    }

    const resolveTurmaLabel = (rawTurma?: string | null): string => {
      const clean = String(rawTurma || '').trim()
      if (!clean) return 'Sem Turma'
      return turmaNameMap.get(clean) || clean.split('-')[0].trim() || clean
    }

    const alunoById = new Map<string, any>()
    for (const a of alunosRows) {
      if (a?.id) alunoById.set(String(a.id).trim(), a)
      if (a?.matricula) alunoById.set(String(a.matricula).trim(), a)
    }

    const respById = new Map<string, any>()
    const respByAuthId = new Map<string, any>()
    const respByEmail = new Map<string, any>()
    for (const r of respsRows) {
      if (r?.id) respById.set(String(r.id).trim(), r)
      if (r?.auth_id) respByAuthId.set(String(r.auth_id).trim(), r)
      if (r?.email) respByEmail.set(String(r.email).trim().toLowerCase(), r)
    }

    const staffById = new Map<string, any>()
    const staffByEmail = new Map<string, any>()
    for (const u of staffRes.data || []) {
      if (u?.id) staffById.set(String(u.id).trim(), u)
      if (u?.auth_id) staffById.set(String(u.auth_id).trim(), u)
      if (u?.email) staffByEmail.set(String(u.email).trim().toLowerCase(), u)
    }

    const linkByPair = new Map<string, any>()
    const linksByAluno = new Map<string, any[]>()
    const linksByResp = new Map<string, any[]>()
    for (const l of linksRows) {
      const aid = String(l.aluno_id || '').trim()
      const rid = String(l.responsavel_id || '').trim()
      if (!aid || !rid) continue
      linkByPair.set(`${aid}|${rid}`, l)
      if (!linksByAluno.has(aid)) linksByAluno.set(aid, [])
      linksByAluno.get(aid)!.push(l)
      if (!linksByResp.has(rid)) linksByResp.set(rid, [])
      linksByResp.get(rid)!.push(l)
    }

    interface RawMovement {
      sourceId: string
      protocoloSeed: string
      alunoId: string
      alunoNomeFallback: string
      autorizadoId: string
      autorizadoNomeFallback: string
      concessorId: string
      concessorNomeFallback: string
      concessorEmailFallback: string
      acao: FinanceiroAcaoTipo
      dataHoraIso: string
      ip: string
      userAgent: string
      motivo: string
      explicitOrigem?: FinanceiroOrigemTipo
      auditUsuarioId?: string
    }

    const mergedRaw: RawMovement[] = []
    const dedupMap = new Map<string, RawMovement>()

    const addOrMergeRaw = (item: RawMovement) => {
      if (!item.alunoId || !item.autorizadoId) return
      const ts = new Date(item.dataHoraIso || 0).getTime()
      const bucket = Number.isFinite(ts) && ts > 0 ? Math.round(ts / 3000) : 0
      const key = `${item.alunoId}|${item.autorizadoId}|${item.acao}|${bucket}`
      const existing = dedupMap.get(key)
      if (existing) {
        if (!existing.ip && item.ip) existing.ip = item.ip
        if (!existing.userAgent && item.userAgent) existing.userAgent = item.userAgent
        if (!existing.concessorEmailFallback && item.concessorEmailFallback) {
          existing.concessorEmailFallback = item.concessorEmailFallback
        }
        if (!existing.motivo && item.motivo) existing.motivo = item.motivo
        if (!existing.explicitOrigem && item.explicitOrigem) {
          existing.explicitOrigem = item.explicitOrigem
        }
        return
      }
      dedupMap.set(key, item)
      mergedRaw.push(item)
    }

    // 1. Ler logs_auditoria (tabela_nome = 'autorizacao_financeira')
    for (const row of auditRes.data || []) {
      const d = row.dados_novos && typeof row.dados_novos === 'object' ? row.dados_novos : {}
      const regParts = String(row.registro_id || '').split('_')
      const alunoId = String(d.aluno_id || regParts[0] || '').trim()
      const autorizadoId = String(d.responsavel_id || regParts.slice(1).join('_') || '').trim()
      const isAuth =
        String(d.acao || row.acao || '').toUpperCase().includes('AUTORIZAR') &&
        !String(d.acao || row.acao || '').toUpperCase().includes('DESAUTORIZAR') &&
        !String(d.acao || row.acao || '').toUpperCase().includes('REVOGAR')
      const explicitOrig =
        d.origem === 'gestao_escolar' || d.origem === 'gestao_alunos'
          ? 'gestao_escolar'
          : d.origem === 'agenda_digital'
            ? 'agenda_digital'
            : undefined

      addOrMergeRaw({
        sourceId: `aud-${row.id}`,
        protocoloSeed: String(d.protocolo || row.id),
        alunoId,
        alunoNomeFallback: String(d.aluno_nome || '').trim(),
        autorizadoId,
        autorizadoNomeFallback: String(d.responsavel_nome || '').trim(),
        concessorId: String(d.autorizado_por_id || row.usuario_id || '').trim(),
        concessorNomeFallback: String(d.autorizado_por_nome || '').trim(),
        concessorEmailFallback: String(d.autorizado_por_email || '').trim(),
        acao: isAuth ? 'AUTORIZAR' : 'REVOGAR',
        dataHoraIso: String(d.data_hora || row.data_hora || ''),
        ip: String(d.ip || '').trim(),
        userAgent: String(d.user_agent || '').trim(),
        motivo: String(d.motivo || '').trim(),
        explicitOrigem: explicitOrig,
        auditUsuarioId: String(row.usuario_id || '').trim(),
      })
    }

    // 2. Ler autorizacoes_financeiras_logs (tabela dedicada)
    for (const row of (dedicatedRes as any)?.data || []) {
      const isAuth = String(row.acao || '').toUpperCase() === 'AUTORIZAR'
      addOrMergeRaw({
        sourceId: `afl-${row.id}`,
        protocoloSeed: String(row.id),
        alunoId: String(row.aluno_id || '').trim(),
        alunoNomeFallback: String(row.aluno_nome || '').trim(),
        autorizadoId: String(row.responsavel_autorizado_id || '').trim(),
        autorizadoNomeFallback: String(row.responsavel_autorizado_nome || '').trim(),
        concessorId: String(row.responsavel_concessor_id || '').trim(),
        concessorNomeFallback: String(row.responsavel_concessor_nome || '').trim(),
        concessorEmailFallback: String(row.responsavel_concessor_email || '').trim(),
        acao: isAuth ? 'AUTORIZAR' : 'REVOGAR',
        dataHoraIso: String(row.created_at || ''),
        ip: String(row.ip_address || '').trim(),
        userAgent: String(row.user_agent || '').trim(),
        motivo: String(row.motivo || '').trim(),
      })
    }

    // Ordenar do mais recente para o mais antigo antes de determinar vigência
    mergedRaw.sort((a, b) => {
      const ta = new Date(a.dataHoraIso || 0).getTime()
      const tb = new Date(b.dataHoraIso || 0).getTime()
      return tb - ta
    })

    const todayYmd = new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TIMEZONE }).format(new Date())
    const nowMs = Date.now()
    const seenLatestPair = new Set<string>()

    const allMovements: AdminFinanceiroMovimento[] = mergedRaw.map((raw) => {
      const student = alunoById.get(raw.alunoId)
      const resolvedAlunoId = String(student?.id || raw.alunoId).trim()
      const titularNome = String(
        student?.responsavel_financeiro || student?.responsavel || ''
      ).trim()
      const titularNorm = normalizeTextKey(titularNome)

      const targetResp = respById.get(raw.autorizadoId) || null
      const targetLink = linkByPair.get(`${resolvedAlunoId}|${raw.autorizadoId}`) || null

      const concessorResp =
        respById.get(raw.concessorId) ||
        respByAuthId.get(raw.concessorId) ||
        (raw.concessorEmailFallback ? respByEmail.get(raw.concessorEmailFallback.toLowerCase()) : null) ||
        null
      const concessorLink = concessorResp
        ? linkByPair.get(`${resolvedAlunoId}|${String(concessorResp.id).trim()}`) || null
        : null

      const isConcessorStaffOnly = Boolean(
        raw.explicitOrigem === 'gestao_escolar' ||
          (!concessorResp &&
            (staffById.has(raw.concessorId) ||
              (raw.auditUsuarioId && staffById.has(raw.auditUsuarioId) && !respByAuthId.has(raw.auditUsuarioId)) ||
              (raw.concessorEmailFallback && staffByEmail.has(raw.concessorEmailFallback.toLowerCase())))) ||
          /secretaria|gest[aã]o escolar/i.test(raw.motivo || '')
      )

      const origem: FinanceiroOrigemTipo = isConcessorStaffOnly ? 'gestao_escolar' : 'agenda_digital'

      const rawFoto =
        student?.foto ||
        student?.foto_url ||
        student?.dados?.foto ||
        student?.dados?.avatarUrl ||
        student?.dados?.fotoUrl ||
        null
      const alunoFoto = isValidStudentPhoto(rawFoto) ? rawFoto : null

      const autorizadoNome = String(targetResp?.nome || raw.autorizadoNomeFallback || 'Responsável').trim()
      const concessorNome = String(concessorResp?.nome || raw.concessorNomeFallback || 'Responsável Financeiro').trim()

      const autorizadoIsTitular = Boolean(titularNorm && normalizeTextKey(autorizadoNome) === titularNorm)
      const concessorIsTitular = Boolean(titularNorm && normalizeTextKey(concessorNome) === titularNorm)

      const atualRespFinanceiro = targetLink ? Boolean(targetLink.resp_financeiro) : raw.acao === 'AUTORIZAR'
      const pairKey = `${resolvedAlunoId}|${raw.autorizadoId}`
      const isLatestForPair = !seenLatestPair.has(pairKey)
      seenLatestPair.add(pairKey)

      const isRegistroVigente =
        isLatestForPair &&
        ((raw.acao === 'AUTORIZAR' && atualRespFinanceiro) ||
          (raw.acao === 'REVOGAR' && !atualRespFinanceiro))

      const movYmd = getSchoolYmd(raw.dataHoraIso)
      const movMs = new Date(raw.dataHoraIso || 0).getTime()
      const is7Dias = Boolean(movMs && nowMs - movMs <= 7 * 24 * 60 * 60 * 1000)

      // Outros filhos em comum entre concessor e autorizado
      const outrosAlunosCompartilhados: { id: string; nome: string; turma: string }[] = []
      if (concessorResp?.id && targetResp?.id) {
        const concessorLinks = linksByResp.get(String(concessorResp.id).trim()) || []
        const targetLinks = linksByResp.get(String(targetResp.id).trim()) || []
        const targetAlunoSet = new Set(targetLinks.map((tl: any) => String(tl.aluno_id).trim()))
        for (const cl of concessorLinks) {
          const otherAid = String(cl.aluno_id).trim()
          if (otherAid === resolvedAlunoId || !targetAlunoSet.has(otherAid)) continue
          const st = alunoById.get(otherAid)
          if (st) {
            outrosAlunosCompartilhados.push({
              id: String(st.id),
              nome: String(st.nome || '').trim(),
              turma: resolveTurmaLabel(st.turma || st.dados?.turma),
            })
          }
        }
      }

      const protocolo = raw.protocoloSeed.startsWith('FIN-AUT-')
        ? raw.protocoloSeed
        : buildProtocolo(raw.protocoloSeed, raw.dataHoraIso)

      const hashVerificacao = buildVerificationHash([
        raw.sourceId,
        resolvedAlunoId,
        raw.autorizadoId,
        raw.acao,
        raw.dataHoraIso,
      ])

      return {
        id: raw.sourceId,
        protocolo,
        hashVerificacao,
        acao: raw.acao,
        autorizado: raw.acao === 'AUTORIZAR',
        atualRespFinanceiro,
        isRegistroVigente,
        isHoje: movYmd === todayYmd,
        is7Dias,
        dataHoraIso: raw.dataHoraIso,
        dataHoraFormatada: formatDateTimeSchoolBR(raw.dataHoraIso),
        alunoId: resolvedAlunoId,
        alunoNome: String(student?.nome || raw.alunoNomeFallback || 'Aluno').trim(),
        alunoMatricula: String(student?.matricula || student?.dados?.codigo || resolvedAlunoId).trim(),
        alunoTurma: resolveTurmaLabel(student?.turma || student?.dados?.turma),
        alunoFoto,
        titularNome: titularNome || concessorNome,
        concessorId: String(concessorResp?.id || raw.concessorId || '').trim(),
        concessorNome,
        concessorParentesco: String(
          concessorLink?.parentesco ||
            concessorResp?.parentesco ||
            (origem === 'gestao_escolar' ? 'Administração / Secretaria' : 'Responsável Financeiro')
        ).trim(),
        concessorEmail: String(concessorResp?.email || raw.concessorEmailFallback || '').trim(),
        concessorTelefone: resolveGuardianPhone(concessorResp),
        concessorCpfMascarado: resolveGuardianCpfMasked(concessorResp),
        concessorIsTitular,
        autorizadoId: raw.autorizadoId,
        autorizadoNome,
        autorizadoParentesco: String(
          targetLink?.parentesco || targetResp?.parentesco || 'Responsável'
        ).trim(),
        autorizadoEmail: String(targetResp?.email || '').trim(),
        autorizadoTelefone: resolveGuardianPhone(targetResp),
        autorizadoCpfMascarado: resolveGuardianCpfMasked(targetResp),
        autorizadoFoto: resolveGuardianPhoto(targetResp),
        autorizadoIsTitular,
        motivo: raw.motivo,
        ip: raw.ip,
        userAgent: raw.userAgent,
        dispositivoResumo: parseUserAgentResumo(raw.userAgent),
        origem,
        outrosAlunosCompartilhados,
      }
    })

    const visibleMovements = incluirSecretaria
      ? allMovements
      : allMovements.filter((m) => m.origem === 'agenda_digital')

    // Consolidar visão "Por Aluno" (agrupando delegações por aluno e responsável)
    const alunoResumoMap = new Map<string, AdminFinanceiroAlunoResumo>()

    const ensureAlunoResumo = (alunoId: string, fallback?: Partial<AdminFinanceiroMovimento>): AdminFinanceiroAlunoResumo => {
      const existing = alunoResumoMap.get(alunoId)
      if (existing) return existing

      const student = alunoById.get(alunoId)
      const titularNome = String(
        student?.responsavel_financeiro || student?.responsavel || fallback?.titularNome || ''
      ).trim()
      const titularNorm = normalizeTextKey(titularNome)

      const studentLinks = linksByAluno.get(alunoId) || []
      let titularResp: any = null
      let titularLink: any = null
      for (const l of studentLinks) {
        const r = respById.get(String(l.responsavel_id).trim())
        if (r && titularNorm && normalizeTextKey(r.nome) === titularNorm) {
          titularResp = r
          titularLink = l
          break
        }
      }
      if (!titularResp) {
        const fallbackFinLink = studentLinks.find((l: any) => l.resp_financeiro === true)
        if (fallbackFinLink) {
          titularLink = fallbackFinLink
          titularResp = respById.get(String(fallbackFinLink.responsavel_id).trim()) || null
        }
      }

      const rawFoto =
        student?.foto ||
        student?.foto_url ||
        student?.dados?.foto ||
        student?.dados?.avatarUrl ||
        student?.dados?.fotoUrl ||
        fallback?.alunoFoto ||
        null
      const alunoFoto = isValidStudentPhoto(rawFoto) ? rawFoto : null

      const created: AdminFinanceiroAlunoResumo = {
        alunoId,
        alunoNome: String(student?.nome || fallback?.alunoNome || 'Aluno').trim(),
        alunoMatricula: String(student?.matricula || student?.dados?.codigo || fallback?.alunoMatricula || alunoId).trim(),
        alunoTurma: student
          ? resolveTurmaLabel(student.turma || student.dados?.turma)
          : fallback?.alunoTurma || 'Sem Turma',
        alunoFoto,
        titularNome: titularNome || titularResp?.nome || 'Não informado',
        titularParentesco: String(titularLink?.parentesco || titularResp?.parentesco || 'Titular do Contrato').trim(),
        titularEmail: String(titularResp?.email || '').trim(),
        titularTelefone: resolveGuardianPhone(titularResp),
        titularCpfMascarado: resolveGuardianCpfMasked(titularResp),
        ativosCount: 0,
        revogadosCount: 0,
        ultimaMovimentacaoIso: '',
        ultimaMovimentacaoFormatada: '',
        delegados: [],
      }
      alunoResumoMap.set(alunoId, created)
      return created
    }

    const pairHistMap = new Map<string, AdminFinanceiroMovimento[]>()
    for (const m of visibleMovements) {
      const pKey = `${m.alunoId}|${m.autorizadoId}`
      if (!pairHistMap.has(pKey)) pairHistMap.set(pKey, [])
      pairHistMap.get(pKey)!.push(m)
    }

    for (const [pKey, hist] of pairHistMap.entries()) {
      const [alunoId, respId] = pKey.split('|')
      const latest = hist[0]
      if (!latest) continue
      const resumo = ensureAlunoResumo(alunoId, latest)
      const link = linkByPair.get(pKey)
      const ativoAtualmente = link ? Boolean(link.resp_financeiro) : latest.autorizado

      resumo.delegados.push({
        responsavelId: respId,
        nome: latest.autorizadoNome,
        parentesco: latest.autorizadoParentesco,
        email: latest.autorizadoEmail,
        telefone: latest.autorizadoTelefone,
        cpfMascarado: latest.autorizadoCpfMascarado,
        foto: latest.autorizadoFoto,
        ativoAtualmente,
        isTitular: latest.autorizadoIsTitular,
        ultimaAcao: latest.acao,
        ultimaDataIso: latest.dataHoraIso,
        ultimaDataFormatada: latest.dataHoraFormatada,
        ultimoConcessorNome: latest.concessorNome,
        ultimoConcessorParentesco: latest.concessorParentesco,
        ultimoProtocolo: latest.protocolo,
        ultimoMotivo: latest.motivo,
        origem: latest.origem,
        totalMovimentacoes: hist.length,
        ultimoMovimento: latest,
        historico: hist,
      })
    }

    // Se incluirSecretaria = true, também exibe co-responsáveis financeiros configurados direto no cadastro sem log prévio
    if (incluirSecretaria) {
      for (const [aid, studentLinks] of linksByAluno.entries()) {
        const student = alunoById.get(aid)
        if (!student) continue
        const finLinks = studentLinks.filter((l: any) => l.resp_financeiro === true)
        if (finLinks.length <= 1) continue

        const titularNorm = normalizeTextKey(student.responsavel_financeiro || student.responsavel || '')
        for (const fl of finLinks) {
          const rid = String(fl.responsavel_id).trim()
          const pKey = `${aid}|${rid}`
          if (pairHistMap.has(pKey)) continue
          const resp = respById.get(rid)
          const respNorm = normalizeTextKey(resp?.nome)
          if (titularNorm && respNorm && titularNorm === respNorm) continue

          // Se não houver titularNorm explícito, pula o primeiro vínculo financeiro (considerado titular base)
          if (!titularNorm && finLinks[0]?.responsavel_id === fl.responsavel_id) continue

          const resumo = ensureAlunoResumo(aid)
          const refDate = String(fl.updated_at || fl.created_at || '')
          resumo.delegados.push({
            responsavelId: rid,
            nome: String(resp?.nome || 'Responsável').trim(),
            parentesco: String(fl.parentesco || resp?.parentesco || 'Responsável').trim(),
            email: String(resp?.email || '').trim(),
            telefone: resolveGuardianPhone(resp),
            cpfMascarado: resolveGuardianCpfMasked(resp),
            foto: resolveGuardianPhoto(resp),
            ativoAtualmente: true,
            isTitular: false,
            ultimaAcao: 'VINCULO_DIRETO',
            ultimaDataIso: refDate,
            ultimaDataFormatada: refDate ? formatDateTimeSchoolBR(refDate) : 'Cadastro de Matrícula',
            ultimoConcessorNome: 'Secretaria / Matrícula',
            ultimoConcessorParentesco: 'Gestão Escolar',
            ultimoProtocolo: 'CAD-MATRICULA',
            ultimoMotivo: 'Responsável financeiro vinculado diretamente no cadastro do aluno',
            origem: 'gestao_escolar',
            totalMovimentacoes: 0,
            ultimoMovimento: null,
            historico: [],
          })
        }
      }
    }

    const alunosDelegacoes: AdminFinanceiroAlunoResumo[] = Array.from(alunoResumoMap.values())
      .map((resumo) => {
        resumo.delegados.sort((a, b) => {
          if (a.ativoAtualmente !== b.ativoAtualmente) return a.ativoAtualmente ? -1 : 1
          return new Date(b.ultimaDataIso || 0).getTime() - new Date(a.ultimaDataIso || 0).getTime()
        })
        resumo.ativosCount = resumo.delegados.filter((d) => d.ativoAtualmente && !d.isTitular).length
        resumo.revogadosCount = resumo.delegados.filter((d) => !d.ativoAtualmente).length
        const latestDate = resumo.delegados[0]?.ultimaDataIso || ''
        resumo.ultimaMovimentacaoIso = latestDate
        resumo.ultimaMovimentacaoFormatada = latestDate ? formatDateTimeSchoolBR(latestDate) : 'Sem data'
        return resumo
      })
      .sort((a, b) => {
        if ((b.ativosCount > 0) !== (a.ativosCount > 0)) return b.ativosCount > 0 ? 1 : -1
        return (
          new Date(b.ultimaMovimentacaoIso || 0).getTime() -
          new Date(a.ultimaMovimentacaoIso || 0).getTime()
        )
      })

    const totalAutorizacoes = visibleMovements.filter((m) => m.acao === 'AUTORIZAR').length
    const totalRevogacoes = visibleMovements.filter((m) => m.acao === 'REVOGAR').length
    const movimentacoesHoje = visibleMovements.filter((m) => m.isHoje).length
    const movimentacoes7Dias = visibleMovements.filter((m) => m.is7Dias).length

    const delegacoesVigentes = alunosDelegacoes.reduce((acc, a) => acc + a.ativosCount, 0)
    const alunosComDelegacaoVigente = alunosDelegacoes.filter((a) => a.ativosCount > 0).length
    const concessoresUnicos = new Set(
      visibleMovements.map((m) => m.concessorId || m.concessorNome).filter(Boolean)
    ).size

    const turmasSet = new Set<string>()
    for (const m of visibleMovements) {
      if (m.alunoTurma && m.alunoTurma !== 'Sem Turma') turmasSet.add(m.alunoTurma)
    }
    for (const a of alunosDelegacoes) {
      if (a.alunoTurma && a.alunoTurma !== 'Sem Turma') turmasSet.add(a.alunoTurma)
    }

    return NextResponse.json(
      {
        movimentacoes: visibleMovements,
        alunosDelegacoes,
        turmas: Array.from(turmasSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
        stats: {
          totalMovimentacoes: visibleMovements.length,
          totalAutorizacoes,
          totalRevogacoes,
          delegacoesVigentes,
          alunosComDelegacaoVigente,
          movimentacoesHoje,
          movimentacoes7Dias,
          concessoresUnicos,
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    )
  } catch (err: any) {
    console.error('[GET /api/agenda/autorizacoes-financeiras/admin Error]:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar autorizações financeiras' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const { user, dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse || !user) {
    return errorResponse || NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const actionRaw = String(body?.action || body?.acao || '').trim().toUpperCase()
    const alunoId = String(body?.alunoId || '').trim()
    const responsavelId = String(body?.responsavelId || '').trim()
    const aplicarTodosAlunos = Boolean(body?.aplicarTodosAlunos)
    const notificarPush = body?.notificarPush !== false
    const motivoRaw = typeof body?.motivo === 'string' ? body.motivo.trim().slice(0, 400) : ''

    if (!alunoId || !responsavelId || (actionRaw !== 'AUTORIZAR' && actionRaw !== 'REVOGAR')) {
      return NextResponse.json(
        { error: 'alunoId, responsavelId e action (AUTORIZAR ou REVOGAR) são obrigatórios.' },
        { status: 400 }
      )
    }

    const isAutorizar = actionRaw === 'AUTORIZAR'
    const supabase = createAdminClient()

    const [{ data: aluno, error: alunoErr }, { data: targetResp, error: respErr }] = await Promise.all([
      supabase
        .from('alunos')
        .select('id, nome, matricula, responsavel, responsavel_financeiro')
        .eq('id', alunoId)
        .maybeSingle(),
      supabase
        .from('responsaveis')
        .select('id, nome, email, auth_id')
        .eq('id', responsavelId)
        .maybeSingle(),
    ])

    if (alunoErr || !aluno) {
      return NextResponse.json({ error: 'Aluno não encontrado.' }, { status: 404 })
    }
    if (respErr || !targetResp) {
      return NextResponse.json({ error: 'Responsável não encontrado.' }, { status: 404 })
    }

    const titularNome = String(aluno.responsavel_financeiro || aluno.responsavel || '').trim()
    const isTargetTitular =
      Boolean(titularNome && targetResp.nome) &&
      normalizeTextKey(titularNome) === normalizeTextKey(targetResp.nome)

    if (isTargetTitular && !isAutorizar) {
      return NextResponse.json(
        { error: 'O responsável financeiro titular do contrato não pode ter seu acesso revogado.' },
        { status: 400 }
      )
    }

    const targetStudents: { id: string; nome: string; matricula?: string }[] = [
      { id: String(aluno.id), nome: String(aluno.nome || ''), matricula: aluno.matricula ? String(aluno.matricula) : undefined },
    ]

    if (aplicarTodosAlunos) {
      const { data: targetLinks } = await supabase
        .from('aluno_responsavel')
        .select('aluno_id')
        .eq('responsavel_id', responsavelId)

      const otherIds = Array.from(
        new Set(
          (targetLinks || [])
            .map((l: any) => String(l.aluno_id || '').trim())
            .filter((id: string) => id && id !== String(aluno.id).trim())
        )
      )

      if (otherIds.length > 0) {
        const { data: otherStudents } = await supabase
          .from('alunos')
          .select('id, nome, matricula, responsavel, responsavel_financeiro')
          .in('id', otherIds)

        for (const st of otherStudents || []) {
          const stTitular = normalizeTextKey(st.responsavel_financeiro || st.responsavel || '')
          const isStTitular = Boolean(stTitular && stTitular === normalizeTextKey(targetResp.nome))
          if (!isAutorizar && isStTitular) continue
          if (!targetStudents.some((t) => t.id === String(st.id))) {
            targetStudents.push({
              id: String(st.id),
              nome: String(st.nome || ''),
              matricula: st.matricula ? String(st.matricula) : undefined,
            })
          }
        }
      }
    }

    const staffNome = String(dbUser?.nome || user.user_metadata?.nome || user.email || 'Administração').trim()
    const staffEmail = String(dbUser?.email || user.email || '').trim()
    const staffId = String(dbUser?.id || user.id).trim()
    const nowIso = new Date().toISOString()
    const clientIp = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || '127.0.0.1'
    const userAgent = request.headers.get('user-agent') || 'Browser'
    const motivoFinal =
      motivoRaw ||
      (isAutorizar
        ? 'Acesso financeiro concedido pela Secretaria / Administração'
        : 'Acesso financeiro revogado pela Secretaria / Administração')

    let updatedCount = 0

    for (const student of targetStudents) {
      const { error: upErr } = await supabase
        .from('aluno_responsavel')
        .update({
          resp_financeiro: isAutorizar,
          updated_at: nowIso,
        })
        .eq('aluno_id', student.id)
        .eq('responsavel_id', responsavelId)

      if (upErr) {
        console.error('[Admin AutorizacoesFinanceiras Update Error]:', upErr)
        continue
      }
      updatedCount++

      clearPerfilAcessoCache(student.id)
      if (student.matricula) clearPerfilAcessoCache(student.matricula)

      const auditPayload = {
        aluno_id: student.id,
        aluno_nome: student.nome,
        responsavel_id: responsavelId,
        responsavel_nome: targetResp.nome,
        autorizado_por_id: staffId,
        autorizado_por_nome: staffNome,
        autorizado_por_email: staffEmail,
        acao: isAutorizar ? 'AUTORIZAR_FINANCEIRO' : 'REVOGAR_FINANCEIRO',
        origem: 'gestao_escolar',
        data_hora: nowIso,
        ip: clientIp,
        user_agent: userAgent,
        motivo: motivoFinal,
      }

      await supabase.from('logs_auditoria').insert({
        tabela_nome: 'autorizacao_financeira',
        registro_id: `${student.id}_${responsavelId}`,
        acao: isAutorizar ? 'AUTORIZAR_FINANCEIRO' : 'REVOGAR_FINANCEIRO',
        dados_novos: auditPayload,
        usuario_id: user.id,
        data_hora: nowIso,
      })

      try {
        await supabase.from('autorizacoes_financeiras_logs').insert({
          aluno_id: student.id,
          aluno_nome: student.nome,
          responsavel_autorizado_id: responsavelId,
          responsavel_autorizado_nome: targetResp.nome,
          responsavel_concessor_id: staffId,
          responsavel_concessor_nome: staffNome,
          responsavel_concessor_email: staffEmail,
          acao: isAutorizar ? 'AUTORIZAR' : 'REVOGAR',
          motivo: motivoFinal,
          ip_address: clientIp,
          user_agent: userAgent,
          created_at: nowIso,
        })
      } catch {
        // Tabela opcional
      }
    }

    if (updatedCount === 0) {
      return NextResponse.json(
        { error: 'Não foi possível atualizar o vínculo financeiro do responsável.' },
        { status: 500 }
      )
    }

    if (notificarPush) {
      const targetUserIds = [responsavelId]
      if (targetResp.auth_id) targetUserIds.push(String(targetResp.auth_id))
      sendPushNotification({
        title: isAutorizar ? 'Área Financeira Liberada' : 'Acesso Financeiro Atualizado',
        body: isAutorizar
          ? `A administração liberou seu acesso ao setor financeiro de ${aluno.nome} na Agenda Digital.`
          : `Seu acesso ao setor financeiro de ${aluno.nome} foi revogado pela administração.`,
        targetUserIds,
        url: `/agenda-digital/${encodeURIComponent(String(aluno.id))}/${isAutorizar ? 'financeiro' : 'perfil'}`,
      }).catch((pushErr) => {
        console.warn('[Admin AutorizacoesFinanceiras Push Warning]:', pushErr)
      })
    }

    return NextResponse.json({
      success: true,
      acao: actionRaw,
      updatedStudentsCount: updatedCount,
      message: isAutorizar
        ? `Acesso financeiro concedido para ${targetResp.nome}!`
        : `Acesso financeiro de ${targetResp.nome} revogado com sucesso.`,
    })
  } catch (err: any) {
    console.error('[POST /api/agenda/autorizacoes-financeiras/admin Error]:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao processar autorização financeira' },
      { status: 500 }
    )
  }
}

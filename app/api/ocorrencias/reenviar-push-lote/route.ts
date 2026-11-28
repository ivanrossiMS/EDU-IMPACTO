import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient, getAllAuthUsersCached } from '@/lib/server/supabaseAdminSingleton'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getPushPauseStatus, isNotificationExemptFromPause } from '@/lib/server/pushPauseService'
import { formatFriendlyStudentName } from '@/lib/studentNameHelper'
import { getActiveOneSignalTargetKeysCached } from '@/lib/server/oneSignalFleetService'
import {
  enviarEmailAvisoOcorrencia,
  getSmtpConfig,
  isEmailMockMode,
} from '@/lib/server/emailService'
import { isNonDeliverableTestEmail, isValidEmailSyntax } from '@/lib/utils/emailValidation'
import { isStudentInactiveStatus } from '@/lib/server/studentStatusHelper'
import { fetchAlunosStatusMapByIds } from '@/lib/server/ocorrenciasPushHelper'
import {
  getCachedSystemUsers,
  getCachedTurmasAndGrupos,
} from '@/lib/server/turmasGruposCache'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 60

const BATCH_SIZE = 30
const SAFE_EMAIL_STUDENTS_PER_CHUNK = 12
const BULK_COOLDOWN_MS = 30_000
const MAX_CUSTOM_MESSAGE_LEN = 160

const _bulkCooldownMap: Map<string, number> =
  (globalThis as any).__ocorrenciasBulkResendCooldown ??
  ((globalThis as any).__ocorrenciasBulkResendCooldown = new Map<string, number>())

function cleanAlunoId(id: any): string {
  return String(id || '').replace(/^(?:a_|_ALU)/i, '').trim()
}

function parseDadosSafe(raw: any): Record<string, any> {
  if (!raw) return {}
  if (typeof raw === 'object') return raw
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw)
    } catch {
      return {}
    }
  }
  return {}
}

function getOcAno(row: any, dados: Record<string, any>, turmasById: Map<string, any>): string {
  const direct = dados?.ano || dados?.ano_letivo || dados?.anoLetivo
  if (direct && String(direct).trim()) return String(direct).trim()

  const tId = String(dados?.turma_id || dados?.turmaId || dados?.turma || '').trim()
  if (tId && turmasById.has(tId) && turmasById.get(tId)?.ano) {
    return String(turmasById.get(tId).ano).trim()
  }

  const d = String(row?.data || dados?.data || '').trim()
  const mIso = d.match(/^(\d{4})-\d{2}-\d{2}/)
  if (mIso) return mIso[1]
  const mBr = d.match(/^\d{2}\/\d{2}\/(\d{4})/)
  if (mBr) return mBr[1]

  const c = String(row?.created_at || '').trim()
  if (c.length >= 4 && /^\d{4}/.test(c)) return c.slice(0, 4)
  return ''
}

function matchesTurmaFilter(
  dados: Record<string, any>,
  turmaFilter: string,
  allTurmas: any[],
  anoFilter?: string
): boolean {
  if (!turmaFilter || turmaFilter === 'todas') return true
  const needle = turmaFilter.trim().toLowerCase()

  const matchedTurma =
    allTurmas.find(
      (t: any) =>
        (String(t.id).toLowerCase() === needle || String(t.nome || '').trim().toLowerCase() === needle) &&
        (!anoFilter || anoFilter === 'todos' || String(t.ano) === anoFilter)
    ) ||
    allTurmas.find(
      (t: any) =>
        String(t.id).toLowerCase() === needle || String(t.nome || '').trim().toLowerCase() === needle
    )

  const oTurma = String(dados?.turma || '').trim().toLowerCase()
  const oTurmaId = String(dados?.turma_id || dados?.turmaId || '').trim().toLowerCase().replace(/^sync-/, '')
  const oTurmaNome = String(dados?.turmaNome || '').trim().toLowerCase()

  if (matchedTurma) {
    const tId = String(matchedTurma.id || '').trim().toLowerCase()
    const tNome = String(matchedTurma.nome || '').trim().toLowerCase()
    const tCod = String(matchedTurma.codigo || '').trim().toLowerCase()
    if (tId && (oTurma === tId || oTurmaId === tId || oTurma === `sync-${tId}`)) return true
    if (tNome && (oTurma === tNome || oTurmaNome === tNome)) return true
    if (tCod && (oTurma === tCod || oTurmaId === tCod)) return true
    return false
  }

  return oTurma === needle || oTurmaId === needle || oTurmaNome === needle
}

async function fetchInChunks<T>(
  supabase: any,
  table: string,
  select: string,
  column: string,
  values: string[],
  chunkSize = 120
): Promise<T[]> {
  if (!values || values.length === 0) return []
  const unique = Array.from(new Set(values.filter(Boolean)))
  const out: T[] = []
  for (let i = 0; i < unique.length; i += chunkSize) {
    const chunk = unique.slice(i, i + chunkSize)
    const { data, error } = await supabase.from(table).select(select).in(column, chunk)
    if (!error && data) out.push(...(data as T[]))
  }
  return out
}

interface GuardianInfo {
  id: string
  nome: string
  email: string | null
  hasValidEmail: boolean
  hasActiveDevice: boolean
}

interface PendingStudentGroup {
  alunoId: string
  alunoNome: string
  friendlyAlunoNome: string
  turmaNome: string
  turmaId: string
  ano: string
  pendingCount: number
  latestOcId: string
  latestData: string
  ocRows: Array<{ id: string; dados: Record<string, any>; data: string; created_at?: string }>
  guardianNames: string[]
  guardiansCount: number
  guardians: GuardianInfo[]
  targetUserIds: string[]
  hasTargets: boolean
  hasActivePushDevice: boolean
  emailFallbackCount: number
}

function isAnyAliasActive(aliases: Iterable<string>, activeKeys: Set<string>): boolean {
  if (activeKeys.size === 0) return false
  for (const raw of aliases) {
    if (!raw) continue
    const k = String(raw).trim()
    if (!k) continue
    if (activeKeys.has(k) || activeKeys.has(k.toLowerCase())) return true
    const unpadded = k.replace(/^0+/, '')
    if (unpadded && activeKeys.has(unpadded)) return true
  }
  return false
}

async function buildPendingStudentsSummary(params: {
  ano?: string
  turma?: string
  selectedAlunoIds?: string[]
}) {
  const supabaseService = getAdminClient()
  const anoFilter = (params.ano || '').trim()
  const turmaFilter = (params.turma || '').trim()

  const [{ allTurmas }, oneSignalFleet, { data: rawOcs, error: ocError }] = await Promise.all([
    getCachedTurmasAndGrupos(),
    getActiveOneSignalTargetKeysCached().catch(() => ({ isMockMode: true, activeKeys: new Set<string>() })),
    supabaseService
      .from('ocorrencias')
      .select('id, aluno_id, data, created_at, dados')
      .order('created_at', { ascending: false })
      .limit(2000),
  ])

  if (ocError) {
    throw new Error(ocError.message)
  }

  const turmasById = new Map<string, any>()
  for (const t of allTurmas || []) {
    if (t?.id) turmasById.set(String(t.id), t)
  }

  const selectedAlunoSet =
    Array.isArray(params.selectedAlunoIds) && params.selectedAlunoIds.length > 0
      ? new Set(params.selectedAlunoIds.map(cleanAlunoId).filter(Boolean))
      : null

  const candidateAlunoIds: string[] = []
  for (const row of rawOcs || []) {
    const dados = parseDadosSafe(row.dados)
    if (Boolean(dados.ciencia_responsavel)) continue
    const aId = cleanAlunoId(row.aluno_id || dados.alunoId || dados.aluno_id)
    if (!aId) continue
    if (selectedAlunoSet && !selectedAlunoSet.has(aId)) continue
    candidateAlunoIds.push(aId)
  }

  const alunosById = await fetchAlunosStatusMapByIds(supabaseService, candidateAlunoIds)

  const groupedByAluno = new Map<string, PendingStudentGroup>()
  const inactiveAlunoIdsSet = new Set<string>()
  const turmasSet = new Set<string>()

  for (const row of rawOcs || []) {
    const dados = parseDadosSafe(row.dados)
    if (Boolean(dados.ciencia_responsavel)) continue

    const aId = cleanAlunoId(row.aluno_id || dados.alunoId || dados.aluno_id)
    if (!aId) continue

    const ocAno = getOcAno(row, dados, turmasById)
    if (anoFilter && anoFilter !== 'todos' && ocAno && ocAno !== anoFilter) continue

    if (selectedAlunoSet && !selectedAlunoSet.has(aId)) continue

    const alunoCache = alunosById.get(aId) || alunosById.get(aId.replace(/^0+/, ''))
    if (!alunoCache || isStudentInactiveStatus(alunoCache)) {
      inactiveAlunoIdsSet.add(aId)
      continue
    }

    const tIdRaw = String(dados.turma_id || dados.turmaId || dados.turma || '').trim()
    const turmaObj = tIdRaw ? turmasById.get(tIdRaw) : null
    const resolvedTurmaNome =
      turmaObj?.nome || String(dados.turmaNome || dados.turma || '').trim() || 'Sem turma'

    if (resolvedTurmaNome && resolvedTurmaNome !== 'Sem turma') {
      turmasSet.add(resolvedTurmaNome)
    }

    if (turmaFilter && turmaFilter !== 'todas') {
      if (!matchesTurmaFilter(dados, turmaFilter, allTurmas || [], anoFilter)) continue
    }

    const rawAlunoNome = String(dados.alunoNome || alunoCache?.nome || 'Aluno').trim()

    let group = groupedByAluno.get(aId)
    if (!group) {
      group = {
        alunoId: aId,
        alunoNome: rawAlunoNome,
        friendlyAlunoNome: formatFriendlyStudentName(rawAlunoNome) || 'o aluno',
        turmaNome: resolvedTurmaNome,
        turmaId: String(turmaObj?.id || tIdRaw || ''),
        ano: ocAno,
        pendingCount: 0,
        latestOcId: String(row.id),
        latestData: String(row.data || ''),
        ocRows: [],
        guardianNames: [],
        guardiansCount: 0,
        guardians: [],
        targetUserIds: [],
        hasTargets: false,
        hasActivePushDevice: false,
        emailFallbackCount: 0,
      }
      groupedByAluno.set(aId, group)
    }

    group.pendingCount += 1
    group.ocRows.push({
      id: String(row.id),
      dados,
      data: String(row.data || ''),
      created_at: row.created_at,
    })
  }

  const groups = Array.from(groupedByAluno.values())

  if (groups.length > 0) {
    const searchAlunoIds = new Set<string>()
    for (const g of groups) {
      searchAlunoIds.add(g.alunoId)
      const unpadded = g.alunoId.replace(/^0+/, '')
      if (unpadded) searchAlunoIds.add(unpadded)
      const num = parseInt(g.alunoId.replace(/\D/g, ''), 10)
      if (!isNaN(num)) {
        searchAlunoIds.add(String(num))
        searchAlunoIds.add(String(num).padStart(6, '0'))
      }
    }

    const links = await fetchInChunks<any>(
      supabaseService,
      'aluno_responsavel',
      'aluno_id, responsavel_id',
      'aluno_id',
      Array.from(searchAlunoIds)
    )

    const respIdsByAluno = new Map<string, Set<string>>()
    const allRespIds = new Set<string>()

    for (const l of links) {
      const linkAlunoClean = cleanAlunoId(l.aluno_id)
      const linkAlunoUnpadded = linkAlunoClean.replace(/^0+/, '')
      const respId = String(l.responsavel_id || '').trim()
      if (!respId) continue

      const matchedGroup = groups.find(
        g => g.alunoId === linkAlunoClean || g.alunoId.replace(/^0+/, '') === linkAlunoUnpadded
      )
      if (!matchedGroup) continue

      if (!respIdsByAluno.has(matchedGroup.alunoId)) {
        respIdsByAluno.set(matchedGroup.alunoId, new Set())
      }
      respIdsByAluno.get(matchedGroup.alunoId)!.add(respId)
      allRespIds.add(respId)
    }

    const [respRows, sysUsers, authUsers] = await Promise.all([
      allRespIds.size > 0
        ? fetchInChunks<any>(
            supabaseService,
            'responsaveis',
            'id, nome, auth_id, email, dados',
            'id',
            Array.from(allRespIds)
          )
        : Promise.resolve([] as any[]),
      getCachedSystemUsers().catch(() => [] as any[]),
      getAllAuthUsersCached().catch(() => [] as any[]),
    ])

    const respById = new Map<string, any>()
    for (const r of respRows) {
      if (r?.id) respById.set(String(r.id).trim(), r)
    }

    const sysUsersByRespId = new Map<string, any[]>()
    const sysUsersByEmail = new Map<string, any[]>()
    const sysUsersByAlunoId = new Map<string, any[]>()
    for (const su of sysUsers || []) {
      const rId = String(su?.dados?.responsavel_id || su?.dados?.responsavelId || '').trim()
      const aId = cleanAlunoId(su?.dados?.aluno_id || su?.dados?.alunoId || '')
      const email = (su?.email || '').toLowerCase().trim()
      if (rId) {
        if (!sysUsersByRespId.has(rId)) sysUsersByRespId.set(rId, [])
        sysUsersByRespId.get(rId)!.push(su)
      }
      if (email) {
        if (!sysUsersByEmail.has(email)) sysUsersByEmail.set(email, [])
        sysUsersByEmail.get(email)!.push(su)
      }
      if (aId) {
        if (!sysUsersByAlunoId.has(aId)) sysUsersByAlunoId.set(aId, [])
        sysUsersByAlunoId.get(aId)!.push(su)
      }
    }

    const authUsersByRespId = new Map<string, any[]>()
    const authUsersByEmail = new Map<string, any[]>()
    const authUsersByAlunoId = new Map<string, any[]>()
    for (const au of authUsers || []) {
      const rId = String(au?.user_metadata?.responsavel_id || '').trim()
      const aId = cleanAlunoId(au?.user_metadata?.aluno_id || '')
      const email = (au?.email || '').toLowerCase().trim()
      if (rId) {
        if (!authUsersByRespId.has(rId)) authUsersByRespId.set(rId, [])
        authUsersByRespId.get(rId)!.push(au)
      }
      if (email) {
        if (!authUsersByEmail.has(email)) authUsersByEmail.set(email, [])
        authUsersByEmail.get(email)!.push(au)
      }
      if (aId) {
        if (!authUsersByAlunoId.has(aId)) authUsersByAlunoId.set(aId, [])
        authUsersByAlunoId.get(aId)!.push(au)
      }
    }

    for (const g of groups) {
      const targets = new Set<string>([g.alunoId])
      const guardianNames: string[] = []
      const guardians: GuardianInfo[] = []
      const linkedRespIds = respIdsByAluno.get(g.alunoId) || new Set<string>()

      for (const rId of linkedRespIds) {
        targets.add(rId)
        const r = respById.get(rId)
        const gAliases = new Set<string>([rId])
        const gNome = String(r?.nome || r?.dados?.nome || 'Responsável').trim()
        if (gNome) guardianNames.push(gNome)

        const rAuthId = String(r?.auth_id || r?.dados?.auth_id || r?.dados?.user_id || '').trim()
        const rEmail = (r?.email || r?.dados?.email || '').toLowerCase().trim() || null
        if (rAuthId) {
          targets.add(rAuthId)
          gAliases.add(rAuthId)
        }
        if (rEmail) {
          targets.add(rEmail)
          gAliases.add(rEmail)
        }

        for (const su of sysUsersByRespId.get(rId) || []) {
          if (su.id) {
            targets.add(String(su.id))
            gAliases.add(String(su.id))
          }
          if (su.auth_id) {
            targets.add(String(su.auth_id))
            gAliases.add(String(su.auth_id))
          }
          if (su.dados?.auth_id) {
            targets.add(String(su.dados.auth_id))
            gAliases.add(String(su.dados.auth_id))
          }
        }
        if (rEmail) {
          for (const su of sysUsersByEmail.get(rEmail) || []) {
            if (su.id) {
              targets.add(String(su.id))
              gAliases.add(String(su.id))
            }
            if (su.auth_id) {
              targets.add(String(su.auth_id))
              gAliases.add(String(su.auth_id))
            }
            if (su.dados?.auth_id) {
              targets.add(String(su.dados.auth_id))
              gAliases.add(String(su.dados.auth_id))
            }
          }
          for (const au of authUsersByEmail.get(rEmail) || []) {
            if (au.id) {
              targets.add(String(au.id))
              gAliases.add(String(au.id))
            }
          }
        }
        for (const au of authUsersByRespId.get(rId) || []) {
          if (au.id) {
            targets.add(String(au.id))
            gAliases.add(String(au.id))
          }
        }

        const hasActiveDevice = isAnyAliasActive(gAliases, oneSignalFleet.activeKeys)
        const hasValidEmail = Boolean(
          rEmail && isValidEmailSyntax(rEmail) && !isNonDeliverableTestEmail(rEmail)
        )

        guardians.push({
          id: rId,
          nome: gNome,
          email: rEmail,
          hasValidEmail,
          hasActiveDevice,
        })
      }

      const studentOwnAliases = new Set<string>([g.alunoId])
      for (const su of sysUsersByAlunoId.get(g.alunoId) || []) {
        if (su.id) {
          targets.add(String(su.id))
          studentOwnAliases.add(String(su.id))
        }
        if (su.auth_id) {
          targets.add(String(su.auth_id))
          studentOwnAliases.add(String(su.auth_id))
        }
      }
      for (const au of authUsersByAlunoId.get(g.alunoId) || []) {
        if (au.id) {
          targets.add(String(au.id))
          studentOwnAliases.add(String(au.id))
        }
      }

      const anyGuardianActive = guardians.some(item => item.hasActiveDevice)
      const studentAliasActive = isAnyAliasActive(studentOwnAliases, oneSignalFleet.activeKeys)
      g.hasActivePushDevice = anyGuardianActive || studentAliasActive

      const uniqueFallbackEmails = new Set<string>()
      for (const item of guardians) {
        if (!item.hasActiveDevice && item.hasValidEmail && item.email) {
          uniqueFallbackEmails.add(item.email)
        }
      }
      g.emailFallbackCount = uniqueFallbackEmails.size
      g.guardianNames = Array.from(new Set(guardianNames))
      g.guardiansCount = linkedRespIds.size
      g.guardians = guardians
      g.targetUserIds = Array.from(targets).filter(Boolean)
      g.hasTargets = linkedRespIds.size > 0 || g.targetUserIds.length > 1
    }
  }

  groups.sort((a, b) => {
    if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount
    return a.alunoNome.localeCompare(b.alunoNome, 'pt-BR')
  })

  return {
    supabaseService,
    groups,
    inactiveStudentsExcluded: inactiveAlunoIdsSet.size,
    oneSignalMockMode: oneSignalFleet.isMockMode,
    availableTurmas: Array.from(turmasSet).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })),
  }
}

async function isPushOcorrenciasEnabled(supabaseService: any): Promise<boolean> {
  try {
    const { data: row } = await supabaseService
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'ad_config')
      .maybeSingle()
    return row?.valor?.notificacoes?.pushOcorrencias !== false
  } catch {
    return true
  }
}

function getScopeCooldownSeconds(scopeKey: string): number {
  const lastAt = _bulkCooldownMap.get(scopeKey)
  if (!lastAt) return 0
  const elapsed = Date.now() - lastAt
  if (elapsed >= BULK_COOLDOWN_MS) {
    _bulkCooldownMap.delete(scopeKey)
    return 0
  }
  return Math.ceil((BULK_COOLDOWN_MS - elapsed) / 1000)
}

/**
 * GET /api/ocorrencias/reenviar-push-lote?ano=2026&turma=todas
 * Lista os alunos com ocorrências aguardando ciência, status de aparelhos ativos no OneSignal
 * e elegibilidade de e-mail para responsáveis sem celular ativo.
 */
export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const ano = searchParams.get('ano') || 'todos'
    const turma = searchParams.get('turma') || 'todas'

    const [{ supabaseService, groups, inactiveStudentsExcluded, availableTurmas, oneSignalMockMode }, pauseStatus, smtpCfg] =
      await Promise.all([
        buildPendingStudentsSummary({ ano, turma }),
        getPushPauseStatus(),
        getSmtpConfig().catch(() => null),
      ])

    const pushOcorrenciasEnabled = await isPushOcorrenciasEnabled(supabaseService)
    const scopeKey = `${ano}::${turma}`

    let exemptStudentsCount = 0
    if (pauseStatus.paused) {
      for (const g of groups) {
        const ex = isNotificationExemptFromPause(pauseStatus, {
          alunoId: g.alunoId,
          targetUserIds: g.targetUserIds,
        })
        if (ex.exempt) exemptStudentsCount++
      }
    }

    const totalPendingOccurrences = groups.reduce((acc, g) => acc + g.pendingCount, 0)
    const studentsWithActivePush = groups.filter(g => g.hasActivePushDevice).length
    const studentsWithoutActivePush = groups.filter(g => !g.hasActivePushDevice).length
    const studentsWithoutPushWithEmail = groups.filter(
      g => !g.hasActivePushDevice && g.emailFallbackCount > 0
    ).length
    const studentsWithAnyGuardianWithoutPushEmail = groups.filter(
      g => g.emailFallbackCount > 0
    ).length
    const studentsWithoutPushNoEmail = groups.filter(
      g => !g.hasActivePushDevice && g.emailFallbackCount === 0
    ).length

    return NextResponse.json({
      ok: true,
      filters: { ano, turma },
      availableTurmas,
      summary: {
        totalStudents: groups.length,
        totalPendingOccurrences,
        studentsWithGuardians: groups.filter(g => g.guardiansCount > 0).length,
        studentsWithoutGuardians: groups.filter(g => g.guardiansCount === 0).length,
        studentsWithActivePush,
        studentsWithoutActivePush,
        studentsWithoutPushWithEmail,
        studentsWithAnyGuardianWithoutPushEmail,
        studentsWithoutPushNoEmail,
        inactiveStudentsExcluded,
      },
      students: groups.map(g => ({
        alunoId: g.alunoId,
        alunoNome: g.alunoNome,
        friendlyAlunoNome: g.friendlyAlunoNome,
        turmaNome: g.turmaNome,
        ano: g.ano,
        pendingCount: g.pendingCount,
        latestOcId: g.latestOcId,
        latestData: g.latestData,
        guardiansCount: g.guardiansCount,
        guardianNames: g.guardianNames,
        guardians: g.guardians.map(item => ({
          id: item.id,
          nome: item.nome,
          email: item.email,
          hasValidEmail: item.hasValidEmail,
          hasActiveDevice: item.hasActiveDevice,
        })),
        hasTargets: g.hasTargets,
        hasActivePushDevice: g.hasActivePushDevice,
        emailFallbackCount: g.emailFallbackCount,
      })),
      globalConfig: {
        pushOcorrenciasEnabled,
        emailConfigured: Boolean(smtpCfg) || isEmailMockMode(),
        oneSignalConfigured: !oneSignalMockMode,
        paused: pauseStatus.paused,
        pauseReason: pauseStatus.pauseReason || null,
        exemptStudentsCount,
      },
      cooldownRemaining: getScopeCooldownSeconds(scopeKey),
    })
  } catch (err: any) {
    console.error('[GET /api/ocorrencias/reenviar-push-lote] Erro:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar alunos pendentes de ciência.' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/ocorrencias/reenviar-push-lote
 * Suporta:
 * - channel: 'push' (default): 1 notificação push consolidada por aluno
 * - channel: 'email_sem_celular': envia e-mail moderno para responsáveis sem celular ativo (até 12 alunos por chunk)
 */
export async function POST(request: Request) {
  const { user, dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !user || !dbUser) {
    return errorResponse || NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const ano = typeof body?.ano === 'string' && body.ano.trim() ? body.ano.trim() : 'todos'
    const turma = typeof body?.turma === 'string' && body.turma.trim() ? body.turma.trim() : 'todas'
    const channel = body?.channel === 'email_sem_celular' ? 'email_sem_celular' : 'push'
    const selectedAlunoIds: string[] | undefined = Array.isArray(body?.alunoIds)
      ? body.alunoIds.map((id: any) => cleanAlunoId(id)).filter(Boolean)
      : undefined

    const rawCustomMessage = typeof body?.customMessage === 'string' ? body.customMessage : ''
    const customMessage = rawCustomMessage
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_CUSTOM_MESSAGE_LEN)

    const senderDisplayName =
      dbUser.nome ||
      user.user_metadata?.nome ||
      user.user_metadata?.name ||
      (user.email ? user.email.split('@')[0] : 'Equipe Escolar')
    const batchId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

    // ── CANAL: E-MAIL MODERNO PARA RESPONSÁVEIS SEM CELULAR ATIVO ───────────
    if (channel === 'email_sem_celular') {
      const [{ supabaseService, groups }, smtpCfg] = await Promise.all([
        buildPendingStudentsSummary({ ano, turma, selectedAlunoIds }),
        getSmtpConfig().catch(() => null),
      ])

      if (!smtpCfg && !isEmailMockMode()) {
        return NextResponse.json(
          {
            ok: false,
            smtpNotConfigured: true,
            error: 'Serviço de e-mail SMTP não configurado no sistema.',
          },
          { status: 400 }
        )
      }

      const confirmedNoSubscribers = Boolean(body?.confirmedNoSubscribers)
      const emailEligibleGroups = groups.filter(g => {
        if (g.emailFallbackCount > 0) return true
        if (confirmedNoSubscribers) {
          return g.guardians.some(item => item.hasValidEmail && item.email)
        }
        return false
      })
      if (emailEligibleGroups.length === 0) {
        return NextResponse.json(
          {
            ok: false,
            noTargets: true,
            error:
              'Nenhum aluno selecionado possui responsável sem celular ativo com e-mail válido cadastrado.',
          },
          { status: 400 }
        )
      }

      const chunkGroups = emailEligibleGroups.slice(0, SAFE_EMAIL_STUDENTS_PER_CHUNK)
      const remainingAlunoIds = emailEligibleGroups
        .slice(SAFE_EMAIL_STUDENTS_PER_CHUNK)
        .map(g => g.alunoId)

      const appBaseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://impacto-edu.net').replace(/\/$/, '')
      const sentAlunoIds: string[] = []
      const failedAlunoIds: string[] = []
      let sentEmailsCount = 0
      let failedEmailsCount = 0
      let simulatedEmailsCount = 0
      let totalOccurrencesCovered = 0
      let rateLimited = false
      const ocHistoryUpdates: Array<{ id: string; dados: Record<string, any> }> = []
      const sentAtIso = new Date().toISOString()

      for (let gIdx = 0; gIdx < chunkGroups.length; gIdx++) {
        const group = chunkGroups[gIdx]
        const fallbackGuardians = group.guardians.filter(
          item =>
            (confirmedNoSubscribers || !item.hasActiveDevice) &&
            item.hasValidEmail &&
            item.email
        )

        const seenEmails = new Set<string>()
        const sentForStudent: string[] = []
        let failedForStudent = 0
        const ocorrenciaUrl = `${appBaseUrl}/agenda-digital/${encodeURIComponent(group.alunoId)}/ocorrencias?id=${encodeURIComponent(group.latestOcId)}`

        for (const g of fallbackGuardians) {
          const cleanMail = String(g.email || '').trim().toLowerCase()
          if (!cleanMail || seenEmails.has(cleanMail)) continue
          seenEmails.add(cleanMail)

          const res = await enviarEmailAvisoOcorrencia({
            destinatario: cleanMail,
            nomeDestinatario: g.nome,
            alunoNome: group.alunoNome,
            friendlyAlunoNome: group.friendlyAlunoNome,
            turmaNome: group.turmaNome || undefined,
            pendingCount: group.pendingCount,
            latestData: group.latestData || undefined,
            ocorrenciaUrl,
            customMessage: customMessage || undefined,
            smtpConfigOverride: smtpCfg,
            useFreshConnection: false,
            failFastOnRateLimit: true,
          })

          if (res.success) {
            sentEmailsCount++
            sentForStudent.push(cleanMail)
            if (res.simulated) simulatedEmailsCount++
          } else if (res.rateLimited) {
            rateLimited = true
            failedEmailsCount++
            failedForStudent++
            break
          } else {
            failedEmailsCount++
            failedForStudent++
          }

          await new Promise(r => setTimeout(r, 350))
        }

        if (sentForStudent.length > 0) {
          sentAlunoIds.push(group.alunoId)
          totalOccurrencesCovered += group.pendingCount

          const entry = {
            id: `OCEMAIL-${batchId}-${group.alunoId}`,
            sentAt: sentAtIso,
            sentById: user.id,
            sentByName: senderDisplayName,
            audience: 'familia',
            audienceLabel: 'E-mail (Responsáveis sem celular ativo)',
            deliveryChannel: 'email',
            customMessage: customMessage || null,
            status: 'sent',
            mock: simulatedEmailsCount > 0,
            isBulk: true,
            pendingCountInBatch: group.pendingCount,
            email: {
              sentCount: sentForStudent.length,
              recipients: sentForStudent,
            },
          }

          for (const ocRow of group.ocRows) {
            const prevHist = Array.isArray(ocRow.dados?.push_historico) ? ocRow.dados.push_historico : []
            ocHistoryUpdates.push({
              id: ocRow.id,
              dados: {
                ...ocRow.dados,
                push_historico: [entry, ...prevHist].slice(0, 20),
              },
            })
          }
        } else if (failedForStudent > 0) {
          failedAlunoIds.push(group.alunoId)
        }

        if (rateLimited) break
      }

      for (let i = 0; i < ocHistoryUpdates.length; i += 25) {
        const slice = ocHistoryUpdates.slice(i, i + 25)
        await Promise.allSettled(
          slice.map(item =>
            supabaseService.from('ocorrencias').update({ dados: item.dados }).eq('id', item.id)
          )
        )
      }

      const message = rateLimited
        ? `E-mail enviado para ${sentAlunoIds.length} aluno(s) (${sentEmailsCount} e-mail(s)). O servidor SMTP pediu pausa temporária; aguarde alguns instantes para retomar os restantes.`
        : `E-mail moderno enviado para ${sentEmailsCount} responsável(is) de ${sentAlunoIds.length} aluno(s) sem celular ativo!`

      return NextResponse.json({
        ok: true,
        channel: 'email_sem_celular',
        rateLimited,
        sentStudents: sentAlunoIds.length,
        sentEmailsCount,
        failedEmailsCount,
        simulatedEmailsCount,
        totalOccurrencesCovered,
        sentAlunoIds,
        failedAlunoIds,
        remainingAlunoIds,
        message,
      })
    }

    // ── CANAL: PUSH NOTIFICATION (ONSEIGNAL) ────────────────────────────────
    const scopeKey = `${ano}::${turma}`
    const waitSec = getScopeCooldownSeconds(scopeKey)
    if (waitSec > 0) {
      return NextResponse.json(
        {
          error: `Um reenvio em lote para este filtro acabou de ser disparado. Aguarde ${waitSec}s antes de enviar novamente.`,
          cooldownRemaining: waitSec,
        },
        { status: 429 }
      )
    }

    const { supabaseService, groups } = await buildPendingStudentsSummary({
      ano,
      turma,
      selectedAlunoIds,
    })

    const pushOcorrenciasEnabled = await isPushOcorrenciasEnabled(supabaseService)
    if (!pushOcorrenciasEnabled) {
      return NextResponse.json(
        {
          ok: false,
          disabledByConfig: true,
          error: 'As notificações push para ocorrências estão desativadas nas configurações da Agenda Digital.',
        },
        { status: 400 }
      )
    }

    if (groups.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          noTargets: true,
          error: 'Nenhum aluno ativo com ocorrência aguardando ciência encontrado para os filtros selecionados.',
        },
        { status: 400 }
      )
    }

    const senderCargo = cargo || perfil || dbUser.cargo || dbUser.perfil || 'Equipe Escolar'
    const senderFoto = dbUser.dados?.foto || dbUser.dados?.avatar || user.user_metadata?.foto || null
    const senderId = String(dbUser.id || user.id)

    const eligibleGroups = groups.filter(g => g.targetUserIds.length > 0)
    const noTargetsStudents = groups.length - eligibleGroups.length

    if (eligibleGroups.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          noTargets: true,
          error: 'Os alunos pendentes não possuem responsáveis vinculados para receber notificações.',
        },
        { status: 400 }
      )
    }

    const outcomes: Array<{ group: PendingStudentGroup; res: any }> = []
    for (let i = 0; i < eligibleGroups.length; i += BATCH_SIZE) {
      const slice = eligibleGroups.slice(i, i + BATCH_SIZE)
      const batchResults = await Promise.allSettled(
        slice.map(group => {
          const title =
            group.pendingCount > 1
              ? '🔔 Lembrete: Ocorrências Aguardando Ciência'
              : '🔔 Lembrete: Ocorrência Aguardando Ciência'

          const bodyMessage = customMessage
            ? `${group.friendlyAlunoNome}: ${customMessage}`
            : group.pendingCount > 1
              ? `Lembrete: há ${group.pendingCount} ocorrências de ${group.friendlyAlunoNome} aguardando sua ciência. Toque para conferir.`
              : `Lembrete: há uma ocorrência de ${group.friendlyAlunoNome} aguardando sua ciência. Toque para conferir.`

          return sendAgendaPushNotification({
            type: 'ocorrencias',
            itemId: `OC_BULK_RESEND_${group.alunoId}_${batchId}`,
            collapseId: `oc_bulk_${group.alunoId}_${batchId}`,
            senderUserId: user.id,
            title,
            message: bodyMessage,
            targetUserIds: group.targetUserIds,
            targetUrl: `/agenda-digital/${encodeURIComponent(group.alunoId)}/ocorrencias?id=${encodeURIComponent(group.latestOcId)}`,
            metadata: {
              aluno_id: group.alunoId,
              aluno_nome: group.friendlyAlunoNome,
              perfil_destino: 'familiar',
              item_id: group.latestOcId,
              ocorrencia_id: group.latestOcId,
              rota: 'ocorrencias',
              is_reminder: true,
              is_bulk_reminder: true,
              pending_count: group.pendingCount,
              reminder_batch_id: batchId,
              reminder_sent_by: user.id,
              reminder_sent_by_name: senderDisplayName,
              sender_id: senderId,
              sender_auth_id: user.id,
              sender_name: senderDisplayName,
              sender_email: dbUser.email || user.email || null,
              sender_cargo: senderCargo,
              sender_foto: senderFoto,
            },
          })
        })
      )

      batchResults.forEach((r, idx) => {
        outcomes.push({
          group: slice[idx],
          res: r.status === 'fulfilled' ? r.value : { success: false, error: r.reason?.message || 'Erro' },
        })
      })
    }

    let sentStudents = 0
    let noSubscribersStudents = 0
    let pausedStudents = 0
    let disabledStudents = 0
    let failedStudents = 0
    let mockStudents = 0
    let totalOccurrencesCovered = 0
    const noSubscriberAlunoIds: string[] = []

    const ocHistoryUpdates: Array<{ id: string; dados: Record<string, any> }> = []
    const sentAtIso = new Date().toISOString()

    for (const { group, res } of outcomes) {
      let status: 'sent' | 'no_subscribers' | 'paused' | 'failed' = 'failed'
      if (res?.skipped) {
        if (res.reason === 'notifications_paused') {
          pausedStudents++
          status = 'paused'
        } else if (res.reason === 'disabled_by_admin_config') {
          disabledStudents++
        } else {
          noSubscribersStudents++
          status = 'no_subscribers'
          noSubscriberAlunoIds.push(group.alunoId)
        }
      } else if (res?.success) {
        sentStudents++
        if (res.mock) mockStudents++
        status = 'sent'
        totalOccurrencesCovered += group.pendingCount
        // Mesmo quando um dos responsáveis tem aparelho ativo, outros responsáveis do aluno podem não ter
        if (group.emailFallbackCount > 0 && !group.hasActivePushDevice) {
          noSubscriberAlunoIds.push(group.alunoId)
        }
      } else if (res?.noSubscribers) {
        noSubscribersStudents++
        status = 'no_subscribers'
        noSubscriberAlunoIds.push(group.alunoId)
      } else {
        failedStudents++
      }

      if (status === 'sent' || status === 'no_subscribers') {
        const entry = {
          id: `OCBULK-${batchId}-${group.alunoId}`,
          sentAt: sentAtIso,
          sentById: user.id,
          sentByName: senderDisplayName,
          audience: 'familia',
          audienceLabel: 'Responsáveis do Aluno (Lote Sem Ciência)',
          customMessage: customMessage || null,
          status,
          mock: Boolean(res?.mock),
          isBulk: true,
          pendingCountInBatch: group.pendingCount,
          notificationId: res?.notificationId || res?.data?.id || null,
        }

        for (const ocRow of group.ocRows) {
          const prevHist = Array.isArray(ocRow.dados?.push_historico) ? ocRow.dados.push_historico : []
          ocHistoryUpdates.push({
            id: ocRow.id,
            dados: {
              ...ocRow.dados,
              push_historico: [entry, ...prevHist].slice(0, 20),
            },
          })
        }
      }
    }

    if (sentStudents === 0 && pausedStudents > 0 && failedStudents === 0 && noSubscribersStudents === 0) {
      return NextResponse.json(
        {
          ok: false,
          paused: true,
          error:
            'As notificações push estão pausadas globalmente no sistema. Desative o modo pausa para reenviar notificações.',
        },
        { status: 409 }
      )
    }

    if (sentStudents === 0 && disabledStudents > 0 && failedStudents === 0) {
      return NextResponse.json(
        {
          ok: false,
          disabledByConfig: true,
          error: 'O envio de notificações push para ocorrências está desativado nas configurações.',
        },
        { status: 400 }
      )
    }

    if (sentStudents === 0 && failedStudents > 0 && noSubscribersStudents === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Não foi possível entregar as notificações via OneSignal. Verifique as credenciais e tente novamente.',
        },
        { status: 502 }
      )
    }

    for (let i = 0; i < ocHistoryUpdates.length; i += 25) {
      const slice = ocHistoryUpdates.slice(i, i + 25)
      await Promise.allSettled(
        slice.map(item =>
          supabaseService.from('ocorrencias').update({ dados: item.dados }).eq('id', item.id)
        )
      )
    }

    _bulkCooldownMap.set(scopeKey, Date.now())

    let message = ''
    if (sentStudents > 0) {
      message = `Push reenviado para ${sentStudents} aluno(s) (${totalOccurrencesCovered} ocorrência(s) sem ciência)!`
      if (noSubscribersStudents > 0) {
        message += ` • ${noSubscribersStudents} sem aparelho inscrito.`
      }
      if (pausedStudents > 0) {
        message += ` • ${pausedStudents} silenciado(s) pela pausa global.`
      }
    } else if (noSubscribersStudents > 0) {
      message = `Nenhum dos ${noSubscribersStudents} aluno(s) pendentes possui aparelho com push ativo no OneSignal no momento.`
    } else {
      message = 'Processamento concluído sem entregas válidas.'
    }

    return NextResponse.json({
      ok: true,
      channel: 'push',
      delivered: sentStudents > 0,
      noSubscribers: sentStudents === 0 && noSubscribersStudents > 0,
      sentStudents,
      noSubscribersStudents,
      noSubscriberAlunoIds: Array.from(new Set(noSubscriberAlunoIds)),
      pausedStudents,
      failedStudents,
      noTargetsStudents,
      totalOccurrencesCovered,
      mock: mockStudents > 0,
      cooldownRemaining: 30,
      message,
    })
  } catch (err: any) {
    console.error('[POST /api/ocorrencias/reenviar-push-lote] Erro:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao reenviar notificações em lote.' },
      { status: 500 }
    )
  }
}

import { supabaseServer } from '@/lib/supabaseServer'
import { getAdminClient, getAllAuthUsersCached, invalidateAuthUsersCache } from '@/lib/server/supabaseAdminSingleton'
import { clearAuthGuardCache } from '@/lib/server/authGuard'
import { invalidateAlunosCache, invalidateGruposCache } from '@/lib/server/turmasGruposCache'
import { invalidateColaboradoresCache } from '@/lib/server/colaboradoresCache'

export const INACTIVE_STUDENT_STATUSES = [
  'inativo',
  'inativa',
  'evadido',
  'transferido',
  'cancelado',
  'trancado',
  'desistente',
]

/**
 * Verifica se o status acadêmico/matrícula do aluno é inativo.
 */
export function isStudentInactiveStatus(student: any): boolean {
  if (!student) return true
  if (student.inativo === true || student.dados?.inativo === true) return true

  const topStatus = String(student.status || '').trim().toLowerCase()
  const dadosStatus = String(student.dados?.status || '').trim().toLowerCase()

  if (topStatus && INACTIVE_STUDENT_STATUSES.includes(topStatus)) return true
  if (dadosStatus && INACTIVE_STUDENT_STATUSES.includes(dadosStatus)) return true

  if (!topStatus && !dadosStatus) {
    if (student.ativo === false || student.dados?.ativo === false) return true
    const ativoStr = String(student.dados?.ativo ?? '').trim().toLowerCase()
    if (ativoStr === 'false' || ativoStr === 'nao' || ativoStr === 'não') return true
  }

  return false
}

/**
 * Verifica se o acesso do aluno ao sistema está bloqueado (seja por matrícula inativa ou bloqueio manual de acesso).
 */
export function isStudentAccessBlocked(student: any): boolean {
  if (isStudentInactiveStatus(student)) return true
  if (student?.dados?.acesso_inativo === true || student?.dados?.acesso_bloqueado === true) return true
  if (String(student?.dados?.auth_status || '').trim().toUpperCase() === 'INATIVO') return true
  return false
}

/**
 * Verifica se o responsável possui bloqueio direto de acesso ao sistema.
 */
export function isResponsavelAccessBlocked(resp: any): boolean {
  if (!resp) return true
  if (resp.dados?.acesso_inativo === true || resp.dados?.acesso_bloqueado === true) return true
  if (String(resp.dados?.status || '').trim().toLowerCase() === 'inativo') return true
  if (String(resp.dados?.auth_status || '').trim().toUpperCase() === 'INATIVO') return true
  return false
}

/**
 * Normaliza referências de ID/matrícula de aluno para cruzamento com aluno_responsavel.
 */
function getStudentMatchTokens(student: any): string[] {
  const raw = [
    student?.id,
    student?.matricula,
    student?.codigo,
    student?.dados?.codigo,
    student?.dados?.codigoAluno,
    student?.dados?.id,
  ]
  const tokens = new Set<string>()
  for (const val of raw) {
    if (val === undefined || val === null) continue
    const s = String(val).trim().toLowerCase()
    if (!s) continue
    tokens.add(s)
    const unpadded = s.replace(/^0+/, '')
    if (unpadded) tokens.add(unpadded)
  }
  return Array.from(tokens)
}

/**
 * Verifica se um ou mais IDs de responsável possuem pelo menos um aluno ATIVO vinculado.
 */
export async function checkResponsavelHasActiveStudent(
  responsavelIds: string | string[],
  options?: {
    requireFinOrPed?: boolean
    supabaseClient?: any
  }
): Promise<{
  hasActiveStudent: boolean
  activeStudents: any[]
  inactiveStudents: any[]
  allStudents: any[]
}> {
  const client = options?.supabaseClient || getAdminClient() || supabaseServer
  const requireFinOrPed = options?.requireFinOrPed !== false

  const ids = (Array.isArray(responsavelIds) ? responsavelIds : [responsavelIds])
    .map(id => String(id || '').trim())
    .filter(Boolean)

  if (ids.length === 0) {
    return { hasActiveStudent: false, activeStudents: [], inactiveStudents: [], allStudents: [] }
  }

  const { data: links } = await client
    .from('aluno_responsavel')
    .select('aluno_id, responsavel_id, resp_financeiro, resp_pedagogico, resp_outro, tipo')
    .in('responsavel_id', ids)

  if (!links || links.length === 0) {
    return { hasActiveStudent: false, activeStudents: [], inactiveStudents: [], allStudents: [] }
  }

  const validLinks = requireFinOrPed
    ? links.filter(
        (l: any) =>
          l.resp_financeiro === true ||
          l.resp_pedagogico === true ||
          l.tipo === 'financeiro' ||
          l.tipo === 'pedagogico'
      )
    : links

  if (validLinks.length === 0) {
    return { hasActiveStudent: false, activeStudents: [], inactiveStudents: [], allStudents: [] }
  }

  const targetRefs: string[] = Array.from(
    new Set(validLinks.map((l: any) => String(l.aluno_id || '').trim()).filter(Boolean))
  )

  if (targetRefs.length === 0) {
    return { hasActiveStudent: false, activeStudents: [], inactiveStudents: [], allStudents: [] }
  }

  const formatRef = (r: string) => (/[ ,()\/]/.test(r) ? `"${r.replace(/"/g, '\\"')}"` : r)
  const formattedRefs = targetRefs.map(formatRef).join(',')

  const { data: studentsData } = await client
    .from('alunos')
    .select(
      'id, nome, matricula, status, turma, email, dados_ativo:dados->ativo, dados_status:dados->>status, dados_inativo:dados->inativo, dados_acesso_inativo:dados->acesso_inativo, dados_acesso_bloqueado:dados->acesso_bloqueado, dados_auth_status:dados->>auth_status'
    )
    .or(`id.in.(${formattedRefs}),matricula.in.(${formattedRefs})`)

  const allStudents = (Array.isArray(studentsData) ? studentsData : []).map((s: any) => ({
    id: s.id,
    nome: s.nome,
    matricula: s.matricula,
    status: s.status,
    turma: s.turma,
    email: s.email,
    dados: {
      ativo: s.dados_ativo,
      status: s.dados_status,
      inativo: s.dados_inativo,
      acesso_inativo: s.dados_acesso_inativo,
      acesso_bloqueado: s.dados_acesso_bloqueado,
      auth_status: s.dados_auth_status,
    },
  }))
  const activeStudents = allStudents.filter(s => !isStudentAccessBlocked(s))
  const inactiveStudents = allStudents.filter(s => isStudentAccessBlocked(s))

  return {
    hasActiveStudent: activeStudents.length > 0,
    activeStudents,
    inactiveStudents,
    allStudents,
  }
}

/**
 * Retorna o conjunto de IDs de responsáveis que possuem APENAS alunos inativos (nenhum aluno ativo),
 * ou que estão explicitamente marcados como acesso inativo.
 */
const INACTIVE_RESP_CACHE_TTL_MS = 45 * 1000
const gStatusHelper = globalThis as unknown as {
  __inactiveOnlyRespCache?: {
    data: {
      inactiveRespIds: Set<string>
      activeRespIds: Set<string>
      activeFinOrPedRespIds: Set<string>
      inactiveAlunoIds: Set<string>
      activeAlunoIds: Set<string>
    }
    expires: number
  } | null
  __inactiveOnlyRespInflight?: Promise<any> | null
}

export function invalidateInactiveOnlyRespCache() {
  gStatusHelper.__inactiveOnlyRespCache = null
}

export async function getInactiveOnlyResponsavelIds(
  supabaseClient?: any
): Promise<{
  inactiveRespIds: Set<string>
  activeRespIds: Set<string>
  activeFinOrPedRespIds: Set<string>
  inactiveAlunoIds: Set<string>
  activeAlunoIds: Set<string>
}> {
  const now = Date.now()
  if (!supabaseClient && gStatusHelper.__inactiveOnlyRespCache && gStatusHelper.__inactiveOnlyRespCache.expires > now) {
    return gStatusHelper.__inactiveOnlyRespCache.data
  }

  if (!supabaseClient && gStatusHelper.__inactiveOnlyRespInflight) {
    return gStatusHelper.__inactiveOnlyRespInflight
  }

  const run = async () => {
  const client = supabaseClient || getAdminClient() || supabaseServer

  const fetchAll = async (table: string, selectStr: string) => {
    let all: any[] = []
    let from = 0
    const step = 1000
    while (true) {
      const { data, error } = await client.from(table).select(selectStr).range(from, from + step - 1)
      if (error || !data || data.length === 0) break
      all = all.concat(data)
      if (data.length < step) break
      from += step
    }
    return all
  }

  const [alunosRaw, links, responsaveisRaw] = await Promise.all([
    fetchAll(
      'alunos',
      'id, matricula, status, dados_inativo:dados->>inativo, dados_status:dados->>status, dados_ativo:dados->>ativo, dados_codigo:dados->>codigo, dados_codigoAluno:dados->>codigoAluno, dados_id:dados->>id'
    ),
    fetchAll('aluno_responsavel', 'aluno_id, responsavel_id, resp_financeiro, resp_pedagogico, tipo'),
    fetchAll(
      'responsaveis',
      'id, dados_acesso_inativo:dados->>acesso_inativo, dados_acesso_bloqueado:dados->>acesso_bloqueado, dados_status:dados->>status, dados_auth_status:dados->>auth_status'
    ),
  ])

  const alunos = alunosRaw.map((a: any) => ({
    id: a.id,
    matricula: a.matricula,
    status: a.status,
    dados: {
      inativo: a.dados_inativo === 'true' || a.dados_inativo === true,
      status: a.dados_status,
      ativo: a.dados_ativo === 'true' ? true : a.dados_ativo === 'false' ? false : a.dados_ativo,
      codigo: a.dados_codigo,
      codigoAluno: a.dados_codigoAluno,
      id: a.dados_id,
    },
  }))

  const responsaveis = responsaveisRaw.map((r: any) => ({
    id: r.id,
    dados: {
      acesso_inativo: r.dados_acesso_inativo === 'true' || r.dados_acesso_inativo === true,
      acesso_bloqueado: r.dados_acesso_bloqueado === 'true' || r.dados_acesso_bloqueado === true,
      status: r.dados_status,
      auth_status: r.dados_auth_status,
    },
  }))

  const studentByToken = new Map<string, any>()
  const inactiveAlunoIds = new Set<string>()
  const activeAlunoIds = new Set<string>()

  for (const a of alunos) {
    const isInat = isStudentInactiveStatus(a)
    if (isInat) {
      inactiveAlunoIds.add(String(a.id).trim())
    } else {
      activeAlunoIds.add(String(a.id).trim())
    }
    for (const tok of getStudentMatchTokens(a)) {
      studentByToken.set(tok, a)
    }
  }

  const respLinksMap = new Map<string, any[]>()
  for (const l of links) {
    const rid = String(l.responsavel_id || '').trim()
    if (!rid) continue
    if (!respLinksMap.has(rid)) respLinksMap.set(rid, [])
    respLinksMap.get(rid)!.push(l)
  }

  const inactiveRespIds = new Set<string>()
  const activeRespIds = new Set<string>()
  const activeFinOrPedRespIds = new Set<string>()

  for (const r of responsaveis) {
    const rid = String(r.id || '').trim()
    if (!rid) continue

    const rLinks = respLinksMap.get(rid) || []
    let hasAnyValidStudent = false
    let hasActiveStudent = false
    let hasActiveFinOrPed = false

    for (const l of rLinks) {
      const ref = String(l.aluno_id || '').trim().toLowerCase()
      const unpadded = ref.replace(/^0+/, '')
      const st = studentByToken.get(ref) || (unpadded ? studentByToken.get(unpadded) : null)
      if (!st) continue
      hasAnyValidStudent = true
      if (!isStudentInactiveStatus(st)) {
        hasActiveStudent = true
        const isFinOrPed =
          l.resp_financeiro === true ||
          l.resp_pedagogico === true ||
          l.tipo === 'financeiro' ||
          l.tipo === 'pedagogico'
        if (isFinOrPed) {
          hasActiveFinOrPed = true
        }
      }
    }

    if (hasActiveStudent) {
      activeRespIds.add(rid)
      if (hasActiveFinOrPed && !isResponsavelAccessBlocked(r)) {
        activeFinOrPedRespIds.add(rid)
      }
    } else if (hasAnyValidStudent || isResponsavelAccessBlocked(r)) {
      // Todos os alunos vinculados estão inativos (ou o próprio responsável está inativo)
      inactiveRespIds.add(rid)
    }
  }

  const result = {
    inactiveRespIds,
    activeRespIds,
    activeFinOrPedRespIds,
    inactiveAlunoIds,
    activeAlunoIds,
  }
  if (!supabaseClient) {
    gStatusHelper.__inactiveOnlyRespCache = { data: result, expires: Date.now() + INACTIVE_RESP_CACHE_TTL_MS }
  }
  return result
  }

  if (!supabaseClient) {
    gStatusHelper.__inactiveOnlyRespInflight = run().finally(() => {
      gStatusHelper.__inactiveOnlyRespInflight = null
    })
    return gStatusHelper.__inactiveOnlyRespInflight
  }
  return run()
}

/**
 * Sincroniza o estado de acesso (Supabase Auth, grupos da Agenda Digital e participantes do Chat)
 * quando um aluno é inativado, bloqueado ou reativado.
 */
export async function syncStudentAndGuardiansAccess(studentId: string): Promise<void> {
  const admin = getAdminClient()
  const client = admin || supabaseServer
  const cleanStudentId = String(studentId || '').trim()
  if (!cleanStudentId) return

  try {
    const { data: student } = await client
      .from('alunos')
      .select('id, nome, matricula, email, status, turma, dados')
      .or(`id.eq.${cleanStudentId},matricula.eq.${cleanStudentId}`)
      .limit(1)
      .maybeSingle()

    if (!student) return

    const studentBlocked = isStudentAccessBlocked(student)
    const studentInactive = isStudentInactiveStatus(student)

    const authUsers = await getAllAuthUsersCached()
    const { data: sysUsers } = await client
      .from('system_users')
      .select('id, email, status, perfil, cargo')

    const activeStaffEmails = new Set(
      (sysUsers || [])
        .filter((u: any) => String(u.status || 'ativo').trim().toLowerCase() !== 'inativo')
        .map((u: any) => String(u.email || '').trim().toLowerCase())
        .filter(Boolean)
    )

    // 1. Sincronizar Auth do próprio aluno
    const code = String(student.matricula || student.dados?.codigo || student.id || '').trim()
    const virtualEmail = `${code}@aluno.impacto.edu.br`.toLowerCase()
    const realEmail = String(student.email || student.dados?.email || '').trim().toLowerCase()

    const studentAuthUsers = authUsers.filter((u: any) => {
      const ue = String(u.email || '').trim().toLowerCase()
      return (
        ue === virtualEmail ||
        (realEmail && ue === realEmail) ||
        String(u.user_metadata?.aluno_id || '') === String(student.id)
      )
    })

    if (admin) {
      for (const au of studentAuthUsers) {
        const ue = String(au.email || '').trim().toLowerCase()
        if (ue && activeStaffEmails.has(ue)) continue // Preserva conta se for colaborador ativo

        if (studentBlocked) {
          await admin.auth.admin
            .updateUserById(au.id, {
              ban_duration: '876000h',
              user_metadata: {
                ...(au.user_metadata || {}),
                status: 'inativo',
                acesso_bloqueado: true,
              },
            })
            .catch(() => {})
          await admin.auth.admin.signOut(au.id, 'global').catch(() => {})
        } else {
          await admin.auth.admin
            .updateUserById(au.id, {
              ban_duration: 'none',
              user_metadata: {
                ...(au.user_metadata || {}),
                status: 'ativo',
                acesso_bloqueado: false,
              },
            })
            .catch(() => {})
        }
      }
    }

    // 2. Buscar responsáveis vinculados ao aluno
    const studentRefs = Array.from(
      new Set([String(student.id), String(student.matricula || ''), String(student.dados?.codigo || '')].filter(Boolean))
    )

    const { data: links } = await client
      .from('aluno_responsavel')
      .select('responsavel_id')
      .in('aluno_id', studentRefs)

    const respIds = Array.from(
      new Set((links || []).map((l: any) => String(l.responsavel_id || '').trim()).filter(Boolean))
    )

    const orphanRespIds: string[] = []

    if (respIds.length > 0) {
      const { data: respsData } = await client
        .from('responsaveis')
        .select('id, nome, email, auth_id, proibido, dados')
        .in('id', respIds)

      for (const resp of respsData || []) {
        const rid = String(resp.id).trim()
        const { hasActiveStudent } = await checkResponsavelHasActiveStudent(rid, {
          requireFinOrPed: true,
          supabaseClient: client,
        })
        const respBlocked = !hasActiveStudent || isResponsavelAccessBlocked(resp)
        if (!hasActiveStudent) {
          orphanRespIds.push(rid)
        }

        const remail = String(resp.email || resp.dados?.email || '').trim().toLowerCase()
        const isStaff = Boolean(remail && activeStaffEmails.has(remail))

        const matchedRespAuth = authUsers.filter((u: any) => {
          const ue = String(u.email || '').trim().toLowerCase()
          return (
            (resp.auth_id && u.id === resp.auth_id) ||
            (remail && ue === remail) ||
            String(u.user_metadata?.responsavel_id || '') === rid
          )
        })

        if (admin) {
          for (const au of matchedRespAuth) {
            if (isStaff) {
              // Colaborador mantém acesso ao sistema, mas atualiza hasDualRole conforme tenha aluno ativo
              await admin.auth.admin
                .updateUserById(au.id, {
                  ban_duration: 'none',
                  user_metadata: {
                    ...(au.user_metadata || {}),
                    hasDualRole: !respBlocked,
                  },
                })
                .catch(() => {})
            } else if (respBlocked) {
              await admin.auth.admin
                .updateUserById(au.id, {
                  ban_duration: '876000h',
                  user_metadata: {
                    ...(au.user_metadata || {}),
                    status: 'inativo',
                    acesso_bloqueado: true,
                  },
                })
                .catch(() => {})
              await admin.auth.admin.signOut(au.id, 'global').catch(() => {})
            } else {
              await admin.auth.admin
                .updateUserById(au.id, {
                  ban_duration: 'none',
                  user_metadata: {
                    ...(au.user_metadata || {}),
                    status: 'ativo',
                    acesso_bloqueado: false,
                  },
                })
                .catch(() => {})
            }
          }
        }
      }
    }

    // 3. Se o aluno está inativo, remover de agenda_grupos (alunosIds) e encerrar participação em grupos do chat
    if (studentInactive) {
      const { data: groups } = await client.from('agenda_grupos').select('id, dados')
      if (groups && Array.isArray(groups)) {
        for (const group of groups) {
          const gDados = group.dados || {}
          const gAlunosIds: string[] = Array.isArray(gDados.alunosIds) ? gDados.alunosIds.map(String) : []
          if (gAlunosIds.includes(String(student.id))) {
            const updatedIds = gAlunosIds.filter(id => id !== String(student.id))
            await client
              .from('agenda_grupos')
              .update({ dados: { ...gDados, alunosIds: updatedIds } })
              .eq('id', group.id)
          }
        }
      }

      const nowIso = new Date().toISOString()
      const idsToLeaveChat = Array.from(
        new Set([
          String(student.id),
          ...studentAuthUsers.map((u: any) => String(u.id)),
          ...orphanRespIds,
        ].filter(Boolean))
      )

      if (idsToLeaveChat.length > 0) {
        try {
          await client
            .from('chat_participants')
            .update({ left_at: nowIso })
            .in('user_id', idsToLeaveChat)
            .is('left_at', null)
        } catch {}
      }
    }

    invalidateAuthUsersCache()
    invalidateAlunosCache()
    invalidateGruposCache()
    clearAuthGuardCache()
  } catch (err: any) {
    console.error('[syncStudentAndGuardiansAccess] Error:', err?.message || err)
  }
}

/**
 * Sincroniza o acesso de um colaborador no Supabase Auth, grupos da Agenda Digital e chats
 * quando ele é inativado ou reativado (por /configuracoes/usuarios ou /rh/funcionarios).
 * - Se inativo E possuir vínculo ativo como Responsável ou Aluno: faz downgrade estrito para
 *   Família/Responsável (ou Aluno), removendo hasDualRole, system_user_id, colaborador_id e staff metadata,
 *   e remove vínculos operacionais de staff em agenda_grupos e chat_participants.
 * - Se inativo SEM vínculo familiar/estudantil ativo: bloqueia (ban_duration: '876000h') e encerra sessões globais.
 * - Se ativo: restaura metadata institucional (role_type: 'staff') e recalcula hasDualRole.
 */
export async function syncCollaboratorAccessStatus(params: {
  userId?: string | null
  authId?: string | null
  email?: string | null
  status?: string | null
  nome?: string | null
  cargo?: string | null
  perfil?: string | null
  systemUserDados?: any
  supabaseClient?: any
}) {
  try {
    const admin = getAdminClient()
    const client = params.supabaseClient || admin || supabaseServer
    if (!client) return

    let effectiveUserId = String(params.userId || '').trim()
    let effectiveAuthId = String(params.authId || '').trim()
    let effectiveEmail = String(params.email || '').trim().toLowerCase()
    let effectiveStatus = params.status
    let effectiveNome = params.nome || ''
    let effectiveCargo = params.cargo || ''
    let effectivePerfil = params.perfil || ''
    let sysDados = params.systemUserDados

    // Completar dados a partir de system_users caso faltem informações
    if (effectiveUserId || effectiveEmail || effectiveAuthId) {
      const safeUid = effectiveUserId.replace(/"/g, '')
      const safeAid = effectiveAuthId.replace(/"/g, '')
      const safeEmail = effectiveEmail.replace(/"/g, '')
      const orParts: string[] = []
      if (safeUid) orParts.push(`id.eq."${safeUid}"`)
      if (safeAid) orParts.push(`auth_id.eq."${safeAid}"`)
      if (safeEmail) orParts.push(`email.ilike."${safeEmail}"`)

      if (orParts.length > 0) {
        const { data: sysRow } = await client
          .from('system_users')
          .select('id, auth_id, nome, email, cargo, perfil, status, dados')
          .or(orParts.join(','))
          .limit(1)
          .maybeSingle()

        if (sysRow) {
          effectiveUserId = effectiveUserId || String(sysRow.id || '').trim()
          effectiveAuthId = effectiveAuthId || String(sysRow.auth_id || '').trim()
          effectiveEmail = effectiveEmail || String(sysRow.email || '').trim().toLowerCase()
          if (effectiveStatus === undefined || effectiveStatus === null || effectiveStatus === '') {
            effectiveStatus = sysRow.status
          }
          effectiveNome = effectiveNome || String(sysRow.nome || '')
          effectiveCargo = effectiveCargo || String(sysRow.cargo || '')
          effectivePerfil = effectivePerfil || String(sysRow.perfil || '')
          sysDados = sysDados || sysRow.dados
        }
      }
    }

    const isInactive = String(effectiveStatus || 'ativo').trim().toLowerCase() === 'inativo'
    const funcId = String(sysDados?.funcionario_id || sysDados?.funcId || '').trim()
    const linkedRespId = String(sysDados?.responsavel_id || '').trim()

    // 1. Verificar se existe vínculo familiar/estudantil ativo (ex.: responsável com alunos ativos)
    let activeResp: any = null
    let activeAluno: any = null

    const respOrParts: string[] = []
    if (effectiveEmail) respOrParts.push(`email.ilike."${effectiveEmail.replace(/"/g, '')}"`)
    if (effectiveAuthId) respOrParts.push(`auth_id.eq."${effectiveAuthId.replace(/"/g, '')}"`)
    if (linkedRespId) respOrParts.push(`id.eq."${linkedRespId.replace(/"/g, '')}"`)

    if (respOrParts.length > 0) {
      const { data: respRows } = await client
        .from('responsaveis')
        .select('id, nome, email, auth_id, proibido, dados')
        .or(respOrParts.join(','))
        .limit(10)

      for (const r of respRows || []) {
        if (isResponsavelAccessBlocked(r)) continue
        const { hasActiveStudent } = await checkResponsavelHasActiveStudent(String(r.id).trim(), {
          requireFinOrPed: true,
          supabaseClient: client,
        })
        if (hasActiveStudent) {
          activeResp = r
          break
        }
      }
    }

    if (!activeResp && effectiveEmail) {
      const { data: alunoRows } = await client
        .from('alunos')
        .select('id, nome, matricula, status, email, dados')
        .ilike('email', effectiveEmail)
        .limit(10)

      for (const a of alunoRows || []) {
        if (!isStudentAccessBlocked(a)) {
          activeAluno = a
          break
        }
      }
    }

    // 2. Localizar todas as contas Auth correspondentes e sincronizar metadata/ban
    const authUsers = admin ? await getAllAuthUsersCached().catch(() => []) : []
    const matchedMap = new Map<string, any>()

    for (const u of authUsers) {
      const uEmail = String(u.email || '').trim().toLowerCase()
      const uSysId = String(u.user_metadata?.system_user_id || u.app_metadata?.system_user_id || '').trim()
      const uColabId = String(u.user_metadata?.colaborador_id || u.app_metadata?.colaborador_id || '').trim()
      const matchesId =
        (effectiveAuthId && u.id === effectiveAuthId) ||
        (effectiveUserId && (u.id === effectiveUserId || uSysId === effectiveUserId || uColabId === effectiveUserId))
      const matchesEmail = Boolean(effectiveEmail && uEmail === effectiveEmail)
      if (matchesId || matchesEmail) {
        matchedMap.set(u.id, u)
      }
    }

    if (admin && matchedMap.size === 0 && (effectiveAuthId || effectiveUserId)) {
      const candidateId = effectiveAuthId || effectiveUserId
      if (/^[0-9a-f-]{36}$/i.test(candidateId)) {
        const { data: singleRes } = await admin.auth.admin.getUserById(candidateId).catch(() => ({ data: { user: null } }))
        if (singleRes?.user) {
          matchedMap.set(singleRes.user.id, singleRes.user)
        }
      }
    }

    const matchedAuthIds: string[] = Array.from(matchedMap.keys())

    if (admin) {
      for (const au of matchedMap.values()) {
        const existingAppMeta = { ...(au.app_metadata || {}) }
        const existingUserMeta = { ...(au.user_metadata || {}) }

        if (isInactive) {
          if (activeResp) {
            await admin.auth.admin
              .updateUserById(au.id, {
                ban_duration: 'none',
                app_metadata: {
                  ...existingAppMeta,
                  role_type: 'responsavel',
                  perfil: 'Família',
                  cargo: 'Responsável',
                  responsavel_id: String(activeResp.id),
                  system_user_id: null,
                  colaborador_id: null,
                },
                user_metadata: {
                  ...existingUserMeta,
                  nome: activeResp.nome || existingUserMeta.nome || effectiveNome,
                  perfil: 'Família',
                  cargo: 'Responsável',
                  responsavel_id: String(activeResp.id),
                  colaborador_id: null,
                  system_user_id: null,
                  hasDualRole: false,
                  status: 'ativo',
                  acesso_bloqueado: false,
                },
              })
              .catch((e: any) => console.warn('[syncCollaboratorAccessStatus] Resp downgrade failed:', e?.message))
          } else if (activeAluno) {
            await admin.auth.admin
              .updateUserById(au.id, {
                ban_duration: 'none',
                app_metadata: {
                  ...existingAppMeta,
                  role_type: 'aluno',
                  perfil: 'Família',
                  cargo: 'Aluno',
                  aluno_id: String(activeAluno.id),
                  system_user_id: null,
                  colaborador_id: null,
                },
                user_metadata: {
                  ...existingUserMeta,
                  nome: activeAluno.nome || existingUserMeta.nome || effectiveNome,
                  perfil: 'Família',
                  cargo: 'Aluno',
                  aluno_id: String(activeAluno.id),
                  ...(activeAluno.matricula ? { matricula: activeAluno.matricula } : {}),
                  colaborador_id: null,
                  system_user_id: null,
                  hasDualRole: false,
                  status: 'ativo',
                  acesso_bloqueado: false,
                },
              })
              .catch((e: any) => console.warn('[syncCollaboratorAccessStatus] Aluno downgrade failed:', e?.message))
          } else {
            await admin.auth.admin
              .updateUserById(au.id, {
                ban_duration: '876000h',
                app_metadata: {
                  ...existingAppMeta,
                  role_type: 'staff',
                  ...(effectivePerfil ? { perfil: effectivePerfil } : {}),
                  ...(effectiveCargo ? { cargo: effectiveCargo } : {}),
                },
                user_metadata: {
                  ...existingUserMeta,
                  status: 'inativo',
                  acesso_bloqueado: true,
                  hasDualRole: false,
                },
              })
              .catch((e: any) => console.warn('[syncCollaboratorAccessStatus] Staff ban failed:', e?.message))
            await admin.auth.admin.signOut(au.id, 'global').catch(() => {})
          }
        } else {
          const staffSysId = effectiveUserId || existingUserMeta.system_user_id || existingAppMeta.system_user_id || au.id
          const hasDual = Boolean(activeResp || activeAluno)
          const resolvedPerfil = effectivePerfil || existingAppMeta.perfil || existingUserMeta.perfil || 'Colaborador'
          const resolvedCargo = effectiveCargo || existingAppMeta.cargo || existingUserMeta.cargo || 'Colaborador'

          await admin.auth.admin
            .updateUserById(au.id, {
              ban_duration: 'none',
              app_metadata: {
                ...existingAppMeta,
                role_type: 'staff',
                perfil: resolvedPerfil,
                cargo: resolvedCargo,
                system_user_id: String(staffSysId),
                ...(activeResp ? { responsavel_id: String(activeResp.id) } : {}),
                ...(activeAluno ? { aluno_id: String(activeAluno.id) } : {}),
              },
              user_metadata: {
                ...existingUserMeta,
                ...(effectiveNome ? { nome: effectiveNome } : {}),
                perfil: resolvedPerfil,
                cargo: resolvedCargo,
                colaborador_id: String(staffSysId),
                system_user_id: String(staffSysId),
                ...(activeResp ? { responsavel_id: String(activeResp.id) } : {}),
                ...(activeAluno ? { aluno_id: String(activeAluno.id) } : {}),
                hasDualRole: hasDual,
                status: 'ativo',
                acesso_bloqueado: false,
              },
            })
            .catch((e: any) => console.warn('[syncCollaboratorAccessStatus] Staff restore failed:', e?.message))
        }
      }
    }

    // 3. Se inativo, remover de grupos operacionais da Agenda Digital e encerrar participações de staff no Chat
    if (isInactive) {
      const rawIds = [
        effectiveUserId,
        effectiveAuthId,
        funcId,
        sysDados?.colaborador_id,
        sysDados?.uid_legacy,
        ...matchedAuthIds,
      ]
        .map(v => String(v || '').trim())
        .filter(Boolean)
      const colabIdVariants = new Set<string>()
      for (const id of rawIds) {
        colabIdVariants.add(id)
        if (id.startsWith('f_')) {
          colabIdVariants.add(id.slice(2))
        } else {
          colabIdVariants.add(`f_${id}`)
        }
      }

      if (colabIdVariants.size > 0) {
        const { data: groups } = await client.from('agenda_grupos').select('id, dados')
        if (Array.isArray(groups)) {
          for (const grp of groups) {
            const gDados = grp.dados || {}
            const gColabs: string[] = Array.isArray(gDados.colaboradoresIds) ? gDados.colaboradoresIds.map(String) : []
            const gFuncs: string[] = Array.isArray(gDados.funcionariosIds) ? gDados.funcionariosIds.map(String) : []
            const nextColabs = gColabs.filter(id => !colabIdVariants.has(id.trim()))
            const nextFuncs = gFuncs.filter(id => !colabIdVariants.has(id.trim()))

            if (nextColabs.length !== gColabs.length || nextFuncs.length !== gFuncs.length) {
              const updatedDados: any = { ...gDados }
              if (Array.isArray(gDados.colaboradoresIds)) updatedDados.colaboradoresIds = nextColabs
              if (Array.isArray(gDados.funcionariosIds)) updatedDados.funcionariosIds = nextFuncs
              await client
                .from('agenda_grupos')
                .update({ dados: updatedDados })
                .eq('id', grp.id)
            }
          }
        }

        const nowIso = new Date().toISOString()
        const chatIds = Array.from(colabIdVariants)
        if (!activeResp && !activeAluno) {
          try {
            await client
              .from('chat_participants')
              .update({ left_at: nowIso, unread_count: 0 })
              .in('user_id', chatIds)
              .is('left_at', null)
          } catch {}
        } else {
          // Usuário continua ativo como Família/Aluno: encerrar apenas participações explicitamente de colaborador/staff
          try {
            const { data: parts } = await client
              .from('chat_participants')
              .select('id, user_perfil')
              .in('user_id', chatIds)
              .is('left_at', null)

            const staffPartIds = (parts || [])
              .filter((p: any) => {
                const perfilStr = String(p.user_perfil || '').trim().toLowerCase()
                if (!perfilStr) return false
                const isFamilyPart = ['família', 'familia', 'responsável', 'responsavel', 'aluno'].some(k =>
                  perfilStr.includes(k)
                )
                return !isFamilyPart
              })
              .map((p: any) => p.id)

            if (staffPartIds.length > 0) {
              await client
                .from('chat_participants')
                .update({ left_at: nowIso, unread_count: 0 })
                .in('id', staffPartIds)
            }
          } catch {}
        }
      }
    }

    invalidateAuthUsersCache()
    invalidateColaboradoresCache()
    invalidateGruposCache()
    for (const auId of matchedAuthIds) {
      clearAuthGuardCache(auId)
    }
    if (effectiveUserId) clearAuthGuardCache(effectiveUserId)
    if (effectiveAuthId) clearAuthGuardCache(effectiveAuthId)
  } catch (err: any) {
    console.error('[syncCollaboratorAccessStatus] Error:', err?.message || err)
  }
}

import { getAdminClient, getAllAuthUsersCached } from '@/lib/server/supabaseAdminSingleton'
import { resolveCollaboratorUsers, CollaboratorUser } from '@/lib/server/collaboratorLookup'
import {
  getColaboradorIds,
  getInstitutionalMasterAdminIds,
  getResponsavelIdsForTargets,
} from '@/lib/server/notificationHelper'
import { getCachedSystemUsers } from '@/lib/server/turmasGruposCache'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { isStudentInactiveStatus } from '@/lib/server/studentStatusHelper'

export const OCORRENCIAS_PUSH_CONFIG_KEY = 'ocorrencias_push_config'

export interface OcorrenciasPushConfig {
  /** Habilita globalmente o envio de notificações push de ocorrências para colaboradores selecionados */
  enabled: boolean
  /** Envia push aos colaboradores marcados quando uma nova ocorrência é registrada */
  notifyOnNewOcorrencia: boolean
  /** Envia push aos colaboradores marcados quando a família confirma ciência de uma ocorrência */
  notifyOnCienciaConfirmada: boolean
  /** Emite alerta em tempo real (banner/som) nas telas abertas dos colaboradores marcados */
  notifyRealtimeSound: boolean
  /** IDs dos colaboradores selecionados (system_users.id) */
  selectedUserIds: string[]
  /** Indica se a configuração já foi salva manualmente pelo menos uma vez */
  configured: boolean
  updatedAt?: string
}

export const DEFAULT_OCORRENCIAS_PUSH_CONFIG: OcorrenciasPushConfig = {
  enabled: true,
  notifyOnNewOcorrencia: true,
  notifyOnCienciaConfirmada: true,
  notifyRealtimeSound: true,
  selectedUserIds: [],
  configured: false,
}

/**
 * Busca inscrições e dispositivos ativos de um usuário no OneSignal (iOS, Android, Web Push)
 */
export async function fetchUserOneSignalSubscriptions(
  appId: string,
  apiKey: string,
  identifiers: string[]
): Promise<Array<{ id: string; type: string; enabled: boolean }>> {
  const activeSubs: Array<{ id: string; type: string; enabled: boolean }> = []
  const seenSubIds = new Set<string>()

  for (const ident of identifiers) {
    if (!ident) continue
    try {
      // 1. Tentar por external_id
      const res = await fetch(
        `https://onesignal.com/api/v1/apps/${appId}/users/by/external_id/${encodeURIComponent(ident)}`,
        {
          headers: { Authorization: `Basic ${apiKey}` },
          cache: 'no-store',
        }
      )
      if (res.ok) {
        const data = await res.json()
        const subs = Array.isArray(data.subscriptions) ? data.subscriptions : []
        for (const s of subs) {
          if (s.id && !seenSubIds.has(s.id) && s.enabled !== false && s.notification_types !== -99) {
            seenSubIds.add(s.id)
            activeSubs.push({ id: s.id, type: s.type || 'Push', enabled: true })
          }
        }
        if (activeSubs.length > 0) return activeSubs
      }
    } catch {}

    // 2. Se for alias colaborador_id
    try {
      const colabRes = await fetch(
        `https://onesignal.com/api/v1/apps/${appId}/users/by/colaborador_id/${encodeURIComponent(ident)}`,
        {
          headers: { Authorization: `Basic ${apiKey}` },
          cache: 'no-store',
        }
      )
      if (colabRes.ok) {
        const data = await colabRes.json()
        const subs = Array.isArray(data.subscriptions) ? data.subscriptions : []
        for (const s of subs) {
          if (s.id && !seenSubIds.has(s.id) && s.enabled !== false && s.notification_types !== -99) {
            seenSubIds.add(s.id)
            activeSubs.push({ id: s.id, type: s.type || 'Push', enabled: true })
          }
        }
        if (activeSubs.length > 0) return activeSubs
      }
    } catch {}

    // 3. Se for e-mail
    if (ident.includes('@')) {
      try {
        const emailRes = await fetch(
          `https://onesignal.com/api/v1/apps/${appId}/users/by/email/${encodeURIComponent(ident.toLowerCase().trim())}`,
          {
            headers: { Authorization: `Basic ${apiKey}` },
            cache: 'no-store',
          }
        )
        if (emailRes.ok) {
          const data = await emailRes.json()
          const subs = Array.isArray(data.subscriptions) ? data.subscriptions : []
          for (const s of subs) {
            if (s.id && !seenSubIds.has(s.id) && s.enabled !== false && s.notification_types !== -99) {
              seenSubIds.add(s.id)
              activeSubs.push({ id: s.id, type: s.type || 'Push', enabled: true })
            }
          }
          if (activeSubs.length > 0) return activeSubs
        }
      } catch {}
    }
  }

  return activeSubs
}

/**
 * Obtém os IDs primários (system_users.id) dos Administradores Master ativos
 * para servir como seleção inicial caso a configuração ainda não tenha sido salva no banco.
 */
async function getInitialMasterAdminPrimaryIds(supabaseService: any): Promise<string[]> {
  try {
    const { data: adminUsers, error } = await supabaseService
      .from('system_users')
      .select('id, cargo, perfil, status')
      .or('status.neq.inativo,status.is.null')
      .limit(100)

    if (error || !adminUsers) return []

    const masterRoles = [
      'administrador master',
      'administrador',
      'admin',
      'diretor geral',
      'diretora geral',
      'master',
    ]

    const ids: string[] = []
    adminUsers.forEach((u: any) => {
      const cargo = String(u.cargo || '').toLowerCase().trim()
      const perfil = String(u.perfil || '').toLowerCase().trim()
      if ((masterRoles.includes(cargo) || masterRoles.includes(perfil)) && u.id) {
        ids.push(String(u.id))
      }
    })
    return Array.from(new Set(ids))
  } catch {
    return []
  }
}

/**
 * Lê a configuração de notificações push de ocorrências da tabela `configuracoes`.
 * Se ainda não houver configuração salva, pré-popula com os Administradores Master ativos.
 */
export async function getOcorrenciasPushConfig(): Promise<OcorrenciasPushConfig> {
  try {
    const supabaseService = getAdminClient()
    const { data: row } = await supabaseService
      .from('configuracoes')
      .select('valor, updated_at')
      .eq('chave', OCORRENCIAS_PUSH_CONFIG_KEY)
      .maybeSingle()

    const val = row?.valor
    if (val && typeof val === 'object') {
      const selectedUserIds: string[] = Array.isArray(val.selectedUserIds)
        ? Array.from(new Set<string>(val.selectedUserIds.map((id: any) => String(id || '').trim()).filter(Boolean)))
        : []

      return {
        enabled: val.enabled ?? true,
        notifyOnNewOcorrencia: val.notifyOnNewOcorrencia ?? true,
        notifyOnCienciaConfirmada: val.notifyOnCienciaConfirmada ?? true,
        notifyRealtimeSound: val.notifyRealtimeSound ?? true,
        selectedUserIds,
        configured: Boolean(val.configured ?? true),
        updatedAt: val.updatedAt || row?.updated_at || undefined,
      }
    }

    // Fallback inicial antes do primeiro salvamento: pré-seleciona os Administradores Master
    const initialIds = await getInitialMasterAdminPrimaryIds(supabaseService)
    return {
      ...DEFAULT_OCORRENCIAS_PUSH_CONFIG,
      selectedUserIds: initialIds,
      configured: false,
    }
  } catch (err) {
    console.warn('[OcorrenciasPushHelper] Erro ao carregar ocorrencias_push_config:', err)
    return { ...DEFAULT_OCORRENCIAS_PUSH_CONFIG }
  }
}

/**
 * Salva a configuração de notificações push de ocorrências na tabela `configuracoes`.
 */
export async function saveOcorrenciasPushConfig(
  partial: Partial<OcorrenciasPushConfig>
): Promise<OcorrenciasPushConfig> {
  const supabaseService = getAdminClient()
  const current = await getOcorrenciasPushConfig()

  const selectedUserIds = Array.isArray(partial.selectedUserIds)
    ? Array.from(new Set(partial.selectedUserIds.map(id => String(id || '').trim()).filter(Boolean)))
    : current.selectedUserIds

  const nextConfig: OcorrenciasPushConfig = {
    enabled: partial.enabled ?? current.enabled ?? true,
    notifyOnNewOcorrencia: partial.notifyOnNewOcorrencia ?? current.notifyOnNewOcorrencia ?? true,
    notifyOnCienciaConfirmada: partial.notifyOnCienciaConfirmada ?? current.notifyOnCienciaConfirmada ?? true,
    notifyRealtimeSound: partial.notifyRealtimeSound ?? current.notifyRealtimeSound ?? true,
    selectedUserIds,
    configured: true,
    updatedAt: new Date().toISOString(),
  }

  const { error } = await supabaseService
    .from('configuracoes')
    .upsert({
      chave: OCORRENCIAS_PUSH_CONFIG_KEY,
      valor: nextConfig,
      updated_at: nextConfig.updatedAt,
    })

  if (error) {
    throw new Error(error.message)
  }

  // Invalidar cache global de /api/configuracoes se existir no processo
  const globalCache = (globalThis as any).configCache
  if (globalCache && typeof globalCache.clear === 'function') {
    globalCache.clear()
  }

  return nextConfig
}

/**
 * Resolve os colaboradores selecionados em todos os seus aliases do OneSignal e busca suas subscriptions diretas.
 */
export async function resolveOcorrenciasCollaboratorTargets(customUserIds?: string[]): Promise<{
  config: OcorrenciasPushConfig
  effectiveUsers: CollaboratorUser[]
  pushTargets: string[]
  targetSubscriptionIds: string[]
  deviceBreakdown: Record<string, string[]>
}> {
  const supabaseService = getAdminClient()
  const config = await getOcorrenciasPushConfig()

  const rawTargetIds = Array.isArray(customUserIds)
    ? customUserIds.map(id => String(id || '').trim()).filter(Boolean)
    : config.selectedUserIds

  if (rawTargetIds.length === 0) {
    // Se ainda não foi configurado manualmente e a lista veio vazia por algum motivo, fallback seguro
    if (!customUserIds && !config.configured) {
      const masterIds = await getInstitutionalMasterAdminIds()
      return {
        config,
        effectiveUsers: [],
        pushTargets: masterIds,
        targetSubscriptionIds: [],
        deviceBreakdown: {},
      }
    }
    return {
      config,
      effectiveUsers: [],
      pushTargets: [],
      targetSubscriptionIds: [],
      deviceBreakdown: {},
    }
  }

  const [effectiveUsers, expandedColabIds] = await Promise.all([
    resolveCollaboratorUsers(supabaseService, rawTargetIds),
    getColaboradorIds(rawTargetIds),
  ])

  const pushTargetsSet = new Set<string>(expandedColabIds)
  effectiveUsers.forEach(u => {
    if (u.id) pushTargetsSet.add(String(u.id))
    if (u.auth_id) pushTargetsSet.add(String(u.auth_id))
    if (u.email) pushTargetsSet.add(String(u.email).toLowerCase().trim())
  })

  const appId = process.env.ONESIGNAL_APP_ID || process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || ''
  const apiKey = process.env.ONESIGNAL_REST_API_KEY || ''
  const targetSubscriptionIds: string[] = []
  const deviceBreakdown: Record<string, string[]> = {}

  if (appId && apiKey && effectiveUsers.length > 0) {
    await Promise.allSettled(
      effectiveUsers.map(async u => {
        const idCandidates = [u.id, u.auth_id, u.email].filter(Boolean).map(String)
        const subs = await fetchUserOneSignalSubscriptions(appId, apiKey, idCandidates)
        if (subs.length > 0) {
          deviceBreakdown[u.nome] = subs.map(s => s.type)
          subs.forEach(s => targetSubscriptionIds.push(s.id))
        }
      })
    )
  }

  return {
    config,
    effectiveUsers,
    pushTargets: Array.from(pushTargetsSet).filter(Boolean),
    targetSubscriptionIds: Array.from(new Set(targetSubscriptionIds)),
    deviceBreakdown,
  }
}

export interface NotifyOcorrenciaColaboradoresParams {
  action: 'nova_ocorrencia' | 'ciencia_confirmada' | 'reenvio' | 'teste'
  ocorrenciaId: string
  alunoId?: string
  alunoNome?: string
  turmaNome?: string
  senderUserId?: string
  senderId?: string
  senderName?: string
  senderEmail?: string | null
  senderCargo?: string
  senderFoto?: string | null
  customUserIds?: string[]
  resendBatchId?: string
  customMessage?: string
}

export interface OcorrenciaFamilyGuardianDiagnostic {
  id: string
  nome: string
  parentesco: string
  email: string | null
  respPedagogico: boolean
  respFinanceiro: boolean
  hasActiveDevice: boolean
  deviceCount: number
  devices: Array<{ id: string; type: string }>
  aliases: string[]
  subscriptionIds: string[]
}

/**
 * Resolve os responsáveis vinculados a um aluno, todos os seus aliases do OneSignal
 * e o status de inscrição de aparelhos ativos para reenvio de notificações de ocorrência.
 */
export async function resolveOcorrenciaFamilyRecipients(
  alunoId: string,
  selectedResponsavelIds?: string[]
): Promise<{
  guardians: OcorrenciaFamilyGuardianDiagnostic[]
  pushTargets: string[]
  targetSubscriptionIds: string[]
}> {
  const cleanAlunoId = String(alunoId || '').replace(/^(?:a_|_ALU)/i, '').trim()
  if (!cleanAlunoId) {
    return { guardians: [], pushTargets: [], targetSubscriptionIds: [] }
  }

  const supabaseService = getAdminClient()
  const searchAlunoIds = Array.from(
    new Set(
      [
        cleanAlunoId,
        cleanAlunoId.replace(/^0+/, ''),
        !isNaN(Number(cleanAlunoId)) ? String(Number(cleanAlunoId)).padStart(6, '0') : '',
      ].filter(Boolean)
    )
  )

  const { data: links } = await supabaseService
    .from('aluno_responsavel')
    .select('aluno_id, responsavel_id, parentesco, resp_financeiro, resp_pedagogico')
    .in('aluno_id', searchAlunoIds)

  const linkMap = new Map<
    string,
    { parentesco: string; respFinanceiro: boolean; respPedagogico: boolean }
  >()
  const respIds: string[] = []
  for (const l of links || []) {
    const rId = String(l.responsavel_id || '').trim()
    if (!rId) continue
    if (!linkMap.has(rId)) {
      respIds.push(rId)
      linkMap.set(rId, {
        parentesco: String(l.parentesco || '').trim(),
        respFinanceiro: Boolean(l.resp_financeiro),
        respPedagogico: Boolean(l.resp_pedagogico),
      })
    }
  }

  const [respRowsRes, sysUsers, authUsers] = await Promise.all([
    respIds.length > 0
      ? supabaseService
          .from('responsaveis')
          .select('id, nome, parentesco, email, auth_id, dados')
          .in('id', respIds)
      : Promise.resolve({ data: [] as any[] }),
    getCachedSystemUsers().catch(() => [] as any[]),
    getAllAuthUsersCached().catch(() => [] as any[]),
  ])

  const respById = new Map<string, any>()
  for (const r of respRowsRes.data || []) {
    if (r?.id) respById.set(String(r.id).trim(), r)
  }

  const appId = process.env.ONESIGNAL_APP_ID || process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || ''
  const apiKey = process.env.ONESIGNAL_REST_API_KEY || ''

  const guardians: OcorrenciaFamilyGuardianDiagnostic[] = await Promise.all(
    respIds.map(async rId => {
      const r = respById.get(rId) || {}
      const linkMeta = linkMap.get(rId)
      const aliasSet = new Set<string>([rId])

      const email = (r.email || r.dados?.email || '').toLowerCase().trim() || null
      const directAuthId = String(r.auth_id || r.dados?.auth_id || r.dados?.user_id || '').trim()
      if (directAuthId) aliasSet.add(directAuthId)
      if (email) aliasSet.add(email)

      for (const su of sysUsers || []) {
        const suRespId = String(su?.dados?.responsavel_id || su?.dados?.responsavelId || '').trim()
        const suEmail = (su?.email || '').toLowerCase().trim()
        if ((suRespId && suRespId === rId) || (email && suEmail && suEmail === email)) {
          if (su.id) aliasSet.add(String(su.id).trim())
          if (su.auth_id) aliasSet.add(String(su.auth_id).trim())
          if (su.dados?.auth_id) aliasSet.add(String(su.dados.auth_id).trim())
        }
      }

      for (const au of authUsers || []) {
        const auEmail = (au?.email || '').toLowerCase().trim()
        const metaRespId = String(au?.user_metadata?.responsavel_id || '').trim()
        if ((email && auEmail === email) || (metaRespId && metaRespId === rId)) {
          if (au.id) aliasSet.add(String(au.id).trim())
        }
      }

      const idCandidates = Array.from(aliasSet).filter(Boolean)
      let subs: Array<{ id: string; type: string; enabled: boolean }> = []
      if (appId && apiKey && idCandidates.length > 0) {
        subs = await fetchUserOneSignalSubscriptions(appId, apiKey, idCandidates).catch(() => [])
      }

      return {
        id: rId,
        nome: String(r.nome || r.dados?.nome || 'Responsável').trim(),
        parentesco: String(linkMeta?.parentesco || r.parentesco || r.dados?.parentesco || 'Responsável').trim(),
        email,
        respPedagogico: Boolean(linkMeta?.respPedagogico || r.dados?.resp_pedagogico || r.dados?.isPedagogico),
        respFinanceiro: Boolean(linkMeta?.respFinanceiro || r.dados?.resp_financeiro),
        hasActiveDevice: subs.length > 0,
        deviceCount: subs.length,
        devices: subs.map(s => ({ id: s.id, type: s.type })),
        aliases: idCandidates,
        subscriptionIds: subs.map(s => s.id),
      }
    })
  )

  const selectedSet =
    Array.isArray(selectedResponsavelIds) && selectedResponsavelIds.length > 0
      ? new Set(selectedResponsavelIds.map(id => String(id).trim()).filter(Boolean))
      : null

  const filteredGuardians = selectedSet
    ? guardians.filter(g => selectedSet.has(g.id))
    : guardians

  const pushTargetsSet = new Set<string>()
  const subscriptionSet = new Set<string>()

  filteredGuardians.forEach(g => {
    g.aliases.forEach(a => pushTargetsSet.add(a))
    g.subscriptionIds.forEach(s => subscriptionSet.add(s))
  })

  // Quando não há filtro específico de responsável, inclui todos os aliases resolvidos pelo helper padrão
  // (incluindo eventual login virtual do próprio aluno)
  if (!selectedSet) {
    const fallbackIds = await getResponsavelIdsForTargets({ targetStudents: [cleanAlunoId] }).catch(() => [])
    fallbackIds.forEach(id => {
      if (id) pushTargetsSet.add(String(id).trim())
    })
  }

  return {
    guardians,
    pushTargets: Array.from(pushTargetsSet).filter(Boolean),
    targetSubscriptionIds: Array.from(subscriptionSet).filter(Boolean),
  }
}

/**
 * Envia notificação push e broadcast Realtime sobre ocorrência exclusivamente para os colaboradores
 * marcados nas configurações de ocorrências (`ocorrencias_push_config`).
 */
export async function notifyOcorrenciaToColaboradores(params: NotifyOcorrenciaColaboradoresParams) {
  const {
    action,
    ocorrenciaId,
    alunoId,
    alunoNome,
    turmaNome,
    senderUserId,
    senderId,
    senderName,
    senderEmail,
    senderCargo,
    senderFoto,
    customUserIds,
    resendBatchId,
    customMessage,
  } = params

  const isTest = action === 'teste'
  const isResend = action === 'reenvio'
  const {
    config,
    effectiveUsers,
    pushTargets,
    targetSubscriptionIds,
    deviceBreakdown,
  } = await resolveOcorrenciasCollaboratorTargets(customUserIds)

  if (!isTest) {
    if (!config.enabled) {
      return {
        ok: true,
        skipped: true,
        reason: 'ocorrencias_colab_push_disabled',
        notifiedCount: 0,
      }
    }
    if (action === 'nova_ocorrencia' && !config.notifyOnNewOcorrencia) {
      return {
        ok: true,
        skipped: true,
        reason: 'notify_on_new_ocorrencia_disabled',
        notifiedCount: 0,
      }
    }
    if (action === 'ciencia_confirmada' && !config.notifyOnCienciaConfirmada) {
      return {
        ok: true,
        skipped: true,
        reason: 'notify_on_ciencia_disabled',
        notifiedCount: 0,
      }
    }
  }

  if (pushTargets.length === 0) {
    return {
      ok: false,
      skipped: true,
      reason: 'no_collaborators_selected',
      notifiedCount: 0,
      error: 'Nenhum colaborador está selecionado para receber notificações de ocorrências.',
    }
  }

  const cleanNomeAluno = alunoNome?.trim() || 'o aluno'
  const turmaSuffix = turmaNome?.trim() ? ` (${turmaNome.trim()})` : ''
  const cleanCustomMsg = customMessage?.trim()

  let title = '⚠️ Nova Ocorrência Escolar'
  let message = `Uma nova ocorrência foi registrada para ${cleanNomeAluno}${turmaSuffix}.`
  let pushItemId = `colab_${ocorrenciaId}`

  if (isTest) {
    title = '🔔 Teste de Notificação: Ocorrências Escolares'
    message = 'Notificação de teste recebida com sucesso! Você está configurado(a) para receber alertas de ocorrências disciplinares.'
    pushItemId = `test_ocorr_${Date.now()}`
  } else if (isResend) {
    const batchSuffix = resendBatchId || `${Date.now()}`
    title = '🔔 Lembrete: Ocorrência Escolar'
    message = cleanCustomMsg
      ? `${cleanNomeAluno}: ${cleanCustomMsg}`
      : `Lembrete: há uma ocorrência de ${cleanNomeAluno}${turmaSuffix} para acompanhamento. Toque para visualizar.`
    pushItemId = `colab_resend_${ocorrenciaId}_${batchSuffix}`
  } else if (action === 'ciencia_confirmada') {
    title = '✍️ Ciência de Ocorrência Confirmada'
    message = `A família de ${cleanNomeAluno}${turmaSuffix} confirmou ciência da ocorrência.`
    pushItemId = `ciencia_${ocorrenciaId}`
  } else if (senderName && senderName !== 'Colaborador') {
    message = `${senderName} registrou uma nova ocorrência para ${cleanNomeAluno}${turmaSuffix}.`
  }

  const targetUrl = ocorrenciaId && !isTest
    ? `/academico/ocorrencias?id=${encodeURIComponent(String(ocorrenciaId))}`
    : '/academico/ocorrencias'

  const pushResult = await sendAgendaPushNotification({
    type: isTest ? 'test' : 'ocorrencias',
    itemId: pushItemId,
    senderUserId,
    title,
    message,
    targetUserIds: pushTargets,
    targetSubscriptionIds: targetSubscriptionIds.length > 0 ? targetSubscriptionIds : undefined,
    collapseId: isTest
      ? `test_oc_${Date.now()}`
      : isResend
        ? `oc_colab_rem_${ocorrenciaId}_${resendBatchId || Date.now()}`
        : `oc_colab_${ocorrenciaId}`,
    targetUrl,
    metadata: {
      item_id: String(ocorrenciaId || pushItemId),
      ocorrencia_id: String(ocorrenciaId || ''),
      rota: 'ocorrencias',
      action,
      is_test: isTest,
      is_reminder: isResend,
      ...(isResend && resendBatchId ? { reminder_batch_id: resendBatchId } : {}),
      perfil_destino: 'colaborador',
      context: 'colaborador',
      isColab: true,
      targetUrl,
      sender_id: senderId || senderUserId || null,
      sender_auth_id: senderUserId || null,
      sender_name: senderName || 'Sistema',
      sender_email: senderEmail || null,
      sender_cargo: senderCargo || 'Equipe Escolar',
      sender_foto: senderFoto || null,
      ...(alunoId ? { student_ref_id: String(alunoId) } : {}),
    },
  })

  // Broadcast Realtime para exibir banner imediato e alerta sonoro nas telas conectadas dos colaboradores selecionados
  if (isTest || config.notifyRealtimeSound !== false) {
    try {
      const supabaseService = getAdminClient()
      const channel = supabaseService.channel('ocorrencias_push_shared_room')
      await channel.send({
        type: 'broadcast',
        event: 'OCORRENCIA_PUSH_NOTIFY',
        payload: {
          data: {
            id: ocorrenciaId || pushItemId,
            title,
            message,
            action,
            studentName: cleanNomeAluno,
            studentClass: turmaNome || '',
            targetUserIds: pushTargets,
            targetUrl,
            notifySound: config.notifyRealtimeSound !== false,
            isTest,
          },
        },
      })
      await supabaseService.removeChannel(channel)
    } catch (rtErr) {
      console.warn('[OcorrenciasPushHelper] Aviso no broadcast Realtime:', rtErr)
    }
  }

  return {
    ok: true,
    isTest,
    notifiedCount: effectiveUsers.length || rawCountFallback(pushTargets),
    users: effectiveUsers.map(u => ({ id: u.id, nome: u.nome, email: u.email })),
    directDevicesReached: targetSubscriptionIds.length,
    deviceBreakdown,
    pushResult,
  }
}

function rawCountFallback(targets: string[]): number {
  return Math.max(1, Math.ceil(targets.length / 2))
}

export function cleanOcorrenciaAlunoId(id: any): string {
  return String(id || '').replace(/^(?:a_|_ALU)/i, '').trim()
}

function expandAlunoLookupIds(rawIds: string[]): string[] {
  const out = new Set<string>()
  for (const raw of rawIds) {
    const clean = cleanOcorrenciaAlunoId(raw)
    if (!clean) continue
    out.add(clean)
    const unpadded = clean.replace(/^0+/, '')
    if (unpadded) out.add(unpadded)
    const numeric = Number(clean)
    if (!isNaN(numeric) && numeric > 0) {
      out.add(String(numeric).padStart(6, '0'))
    }
  }
  return Array.from(out)
}

function indexAlunoRowInMap(map: Map<string, any>, row: any): void {
  if (!row) return
  const keys = [row.id, row.matricula, row.dados?.codigo, row.dados?.codigoAluno]
  for (const k of keys) {
    const clean = cleanOcorrenciaAlunoId(k)
    if (!clean) continue
    map.set(clean, row)
    const unpadded = clean.replace(/^0+/, '')
    if (unpadded) map.set(unpadded, row)
  }
}

/**
 * Busca registros da tabela `alunos` em lotes (por `id` e fallback por `matricula`)
 * retornando status atualizado sem cache para validação de aluno ativo.
 */
export async function fetchAlunosStatusMapByIds(
  supabaseClient: any,
  alunoIds: string[]
): Promise<Map<string, any>> {
  const map = new Map<string, any>()
  const cleanInputs = Array.from(new Set(alunoIds.map(cleanOcorrenciaAlunoId).filter(Boolean)))
  if (cleanInputs.length === 0) return map

  const client = supabaseClient || getAdminClient()
  const expandedIds = expandAlunoLookupIds(cleanInputs)
  const chunkSize = 120

  for (let i = 0; i < expandedIds.length; i += chunkSize) {
    const chunk = expandedIds.slice(i, i + chunkSize)
    const { data } = await client
      .from('alunos')
      .select('id, nome, matricula, turma, status, dados')
      .in('id', chunk)
    for (const row of data || []) {
      indexAlunoRowInMap(map, row)
    }
  }

  const missingClean = cleanInputs.filter(
    id => !map.has(id) && !map.has(id.replace(/^0+/, ''))
  )
  if (missingClean.length > 0) {
    const missingExpanded = expandAlunoLookupIds(missingClean)
    for (let i = 0; i < missingExpanded.length; i += chunkSize) {
      const chunk = missingExpanded.slice(i, i + chunkSize)
      const { data } = await client
        .from('alunos')
        .select('id, nome, matricula, turma, status, dados')
        .in('matricula', chunk)
      for (const row of data || []) {
        indexAlunoRowInMap(map, row)
      }
    }
  }

  return map
}

/**
 * Resolve os dados cadastrais e status de atividade de um aluno para ocorrências.
 */
export async function resolveAlunoRecordForOcorrencia(
  alunoId: string,
  supabaseClient?: any
): Promise<{
  alunoRow: any | null
  alunoNome: string
  turmaRef: string
  alunoAtivo: boolean
  alunoStatus: string
}> {
  const clean = cleanOcorrenciaAlunoId(alunoId)
  if (!clean) {
    return {
      alunoRow: null,
      alunoNome: '',
      turmaRef: '',
      alunoAtivo: false,
      alunoStatus: 'não vinculado',
    }
  }

  const client = supabaseClient || getAdminClient()
  const map = await fetchAlunosStatusMapByIds(client, [clean])
  const alunoRow = map.get(clean) || map.get(clean.replace(/^0+/, '')) || null
  const inactive = !alunoRow || isStudentInactiveStatus(alunoRow)
  const alunoStatus = alunoRow
    ? String(alunoRow.status || alunoRow.dados?.status || (inactive ? 'inativo' : 'ativo')).trim()
    : 'não encontrado'

  return {
    alunoRow,
    alunoNome: alunoRow?.nome ? String(alunoRow.nome).trim() : '',
    turmaRef: alunoRow?.turma ? String(alunoRow.turma).trim() : '',
    alunoAtivo: !inactive,
    alunoStatus,
  }
}

import { getAdminClient, getAllAuthUsersCached } from '@/lib/server/supabaseAdminSingleton'
import { sendPushNotification, type PushActionButton, type PushResult } from '@/lib/server/pushService'
import { isStudentAccessBlocked } from '@/lib/server/studentStatusHelper'
import {
  getCachedSystemUsers,
  getCachedTurmasAndGrupos,
} from '@/lib/server/turmasGruposCache'
import { isAlunoCursandoTurma } from '@/lib/studentTurmaUtils'
import { selectActiveMissionsForPeriod } from './achievementsEngine'
import { getImpactoPlayConfig } from './playConfigServer'
import { getBoostEventStatus, type ImpactoPlayConfig, type PlayPushConfig } from './playConfig'
import { getPlayPushOptOutsMap, isAnyIdentifierOptedOut } from './pushPreferences'
import { getPeriodKey } from './serverAuth'
import { PLAY_THEMES } from './types'

const PLAY_QUIET_TZ = 'America/Campo_Grande'

function normalizeText(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

function getFirstName(name?: string | null, fallback = 'Jogador'): string {
  const clean = String(name || '').trim()
  if (!clean) return fallback
  return clean.split(/\s+/)[0] || fallback
}

function getThemeLabel(themeId?: string | null): string {
  const found = PLAY_THEMES.find(t => t.id === themeId)
  return found ? `${found.emoji} ${found.label}` : 'Desafio Geral'
}

function parseMinutesHHMM(hhmm: string): number {
  const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/)
  if (!m) return 0
  return Number(m[1]) * 60 + Number(m[2])
}

export function isWithinPlayQuietHours(pushCfg: PlayPushConfig, now = new Date()): boolean {
  if (!pushCfg.quietHoursEnabled) return false

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: PLAY_QUIET_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now)

    const hh = Number(parts.find(p => p.type === 'hour')?.value ?? 12)
    const mm = Number(parts.find(p => p.type === 'minute')?.value ?? 0)
    const currentMin = hh * 60 + mm
    const startMin = parseMinutesHHMM(pushCfg.quietHoursStart || '21:00')
    const endMin = parseMinutesHHMM(pushCfg.quietHoursEnd || '07:30')

    if (startMin === endMin) return false
    if (startMin < endMin) {
      return currentMin >= startMin && currentMin < endMin
    }
    // Wraparound overnight (e.g. 21:00 -> 07:30)
    return currentMin >= startMin || currentMin < endMin
  } catch {
    return false
  }
}

export function getLocalDateStrCampoGrande(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: PLAY_QUIET_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const y = parts.find(p => p.type === 'year')?.value || '2026'
  const m = parts.find(p => p.type === 'month')?.value || '01'
  const d = parts.find(p => p.type === 'day')?.value || '01'
  return `${y}-${m}-${d}`
}

async function reserveOnceInPushLogs(params: {
  sb: any
  type: string
  itemId: string
  title: string
  message: string
  targetUrl: string
  targetCount: number
  userId?: string | null
  metadata?: Record<string, any>
}): Promise<boolean> {
  const { sb, type, itemId, title, message, targetUrl, targetCount, userId, metadata } = params
  try {
    const { data: inserted, error } = await sb
      .from('agenda_push_logs')
      .upsert(
        {
          user_id: userId || null,
          type,
          item_id: itemId,
          title,
          message,
          target_url: targetUrl,
          target_count: targetCount,
          status: 'pending',
          onesignal_response: JSON.stringify({ _metadata: metadata || null }),
          created_at: new Date().toISOString(),
        },
        { onConflict: 'item_id,type', ignoreDuplicates: true }
      )
      .select('id')

    if (!error && Array.isArray(inserted) && inserted.length > 0) {
      return true
    }

    if (!error && (!inserted || inserted.length === 0)) {
      const { data: existing } = await sb
        .from('agenda_push_logs')
        .select('status')
        .eq('item_id', itemId)
        .eq('type', type)
        .maybeSingle()
      return existing?.status === 'failed'
    }

    return error?.code !== '23505'
  } catch {
    return true
  }
}

async function updatePushLogResult(params: {
  sb: any
  type: string
  itemId: string
  result: PushResult
  targetUrl: string
}): Promise<void> {
  const { sb, type, itemId, result, targetUrl } = params
  const status = result.success ? 'sent' : result.noSubscribers ? 'skipped' : 'failed'
  const errorMessage = result.mock
    ? 'Mock mode: credenciais OneSignal não configuradas'
    : result.success
      ? null
      : result.noSubscribers
        ? 'Destinatário sem aparelho inscrito no OneSignal'
        : result.error || 'Erro ao enviar push'

  try {
    await sb
      .from('agenda_push_logs')
      .update({
        status,
        error_message: errorMessage,
        target_url: targetUrl,
        onesignal_response: JSON.stringify(result.data || { notificationId: result.notificationId || null }),
      })
      .eq('item_id', itemId)
      .eq('type', type)
  } catch {}
}

/**
 * Resolve APENAS identificadores de login direto do ESTUDANTE (nunca responsáveis/pais!).
 * Garante que notificações exclusivas de aluno (ex: Arena da Turma) jamais alcancem responsáveis.
 */
export async function resolveDirectStudentOnlyTargets(
  sb: any,
  studentIds: string[],
  options?: { optOutMap?: Record<string, string> }
): Promise<Map<string, { studentName: string; targetIds: string[] }>> {
  const cleanIds = Array.from(
    new Set(studentIds.map(id => String(id || '').trim()).filter(Boolean))
  )
  const result = new Map<string, { studentName: string; targetIds: string[] }>()
  if (cleanIds.length === 0) return result

  const optOutMap = options?.optOutMap || (await getPlayPushOptOutsMap(sb))

  const [alunosRes, sysUsers, linksRes] = await Promise.all([
    sb.from('alunos').select('id, nome, email, status, dados').in('id', cleanIds),
    getCachedSystemUsers().catch(() => [] as any[]),
    sb.from('aluno_responsavel').select('aluno_id, responsavel_id').in('aluno_id', cleanIds),
  ])

  // Coleta emails e auth_ids de responsáveis vinculados para bloquear qualquer colisão
  const guardianRespIds = Array.from(
    new Set((linksRes?.data || []).map((l: any) => String(l.responsavel_id || '').trim()).filter(Boolean))
  )
  const guardianExcludedKeys = new Set<string>()
  if (guardianRespIds.length > 0) {
    const { data: respRows } = await sb
      .from('responsaveis')
      .select('id, auth_id, email, dados')
      .in('id', guardianRespIds)
    for (const r of respRows || []) {
      if (r.id) guardianExcludedKeys.add(String(r.id).trim().toLowerCase())
      if (r.auth_id) guardianExcludedKeys.add(String(r.auth_id).trim().toLowerCase())
      if (r.dados?.auth_id) guardianExcludedKeys.add(String(r.dados.auth_id).trim().toLowerCase())
      if (r.dados?.user_id) guardianExcludedKeys.add(String(r.dados.user_id).trim().toLowerCase())
      if (r.email) guardianExcludedKeys.add(String(r.email).trim().toLowerCase())
    }
  }

  const sysByAlunoId = new Map<string, any[]>()
  for (const su of sysUsers || []) {
    if (su.status && String(su.status).toLowerCase() === 'inativo') continue
    const roleStr = normalizeText(`${su.perfil || ''} ${su.cargo || ''}`)
    // Só inclui system_user se for perfil exclusivo de Aluno (nunca Responsável/Família/Staff)
    if (roleStr && roleStr !== 'aluno') continue
    const aId = String(su.dados?.aluno_id || su.dados?.alunoId || '').trim()
    if (!aId) continue
    if (!sysByAlunoId.has(aId)) sysByAlunoId.set(aId, [])
    sysByAlunoId.get(aId)!.push(su)
  }

  for (const al of alunosRes?.data || []) {
    if (isStudentAccessBlocked(al)) continue
    const sid = String(al.id).trim()
    const keys = new Set<string>([sid])

    const alAuth = String(al.dados?.auth_id || al.dados?.user_id || '').trim()
    if (alAuth && !guardianExcludedKeys.has(alAuth.toLowerCase())) {
      keys.add(alAuth)
    }
    const alEmail = String(al.email || al.dados?.email || '').trim().toLowerCase()
    if (alEmail && !alEmail.endsWith('@impactoedu.local') && !guardianExcludedKeys.has(alEmail)) {
      keys.add(alEmail)
    }

    for (const su of sysByAlunoId.get(sid) || []) {
      if (su.id && !guardianExcludedKeys.has(String(su.id).toLowerCase())) keys.add(String(su.id))
      if (su.auth_id && !guardianExcludedKeys.has(String(su.auth_id).toLowerCase())) keys.add(String(su.auth_id))
      const suEmail = String(su.email || '').trim().toLowerCase()
      if (suEmail && !guardianExcludedKeys.has(suEmail)) keys.add(suEmail)
    }

    const optCheckKeys = [...Array.from(keys), `alu:${sid}`]
    if (isAnyIdentifierOptedOut(optCheckKeys, optOutMap)) continue

    result.set(sid, {
      studentName: String(al.nome || 'Estudante'),
      targetIds: Array.from(keys),
    })
  }

  return result
}

/**
 * Resolve identificadores apenas dos RESPONSÁVEIS vinculados aos alunos informados
 * (separados do login direto do aluno, para permitir mensagens contextualizadas e respeito a opt-outs).
 */
export async function resolveGuardianOnlyTargets(
  sb: any,
  studentIds: string[],
  options?: { optOutMap?: Record<string, string> }
): Promise<Map<string, string[]>> {
  const cleanIds = Array.from(
    new Set(studentIds.map(id => String(id || '').trim()).filter(Boolean))
  )
  const result = new Map<string, string[]>()
  if (cleanIds.length === 0) return result

  const optOutMap = options?.optOutMap || (await getPlayPushOptOutsMap(sb))
  const { data: links } = await sb
    .from('aluno_responsavel')
    .select('aluno_id, responsavel_id')
    .in('aluno_id', cleanIds)

  if (!links || links.length === 0) return result

  const respIds = Array.from(
    new Set(links.map((l: any) => String(l.responsavel_id || '').trim()).filter(Boolean))
  )
  if (respIds.length === 0) return result

  const [{ data: respRows }, sysUsers, authUsers] = await Promise.all([
    sb.from('responsaveis').select('id, auth_id, email, dados').in('id', respIds),
    getCachedSystemUsers().catch(() => [] as any[]),
    getAllAuthUsersCached().catch(() => [] as any[]),
  ])

  const respMap = new Map<string, any>((respRows || []).map((r: any) => [String(r.id).trim(), r]))
  const sysByRespId = new Map<string, any[]>()
  for (const su of sysUsers || []) {
    if (su.status && String(su.status).toLowerCase() === 'inativo') continue
    const rId = String(su.dados?.responsavel_id || su.dados?.responsavelId || '').trim()
    if (!rId) continue
    if (!sysByRespId.has(rId)) sysByRespId.set(rId, [])
    sysByRespId.get(rId)!.push(su)
  }

  const authByEmail = new Map<string, string>()
  const authByRespId = new Map<string, string>()
  for (const u of authUsers || []) {
    if (u.email) authByEmail.set(String(u.email).trim().toLowerCase(), String(u.id))
    const mResp = String(u.user_metadata?.responsavel_id || '').trim()
    if (mResp) authByRespId.set(mResp, String(u.id))
  }

  for (const link of links) {
    const aId = String(link.aluno_id || '').trim()
    const rId = String(link.responsavel_id || '').trim()
    if (!aId || !rId) continue

    const r = respMap.get(rId)
    const keys = new Set<string>([rId])
    if (r?.auth_id) keys.add(String(r.auth_id))
    if (r?.dados?.auth_id) keys.add(String(r.dados.auth_id))
    if (r?.dados?.user_id) keys.add(String(r.dados.user_id))
    const rEmail = String(r?.email || '').trim().toLowerCase()
    if (rEmail) {
      keys.add(rEmail)
      const matchedAuth = authByEmail.get(rEmail)
      if (matchedAuth) keys.add(matchedAuth)
    }
    const metaAuth = authByRespId.get(rId)
    if (metaAuth) keys.add(metaAuth)

    for (const su of sysByRespId.get(rId) || []) {
      if (su.id) keys.add(String(su.id))
      if (su.auth_id) keys.add(String(su.auth_id))
      if (su.dados?.auth_id) keys.add(String(su.dados.auth_id))
    }

    const optCheckKeys = [...Array.from(keys), `resp:${rId}`]
    if (isAnyIdentifierOptedOut(optCheckKeys, optOutMap)) continue

    if (!result.has(aId)) result.set(aId, [])
    const list = result.get(aId)!
    for (const k of keys) {
      if (!list.includes(k)) list.push(k)
    }
  }

  return result
}

async function resolveClassroomStudentIds(
  sb: any,
  opts: { turmaNome?: string | null; serieNome?: string | null }
): Promise<string[]> {
  const turmaClean = normalizeText(opts.turmaNome)
  const serieClean = normalizeText(opts.serieNome)
  if (!turmaClean && !serieClean) return []

  const [{ data: alunosRows }, { allTurmas }] = await Promise.all([
    sb.from('alunos').select('id, nome, turma, serie, status, dados').limit(3500),
    getCachedTurmasAndGrupos(),
  ])

  const matchedTurmas = (allTurmas || []).filter((t: any) => {
    if (turmaClean) {
      const tNorm = normalizeText(t.nome)
      return tNorm === turmaClean || tNorm.includes(turmaClean) || turmaClean.includes(tNorm)
    }
    if (serieClean) {
      return normalizeText(t.serie) === serieClean
    }
    return false
  })

  const matchedTurmaIds = new Set(matchedTurmas.map((t: any) => String(t.id)))
  const ids: string[] = []

  for (const al of alunosRows || []) {
    if (isStudentAccessBlocked(al)) continue
    const rawTurma = String(al.turma || '').trim()
    const rawCursando = String(al.dados?.turmaCursando || al.dados?.turma || '').trim()

    let match = false
    if (turmaClean) {
      match =
        matchedTurmas.some((t: any) => isAlunoCursandoTurma(al, t, undefined, allTurmas)) ||
        matchedTurmaIds.has(rawTurma) ||
        matchedTurmaIds.has(rawCursando) ||
        normalizeText(rawTurma) === turmaClean ||
        normalizeText(rawCursando) === turmaClean
    } else if (serieClean) {
      const sNorm = normalizeText(al.serie || al.dados?.serie)
      match = sNorm === serieClean || matchedTurmas.some((t: any) => isAlunoCursandoTurma(al, t, undefined, allTurmas))
    }

    if (match) ids.push(String(al.id))
  }

  return ids
}

async function sendToStudentAndOptionalGuardian(params: {
  sb: any
  cfg: ImpactoPlayConfig
  studentId: string
  studentFallbackName?: string
  studentTitle: string
  studentBody: string
  guardianTitle?: string
  guardianBody?: string
  url: string
  collapseKey: string
  ttl: number
  buttons?: PushActionButton[]
  data?: Record<string, any>
  dedupType?: string
  dedupItemId?: string
}): Promise<void> {
  const { sb, cfg, studentId } = params
  const includeGuardians = cfg.push.includeGuardians && cfg.rules.guardianAccessEnabled
  const optOutMap = await getPlayPushOptOutsMap(sb)

  const [studentMap, guardianMap] = await Promise.all([
    resolveDirectStudentOnlyTargets(sb, [studentId], { optOutMap }),
    includeGuardians ? resolveGuardianOnlyTargets(sb, [studentId], { optOutMap }) : Promise.resolve(new Map<string, string[]>()),
  ])

  const studentEntry = studentMap.get(studentId)
  const studentTargetIds = studentEntry?.targetIds || []
  const studentKeySet = new Set(studentTargetIds.map(k => k.toLowerCase()))
  const guardianTargetIds = (guardianMap.get(studentId) || []).filter(
    (k: string) => !studentKeySet.has(k.toLowerCase())
  )

  const totalRecipients = studentTargetIds.length + guardianTargetIds.length
  if (totalRecipients === 0) return

  if (params.dedupType && params.dedupItemId) {
    const allowed = await reserveOnceInPushLogs({
      sb,
      type: params.dedupType,
      itemId: params.dedupItemId,
      title: params.studentTitle,
      message: params.studentBody,
      targetUrl: params.url,
      targetCount: totalRecipients,
      metadata: { modulo: 'impacto-play', aluno_id: studentId },
    })
    if (!allowed) return
  }

  const baseData = {
    modulo: 'impacto-play',
    perfil_destino: 'familiar',
    context: 'familia',
    aluno_id: studentId,
    ...(params.data || {}),
  }

  const calls: Promise<PushResult>[] = []
  if (studentTargetIds.length > 0) {
    calls.push(
      sendPushNotification({
        title: params.studentTitle,
        body: params.studentBody,
        targetUserIds: studentTargetIds,
        url: params.url,
        collapseId: params.collapseKey,
        androidGroup: `impacto_play_alu_${studentId}`,
        threadId: `impacto_play_alu_${studentId}`,
        ttl: params.ttl,
        buttons: params.buttons,
        data: baseData,
      })
    )
  }

  if (guardianTargetIds.length > 0 && params.guardianTitle && params.guardianBody) {
    calls.push(
      sendPushNotification({
        title: params.guardianTitle,
        body: params.guardianBody,
        targetUserIds: guardianTargetIds,
        url: params.url,
        collapseId: `${params.collapseKey}_resp`,
        androidGroup: `impacto_play_alu_${studentId}`,
        threadId: `impacto_play_alu_${studentId}`,
        ttl: params.ttl,
        buttons: params.buttons,
        data: baseData,
      })
    )
  }

  const results = await Promise.all(calls)
  if (params.dedupType && params.dedupItemId && results[0]) {
    await updatePushLogResult({
      sb,
      type: params.dedupType,
      itemId: params.dedupItemId,
      result: results.find(r => r.success) || results[0],
      targetUrl: params.url,
    })
  }
}

/**
 * 1. Arena da Turma (Kahoot) criada pelo Professor.
 * REGRA EXPLÍCITA: Envia APENAS para logins diretos de ALUNOS. Responsáveis NÃO recebem.
 */
export async function notifyClassroomRoomOpened(params: {
  room: any
  hostName: string
}): Promise<void> {
  try {
    const { room, hostName } = params
    if (!room || room.mode !== 'classroom' || room.is_private) return
    if (!room.turma_nome && !room.serie_nome) return

    const cfg = await getImpactoPlayConfig()
    if (!cfg.push.enabled || !cfg.push.classroomRoomsEnabled || !cfg.rules.liveRoomsJoinEnabled) {
      return
    }

    const sb = getAdminClient()
    const studentIds = await resolveClassroomStudentIds(sb, {
      turmaNome: room.turma_nome,
      serieNome: room.serie_nome,
    })
    if (studentIds.length === 0) return

    const studentMap = await resolveDirectStudentOnlyTargets(sb, studentIds)
    const allStudentTargetIds = Array.from(
      new Set(Array.from(studentMap.values()).flatMap(v => v.targetIds))
    )
    if (allStudentTargetIds.length === 0) return

    const roomTitle = String(room.title || '').trim() || getThemeLabel(room.theme)
    const hostFirst = getFirstName(hostName, 'Professor(a)')
    const pinPart = room.code ? ` (PIN ${room.code})` : ''
    const title = '📺 Arena Ao Vivo na Turma!'
    const body = `${hostFirst} abriu "${roomTitle}"${pinPart}. Toque para entrar!`
    const url = `/impacto-play/arena/${room.id}`
    const logItemId = `play_arena_${room.id}`

    const allowed = await reserveOnceInPushLogs({
      sb,
      type: 'impacto_play_arena',
      itemId: logItemId,
      title,
      message: body,
      targetUrl: url,
      targetCount: allStudentTargetIds.length,
      userId: room.host_player_id ? String(room.host_player_id) : null,
      metadata: {
        modulo: 'impacto-play',
        room_id: room.id,
        turma: room.turma_nome || null,
        student_only: true,
      },
    })
    if (!allowed) return

    const result = await sendPushNotification({
      title,
      body,
      targetUserIds: allStudentTargetIds,
      url,
      collapseId: `play_room_${room.id}`,
      androidGroup: 'impacto_play_arena_turma',
      threadId: 'impacto_play_arena_turma',
      ttl: 1800,
      buttons: [{ id: 'join_arena', text: '🚀 Entrar na Sala', url }],
      data: {
        modulo: 'impacto-play',
        perfil_destino: 'familiar',
        context: 'familia',
        room_id: room.id,
      },
    })

    await updatePushLogResult({
      sb,
      type: 'impacto_play_arena',
      itemId: logItemId,
      result,
      targetUrl: url,
    })
  } catch (err) {
    console.warn('[PlayPush] notifyClassroomRoomOpened warning:', err)
  }
}

/**
 * 2. Sala 1v1 / 2v2: notifica apenas o Host quando um adversário entra na sala.
 */
export async function notifyPvpRoomOpponentJoined(params: {
  room: any
  joinerPlayerId: string
  joinerName: string
}): Promise<void> {
  try {
    const { room, joinerPlayerId, joinerName } = params
    if (!room || room.mode === 'classroom') return
    if (!room.host_player_id || String(room.host_player_id) === String(joinerPlayerId)) return

    const cfg = await getImpactoPlayConfig()
    if (!cfg.push.enabled || !cfg.push.pvpRoomJoinEnabled) return

    const sb = getAdminClient()
    const hostId = String(room.host_player_id)
    const joinerFirst = getFirstName(joinerName)
    const hostFirst = getFirstName(room.host_name, 'Aluno')
    const themeLabel = getThemeLabel(room.theme)
    const url = `/impacto-play/arena/${room.id}?alunoId=${encodeURIComponent(hostId)}`

    await sendToStudentAndOptionalGuardian({
      sb,
      cfg,
      studentId: hostId,
      studentTitle: '⚔️ Adversário entrou na sua sala!',
      studentBody: `${joinerFirst} entrou na sala de ${themeLabel}. Volte para iniciar!`,
      guardianTitle: `⚔️ Sala de ${hostFirst} pronta!`,
      guardianBody: `${joinerFirst} entrou na sala ao vivo de ${hostFirst} (${themeLabel}).`,
      url,
      collapseKey: `play_room_join_${room.id}`,
      ttl: 1800,
      buttons: [{ id: 'open_room', text: '🎮 Ir para Sala', url }],
      data: { room_id: room.id },
    })
  } catch (err) {
    console.warn('[PlayPush] notifyPvpRoomOpponentJoined warning:', err)
  }
}

/**
 * 3. Novo Duelo 1v1 recebido pelo desafiado.
 */
export async function notifyDuelCreated(params: { duel: any }): Promise<void> {
  try {
    const { duel } = params
    if (!duel || duel.mode !== 'challenge' || !duel.challenged_id) return

    const cfg = await getImpactoPlayConfig()
    if (!cfg.push.enabled || !cfg.push.duelsEnabled) return

    const sb = getAdminClient()
    const challengedId = String(duel.challenged_id)
    const challengerFirst = getFirstName(duel.challenger_name)
    const challengedFirst = getFirstName(duel.challenged_name, 'Estudante')
    const themeLabel = getThemeLabel(duel.theme)
    const qCount = Number(duel.question_count || 5)
    const url = `/impacto-play/duelos/${duel.id}?alunoId=${encodeURIComponent(challengedId)}`

    await sendToStudentAndOptionalGuardian({
      sb,
      cfg,
      studentId: challengedId,
      studentTitle: `⚔️ Novo Duelo de ${challengerFirst}!`,
      studentBody: `${themeLabel} • ${qCount} questões. Aceite e mostre quem manda!`,
      guardianTitle: `⚔️ ${challengedFirst} recebeu um Duelo!`,
      guardianBody: `${challengerFirst} desafiou ${challengedFirst} em ${themeLabel} (${qCount} questões).`,
      url,
      collapseKey: `play_duel_${duel.id}`,
      ttl: 86400,
      buttons: [{ id: 'play_duel', text: '⚔️ Jogar Agora', url }],
      data: { duel_id: duel.id },
      dedupType: 'impacto_play_duel_created',
      dedupItemId: `play_duel_created_${duel.id}`,
    })
  } catch (err) {
    console.warn('[PlayPush] notifyDuelCreated warning:', err)
  }
}

/**
 * 4. Turno concluído no Duelo 1v1 ("Sua vez!") ou Duelo Finalizado (notifica quem aguardava offline).
 */
export async function notifyDuelTurnOrCompleted(params: {
  duel: any
  completedByPlayerId: string
}): Promise<void> {
  try {
    const { duel, completedByPlayerId } = params
    if (!duel || duel.mode !== 'challenge') return

    const cfg = await getImpactoPlayConfig()
    if (!cfg.push.enabled || !cfg.push.duelsEnabled) return

    const isActorChallenger = String(completedByPlayerId) === String(duel.challenger_id)
    const targetPlayerId = String(isActorChallenger ? duel.challenged_id : duel.challenger_id || '').trim()
    if (!targetPlayerId) return

    const actorName = isActorChallenger ? duel.challenger_name : duel.challenged_name
    const targetName = isActorChallenger ? duel.challenged_name : duel.challenger_name
    const actorFirst = getFirstName(actorName)
    const targetFirst = getFirstName(targetName, 'Estudante')
    const themeLabel = getThemeLabel(duel.theme)
    const url = `/impacto-play/duelos/${duel.id}?alunoId=${encodeURIComponent(targetPlayerId)}`
    const sb = getAdminClient()

    if (duel.status === 'completed') {
      const targetScore = Number(
        isActorChallenger ? duel.challenged_detailed_score || 0 : duel.challenger_detailed_score || 0
      )
      const actorScore = Number(
        isActorChallenger ? duel.challenger_detailed_score || 0 : duel.challenged_detailed_score || 0
      )
      const targetWon = duel.winner_id === targetPlayerId
      const isDraw = duel.winner_id === 'draw'

      const studentTitle = targetWon
        ? `🏆 Você venceu ${actorFirst}!`
        : isDraw
          ? `🤝 Empate contra ${actorFirst}!`
          : `⚔️ Duelo contra ${actorFirst} finalizado!`
      const studentBody = `Placar final: ${targetScore} × ${actorScore} pts em ${themeLabel}. Toque para ver os detalhes!`

      const guardianTitle = targetWon
        ? `🏆 ${targetFirst} venceu o Duelo!`
        : isDraw
          ? `🤝 ${targetFirst} empatou o Duelo!`
          : `⚔️ Duelo de ${targetFirst} finalizado!`
      const guardianBody = `${targetFirst} (${targetScore} pts) × ${actorFirst} (${actorScore} pts) em ${themeLabel}.`

      await sendToStudentAndOptionalGuardian({
        sb,
        cfg,
        studentId: targetPlayerId,
        studentTitle,
        studentBody,
        guardianTitle,
        guardianBody,
        url,
        collapseKey: `play_duel_${duel.id}`,
        ttl: 86400,
        buttons: [{ id: 'view_duel', text: '📊 Ver Placar', url }],
        data: { duel_id: duel.id },
        dedupType: 'impacto_play_duel_completed',
        dedupItemId: `play_duel_done_${duel.id}_${targetPlayerId}`,
      })
      return
    }

    const otherAlreadyDone = isActorChallenger
      ? Boolean(duel.challenged_turn_completed)
      : Boolean(duel.challenger_turn_completed)
    if (otherAlreadyDone) return

    await sendToStudentAndOptionalGuardian({
      sb,
      cfg,
      studentId: targetPlayerId,
      studentTitle: '🔥 Sua vez no Duelo!',
      studentBody: `${actorFirst} já respondeu em ${themeLabel}. Jogue seu turno agora!`,
      guardianTitle: `🔥 Vez de ${targetFirst} no Duelo!`,
      guardianBody: `${actorFirst} concluiu o turno em ${themeLabel}. Falta ${targetFirst} jogar!`,
      url,
      collapseKey: `play_duel_${duel.id}`,
      ttl: 86400,
      buttons: [{ id: 'play_turn', text: '⚔️ Jogar Turno', url }],
      data: { duel_id: duel.id },
      dedupType: 'impacto_play_duel_turn',
      dedupItemId: `play_duel_turn_${duel.id}_${targetPlayerId}`,
    })
  } catch (err) {
    console.warn('[PlayPush] notifyDuelTurnOrCompleted warning:', err)
  }
}

/**
 * 5. Bônus em Lote aplicado pela Coordenação a uma turma.
 */
export async function notifyBatchTurmaBonus(params: {
  turmaNome: string
  studentIds: string[]
  xpDelta: number
  coinsDelta: number
  reason?: string
}): Promise<void> {
  try {
    const cfg = await getImpactoPlayConfig()
    if (!cfg.push.enabled || !cfg.push.eventsAndBonusesEnabled) return

    const parts: string[] = []
    if (params.xpDelta > 0) parts.push(`+${params.xpDelta} XP`)
    if (params.coinsDelta > 0) parts.push(`+${params.coinsDelta} moedas`)
    if (parts.length === 0 || params.studentIds.length === 0) return

    const sb = getAdminClient()
    const bonusDesc = parts.join(' e ')
    const batchKey = `play_bonus_${normalizeText(params.turmaNome)}_${Date.now()}`

    for (let i = 0; i < params.studentIds.length; i += 20) {
      const chunk = params.studentIds.slice(i, i + 20)
      await Promise.all(
        chunk.map(sid =>
          sendToStudentAndOptionalGuardian({
            sb,
            cfg,
            studentId: sid,
            studentTitle: `🎁 Bônus para ${params.turmaNome}!`,
            studentBody: `Você ganhou ${bonusDesc} no Impacto Play!${params.reason ? ` (${params.reason})` : ''}`,
            guardianTitle: `🎁 Bônus Escolar no Impacto Play!`,
            guardianBody: `A turma ${params.turmaNome} recebeu ${bonusDesc}!`,
            url: `/impacto-play?alunoId=${encodeURIComponent(sid)}`,
            collapseKey: batchKey,
            ttl: 43200,
          })
        )
      )
    }
  } catch (err) {
    console.warn('[PlayPush] notifyBatchTurmaBonus warning:', err)
  }
}

/**
 * 6. Evento Boost (XP/Moedas multiplicados) ativado pela Coordenação.
 */
export async function notifyBoostEventActivated(params: {
  config: ImpactoPlayConfig
  previousConfig?: ImpactoPlayConfig | null
}): Promise<void> {
  try {
    const { config, previousConfig } = params
    if (!config.push.enabled || !config.push.eventsAndBonusesEnabled) return

    const nowActive = getBoostEventStatus(config).active
    const wasActive = previousConfig ? getBoostEventStatus(previousConfig).active : false
    if (!nowActive || wasActive) return

    const sb = getAdminClient()
    const eventKey = `play_event_${normalizeText(config.event.name)}_${config.event.startsAt || getLocalDateStrCampoGrande()}`
    const { data: profs } = await sb
      .from('play_profiles')
      .select('player_id')
      .eq('role', 'student')
      .limit(1500)

    const studentIds = Array.from(new Set((profs || []).map((p: any) => String(p.player_id)).filter(Boolean)))
    if (studentIds.length === 0) return

    const bonusParts: string[] = []
    if (config.event.xpBonusPct > 0) bonusParts.push(`+${config.event.xpBonusPct}% XP`)
    if (config.event.coinsBonusPct > 0) bonusParts.push(`+${config.event.coinsBonusPct}% moedas`)
    const bonusText = bonusParts.length > 0 ? bonusParts.join(' e ') : 'recompensas especiais'

    const title = `⚡ Evento Ativo: ${config.event.name}!`
    const body = `Aproveite ${bonusText} nas partidas do Impacto Play!`
    const url = '/impacto-play'

    const allowed = await reserveOnceInPushLogs({
      sb,
      type: 'impacto_play_event',
      itemId: eventKey,
      title,
      message: body,
      targetUrl: url,
      targetCount: studentIds.length,
    })
    if (!allowed) return

    const optOutMap = await getPlayPushOptOutsMap(sb)
    const studentMap = await resolveDirectStudentOnlyTargets(sb, studentIds, { optOutMap })
    const directTargets = Array.from(new Set(Array.from(studentMap.values()).flatMap(v => v.targetIds)))

    let combinedTargets = [...directTargets]
    if (config.push.includeGuardians && config.rules.guardianAccessEnabled) {
      const gMap = await resolveGuardianOnlyTargets(sb, studentIds, { optOutMap })
      const guardianTargets = Array.from(gMap.values()).flat()
      combinedTargets = Array.from(new Set([...combinedTargets, ...guardianTargets]))
    }

    if (combinedTargets.length === 0) return

    const res = await sendPushNotification({
      title,
      body,
      targetUserIds: combinedTargets,
      url,
      collapseId: eventKey,
      ttl: 21600,
      data: { modulo: 'impacto-play', perfil_destino: 'familiar', context: 'familia' },
    })

    await updatePushLogResult({ sb, type: 'impacto_play_event', itemId: eventKey, result: res, targetUrl: url })
  } catch (err) {
    console.warn('[PlayPush] notifyBoostEventActivated warning:', err)
  }
}

/**
 * 7. Cron Diário: Missões completas para resgatar + Ofensiva (Streak >= 2d) em risco.
 */
export async function runImpactoPlayDailyReminders(options?: {
  dryRun?: boolean
  ignoreQuietHours?: boolean
}): Promise<{
  success: boolean
  skippedReason?: string
  date: string
  missionsNotified: number
  streaksNotified: number
}> {
  const sb = getAdminClient()
  const todayStr = getLocalDateStrCampoGrande()
  const cfg = await getImpactoPlayConfig({ bypassCache: true })

  if (!cfg.push.enabled || !cfg.push.missionsAndStreakEnabled) {
    return {
      success: true,
      skippedReason: 'disabled_by_config',
      date: todayStr,
      missionsNotified: 0,
      streaksNotified: 0,
    }
  }

  if (!options?.ignoreQuietHours && isWithinPlayQuietHours(cfg.push)) {
    return {
      success: true,
      skippedReason: 'quiet_hours',
      date: todayStr,
      missionsNotified: 0,
      streaksNotified: 0,
    }
  }

  const [{ data: profiles }, { data: activeMissions }, { data: studentMissions }] = await Promise.all([
    sb
      .from('play_profiles')
      .select('player_id, display_name, streak, last_study_date')
      .eq('role', 'student')
      .limit(2000),
    sb.from('play_missions').select('id, type, target_count').eq('is_active', true),
    sb.from('play_student_missions').select('player_id, mission_id, period_key, current_count, completed_at, claimed_at'),
  ])

  const rotatedMissions = selectActiveMissionsForPeriod(activeMissions || [])
  const periodKeysByMission = new Map<string, { target: number; periodKey: string }>()
  for (const m of rotatedMissions) {
    periodKeysByMission.set(m.id, {
      target: Math.max(1, Number(m.target_count || 1)),
      periodKey: getPeriodKey(m.type),
    })
  }

  const claimableByPlayer = new Map<string, number>()
  for (const sm of studentMissions || []) {
    if (sm.claimed_at) continue
    const meta = periodKeysByMission.get(sm.mission_id)
    if (!meta || sm.period_key !== meta.periodKey) continue
    const isDone = Number(sm.current_count || 0) >= meta.target
    if (isDone) {
      claimableByPlayer.set(sm.player_id, (claimableByPlayer.get(sm.player_id) || 0) + 1)
    }
  }

  let missionsNotified = 0
  let streaksNotified = 0

  for (const prof of profiles || []) {
    const playerId = String(prof.player_id || '').trim()
    if (!playerId) continue
    const firstName = getFirstName(prof.display_name, 'Estudante')
    const claimableCount = claimableByPlayer.get(playerId) || 0

    if (claimableCount > 0) {
      missionsNotified++
      if (!options?.dryRun) {
        const url = `/impacto-play/missoes?alunoId=${encodeURIComponent(playerId)}`
        await sendToStudentAndOptionalGuardian({
          sb,
          cfg,
          studentId: playerId,
          studentTitle: `🎁 ${claimableCount} ${claimableCount === 1 ? 'recompensa pronta!' : 'recompensas prontas!'}`,
          studentBody: 'Você concluiu missões no Impacto Play. Resgate seus XP e moedas hoje!',
          guardianTitle: `🎁 Recompensas de ${firstName} no Impacto Play!`,
          guardianBody: `${firstName} tem ${claimableCount} missão(ões) concluída(s) pronta(s) para resgate.`,
          url,
          collapseKey: `play_mission_rem_${todayStr}`,
          ttl: 21600,
          buttons: [{ id: 'claim_missions', text: '🎁 Resgatar Agora', url }],
          dedupType: 'impacto_play_mission_reminder',
          dedupItemId: `play_mission_rem_${playerId}_${todayStr}`,
        })
      }
      continue
    }

    const streak = Number(prof.streak || 0)
    const lastStudyDay = prof.last_study_date
      ? getLocalDateStrCampoGrande(new Date(prof.last_study_date))
      : ''
    if (streak >= 2 && lastStudyDay !== todayStr && cfg.rules.soloEnabled) {
      streaksNotified++
      if (!options?.dryRun) {
        const url = `/impacto-play/solo?alunoId=${encodeURIComponent(playerId)}`
        await sendToStudentAndOptionalGuardian({
          sb,
          cfg,
          studentId: playerId,
          studentTitle: `🔥 Ofensiva de ${streak} dias em risco!`,
          studentBody: 'Faça um Treino Solo rápido de 5 questões hoje para manter seu bônus diário!',
          guardianTitle: `🔥 Ofensiva de ${firstName} (${streak} dias)`,
          guardianBody: `${firstName} ainda não jogou hoje no Impacto Play. Um Treino Solo rápido mantém a sequência!`,
          url,
          collapseKey: `play_streak_rem_${todayStr}`,
          ttl: 21600,
          buttons: [{ id: 'play_solo', text: '⚡ Treinar Agora', url }],
          dedupType: 'impacto_play_streak_reminder',
          dedupItemId: `play_streak_rem_${playerId}_${todayStr}`,
        })
      }
    }
  }

  return {
    success: true,
    date: todayStr,
    missionsNotified,
    streaksNotified,
  }
}

/**
 * 8. Duelo 1v1 do IMPACTO - Snake criado para um aluno específico.
 */
export async function notifySnakeDuelCreated(params: {
  room: any
  challengerName: string
  challengedId: string
  challengedName?: string
}): Promise<void> {
  try {
    const { room, challengerName, challengedId, challengedName } = params
    if (!room?.id || !challengedId) return

    const cfg = await getImpactoPlayConfig()
    if (!cfg.push.enabled || !cfg.push.snakeDuelsEnabled || !cfg.rules.snakeEnabled) return

    const sb = getAdminClient()
    const challengerFirst = getFirstName(challengerName)
    const challengedFirst = getFirstName(challengedName, 'Estudante')
    const url = `/impacto-play/snake/${encodeURIComponent(String(room.id))}?mode=duelo_1v1&alunoId=${encodeURIComponent(challengedId)}`

    await sendToStudentAndOptionalGuardian({
      sb,
      cfg,
      studentId: String(challengedId),
      studentTitle: `🐍⚔️ Duelo 1x1 Snake de ${challengerFirst}!`,
      studentBody: `${challengerFirst} te desafiou no IMPACTO - Snake! Toque para aceitar e entrar na arena.`,
      guardianTitle: `🐍 ${challengedFirst} recebeu um Duelo Snake!`,
      guardianBody: `${challengerFirst} convidou ${challengedFirst} para um Duelo 1x1 no IMPACTO - Snake.`,
      url,
      collapseKey: `play_snake_duel_${room.id}`,
      ttl: 1800,
      buttons: [{ id: 'accept_snake_duel', text: '⚔️ Aceitar Duelo', url }],
      data: { snake_room_id: String(room.id), mode: 'duelo_1v1' },
      dedupType: 'impacto_play_snake_duel_created',
      dedupItemId: `play_snake_duel_${room.id}_${challengedId}`,
    })
  } catch (err) {
    console.warn('[PlayPush] notifySnakeDuelCreated warning:', err)
  }
}

/**
 * 9. Duelo 1x1 do Impacto - Geo criado para um aluno específico.
 */
export async function notifyGeoDuelCreated(params: {
  room: any
  challengerName: string
  challengedId: string
  challengedName?: string
}): Promise<void> {
  try {
    const { room, challengerName, challengedId, challengedName } = params
    if (!room?.id || !challengedId) return
    if (String(room.host_player_id || '') === String(challengedId)) return

    const cfg = await getImpactoPlayConfig()
    if (!cfg.push.enabled || !cfg.push.geoDuelsEnabled || !cfg.rules.geoguessEnabled) return

    const sb = getAdminClient()
    const challengerFirst = getFirstName(challengerName)
    const challengedFirst = getFirstName(challengedName, 'Estudante')
    const scopeLabel = String(room.room_config?.geoScope?.label || '').trim()
    const scopePart = scopeLabel && scopeLabel !== 'Todo o Mundo' ? ` (${scopeLabel})` : ''
    const pinPart = room.code ? ` • PIN ${room.code}` : ''
    const url = `/impacto-play/geo/${encodeURIComponent(String(room.id))}?alunoId=${encodeURIComponent(String(challengedId))}`

    await sendToStudentAndOptionalGuardian({
      sb,
      cfg,
      studentId: String(challengedId),
      studentTitle: `🌍⚔️ Duelo 1×1 no Geo de ${challengerFirst}!`,
      studentBody: `${challengerFirst} te desafiou no Impacto - Geo${scopePart}${pinPart}. Toque para entrar no lobby!`,
      guardianTitle: `🌍 ${challengedFirst} recebeu um Duelo no Geo!`,
      guardianBody: `${challengerFirst} convidou ${challengedFirst} para um Duelo 1×1 no Impacto - Geo${scopePart}.`,
      url,
      collapseKey: `play_geo_duel_${room.id}`,
      ttl: 1800,
      buttons: [{ id: 'accept_geo_duel', text: '⚔️ Aceitar Duelo', url }],
      data: { geo_room_id: String(room.id), mode: 'duelo_geografico' },
      dedupType: 'impacto_play_geo_duel_created',
      dedupItemId: `play_geo_duel_${room.id}_${challengedId}`,
    })
  } catch (err) {
    console.warn('[PlayPush] notifyGeoDuelCreated warning:', err)
  }
}

/**
 * 10. Adversário entrou no lobby de Duelo 1x1 do Impacto - Geo: notifica o Host.
 */
export async function notifyGeoDuelOpponentJoined(params: {
  room: any
  joinerPlayerId: string
  joinerName: string
}): Promise<void> {
  try {
    const { room, joinerPlayerId, joinerName } = params
    if (!room?.id || room.mode !== 'duelo_geografico') return
    if (room.host_role && room.host_role !== 'student') return
    if (!room.host_player_id || String(room.host_player_id) === String(joinerPlayerId)) return

    const cfg = await getImpactoPlayConfig()
    if (
      !cfg.push.enabled ||
      !cfg.push.geoDuelsEnabled ||
      !cfg.push.pvpRoomJoinEnabled ||
      !cfg.rules.geoguessEnabled
    ) {
      return
    }

    const sb = getAdminClient()
    const hostId = String(room.host_player_id)
    const joinerFirst = getFirstName(joinerName)
    const hostFirst = getFirstName(room.host_name, 'Estudante')
    const url = `/impacto-play/geo/${encodeURIComponent(String(room.id))}?alunoId=${encodeURIComponent(hostId)}`

    await sendToStudentAndOptionalGuardian({
      sb,
      cfg,
      studentId: hostId,
      studentTitle: '🌍⚔️ Adversário entrou no seu Duelo Geo!',
      studentBody: `${joinerFirst} entrou no lobby do Duelo 1×1. Volte para iniciar a partida!`,
      guardianTitle: `🌍 Duelo Geo de ${hostFirst} pronto!`,
      guardianBody: `${joinerFirst} entrou no lobby de Duelo 1×1 no Impacto - Geo com ${hostFirst}.`,
      url,
      collapseKey: `play_geo_duel_join_${room.id}`,
      ttl: 1800,
      buttons: [{ id: 'open_geo_duel', text: '🚀 Iniciar Duelo', url }],
      data: { geo_room_id: String(room.id), mode: 'duelo_geografico' },
      dedupType: 'impacto_play_geo_duel_joined',
      dedupItemId: `play_geo_duel_join_${room.id}_${joinerPlayerId}`,
    })
  } catch (err) {
    console.warn('[PlayPush] notifyGeoDuelOpponentJoined warning:', err)
  }
}

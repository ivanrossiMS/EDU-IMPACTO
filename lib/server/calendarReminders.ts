/**
 * lib/server/calendarReminders.ts
 *
 * Motor centralizado de lembretes e resolução de destinatários do calendário escolar.
 *
 * Responsabilidades:
 * 1. Consolidar múltiplos eventos do mesmo dia (targetDate) por aluno (aluno_id),
 *    garantindo que cada aluno receba NO MÁXIMO 1 notificação de lembrete por data de evento.
 * 2. Agendar via OneSignal (send_after às 20:00 America/Campo_Grande na véspera) quando acionado
 *    antes das 20:00, ou disparar imediatamente quando acionado a partir das 20:00 na véspera.
 * 3. Fornecer gatilho oportunístico leve (triggerCalendarRemindersIfDue) para ambientes
 *    serverless como Netlify onde o vercel.json não é executado automaticamente.
 */

import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getStudentTargetsForComunicados } from '@/lib/server/notificationHelper'
import { formatFriendlyStudentName } from '@/lib/studentNameHelper'
import { getPushPauseStatus } from '@/lib/server/pushPauseService'
import { getCachedActiveAlunos, getCachedFuncionarios, getCachedSystemUsers, getCachedTurmasAndGrupos } from '@/lib/server/turmasGruposCache'
import { getEventExclusiveUser, groupColabEventsByEventSet, normalizeVisibilityText } from '@/lib/calendarEventUtils'
import { isCalendarEventVisibleToStudent } from '@/lib/studentTurmaUtils'

const CAMPO_GRANDE_TZ = 'America/Campo_Grande'

export function getCampoGrandeDateStr(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPO_GRANDE_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  return formatter.format(date)
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().split('T')[0]
}

export function getTomorrowCampoGrandeDateStr(baseDate: Date = new Date()): string {
  const todayStr = getCampoGrandeDateStr(baseDate)
  return addDaysToDateStr(todayStr, 1)
}

export function getCampoGrandeTimeParts(date: Date = new Date()): {
  dateStr: string
  hour: number
  minute: number
  dayOfWeek: number
} {
  const dateStr = getCampoGrandeDateStr(date)
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone: CAMPO_GRANDE_TZ,
    hour: '2-digit',
    hour12: false,
  }).format(date)
  const minStr = new Intl.DateTimeFormat('en-US', {
    timeZone: CAMPO_GRANDE_TZ,
    minute: '2-digit',
  }).format(date)
  const hour = parseInt(hourStr, 10) % 24
  const minute = parseInt(minStr, 10) || 0
  const d = new Date(`${dateStr}T12:00:00-04:00`)
  return {
    dateStr,
    hour,
    minute,
    dayOfWeek: d.getUTCDay(),
  }
}

export function getEve20hSchedule(eventDateStr: string, now: Date = new Date()): {
  eveDateStr: string
  sendAfterStr: string
  sendAfterDate: Date
  diffHours: number
  isBefore20h: boolean
  isSameDayEve: boolean
} {
  const eveDateStr = addDaysToDateStr(eventDateStr, -1)
  // America/Campo_Grande é permanentemente GMT-0400 (sem horário de verão)
  const sendAfterStr = `${eveDateStr} 20:00:00 GMT-0400`
  const sendAfterDate = new Date(`${eveDateStr}T20:00:00-04:00`)
  const diffHours = (sendAfterDate.getTime() - now.getTime()) / (1000 * 60 * 60)
  const todayStr = getCampoGrandeDateStr(now)

  return {
    eveDateStr,
    sendAfterStr,
    sendAfterDate,
    diffHours,
    isBefore20h: diffHours > 0,
    isSameDayEve: todayStr === eveDateStr,
  }
}

export interface ResolvedEventTargetStudent {
  aluno_id: string
  aluno_nome: string
  responsaveis_ids: string[]
}

export interface ResolvedEventTargets {
  students: ResolvedEventTargetStudent[]
  directColaboradores: string[]
  exclusiveColabKey?: string | null
}

/**
 * Resolve os alunos (e seus responsáveis) e colaboradores diretos destinatários de um evento,
 * utilizando cache por assinatura de turmas/visibilidade para evitar queries repetidas em lotes.
 */
export async function resolveEventTargets(
  supabase: any,
  row: any,
  cache?: Map<string, ResolvedEventTargets>
): Promise<ResolvedEventTargets> {
  const rowDados = row.dados || {}
  const turmasList = Array.isArray(row.turmas)
    ? row.turmas
    : Array.isArray(rowDados.turmas)
      ? rowDados.turmas
      : []

  const exclusiveUser = getEventExclusiveUser(row)
  const gruposList = rowDados.grupos || rowDados.targetGrupos || []
  const colaboradoresList = rowDados.colaboradoresIds || rowDados.funcionariosIds || []
  const alunosList = rowDados.alunosIds || rowDados.targetStudents || []

  const isTodos =
    !exclusiveUser &&
    (rowDados.destino === 'todos' ||
      turmasList.some(
        (t: any) =>
          typeof t === 'string' &&
          (t.toLowerCase().includes('todos') ||
            t.toLowerCase().includes('toda a escola') ||
            t.toLowerCase().trim() === 'todas')
      ))

  const explicitTurmasIds = Array.isArray(row.turmasIds)
    ? row.turmasIds
    : (Array.isArray(rowDados.turmasIds) ? rowDados.turmasIds : (Array.isArray(rowDados.targetClassesIds) ? rowDados.targetClassesIds : []))
  const explicitGruposIds = Array.isArray(row.gruposIds)
    ? row.gruposIds
    : (Array.isArray(rowDados.gruposIds) ? rowDados.gruposIds : [])
  const explicitAnoLetivo = String(row.anoLetivo || rowDados.anoLetivo || '').trim()

  const targetParams = {
    turmas: exclusiveUser ? [] : turmasList,
    targetClasses: exclusiveUser ? [] : turmasList,
    turmasIds: exclusiveUser ? [] : explicitTurmasIds,
    targetClassesIds: exclusiveUser ? [] : explicitTurmasIds,
    grupos: exclusiveUser ? [] : gruposList,
    gruposIds: exclusiveUser ? [] : explicitGruposIds,
    colaboradoresIds: exclusiveUser ? [] : colaboradoresList,
    funcionariosIds: exclusiveUser ? [] : colaboradoresList,
    alunosIds: exclusiveUser ? [] : alunosList,
    destino: exclusiveUser ? 'selecionados' : isTodos ? 'todos' : (rowDados.destino || 'selecionados'),
  }

  const cacheKey = JSON.stringify({
    turmas: [...targetParams.turmas].sort(),
    turmasIds: [...targetParams.turmasIds].sort(),
    grupos: [...targetParams.grupos].sort(),
    gruposIds: [...targetParams.gruposIds].sort(),
    anoLetivo: explicitAnoLetivo,
    colaboradoresIds: [...targetParams.colaboradoresIds].sort(),
    alunosIds: [...targetParams.alunosIds].sort(),
    destino: targetParams.destino,
    exclusiveUser,
  })

  if (cache && cache.has(cacheKey)) {
    const cached = cache.get(cacheKey)!
    return {
      students: cached.students.map((s) => ({
        ...s,
        responsaveis_ids: [...s.responsaveis_ids],
      })),
      directColaboradores: [...cached.directColaboradores],
      exclusiveColabKey: cached.exclusiveColabKey ?? null,
    }
  }

  // ── Caso 1: Evento exclusivo para 1 usuário do sistema ("Usuário do sistema") ──
  // NUNCA expandir para toda a escola ou turmas quando exclusiveUser estiver definido.
  if (exclusiveUser) {
    const students: ResolvedEventTargetStudent[] = []
    let directColaboradores: string[] = []
    const matchedIds: string[] = []

    const targetId = exclusiveUser.id
    const targetEmail = exclusiveUser.email
    const targetNomeNorm = normalizeVisibilityText(exclusiveUser.nome)

    try {
      const [sysUsers, funcRows] = await Promise.all([
        getCachedSystemUsers().catch(() => [] as any[]),
        getCachedFuncionarios().catch(() => [] as any[]),
      ])

      const activeSys = (sysUsers || []).filter(
        (u: any) => !u.status || String(u.status).toLowerCase() !== 'inativo'
      )
      const matchedSys = activeSys.find((u: any) => {
        const uId = String(u.id || '').trim()
        const uAuthId = String(u.auth_id || '').trim()
        const uDadosAuthId = String(u.dados?.auth_id || '').trim()
        const uEmail = String(u.email || '').trim().toLowerCase()
        if (targetId && (uId === targetId || uAuthId === targetId || uDadosAuthId === targetId)) return true
        if (targetEmail && uEmail && uEmail === targetEmail) return true
        if (!targetId && targetNomeNorm && normalizeVisibilityText(u.nome) === targetNomeNorm) return true
        return false
      })

      if (matchedSys) {
        if (matchedSys.id) matchedIds.push(String(matchedSys.id))
        if (matchedSys.auth_id) matchedIds.push(String(matchedSys.auth_id))
        if (matchedSys.email) matchedIds.push(String(matchedSys.email).toLowerCase().trim())
      } else {
        const activeFuncs = (funcRows || []).filter(
          (f: any) => !f.status || String(f.status).trim().toLowerCase() !== 'inativo'
        )
        const matchedFunc = activeFuncs.find((f: any) => {
          const fId = String(f.id || '').trim()
          const fAuthId = String(f.dados?.auth_id || f.dados?.user_id || '').trim()
          const fEmail = String(f.email || '').trim().toLowerCase()
          if (targetId && (fId === targetId || fAuthId === targetId)) return true
          if (targetEmail && fEmail && fEmail === targetEmail) return true
          if (!targetId && targetNomeNorm && normalizeVisibilityText(f.nome) === targetNomeNorm) return true
          return false
        })
        if (matchedFunc) {
          if (matchedFunc.id) matchedIds.push(String(matchedFunc.id))
          if (matchedFunc.dados?.auth_id) matchedIds.push(String(matchedFunc.dados.auth_id))
          if (matchedFunc.email) matchedIds.push(String(matchedFunc.email).toLowerCase().trim())
        }
      }
    } catch (err) {
      console.warn('[CalendarReminders] Erro ao buscar usuário exclusivo em cache:', err)
    }

    if (matchedIds.length > 0) {
      const expanded = await getStudentTargetsForComunicados({
        colaboradoresIds: Array.from(new Set(matchedIds)),
        destino: 'selecionados',
      })
      directColaboradores = Array.from(new Set(expanded.directColaboradores || matchedIds))
    } else if (!targetId && exclusiveUser.nome) {
      // Fallback para responsável/aluno apenas se não for colaborador e tiver correspondência exata
      const { data: respUser } = await supabase
        .from('responsaveis')
        .select('id, auth_id, email')
        .ilike('nome', exclusiveUser.nome)
        .maybeSingle()
      if (respUser?.id) {
        directColaboradores.push(String(respUser.id))
        if (respUser.auth_id) directColaboradores.push(String(respUser.auth_id))
        if (respUser.email) directColaboradores.push(String(respUser.email).toLowerCase().trim())
      } else {
        const { data: alunoUser } = await supabase
          .from('alunos')
          .select('id, nome')
          .ilike('nome', exclusiveUser.nome)
          .maybeSingle()
        if (alunoUser?.id) {
          const { data: vincs } = await supabase
            .from('aluno_responsavel')
            .select('responsavel_id')
            .eq('aluno_id', alunoUser.id)
          const responsaveis_ids = [String(alunoUser.id)]
          vincs?.forEach((v: any) => responsaveis_ids.push(String(v.responsavel_id)))
          students.push({
            aluno_id: String(alunoUser.id),
            aluno_nome: alunoUser.nome || 'Aluno',
            responsaveis_ids,
          })
        }
      }
    }

    const rawExclusiveKey = targetId || targetEmail || targetNomeNorm || 'user'
    const exclusiveColabKey = rawExclusiveKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32)
    const result: ResolvedEventTargets = {
      students,
      directColaboradores: Array.from(new Set(directColaboradores)),
      exclusiveColabKey,
    }
    if (cache) cache.set(cacheKey, result)
    return result
  }

  // ── Caso 2: Evento por turmas, grupos, alunos ou toda a instituição ──
  const hasAnyTarget =
    isTodos ||
    targetParams.turmas.length > 0 ||
    targetParams.grupos.length > 0 ||
    targetParams.colaboradoresIds.length > 0 ||
    targetParams.alunosIds.length > 0

  if (!hasAnyTarget) {
    const emptyResult: ResolvedEventTargets = { students: [], directColaboradores: [], exclusiveColabKey: null }
    if (cache) cache.set(cacheKey, emptyResult)
    return emptyResult
  }

  const baseResolved = await getStudentTargetsForComunicados(targetParams)
  let students: ResolvedEventTargetStudent[] = (baseResolved.students || []).map((s) => ({
    aluno_id: String(s.aluno_id),
    aluno_nome: s.aluno_nome || 'Aluno',
    responsaveis_ids: [...(s.responsaveis_ids || [])],
  }))

  // Garantir que notificações/lembretes de calendário sigam estritamente a ÚLTIMA turma vinculada do aluno
  if (students.length > 0) {
    try {
      const [activeAlunos, turmasGrupos] = await Promise.all([
        getCachedActiveAlunos(),
        getCachedTurmasAndGrupos(),
      ])
      const alunoById = new Map((activeAlunos || []).map((a: any) => [String(a.id), a]))
      const allTurmas = turmasGrupos?.allTurmas || []
      const allGrupos = turmasGrupos?.allGrupos || []
      students = students.filter((s) => {
        const fullAluno = alunoById.get(String(s.aluno_id))
        if (!fullAluno) return false
        return isCalendarEventVisibleToStudent(row, fullAluno, allTurmas, allGrupos)
      })
    } catch (err) {
      console.warn('[CalendarReminders] Erro ao validar última turma dos alunos:', err)
    }
  }

  const directColaboradores = Array.from(new Set(baseResolved.directColaboradores || []))

  if (cache) {
    cache.set(cacheKey, { students, directColaboradores, exclusiveColabKey: null })
  }
  return { students, directColaboradores, exclusiveColabKey: null }
}

export interface RunCalendarRemindersOptions {
  supabase?: any
  targetDate?: string
  dryRun?: boolean
  senderUserId?: string
  source?: string
  allowScheduleAhead?: boolean
}

export interface CalendarReminderSummary {
  ok: boolean
  status: 'ok' | 'skipped' | 'error'
  skipped?: boolean
  reason?: string
  targetDate: string
  dryRun: boolean
  eventsCount: number
  eventsProcessed: number
  uniqueStudentsTargeted: number
  sentCount: number
  skippedCount: number
  failedCount: number
  totalPushesSent: number
  totalPushesSkipped: number
  results: any[]
}

/**
 * Executa o processamento consolidado de lembretes para uma data de evento específica (targetDate).
 * Garante no máximo 1 notificação de lembrete por aluno para o dia targetDate,
 * mesmo que existam múltiplos eventos cadastrados para aquela mesma data.
 */
export async function runCalendarRemindersForDate(
  options: RunCalendarRemindersOptions = {}
): Promise<CalendarReminderSummary> {
  const supabase = options.supabase || getAdminClient()
  const targetDate = options.targetDate || getTomorrowCampoGrandeDateStr()
  const dryRun = Boolean(options.dryRun)
  const source = options.source || 'cron_lembrete_calendario'
  const allowScheduleAhead = options.allowScheduleAhead !== false
  const logPrefix = `[Lembretes Calendário][${targetDate}]`

  // 1. Verificar se notificações de calendário estão ativas em ad_config
  const { data: configData } = await supabase
    .from('configuracoes')
    .select('valor')
    .eq('chave', 'ad_config')
    .maybeSingle()

  const notifConfig = configData?.valor?.notificacoes || { pushCalendario: true }
  if (notifConfig.pushCalendario === false) {
    console.log(`${logPrefix} Notificações de calendário desativadas em ad_config. Abortando.`)
    return {
      ok: true,
      status: 'skipped',
      skipped: true,
      reason: 'pushCalendario_disabled',
      targetDate,
      dryRun,
      eventsCount: 0,
      eventsProcessed: 0,
      uniqueStudentsTargeted: 0,
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      totalPushesSent: 0,
      totalPushesSkipped: 0,
      results: [],
    }
  }

  // 2. Checagem de pausa global
  const pauseStatus = await getPushPauseStatus()
  if (pauseStatus.paused && (!pauseStatus.exemptStudents || pauseStatus.exemptStudents.length === 0) && (!pauseStatus.exemptUserIds || pauseStatus.exemptUserIds.length === 0)) {
    console.log(`${logPrefix} Notificações push estão pausadas globalmente. Abortando.`)
    return {
      ok: true,
      status: 'skipped',
      skipped: true,
      reason: 'notifications_paused',
      targetDate,
      dryRun,
      eventsCount: 0,
      eventsProcessed: 0,
      uniqueStudentsTargeted: 0,
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      totalPushesSent: 0,
      totalPushesSkipped: 0,
      results: [],
    }
  }

  // 3. Buscar todos os eventos do dia targetDate
  const { data: eventos, error } = await supabase
    .from('eventos_agenda')
    .select('*')
    .eq('data', targetDate)

  if (error) {
    throw new Error(`Erro ao buscar eventos_agenda para ${targetDate}: ${error.message}`)
  }

  if (!eventos || eventos.length === 0) {
    return {
      ok: true,
      status: 'ok',
      targetDate,
      dryRun,
      eventsCount: 0,
      eventsProcessed: 0,
      uniqueStudentsTargeted: 0,
      sentCount: 0,
      skippedCount: 0,
      failedCount: 0,
      totalPushesSent: 0,
      totalPushesSkipped: 0,
      results: [],
    }
  }

  // 4. Calcular horário de entrega (20:00 GMT-0400 da véspera)
  const now = new Date()
  const schedule = getEve20hSchedule(targetDate, now)
  // Se ainda estamos antes das 20:00 da véspera (com margem de 2 minutos), agendamos via send_after no OneSignal
  // para que o responsável receba pontualmente às 20:00:00 (America/Campo_Grande).
  const sendAfter =
    allowScheduleAhead && schedule.diffHours > 0.03
      ? schedule.sendAfterStr
      : undefined

  // 5. Consultar logs de lembretes já registrados para este targetDate (novos e legados)
  const eventIdsOnDate = eventos.map((e: any) => String(e.id))
  const { data: existingReminderLogs } = await supabase
    .from('agenda_push_logs')
    .select('item_id, status')
    .eq('type', 'calendario')
    .ilike('item_id', '%-reminder%')

  const alreadyRemindedAlunos = new Set<string>()
  const remindedColabGroupKeys = new Set<string>()
  const remindedExclusiveColabKeys = new Set<string>()
  const staleFailedKeysToClear = new Set<string>()

  for (const log of existingReminderLogs || []) {
    const itemIdStr = String(log.item_id || '')
    const st = String(log.status || '')

    const isForTargetDate =
      itemIdStr.startsWith(`cal_lembrete_${targetDate}`) ||
      eventIdsOnDate.some((evId: string) => itemIdStr.startsWith(`${evId}-`))

    if (!isForTargetDate) continue

    const isCompletedStatus = st === 'sent' || st === 'pending' || st === 'skipped'
    const alunoMatch = itemIdStr.match(/_aluno_(\d+)$/)

    if (alunoMatch) {
      if (isCompletedStatus) {
        alreadyRemindedAlunos.add(alunoMatch[1])
      } else if (st === 'failed' || st === 'paused') {
        staleFailedKeysToClear.add(itemIdStr)
      }
    } else if (itemIdStr.endsWith('_perfil_colaborador')) {
      const exclusiveMatch = itemIdStr.match(/^cal_lembrete_[^_]+_u_(.+)-reminder_perfil_colaborador$/)
      const groupMatch = itemIdStr.match(/^cal_lembrete_[^_]+_g_(.+)-reminder_perfil_colaborador$/)
      if (exclusiveMatch) {
        if (isCompletedStatus) {
          remindedExclusiveColabKeys.add(exclusiveMatch[1])
        } else if (st === 'failed' || st === 'paused') {
          staleFailedKeysToClear.add(itemIdStr)
        }
      } else if (groupMatch) {
        if (isCompletedStatus) {
          remindedColabGroupKeys.add(groupMatch[1])
        } else if (st === 'failed' || st === 'paused') {
          staleFailedKeysToClear.add(itemIdStr)
        }
      }
    }
  }

  // 6. Resolver destinatários por evento (consolidando por aluno_id e colaboradores diretos)
  const targetResolutionCache = new Map<string, ResolvedEventTargets>()
  const studentEventsMap = new Map<string, { student: ResolvedEventTargetStudent; events: any[] }>()
  const colabGroupEntries: Array<{ event: any; colabIds: string[] }> = []
  const exclusiveColabMap = new Map<string, { colabIds: Set<string>; events: any[] }>()

  for (const row of eventos) {
    const resolved = await resolveEventTargets(supabase, row, targetResolutionCache)

    for (const student of resolved.students || []) {
      if (!student.responsaveis_ids || student.responsaveis_ids.length === 0) continue
      const alunoKey = String(student.aluno_id)
      const existing = studentEventsMap.get(alunoKey)
      if (!existing) {
        studentEventsMap.set(alunoKey, {
          student: {
            aluno_id: alunoKey,
            aluno_nome: student.aluno_nome,
            responsaveis_ids: Array.from(new Set(student.responsaveis_ids)),
          },
          events: [row],
        })
      } else {
        existing.events.push(row)
        for (const rId of student.responsaveis_ids) {
          if (!existing.student.responsaveis_ids.includes(rId)) {
            existing.student.responsaveis_ids.push(rId)
          }
        }
      }
    }

    if (resolved.directColaboradores && resolved.directColaboradores.length > 0) {
      if (resolved.exclusiveColabKey) {
        const bucket = exclusiveColabMap.get(resolved.exclusiveColabKey) || {
          colabIds: new Set<string>(),
          events: [],
        }
        for (const cId of resolved.directColaboradores) bucket.colabIds.add(cId)
        bucket.events.push(row)
        exclusiveColabMap.set(resolved.exclusiveColabKey, bucket)
      } else {
        colabGroupEntries.push({
          event: row,
          colabIds: resolved.directColaboradores,
        })
      }
    }
  }

  const colabEventBuckets = groupColabEventsByEventSet(colabGroupEntries)

  // Limpar eventuais chaves 'failed'/'paused' antigas se vamos tentar enviar novamente
  if (!dryRun && staleFailedKeysToClear.size > 0) {
    const keysArr = Array.from(staleFailedKeysToClear)
    for (let i = 0; i < keysArr.length; i += 100) {
      await supabase
        .from('agenda_push_logs')
        .delete()
        .eq('type', 'calendario')
        .in('item_id', keysArr.slice(i, i + 100))
        .in('status', ['failed', 'paused'])
    }
  }

  let sentCount = 0
  let skippedCount = 0
  let failedCount = 0
  const results: any[] = []

  // 7. Disparar 1 único lembrete consolidado por aluno para targetDate
  const studentEntries = Array.from(studentEventsMap.entries())
  const CHUNK_SIZE = 30

  for (let i = 0; i < studentEntries.length; i += CHUNK_SIZE) {
    const chunk = studentEntries.slice(i, i + CHUNK_SIZE)

    const outcomes = await Promise.all(
      chunk.map(async ([alunoId, { student, events: studentEvents }]) => {
        if (alreadyRemindedAlunos.has(alunoId)) {
          return { status: 'skipped' as const, alunoId, reason: 'already_reminded_for_date' }
        }

        // Deduplicar títulos de eventos (case-insensitive) preservando a grafia original
        const uniqueTitles: string[] = []
        const seenNormTitles = new Set<string>()
        for (const ev of studentEvents) {
          const cleanTitle = String(ev.titulo || 'Evento Escolar').trim()
          const normTitle = cleanTitle.toLowerCase()
          if (cleanTitle && !seenNormTitles.has(normTitle)) {
            seenNormTitles.add(normTitle)
            uniqueTitles.push(cleanTitle)
          }
        }

        const primaryEvent = studentEvents[0]
        const nomeAluno = formatFriendlyStudentName(student.aluno_nome)
        const reminderItemId = `cal_lembrete_${targetDate}-${student.aluno_id}-reminder`
        const studentTargetUrl = `/agenda-digital/${student.aluno_id}/calendario?id=${encodeURIComponent(String(primaryEvent.id))}&data=${encodeURIComponent(targetDate)}`

        const message =
          uniqueTitles.length <= 1
            ? `Lembrete para ${nomeAluno}: amanhã temos o evento ${uniqueTitles[0] || primaryEvent.titulo}. Não se esqueça!`
            : `Lembrete para ${nomeAluno}: amanhã temos os eventos ${uniqueTitles.join(', ')}. Não se esqueça!`

        if (dryRun) {
          return {
            status: 'sent' as const,
            alunoId,
            dryRun: true,
            itemId: reminderItemId,
            message,
            sendAfter: sendAfter || null,
          }
        }

        try {
          const res = await sendAgendaPushNotification({
            type: 'calendario',
            itemId: reminderItemId,
            title: '⏰ Lembrete: Amanhã!',
            message,
            targetUserIds: student.responsaveis_ids,
            targetUrl: studentTargetUrl,
            collapseId: `cal_rem_${targetDate}_${student.aluno_id}`,
            senderUserId: options.senderUserId,
            sendAfter,
            metadata: {
              aluno_id: student.aluno_id,
              aluno_nome: nomeAluno,
              perfil_destino: 'familia',
              item_id: String(primaryEvent.id),
              event_ids: studentEvents.map((e: any) => String(e.id)),
              rota: 'calendario',
              data: targetDate,
              targetUrl: studentTargetUrl,
              is_reminder: true,
              sender_type: 'automatico',
              sender_name: 'Automático',
              origem: source,
              send_after: sendAfter || null,
            },
          })

          if (res.skipped) return { status: 'skipped' as const, alunoId, reason: res.reason }
          if (res.success) return { status: 'sent' as const, alunoId }
          return { status: 'failed' as const, alunoId, error: res.error }
        } catch (err: any) {
          console.error(`${logPrefix} Erro no push do aluno ${student.aluno_id}:`, err?.message)
          return { status: 'failed' as const, alunoId, error: err?.message }
        }
      })
    )

    for (const outcome of outcomes) {
      if (outcome.status === 'sent') sentCount++
      else if (outcome.status === 'skipped') skippedCount++
      else failedCount++
    }
  }

  // 8. Disparar lembretes para colaboradores (separando eventos exclusivos por usuário dos gerais)
  let colabSent = 0
  let colabSkipped = 0

  const dispatchColabReminderGroup = async (
    colabIds: string[],
    colabEvents: any[],
    colabReminderItemId: string,
    collapseId: string,
    alreadyReminded: boolean
  ) => {
    if (colabIds.length === 0 || colabEvents.length === 0) return
    if (alreadyReminded) {
      colabSkipped++
      skippedCount++
      return
    }
    const uniqueTitles: string[] = []
    const seenNormTitles = new Set<string>()
    for (const ev of colabEvents) {
      const cleanTitle = String(ev.titulo || 'Evento Escolar').trim()
      const normTitle = cleanTitle.toLowerCase()
      if (cleanTitle && !seenNormTitles.has(normTitle)) {
        seenNormTitles.add(normTitle)
        uniqueTitles.push(cleanTitle)
      }
    }

    const primaryEvent = colabEvents[0]
    const colabTargetUrl = `/agenda-digital/colaborador/calendario?id=${encodeURIComponent(String(primaryEvent.id))}&data=${encodeURIComponent(targetDate)}`
    const colabMessage =
      uniqueTitles.length <= 1
        ? `Amanhã temos o evento: ${uniqueTitles[0] || primaryEvent.titulo}. Não se esqueça!`
        : `Amanhã temos os eventos: ${uniqueTitles.join(', ')}. Não se esqueça!`

    if (dryRun) {
      colabSent++
      sentCount++
      return
    }

    const resColab = await sendAgendaPushNotification({
      type: 'calendario',
      itemId: colabReminderItemId,
      title: '⏰ Lembrete: Amanhã!',
      message: colabMessage,
      targetUserIds: colabIds,
      targetUrl: colabTargetUrl,
      collapseId,
      senderUserId: options.senderUserId,
      sendAfter,
      metadata: {
        perfil_destino: 'colaborador',
        item_id: String(primaryEvent.id),
        event_ids: colabEvents.map((e: any) => String(e.id)),
        rota: 'calendario',
        data: targetDate,
        targetUrl: colabTargetUrl,
        is_reminder: true,
        sender_type: 'automatico',
        sender_name: 'Automático',
        origem: source,
        send_after: sendAfter || null,
      },
    }).catch((err) => {
      console.error(`${logPrefix} Erro no push colaboradores:`, err?.message)
      return { success: false, skipped: false }
    })

    if ((resColab as any)?.skipped) {
      colabSkipped++
      skippedCount++
    } else if (resColab?.success) {
      colabSent++
      sentCount++
    } else {
      failedCount++
    }
  }

  for (const bucket of colabEventBuckets) {
    await dispatchColabReminderGroup(
      bucket.colabIds,
      bucket.events,
      `cal_lembrete_${targetDate}_g_${bucket.groupKey}-reminder`,
      `cal_rem_${targetDate}_g_${bucket.groupKey}`,
      remindedColabGroupKeys.has(bucket.groupKey)
    )
  }

  for (const [exclusiveKey, bucket] of exclusiveColabMap.entries()) {
    await dispatchColabReminderGroup(
      Array.from(bucket.colabIds),
      bucket.events,
      `cal_lembrete_${targetDate}_u_${exclusiveKey}-reminder`,
      `cal_rem_${targetDate}_u_${exclusiveKey}`,
      remindedExclusiveColabKeys.has(exclusiveKey)
    )
  }

  results.push({
    targetDate,
    eventsIds: eventos.map((e: any) => e.id),
    titulos: eventos.map((e: any) => e.titulo),
    studentsTargeted: studentEntries.length,
    colaboradoresTargeted:
      colabEventBuckets.reduce((sum, b) => sum + b.colabIds.length, 0) +
      Array.from(exclusiveColabMap.values()).reduce((sum, b) => sum + b.colabIds.size, 0),
    studentPushesSent: sentCount - colabSent,
    colaboradorPushesSent: colabSent,
    sendAfter: sendAfter || null,
  })

  return {
    ok: true,
    status: 'ok',
    targetDate,
    dryRun,
    eventsCount: eventos.length,
    eventsProcessed: eventos.length,
    uniqueStudentsTargeted: studentEntries.length,
    sentCount,
    skippedCount,
    failedCount,
    totalPushesSent: sentCount,
    totalPushesSkipped: skippedCount,
    results,
  }
}

interface AutoReminderState {
  lastAttemptAt: number
  completedDates: Set<string>
  isRunning: boolean
}

// @ts-ignore
const _autoReminderState: AutoReminderState = (global as any).__calendarReminderAutoState ??
  ((global as any).__calendarReminderAutoState = {
    lastAttemptAt: 0,
    completedDates: new Set<string>(),
    isRunning: false,
  })

const AUTO_CHECK_THROTTLE_MS = 15 * 60 * 1000 // 15 minutos

/**
 * Gatilho oportunístico não-bloqueante para garantir que os lembretes das 20:00 (America/Campo_Grande)
 * sejam sempre agendados/enviados na véspera do evento, mesmo quando hospedado no Netlify (sem Vercel Cron).
 *
 * Janela de execução:
 * - Todos os dias a partir das 18:00 MS (ou a partir das 12:00 MS em finais de semana): verifica o dia seguinte (tomorrowStr).
 * - Nas sextas (>= 16:00 MS) e sábados (>= 12:00 MS): também pré-agenda via send_after os eventos de domingo/segunda-feira,
 *   garantindo entrega pontual às 20:00 da véspera mesmo se não houver tráfego no domingo à noite.
 */
export function triggerCalendarRemindersIfDue(source = 'auto_heartbeat'): void {
  try {
    const now = new Date()
    const nowMs = now.getTime()

    if (_autoReminderState.isRunning) return
    if (nowMs - _autoReminderState.lastAttemptAt < AUTO_CHECK_THROTTLE_MS) return

    const { dateStr: todayStr, hour, dayOfWeek } = getCampoGrandeTimeParts(now)
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
    const isFriday = dayOfWeek === 5

    const candidateTargetDates: string[] = []
    const tomorrowStr = addDaysToDateStr(todayStr, 1)

    // Na véspera (dias úteis >= 18h, fim de semana >= 12h), verifica o evento de amanhã
    if ((isWeekend && hour >= 12) || (!isWeekend && hour >= 18)) {
      if (!_autoReminderState.completedDates.has(`${todayStr}->${tomorrowStr}`)) {
        candidateTargetDates.push(tomorrowStr)
      }
    }

    // Na sexta-feira (>= 16h) ou sábado (>= 12h), pré-agenda eventos do fim de semana e segunda-feira via send_after
    if ((isFriday && hour >= 16) || (dayOfWeek === 6 && hour >= 12)) {
      const plus2 = addDaysToDateStr(todayStr, 2)
      const plus3 = addDaysToDateStr(todayStr, 3)
      if (!_autoReminderState.completedDates.has(`${todayStr}->${plus2}`)) {
        candidateTargetDates.push(plus2)
      }
      if (isFriday && !_autoReminderState.completedDates.has(`${todayStr}->${plus3}`)) {
        candidateTargetDates.push(plus3)
      }
    }

    if (candidateTargetDates.length === 0) return

    _autoReminderState.lastAttemptAt = nowMs
    _autoReminderState.isRunning = true

    Promise.resolve()
      .then(async () => {
        for (const targetDate of candidateTargetDates) {
          try {
            const summary = await runCalendarRemindersForDate({
              targetDate,
              source,
              allowScheduleAhead: true,
            })
            if (summary.status === 'ok' && summary.failedCount === 0) {
              _autoReminderState.completedDates.add(`${todayStr}->${targetDate}`)
            }
          } catch (err: any) {
            console.warn(`[CalendarReminders Auto] Erro ao verificar ${targetDate}:`, err?.message || err)
          }
        }
      })
      .finally(() => {
        _autoReminderState.isRunning = false
      })
  } catch (err: any) {
    _autoReminderState.isRunning = false
    console.warn('[CalendarReminders Auto] Erro inesperado:', err?.message || err)
  }
}

/**
 * Invalida o cache em memória de uma data específica quando um novo evento é adicionado ou editado para aquela data.
 */
export function invalidateCalendarReminderCacheForDate(targetDate: string): void {
  if (!targetDate) return
  for (const key of Array.from(_autoReminderState.completedDates)) {
    if (key.endsWith(`->${targetDate}`)) {
      _autoReminderState.completedDates.delete(key)
    }
  }
}

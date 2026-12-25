import { supabaseServer } from '@/lib/supabaseServer'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getStudentTargetsForComunicados } from '@/lib/server/notificationHelper'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import { resolveResponsaveisNomesByAlunoId } from '@/lib/server/saudacaoHelper'
import {
  getCampoGrandeDateStr,
  getCampoGrandeTimeParts,
} from '@/lib/server/calendarReminders'
import {
  applyAniversarioTemplateVars,
  buildBirthdayComunicadoId,
  calculateAgeOnDate,
  cleanAniversarioStudentId,
  extractFirstName,
  formatAniversarioResponsaveisLabel,
  isHourMinuteReached,
  isStudentEligibleForAniversario,
  matchesBirthdayOnDate,
} from '@/lib/aniversario/aniversarioUtils'

const IN_CHUNK = 120
const PUSH_BATCH_SIZE = 25

export interface AniversarioConfigData {
  ativa?: boolean
  titulo?: string
  mensagem?: string
  imagemUrl?: string
  horarioEnvio?: string
  autorCargo?: string
  fixado?: boolean
  exigeCiencia?: boolean
  permiteResposta?: boolean
  prioridade?: string
}

export interface AniversarioRuntimeContext {
  ativa: boolean
  aniversario: AniversarioConfigData
  autorNome: string
  autorCargo: string
  autorFoto: string
  turmaNameById: Map<string, string>
  pushComunicados: boolean
}

export interface AniversarioStudentTarget {
  id: string
  nome?: string | null
  turma?: string | null
  anoLetivo?: string | null
  status?: string | null
  dataNascimento?: string | null
  idade?: number | null
  responsaveisNomes?: string[]
}

export interface DispatchAniversarioResult {
  sentCount: number
  skippedExistingCount: number
  skippedInactive: boolean
  comunicadoIds: string[]
}

export interface BirthdayStatusReport {
  aniversarioAtiva: boolean
  horarioEnvio: string
  targetDate: string
  totalBirthdays: number
  alreadySentCount: number
  pendingCount: number
  pendingStudents: Array<{
    id: string
    nome: string
    turma: string
    anoLetivo: string
    status: string
    dataNascimento: string
    idade: number | null
  }>
  sentStudents: Array<{
    id: string
    nome: string
    turma: string
    idade: number | null
  }>
}

function getTargetYearFromDateStr(targetDateStr: string): number {
  const parsedYear = parseInt(String(targetDateStr || '').slice(0, 4), 10)
  return !isNaN(parsedYear) && parsedYear > 1900 ? parsedYear : new Date().getFullYear()
}

export async function loadAniversarioRuntimeContext(options?: {
  turmaNameById?: Map<string, string>
}): Promise<AniversarioRuntimeContext> {
  const { data: configData } = await supabaseServer
    .from('configuracoes')
    .select('valor')
    .eq('chave', 'ad_config')
    .maybeSingle()

  const cfgVal = (configData?.valor || {}) as Record<string, any>
  const aniversario = (cfgVal.aniversario || {}) as AniversarioConfigData
  const notifs = (cfgVal.notificacoes || {}) as Record<string, any>
  const ativa = Boolean(aniversario?.ativa)
  const pushComunicados = notifs.pushComunicados !== false

  let autorNome = 'Ivan Rossi'
  let autorCargo = aniversario.autorCargo || 'Diretor Geral'
  let autorFoto = 'https://github.com/ivanrossi.png'

  const turmaNameById = options?.turmaNameById
    ? new Map(options.turmaNameById)
    : new Map<string, string>()

  if (!ativa) {
    return {
      ativa: false,
      aniversario,
      autorNome,
      autorCargo,
      autorFoto,
      turmaNameById,
      pushComunicados,
    }
  }

  try {
    const supabaseAdmin = getAdminClient()
    const { data: masterData } = await supabaseAdmin
      .from('system_users')
      .select('nome, cargo, dados')
      .eq('email', 'direcao@colegioimpacto.net')
      .maybeSingle()

    if (masterData) {
      if (masterData.nome) autorNome = masterData.nome
      if (!aniversario.autorCargo && masterData.cargo) autorCargo = masterData.cargo
      if (masterData.dados?.foto) autorFoto = masterData.dados.foto
    }
  } catch (e) {
    console.error('[Aniversario] Erro ao buscar perfil master:', e)
  }

  if (turmaNameById.size === 0) {
    try {
      const { data: turmasRows } = await supabaseServer
        .from('turmas')
        .select('id, codigo, nome')

      for (const t of turmasRows || []) {
        const nome = String(t?.nome || '').trim()
        if (!nome) continue
        if (t.id) turmaNameById.set(String(t.id).trim(), nome)
        if (t.codigo) turmaNameById.set(String(t.codigo).trim(), nome)
        turmaNameById.set(nome, nome)
      }
    } catch (e) {
      console.warn('[Aniversario] Aviso ao carregar nomes de turmas:', e)
    }
  }

  return {
    ativa: true,
    aniversario,
    autorNome,
    autorCargo,
    autorFoto,
    turmaNameById,
    pushComunicados,
  }
}

export async function findStudentIdsWithExistingAniversario(
  year: number,
  targetIds?: string[]
): Promise<Set<string>> {
  try {
    const { data: rows, error } = await supabaseServer
      .from('comunicados')
      .select('id, dados->alunosIds')
      .like('id', `AD-COM-ANIV-${year}-%`)

    if (error || !rows) {
      if (error) {
        console.error('[Aniversario] Falha ao consultar aniversários existentes:', error.message)
      }
      return new Set()
    }

    const prefix = `AD-COM-ANIV-${year}-`
    const existing = new Set<string>()
    for (const row of rows) {
      const rowId = String(row?.id || '').trim()
      if (rowId.startsWith(prefix)) {
        const idFromKey = cleanAniversarioStudentId(rowId.slice(prefix.length))
        if (idFromKey) existing.add(idFromKey)
      }
      const rawList = (row as any)?.alunosIds
      if (Array.isArray(rawList)) {
        for (const aId of rawList) {
          const clean = cleanAniversarioStudentId(aId)
          if (clean) existing.add(clean)
        }
      }
    }

    if (!targetIds || targetIds.length === 0) return existing

    const wanted = new Set(targetIds.map(cleanAniversarioStudentId).filter(Boolean))
    const filtered = new Set<string>()
    for (const id of existing) {
      if (wanted.has(id)) filtered.add(id)
    }
    return filtered
  } catch (err) {
    console.warn('[Aniversario] Erro ao verificar aniversários existentes:', err)
    return new Set()
  }
}

function buildAniversarioComunicadoRow(
  target: AniversarioStudentTarget,
  respNomes: string[],
  ctx: AniversarioRuntimeContext,
  targetDateStr: string,
  nowIso: string
) {
  const { aniversario, autorNome, autorCargo, autorFoto, turmaNameById } = ctx
  const cleanId = cleanAniversarioStudentId(target.id)
  const year = getTargetYearFromDateStr(targetDateStr)
  const rawTurma = String(target.turma || '').trim()
  const resolvedTurma = (rawTurma && turmaNameById.get(rawTurma)) || rawTurma || 'sua turma'
  const nomeAluno = String(target.nome || '').trim() || 'Aluno(a)'
  const idade =
    target.idade !== undefined && target.idade !== null
      ? target.idade
      : calculateAgeOnDate(target.dataNascimento, targetDateStr)

  const vars = {
    nomeAluno,
    primeiroNome: extractFirstName(nomeAluno),
    nomeResponsavel: formatAniversarioResponsaveisLabel(respNomes),
    turma: resolvedTurma,
    idade,
    anoLetivo: target.anoLetivo || String(year),
  }

  const msg = applyAniversarioTemplateVars(
    aniversario.mensagem ||
      'Olá, {nome_responsavel}!\n\nDesejamos a {nome_aluno} um feliz aniversário repleto de alegria, saúde e conquistas!',
    vars
  )
  const tituloFinal = applyAniversarioTemplateVars(
    aniversario.titulo || 'Feliz Aniversário, {primeiro_nome}! 🎂',
    vars
  )

  const cleanImageUrl = String(aniversario.imagemUrl || '').trim()
  const anexos = cleanImageUrl
    ? [{ type: 'image', url: cleanImageUrl, nome: 'feliz-aniversario.webp' }]
    : []

  const isFixado = aniversario.fixado !== undefined ? Boolean(aniversario.fixado) : true
  const exigeCiencia = Boolean(aniversario.exigeCiencia)
  const permiteResposta =
    aniversario.permiteResposta !== undefined ? Boolean(aniversario.permiteResposta) : true
  const prioridade = aniversario.prioridade || 'normal'
  const deterministicId = buildBirthdayComunicadoId(year, cleanId)

  return {
    id: deterministicId,
    titulo: tituloFinal,
    texto: msg,
    autor: autorNome,
    data: nowIso,
    destino: 'selecionados',
    fixado: isFixado,
    dados: {
      autorFoto,
      autorCargo,
      tipo: cleanImageUrl ? 'arquivo' : 'texto',
      status: 'enviado',
      prioridade,
      permiteResposta,
      exigeCiencia,
      alunosIds: [cleanId],
      turmas: [],
      leituras: {},
      ciencias: {},
      anexos,
      conteudo: msg,
      dataEnvio: nowIso,
      isAniversario: true,
      aniversarioAno: year,
      aniversarioData: targetDateStr,
    },
  }
}

export async function dispatchAniversarioForStudents(
  targets: AniversarioStudentTarget[],
  options?: {
    targetDate?: string
    context?: AniversarioRuntimeContext
    turmaNameById?: Map<string, string>
    sendPush?: boolean
    skipExistingCheck?: boolean
    dryRun?: boolean
    senderUserId?: string
  }
): Promise<DispatchAniversarioResult> {
  if (!targets || targets.length === 0) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: false, comunicadoIds: [] }
  }

  const targetDateStr = options?.targetDate || getCampoGrandeDateStr()
  const year = getTargetYearFromDateStr(targetDateStr)
  const ctx =
    options?.context ||
    (await loadAniversarioRuntimeContext({ turmaNameById: options?.turmaNameById }))

  if (!ctx.ativa) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: true, comunicadoIds: [] }
  }

  const deduped = new Map<string, AniversarioStudentTarget>()
  for (const t of targets) {
    const cleanId = cleanAniversarioStudentId(t?.id)
    if (!cleanId) continue
    if (!isStudentEligibleForAniversario(t.status)) continue

    const prev = deduped.get(cleanId)
    if (!prev) {
      deduped.set(cleanId, { ...t, id: cleanId })
    } else {
      const mergedResps = Array.from(
        new Set([...(prev.responsaveisNomes || []), ...(t.responsaveisNomes || [])].filter(Boolean))
      )
      deduped.set(cleanId, {
        ...prev,
        nome: t.nome || prev.nome,
        turma: t.turma || prev.turma,
        anoLetivo: t.anoLetivo || prev.anoLetivo,
        status: t.status || prev.status,
        dataNascimento: t.dataNascimento || prev.dataNascimento,
        idade: t.idade ?? prev.idade,
        responsaveisNomes: mergedResps,
      })
    }
  }

  const candidateIds = Array.from(deduped.keys())
  if (candidateIds.length === 0) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: false, comunicadoIds: [] }
  }

  const existingSet = options?.skipExistingCheck
    ? new Set<string>()
    : await findStudentIdsWithExistingAniversario(year, candidateIds)

  const pendingTargets: AniversarioStudentTarget[] = []
  let skippedExistingCount = 0
  for (const [id, target] of deduped.entries()) {
    if (existingSet.has(id)) {
      skippedExistingCount++
    } else {
      pendingTargets.push(target)
    }
  }

  if (pendingTargets.length === 0) {
    return { sentCount: 0, skippedExistingCount, skippedInactive: false, comunicadoIds: [] }
  }

  if (options?.dryRun) {
    return {
      sentCount: pendingTargets.length,
      skippedExistingCount,
      skippedInactive: false,
      comunicadoIds: pendingTargets.map(t => buildBirthdayComunicadoId(year, t.id)),
    }
  }

  const dbRespsByAluno = await resolveResponsaveisNomesByAlunoId(pendingTargets.map(t => t.id))

  const nowIso = new Date().toISOString()
  const rowsToInsert = pendingTargets.map(target => {
    const fromDb = dbRespsByAluno.get(target.id) || []
    const inlineNames = (target.responsaveisNomes || []).filter(Boolean)
    const combinedNames =
      fromDb.length > 0
        ? Array.from(new Set([...fromDb, ...inlineNames]))
        : inlineNames

    return buildAniversarioComunicadoRow(target, combinedNames, ctx, targetDateStr, nowIso)
  })

  const createdIds: string[] = []
  const createdRows: typeof rowsToInsert = []
  const rowById = new Map(rowsToInsert.map(r => [r.id, r]))

  for (let i = 0; i < rowsToInsert.length; i += IN_CHUNK) {
    const slice = rowsToInsert.slice(i, i + IN_CHUNK)
    const { data, error } = await supabaseServer
      .from('comunicados')
      .upsert(slice, { onConflict: 'id', ignoreDuplicates: true })
      .select('id')

    if (error) {
      console.error('[Aniversario] Erro ao inserir lote de aniversários:', error.message)
    } else if (Array.isArray(data)) {
      for (const inserted of data) {
        const row = rowById.get(String(inserted.id))
        if (row) {
          createdIds.push(row.id)
          createdRows.push(row)
        }
      }
      const newlySkipped = slice.length - data.length
      if (newlySkipped > 0) skippedExistingCount += newlySkipped
    }
  }

  // Push notification para o próprio aluno aniversariante (login virtual/aluno) e seus responsáveis
  if (options?.sendPush !== false && ctx.pushComunicados && createdRows.length > 0) {
    try {
      invalidateAlunosCache()
      const createdAlunoIds = createdRows
        .map(r => r.dados?.alunosIds?.[0])
        .filter((id): id is string => Boolean(id))

      const { students } = await getStudentTargetsForComunicados({
        alunosIds: createdAlunoIds,
        destino: 'selecionados',
      })

      const targetsByAlunoId = new Map(
        students.map(s => [cleanAniversarioStudentId(s.aluno_id), s])
      )

      const pushImageUrl =
        ctx.aniversario.imagemUrl && /^https?:\/\//i.test(ctx.aniversario.imagemUrl.trim())
          ? ctx.aniversario.imagemUrl.trim()
          : undefined

      const pushTasks: Array<() => Promise<any>> = []
      for (const row of createdRows) {
        const aid = cleanAniversarioStudentId(row.dados?.alunosIds?.[0])
        const targetInfo = targetsByAlunoId.get(aid)
        if (!targetInfo || !targetInfo.responsaveis_ids || targetInfo.responsaveis_ids.length === 0) {
          continue
        }

        pushTasks.push(() =>
          sendAgendaPushNotification({
            type: 'comunicados',
            itemId: String(row.id),
            title: `🎂 ${row.titulo}`,
            message: `${row.autor} enviou uma mensagem especial de aniversário para ${targetInfo.aluno_nome}. Confira!`,
            targetUserIds: targetInfo.responsaveis_ids,
            targetUrl: `/agenda-digital/${targetInfo.aluno_id}/comunicados?id=${row.id}`,
            imageUrl: pushImageUrl,
            senderUserId: options?.senderUserId,
            metadata: {
              aluno_id: targetInfo.aluno_id,
              perfil_destino: 'familiar',
              item_id: String(row.id),
              rota: 'comunicados',
              is_aniversario: true,
              aniversario_ano: year,
              author: row.autor,
              author_cargo: row.dados?.autorCargo,
              author_foto: row.dados?.autorFoto,
            },
          }).catch(err => console.error('[Aniversario Push Error]', err))
        )
      }

      for (let i = 0; i < pushTasks.length; i += PUSH_BATCH_SIZE) {
        await Promise.allSettled(pushTasks.slice(i, i + PUSH_BATCH_SIZE).map(fn => fn()))
      }
    } catch (pushErr: any) {
      console.warn('[Aniversario] Aviso ao despachar push notifications:', pushErr?.message || pushErr)
    }
  }

  return {
    sentCount: createdIds.length,
    skippedExistingCount,
    skippedInactive: false,
    comunicadoIds: createdIds,
  }
}

export async function listBirthdayStudentsForDate(
  targetDateStr: string = getCampoGrandeDateStr()
): Promise<BirthdayStatusReport> {
  const year = getTargetYearFromDateStr(targetDateStr)
  const [ctx, existingSentSet, allTurmasRes] = await Promise.all([
    loadAniversarioRuntimeContext(),
    findStudentIdsWithExistingAniversario(year),
    supabaseServer.from('turmas').select('id, codigo, nome'),
  ])

  const turmaMap = new Map<string, string>()
  for (const t of allTurmasRes.data || []) {
    const nome = String(t?.nome || '').trim()
    if (!nome) continue
    if (t.id) turmaMap.set(String(t.id).trim(), nome)
    if (t.codigo) turmaMap.set(String(t.codigo).trim(), nome)
    turmaMap.set(nome, nome)
  }

  const birthdayStudents: any[] = []
  const PAGE_SIZE = 1000
  let from = 0

  while (true) {
    const { data, error } = await supabaseServer
      .from('alunos')
      .select('id, nome, turma, status, data_nascimento, dados')
      .range(from, from + PAGE_SIZE - 1)

    if (error || !data || data.length === 0) break
    for (const s of data) {
      if (!isStudentEligibleForAniversario(s.status)) continue
      const dob = s.data_nascimento || s.dados?.data_nascimento || s.dados?.dataNascimento
      if (matchesBirthdayOnDate(dob, targetDateStr)) {
        birthdayStudents.push({ ...s, _resolvedDob: dob })
      }
    }
    if (data.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  const pendingStudents: BirthdayStatusReport['pendingStudents'] = []
  const sentStudents: BirthdayStatusReport['sentStudents'] = []

  for (const s of birthdayStudents) {
    const cleanId = cleanAniversarioStudentId(s.id)
    if (!cleanId) continue

    const rawTurma = String(s.turma || s.dados?.turma || '').trim()
    const turmaLabel =
      turmaMap.get(rawTurma) ||
      (s.dados?.turma_nome && isNaN(Number(s.dados.turma_nome)) ? String(s.dados.turma_nome).trim() : '') ||
      rawTurma ||
      ''
    const anoLetivo = String(
      s.dados?.anoLetivo || s.dados?.ano_letivo || year
    )
    const idade = calculateAgeOnDate(s._resolvedDob, targetDateStr)
    const nome = String(s.nome || '').trim() || `Aluno ${cleanId}`

    if (existingSentSet.has(cleanId)) {
      sentStudents.push({ id: cleanId, nome, turma: turmaLabel, idade })
    } else {
      pendingStudents.push({
        id: cleanId,
        nome,
        turma: turmaLabel,
        anoLetivo,
        status: String(s.status || 'matriculado'),
        dataNascimento: String(s._resolvedDob || ''),
        idade,
      })
    }
  }

  return {
    aniversarioAtiva: ctx.ativa,
    horarioEnvio: String(ctx.aniversario.horarioEnvio || '08:00'),
    targetDate: targetDateStr,
    totalBirthdays: pendingStudents.length + sentStudents.length,
    alreadySentCount: sentStudents.length,
    pendingCount: pendingStudents.length,
    pendingStudents,
    sentStudents,
  }
}

export async function runBirthdayAnnouncementsForDate(options?: {
  targetDate?: string
  dryRun?: boolean
  source?: string
  senderUserId?: string
}): Promise<{
  ok: boolean
  status: 'ok' | 'inactive' | 'no_birthdays'
  targetDate: string
  dryRun: boolean
  source: string
  totalBirthdays: number
  alreadySentCount: number
  sentCount: number
  skippedExistingCount: number
  comunicadoIds: string[]
}> {
  const targetDate = options?.targetDate || getCampoGrandeDateStr()
  const dryRun = Boolean(options?.dryRun)
  const source = options?.source || 'manual'

  const report = await listBirthdayStudentsForDate(targetDate)

  if (!report.aniversarioAtiva) {
    return {
      ok: true,
      status: 'inactive',
      targetDate,
      dryRun,
      source,
      totalBirthdays: report.totalBirthdays,
      alreadySentCount: report.alreadySentCount,
      sentCount: 0,
      skippedExistingCount: report.alreadySentCount,
      comunicadoIds: [],
    }
  }

  if (report.totalBirthdays === 0 || report.pendingCount === 0) {
    return {
      ok: true,
      status: report.totalBirthdays === 0 ? 'no_birthdays' : 'ok',
      targetDate,
      dryRun,
      source,
      totalBirthdays: report.totalBirthdays,
      alreadySentCount: report.alreadySentCount,
      sentCount: 0,
      skippedExistingCount: report.alreadySentCount,
      comunicadoIds: [],
    }
  }

  const dispatchRes = await dispatchAniversarioForStudents(report.pendingStudents, {
    targetDate,
    sendPush: true,
    dryRun,
    senderUserId: options?.senderUserId,
  })

  return {
    ok: true,
    status: 'ok',
    targetDate,
    dryRun,
    source,
    totalBirthdays: report.totalBirthdays,
    alreadySentCount: report.alreadySentCount,
    sentCount: dispatchRes.sentCount,
    skippedExistingCount: dispatchRes.skippedExistingCount,
    comunicadoIds: dispatchRes.comunicadoIds,
  }
}

interface AutoBirthdayState {
  lastAttemptAt: number
  completedDates: Set<string>
  isRunning: boolean
}

// @ts-ignore
const _autoBirthdayState: AutoBirthdayState = (global as any).__birthdayAutoState ??
  ((global as any).__birthdayAutoState = {
    lastAttemptAt: 0,
    completedDates: new Set<string>(),
    isRunning: false,
  })

const AUTO_CHECK_THROTTLE_MS = 15 * 60 * 1000 // 15 minutos

/**
 * Gatilho oportunístico não-bloqueante para garantir o disparo automático de aniversários
 * no dia do aniversário do aluno a partir do horário configurado (padrão 08:00 America/Campo_Grande),
 * funcionando tanto no Vercel Cron quanto no Netlify via heartbeat.
 */
export function triggerBirthdayAnnouncementsIfDue(source = 'auto_heartbeat'): void {
  try {
    const now = new Date()
    const nowMs = now.getTime()

    if (_autoBirthdayState.isRunning) return
    if (nowMs - _autoBirthdayState.lastAttemptAt < AUTO_CHECK_THROTTLE_MS) return

    const { dateStr: todayStr, hour, minute } = getCampoGrandeTimeParts(now)
    if (_autoBirthdayState.completedDates.has(todayStr)) return

    _autoBirthdayState.lastAttemptAt = nowMs
    _autoBirthdayState.isRunning = true

    Promise.resolve()
      .then(async () => {
        const ctx = await loadAniversarioRuntimeContext()
        if (!ctx.ativa) return

        const horario = String(ctx.aniversario.horarioEnvio || '08:00')
        if (!isHourMinuteReached(hour, minute, horario)) return

        const summary = await runBirthdayAnnouncementsForDate({
          targetDate: todayStr,
          source,
        })

        if (summary.ok) {
          _autoBirthdayState.completedDates.add(todayStr)
          if (summary.sentCount > 0) {
            console.log(
              `[Aniversario Auto] ${summary.sentCount} comunicado(s) de aniversário disparado(s) para ${todayStr} (${source})`
            )
          }
        }
      })
      .catch(err => {
        console.warn('[Aniversario Auto] Erro ao verificar aniversariantes:', err?.message || err)
      })
      .finally(() => {
        _autoBirthdayState.isRunning = false
      })
  } catch (err: any) {
    _autoBirthdayState.isRunning = false
    console.warn('[Aniversario Auto] Erro inesperado:', err?.message || err)
  }
}

export function invalidateBirthdayAutoCacheForDate(targetDate?: string): void {
  if (!targetDate) {
    _autoBirthdayState.completedDates.clear()
    _autoBirthdayState.lastAttemptAt = 0
    return
  }
  _autoBirthdayState.completedDates.delete(targetDate)
  _autoBirthdayState.lastAttemptAt = 0
}

/**
 * Avalia rapidamente se alunos recém-cadastrados fazem aniversário hoje (após o horário
 * configurado) e dispara o comunicado apenas para os elegíveis, respeitando idempotência.
 */
export async function maybeDispatchBirthdayForStudents(
  targets: AniversarioStudentTarget[],
  options?: {
    turmaNameById?: Map<string, string>
    senderUserId?: string
  }
): Promise<DispatchAniversarioResult> {
  if (!targets || targets.length === 0) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: false, comunicadoIds: [] }
  }

  const { dateStr: todayStr, hour, minute } = getCampoGrandeTimeParts()
  const birthdayMatches = targets.filter(t => {
    if (!isStudentEligibleForAniversario(t.status)) return false
    return matchesBirthdayOnDate(t.dataNascimento, todayStr)
  })

  if (birthdayMatches.length === 0) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: false, comunicadoIds: [] }
  }

  const ctx = await loadAniversarioRuntimeContext({ turmaNameById: options?.turmaNameById })
  if (!ctx.ativa) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: true, comunicadoIds: [] }
  }

  if (!isHourMinuteReached(hour, minute, ctx.aniversario.horarioEnvio || '08:00')) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: false, comunicadoIds: [] }
  }

  return dispatchAniversarioForStudents(birthdayMatches, {
    targetDate: todayStr,
    context: ctx,
    sendPush: true,
    senderUserId: options?.senderUserId,
  })
}


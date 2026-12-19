import { supabaseServer } from '@/lib/supabaseServer'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getStudentTargetsForComunicados } from '@/lib/server/notificationHelper'
import { invalidateAlunosCache } from '@/lib/server/turmasGruposCache'
import {
  INACTIVE_STUDENT_STATUSES,
  isStudentEligibleForSaudacao,
  cleanSaudacaoStudentId,
  formatResponsaveisLabel,
  applySaudacaoTemplateVars,
  extractAlunosIdsWithSaudacaoFromRows,
} from '@/lib/importacao/saudacaoUtils'

export {
  INACTIVE_STUDENT_STATUSES,
  isStudentEligibleForSaudacao,
  cleanSaudacaoStudentId,
  formatResponsaveisLabel,
  applySaudacaoTemplateVars,
  extractAlunosIdsWithSaudacaoFromRows,
}

const IN_CHUNK = 120
const PUSH_BATCH_SIZE = 25

export interface SaudacaoConfigData {
  ativa?: boolean
  titulo?: string
  mensagem?: string
  imagemUrl?: string
  autorCargo?: string
  fixado?: boolean
  exigeCiencia?: boolean
  permiteResposta?: boolean
  prioridade?: string
}

export interface SaudacaoRuntimeContext {
  ativa: boolean
  saudacao: SaudacaoConfigData
  autorNome: string
  autorCargo: string
  autorFoto: string
  turmaNameById: Map<string, string>
  pushComunicados: boolean
}

export interface SaudacaoStudentTarget {
  id: string
  nome?: string | null
  turma?: string | null
  anoLetivo?: string | null
  status?: string | null
  responsaveisNomes?: string[]
}

export interface DispatchSaudacaoResult {
  sentCount: number
  skippedExistingCount: number
  skippedInactive: boolean
  comunicadoIds: string[]
}

export async function loadSaudacaoRuntimeContext(options?: {
  turmaNameById?: Map<string, string>
}): Promise<SaudacaoRuntimeContext> {
  const { data: configData } = await supabaseServer
    .from('configuracoes')
    .select('valor')
    .eq('chave', 'ad_config')
    .maybeSingle()

  const cfgVal = (configData?.valor || {}) as Record<string, any>
  const saudacao = (cfgVal.saudacao || {}) as SaudacaoConfigData
  const notifs = (cfgVal.notificacoes || {}) as Record<string, any>
  const ativa = Boolean(saudacao?.ativa)
  const pushComunicados = notifs.pushComunicados !== false

  let autorNome = 'Ivan Rossi'
  let autorCargo = saudacao.autorCargo || 'Diretor Geral'
  let autorFoto = 'https://github.com/ivanrossi.png'

  const turmaNameById = options?.turmaNameById
    ? new Map(options.turmaNameById)
    : new Map<string, string>()

  if (!ativa) {
    return {
      ativa: false,
      saudacao,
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
      if (!saudacao.autorCargo && masterData.cargo) autorCargo = masterData.cargo
      if (masterData.dados?.foto) autorFoto = masterData.dados.foto
    }
  } catch (e) {
    console.error('[Saudacao] Erro ao buscar perfil master:', e)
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
      console.warn('[Saudacao] Aviso ao carregar nomes de turmas:', e)
    }
  }

  return {
    ativa: true,
    saudacao,
    autorNome,
    autorCargo,
    autorFoto,
    turmaNameById,
    pushComunicados,
  }
}

export async function findStudentIdsWithExistingSaudacao(targetIds?: string[]): Promise<Set<string>> {
  try {
    let { data: rows, error } = await supabaseServer
      .from('comunicados')
      .select('id, dados->alunosIds')
      .contains('dados', { isSaudacao: true })

    if (error) {
      console.warn('[Saudacao] Fallback na consulta contains de saudações:', error.message)
      const fallback = await supabaseServer
        .from('comunicados')
        .select('id, dados->alunosIds')
        .eq('dados->>isSaudacao', 'true')
      rows = fallback.data
      error = fallback.error
    }

    if (error || !rows) {
      if (error) console.error('[Saudacao] Falha ao consultar saudações existentes:', error.message)
      return new Set()
    }
    const allGreeted = extractAlunosIdsWithSaudacaoFromRows(rows)
    if (!targetIds || targetIds.length === 0) return allGreeted

    const wanted = new Set(targetIds.map(cleanSaudacaoStudentId).filter(Boolean))
    const filtered = new Set<string>()
    for (const id of allGreeted) {
      if (wanted.has(id)) filtered.add(id)
    }
    return filtered
  } catch (err) {
    console.warn('[Saudacao] Erro ao verificar saudações existentes:', err)
    return new Set()
  }
}

export async function resolveResponsaveisNomesByAlunoId(
  alunoIds: string[]
): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>()
  const cleanIds = Array.from(new Set(alunoIds.map(cleanSaudacaoStudentId).filter(Boolean)))
  if (cleanIds.length === 0) return result

  try {
    const links: Array<{
      aluno_id: string
      responsavel_id: string
      resp_pedagogico?: boolean | null
      resp_financeiro?: boolean | null
    }> = []

    for (let i = 0; i < cleanIds.length; i += IN_CHUNK) {
      const slice = cleanIds.slice(i, i + IN_CHUNK)
      const { data } = await supabaseServer
        .from('aluno_responsavel')
        .select('aluno_id, responsavel_id, resp_pedagogico, resp_financeiro')
        .in('aluno_id', slice)

      if (data) links.push(...data)
    }

    if (links.length === 0) return result

    const respIds = Array.from(
      new Set(links.map(l => String(l.responsavel_id || '').trim()).filter(Boolean))
    )
    const respNomeMap = new Map<string, string>()

    for (let i = 0; i < respIds.length; i += IN_CHUNK) {
      const slice = respIds.slice(i, i + IN_CHUNK)
      const { data: respRows } = await supabaseServer
        .from('responsaveis')
        .select('id, nome')
        .in('id', slice)

      for (const r of respRows || []) {
        const nome = String(r?.nome || '').trim()
        if (r?.id && nome) {
          respNomeMap.set(String(r.id).trim(), nome)
        }
      }
    }

    // Ordenar vínculos priorizando responsável pedagógico/financeiro primeiro
    const sortedLinks = [...links].sort((a, b) => {
      const score = (l: typeof a) => (l.resp_pedagogico ? 2 : 0) + (l.resp_financeiro ? 1 : 0)
      return score(b) - score(a)
    })

    for (const lnk of sortedLinks) {
      const aid = cleanSaudacaoStudentId(lnk.aluno_id)
      const rid = String(lnk.responsavel_id || '').trim()
      const nome = respNomeMap.get(rid)
      if (!aid || !nome) continue
      const list = result.get(aid) || []
      if (!list.some(n => n.toLowerCase() === nome.toLowerCase())) {
        list.push(nome)
      }
      result.set(aid, list)
    }
  } catch (err) {
    console.warn('[Saudacao] Erro ao resolver responsáveis dos alunos:', err)
  }

  return result
}

function buildSaudacaoComunicadoRow(
  target: SaudacaoStudentTarget,
  respNomes: string[],
  ctx: SaudacaoRuntimeContext,
  nowIso: string,
  seqIndex: number
) {
  const { saudacao, autorNome, autorCargo, autorFoto, turmaNameById } = ctx
  const cleanId = cleanSaudacaoStudentId(target.id)
  const rawTurma = String(target.turma || '').trim()
  const resolvedTurma = (rawTurma && turmaNameById.get(rawTurma)) || rawTurma || 'sua turma'

  const vars = {
    nomeAluno: target.nome || 'Aluno(a)',
    nomeResponsavel: formatResponsaveisLabel(respNomes),
    turma: resolvedTurma,
    anoLetivo: target.anoLetivo || new Date().getFullYear().toString(),
  }

  const msg = applySaudacaoTemplateVars(saudacao.mensagem || '', vars)
  const tituloFinal = applySaudacaoTemplateVars(
    saudacao.titulo || 'Mensagem de Boas-vindas',
    vars
  )
  const anexos = saudacao.imagemUrl
    ? [{ type: 'image', url: saudacao.imagemUrl, nome: 'boas-vindas.jpg' }]
    : []

  const isFixado = saudacao.fixado !== undefined ? Boolean(saudacao.fixado) : true
  const exigeCiencia = Boolean(saudacao.exigeCiencia)
  const permiteResposta = saudacao.permiteResposta !== undefined ? Boolean(saudacao.permiteResposta) : true
  const prioridade = saudacao.prioridade || 'normal'
  const novoId = `COM-${Date.now()}-${seqIndex}-${Math.random().toString(36).slice(2, 6)}`

  return {
    id: novoId,
    titulo: tituloFinal,
    texto: msg,
    autor: autorNome,
    data: nowIso,
    destino: 'selecionados',
    fixado: isFixado,
    dados: {
      autorFoto,
      autorCargo,
      tipo: saudacao.imagemUrl ? 'arquivo' : 'texto',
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
      isSaudacao: true,
    },
  }
}

export async function dispatchSaudacoesForStudents(
  targets: SaudacaoStudentTarget[],
  options?: {
    context?: SaudacaoRuntimeContext
    turmaNameById?: Map<string, string>
    sendPush?: boolean
    skipExistingCheck?: boolean
    senderUserId?: string
  }
): Promise<DispatchSaudacaoResult> {
  if (!targets || targets.length === 0) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: false, comunicadoIds: [] }
  }

  const ctx =
    options?.context ||
    (await loadSaudacaoRuntimeContext({ turmaNameById: options?.turmaNameById }))

  if (!ctx.ativa) {
    return { sentCount: 0, skippedExistingCount: 0, skippedInactive: true, comunicadoIds: [] }
  }

  // Deduplicar alunos elegíveis por ID
  const deduped = new Map<string, SaudacaoStudentTarget>()
  for (const t of targets) {
    const cleanId = cleanSaudacaoStudentId(t?.id)
    if (!cleanId) continue
    if (!isStudentEligibleForSaudacao(t.status)) continue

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
    : await findStudentIdsWithExistingSaudacao(candidateIds)

  const pendingTargets: SaudacaoStudentTarget[] = []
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

  // Buscar responsáveis vinculados no banco para compor {nome_responsavel} quando completo ou ausente
  const dbRespsByAluno = await resolveResponsaveisNomesByAlunoId(pendingTargets.map(t => t.id))

  const nowIso = new Date().toISOString()
  const rowsToInsert = pendingTargets.map((target, idx) => {
    const fromDb = dbRespsByAluno.get(target.id) || []
    const inlineNames = (target.responsaveisNomes || []).filter(Boolean)
    const combinedNames = fromDb.length > 0
      ? Array.from(new Set([...fromDb, ...inlineNames]))
      : inlineNames

    return buildSaudacaoComunicadoRow(target, combinedNames, ctx, nowIso, idx)
  })

  const createdIds: string[] = []
  const createdRows: typeof rowsToInsert = []

  for (let i = 0; i < rowsToInsert.length; i += IN_CHUNK) {
    const slice = rowsToInsert.slice(i, i + IN_CHUNK)
    const { error } = await supabaseServer.from('comunicados').insert(slice)
    if (error) {
      console.error('[Saudacao] Erro ao inserir lote de saudações:', error.message)
    } else {
      for (const r of slice) {
        createdIds.push(r.id)
        createdRows.push(r)
      }
    }
  }

  // Disparo push opcional para alunos e responsáveis que já possuam conta/dispositivo no app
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
        students.map(s => [cleanSaudacaoStudentId(s.aluno_id), s])
      )

      const pushTasks: Array<() => Promise<any>> = []
      for (const row of createdRows) {
        const aid = cleanSaudacaoStudentId(row.dados?.alunosIds?.[0])
        const targetInfo = targetsByAlunoId.get(aid)
        if (!targetInfo || !targetInfo.responsaveis_ids || targetInfo.responsaveis_ids.length === 0) {
          continue
        }

        pushTasks.push(() =>
          sendAgendaPushNotification({
            type: 'comunicados',
            itemId: String(row.id),
            title: `👋 ${row.titulo}`,
            message: `${row.autor} enviou uma mensagem de boas-vindas para ${targetInfo.aluno_nome}. Confira!`,
            targetUserIds: targetInfo.responsaveis_ids,
            targetUrl: `/agenda-digital/${targetInfo.aluno_id}/comunicados?id=${row.id}`,
            senderUserId: options?.senderUserId,
            metadata: {
              aluno_id: targetInfo.aluno_id,
              perfil_destino: 'familiar',
              item_id: String(row.id),
              rota: 'comunicados',
              is_saudacao: true,
              author: row.autor,
              author_cargo: row.dados?.autorCargo,
              author_foto: row.dados?.autorFoto,
            },
          }).catch(err => console.error('[Saudacao Push Error]', err))
        )
      }

      for (let i = 0; i < pushTasks.length; i += PUSH_BATCH_SIZE) {
        await Promise.allSettled(pushTasks.slice(i, i + PUSH_BATCH_SIZE).map(fn => fn()))
      }
    } catch (pushErr: any) {
      console.warn('[Saudacao] Aviso ao despachar push notifications:', pushErr?.message || pushErr)
    }
  }

  return {
    sentCount: createdIds.length,
    skippedExistingCount,
    skippedInactive: false,
    comunicadoIds: createdIds,
  }
}

export async function listPendingSaudacaoStudents(): Promise<{
  saudacaoAtiva: boolean
  totalActive: number
  alreadyGreetedCount: number
  pendingCount: number
  pendingStudents: Array<{
    id: string
    nome: string
    turma: string
    anoLetivo: string
    status: string
  }>
}> {
  const [ctx, existingGreetedSet, allTurmasRes] = await Promise.all([
    loadSaudacaoRuntimeContext(),
    findStudentIdsWithExistingSaudacao(),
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

  const activeStudents: any[] = []
  const PAGE_SIZE = 1000
  let from = 0

  while (true) {
    const { data, error } = await supabaseServer
      .from('alunos')
      .select('id, nome, turma, status, dados')
      .range(from, from + PAGE_SIZE - 1)

    if (error || !data || data.length === 0) break
    for (const s of data) {
      if (isStudentEligibleForSaudacao(s.status)) {
        activeStudents.push(s)
      }
    }
    if (data.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  const pendingStudents: Array<{
    id: string
    nome: string
    turma: string
    anoLetivo: string
    status: string
  }> = []
  let alreadyGreetedCount = 0

  for (const s of activeStudents) {
    const cleanId = cleanSaudacaoStudentId(s.id)
    if (!cleanId) continue
    if (existingGreetedSet.has(cleanId)) {
      alreadyGreetedCount++
    } else {
      const rawTurma = String(s.turma || s.dados?.turma || '').trim()
      const turmaLabel = turmaMap.get(rawTurma) || rawTurma || ''
      const anoLetivo = String(
        s.dados?.anoLetivo || s.dados?.ano_letivo || new Date().getFullYear()
      )
      pendingStudents.push({
        id: cleanId,
        nome: String(s.nome || '').trim() || `Aluno ${cleanId}`,
        turma: turmaLabel,
        anoLetivo,
        status: String(s.status || 'matriculado'),
      })
    }
  }

  return {
    saudacaoAtiva: ctx.ativa,
    totalActive: activeStudents.length,
    alreadyGreetedCount,
    pendingCount: pendingStudents.length,
    pendingStudents,
  }
}

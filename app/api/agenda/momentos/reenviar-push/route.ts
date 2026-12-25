import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getPushPauseStatus, isNotificationExemptFromPause } from '@/lib/server/pushPauseService'
import {
  getColaboradorIds,
  getStudentTargetsForComunicados,
} from '@/lib/server/notificationHelper'
import { formatFriendlyStudentName } from '@/lib/studentNameHelper'
import {
  buildMomentoResendScopeKey,
  canStaffManageMomentoResend,
  computeMomentoResendCooldownSeconds,
  stripDisambiguationYearSuffix,
  type MomentoResendScope,
} from '@/lib/agenda/momentoResendHelpers'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 60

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

function cleanStudentKey(val: any): string {
  return String(val ?? '')
    .replace(/^(?:a_|_ALU)/i, '')
    .trim()
}

function cleanColabKey(val: any): string {
  return String(val ?? '')
    .replace(/^f_?/i, '')
    .trim()
}

function normalizeMomentoParams(rawDados: any) {
  const inner = rawDados?.dados || {}
  const targetClasses = rawDados?.targetClasses || rawDados?.turmas || inner?.targetClasses || inner?.turmas || []
  const targetClassesIds =
    rawDados?.targetClassesIds || rawDados?.turmasIds || inner?.targetClassesIds || inner?.turmasIds || []
  const grupos = rawDados?.grupos || inner?.grupos || rawDados?.targetGrupos || inner?.targetGrupos || []
  const gruposIds = rawDados?.gruposIds || inner?.gruposIds || []
  const funcionariosIds =
    rawDados?.funcionariosIds || rawDados?.colaboradoresIds || inner?.funcionariosIds || inner?.colaboradoresIds || []
  const alunosIds = rawDados?.alunosIds || rawDados?.targetStudents || inner?.alunosIds || inner?.targetStudents || []

  const isTodos =
    Array.isArray(targetClasses) &&
    targetClasses.some((t: any) => {
      if (typeof t !== 'string') return false
      const tl = t.toLowerCase().trim()
      return ['todos', 'toda a escola', 'todas', 'todas as turmas'].includes(tl)
    })

  return {
    turmas: targetClasses,
    targetClasses,
    turmasIds: targetClassesIds,
    targetClassesIds,
    grupos,
    gruposIds,
    alunosIds,
    funcionariosIds,
    colaboradoresIds: funcionariosIds,
    destino: isTodos ? 'todos' : rawDados?.destino || inner?.destino || 'selecionados',
  }
}

export async function POST(request: Request) {
  const { user, dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !user) return errorResponse!

  try {
    const body = await request.json().catch(() => ({}))
    const momentoId = String(body?.momentoId || '').trim()
    const scope = String(body?.scope || '').trim() as MomentoResendScope

    if (!momentoId) {
      return NextResponse.json({ error: 'ID do momento é obrigatório.' }, { status: 400 })
    }
    if (scope !== 'all' && scope !== 'group' && scope !== 'member') {
      return NextResponse.json({ error: 'Escopo de reenvio inválido.' }, { status: 400 })
    }

    const adminClient = getAdminClient()
    const { data: row, error: fetchErr } = await adminClient
      .from('momentos')
      .select('id, dados, created_at')
      .eq('id', momentoId)
      .maybeSingle()

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 })
    }
    if (!row) {
      return NextResponse.json({ error: 'Momento não encontrado.' }, { status: 404 })
    }

    const dados = parseDadosSafe(row.dados)

    if (!canStaffManageMomentoResend({ user, dbUser, perfil, cargo, momentoDados: dados })) {
      return NextResponse.json(
        {
          error:
            'Acesso negado: apenas o autor da publicação ou a coordenação/direção podem reenviar notificações deste Momento.',
        },
        { status: 403 }
      )
    }

    // Verificar se pushMomentos está ativo nas configurações globais
    try {
      const { data: configRow } = await adminClient
        .from('configuracoes')
        .select('valor')
        .eq('chave', 'ad_config')
        .maybeSingle()
      if (configRow?.valor?.notificacoes?.pushMomentos === false) {
        return NextResponse.json(
          {
            ok: false,
            disabledByConfig: true,
            error: 'As notificações push para Momentos estão desativadas nas configurações da Agenda Digital.',
          },
          { status: 400 }
        )
      }
    } catch (cfgErr) {
      console.warn('[Momentos Reenviar Push] Aviso ao consultar ad_config:', cfgErr)
    }

    const groupPayload = body?.group && typeof body.group === 'object' ? body.group : null
    const memberPayload = body?.member && typeof body.member === 'object' ? body.member : null

    if (scope === 'group' && !groupPayload?.name && !groupPayload?.id) {
      return NextResponse.json({ error: 'Informe a turma ou grupo para reenviar.' }, { status: 400 })
    }
    if (scope === 'member' && !memberPayload?.id) {
      return NextResponse.json({ error: 'Informe o aluno ou colaborador para reenviar.' }, { status: 400 })
    }

    const scopeKey = buildMomentoResendScopeKey({
      scope,
      groupId: groupPayload?.id ? String(groupPayload.id) : undefined,
      groupName: groupPayload?.name ? String(groupPayload.name) : undefined,
      memberKind: memberPayload?.kind === 'colaborador' ? 'colaborador' : 'aluno',
      memberId: memberPayload?.id ? String(memberPayload.id) : undefined,
    })

    const prevHistory: any[] = Array.isArray(dados?.push_reenvios_historico) ? dados.push_reenvios_historico : []
    const waitSec = computeMomentoResendCooldownSeconds(prevHistory, scopeKey)
    if (waitSec > 0) {
      return NextResponse.json(
        {
          error: `Uma notificação para este destino acabou de ser enviada. Aguarde ${waitSec}s antes de reenviar novamente.`,
          cooldownSeconds: waitSec,
        },
        { status: 429 }
      )
    }

    // Resolver todos os destinatários autorizados do momento no servidor
    const momentoParams = normalizeMomentoParams(dados)
    const momentoTargets = await getStudentTargetsForComunicados(momentoParams)

    const allowedStudentsByCleanId = new Map<
      string,
      { aluno_id: string; aluno_nome: string; responsaveis_ids: string[] }
    >()
    momentoTargets.students.forEach(s => {
      const clean = cleanStudentKey(s.aluno_id)
      if (clean) allowedStudentsByCleanId.set(clean, s)
      allowedStudentsByCleanId.set(String(s.aluno_id).trim(), s)
    })

    const allowedColabSet = new Set(momentoTargets.directColaboradores.map(id => String(id).trim()).filter(Boolean))

    let targetStudents: { aluno_id: string; aluno_nome: string; responsaveis_ids: string[] }[] = []
    let targetColabIds: string[] = []
    let targetLabel = 'todos os destinatários'

    if (scope === 'all') {
      targetStudents = momentoTargets.students
      targetColabIds = Array.from(allowedColabSet)
      targetLabel = 'todos os destinatários'
    } else if (scope === 'group' && groupPayload) {
      const gId = groupPayload.id ? String(groupPayload.id).trim() : ''
      const gNameRaw = String(groupPayload.name || '').trim()
      const gNameClean = stripDisambiguationYearSuffix(gNameRaw)
      const gKind = String(groupPayload.kind || 'turma')
      const clientMemberIds: string[] = Array.isArray(groupPayload.memberIds)
        ? groupPayload.memberIds.map((x: any) => String(x || '').trim()).filter(Boolean)
        : []

      targetLabel = gNameRaw || gNameClean || 'grupo selecionado'

      if (gKind === 'equipe' || gKind === 'colaboradores') {
        if (gKind === 'colaboradores' || !gId) {
          const cleanMIds = clientMemberIds.map(cleanColabKey).filter(Boolean)
          const resolvedColabs = cleanMIds.length > 0 ? await getColaboradorIds(cleanMIds) : []
          targetColabIds = resolvedColabs.filter(id => allowedColabSet.has(id))
          if (targetColabIds.length === 0 && resolvedColabs.length > 0 && momentoParams.destino === 'todos') {
            targetColabIds = resolvedColabs
          }
        } else {
          const grpTargets = await getStudentTargetsForComunicados({
            gruposIds: [gId],
            grupos: gNameClean ? [gNameClean] : [],
          })
          targetColabIds = grpTargets.directColaboradores.filter(
            id => allowedColabSet.size === 0 || allowedColabSet.has(id) || momentoParams.destino === 'todos'
          )
          if (targetColabIds.length === 0 && clientMemberIds.length > 0) {
            const resolvedColabs = await getColaboradorIds(clientMemberIds.map(cleanColabKey))
            targetColabIds = resolvedColabs.filter(id => allowedColabSet.size === 0 || allowedColabSet.has(id))
          }
        }
      } else if (gKind === 'alunos') {
        const wantedIds = new Set(clientMemberIds.map(cleanStudentKey).filter(Boolean))
        targetStudents = momentoTargets.students.filter(s => wantedIds.has(cleanStudentKey(s.aluno_id)))
      } else {
        // Turma ou Grupo de Alunos
        const grpTargets = await getStudentTargetsForComunicados({
          turmasIds: gKind === 'turma' && gId ? [gId] : [],
          turmas: gKind === 'turma' && !gId && gNameClean ? [gNameClean] : [],
          gruposIds: gKind === 'grupo' && gId ? [gId] : [],
          grupos: gKind === 'grupo' && !gId && gNameClean ? [gNameClean] : [],
        })

        const clientMemberSet =
          clientMemberIds.length > 0
            ? new Set(clientMemberIds.map(cleanStudentKey).filter(Boolean))
            : null

        const seenSIds = new Set<string>()
        grpTargets.students.forEach(gs => {
          const clean = cleanStudentKey(gs.aluno_id)
          if (seenSIds.has(clean)) return
          const allowed = allowedStudentsByCleanId.get(clean)
          if (!allowed) return
          if (clientMemberSet && !clientMemberSet.has(clean)) return
          seenSIds.add(clean)
          targetStudents.push(allowed)
        })

        // Fallback caso a turma não tenha sido resolvida via ID, mas seus alunos estejam explicitamente autorizados no momento
        if (targetStudents.length === 0 && clientMemberSet && clientMemberSet.size > 0) {
          momentoTargets.students.forEach(ms => {
            const clean = cleanStudentKey(ms.aluno_id)
            if (clientMemberSet.has(clean) && !seenSIds.has(clean)) {
              seenSIds.add(clean)
              targetStudents.push(ms)
            }
          })
        }
      }
    } else if (scope === 'member' && memberPayload) {
      const mKind = memberPayload.kind === 'colaborador' ? 'colaborador' : 'aluno'
      const rawMId = String(memberPayload.id || '').trim()
      targetLabel = String(memberPayload.name || '').trim() || (mKind === 'colaborador' ? 'colaborador' : 'aluno')

      if (mKind === 'colaborador') {
        const cleanCId = cleanColabKey(rawMId)
        const resolvedIds = await getColaboradorIds([cleanCId])
        const matchedIds = resolvedIds.filter(id => allowedColabSet.has(id))
        if (matchedIds.length > 0) {
          targetColabIds = matchedIds
        } else if (allowedColabSet.has(cleanCId)) {
          targetColabIds = [cleanCId]
        } else if (momentoParams.destino === 'todos' && resolvedIds.length > 0) {
          targetColabIds = resolvedIds
        }
      } else {
        const cleanAId = cleanStudentKey(rawMId)
        const allowed = allowedStudentsByCleanId.get(cleanAId) || allowedStudentsByCleanId.get(rawMId)
        if (allowed) {
          targetStudents = [allowed]
        }
      }
    }

    const eligibleStudents = targetStudents.filter(s => Array.isArray(s.responsaveis_ids) && s.responsaveis_ids.length > 0)
    const skippedNoGuardianCount = targetStudents.length - eligibleStudents.length

    if (eligibleStudents.length === 0 && targetColabIds.length === 0) {
      const msg =
        skippedNoGuardianCount > 0
          ? 'Os alunos selecionados não possuem responsável vinculado para receber notificações push.'
          : scope === 'member'
            ? 'Destinatário não encontrado ou sem vínculo elegível neste momento.'
            : `Nenhum destinatário elegível encontrado para ${targetLabel}.`
      return NextResponse.json({ ok: false, noTargets: true, error: msg }, { status: 400 })
    }

    // Checar pausa global antecipadamente
    const pauseStatus = await getPushPauseStatus()
    if (pauseStatus.paused) {
      const hasAnyExemptStudent = eligibleStudents.some(
        s =>
          isNotificationExemptFromPause(pauseStatus, {
            alunoId: s.aluno_id,
            targetUserIds: s.responsaveis_ids,
          }).exempt
      )
      const hasAnyExemptColab =
        targetColabIds.length > 0 &&
        isNotificationExemptFromPause(pauseStatus, { targetUserIds: targetColabIds }).exempt

      if (!hasAnyExemptStudent && !hasAnyExemptColab) {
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
    }

    const resendBatchId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const senderDisplayName = (
      dbUser?.nome ||
      user.user_metadata?.nome ||
      user.user_metadata?.name ||
      dados?.author ||
      dados?.autor ||
      'Equipe Escolar'
    ).trim()
    const autorMomento = (dados?.author || dados?.autor || senderDisplayName).trim()
    const authorId = dados?.authorId || user.id
    const authorCargo = dados?.authorCargo || user.user_metadata?.cargo || 'Professor(a)'
    const authorFoto = dados?.authorFoto || user.user_metadata?.foto || null

    const pushTasks: Array<{ kind: 'student' | 'colab'; weight: number; run: () => Promise<any> }> = []

    const isIndividualTone = eligibleStudents.length <= 5 || scope === 'member'
    for (const student of eligibleStudents) {
      const nomeAluno = formatFriendlyStudentName(student.aluno_nome)
      const familyTargetUrl = `/agenda-digital/${encodeURIComponent(student.aluno_id)}/momentos?id=${encodeURIComponent(momentoId)}`
      const bodyMsg = isIndividualTone
        ? `Um novo conteúdo para ${student.aluno_nome || nomeAluno} foi compartilhado. Confira!`
        : `Confira as fotos e atividades da turma de ${nomeAluno} que foram compartilhadas!`

      pushTasks.push({
        kind: 'student',
        weight: 1,
        run: () =>
          sendAgendaPushNotification({
            type: 'momentos',
            itemId: `${momentoId}-resend-${resendBatchId}`,
            collapseId: `mom_${momentoId}_${resendBatchId}`,
            title: '📸 Novo Momento Compartilhado!',
            message: bodyMsg,
            targetUserIds: student.responsaveis_ids,
            targetUrl: familyTargetUrl,
            senderUserId: user.id,
            metadata: {
              aluno_id: String(student.aluno_id),
              aluno_nome: nomeAluno,
              perfil_destino: 'familia',
              item_id: String(momentoId),
              momento_id: String(momentoId),
              rota: 'momentos',
              targetUrl: familyTargetUrl,
              is_resend: true,
              resend_scope: scope,
              resend_batch_id: resendBatchId,
              resend_by: user.id,
              resend_by_name: senderDisplayName,
              author: autorMomento,
              author_id: authorId,
              author_cargo: authorCargo,
              author_foto: authorFoto,
            },
          }),
      })
    }

    if (targetColabIds.length > 0) {
      const colabTargetUrl = `/agenda-digital/colaborador/momentos?id=${encodeURIComponent(momentoId)}`
      const colabMsg = autorMomento
        ? `${autorMomento} compartilhou um conteúdo com você. Confira!`
        : `Um conteúdo foi compartilhado com você. Confira!`

      pushTasks.push({
        kind: 'colab',
        weight: scope === 'member' ? 1 : Math.max(1, targetColabIds.length > 0 ? 1 : 0),
        run: () =>
          sendAgendaPushNotification({
            type: 'momentos',
            itemId: `${momentoId}-resend-${resendBatchId}`,
            collapseId: `mom_${momentoId}_${resendBatchId}`,
            title: '📸 Novo Momento Compartilhado!',
            message: colabMsg,
            targetUserIds: targetColabIds,
            targetUrl: colabTargetUrl,
            senderUserId: user.id,
            metadata: {
              perfil_destino: 'colaborador',
              item_id: String(momentoId),
              momento_id: String(momentoId),
              rota: 'momentos',
              targetUrl: colabTargetUrl,
              is_resend: true,
              resend_scope: scope,
              resend_batch_id: resendBatchId,
              resend_by: user.id,
              resend_by_name: senderDisplayName,
              author: autorMomento,
              author_id: authorId,
              author_cargo: authorCargo,
              author_foto: authorFoto,
            },
          }),
      })
    }

    const BATCH_SIZE = 35
    const outcomes: Array<{ kind: 'student' | 'colab'; weight: number; res: any }> = []
    for (let i = 0; i < pushTasks.length; i += BATCH_SIZE) {
      const slice = pushTasks.slice(i, i + BATCH_SIZE)
      const batchRes = await Promise.allSettled(slice.map(t => t.run()))
      batchRes.forEach((r, idx) => {
        outcomes.push({
          kind: slice[idx].kind,
          weight: slice[idx].weight,
          res: r.status === 'fulfilled' ? r.value : { success: false, error: r.reason?.message || 'Erro' },
        })
      })
    }

    let sentStudents = 0
    let sentColabs = 0
    let noSubscribersCount = 0
    let pausedCount = 0
    let disabledCount = 0
    let failedCount = 0

    for (const { kind, weight, res } of outcomes) {
      if (res?.skipped) {
        if (res.reason === 'notifications_paused') pausedCount += weight
        else if (res.reason === 'disabled_by_admin_config') disabledCount += weight
        else noSubscribersCount += weight
      } else if (res?.success) {
        if (kind === 'student') sentStudents += weight
        else sentColabs += weight
      } else if (res?.noSubscribers) {
        noSubscribersCount += weight
      } else {
        failedCount += weight
      }
    }

    const totalSent = sentStudents + sentColabs

    if (totalSent === 0 && pausedCount > 0) {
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

    if (totalSent === 0 && disabledCount > 0) {
      return NextResponse.json(
        {
          ok: false,
          disabledByConfig: true,
          error: 'O envio de notificações push para Momentos está desativado nas configurações.',
        },
        { status: 400 }
      )
    }

    if (totalSent === 0 && failedCount > 0 && noSubscribersCount === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Não foi possível entregar a notificação via OneSignal. Verifique a configuração e tente novamente.',
        },
        { status: 502 }
      )
    }

    const historyEntry = {
      id: `MOM-RESEND-${resendBatchId}`,
      sentAt: new Date().toISOString(),
      sentById: user.id,
      sentByName: senderDisplayName,
      scope,
      scopeKey,
      targetLabel,
      sentStudents,
      sentColabs,
      noSubscribersCount,
      failedCount,
    }

    const nextHistory = [historyEntry, ...prevHistory].slice(0, 20)
    const { error: updateErr } = await adminClient
      .from('momentos')
      .update({
        dados: {
          ...dados,
          push_reenvios_historico: nextHistory,
        },
      })
      .eq('id', momentoId)

    if (updateErr) {
      console.warn('[Momentos Reenviar Push] Falha ao gravar histórico:', updateErr.message)
    }

    let message = ''
    if (totalSent > 0) {
      const parts: string[] = []
      if (sentStudents > 0) parts.push(`${sentStudents} aluno${sentStudents !== 1 ? 's' : ''}`)
      if (sentColabs > 0) parts.push(`equipe/colaborador`)
      message = `Notificação reenviada para ${parts.join(' e ')}!`
      if (noSubscribersCount > 0) {
        message += ` (${noSubscribersCount} sem aparelho inscrito para push)`
      }
      if (skippedNoGuardianCount > 0) {
        message += ` • ${skippedNoGuardianCount} sem responsável vinculado`
      }
    } else {
      message = `Nenhum destinatário em "${targetLabel}" possui aparelho inscrito para notificações push no momento.`
    }

    return NextResponse.json({
      ok: true,
      sent: totalSent,
      sentStudents,
      sentColabs,
      noSubscribersCount,
      skippedNoGuardianCount,
      noSubscribersOnly: totalSent === 0 && noSubscribersCount > 0,
      message,
    })
  } catch (err: any) {
    console.error('[POST /api/agenda/momentos/reenviar-push] Erro:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao reenviar notificação.' },
      { status: 500 }
    )
  }
}

import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { sendAgendaPushNotification } from '@/lib/server/agendaNotifications'
import { getPushPauseStatus, isNotificationExemptFromPause } from '@/lib/server/pushPauseService'
import { formatFriendlyStudentName } from '@/lib/studentNameHelper'
import {
  enviarEmailAvisoOcorrencia,
  getSmtpConfig,
  isEmailMockMode,
} from '@/lib/server/emailService'
import { isNonDeliverableTestEmail, isValidEmailSyntax } from '@/lib/utils/emailValidation'
import {
  notifyOcorrenciaToColaboradores,
  resolveAlunoRecordForOcorrencia,
  resolveOcorrenciaFamilyRecipients,
  resolveOcorrenciasCollaboratorTargets,
} from '@/lib/server/ocorrenciasPushHelper'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 30

type ResendAudience = 'familia' | 'colaboradores' | 'ambos'
type DeliveryChannel = 'push' | 'email' | 'push_and_email_fallback'

const VALID_AUDIENCES = new Set<ResendAudience>(['familia', 'colaboradores', 'ambos'])
const VALID_CHANNELS = new Set<DeliveryChannel>(['push', 'email', 'push_and_email_fallback'])
const RESEND_COOLDOWN_MS = 20_000
const MAX_CUSTOM_MESSAGE_LEN = 160

const AUDIENCE_LABELS: Record<ResendAudience, string> = {
  familia: 'Responsáveis do Aluno',
  colaboradores: 'Equipe Escolar Configurada',
  ambos: 'Responsáveis e Equipe Escolar',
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

function computeCooldownSeconds(history: any[], audience: ResendAudience): number {
  const lastMatch = (history || []).find((h: any) => h?.audience === audience)
  if (!lastMatch?.sentAt) return 0
  const elapsed = Date.now() - new Date(lastMatch.sentAt).getTime()
  if (isNaN(elapsed) || elapsed < 0 || elapsed >= RESEND_COOLDOWN_MS) return 0
  return Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000)
}

async function resolveOcorrenciaContext(ocId: string) {
  const supabaseService = getAdminClient()
  const { data: oc, error } = await supabaseService
    .from('ocorrencias')
    .select('*')
    .eq('id', ocId)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }
  if (!oc) {
    return null
  }

  const dados = parseDadosSafe(oc.dados)
  const cleanAlunoId = String(oc.aluno_id || dados.alunoId || dados.aluno_id || '')
    .replace(/^(?:a_|_ALU)/i, '')
    .trim()

  let alunoNome = String(dados.alunoNome || '').trim()
  let turmaRef = String(dados.turmaNome || dados.turma || dados.turma_id || '').trim()

  const alunoInfo = cleanAlunoId
    ? await resolveAlunoRecordForOcorrencia(cleanAlunoId, supabaseService)
    : { alunoRow: null, alunoNome: '', turmaRef: '', alunoAtivo: false, alunoStatus: 'não vinculado' }

  if (!alunoNome && alunoInfo.alunoNome) alunoNome = alunoInfo.alunoNome
  if (!turmaRef && alunoInfo.turmaRef) turmaRef = alunoInfo.turmaRef

  let turmaNome = String(dados.turmaNome || '').trim()
  if (!turmaNome && turmaRef) {
    const safeTurmaRef = turmaRef.replace(/"/g, '').trim()
    const { data: turmaRow } = await supabaseService
      .from('turmas')
      .select('id, nome')
      .or(`id.eq."${safeTurmaRef}",nome.eq."${safeTurmaRef}"`)
      .limit(1)
      .maybeSingle()
    turmaNome = turmaRow?.nome ? String(turmaRow.nome).trim() : turmaRef
  }

  const pushHistorico: any[] = Array.isArray(dados.push_historico) ? dados.push_historico : []

  return {
    supabaseService,
    oc,
    dados,
    cleanAlunoId,
    alunoNome: alunoNome || 'o aluno',
    friendlyAlunoNome: formatFriendlyStudentName(alunoNome) || 'o aluno',
    alunoAtivo: alunoInfo.alunoAtivo,
    alunoStatus: alunoInfo.alunoStatus,
    turmaNome: turmaNome || '',
    isCienciaConfirmada: Boolean(dados.ciencia_responsavel),
    pushHistorico,
  }
}

async function getPushOcorrenciasGlobalEnabled(supabaseService: any): Promise<boolean> {
  try {
    const { data: configRow } = await supabaseService
      .from('configuracoes')
      .select('valor')
      .eq('chave', 'ad_config')
      .maybeSingle()
    return configRow?.valor?.notificacoes?.pushOcorrencias !== false
  } catch {
    return true
  }
}

/**
 * GET /api/ocorrencias/reenviar-push?id=<ocorrenciaId>
 * Retorna diagnóstico de destinatários, aparelhos inscritos no OneSignal, status global e histórico de envios.
 */
export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const id = String(searchParams.get('id') || '').trim()
    if (!id) {
      return NextResponse.json({ error: 'ID da ocorrência é obrigatório.' }, { status: 400 })
    }

    const ctx = await resolveOcorrenciaContext(id)
    if (!ctx) {
      return NextResponse.json({ error: 'Ocorrência não encontrada.' }, { status: 404 })
    }

    const [family, colabs, pauseStatus, pushOcorrenciasEnabled, smtpCfg] = await Promise.all([
      resolveOcorrenciaFamilyRecipients(ctx.cleanAlunoId),
      resolveOcorrenciasCollaboratorTargets(),
      getPushPauseStatus(),
      getPushOcorrenciasGlobalEnabled(ctx.supabaseService),
      getSmtpConfig().catch(() => null),
    ])

    const exemption = pauseStatus.paused
      ? isNotificationExemptFromPause(pauseStatus, {
          alunoId: ctx.cleanAlunoId,
          targetUserIds: family.pushTargets,
        })
      : { exempt: false, matchedTargetIds: [] }

    const activeDeviceGuardians = family.guardians.filter(g => g.hasActiveDevice).length
    const totalFamilyDevices = family.guardians.reduce((acc, g) => acc + g.deviceCount, 0)
    const guardiansWithEmail = family.guardians.filter(
      g => g.email && isValidEmailSyntax(g.email) && !isNonDeliverableTestEmail(g.email)
    )
    const guardiansWithoutDeviceWithEmail = guardiansWithEmail.filter(g => !g.hasActiveDevice)

    const colabUsersDiagnostic = colabs.effectiveUsers.map(u => {
      const devices = colabs.deviceBreakdown[u.nome] || []
      return {
        id: u.id,
        nome: u.nome,
        cargo: u.cargo || u.perfil || 'Colaborador',
        hasActiveDevice: devices.length > 0,
        devices,
      }
    })

    return NextResponse.json({
      ok: true,
      ocorrencia: {
        id: String(ctx.oc.id),
        alunoId: ctx.cleanAlunoId,
        alunoNome: ctx.alunoNome,
        friendlyAlunoNome: ctx.friendlyAlunoNome,
        alunoAtivo: ctx.alunoAtivo,
        alunoStatus: ctx.alunoStatus,
        turmaNome: ctx.turmaNome,
        data: ctx.oc.data || '',
        ciencia_responsavel: ctx.isCienciaConfirmada,
        responsavel: String(ctx.dados.responsavel || ''),
        responsavel_ciencia: ctx.dados.responsavel_ciencia || null,
        data_ciencia: ctx.dados.data_ciencia || null,
      },
      family: {
        guardians: family.guardians.map(g => ({
          id: g.id,
          nome: g.nome,
          parentesco: g.parentesco,
          email: g.email,
          hasValidEmail: Boolean(
            g.email && isValidEmailSyntax(g.email) && !isNonDeliverableTestEmail(g.email)
          ),
          respPedagogico: g.respPedagogico,
          respFinanceiro: g.respFinanceiro,
          hasActiveDevice: g.hasActiveDevice,
          deviceCount: g.deviceCount,
          devices: g.devices,
        })),
        totalGuardians: family.guardians.length,
        activeDeviceGuardians,
        totalActiveDevices: totalFamilyDevices,
        emailFallbackEligibleCount: guardiansWithoutDeviceWithEmail.length,
        guardiansWithEmailCount: guardiansWithEmail.length,
        hasTargets: family.pushTargets.length > 0,
      },
      colaboradores: {
        enabled: colabs.config.enabled,
        totalSelected: colabs.effectiveUsers.length,
        activeDevicesUsers: colabUsersDiagnostic.filter(u => u.hasActiveDevice).length,
        totalActiveDevices: colabs.targetSubscriptionIds.length,
        users: colabUsersDiagnostic,
      },
      globalConfig: {
        pushOcorrenciasEnabled,
        emailConfigured: Boolean(smtpCfg) || isEmailMockMode(),
        paused: pauseStatus.paused,
        pauseReason: pauseStatus.pauseReason || null,
        isStudentExemptFromPause: exemption.exempt,
      },
      push_historico: ctx.pushHistorico,
      cooldownSeconds: {
        familia: computeCooldownSeconds(ctx.pushHistorico, 'familia'),
        colaboradores: computeCooldownSeconds(ctx.pushHistorico, 'colaboradores'),
        ambos: computeCooldownSeconds(ctx.pushHistorico, 'ambos'),
      },
    })
  } catch (err: any) {
    console.error('[GET /api/ocorrencias/reenviar-push] Erro:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao consultar dados para reenvio de notificação.' },
      { status: 500 }
    )
  }
}

/**
 * POST /api/ocorrencias/reenviar-push
 * Dispara reenvio explícito de notificação push de uma ocorrência para Responsáveis, Colaboradores ou Ambos,
 * ignorando deduplicação anterior e gravando histórico auditável em `ocorrencias.dados.push_historico`.
 */
export async function POST(request: Request) {
  const { user, dbUser, perfil, cargo, errorResponse } = await requireStaff(request)
  if (errorResponse || !user || !dbUser) {
    return errorResponse || NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const id = typeof body?.id === 'string' ? body.id.trim() : ''
    const rawAudience = typeof body?.audience === 'string' ? (body.audience.trim() as ResendAudience) : 'familia'
    const audience: ResendAudience = VALID_AUDIENCES.has(rawAudience) ? rawAudience : 'familia'
    const rawChannel = typeof body?.deliveryChannel === 'string' ? (body.deliveryChannel.trim() as DeliveryChannel) : 'push'
    const deliveryChannel: DeliveryChannel = VALID_CHANNELS.has(rawChannel) ? rawChannel : 'push'
    const emailOnlyWithoutDevice = body?.emailOnlyWithoutDevice !== false

    const rawCustomMessage = typeof body?.customMessage === 'string' ? body.customMessage : ''
    const customMessage = rawCustomMessage
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_CUSTOM_MESSAGE_LEN)

    const selectedResponsavelIds: string[] | undefined = Array.isArray(body?.selectedResponsavelIds)
      ? body.selectedResponsavelIds.map((v: any) => String(v || '').trim()).filter(Boolean)
      : undefined

    if (!id) {
      return NextResponse.json({ error: 'ID da ocorrência é obrigatório.' }, { status: 400 })
    }

    const ctx = await resolveOcorrenciaContext(id)
    if (!ctx) {
      return NextResponse.json({ error: 'Ocorrência não encontrada.' }, { status: 404 })
    }

    if (!ctx.alunoAtivo) {
      return NextResponse.json(
        {
          ok: false,
          inactiveStudent: true,
          error: `Envio bloqueado: o aluno "${ctx.alunoNome}" está com status "${ctx.alunoStatus}". Notificações push e e-mails de ocorrências são enviados apenas para alunos ativos.`,
        },
        { status: 400 }
      )
    }

    const waitSec = computeCooldownSeconds(ctx.pushHistorico, audience)
    if (waitSec > 0) {
      return NextResponse.json(
        {
          error: `Uma notificação para "${AUDIENCE_LABELS[audience]}" acabou de ser reenviada. Aguarde ${waitSec}s antes de reenviar novamente.`,
          cooldownRemaining: waitSec,
        },
        { status: 429 }
      )
    }

    const pushOcorrenciasEnabled = await getPushOcorrenciasGlobalEnabled(ctx.supabaseService)
    if (!pushOcorrenciasEnabled && deliveryChannel !== 'email') {
      return NextResponse.json(
        {
          ok: false,
          disabledByConfig: true,
          error: 'As notificações push para ocorrências estão desativadas nas configurações da Agenda Digital.',
        },
        { status: 400 }
      )
    }

    const senderDisplayName =
      dbUser.nome ||
      user.user_metadata?.nome ||
      user.user_metadata?.name ||
      (user.email ? user.email.split('@')[0] : 'Equipe Escolar')
    const senderCargo = cargo || perfil || dbUser.cargo || dbUser.perfil || 'Equipe Escolar'
    const senderFoto = dbUser.dados?.foto || dbUser.dados?.avatar || user.user_metadata?.foto || null
    const senderId = String(dbUser.id || user.id)

    const resendBatchId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const ocId = String(ctx.oc.id)
    const cleanAlunoId = ctx.cleanAlunoId
    const appBaseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://impacto-edu.net').replace(/\/$/, '')
    const ocorrenciaUrl = `${appBaseUrl}/agenda-digital/${encodeURIComponent(cleanAlunoId)}/ocorrencias?id=${encodeURIComponent(ocId)}`

    let familyRes: any = null
    let familyGuardianNames: string[] = []
    let familyActiveDevices = 0
    let colabRes: any = null
    let emailSentCount = 0
    let emailFailedCount = 0
    let emailSkippedNoEmail = 0
    let emailRecipientsSent: string[] = []
    let emailSimulated = false

    const shouldSendFamily = audience === 'familia' || audience === 'ambos'
    const shouldSendColab = audience === 'colaboradores' || audience === 'ambos'
    const shouldTryPushForFamily = shouldSendFamily && deliveryChannel !== 'email'
    const shouldTryEmailForFamily = shouldSendFamily && (deliveryChannel === 'email' || deliveryChannel === 'push_and_email_fallback')

    if (shouldSendFamily) {
      if (!cleanAlunoId) {
        if (audience === 'familia') {
          return NextResponse.json(
            { ok: false, noTargets: true, error: 'Esta ocorrência não possui aluno vinculado para envio aos responsáveis.' },
            { status: 400 }
          )
        }
      } else {
        const family = await resolveOcorrenciaFamilyRecipients(cleanAlunoId, selectedResponsavelIds)
        const selectedSet =
          selectedResponsavelIds && selectedResponsavelIds.length > 0
            ? new Set(selectedResponsavelIds)
            : null
        const targetGuardians = selectedSet
          ? family.guardians.filter(g => selectedSet.has(g.id))
          : family.guardians

        familyGuardianNames = targetGuardians.map(g => g.nome)
        familyActiveDevices = targetGuardians.reduce((acc, g) => acc + g.deviceCount, 0)

        if (shouldTryPushForFamily) {
          if (family.pushTargets.length === 0) {
            if (audience === 'familia' && !shouldTryEmailForFamily) {
              return NextResponse.json(
                {
                  ok: false,
                  noTargets: true,
                  error:
                    selectedResponsavelIds && selectedResponsavelIds.length > 0
                      ? 'Nenhum dos responsáveis selecionados foi encontrado para este aluno.'
                      : 'Nenhum responsável vinculado encontrado para este aluno.',
                },
                { status: 400 }
              )
            }
          } else {
            const familyTitle = ctx.isCienciaConfirmada
              ? '🔔 Reenvio: Aviso de Ocorrência'
              : '🔔 Lembrete: Ocorrência Aguardando Ciência'

            const familyMessage = customMessage
              ? `${ctx.friendlyAlunoNome}: ${customMessage}`
              : ctx.isCienciaConfirmada
                ? `Lembrete: confira o registro de ocorrência de ${ctx.friendlyAlunoNome} na Agenda Digital. Toque para conferir.`
                : `Lembrete: há uma ocorrência de ${ctx.friendlyAlunoNome} aguardando sua ciência. Toque para conferir.`

            familyRes = await sendAgendaPushNotification({
              type: 'ocorrencias',
              itemId: `OC_RESEND_${ocId}_${resendBatchId}`,
              collapseId: `oc_rem_${ocId}_${resendBatchId}`,
              senderUserId: user.id,
              title: familyTitle,
              message: familyMessage,
              targetUserIds: family.pushTargets,
              targetSubscriptionIds:
                family.targetSubscriptionIds.length > 0 ? family.targetSubscriptionIds : undefined,
              targetUrl: `/agenda-digital/${encodeURIComponent(cleanAlunoId)}/ocorrencias?id=${encodeURIComponent(ocId)}`,
              metadata: {
                aluno_id: cleanAlunoId,
                aluno_nome: ctx.friendlyAlunoNome,
                perfil_destino: 'familiar',
                item_id: ocId,
                ocorrencia_id: ocId,
                rota: 'ocorrencias',
                is_reminder: true,
                reminder_batch_id: resendBatchId,
                reminder_audience: audience,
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
          }
        }

        if (shouldTryEmailForFamily) {
          const fallbackTriggeredByNoSub = Boolean(familyRes?.noSubscribers)
          const emailCandidates = targetGuardians.filter(g => {
            if (deliveryChannel === 'push_and_email_fallback') {
              return !g.hasActiveDevice || fallbackTriggeredByNoSub
            }
            return emailOnlyWithoutDevice ? !g.hasActiveDevice : true
          })

          const seenEmails = new Set<string>()
          const smtpCfg = await getSmtpConfig().catch(() => null)

          if (emailCandidates.length > 0 && !smtpCfg && !isEmailMockMode() && deliveryChannel === 'email') {
            return NextResponse.json(
              { ok: false, smtpNotConfigured: true, error: 'Serviço de e-mail SMTP não configurado no sistema.' },
              { status: 400 }
            )
          }

          for (const g of emailCandidates) {
            const cleanMail = (g.email || '').trim().toLowerCase()
            if (!cleanMail || !isValidEmailSyntax(cleanMail) || isNonDeliverableTestEmail(cleanMail)) {
              emailSkippedNoEmail++
              continue
            }
            if (seenEmails.has(cleanMail)) continue
            seenEmails.add(cleanMail)

            const mailRes = await enviarEmailAvisoOcorrencia({
              destinatario: cleanMail,
              nomeDestinatario: g.nome,
              alunoNome: ctx.alunoNome,
              friendlyAlunoNome: ctx.friendlyAlunoNome,
              turmaNome: ctx.turmaNome || undefined,
              pendingCount: 1,
              latestData: ctx.oc.data || undefined,
              ocorrenciaUrl,
              customMessage: customMessage || undefined,
              smtpConfigOverride: smtpCfg,
              useFreshConnection: true,
              failFastOnRateLimit: true,
            })

            if (mailRes.success) {
              emailSentCount++
              emailRecipientsSent.push(cleanMail)
              if (mailRes.simulated) emailSimulated = true
            } else {
              emailFailedCount++
            }
          }

          if (deliveryChannel === 'email' && emailSentCount === 0 && emailFailedCount === 0) {
            return NextResponse.json(
              {
                ok: false,
                noTargets: true,
                error:
                  emailCandidates.length === 0
                    ? 'Todos os responsáveis selecionados já possuem celular com push ativo.'
                    : 'Os responsáveis sem celular ativo não possuem um e-mail válido cadastrado.',
              },
              { status: 400 }
            )
          }
        }
      }
    }

    if (shouldSendColab) {
      colabRes = await notifyOcorrenciaToColaboradores({
        action: 'reenvio',
        ocorrenciaId: ocId,
        alunoId: cleanAlunoId || undefined,
        alunoNome: ctx.friendlyAlunoNome,
        turmaNome: ctx.turmaNome || undefined,
        senderUserId: user.id,
        senderId,
        senderName: senderDisplayName,
        senderEmail: dbUser.email || user.email || null,
        senderCargo,
        senderFoto,
        resendBatchId,
        customMessage: customMessage || undefined,
      })

      if (audience === 'colaboradores') {
        if (colabRes?.skipped && colabRes?.reason === 'ocorrencias_colab_push_disabled') {
          return NextResponse.json(
            {
              ok: false,
              disabledByConfig: true,
              error:
                'As notificações push de ocorrências para colaboradores estão pausadas na aba Configurações.',
            },
            { status: 400 }
          )
        }
        if (colabRes?.reason === 'no_collaborators_selected') {
          return NextResponse.json(
            {
              ok: false,
              noTargets: true,
              error:
                'Nenhum colaborador está selecionado na aba Configurações de Ocorrências.',
            },
            { status: 400 }
          )
        }
      }
    }

    const colabPush = colabRes?.pushResult || null
    const resultsList = [
      ...(familyRes ? [{ kind: 'familia' as const, res: familyRes }] : []),
      ...(colabPush ? [{ kind: 'colaboradores' as const, res: colabPush }] : []),
    ]

    let sentGroups = 0
    let pausedGroups = 0
    let disabledGroups = 0
    let noSubscribersGroups = 0
    let failedGroups = 0
    let mockGroups = 0

    for (const { res } of resultsList) {
      if (res?.skipped) {
        if (res.reason === 'notifications_paused') pausedGroups++
        else if (res.reason === 'disabled_by_admin_config') disabledGroups++
        else noSubscribersGroups++
      } else if (res?.success) {
        sentGroups++
        if (res.mock) mockGroups++
      } else if (res?.noSubscribers) {
        noSubscribersGroups++
      } else {
        failedGroups++
      }
    }

    if (sentGroups === 0 && pausedGroups > 0 && failedGroups === 0 && emailSentCount === 0) {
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

    if (sentGroups === 0 && disabledGroups > 0 && failedGroups === 0 && emailSentCount === 0) {
      return NextResponse.json(
        {
          ok: false,
          disabledByConfig: true,
          error: 'O envio de notificações push para ocorrências está desativado nas configurações.',
        },
        { status: 400 }
      )
    }

    if (sentGroups === 0 && failedGroups > 0 && noSubscribersGroups === 0 && emailSentCount === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            familyRes?.error ||
            colabPush?.error ||
            'Não foi possível entregar a notificação via OneSignal. Verifique as credenciais e tente novamente.',
        },
        { status: 502 }
      )
    }

    if (deliveryChannel === 'email' && emailSentCount === 0 && emailFailedCount > 0 && !shouldSendColab) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Não foi possível enviar o e-mail de aviso. Verifique a configuração SMTP.',
        },
        { status: 502 }
      )
    }

    const deliveryStatus =
      sentGroups > 0 || emailSentCount > 0
        ? 'sent'
        : noSubscribersGroups > 0
          ? 'no_subscribers'
          : 'failed'

    const historyEntry = {
      id: `OCPUSH-${resendBatchId}`,
      sentAt: new Date().toISOString(),
      sentById: user.id,
      sentByName: senderDisplayName,
      audience,
      audienceLabel:
        deliveryChannel === 'email'
          ? 'E-mail (Responsáveis sem celular ativo)'
          : deliveryChannel === 'push_and_email_fallback' && emailSentCount > 0
            ? `${AUDIENCE_LABELS[audience]} + E-mail`
            : AUDIENCE_LABELS[audience],
      deliveryChannel,
      customMessage: customMessage || null,
      status: deliveryStatus,
      mock: mockGroups > 0 || emailSimulated,
      family: shouldSendFamily
        ? {
            guardiansCount: familyGuardianNames.length,
            guardianNames: familyGuardianNames,
            activeDevices: familyActiveDevices,
            success: Boolean(familyRes?.success),
            noSubscribers: Boolean(familyRes?.noSubscribers),
            notificationId: familyRes?.notificationId || familyRes?.data?.id || null,
          }
        : null,
      email: shouldTryEmailForFamily
        ? {
            sentCount: emailSentCount,
            failedCount: emailFailedCount,
            skippedNoEmail: emailSkippedNoEmail,
            recipients: emailRecipientsSent,
          }
        : null,
      colaboradores: shouldSendColab
        ? {
            notifiedCount: colabRes?.notifiedCount || 0,
            activeDevices: colabRes?.directDevicesReached || 0,
            success: Boolean(colabPush?.success),
            noSubscribers: Boolean(colabPush?.noSubscribers),
            skippedReason: colabRes?.skipped ? colabRes?.reason : null,
            notificationId: colabPush?.notificationId || colabPush?.data?.id || null,
          }
        : null,
    }

    const nextHistory = [historyEntry, ...ctx.pushHistorico].slice(0, 20)
    const updatedDados = {
      ...ctx.dados,
      push_historico: nextHistory,
    }

    const { error: updateErr } = await ctx.supabaseService
      .from('ocorrencias')
      .update({ dados: updatedDados })
      .eq('id', ocId)

    if (updateErr) {
      console.warn('[POST /api/ocorrencias/reenviar-push] Falha ao gravar push_historico:', updateErr.message)
    }

    let message = ''
    if (deliveryChannel === 'email') {
      message = `E-mail moderno enviado para ${emailSentCount} responsável(is) de ${ctx.friendlyAlunoNome}!`
      if (emailSkippedNoEmail > 0) {
        message += ` (${emailSkippedNoEmail} sem e-mail válido cadastrado)`
      }
    } else if (sentGroups > 0) {
      if (audience === 'familia') {
        const devHint =
          familyActiveDevices > 0
            ? ` (${familyActiveDevices} aparelho(s) inscrito(s))`
            : ''
        message = `Notificação push reenviada aos responsáveis de ${ctx.friendlyAlunoNome}!${devHint}`
      } else if (audience === 'colaboradores') {
        message = `Alerta reenviado para ${colabRes?.notifiedCount || 0} colaborador(es) configurado(s)!`
      } else {
        message = 'Notificação push reenviada para os responsáveis e para a equipe escolar!'
      }
      if (emailSentCount > 0) {
        message += ` • E-mail enviado para ${emailSentCount} responsável(is) sem celular ativo.`
      }
    } else if (emailSentCount > 0) {
      message = `Sem celular ativo para Push — e-mail moderno enviado para ${emailSentCount} responsável(is) de ${ctx.friendlyAlunoNome}!`
    } else if (noSubscribersGroups > 0) {
      message =
        audience === 'familia'
          ? 'Os responsáveis do aluno foram localizados, mas nenhum possui aparelho com push ativo no OneSignal no momento.'
          : audience === 'colaboradores'
            ? 'Os colaboradores selecionados receberam o alerta em tela (Online), mas nenhum possui aparelho com push ativo no OneSignal.'
            : 'Destinatários localizados, porém sem aparelhos com push ativo no OneSignal no momento.'
    } else {
      message = 'Reenvio processado com ressalvas.'
    }

    return NextResponse.json({
      ok: true,
      delivered: sentGroups > 0 || emailSentCount > 0,
      noSubscribers: sentGroups === 0 && emailSentCount === 0 && noSubscribersGroups > 0,
      emailSentCount,
      ...historyEntry,
      push_historico: nextHistory,
      message,
    })
  } catch (err: any) {
    console.error('[POST /api/ocorrencias/reenviar-push] Erro:', err)
    return NextResponse.json(
      { error: err?.message || 'Erro interno ao reenviar notificação push.' },
      { status: 500 }
    )
  }
}

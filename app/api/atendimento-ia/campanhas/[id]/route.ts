import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  getAtendimentoAIConfig,
  getAtendimentoSecrets,
  recordAtendimentoAudit,
} from '@/lib/server/atendimento-ia/configStore'
import { sendWhatsAppTemplateMessage } from '@/lib/server/atendimento-ia/whatsappCloud'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()

  try {
    const body = await request.json().catch(() => ({}))
    const action = body.action || 'dispatch'

    const { data: campaign } = await supabase
      .from('atendimento_ia_campaigns')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (!campaign) return NextResponse.json({ error: 'Campanha não encontrada.' }, { status: 404 })

    if (action === 'pause') {
      await supabase.from('atendimento_ia_campaigns').update({ status: 'pausada' }).eq('id', id)
      return NextResponse.json({ ok: true, status: 'pausada' })
    }

    const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
    if (!cfg.whatsappEnabled || !secrets.whatsappAccessToken || !secrets.whatsappPhoneNumberId) {
      return NextResponse.json(
        {
          error:
            'Disparo bloqueado: ative a integração WhatsApp Cloud API e configure Access Token + Phone Number ID em Configurações antes de disparar campanhas reais.',
        },
        { status: 412 }
      )
    }

    await supabase.from('atendimento_ia_campaigns').update({ status: 'enviando' }).eq('id', id)

    const { data: pending } = await supabase
      .from('atendimento_ia_campaign_recipients')
      .select('*')
      .eq('campaign_id', id)
      .eq('status', 'pending')
      .limit(100)

    let sent = 0
    let failed = 0
    for (const rec of pending || []) {
      const res = await sendWhatsAppTemplateMessage({
        to: rec.phone_e164,
        templateName: campaign.template_name,
        languageCode: campaign.template_language || 'pt_BR',
        bodyVariables: Array.isArray(rec.variables) ? rec.variables : [],
        headerMediaUrl: campaign.media_url || undefined,
        categoryHint: 'marketing',
      })

      if (res.ok) {
        sent++
        await supabase
          .from('atendimento_ia_campaign_recipients')
          .update({ status: 'sent', wamid: res.wamid || null, sent_at: new Date().toISOString() })
          .eq('id', rec.id)
      } else {
        failed++
        await supabase
          .from('atendimento_ia_campaign_recipients')
          .update({ status: 'failed', error_message: res.error || 'Falha no envio' })
          .eq('id', rec.id)
      }
    }

    const { count: remaining } = await supabase
      .from('atendimento_ia_campaign_recipients')
      .select('*', { count: 'exact', head: true })
      .eq('campaign_id', id)
      .eq('status', 'pending')

    const nextStatus = (remaining || 0) === 0 ? 'concluida' : 'pausada'
    await supabase
      .from('atendimento_ia_campaigns')
      .update({
        status: nextStatus,
        sent_count: Number(campaign.sent_count || 0) + sent,
        failed_count: Number(campaign.failed_count || 0) + failed,
      })
      .eq('id', id)

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'campaign_dispatched',
      entityType: 'campaign',
      entityId: id,
      summary: `Campanha "${campaign.name}": ${sent} enviada(s), ${failed} falha(s)`,
    })

    return NextResponse.json({ ok: true, sent, failed, remaining: remaining || 0, status: nextStatus })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao processar campanha' }, { status: 500 })
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()
  const { error } = await supabase.from('atendimento_ia_campaigns').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}

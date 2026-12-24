import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  getAtendimentoAIConfig,
  recordAtendimentoAudit,
} from '@/lib/server/atendimento-ia/configStore'
import {
  sendWhatsAppMediaMessage,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
} from '@/lib/server/atendimento-ia/whatsappCloud'

export const dynamic = 'force-dynamic'

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const supabase = getAdminClient()

  try {
    const body = await request.json()
    const content = String(body.content || '').trim()
    const isInternalNote = Boolean(body.isInternalNote)
    const mediaKitId = body.mediaKitId ? String(body.mediaKitId) : null
    const mediaUrl = body.mediaUrl ? String(body.mediaUrl) : null
    const mediaType = body.mediaType as 'image' | 'video' | 'document' | 'audio' | undefined
    const mediaFilename = body.mediaFilename ? String(body.mediaFilename) : undefined
    const templateName = body.templateName ? String(body.templateName) : null
    const templateVariables: string[] = Array.isArray(body.templateVariables) ? body.templateVariables : []

    if (!content && !mediaKitId && !mediaUrl && !templateName) {
      return NextResponse.json({ error: 'Mensagem vazia.' }, { status: 400 })
    }

    const { data: conv } = await supabase
      .from('atendimento_ia_conversations')
      .select('*, contact:atendimento_ia_contacts(lgpd_opt_out)')
      .eq('id', id)
      .maybeSingle()

    if (!conv) return NextResponse.json({ error: 'Conversa não encontrada.' }, { status: 404 })

    if (isInternalNote) {
      const { data: noteMsg, error } = await supabase
        .from('atendimento_ia_messages')
        .insert({
          conversation_id: id,
          direction: 'internal',
          sender_type: 'human_system',
          sender_user_id: dbUser?.id || null,
          sender_name: dbUser?.nome || 'Colaborador',
          message_type: 'note',
          content,
          delivery_status: 'received',
          processed_by_ai: true,
        })
        .select()
        .single()

      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ message: noteMsg })
    }

    if (conv.contact?.lgpd_opt_out) {
      return NextResponse.json(
        { error: 'Contato possui bloqueio LGPD (opt-out) ativo para envios externos.' },
        { status: 403 }
      )
    }

    const cfg = await getAtendimentoAIConfig()
    let resolvedMediaUrl = mediaUrl
    let resolvedMediaType = mediaType
    let resolvedFilename = mediaFilename
    let finalCaption = content

    if (mediaKitId) {
      const { data: kitItem } = await supabase
        .from('atendimento_ia_media_kit')
        .select('*')
        .eq('id', mediaKitId)
        .maybeSingle()
      if (!kitItem) return NextResponse.json({ error: 'Item do Kit de Mídia não encontrado.' }, { status: 404 })
      resolvedMediaUrl = kitItem.file_url
      resolvedMediaType = kitItem.media_type
      resolvedFilename = kitItem.file_name
      finalCaption = content || kitItem.title
      await supabase
        .from('atendimento_ia_media_kit')
        .update({ send_count: Number(kitItem.send_count || 0) + 1 })
        .eq('id', kitItem.id)
    }

    let sendRes: { ok: boolean; wamid?: string; error?: string; simulated?: boolean } = { ok: false, simulated: true }

    if (conv.channel === 'whatsapp') {
      if (templateName) {
        sendRes = await sendWhatsAppTemplateMessage({
          to: conv.phone_e164,
          templateName,
          bodyVariables: templateVariables,
          conversationId: id,
        })
      } else if (resolvedMediaUrl && resolvedMediaType) {
        sendRes = await sendWhatsAppMediaMessage({
          to: conv.phone_e164,
          mediaType: resolvedMediaType,
          mediaUrl: resolvedMediaUrl,
          caption: finalCaption,
          filename: resolvedFilename,
          conversationId: id,
        })
      } else {
        sendRes = await sendWhatsAppTextMessage({
          to: conv.phone_e164,
          body: content,
          conversationId: id,
        })
      }
    }

    const { data: savedMsg, error: msgErr } = await supabase
      .from('atendimento_ia_messages')
      .insert({
        conversation_id: id,
        wamid: sendRes.wamid || null,
        direction: 'outbound',
        sender_type: 'human_system',
        sender_user_id: dbUser?.id || null,
        sender_name: dbUser?.nome || 'Colaborador',
        message_type: templateName ? 'template' : resolvedMediaType || 'text',
        content: finalCaption || `[${resolvedMediaType || 'template'}]`,
        media_url: resolvedMediaUrl || null,
        media_filename: resolvedFilename || null,
        delivery_status: sendRes.wamid ? 'sent' : sendRes.simulated ? 'pending' : 'failed',
        delivery_error: !sendRes.ok && !sendRes.simulated ? sendRes.error || null : null,
        processed_by_ai: true,
      })
      .select()
      .single()

    if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 400 })

    // Pausa IA automaticamente quando colaborador assume e responde pelo sistema
    const convUpdates: Record<string, any> = {
      last_message_at: new Date().toISOString(),
      last_message_preview: (finalCaption || resolvedFilename || 'Mídia').slice(0, 140),
      pending_ai_until: null,
      assigned_user_id: conv.assigned_user_id || dbUser?.id || null,
      assigned_user_name: conv.assigned_user_name || dbUser?.nome || '',
    }
    if (cfg.autoPauseOnHumanSystem && conv.ai_status === 'active') {
      convUpdates.ai_status = 'paused_human'
      convUpdates.ai_paused_reason = `Atendido manualmente por ${dbUser?.nome || 'colaborador'}`
    }
    await supabase.from('atendimento_ia_conversations').update(convUpdates).eq('id', id)

    await recordAtendimentoAudit({
      actorType: 'staff',
      actorId: dbUser?.id,
      actorName: dbUser?.nome || 'Colaborador',
      action: 'human_message_sent',
      entityType: 'message',
      entityId: savedMsg.id,
      conversationId: id,
      phoneE164: conv.phone_e164,
      summary: `Mensagem enviada pelo sistema (${savedMsg.message_type})`,
    })

    return NextResponse.json({
      message: savedMsg,
      whatsappStatus: sendRes,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao enviar mensagem' }, { status: 500 })
  }
}

import { NextResponse, after } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  getAtendimentoAIConfig,
  getAtendimentoSecrets,
  recordAtendimentoAudit,
  resolveActiveAiProvider,
} from '@/lib/server/atendimento-ia/configStore'
import {
  downloadAndStoreWhatsAppMedia,
  markWhatsAppMessageReadAndTyping,
  normalizePhoneE164,
  verifyMetaWebhookSignature,
} from '@/lib/server/atendimento-ia/whatsappCloud'
import { lookupFamilyByPhone } from '@/lib/server/atendimento-ia/impactoDataBridge'
import { analyzeImageWithGemini, transcribeAudioWithGemini } from '@/lib/server/atendimento-ia/geminiClient'
import { analyzeImageWithOpenAI, transcribeAudioWithOpenAI } from '@/lib/server/atendimento-ia/openaiClient'
import { extractTextFromUploadedFile } from '@/lib/server/atendimento-ia/knowledgeService'
import { processConversationAiTurn } from '@/lib/server/atendimento-ia/aiEngine'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

// Verificação do Webhook da Meta WhatsApp Cloud API
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const mode = searchParams.get('hub.mode')
  const token = searchParams.get('hub.verify_token')
  const challenge = searchParams.get('hub.challenge')

  if (mode !== 'subscribe' || !challenge) {
    return NextResponse.json({ error: 'Parâmetros de verificação inválidos.' }, { status: 400 })
  }

  const secrets = await getAtendimentoSecrets()
  if (!token || token !== secrets.whatsappVerifyToken) {
    return NextResponse.json({ error: 'Verify token inválido.' }, { status: 403 })
  }

  return new Response(challenge, {
    status: 200,
    headers: { 'Content-Type': 'text/plain' },
  })
}

async function upsertContactAndConversation(params: {
  phoneRaw: string
  pushName?: string
  waId?: string
}) {
  const supabase = getAdminClient()
  const phone = normalizePhoneE164(params.phoneRaw)
  if (!phone) return null

  const { data: existingContact } = await supabase
    .from('atendimento_ia_contacts')
    .select('*')
    .eq('phone_e164', phone)
    .maybeSingle()

  let contact = existingContact
  if (!contact) {
    const familyLink = await lookupFamilyByPhone(phone)
    const { data: created } = await supabase
      .from('atendimento_ia_contacts')
      .insert({
        phone_e164: phone,
        whatsapp_wa_id: params.waId || phone,
        display_name: params.pushName || familyLink.responsavelNome || phone,
        push_name: params.pushName || '',
        responsavel_id: familyLink.responsavelId,
        aluno_ids: familyLink.alunoIds,
        is_existing_family: familyLink.isExistingFamily,
      })
      .select()
      .single()
    contact = created
  } else if (params.pushName && !contact.push_name) {
    await supabase
      .from('atendimento_ia_contacts')
      .update({ push_name: params.pushName })
      .eq('id', contact.id)
  }

  if (!contact) return null

  const { data: existingConv } = await supabase
    .from('atendimento_ia_conversations')
    .select('*')
    .eq('phone_e164', phone)
    .eq('channel', 'whatsapp')
    .neq('status', 'archived')
    .order('last_message_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let conversation = existingConv
  if (!conversation) {
    const cfg = await getAtendimentoAIConfig()
    const { data: createdConv } = await supabase
      .from('atendimento_ia_conversations')
      .insert({
        contact_id: contact.id,
        phone_e164: phone,
        channel: 'whatsapp',
        status: 'open',
        ai_status: cfg.aiEnabled ? 'active' : 'disabled',
        lead_stage: 'novo_lead',
      })
      .select()
      .single()
    conversation = createdConv
  }

  return { contact, conversation }
}

function extractMessageContentSummary(msg: any): {
  type: 'text' | 'audio' | 'image' | 'video' | 'document' | 'interactive' | 'sticker' | 'location'
  content: string
  mediaId?: string
  mimeType?: string
  filename?: string
} {
  const t = String(msg?.type || 'text').toLowerCase()
  if (t === 'text') {
    return { type: 'text', content: String(msg?.text?.body || '').trim() }
  }
  if (t === 'audio' || t === 'voice') {
    return {
      type: 'audio',
      content: '[Mensagem de áudio]',
      mediaId: msg?.audio?.id || msg?.voice?.id,
      mimeType: msg?.audio?.mime_type || msg?.voice?.mime_type,
    }
  }
  if (t === 'image') {
    return {
      type: 'image',
      content: String(msg?.image?.caption || '').trim(),
      mediaId: msg?.image?.id,
      mimeType: msg?.image?.mime_type,
    }
  }
  if (t === 'video') {
    return {
      type: 'video',
      content: String(msg?.video?.caption || '[Vídeo recebido]').trim(),
      mediaId: msg?.video?.id,
      mimeType: msg?.video?.mime_type,
    }
  }
  if (t === 'document') {
    return {
      type: 'document',
      content: String(msg?.document?.caption || `[Documento: ${msg?.document?.filename || 'arquivo'}]`).trim(),
      mediaId: msg?.document?.id,
      mimeType: msg?.document?.mime_type,
      filename: msg?.document?.filename,
    }
  }
  if (t === 'interactive') {
    const replyTitle =
      msg?.interactive?.button_reply?.title ||
      msg?.interactive?.list_reply?.title ||
      msg?.interactive?.nfm_reply?.response_json ||
      '[Resposta interativa]'
    return { type: 'interactive', content: String(replyTitle) }
  }
  if (t === 'button') {
    return { type: 'interactive', content: String(msg?.button?.text || '[Botão]') }
  }
  if (t === 'location') {
    const lat = msg?.location?.latitude
    const lng = msg?.location?.longitude
    return { type: 'location', content: `[Localização: ${lat}, ${lng}]` }
  }
  if (t === 'sticker') {
    return { type: 'sticker', content: '[Figurinha]', mediaId: msg?.sticker?.id, mimeType: msg?.sticker?.mime_type }
  }
  return { type: 'text', content: `[Mensagem ${t}]` }
}

export async function POST(request: Request) {
  const rawBody = await request.text()
  const secrets = await getAtendimentoSecrets()
  const signature = request.headers.get('x-hub-signature-256')

  if (secrets.whatsappAppSecret && !verifyMetaWebhookSignature(rawBody, signature, secrets.whatsappAppSecret)) {
    return NextResponse.json({ error: 'Assinatura X-Hub-Signature-256 inválida.' }, { status: 401 })
  }

  let body: any = {}
  try {
    body = JSON.parse(rawBody)
  } catch {
    return NextResponse.json({ error: 'Payload JSON inválido.' }, { status: 400 })
  }

  if (body?.object !== 'whatsapp_business_account') {
    return NextResponse.json({ ok: true, ignored: true })
  }

  const supabase = getAdminClient()
  const cfg = await getAtendimentoAIConfig()
  const conversationsToDebounce = new Map<string, { pendingUntilMs: number; latestWamid?: string }>()
  const mediaJobs: Array<{
    messageId: string
    conversationId: string
    mediaId: string
    type: string
    mimeType?: string
    filename?: string
    caption?: string
  }> = []

  try {
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        const field = change?.field
        const value = change?.value || {}

        // 1. Mensagens recebidas das famílias
        if (field === 'messages' && Array.isArray(value.messages)) {
          const contactsMap = new Map<string, string>()
          for (const c of value.contacts || []) {
            if (c?.wa_id) contactsMap.set(String(c.wa_id), String(c?.profile?.name || ''))
          }

          for (const msg of value.messages) {
            const fromRaw = String(msg?.from || '')
            const wamid = String(msg?.id || '')
            if (!fromRaw) continue

            // Deduplicação por wamid
            if (wamid) {
              const { data: dup } = await supabase
                .from('atendimento_ia_messages')
                .select('id')
                .eq('wamid', wamid)
                .maybeSingle()
              if (dup) continue
            }

            const pushName = contactsMap.get(fromRaw) || ''
            const resolved = await upsertContactAndConversation({
              phoneRaw: fromRaw,
              pushName,
              waId: fromRaw,
            })
            if (!resolved?.conversation) continue

            const { contact, conversation } = resolved
            const extracted = extractMessageContentSummary(msg)

            // Checa palavra-chave de opt-out LGPD (SAIR / PARAR)
            const normText = extracted.content.trim().toLowerCase()
            if (['sair', 'parar', 'stop', 'cancelar recebimento'].includes(normText)) {
              await supabase
                .from('atendimento_ia_contacts')
                .update({ lgpd_opt_out: true, lgpd_opt_out_at: new Date().toISOString() })
                .eq('id', contact.id)
            }

            const now = new Date()
            const windowExpires = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString()
            const debounceMs = Math.max(2, Math.min(45, cfg.debounceSeconds || 10)) * 1000
            const pendingUntil = new Date(now.getTime() + debounceMs)

            const { data: insertedMsg } = await supabase
              .from('atendimento_ia_messages')
              .insert({
                conversation_id: conversation.id,
                wamid: wamid || null,
                direction: 'inbound',
                sender_type: 'family',
                sender_name: contact.display_name || pushName || 'Família',
                message_type: extracted.type,
                content: extracted.content,
                media_mime: extracted.mimeType || null,
                media_filename: extracted.filename || null,
                delivery_status: 'received',
                processed_by_ai: false,
                reply_to_wamid: msg?.context?.id || null,
              })
              .select('id')
              .single()

            // Verifica se uma pausa temporária por echo de celular já expirou
            let nextAiStatus = conversation.ai_status
            if (
              conversation.ai_status === 'paused_phone_echo' &&
              conversation.ai_paused_until &&
              new Date(conversation.ai_paused_until).getTime() <= now.getTime()
            ) {
              nextAiStatus = cfg.aiEnabled ? 'active' : 'disabled'
            }

            await supabase
              .from('atendimento_ia_conversations')
              .update({
                last_inbound_at: now.toISOString(),
                window_24h_expires_at: windowExpires,
                last_message_at: now.toISOString(),
                last_message_preview: extracted.content.slice(0, 140),
                unread_count: Number(conversation.unread_count || 0) + 1,
                status: conversation.status === 'resolved' ? 'open' : conversation.status,
                ai_status: nextAiStatus,
                ...(nextAiStatus === 'active' ? { pending_ai_until: pendingUntil.toISOString() } : {}),
              })
              .eq('id', conversation.id)

            if (insertedMsg?.id && extracted.mediaId) {
              mediaJobs.push({
                messageId: insertedMsg.id,
                conversationId: conversation.id,
                mediaId: extracted.mediaId,
                type: extracted.type,
                mimeType: extracted.mimeType,
                filename: extracted.filename,
                caption: extracted.content,
              })
            }

            if (nextAiStatus === 'active' && !contact.lgpd_opt_out) {
              conversationsToDebounce.set(conversation.id, {
                pendingUntilMs: pendingUntil.getTime(),
                latestWamid: wamid,
              })
            }
          }
        }

        // 2. Statuses de entrega (sent, delivered, read, failed)
        if (field === 'messages' && Array.isArray(value.statuses)) {
          for (const st of value.statuses) {
            const wamid = String(st?.id || '')
            const status = String(st?.status || '').toLowerCase()
            if (!wamid || !['sent', 'delivered', 'read', 'failed'].includes(status)) continue

            const errDetail =
              status === 'failed'
                ? JSON.stringify(st?.errors?.[0]?.title || st?.errors?.[0]?.message || 'Falha de entrega')
                : null

            await supabase
              .from('atendimento_ia_messages')
              .update({
                delivery_status: status,
                ...(errDetail ? { delivery_error: errDetail } : {}),
              })
              .eq('wamid', wamid)

            // Atualiza também métricas de campanha se aplicável
            if (status === 'delivered') {
              await supabase
                .from('atendimento_ia_campaign_recipients')
                .update({ status: 'delivered', delivered_at: new Date().toISOString() })
                .eq('wamid', wamid)
            } else if (status === 'read') {
              await supabase
                .from('atendimento_ia_campaign_recipients')
                .update({ status: 'read', read_at: new Date().toISOString() })
                .eq('wamid', wamid)
            } else if (status === 'failed') {
              await supabase
                .from('atendimento_ia_campaign_recipients')
                .update({ status: 'failed', error_message: errDetail || 'Erro Meta' })
                .eq('wamid', wamid)
            }
          }
        }

        // 3. COEXISTENCE: smb_message_echoes (Funcionário respondeu pelo WhatsApp Business do celular!)
        if (field === 'smb_message_echoes' && Array.isArray(value.messages)) {
          for (const echo of value.messages) {
            const wamid = String(echo?.id || '')
            const recipientPhone = String(echo?.to || value?.contacts?.[0]?.wa_id || '')
            if (!recipientPhone) continue

            if (wamid) {
              const { data: dup } = await supabase
                .from('atendimento_ia_messages')
                .select('id')
                .eq('wamid', wamid)
                .maybeSingle()
              if (dup) continue
            }

            const resolved = await upsertContactAndConversation({ phoneRaw: recipientPhone })
            if (!resolved?.conversation) continue

            const extracted = extractMessageContentSummary(echo)
            const { conversation } = resolved
            const cooldownMin = Math.max(5, Number(cfg.phoneEchoCooldownMinutes || 120))
            const pausedUntil = new Date(Date.now() + cooldownMin * 60 * 1000).toISOString()

            await supabase.from('atendimento_ia_messages').insert({
              conversation_id: conversation.id,
              wamid: wamid || null,
              direction: 'outbound',
              sender_type: 'human_phone',
              sender_name: 'Equipe (Celular WhatsApp Business)',
              message_type: extracted.type,
              content: extracted.content,
              delivery_status: 'sent',
              processed_by_ai: true,
            })

            const updatePayload: Record<string, any> = {
              last_message_at: new Date().toISOString(),
              last_message_preview: extracted.content.slice(0, 140),
              pending_ai_until: null, // Cancela agrupamento pendente da IA imediatamente!
            }
            if (cfg.autoPauseOnPhoneEcho) {
              updatePayload.ai_status = 'paused_phone_echo'
              updatePayload.ai_paused_until = pausedUntil
              updatePayload.ai_paused_reason = 'Resposta manual detectada no WhatsApp Business do celular (Coexistence)'
            }

            await supabase
              .from('atendimento_ia_conversations')
              .update(updatePayload)
              .eq('id', conversation.id)

            // Marca pendentes como já assumidas pelo humano
            await supabase
              .from('atendimento_ia_messages')
              .update({ processed_by_ai: true })
              .eq('conversation_id', conversation.id)
              .eq('processed_by_ai', false)

            await recordAtendimentoAudit({
              actorType: 'webhook',
              actorName: 'Coexistence Echo',
              action: 'ai_paused_by_phone_echo',
              entityType: 'conversation',
              entityId: conversation.id,
              conversationId: conversation.id,
              phoneE164: conversation.phone_e164,
              summary: `IA pausada automaticamente após resposta humana pelo celular (Coexistence)`,
            })
          }
        }

        // 4. COEXISTENCE: smb_app_state_sync (Contatos sincronizados do celular)
        if (field === 'smb_app_state_sync' && Array.isArray(value.state_sync)) {
          for (const item of value.state_sync) {
            const cPhone = normalizePhoneE164(item?.contact?.phone_number || '')
            const cName = String(item?.contact?.full_name || item?.contact?.first_name || '').trim()
            if (cPhone && cName) {
              await upsertContactAndConversation({ phoneRaw: cPhone, pushName: cName })
            }
          }
        }

        // 5. COEXISTENCE: history (Histórico inicial sincronizado do celular)
        if (field === 'history' && Array.isArray(value.history)) {
          for (const thread of value.history) {
            for (const hMsg of thread?.threads?.[0]?.messages || thread?.messages || []) {
              const phone = hMsg?.from || hMsg?.to
              const wamid = hMsg?.id
              if (!phone || !wamid) continue
              const { data: dup } = await supabase
                .from('atendimento_ia_messages')
                .select('id')
                .eq('wamid', wamid)
                .maybeSingle()
              if (dup) continue

              const resolved = await upsertContactAndConversation({ phoneRaw: String(phone) })
              if (!resolved?.conversation) continue

              const extracted = extractMessageContentSummary(hMsg)
              const isFromBusiness = Boolean(hMsg?.from_me)
              await supabase.from('atendimento_ia_messages').insert({
                conversation_id: resolved.conversation.id,
                wamid,
                direction: isFromBusiness ? 'outbound' : 'inbound',
                sender_type: isFromBusiness ? 'human_phone' : 'family',
                sender_name: isFromBusiness ? 'Histórico Celular' : resolved.contact.display_name,
                message_type: extracted.type,
                content: extracted.content,
                delivery_status: isFromBusiness ? 'sent' : 'received',
                processed_by_ai: true,
                created_at: hMsg?.timestamp
                  ? new Date(Number(hMsg.timestamp) * 1000).toISOString()
                  : new Date().toISOString(),
              })
            }
          }
        }
      }
    }

    // Agenda processamento assíncrono (multimodal + debounce inteligente) sem bloquear o HTTP 200 da Meta
    if (mediaJobs.length > 0 || conversationsToDebounce.size > 0) {
      after(async () => {
        // 1. Baixa e interpreta áudios, imagens e documentos antes da resposta da IA
        for (const job of mediaJobs) {
          try {
            const dl = await downloadAndStoreWhatsAppMedia({
              mediaId: job.mediaId,
              mimeTypeHint: job.mimeType,
              filenameHint: job.filename,
            })
            if (!dl.ok || !dl.buffer) continue

            const updates: Record<string, any> = {
              media_url: dl.publicUrl || null,
              media_mime: dl.mimeType || job.mimeType || null,
              media_size_bytes: dl.sizeBytes || null,
            }

            const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
            const activeProvider = resolveActiveAiProvider(cfg, secrets)

            if (job.type === 'audio') {
              const tr =
                activeProvider === 'gemini'
                  ? await transcribeAudioWithGemini({
                      buffer: dl.buffer,
                      mimeType: dl.mimeType,
                      conversationId: job.conversationId,
                    })
                  : await transcribeAudioWithOpenAI({
                      buffer: dl.buffer,
                      mimeType: dl.mimeType,
                      filename: job.filename || 'audio.ogg',
                      conversationId: job.conversationId,
                    })
              if (tr.ok && tr.text) updates.media_transcription = tr.text
            } else if (job.type === 'image') {
              const vis =
                activeProvider === 'gemini'
                  ? await analyzeImageWithGemini({
                      imageBuffer: dl.buffer,
                      mimeType: dl.mimeType,
                      caption: job.caption,
                      conversationId: job.conversationId,
                    })
                  : await analyzeImageWithOpenAI({
                      imageBuffer: dl.buffer,
                      mimeType: dl.mimeType,
                      caption: job.caption,
                      conversationId: job.conversationId,
                    })
              if (vis.ok && vis.summary) updates.media_vision_summary = vis.summary
            } else if (job.type === 'document') {
              try {
                const parsed = await extractTextFromUploadedFile({
                  buffer: dl.buffer,
                  filename: job.filename || 'documento.pdf',
                  mimeType: dl.mimeType,
                })
                if (parsed.text) {
                  updates.content = `${job.caption || ''}\n[Conteúdo extraído]: ${parsed.text.slice(0, 1500)}`.trim()
                }
              } catch {}
            }

            await supabase.from('atendimento_ia_messages').update(updates).eq('id', job.messageId)
          } catch {}
        }

        // 2. Aguarda janela de agrupamento (debounce) e executa se nenhuma mensagem mais nova chegou
        for (const [convId, info] of conversationsToDebounce.entries()) {
          if (info.latestWamid && cfg.whatsappAutoMarkRead) {
            await markWhatsAppMessageReadAndTyping({
              messageId: info.latestWamid,
              showTyping: true,
            })
          }

          const waitMs = Math.max(0, Math.min(25_000, info.pendingUntilMs - Date.now()))
          if (waitMs > 0) {
            await new Promise((r) => setTimeout(r, waitMs))
          }

          const { data: latestConv } = await supabase
            .from('atendimento_ia_conversations')
            .select('pending_ai_until, ai_status')
            .eq('id', convId)
            .maybeSingle()

          if (!latestConv || latestConv.ai_status !== 'active') continue
          if (
            latestConv.pending_ai_until &&
            new Date(latestConv.pending_ai_until).getTime() > Date.now() + 500
          ) {
            // Chegou uma mensagem ainda mais recente durante a espera; a chamada mais nova responderá o lote completo!
            continue
          }

          await processConversationAiTurn(convId)
        }
      })
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error('[Webhook Atendimento IA] Erro:', err)
    return NextResponse.json({ ok: false, error: err?.message || 'Erro interno' }, { status: 500 })
  }
}

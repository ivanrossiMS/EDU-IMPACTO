import crypto from 'crypto'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getAtendimentoAIConfig, getAtendimentoSecrets, recordApiUsage } from './configStore'

export function normalizePhoneE164(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`
  }
  return digits
}

export function buildBrazilianPhoneVariants(raw: string): string[] {
  const norm = normalizePhoneE164(raw)
  if (!norm) return []
  const variants = new Set<string>([norm])
  // Se começa com 55, adiciona versões sem 55 e com/sem 9º dígito
  if (norm.startsWith('55') && (norm.length === 12 || norm.length === 13)) {
    const local = norm.slice(2) // DDD + número (10 ou 11 dígitos)
    variants.add(local)
    const ddd = local.slice(0, 2)
    const num = local.slice(2)
    if (num.length === 9 && num.startsWith('9')) {
      const without9 = `${ddd}${num.slice(1)}`
      variants.add(without9)
      variants.add(`55${without9}`)
    } else if (num.length === 8) {
      const with9 = `${ddd}9${num}`
      variants.add(with9)
      variants.add(`55${with9}`)
    }
  }
  return Array.from(variants)
}

export function formatPhoneDisplay(raw: string): string {
  const norm = normalizePhoneE164(raw)
  if (!norm) return ''
  if (norm.startsWith('55') && norm.length === 13) {
    return `(${norm.slice(2, 4)}) ${norm.slice(4, 9)}-${norm.slice(9)}`
  }
  if (norm.startsWith('55') && norm.length === 12) {
    return `(${norm.slice(2, 4)}) ${norm.slice(4, 8)}-${norm.slice(8)}`
  }
  return `+${norm}`
}

export function verifyMetaWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!appSecret) return true // Quando App Secret não está configurado ainda
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false
  const receivedHex = signatureHeader.slice('sha256='.length).trim()
  const expectedHex = crypto.createHmac('sha256', appSecret).update(rawBody, 'utf8').digest('hex')
  try {
    const a = Buffer.from(receivedHex, 'hex')
    const b = Buffer.from(expectedHex, 'hex')
    if (a.length !== b.length) return false
    return crypto.timingSafeEqual(a, b)
  } catch {
    return false
  }
}

async function getWhatsAppRuntime() {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  const apiVersion = cfg.whatsappApiVersion || 'v23.0'
  return {
    cfg,
    apiVersion,
    accessToken: secrets.whatsappAccessToken,
    phoneNumberId: secrets.whatsappPhoneNumberId,
    wabaId: secrets.whatsappWabaId,
    configured: Boolean(secrets.whatsappAccessToken && secrets.whatsappPhoneNumberId),
  }
}

export async function markWhatsAppMessageReadAndTyping(params: {
  messageId: string
  showTyping?: boolean
}): Promise<void> {
  const rt = await getWhatsAppRuntime()
  if (!rt.configured || !rt.cfg.whatsappEnabled || !params.messageId) return

  const payload: Record<string, any> = {
    messaging_product: 'whatsapp',
    status: 'read',
    message_id: params.messageId,
  }
  if (params.showTyping && rt.cfg.whatsappTypingIndicator) {
    payload.typing_indicator = { type: 'text' }
  }

  try {
    await fetch(`https://graph.facebook.com/${rt.apiVersion}/${rt.phoneNumberId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${rt.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    })
  } catch {
    // Silencioso: indicador de digitação nunca deve quebrar o fluxo
  }
}

export async function sendWhatsAppTextMessage(params: {
  to: string
  body: string
  conversationId?: string | null
  replyToWamid?: string | null
  previewUrl?: boolean
}): Promise<{ ok: boolean; wamid?: string; error?: string; simulated?: boolean }> {
  const rt = await getWhatsAppRuntime()
  const toPhone = normalizePhoneE164(params.to)

  if (!rt.configured || !rt.cfg.whatsappEnabled) {
    return {
      ok: false,
      simulated: true,
      error: !rt.configured
        ? 'Credenciais da WhatsApp Cloud API ainda não configuradas.'
        : 'Envio em produção pelo WhatsApp está desativado nas configurações.',
    }
  }

  const payload: Record<string, any> = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toPhone,
    type: 'text',
    text: {
      preview_url: Boolean(params.previewUrl),
      body: params.body,
    },
  }
  if (params.replyToWamid) {
    payload.context = { message_id: params.replyToWamid }
  }

  const res = await fetch(`https://graph.facebook.com/${rt.apiVersion}/${rt.phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${rt.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const errMsg = data?.error?.message || `Erro HTTP ${res.status} na Meta Cloud API`
    return { ok: false, error: errMsg }
  }

  const wamid = data?.messages?.[0]?.id
  await recordApiUsage({
    provider: 'whatsapp',
    service: 'whatsapp_message',
    model: 'cloud_api_service',
    conversationId: params.conversationId,
    messageCount: 1,
    costUsdOverride: 0,
    metadata: { type: 'text', wamid },
  })

  return { ok: true, wamid }
}

export async function sendWhatsAppMediaMessage(params: {
  to: string
  mediaType: 'image' | 'video' | 'document' | 'audio'
  mediaUrl: string
  caption?: string
  filename?: string
  conversationId?: string | null
}): Promise<{ ok: boolean; wamid?: string; error?: string; simulated?: boolean }> {
  const rt = await getWhatsAppRuntime()
  const toPhone = normalizePhoneE164(params.to)

  if (!rt.configured || !rt.cfg.whatsappEnabled) {
    return {
      ok: false,
      simulated: true,
      error: !rt.configured
        ? 'Credenciais da WhatsApp Cloud API ainda não configuradas.'
        : 'Envio em produção pelo WhatsApp está desativado nas configurações.',
    }
  }

  const mediaPayload: Record<string, any> = {
    link: params.mediaUrl,
  }
  if (params.caption && params.mediaType !== 'audio') {
    mediaPayload.caption = params.caption
  }
  if (params.filename && params.mediaType === 'document') {
    mediaPayload.filename = params.filename
  }

  const payload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toPhone,
    type: params.mediaType,
    [params.mediaType]: mediaPayload,
  }

  const res = await fetch(`https://graph.facebook.com/${rt.apiVersion}/${rt.phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${rt.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return { ok: false, error: data?.error?.message || `Erro HTTP ${res.status} ao enviar mídia` }
  }

  const wamid = data?.messages?.[0]?.id
  await recordApiUsage({
    provider: 'whatsapp',
    service: 'whatsapp_message',
    model: 'cloud_api_media',
    conversationId: params.conversationId,
    messageCount: 1,
    costUsdOverride: 0,
    metadata: { type: params.mediaType, wamid },
  })

  return { ok: true, wamid }
}

export async function sendWhatsAppTemplateMessage(params: {
  to: string
  templateName: string
  languageCode?: string
  bodyVariables?: string[]
  headerMediaUrl?: string
  conversationId?: string | null
  categoryHint?: 'marketing' | 'utility'
}): Promise<{ ok: boolean; wamid?: string; error?: string; simulated?: boolean }> {
  const rt = await getWhatsAppRuntime()
  const toPhone = normalizePhoneE164(params.to)

  if (!rt.configured || !rt.cfg.whatsappEnabled) {
    return {
      ok: false,
      simulated: true,
      error: !rt.configured
        ? 'Credenciais da WhatsApp Cloud API ainda não configuradas.'
        : 'Envio em produção pelo WhatsApp está desativado nas configurações.',
    }
  }

  const components: any[] = []
  if (params.headerMediaUrl) {
    components.push({
      type: 'header',
      parameters: [{ type: 'image', image: { link: params.headerMediaUrl } }],
    })
  }
  if (params.bodyVariables && params.bodyVariables.length > 0) {
    components.push({
      type: 'body',
      parameters: params.bodyVariables.map((text) => ({ type: 'text', text: String(text || '-') })),
    })
  }

  const payload = {
    messaging_product: 'whatsapp',
    to: toPhone,
    type: 'template',
    template: {
      name: params.templateName,
      language: { code: params.languageCode || 'pt_BR' },
      ...(components.length > 0 ? { components } : {}),
    },
  }

  const res = await fetch(`https://graph.facebook.com/${rt.apiVersion}/${rt.phoneNumberId}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${rt.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return { ok: false, error: data?.error?.message || `Erro HTTP ${res.status} ao enviar template` }
  }

  const wamid = data?.messages?.[0]?.id
  const estimatedCostUsd = params.categoryHint === 'utility' ? 0.008 : 0.0625
  await recordApiUsage({
    provider: 'whatsapp',
    service: 'whatsapp_message',
    model: `template_${params.categoryHint || 'marketing'}`,
    conversationId: params.conversationId,
    messageCount: 1,
    costUsdOverride: estimatedCostUsd,
    metadata: { template: params.templateName, wamid },
  })

  return { ok: true, wamid }
}

export async function downloadAndStoreWhatsAppMedia(params: {
  mediaId: string
  mimeTypeHint?: string
  filenameHint?: string
}): Promise<{
  ok: boolean
  buffer?: Buffer
  publicUrl?: string
  mimeType?: string
  sizeBytes?: number
  error?: string
}> {
  const rt = await getWhatsAppRuntime()
  if (!rt.accessToken) {
    return { ok: false, error: 'WHATSAPP_ACCESS_TOKEN não configurado para download de mídia.' }
  }

  try {
    const metaRes = await fetch(`https://graph.facebook.com/${rt.apiVersion}/${params.mediaId}`, {
      headers: { Authorization: `Bearer ${rt.accessToken}` },
    })
    const metaData = await metaRes.json().catch(() => ({}))
    if (!metaRes.ok || !metaData?.url) {
      return { ok: false, error: metaData?.error?.message || 'Falha ao obter URL temporária da mídia' }
    }

    const binRes = await fetch(metaData.url, {
      headers: { Authorization: `Bearer ${rt.accessToken}` },
    })
    if (!binRes.ok) {
      return { ok: false, error: `Falha ao baixar arquivo da Meta (HTTP ${binRes.status})` }
    }

    const arrayBuffer = await binRes.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const mimeType = metaData.mime_type || params.mimeTypeHint || 'application/octet-stream'
    const extMap: Record<string, string> = {
      'audio/ogg': '.ogg',
      'audio/opus': '.opus',
      'audio/mpeg': '.mp3',
      'audio/mp4': '.m4a',
      'image/jpeg': '.jpg',
      'image/png': '.png',
      'image/webp': '.webp',
      'video/mp4': '.mp4',
      'application/pdf': '.pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
    }
    const baseMime = mimeType.split(';')[0].trim().toLowerCase()
    const ext = extMap[baseMime] || ''
    const safeName = (params.filenameHint || `wa_${params.mediaId}${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_')
    const storagePath = `atendimento-ia/inbound/${Date.now()}_${safeName}`

    const supabase = getAdminClient()
    const { error: uploadErr } = await supabase.storage
      .from('comunicados-midia')
      .upload(storagePath, buffer, {
        contentType: baseMime,
        upsert: false,
        cacheControl: '2592000',
      })

    let publicUrl: string | undefined
    if (!uploadErr) {
      const { data: pub } = supabase.storage.from('comunicados-midia').getPublicUrl(storagePath)
      publicUrl = pub?.publicUrl
    }

    return {
      ok: true,
      buffer,
      publicUrl,
      mimeType: baseMime,
      sizeBytes: buffer.byteLength,
    }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Erro inesperado ao baixar mídia do WhatsApp' }
  }
}

export async function requestWhatsAppCoexistenceSync(
  syncType: 'history' | 'smb_app_state_sync'
): Promise<{ ok: boolean; data?: any; error?: string }> {
  const rt = await getWhatsAppRuntime()
  if (!rt.configured) {
    return { ok: false, error: 'Configure Access Token e Phone Number ID antes de sincronizar o Coexistence.' }
  }

  const res = await fetch(`https://graph.facebook.com/${rt.apiVersion}/${rt.phoneNumberId}/smb_app_data`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${rt.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      sync_type: syncType,
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return { ok: false, data, error: data?.error?.message || `Erro HTTP ${res.status} na sincronização Coexistence` }
  }
  return { ok: true, data }
}

export async function checkWhatsAppPhoneDiagnostics(): Promise<{
  configured: boolean
  ok: boolean
  details?: {
    displayPhoneNumber?: string
    verifiedName?: string
    qualityRating?: string
    isOnBizApp?: boolean
    platformType?: string
    coexistenceReady?: boolean
  }
  error?: string
}> {
  const rt = await getWhatsAppRuntime()
  if (!rt.configured) {
    return { configured: false, ok: false, error: 'Credenciais da Meta Cloud API não configuradas.' }
  }

  try {
    const fields = 'display_phone_number,verified_name,quality_rating,is_on_biz_app,platform_type'
    const res = await fetch(
      `https://graph.facebook.com/${rt.apiVersion}/${rt.phoneNumberId}?fields=${fields}`,
      {
        headers: { Authorization: `Bearer ${rt.accessToken}` },
      }
    )
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        error: data?.error?.message || `Erro HTTP ${res.status} ao consultar número na Meta`,
      }
    }

    return {
      configured: true,
      ok: true,
      details: {
        displayPhoneNumber: data.display_phone_number,
        verifiedName: data.verified_name,
        qualityRating: data.quality_rating,
        isOnBizApp: Boolean(data.is_on_biz_app),
        platformType: data.platform_type,
        coexistenceReady: Boolean(data.is_on_biz_app) && data.platform_type === 'CLOUD_API',
      },
    }
  } catch (err: any) {
    return { configured: true, ok: false, error: err?.message || 'Erro de rede ao consultar Meta Graph API' }
  }
}

import { getAtendimentoAIConfig, getAtendimentoSecrets, recordApiUsage } from './configStore'

export interface OpenAIToolDef {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, any>
  }
}

export interface OpenAIChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: any
  tool_call_id?: string
  tool_calls?: any[]
}

export async function createOpenAIChatCompletion(params: {
  messages: OpenAIChatMessage[]
  tools?: OpenAIToolDef[]
  model?: string
  temperature?: number
  maxTokens?: number
  conversationId?: string | null
  isSimulator?: boolean
  service?: 'chat' | 'vision'
  responseFormatJson?: boolean
}): Promise<{
  ok: boolean
  message?: {
    role: string
    content: string | null
    tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>
  }
  usage?: { inputTokens: number; outputTokens: number; cachedTokens: number }
  modelUsed?: string
  error?: string
}> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.openaiApiKey) {
    return { ok: false, error: 'OPENAI_API_KEY não configurada.' }
  }

  const model = params.model || cfg.openaiModel || 'gpt-4.1-mini'
  const body: Record<string, any> = {
    model,
    messages: params.messages,
    temperature: params.temperature ?? cfg.temperature ?? 0.45,
    max_completion_tokens: params.maxTokens ?? cfg.maxOutputTokens ?? 700,
  }
  if (params.tools && params.tools.length > 0) {
    body.tools = params.tools
    body.tool_choice = 'auto'
  }
  if (params.responseFormatJson) {
    body.response_format = { type: 'json_object' }
  }

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secrets.openaiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return {
      ok: false,
      error: data?.error?.message || `Erro OpenAI HTTP ${res.status}`,
    }
  }

  const choice = data?.choices?.[0]?.message
  const usageRaw = data?.usage || {}
  const inputTokens = Number(usageRaw.prompt_tokens || 0)
  const outputTokens = Number(usageRaw.completion_tokens || 0)
  const cachedTokens = Number(usageRaw.prompt_tokens_details?.cached_tokens || 0)

  await recordApiUsage({
    provider: 'openai',
    service: params.service || 'chat',
    model,
    conversationId: params.conversationId,
    isSimulator: params.isSimulator,
    inputTokens,
    outputTokens,
    cachedTokens,
  })

  return {
    ok: true,
    message: choice,
    usage: { inputTokens, outputTokens, cachedTokens },
    modelUsed: model,
  }
}

export async function createOpenAIEmbedding(params: {
  text: string
  model?: string
}): Promise<{ ok: boolean; embedding?: number[]; error?: string }> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.openaiApiKey) {
    return { ok: false, error: 'OPENAI_API_KEY não configurada.' }
  }

  const model = params.model || cfg.openaiEmbeddingModel || 'text-embedding-3-small'
  const res = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secrets.openaiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: params.text.slice(0, 8000),
    }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return { ok: false, error: data?.error?.message || `Erro embedding HTTP ${res.status}` }
  }

  const embedding = data?.data?.[0]?.embedding
  const inputTokens = Number(data?.usage?.prompt_tokens || 0)
  await recordApiUsage({
    provider: 'openai',
    service: 'embedding',
    model,
    inputTokens,
    outputTokens: 0,
  })

  return { ok: true, embedding }
}

export async function transcribeAudioWithOpenAI(params: {
  buffer: Buffer
  mimeType?: string
  filename?: string
  conversationId?: string | null
  estimatedSeconds?: number
}): Promise<{ ok: boolean; text?: string; error?: string }> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.openaiApiKey) {
    return { ok: false, error: 'OPENAI_API_KEY não configurada para transcrição de áudio.' }
  }

  const model = cfg.openaiTranscribeModel || 'gpt-4o-mini-transcribe'
  const form = new FormData()
  const blob = new Blob([new Uint8Array(params.buffer)], {
    type: params.mimeType || 'audio/ogg',
  })
  form.append('file', blob, params.filename || 'audio.ogg')
  form.append('model', model)
  form.append('language', 'pt')

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secrets.openaiApiKey}`,
    },
    body: form,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    return { ok: false, error: data?.error?.message || `Erro transcrição HTTP ${res.status}` }
  }

  const seconds = params.estimatedSeconds || Math.max(5, Math.round(params.buffer.byteLength / 4000))
  await recordApiUsage({
    provider: 'openai',
    service: 'transcription',
    model,
    conversationId: params.conversationId,
    audioSeconds: seconds,
  })

  return { ok: true, text: String(data?.text || '').trim() }
}

export async function analyzeImageWithOpenAI(params: {
  imageBuffer?: Buffer
  imageUrl?: string
  mimeType?: string
  caption?: string
  conversationId?: string | null
}): Promise<{ ok: boolean; summary?: string; error?: string }> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.openaiApiKey) {
    return { ok: false, error: 'OPENAI_API_KEY não configurada para visão computacional.' }
  }

  let urlToSend = params.imageUrl || ''
  if (params.imageBuffer) {
    const base64 = params.imageBuffer.toString('base64')
    urlToSend = `data:${params.mimeType || 'image/jpeg'};base64,${base64}`
  }
  if (!urlToSend) return { ok: false, error: 'Imagem vazia.' }

  const res = await createOpenAIChatCompletion({
    model: cfg.openaiVisionModel || cfg.openaiModel || 'gpt-4.1-mini',
    service: 'vision',
    conversationId: params.conversationId,
    maxTokens: 300,
    temperature: 0.2,
    messages: [
      {
        role: 'system',
        content:
          'Você analisa imagens enviadas por famílias no WhatsApp de uma escola privada (Colégio Impacto). Descreva objetivamente o conteúdo relevante em português (ex.: foto de documento escolar, boletim, comprovante, dúvida sobre uniforme, evento, bilhete). Nunca invente dados ilegíveis.',
      },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: params.caption
              ? `Legenda enviada pela família: "${params.caption}". Descreva o que há na imagem.`
              : 'Descreva objetivamente o que há nesta imagem.',
          },
          {
            type: 'image_url',
            image_url: { url: urlToSend, detail: 'auto' },
          },
        ],
      },
    ],
  })

  if (!res.ok) return { ok: false, error: res.error }
  return { ok: true, summary: String(res.message?.content || '').trim() }
}

export async function testOpenAIConnection(): Promise<{
  configured: boolean
  ok: boolean
  modelsCount?: number
  activeModelAvailable?: boolean
  error?: string
}> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.openaiApiKey) {
    return { configured: false, ok: false, error: 'Chave da API OpenAI não configurada.' }
  }

  try {
    const res = await fetch('https://api.openai.com/v1/models', {
      headers: { Authorization: `Bearer ${secrets.openaiApiKey}` },
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return {
        configured: true,
        ok: false,
        error: data?.error?.message || `Erro OpenAI HTTP ${res.status}`,
      }
    }
    const ids: string[] = Array.isArray(data?.data) ? data.data.map((m: any) => String(m.id)) : []
    return {
      configured: true,
      ok: true,
      modelsCount: ids.length,
      activeModelAvailable: ids.includes(cfg.openaiModel),
    }
  } catch (err: any) {
    return { configured: true, ok: false, error: err?.message || 'Falha de conexão com a OpenAI.' }
  }
}

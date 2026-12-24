import { Content, FunctionDeclaration, GoogleGenAI, Part, ThinkingLevel } from '@google/genai'
import { getAtendimentoAIConfig, getAtendimentoSecrets, recordApiUsage } from './configStore'
import type { OpenAIToolDef } from './openaiClient'

function createGenAIClient(apiKey: string) {
  return new GoogleGenAI({ vertexai: false, apiKey })
}

function toGeminiFunctionDeclarations(tools?: OpenAIToolDef[]): FunctionDeclaration[] {
  if (!tools || tools.length === 0) return []
  return tools.map((t) => ({
    name: t.function.name,
    description: t.function.description,
    parametersJsonSchema: t.function.parameters || { type: 'object', properties: {} },
  }))
}

function extractTextFromCandidateParts(parts?: Part[]): string {
  if (!Array.isArray(parts)) return ''
  return parts
    .filter((p) => typeof p?.text === 'string' && !p?.thought)
    .map((p) => p.text as string)
    .join('')
    .trim()
}

export async function createGeminiChatTurn(params: {
  systemInstruction: string
  contents: Content[]
  tools?: OpenAIToolDef[]
  model?: string
  temperature?: number
  maxTokens?: number
  conversationId?: string | null
  isSimulator?: boolean
  service?: 'chat' | 'vision'
}): Promise<{
  ok: boolean
  text?: string
  rawModelContent?: Content
  functionCalls?: Array<{ id: string; name: string; args: Record<string, any> }>
  usage?: { inputTokens: number; outputTokens: number; cachedTokens: number }
  modelUsed?: string
  error?: string
}> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.geminiApiKey) {
    return { ok: false, error: 'GEMINI_API_KEY não configurada.' }
  }

  const model = params.model || cfg.geminiModel || 'gemini-helium'
  const ai = createGenAIClient(secrets.geminiApiKey)
  const functionDeclarations = toGeminiFunctionDeclarations(params.tools)

  try {
    const response = await ai.models.generateContent({
      model,
      contents: params.contents,
      config: {
        systemInstruction: params.systemInstruction,
        temperature: params.temperature ?? cfg.temperature ?? 0.62,
        maxOutputTokens: Math.max(params.maxTokens ?? cfg.maxOutputTokens ?? 1800, 3072),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        ...(functionDeclarations.length > 0 ? { tools: [{ functionDeclarations }] } : {}),
      },
    })

    const candidateContent = response?.candidates?.[0]?.content
    const parts = candidateContent?.parts || []
    const text = extractTextFromCandidateParts(parts)

    const rawCalls = Array.isArray(response?.functionCalls) ? response.functionCalls : []
    const functionCalls = rawCalls
      .filter((fc) => fc && fc.name)
      .map((fc, idx) => ({
        id: fc.id || `gem_call_${Date.now()}_${idx}`,
        name: String(fc.name),
        args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, any>,
      }))

    const usageMeta = response?.usageMetadata
    const inputTokens = Number(usageMeta?.promptTokenCount || 0)
    const outputTokens =
      Number(usageMeta?.candidatesTokenCount || 0) + Number(usageMeta?.thoughtsTokenCount || 0)
    const cachedTokens = Number(usageMeta?.cachedContentTokenCount || 0)

    await recordApiUsage({
      provider: 'gemini',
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
      text,
      rawModelContent: candidateContent,
      functionCalls: functionCalls.length > 0 ? functionCalls : undefined,
      usage: { inputTokens, outputTokens, cachedTokens },
      modelUsed: model,
    }
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Erro ao chamar Google Gemini API',
    }
  }
}

export async function createGeminiEmbedding(params: {
  text: string
  model?: string
  conversationId?: string | null
}): Promise<{ ok: boolean; embedding?: number[]; error?: string }> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.geminiApiKey) {
    return { ok: false, error: 'GEMINI_API_KEY não configurada.' }
  }

  const model = params.model || cfg.geminiEmbeddingModel || 'gemini-embedding-001'
  const ai = createGenAIClient(secrets.geminiApiKey)

  try {
    const res = await ai.models.embedContent({
      model,
      contents: params.text.slice(0, 8000),
    })
    const values = res?.embeddings?.[0]?.values
    if (!Array.isArray(values) || values.length === 0) {
      return { ok: false, error: 'Gemini não retornou vetor de embedding.' }
    }

    const approxTokens = Math.max(1, Math.ceil(params.text.length / 4))
    await recordApiUsage({
      provider: 'gemini',
      service: 'embedding',
      model,
      conversationId: params.conversationId,
      inputTokens: approxTokens,
    })

    return { ok: true, embedding: values }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Erro ao gerar embedding Gemini' }
  }
}

export async function transcribeAudioWithGemini(params: {
  buffer: Buffer
  mimeType?: string
  conversationId?: string | null
}): Promise<{ ok: boolean; text?: string; error?: string }> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.geminiApiKey) {
    return { ok: false, error: 'GEMINI_API_KEY não configurada.' }
  }

  const model = cfg.geminiModel || 'gemini-helium'
  const mime = (params.mimeType || 'audio/ogg').split(';')[0].trim() || 'audio/ogg'
  const ai = createGenAIClient(secrets.geminiApiKey)

  try {
    const res = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Transcreva fielmente este áudio enviado por uma família ao WhatsApp do Colégio Impacto, em português do Brasil. Retorne apenas o texto transcrito, sem comentários extras.',
            },
            {
              inlineData: {
                mimeType: mime,
                data: params.buffer.toString('base64'),
              },
            },
          ],
        },
      ],
      config: { temperature: 0.1, maxOutputTokens: 1000 },
    })

    const usageMeta = res?.usageMetadata
    await recordApiUsage({
      provider: 'gemini',
      service: 'transcription',
      model,
      conversationId: params.conversationId,
      inputTokens: Number(usageMeta?.promptTokenCount || 0),
      outputTokens: Number(usageMeta?.candidatesTokenCount || 0),
    })

    const text = extractTextFromCandidateParts(res?.candidates?.[0]?.content?.parts)
    return { ok: Boolean(text), text: text || undefined, error: text ? undefined : 'Transcrição vazia.' }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Erro na transcrição de áudio via Gemini' }
  }
}

export async function analyzeImageWithGemini(params: {
  imageBuffer: Buffer
  mimeType?: string
  caption?: string
  conversationId?: string | null
}): Promise<{ ok: boolean; summary?: string; error?: string }> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.geminiApiKey) {
    return { ok: false, error: 'GEMINI_API_KEY não configurada.' }
  }

  const model = cfg.geminiVisionModel || cfg.geminiModel || 'gemini-helium'
  const mime = (params.mimeType || 'image/jpeg').split(';')[0].trim() || 'image/jpeg'
  const ai = createGenAIClient(secrets.geminiApiKey)

  try {
    const res = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Descreva objetivamente em português esta imagem enviada no atendimento do Colégio Impacto para que a assistente responda com precisão.${
                params.caption ? ` Legenda do usuário: "${params.caption}"` : ''
              }`,
            },
            {
              inlineData: {
                mimeType: mime,
                data: params.imageBuffer.toString('base64'),
              },
            },
          ],
        },
      ],
      config: { temperature: 0.2, maxOutputTokens: 350 },
    })

    const usageMeta = res?.usageMetadata
    await recordApiUsage({
      provider: 'gemini',
      service: 'vision',
      model,
      conversationId: params.conversationId,
      inputTokens: Number(usageMeta?.promptTokenCount || 0),
      outputTokens: Number(usageMeta?.candidatesTokenCount || 0),
    })

    const summary = extractTextFromCandidateParts(res?.candidates?.[0]?.content?.parts)
    return { ok: Boolean(summary), summary: summary || undefined }
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Erro ao analisar imagem via Gemini' }
  }
}

export async function testGeminiConnection(): Promise<{
  ok: boolean
  model?: string
  embeddingModel?: string
  reply?: string
  error?: string
}> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  if (!secrets.geminiApiKey) {
    return { ok: false, error: 'GEMINI_API_KEY não configurada.' }
  }

  const model = cfg.geminiModel || 'gemini-helium'
  const ai = createGenAIClient(secrets.geminiApiKey)

  try {
    const res = await ai.models.generateContent({
      model,
      contents: 'Responda apenas: OK',
      config: {
        temperature: 0,
        maxOutputTokens: 128,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    })
    const reply = extractTextFromCandidateParts(res?.candidates?.[0]?.content?.parts) || 'OK'
    return {
      ok: true,
      model,
      embeddingModel: cfg.geminiEmbeddingModel || 'gemini-embedding-001',
      reply,
    }
  } catch (err: any) {
    return { ok: false, model, error: err?.message || 'Falha ao conectar na Google Gemini API' }
  }
}

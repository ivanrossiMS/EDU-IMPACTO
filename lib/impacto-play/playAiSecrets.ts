import { GoogleGenAI, ThinkingLevel } from '@google/genai'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  decryptSecretString,
  encryptSecretString,
  maskSecretValue,
} from '@/lib/server/atendimento-ia/configStore'

export const IMPACTO_PLAY_AI_SECRETS_KEY = 'impacto_play_ai_secrets_v1'

export type PlayAiKeySource = 'panel' | 'env_dedicated' | 'env_global' | 'none'

interface StoredPlayAiSecrets {
  geminiApiKey?: string
  updatedAt?: string
  updatedByName?: string
}

export interface PlayAiKeyStatus {
  configured: boolean
  source: PlayAiKeySource
  maskedKey: string
  hasPanelKey: boolean
  panelKeyMasked: string
  hasDedicatedEnv: boolean
  hasGlobalEnv: boolean
  updatedAt?: string
  updatedByName?: string
}

const CACHE_TTL_MS = 15_000

const g = globalThis as unknown as {
  __impactoPlayAiSecretsCache?: {
    stored: StoredPlayAiSecrets
    expiresAt: number
  } | null
}

export function invalidateImpactoPlayAiSecretsCache() {
  g.__impactoPlayAiSecretsCache = null
}

async function readStoredPlayAiSecrets(options?: { bypassCache?: boolean }): Promise<StoredPlayAiSecrets> {
  if (
    !options?.bypassCache &&
    g.__impactoPlayAiSecretsCache &&
    g.__impactoPlayAiSecretsCache.expiresAt > Date.now()
  ) {
    return g.__impactoPlayAiSecretsCache.stored
  }

  try {
    const sb = getAdminClient()
    const { data, error } = await sb
      .from('configuracoes')
      .select('valor, updated_at')
      .eq('chave', IMPACTO_PLAY_AI_SECRETS_KEY)
      .maybeSingle()

    if (error || !data?.valor || typeof data.valor !== 'object') {
      const empty: StoredPlayAiSecrets = {}
      g.__impactoPlayAiSecretsCache = { stored: empty, expiresAt: Date.now() + CACHE_TTL_MS }
      return empty
    }

    const raw = data.valor as Record<string, unknown>
    const stored: StoredPlayAiSecrets = {
      geminiApiKey: typeof raw.geminiApiKey === 'string' ? raw.geminiApiKey : '',
      updatedAt:
        typeof raw.updatedAt === 'string'
          ? raw.updatedAt
          : typeof data.updated_at === 'string'
            ? data.updated_at
            : undefined,
      updatedByName: typeof raw.updatedByName === 'string' ? raw.updatedByName : undefined,
    }
    g.__impactoPlayAiSecretsCache = { stored, expiresAt: Date.now() + CACHE_TTL_MS }
    return stored
  } catch {
    return {}
  }
}

function resolveKeyFromStored(stored: StoredPlayAiSecrets): {
  apiKey: string
  source: PlayAiKeySource
  panelKey: string
  dedicatedEnvKey: string
  globalEnvKey: string
} {
  const panelKey = decryptSecretString(stored.geminiApiKey || '').trim()
  const dedicatedEnvKey = (process.env.IMPACTO_PLAY_GEMINI_API_KEY || '').trim()
  const globalEnvKey = (process.env.GEMINI_API_KEY || '').trim()

  if (panelKey) {
    return { apiKey: panelKey, source: 'panel', panelKey, dedicatedEnvKey, globalEnvKey }
  }
  if (dedicatedEnvKey) {
    return { apiKey: dedicatedEnvKey, source: 'env_dedicated', panelKey, dedicatedEnvKey, globalEnvKey }
  }
  if (globalEnvKey) {
    return { apiKey: globalEnvKey, source: 'env_global', panelKey, dedicatedEnvKey, globalEnvKey }
  }
  return { apiKey: '', source: 'none', panelKey, dedicatedEnvKey, globalEnvKey }
}

/**
 * Resolve a Gemini API key exclusiva do Impacto Play.
 * Ordem de prioridade:
 * 1. Chave configurada no painel web do Impacto Play (criptografada no banco)
 * 2. Variável de ambiente dedicada IMPACTO_PLAY_GEMINI_API_KEY
 * 3. Fallback global GEMINI_API_KEY
 */
export async function getImpactoPlayGeminiApiKey(): Promise<string> {
  const stored = await readStoredPlayAiSecrets()
  return resolveKeyFromStored(stored).apiKey
}

export async function getImpactoPlayAiStatus(): Promise<PlayAiKeyStatus> {
  const stored = await readStoredPlayAiSecrets({ bypassCache: true })
  const resolved = resolveKeyFromStored(stored)

  return {
    configured: Boolean(resolved.apiKey),
    source: resolved.source,
    maskedKey: maskSecretValue(resolved.apiKey),
    hasPanelKey: Boolean(resolved.panelKey),
    panelKeyMasked: maskSecretValue(resolved.panelKey),
    hasDedicatedEnv: Boolean(resolved.dedicatedEnvKey),
    hasGlobalEnv: Boolean(resolved.globalEnvKey),
    updatedAt: stored.updatedAt,
    updatedByName: stored.updatedByName,
  }
}

export async function saveImpactoPlayGeminiApiKey(
  rawApiKey: string,
  actor?: { displayName?: string }
): Promise<PlayAiKeyStatus> {
  const trimmed = String(rawApiKey || '').trim()
  const now = new Date().toISOString()
  const payload: StoredPlayAiSecrets = {
    geminiApiKey: trimmed ? encryptSecretString(trimmed) : '',
    updatedAt: now,
    updatedByName: actor?.displayName || 'Administrador',
  }

  const sb = getAdminClient()
  const { error } = await sb.from('configuracoes').upsert(
    {
      chave: IMPACTO_PLAY_AI_SECRETS_KEY,
      valor: payload,
      updated_at: now,
    },
    { onConflict: 'chave' }
  )

  if (error) {
    throw new Error(error.message || 'Erro ao salvar chave Gemini do Impacto Play.')
  }

  invalidateImpactoPlayAiSecretsCache()
  return getImpactoPlayAiStatus()
}

const TEST_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'] as const

export async function testImpactoPlayGeminiKey(overrideKey?: string): Promise<{
  ok: boolean
  model?: string
  reply?: string
  latencyMs: number
  source: PlayAiKeySource | 'override'
  maskedKey: string
  error?: string
}> {
  const startMs = Date.now()
  const cleanOverride = String(overrideKey || '').trim()
  let apiKey = cleanOverride
  let source: PlayAiKeySource | 'override' = 'override'

  if (!apiKey) {
    const stored = await readStoredPlayAiSecrets({ bypassCache: true })
    const resolved = resolveKeyFromStored(stored)
    apiKey = resolved.apiKey
    source = resolved.source
  }

  if (!apiKey) {
    return {
      ok: false,
      latencyMs: Date.now() - startMs,
      source,
      maskedKey: '',
      error: 'Nenhuma chave Gemini configurada para o Impacto Play.',
    }
  }

  const ai = new GoogleGenAI({ apiKey })
  let lastError = 'Falha ao conectar na Google Gemini API.'

  for (const model of TEST_MODELS) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: 'Responda apenas: OK',
        config: {
          temperature: 0,
          maxOutputTokens: 64,
          ...(model.startsWith('gemini-helium') || model.startsWith('gemini-4') || model.startsWith('gemini-3')
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } }
            : {}),
        },
      })
      const reply = String(res?.text || '').trim() || 'OK'
      return {
        ok: true,
        model,
        reply,
        latencyMs: Date.now() - startMs,
        source,
        maskedKey: maskSecretValue(apiKey),
      }
    } catch (err: any) {
      lastError = String(err?.message || 'Erro Gemini').slice(0, 300)
      const low = lastError.toLowerCase()
      if (low.includes('api key') || low.includes('permission') || low.includes('unauthenticated')) {
        break
      }
    }
  }

  return {
    ok: false,
    latencyMs: Date.now() - startMs,
    source,
    maskedKey: maskSecretValue(apiKey),
    error: lastError,
  }
}

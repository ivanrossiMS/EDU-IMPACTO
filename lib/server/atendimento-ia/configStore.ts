import crypto from 'crypto'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  ActiveAiProvider,
  AtendimentoAIConfig,
  AtendimentoIntegrationsMasked,
  DEFAULT_ATENDIMENTO_AI_CONFIG,
  estimateGeminiCostUsd,
  estimateOpenAICostUsd,
} from '@/lib/atendimento-ia/types'

export const ATENDIMENTO_IA_CONFIG_KEY = 'atendimento_ia_config_v1'
export const ATENDIMENTO_IA_SECRETS_KEY = 'atendimento_ia_secrets_v1'

export interface AtendimentoSecretsPlain {
  geminiApiKey: string
  openaiApiKey: string
  whatsappAccessToken: string
  whatsappPhoneNumberId: string
  whatsappWabaId: string
  whatsappBusinessPhoneDisplay: string
  whatsappAppSecret: string
  whatsappVerifyToken: string
}

const EMPTY_SECRETS: AtendimentoSecretsPlain = {
  geminiApiKey: '',
  openaiApiKey: '',
  whatsappAccessToken: '',
  whatsappPhoneNumberId: '',
  whatsappWabaId: '',
  whatsappBusinessPhoneDisplay: '',
  whatsappAppSecret: '',
  whatsappVerifyToken: '',
}

function getEncryptionKeys(): Buffer[] {
  const ordered = [
    process.env.ATENDIMENTO_IA_ENCRYPTION_KEY,
    process.env.APP_ENCRYPTION_KEY,
    process.env.JWT_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.LEGACY_ENCRYPTION_KEY,
    process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY,
  ]
  const unique = Array.from(new Set(ordered.filter((s): s is string => Boolean(s && s.trim())).map(s => s.trim())))
  const materials = unique.length > 0 ? unique : ['impacto-edu-atendimento-ia-fallback-key-change-me']
  return materials.map(m => crypto.createHash('sha256').update(m).digest())
}

export function encryptSecretString(plain: string): string {
  if (!plain) return ''
  const key = getEncryptionKeys()[0]
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`
}

export function decryptSecretString(payload: string): string {
  if (!payload || typeof payload !== 'string') return ''
  if (!payload.startsWith('enc:v1:')) return payload
  const [, , ivB64, tagB64, dataB64] = payload.split(':')
  if (!ivB64 || !tagB64 || !dataB64) return ''
  const iv = Buffer.from(ivB64, 'base64')
  const tag = Buffer.from(tagB64, 'base64')
  const encrypted = Buffer.from(dataB64, 'base64')
  for (const key of getEncryptionKeys()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
      decipher.setAuthTag(tag)
      const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
      return decrypted.toString('utf8')
    } catch {
      // Try next key in rotation chain
    }
  }
  return ''
}

export function maskSecretValue(val: string): string {
  if (!val) return ''
  const clean = val.trim()
  if (clean.length <= 8) return '••••••••'
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`
}

let cachedAiConfig: { value: AtendimentoAIConfig; expiresAt: number } | null = null

export function invalidateAtendimentoConfigCache() {
  cachedAiConfig = null
}

export async function getAtendimentoAIConfig(): Promise<AtendimentoAIConfig> {
  if (cachedAiConfig && cachedAiConfig.expiresAt > Date.now()) {
    return cachedAiConfig.value
  }

  try {
    const supabase = getAdminClient()
    const { data } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', ATENDIMENTO_IA_CONFIG_KEY)
      .maybeSingle()

    const merged: AtendimentoAIConfig = {
      ...DEFAULT_ATENDIMENTO_AI_CONFIG,
      ...(data?.valor && typeof data.valor === 'object' ? data.valor : {}),
    }
    cachedAiConfig = { value: merged, expiresAt: Date.now() + 20_000 }
    return merged
  } catch {
    return { ...DEFAULT_ATENDIMENTO_AI_CONFIG }
  }
}

export async function saveAtendimentoAIConfig(
  partial: Partial<AtendimentoAIConfig>
): Promise<AtendimentoAIConfig> {
  const current = await getAtendimentoAIConfig()
  const next: AtendimentoAIConfig = {
    ...current,
    ...partial,
  }
  const supabase = getAdminClient()
  const { error } = await supabase.from('configuracoes').upsert({
    chave: ATENDIMENTO_IA_CONFIG_KEY,
    valor: next,
    updated_at: new Date().toISOString(),
  })
  if (error) throw new Error(error.message)
  cachedAiConfig = { value: next, expiresAt: Date.now() + 20_000 }
  return next
}

export async function getAtendimentoSecrets(): Promise<AtendimentoSecretsPlain> {
  const supabase = getAdminClient()
  let dbVal: Record<string, string> = {}
  try {
    const { data } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', ATENDIMENTO_IA_SECRETS_KEY)
      .maybeSingle()
    if (data?.valor && typeof data.valor === 'object') {
      dbVal = data.valor as Record<string, string>
    }
  } catch {
    dbVal = {}
  }

  return {
    geminiApiKey:
      process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim() ||
      decryptSecretString(dbVal.geminiApiKey || ''),
    openaiApiKey: process.env.OPENAI_API_KEY?.trim() || decryptSecretString(dbVal.openaiApiKey || ''),
    whatsappAccessToken:
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() || decryptSecretString(dbVal.whatsappAccessToken || ''),
    whatsappPhoneNumberId:
      process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || String(dbVal.whatsappPhoneNumberId || '').trim(),
    whatsappWabaId:
      process.env.WHATSAPP_WABA_ID?.trim() || String(dbVal.whatsappWabaId || '').trim(),
    whatsappBusinessPhoneDisplay:
      process.env.WHATSAPP_BUSINESS_PHONE_DISPLAY?.trim() ||
      String(dbVal.whatsappBusinessPhoneDisplay || '').trim(),
    whatsappAppSecret:
      process.env.WHATSAPP_APP_SECRET?.trim() || decryptSecretString(dbVal.whatsappAppSecret || ''),
    whatsappVerifyToken:
      process.env.WHATSAPP_VERIFY_TOKEN?.trim() ||
      String(dbVal.whatsappVerifyToken || '').trim() ||
      'impacto_edu_whatsapp_verify_2027',
  }
}

export function resolveActiveAiProvider(
  cfg: Pick<AtendimentoAIConfig, 'aiProvider'>,
  secrets: Pick<AtendimentoSecretsPlain, 'geminiApiKey' | 'openaiApiKey'>
): ActiveAiProvider | 'none' {
  const hasGemini = Boolean(secrets.geminiApiKey)
  const hasOpenAi = Boolean(secrets.openaiApiKey)
  if (cfg.aiProvider === 'gemini') {
    if (hasGemini) return 'gemini'
    return hasOpenAi ? 'openai' : 'none'
  }
  if (cfg.aiProvider === 'openai') {
    if (hasOpenAi) return 'openai'
    return hasGemini ? 'gemini' : 'none'
  }
  if (hasGemini) return 'gemini'
  if (hasOpenAi) return 'openai'
  return 'none'
}

export async function getMaskedIntegrations(): Promise<AtendimentoIntegrationsMasked> {
  const [cfg, secrets] = await Promise.all([getAtendimentoAIConfig(), getAtendimentoSecrets()])
  const supabase = getAdminClient()
  let dbVal: Record<string, string> = {}
  try {
    const { data } = await supabase
      .from('configuracoes')
      .select('valor')
      .eq('chave', ATENDIMENTO_IA_SECRETS_KEY)
      .maybeSingle()
    if (data?.valor && typeof data.valor === 'object') {
      dbVal = data.valor as Record<string, string>
    }
  } catch {}

  const envGemini = Boolean(process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim())
  const dbGemini = Boolean(decryptSecretString(dbVal.geminiApiKey || ''))
  const envOpenAi = Boolean(process.env.OPENAI_API_KEY?.trim())
  const dbOpenAi = Boolean(decryptSecretString(dbVal.openaiApiKey || ''))
  const envWa = Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim())
  const dbWa = Boolean(decryptSecretString(dbVal.whatsappAccessToken || ''))

  return {
    activeAiProvider: resolveActiveAiProvider(cfg, secrets),
    geminiKeyConfigured: Boolean(secrets.geminiApiKey),
    geminiKeyMasked: maskSecretValue(secrets.geminiApiKey),
    geminiKeySource: envGemini ? 'env' : dbGemini ? 'db' : 'none',
    openaiKeyConfigured: Boolean(secrets.openaiApiKey),
    openaiKeyMasked: maskSecretValue(secrets.openaiApiKey),
    openaiKeySource: envOpenAi ? 'env' : dbOpenAi ? 'db' : 'none',
    whatsappTokenConfigured: Boolean(secrets.whatsappAccessToken),
    whatsappTokenMasked: maskSecretValue(secrets.whatsappAccessToken),
    whatsappTokenSource: envWa ? 'env' : dbWa ? 'db' : 'none',
    whatsappPhoneNumberId: secrets.whatsappPhoneNumberId,
    whatsappWabaId: secrets.whatsappWabaId,
    whatsappBusinessPhoneDisplay: secrets.whatsappBusinessPhoneDisplay,
    whatsappAppSecretConfigured: Boolean(secrets.whatsappAppSecret),
    whatsappVerifyToken: secrets.whatsappVerifyToken,
  }
}

export async function saveAtendimentoSecrets(
  input: Partial<AtendimentoSecretsPlain>
): Promise<AtendimentoIntegrationsMasked> {
  const supabase = getAdminClient()
  const { data } = await supabase
    .from('configuracoes')
    .select('valor')
    .eq('chave', ATENDIMENTO_IA_SECRETS_KEY)
    .maybeSingle()

  const currentDb: Record<string, string> =
    data?.valor && typeof data.valor === 'object' ? { ...(data.valor as any) } : { ...EMPTY_SECRETS }

  if (typeof input.geminiApiKey === 'string') {
    const trimmed = input.geminiApiKey.trim()
    currentDb.geminiApiKey = trimmed ? encryptSecretString(trimmed) : ''
  }
  if (typeof input.openaiApiKey === 'string') {
    const trimmed = input.openaiApiKey.trim()
    currentDb.openaiApiKey = trimmed ? encryptSecretString(trimmed) : ''
  }
  if (typeof input.whatsappAccessToken === 'string') {
    const trimmed = input.whatsappAccessToken.trim()
    currentDb.whatsappAccessToken = trimmed ? encryptSecretString(trimmed) : ''
  }
  if (typeof input.whatsappAppSecret === 'string') {
    const trimmed = input.whatsappAppSecret.trim()
    currentDb.whatsappAppSecret = trimmed ? encryptSecretString(trimmed) : ''
  }
  if (typeof input.whatsappPhoneNumberId === 'string') {
    currentDb.whatsappPhoneNumberId = input.whatsappPhoneNumberId.trim()
  }
  if (typeof input.whatsappWabaId === 'string') {
    currentDb.whatsappWabaId = input.whatsappWabaId.trim()
  }
  if (typeof input.whatsappBusinessPhoneDisplay === 'string') {
    currentDb.whatsappBusinessPhoneDisplay = input.whatsappBusinessPhoneDisplay.trim()
  }
  if (typeof input.whatsappVerifyToken === 'string' && input.whatsappVerifyToken.trim()) {
    currentDb.whatsappVerifyToken = input.whatsappVerifyToken.trim()
  }

  const { error } = await supabase.from('configuracoes').upsert({
    chave: ATENDIMENTO_IA_SECRETS_KEY,
    valor: currentDb,
    updated_at: new Date().toISOString(),
  })
  if (error) throw new Error(error.message)

  return getMaskedIntegrations()
}

export const REQUIRED_ATENDIMENTO_TABLES = [
  'atendimento_ia_departments',
  'atendimento_ia_contacts',
  'atendimento_ia_conversations',
  'atendimento_ia_messages',
  'atendimento_ia_leads',
  'atendimento_ia_visits',
  'atendimento_ia_kb_items',
  'atendimento_ia_kb_chunks',
  'atendimento_ia_media_kit',
  'atendimento_ia_campaigns',
  'atendimento_ia_campaign_recipients',
  'atendimento_ia_followup_rules',
  'atendimento_ia_api_usage',
  'atendimento_ia_audit_logs',
] as const

export async function checkAtendimentoSchemaHealth(): Promise<{
  ready: boolean
  missingTables: string[]
  checkedTables: Record<string, boolean>
}> {
  const supabase = getAdminClient()
  const checkedTables: Record<string, boolean> = {}
  const missingTables: string[] = []

  await Promise.all(
    REQUIRED_ATENDIMENTO_TABLES.map(async (tbl) => {
      try {
        const { error } = await supabase.from(tbl).select('id').limit(1)
        const exists = !error || !/does not exist|schema cache|Could not find the table/i.test(error.message)
        checkedTables[tbl] = exists
        if (!exists) missingTables.push(tbl)
      } catch {
        checkedTables[tbl] = false
        missingTables.push(tbl)
      }
    })
  )

  return {
    ready: missingTables.length === 0,
    missingTables,
    checkedTables,
  }
}

export function isSchemaMissingError(err: any): boolean {
  const msg = String(err?.message || err || '')
  return /does not exist|schema cache|Could not find the table/i.test(msg)
}

export async function recordAtendimentoAudit(entry: {
  actorType: 'ai' | 'staff' | 'system' | 'webhook'
  actorId?: string | null
  actorName?: string
  action: string
  entityType: string
  entityId?: string | null
  conversationId?: string | null
  phoneE164?: string | null
  summary: string
  payload?: Record<string, any>
  lgpdSensitive?: boolean
}) {
  try {
    const supabase = getAdminClient()
    await supabase.from('atendimento_ia_audit_logs').insert({
      actor_type: entry.actorType,
      actor_id: entry.actorId || null,
      actor_name: entry.actorName || '',
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId || null,
      conversation_id: entry.conversationId || null,
      phone_e164: entry.phoneE164 || null,
      summary: entry.summary,
      payload: entry.payload || {},
      lgpd_sensitive: Boolean(entry.lgpdSensitive),
    })
  } catch {
    // Nunca quebra fluxo principal se tabela ainda não foi migrada
  }
}

export async function recordApiUsage(params: {
  provider: 'openai' | 'gemini' | 'whatsapp'
  service: 'chat' | 'transcription' | 'vision' | 'embedding' | 'whatsapp_message'
  model: string
  conversationId?: string | null
  isSimulator?: boolean
  inputTokens?: number
  outputTokens?: number
  cachedTokens?: number
  audioSeconds?: number
  messageCount?: number
  costUsdOverride?: number
  metadata?: Record<string, any>
}) {
  try {
    const cfg = await getAtendimentoAIConfig()
    const rate = cfg.usdToBrlRate || 5.8
    const costUsd =
      params.costUsdOverride !== undefined
        ? params.costUsdOverride
        : params.provider === 'gemini'
          ? estimateGeminiCostUsd({
              model: params.model,
              inputTokens: params.inputTokens,
              outputTokens: params.outputTokens,
              cachedTokens: params.cachedTokens,
            })
          : params.provider === 'openai'
            ? estimateOpenAICostUsd({
                model: params.model,
                inputTokens: params.inputTokens,
                outputTokens: params.outputTokens,
                cachedTokens: params.cachedTokens,
                audioSeconds: params.audioSeconds,
              })
            : 0
    const costBrl = Number((costUsd * rate).toFixed(6))

    const supabase = getAdminClient()
    const baseRow = {
      provider: params.provider,
      service: params.service,
      model: params.model,
      conversation_id: params.conversationId || null,
      is_simulator: Boolean(params.isSimulator),
      input_tokens: params.inputTokens || 0,
      output_tokens: params.outputTokens || 0,
      cached_tokens: params.cachedTokens || 0,
      audio_seconds: params.audioSeconds || 0,
      message_count: params.messageCount || 0,
      cost_usd: costUsd,
      cost_brl: costBrl,
      metadata: { ...(params.metadata || {}), actualProvider: params.provider },
    }
    const { error } = await supabase.from('atendimento_ia_api_usage').insert(baseRow)
    // Fallback automático se a constraint SQL antiga ainda aceitar apenas ('openai', 'whatsapp')
    if (error && params.provider === 'gemini') {
      await supabase.from('atendimento_ia_api_usage').insert({
        ...baseRow,
        provider: 'openai',
      })
    }
  } catch {
    // Não interrompe atendimento em caso de falha de telemetria
  }
}

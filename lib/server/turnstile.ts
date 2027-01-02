import crypto from 'crypto'

const TURNSTILE_VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const DEFAULT_PROOF_MAX_AGE_MS = 90_000

export interface TurnstileVerificationResult {
  ok: boolean
  skipped?: boolean
  error?: string
  errorCodes?: string[]
}

export function isTurnstileEnabled(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim())
}

export function extractClientIp(request: Request): string | undefined {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first && first.toLowerCase() !== 'unknown') return first
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp && realIp.toLowerCase() !== 'unknown') return realIp
  return undefined
}

export function sanitizeCaptchaToken(token: unknown): string | undefined {
  if (typeof token !== 'string') return undefined
  const trimmed = token.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export async function verifyTurnstileToken(
  token: unknown,
  remoteIp?: string
): Promise<TurnstileVerificationResult> {
  if (!isTurnstileEnabled()) {
    return { ok: true, skipped: true }
  }

  const secret = process.env.TURNSTILE_SECRET_KEY!.trim()
  const cleanToken = sanitizeCaptchaToken(token)
  if (!cleanToken) {
    return {
      ok: false,
      error: 'Confirme a verificação de segurança (CAPTCHA) antes de continuar.',
    }
  }

  try {
    const params = new URLSearchParams()
    params.append('secret', secret)
    params.append('response', cleanToken)
    if (remoteIp && remoteIp.toLowerCase() !== 'unknown') {
      params.append('remoteip', remoteIp)
    }

    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(8000),
    })

    const data = await res.json().catch(() => null)
    if (res.ok && data?.success === true) {
      return { ok: true }
    }

    const errorCodes = Array.isArray(data?.['error-codes'])
      ? data['error-codes'].map((c: unknown) => String(c))
      : undefined

    return {
      ok: false,
      error: 'Verificação de segurança (CAPTCHA) expirada ou inválida. Tente novamente.',
      errorCodes,
    }
  } catch {
    return {
      ok: false,
      error: 'Verificação de segurança (CAPTCHA) expirada ou inválida. Tente novamente.',
    }
  }
}

export function isSupabaseCaptchaError(error: any): boolean {
  if (!error) return false
  const msg = String(error?.message || '').toLowerCase()
  const code = String(error?.code || '').toLowerCase()
  return msg.includes('captcha') || code.includes('captcha')
}

export function getSupabaseCaptchaErrorMessage(
  cleanCaptchaToken?: string,
  fallbackMessage = 'Verificação de segurança (CAPTCHA) expirada ou inválida. Aguarde um instante e tente novamente.'
): string {
  const hasSiteKey = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim())
  if (!cleanCaptchaToken && !hasSiteKey) {
    console.error(
      '[Turnstile] Supabase Auth rejeitou a autenticação por falta de CAPTCHA, mas NEXT_PUBLIC_TURNSTILE_SITE_KEY não está configurada neste ambiente.'
    )
    if (process.env.NODE_ENV !== 'production') {
      return 'O Supabase Auth exige CAPTCHA, mas NEXT_PUBLIC_TURNSTILE_SITE_KEY não está configurada no .env.local. Adicione as chaves do Cloudflare Turnstile e reinicie o servidor.'
    }
    return 'Verificação de segurança (CAPTCHA) indisponível neste ambiente. Recarregue a página ou contate o suporte.'
  }
  return fallbackMessage
}

function getActiveProofSecret(): string {
  const secret = (process.env.APP_HMAC_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
  if (!secret) {
    throw new Error('APP_HMAC_SECRET ou SUPABASE_SERVICE_ROLE_KEY não configurado para assinar prova de senha.')
  }
  return secret
}

function getCandidateProofSecrets(): string[] {
  return Array.from(
    new Set(
      [
        process.env.APP_HMAC_SECRET,
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        process.env.LEGACY_APP_HMAC_SECRET,
        process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY,
      ]
        .map((v) => v?.trim() || '')
        .filter(Boolean)
    )
  )
}

function computeProofHmac(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`recent-pw:${payloadB64}`).digest('base64url')
}

/**
 * Gera prova efêmera de verificação recente de senha para evitar segundo
 * signInWithPassword no fluxo de assinatura do Regimento Interno quando Turnstile está ativo.
 */
export function signRecentPasswordProof(userId: string): string {
  const payloadB64 = Buffer.from(JSON.stringify({ uid: userId, iat: Date.now() }), 'utf8').toString('base64url')
  const sig = computeProofHmac(payloadB64, getActiveProofSecret())
  return `${payloadB64}.${sig}`
}

export function verifyRecentPasswordProof(
  token: unknown,
  expectedUserId: string,
  maxAgeMs: number = DEFAULT_PROOF_MAX_AGE_MS
): boolean {
  if (typeof token !== 'string' || !expectedUserId) return false
  const parts = token.trim().split('.')
  if (parts.length !== 2) return false
  const [payloadB64, providedSig] = parts
  if (!payloadB64 || !providedSig) return false

  const secrets = getCandidateProofSecrets()
  if (secrets.length === 0) return false

  const providedBuf = Buffer.from(providedSig, 'utf8')
  const sigValid = secrets.some((secret) => {
    const expectedSig = computeProofHmac(payloadB64, secret)
    const expectedBuf = Buffer.from(expectedSig, 'utf8')
    if (expectedBuf.length !== providedBuf.length) return false
    return crypto.timingSafeEqual(expectedBuf, providedBuf)
  })
  if (!sigValid) return false

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
    if (!parsed || parsed.uid !== expectedUserId) return false
    const iat = Number(parsed.iat)
    if (!Number.isFinite(iat)) return false
    const now = Date.now()
    if (iat > now + 5000) return false
    if (now - iat > maxAgeMs) return false
    return true
  } catch {
    return false
  }
}

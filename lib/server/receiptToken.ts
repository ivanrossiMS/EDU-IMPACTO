import { createHmac, timingSafeEqual } from 'crypto'

function getSigningSecrets(): string[] {
  const ordered = [
    process.env.RECEIPT_SIGNING_SECRET,
    process.env.APP_HMAC_SECRET,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.LEGACY_HMAC_SECRET,
    process.env.LEGACY_SUPABASE_SERVICE_ROLE_KEY,
    process.env.MERCADOPAGO_ACCESS_TOKEN,
  ]
  const unique = Array.from(new Set(ordered.filter((s): s is string => Boolean(s && s.trim())).map(s => s.trim())))
  return unique.length > 0 ? unique : ['impacto-edu-receipt-fallback-secret']
}

function signWithSecret(destinatarioId: string, secret: string): string {
  const cleanId = String(destinatarioId || '').trim()
  return createHmac('sha256', secret)
    .update(`cobranca_receipt:${cleanId}`)
    .digest('hex')
    .slice(0, 32)
}

export function signCobrancaReceiptToken(destinatarioId: string): string {
  return signWithSecret(destinatarioId, getSigningSecrets()[0])
}

export function verifyCobrancaReceiptToken(destinatarioId: string, token: string | null | undefined): boolean {
  const cleanId = String(destinatarioId || '').trim()
  const cleanToken = String(token || '').trim()
  if (!cleanId || !cleanToken) return false

  const b = Buffer.from(cleanToken, 'utf8')
  for (const secret of getSigningSecrets()) {
    const expected = signWithSecret(cleanId, secret)
    const a = Buffer.from(expected, 'utf8')
    if (a.length === b.length && timingSafeEqual(a, b)) {
      return true
    }
  }
  return false
}

export function buildCobrancaReceiptPath(destinatarioId: string): string {
  const cleanId = String(destinatarioId || '').trim()
  const sig = signCobrancaReceiptToken(cleanId)
  return `/recibo/cobranca/${encodeURIComponent(cleanId)}?sig=${sig}`
}

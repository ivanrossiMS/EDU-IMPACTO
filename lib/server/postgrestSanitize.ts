import crypto from 'crypto'

/**
 * Sanitiza e coloca entre aspas duplas um valor para interpolação segura
 * em filtros `.or(...)` do PostgREST, impedindo injeção via `,`, `(`, `)` ou `"`.
 */
export function quotePostgrestValue(raw: unknown): string {
  const clean = String(raw ?? '')
    .trim()
    .replace(/[\r\n\0]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
  return `"${clean}"`
}

/**
 * Comparação em tempo constante para tokens/segredos de servidor (webhooks, crons, daemons).
 */
export function timingSafeTokenEqual(provided: string | null | undefined, expected: string | null | undefined): boolean {
  const a = String(provided ?? '').trim()
  const b = String(expected ?? '').trim()
  if (!a || !b) return false
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Extrai Bearer token ou header customizado de forma segura.
 */
export function extractBearerOrHeaderToken(req: Request, extraHeaders: string[] = []): string {
  for (const h of extraHeaders) {
    const val = req.headers.get(h)
    if (val && val.trim()) return val.trim()
  }
  const auth = req.headers.get('authorization') || ''
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim()
  }
  return ''
}

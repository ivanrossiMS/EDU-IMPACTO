const SAFE_RASTER_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
])

const GENERIC_BINARY_MIMES = new Set([
  'binary/octet-stream',
  'application/octet-stream',
  'octet-stream',
])

const UNHEALTHY_HOST_TTL_MS = 15 * 60_000
const UNHEALTHY_HOST_MAX = 200
const FAILURE_WINDOW_MS = 60_000
const FAILURE_THRESHOLD = 3
const VERIFIED_URL_TTL_MS = 10 * 60_000
const VERIFIED_URL_MAX = 500
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

const DEFAULT_PROBE_HEADERS = {
  'User-Agent': 'ImpactoGeoGuess/1.0 (+https://colegioimpacto.edu.br; educational-app)',
  Accept: 'image/avif,image/webp,image/jpeg,image/png,*/*',
} as const

const gGeoMediaHealth = globalThis as unknown as {
  __impactoGeoUnhealthyMediaHosts?: Map<string, number>
  __impactoGeoMediaHostFailures?: Map<string, { count: number; windowStart: number }>
  __impactoGeoVerifiedMediaUrls?: Map<string, number>
}

function getUnhealthyMediaHosts(): Map<string, number> {
  if (!gGeoMediaHealth.__impactoGeoUnhealthyMediaHosts) {
    gGeoMediaHealth.__impactoGeoUnhealthyMediaHosts = new Map<string, number>()
  }
  return gGeoMediaHealth.__impactoGeoUnhealthyMediaHosts
}

function getHostFailures(): Map<string, { count: number; windowStart: number }> {
  if (!gGeoMediaHealth.__impactoGeoMediaHostFailures) {
    gGeoMediaHealth.__impactoGeoMediaHostFailures = new Map()
  }
  return gGeoMediaHealth.__impactoGeoMediaHostFailures
}

function getVerifiedMediaUrls(): Map<string, number> {
  if (!gGeoMediaHealth.__impactoGeoVerifiedMediaUrls) {
    gGeoMediaHealth.__impactoGeoVerifiedMediaUrls = new Map<string, number>()
  }
  return gGeoMediaHealth.__impactoGeoVerifiedMediaUrls
}

export function isCoreGeoFallbackHost(rawUrl: string): boolean {
  try {
    const h = new URL(rawUrl).hostname.toLowerCase()
    return (
      h === 'upload.wikimedia.org' ||
      h === 'thumb.wikimedia.org' ||
      h === 'server.arcgisonline.com' ||
      h === 'maps.googleapis.com' ||
      h === 'api.panoramax.xyz' ||
      h.endsWith('.fbcdn.net')
    )
  } catch {
    return false
  }
}

export function clearGeoMediaHealthCachesForTests(): void {
  getUnhealthyMediaHosts().clear()
  getHostFailures().clear()
  getVerifiedMediaUrls().clear()
}

export async function fetchWithSafeGeoRedirects(params: {
  url: string
  init: RequestInit
  validateUrl: (candidate: string) => boolean
  fetcher?: typeof fetch
  maxRedirects?: number
}): Promise<Response | null> {
  const doFetch = params.fetcher || fetch
  const maxRedirects = params.maxRedirects ?? 3
  let currentUrl = params.url

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (!params.validateUrl(currentUrl)) return null
    const res = await doFetch(currentUrl, {
      ...params.init,
      redirect: 'manual',
    })
    if (REDIRECT_STATUSES.has(res.status)) {
      const loc = res.headers.get('location')
      await safeCancelBody(res.body)
      if (!loc || hop === maxRedirects) return null
      try {
        currentUrl = new URL(loc, currentUrl).toString()
      } catch {
        return null
      }
      continue
    }
    return res
  }
  return null
}

export function normalizeDeclaredImageMime(rawContentType: string | null | undefined): string | null {
  if (!rawContentType) return null
  const base = rawContentType.split(';')[0].trim().toLowerCase()
  if (!base) return null
  const normalized = base === 'image/jpg' ? 'image/jpeg' : base
  return SAFE_RASTER_MIMES.has(normalized) ? normalized : null
}

export function isGenericBinaryOrMissingMime(rawContentType: string | null | undefined): boolean {
  if (!rawContentType) return true
  const base = rawContentType.split(';')[0].trim().toLowerCase()
  if (!base) return true
  return GENERIC_BINARY_MIMES.has(base)
}

export function sniffRasterImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return 'image/webp'
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && // G
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x38 && // 8
    (bytes[4] === 0x37 || bytes[4] === 0x39) && // 7 or 9
    bytes[5] === 0x61 // a
  ) {
    return 'image/gif'
  }
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 && // f
    bytes[5] === 0x74 && // t
    bytes[6] === 0x79 && // y
    bytes[7] === 0x70 && // p
    bytes[8] === 0x61 && // a
    bytes[9] === 0x76 && // v
    bytes[10] === 0x69 && // i
    (bytes[11] === 0x66 || bytes[11] === 0x73) // f or s
  ) {
    return 'image/avif'
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return 'image/bmp'
  }
  return null
}

function concatChunks(chunks: Uint8Array[], totalLength: number): Uint8Array {
  if (chunks.length === 1) return chunks[0]
  const out = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

async function safeCancelBody(body: ReadableStream<Uint8Array> | null): Promise<void> {
  if (!body) return
  try {
    await body.cancel()
  } catch {
    // ignore cancel errors
  }
}

export async function resolveUpstreamImageResponse(
  upstream: Response | null
): Promise<{ contentType: string; body: ReadableStream<Uint8Array> } | null> {
  if (!upstream || !upstream.ok || !upstream.body) {
    await safeCancelBody(upstream?.body || null)
    return null
  }

  const rawContentType = upstream.headers.get('content-type')
  const declared = normalizeDeclaredImageMime(rawContentType)
  if (declared) {
    return { contentType: declared, body: upstream.body }
  }

  if (!isGenericBinaryOrMissingMime(rawContentType)) {
    await safeCancelBody(upstream.body)
    return null
  }

  const reader = upstream.body.getReader()
  const peekedChunks: Uint8Array[] = []
  let peekedLen = 0
  let streamDone = false

  try {
    while (peekedLen < 16) {
      const { value, done } = await reader.read()
      if (done) {
        streamDone = true
        break
      }
      if (value && value.byteLength > 0) {
        peekedChunks.push(value)
        peekedLen += value.byteLength
      }
    }
  } catch {
    try {
      await reader.cancel()
    } catch {
      // ignore
    }
    return null
  }

  const sniffed = sniffRasterImageMime(concatChunks(peekedChunks, peekedLen))
  if (!sniffed) {
    try {
      await reader.cancel()
    } catch {
      // ignore
    }
    return null
  }

  let chunkIdx = 0
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (chunkIdx < peekedChunks.length) {
        controller.enqueue(peekedChunks[chunkIdx++])
        if (streamDone && chunkIdx >= peekedChunks.length) {
          controller.close()
        }
        return
      }
      if (streamDone) {
        controller.close()
        return
      }
      try {
        const { value, done } = await reader.read()
        if (done) {
          streamDone = true
          controller.close()
        } else if (value && value.byteLength > 0) {
          controller.enqueue(value)
        }
      } catch (err) {
        controller.error(err)
      }
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })

  return { contentType: sniffed, body }
}

function extractHost(urlOrHost: string): string | null {
  const clean = String(urlOrHost || '').trim()
  if (!clean) return null
  try {
    if (clean.includes('://')) {
      return new URL(clean).hostname.toLowerCase() || null
    }
    return clean.split('/')[0].split(':')[0].toLowerCase() || null
  } catch {
    return null
  }
}

export function markUnhealthyGeoMediaHost(urlOrHost: string): void {
  const host = extractHost(urlOrHost)
  if (!host) return
  const unhealthyMediaHosts = getUnhealthyMediaHosts()
  unhealthyMediaHosts.delete(host)
  unhealthyMediaHosts.set(host, Date.now() + UNHEALTHY_HOST_TTL_MS)
  getHostFailures().delete(host)
  if (unhealthyMediaHosts.size > UNHEALTHY_HOST_MAX) {
    const oldest = unhealthyMediaHosts.keys().next().value
    if (oldest) unhealthyMediaHosts.delete(oldest)
  }
}

/**
 * Circuit-breaker por contagem: nunca bane um host em 404/403/429 pontuais.
 * Apenas falhas consecutivas de rede (!hadResponse) ou 5xx dentro de 60s
 * disparam blacklist temporária (e hosts centrais são sempre isentos).
 */
export function recordGeoMediaHostFailure(
  urlOrHost: string,
  status: number,
  hadResponse: boolean
): boolean {
  if (isCoreGeoFallbackHost(urlOrHost)) return false
  if (hadResponse && status < 500) return false
  const host = extractHost(urlOrHost)
  if (!host) return false
  const failures = getHostFailures()
  const now = Date.now()
  const prev = failures.get(host)
  if (!prev || now - prev.windowStart > FAILURE_WINDOW_MS) {
    failures.set(host, { count: 1, windowStart: now })
    return false
  }
  const nextCount = prev.count + 1
  if (nextCount >= FAILURE_THRESHOLD) {
    markUnhealthyGeoMediaHost(host)
    return true
  }
  failures.set(host, { count: nextCount, windowStart: prev.windowStart })
  return false
}

export function clearGeoMediaHostFailure(urlOrHost: string): void {
  const host = extractHost(urlOrHost)
  if (!host) return
  getHostFailures().delete(host)
}

export function isUnhealthyGeoMediaHost(urlOrHost: string): boolean {
  const host = extractHost(urlOrHost)
  if (!host) return false
  const unhealthyMediaHosts = getUnhealthyMediaHosts()
  const expiresAt = unhealthyMediaHosts.get(host)
  if (expiresAt === undefined) return false
  if (Date.now() >= expiresAt) {
    unhealthyMediaHosts.delete(host)
    return false
  }
  return true
}

function cacheVerifiedGeoMediaUrl(url: string): void {
  const verified = getVerifiedMediaUrls()
  verified.delete(url)
  verified.set(url, Date.now() + VERIFIED_URL_TTL_MS)
  if (verified.size > VERIFIED_URL_MAX) {
    const oldest = verified.keys().next().value
    if (oldest) verified.delete(oldest)
  }
}

function isCachedVerifiedGeoMediaUrl(url: string): boolean {
  const verified = getVerifiedMediaUrls()
  const expiresAt = verified.get(url)
  if (expiresAt === undefined) return false
  if (Date.now() >= expiresAt) {
    verified.delete(url)
    return false
  }
  verified.delete(url)
  verified.set(url, expiresAt)
  return true
}

export async function probeGeoMediaImageUrl(
  url: string,
  opts?: { timeoutMs?: number; fetcher?: typeof fetch }
): Promise<boolean> {
  if (!url || !url.startsWith('https://') || isUnhealthyGeoMediaHost(url)) {
    return false
  }
  if (isCachedVerifiedGeoMediaUrl(url)) {
    return true
  }

  const doFetch = opts?.fetcher || fetch
  const timeoutMs = opts?.timeoutMs ?? 2600
  let needsRangeGet = false

  try {
    const res = await fetchWithSafeGeoRedirects({
      url,
      init: {
        method: 'HEAD',
        headers: DEFAULT_PROBE_HEADERS,
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      },
      validateUrl: candidate => candidate.startsWith('https://'),
      fetcher: doFetch,
    })

    if (!res) {
      recordGeoMediaHostFailure(url, 0, false)
      return false
    }

    if (res.ok) {
      clearGeoMediaHostFailure(url)
      if (res.headers.get('content-length')?.trim() === '0') {
        return false
      }
      const contentType = res.headers.get('content-type')
      if (normalizeDeclaredImageMime(contentType)) {
        cacheVerifiedGeoMediaUrl(url)
        return true
      }
      if (!isGenericBinaryOrMissingMime(contentType)) {
        return false
      }
      needsRangeGet = true
    } else if (res.status === 405 || res.status === 501) {
      needsRangeGet = true
    } else if (res.status >= 500) {
      recordGeoMediaHostFailure(url, res.status, true)
      return false
    } else {
      return false
    }
  } catch {
    if (!isCoreGeoFallbackHost(url)) {
      markUnhealthyGeoMediaHost(url)
    }
    return false
  }

  if (!needsRangeGet) {
    return false
  }

  try {
    const getRes = await fetchWithSafeGeoRedirects({
      url,
      init: {
        method: 'GET',
        headers: {
          ...DEFAULT_PROBE_HEADERS,
          Range: 'bytes=0-31',
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      },
      validateUrl: candidate => candidate.startsWith('https://'),
      fetcher: doFetch,
    })
    const resolved = await resolveUpstreamImageResponse(getRes)
    if (resolved) {
      clearGeoMediaHostFailure(url)
      await resolved.body.cancel().catch(() => {})
      cacheVerifiedGeoMediaUrl(url)
      return true
    }
    if (getRes && getRes.status >= 500) {
      recordGeoMediaHostFailure(url, getRes.status, true)
    } else if (!getRes) {
      recordGeoMediaHostFailure(url, 0, false)
    }
    return false
  } catch {
    if (!isCoreGeoFallbackHost(url)) {
      markUnhealthyGeoMediaHost(url)
    }
    return false
  }
}

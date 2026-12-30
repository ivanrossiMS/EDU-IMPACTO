export interface ParsedSnakeName {
  raw: string
  cleanName: string
  isBot: boolean
  isClone: boolean
}

export interface SnakeShortNameOptions {
  /** Maximum character budget for the abbreviated display name (excluding bot tag). */
  maxLength?: number
  /** Optional peer names in the same match/board for collision disambiguation. */
  peerNames?: string[]
  /** Whether to re-attach a compact bot prefix (default false; UI renders a badge instead). */
  includeBotPrefix?: boolean
}

const BOT_PREFIX_RE = /^\s*\[BOT\]\s*/i
const CLONE_SUFFIX_RE = /\s*\(Clone\)\s*$/i

const PORTUGUESE_NAME_PARTICLES = new Set([
  'de',
  'da',
  'do',
  'dos',
  'das',
  'e',
  'del',
  'di',
  'du',
  'van',
  'von',
])

/**
 * Separates an optional `[BOT]` prefix and `(Clone)` suffix from the participant's display name.
 */
export function parseSnakeParticipantName(rawName?: string | null): ParsedSnakeName {
  const raw = String(rawName ?? '')
  const isBot = BOT_PREFIX_RE.test(raw)
  const isClone = CLONE_SUFFIX_RE.test(raw)
  const cleanName =
    raw
      .replace(BOT_PREFIX_RE, '')
      .replace(CLONE_SUFFIX_RE, '')
      .replace(/\s+/g, ' ')
      .trim() || 'Jogador'
  return { raw, cleanName, isBot, isClone }
}

function clampText(text: string, maxLength: number): string {
  if (maxLength <= 1) return text.slice(0, Math.max(0, maxLength))
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength - 1).trimEnd()}…`
}

function extractSignificantTokens(cleanName: string): string[] {
  const words = cleanName.split(' ').filter(Boolean)
  if (words.length <= 1) return words
  const nonParticles = words.filter((w, idx) => idx === 0 || !PORTUGUESE_NAME_PARTICLES.has(w.toLowerCase()))
  return nonParticles.length >= 2 ? nonParticles : words
}

function buildBaseShortName(cleanName: string, maxLength: number): {
  short: string
  tokens: string[]
} {
  const tokens = extractSignificantTokens(cleanName)

  if (cleanName.length <= maxLength) {
    return { short: cleanName, tokens }
  }

  if (tokens.length <= 1) {
    return { short: clampText(cleanName, maxLength), tokens }
  }

  const first = tokens[0]
  const last = tokens[tokens.length - 1]

  // 1. Natural gamer-friendly format: "First Last" (e.g. "José Fernando Alves Ortiz" -> "José Ortiz")
  const firstLast = `${first} ${last}`
  if (firstLast.length <= maxLength) {
    return { short: firstLast, tokens }
  }

  // 2. "First L." when surname is long (e.g. "Pedro Albuquerque" -> "Pedro A.")
  const firstLastInitial = `${first} ${last.charAt(0).toUpperCase()}.`
  if (firstLastInitial.length <= maxLength) {
    return { short: firstLastInitial, tokens }
  }

  // 3. First name alone if even "First L." exceeds tight mobile width
  if (first.length <= maxLength) {
    return { short: first, tokens }
  }

  return { short: clampText(first, maxLength), tokens }
}

function buildDisambiguatedCandidate(tokens: string[], maxLength: number): string | null {
  if (tokens.length < 2) return null
  const first = tokens[0]
  const last = tokens[tokens.length - 1]

  if (tokens.length >= 3) {
    const midInit = `${tokens[1].charAt(0).toUpperCase()}.`
    const withMidAndLast = `${first} ${midInit} ${last}`
    if (withMidAndLast.length <= maxLength) {
      return withMidAndLast
    }
    const withMidAndLastInit = `${first} ${midInit} ${last.charAt(0).toUpperCase()}.`
    if (withMidAndLastInit.length <= maxLength) {
      return withMidAndLastInit
    }
  }

  // Fallback for 2-token collisions on "First L." -> try 2-letter surname prefix ("Ana Co." vs "Ana Ca.")
  if (last.length >= 2) {
    const twoCharLast = `${first} ${last.slice(0, 2)}.`
    if (twoCharLast.length <= maxLength) {
      return twoCharLast
    }
  }

  return null
}

/**
 * Formats a participant name concisely for snake nameplates, leaderboards, and kill-feed.
 * Preserves natural "First Last" naming, strips raw `[BOT]` brackets (for badge rendering),
 * and disambiguates collisions when `peerNames` is provided.
 */
export function formatSnakeShortName(
  rawName?: string | null,
  options?: SnakeShortNameOptions
): string {
  const maxLength = Math.max(6, options?.maxLength ?? 14)
  const { cleanName, isBot } = parseSnakeParticipantName(rawName)
  const base = buildBaseShortName(cleanName, maxLength)

  let resolved = base.short
  if (options?.peerNames && options.peerNames.length > 1) {
    const baseKey = base.short.toLowerCase()
    const cleanKey = cleanName.toLowerCase()
    let hasDifferentPeerWithSameShort = false
    for (const peerRaw of options.peerNames) {
      const peerParsed = parseSnakeParticipantName(peerRaw)
      if (peerParsed.cleanName.toLowerCase() === cleanKey) continue
      const peerBase = buildBaseShortName(peerParsed.cleanName, maxLength)
      if (peerBase.short.toLowerCase() === baseKey) {
        hasDifferentPeerWithSameShort = true
        break
      }
    }
    if (hasDifferentPeerWithSameShort) {
      const candidate = buildDisambiguatedCandidate(base.tokens, maxLength)
      if (candidate) resolved = candidate
    }
  }

  if (options?.includeBotPrefix && isBot) {
    return `🤖 ${resolved}`
  }
  return resolved
}

export interface ResolvedSnakeNameEntry {
  shortName: string
  cleanName: string
  rawName: string
  isBot: boolean
  isClone: boolean
}

/**
 * Batch-resolves abbreviated display names for a list of arena participants,
 * disambiguating any colliding short names across the group.
 */
export function resolveSnakeShortNames<T extends { id: string; name: string; isBot?: boolean }>(
  entries: readonly T[],
  maxLength = 14
): Map<string, ResolvedSnakeNameEntry> {
  const peerNames = entries.map(e => e.name)
  const result = new Map<string, ResolvedSnakeNameEntry>()
  for (const entry of entries) {
    const parsed = parseSnakeParticipantName(entry.name)
    result.set(entry.id, {
      shortName: formatSnakeShortName(entry.name, { maxLength, peerNames }),
      cleanName: parsed.cleanName,
      rawName: entry.name,
      isBot: Boolean(entry.isBot) || parsed.isBot,
      isClone: parsed.isClone,
    })
  }
  return result
}

/**
 * Formats a classroom/turma label cleanly for compact snake pills and HUD badges.
 * Examples:
 * - "6º Ano A • Matutino" -> "6º Ano A"
 * - "NÍVEL 1 - MATUTINO" -> "Nív.1 Mat"
 * - "1° EM" -> "1° EM"
 */
export function formatSnakeShortTurma(rawTurma?: string | null, maxLength = 12): string {
  const primary = String(rawTurma ?? '')
    .split('•')[0]
    .replace(/\s+/g, ' ')
    .trim()
  if (!primary) return ''
  if (primary.length <= maxLength) return primary

  const compacted = primary
    .replace(/\bnível\s+/gi, 'Nív.')
    .replace(/\bnivel\s+/gi, 'Nív.')
    .replace(/\bmatutino\b/gi, 'Mat')
    .replace(/\bvespertino\b/gi, 'Vesp')
    .replace(/\bnoturno\b/gi, 'Not')
    .replace(/\bintegral\b/gi, 'Int')
    .replace(/\bensino\s+m[eé]dio\b/gi, 'EM')
    .replace(/\bensino\s+fundamental\b/gi, 'EF')
    .replace(/\s*[-–—]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (compacted.length <= maxLength) return compacted

  const tighter = compacted
    .replace(/\b(\d+[ªº°]?)\s*ano\b/gi, '$1')
    .replace(/\b(\d+[ªº°]?)\s*s[eé]rie\b/gi, '$1')
    .replace(/\s+/g, ' ')
    .trim()

  return clampText(tighter, maxLength)
}

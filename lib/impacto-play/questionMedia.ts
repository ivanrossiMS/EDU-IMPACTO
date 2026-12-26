import type { PlayOptionClient, PlayOptionFull } from './types'

const MAX_QUESTION_IMAGES = 6
const TRAILING_LAYOUT_HASH_RE = /#(?:[wha]=[^#]*)(?:&[wha]=[^#]*)*$/i

export type QuestionContentPart =
  | { type: 'text'; content: string }
  | { type: 'image'; url: string; index: number }

export function cleanQuestionImageUrl(raw: unknown): string {
  if (!raw) return ''
  let src =
    typeof raw === 'string'
      ? raw
      : typeof raw === 'object' && raw !== null
        ? String((raw as any).src || (raw as any).url || '')
        : ''

  src = src.trim().replace(/&amp;/g, '&')
  if (!src) return ''

  // Remove layout fragments appended by the print editor (e.g. #w=350&a=center)
  // while keeping inline hex colors inside non-base64 data:image/svg+xml;utf8 intact.
  if (/^https?:\/\//i.test(src) || /^data:image\/[^;]+;base64,/i.test(src)) {
    const hashIdx = src.indexOf('#')
    if (hashIdx >= 0) src = src.slice(0, hashIdx)
  } else {
    src = src.replace(TRAILING_LAYOUT_HASH_RE, '')
  }

  src = src.trim()
  if (!src) return ''

  const isAllowedScheme =
    /^https?:\/\//i.test(src) ||
    /^data:image\/[a-z0-9.+-]+/i.test(src) ||
    /^blob:/i.test(src) ||
    src.startsWith('/')

  return isAllowedScheme ? src : ''
}

export function cleanQuestionImageUrls(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of rawList) {
    const clean = cleanQuestionImageUrl(item)
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= MAX_QUESTION_IMAGES) break
  }
  return out
}

export function normalizeImageComparableKey(url: string): string {
  const clean = cleanQuestionImageUrl(url)
  if (!clean) return ''
  if (clean.startsWith('data:')) return clean
  return clean.split('?')[0]
}

export function extractHtmlImgTagsWithPlaceholders(
  rawHtml: unknown,
  existingImages: string[] = []
): { htmlWithMasks: string; images: string[] } {
  const images = [...cleanQuestionImageUrls(existingImages)]
  const raw = String(rawHtml || '')
  if (!raw || !/<img\b/i.test(raw)) {
    return { htmlWithMasks: raw, images }
  }

  const htmlWithMasks = raw.replace(/<img\b[^>]*>/gi, tag => {
    const srcMatch = tag.match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const rawSrc = srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3] || ''
    const clean = cleanQuestionImageUrl(rawSrc)
    if (!clean) return ' '

    const compKey = normalizeImageComparableKey(clean)
    let idx = images.findIndex(existing => normalizeImageComparableKey(existing) === compKey)
    if (idx === -1) {
      if (images.length >= MAX_QUESTION_IMAGES) return ' '
      images.push(clean)
      idx = images.length - 1
    }
    return ` [IMAGEM ${idx + 1}] `
  })

  return { htmlWithMasks, images }
}

/**
 * Persists question-level images inside the existing `options` JSONB column via a hidden
 * `_qImgs` field on the first option when present, avoiding schema migration downtime
 * while remaining invisible to length/id/isCorrect checks.
 */
export function packOptionsWithQuestionImages<T extends PlayOptionFull | PlayOptionClient>(
  options: T[],
  questionImages?: string[]
): T[] {
  const cleanImgs = cleanQuestionImageUrls(questionImages)
  const cleanOpts = (Array.isArray(options) ? options : []).map(opt => {
    const copy: any = { ...opt }
    delete copy._qImgs
    const optImg = cleanQuestionImageUrl(copy.imageUrl ?? copy.imagem_url ?? copy.imagemUrl)
    delete copy.imagem_url
    delete copy.imagemUrl
    if (optImg) copy.imageUrl = optImg
    else delete copy.imageUrl
    return copy as T
  })

  if (cleanImgs.length > 0 && cleanOpts.length > 0) {
    cleanOpts[0] = { ...(cleanOpts[0] as any), _qImgs: cleanImgs }
  }
  return cleanOpts
}

export function unpackOptionsAndQuestionImages(
  rawOptions: unknown,
  explicitQuestionImages?: unknown
): { options: PlayOptionFull[]; questionImages: string[] } {
  const collectedImgs: string[] = [...cleanQuestionImageUrls(explicitQuestionImages)]
  const seenImgs = new Set<string>(collectedImgs)

  const addImgs = (list: unknown) => {
    for (const url of cleanQuestionImageUrls(list)) {
      if (!seenImgs.has(url)) {
        seenImgs.add(url)
        collectedImgs.push(url)
      }
    }
  }

  const rawList = Array.isArray(rawOptions) ? rawOptions : []
  const options: PlayOptionFull[] = rawList.map((o: any, idx: number) => {
    if (o && typeof o === 'object' && Array.isArray(o._qImgs)) {
      addImgs(o._qImgs)
    }
    const optImg = cleanQuestionImageUrl(o?.imageUrl ?? o?.imagem_url ?? o?.imagemUrl)
    return {
      id: String(o?.id || ['a', 'b', 'c', 'd', 'e'][idx] || idx),
      text: String(o?.text ?? ''),
      ...(optImg ? { imageUrl: optImg } : {}),
      isCorrect: Boolean(o?.isCorrect),
    }
  })

  return { options, questionImages: collectedImgs }
}

export function parseQuestionTextAndImages(
  questionText: string,
  questionImages?: string[]
): QuestionContentPart[] {
  const text = String(questionText || '')
  const imgs = cleanQuestionImageUrls(questionImages)
  const parts: QuestionContentPart[] = []
  const referencedIndices = new Set<number>()

  if (text) {
    const tokenRegex = /(\[IMAGEM\s*\d+\])/gi
    let lastIndex = 0
    let match: RegExpExecArray | null

    while ((match = tokenRegex.exec(text)) !== null) {
      const before = text.slice(lastIndex, match.index).replace(/\s+$/, '')
      if (before.trim()) {
        parts.push({ type: 'text', content: before.trim() })
      }
      const numMatch = match[0].match(/\d+/)
      const imgIdx = numMatch ? parseInt(numMatch[0], 10) - 1 : -1
      if (imgIdx >= 0 && imgIdx < imgs.length) {
        if (!referencedIndices.has(imgIdx)) {
          referencedIndices.add(imgIdx)
          parts.push({ type: 'image', url: imgs[imgIdx], index: imgIdx })
        }
      } else {
        parts.push({ type: 'text', content: match[0] })
      }
      lastIndex = match.index + match[0].length
    }

    const tail = text.slice(lastIndex).trim()
    if (tail) {
      parts.push({ type: 'text', content: tail })
    }
  }

  // Append any attached images that were not explicitly referenced via [IMAGEM N]
  imgs.forEach((url, idx) => {
    if (!referencedIndices.has(idx)) {
      parts.push({ type: 'image', url, index: idx })
    }
  })

  return parts
}

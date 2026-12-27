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

export interface UnresolvedMediaCheck {
  missingMedia: boolean
  reason?: string
}

function normalizeMediaDetectionText(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

const PICTORIAL_IMPERATIVE_RE =
  /\b(?:observe|consulte|analise|veja|olhe|examine|confira|considere|leia)\s+(?:atentamente\s+)?(?:o|a|os|as)?\s*(?:inicio\s+d[oa]\s+|detalhes?\s+d[oa]\s+)?(infografico|fluxograma|charge|tirinha|tira|quadrinho|quadrinhos|ilustracao|fotografia|meme|organograma|cartaz|formula\s+estrutural)\b/

const PICTORIAL_RELATIONAL_RE =
  /\b(?:de\s+acordo\s+com|segundo|conforme|com\s+base\s+n[oa]|a\s+partir\s+d[oa]|indicad[oa]\s+n[oa]|mostrad[oa]\s+n[oa]|representad[oa]\s+n[oa]|na|no|da|do|pela|pelo)\s+(?:a|o)?\s*(infografico|fluxograma|charge|tirinha|tira|quadrinho|quadrinhos|ilustracao|fotografia|meme|organograma|cartaz)\b/

const PICTORIAL_ACTION_RE =
  /\b(infografico|fluxograma|charge|tirinha|tira|quadrinho|quadrinhos|ilustracao|fotografia|meme|organograma)\s+(?:abaixo|acima|a\s+seguir|ao\s+lado|indica|mostra|apresenta|representa|retrata|critica|ilustra)\b/

const FLOW_QUESTION_RE =
  /\b(?:qual\s+caminho|o\s+que)\s+o\s+(fluxograma|infografico|grafico|mapa)\s+(?:indica|mostra|apresenta)\b/

const DEICTIC_VISUAL_IMPERATIVE_RE =
  /\b(?:observe|consulte|analise|veja|olhe|examine|confira)\s+(?:atentamente\s+)?(?:o|a|os|as)\s+(figura(?!\s+de\s+linguagem)|imagem|imagens|grafico|mapa|diagrama|foto|esquema|estrutura)\b/

const DEICTIC_VISUAL_RELATIONAL_RE =
  /\b(?:de\s+acordo\s+com|segundo|conforme|com\s+base\s+n[oa]|a\s+partir\s+d[oa]|presente\s+n[oa]|indicad[oa]\s+n[oa]|mostrad[oa]\s+n[oa]|representad[oa]\s+n[oa]|exibid[oa]\s+n[oa])\s+(?:o|a|os|as)\s+(figura(?!\s+de\s+linguagem)|imagem|imagens|grafico|mapa|diagrama|foto|esquema|estrutura)\b/

const DEICTIC_POSITIONAL_RE =
  /\b(figura(?!\s+de\s+linguagem)|imagem|imagens|grafico|mapa|diagrama|foto|estrutura|formula\s+estrutural)\s+(?:abaixo|acima|a\s+seguir|ao\s+lado)\b/

const SHOWN_BELOW_RE =
  /\b(?:esta|estao|sao)\s+(?:mostrad[oa]s?|representad[oa]s?|exibid[oa]s?|ilustrad[oa]s?|apresentad[oa]s?)\s+(?:abaixo|acima|a\s+seguir|ao\s+lado)\b/

export function detectUnresolvedQuestionMedia(params: {
  questionText: string
  questionImages?: unknown
  options?: Array<{ imageUrl?: unknown; imagem_url?: unknown; imagemUrl?: unknown }>
}): UnresolvedMediaCheck {
  const questionText = String(params.questionText || '')
  const cleanImgs = cleanQuestionImageUrls(params.questionImages)
  const opts = Array.isArray(params.options) ? params.options : []
  const hasOptImage = opts.some(o =>
    Boolean(cleanQuestionImageUrl(o?.imageUrl ?? o?.imagem_url ?? o?.imagemUrl))
  )

  // 1. Check explicit [IMAGEM N] placeholders without matching image URL
  const tokenRegex = /\[IMAGEM\s*(\d+)\]/gi
  let match: RegExpExecArray | null
  while ((match = tokenRegex.exec(questionText)) !== null) {
    const idx = parseInt(match[1], 10)
    if (!Number.isFinite(idx) || idx < 1 || idx > cleanImgs.length) {
      return {
        missingMedia: true,
        reason: `Enunciado referencia [IMAGEM ${match[1]}] sem imagem anexa.`,
      }
    }
  }

  if (cleanImgs.length > 0 || hasOptImage) {
    return { missingMedia: false }
  }

  // 2. Check explicit references to visual stimuli (infographic, flowchart, figure, chart, comic, etc.)
  const norm = normalizeMediaDetectionText(questionText)
  if (!norm) return { missingMedia: false }

  const checks: Array<[RegExp, string]> = [
    [PICTORIAL_IMPERATIVE_RE, 'Enunciado solicita observar recurso visual sem imagem anexa'],
    [PICTORIAL_RELATIONAL_RE, 'Enunciado depende de recurso visual (infográfico/fluxograma/charge/tira) sem imagem anexa'],
    [PICTORIAL_ACTION_RE, 'Enunciado referencia elemento visual sem imagem anexa'],
    [FLOW_QUESTION_RE, 'Enunciado depende de fluxograma/gráfico/mapa sem imagem anexa'],
    [DEICTIC_VISUAL_IMPERATIVE_RE, 'Enunciado pede para observar figura/gráfico/imagem sem imagem anexa'],
    [DEICTIC_VISUAL_RELATIONAL_RE, 'Enunciado depende de figura/gráfico/imagem sem imagem anexa'],
    [DEICTIC_POSITIONAL_RE, 'Enunciado aponta para imagem/figura/estrutura posicional sem imagem anexa'],
    [SHOWN_BELOW_RE, 'Enunciado refere-se a representação mostrada abaixo/acima sem imagem anexa'],
  ]

  for (const [re, reason] of checks) {
    if (re.test(norm)) {
      return { missingMedia: true, reason: `${reason}.` }
    }
  }

  return { missingMedia: false }
}

const EXTERNAL_TEXT_REF_RE =
  /\b(?:de\s+acordo\s+com\s+o\s+texto|segundo\s+o\s+texto|conforme\s+o\s+texto|com\s+base\s+no\s+texto|texto\s+da\s+questao\s+anterior|no\s+texto\s+acima|no\s+texto\s+anterior|predominante\s+no\s+texto)\b/

export function detectUnresolvedExternalTextContext(questionText: string): boolean {
  const norm = normalizeMediaDetectionText(questionText)
  if (!norm) return false
  if (norm.length >= 260) return false
  if (!EXTERNAL_TEXT_REF_RE.test(norm)) return false
  if (/\bleia\s+(?:o|a|este)\s+texto\b/.test(norm)) return false
  return true
}

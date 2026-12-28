import { parseGradeContext } from './gradeResolution'
import type { PlayDifficulty, PlayOptionFull, PlayTheme } from './types'
import {
  cleanQuestionImageUrl,
  cleanQuestionImageUrls,
  detectUnresolvedExternalTextContext,
  detectUnresolvedQuestionMedia,
  extractHtmlImgTagsWithPlaceholders,
} from './questionMedia'

export type SimuladoSourceKind =
  | 'simulados_upload'
  | 'provas_upload'
  | 'provas_questoes'
  | 'provas_online_questoes'
  | 'simulados_questoes'

export interface NormalizedImportedQuestion {
  externalId: string
  source: SimuladoSourceKind
  sourceLabel: string
  docId: string
  docTitle: string
  disciplina: string
  disciplinaId?: string
  seriesLabel: string
  gradeMin: number
  gradeMax: number
  difficulty: PlayDifficulty
  suggestedTheme: PlayTheme
  questionText: string
  questionImages: string[]
  options: PlayOptionFull[]
  hasImage: boolean
  hasMissingMedia?: boolean
  missingMediaReason?: string
  hasUnresolvedContext?: boolean
  hint: string
  explanation: string
}

const OPTION_IDS = ['a', 'b', 'c', 'd', 'e'] as const
const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const

const HTML_ENTITY_MAP: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  ldquo: '"',
  rdquo: '"',
  lsquo: "'",
  rsquo: "'",
  ndash: '–',
  mdash: '—',
  hellip: '...',
  deg: '°',
  ordm: 'º',
  ordf: 'ª',
  times: '×',
  divide: '÷',
  plusmn: '±',
  aacute: 'á',
  agrave: 'à',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  eacute: 'é',
  egrave: 'è',
  ecirc: 'ê',
  iacute: 'í',
  icirc: 'î',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  uacute: 'ú',
  uuml: 'ü',
  ccedil: 'ç',
  Aacute: 'Á',
  Agrave: 'À',
  Acirc: 'Â',
  Atilde: 'Ã',
  Eacute: 'É',
  Ecirc: 'Ê',
  Iacute: 'Í',
  Oacute: 'Ó',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Uacute: 'Ú',
  Ccedil: 'Ç',
}

export function cleanRichHtmlToText(html: unknown): string {
  let s = String(html || '')
  if (!s) return ''
  s = s
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<meta[^>]*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')

  s = s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+|#\d+);/g, (full, entity: string) => {
    if (entity in HTML_ENTITY_MAP) return HTML_ENTITY_MAP[entity]
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const cp = parseInt(entity.slice(2), 16)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' '
    }
    if (entity.startsWith('#')) {
      const cp = parseInt(entity.slice(1), 10)
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : ' '
    }
    return full
  })

  return s.replace(/\s+/g, ' ').trim()
}

export function normalizeTextKey(input: unknown): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function canonicalDisciplineKey(name: unknown): string {
  const key = normalizeTextKey(name)
  if (!key) return ''
  if (key === 'ed fisica' || key === 'educacao fisica' || key === 'ed fisica ' || key === 'educ fisica') {
    return 'educacao fisica'
  }
  if (key === 'artes' || key === 'arte') return 'arte'
  if (key === 'lingua portuguesa' || key === 'portugues') return 'portugues'
  if (key === 'lingua inglesa' || key === 'ingles') return 'ingles'
  if (key === 'lingua espanhola' || key === 'espanhol') return 'espanhol'
  return key
}

export function doesDisciplineMatchFilter(
  filterNormOrId: string,
  candidateName?: string | null,
  candidateIds?: Array<string | null | undefined>
): boolean {
  if (!filterNormOrId) return true
  const raw = filterNormOrId.trim()
  if ((candidateIds || []).some(id => id && String(id) === raw)) return true

  const filterKey = canonicalDisciplineKey(raw)
  const candKey = canonicalDisciplineKey(candidateName)
  if (!filterKey || !candKey) return false
  if (filterKey === candKey) return true
  // Permite que filtro geral "Matemática" capture "Matemática I", "Matemática II", "Biologia I", etc.
  if (candKey.startsWith(`${filterKey} `)) return true
  return false
}

export function inferPlayThemeFromDiscipline(disciplineName?: string | null): PlayTheme {
  const k = normalizeTextKey(disciplineName)
  if (!k) return 'simulados'
  if (k.includes('matemat') || k.includes('geometr') || k.includes('algebr')) return 'matematica'
  if (
    k.includes('portug') ||
    k.includes('literat') ||
    k.includes('redac') ||
    k.includes('gramat') ||
    k.includes('ingles') ||
    k.includes('espanhol') ||
    k.includes('linguag')
  ) {
    return 'portugues'
  }
  if (k.includes('cienc') || k.includes('biolog') || k.includes('quimic') || k.includes('fisic') && !k.includes('educacao')) {
    return 'ciencias'
  }
  if (k.includes('histor') || k.includes('filosof') || k.includes('sociolog') || k.includes('human')) {
    return 'historia'
  }
  if (k.includes('geograf')) return 'geografia'
  if (k.includes('arte')) return 'arte'
  if (k.includes('educacao fisica') || k.includes('ed fisica') || k.includes('esport')) return 'esportes'
  if (k.includes('logic') || k.includes('racioc')) return 'logica'
  return 'simulados'
}

export function inferGradeRangeFromSeries(seriesInput: unknown): {
  gradeMin: number
  gradeMax: number
  seriesLabel: string
} {
  const list = Array.isArray(seriesInput)
    ? seriesInput.map(s => String(s || '').trim()).filter(Boolean)
    : typeof seriesInput === 'string' && seriesInput.trim()
      ? [seriesInput.trim()]
      : []

  if (list.length === 0) {
    return { gradeMin: 1, gradeMax: 12, seriesLabel: '' }
  }

  const years: number[] = []
  for (const label of list) {
    const parsed = parseGradeContext(label)
    if (parsed.isExplicit) years.push(parsed.year)
  }

  if (years.length === 0) {
    return { gradeMin: 1, gradeMax: 12, seriesLabel: list.join(', ') }
  }

  return {
    gradeMin: Math.max(1, Math.min(...years)),
    gradeMax: Math.min(12, Math.max(...years)),
    seriesLabel: list.join(', '),
  }
}

export function mapDifficultyLevel(rawDiff: unknown, fallback: PlayDifficulty = 'medium'): PlayDifficulty {
  const raw = normalizeTextKey(rawDiff)
  if (!raw) return fallback
  if (raw.includes('facil') || raw.includes('easy') || raw.includes('leve') || raw.includes('basico')) return 'easy'
  if (raw.includes('dific') || raw.includes('hard') || raw.includes('avancad')) return 'hard'
  if (raw.includes('medi') || raw.includes('intermed')) return 'medium'
  return fallback
}

function isTruthyFlag(val: unknown): boolean {
  return val === true || val === 'true' || val === 1 || val === '1'
}

export function extractNormalizedSimuladoQuestion(
  rawQ: any,
  ctx: {
    source: SimuladoSourceKind
    sourceLabel: string
    docId: string
    docTitle: string
    series?: unknown
    disciplinaFallback?: string
    disciplinaIdFallback?: string
    reqDisciplinaMap?: Map<string, { id?: string; nome: string }>
    excludedKeys?: Set<string>
  }
): NormalizedImportedQuestion | null {
  if (!rawQ || typeof rawQ !== 'object') return null

  const internalKey = String(rawQ._internalId || rawQ.id || rawQ.numero || '')
  if (isTruthyFlag(rawQ.excluida) || isTruthyFlag(rawQ.is_excluida)) return null
  if (ctx.excludedKeys && internalKey && ctx.excludedKeys.has(internalKey)) return null

  const tipo = normalizeTextKey(rawQ.tipo_questao || rawQ.tipo || rawQ.type)
  if (
    tipo === 'texto_apoio' ||
    tipo === 'texto apoio' ||
    tipo === 'discursiva' ||
    tipo === 'aberta' ||
    tipo === 'redacao' ||
    isTruthyFlag(rawQ.is_texto_apoio) ||
    isTruthyFlag(rawQ.isTextoApoio)
  ) {
    return null
  }

  const rawEnunciado = String(rawQ.enunciado ?? rawQ.question_text ?? rawQ.pergunta ?? '')
  const seedImages = cleanQuestionImageUrls([
    ...(Array.isArray(rawQ.imagens) ? rawQ.imagens : []),
    ...(Array.isArray(rawQ.simulados_imagens) ? rawQ.simulados_imagens : []),
    rawQ.imagem_url,
    rawQ.imagem,
    rawQ.image,
  ])
  const { htmlWithMasks, images: extractedQuestionImages } = extractHtmlImgTagsWithPlaceholders(
    rawEnunciado,
    seedImages
  )
  let questionImages = extractedQuestionImages
  let questionText = cleanRichHtmlToText(htmlWithMasks)

  if (!questionText && questionImages.length > 0) {
    questionText = '[IMAGEM 1]'
  }
  const minTextLen = questionImages.length > 0 ? 1 : 6
  // PostgreSQL btree UNIQUE(question_text) suporta até ~2704 bytes com segurança; questões de quiz funcionam melhor <= 1400 chars
  if (!questionText || questionText.length < minTextLen || questionText.length > 1400) return null

  const rawAlts: any[] = Array.isArray(rawQ.alternativas)
    ? rawQ.alternativas
    : Array.isArray(rawQ.simulados_alternativas)
      ? rawQ.simulados_alternativas
      : Array.isArray(rawQ.provas_alternativas)
        ? rawQ.provas_alternativas
        : []

  if (rawAlts.length < 2) return null

  const altUsedImgIndices = new Set<number>()

  const preparedAlts = rawAlts
    .map((a: any, idx: number) => {
      const letterRaw = String(a?.letter || a?.letra || LETTERS[idx] || '').trim().toUpperCase()
      let imageUrl = cleanQuestionImageUrl(
        a?.imagem_url ?? a?.imagemUrl ?? a?.imageUrl ?? a?.image ?? a?.imagem
      )
      const rawAltHtml = String(a?.text ?? a?.texto ?? a?.label ?? '')
      const altImgExtract = extractHtmlImgTagsWithPlaceholders(rawAltHtml, [])
      if (!imageUrl && altImgExtract.images.length > 0) {
        imageUrl = altImgExtract.images[0]
      }
      let text = cleanRichHtmlToText(
        altImgExtract.images.length > 0
          ? altImgExtract.htmlWithMasks.replace(/\[IMAGEM\s*\d+\]/gi, ' ')
          : rawAltHtml
      )

      const refMatch = text.match(/\[IMAGEM\s*(\d+)\]/i)
      if (refMatch) {
        const refIdx = parseInt(refMatch[1], 10) - 1
        if (refIdx >= 0 && refIdx < questionImages.length) {
          if (!imageUrl) imageUrl = questionImages[refIdx]
          altUsedImgIndices.add(refIdx)
          text = text.replace(/\[IMAGEM\s*\d+\]/gi, '').replace(/\s+/g, ' ').trim()
        }
      }

      return {
        idx,
        ordem: typeof a?.ordem === 'number' ? a.ordem : idx,
        letter: /^[A-E]$/.test(letterRaw) ? letterRaw : LETTERS[Math.min(4, idx)],
        text,
        imageUrl,
        explicitCorrect:
          isTruthyFlag(a?.correct) ||
          isTruthyFlag(a?.isCorrect) ||
          isTruthyFlag(a?.eh_correta) ||
          isTruthyFlag(a?.correta) ||
          isTruthyFlag(a?.is_correta),
        explicitFalse: a?.correct === false || a?.correct === 'false',
      }
    })
    .filter(a => a.text.length > 0 || Boolean(a.imageUrl))
    .sort((a, b) => a.ordem - b.ordem)
    .slice(0, 5)

  if (preparedAlts.length < 2) return null

  // Fallback: alternativas sem texto que correspondem 1-a-1 às imagens anexas
  if (
    altUsedImgIndices.size === 0 &&
    questionImages.length > 0 &&
    questionImages.length === preparedAlts.length &&
    preparedAlts.every(a => !a.text && !a.imageUrl) &&
    !/\[IMAGEM\s*\d+\]/i.test(questionText)
  ) {
    preparedAlts.forEach((a, i) => {
      a.imageUrl = questionImages[i]
    })
    questionImages = []
  } else if (altUsedImgIndices.size > 0) {
    const oldToNewIndex = new Map<number, number>()
    const remaining: string[] = []
    questionImages.forEach((imgUrl, oldIdx) => {
      if (!altUsedImgIndices.has(oldIdx)) {
        oldToNewIndex.set(oldIdx, remaining.length)
        remaining.push(imgUrl)
      }
    })
    if (remaining.length !== questionImages.length) {
      questionText = questionText.replace(/\[IMAGEM\s*(\d+)\]/gi, (m, numStr: string) => {
        const oldIdx = parseInt(numStr, 10) - 1
        if (oldToNewIndex.has(oldIdx)) {
          return `[IMAGEM ${oldToNewIndex.get(oldIdx)! + 1}]`
        }
        return ''
      }).replace(/\s+/g, ' ').trim()
      questionImages = remaining
    }
  }

  const gabaritoRaw = String(rawQ.gabarito || rawQ.resposta_correta || rawQ.correta || '').trim().toUpperCase()
  const gabaritoLetter = /^[A-E]$/.test(gabaritoRaw) ? gabaritoRaw : ''

  let correctIndex = preparedAlts.findIndex(a => a.explicitCorrect && !a.explicitFalse)
  if (correctIndex === -1 && gabaritoLetter) {
    correctIndex = preparedAlts.findIndex(a => a.letter === gabaritoLetter)
    if (correctIndex === -1) {
      const letterPos = LETTERS.indexOf(gabaritoLetter as any)
      if (letterPos >= 0 && letterPos < preparedAlts.length) correctIndex = letterPos
    }
  }
  if (correctIndex === -1) {
    correctIndex = preparedAlts.findIndex(a => a.explicitCorrect)
  }
  if (correctIndex === -1) return null

  const options: PlayOptionFull[] = preparedAlts.map((a, i) => ({
    id: OPTION_IDS[i],
    text: a.text,
    ...(a.imageUrl ? { imageUrl: a.imageUrl } : {}),
    isCorrect: i === correctIndex,
  }))

  const reqInfo = rawQ.id_requisicao && ctx.reqDisciplinaMap ? ctx.reqDisciplinaMap.get(String(rawQ.id_requisicao)) : undefined
  const disciplina =
    cleanRichHtmlToText(
      rawQ.disciplina_nome ||
        rawQ.disciplina ||
        rawQ.simulados_disciplinas?.nome ||
        reqInfo?.nome ||
        ctx.disciplinaFallback ||
        'Geral'
    ) || 'Geral'

  const disciplinaId =
    rawQ.id_disciplina || rawQ.disciplina_id || reqInfo?.id || ctx.disciplinaIdFallback || undefined

  const { gradeMin, gradeMax, seriesLabel } = inferGradeRangeFromSeries(ctx.series)
  const hasImage = questionImages.length > 0 || options.some(o => Boolean(o.imageUrl))
  const mediaCheck = detectUnresolvedQuestionMedia({
    questionText,
    questionImages,
    options,
  })
  const hasUnresolvedContext = detectUnresolvedExternalTextContext(questionText)

  const uniqueSuffix = String(rawQ._internalId || rawQ.id || `${rawQ.numero || 'q'}-${questionText.slice(0, 32)}`)
  const externalId = `${ctx.source}:${ctx.docId}:${uniqueSuffix}`

  return {
    externalId,
    source: ctx.source,
    sourceLabel: ctx.sourceLabel,
    docId: ctx.docId,
    docTitle: ctx.docTitle,
    disciplina,
    disciplinaId: disciplinaId ? String(disciplinaId) : undefined,
    seriesLabel,
    gradeMin,
    gradeMax,
    difficulty: mapDifficultyLevel(rawQ.nivel_dificuldade || rawQ.dificuldade),
    suggestedTheme: inferPlayThemeFromDiscipline(disciplina),
    questionText,
    questionImages,
    options,
    hasImage,
    hasMissingMedia: mediaCheck.missingMedia,
    ...(mediaCheck.reason ? { missingMediaReason: mediaCheck.reason } : {}),
    hasUnresolvedContext,
    hint: cleanRichHtmlToText(rawQ.dica || '') || 'Leia o enunciado com atenção e elimine as opções improváveis.',
    explanation:
      cleanRichHtmlToText(rawQ.explicacao_resposta || rawQ.explicacao || '') ||
      `Questão oficial (${ctx.docTitle} • ${disciplina}).`,
  }
}

const STIMULUS_KEYWORD_MAP: Array<[RegExp, string]> = [
  [/\binfografico\b/, 'infografico'],
  [/\bfluxograma\b/, 'fluxograma'],
  [/\bcharge\b/, 'charge'],
  [/\b(?:tirinha|tira|quadrinhos?)\b/, 'tirinha'],
  [/\bgrafico\b/, 'grafico'],
  [/\bmapa\b/, 'mapa'],
  [/\btabela\b/, 'tabela'],
  [/\bquadro\b/, 'quadro'],
  [/\bdiagrama\b/, 'diagrama'],
  [/\besquema\b/, 'esquema'],
  [/\bmeme\b/, 'meme'],
  [/\bilustracao\b/, 'ilustracao'],
  [/\bfotografia\b/, 'fotografia'],
  [/\borganograma\b/, 'organograma'],
  [/\bcartaz\b/, 'cartaz'],
  [/\bfigura(?!\s+de\s+linguagem)\b/, 'figura'],
  [/\bimagens?\b/, 'imagem'],
]

function extractStimulusKeywords(text: string): string[] {
  const norm = normalizeTextKey(text)
  if (!norm) return []
  const found: string[] = []
  for (const [re, tag] of STIMULUS_KEYWORD_MAP) {
    if (re.test(norm)) found.push(tag)
  }
  return found
}

function isTextoApoioItem(rawQ: any): boolean {
  if (!rawQ || typeof rawQ !== 'object') return false
  const tipo = normalizeTextKey(rawQ.tipo_questao || rawQ.tipo || rawQ.type)
  return (
    tipo === 'texto_apoio' ||
    tipo === 'texto apoio' ||
    isTruthyFlag(rawQ.is_texto_apoio) ||
    isTruthyFlag(rawQ.isTextoApoio)
  )
}

function announcesSharedMultiQuestion(text: string): boolean {
  const norm = normalizeTextKey(text)
  if (!norm) return false
  return /\b(?:esta e a proxima|proximas?\s+(?:\d+|duas|tres|quatro|cinco)?\s*quest(?:ao|oes)|para\s+(?:responder\s+)?as\s+quest(?:ao|oes)|quest(?:ao|oes)\s+\d+\s*(?:e|,|a)\s*\d+)\b/.test(
    norm
  )
}

interface RecentImageStimulus {
  index: number
  isApoio: boolean
  disciplinaKey: string
  reqId: string
  images: string[]
  keywords: string[]
  announcesMultiQuestion: boolean
}

export function extractNormalizedSimuladoQuestionsFromList(
  rawList: unknown[],
  ctx: {
    source: SimuladoSourceKind
    sourceLabel: string
    docId: string
    docTitle: string
    series?: unknown
    disciplinaFallback?: string
    disciplinaIdFallback?: string
    reqDisciplinaMap?: Map<string, { id?: string; nome: string }>
    excludedKeys?: Set<string>
  }
): NormalizedImportedQuestion[] {
  if (!Array.isArray(rawList) || rawList.length === 0) return []

  const results: NormalizedImportedQuestion[] = []
  const recentStimuli: RecentImageStimulus[] = []

  for (let i = 0; i < rawList.length; i++) {
    const rawQ = rawList[i] as any
    if (!rawQ || typeof rawQ !== 'object') continue
    if (isTruthyFlag(rawQ.excluida) || isTruthyFlag(rawQ.is_excluida)) continue

    const reqId = rawQ.id_requisicao ? String(rawQ.id_requisicao) : ''
    const reqInfo = reqId && ctx.reqDisciplinaMap ? ctx.reqDisciplinaMap.get(reqId) : undefined
    const rawDiscName =
      rawQ.disciplina_nome ||
      rawQ.disciplina ||
      rawQ.simulados_disciplinas?.nome ||
      reqInfo?.nome ||
      ctx.disciplinaFallback ||
      ''
    const disciplinaKey = canonicalDisciplineKey(rawDiscName)

    if (isTextoApoioItem(rawQ)) {
      const seedImages = cleanQuestionImageUrls([
        ...(Array.isArray(rawQ.imagens) ? rawQ.imagens : []),
        ...(Array.isArray(rawQ.simulados_imagens) ? rawQ.simulados_imagens : []),
        rawQ.imagem_url,
        rawQ.imagem,
        rawQ.image,
      ])
      const { htmlWithMasks, images } = extractHtmlImgTagsWithPlaceholders(
        String(rawQ.enunciado ?? rawQ.question_text ?? ''),
        seedImages
      )
      const apoioText = cleanRichHtmlToText(htmlWithMasks)
      if (images.length > 0) {
        recentStimuli.push({
          index: i,
          isApoio: true,
          disciplinaKey,
          reqId,
          images,
          keywords: extractStimulusKeywords(apoioText),
          announcesMultiQuestion: true,
        })
        if (recentStimuli.length > 8) recentStimuli.shift()
      }
      continue
    }

    const norm = extractNormalizedSimuladoQuestion(rawQ, ctx)
    if (!norm) continue

    if (norm.questionImages.length > 0) {
      recentStimuli.push({
        index: i,
        isApoio: false,
        disciplinaKey: canonicalDisciplineKey(norm.disciplina),
        reqId,
        images: norm.questionImages,
        keywords: extractStimulusKeywords(norm.questionText),
        announcesMultiQuestion: announcesSharedMultiQuestion(norm.questionText),
      })
      if (recentStimuli.length > 8) recentStimuli.shift()
      results.push(norm)
      continue
    }

    const hasOptImages = norm.options.some(o => Boolean(o.imageUrl))
    if (!hasOptImages && (norm.hasMissingMedia || norm.hasUnresolvedContext)) {
      const normDiscKey = canonicalDisciplineKey(norm.disciplina)
      const qKeywords = extractStimulusKeywords(norm.questionText)
      const hasLiteralImageMask = /\[IMAGEM\s*\d+\]/i.test(norm.questionText)

      let matchedStimulus: RecentImageStimulus | null = null
      for (let sIdx = recentStimuli.length - 1; sIdx >= 0; sIdx--) {
        const cand = recentStimuli[sIdx]
        if (i - cand.index > 5) break
        if (
          cand.disciplinaKey &&
          normDiscKey &&
          cand.disciplinaKey !== normDiscKey &&
          cand.disciplinaKey !== 'geral' &&
          normDiscKey !== 'geral'
        ) {
          continue
        }
        if (cand.reqId && reqId && cand.reqId !== reqId) continue

        const specificCandKws = cand.keywords.filter(kw => kw !== 'imagem' && kw !== 'figura')
        const specificQKws = qKeywords.filter(kw => kw !== 'imagem' && kw !== 'figura')
        const sharedSpecificKeyword = specificQKws.some(kw => specificCandKws.includes(kw))
        const conflictingSpecificKeyword =
          specificQKws.length > 0 && specificCandKws.length > 0 && !sharedSpecificKeyword
        const sharedVisualKeyword = qKeywords.some(kw => cand.keywords.includes(kw))

        if (sharedSpecificKeyword) {
          matchedStimulus = cand
          break
        }
        if (
          !hasLiteralImageMask &&
          !conflictingSpecificKeyword &&
          cand.isApoio &&
          i - cand.index <= 3 &&
          (sharedVisualKeyword || norm.hasMissingMedia)
        ) {
          matchedStimulus = cand
          break
        }
        if (!hasLiteralImageMask && !conflictingSpecificKeyword && cand.announcesMultiQuestion && i - cand.index <= 3) {
          matchedStimulus = cand
          break
        }
      }

      if (matchedStimulus) {
        const inheritedImages = [...matchedStimulus.images]
        const recheck = detectUnresolvedQuestionMedia({
          questionText: norm.questionText,
          questionImages: inheritedImages,
          options: norm.options,
        })
        norm.questionImages = inheritedImages
        norm.hasImage = true
        norm.hasMissingMedia = recheck.missingMedia
        norm.missingMediaReason = recheck.reason
      }
    }

    results.push(norm)
  }

  return results
}

export function computeSafeEliminateOptionIds(
  options: Array<{ id: string; isCorrect?: boolean }>,
  excludeOptionIds: unknown[] = [],
  desiredCount = 2
): string[] {
  const excluded = new Set((Array.isArray(excludeOptionIds) ? excludeOptionIds : []).map(String))
  const availableWrongs = (Array.isArray(options) ? options : []).filter(
    o => !o.isCorrect && !excluded.has(String(o.id))
  )
  // Garante que sempre reste pelo menos 1 alternativa incorreta ao lado da correta
  const maxToRemove = Math.min(Math.max(1, desiredCount), Math.max(0, availableWrongs.length - 1))
  return availableWrongs.slice(0, maxToRemove).map(o => String(o.id))
}

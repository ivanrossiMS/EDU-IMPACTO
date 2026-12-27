import type { PlayOptionFull } from './types'

export type ReadabilitySegment = 'ei_ef1_early' | 'ef1' | 'ef2' | 'em'

export interface ReadabilityBudget {
  segment: ReadabilitySegment
  label: string
  maxStemChars: number
  maxStemWords: number
  maxOptionChars: number
  maxOptionWords: number
  maxOptions: number
  maxHintChars: number
  maxExplanationChars: number
}

export interface ReadabilityAuditResult {
  isConcise: boolean
  issues: string[]
  stemChars: number
  stemWords: number
  maxOptionChars: number
  maxOptionWords: number
  optionCount: number
  hasNegativeTrap: boolean
  lengthSkewRatio: number
}

const SEGMENT_BUDGETS: Record<ReadabilitySegment, ReadabilityBudget> = {
  ei_ef1_early: {
    segment: 'ei_ef1_early',
    label: '1º–2º Ano EF',
    maxStemChars: 165,
    maxStemWords: 28,
    maxOptionChars: 48,
    maxOptionWords: 8,
    maxOptions: 4,
    maxHintChars: 95,
    maxExplanationChars: 140,
  },
  ef1: {
    segment: 'ef1',
    label: '3º–5º Ano EF',
    maxStemChars: 200,
    maxStemWords: 34,
    maxOptionChars: 60,
    maxOptionWords: 10,
    maxOptions: 4,
    maxHintChars: 110,
    maxExplanationChars: 160,
  },
  ef2: {
    segment: 'ef2',
    label: '6º–9º Ano EF',
    maxStemChars: 260,
    maxStemWords: 42,
    maxOptionChars: 75,
    maxOptionWords: 13,
    maxOptions: 4,
    maxHintChars: 120,
    maxExplanationChars: 180,
  },
  em: {
    segment: 'em',
    label: 'Ensino Médio',
    maxStemChars: 330,
    maxStemWords: 52,
    maxOptionChars: 95,
    maxOptionWords: 16,
    maxOptions: 4,
    maxHintChars: 130,
    maxExplanationChars: 200,
  },
}

export function getReadabilityBudget(gradeYear: number): ReadabilityBudget {
  const y = Math.min(12, Math.max(1, Math.round(Number(gradeYear) || 6)))
  if (y <= 2) return SEGMENT_BUDGETS.ei_ef1_early
  if (y <= 5) return SEGMENT_BUDGETS.ef1
  if (y <= 9) return SEGMENT_BUDGETS.ef2
  return SEGMENT_BUDGETS.em
}

function countWords(text: string): number {
  const clean = String(text || '')
    .replace(/\[imagem\s*\d+\]/gi, ' ')
    .trim()
  if (!clean) return 0
  return clean.split(/\s+/).filter(Boolean).length
}

/**
 * Evaluates whether a question stem and its options fit fast 30-second mobile/projector reading
 * without overly long texts, 5-option clutter, or obvious answer-length giveaways.
 */
export function evaluateQuestionReadability(input: {
  questionText: string
  options: Array<Pick<PlayOptionFull, 'text' | 'isCorrect' | 'imageUrl'>>
  gradeMin?: number | null
  gradeMax?: number | null
}): ReadabilityAuditResult {
  const refYear = Number(input.gradeMin || 6)
  const budget = getReadabilityBudget(refYear)
  const stem = String(input.questionText || '').trim()
  const stemChars = stem.length
  const stemWords = countWords(stem)
  const opts = Array.isArray(input.options) ? input.options : []
  const optionCount = opts.length

  let maxOptionChars = 0
  let maxOptionWords = 0
  const textLengths: number[] = []
  let correctLen = 0
  let distractorSum = 0
  let distractorCount = 0

  for (const o of opts) {
    const t = String(o?.text || '').trim()
    const chars = t.length
    const words = countWords(t)
    if (chars > maxOptionChars) maxOptionChars = chars
    if (words > maxOptionWords) maxOptionWords = words
    if (chars > 0) {
      textLengths.push(chars)
      if (o?.isCorrect) correctLen = chars
      else {
        distractorSum += chars
        distractorCount++
      }
    }
  }

  const avgDistractor = distractorCount > 0 ? distractorSum / distractorCount : 0
  const lengthSkewRatio =
    avgDistractor >= 12 && correctLen > 0 ? Number((correctLen / avgDistractor).toFixed(2)) : 1

  const normStem = stem
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
  const hasNegativeTrap =
    /\b(exceto|nao e incorreto|nao esta errado|assinale a incorreta|nao corresponde)\b/.test(normStem)

  const issues: string[] = []
  if (stemChars > budget.maxStemChars || stemWords > budget.maxStemWords) {
    issues.push(`Enunciado longo (${stemChars} chars / ${stemWords} palavras; ideal ≤ ${budget.maxStemChars})`)
  }
  if (maxOptionChars > budget.maxOptionChars || maxOptionWords > budget.maxOptionWords) {
    issues.push(`Alternativa extensa (${maxOptionChars} chars; ideal ≤ ${budget.maxOptionChars})`)
  }
  if (optionCount > budget.maxOptions) {
    issues.push(`${optionCount} alternativas (ideal 4 para leitura rápida)`)
  }
  if (lengthSkewRatio >= 2.15 && correctLen >= 35) {
    issues.push('Alternativa correta muito maior que as incorretas (entrega a resposta)')
  }
  if (hasNegativeTrap && refYear <= 7) {
    issues.push('Negativa confusa para a faixa etária')
  }

  return {
    isConcise: issues.length === 0,
    issues,
    stemChars,
    stemWords,
    maxOptionChars,
    maxOptionWords,
    optionCount,
    hasNegativeTrap,
    lengthSkewRatio,
  }
}

export function buildReadabilityPromptRules(gradeYear: number): string {
  const b = getReadabilityBudget(gradeYear)
  const ageTone =
    gradeYear <= 2
      ? 'Use frases bem curtas, vocabulário infantil concreto e cotidiano, sem termos abstratos.'
      : gradeYear <= 5
        ? 'Use linguagem clara e direta para crianças, com palavras simples e foco prático.'
        : gradeYear <= 9
          ? 'Use linguagem objetiva e clara para Ensino Fundamental II, indo direto ao ponto sem rodeios.'
          : 'Use linguagem clara e enxuta para Ensino Médio, com situação-problema compacta (sem textão).'

  return [
    `Enunciado curto e fácil de ler em até 8 segundos: máximo ${b.maxStemWords} palavras (≤ ${b.maxStemChars} caracteres).`,
    ageTone,
    `Exatamente 4 alternativas (ids "a","b","c","d"), cada uma bem concisa com no máximo ${b.maxOptionWords} palavras (≤ ${b.maxOptionChars} caracteres).`,
    'Paralelismo obrigatório: todas as 4 alternativas devem ter tamanho e formato parecidos (NUNCA deixe a correta visivelmente mais longa ou mais detalhada que os distratores).',
    'Evite pegadinhas confusas com negação dupla ou "EXCETO". Prefira perguntas diretas e afirmativas.',
    `Dica (hint) com no máximo ${b.maxHintChars} caracteres e explicação educativa em 1 frase direta (≤ ${b.maxExplanationChars} caracteres).`,
  ].join('\n- ')
}

/**
 * Normalizes the correct option text into a compact canonical key so a single match
 * avoids serving multiple questions with the exact same factual answer (e.g. "Mitocôndria").
 */
export function normalizeTargetAnswer(options: Array<Pick<PlayOptionFull, 'text' | 'isCorrect'>>): string {
  const correct = (Array.isArray(options) ? options : []).find(o => o?.isCorrect)
  const norm = String(correct?.text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  if (!norm || /^\d+$/.test(norm) || norm.length <= 2) return ''
  return norm.slice(0, 80)
}

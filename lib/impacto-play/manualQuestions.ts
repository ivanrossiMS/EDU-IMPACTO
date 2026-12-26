import { PLAY_THEMES, type PlayDifficulty, type PlayOptionFull, type PlayTheme } from './types'
import { cleanQuestionImageUrl, cleanQuestionImageUrls } from './questionMedia'

export interface ManualQuestionInput {
  id?: string
  questionText: string
  questionImages?: string[]
  options: Array<{ id?: string; text: string; imageUrl?: string; isCorrect: boolean }>
  hint?: string
  explanation?: string
  difficulty?: PlayDifficulty
  theme?: PlayTheme
  disciplinaNome?: string
  gradeMin?: number
  gradeMax?: number
}

export interface ValidatedManualQuestion {
  questionText: string
  questionImages: string[]
  options: PlayOptionFull[]
  hint: string
  explanation: string
  difficulty: PlayDifficulty
  theme: PlayTheme
  disciplinaNome: string
  gradeMin: number
  gradeMax: number
}

const VALID_THEME_IDS = new Set<string>(PLAY_THEMES.map(t => t.id))
const VALID_DIFFS = new Set<PlayDifficulty>(['easy', 'medium', 'hard'])
const OPTION_IDS = ['a', 'b', 'c', 'd', 'e'] as const

export function validateManualQuestionInput(
  raw: any,
  indexLabel?: number
): { ok: true; question: ValidatedManualQuestion } | { ok: false; error: string } {
  const prefix = typeof indexLabel === 'number' ? `Questão ${indexLabel}: ` : ''

  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: `${prefix}Estrutura de questão inválida.` }
  }

  const questionImages = cleanQuestionImageUrls(raw.questionImages ?? raw.question_images)
  let questionText = String(raw.questionText ?? raw.question_text ?? '').trim()
  if (!questionText && questionImages.length > 0) {
    questionText = '[IMAGEM 1]'
  }
  const minTextLen = questionImages.length > 0 ? 1 : 5
  if (questionText.length < minTextLen) {
    return { ok: false, error: `${prefix}Digite um enunciado com pelo menos 5 caracteres.` }
  }
  if (questionText.length > 1400) {
    return { ok: false, error: `${prefix}O enunciado excede o limite de 1400 caracteres.` }
  }

  const rawOptions = Array.isArray(raw.options) ? raw.options : []
  const cleanedOptions: PlayOptionFull[] = rawOptions
    .slice(0, 5)
    .map((o: any, i: number): PlayOptionFull => {
      const imageUrl = cleanQuestionImageUrl(o?.imageUrl ?? o?.imagem_url ?? o?.imagemUrl)
      return {
        id: OPTION_IDS[i],
        text: String(o?.text ?? '').trim(),
        ...(imageUrl ? { imageUrl } : {}),
        isCorrect: Boolean(o?.isCorrect),
      }
    })
    .filter((o: PlayOptionFull) => o.text.length > 0 || Boolean(o.imageUrl))

  if (cleanedOptions.length < 2) {
    return { ok: false, error: `${prefix}Preencha pelo menos 2 alternativas não vazias.` }
  }

  const seenKeys = new Set(
    cleanedOptions.map((o: PlayOptionFull) => `${o.text.toLowerCase()}||${o.imageUrl || ''}`)
  )
  if (seenKeys.size !== cleanedOptions.length) {
    return { ok: false, error: `${prefix}As alternativas não podem ser idênticas entre si.` }
  }

  const correctCount = cleanedOptions.filter((o: PlayOptionFull) => o.isCorrect).length
  if (correctCount !== 1) {
    return { ok: false, error: `${prefix}Marque exatamente 1 alternativa correta.` }
  }

  const normalizedOptions: PlayOptionFull[] = cleanedOptions.map((o: PlayOptionFull, idx: number) => ({
    id: OPTION_IDS[idx],
    text: o.text.slice(0, 260),
    ...(o.imageUrl ? { imageUrl: o.imageUrl } : {}),
    isCorrect: o.isCorrect,
  }))

  const rawDiff = String(raw.difficulty || 'medium') as PlayDifficulty
  const difficulty: PlayDifficulty = VALID_DIFFS.has(rawDiff) ? rawDiff : 'medium'

  const rawTheme = String(raw.theme || 'simulados') as PlayTheme
  const theme: PlayTheme = VALID_THEME_IDS.has(rawTheme) ? rawTheme : 'simulados'

  const gradeMin = Math.min(12, Math.max(1, Number(raw.gradeMin || 1)))
  const gradeMax = Math.min(12, Math.max(gradeMin, Number(raw.gradeMax || 12)))

  return {
    ok: true,
    question: {
      questionText,
      questionImages,
      options: normalizedOptions,
      hint: String(raw.hint || '').trim().slice(0, 300),
      explanation: String(raw.explanation || '').trim().slice(0, 500),
      difficulty,
      theme,
      disciplinaNome: String(raw.disciplinaNome || raw.disciplina_nome || 'Manual do Professor').trim().slice(0, 80),
      gradeMin,
      gradeMax,
    },
  }
}

export function normalizeManualQuestionsBatch(
  list: unknown
): { ok: true; questions: ValidatedManualQuestion[] } | { ok: false; error: string } {
  if (!Array.isArray(list) || list.length === 0) {
    return { ok: false, error: 'Adicione pelo menos 1 questão manual.' }
  }
  if (list.length > 30) {
    return { ok: false, error: 'Limite máximo de 30 questões manuais por sala.' }
  }

  const validated: ValidatedManualQuestion[] = []
  const seenQuestions = new Set<string>()

  for (let i = 0; i < list.length; i++) {
    const res = validateManualQuestionInput(list[i], i + 1)
    if (!res.ok) return res
    const key = res.question.questionText.toLowerCase()
    if (seenQuestions.has(key)) {
      return { ok: false, error: `Questão ${i + 1}: enunciado duplicado nesta sala.` }
    }
    seenQuestions.add(key)
    validated.push(res.question)
  }

  return { ok: true, questions: validated }
}

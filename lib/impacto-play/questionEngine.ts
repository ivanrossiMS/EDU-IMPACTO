import { GoogleGenAI, Schema, ThinkingLevel, Type } from '@google/genai'
import { after } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getImpactoPlayGeminiApiKey } from './playAiSecrets'
import { createDefaultAiBehaviorConfig, type PlayAiBehaviorConfig } from './playConfig'
import { getImpactoPlayConfig } from './playConfigServer'
import {
  cleanRichHtmlToText,
  extractNormalizedSimuladoQuestion,
  extractNormalizedSimuladoQuestionsFromList,
} from './simuladosImporter'
import {
  detectUnresolvedQuestionMedia,
  packOptionsWithQuestionImages,
  unpackOptionsAndQuestionImages,
} from './questionMedia'
import { hydrateAndPersistQuestionMedia } from './questionMediaServer'
import { parseGradeContext } from './gradeResolution'
import {
  buildReadabilityPromptRules,
  evaluateQuestionReadability,
  getGeminiTemperatureForCreativity,
  getReadabilityBudget,
  normalizeTargetAnswer,
} from './questionReadability'
import { pickUnderrepresentedSubtopics } from './curriculumCatalog'
import {
  calibrateMatchDifficultyAndGrade,
  computeBayesianStudentAbility,
  normalizePlayDifficulty,
  type BayesianAbilityEstimate,
  type ParticipantCalibrationInput,
} from './matchCalibration'
import {
  getSafeGradeCycleBounds,
  gradeToYear,
  isNearDuplicateQuestion,
  isSemanticEmbeddingDuplicate,
  areConceptsSimilar,
  isSimuladoQuestionRow,
  normalizeQuestionFingerprint,
  selectQuestionsFromPool,
  tokenizeTopic,
  type BankQuestionCandidate,
  type StudentSeenRecord,
} from './questionSelection'
import type { PlayDifficulty, PlayOptionFull, PlayQuestionClient, PlayQuestionFull, PlayTheme } from './types'

export { gradeToYear }

export function computeAdaptiveDifficulty(baseDifficulty: PlayDifficulty, accuracy: number): PlayDifficulty {
  const levels: PlayDifficulty[] = ['easy', 'medium', 'hard']
  const idx = levels.indexOf(baseDifficulty)
  const safeIdx = idx === -1 ? 1 : idx
  if (accuracy < 0.35 && safeIdx > 0) return levels[safeIdx - 1]
  if (accuracy > 0.8 && safeIdx < 2) return levels[safeIdx + 1]
  return levels[safeIdx]
}

export function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function seededShuffleArray<T>(arr: T[], seed: string): T[] {
  const copy = [...arr]
  let h = 2166136261 >>> 0
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  const nextRand = () => {
    h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9) >>> 0
    return (h >>> 0) / 4294967296
  }
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function sanitizeQuestionForClient(q: PlayQuestionFull, shuffleSeed?: string): PlayQuestionClient {
  const { options: cleanOptions, questionImages } = unpackOptionsAndQuestionImages(
    q.options,
    q.questionImages
  )
  const seed = shuffleSeed || String(q.id || q.questionText)
  return {
    id: q.id,
    questionText: q.questionText,
    ...(questionImages.length > 0 ? { questionImages } : {}),
    options: seededShuffleArray(cleanOptions, seed).map(o => ({
      id: o.id,
      text: o.text,
      ...(o.imageUrl ? { imageUrl: o.imageUrl } : {}),
    })),
    sortOrder: q.sortOrder,
  }
}

export function stripHtmlToText(html: string): string {
  return cleanRichHtmlToText(html)
}

const THEME_LABELS: Record<string, string> = {
  aleatorio: 'Mix Variado de Temas (matemática, português, ciências, história, geografia, lógica, arte, esportes e conhecimentos gerais — sem simulados)',
  conhecimentos_gerais: 'Conhecimentos Gerais (curiosidades, mundo, natureza, animais, espaço, inventos, cultura e cotidiano)',
  matematica: 'Matemática',
  portugues: 'Língua Portuguesa e Interpretação',
  historia: 'História',
  geografia: 'Geografia',
  ciencias: 'Ciências da Natureza',
  arte: 'Arte e Cultura',
  esportes: 'Esportes e Educação Física',
  series_tv: 'Séries, TV, Desenhos Animados, Programas e Animações Culturais (adequado à idade escolar)',
  entretenimento: 'Cultura Pop, Cinema, Música e Games',
  logica: 'Raciocínio Lógico e Desafios',
  simulados: 'Conteúdos Escolares Gerais (estilo Simulado BNCC)',
}

const GEMINI_QUESTION_MODELS = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'] as const

const DIVERSITY_ANGLES = [
  'situações do cotidiano e da escola',
  'curiosidades surpreendentes da natureza e dos animais',
  'tecnologia, inventos e descobertas',
  'personagens e fatos históricos marcantes',
  'lugares, países e paisagens do mundo',
  'corpo humano, saúde e esportes',
  'arte, música, festas e cultura brasileira',
  'espaço, clima e fenômenos naturais',
  'sustentabilidade e meio ambiente',
  'comparar, estimar e raciocinar com dados',
  'alimentos, profissões e economia do dia a dia',
  'idiomas, símbolos e curiosidades de palavras',
]

/** Hard safety rails (not the day-to-day limiter): protects cost without starving students of fresh questions. */
const AI_BATCH_CAP_PER_PLAYER_24H = 40
const AI_BATCH_CAP_GLOBAL_24H = 500

export interface GeneratedQuestionDraft {
  questionText: string
  options: PlayOptionFull[]
  hint: string
  explanation: string
  conceptTag?: string
  bloomLevel?: 'remember' | 'understand' | 'apply' | 'analyze'
  subtopic?: string
}

export async function generateQuestionEmbedding(
  ai: GoogleGenAI,
  text: string
): Promise<number[] | null> {
  const clean = cleanRichHtmlToText(text).slice(0, 800)
  if (!clean) return null
  try {
    const res = await ai.models.embedContent({
      model: 'gemini-embedding-001',
      contents: clean,
      config: { outputDimensionality: 256 },
    })
    const values = res?.embeddings?.[0]?.values
    if (Array.isArray(values) && values.length > 0) {
      return values.map(v => Number(v))
    }
  } catch {
    // Non-blocking: lexical + conceptTag dedup still guards if embedding call fails
  }
  return null
}

function normalizeConceptTag(raw?: string | null): string | undefined {
  const norm = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9:_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64)
  return norm || undefined
}

function normalizeBloomLevel(raw?: string | null): GeneratedQuestionDraft['bloomLevel'] {
  const v = String(raw || '').toLowerCase().trim()
  if (v === 'remember' || v === 'understand' || v === 'apply' || v === 'analyze') return v
  return 'understand'
}

export async function generateQuestionsWithGeminiDetailed(params: {
  theme: PlayTheme | string
  difficulty: PlayDifficulty
  count: number
  grade?: string
  participantGrades?: string
  recentQuestions?: string[]
  avoidConcepts?: string[]
  preferredSubtopics?: string[]
  playerId?: string
  aiBehavior?: PlayAiBehaviorConfig
  skipLogging?: boolean
}): Promise<{
  questions: GeneratedQuestionDraft[]
  usedFallback: boolean
  modelUsed: string | null
  inputTokens: number
  outputTokens: number
  error?: string
}> {
  const apiKey = await getImpactoPlayGeminiApiKey()
  if (!apiKey) {
    return {
      questions: buildFallbackQuestions(params.theme, params.count),
      usedFallback: true,
      modelUsed: null,
      inputTokens: 0,
      outputTokens: 0,
      error: 'Chave Gemini do Impacto Play não configurada',
    }
  }

  const startMs = Date.now()
  const sb = getAdminClient()
  const ai = new GoogleGenAI({ apiKey })

  const aiBehavior =
    params.aiBehavior ||
    (await getImpactoPlayConfig()
      .then(c => c.aiBehavior)
      .catch(() => createDefaultAiBehaviorConfig()))

  const parsedGrade = parseGradeContext(params.grade)
  const gradeYear = parsedGrade.year
  const readabilityBudget = getReadabilityBudget(gradeYear, aiBehavior.concisenessLevel)
  const themeKey = String(params.theme || 'aleatorio').split(' ')[0].trim()
  const themeLabel = THEME_LABELS[params.theme] || THEME_LABELS[themeKey] || params.theme
  const gradeLabel = parsedGrade.isExplicit ? parsedGrade.label : params.grade || '6º Ano'
  const diffLabel =
    params.difficulty === 'easy'
      ? `Fácil para ${gradeLabel} (conceito acessível da série, sem pegadinhas, leitura imediata)`
      : params.difficulty === 'hard'
        ? `Difícil para ${gradeLabel} (raciocínio, comparação ou situação-problema curta com distratores plausíveis)`
        : `Médio para ${gradeLabel} (aplicação prática clara e direta)`

  const subtopicSuggestion =
    params.preferredSubtopics && params.preferredSubtopics.length > 0
      ? { chosen: params.preferredSubtopics, avoidConcepts: params.avoidConcepts || [] }
      : pickUnderrepresentedSubtopics({
          theme: themeKey,
          stage: parsedGrade.stage,
          usedTextsOrSubtopics: [...(params.recentQuestions || []), ...(params.avoidConcepts || [])],
          count: Math.min(4, Math.max(2, Math.ceil(params.count / 2))),
        })

  const avoidSnippets = (params.recentQuestions || [])
    .map(q => cleanRichHtmlToText(q).slice(0, 80))
    .filter(Boolean)
    .slice(-45)

  const avoidBlock =
    avoidSnippets.length > 0
      ? `\nNÃO repita nem parafraseie estes enunciados/ideias já existentes:\n${avoidSnippets
          .map(q => `- ${q}`)
          .join('\n')}`
      : ''

  const avoidConceptList = Array.from(
    new Set([...(params.avoidConcepts || []), ...subtopicSuggestion.avoidConcepts].filter(Boolean))
  ).slice(0, 160)

  const subtopicBlock =
    subtopicSuggestion.chosen.length > 0
      ? `\n- Subtópicos prioritários para variar o repertório: ${subtopicSuggestion.chosen.join(', ')}.`
      : ''

  const forbiddenConceptsBlock =
    avoidConceptList.length > 0
      ? `\n- PROIBIDO criar questões sobre estes conceitos (já existem no banco; qualquer variação de enunciado do mesmo conceito conta como repetição): ${avoidConceptList.join(', ')}.`
      : ''

  const needsAngleSteering = themeKey === 'conhecimentos_gerais' || themeKey === 'aleatorio'
  const angleBlock = needsAngleSteering
    ? `\n- Ângulos obrigatórios para esta rodada (distribua as questões entre eles): ${shuffleArray(DIVERSITY_ANGLES)
        .slice(0, 5)
        .join('; ')}.`
    : ''

  const schema: Schema = {
    type: Type.OBJECT,
    properties: {
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            questionText: { type: Type.STRING },
            subtopic: { type: Type.STRING },
            conceptTag: { type: Type.STRING },
            bloomLevel: { type: Type.STRING },
            hint: { type: Type.STRING },
            explanation: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  text: { type: Type.STRING },
                  isCorrect: { type: Type.BOOLEAN },
                },
                required: ['id', 'text', 'isCorrect'],
              },
            },
          },
          required: ['questionText', 'conceptTag', 'bloomLevel', 'hint', 'explanation', 'options'],
        },
      },
    },
    required: ['questions'],
  }

  const readabilityRules = buildReadabilityPromptRules(
    gradeYear,
    aiBehavior,
    gradeLabel,
    params.participantGrades
  )
  const temperature = getGeminiTemperatureForCreativity(aiBehavior.creativityLevel)

  const prompt = `Crie exatamente ${params.count} questões inéditas estilo quiz educacional rápido (30s por pergunta) em Português do Brasil.
- Tema: ${themeLabel}
- Série/Turma alvo: ${gradeLabel}${params.participantGrades ? `\n- Turma(s) dos participantes: ${params.participantGrades}` : ''}
- Dificuldade calibrada para a série: ${diffLabel}${subtopicBlock}${forbiddenConceptsBlock}${angleBlock}
Regras de linguagem, comportamento da IA, clareza e legibilidade:
- ${readabilityRules}
- Varie os assuntos e o nível cognitivo (bloomLevel: "remember" | "understand" | "apply" | "analyze"), sem duas questões sobre o mesmo conceito ou com a mesma resposta.
- Defina conceptTag curto em snake_case (ex: "camadas_da_terra", "regra_de_tres") e subtopic breve.${avoidBlock}`

  let lastErrorMsg = 'Erro Gemini'

  for (const model of GEMINI_QUESTION_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          temperature,
          ...(model.startsWith('gemini-helium') || model.startsWith('gemini-4') || model.startsWith('gemini-3')
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      })

      const raw = response.text || '{}'
      const parsed = JSON.parse(raw)
      const list = Array.isArray(parsed.questions) ? parsed.questions : []

      const usedConceptInBatch: string[] = []
      const usedAnswerInBatch = new Set<string>()

      const normalized: GeneratedQuestionDraft[] = list
        .filter((q: any) => q?.questionText && Array.isArray(q?.options) && q.options.length >= 2)
        .map((q: any) => {
          const seenOptTexts = new Set<string>()
          const opts: PlayOptionFull[] = []
          for (const o of q.options.slice(0, 4)) {
            const text = String(o?.text || '').trim().slice(0, Math.max(readabilityBudget.maxOptionChars + 30, 140))
            const key = text.toLowerCase()
            if (!text || seenOptTexts.has(key)) continue
            seenOptTexts.add(key)
            opts.push({
              id: ['a', 'b', 'c', 'd'][opts.length],
              text,
              isCorrect: Boolean(o?.isCorrect),
            })
          }
          if (opts.length < 2) return null
          const firstCorrectIdx = opts.findIndex(o => o.isCorrect)
          opts.forEach((o, i) => {
            o.isCorrect = i === (firstCorrectIdx >= 0 ? firstCorrectIdx : 0)
          })

          const conceptTag = normalizeConceptTag(q.conceptTag || q.subtopic)
          const ansNorm = normalizeTargetAnswer(opts)
          if (conceptTag && usedConceptInBatch.some(c => areConceptsSimilar(c, conceptTag))) return null
          if (ansNorm && usedAnswerInBatch.has(ansNorm)) return null
          if (conceptTag) usedConceptInBatch.push(conceptTag)
          if (ansNorm) usedAnswerInBatch.add(ansNorm)

          return {
            questionText: String(q.questionText).trim().slice(0, 480),
            options: opts,
            hint: String(q.hint || 'Elimine primeiro as alternativas menos prováveis.')
              .trim()
              .slice(0, readabilityBudget.maxHintChars + 40),
            explanation: String(q.explanation || '')
              .trim()
              .slice(0, readabilityBudget.maxExplanationChars + 60),
            conceptTag,
            bloomLevel: normalizeBloomLevel(q.bloomLevel),
            subtopic: q.subtopic ? String(q.subtopic).trim().slice(0, 100) : undefined,
          }
        })
        .filter((item: GeneratedQuestionDraft | null): item is GeneratedQuestionDraft => Boolean(item))

      const usageMeta = response?.usageMetadata
      const inputTokens = Number(usageMeta?.promptTokenCount || 0)
      const outputTokens =
        Number(usageMeta?.candidatesTokenCount || 0) + Number(usageMeta?.thoughtsTokenCount || 0)

      if (normalized.length > 0) {
        if (!params.skipLogging) {
          await sb
            .from('play_ai_logs')
            .insert({
              feature: 'generate_questions',
              model,
              response_ms: Date.now() - startMs,
              cache_hit: false,
              success: true,
              error_msg: JSON.stringify({
                generated: normalized.length,
                inputTokens,
                outputTokens,
                theme: String(params.theme).slice(0, 80),
                gradeYear,
                languageStyle: aiBehavior.languageStyle,
              }),
              player_id: params.playerId || null,
            })
            .then(
              () => {},
              () => {}
            )
        }

        return {
          questions: normalized,
          usedFallback: false,
          modelUsed: model,
          inputTokens,
          outputTokens,
        }
      }
      lastErrorMsg = 'Modelo retornou lista vazia de questões válidas.'
    } catch (err: any) {
      lastErrorMsg = String(err?.message || 'Erro Gemini').slice(0, 300)
      const low = lastErrorMsg.toLowerCase()
      if (low.includes('api key') || low.includes('permission') || low.includes('quota')) {
        break
      }
    }
  }

  await sb
    .from('play_ai_logs')
    .insert({
      feature: 'generate_questions',
      model: GEMINI_QUESTION_MODELS[0],
      response_ms: Date.now() - startMs,
      cache_hit: false,
      success: false,
      error_msg: lastErrorMsg,
      player_id: params.playerId || null,
    })
    .then(
      () => {},
      () => {}
    )

  return {
    questions: buildFallbackQuestions(params.theme, params.count),
    usedFallback: true,
    modelUsed: null,
    inputTokens: 0,
    outputTokens: 0,
    error: lastErrorMsg,
  }
}

export async function generateQuestionsWithGemini(params: {
  theme: PlayTheme | string
  difficulty: PlayDifficulty
  count: number
  grade?: string
  recentQuestions?: string[]
  playerId?: string
}): Promise<GeneratedQuestionDraft[]> {
  const res = await generateQuestionsWithGeminiDetailed(params)
  return res.questions
}

function toPlayQuestionFull(row: BankQuestionCandidate, sortOrder: number): PlayQuestionFull {
  const unpacked = unpackOptionsAndQuestionImages(row.options, row.question_images)
  return {
    id: row.id,
    bankQuestionId: row.id,
    questionText: row.question_text,
    questionImages: unpacked.questionImages,
    options: unpacked.options,
    hint: row.hint || '',
    explanation: row.explanation || '',
    sortOrder,
  }
}

const BASE_BANK_SELECT =
  'id, theme, subtopic, disciplina_nome, grade_min, grade_max, difficulty, question_text, options, hint, explanation, tags, bncc, origin, simulado_questao_id, quality_score, usage_count, is_active, created_at'

const EXTENDED_BANK_SELECT =
  `${BASE_BANK_SELECT}, concept_tag, target_answer_norm, bloom_level, attempts_count, correct_count, calibrated_difficulty, grade_verified, is_concise, embedding`

function normalizeBankRows(data: any[]): BankQuestionCandidate[] {
  return (Array.isArray(data) ? data : []).map((row: any) => {
    const unpacked = unpackOptionsAndQuestionImages(row.options, row.question_images)
    return {
      ...row,
      question_images: unpacked.questionImages,
      options: unpacked.options,
    } as BankQuestionCandidate
  })
}

async function fetchDifficultyMatchedSupplement(params: {
  sb: any
  theme: PlayTheme
  bounds: { min: number; max: number }
  difficulty: PlayDifficulty
  cleanTopic: string
}): Promise<BankQuestionCandidate[]> {
  const { sb, theme, bounds, difficulty, cleanTopic } = params
  const runSupplemental = async (selectCols: string, useCalibratedCol: boolean) => {
    let q = sb
      .from('play_question_bank')
      .select(selectCols)
      .eq('is_active', true)
      .lte('grade_min', bounds.max)
      .gte('grade_max', bounds.min)
      .order('usage_count', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(120)

    if (useCalibratedCol) {
      q = q.or(`calibrated_difficulty.eq.${difficulty},and(calibrated_difficulty.is.null,difficulty.eq.${difficulty})`)
    } else {
      q = q.eq('difficulty', difficulty)
    }

    if (theme === 'simulados') {
      q = q.or('theme.eq.simulados,origin.eq.simulados,origin.eq.manual,origin.eq.teacher')
    } else if (theme === 'aleatorio') {
      q = q.neq('theme', 'simulados').neq('origin', 'simulados').is('simulado_questao_id', null)
    } else {
      q = q.eq('theme', theme)
    }

    const topicTokens = tokenizeTopic(cleanTopic)
    if (topicTokens.length > 0) {
      const primaryTok = topicTokens.reduce((a, b) => (b.length > a.length ? b : a), topicTokens[0])
      const safeTok = primaryTok.replace(/[,%()]/g, '')
      if (safeTok) {
        q = q.or(
          `subtopic.ilike.%${safeTok}%,disciplina_nome.ilike.%${safeTok}%,question_text.ilike.%${safeTok}%`
        )
      }
    }
    return q
  }

  let res = await runSupplemental(EXTENDED_BANK_SELECT, true)
  if (res.error) {
    res = await runSupplemental(BASE_BANK_SELECT, false)
  }
  const rows = normalizeBankRows(res.data || [])
  return theme === 'aleatorio' ? rows.filter(r => !isSimuladoQuestionRow(r)) : rows
}

function mergePoolRows(
  primary: BankQuestionCandidate[],
  supplement: BankQuestionCandidate[]
): BankQuestionCandidate[] {
  if (supplement.length === 0) return primary
  const seen = new Set(primary.map(r => r.id))
  const merged = [...primary]
  for (const row of supplement) {
    if (!seen.has(row.id)) {
      seen.add(row.id)
      merged.push(row)
    }
  }
  return merged
}

async function fetchCandidatePoolFromBank(params: {
  sb: any
  theme: PlayTheme
  gradeYear: number
  difficulty?: PlayDifficulty
  topic?: string
  playerId?: string
}): Promise<BankQuestionCandidate[]> {
  const { sb, theme, gradeYear, difficulty, topic, playerId } = params
  const bounds = getSafeGradeCycleBounds(gradeYear)
  const cleanTopic = String(topic || '').trim()

  const supplementPromise =
    difficulty === 'easy' || difficulty === 'hard'
      ? fetchDifficultyMatchedSupplement({ sb, theme, bounds, difficulty, cleanTopic }).catch(() => [])
      : Promise.resolve([])

  // Prefer per-student SQL RPC (unseen + due review first, avoiding global 400-row starvation)
  if (!cleanTopic && playerId) {
    try {
      const [{ data: rpcRows, error: rpcErr }, supplement] = await Promise.all([
        sb.rpc('get_play_candidate_pool', {
          p_player_id: playerId,
          p_theme: theme,
          p_grade_min: bounds.min,
          p_grade_max: bounds.max,
          p_limit: 300,
        }),
        supplementPromise,
      ])
      if (!rpcErr && Array.isArray(rpcRows)) {
        const rows = normalizeBankRows(rpcRows)
        const filtered = theme === 'aleatorio' ? rows.filter(r => !isSimuladoQuestionRow(r)) : rows
        return mergePoolRows(filtered, supplement)
      }
    } catch {
      // Fallback below if migration RPC is not yet installed
    }
  }

  const runDirectQuery = async (selectCols: string) => {
    let qbQuery = sb
      .from('play_question_bank')
      .select(selectCols)
      .eq('is_active', true)
      .lte('grade_min', bounds.max)
      .gte('grade_max', bounds.min)
      .order('usage_count', { ascending: true })
      .order('created_at', { ascending: false })
      .limit(400)

    if (theme === 'simulados') {
      qbQuery = qbQuery.or('theme.eq.simulados,origin.eq.simulados,origin.eq.manual,origin.eq.teacher')
    } else if (theme === 'aleatorio') {
      qbQuery = qbQuery.neq('theme', 'simulados').neq('origin', 'simulados').is('simulado_questao_id', null)
    } else {
      qbQuery = qbQuery.eq('theme', theme)
    }

    const topicTokens = tokenizeTopic(cleanTopic)
    if (topicTokens.length > 0) {
      const primaryTok = topicTokens.reduce((a, b) => (b.length > a.length ? b : a), topicTokens[0])
      const safeTok = primaryTok.replace(/[,%()]/g, '')
      if (safeTok) {
        qbQuery = qbQuery.or(
          `subtopic.ilike.%${safeTok}%,disciplina_nome.ilike.%${safeTok}%,question_text.ilike.%${safeTok}%`
        )
      }
    }

    return qbQuery
  }

  const [directRes, supplement] = await Promise.all([
    (async () => {
      let r = await runDirectQuery(EXTENDED_BANK_SELECT)
      if (r.error) r = await runDirectQuery(BASE_BANK_SELECT)
      return r
    })(),
    supplementPromise,
  ])

  return mergePoolRows(normalizeBankRows(directRes.data || []), supplement)
}

async function fetchCombinedAntiRepetitionHistory(params: {
  sb: any
  playerIds: string[]
  mode?: string
  turmaNome?: string
  hostPlayerId?: string
}): Promise<{
  historyByQuestionId: Map<string, StudentSeenRecord>
  recentRoomQuestionIds: Set<string>
}> {
  const { sb, playerIds, mode, turmaNome, hostPlayerId } = params
  const historyByQuestionId = new Map<string, StudentSeenRecord>()
  const recentRoomQuestionIds = new Set<string>()

  const uniquePlayerIds = Array.from(new Set(playerIds.filter(Boolean)))
  const queries: Promise<void>[] = []

  if (uniquePlayerIds.length > 0) {
    queries.push(
      (async () => {
        let histRes = await sb
          .from('play_student_question_history')
          .select(
            'question_id, seen_at, was_correct, seen_count, correct_count, wrong_count, consecutive_correct, next_review_at, mastered, concept_tag'
          )
          .in('player_id', uniquePlayerIds)
          .order('seen_at', { ascending: false })
          .limit(1500)

        if (histRes.error) {
          histRes = await sb
            .from('play_student_question_history')
            .select('question_id, seen_at, was_correct')
            .in('player_id', uniquePlayerIds)
            .order('seen_at', { ascending: false })
            .limit(1200)
        }

        for (const row of histRes.data || []) {
          if (!row?.question_id) continue
          const qId = String(row.question_id)
          const seenMs = row.seen_at ? new Date(row.seen_at).getTime() : 0
          const nextRevMs = row.next_review_at ? new Date(row.next_review_at).getTime() : null
          const rowWrongCount = Number(row.wrong_count ?? (row.was_correct === false ? 1 : 0))
          const rowCorrectCount = Number(row.correct_count ?? (row.was_correct === true ? 1 : 0))
          const rowSeenCount = Math.max(1, Number(row.seen_count ?? 1))
          const isWrong = row.was_correct === false || rowWrongCount > 0

          const prev = historyByQuestionId.get(qId)
          if (!prev) {
            historyByQuestionId.set(qId, {
              lastSeenMs: Number.isFinite(seenMs) ? seenMs : 0,
              anyIncorrect: isWrong,
              seenCount: rowSeenCount,
              wrongCount: rowWrongCount,
              correctCount: rowCorrectCount,
              consecutiveCorrect: Number(row.consecutive_correct ?? (row.was_correct === true ? 1 : 0)),
              nextReviewMs: nextRevMs && Number.isFinite(nextRevMs) ? nextRevMs : null,
              mastered: Boolean(row.mastered),
              conceptTag: row.concept_tag ? String(row.concept_tag) : null,
            })
          } else {
            historyByQuestionId.set(qId, {
              lastSeenMs: Math.max(prev.lastSeenMs, Number.isFinite(seenMs) ? seenMs : 0),
              anyIncorrect: prev.anyIncorrect || isWrong,
              seenCount: prev.seenCount + rowSeenCount,
              wrongCount: (prev.wrongCount || 0) + rowWrongCount,
              correctCount: (prev.correctCount || 0) + rowCorrectCount,
              consecutiveCorrect: Math.min(
                prev.consecutiveCorrect || 0,
                Number(row.consecutive_correct ?? 0)
              ),
              nextReviewMs:
                prev.nextReviewMs && nextRevMs
                  ? Math.max(prev.nextReviewMs, nextRevMs)
                  : prev.nextReviewMs ?? nextRevMs,
              mastered: Boolean(prev.mastered && row.mastered),
              conceptTag: prev.conceptTag || (row.concept_tag ? String(row.concept_tag) : null),
            })
          }
        }
      })()
    )

    // Also exclude bank questions currently assigned to pending/active matches of these players (48h)
    queries.push(
      (async () => {
        try {
          const cutoffIso = new Date(Date.now() - 48 * 3_600_000).toISOString()
          const orFilter = uniquePlayerIds
            .slice(0, 4)
            .map(id => `challenger_id.eq.${id},challenged_id.eq.${id}`)
            .join(',')
          const { data: openDuels } = await sb
            .from('play_duels')
            .select('id')
            .in('status', ['pending', 'active'])
            .gte('created_at', cutoffIso)
            .or(orFilter)
            .limit(12)

          const duelIds = (openDuels || []).map((d: any) => d.id).filter(Boolean)
          if (duelIds.length > 0) {
            const { data: openQs } = await sb
              .from('play_duel_questions')
              .select('bank_question_id')
              .in('duel_id', duelIds)
              .not('bank_question_id', 'is', null)
            for (const oq of openQs || []) {
              if (oq?.bank_question_id) recentRoomQuestionIds.add(String(oq.bank_question_id))
            }
          }
        } catch {}
      })()
    )
  }

  // For Classroom Arenas, avoid repeating questions from the last 12 rooms of the same turma/teacher
  if (mode === 'classroom') {
    queries.push(
      (async () => {
        let roomsQ = sb
          .from('play_live_rooms')
          .select('id')
          .eq('mode', 'classroom')
          .order('created_at', { ascending: false })
          .limit(12)

        if (turmaNome && turmaNome.trim()) {
          roomsQ = roomsQ.eq('turma_nome', turmaNome.trim())
        } else if (hostPlayerId) {
          roomsQ = roomsQ.eq('host_player_id', hostPlayerId)
        }

        const { data: recentRooms } = await roomsQ
        const roomIds = (recentRooms || []).map((r: any) => r.id).filter(Boolean)
        if (roomIds.length > 0) {
          const { data: usedQs } = await sb
            .from('play_live_questions')
            .select('bank_question_id')
            .in('room_id', roomIds)
            .not('bank_question_id', 'is', null)
          for (const uq of usedQs || []) {
            if (uq?.bank_question_id) recentRoomQuestionIds.add(String(uq.bank_question_id))
          }
        }
      })()
    )
  }

  await Promise.allSettled(queries)
  return { historyByQuestionId, recentRoomQuestionIds }
}

async function bridgeUnimportedSimuladosToBank(params: {
  sb: any
  theme: PlayTheme
  gradeYear: number
  needed: number
  existingFingerprints: Set<string>
  existingTokenSets: Array<Set<string>>
  repairableFingerprints: Set<string>
  excludeIds: Set<string>
}): Promise<BankQuestionCandidate[]> {
  const {
    sb,
    theme,
    gradeYear,
    needed,
    existingFingerprints,
    existingTokenSets,
    repairableFingerprints,
    excludeIds,
  } = params
  if (needed <= 0) return []

  const bounds = getSafeGradeCycleBounds(gradeYear)
  const [{ data: simDocs }, { data: legacyPqs }, { data: legacySqs }, { data: onlineQs }] = await Promise.all([
    sb
      .from('simulados_upload')
      .select('id, titulo, series, config_estudio, questoes_json')
      .order('created_at', { ascending: false })
      .limit(10),
    sb
      .from('provas_questoes')
      .select(
        'id, enunciado, nivel_dificuldade, id_disciplina, serie, turmas, simulados_disciplinas(nome), provas_alternativas(id, letra, texto, eh_correta, imagem_url)'
      )
      .eq('tipo_questao', 'multipla_escolha')
      .limit(40),
    sb
      .from('simulados_questoes')
      .select(
        'id, enunciado, nivel_dificuldade, id_disciplina, serie, turmas, simulados_disciplinas(nome), simulados_alternativas(id, letra, texto, eh_correta, imagem_url)'
      )
      .eq('tipo_questao', 'multipla_escolha')
      .limit(40),
    sb
      .from('provas_online_questoes')
      .select('id, prova_id, tipo, enunciado, alternativas, explicacao_resposta, dificuldade, anulada, provas_online(turmas, series, serie)')
      .eq('tipo', 'multipla_escolha')
      .eq('anulada', false)
      .limit(30),
  ])

  const candidates: Array<{
    externalId: string
    disciplina: string
    suggestedTheme: PlayTheme
    gradeMin: number
    gradeMax: number
    hasExplicitSeries: boolean
    difficulty: PlayDifficulty
    questionText: string
    questionImages: string[]
    options: PlayOptionFull[]
    hint: string
    explanation: string
  }> = []

  const budget = getReadabilityBudget(gradeYear)
  const maxBridgeStemChars = Math.max(budget.maxStemChars + 140, 420)

  const pushIfReadableAndScoped = (
    norm: ReturnType<typeof extractNormalizedSimuladoQuestion>,
    hasExplicitSeries: boolean
  ) => {
    if (!norm) return
    // Prevent leaking huge ENEM texts or questions without known grade into mismatched classes
    if (!hasExplicitSeries) return
    if (norm.hasMissingMedia || norm.hasUnresolvedContext) return
    if (norm.questionText.length > maxBridgeStemChars) return
    candidates.push({ ...norm, hasExplicitSeries })
  }

  for (const doc of simDocs || []) {
    const hasExplicitSeries = Array.isArray(doc.series) && doc.series.length > 0
    const qList = Array.isArray(doc.questoes_json) ? doc.questoes_json : []
    const excludedKeys = new Set<string>(
      Array.isArray(doc.config_estudio?.questoes_excluidas)
        ? doc.config_estudio.questoes_excluidas.map(String)
        : []
    )
    const normalizedList = extractNormalizedSimuladoQuestionsFromList(qList, {
      source: 'simulados_upload',
      sourceLabel: 'Simulado',
      docId: doc.id,
      docTitle: doc.titulo || 'Simulado Oficial',
      series: doc.series,
      excludedKeys,
    })
    for (const norm of normalizedList) {
      pushIfReadableAndScoped(norm, hasExplicitSeries)
    }
  }

  for (const pq of legacyPqs || []) {
    const seriesVal = pq.serie || pq.turmas
    const hasExplicitSeries = Boolean(seriesVal && (Array.isArray(seriesVal) ? seriesVal.length > 0 : true))
    const norm = extractNormalizedSimuladoQuestion(pq, {
      source: 'provas_questoes',
      sourceLabel: 'Banco Provas',
      docId: pq.id,
      docTitle: 'Banco Oficial de Provas',
      series: seriesVal,
    })
    pushIfReadableAndScoped(norm, hasExplicitSeries)
  }

  for (const sq of legacySqs || []) {
    const seriesVal = sq.serie || sq.turmas
    const hasExplicitSeries = Boolean(seriesVal && (Array.isArray(seriesVal) ? seriesVal.length > 0 : true))
    const norm = extractNormalizedSimuladoQuestion(sq, {
      source: 'simulados_questoes',
      sourceLabel: 'Banco Simulados',
      docId: sq.id,
      docTitle: 'Banco Clássico de Simulados',
      series: seriesVal,
    })
    pushIfReadableAndScoped(norm, hasExplicitSeries)
  }

  for (const oq of onlineQs || []) {
    const pOnline = Array.isArray(oq.provas_online) ? oq.provas_online[0] : oq.provas_online
    const seriesVal = pOnline?.series || pOnline?.serie || pOnline?.turmas
    const hasExplicitSeries = Boolean(seriesVal && (Array.isArray(seriesVal) ? seriesVal.length > 0 : true))
    const norm = extractNormalizedSimuladoQuestion(oq, {
      source: 'provas_online_questoes',
      sourceLabel: 'Prova Online',
      docId: String(oq.prova_id || oq.id),
      docTitle: 'Prova Online',
      series: seriesVal,
    })
    pushIfReadableAndScoped(norm, hasExplicitSeries)
  }

  const eligible = candidates.filter(c => {
    const overlapsGrade = c.gradeMax >= bounds.min && c.gradeMin <= bounds.max
    if (!overlapsGrade) return false
    if (theme !== 'aleatorio' && theme !== 'simulados' && c.suggestedTheme !== theme) {
      return false
    }
    const fp = normalizeQuestionFingerprint(c.questionText)
    if (repairableFingerprints.has(fp) && c.questionImages.length > 0) {
      return true
    }
    return !isNearDuplicateQuestion(c.questionText, existingFingerprints, existingTokenSets)
  })

  const added: BankQuestionCandidate[] = []
  const uploadCache = new Map<string, string>()

  for (const cand of shuffleArray(eligible)) {
    if (added.length >= needed) break

    const persistedMedia = await hydrateAndPersistQuestionMedia(sb, {
      questionImages: cand.questionImages,
      options: cand.options,
      uploadCache,
    })

    const audit = evaluateQuestionReadability({
      questionText: cand.questionText,
      options: persistedMedia.options,
      gradeMin: cand.gradeMin,
      gradeMax: cand.gradeMax,
    })
    const targetAnswerNorm = normalizeTargetAnswer(persistedMedia.options)

    const basePayload = {
      theme: cand.suggestedTheme,
      disciplina_nome: cand.disciplina || 'Geral',
      grade_min: cand.gradeMin,
      grade_max: cand.gradeMax,
      difficulty: cand.difficulty,
      question_text: cand.questionText,
      options: packOptionsWithQuestionImages(persistedMedia.options, persistedMedia.questionImages),
      hint: cand.hint,
      explanation: cand.explanation,
      simulado_questao_id: cand.externalId,
      origin: 'simulados',
      is_active: true,
    }

    let saveRes = await sb
      .from('play_question_bank')
      .upsert(
        {
          ...basePayload,
          target_answer_norm: targetAnswerNorm || null,
          grade_verified: true,
          is_concise: audit.isConcise,
        },
        { onConflict: 'question_text' }
      )
      .select(EXTENDED_BANK_SELECT)
      .single()

    if (saveRes.error) {
      saveRes = await sb
        .from('play_question_bank')
        .upsert(basePayload, { onConflict: 'question_text' })
        .select(BASE_BANK_SELECT)
        .single()
    }

    const saved = saveRes.data
    if (saved?.id && !excludeIds.has(saved.id)) {
      const fp = normalizeQuestionFingerprint(cand.questionText)
      existingFingerprints.add(fp)
      const unpacked = unpackOptionsAndQuestionImages(saved.options, saved.question_images)
      added.push({
        ...saved,
        question_images: unpacked.questionImages,
        options: unpacked.options,
      } as BankQuestionCandidate)
    }
  }

  return added
}

async function resolveThemedAdaptiveDifficulty(params: {
  sb: any
  playerId: string
  theme: PlayTheme
  baseDifficulty: PlayDifficulty
}): Promise<PlayDifficulty> {
  const { sb, playerId, theme, baseDifficulty } = params
  try {
    const themed = await sb.rpc('get_play_student_accuracy_themed', {
      p_player_id: playerId,
      p_theme: theme,
      p_last_n: 20,
    })
    if (!themed.error && themed.data !== null && themed.data !== undefined) {
      return computeAdaptiveDifficulty(baseDifficulty, Number(themed.data))
    }
  } catch {}

  try {
    const { data: acc } = await sb.rpc('get_play_student_accuracy', {
      p_player_id: playerId,
      p_last_n: 20,
    })
    if (acc !== null && acc !== undefined) {
      return computeAdaptiveDifficulty(baseDifficulty, Number(acc))
    }
  } catch {}

  return baseDifficulty
}

// ─── Supply-side engine: dedupe corpus, AI budget, persistence and background replenishment ───

interface CorpusRow {
  id: string
  question_text: string
  concept_tag?: string | null
  target_answer_norm?: string | null
  difficulty?: string | null
  options?: any
  question_images?: any
  embedding?: number[] | null
}

interface DedupeCorpus {
  rows: CorpusRow[]
  fingerprints: Set<string>
  tokenSets: Array<Set<string>>
  embeddings: number[][]
  concepts: string[]
  answers: Array<{ ans: string; tokens: Set<string> }>
  stems: string[]
  difficultyCounts: Record<PlayDifficulty, number>
}

function stemTokenSet(text: string): Set<string> {
  return new Set(
    normalizeQuestionFingerprint(text)
      .split(' ')
      .filter(t => t.length >= 3)
  )
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let overlap = 0
  for (const t of a) if (b.has(t)) overlap++
  return overlap / (a.size + b.size - overlap)
}

function emptyCorpus(): DedupeCorpus {
  return {
    rows: [],
    fingerprints: new Set(),
    tokenSets: [],
    embeddings: [],
    concepts: [],
    answers: [],
    stems: [],
    difficultyCounts: { easy: 0, medium: 0, hard: 0 },
  }
}

function addToCorpus(
  corpus: DedupeCorpus,
  entry: {
    text: string
    conceptTag?: string | null
    answerNorm?: string | null
    difficulty?: string | null
    embedding?: number[] | null
  }
) {
  const fp = normalizeQuestionFingerprint(entry.text)
  if (fp) corpus.fingerprints.add(fp)
  const toks = stemTokenSet(entry.text)
  if (toks.size >= 4) corpus.tokenSets.push(toks)
  if (Array.isArray(entry.embedding) && entry.embedding.length > 0) corpus.embeddings.push(entry.embedding)
  const tag = String(entry.conceptTag || '').trim().toLowerCase()
  if (tag) corpus.concepts.push(tag)
  const ans = String(entry.answerNorm || '').trim()
  if (ans) corpus.answers.push({ ans, tokens: toks })
  const snippet = cleanRichHtmlToText(entry.text).slice(0, 80)
  if (snippet) corpus.stems.push(snippet)
  const d = entry.difficulty as PlayDifficulty
  if (d === 'easy' || d === 'medium' || d === 'hard') corpus.difficultyCounts[d]++
}

function correctOptionText(options: any, questionImages?: any): string {
  try {
    const unpacked = unpackOptionsAndQuestionImages(options, questionImages)
    return unpacked.options.find(o => o.isCorrect)?.text || ''
  } catch {
    return ''
  }
}

/** Whole theme/grade-band bank (lean columns) used ONLY to prevent near-duplicates and steer the AI prompt. */
async function fetchDedupeCorpus(sb: any, theme: string, gradeYear: number): Promise<DedupeCorpus> {
  const corpus = emptyCorpus()
  const bounds = getSafeGradeCycleBounds(gradeYear)

  const run = async (cols: string) => {
    let q = sb
      .from('play_question_bank')
      .select(cols)
      .eq('is_active', true)
      .lte('grade_min', bounds.max)
      .gte('grade_max', bounds.min)
      .order('created_at', { ascending: false })
      .limit(2000)
    if (theme === 'aleatorio') {
      q = q.neq('theme', 'simulados').neq('origin', 'simulados').is('simulado_questao_id', null)
    } else if (theme === 'simulados') {
      q = q.or('theme.eq.simulados,origin.eq.simulados,origin.eq.manual,origin.eq.teacher')
    } else {
      q = q.eq('theme', theme)
    }
    return q
  }

  let res = await run('id, question_text, difficulty, options, question_images, concept_tag, target_answer_norm, embedding')
  if (res.error) res = await run('id, question_text, difficulty, options, question_images')

  const rows: CorpusRow[] = Array.isArray(res.data) ? res.data : []
  corpus.rows = rows
  // oldest → newest so that "stems.slice(-N)" keeps the most recent
  for (const r of [...rows].reverse()) {
    addToCorpus(corpus, {
      text: r.question_text,
      conceptTag: r.concept_tag,
      answerNorm: r.target_answer_norm,
      difficulty: r.difficulty,
      embedding: r.embedding,
    })
  }
  return corpus
}

/** Lazily embeds legacy bank rows so semantic duplicate detection becomes effective without manual backfills. */
async function backfillCorpusEmbeddings(
  sb: any,
  ai: GoogleGenAI,
  corpus: DedupeCorpus,
  limit: number
): Promise<number> {
  const missing = corpus.rows.filter(r => !Array.isArray(r.embedding) || r.embedding.length === 0).slice(0, limit)
  let done = 0
  for (let i = 0; i < missing.length; i += 8) {
    const chunk = missing.slice(i, i + 8)
    await Promise.all(
      chunk.map(async row => {
        const vec = await generateQuestionEmbedding(
          ai,
          `${row.question_text} | ${correctOptionText(row.options, row.question_images)}`
        )
        if (!vec) return
        const { error } = await sb.from('play_question_bank').update({ embedding: vec }).eq('id', row.id)
        if (!error) {
          row.embedding = vec
          corpus.embeddings.push(vec)
          done++
        }
      })
    )
  }
  return done
}

function isDraftDuplicate(draft: GeneratedQuestionDraft, corpus: DedupeCorpus, vec: number[] | null): boolean {
  if (isNearDuplicateQuestion(draft.questionText, corpus.fingerprints, corpus.tokenSets)) return true

  const tag = String(draft.conceptTag || '').trim().toLowerCase()
  if (tag && corpus.concepts.some(c => areConceptsSimilar(c, tag))) return true

  const ansNorm = normalizeTargetAnswer(draft.options)
  if (ansNorm) {
    const toks = stemTokenSet(draft.questionText)
    for (const a of corpus.answers) {
      if (a.ans === ansNorm && jaccard(toks, a.tokens) >= 0.3) return true
    }
  }

  if (vec && isSemanticEmbeddingDuplicate(vec, corpus.embeddings, 0.85)) return true
  return false
}

async function checkAiBudget(sb: any, playerId?: string): Promise<boolean> {
  try {
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const base = () =>
      sb
        .from('play_ai_logs')
        .select('id', { count: 'exact', head: true })
        .eq('feature', 'generate_questions')
        .eq('success', true)
        .gte('created_at', since)
    const [globalRes, mineRes] = await Promise.all([
      base(),
      playerId ? base().eq('player_id', playerId) : Promise.resolve({ count: 0 }),
    ])
    return (globalRes.count || 0) < AI_BATCH_CAP_GLOBAL_24H && (mineRes.count || 0) < AI_BATCH_CAP_PER_PLAYER_24H
  } catch {
    return true
  }
}

/**
 * Dedupes (lexical + concept + answer + semantic) and persists AI drafts into the bank.
 * Mutates `corpus` so consecutive batches in the same request keep deduping against each other.
 */
async function persistGeneratedDrafts(params: {
  sb: any
  drafts: GeneratedQuestionDraft[]
  corpus: DedupeCorpus
  theme: string
  difficulty: PlayDifficulty
  gradeYear: number
  subtopicFallback?: string | null
  createdBy?: string | null
}): Promise<{ inserted: BankQuestionCandidate[]; rejected: number }> {
  const { sb, drafts, corpus, theme, difficulty, gradeYear } = params
  const bounds = getSafeGradeCycleBounds(gradeYear)
  const gradeMin = Math.max(bounds.min, gradeYear - 1)
  const gradeMax = Math.min(bounds.max, gradeYear + 1)

  const apiKey = await getImpactoPlayGeminiApiKey()
  const aiClient = apiKey ? new GoogleGenAI({ apiKey }) : null

  // Embed every draft (cheap, parallel) so semantic dedupe works even while the bank has no embeddings yet.
  const vectors = await Promise.all(
    drafts.map(d =>
      aiClient
        ? generateQuestionEmbedding(aiClient, `${d.questionText} | ${d.options.find(o => o.isCorrect)?.text || ''}`)
        : Promise.resolve(null)
    )
  )

  const inserted: BankQuestionCandidate[] = []
  let rejected = 0

  for (let i = 0; i < drafts.length; i++) {
    const gq = drafts[i]
    const vec = vectors[i]
    if (isDraftDuplicate(gq, corpus, vec)) {
      rejected++
      continue
    }

    const audit = evaluateQuestionReadability({
      questionText: gq.questionText,
      options: gq.options,
      gradeMin,
      gradeMax,
    })
    const targetAnswerNorm = normalizeTargetAnswer(gq.options)
    const baseInsert = {
      theme,
      subtopic: gq.subtopic || params.subtopicFallback || null,
      grade_min: gradeMin,
      grade_max: gradeMax,
      difficulty,
      question_text: gq.questionText,
      options: gq.options,
      hint: gq.hint,
      explanation: gq.explanation,
      origin: 'ai',
      created_by: params.createdBy || null,
      is_active: true,
    }

    let insRes = await sb
      .from('play_question_bank')
      .upsert(
        {
          ...baseInsert,
          concept_tag: gq.conceptTag || null,
          target_answer_norm: targetAnswerNorm || null,
          bloom_level: gq.bloomLevel || 'understand',
          grade_verified: true,
          is_concise: audit.isConcise,
          ...(vec ? { embedding: vec } : {}),
        },
        { onConflict: 'question_text' }
      )
      .select(EXTENDED_BANK_SELECT)
      .single()

    if (insRes.error) {
      insRes = await sb
        .from('play_question_bank')
        .upsert(baseInsert, { onConflict: 'question_text' })
        .select(BASE_BANK_SELECT)
        .single()
    }

    const saved = insRes.data
    if (!saved?.id) continue

    addToCorpus(corpus, {
      text: gq.questionText,
      conceptTag: gq.conceptTag,
      answerNorm: targetAnswerNorm,
      difficulty,
      embedding: vec,
    })
    inserted.push({ ...saved, options: gq.options, embedding: vec ?? saved.embedding ?? null } as BankQuestionCandidate)
  }

  return { inserted, rejected }
}

const replenishState = new Map<string, { runningSince: number; lastRunMs: number }>()

/**
 * Background top-up of the shared bank for a theme + grade band.
 * Keeps a healthy stock of NEW questions ahead of student demand, so matches rarely wait on (or run out of) AI.
 */
export async function replenishQuestionBank(params: {
  theme: PlayTheme | string
  gradeYear: number
  gradeLabel?: string
  batchSize?: number
}): Promise<{ saved: number; rejected: number; embeddedBackfill: number; skipped?: string }> {
  const key = `${params.theme}|${Math.round(params.gradeYear)}`
  const now = Date.now()
  const st = replenishState.get(key)
  if (st && (now - st.runningSince < 180_000 || now - st.lastRunMs < 120_000)) {
    return { saved: 0, rejected: 0, embeddedBackfill: 0, skipped: 'cooldown' }
  }
  replenishState.set(key, { runningSince: now, lastRunMs: st?.lastRunMs || 0 })

  try {
    const sb = getAdminClient()
    if (!(await checkAiBudget(sb))) {
      return { saved: 0, rejected: 0, embeddedBackfill: 0, skipped: 'budget' }
    }

    const corpus = await fetchDedupeCorpus(sb, String(params.theme), params.gradeYear)

    const apiKey = await getImpactoPlayGeminiApiKey()
    let embeddedBackfill = 0
    if (apiKey) {
      embeddedBackfill = await backfillCorpusEmbeddings(sb, new GoogleGenAI({ apiKey }), corpus, 40)
    }

    // Balance difficulty: fill the level this theme/grade band has the least of.
    const levels: PlayDifficulty[] = ['medium', 'easy', 'hard']
    const difficulty = levels.reduce((best, lvl) =>
      corpus.difficultyCounts[lvl] < corpus.difficultyCounts[best] ? lvl : best
    )

    const gen = await generateQuestionsWithGeminiDetailed({
      theme: params.theme,
      difficulty,
      count: Math.min(14, Math.max(6, params.batchSize || 12)),
      grade: params.gradeLabel,
      recentQuestions: corpus.stems.slice(-45),
      avoidConcepts: corpus.concepts.slice(-160),
      playerId: 'bank-replenish',
    })
    if (gen.usedFallback) {
      return { saved: 0, rejected: 0, embeddedBackfill, skipped: gen.error || 'ai-unavailable' }
    }

    const { inserted, rejected } = await persistGeneratedDrafts({
      sb,
      drafts: gen.questions,
      corpus,
      theme: String(params.theme),
      difficulty,
      gradeYear: params.gradeYear,
    })
    return { saved: inserted.length, rejected, embeddedBackfill }
  } catch (err: any) {
    return { saved: 0, rejected: 0, embeddedBackfill: 0, skipped: String(err?.message || 'error').slice(0, 120) }
  } finally {
    replenishState.set(key, { runningSince: 0, lastRunMs: Date.now() })
  }
}

function scheduleBankReplenish(params: Parameters<typeof replenishQuestionBank>[0]) {
  const job = () =>
    replenishQuestionBank(params).then(
      () => {},
      () => {}
    )
  try {
    after(job)
  } catch {
    // Outside a request scope (scripts/tests): best-effort fire-and-forget
    void job()
  }
}

/**
 * Records that these questions were SHOWN to the students (seen_count = 0 until they actually answer),
 * so abandoned/expired matches no longer make the same questions look "new" again.
 * Existing rows (mastery, streaks, review dates) are never touched.
 */
async function markQuestionsServed(params: {
  sb: any
  playerIds: string[]
  rows: BankQuestionCandidate[]
  theme: string
}) {
  const { sb, rows } = params
  const playerIds = Array.from(new Set(params.playerIds.filter(Boolean)))
  if (playerIds.length === 0 || rows.length === 0) return
  const nowIso = new Date().toISOString()
  const reviewIso = new Date(Date.now() + 2 * 86_400_000).toISOString()

  await Promise.allSettled(
    playerIds.map(async playerId => {
      const full = rows.map(r => ({
        player_id: playerId,
        question_id: r.id,
        theme: params.theme || r.theme || 'aleatorio',
        was_correct: null,
        seen_at: nowIso,
        seen_count: 0,
        next_review_at: reviewIso,
        concept_tag: r.concept_tag || null,
      }))
      const res = await sb
        .from('play_student_question_history')
        .upsert(full, { onConflict: 'player_id,question_id', ignoreDuplicates: true })
      if (res?.error) {
        await sb
          .from('play_student_question_history')
          .upsert(
            rows.map(r => ({
              player_id: playerId,
              question_id: r.id,
              theme: params.theme || r.theme || 'aleatorio',
              was_correct: null,
              seen_at: nowIso,
            })),
            { onConflict: 'player_id,question_id', ignoreDuplicates: true }
          )
      }
    })
  )
}

async function fetchParticipantBayesianAbilities(params: {
  sb: any
  playerIds: string[]
  theme: PlayTheme
}): Promise<Map<string, BayesianAbilityEstimate>> {
  const { sb, playerIds, theme } = params
  const uniqueIds = Array.from(new Set(playerIds.filter(Boolean))).slice(0, 60)
  const result = new Map<string, BayesianAbilityEstimate>()
  if (uniqueIds.length === 0) return result

  try {
    const { data: rows } = await sb
      .from('play_student_question_history')
      .select('player_id, question_id, theme, was_correct, seen_at')
      .in('player_id', uniqueIds)
      .not('was_correct', 'is', null)
      .order('seen_at', { ascending: false })
      .limit(Math.min(1200, uniqueIds.length * 30))

    const allRows = Array.isArray(rows) ? rows : []
    const qIds = Array.from(
      new Set(allRows.map((r: any) => r?.question_id).filter(Boolean).map(String))
    ).slice(0, 300)

    const diffMap = new Map<string, PlayDifficulty>()
    if (qIds.length > 0) {
      const { data: qRows } = await sb
        .from('play_question_bank')
        .select('id, difficulty, calibrated_difficulty')
        .in('id', qIds)
      for (const qr of qRows || []) {
        const d = qr.calibrated_difficulty || qr.difficulty
        if (d === 'easy' || d === 'medium' || d === 'hard') {
          diffMap.set(String(qr.id), d)
        }
      }
    }

    const byPlayer = new Map<string, typeof allRows>()
    for (const r of allRows) {
      const pid = String(r.player_id || '')
      if (!pid) continue
      const bucket = byPlayer.get(pid) || []
      // Prefer same-theme observations first when available, keeping others as secondary signal
      if (theme === 'aleatorio' || r.theme === theme || bucket.length < 15) {
        bucket.push(r)
        byPlayer.set(pid, bucket)
      }
    }

    const nowMs = Date.now()
    for (const pid of uniqueIds) {
      const pRows = byPlayer.get(pid) || []
      const themedRows =
        theme !== 'aleatorio' ? pRows.filter((r: any) => r.theme === theme) : pRows
      const sourceRows = themedRows.length >= 5 ? themedRows : pRows
      const ability = computeBayesianStudentAbility(
        sourceRows.map((r: any) => ({
          wasCorrect: r.was_correct === true ? true : r.was_correct === false ? false : null,
          difficulty: diffMap.get(String(r.question_id)) || 'medium',
          seenAtMs: r.seen_at ? new Date(r.seen_at).getTime() : nowMs,
        })),
        nowMs
      )
      result.set(pid, ability)
    }
  } catch {
    // Non-blocking: falls back to neutral Beta prior (0.60)
  }

  return result
}

export async function getQuestionsForMatch(params: {
  theme: PlayTheme
  difficulty: PlayDifficulty
  count: number
  playerId: string
  playerIds?: string[]
  grade?: string
  participantGrades?: string
  participantGradeContexts?: Array<{ playerId: string; gradeYear: number; isEarlyChildhood?: boolean }>
  gradeGap?: number
  autoBalance?: boolean
  strictGradeMatch?: boolean
  includeSimulados?: boolean
  topic?: string
  mode?: 'solo' | 'challenge' | '1v1' | '2v2' | 'classroom'
  turmaNome?: string
}): Promise<PlayQuestionFull[]> {
  const startMs = Date.now()
  const sb = getAdminClient()
  const requestedDifficulty = normalizePlayDifficulty(params.difficulty)
  const parsedGrade = parseGradeContext(params.grade || params.turmaNome)
  const gradeYear = parsedGrade.year
  const cleanTopic = String(params.topic || '').trim()

  const targetPlayerIds = Array.from(
    new Set(
      (params.mode === 'classroom'
        ? params.playerIds || []
        : [params.playerId, ...(params.playerIds || [])]
      ).filter(Boolean)
    )
  )

  const abilityTargetIds =
    params.autoBalance === false && params.mode !== 'classroom'
      ? [params.playerId].filter(Boolean)
      : targetPlayerIds

  // 1. Load candidate pool, anti-repetition history, and Bayesian abilities in parallel
  const [pool, historyRes, abilityMap] = await Promise.all([
    fetchCandidatePoolFromBank({
      sb,
      theme: params.theme,
      gradeYear,
      difficulty: requestedDifficulty,
      topic: cleanTopic,
      playerId: params.mode === 'classroom' ? undefined : params.playerId,
    }),
    fetchCombinedAntiRepetitionHistory({
      sb,
      playerIds: targetPlayerIds,
      mode: params.mode,
      turmaNome: params.turmaNome,
      hostPlayerId: params.playerId,
    }),
    fetchParticipantBayesianAbilities({
      sb,
      playerIds: abilityTargetIds,
      theme: params.theme,
    }),
  ])

  const creatorAbility = abilityMap.get(params.playerId) || {
    theta: 0.6,
    confidence: 0,
    effectiveSamples: 0,
  }
  const participantCalibInputs: ParticipantCalibrationInput[] =
    params.participantGradeContexts && params.participantGradeContexts.length > 0
      ? params.participantGradeContexts.map(pc => ({
          playerId: pc.playerId,
          gradeYear: pc.gradeYear,
          isEarlyChildhood: pc.isEarlyChildhood,
          ability: abilityMap.get(pc.playerId) || { theta: 0.6, confidence: 0, effectiveSamples: 0 },
        }))
      : abilityTargetIds.map(pid => ({
          playerId: pid,
          gradeYear,
          isEarlyChildhood: parsedGrade.isEarlyChildhood,
          ability: abilityMap.get(pid) || { theta: 0.6, confidence: 0, effectiveSamples: 0 },
        }))

  const calibration = calibrateMatchDifficultyAndGrade({
    mode: params.mode,
    autoBalance: Boolean(params.autoBalance),
    baseDifficulty: requestedDifficulty,
    anchorGradeYear: gradeYear,
    gradeGap: params.gradeGap ?? 0,
    creatorAbility,
    participants: participantCalibInputs,
  })
  const effectiveDifficulty = calibration.effectiveDifficulty
  const strictGradeMatch = params.strictGradeMatch ?? calibration.strictGradeMatch
  const strictDifficultyMatch = effectiveDifficulty === 'easy' || effectiveDifficulty === 'hard'

  const existingFingerprints = new Set<string>()
  const existingTokenSets: Array<Set<string>> = []
  const repairableFingerprints = new Set<string>()
  const existingEmbeddings: number[][] = []

  for (const r of pool) {
    if (Array.isArray(r.embedding) && r.embedding.length > 0) {
      existingEmbeddings.push(r.embedding)
    }
    const fp = normalizeQuestionFingerprint(r.question_text)
    if (!fp) continue
    existingFingerprints.add(fp)
    const mediaCheck = detectUnresolvedQuestionMedia({
      questionText: r.question_text,
      questionImages: r.question_images,
      options: r.options,
    })
    if (mediaCheck.missingMedia) {
      repairableFingerprints.add(fp)
    }
    const toks = new Set(fp.split(' ').filter(t => t.length >= 3))
    if (toks.size >= 4) existingTokenSets.push(toks)
  }

  // 2. DB-first selection with spaced repetition, Bayesian difficulty alignment, strict grade/difficulty match & concept diversity
  const selection = selectQuestionsFromPool({
    candidates: pool,
    theme: params.theme,
    effectiveDifficulty,
    targetDifficultyScore: calibration.targetDifficultyScore,
    strictGradeMatch,
    strictDifficultyMatch,
    gradeYear,
    count: params.count,
    historyByQuestionId: historyRes.historyByQuestionId,
    recentRoomQuestionIds: historyRes.recentRoomQuestionIds,
    topic: cleanTopic,
  })

  const selectedRows: BankQuestionCandidate[] = [...selection.selected]
  let bridgedCount = 0

  // 4. Bridge unimported school Simulados / Provas before touching Gemini AI (never for 'aleatorio')
  if (selection.missingCount > 0 && !cleanTopic && params.theme !== 'aleatorio') {
    const shouldBridge =
      params.theme === 'simulados' ||
      params.includeSimulados ||
      ['matematica', 'portugues', 'ciencias', 'historia', 'geografia', 'arte', 'esportes'].includes(
        params.theme
      )

    if (shouldBridge) {
      const excludeIds = new Set<string>([
        ...selectedRows.map(r => r.id),
        ...Array.from(historyRes.historyByQuestionId.keys()),
        ...Array.from(historyRes.recentRoomQuestionIds),
      ])
      const bridged = await bridgeUnimportedSimuladosToBank({
        sb,
        theme: params.theme,
        gradeYear,
        needed: selection.missingCount,
        existingFingerprints,
        existingTokenSets,
        repairableFingerprints,
        excludeIds,
      })

      if (bridged.length > 0) {
        bridgedCount = bridged.length
        selectedRows.push(...bridged.slice(0, params.count - selectedRows.length))
      }
    }
  }

  // 5. Generate the missing deficit via Gemini (up to 2 attempts). The AI budget is only a safety rail:
  //    running out of fresh questions is worse for students than a few extra cheap flash-lite calls.
  let generatedUsedCount = 0
  let generatedSavedCount = 0
  let dedupeCorpus: DedupeCorpus | null = null

  if (selectedRows.length < params.count && selection.shouldCallAi) {
    const allowAiCall = await checkAiBudget(sb, params.mode !== 'classroom' ? params.playerId : undefined)

    if (allowAiCall) {
      dedupeCorpus = await fetchDedupeCorpus(sb, params.theme, gradeYear).catch(() => emptyCorpus())
      // Selected-but-not-yet-persisted-in-corpus items are already part of the bank corpus.

      for (let attempt = 0; attempt < 2 && selectedRows.length < params.count; attempt++) {
        const missingNow = params.count - selectedRows.length
        const batchToGenerate = Math.min(10, Math.max(missingNow + 2, cleanTopic ? 4 : 6))

        const aiResult = await generateQuestionsWithGeminiDetailed({
          theme: cleanTopic ? `${params.theme} — Tópico específico: ${cleanTopic}` : params.theme,
          difficulty: effectiveDifficulty,
          count: batchToGenerate,
          grade: parsedGrade.isExplicit ? parsedGrade.label : params.grade,
          participantGrades: params.participantGrades || params.turmaNome || undefined,
          recentQuestions: [...selectedRows.map(r => r.question_text), ...dedupeCorpus.stems.slice(-45)],
          avoidConcepts: dedupeCorpus.concepts.slice(-160),
          playerId: params.playerId,
        })
        if (aiResult.usedFallback) break

        const { inserted } = await persistGeneratedDrafts({
          sb,
          drafts: aiResult.questions,
          corpus: dedupeCorpus,
          theme: params.theme,
          difficulty: effectiveDifficulty,
          gradeYear,
          subtopicFallback: cleanTopic || null,
          createdBy: params.mode === 'classroom' ? params.playerId : null,
        })

        for (const row of inserted) {
          generatedSavedCount++
          if (selectedRows.length < params.count) {
            selectedRows.push(row)
            generatedUsedCount++
          }
        }
      }
    }
  }

  // 6. If still short (e.g., Gemini unavailable / daily cap / duplicates), safely recycle oldest-seen bank items before static fallback
  if (selectedRows.length < params.count) {
    const emergencySelection = selectQuestionsFromPool({
      candidates: pool.filter(p => !selectedRows.some(s => s.id === p.id)),
      theme: params.theme,
      effectiveDifficulty,
      targetDifficultyScore: calibration.targetDifficultyScore,
      strictGradeMatch,
      strictDifficultyMatch,
      gradeYear,
      count: params.count - selectedRows.length,
      historyByQuestionId: historyRes.historyByQuestionId,
      recentRoomQuestionIds: historyRes.recentRoomQuestionIds,
      topic: cleanTopic,
      allowRecentFallback: true,
    })
    selectedRows.push(...emergencySelection.selected)
  }

  const results: PlayQuestionFull[] = selectedRows
    .slice(0, params.count)
    .map((row, idx) => toPlayQuestionFull(row, idx))

  // 7. Last-resort offline fallback (NEVER persisted to play_question_bank!)
  if (results.length < params.count) {
    const fallbackItems = buildFallbackQuestions(params.theme, params.count - results.length)
    for (const fb of fallbackItems) {
      if (results.length >= params.count) break
      results.push({
        id: crypto.randomUUID(),
        questionText: fb.questionText,
        options: fb.options,
        hint: fb.hint,
        explanation: fb.explanation,
        sortOrder: results.length,
      })
    }
  }

  // 8. Persist usage counters and DB cache-hit telemetry properly
  const usedBankIds = results.map(r => r.bankQuestionId).filter((id): id is string => Boolean(id))
  const telemetryTasks: Promise<unknown>[] = usedBankIds.map(qId =>
    Promise.resolve(sb.rpc('increment_play_question_usage', { p_question_id: qId }))
  )

  if (usedBankIds.length > 0) {
    telemetryTasks.push(
      Promise.resolve(
        sb.from('play_ai_logs').insert({
          feature: 'match_questions',
          model: 'play_question_bank',
          response_ms: Date.now() - startMs,
          cache_hit: generatedUsedCount === 0,
          success: true,
          error_msg: JSON.stringify({
            fromBank: Math.max(0, usedBankIds.length - bridgedCount - generatedUsedCount),
            fromBridge: bridgedCount,
            fromAi: generatedUsedCount,
            freshPool: selection.freshPoolSize,
            twinPool: selection.conceptDuplicatePoolSize,
            recycled: Math.max(
              0,
              usedBankIds.length - bridgedCount - generatedUsedCount - selection.freshUsed
            ),
            theme: params.theme,
            mode: params.mode || 'match',
            autoBalance: Boolean(params.autoBalance),
            gradeYear,
            requestedDifficulty,
            targetDifficultyScore: calibration.targetDifficultyScore,
            effectiveDifficulty,
            anchorAbility: calibration.anchorAbility,
          }),
          player_id: params.playerId || null,
        })
      )
    )
  }

  // 8b. Remember what was SHOWN (not only what was answered) so abandoned matches don't make questions look new again
  const servedRows = selectedRows.slice(0, params.count)
  if (targetPlayerIds.length > 0 && servedRows.length > 0) {
    telemetryTasks.push(
      markQuestionsServed({ sb, playerIds: targetPlayerIds, rows: servedRows, theme: String(params.theme) })
    )
  }

  // 8c. Proactive supply: when this student's stock of genuinely new questions runs low, top up the shared
  //     bank in the background (after the response) so the NEXT match never starves or waits on the AI.
  const freshLeft =
    Math.max(0, selection.freshPoolSize - selection.freshUsed) +
    Math.max(0, generatedSavedCount - generatedUsedCount)
  const lowWater = Math.max(params.count * 3, 30)
  if (!cleanTopic && params.theme !== 'simulados' && freshLeft < lowWater) {
    scheduleBankReplenish({
      theme: params.theme,
      gradeYear,
      gradeLabel: parsedGrade.isExplicit ? parsedGrade.label : params.grade,
      batchSize: freshLeft < params.count ? 14 : 10,
    })
  }

  if (telemetryTasks.length > 0) {
    await Promise.allSettled(telemetryTasks)
  }

  return results.slice(0, params.count)
}

function buildFallbackQuestions(theme: string, count: number): GeneratedQuestionDraft[] {
  if (theme === 'conhecimentos_gerais') {
    const gkBank: GeneratedQuestionDraft[] = [
      {
        questionText: 'Qual é o maior planeta do Sistema Solar?',
        options: [
          { id: 'a', text: 'Júpiter', isCorrect: true },
          { id: 'b', text: 'Saturno', isCorrect: false },
          { id: 'c', text: 'Terra', isCorrect: false },
          { id: 'd', text: 'Marte', isCorrect: false },
        ],
        hint: 'É um gigante gasoso com uma famosa mancha vermelha.',
        explanation: 'Júpiter é o maior planeta do nosso Sistema Solar!',
      },
      {
        questionText: 'Qual animal terrestre é conhecido por ser o mais rápido do mundo?',
        options: [
          { id: 'a', text: 'Guepardo (chita)', isCorrect: true },
          { id: 'b', text: 'Leão', isCorrect: false },
          { id: 'c', text: 'Canguru', isCorrect: false },
          { id: 'd', text: 'Cavalo', isCorrect: false },
        ],
        hint: 'É um felino cheio de pintinhas pretas que vive na savana.',
        explanation: 'O guepardo pode passar de 100 km/h em corridas curtas!',
      },
      {
        questionText: 'Qual é a capital do Brasil?',
        options: [
          { id: 'a', text: 'Brasília', isCorrect: true },
          { id: 'b', text: 'Rio de Janeiro', isCorrect: false },
          { id: 'c', text: 'São Paulo', isCorrect: false },
          { id: 'd', text: 'Salvador', isCorrect: false },
        ],
        hint: 'Foi planejada e inaugurada em 1960 no Centro-Oeste.',
        explanation: 'Brasília é a capital federal do Brasil desde 1960.',
      },
      {
        questionText: 'De qual fruta vem o chocolate?',
        options: [
          { id: 'a', text: 'Cacau', isCorrect: true },
          { id: 'b', text: 'Café', isCorrect: false },
          { id: 'c', text: 'Cupuaçu', isCorrect: false },
          { id: 'd', text: 'Guaraná', isCorrect: false },
        ],
        hint: 'Suas sementes são torradas e moídas para fazer o doce.',
        explanation: 'O chocolate é produzido a partir das sementes do cacau!',
      },
      {
        questionText: 'Quantos dias tem um ano bissexto?',
        options: [
          { id: 'a', text: '366 dias', isCorrect: true },
          { id: 'b', text: '365 dias', isCorrect: false },
          { id: 'c', text: '364 dias', isCorrect: false },
          { id: 'd', text: '360 dias', isCorrect: false },
        ],
        hint: 'Fevereiro ganha um dia extra nesse ano especial.',
        explanation: 'Nos anos bissextos, fevereiro tem 29 dias, somando 366 dias no ano.',
      },
      {
        questionText: 'Qual gás as plantas liberam principalmente durante a fotossíntese?',
        options: [
          { id: 'a', text: 'Oxigênio', isCorrect: true },
          { id: 'b', text: 'Gás hélio', isCorrect: false },
          { id: 'c', text: 'Metano', isCorrect: false },
          { id: 'd', text: 'Ozônio', isCorrect: false },
        ],
        hint: 'É o gás essencial que nós respiramos!',
        explanation: 'Durante a fotossíntese, as plantas liberam oxigênio no ar.',
      },
      {
        questionText: 'Qual continente abriga a maior parte dos países de língua espanhola na América?',
        options: [
          { id: 'a', text: 'América Latina', isCorrect: true },
          { id: 'b', text: 'Europa Oriental', isCorrect: false },
          { id: 'c', text: 'Oceania', isCorrect: false },
          { id: 'd', text: 'Ásia Central', isCorrect: false },
        ],
        hint: 'Inclui países vizinhos do Brasil como Argentina e Colômbia.',
        explanation: 'A América Latina reúne a maioria dos países que falam espanhol.',
      },
      {
        questionText: 'Que instrumento usamos para medir a temperatura do corpo ou do ambiente?',
        options: [
          { id: 'a', text: 'Termômetro', isCorrect: true },
          { id: 'b', text: 'Bússola', isCorrect: false },
          { id: 'c', text: 'Barômetro', isCorrect: false },
          { id: 'd', text: 'Velocímetro', isCorrect: false },
        ],
        hint: 'Mostra os graus Celsius (°C).',
        explanation: 'O termômetro mede a temperatura em graus.',
      },
    ]
    return shuffleArray(gkBank).slice(0, Math.min(count, gkBank.length))
  }

  if (theme === 'series_tv') {
    const tvBank: GeneratedQuestionDraft[] = [
      {
        questionText: 'Em "Avatar: A Lenda de Aang", quantos elementos principais o Avatar domina?',
        options: [
          { id: 'a', text: 'Quatro (Água, Terra, Fogo e Ar)', isCorrect: true },
          { id: 'b', text: 'Dois (Fogo e Ar)', isCorrect: false },
          { id: 'c', text: 'Três (Água, Vento e Gelo)', isCorrect: false },
          { id: 'd', text: 'Cinco elementos metálicos', isCorrect: false },
        ],
        hint: 'As quatro nações levam o nome desses elementos.',
        explanation: 'O Avatar domina Água, Terra, Fogo e Ar.',
      },
      {
        questionText: 'Em "Stranger Things", como se chama a dimensão paralela sombria de onde vem o Demogorgon?',
        options: [
          { id: 'a', text: 'Mundo Invertido', isCorrect: true },
          { id: 'b', text: 'Vale das Sombras', isCorrect: false },
          { id: 'c', text: 'Zona Fantasma', isCorrect: false },
          { id: 'd', text: 'Portal Carmesim', isCorrect: false },
        ],
        hint: 'Em inglês, chama-se "Upside Down".',
        explanation: 'O Mundo Invertido é a dimensão paralela hostil da série.',
      },
      {
        questionText: 'Qual série infantil de Monteiro Lobato mostra Emília, Visconde e Narizinho?',
        options: [
          { id: 'a', text: 'Sítio do Picapau Amarelo', isCorrect: true },
          { id: 'b', text: 'Castelo Rá-Tim-Bum', isCorrect: false },
          { id: 'c', text: 'Cocoricó', isCorrect: false },
          { id: 'd', text: 'Mundo da Lua', isCorrect: false },
        ],
        hint: 'Os personagens vivem no sítio de Dona Benta.',
        explanation: 'O Sítio do Picapau Amarelo é um clássico de Monteiro Lobato.',
      },
      {
        questionText: 'Na série "Wandinha", qual é o nome da escola onde a protagonista estuda?',
        options: [
          { id: 'a', text: 'Academia Nunca Mais', isCorrect: true },
          { id: 'b', text: 'Instituto Xavier', isCorrect: false },
          { id: 'c', text: 'Colégio Hogwarts', isCorrect: false },
          { id: 'd', text: 'Escola Hawkins', isCorrect: false },
        ],
        hint: 'Refere-se ao famoso corvo de Edgar Allan Poe ("Nevermore").',
        explanation: 'Wandinha estuda na Academia Nunca Mais (Nevermore Academy).',
      },
      {
        questionText: 'Em "Divertida Mente 1", qual destas emoções NÃO estava na mente de Riley?',
        options: [
          { id: 'a', text: 'Ansiedade', isCorrect: true },
          { id: 'b', text: 'Alegria', isCorrect: false },
          { id: 'c', text: 'Nojinho', isCorrect: false },
          { id: 'd', text: 'Medo', isCorrect: false },
        ],
        hint: 'Essa emoção só aparece no segundo filme.',
        explanation: 'Ansiedade chega apenas em Divertida Mente 2.',
      },
      {
        questionText: 'No seriado "Chaves", onde o protagonista costumava se esconder no pátio da vila?',
        options: [
          { id: 'a', text: 'Em um barril', isCorrect: true },
          { id: 'b', text: 'Na casa número 71', isCorrect: false },
          { id: 'c', text: 'No apartamento do Seu Madruga', isCorrect: false },
          { id: 'd', text: 'Em uma barraca no telhado', isCorrect: false },
        ],
        hint: 'Fica bem no centro do pátio principal.',
        explanation: 'O barril no pátio é o esconderijo icônico do Chaves.',
      },
      {
        questionText: 'Qual programa da TV Cultura tinha Nino, Morgana, Dr. Victor, Pedro, Biba e Zequinha?',
        options: [
          { id: 'a', text: 'Castelo Rá-Tim-Bum', isCorrect: true },
          { id: 'b', text: 'Vila Sésamo', isCorrect: false },
          { id: 'c', text: 'TV Colosso', isCorrect: false },
          { id: 'd', text: 'Catalendas', isCorrect: false },
        ],
        hint: 'Tinha um porteiro robô e o quadro "Lavar as Mãos".',
        explanation: 'Castelo Rá-Tim-Bum foi exibido na TV Cultura nos anos 1990.',
      },
      {
        questionText: 'Em "The Mandalorian" (Star Wars), qual é o verdadeiro nome do "Baby Yoda"?',
        options: [
          { id: 'a', text: 'Grogu', isCorrect: true },
          { id: 'b', text: 'Mando', isCorrect: false },
          { id: 'c', text: 'Ahsoka', isCorrect: false },
          { id: 'd', text: 'R2-D2', isCorrect: false },
        ],
        hint: 'Começa com a letra G.',
        explanation: 'Seu nome oficial revelado na série é Grogu.',
      },
    ]
    return shuffleArray(tvBank).slice(0, Math.min(count, tvBank.length))
  }

  const bank: GeneratedQuestionDraft[] = [
    {
      questionText: 'Qual organela celular produz energia (ATP) na respiração celular?',
      options: [
        { id: 'a', text: 'Mitocôndria', isCorrect: true },
        { id: 'b', text: 'Complexo de Golgi', isCorrect: false },
        { id: 'c', text: 'Lisossomo', isCorrect: false },
        { id: 'd', text: 'Ribossomo', isCorrect: false },
      ],
      hint: 'Possui dupla membrana e DNA próprio.',
      explanation: 'As mitocôndrias realizam a respiração celular aeróbia.',
    },
    {
      questionText: 'Um triângulo de lados 6 cm, 8 cm e 10 cm tem qual classificação angular?',
      options: [
        { id: 'a', text: 'Triângulo Retângulo', isCorrect: true },
        { id: 'b', text: 'Triângulo Obtusângulo', isCorrect: false },
        { id: 'c', text: 'Triângulo Equilátero', isCorrect: false },
        { id: 'd', text: 'Triângulo Acutângulo', isCorrect: false },
      ],
      hint: 'Teste o Teorema de Pitágoras: 6² + 8² = 10².',
      explanation: 'Como 36 + 64 = 100, há um ângulo reto de 90°.',
    },
    {
      questionText: 'Qual bioma brasileiro é uma savana rica em biodiversidade no Centro-Oeste?',
      options: [
        { id: 'a', text: 'Cerrado', isCorrect: true },
        { id: 'b', text: 'Caatinga', isCorrect: false },
        { id: 'c', text: 'Pampa', isCorrect: false },
        { id: 'd', text: 'Pantanal', isCorrect: false },
      ],
      hint: 'Tem árvores de troncos retorcidos e casca grossa.',
      explanation: 'O Cerrado ocupa grande parte do Centro-Oeste brasileiro.',
    },
    {
      questionText: 'Na frase "Os alunos resolveram o desafio rapidamente", o termo "rapidamente" é:',
      options: [
        { id: 'a', text: 'Advérbio de modo', isCorrect: true },
        { id: 'b', text: 'Adjetivo', isCorrect: false },
        { id: 'c', text: 'Substantivo', isCorrect: false },
        { id: 'd', text: 'Pronome', isCorrect: false },
      ],
      hint: 'Modifica o verbo indicando como a ação ocorreu.',
      explanation: '"Rapidamente" expressa circunstância de modo.',
    },
    {
      questionText: 'Em que ano foi proclamada a Independência do Brasil?',
      options: [
        { id: 'a', text: '1822', isCorrect: true },
        { id: 'b', text: '1889', isCorrect: false },
        { id: 'c', text: '1500', isCorrect: false },
        { id: 'd', text: '1808', isCorrect: false },
      ],
      hint: 'Ocorreu em 7 de setembro, às margens do Ipiranga.',
      explanation: 'Dom Pedro I proclamou a Independência em 1822.',
    },
    {
      questionText: 'Qual número completa a sequência lógica: 2, 6, 12, 20, 30, ___?',
      options: [
        { id: 'a', text: '42', isCorrect: true },
        { id: 'b', text: '38', isCorrect: false },
        { id: 'c', text: '40', isCorrect: false },
        { id: 'd', text: '44', isCorrect: false },
      ],
      hint: 'As diferenças aumentam de 2 em 2 (+4, +6, +8, +10...).',
      explanation: 'Somando +12 a 30 obtemos 42.',
    },
    {
      questionText: 'Qual planeta do Sistema Solar é famoso por seus grandes anéis de gelo e rocha?',
      options: [
        { id: 'a', text: 'Saturno', isCorrect: true },
        { id: 'b', text: 'Marte', isCorrect: false },
        { id: 'c', text: 'Mercúrio', isCorrect: false },
        { id: 'd', text: 'Vênus', isCorrect: false },
      ],
      hint: 'É o sexto planeta a partir do Sol.',
      explanation: 'Saturno possui o sistema de anéis mais visível e extenso.',
    },
    {
      questionText: 'Qual movimento teve a Semana de Arte Moderna de 1922 como marco inicial?',
      options: [
        { id: 'a', text: 'Modernismo', isCorrect: true },
        { id: 'b', text: 'Barroco', isCorrect: false },
        { id: 'c', text: 'Romantismo', isCorrect: false },
        { id: 'd', text: 'Parnasianismo', isCorrect: false },
      ],
      hint: 'Teve nomes como Tarsila do Amaral e Mário de Andrade.',
      explanation: 'A Semana de 1922 inaugurou o Modernismo no Brasil.',
    },
    {
      questionText: 'Qual é o valor de x na equação 3x - 7 = 14?',
      options: [
        { id: 'a', text: '7', isCorrect: true },
        { id: 'b', text: '5', isCorrect: false },
        { id: 'c', text: '9', isCorrect: false },
        { id: 'd', text: '6', isCorrect: false },
      ],
      hint: 'Some 7 aos dois lados e divida por 3.',
      explanation: '3x = 21, portanto x = 7.',
    },
  ]

  void theme
  return shuffleArray(bank).slice(0, Math.min(count, bank.length))
}

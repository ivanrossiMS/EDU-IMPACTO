import { GoogleGenAI, Schema, ThinkingLevel, Type } from '@google/genai'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { cleanRichHtmlToText, extractNormalizedSimuladoQuestion } from './simuladosImporter'
import { packOptionsWithQuestionImages, unpackOptionsAndQuestionImages } from './questionMedia'
import { hydrateAndPersistQuestionMedia } from './questionMediaServer'
import {
  getSafeGradeCycleBounds,
  gradeToYear,
  isNearDuplicateQuestion,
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

export function sanitizeQuestionForClient(q: PlayQuestionFull): PlayQuestionClient {
  const { options: cleanOptions, questionImages } = unpackOptionsAndQuestionImages(
    q.options,
    q.questionImages
  )
  return {
    id: q.id,
    questionText: q.questionText,
    ...(questionImages.length > 0 ? { questionImages } : {}),
    options: seededShuffleArray(cleanOptions, String(q.id || q.questionText)).map(o => ({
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
  aleatorio: 'Conhecimentos Gerais e BNCC (ciências, história, geografia, matemática, português, lógica)',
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

export interface GeneratedQuestionDraft {
  questionText: string
  options: PlayOptionFull[]
  hint: string
  explanation: string
}

export async function generateQuestionsWithGeminiDetailed(params: {
  theme: PlayTheme | string
  difficulty: PlayDifficulty
  count: number
  grade?: string
  recentQuestions?: string[]
  playerId?: string
}): Promise<{
  questions: GeneratedQuestionDraft[]
  usedFallback: boolean
  modelUsed: string | null
  inputTokens: number
  outputTokens: number
  error?: string
}> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) {
    return {
      questions: buildFallbackQuestions(params.theme, params.count),
      usedFallback: true,
      modelUsed: null,
      inputTokens: 0,
      outputTokens: 0,
      error: 'GEMINI_API_KEY não configurada',
    }
  }

  const startMs = Date.now()
  const sb = getAdminClient()
  const ai = new GoogleGenAI({ apiKey })

  const themeLabel = THEME_LABELS[params.theme] || params.theme
  const gradeLabel = params.grade || '6º Ano'
  const diffLabel =
    params.difficulty === 'easy'
      ? 'Fácil (reconhecimento direto, vocabulário simples)'
      : params.difficulty === 'hard'
        ? 'Difícil (análise, situação-problema e distratores muito plausíveis)'
        : 'Médio (interpretação e aplicação prática)'

  const avoidSnippets = (params.recentQuestions || [])
    .map(q => cleanRichHtmlToText(q).slice(0, 75))
    .filter(Boolean)
    .slice(-10)

  const avoidBlock =
    avoidSnippets.length > 0
      ? `\nNão repita nem parafraseie estes enunciados já presentes no banco:\n${avoidSnippets
          .map(q => `- ${q}`)
          .join('\n')}`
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
          required: ['questionText', 'hint', 'explanation', 'options'],
        },
      },
    },
    required: ['questions'],
  }

  const prompt = `Crie exatamente ${params.count} questões inéditas estilo quiz educacional (Kahoot/Trivia) em Português do Brasil.
- Tema: ${themeLabel}
- Série/Nível: ${gradeLabel}
- Dificuldade: ${diffLabel}
- Cada questão deve ter enunciado objetivo (máx 45 palavras), 4 alternativas distintas (ids: "a", "b", "c", "d", exatamente UMA com isCorrect=true), 1 dica curta (hint) que ajude sem entregar a resposta e 1 explicação educativa (1-2 frases).${avoidBlock}`

  let lastErrorMsg = 'Erro Gemini'

  for (const model of GEMINI_QUESTION_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: schema,
          temperature: 0.72,
          ...(model.startsWith('gemini-helium') || model.startsWith('gemini-4') || model.startsWith('gemini-3')
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      })

      const raw = response.text || '{}'
      const parsed = JSON.parse(raw)
      const list = Array.isArray(parsed.questions) ? parsed.questions : []

      const normalized: GeneratedQuestionDraft[] = list
        .filter((q: any) => q?.questionText && Array.isArray(q?.options) && q.options.length >= 2)
        .map((q: any) => {
          const seenOptTexts = new Set<string>()
          const opts: PlayOptionFull[] = []
          for (const o of q.options.slice(0, 4)) {
            const text = String(o?.text || '').trim().slice(0, 260)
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

          return {
            questionText: String(q.questionText).trim().slice(0, 1200),
            options: opts,
            hint: String(q.hint || 'Elimine primeiro as alternativas menos prováveis.').trim().slice(0, 300),
            explanation: String(q.explanation || '').trim().slice(0, 500),
          }
        })
        .filter((item: GeneratedQuestionDraft | null): item is GeneratedQuestionDraft => Boolean(item))

      const usageMeta = response?.usageMetadata
      const inputTokens = Number(usageMeta?.promptTokenCount || 0)
      const outputTokens =
        Number(usageMeta?.candidatesTokenCount || 0) + Number(usageMeta?.thoughtsTokenCount || 0)

      if (normalized.length > 0) {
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
            }),
            player_id: params.playerId || null,
          })
          .then(
            () => {},
            () => {}
          )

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
      // Retry next model only if model/endpoint error; break on auth or quota exhaustion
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

async function fetchCandidatePoolFromBank(params: {
  sb: any
  theme: PlayTheme
  gradeYear: number
  topic?: string
}): Promise<BankQuestionCandidate[]> {
  const { sb, theme, gradeYear, topic } = params
  const bounds = getSafeGradeCycleBounds(gradeYear)

  const selectCols =
    'id, theme, subtopic, disciplina_nome, grade_min, grade_max, difficulty, question_text, options, hint, explanation, tags, bncc, origin, quality_score, usage_count, is_active, created_at'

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
  } else if (theme !== 'aleatorio') {
    qbQuery = qbQuery.eq('theme', theme)
  }

  const topicTokens = tokenizeTopic(topic)
  if (topicTokens.length > 0) {
    const primaryTok = topicTokens.reduce((a, b) => (b.length > a.length ? b : a), topicTokens[0])
    const safeTok = primaryTok.replace(/[,%()]/g, '')
    if (safeTok) {
      qbQuery = qbQuery.or(
        `subtopic.ilike.%${safeTok}%,disciplina_nome.ilike.%${safeTok}%,question_text.ilike.%${safeTok}%`
      )
    }
  }

  const { data } = await qbQuery
  return (Array.isArray(data) ? data : []).map((row: any) => {
    const unpacked = unpackOptionsAndQuestionImages(row.options, row.question_images)
    return {
      ...row,
      question_images: unpacked.questionImages,
      options: unpacked.options,
    } as BankQuestionCandidate
  })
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
      sb
        .from('play_student_question_history')
        .select('question_id, seen_at, was_correct')
        .in('player_id', uniquePlayerIds)
        .order('seen_at', { ascending: false })
        .limit(1200)
        .then(({ data }: any) => {
          for (const row of data || []) {
            if (!row?.question_id) continue
            const qId = String(row.question_id)
            const seenMs = row.seen_at ? new Date(row.seen_at).getTime() : 0
            const prev = historyByQuestionId.get(qId)
            const isWrong = row.was_correct === false
            if (!prev) {
              historyByQuestionId.set(qId, {
                lastSeenMs: Number.isFinite(seenMs) ? seenMs : 0,
                anyIncorrect: isWrong,
                seenCount: 1,
              })
            } else {
              historyByQuestionId.set(qId, {
                lastSeenMs: Math.max(prev.lastSeenMs, Number.isFinite(seenMs) ? seenMs : 0),
                anyIncorrect: prev.anyIncorrect || isWrong,
                seenCount: prev.seenCount + 1,
              })
            }
          }
        })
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
  excludeIds: Set<string>
}): Promise<BankQuestionCandidate[]> {
  const { sb, theme, gradeYear, needed, existingFingerprints, existingTokenSets, excludeIds } = params
  if (needed <= 0) return []

  const bounds = getSafeGradeCycleBounds(gradeYear)
  const [{ data: simDocs }, { data: legacyPqs }, { data: legacySqs }, { data: onlineQs }] = await Promise.all([
    sb
      .from('simulados_upload')
      .select('id, titulo, series, questoes_json')
      .order('created_at', { ascending: false })
      .limit(5),
    sb
      .from('provas_questoes')
      .select(
        'id, enunciado, nivel_dificuldade, id_disciplina, simulados_disciplinas(nome), provas_alternativas(id, letra, texto, eh_correta, imagem_url)'
      )
      .eq('tipo_questao', 'multipla_escolha')
      .limit(40),
    sb
      .from('simulados_questoes')
      .select(
        'id, enunciado, nivel_dificuldade, id_disciplina, simulados_disciplinas(nome), simulados_alternativas(id, letra, texto, eh_correta, imagem_url)'
      )
      .eq('tipo_questao', 'multipla_escolha')
      .limit(40),
    sb
      .from('provas_online_questoes')
      .select('id, prova_id, tipo, enunciado, alternativas, explicacao_resposta, dificuldade, anulada')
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
    difficulty: PlayDifficulty
    questionText: string
    questionImages: string[]
    options: PlayOptionFull[]
    hint: string
    explanation: string
  }> = []

  for (const doc of simDocs || []) {
    const qList = Array.isArray(doc.questoes_json) ? doc.questoes_json : []
    for (const rawQ of qList) {
      const norm = extractNormalizedSimuladoQuestion(rawQ, {
        source: 'simulados_upload',
        sourceLabel: 'Simulado',
        docId: doc.id,
        docTitle: doc.titulo || 'Simulado Oficial',
        series: doc.series,
      })
      if (norm && norm.questionText.length <= 650) {
        candidates.push(norm)
      }
    }
  }

  for (const pq of legacyPqs || []) {
    const norm = extractNormalizedSimuladoQuestion(pq, {
      source: 'provas_questoes',
      sourceLabel: 'Banco Provas',
      docId: pq.id,
      docTitle: 'Banco Oficial de Provas',
    })
    if (norm) candidates.push(norm)
  }

  for (const sq of legacySqs || []) {
    const norm = extractNormalizedSimuladoQuestion(sq, {
      source: 'simulados_questoes',
      sourceLabel: 'Banco Simulados',
      docId: sq.id,
      docTitle: 'Banco Clássico de Simulados',
    })
    if (norm) candidates.push(norm)
  }

  for (const oq of onlineQs || []) {
    const norm = extractNormalizedSimuladoQuestion(oq, {
      source: 'provas_online_questoes',
      sourceLabel: 'Prova Online',
      docId: String(oq.prova_id || oq.id),
      docTitle: 'Prova Online',
    })
    if (norm) candidates.push(norm)
  }

  const eligible = candidates.filter(c => {
    const overlapsGrade = c.gradeMax >= bounds.min && c.gradeMin <= bounds.max
    if (!overlapsGrade) return false
    if (theme !== 'aleatorio' && theme !== 'simulados' && c.suggestedTheme !== theme) {
      return false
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

    const { data: saved } = await sb
      .from('play_question_bank')
      .upsert(
        {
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
        },
        { onConflict: 'question_text' }
      )
      .select('id, theme, subtopic, disciplina_nome, grade_min, grade_max, difficulty, question_text, options, hint, explanation, tags, bncc, origin, quality_score, usage_count, is_active, created_at')
      .single()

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

export async function getQuestionsForMatch(params: {
  theme: PlayTheme
  difficulty: PlayDifficulty
  count: number
  playerId: string
  playerIds?: string[]
  grade?: string
  includeSimulados?: boolean
  topic?: string
  mode?: 'solo' | 'challenge' | '1v1' | '2v2' | 'classroom'
  turmaNome?: string
}): Promise<PlayQuestionFull[]> {
  const startMs = Date.now()
  const sb = getAdminClient()
  const gradeYear = gradeToYear(params.grade)
  const cleanTopic = String(params.topic || '').trim()

  // 1. Adaptive difficulty check based on recent accuracy (only for student solo/1v1/duel, not teacher custom classroom)
  let effectiveDifficulty = params.difficulty
  if (params.mode !== 'classroom') {
    try {
      const { data: acc } = await sb.rpc('get_play_student_accuracy', {
        p_player_id: params.playerId,
        p_last_n: 20,
      })
      if (acc !== null && acc !== undefined) {
        effectiveDifficulty = computeAdaptiveDifficulty(params.difficulty, Number(acc))
      }
    } catch {}
  }

  // 2. Load candidate pool & anti-repetition history in parallel
  const targetPlayerIds =
    params.mode === 'classroom'
      ? []
      : [params.playerId, ...(params.playerIds || [])].filter(Boolean)

  const [pool, historyRes] = await Promise.all([
    fetchCandidatePoolFromBank({
      sb,
      theme: params.theme,
      gradeYear,
      topic: cleanTopic,
    }),
    fetchCombinedAntiRepetitionHistory({
      sb,
      playerIds: targetPlayerIds,
      mode: params.mode,
      turmaNome: params.turmaNome,
      hostPlayerId: params.playerId,
    }),
  ])

  const existingFingerprints = new Set<string>()
  const existingTokenSets: Array<Set<string>> = []
  for (const r of pool) {
    const fp = normalizeQuestionFingerprint(r.question_text)
    if (!fp) continue
    existingFingerprints.add(fp)
    const toks = new Set(fp.split(' ').filter(t => t.length >= 3))
    if (toks.size >= 4) existingTokenSets.push(toks)
  }

  // 3. DB-first selection with anti-repetition & smart tiering
  let selection = selectQuestionsFromPool({
    candidates: pool,
    theme: params.theme,
    effectiveDifficulty,
    gradeYear,
    count: params.count,
    historyByQuestionId: historyRes.historyByQuestionId,
    recentRoomQuestionIds: historyRes.recentRoomQuestionIds,
    topic: cleanTopic,
  })

  const selectedRows: BankQuestionCandidate[] = [...selection.selected]
  let bridgedCount = 0

  // 4. Bridge unimported school Simulados / Provas before touching Gemini AI
  if (selection.missingCount > 0 && !cleanTopic) {
    const shouldBridge =
      params.theme === 'simulados' ||
      params.includeSimulados ||
      ['matematica', 'portugues', 'ciencias', 'historia', 'geografia', 'arte', 'esportes', 'aleatorio'].includes(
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
        excludeIds,
      })

      if (bridged.length > 0) {
        bridgedCount = bridged.length
        selectedRows.push(...bridged.slice(0, params.count - selectedRows.length))
      }
    }
  }

  // 5. Generate only the missing deficit via Gemini AI when genuinely needed
  const missingForMatch = Math.max(0, params.count - selectedRows.length)
  let generatedUsedCount = 0

  if (missingForMatch > 0 && selection.shouldCallAi) {
    // Daily per-player safety cap against runaway automated AI spend (12 batches / 24h)
    let allowAiCall = true
    if (params.mode !== 'classroom' && params.playerId) {
      const oneDayAgo = new Date(Date.now() - 86_400_000).toISOString()
      const { count: todayAiBatches } = await sb
        .from('play_ai_logs')
        .select('id', { count: 'exact', head: true })
        .eq('feature', 'generate_questions')
        .eq('player_id', params.playerId)
        .eq('success', true)
        .gte('created_at', oneDayAgo)
      if ((todayAiBatches || 0) >= 12) {
        allowAiCall = false
      }
    }

    if (allowAiCall) {
      const batchToGenerate = cleanTopic
        ? Math.min(10, Math.max(missingForMatch, 4))
        : selection.eligiblePoolSize < 20
          ? Math.min(10, Math.max(missingForMatch, 6))
          : Math.min(10, Math.max(missingForMatch, 4))

      const aiResult = await generateQuestionsWithGeminiDetailed({
        theme: cleanTopic ? `${params.theme} — Tópico específico: ${cleanTopic}` : params.theme,
        difficulty: effectiveDifficulty,
        count: batchToGenerate,
        grade: params.grade,
        recentQuestions: [
          ...selectedRows.map(r => r.question_text),
          ...pool.slice(0, 8).map(r => r.question_text),
        ],
        playerId: params.playerId,
      })

      if (!aiResult.usedFallback) {
        const bounds = getSafeGradeCycleBounds(gradeYear)
        const gradeMin = Math.max(bounds.min, gradeYear - 1)
        const gradeMax = Math.min(bounds.max, gradeYear + 1)

        const toSave = aiResult.questions.filter(gq => {
          if (isNearDuplicateQuestion(gq.questionText, existingFingerprints, existingTokenSets)) {
            return false
          }
          const fp = normalizeQuestionFingerprint(gq.questionText)
          existingFingerprints.add(fp)
          const toks = new Set(fp.split(' ').filter(t => t.length >= 3))
          if (toks.size >= 4) existingTokenSets.push(toks)
          return true
        })

        for (const gq of toSave) {
          const { data: inserted } = await sb
            .from('play_question_bank')
            .upsert(
              {
                theme: params.theme,
                subtopic: cleanTopic || null,
                grade_min: gradeMin,
                grade_max: gradeMax,
                difficulty: effectiveDifficulty,
                question_text: gq.questionText,
                options: gq.options,
                hint: gq.hint,
                explanation: gq.explanation,
                origin: 'ai',
                created_by: params.mode === 'classroom' ? params.playerId : null,
                is_active: true,
              },
              { onConflict: 'question_text' }
            )
            .select('id, theme, subtopic, disciplina_nome, grade_min, grade_max, difficulty, question_text, options, hint, explanation, tags, bncc, origin, quality_score, usage_count, is_active, created_at')
            .single()

          if (inserted?.id && selectedRows.length < params.count) {
            selectedRows.push({
              ...inserted,
              options: gq.options,
            } as BankQuestionCandidate)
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

  // 8. Persist usage counters and DB cache-hit telemetry properly (awaited so requests actually run)
  const usedBankIds = results.map(r => r.bankQuestionId).filter((id): id is string => Boolean(id))
  const telemetryTasks: Promise<unknown>[] = usedBankIds.map(qId =>
    Promise.resolve(sb.rpc('increment_play_question_usage', { p_question_id: qId }))
  )

  if (generatedUsedCount === 0 && usedBankIds.length > 0) {
    telemetryTasks.push(
      Promise.resolve(
        sb.from('play_ai_logs').insert({
          feature: 'match_questions',
          model: 'play_question_bank',
          response_ms: Date.now() - startMs,
          cache_hit: true,
          success: true,
          error_msg: JSON.stringify({
            fromBank: usedBankIds.length - bridgedCount,
            fromBridge: bridgedCount,
            fromAi: 0,
            theme: params.theme,
            mode: params.mode || 'match',
          }),
          player_id: params.playerId || null,
        })
      )
    )
  }

  if (telemetryTasks.length > 0) {
    await Promise.allSettled(telemetryTasks)
  }

  return results.slice(0, params.count)
}

function buildFallbackQuestions(theme: string, count: number): GeneratedQuestionDraft[] {
  if (theme === 'series_tv') {
    const tvBank: GeneratedQuestionDraft[] = [
      {
        questionText: 'Na série de animação "Avatar: A Lenda de Aang", quantos elementos principais o Avatar é capaz de dominar?',
        options: [
          { id: 'a', text: 'Quatro elementos (Água, Terra, Fogo e Ar)', isCorrect: true },
          { id: 'b', text: 'Apenas Fogo e Ar', isCorrect: false },
          { id: 'c', text: 'Três elementos (Água, Vento e Gelo)', isCorrect: false },
          { id: 'd', text: 'Cinco elementos metálicos', isCorrect: false },
        ],
        hint: 'As quatro nações da história levam exatamente o nome desses elementos.',
        explanation: 'O ciclo do Avatar envolve o domínio completo de Água, Terra, Fogo e Ar.',
      },
      {
        questionText: 'Em "Stranger Things", qual é o nome da dimensão paralela sombria de onde vêm criaturas como o Demogorgon?',
        options: [
          { id: 'a', text: 'Mundo Invertido', isCorrect: true },
          { id: 'b', text: 'Vale das Sombras', isCorrect: false },
          { id: 'c', text: 'Zona Fantasma', isCorrect: false },
          { id: 'd', text: 'Portal Carmesim', isCorrect: false },
        ],
        hint: 'Em inglês, chama-se "Upside Down".',
        explanation: 'O Mundo Invertido é a dimensão espelhada e hostil de Hawkins na série.',
      },
      {
        questionText: 'Qual famosa série brasileira infantil criada por Monteiro Lobato ganhou diversas adaptações na TV mostrando Emília, Visconde e Narizinho?',
        options: [
          { id: 'a', text: 'Sítio do Picapau Amarelo', isCorrect: true },
          { id: 'b', text: 'Castelo Rá-Tim-Bum', isCorrect: false },
          { id: 'c', text: 'Cocoricó', isCorrect: false },
          { id: 'd', text: 'Mundo da Lua', isCorrect: false },
        ],
        hint: 'Seus personagens vivem na propriedade de Dona Benta e Tia Nastácia.',
        explanation: 'O Sítio do Picapau Amarelo é um clássico da literatura e da televisão brasileira.',
      },
      {
        questionText: 'Na série "Wandinha" (Wednesday), qual é o nome da escola onde a protagonista passa a estudar?',
        options: [
          { id: 'a', text: 'Academia Nunca Mais (Nevermore)', isCorrect: true },
          { id: 'b', text: 'Instituto Xavier', isCorrect: false },
          { id: 'c', text: 'Colégio Hogwarts', isCorrect: false },
          { id: 'd', text: 'Escola Hawkins', isCorrect: false },
        ],
        hint: 'O nome faz referência ao famoso corvo de Edgar Allan Poe ("Nevermore").',
        explanation: 'Wandinha Addams investiga mistérios na Academia Nunca Mais (Nevermore Academy).',
      },
      {
        questionText: 'Em "Divertida Mente" (Inside Out), qual destas NÃO é uma das 5 emoções originais na mente de Riley no primeiro filme?',
        options: [
          { id: 'a', text: 'Ansiedade', isCorrect: true },
          { id: 'b', text: 'Alegria', isCorrect: false },
          { id: 'c', text: 'Nojinho', isCorrect: false },
          { id: 'd', text: 'Medo', isCorrect: false },
        ],
        hint: 'Essa emoção só entra em cena na adolescência de Riley, no segundo filme.',
        explanation: 'Ansiedade chega apenas em Divertida Mente 2; no primeiro filme estão Alegria, Tristeza, Raiva, Medo e Nojinho.',
      },
      {
        questionText: 'No seriado clássico "Chaves", onde o protagonista costumava dizer que morava dentro da vila (embora apenas se escondesse ali)?',
        options: [
          { id: 'a', text: 'Em um barril no pátio', isCorrect: true },
          { id: 'b', text: 'Na casa número 71', isCorrect: false },
          { id: 'c', text: 'No apartamento do Seu Madruga', isCorrect: false },
          { id: 'd', text: 'Em uma barraca no telhado', isCorrect: false },
        ],
        hint: 'Fica bem no centro do pátio principal da vila.',
        explanation: 'O barril no pátio é o esconderijo icônico do Chaves, embora ele comentasse morar na casa 8.',
      },
      {
        questionText: 'Qual é o programa educativo brasileiro dos anos 1990 famoso pelos personagens Nino, Morgana, Dr. Victor, Pedro, Biba e Zequinha?',
        options: [
          { id: 'a', text: 'Castelo Rá-Tim-Bum', isCorrect: true },
          { id: 'b', text: 'Vila Sésamo', isCorrect: false },
          { id: 'c', text: 'TV Colosso', isCorrect: false },
          { id: 'd', text: 'Catalendas', isCorrect: false },
        ],
        hint: 'Tinha um porteiro robô e quadros musicais como "Lavar as Mãos" de Arnaldo Antunes.',
        explanation: 'Castelo Rá-Tim-Bum marcou gerações na TV Cultura com ciência, música e teatro.',
      },
      {
        questionText: 'Na série "The Mandalorian" (universo Star Wars), qual é o verdadeiro nome do carismático personagem apelidado pelos fãs de "Baby Yoda"?',
        options: [
          { id: 'a', text: 'Grogu', isCorrect: true },
          { id: 'b', text: 'Mando', isCorrect: false },
          { id: 'c', text: 'Ahsoka', isCorrect: false },
          { id: 'd', text: 'R2-D2', isCorrect: false },
        ],
        hint: 'Começa com a letra G e pertence à mesma espécie do Mestre Yoda.',
        explanation: 'Seu nome oficial revelado na série é Grogu, protegido por Din Djarin.',
      },
    ]
    return shuffleArray(tvBank).slice(0, Math.min(count, tvBank.length))
  }

  const bank: GeneratedQuestionDraft[] = [
    {
      questionText: 'Qual organela celular é conhecida como a "usina de energia" por produzir ATP na respiração celular?',
      options: [
        { id: 'a', text: 'Mitocôndria', isCorrect: true },
        { id: 'b', text: 'Complexo de Golgi', isCorrect: false },
        { id: 'c', text: 'Lisossomo', isCorrect: false },
        { id: 'd', text: 'Ribossomo', isCorrect: false },
      ],
      hint: 'Ela possui dupla membrana e DNA próprio.',
      explanation: 'As mitocôndrias realizam a respiração celular aeróbia, gerando ATP para a célula.',
    },
    {
      questionText: 'Se um triângulo possui lados medindo 6 cm, 8 cm e 10 cm, qual é a sua classificação quanto aos ângulos?',
      options: [
        { id: 'a', text: 'Triângulo Retângulo', isCorrect: true },
        { id: 'b', text: 'Triângulo Obtusângulo', isCorrect: false },
        { id: 'c', text: 'Triângulo Equilátero', isCorrect: false },
        { id: 'd', text: 'Triângulo Acutângulo Isósceles', isCorrect: false },
      ],
      hint: 'Verifique se vale o Teorema de Pitágoras: 6² + 8² = 10².',
      explanation: 'Como 36 + 64 = 100, os lados obedecem ao Teorema de Pitágoras, formando um ângulo de 90°.',
    },
    {
      questionText: 'Qual bioma brasileiro é considerado a savana mais biodiversa do mundo e abrange grande parte do Centro-Oeste?',
      options: [
        { id: 'a', text: 'Cerrado', isCorrect: true },
        { id: 'b', text: 'Caatinga', isCorrect: false },
        { id: 'c', text: 'Pampa', isCorrect: false },
        { id: 'd', text: 'Pantanal', isCorrect: false },
      ],
      hint: 'Suas árvores possuem troncos retorcidos e casca grossa.',
      explanation: 'O Cerrado ocupa cerca de 22% do território brasileiro e é berço de importantes bacias hidrográficas.',
    },
    {
      questionText: 'Na frase "Os alunos resolveram o desafio rapidamente", qual é a função morfológica da palavra "rapidamente"?',
      options: [
        { id: 'a', text: 'Advérbio de modo', isCorrect: true },
        { id: 'b', text: 'Adjetivo', isCorrect: false },
        { id: 'c', text: 'Substantivo abstrato', isCorrect: false },
        { id: 'd', text: 'Pronome indefinido', isCorrect: false },
      ],
      hint: 'Observe que ela modifica o verbo indicando como a ação aconteceu.',
      explanation: '"Rapidamente" modifica o verbo "resolveram", expressando circunstância de modo.',
    },
    {
      questionText: 'Em que ano foi proclamada a Independência do Brasil?',
      options: [
        { id: 'a', text: '1822', isCorrect: true },
        { id: 'b', text: '1889', isCorrect: false },
        { id: 'c', text: '1500', isCorrect: false },
        { id: 'd', text: '1808', isCorrect: false },
      ],
      hint: 'Ocorreu no dia 7 de setembro, às margens do riacho Ipiranga.',
      explanation: 'Dom Pedro I proclamou a Independência do Brasil em 7 de setembro de 1822.',
    },
    {
      questionText: 'Qual sequência completa o padrão lógico: 2, 6, 12, 20, 30, ___?',
      options: [
        { id: 'a', text: '42', isCorrect: true },
        { id: 'b', text: '38', isCorrect: false },
        { id: 'c', text: '40', isCorrect: false },
        { id: 'd', text: '44', isCorrect: false },
      ],
      hint: 'As diferenças entre os números crescem de 2 em 2 (+4, +6, +8, +10...).',
      explanation: 'Somando +12 ao termo 30 obtemos 42 (ou 6 × 7 = 42).',
    },
    {
      questionText: 'Qual planeta do Sistema Solar possui o maior número de luas conhecidas e famosos anéis compostos principalmente de gelo e rocha?',
      options: [
        { id: 'a', text: 'Saturno', isCorrect: true },
        { id: 'b', text: 'Marte', isCorrect: false },
        { id: 'c', text: 'Mercúrio', isCorrect: false },
        { id: 'd', text: 'Vênus', isCorrect: false },
      ],
      hint: 'É o sexto planeta a partir do Sol.',
      explanation: 'Saturno é um gigante gasoso célebre por seu extenso sistema de anéis brilhantes.',
    },
    {
      questionText: 'Qual movimento artístico brasileiro teve a Semana de Arte Moderna de 1922 como seu marco inicial?',
      options: [
        { id: 'a', text: 'Modernismo', isCorrect: true },
        { id: 'b', text: 'Barroco', isCorrect: false },
        { id: 'c', text: 'Romantismo', isCorrect: false },
        { id: 'd', text: 'Parnasianismo', isCorrect: false },
      ],
      hint: 'Contou com nomes como Tarsila do Amaral, Oswald de Andrade e Mário de Andrade.',
      explanation: 'O Modernismo brasileiro rompeu com padrões acadêmicos tradicionais buscando identidade nacional.',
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
      explanation: '3x = 14 + 7 = 21, portanto x = 21 / 3 = 7.',
    },
  ]

  void theme
  return shuffleArray(bank).slice(0, Math.min(count, bank.length))
}

import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { generateQuestionsWithGeminiDetailed, gradeToYear } from '@/lib/impacto-play/questionEngine'
import { normalizePlayDifficulty } from '@/lib/impacto-play/matchCalibration'
import { getSafeGradeCycleBounds, isNearDuplicateQuestion, normalizeQuestionFingerprint } from '@/lib/impacto-play/questionSelection'
import { evaluateQuestionReadability, normalizeTargetAnswer } from '@/lib/impacto-play/questionReadability'
import { isValidPlayTheme, PLAY_THEMES, type PlayDifficulty, type PlayTheme } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const {
      topic,
      theme: rawTheme,
      difficulty: rawDifficulty = 'medium',
      grade = '6º Ano',
      disciplinaNome,
      count = 8,
      saveToBank = true,
    } = body as {
      topic?: string
      theme?: PlayTheme | string
      difficulty?: PlayDifficulty | string
      grade?: string
      disciplinaNome?: string
      count?: number
      saveToBank?: boolean
    }
    const difficulty = normalizePlayDifficulty(rawDifficulty)

    if (!isValidPlayTheme(rawTheme)) {
      return NextResponse.json(
        { error: 'Selecione um tema válido antes de gerar questões com IA.' },
        { status: 400 }
      )
    }
    const theme = rawTheme

    const qCount = Math.min(15, Math.max(3, Number(count || 8)))
    const sb = getAdminClient()

    // Fetch existing stems on the same theme so Gemini avoids repeating items already in the bank
    const { data: existingRows } = await sb
      .from('play_question_bank')
      .select('question_text')
      .eq('is_active', true)
      .eq('theme', theme)
      .order('created_at', { ascending: false })
      .limit(80)

    const existingFingerprints = new Set<string>()
    const existingTokenSets: Array<Set<string>> = []
    const recentSnippets: string[] = []
    for (const r of existingRows || []) {
      const txt = String(r?.question_text || '')
      if (!txt) continue
      if (recentSnippets.length < 10) recentSnippets.push(txt)
      const fp = normalizeQuestionFingerprint(txt)
      if (!fp) continue
      existingFingerprints.add(fp)
      const toks = new Set(fp.split(' ').filter(t => t.length >= 3))
      if (toks.size >= 4) existingTokenSets.push(toks)
    }

    const aiRes = await generateQuestionsWithGeminiDetailed({
      theme: topic ? `${theme} (${topic})` : theme,
      difficulty,
      count: qCount,
      grade,
      recentQuestions: recentSnippets,
      playerId: dbUser?.id,
    })

    if (aiRes.usedFallback) {
      return NextResponse.json(
        { error: aiRes.error || 'A IA Gemini não respondeu no momento. Tente novamente em instantes.' },
        { status: 503 }
      )
    }

    const savedIds: string[] = []
    const savedQuestions: any[] = []
    const themeLabel = PLAY_THEMES.find(t => t.id === theme)?.label || theme
    const resolvedDisciplina =
      String(disciplinaNome || '').trim() ||
      (theme !== 'aleatorio' && theme !== 'simulados' ? themeLabel : '') ||
      (topic ? String(topic).trim().slice(0, 60) : 'IA BNCC')

    if (saveToBank && aiRes.questions.length > 0) {
      const gradeYear = gradeToYear(grade)
      const bounds = getSafeGradeCycleBounds(gradeYear)
      const gMin = Math.max(bounds.min, gradeYear - 1)
      const gMax = Math.min(bounds.max, gradeYear + 1)
      for (const gq of aiRes.questions) {
        if (isNearDuplicateQuestion(gq.questionText, existingFingerprints, existingTokenSets)) {
          continue
        }
        const fp = normalizeQuestionFingerprint(gq.questionText)
        existingFingerprints.add(fp)

        const audit = evaluateQuestionReadability({
          questionText: gq.questionText,
          options: gq.options,
          gradeMin: gMin,
          gradeMax: gMax,
        })
        const basePayload = {
          theme,
          subtopic: gq.subtopic || (topic ? String(topic).trim().slice(0, 120) : null),
          disciplina_nome: resolvedDisciplina,
          grade_min: gMin,
          grade_max: gMax,
          difficulty,
          question_text: gq.questionText,
          options: gq.options,
          hint: gq.hint,
          explanation: gq.explanation,
          tags: topic ? [String(topic).trim()] : [],
          origin: 'ai',
          created_by: dbUser?.id || null,
          is_active: true,
        }

        let saveRes = await sb
          .from('play_question_bank')
          .upsert(
            {
              ...basePayload,
              concept_tag: gq.conceptTag || null,
              target_answer_norm: normalizeTargetAnswer(gq.options) || null,
              bloom_level: gq.bloomLevel || 'understand',
              grade_verified: true,
              is_concise: audit.isConcise,
            },
            { onConflict: 'question_text' }
          )
          .select('*')
          .single()

        if (saveRes.error) {
          saveRes = await sb
            .from('play_question_bank')
            .upsert(basePayload, { onConflict: 'question_text' })
            .select('*')
            .single()
        }

        const saved = saveRes.data
        if (saved?.id) {
          savedIds.push(saved.id)
          savedQuestions.push(saved)
        }
      }
    }

    return NextResponse.json({
      success: true,
      questions: aiRes.questions,
      savedIds,
      savedQuestions,
      modelUsed: aiRes.modelUsed,
      tokensUsed: {
        inputTokens: aiRes.inputTokens,
        outputTokens: aiRes.outputTokens,
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/ai]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao gerar questões com IA.' }, { status: 500 })
  }
}

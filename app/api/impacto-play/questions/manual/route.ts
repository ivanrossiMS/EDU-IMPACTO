import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { normalizeManualQuestionsBatch, validateManualQuestionInput } from '@/lib/impacto-play/manualQuestions'
import { packOptionsWithQuestionImages, unpackOptionsAndQuestionImages } from '@/lib/impacto-play/questionMedia'
import { hydrateAndPersistQuestionMedia } from '@/lib/impacto-play/questionMediaServer'
import { normalizeTextKey } from '@/lib/impacto-play/simuladosImporter'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const search = normalizeTextKey(searchParams.get('search') || '')
    const theme = searchParams.get('theme') || ''

    const sb = getAdminClient()
    let query = sb
      .from('play_question_bank')
      .select('id, theme, disciplina_nome, grade_min, grade_max, difficulty, question_text, options, hint, explanation, created_by, created_at, usage_count')
      .in('origin', ['manual', 'teacher'])
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(120)

    if (theme && theme !== 'all') {
      query = query.eq('theme', theme)
    }

    const { data, error } = await query
    if (error) throw error

    const items = (data || [])
      .filter((row: any) => {
        if (!search) return true
        const hay = normalizeTextKey(`${row.question_text} ${row.disciplina_nome || ''} ${row.theme || ''}`)
        return hay.includes(search)
      })
      .map((row: any) => {
        const unpacked = unpackOptionsAndQuestionImages(row.options)
        return {
          ...row,
          options: unpacked.options,
          questionImages: unpacked.questionImages,
        }
      })

    return NextResponse.json({
      questions: items,
      total: items.length,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao buscar questões manuais.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { dbUser, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const inputList = Array.isArray(body.questions) ? body.questions : [body]
    const check = normalizeManualQuestionsBatch(inputList)
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 })
    }

    const sb = getAdminClient()
    const uploadCache = new Map<string, string>()
    const rows: any[] = []
    for (const q of check.questions) {
      const persistedMedia = await hydrateAndPersistQuestionMedia(sb, {
        questionImages: q.questionImages,
        options: q.options,
        uploadCache,
      })
      rows.push({
        theme: q.theme,
        disciplina_nome: q.disciplinaNome,
        grade_min: q.gradeMin,
        grade_max: q.gradeMax,
        difficulty: q.difficulty,
        question_text: q.questionText,
        options: packOptionsWithQuestionImages(persistedMedia.options, persistedMedia.questionImages),
        hint: q.hint,
        explanation: q.explanation,
        origin: 'manual',
        created_by: dbUser?.id || null,
        is_active: true,
      })
    }

    const { data: saved, error } = await sb
      .from('play_question_bank')
      .upsert(rows, { onConflict: 'question_text' })
      .select('id, theme, disciplina_nome, grade_min, grade_max, difficulty, question_text, options, hint, explanation, created_at')

    if (error) throw error

    const unwrapped = (saved || []).map((row: any) => {
      const unpacked = unpackOptionsAndQuestionImages(row.options)
      return {
        ...row,
        options: unpacked.options,
        questionImages: unpacked.questionImages,
      }
    })

    return NextResponse.json({
      success: true,
      savedCount: unwrapped.length,
      savedIds: unwrapped.map((r: any) => r.id),
      questions: unwrapped,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao salvar questão manual.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const id = String(body.id || '').trim()
    if (!id) {
      return NextResponse.json({ error: 'ID da questão é obrigatório.' }, { status: 400 })
    }

    const check = validateManualQuestionInput(body)
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 })
    }

    const sb = getAdminClient()
    const persistedMedia = await hydrateAndPersistQuestionMedia(sb, {
      questionImages: check.question.questionImages,
      options: check.question.options,
    })
    const { data: updated, error } = await sb
      .from('play_question_bank')
      .update({
        theme: check.question.theme,
        disciplina_nome: check.question.disciplinaNome,
        grade_min: check.question.gradeMin,
        grade_max: check.question.gradeMax,
        difficulty: check.question.difficulty,
        question_text: check.question.questionText,
        options: packOptionsWithQuestionImages(persistedMedia.options, persistedMedia.questionImages),
        hint: check.question.hint,
        explanation: check.question.explanation,
      })
      .eq('id', id)
      .in('origin', ['manual', 'teacher'])
      .select('*')
      .maybeSingle()

    if (error) throw error
    if (!updated) {
      return NextResponse.json({ error: 'Questão manual não encontrada.' }, { status: 404 })
    }

    const unpackedUpdated = unpackOptionsAndQuestionImages(updated.options)
    return NextResponse.json({
      success: true,
      question: {
        ...updated,
        options: unpackedUpdated.options,
        questionImages: unpackedUpdated.questionImages,
      },
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar questão.' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'ID da questão é obrigatório.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const { error } = await sb
      .from('play_question_bank')
      .update({ is_active: false })
      .eq('id', id)
      .in('origin', ['manual', 'teacher'])

    if (error) throw error

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao remover questão.' }, { status: 500 })
  }
}

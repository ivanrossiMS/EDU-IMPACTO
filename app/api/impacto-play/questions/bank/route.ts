import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { computeBankStatsSummary, type BankSortKey } from '@/lib/impacto-play/questionBankUtils'
import { validateManualQuestionInput } from '@/lib/impacto-play/manualQuestions'
import { packOptionsWithQuestionImages, unpackOptionsAndQuestionImages } from '@/lib/impacto-play/questionMedia'
import { hydrateAndPersistQuestionMedia } from '@/lib/impacto-play/questionMediaServer'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function sanitizeSearchLike(raw: string): string {
  return raw.replace(/[%_(),]/g, ' ').replace(/\s+/g, ' ').trim()
}

function formatBankRow(row: any) {
  const unpacked = unpackOptionsAndQuestionImages(row.options, row.question_images)
  return {
    id: String(row.id),
    theme: String(row.theme || 'aleatorio'),
    subtopic: row.subtopic ? String(row.subtopic) : null,
    disciplina_nome: row.disciplina_nome ? String(row.disciplina_nome) : null,
    grade_min: Number(row.grade_min || 1),
    grade_max: Number(row.grade_max || 12),
    difficulty: String(row.difficulty || 'medium'),
    question_text: String(row.question_text || ''),
    questionImages: unpacked.questionImages,
    options: unpacked.options,
    hint: String(row.hint || ''),
    explanation: String(row.explanation || ''),
    tags: Array.isArray(row.tags) ? row.tags : [],
    bncc: row.bncc ? String(row.bncc) : null,
    simulado_questao_id: row.simulado_questao_id ? String(row.simulado_questao_id) : null,
    origin: String(row.origin || 'ai'),
    created_by: row.created_by ? String(row.created_by) : null,
    quality_score: Number(row.quality_score ?? 0.85),
    usage_count: Number(row.usage_count ?? 0),
    is_active: row.is_active !== false,
    created_at: row.created_at,
  }
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const idsParam = searchParams.get('ids') || ''
    const sb = getAdminClient()

    // Direct ID fetch mode (used when sending selected bank questions into Teacher Arena Studio)
    if (idsParam) {
      const requestedIds = idsParam
        .split(',')
        .map(s => s.trim())
        .filter(s => UUID_RE.test(s))
        .slice(0, 30)

      if (requestedIds.length === 0) {
        return NextResponse.json({ questions: [], total: 0 })
      }

      const { data: pickedRows, error: pickedErr } = await sb
        .from('play_question_bank')
        .select('*')
        .in('id', requestedIds)

      if (pickedErr) throw pickedErr

      const byId = new Map<string, any>((pickedRows || []).map((r: any) => [String(r.id), formatBankRow(r)]))
      const ordered = requestedIds.map(id => byId.get(id)).filter(Boolean)
      return NextResponse.json({ questions: ordered, total: ordered.length })
    }

    const q = sanitizeSearchLike(searchParams.get('q') || '')
    const origin = searchParams.get('origin') || 'all'
    const theme = searchParams.get('theme') || 'all'
    const disciplina = searchParams.get('disciplina') || 'all'
    const difficulty = searchParams.get('difficulty') || 'all'
    const gradeRaw = searchParams.get('grade') || 'all'
    const status = searchParams.get('status') || 'active'
    const sort = (searchParams.get('sort') || 'newest') as BankSortKey
    const page = Math.max(1, Number(searchParams.get('page') || 1))
    const limit = Math.min(60, Math.max(12, Number(searchParams.get('limit') || 24)))
    const from = (page - 1) * limit
    const to = from + limit - 1

    // 1. Build paginated filtered query
    let query = sb
      .from('play_question_bank')
      .select('*', { count: 'exact' })

    if (status === 'active') {
      query = query.eq('is_active', true)
    } else if (status === 'inactive') {
      query = query.eq('is_active', false)
    }

    if (origin === 'ai') {
      query = query.eq('origin', 'ai')
    } else if (origin === 'simulados') {
      query = query.eq('origin', 'simulados')
    } else if (origin === 'manual') {
      query = query.in('origin', ['manual', 'teacher'])
    }

    if (theme !== 'all') {
      if (theme === 'simulados') {
        query = query.or('theme.eq.simulados,origin.eq.simulados,origin.eq.manual,origin.eq.teacher')
      } else {
        query = query.eq('theme', theme)
      }
    }

    if (disciplina !== 'all' && disciplina.trim()) {
      query = query.eq('disciplina_nome', disciplina.trim())
    }

    if (difficulty === 'easy' || difficulty === 'medium' || difficulty === 'hard') {
      query = query.eq('difficulty', difficulty)
    }

    const gradeNum = gradeRaw !== 'all' ? Number(gradeRaw) : NaN
    if (Number.isFinite(gradeNum) && gradeNum >= 1 && gradeNum <= 12) {
      query = query.lte('grade_min', gradeNum).gte('grade_max', gradeNum)
    }

    if (q) {
      query = query.or(
        `question_text.ilike.%${q}%,disciplina_nome.ilike.%${q}%,subtopic.ilike.%${q}%,bncc.ilike.%${q}%`
      )
    }

    if (sort === 'most_used') {
      query = query.order('usage_count', { ascending: false }).order('created_at', { ascending: false })
    } else if (sort === 'least_used') {
      query = query.order('usage_count', { ascending: true }).order('created_at', { ascending: false })
    } else if (sort === 'quality') {
      query = query.order('quality_score', { ascending: false }).order('created_at', { ascending: false })
    } else {
      query = query.order('created_at', { ascending: false })
    }

    query = query.range(from, to)

    // 2. Parallel lightweight metadata & AI cache telemetry queries
    const [
      pageRes,
      statRowsRes,
      cacheHitCountRes,
      aiCallsCountRes,
    ] = await Promise.all([
      query,
      sb
        .from('play_question_bank')
        .select('origin, theme, disciplina_nome, is_active, usage_count')
        .limit(5000),
      sb
        .from('play_ai_logs')
        .select('id', { count: 'exact', head: true })
        .eq('feature', 'match_questions')
        .eq('cache_hit', true),
      sb
        .from('play_ai_logs')
        .select('id', { count: 'exact', head: true })
        .eq('feature', 'generate_questions')
        .eq('success', true),
    ])

    if (pageRes.error) throw pageRes.error

    const total = pageRes.count ?? 0
    const questions = (pageRes.data || []).map(formatBankRow)
    const stats = computeBankStatsSummary(statRowsRes.data || [], {
      cacheHits: cacheHitCountRes.count ?? 0,
      aiCalls: aiCallsCountRes.count ?? 0,
    })

    return NextResponse.json({
      questions,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      stats,
      facets: {
        disciplinas: stats.disciplinas,
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/questions/bank GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar o Banco de Questões.' }, { status: 500 })
  }
}

export async function PATCH(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json()
    const sb = getAdminClient()

    // Bulk status update (pause / restore multiple questions)
    if (Array.isArray(body.ids)) {
      const validIds = body.ids.map(String).filter((id: string) => UUID_RE.test(id)).slice(0, 100)
      if (validIds.length === 0) {
        return NextResponse.json({ error: 'Selecione ao menos 1 questão válida.' }, { status: 400 })
      }
      const nextActive = Boolean(body.isActive)
      const { error } = await sb
        .from('play_question_bank')
        .update({ is_active: nextActive })
        .in('id', validIds)

      if (error) throw error
      return NextResponse.json({ success: true, updatedCount: validIds.length, isActive: nextActive })
    }

    const id = String(body.id || '').trim()
    if (!UUID_RE.test(id)) {
      return NextResponse.json({ error: 'ID de questão inválido.' }, { status: 400 })
    }

    // Quick toggle active state without rewriting whole payload
    if (body.toggleOnly === true && typeof body.isActive === 'boolean') {
      const { data: toggled, error } = await sb
        .from('play_question_bank')
        .update({ is_active: body.isActive })
        .eq('id', id)
        .select('*')
        .maybeSingle()

      if (error) throw error
      if (!toggled) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      return NextResponse.json({ success: true, question: formatBankRow(toggled) })
    }

    // Full edit (works for any origin: ai, simulados, manual, teacher)
    const check = validateManualQuestionInput(body)
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 400 })
    }

    const persistedMedia = await hydrateAndPersistQuestionMedia(sb, {
      questionImages: check.question.questionImages,
      options: check.question.options,
    })

    const subtopicClean = body.subtopic !== undefined ? String(body.subtopic || '').trim().slice(0, 120) || null : undefined
    const bnccClean = body.bncc !== undefined ? String(body.bncc || '').trim().slice(0, 60) || null : undefined

    const updatePatch: Record<string, any> = {
      theme: check.question.theme,
      disciplina_nome: check.question.disciplinaNome,
      grade_min: check.question.gradeMin,
      grade_max: check.question.gradeMax,
      difficulty: check.question.difficulty,
      question_text: check.question.questionText,
      options: packOptionsWithQuestionImages(persistedMedia.options, persistedMedia.questionImages),
      hint: check.question.hint,
      explanation: check.question.explanation,
    }
    if (subtopicClean !== undefined) updatePatch.subtopic = subtopicClean
    if (bnccClean !== undefined) updatePatch.bncc = bnccClean
    if (typeof body.isActive === 'boolean') updatePatch.is_active = body.isActive

    const { data: updated, error } = await sb
      .from('play_question_bank')
      .update(updatePatch)
      .eq('id', id)
      .select('*')
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: 'Já existe outra questão cadastrada com exatamente este enunciado.' },
          { status: 409 }
        )
      }
      throw error
    }

    if (!updated) {
      return NextResponse.json({ error: 'Questão não encontrada no banco.' }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      question: formatBankRow(updated),
    })
  } catch (err: any) {
    console.error('[impacto-play/questions/bank PATCH]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar questão.' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const permanent = searchParams.get('permanent') === '1'
    const idsFromQuery = [
      searchParams.get('id'),
      ...(searchParams.get('ids') || '').split(','),
    ]
      .map(s => String(s || '').trim())
      .filter(s => UUID_RE.test(s))

    let targetIds = Array.from(new Set(idsFromQuery))
    if (targetIds.length === 0) {
      const body = await request.json().catch(() => ({}))
      if (Array.isArray(body?.ids)) {
        targetIds = body.ids.map(String).filter((id: string) => UUID_RE.test(id)).slice(0, 100)
      } else if (body?.id && UUID_RE.test(String(body.id))) {
        targetIds = [String(body.id)]
      }
    }

    if (targetIds.length === 0) {
      return NextResponse.json({ error: 'ID da questão é obrigatório.' }, { status: 400 })
    }

    const sb = getAdminClient()

    if (permanent && targetIds.length === 1) {
      const singleId = targetIds[0]
      const [histRes, liveRes, duelRes] = await Promise.all([
        sb
          .from('play_student_question_history')
          .select('id', { count: 'exact', head: true })
          .eq('question_id', singleId),
        sb
          .from('play_live_questions')
          .select('id', { count: 'exact', head: true })
          .eq('bank_question_id', singleId),
        sb
          .from('play_duel_questions')
          .select('id', { count: 'exact', head: true })
          .eq('bank_question_id', singleId),
      ])

      const refCount = (histRes.count ?? 0) + (liveRes.count ?? 0) + (duelRes.count ?? 0)
      if (refCount > 0) {
        return NextResponse.json(
          {
            error:
              'Esta questão já foi respondida por alunos e faz parte do histórico anti-repetição. Deixe-a arquivada (pausada) para preservá-lo.',
          },
          { status: 409 }
        )
      }

      const { error: delErr } = await sb.from('play_question_bank').delete().eq('id', singleId)
      if (delErr) throw delErr
      return NextResponse.json({ success: true, permanent: true, deletedCount: 1 })
    }

    // Soft-delete preserves student anti-repetition history & historical match records
    const { error } = await sb
      .from('play_question_bank')
      .update({ is_active: false })
      .in('id', targetIds)

    if (error) throw error
    return NextResponse.json({ success: true, permanent: false, archivedCount: targetIds.length })
  } catch (err: any) {
    console.error('[impacto-play/questions/bank DELETE]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao arquivar questão.' }, { status: 500 })
  }
}

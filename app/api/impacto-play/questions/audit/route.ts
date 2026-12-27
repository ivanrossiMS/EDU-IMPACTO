import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  auditBankQuestionRow,
  computeEmpiricalDifficulty,
  proposeBankQuestionOptimizationsWithGemini,
  type BankAuditIssueCode,
  type BankQuestionAuditItem,
} from '@/lib/impacto-play/bankAuditService'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { packOptionsWithQuestionImages, unpackOptionsAndQuestionImages } from '@/lib/impacto-play/questionMedia'
import { evaluateQuestionReadability, normalizeTargetAnswer } from '@/lib/impacto-play/questionReadability'
import type { PlayDifficulty } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const BASE_SELECT =
  'id, theme, subtopic, disciplina_nome, grade_min, grade_max, difficulty, question_text, options, hint, explanation, origin, is_active'
const EXTENDED_SELECT =
  `${BASE_SELECT}, concept_tag, target_answer_norm, calibrated_difficulty, attempts_count, correct_count, grade_verified, is_concise`

async function fetchBankRowsForAudit(sb: any, themeFilter: string, originFilter: string): Promise<any[]> {
  const buildQ = (cols: string) => {
    let q = sb
      .from('play_question_bank')
      .select(cols)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(1200)

    if (themeFilter && themeFilter !== 'all') q = q.eq('theme', themeFilter)
    if (originFilter === 'ai' || originFilter === 'simulados') q = q.eq('origin', originFilter)
    else if (originFilter === 'manual') q = q.in('origin', ['manual', 'teacher'])
    return q
  }

  let res: { data: any[] | null; error: any } = await buildQ(EXTENDED_SELECT)
  if (res.error) res = await buildQ(BASE_SELECT)
  if (res.error) throw res.error
  return res.data || []
}

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const { searchParams } = new URL(request.url)
    const themeFilter = searchParams.get('theme') || 'all'
    const originFilter = searchParams.get('origin') || 'all'
    const issueFilter = (searchParams.get('issue') || 'all') as BankAuditIssueCode | 'all' | 'any_issue'
    const limit = Math.min(80, Math.max(10, Number(searchParams.get('limit') || 30)))

    const sb = getAdminClient()
    const rows = await fetchBankRowsForAudit(sb, themeFilter, originFilter)
    const audited: BankQuestionAuditItem[] = rows.map(auditBankQuestionRow)

    const summary = {
      totalScanned: audited.length,
      healthyCount: audited.filter(a => a.issues.length === 0).length,
      withAnyIssueCount: audited.filter(a => a.issues.length > 0).length,
      broadGradeCount: audited.filter(a => a.issues.includes('broad_grade')).length,
      verboseCount: audited.filter(
        a =>
          a.issues.includes('too_long_stem') ||
          a.issues.includes('too_long_options') ||
          a.issues.includes('five_options') ||
          a.issues.includes('length_skew')
      ).length,
      missingConceptCount: audited.filter(a => a.issues.includes('missing_concept_tag')).length,
      empiricalMismatchCount: audited.filter(a => a.issues.includes('empirical_difficulty_mismatch')).length,
      missingMediaCount: audited.filter(a => a.issues.includes('missing_visual_media')).length,
    }

    const filtered = audited.filter(item => {
      if (issueFilter === 'all') return true
      if (issueFilter === 'any_issue') return item.issues.length > 0
      return item.issues.includes(issueFilter)
    })

    return NextResponse.json({
      summary,
      items: filtered.slice(0, limit),
      totalMatching: filtered.length,
    })
  } catch (err: any) {
    console.error('[impacto-play/questions/audit GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao auditar banco de questões.' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json().catch(() => ({}))
    const action = String(body.action || 'preview')
    const sb = getAdminClient()

    if (action === 'sync_empirical') {
      const rows = await fetchBankRowsForAudit(sb, 'all', 'all')
      let updatedCount = 0

      for (const row of rows) {
        const unpacked = unpackOptionsAndQuestionImages(row.options, row.question_images)
        const readability = evaluateQuestionReadability({
          questionText: String(row.question_text || ''),
          options: unpacked.options,
          gradeMin: row.grade_min,
          gradeMax: row.grade_max,
        })
        const emp = computeEmpiricalDifficulty(row.attempts_count, row.correct_count)
        const nextDiff = emp.recommended || row.difficulty
        const targetNorm = normalizeTargetAnswer(unpacked.options)

        const patch: Record<string, any> = {}
        if (emp.recommended && emp.recommended !== row.difficulty) {
          patch.difficulty = emp.recommended
          patch.calibrated_difficulty = emp.recommended
        }
        if (row.is_concise !== readability.isConcise) {
          patch.is_concise = readability.isConcise
        }
        if (!row.target_answer_norm && targetNorm) {
          patch.target_answer_norm = targetNorm
        }

        if (Object.keys(patch).length > 0) {
          const upd = await sb.from('play_question_bank').update(patch).eq('id', row.id)
          if (!upd.error) {
            updatedCount++
          } else if (nextDiff !== row.difficulty) {
            const fallbackUpd = await sb
              .from('play_question_bank')
              .update({ difficulty: nextDiff })
              .eq('id', row.id)
            if (!fallbackUpd.error) updatedCount++
          }
        }
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        scannedCount: rows.length,
      })
    }

    if (action === 'preview') {
      const ids: string[] = Array.isArray(body.ids)
        ? body.ids.map(String).filter((id: string) => UUID_RE.test(id)).slice(0, 12)
        : []

      if (ids.length === 0) {
        return NextResponse.json({ error: 'Selecione ao menos 1 questão para gerar otimização com IA.' }, { status: 400 })
      }

      let rowsRes: { data: any[] | null; error: any } = await sb
        .from('play_question_bank')
        .select(EXTENDED_SELECT)
        .in('id', ids)
      if (rowsRes.error) {
        rowsRes = await sb.from('play_question_bank').select(BASE_SELECT).in('id', ids)
      }
      if (rowsRes.error) throw rowsRes.error

      const audited = (rowsRes.data || []).map(auditBankQuestionRow)
      const cfg = await getImpactoPlayConfig().catch(() => null)
      const aiOut = await proposeBankQuestionOptimizationsWithGemini(audited, cfg?.aiBehavior)

      if (aiOut.error && aiOut.proposals.length === 0) {
        return NextResponse.json({ error: aiOut.error }, { status: 503 })
      }

      return NextResponse.json({
        success: true,
        proposals: aiOut.proposals,
      })
    }

    if (action === 'apply') {
      const updates: any[] = Array.isArray(body.updates) ? body.updates.slice(0, 20) : []
      if (updates.length === 0) {
        return NextResponse.json({ error: 'Nenhuma alteração aprovada para aplicar.' }, { status: 400 })
      }

      let appliedCount = 0
      const errors: string[] = []

      for (const upd of updates) {
        const id = String(upd?.id || '').trim()
        if (!UUID_RE.test(id)) continue

        const { data: currentRow } = await sb
          .from('play_question_bank')
          .select('id, options')
          .eq('id', id)
          .maybeSingle()

        if (!currentRow) continue
        const currentUnpacked = unpackOptionsAndQuestionImages(currentRow.options)

        const rawDiff = String(upd.difficulty || 'medium')
        const difficulty: PlayDifficulty =
          rawDiff === 'easy' || rawDiff === 'hard' || rawDiff === 'medium' ? rawDiff : 'medium'
        const gMin = Math.min(12, Math.max(1, Number(upd.gradeMin || 1)))
        const gMax = Math.min(12, Math.max(gMin, Number(upd.gradeMax || gMin)))
        const cleanText = String(upd.questionText || '').trim().slice(0, 1200)
        const nextOpts = Array.isArray(upd.options) && upd.options.length >= 2 ? upd.options : currentUnpacked.options
        const packedOpts = packOptionsWithQuestionImages(nextOpts, currentUnpacked.questionImages)
        const readability = evaluateQuestionReadability({
          questionText: cleanText,
          options: nextOpts,
          gradeMin: gMin,
          gradeMax: gMax,
        })

        const basePatch = {
          grade_min: gMin,
          grade_max: gMax,
          difficulty,
          question_text: cleanText,
          options: packedOpts,
          hint: String(upd.hint || '').trim().slice(0, 300),
          explanation: String(upd.explanation || '').trim().slice(0, 500),
        }

        let res = await sb
          .from('play_question_bank')
          .update({
            ...basePatch,
            concept_tag: upd.conceptTag ? String(upd.conceptTag).slice(0, 64) : null,
            target_answer_norm: normalizeTargetAnswer(nextOpts) || null,
            bloom_level: upd.bloomLevel || 'understand',
            grade_verified: true,
            is_concise: readability.isConcise,
          })
          .eq('id', id)

        if (res.error) {
          res = await sb.from('play_question_bank').update(basePatch).eq('id', id)
        }

        if (res.error) {
          errors.push(`${id}: ${res.error.message}`)
        } else {
          appliedCount++
        }
      }

      return NextResponse.json({
        success: true,
        appliedCount,
        errors,
      })
    }

    return NextResponse.json({ error: 'Ação de auditoria inválida.' }, { status: 400 })
  } catch (err: any) {
    console.error('[impacto-play/questions/audit POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro na auditoria de questões.' }, { status: 500 })
  }
}

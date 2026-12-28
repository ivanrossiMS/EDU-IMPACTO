import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getQuestionsForMatch, sanitizeQuestionForClient } from '@/lib/impacto-play/questionEngine'
import { normalizePlayDifficulty } from '@/lib/impacto-play/matchCalibration'
import { resolveStudentGradeInfo } from '@/lib/impacto-play/gradeResolution'
import { packOptionsWithQuestionImages } from '@/lib/impacto-play/questionMedia'
import { normalizeMatchPowerConfig, saveMatchPowerConfig } from '@/lib/impacto-play/powerConfig'
import { applyRulesToPowerSelection } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  createInitialPassiveMatchState,
  getCronosTimePerQuestion,
  getZeroAbsolutoFreezeSeconds,
} from '@/lib/impacto-play/passivePowers'
import {
  resolveEffectiveActivePassivesForMatch,
  saveMatchPassiveRuntime,
} from '@/lib/impacto-play/passivePowersServer'
import { createInitialTimeBombState } from '@/lib/impacto-play/timeBomb'
import { isValidPlayTheme, type PlayDifficulty, type PlayTheme } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível iniciar partidas pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json(
      { error: 'Responsáveis têm acesso de acompanhamento. Peça ao aluno para jogar na conta dele!' },
      { status: 403 }
    )
  }

  if (actor.isStaff) {
    return NextResponse.json(
      { error: 'Perfis docentes e administrativos não participam do modo jogador (Treino Solo).' },
      { status: 403 }
    )
  }

  try {
    const cfg = await getImpactoPlayConfig()
    if (!actor.isStaff && !cfg.rules.soloEnabled) {
      return NextResponse.json(
        { error: 'O Treino Solo está temporariamente pausado pela coordenação.' },
        { status: 403 }
      )
    }

    const body = await request.json().catch(() => ({}))
    if (!isValidPlayTheme(body.theme)) {
      return NextResponse.json(
        { error: 'Selecione um tema válido antes de iniciar o Desafio Solo.' },
        { status: 400 }
      )
    }
    const theme = body.theme as PlayTheme
    const difficulty = normalizePlayDifficulty(body.difficulty)
    const questionCount = Math.min(10, Math.max(5, Number(body.questionCount || cfg.rules.defaultQuestionCount || 8))) as 5 | 8 | 10
    const governedPowerInput = applyRulesToPowerSelection(
      { powersEnabled: body.powersEnabled, allowedPowers: body.allowedPowers },
      cfg,
      actor.isStaff
    )
    const powerConfig = normalizeMatchPowerConfig({
      powersEnabled: governedPowerInput.powersEnabled,
      allowedPowers: governedPowerInput.allowedPowers,
      mode: 'solo',
    })

    const profile = await ensurePlayProfile(actor)
    const sb = getAdminClient()

    const gradeInfo = resolveStudentGradeInfo({
      serie: actor.serie,
      turma: actor.turma,
      profileSerie: profile.serie,
    })

    // Fetch questionCount + 1 reserve for Swap power
    const fullQuestions = await getQuestionsForMatch({
      theme,
      difficulty,
      count: questionCount + 1,
      playerId: actor.playerId,
      grade: gradeInfo.label,
      participantGrades: actor.turma ? `${gradeInfo.label} (Turma: ${actor.turma})` : gradeInfo.label,
      turmaNome: actor.turma || undefined,
      includeSimulados: theme === 'simulados',
      mode: 'solo',
    })

    const mainQuestions = fullQuestions.slice(0, questionCount)
    const reserveQuestion = fullQuestions[questionCount] || null

    const { data: duel, error } = await sb
      .from('play_duels')
      .insert({
        mode: 'solo',
        challenger_id: actor.playerId,
        challenger_name: actor.displayName,
        theme,
        difficulty,
        question_count: mainQuestions.length,
        status: 'active',
      })
      .select('*')
      .single()

    if (error || !duel) {
      throw new Error(error?.message || 'Falha ao criar partida solo.')
    }

    const questionRows = fullQuestions.map((q, idx) => ({
      duel_id: duel.id,
      sort_order: idx,
      question_text: q.questionText,
      options: packOptionsWithQuestionImages(q.options, q.questionImages),
      hint: q.hint || '',
      explanation: q.explanation || '',
      bank_question_id: q.bankQuestionId || null,
    }))

    const { data: insertedQs, error: qErr } = await sb
      .from('play_duel_questions')
      .insert(questionRows)
      .select('*')
      .order('sort_order', { ascending: true })

    if (qErr || !insertedQs) {
      throw new Error(qErr?.message || 'Falha ao registrar questões da partida.')
    }

    const sanitizedMain = insertedQs.slice(0, mainQuestions.length).map((row: any) =>
      sanitizeQuestionForClient({
        id: row.id,
        questionText: row.question_text,
        options: row.options,
        sortOrder: row.sort_order,
      })
    )

    const reserveRow = reserveQuestion ? insertedQs[mainQuestions.length] : null

    const activePassives = await resolveEffectiveActivePassivesForMatch(sb, actor.playerId, 'solo')
    const initialPassiveState = createInitialPassiveMatchState()
    const effectiveTimePerQuestion = getCronosTimePerQuestion(
      cfg.rules.defaultTimePerQuestion,
      activePassives,
      cfg.rules.passivePowerEffects
    )
    const zeroAbsolutoSeconds = getZeroAbsolutoFreezeSeconds(
      activePassives,
      cfg.rules.passivePowerEffects
    )

    await Promise.all([
      saveMatchPowerConfig(sb, 'play_duels', duel.id, powerConfig, 'solo'),
      saveMatchPassiveRuntime(sb, {
        matchId: duel.id,
        playerId: actor.playerId,
        activePassives,
        state: initialPassiveState,
      }),
    ])

    return NextResponse.json({
      duelId: duel.id,
      theme,
      difficulty,
      questionCount: sanitizedMain.length,
      timePerQuestion: effectiveTimePerQuestion,
      baseTimePerQuestion: cfg.rules.defaultTimePerQuestion,
      zeroAbsolutoSeconds,
      activePassives,
      passiveState: initialPassiveState,
      timeBombState: createInitialTimeBombState(cfg.rules.powerEffects),
      hasReserve: Boolean(reserveRow),
      powersEnabled: powerConfig.powersEnabled,
      allowedPowers: powerConfig.allowedPowers,
      maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
      powerCosts: cfg.rules.powerCosts,
      powerEffects: cfg.rules.powerEffects,
      passivePowerEffects: cfg.rules.passivePowerEffects,
      passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      questions: sanitizedMain,
    })
  } catch (err: any) {
    console.error('[impacto-play/solo/start]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao iniciar Treino Solo.' }, { status: 500 })
  }
}

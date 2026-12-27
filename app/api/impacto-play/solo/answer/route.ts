import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, getPeriodKey, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { calcQuestionScore } from '@/lib/impacto-play/scoring'
import { calcScaledSoloRewards } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { sanitizeQuestionForClient } from '@/lib/impacto-play/questionEngine'
import { computeSafeEliminateOptionIds } from '@/lib/impacto-play/simuladosImporter'
import {
  isPowerAllowedInMatch,
  loadMatchPowerConfig,
  sanitizeModifiersByPowerConfig,
} from '@/lib/impacto-play/powerConfig'
import type { PlayAnswerData, PlayPowerType } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível enviar respostas pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Modo somente leitura para responsável.' }, { status: 403 })
  }

  if (actor.isStaff) {
    return NextResponse.json({ error: 'Perfis docentes e administrativos não participam do modo jogador.' }, { status: 403 })
  }

  try {
    const body = await request.json()
    const {
      duelId,
      action = 'answer', // 'answer' | 'power_hint' | 'power_eliminate' | 'power_swap'
      questionId,
      selectedOptionId,
      timeUsed = 10,
      streakBefore = 0,
      shieldActive = false,
      secondChanceArmed = false,
      burnBonusPct = 0,
      excludeOptionIds = [],
      powerUsed,
    } = body

    if (!duelId) {
      return NextResponse.json({ error: 'duelId obrigatório.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const [{ data: duel }, { data: allQs }] = await Promise.all([
      sb
        .from('play_duels')
        .select('*')
        .eq('id', duelId)
        .eq('challenger_id', actor.playerId)
        .maybeSingle(),
      sb
        .from('play_duel_questions')
        .select('*')
        .eq('duel_id', duelId)
        .order('sort_order', { ascending: true }),
    ])

    if (!duel) {
      return NextResponse.json({ error: 'Partida não encontrada.' }, { status: 404 })
    }

    const qs = allQs || []
    const q = qs.find((item: any) => item.id === questionId)
    const powerConfig = await loadMatchPowerConfig(sb, duel, 'solo')

    // Power helpers (no answer reveal!)
    if (action === 'power_hint') {
      if (!isPowerAllowedInMatch(powerConfig, 'dica')) {
        return NextResponse.json({ error: 'O poder Dica IA está desativado nesta partida.' }, { status: 403 })
      }
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      return NextResponse.json({ hint: q.hint || 'Releia o enunciado com calma e elimine os extremos.' })
    }

    if (action === 'power_eliminate') {
      if (!isPowerAllowedInMatch(powerConfig, 'eliminate')) {
        return NextResponse.json({ error: 'O poder 50/50 está desativado nesta partida.' }, { status: 403 })
      }
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const wrongs = computeSafeEliminateOptionIds(q.options || [], excludeOptionIds)
      return NextResponse.json({ eliminatedOptionIds: wrongs })
    }

    if (action === 'power_swap') {
      if (!isPowerAllowedInMatch(powerConfig, 'swap')) {
        return NextResponse.json({ error: 'O poder Trocar está desativado nesta partida.' }, { status: 403 })
      }
      const reserve = qs[duel.question_count]
      if (!reserve) {
        return NextResponse.json({ error: 'Sem questão reserva disponível nesta partida.' }, { status: 400 })
      }
      return NextResponse.json({
        replacementQuestion: sanitizeQuestionForClient({
          id: reserve.id,
          questionText: reserve.question_text,
          questionImages: reserve.question_images,
          options: reserve.options,
          sortOrder: reserve.sort_order,
        }),
      })
    }

    // Answer grading
    if (!q) {
      return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
    }

    const safeMod = sanitizeModifiersByPowerConfig(
      { shieldActive, secondChanceArmed, burnBonusPct, powerUsed },
      powerConfig
    )

    const wasSkipped = selectedOptionId === 'timeout_skip'
    const chosenOpt = (q.options || []).find((o: any) => o.id === selectedOptionId)
    const correctOpt = (q.options || []).find((o: any) => o.isCorrect)
    const isCorrect = !wasSkipped && Boolean(chosenOpt?.isCorrect)

    if (!isCorrect && !wasSkipped && Boolean(safeMod.secondChanceArmed)) {
      return NextResponse.json({
        retryWithSecondChance: true,
        eliminatedOptionId: selectedOptionId,
      })
    }

    const shieldAbsorbed = !isCorrect && !wasSkipped && Boolean(safeMod.shieldActive)

    const scored = calcQuestionScore({
      isCorrect,
      timeUsed: Math.max(1, Math.min(60, Number(timeUsed || 10))),
      streakBefore: Number(streakBefore || 0),
      shieldAbsorbed,
      wasSkipped,
      burnBonusPct: Number(safeMod.burnBonusPct || 0),
    })

    const entry: PlayAnswerData = {
      questionId: q.id,
      selectedOptionId: String(selectedOptionId || 'timeout_skip'),
      isCorrect,
      timeUsed: Number(timeUsed || 10),
      timeMax: 30,
      pointsEarned: scored.points,
      speedBonus: scored.speedBonus,
      streakBonus: scored.streakBonus,
      comboMultiplier: scored.comboMultiplier,
      streakAtAnswer: Number(streakBefore || 0),
      powerUsed: safeMod.powerUsed as PlayPowerType | undefined,
      shieldActivated: shieldAbsorbed || undefined,
      energyBurnBonus: (safeMod.burnBonusPct || 0) > 0 ? safeMod.burnBonusPct : undefined,
    }

    const existingAnswers: PlayAnswerData[] = Array.isArray(duel.challenger_answer_data)
      ? duel.challenger_answer_data
      : []

    const alreadyAnswered = existingAnswers.some(a => a.questionId === q.id)
    const nextAnswers = alreadyAnswered ? existingAnswers : [...existingAnswers, entry]
    const totalCorrect = nextAnswers.filter(a => a.isCorrect).length
    const totalDetailed = nextAnswers.reduce((s, a) => s + (a.pointsEarned || 0), 0)
    const isCompleted = nextAnswers.length >= duel.question_count

    // Record seen question in bank history for anti-repetition + adaptive difficulty
    const historyUpsertPromise =
      q.bank_question_id && !alreadyAnswered
        ? sb.from('play_student_question_history').upsert(
            {
              player_id: actor.playerId,
              question_id: q.bank_question_id,
              theme: duel.theme,
              match_id: duel.id,
              was_correct: isCorrect,
              seen_at: new Date().toISOString(),
            },
            { onConflict: 'player_id,question_id' }
          )
        : Promise.resolve(null)

    let rewardSummary: {
      xpEarned: number
      coinsEarned: number
      leveledUp: boolean
      newLevel: number
      limitReached?: boolean
      newlyUnlockedAchievementDetails?: any[]
    } | null = null

    if (isCompleted && duel.status !== 'completed') {
      const [, cfg, { data: prof }] = await Promise.all([
        historyUpsertPromise,
        getImpactoPlayConfig(),
        sb
          .from('play_profiles')
          .select('solo_duels_today, solo_duels_date')
          .eq('player_id', actor.playerId)
          .maybeSingle(),
      ])

      const today = getPeriodKey('daily')
      const todayCount = prof?.solo_duels_date === today ? (prof?.solo_duels_today || 0) : 0
      const withinDailyCap = cfg.soloDailyLimit === 0 || todayCount < cfg.soloDailyLimit

      const scaled = calcScaledSoloRewards(
        {
          correctCount: totalCorrect,
          totalQuestions: duel.question_count,
          withinDailyCap,
        },
        cfg
      )
      const xpEarned = scaled.xpEarned
      const coinsEarned = scaled.coinsEarned

      await Promise.all([
        sb
          .from('play_profiles')
          .update({
            solo_duels_today: todayCount + 1,
            solo_duels_date: today,
          })
          .eq('player_id', actor.playerId),
        sb
          .from('play_duels')
          .update({
            status: 'completed',
            challenger_score: totalCorrect,
            challenger_detailed_score: totalDetailed,
            challenger_answer_data: nextAnswers,
            challenger_turn_completed: true,
            completed_at: new Date().toISOString(),
          })
          .eq('id', duelId),
      ])

      const progResult = await awardPlayProgress(actor.playerId, {
        xpToAdd: xpEarned,
        coinsToAdd: coinsEarned,
        correctCount: totalCorrect,
        duelCompleted: true,
        duelMode: 'solo',
        applyStreakBonus: true,
      })

      rewardSummary = {
        xpEarned,
        coinsEarned,
        leveledUp: Boolean(progResult?.leveledUp),
        newLevel: progResult?.newLevel || 1,
        limitReached: !withinDailyCap,
        newlyUnlockedAchievementDetails: progResult?.newlyUnlockedAchievementDetails || [],
      }
    } else if (!alreadyAnswered) {
      await Promise.all([
        historyUpsertPromise,
        sb
          .from('play_duels')
          .update({
            challenger_score: totalCorrect,
            challenger_detailed_score: totalDetailed,
            challenger_answer_data: nextAnswers,
          })
          .eq('id', duelId),
      ])
    } else {
      await historyUpsertPromise
    }

    return NextResponse.json({
      isCorrect,
      shieldAbsorbed,
      correctOptionId: correctOpt?.id,
      correctOptionText: correctOpt?.text,
      correctOptionImageUrl: correctOpt?.imageUrl,
      explanation: q.explanation || '',
      pointsEarned: scored.points,
      speedBonus: scored.speedBonus,
      streakBonus: scored.streakBonus,
      comboMultiplier: scored.comboMultiplier,
      energyBurnBonus: (safeMod.burnBonusPct || 0) > 0 ? Number(safeMod.burnBonusPct) : 0,
      newStreak: scored.newStreak,
      isCompleted,
      totalCorrect,
      totalDetailed,
      rewardSummary,
    })
  } catch (err: any) {
    console.error('[impacto-play/solo/answer]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao validar resposta.' }, { status: 500 })
  }
}

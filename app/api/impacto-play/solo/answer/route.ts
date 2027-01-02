import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, getPeriodKey, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { calcEnergyGain, calcQuestionScore, computeRestorableFenixStreak, MAX_ENERGY } from '@/lib/impacto-play/scoring'
import { calcScaledSoloRewards } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { resolveOrRollCrateDrop } from '@/lib/impacto-play/rewardCrateServer'
import { sanitizeQuestionForClient } from '@/lib/impacto-play/questionEngine'
import { recordQuestionOutcome } from '@/lib/impacto-play/historyRecorder'
import { recordQuizMatchStats } from '@/lib/impacto-play/quizStatsServer'
import { computeSafeEliminateOptionIds } from '@/lib/impacto-play/simuladosImporter'
import { detectQuestionTrap } from '@/lib/impacto-play/trapDetector'
import {
  applyMidasCoinBonus,
  applyPowerActivationToPassiveState,
  evaluateAnswerPassives,
  evaluateWrongAnswerRetryPassives,
  getCronosTimePerQuestion,
  getEffectiveActivePowerCost,
  shouldTriggerHorusOnQuestion,
  type PassiveTriggeredEvent,
} from '@/lib/impacto-play/passivePowers'
import {
  grantPirateTreasureUnlock,
  loadMatchPassiveRuntime,
  saveMatchPassiveRuntime,
} from '@/lib/impacto-play/passivePowersServer'
import {
  activateTimeBomb,
  advanceTimeBombOnAnswer,
  normalizeTimeBombState,
} from '@/lib/impacto-play/timeBomb'
import {
  loadTimeBombRuntime,
  saveTimeBombRuntime,
} from '@/lib/impacto-play/timeBombServer'
import {
  assertMatchPowerSlotAvailable,
  isPowerAllowedInMatch,
  loadMatchPowerConfig,
  recordMatchPowerSlotUsed,
  sanitizeModifiersByPowerConfig,
} from '@/lib/impacto-play/powerConfig'
import { PLAY_POWERS, type PlayAnswerData, type PlayPowerType } from '@/lib/impacto-play/types'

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

  try {
    const body = await request.json()
    const {
      duelId,
      action = 'answer', // 'answer' | 'power_activate' | 'power_hint' | 'power_eliminate' | 'power_swap' | 'power_trap' | 'passive_horus'
      powerId,
      questionId,
      questionNumber = 1,
      selectedOptionId,
      selectedOptionIds = [],
      timeUsed = 10,
      streakBefore = 0,
      energyBefore = 0,
      shieldActive = false,
      secondChanceArmed = false,
      turboActive = false,
      burnBonusPct = 0,
      maxBetActive = false,
      doubleChoiceActive = false,
      lightningReflexActive = false,
      fenixActive = false,
      excludeOptionIds = [],
      powerUsed,
    } = body

    if (!duelId) {
      return NextResponse.json({ error: 'duelId obrigatório.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const [{ data: duel }, { data: allQs }, passiveRuntime, timeBombRuntime, cfg] = await Promise.all([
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
      loadMatchPassiveRuntime(sb, { matchId: duelId, playerId: actor.playerId, mode: 'solo' }),
      loadTimeBombRuntime(sb, duelId, actor.playerId),
      getImpactoPlayConfig(),
    ])

    if (!duel) {
      return NextResponse.json({ error: 'Partida não encontrada.' }, { status: 404 })
    }

    const qs = allQs || []
    const q = qs.find((item: any) => item.id === questionId)
    const powerConfig = await loadMatchPowerConfig(sb, duel, 'solo')
    const { activePassives } = passiveRuntime
    let passiveState = passiveRuntime.state
    let timeBombState = normalizeTimeBombState(timeBombRuntime, cfg.rules.powerEffects)

    const ensurePowerSlotAvailable = async (pid: PlayPowerType) => {
      const pricing = getEffectiveActivePowerCost({
        powerId: pid,
        state: passiveState,
        powerCosts: cfg.rules.powerCosts,
        passiveEffects: cfg.rules.passivePowerEffects,
      })
      return assertMatchPowerSlotAvailable(sb, {
        matchId: duelId,
        playerId: actor.playerId,
        powerId: pid,
        isFreeGrant: pricing.source === 'free_grant',
        maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
      })
    }

    const recordPowerUseInPassives = async (pid: PlayPowerType) => {
      const actRes = applyPowerActivationToPassiveState({
        state: passiveState,
        powerId: pid,
        activePassives,
        allowedActivePowers: powerConfig.allowedPowers,
        powerCosts: cfg.rules.powerCosts,
        passiveEffects: cfg.rules.passivePowerEffects,
      })
      passiveState = actRes.nextState
      await Promise.all([
        saveMatchPassiveRuntime(sb, {
          matchId: duelId,
          playerId: actor.playerId,
          activePassives,
          state: passiveState,
        }),
        recordMatchPowerSlotUsed(sb, {
          matchId: duelId,
          playerId: actor.playerId,
          powerId: pid,
          consumesNormalSlot: actRes.consumesNormalSlot,
        }),
      ])
      return actRes
    }

    if (action === 'passive_horus') {
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const qNum = Number(questionNumber || 1)
      if (!shouldTriggerHorusOnQuestion(qNum, activePassives, cfg.rules.passivePowerEffects)) {
        return NextResponse.json({ eliminatedOptionId: null, triggered: false })
      }
      if (passiveState.horusEliminatedQuestionIds.includes(q.id)) {
        return NextResponse.json({ eliminatedOptionId: null, triggered: false })
      }
      const wrongs = computeSafeEliminateOptionIds(q.options || [], excludeOptionIds, 1)
      if (wrongs.length === 0) {
        return NextResponse.json({ eliminatedOptionId: null, triggered: false })
      }
      passiveState = {
        ...passiveState,
        horusEliminatedQuestionIds: [...passiveState.horusEliminatedQuestionIds, q.id],
      }
      await saveMatchPassiveRuntime(sb, {
        matchId: duelId,
        playerId: actor.playerId,
        activePassives,
        state: passiveState,
      })
      return NextResponse.json({
        eliminatedOptionId: wrongs[0],
        triggered: true,
        passiveState,
      })
    }

    if (action === 'power_activate') {
      const pid = powerId as PlayPowerType
      if (!pid || !PLAY_POWERS[pid]) {
        return NextResponse.json({ error: 'Poder inválido.' }, { status: 400 })
      }
      if (!isPowerAllowedInMatch(powerConfig, pid)) {
        return NextResponse.json({ error: 'Este poder está desativado nesta partida.' }, { status: 403 })
      }
      const slotCheck = await ensurePowerSlotAvailable(pid)
      if (!slotCheck.ok) {
        return NextResponse.json({ error: slotCheck.error }, { status: 400 })
      }
      if (pid === 'bomba_relogio') {
        const answeredCount = Array.isArray(duel.challenger_answer_data) ? duel.challenger_answer_data.length : 0
        const remainingQuestions = Math.max(0, Number(duel.question_count || qs.length || 0) - answeredCount)
        const actBomb = activateTimeBomb({
          state: timeBombState,
          remainingQuestions,
          bombaRelogioTarget: cfg.rules.powerEffects.bombaRelogioTarget,
          bombaRelogioPoints: cfg.rules.powerEffects.bombaRelogioPoints,
        })
        if (!actBomb.ok) {
          return NextResponse.json({ error: actBomb.error }, { status: 400 })
        }
        timeBombState = actBomb.nextState
        await saveTimeBombRuntime(sb, duelId, actor.playerId, timeBombState)
      }
      const actRes = await recordPowerUseInPassives(pid)
      return NextResponse.json({
        ok: true,
        powerId: pid,
        costPaid: actRes.costPaid,
        costSource: actRes.costSource,
        consumesNormalSlot: actRes.consumesNormalSlot,
        merlinTriggeredPower: actRes.merlinTriggeredPower,
        passiveEvents: actRes.triggeredEvents,
        passiveState,
        timeBombState,
      })
    }

    // Power helpers (no answer reveal!)
    if (action === 'power_hint') {
      if (!isPowerAllowedInMatch(powerConfig, 'dica')) {
        return NextResponse.json({ error: 'O poder Dica IA está desativado nesta partida.' }, { status: 403 })
      }
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const slotCheck = await ensurePowerSlotAvailable('dica')
      if (!slotCheck.ok) {
        return NextResponse.json({ error: slotCheck.error }, { status: 400 })
      }
      const actRes = await recordPowerUseInPassives('dica')
      return NextResponse.json({
        hint: q.hint || 'Releia o enunciado com calma e elimine os extremos.',
        costPaid: actRes.costPaid,
        costSource: actRes.costSource,
        consumesNormalSlot: actRes.consumesNormalSlot,
        merlinTriggeredPower: actRes.merlinTriggeredPower,
        passiveEvents: actRes.triggeredEvents,
        passiveState,
      })
    }

    if (action === 'power_eliminate') {
      if (!isPowerAllowedInMatch(powerConfig, 'eliminate')) {
        return NextResponse.json({ error: 'O poder 50/50 está desativado nesta partida.' }, { status: 403 })
      }
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const slotCheck = await ensurePowerSlotAvailable('eliminate')
      if (!slotCheck.ok) {
        return NextResponse.json({ error: slotCheck.error }, { status: 400 })
      }
      const wrongs = computeSafeEliminateOptionIds(
        q.options || [],
        excludeOptionIds,
        cfg.rules.powerEffects.eliminateCount
      )
      const actRes = await recordPowerUseInPassives('eliminate')
      return NextResponse.json({
        eliminatedOptionIds: wrongs,
        costPaid: actRes.costPaid,
        costSource: actRes.costSource,
        consumesNormalSlot: actRes.consumesNormalSlot,
        merlinTriggeredPower: actRes.merlinTriggeredPower,
        passiveEvents: actRes.triggeredEvents,
        passiveState,
      })
    }

    if (action === 'power_trap') {
      if (!isPowerAllowedInMatch(powerConfig, 'detector_pegadinha')) {
        return NextResponse.json(
          { error: 'O poder Detector de Pegadinha está desativado nesta partida.' },
          { status: 403 }
        )
      }
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const slotCheck = await ensurePowerSlotAvailable('detector_pegadinha')
      if (!slotCheck.ok) {
        return NextResponse.json({ error: slotCheck.error }, { status: 400 })
      }
      const trap = await detectQuestionTrap({
        questionText: q.question_text,
        options: q.options || [],
        explanation: q.explanation,
        excludeOptionIds,
      })
      if (!trap) {
        return NextResponse.json(
          { error: 'Nenhuma alternativa incorreta restante para analisar.' },
          { status: 400 }
        )
      }
      const actRes = await recordPowerUseInPassives('detector_pegadinha')
      return NextResponse.json({
        ...trap,
        costPaid: actRes.costPaid,
        costSource: actRes.costSource,
        consumesNormalSlot: actRes.consumesNormalSlot,
        merlinTriggeredPower: actRes.merlinTriggeredPower,
        passiveEvents: actRes.triggeredEvents,
        passiveState,
      })
    }

    if (action === 'power_swap') {
      if (!isPowerAllowedInMatch(powerConfig, 'swap')) {
        return NextResponse.json({ error: 'O poder Trocar está desativado nesta partida.' }, { status: 403 })
      }
      const reserve = qs[duel.question_count]
      if (!reserve) {
        return NextResponse.json({ error: 'Sem questão reserva disponível nesta partida.' }, { status: 400 })
      }
      const slotCheck = await ensurePowerSlotAvailable('swap')
      if (!slotCheck.ok) {
        return NextResponse.json({ error: slotCheck.error }, { status: 400 })
      }
      const actRes = await recordPowerUseInPassives('swap')
      return NextResponse.json({
        replacementQuestion: sanitizeQuestionForClient({
          id: reserve.id,
          questionText: reserve.question_text,
          questionImages: reserve.question_images,
          options: reserve.options,
          sortOrder: reserve.sort_order,
        }),
        costPaid: actRes.costPaid,
        costSource: actRes.costSource,
        consumesNormalSlot: actRes.consumesNormalSlot,
        merlinTriggeredPower: actRes.merlinTriggeredPower,
        passiveEvents: actRes.triggeredEvents,
        passiveState,
      })
    }

    // Answer grading
    if (!q) {
      return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
    }

    const safeMod = sanitizeModifiersByPowerConfig(
      {
        shieldActive,
        secondChanceArmed,
        turboActive,
        burnBonusPct,
        maxBetActive,
        doubleChoiceActive,
        lightningReflexActive,
        fenixActive,
        powerUsed,
      },
      powerConfig
    )

    const existingAnswers: PlayAnswerData[] = Array.isArray(duel.challenger_answer_data)
      ? duel.challenger_answer_data
      : []

    const wasSkipped = selectedOptionId === 'timeout_skip'
    const rawPickedIds =
      safeMod.doubleChoiceActive && !wasSkipped
        ? Array.from(
            new Set(
              (Array.isArray(selectedOptionIds) && selectedOptionIds.length > 0
                ? selectedOptionIds
                : selectedOptionId
                  ? [selectedOptionId]
                  : []
              ).map(id => String(id))
            )
          ).slice(0, 2)
        : []
    const pickedOpts =
      safeMod.doubleChoiceActive && !wasSkipped
        ? rawPickedIds
            .map(id => (q.options || []).find((o: any) => o.id === id))
            .filter(Boolean)
        : []
    const chosenOpt = (q.options || []).find((o: any) => o.id === selectedOptionId)
    const correctOpt = (q.options || []).find((o: any) => o.isCorrect)
    const isCorrect = !wasSkipped && (
      safeMod.doubleChoiceActive
        ? pickedOpts.some((o: any) => Boolean(o.isCorrect))
        : Boolean(chosenOpt?.isCorrect)
    )
    const resolvedSelectedId =
      safeMod.doubleChoiceActive && !wasSkipped
        ? (pickedOpts.find((o: any) => o.isCorrect)?.id || pickedOpts[0]?.id || String(selectedOptionId || 'timeout_skip'))
        : String(selectedOptionId || 'timeout_skip')
    const resolvedDoubleChoiceIds =
      safeMod.doubleChoiceActive && !wasSkipped ? pickedOpts.map((o: any) => String(o.id)) : undefined

    if (!isCorrect && !wasSkipped && Boolean(safeMod.secondChanceArmed)) {
      return NextResponse.json({
        retryWithSecondChance: true,
        retrySource: 'segunda_chance',
        eliminatedOptionId: selectedOptionId,
        passiveState,
      })
    }

    if (!isCorrect && !wasSkipped) {
      const remainingWrongCount = (q.options || []).filter(
        (o: any) =>
          !o.isCorrect &&
          o.id !== selectedOptionId &&
          !(Array.isArray(excludeOptionIds) && excludeOptionIds.includes(o.id))
      ).length
      const passiveRetry = evaluateWrongAnswerRetryPassives({
        state: passiveState,
        activePassives,
        secondChanceArmed: false,
        wasSkipped,
        remainingWrongOptionsCount: remainingWrongCount,
        passiveEffects: cfg.rules.passivePowerEffects,
      })
      if (passiveRetry.shouldRetry) {
        passiveState = passiveRetry.nextState
        await saveMatchPassiveRuntime(sb, {
          matchId: duelId,
          playerId: actor.playerId,
          activePassives,
          state: passiveState,
        })
        return NextResponse.json({
          retryWithSecondChance: true,
          retrySource: passiveRetry.retrySource,
          eliminatedOptionId: selectedOptionId,
          passiveEvents: passiveRetry.triggeredEvent ? [passiveRetry.triggeredEvent] : [],
          passiveState,
        })
      }
    }

    const shieldAbsorbed = !isCorrect && !wasSkipped && Boolean(safeMod.shieldActive)
    const restorableFenixStreak = safeMod.fenixActive
      ? computeRestorableFenixStreak(existingAnswers, Number(streakBefore || 0))
      : 0
    const effectiveStreakBefore =
      restorableFenixStreak > Number(streakBefore || 0)
        ? restorableFenixStreak
        : Number(streakBefore || 0)

    const timeMax = getCronosTimePerQuestion(
      Math.max(10, Math.min(60, Number(cfg.rules.defaultTimePerQuestion || 30))),
      activePassives,
      cfg.rules.passivePowerEffects
    )
    const effectiveBurnBonusPct =
      Number(safeMod.burnBonusPct || 0) > 0 ? cfg.rules.powerEffects.supernovaBonusPct : 0

    const scored = calcQuestionScore({
      isCorrect,
      timeUsed: Math.max(1, Math.min(timeMax, Number(timeUsed || 10))),
      timeMax,
      streakBefore: effectiveStreakBefore,
      shieldAbsorbed,
      wasSkipped,
      burnBonusPct: effectiveBurnBonusPct,
      maxBetActive: Boolean(safeMod.maxBetActive),
      doubleChoiceActive: Boolean(safeMod.doubleChoiceActive && !wasSkipped),
      lightningReflexActive: Boolean(safeMod.lightningReflexActive),
      powerEffects: cfg.rules.powerEffects,
    })

    const alreadyAnswered = existingAnswers.some(a => a.questionId === q.id)
    const passiveEval = alreadyAnswered
      ? {
          nextState: passiveState,
          finalPoints: scored.points,
          passivePctBonusTotal: 0,
          passivePctBreakdown: [],
          quantumDuplicated: false,
          bigBangBonusPoints: 0,
          energyBonusFromPassives: 0,
          forceMaxEnergy: false,
          pirateCrateUnlocked: false,
          pirateProgressedHits: null,
          pirateJustFailed: false,
          triggeredEvents: [] as PassiveTriggeredEvent[],
        }
      : evaluateAnswerPassives({
          state: passiveState,
          activePassives,
          isCorrect,
          wasSkipped,
          basePoints: scored.points,
          energyBefore: Number(energyBefore || 0),
          maxEnergy: MAX_ENERGY,
          totalQuestions: Number(duel.question_count || 8),
          allowedActivePowers: powerConfig.allowedPowers,
          passiveEffects: cfg.rules.passivePowerEffects,
        })

    passiveState = passiveEval.nextState
    if (!alreadyAnswered) {
      await saveMatchPassiveRuntime(sb, {
        matchId: duelId,
        playerId: actor.playerId,
        activePassives,
        state: passiveState,
      })
    }

    const nextEnergy =
      safeMod.maxBetActive && !isCorrect
        ? 0
        : passiveEval.forceMaxEnergy
          ? MAX_ENERGY
          : Math.min(
              MAX_ENERGY,
              Number(energyBefore || 0) +
                (isCorrect || shieldAbsorbed ? calcEnergyGain(scored.newStreak, Boolean(safeMod.turboActive)) : 0) +
                passiveEval.energyBonusFromPassives
            )

    let timeBombStep = {
      nextState: timeBombState,
      justProgressed: false,
      justDetonated: false,
      justFailed: false,
      bonusAwarded: 0,
    }
    if (!alreadyAnswered && timeBombState.status === 'active') {
      timeBombStep = advanceTimeBombOnAnswer({
        state: timeBombState,
        isCorrect,
        wasSkipped,
      })
      timeBombState = timeBombStep.nextState
      await saveTimeBombRuntime(sb, duelId, actor.playerId, timeBombState)
    }

    const totalQuestionPoints = passiveEval.finalPoints + timeBombStep.bonusAwarded

    const entry: PlayAnswerData = {
      questionId: q.id,
      selectedOptionId: resolvedSelectedId,
      selectedOptionIds: resolvedDoubleChoiceIds,
      isCorrect,
      timeUsed: Number(timeUsed || 10),
      timeMax,
      pointsEarned: totalQuestionPoints,
      speedBonus: scored.speedBonus,
      streakBonus: scored.streakBonus,
      comboMultiplier: scored.comboMultiplier,
      streakAtAnswer: effectiveStreakBefore,
      powerUsed: safeMod.powerUsed as PlayPowerType | undefined,
      shieldActivated: shieldAbsorbed || undefined,
      energyBurnBonus: effectiveBurnBonusPct > 0 ? effectiveBurnBonusPct : undefined,
      maxBetActive: safeMod.maxBetActive || undefined,
      doubleChoiceActive: safeMod.doubleChoiceActive && !wasSkipped ? true : undefined,
      lightningReflexActive: safeMod.lightningReflexActive || undefined,
      fenixRestoredFrom: restorableFenixStreak > 0 ? restorableFenixStreak : undefined,
      bombaRelogioBonusPoints: timeBombStep.bonusAwarded > 0 ? timeBombStep.bonusAwarded : undefined,
      passivePctBonus: passiveEval.passivePctBonusTotal || undefined,
      quantumDuplicated: passiveEval.quantumDuplicated || undefined,
      bigBangBonusPoints: passiveEval.bigBangBonusPoints || undefined,
      triggeredPassives: passiveEval.triggeredEvents.map(e => e.passiveId),
    }

    const nextAnswers = alreadyAnswered ? existingAnswers : [...existingAnswers, entry]
    const totalCorrect = nextAnswers.filter(a => a.isCorrect).length
    const totalDetailed = nextAnswers.reduce((s, a) => s + (a.pointsEarned || 0), 0)
    const isCompleted = nextAnswers.length >= duel.question_count

    if (!alreadyAnswered && passiveEval.pirateCrateUnlocked) {
      await grantPirateTreasureUnlock(sb, actor.playerId, `match:${duelId}`)
    }

    const wasAssisted = Boolean(
      shieldAbsorbed ||
        safeMod.doubleChoiceActive ||
        safeMod.powerUsed === 'dica' ||
        safeMod.powerUsed === 'eliminate' ||
        safeMod.powerUsed === 'segunda_chance' ||
        safeMod.powerUsed === 'detector_pegadinha' ||
        safeMod.powerUsed === 'dupla_escolha'
    )

    // Record seen question in bank history for spaced repetition + difficulty calibration
    const historyUpsertPromise =
      q.bank_question_id && !alreadyAnswered
        ? recordQuestionOutcome(sb, {
            playerId: actor.playerId,
            questionId: q.bank_question_id,
            theme: duel.theme,
            matchId: duel.id,
            wasCorrect: wasSkipped ? null : isCorrect,
            timeUsedMs: Math.round(Number(timeUsed || 10) * 1000),
            assisted: wasAssisted,
          })
        : Promise.resolve(null)

    let rewardSummary: {
      xpEarned: number
      coinsEarned: number
      isStaffNoXp?: boolean
      leveledUp: boolean
      oldLevel: number
      newLevel: number
      totalXp?: number
      limitReached?: boolean
      newlyUnlockedAchievementDetails?: any[]
      crateEligible?: boolean
      crateChancePct?: number
      crateTier?: string | null
      crateTierWeights?: Record<string, number> | null
    } | null = null

    if (isCompleted && duel.status !== 'completed') {
      const [, cfg, { data: prof }] = await Promise.all([
        historyUpsertPromise,
        getImpactoPlayConfig({ bypassCache: true }),
        sb
          .from('play_profiles')
          .select('solo_duels_today, solo_duels_date, level, role')
          .eq('player_id', actor.playerId)
          .maybeSingle(),
      ])

      const isStaffNoXp = Boolean(actor.isStaff || (prof?.role && prof.role !== 'student'))
      const today = getPeriodKey('daily')
      const todayCount = prof?.solo_duels_date === today ? (prof?.solo_duels_today || 0) : 0
      const withinDailyCap = isStaffNoXp || cfg.soloDailyLimit === 0 || todayCount < cfg.soloDailyLimit

      const scaled = calcScaledSoloRewards(
        {
          correctCount: totalCorrect,
          totalQuestions: duel.question_count,
          withinDailyCap,
        },
        cfg
      )
      const xpEarned = isStaffNoXp ? 0 : scaled.xpEarned
      const coinsEarned = applyMidasCoinBonus(
        scaled.coinsEarned,
        activePassives,
        cfg.rules.passivePowerEffects
      ).finalCoins

      await Promise.all([
        isStaffNoXp
          ? Promise.resolve(null)
          : sb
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

      const [progResult, , crateDrop] = await Promise.all([
        awardPlayProgress(actor.playerId, {
          xpToAdd: xpEarned,
          coinsToAdd: coinsEarned,
          correctCount: totalCorrect,
          isPerfectMatch: isStaffNoXp
            ? false
            : Number(duel.question_count || 0) >= 5 && totalCorrect >= Number(duel.question_count || 0),
          duelCompleted: !isStaffNoXp,
          duelMode: 'solo',
          applyStreakBonus: !isStaffNoXp,
        }),
        isStaffNoXp
          ? Promise.resolve(null)
          : recordQuizMatchStats(sb, {
              playerId: actor.playerId,
              matchId: String(duelId),
              mode: 'solo',
              xpAwarded: xpEarned,
              coinsAwarded: coinsEarned,
              correctCount: totalCorrect,
              questionsCount: Number(duel.question_count || nextAnswers.length || 5),
              detailedScore: totalDetailed,
              powersUsedCount: nextAnswers.filter(a => Boolean(a.powerUsed)).length,
              playTimeSeconds: Math.round(nextAnswers.reduce((s, a) => s + Math.max(0, Number(a.timeUsed || 0)), 0)),
            }),
        resolveOrRollCrateDrop({
          sb,
          playerId: actor.playerId,
          source: 'solo',
          matchId: String(duelId),
          chancePct: cfg.rewardCrateChancePct,
          evaluationInput: {
            source: 'solo',
            outcome: 'solo',
            correctCount: totalCorrect,
            totalQuestions: Math.max(1, Number(duel.question_count || nextAnswers.length || 5)),
            detailedScore: totalDetailed,
            playerLevel: Number(prof?.level || 1),
            difficulty: String(duel.difficulty || 'medium'),
          },
        }),
      ])

      rewardSummary = {
        xpEarned,
        coinsEarned,
        isStaffNoXp,
        leveledUp: isStaffNoXp ? false : Boolean(progResult?.leveledUp),
        oldLevel: progResult?.oldLevel || 1,
        newLevel: progResult?.newLevel || 1,
        totalXp: progResult?.profile?.xp,
        limitReached: !withinDailyCap,
        newlyUnlockedAchievementDetails: isStaffNoXp ? [] : progResult?.newlyUnlockedAchievementDetails || [],
        crateEligible: crateDrop.eligible,
        crateChancePct: crateDrop.chancePct,
        crateTier: crateDrop.tier ?? null,
        crateTierWeights: crateDrop.tierWeights ?? null,
      }
    } else if (isCompleted && duel.status === 'completed') {
      const [, latestCfg, { data: prof }] = await Promise.all([
        historyUpsertPromise,
        getImpactoPlayConfig({ bypassCache: true }),
        sb
          .from('play_profiles')
          .select('level')
          .eq('player_id', actor.playerId)
          .maybeSingle(),
      ])
      const crateDrop = await resolveOrRollCrateDrop({
        sb,
        playerId: actor.playerId,
        source: 'solo',
        matchId: String(duelId),
        chancePct: latestCfg.rewardCrateChancePct,
        evaluationInput: {
          source: 'solo',
          outcome: 'solo',
          correctCount: totalCorrect,
          totalQuestions: Math.max(1, Number(duel.question_count || nextAnswers.length || 5)),
          detailedScore: totalDetailed,
          playerLevel: Number(prof?.level || 1),
          difficulty: String(duel.difficulty || 'medium'),
        },
      })
      rewardSummary = {
        xpEarned: 0,
        coinsEarned: 0,
        leveledUp: false,
        oldLevel: 1,
        newLevel: 1,
        crateEligible: crateDrop.eligible,
        crateChancePct: crateDrop.chancePct,
        crateTier: crateDrop.tier ?? null,
        crateTierWeights: crateDrop.tierWeights ?? null,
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
      pointsEarned: totalQuestionPoints,
      speedBonus: scored.speedBonus,
      streakBonus: scored.streakBonus,
      comboMultiplier: scored.comboMultiplier,
      energyBurnBonus: effectiveBurnBonusPct > 0 ? effectiveBurnBonusPct : 0,
      maxBetActive: Boolean(safeMod.maxBetActive),
      maxBetLost: Boolean(safeMod.maxBetActive && !isCorrect),
      doubleChoiceActive: Boolean(safeMod.doubleChoiceActive && !wasSkipped),
      bombaRelogioBonusPoints: timeBombStep.bonusAwarded,
      lightningReflexActive: Boolean(safeMod.lightningReflexActive),
      fenixRestoredFrom: restorableFenixStreak,
      passivePctBonusTotal: passiveEval.passivePctBonusTotal,
      quantumDuplicated: passiveEval.quantumDuplicated,
      bigBangBonusPoints: passiveEval.bigBangBonusPoints,
      passiveEvents: passiveEval.triggeredEvents,
      passiveState,
      pirateProgress: {
        unlocked: !alreadyAnswered && passiveEval.pirateCrateUnlocked,
        hits: passiveEval.pirateProgressedHits,
        failed: !alreadyAnswered && passiveEval.pirateJustFailed,
      },
      timeBomb: timeBombStep,
      energy: nextEnergy,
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

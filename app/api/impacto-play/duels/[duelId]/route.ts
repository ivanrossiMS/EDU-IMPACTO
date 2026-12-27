import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, ensurePlayProfileExists, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { calcQuestionScore, computeRestorableFenixStreak } from '@/lib/impacto-play/scoring'
import { calcScaledDuelRewards } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { notifyDuelTurnOrCompleted } from '@/lib/impacto-play/pushEngine'
import { sanitizeQuestionForClient } from '@/lib/impacto-play/questionEngine'
import { recordQuestionOutcome } from '@/lib/impacto-play/historyRecorder'
import { computeSafeEliminateOptionIds } from '@/lib/impacto-play/simuladosImporter'
import { detectQuestionTrap } from '@/lib/impacto-play/trapDetector'
import {
  isPowerAllowedInMatch,
  loadMatchPowerConfig,
  sanitizeModifiersByPowerConfig,
} from '@/lib/impacto-play/powerConfig'
import { loadDuelBalanceConfigsBatch } from '@/lib/impacto-play/roomBalancing'
import type { PlayAnswerData, PlayPowerType } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

const PROFILE_SELECT =
  'player_id, display_name, level, xp, duel_wins, duels_played, serie, turma, selected_avatar_url, selected_background_url, selected_border_url, equipped_sticker_urls'

function sanitizeDuelQuestion(q: any, includeSolution: boolean) {
  const base = sanitizeQuestionForClient({
    id: q.id,
    questionText: q.question_text,
    questionImages: q.question_images,
    options: q.options,
    sortOrder: q.sort_order,
  })
  if (!includeSolution) return base
  const correctOpt = (q.options || []).find((o: any) => o.isCorrect)
  return {
    ...base,
    correctOptionId: correctOpt?.id,
    explanation: q.explanation || '',
  }
}

function buildFallbackPlayerProfile(playerId: string | null | undefined, displayName: string | null | undefined) {
  return {
    player_id: playerId || '',
    display_name: displayName || 'Estudante',
    level: 1,
    xp: 0,
    duel_wins: 0,
    duels_played: 0,
    serie: '',
    turma: '',
    selected_avatar_url: '/play/avatars/default-impacto.png',
    selected_background_url: null,
    selected_border_url: null,
    equipped_sticker_urls: [],
  }
}

async function applyCompletedDuelRewards(params: {
  duel: any
  cScore: number
  dScore: number
  cCorrect: number
  dCorrect: number
  actorPlayerId: string
}) {
  const { duel, cScore, dScore, cCorrect, dCorrect, actorPlayerId } = params
  const winnerId = cScore > dScore ? duel.challenger_id : dScore > cScore ? duel.challenged_id : 'draw'
  const cfg = await getImpactoPlayConfig()
  const rewards = calcScaledDuelRewards(duel.difficulty, duel.question_count, cfg, 'duels')

  const calcSideReward = (playerId: string | null | undefined, correctCount: number) => {
    if (!playerId) return { xp: 0, coins: 0 }
    const baseXp =
      winnerId === playerId ? rewards.winXP : winnerId === 'draw' ? rewards.drawXP : rewards.loseXP
    const baseCoins =
      winnerId === playerId ? rewards.winCoins : winnerId === 'draw' ? rewards.drawCoins : rewards.loseCoins
    return {
      xp: baseXp + correctCount * rewards.xpPerCorrect,
      coins: baseCoins + correctCount * rewards.coinsPerCorrect,
    }
  }

  const cReward = calcSideReward(duel.challenger_id, cCorrect)
  const dReward = calcSideReward(duel.challenged_id, dCorrect)

  const [cProg, dProg] = await Promise.all([
    awardPlayProgress(duel.challenger_id, {
      xpToAdd: cReward.xp,
      coinsToAdd: cReward.coins,
      correctCount: cCorrect,
      isWin: winnerId === duel.challenger_id,
      duelCompleted: true,
      duelMode: 'challenge',
      applyStreakBonus: true,
    }),
    duel.challenged_id
      ? awardPlayProgress(duel.challenged_id, {
          xpToAdd: dReward.xp,
          coinsToAdd: dReward.coins,
          correctCount: dCorrect,
          isWin: winnerId === duel.challenged_id,
          duelCompleted: true,
          duelMode: 'challenge',
          applyStreakBonus: true,
        })
      : Promise.resolve(null),
  ])

  const myIsChallenger = actorPlayerId === duel.challenger_id
  const myReward = myIsChallenger ? cReward : dReward
  const myProg = myIsChallenger ? cProg : dProg

  return {
    winnerId,
    completedAt: new Date().toISOString(),
    myRewardSummary: {
      xpEarned: myReward.xp,
      coinsEarned: myReward.coins,
      leveledUp: Boolean(myProg?.leveledUp),
      oldLevel: myProg?.oldLevel || 1,
      newLevel: myProg?.newLevel || 1,
      totalXp: myProg?.profile?.xp,
      newlyUnlockedAchievementDetails: myProg?.newlyUnlockedAchievementDetails || [],
    },
  }
}

export async function GET(request: NextRequest, ctx: RouteContext<'/api/impacto-play/duels/[duelId]'>) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const { duelId } = await ctx.params
    const sb = getAdminClient()

    const [{ data: duel }, { data: qs }] = await Promise.all([
      sb.from('play_duels').select('*').eq('id', duelId).maybeSingle(),
      sb.from('play_duel_questions').select('*').eq('duel_id', duelId).order('sort_order', { ascending: true }),
    ])

    if (!duel) {
      return NextResponse.json({ error: 'Duelo não encontrado.' }, { status: 404 })
    }

    const isParticipant = duel.challenger_id === actor.playerId || duel.challenged_id === actor.playerId
    if (!isParticipant && !actor.isStaff) {
      return NextResponse.json({ error: 'Sem permissão para este duelo.' }, { status: 403 })
    }

    const profileIds = [duel.challenger_id, duel.challenged_id].filter(Boolean)
    const { data: profiles } = profileIds.length
      ? await sb.from('play_profiles').select(PROFILE_SELECT).in('player_id', profileIds)
      : { data: [] as any[] }

    const profileMap = new Map((profiles || []).map((p: any) => [p.player_id, p]))
    const challengerProfile =
      profileMap.get(duel.challenger_id) || buildFallbackPlayerProfile(duel.challenger_id, duel.challenger_name)
    const challengedProfile =
      profileMap.get(duel.challenged_id) || buildFallbackPlayerProfile(duel.challenged_id, duel.challenged_name)

    const allQs = qs || []
    const mainLimit = duel.question_count || allQs.length || 5
    const mainQs = allQs.slice(0, mainLimit)
    const reserveRow = allQs[mainLimit] || null
    const isCompleted = duel.status === 'completed'
    const [powerConfig, balanceMap, cfg] = await Promise.all([
      loadMatchPowerConfig(sb, duel, duel.mode || 'challenge'),
      loadDuelBalanceConfigsBatch(sb, [duel]),
      getImpactoPlayConfig(),
    ])
    const balanceConfig = balanceMap.get(String(duel.id))

    return NextResponse.json({
      duel: {
        ...duel,
        powers_enabled: powerConfig.powersEnabled,
        allowed_powers: powerConfig.allowedPowers,
        auto_balance: balanceConfig?.autoBalance ?? true,
        auto_balance_grade: balanceConfig?.autoBalanceGrade ?? null,
      },
      questions: mainQs.map((q: any) => sanitizeDuelQuestion(q, isCompleted)),
      reserveQuestion: isCompleted && reserveRow ? sanitizeDuelQuestion(reserveRow, true) : null,
      hasReserve: Boolean(reserveRow),
      myPlayerId: actor.playerId,
      isReadOnly: actor.isGuardianReadOnly,
      isMirrorSession: Boolean(actor.isMirrorSession),
      challengerProfile,
      challengedProfile,
      timePerQuestion: cfg.rules.defaultTimePerQuestion,
      powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
      rewards: calcScaledDuelRewards(duel.difficulty, mainLimit, cfg, 'duels'),
    })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao carregar duelo.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest, ctx: RouteContext<'/api/impacto-play/duels/[duelId]'>) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível jogar ou recusar duelos pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem jogar duelos.' }, { status: 403 })
  }

  if (actor.isStaff) {
    return NextResponse.json(
      { error: 'Perfis docentes e administrativos não participam de duelos de jogadores.' },
      { status: 403 }
    )
  }

  try {
    const { duelId } = await ctx.params
    const body = await request.json()
    const {
      action = 'submit_turn',
      questionId,
      selectedOptionId,
      timeUsed = 10,
      streakBefore = 0,
      shieldActive = false,
      secondChanceArmed = false,
      burnBonusPct = 0,
      maxBetActive = false,
      lightningReflexActive = false,
      fenixActive = false,
      excludeOptionIds = [],
      powerUsed,
      answers = [],
    } = body as {
      action?: 'answer_question' | 'power_hint' | 'power_eliminate' | 'power_swap' | 'power_trap' | 'submit_turn' | 'decline'
      questionId?: string
      selectedOptionId?: string
      timeUsed?: number
      streakBefore?: number
      shieldActive?: boolean
      secondChanceArmed?: boolean
      burnBonusPct?: number
      maxBetActive?: boolean
      lightningReflexActive?: boolean
      fenixActive?: boolean
      excludeOptionIds?: string[]
      powerUsed?: PlayPowerType
      answers?: Array<{ questionId: string; selectedOptionId: string; timeUsed: number }>
    }

    const sb = getAdminClient()
    const [{ data: duel }, { data: qs }] = await Promise.all([
      sb.from('play_duels').select('*').eq('id', duelId).maybeSingle(),
      sb.from('play_duel_questions').select('*').eq('duel_id', duelId).order('sort_order', { ascending: true }),
      ensurePlayProfileExists(actor),
    ])

    if (!duel) return NextResponse.json({ error: 'Duelo não encontrado.' }, { status: 404 })

    const isChallenger = duel.challenger_id === actor.playerId
    const isChallenged = duel.challenged_id === actor.playerId
    if (!isChallenger && !isChallenged) {
      return NextResponse.json({ error: 'Você não participa deste duelo.' }, { status: 403 })
    }

    if (action === 'decline' && isChallenged && duel.status === 'pending') {
      const { data: declined } = await sb
        .from('play_duels')
        .update({ status: 'declined', completed_at: new Date().toISOString() })
        .eq('id', duelId)
        .select('*')
        .single()
      return NextResponse.json({ duel: declined })
    }

    const myAlreadyDone = isChallenger ? Boolean(duel.challenger_turn_completed) : Boolean(duel.challenged_turn_completed)
    if (duel.status === 'completed' || duel.status === 'declined' || myAlreadyDone) {
      return NextResponse.json({ error: 'Seu turno neste duelo já foi concluído.' }, { status: 400 })
    }

    const allQs = qs || []
    const powerConfig = await loadMatchPowerConfig(sb, duel, duel.mode || 'challenge')

    // Power helpers (no answer reveal)
    if (action === 'power_hint') {
      if (!isPowerAllowedInMatch(powerConfig, 'dica')) {
        return NextResponse.json({ error: 'O poder Dica IA está desativado neste duelo.' }, { status: 403 })
      }
      const q = allQs.find((item: any) => item.id === questionId)
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      return NextResponse.json({
        hint: q.hint || 'Releia o enunciado com atenção e elimine as alternativas improváveis.',
      })
    }

    if (action === 'power_eliminate') {
      if (!isPowerAllowedInMatch(powerConfig, 'eliminate')) {
        return NextResponse.json({ error: 'O poder 50/50 está desativado neste duelo.' }, { status: 403 })
      }
      const q = allQs.find((item: any) => item.id === questionId)
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const wrongs = computeSafeEliminateOptionIds(q.options || [], excludeOptionIds)
      return NextResponse.json({ eliminatedOptionIds: wrongs })
    }

    if (action === 'power_trap') {
      if (!isPowerAllowedInMatch(powerConfig, 'detector_pegadinha')) {
        return NextResponse.json(
          { error: 'O poder Detector de Pegadinha está desativado neste duelo.' },
          { status: 403 }
        )
      }
      const q = allQs.find((item: any) => item.id === questionId)
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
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
      return NextResponse.json(trap)
    }

    if (action === 'power_swap') {
      if (!isPowerAllowedInMatch(powerConfig, 'swap')) {
        return NextResponse.json({ error: 'O poder Trocar está desativado neste duelo.' }, { status: 403 })
      }
      const reserve = allQs[duel.question_count]
      if (!reserve) {
        return NextResponse.json({ error: 'Sem questão reserva disponível neste duelo.' }, { status: 400 })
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

    // Per-question tactical turn answer (with powers, shields, combos, 2nd chance)
    if (action === 'answer_question') {
      const q = allQs.find((item: any) => item.id === questionId)
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })

      const safeMod = sanitizeModifiersByPowerConfig(
        {
          shieldActive,
          secondChanceArmed,
          burnBonusPct,
          maxBetActive,
          lightningReflexActive,
          fenixActive,
          powerUsed,
        },
        powerConfig
      )

      const rawExisting = isChallenger ? duel.challenger_answer_data : duel.challenged_answer_data
      const existingAnswers: PlayAnswerData[] = Array.isArray(rawExisting) ? rawExisting : []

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

      const cfg = await getImpactoPlayConfig()
      const timeMax = Math.max(10, Math.min(60, Number(cfg.rules.defaultTimePerQuestion || 30)))
      const shieldAbsorbed = !isCorrect && !wasSkipped && Boolean(safeMod.shieldActive)
      const restorableFenixStreak = safeMod.fenixActive
        ? computeRestorableFenixStreak(existingAnswers, Number(streakBefore || 0))
        : 0
      const effectiveStreakBefore =
        restorableFenixStreak > Number(streakBefore || 0)
          ? restorableFenixStreak
          : Number(streakBefore || 0)

      const scored = calcQuestionScore({
        isCorrect,
        timeUsed: Math.max(1, Math.min(timeMax, Number(timeUsed || 10))),
        timeMax,
        streakBefore: effectiveStreakBefore,
        shieldAbsorbed,
        wasSkipped,
        burnBonusPct: Number(safeMod.burnBonusPct || 0),
        maxBetActive: Boolean(safeMod.maxBetActive),
        lightningReflexActive: Boolean(safeMod.lightningReflexActive),
      })

      const entry: PlayAnswerData = {
        questionId: q.id,
        selectedOptionId: String(selectedOptionId || 'timeout_skip'),
        isCorrect,
        timeUsed: Number(timeUsed || 10),
        timeMax,
        pointsEarned: scored.points,
        speedBonus: scored.speedBonus,
        streakBonus: scored.streakBonus,
        comboMultiplier: scored.comboMultiplier,
        streakAtAnswer: effectiveStreakBefore,
        powerUsed: safeMod.powerUsed as PlayPowerType | undefined,
        shieldActivated: shieldAbsorbed || undefined,
        energyBurnBonus: (safeMod.burnBonusPct || 0) > 0 ? safeMod.burnBonusPct : undefined,
        maxBetActive: safeMod.maxBetActive || undefined,
        lightningReflexActive: safeMod.lightningReflexActive || undefined,
        fenixRestoredFrom: restorableFenixStreak > 0 ? restorableFenixStreak : undefined,
      }

      const alreadyAnswered = existingAnswers.some(a => a.questionId === q.id)
      const nextAnswers = alreadyAnswered ? existingAnswers : [...existingAnswers, entry]
      const totalCorrect = nextAnswers.filter(a => a.isCorrect).length
      const totalDetailed = nextAnswers.reduce((s, a) => s + (a.pointsEarned || 0), 0)
      const isTurnCompleted = nextAnswers.length >= (duel.question_count || 5)

      const wasAssisted = Boolean(
        shieldAbsorbed ||
          safeMod.powerUsed === 'dica' ||
          safeMod.powerUsed === 'eliminate' ||
          safeMod.powerUsed === 'segunda_chance' ||
          safeMod.powerUsed === 'detector_pegadinha'
      )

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

      const patch: Record<string, any> = isChallenger
        ? {
            challenger_score: totalCorrect,
            challenger_detailed_score: totalDetailed,
            challenger_answer_data: nextAnswers,
          }
        : {
            challenged_score: totalCorrect,
            challenged_detailed_score: totalDetailed,
            challenged_answer_data: nextAnswers,
          }

      let myRewardSummary = null
      let shouldApplyCompletedRewards = false
      let cScore = 0
      let dScore = 0
      let cCorrect = 0
      let dCorrect = 0

      if (isTurnCompleted) {
        if (isChallenger) patch.challenger_turn_completed = true
        else patch.challenged_turn_completed = true

        const cDone = isChallenger ? true : Boolean(duel.challenger_turn_completed)
        const dDone = isChallenged ? true : Boolean(duel.challenged_turn_completed)

        if (cDone && dDone) {
          cScore = isChallenger ? totalDetailed : duel.challenger_detailed_score || 0
          dScore = isChallenged ? totalDetailed : duel.challenged_detailed_score || 0
          cCorrect = isChallenger ? totalCorrect : duel.challenger_score || 0
          dCorrect = isChallenged ? totalCorrect : duel.challenged_score || 0
          const winnerId =
            cScore > dScore ? duel.challenger_id : dScore > cScore ? duel.challenged_id : 'draw'
          patch.status = 'completed'
          patch.winner_id = winnerId
          patch.completed_at = new Date().toISOString()
          shouldApplyCompletedRewards = true
        } else if (duel.status === 'pending') {
          patch.status = 'active'
        }
      }

      const [, { data: updatedDuel }] = await Promise.all([
        historyUpsertPromise,
        sb.from('play_duels').update(patch).eq('id', duelId).select('*').single(),
      ])

      if (shouldApplyCompletedRewards) {
        const completion = await applyCompletedDuelRewards({
          duel,
          cScore,
          dScore,
          cCorrect,
          dCorrect,
          actorPlayerId: actor.playerId,
        })
        myRewardSummary = completion.myRewardSummary
      }

      if (isTurnCompleted && updatedDuel) {
        void notifyDuelTurnOrCompleted({
          duel: updatedDuel,
          completedByPlayerId: actor.playerId,
        })
      }

      return NextResponse.json({
        duel: updatedDuel,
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
        maxBetActive: Boolean(safeMod.maxBetActive),
        maxBetLost: Boolean(safeMod.maxBetActive && !isCorrect),
        lightningReflexActive: Boolean(safeMod.lightningReflexActive),
        fenixRestoredFrom: restorableFenixStreak,
        newStreak: scored.newStreak,
        isTurnCompleted,
        totalCorrect,
        totalDetailed,
        myRewardSummary,
      })
    }

    // Legacy batch submission fallback
    const cfg = await getImpactoPlayConfig()
    const timeMax = Math.max(10, Math.min(60, Number(cfg.rules.defaultTimePerQuestion || 30)))
    let streak = 0
    let correctCount = 0
    let detailedScore = 0
    const gradedData: PlayAnswerData[] = []

    for (const item of answers) {
      const q = allQs.find((qq: any) => qq.id === item.questionId)
      if (!q) continue
      const opt = (q.options || []).find((o: any) => o.id === item.selectedOptionId)
      const isCorrect = Boolean(opt?.isCorrect)
      const scored = calcQuestionScore({
        isCorrect,
        timeUsed: Math.max(1, Math.min(timeMax, Number(item.timeUsed || 10))),
        timeMax,
        streakBefore: streak,
      })
      streak = scored.newStreak
      if (isCorrect) correctCount++
      detailedScore += scored.points

      gradedData.push({
        questionId: q.id,
        selectedOptionId: item.selectedOptionId,
        isCorrect,
        timeUsed: Number(item.timeUsed || 10),
        timeMax,
        pointsEarned: scored.points,
        speedBonus: scored.speedBonus,
        streakBonus: scored.streakBonus,
        comboMultiplier: scored.comboMultiplier,
        streakAtAnswer: streak,
      })

      if (q.bank_question_id) {
        await recordQuestionOutcome(sb, {
          playerId: actor.playerId,
          questionId: q.bank_question_id,
          theme: duel.theme,
          matchId: duel.id,
          wasCorrect: isCorrect,
          timeUsedMs: Math.round(Number(item.timeUsed || 10) * 1000),
        })
      }
    }

    const patch: Record<string, any> = isChallenger
      ? {
          challenger_score: correctCount,
          challenger_detailed_score: detailedScore,
          challenger_answer_data: gradedData,
          challenger_turn_completed: true,
        }
      : {
          challenged_score: correctCount,
          challenged_detailed_score: detailedScore,
          challenged_answer_data: gradedData,
          challenged_turn_completed: true,
        }

    const cDone = isChallenger ? true : Boolean(duel.challenger_turn_completed)
    const dDone = isChallenged ? true : Boolean(duel.challenged_turn_completed)
    let myRewardSummary = null

    if (cDone && dDone) {
      const cScore = isChallenger ? detailedScore : duel.challenger_detailed_score || 0
      const dScore = isChallenged ? detailedScore : duel.challenged_detailed_score || 0
      const cCorrect = isChallenger ? correctCount : duel.challenger_score || 0
      const dCorrect = isChallenged ? correctCount : duel.challenged_score || 0

      const completion = await applyCompletedDuelRewards({
        duel,
        cScore,
        dScore,
        cCorrect,
        dCorrect,
        actorPlayerId: actor.playerId,
      })
      patch.status = 'completed'
      patch.winner_id = completion.winnerId
      patch.completed_at = completion.completedAt
      myRewardSummary = completion.myRewardSummary
    } else if (duel.status === 'pending') {
      patch.status = 'active'
    }

    const { data: updatedDuel } = await sb
      .from('play_duels')
      .update(patch)
      .eq('id', duelId)
      .select('*')
      .single()

    if (updatedDuel) {
      void notifyDuelTurnOrCompleted({
        duel: updatedDuel,
        completedByPlayerId: actor.playerId,
      })
    }

    return NextResponse.json({
      duel: updatedDuel,
      myCorrect: correctCount,
      myPoints: detailedScore,
      myRewardSummary,
    })
  } catch (err: any) {
    console.error('[impacto-play/duels/[duelId] POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao enviar turno.' }, { status: 500 })
  }
}

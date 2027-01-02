import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { awardPlayProgress, ensurePlayProfileExists, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { calcEnergyGain, calcQuestionScore, computeRestorableFenixStreak, MAX_ENERGY } from '@/lib/impacto-play/scoring'
import { calcScaledDuelRewards, capEquippedStickers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { resolveOrRollCrateDrop } from '@/lib/impacto-play/rewardCrateServer'
import { notifyDuelTurnOrCompleted } from '@/lib/impacto-play/pushEngine'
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
  getZeroAbsolutoFreezeSeconds,
  shouldTriggerHorusOnQuestion,
  type PassiveTriggeredEvent,
} from '@/lib/impacto-play/passivePowers'
import {
  grantPirateTreasureUnlock,
  loadMatchPassiveRuntime,
  loadPlayerPassivesBatch,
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
import { loadDuelBalanceConfigsBatch } from '@/lib/impacto-play/roomBalancing'
import { PLAY_POWERS, type PlayAnswerData, type PlayPowerType } from '@/lib/impacto-play/types'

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
  const cfg = await getImpactoPlayConfig({ bypassCache: true })
  const rewards = calcScaledDuelRewards(duel.difficulty, duel.question_count, cfg, 'duels')
  const sb = getAdminClient()
  const sideIds = [duel.challenger_id, duel.challenged_id].filter(Boolean).map(String)
  const [passivesMap, roleRowsRes] = await Promise.all([
    loadPlayerPassivesBatch(sb, sideIds, {
      passivePowersEnabled: cfg.rules.passivePowersEnabled,
      maxActive: cfg.rules.maxActivePassivePowers,
    }),
    sb.from('play_profiles').select('player_id, role').in('player_id', sideIds),
  ])
  const roleByPlayerId = new Map<string, string>(
    (roleRowsRes?.data || []).map((r: any) => [String(r.player_id), String(r.role || 'student')])
  )
  const isSideStaffNoXp = (playerId: string | null | undefined) => {
    if (!playerId) return false
    const role = roleByPlayerId.get(String(playerId)) || 'student'
    return role !== 'student'
  }

  const calcSideReward = (playerId: string | null | undefined, correctCount: number) => {
    if (!playerId) return { xp: 0, coins: 0 }
    const sideNoXp = isSideStaffNoXp(playerId)
    const baseXp =
      winnerId === playerId ? rewards.winXP : winnerId === 'draw' ? rewards.drawXP : rewards.loseXP
    const baseCoins =
      winnerId === playerId ? rewards.winCoins : winnerId === 'draw' ? rewards.drawCoins : rewards.loseCoins
    const rawCoins = baseCoins + correctCount * rewards.coinsPerCorrect
    const sidePassives = passivesMap.get(String(playerId)) || []
    return {
      xp: sideNoXp ? 0 : baseXp + correctCount * rewards.xpPerCorrect,
      coins: applyMidasCoinBonus(rawCoins, sidePassives, cfg.rules.passivePowerEffects).finalCoins,
    }
  }

  const cNoXp = isSideStaffNoXp(duel.challenger_id)
  const dNoXp = isSideStaffNoXp(duel.challenged_id)
  const cReward = calcSideReward(duel.challenger_id, cCorrect)
  const dReward = calcSideReward(duel.challenged_id, dCorrect)

  const totalQCount = Math.max(0, Number(duel.question_count || 0))
  const cAns: PlayAnswerData[] = Array.isArray(duel.challenger_answer_data) ? duel.challenger_answer_data : []
  const dAns: PlayAnswerData[] = Array.isArray(duel.challenged_answer_data) ? duel.challenged_answer_data : []
  const [cProg, dProg] = await Promise.all([
    awardPlayProgress(duel.challenger_id, {
      xpToAdd: cReward.xp,
      coinsToAdd: cReward.coins,
      correctCount: cCorrect,
      isWin: cNoXp ? false : winnerId === duel.challenger_id,
      isPerfectMatch: cNoXp ? false : totalQCount >= 5 && cCorrect >= totalQCount,
      duelCompleted: !cNoXp,
      duelMode: 'challenge',
      applyStreakBonus: !cNoXp,
    }),
    duel.challenged_id
      ? awardPlayProgress(duel.challenged_id, {
          xpToAdd: dReward.xp,
          coinsToAdd: dReward.coins,
          correctCount: dCorrect,
          isWin: dNoXp ? false : winnerId === duel.challenged_id,
          isPerfectMatch: dNoXp ? false : totalQCount >= 5 && dCorrect >= totalQCount,
          duelCompleted: !dNoXp,
          duelMode: 'challenge',
          applyStreakBonus: !dNoXp,
        })
      : Promise.resolve(null),
    cNoXp
      ? Promise.resolve(null)
      : recordQuizMatchStats(sb, {
          playerId: String(duel.challenger_id),
          matchId: String(duel.id),
          mode: 'challenge',
          isWin: winnerId === duel.challenger_id,
          isDraw: winnerId === 'draw',
          isLoss: winnerId !== duel.challenger_id && winnerId !== 'draw',
          xpAwarded: cReward.xp,
          coinsAwarded: cReward.coins,
          correctCount: cCorrect,
          questionsCount: totalQCount || cAns.length || 5,
          detailedScore: cScore,
          powersUsedCount: cAns.filter(a => Boolean(a?.powerUsed)).length,
          playTimeSeconds: Math.round(cAns.reduce((s, a) => s + Math.max(0, Number(a?.timeUsed || 0)), 0)),
        }),
    duel.challenged_id && !dNoXp
      ? recordQuizMatchStats(sb, {
          playerId: String(duel.challenged_id),
          matchId: String(duel.id),
          mode: 'challenge',
          isWin: winnerId === duel.challenged_id,
          isDraw: winnerId === 'draw',
          isLoss: winnerId !== duel.challenged_id && winnerId !== 'draw',
          xpAwarded: dReward.xp,
          coinsAwarded: dReward.coins,
          correctCount: dCorrect,
          questionsCount: totalQCount || dAns.length || 5,
          detailedScore: dScore,
          powersUsedCount: dAns.filter(a => Boolean(a?.powerUsed)).length,
          playTimeSeconds: Math.round(dAns.reduce((s, a) => s + Math.max(0, Number(a?.timeUsed || 0)), 0)),
        })
      : Promise.resolve(),
  ])

  const myIsChallenger = actorPlayerId === duel.challenger_id
  const myIsStaffNoXp = myIsChallenger ? cNoXp : dNoXp
  const myReward = myIsChallenger ? cReward : dReward
  const myProg = myIsChallenger ? cProg : dProg
  const myCorrect = myIsChallenger ? cCorrect : dCorrect
  const myDetailed = myIsChallenger ? cScore : dScore
  const myOutcome =
    winnerId === actorPlayerId ? 'victory' : winnerId === 'draw' ? 'draw' : 'defeat'

  const crateDrop = await resolveOrRollCrateDrop({
    sb,
    playerId: actorPlayerId,
    source: 'duel',
    matchId: String(duel.id),
    chancePct: cfg.rewardCrateChancePct,
    evaluationInput: {
      source: 'duel',
      outcome: myOutcome,
      correctCount: myCorrect,
      totalQuestions: Math.max(1, Number(duel.question_count || 5)),
      detailedScore: myDetailed,
      playerLevel: Number(myProg?.profile?.level || 1),
      difficulty: String(duel.difficulty || 'medium'),
      rank: myOutcome === 'defeat' ? 2 : 1,
      totalParticipants: 2,
    },
  })

  return {
    winnerId,
    completedAt: new Date().toISOString(),
    myRewardSummary: {
      xpEarned: myIsStaffNoXp ? 0 : myReward.xp,
      coinsEarned: myReward.coins,
      isStaffNoXp: myIsStaffNoXp,
      leveledUp: myIsStaffNoXp ? false : Boolean(myProg?.leveledUp),
      oldLevel: myProg?.oldLevel || 1,
      newLevel: myProg?.newLevel || 1,
      totalXp: myProg?.profile?.xp,
      newlyUnlockedAchievementDetails: myIsStaffNoXp ? [] : myProg?.newlyUnlockedAchievementDetails || [],
      crateEligible: crateDrop.eligible,
      crateChancePct: crateDrop.chancePct,
      crateTier: crateDrop.tier ?? null,
      crateTierWeights: crateDrop.tierWeights ?? null,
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
    const [powerConfig, balanceMap, cfg, passivesMap, myPassiveRuntime, myTimeBombState] = await Promise.all([
      loadMatchPowerConfig(sb, duel, duel.mode || 'challenge'),
      loadDuelBalanceConfigsBatch(sb, [duel]),
      getImpactoPlayConfig({ bypassCache: isCompleted }),
      loadPlayerPassivesBatch(sb, profileIds),
      isParticipant && !actor.isGuardianReadOnly && !actor.isMirrorSession
        ? loadMatchPassiveRuntime(sb, { matchId: duel.id, playerId: actor.playerId, mode: duel.mode || 'challenge' })
        : Promise.resolve({ activePassives: [], state: null }),
      isParticipant && !actor.isGuardianReadOnly && !actor.isMirrorSession
        ? loadTimeBombRuntime(sb, duel.id, actor.playerId)
        : Promise.resolve(null),
    ])
    const balanceConfig = balanceMap.get(String(duel.id))
    const activePassivesForClock = myPassiveRuntime.activePassives || []
    const effectiveTimePerQuestion = getCronosTimePerQuestion(
      cfg.rules.defaultTimePerQuestion,
      activePassivesForClock,
      cfg.rules.passivePowerEffects
    )
    const zeroAbsolutoSeconds = getZeroAbsolutoFreezeSeconds(
      activePassivesForClock,
      cfg.rules.passivePowerEffects
    )
    const normalizedTimeBombState = myTimeBombState
      ? normalizeTimeBombState(myTimeBombState, cfg.rules.powerEffects)
      : null

    const duelCrateDrop =
      isCompleted &&
      isParticipant &&
      !actor.isGuardianReadOnly &&
      !actor.isMirrorSession &&
      duel.mode !== 'solo'
        ? await (() => {
            const amChallenger = duel.challenger_id === actor.playerId
            const myCorrect = Number(amChallenger ? duel.challenger_score || 0 : duel.challenged_score || 0)
            const myDetailed = Number(
              amChallenger ? duel.challenger_detailed_score || 0 : duel.challenged_detailed_score || 0
            )
            const myOutcome =
              duel.winner_id === actor.playerId
                ? 'victory'
                : duel.winner_id === 'draw'
                  ? 'draw'
                  : 'defeat'
            const myProf = amChallenger ? challengerProfile : challengedProfile
            return resolveOrRollCrateDrop({
              sb,
              playerId: actor.playerId,
              source: 'duel',
              matchId: String(duel.id),
              chancePct: cfg.rewardCrateChancePct,
              evaluationInput: {
                source: 'duel',
                outcome: myOutcome,
                correctCount: myCorrect,
                totalQuestions: Math.max(1, Number(duel.question_count || 5)),
                detailedScore: myDetailed,
                playerLevel: Number(myProf?.level || 1),
                difficulty: String(duel.difficulty || 'medium'),
                rank: myOutcome === 'defeat' ? 2 : 1,
                totalParticipants: 2,
              },
            })
          })()
        : null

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
      isStaffNoXp: Boolean(actor.isStaff),
      challengerProfile: {
        ...challengerProfile,
        equipped_sticker_urls: capEquippedStickers(
          challengerProfile.equipped_sticker_urls,
          cfg.rules.maxEquippedStickers
        ),
        equipped_passive_powers: passivesMap.get(String(duel.challenger_id)) || [],
      },
      challengedProfile: {
        ...challengedProfile,
        equipped_sticker_urls: capEquippedStickers(
          challengedProfile.equipped_sticker_urls,
          cfg.rules.maxEquippedStickers
        ),
        equipped_passive_powers: passivesMap.get(String(duel.challenged_id)) || [],
      },
      activePassives: activePassivesForClock,
      passiveState: myPassiveRuntime.state,
      timeBombState: normalizedTimeBombState,
      timePerQuestion: effectiveTimePerQuestion,
      baseTimePerQuestion: cfg.rules.defaultTimePerQuestion,
      zeroAbsolutoSeconds,
      maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
      powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
      passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      powerCosts: cfg.rules.powerCosts,
      powerEffects: cfg.rules.powerEffects,
      passivePowerEffects: cfg.rules.passivePowerEffects,
      rewards: calcScaledDuelRewards(duel.difficulty, mainLimit, cfg, 'duels'),
      crateEligible: duelCrateDrop?.eligible ?? false,
      crateChancePct: duelCrateDrop?.chancePct ?? cfg.rewardCrateChancePct,
      crateTier: duelCrateDrop?.tier ?? null,
      crateTierWeights: duelCrateDrop?.tierWeights ?? null,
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

  try {
    const { duelId } = await ctx.params
    const body = await request.json()
    const {
      action = 'submit_turn',
      powerId,
      questionId,
      questionNumber = 1,
      selectedOptionId,
      selectedOptionIds = [],
      timeUsed = 10,
      streakBefore = 0,
      energyBefore = 1,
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
      answers = [],
    } = body as {
      action?:
        | 'answer_question'
        | 'power_activate'
        | 'power_hint'
        | 'power_eliminate'
        | 'power_swap'
        | 'power_trap'
        | 'passive_horus'
        | 'submit_turn'
        | 'decline'
      powerId?: PlayPowerType
      questionId?: string
      questionNumber?: number
      selectedOptionId?: string
      selectedOptionIds?: string[]
      timeUsed?: number
      streakBefore?: number
      energyBefore?: number
      shieldActive?: boolean
      secondChanceArmed?: boolean
      turboActive?: boolean
      burnBonusPct?: number
      maxBetActive?: boolean
      doubleChoiceActive?: boolean
      lightningReflexActive?: boolean
      fenixActive?: boolean
      excludeOptionIds?: string[]
      powerUsed?: PlayPowerType
      answers?: Array<{ questionId: string; selectedOptionId: string; timeUsed: number }>
    }

    const sb = getAdminClient()
    const [{ data: duel }, { data: qs }, cfg] = await Promise.all([
      sb.from('play_duels').select('*').eq('id', duelId).maybeSingle(),
      sb.from('play_duel_questions').select('*').eq('duel_id', duelId).order('sort_order', { ascending: true }),
      getImpactoPlayConfig(),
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
    const [passiveRuntime, initialTimeBombState] = await Promise.all([
      loadMatchPassiveRuntime(sb, {
        matchId: duelId,
        playerId: actor.playerId,
        mode: duel.mode || 'challenge',
      }),
      loadTimeBombRuntime(sb, duelId, actor.playerId),
    ])
    const { activePassives } = passiveRuntime
    let passiveState = passiveRuntime.state
    let timeBombState = normalizeTimeBombState(initialTimeBombState, cfg.rules.powerEffects)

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
      const q = allQs.find((item: any) => item.id === questionId)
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
        return NextResponse.json({ error: 'Este poder está desativado neste duelo.' }, { status: 403 })
      }
      const slotCheck = await ensurePowerSlotAvailable(pid)
      if (!slotCheck.ok) {
        return NextResponse.json({ error: slotCheck.error }, { status: 400 })
      }
      if (pid === 'bomba_relogio') {
        const currentMyAns: PlayAnswerData[] = Array.isArray(
          isChallenger ? duel.challenger_answer_data : duel.challenged_answer_data
        )
          ? (isChallenger ? duel.challenger_answer_data : duel.challenged_answer_data)
          : []
        const remainingQuestions = Math.max(0, Number(duel.question_count || allQs.length || 5) - currentMyAns.length)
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

    // Power helpers (no answer reveal)
    if (action === 'power_hint') {
      if (!isPowerAllowedInMatch(powerConfig, 'dica')) {
        return NextResponse.json({ error: 'O poder Dica IA está desativado neste duelo.' }, { status: 403 })
      }
      const q = allQs.find((item: any) => item.id === questionId)
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const slotCheck = await ensurePowerSlotAvailable('dica')
      if (!slotCheck.ok) {
        return NextResponse.json({ error: slotCheck.error }, { status: 400 })
      }
      const actRes = await recordPowerUseInPassives('dica')
      return NextResponse.json({
        hint: q.hint || 'Releia o enunciado com atenção e elimine as alternativas improváveis.',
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
        return NextResponse.json({ error: 'O poder 50/50 está desativado neste duelo.' }, { status: 403 })
      }
      const q = allQs.find((item: any) => item.id === questionId)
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
          { error: 'O poder Detector de Pegadinha está desativado neste duelo.' },
          { status: 403 }
        )
      }
      const q = allQs.find((item: any) => item.id === questionId)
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
        return NextResponse.json({ error: 'O poder Trocar está desativado neste duelo.' }, { status: 403 })
      }
      const reserve = allQs[duel.question_count]
      if (!reserve) {
        return NextResponse.json({ error: 'Sem questão reserva disponível neste duelo.' }, { status: 400 })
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

    // Per-question tactical turn answer (with powers, shields, combos, 2nd chance)
    if (action === 'answer_question') {
      const q = allQs.find((item: any) => item.id === questionId)
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })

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

      const rawExisting = isChallenger ? duel.challenger_answer_data : duel.challenged_answer_data
      const existingAnswers: PlayAnswerData[] = Array.isArray(rawExisting) ? rawExisting : []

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

      const timeMax = getCronosTimePerQuestion(
        Math.max(10, Math.min(60, Number(cfg.rules.defaultTimePerQuestion || 30))),
        activePassives,
        cfg.rules.passivePowerEffects
      )
      const shieldAbsorbed = !isCorrect && !wasSkipped && Boolean(safeMod.shieldActive)
      const restorableFenixStreak = safeMod.fenixActive
        ? computeRestorableFenixStreak(existingAnswers, Number(streakBefore || 0))
        : 0
      const effectiveStreakBefore =
        restorableFenixStreak > Number(streakBefore || 0)
          ? restorableFenixStreak
          : Number(streakBefore || 0)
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
            totalQuestions: Number(duel.question_count || 5),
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
      const isTurnCompleted = nextAnswers.length >= (duel.question_count || 5)

      const wasAssisted = Boolean(
        shieldAbsorbed ||
          safeMod.doubleChoiceActive ||
          safeMod.powerUsed === 'dica' ||
          safeMod.powerUsed === 'eliminate' ||
          safeMod.powerUsed === 'segunda_chance' ||
          safeMod.powerUsed === 'detector_pegadinha' ||
          safeMod.powerUsed === 'dupla_escolha'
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

      const [, { data: updatedDuel }, balanceMap] = await Promise.all([
        historyUpsertPromise,
        sb.from('play_duels').update(patch).eq('id', duelId).select('*').single(),
        loadDuelBalanceConfigsBatch(sb, [duel]),
      ])
      const balanceConfig = balanceMap.get(String(duel.id))

      if (!alreadyAnswered && passiveEval.pirateCrateUnlocked) {
        await grantPirateTreasureUnlock(sb, actor.playerId, `match:${duelId}`)
      }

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
        duel: updatedDuel
          ? {
              ...updatedDuel,
              powers_enabled: powerConfig.powersEnabled,
              allowed_powers: powerConfig.allowedPowers,
              auto_balance: balanceConfig?.autoBalance ?? true,
              auto_balance_grade: balanceConfig?.autoBalanceGrade ?? null,
            }
          : updatedDuel,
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
        isTurnCompleted,
        totalCorrect,
        totalDetailed,
        myRewardSummary,
      })
    }

    // Legacy batch submission fallback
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
      duel: updatedDuel
        ? {
            ...updatedDuel,
            powers_enabled: powerConfig.powersEnabled,
            allowed_powers: powerConfig.allowedPowers,
          }
        : updatedDuel,
      myCorrect: correctCount,
      myPoints: detailedScore,
      myRewardSummary,
    })
  } catch (err: any) {
    console.error('[impacto-play/duels/[duelId] POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao enviar turno.' }, { status: 500 })
  }
}

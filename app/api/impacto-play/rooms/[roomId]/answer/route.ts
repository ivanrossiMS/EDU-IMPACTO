import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { calcEnergyGain, calcQuestionScore, computeRestorableFenixStreak, MAX_ENERGY } from '@/lib/impacto-play/scoring'
import { sanitizeQuestionForClient } from '@/lib/impacto-play/questionEngine'
import { recordQuestionOutcome } from '@/lib/impacto-play/historyRecorder'
import { computeSafeEliminateOptionIds } from '@/lib/impacto-play/simuladosImporter'
import { detectQuestionTrap } from '@/lib/impacto-play/trapDetector'
import {
  assertMatchPowerSlotAvailable,
  isPowerAllowedInMatch,
  loadMatchPowerConfig,
  recordMatchPowerSlotUsed,
  sanitizeModifiersByPowerConfig,
} from '@/lib/impacto-play/powerConfig'
import {
  applyPowerActivationToPassiveState,
  evaluateAnswerPassives,
  evaluateWrongAnswerRetryPassives,
  getCronosExtraMs,
  getCronosTimePerQuestion,
  getEffectiveActivePowerCost,
  getZeroAbsolutoFreezeSeconds,
  isPassiveAllowedInMode,
  shouldTriggerHorusOnQuestion,
  type PassiveMatchRuntimeState,
  type PassivePowerId,
  type PassiveTriggeredEvent,
} from '@/lib/impacto-play/passivePowers'
import type { PassivePowerEffectsConfig, PlayPowerEffectsConfig } from '@/lib/impacto-play/powerEffects'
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
import { finalizeLiveRoomRewards } from '@/lib/impacto-play/liveRoomRewards'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  DEFAULT_PASSIVE_ANIMATION_MS,
  DEFAULT_POWER_ANIMATION_MS,
  MAX_PASSIVE_ANIMATION_MS,
  MAX_POWER_ANIMATION_MS,
  MIN_PASSIVE_ANIMATION_MS,
  MIN_POWER_ANIMATION_MS,
} from '@/lib/impacto-play/playConfig'
import { isRoomQuestionTimeExpiredServer } from '@/lib/impacto-play/roomTiming'
import { PLAY_POWERS, type PlayAnswerData, type PlayPowerType } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

function clampPowerAnimMs(value?: number | null): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return DEFAULT_POWER_ANIMATION_MS
  return Math.min(MAX_POWER_ANIMATION_MS, Math.max(MIN_POWER_ANIMATION_MS, Math.round(num)))
}

function clampPassiveAnimMs(value?: number | null): number {
  const num = Number(value)
  if (!Number.isFinite(num)) return DEFAULT_PASSIVE_ANIMATION_MS
  return Math.min(MAX_PASSIVE_ANIMATION_MS, Math.max(MIN_PASSIVE_ANIMATION_MS, Math.round(num)))
}

async function recordRoomPowerAnimationPause(params: {
  sb: any
  roomId: string
  playerId: string
  questionIndex: number
  questionStartedAt?: string | null
  pauseMs: number
}) {
  const pauseMs = Math.max(0, Math.round(params.pauseMs))
  if (pauseMs <= 0) return
  try {
    await params.sb.from('play_ai_logs').insert({
      feature: 'room_power_anim_pause',
      model: String(params.roomId),
      response_ms: Number(params.questionIndex || 0),
      success: true,
      error_msg: JSON.stringify({
        qStart: String(params.questionStartedAt || ''),
        ms: pauseMs,
      }),
      player_id: params.playerId,
    })
  } catch (err) {
    console.warn('[impacto-play] recordRoomPowerAnimationPause warning:', err)
  }
}

async function assertRoomQuestionAcceptsInput(params: {
  sb: any
  room: any
  player: any
  powerConfig: ReturnType<typeof loadMatchPowerConfig> extends Promise<infer T> ? T : never
  activePassives?: PassivePowerId[]
  passiveAnimationDurationMs?: number
  powerEffects?: Partial<PlayPowerEffectsConfig>
  passivePowerEffects?: Partial<PassivePowerEffectsConfig>
  skipElapsedCheck?: boolean
}): Promise<{ ok: true } | { ok: false; status: number; error: string; timedOut?: boolean }> {
  const {
    sb,
    room,
    player,
    powerConfig,
    activePassives = [],
    passiveAnimationDurationMs,
    powerEffects,
    passivePowerEffects,
    skipElapsedCheck = false,
  } = params

  if (room.mode === 'classroom' && room.status !== 'question_open') {
    return { ok: false, status: 400, error: 'O tempo desta pergunta já fechou.', timedOut: true }
  }
  if (room.mode !== 'classroom' && room.status !== 'playing') {
    return { ok: false, status: 400, error: 'Esta partida não está mais em andamento.', timedOut: true }
  }
  if (player.has_answered_current) {
    return { ok: false, status: 400, error: 'Você já respondeu esta questão.' }
  }

  if (!skipElapsedCheck && room.question_started_at) {
    const qIndex = Number(room.current_question || 0)
    const qStartedAtStr = String(room.question_started_at || '')

    const [{ data: freezeRows }, { data: animPauseRows }] = await Promise.all([
      isPowerAllowedInMatch(powerConfig, 'freeze')
        ? sb
            .from('play_ai_logs')
            .select('id')
            .eq('feature', 'room_freeze_power')
            .eq('model', String(room.id))
            .eq('player_id', player.player_id)
            .eq('response_ms', qIndex)
            .eq('error_msg', qStartedAtStr)
            .limit(1)
        : Promise.resolve({ data: [] }),
      sb
        .from('play_ai_logs')
        .select('error_msg')
        .eq('feature', 'room_power_anim_pause')
        .eq('model', String(room.id))
        .eq('player_id', player.player_id)
        .eq('response_ms', qIndex),
    ])

    const freezeUsed = Boolean(freezeRows && freezeRows.length > 0)
    let recordedAnimPausedMs = 0
    for (const row of animPauseRows || []) {
      try {
        const parsed = JSON.parse(String(row?.error_msg || '{}'))
        if (parsed?.qStart === qStartedAtStr && Number.isFinite(Number(parsed?.ms))) {
          recordedAnimPausedMs += Math.max(0, Number(parsed.ms))
        }
      } catch {
        // Ignore malformed legacy rows
      }
    }

    const introPassivesOnQ1 =
      !isPassiveAllowedInMode(room.mode) || qIndex !== 0
        ? 0
        : (['cronos', 'zero_absoluto', 'midas', 'aquiles'] as PassivePowerId[]).filter(pid =>
            activePassives.includes(pid)
          ).length
    const introPassiveAnimMs = introPassivesOnQ1 * clampPassiveAnimMs(passiveAnimationDurationMs)

    const passiveExtraMs = isPassiveAllowedInMode(room.mode)
      ? getCronosExtraMs(room.time_per_question, activePassives, passivePowerEffects) +
        getZeroAbsolutoFreezeSeconds(activePassives, passivePowerEffects) * 1000
      : 0

    const freezeExtraMs =
      typeof powerEffects?.freezeSeconds === 'number' && Number.isFinite(powerEffects.freezeSeconds)
        ? Math.max(0, Math.round(powerEffects.freezeSeconds) * 2 * 1000)
        : undefined

    if (
      isRoomQuestionTimeExpiredServer({
        questionStartedAt: room.question_started_at,
        timePerQuestion: room.time_per_question,
        freezeUsed,
        freezeExtraMs,
        passiveExtraMs,
        powerAnimationPausedMs: recordedAnimPausedMs + introPassiveAnimMs,
      })
    ) {
      return {
        ok: false,
        status: 400,
        error: 'O tempo desta pergunta já esgotou.',
        timedOut: true,
      }
    }
  }

  return { ok: true }
}

async function consumeRoomPowerEnergyWithPassives(params: {
  sb: any
  roomId: string
  player: any
  powerId: PlayPowerType
  activePassives: PassivePowerId[]
  passiveState: PassiveMatchRuntimeState
  allowedActivePowers: PlayPowerType[]
  maxPowersPerMatch: number
  powerCosts?: Partial<Record<PlayPowerType, number>>
  passivePowerEffects?: Partial<PassivePowerEffectsConfig>
  questionIndex?: number
  questionStartedAt?: string | null
  powerAnimationDurationMs?: number
  passiveAnimationDurationMs?: number
}) {
  const {
    sb,
    roomId,
    player,
    powerId,
    activePassives,
    passiveState,
    allowedActivePowers,
    maxPowersPerMatch,
    powerCosts,
    passivePowerEffects,
    questionIndex = 0,
    questionStartedAt = '',
    powerAnimationDurationMs,
    passiveAnimationDurationMs,
  } = params
  const pricing = getEffectiveActivePowerCost({
    powerId,
    state: passiveState,
    powerCosts,
    passiveEffects: passivePowerEffects,
  })
  const slotCheck = await assertMatchPowerSlotAvailable(sb, {
    matchId: roomId,
    playerId: player.player_id,
    powerId,
    isFreeGrant: pricing.source === 'free_grant',
    maxPowersPerMatch,
  })
  if (!slotCheck.ok) {
    return { ok: false as const, error: slotCheck.error, currentEnergy: Number(player.energy || 0), cost: pricing.cost }
  }
  const currentEnergy = Number(player.energy || 0)
  if (currentEnergy < pricing.cost) {
    return { ok: false as const, error: undefined, currentEnergy, cost: pricing.cost }
  }
  const remainingEnergy = currentEnergy - pricing.cost
  const actRes = applyPowerActivationToPassiveState({
    state: passiveState,
    powerId,
    activePassives,
    allowedActivePowers,
    powerCosts,
    passiveEffects: passivePowerEffects,
  })
  const totalAnimPauseMs =
    clampPowerAnimMs(powerAnimationDurationMs) +
    actRes.triggeredEvents.length * clampPassiveAnimMs(passiveAnimationDurationMs)
  await Promise.all([
    pricing.cost > 0
      ? sb.from('play_live_players').update({ energy: remainingEnergy }).eq('id', player.id)
      : Promise.resolve(null),
    saveMatchPassiveRuntime(sb, {
      matchId: roomId,
      playerId: player.player_id,
      activePassives,
      state: actRes.nextState,
    }),
    recordMatchPowerSlotUsed(sb, {
      matchId: roomId,
      playerId: player.player_id,
      powerId,
      consumesNormalSlot: actRes.consumesNormalSlot,
    }),
    recordRoomPowerAnimationPause({
      sb,
      roomId,
      playerId: player.player_id,
      questionIndex,
      questionStartedAt,
      pauseMs: totalAnimPauseMs,
    }),
  ])
  return {
    ok: true as const,
    remainingEnergy,
    cost: pricing.cost,
    consumesNormalSlot: actRes.consumesNormalSlot,
    passiveState: actRes.nextState,
    merlinTriggeredPower: actRes.merlinTriggeredPower,
    passiveEvents: actRes.triggeredEvents,
  }
}

export async function POST(request: NextRequest, ctx: RouteContext<'/api/impacto-play/rooms/[roomId]/answer'>) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível responder partidas pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem responder partidas.' }, { status: 403 })
  }

  if (actor.isStaff) {
    return NextResponse.json({ error: 'Docentes e administradores não participam como jogadores.' }, { status: 403 })
  }

  try {
    const { roomId } = await ctx.params
    const body = await request.json()
    const {
      action = 'answer', // 'answer' | 'power_activate' | 'power_hint' | 'power_eliminate' | 'power_swap' | 'power_trap'
      powerId,
      questionId,
      selectedOptionId,
      selectedOptionIds = [],
      timeUsed = 10,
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

    const sb = getAdminClient()
    const [{ data: room }, { data: player }, { data: allQs }, cfg] = await Promise.all([
      sb.from('play_live_rooms').select('*').eq('id', roomId).maybeSingle(),
      sb
        .from('play_live_players')
        .select('*')
        .eq('room_id', roomId)
        .eq('player_id', actor.playerId)
        .maybeSingle(),
      sb.from('play_live_questions').select('*').eq('room_id', roomId).order('sort_order', { ascending: true }),
      getImpactoPlayConfig(),
    ])

    if (!room || !player) {
      return NextResponse.json({ error: 'Jogador ou sala não encontrada.' }, { status: 404 })
    }

    const qs = allQs || []
    const q = qs.find((item: any) => item.id === questionId)
    const powerConfig = await loadMatchPowerConfig(sb, room, room.mode)
    const [passiveRuntime, initialTimeBombState] = await Promise.all([
      loadMatchPassiveRuntime(sb, {
        matchId: roomId,
        playerId: actor.playerId,
        mode: room.mode,
      }),
      loadTimeBombRuntime(sb, roomId, actor.playerId),
    ])
    const activePassives = isPassiveAllowedInMode(room.mode) ? passiveRuntime.activePassives : []
    let passiveState = passiveRuntime.state
    let timeBombState = normalizeTimeBombState(initialTimeBombState, cfg.rules.powerEffects)

    if (action === 'passive_horus') {
      if (!isPassiveAllowedInMode(room.mode)) {
        return NextResponse.json({ eliminatedOptionId: null, triggered: false })
      }
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      const gate = await assertRoomQuestionAcceptsInput({
        sb,
        room,
        player,
        powerConfig,
        activePassives,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
        powerEffects: cfg.rules.powerEffects,
        passivePowerEffects: cfg.rules.passivePowerEffects,
      })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      const qNum = Number(room.current_question || 0) + 1
      if (
        !shouldTriggerHorusOnQuestion(qNum, activePassives, cfg.rules.passivePowerEffects) ||
        passiveState.horusEliminatedQuestionIds.includes(q.id)
      ) {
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
      await Promise.all([
        saveMatchPassiveRuntime(sb, {
          matchId: roomId,
          playerId: actor.playerId,
          activePassives,
          state: passiveState,
        }),
        recordRoomPowerAnimationPause({
          sb,
          roomId,
          playerId: actor.playerId,
          questionIndex: Number(room.current_question || 0),
          questionStartedAt: room.question_started_at,
          pauseMs: clampPassiveAnimMs(cfg.rules.passiveAnimationDurationMs),
        }),
      ])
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
        return NextResponse.json({ error: 'Este poder foi desativado pelo criador desta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({
        sb,
        room,
        player,
        powerConfig,
        activePassives,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
        powerEffects: cfg.rules.powerEffects,
        passivePowerEffects: cfg.rules.passivePowerEffects,
      })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      if (pid === 'fenix') {
        const existingAnswers: PlayAnswerData[] = Array.isArray(player.answer_data) ? player.answer_data : []
        const restorable = computeRestorableFenixStreak(existingAnswers, player.streak || 0)
        if (restorable < 2) {
          return NextResponse.json(
            { error: 'Fênix disponível apenas após perder um combo de 2 ou mais acertos.' },
            { status: 400 }
          )
        }
      }
      let pendingTimeBombState: typeof timeBombState | null = null
      if (pid === 'bomba_relogio') {
        const remainingQuestions = Math.max(
          0,
          Number(room.total_questions || qs.length || 0) - Number(room.current_question || 0)
        )
        const actBomb = activateTimeBomb({
          state: timeBombState,
          remainingQuestions,
          bombaRelogioTarget: cfg.rules.powerEffects.bombaRelogioTarget,
          bombaRelogioPoints: cfg.rules.powerEffects.bombaRelogioPoints,
        })
        if (!actBomb.ok) {
          return NextResponse.json({ error: actBomb.error }, { status: 400 })
        }
        pendingTimeBombState = actBomb.nextState
      }
      const spent = await consumeRoomPowerEnergyWithPassives({
        sb,
        roomId,
        player,
        powerId: pid,
        activePassives,
        passiveState,
        allowedActivePowers: powerConfig.allowedPowers,
        maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
        powerCosts: cfg.rules.powerCosts,
        passivePowerEffects: cfg.rules.passivePowerEffects,
        questionIndex: Number(room.current_question || 0),
        questionStartedAt: room.question_started_at,
        powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      })
      if (!spent.ok) {
        return NextResponse.json(
          { error: spent.error || `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      if (pendingTimeBombState) {
        timeBombState = pendingTimeBombState
        await saveTimeBombRuntime(sb, roomId, actor.playerId, timeBombState)
      }
      if (pid === 'freeze') {
        await sb.from('play_ai_logs').insert({
          feature: 'room_freeze_power',
          model: String(roomId),
          response_ms: Number(room.current_question || 0),
          success: true,
          error_msg: String(room.question_started_at || ''),
          player_id: actor.playerId,
        })
      }
      return NextResponse.json({
        ok: true,
        powerId: pid,
        remainingEnergy: spent.remainingEnergy,
        consumesNormalSlot: spent.consumesNormalSlot,
        merlinTriggeredPower: spent.merlinTriggeredPower,
        passiveEvents: spent.passiveEvents,
        passiveState: spent.passiveState,
        timeBombState,
      })
    }

    if (action === 'power_hint') {
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      if (!isPowerAllowedInMatch(powerConfig, 'dica')) {
        return NextResponse.json({ error: 'O poder Dica IA está desativado nesta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({
        sb,
        room,
        player,
        powerConfig,
        activePassives,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
        powerEffects: cfg.rules.powerEffects,
        passivePowerEffects: cfg.rules.passivePowerEffects,
      })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      const spent = await consumeRoomPowerEnergyWithPassives({
        sb,
        roomId,
        player,
        powerId: 'dica',
        activePassives,
        passiveState,
        allowedActivePowers: powerConfig.allowedPowers,
        maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
        powerCosts: cfg.rules.powerCosts,
        passivePowerEffects: cfg.rules.passivePowerEffects,
        questionIndex: Number(room.current_question || 0),
        questionStartedAt: room.question_started_at,
        powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      })
      if (!spent.ok) {
        return NextResponse.json(
          { error: spent.error || `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      return NextResponse.json({
        hint: q.hint || 'Releia os detalhes do enunciado com atenção.',
        remainingEnergy: spent.remainingEnergy,
        consumesNormalSlot: spent.consumesNormalSlot,
        merlinTriggeredPower: spent.merlinTriggeredPower,
        passiveEvents: spent.passiveEvents,
        passiveState: spent.passiveState,
      })
    }

    if (action === 'power_eliminate') {
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      if (!isPowerAllowedInMatch(powerConfig, 'eliminate')) {
        return NextResponse.json({ error: 'O poder 50/50 está desativado nesta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({
        sb,
        room,
        player,
        powerConfig,
        activePassives,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
        powerEffects: cfg.rules.powerEffects,
        passivePowerEffects: cfg.rules.passivePowerEffects,
      })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      const spent = await consumeRoomPowerEnergyWithPassives({
        sb,
        roomId,
        player,
        powerId: 'eliminate',
        activePassives,
        passiveState,
        allowedActivePowers: powerConfig.allowedPowers,
        maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
        powerCosts: cfg.rules.powerCosts,
        passivePowerEffects: cfg.rules.passivePowerEffects,
        questionIndex: Number(room.current_question || 0),
        questionStartedAt: room.question_started_at,
        powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      })
      if (!spent.ok) {
        return NextResponse.json(
          { error: spent.error || `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      const wrongs = computeSafeEliminateOptionIds(
        q.options || [],
        excludeOptionIds,
        cfg.rules.powerEffects.eliminateCount
      )
      return NextResponse.json({
        eliminatedOptionIds: wrongs,
        remainingEnergy: spent.remainingEnergy,
        consumesNormalSlot: spent.consumesNormalSlot,
        merlinTriggeredPower: spent.merlinTriggeredPower,
        passiveEvents: spent.passiveEvents,
        passiveState: spent.passiveState,
      })
    }

    if (action === 'power_trap') {
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      if (!isPowerAllowedInMatch(powerConfig, 'detector_pegadinha')) {
        return NextResponse.json(
          { error: 'O poder Detector de Pegadinha está desativado nesta sala.' },
          { status: 403 }
        )
      }
      const gate = await assertRoomQuestionAcceptsInput({
        sb,
        room,
        player,
        powerConfig,
        activePassives,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
        powerEffects: cfg.rules.powerEffects,
        passivePowerEffects: cfg.rules.passivePowerEffects,
      })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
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
      const spent = await consumeRoomPowerEnergyWithPassives({
        sb,
        roomId,
        player,
        powerId: 'detector_pegadinha',
        activePassives,
        passiveState,
        allowedActivePowers: powerConfig.allowedPowers,
        maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
        powerCosts: cfg.rules.powerCosts,
        passivePowerEffects: cfg.rules.passivePowerEffects,
        questionIndex: Number(room.current_question || 0),
        questionStartedAt: room.question_started_at,
        powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      })
      if (!spent.ok) {
        return NextResponse.json(
          { error: spent.error || `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      return NextResponse.json({
        ...trap,
        remainingEnergy: spent.remainingEnergy,
        consumesNormalSlot: spent.consumesNormalSlot,
        merlinTriggeredPower: spent.merlinTriggeredPower,
        passiveEvents: spent.passiveEvents,
        passiveState: spent.passiveState,
      })
    }

    if (action === 'power_swap') {
      if (!isPowerAllowedInMatch(powerConfig, 'swap')) {
        return NextResponse.json({ error: 'O poder Trocar está desativado nesta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({
        sb,
        room,
        player,
        powerConfig,
        activePassives,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
        powerEffects: cfg.rules.powerEffects,
        passivePowerEffects: cfg.rules.passivePowerEffects,
      })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      const reserve = qs[room.total_questions]
      if (!reserve) {
        return NextResponse.json({ error: 'Sem questão reserva disponível.' }, { status: 400 })
      }
      const spent = await consumeRoomPowerEnergyWithPassives({
        sb,
        roomId,
        player,
        powerId: 'swap',
        activePassives,
        passiveState,
        allowedActivePowers: powerConfig.allowedPowers,
        maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
        powerCosts: cfg.rules.powerCosts,
        passivePowerEffects: cfg.rules.passivePowerEffects,
        questionIndex: Number(room.current_question || 0),
        questionStartedAt: room.question_started_at,
        powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
        passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      })
      if (!spent.ok) {
        return NextResponse.json(
          { error: spent.error || `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      return NextResponse.json({
        replacementQuestion: sanitizeQuestionForClient({
          id: reserve.id,
          questionText: reserve.question_text,
          questionImages: reserve.question_images,
          options: reserve.options,
          sortOrder: reserve.sort_order,
        }),
        remainingEnergy: spent.remainingEnergy,
        consumesNormalSlot: spent.consumesNormalSlot,
        merlinTriggeredPower: spent.merlinTriggeredPower,
        passiveEvents: spent.passiveEvents,
        passiveState: spent.passiveState,
      })
    }

    if (!q) {
      return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
    }

    const wasSkipped = selectedOptionId === 'timeout_skip'
    const gate = await assertRoomQuestionAcceptsInput({
      sb,
      room,
      player,
      powerConfig,
      activePassives,
      passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      powerEffects: cfg.rules.powerEffects,
      passivePowerEffects: cfg.rules.passivePowerEffects,
      skipElapsedCheck: wasSkipped,
    })
    if (!gate.ok) {
      return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
    }

    const existingAnswers: PlayAnswerData[] = Array.isArray(player.answer_data) ? player.answer_data : []
    if (existingAnswers.some(a => a.questionId === q.id)) {
      return NextResponse.json({ error: 'Você já respondeu esta questão.' }, { status: 400 })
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
      await recordRoomPowerAnimationPause({
        sb,
        roomId,
        playerId: actor.playerId,
        questionIndex: Number(room.current_question || 0),
        questionStartedAt: room.question_started_at,
        pauseMs: clampPowerAnimMs(cfg.rules.powerAnimationDurationMs),
      })
      return NextResponse.json({
        retryWithSecondChance: true,
        retrySource: 'segunda_chance',
        eliminatedOptionId: selectedOptionId,
        passiveState,
      })
    }

    if (!isCorrect && !wasSkipped && activePassives.length > 0) {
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
          matchId: roomId,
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
      ? computeRestorableFenixStreak(existingAnswers, player.streak || 0)
      : 0
    const effectiveStreakBefore =
      restorableFenixStreak > (player.streak || 0) ? restorableFenixStreak : player.streak || 0

    const timeMax = getCronosTimePerQuestion(
      Math.max(10, Math.min(60, Number(room.time_per_question || 30))),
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

    const passiveEval =
      activePassives.length > 0
        ? evaluateAnswerPassives({
            state: passiveState,
            activePassives,
            isCorrect,
            wasSkipped,
            basePoints: scored.points,
            energyBefore: Number(player.energy || 0),
            maxEnergy: MAX_ENERGY,
            totalQuestions: Number(room.total_questions || 8),
            allowedActivePowers: powerConfig.allowedPowers,
            passiveEffects: cfg.rules.passivePowerEffects,
          })
        : {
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

    passiveState = passiveEval.nextState
    if (activePassives.length > 0) {
      await Promise.all([
        saveMatchPassiveRuntime(sb, {
          matchId: roomId,
          playerId: actor.playerId,
          activePassives,
          state: passiveState,
        }),
        recordRoomPowerAnimationPause({
          sb,
          roomId,
          playerId: actor.playerId,
          questionIndex: Number(room.current_question || 0),
          questionStartedAt: room.question_started_at,
          pauseMs: clampPassiveAnimMs(cfg.rules.passiveAnimationDurationMs),
        }),
      ])
    }

    const nextEnergy =
      safeMod.maxBetActive && !isCorrect
        ? 0
        : passiveEval.forceMaxEnergy
          ? MAX_ENERGY
          : Math.min(
              MAX_ENERGY,
              (player.energy || 0) +
                (powerConfig.powersEnabled && (isCorrect || shieldAbsorbed)
                  ? calcEnergyGain(scored.newStreak, Boolean(safeMod.turboActive))
                  : 0) +
                passiveEval.energyBonusFromPassives
            )

    let timeBombStep = {
      nextState: timeBombState,
      justProgressed: false,
      justDetonated: false,
      justFailed: false,
      bonusAwarded: 0,
    }
    if (timeBombState.status === 'active') {
      timeBombStep = advanceTimeBombOnAnswer({
        state: timeBombState,
        isCorrect,
        wasSkipped,
      })
      timeBombState = timeBombStep.nextState
      await saveTimeBombRuntime(sb, roomId, actor.playerId, timeBombState)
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

    const wasAssisted = Boolean(
      shieldAbsorbed ||
        safeMod.doubleChoiceActive ||
        safeMod.powerUsed === 'dica' ||
        safeMod.powerUsed === 'eliminate' ||
        safeMod.powerUsed === 'segunda_chance' ||
        safeMod.powerUsed === 'detector_pegadinha' ||
        safeMod.powerUsed === 'dupla_escolha'
    )

    await Promise.all([
      sb
        .from('play_live_players')
        .update({
          has_answered_current: true,
          score: (player.score || 0) + (isCorrect ? 1 : 0),
          detailed_score: (player.detailed_score || 0) + totalQuestionPoints,
          streak: scored.newStreak,
          energy: nextEnergy,
          answer_data: [...existingAnswers, entry],
        })
        .eq('id', player.id),
      q.bank_question_id
        ? recordQuestionOutcome(sb, {
            playerId: actor.playerId,
            questionId: q.bank_question_id,
            theme: room.theme,
            matchId: room.id,
            wasCorrect: wasSkipped ? null : isCorrect,
            timeUsedMs: Math.round(Number(timeUsed || 10) * 1000),
            assisted: wasAssisted,
          })
        : Promise.resolve(null),
    ])

    if (passiveEval.pirateCrateUnlocked) {
      await grantPirateTreasureUnlock(sb, actor.playerId, `match:${roomId}`)
    }
    // In 1v1 / 2v2 mode, check if all active players answered -> advance automatically!
    let autoAdvanced = false
    if (room.mode !== 'classroom' && room.status === 'playing') {
      const { data: allPlayers } = await sb
        .from('play_live_players')
        .select('id, has_answered_current, has_forfeit')
        .eq('room_id', roomId)

      const allDone =
        (allPlayers?.length || 0) > 0 &&
        (allPlayers || []).every((p: any) => p.has_answered_current || p.has_forfeit)

      if (allDone) {
        autoAdvanced = true
        const nextIdx = (room.current_question || 0) + 1
        if (nextIdx >= room.total_questions) {
          await sb
            .from('play_live_rooms')
            .update({ status: 'finished', current_question: nextIdx })
            .eq('id', roomId)
          await finalizeLiveRoomRewards(roomId)
        } else {
          await Promise.all([
            sb
              .from('play_live_players')
              .update({ has_answered_current: false })
              .eq('room_id', roomId),
            sb
              .from('play_live_rooms')
              .update({ current_question: nextIdx, question_started_at: new Date().toISOString() })
              .eq('id', roomId),
          ])
        }
      }
    }

    return NextResponse.json({
      isCorrect,
      shieldAbsorbed,
      correctOptionId: room.mode === 'classroom' ? undefined : correctOpt?.id,
      correctOptionText: room.mode === 'classroom' ? undefined : correctOpt?.text,
      correctOptionImageUrl: room.mode === 'classroom' ? undefined : correctOpt?.imageUrl,
      explanation: room.mode === 'classroom' ? '' : q.explanation || '',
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
        unlocked: passiveEval.pirateCrateUnlocked,
        hits: passiveEval.pirateProgressedHits,
        failed: passiveEval.pirateJustFailed,
      },
      timeBomb: timeBombStep,
      newStreak: scored.newStreak,
      energy: nextEnergy,
      autoAdvanced,
    })
  } catch (err: any) {
    console.error('[impacto-play/rooms/[roomId]/answer]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao registrar resposta.' }, { status: 500 })
  }
}

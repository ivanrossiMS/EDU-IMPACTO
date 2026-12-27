import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { calcEnergyGain, calcQuestionScore, computeRestorableFenixStreak, MAX_ENERGY } from '@/lib/impacto-play/scoring'
import { sanitizeQuestionForClient } from '@/lib/impacto-play/questionEngine'
import { recordQuestionOutcome } from '@/lib/impacto-play/historyRecorder'
import { computeSafeEliminateOptionIds } from '@/lib/impacto-play/simuladosImporter'
import { detectQuestionTrap } from '@/lib/impacto-play/trapDetector'
import {
  isPowerAllowedInMatch,
  loadMatchPowerConfig,
  sanitizeModifiersByPowerConfig,
} from '@/lib/impacto-play/powerConfig'
import { finalizeLiveRoomRewards } from '@/lib/impacto-play/liveRoomRewards'
import { isRoomQuestionTimeExpiredServer } from '@/lib/impacto-play/roomTiming'
import { PLAY_POWERS, type PlayAnswerData, type PlayPowerType } from '@/lib/impacto-play/types'

export const dynamic = 'force-dynamic'

async function assertRoomQuestionAcceptsInput(params: {
  sb: any
  room: any
  player: any
  powerConfig: ReturnType<typeof loadMatchPowerConfig> extends Promise<infer T> ? T : never
  skipElapsedCheck?: boolean
}): Promise<{ ok: true } | { ok: false; status: number; error: string; timedOut?: boolean }> {
  const { sb, room, player, powerConfig, skipElapsedCheck = false } = params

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
    let freezeUsed = false
    if (isPowerAllowedInMatch(powerConfig, 'freeze')) {
      const { data: freezeRows } = await sb
        .from('play_ai_logs')
        .select('id')
        .eq('feature', 'room_freeze_power')
        .eq('model', String(room.id))
        .eq('player_id', player.player_id)
        .eq('response_ms', Number(room.current_question || 0))
        .eq('error_msg', String(room.question_started_at || ''))
        .limit(1)
      freezeUsed = Boolean(freezeRows && freezeRows.length > 0)
    }

    if (
      isRoomQuestionTimeExpiredServer({
        questionStartedAt: room.question_started_at,
        timePerQuestion: room.time_per_question,
        freezeUsed,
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

async function consumeRoomPowerEnergy(sb: any, player: any, powerId: PlayPowerType) {
  const cost = PLAY_POWERS[powerId]?.cost ?? 1
  const currentEnergy = Number(player.energy || 0)
  if (currentEnergy < cost) {
    return { ok: false as const, currentEnergy, cost }
  }
  const remainingEnergy = currentEnergy - cost
  await sb.from('play_live_players').update({ energy: remainingEnergy }).eq('id', player.id)
  return { ok: true as const, remainingEnergy, cost }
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
      timeUsed = 10,
      shieldActive = false,
      secondChanceArmed = false,
      turboActive = false,
      burnBonusPct = 0,
      maxBetActive = false,
      lightningReflexActive = false,
      fenixActive = false,
      excludeOptionIds = [],
      powerUsed,
    } = body

    const sb = getAdminClient()
    const [{ data: room }, { data: player }, { data: allQs }] = await Promise.all([
      sb.from('play_live_rooms').select('*').eq('id', roomId).maybeSingle(),
      sb
        .from('play_live_players')
        .select('*')
        .eq('room_id', roomId)
        .eq('player_id', actor.playerId)
        .maybeSingle(),
      sb.from('play_live_questions').select('*').eq('room_id', roomId).order('sort_order', { ascending: true }),
    ])

    if (!room || !player) {
      return NextResponse.json({ error: 'Jogador ou sala não encontrada.' }, { status: 404 })
    }

    const qs = allQs || []
    const q = qs.find((item: any) => item.id === questionId)
    const powerConfig = await loadMatchPowerConfig(sb, room, room.mode)

    if (action === 'power_activate') {
      const pid = powerId as PlayPowerType
      if (!pid || !PLAY_POWERS[pid]) {
        return NextResponse.json({ error: 'Poder inválido.' }, { status: 400 })
      }
      if (!isPowerAllowedInMatch(powerConfig, pid)) {
        return NextResponse.json({ error: 'Este poder foi desativado pelo criador desta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({ sb, room, player, powerConfig })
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
      const spent = await consumeRoomPowerEnergy(sb, player, pid)
      if (!spent.ok) {
        return NextResponse.json(
          { error: `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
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
      return NextResponse.json({ ok: true, powerId: pid, remainingEnergy: spent.remainingEnergy })
    }

    if (action === 'power_hint') {
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      if (!isPowerAllowedInMatch(powerConfig, 'dica')) {
        return NextResponse.json({ error: 'O poder Dica IA está desativado nesta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({ sb, room, player, powerConfig })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      const spent = await consumeRoomPowerEnergy(sb, player, 'dica')
      if (!spent.ok) {
        return NextResponse.json(
          { error: `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      return NextResponse.json({
        hint: q.hint || 'Releia os detalhes do enunciado com atenção.',
        remainingEnergy: spent.remainingEnergy,
      })
    }

    if (action === 'power_eliminate') {
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      if (!isPowerAllowedInMatch(powerConfig, 'eliminate')) {
        return NextResponse.json({ error: 'O poder 50/50 está desativado nesta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({ sb, room, player, powerConfig })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      const spent = await consumeRoomPowerEnergy(sb, player, 'eliminate')
      if (!spent.ok) {
        return NextResponse.json(
          { error: `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      const wrongs = computeSafeEliminateOptionIds(q.options || [], excludeOptionIds)
      return NextResponse.json({ eliminatedOptionIds: wrongs, remainingEnergy: spent.remainingEnergy })
    }

    if (action === 'power_trap') {
      if (!q) return NextResponse.json({ error: 'Questão não encontrada.' }, { status: 404 })
      if (!isPowerAllowedInMatch(powerConfig, 'detector_pegadinha')) {
        return NextResponse.json(
          { error: 'O poder Detector de Pegadinha está desativado nesta sala.' },
          { status: 403 }
        )
      }
      const gate = await assertRoomQuestionAcceptsInput({ sb, room, player, powerConfig })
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
      const spent = await consumeRoomPowerEnergy(sb, player, 'detector_pegadinha')
      if (!spent.ok) {
        return NextResponse.json(
          { error: `Energia insuficiente (${spent.cost}⚡ necessários).` },
          { status: 400 }
        )
      }
      return NextResponse.json({ ...trap, remainingEnergy: spent.remainingEnergy })
    }

    if (action === 'power_swap') {
      if (!isPowerAllowedInMatch(powerConfig, 'swap')) {
        return NextResponse.json({ error: 'O poder Trocar está desativado nesta sala.' }, { status: 403 })
      }
      const gate = await assertRoomQuestionAcceptsInput({ sb, room, player, powerConfig })
      if (!gate.ok) {
        return NextResponse.json({ error: gate.error, timedOut: gate.timedOut }, { status: gate.status })
      }
      const reserve = qs[room.total_questions]
      if (!reserve) {
        return NextResponse.json({ error: 'Sem questão reserva disponível.' }, { status: 400 })
      }
      const spent = await consumeRoomPowerEnergy(sb, player, 'swap')
      if (!spent.ok) {
        return NextResponse.json(
          { error: `Energia insuficiente (${spent.cost}⚡ necessários).` },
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
        lightningReflexActive,
        fenixActive,
        powerUsed,
      },
      powerConfig
    )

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
    const restorableFenixStreak = safeMod.fenixActive
      ? computeRestorableFenixStreak(existingAnswers, player.streak || 0)
      : 0
    const effectiveStreakBefore =
      restorableFenixStreak > (player.streak || 0) ? restorableFenixStreak : player.streak || 0

    const timeMax = Math.max(10, Math.min(60, Number(room.time_per_question || 30)))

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

    const nextEnergy =
      safeMod.maxBetActive && !isCorrect
        ? 0
        : powerConfig.powersEnabled && (isCorrect || shieldAbsorbed)
          ? Math.min(MAX_ENERGY, (player.energy || 0) + calcEnergyGain(scored.newStreak, Boolean(safeMod.turboActive)))
          : player.energy || 0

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

    const wasAssisted = Boolean(
      shieldAbsorbed ||
        safeMod.powerUsed === 'dica' ||
        safeMod.powerUsed === 'eliminate' ||
        safeMod.powerUsed === 'segunda_chance' ||
        safeMod.powerUsed === 'detector_pegadinha'
    )

    await Promise.all([
      sb
        .from('play_live_players')
        .update({
          has_answered_current: true,
          score: (player.score || 0) + (isCorrect ? 1 : 0),
          detailed_score: (player.detailed_score || 0) + scored.points,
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
      energy: nextEnergy,
      autoAdvanced,
    })
  } catch (err: any) {
    console.error('[impacto-play/rooms/[roomId]/answer]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao registrar resposta.' }, { status: 500 })
  }
}

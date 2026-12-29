import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { sanitizeQuestionForClient } from '@/lib/impacto-play/questionEngine'
import { loadMatchPowerConfig } from '@/lib/impacto-play/powerConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { resolveOrRollCrateDrop } from '@/lib/impacto-play/rewardCrateServer'
import { isPassiveAllowedInMode } from '@/lib/impacto-play/passivePowers'
import { loadMatchPassiveRuntime } from '@/lib/impacto-play/passivePowersServer'
import { loadTimeBombRuntime } from '@/lib/impacto-play/timeBombServer'
import { normalizeTimeBombState } from '@/lib/impacto-play/timeBomb'
import {
  resolveLowestGradeFromParticipants,
  sanitizeRoomForClient,
  type ParticipantGradeSource,
} from '@/lib/impacto-play/roomBalancing'
import { capEquippedStickers } from '@/lib/impacto-play/playConfig'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, ctx: RouteContext<'/api/impacto-play/rooms/[roomId]'>) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const { roomId } = await ctx.params
    const sb = getAdminClient()

    const [{ data: room }, { data: players }, { data: rawQs }] = await Promise.all([
      sb.from('play_live_rooms').select('*').eq('id', roomId).maybeSingle(),
      sb
        .from('play_live_players')
        .select('*')
        .eq('room_id', roomId)
        .order('detailed_score', { ascending: false }),
      sb
        .from('play_live_questions')
        .select('*')
        .eq('room_id', roomId)
        .order('sort_order', { ascending: true }),
    ])

    if (!room) {
      return NextResponse.json({ error: 'Sala não encontrada ou encerrada.' }, { status: 404 })
    }

    const isHost = room.host_player_id === actor.playerId
    const total = room.total_questions || 8
    const mainQs = (rawQs || []).slice(0, total)

    // In classroom mode during question_reveal/finished, expose correctOptionId & distribution
    const revealAllowed =
      room.status === 'finished' ||
      (room.mode === 'classroom' && room.status === 'question_reveal')

    const sanitizedQs = mainQs.map((q: any, idx: number) => {
      const base = sanitizeQuestionForClient({
        id: q.id,
        questionText: q.question_text,
        questionImages: q.question_images,
        options: q.options,
        sortOrder: q.sort_order,
      })

      if (revealAllowed && (room.status === 'finished' || idx === room.current_question)) {
        const correctOpt = (q.options || []).find((o: any) => o.isCorrect)
        return {
          ...base,
          correctOptionId: correctOpt?.id,
          explanation: q.explanation || '',
        }
      }

      return base
    })

    // Answer distribution for Kahoot bar chart (live for host during open; shared with students on reveal/finish)
    let answerDistribution: Record<string, number> = {}
    if (
      room.mode === 'classroom' &&
      ((isHost && room.status === 'question_open') ||
        (actor.isStaff && room.status === 'question_open') ||
        room.status === 'question_reveal' ||
        room.status === 'finished')
    ) {
      const currentQ = mainQs[room.current_question]
      if (currentQ) {
        for (const opt of currentQ.options || []) {
          answerDistribution[opt.id] = 0
        }
        for (const p of players || []) {
          const ansArr: any[] = Array.isArray(p.answer_data) ? p.answer_data : []
          const ans = ansArr.find((a: any) => a.questionId === currentQ.id)
          if (ans?.selectedOptionId && ans.selectedOptionId in answerDistribution) {
            answerDistribution[ans.selectedOptionId]++
          }
        }
      }
    }

    const playerIds = (players || []).map((p: any) => p.player_id).filter(Boolean)
    const { data: profs } = playerIds.length
      ? await sb.from('play_profiles').select('player_id, serie, level, xp, coins, duel_wins').in('player_id', playerIds)
      : { data: [] }
    const serieByPlayer = new Map<string, string>()
    let myProfileTelemetry: { level: number; xp: number; coins: number; duelWins: number } | null = null
    for (const pr of profs || []) {
      serieByPlayer.set(String(pr.player_id), String(pr.serie || ''))
      if (String(pr.player_id) === String(actor.playerId)) {
        myProfileTelemetry = {
          level: Number(pr.level || 1),
          xp: Number(pr.xp || 0),
          coins: Number(pr.coins || 0),
          duelWins: Number(pr.duel_wins || 0),
        }
      }
    }
    const isClassroomMode = room.mode === 'classroom'
    const enrichedPlayers = (players || []).map((p: any) => {
      const compose = p.avatar_compose && typeof p.avatar_compose === 'object' ? { ...p.avatar_compose } : null
      if (compose && isClassroomMode) {
        compose.passivePowers = []
      }
      return {
        ...p,
        avatar_compose: compose,
        player_serie: p.avatar_compose?.serie || serieByPlayer.get(String(p.player_id)) || '',
      }
    })

    const [powerConfig, cfg, passiveRuntime, timeBombState] = await Promise.all([
      loadMatchPowerConfig(sb, room, room.mode),
      getImpactoPlayConfig({ bypassCache: room.status === 'finished' }),
      !actor.isStaff && isPassiveAllowedInMode(room.mode)
        ? loadMatchPassiveRuntime(sb, { matchId: room.id, playerId: actor.playerId, mode: room.mode })
        : Promise.resolve({ activePassives: [], state: null }),
      !actor.isStaff
        ? loadTimeBombRuntime(sb, room.id, actor.playerId)
        : Promise.resolve(null),
    ])

    const finalPlayers = enrichedPlayers.map((p: any) => {
      if (!p.avatar_compose || typeof p.avatar_compose !== 'object') return p
      return {
        ...p,
        avatar_compose: {
          ...p.avatar_compose,
          stickerUrls: capEquippedStickers(p.avatar_compose.stickerUrls, cfg.rules.maxEquippedStickers),
        },
      }
    })

    const isClassroomHost = room.mode === 'classroom' && isHost
    const meRowInRoom = finalPlayers.find((p: any) => p.player_id === actor.playerId)
    const arenaCrateDrop =
      room.status === 'finished' &&
      !isClassroomHost &&
      !actor.isStaff &&
      !actor.isGuardianReadOnly &&
      !actor.isMirrorSession &&
      meRowInRoom &&
      !meRowInRoom.has_forfeit
        ? await resolveOrRollCrateDrop({
            sb,
            playerId: actor.playerId,
            source: 'arena',
            matchId: String(room.id),
            chancePct: cfg.rewardCrateChancePct,
          })
        : null

    return NextResponse.json({
      room: sanitizeRoomForClient({
        ...room,
        powers_enabled: powerConfig.powersEnabled,
        allowed_powers: powerConfig.allowedPowers,
      }),
      isHost,
      isStaff: actor.isStaff,
      myPlayerId: actor.playerId,
      myProfileTelemetry,
      myActivePassives: passiveRuntime.activePassives,
      myPassiveState: passiveRuntime.state,
      myTimeBombState: timeBombState
        ? normalizeTimeBombState(timeBombState, cfg.rules.powerEffects)
        : null,
      players: finalPlayers,
      questions: sanitizedQs,
      hasReserve: (rawQs || []).length > total,
      answerDistribution,
      maxPowersPerMatch: cfg.rules.maxPowersPerMatch,
      powerAnimationDurationMs: cfg.rules.powerAnimationDurationMs,
      passiveAnimationDurationMs: cfg.rules.passiveAnimationDurationMs,
      powerCosts: cfg.rules.powerCosts,
      powerEffects: cfg.rules.powerEffects,
      passivePowerEffects: cfg.rules.passivePowerEffects,
      myCrateEligible: arenaCrateDrop?.eligible ?? false,
      myCrateChancePct: arenaCrateDrop?.chancePct ?? cfg.rewardCrateChancePct,
      serverNow: new Date().toISOString(),
    })
  } catch (err: any) {
    console.error('[impacto-play/rooms/[roomId] GET]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao carregar sala.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, ctx: RouteContext<'/api/impacto-play/rooms/[roomId]'>) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível sair ou cancelar salas pela conta do aluno.' },
      { status: 403 }
    )
  }

  try {
    const { roomId } = await ctx.params
    const sb = getAdminClient()

    const { data: room } = await sb
      .from('play_live_rooms')
      .select('id, mode, host_player_id, status, auto_balance, serie_nome')
      .eq('id', roomId)
      .maybeSingle()

    if (!room) return NextResponse.json({ ok: true, cancelled: true })

    const canCancelRoom =
      room.host_player_id === actor.playerId || (room.mode === 'classroom' && actor.canHostClassroom)

    if (canCancelRoom && room.status !== 'finished') {
      await Promise.all([
        sb.from('play_live_rooms').delete().eq('id', roomId),
        sb
          .from('play_ai_logs')
          .delete()
          .in('feature', ['match_power_config', 'room_freeze_power', 'room_power_anim_pause'])
          .eq('model', String(roomId)),
      ])
      return NextResponse.json({ ok: true, cancelled: true })
    }

    if (room.status === 'waiting') {
      await sb
        .from('play_live_players')
        .delete()
        .eq('room_id', roomId)
        .eq('player_id', actor.playerId)

      if (room.auto_balance) {
        const { data: remPlayers } = await sb
          .from('play_live_players')
          .select('player_id, class_name, avatar_compose')
          .eq('room_id', roomId)
        const remIds = (remPlayers || []).map((p: any) => p.player_id).filter(Boolean)
        const { data: remProfs } = remIds.length
          ? await sb.from('play_profiles').select('player_id, serie, turma').in('player_id', remIds)
          : { data: [] }
        const participants: ParticipantGradeSource[] = (remPlayers || []).map((p: any) => {
          const pr = (remProfs || []).find((x: any) => x.player_id === p.player_id)
          return {
            serie: p.avatar_compose?.serie || pr?.serie,
            turma: p.class_name || pr?.turma,
            className: p.class_name,
            profileSerie: pr?.serie,
            profileTurma: pr?.turma,
          }
        })
        if (room.mode !== 'classroom' && room.serie_nome) {
          participants.push({ serie: room.serie_nome })
        }
        const lowest = resolveLowestGradeFromParticipants(participants)
        await sb
          .from('play_live_rooms')
          .update({ auto_balance_grade: lowest?.label || null })
          .eq('id', roomId)
      }
    } else if (room.host_player_id !== actor.playerId && room.status !== 'finished') {
      // Mark forfeit if participant left mid-game
      await sb
        .from('play_live_players')
        .update({ has_forfeit: true, has_answered_current: true })
        .eq('room_id', roomId)
        .eq('player_id', actor.playerId)
    }

    return NextResponse.json({ ok: true, cancelled: false })
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Erro ao sair ou cancelar a sala.' }, { status: 500 })
  }
}

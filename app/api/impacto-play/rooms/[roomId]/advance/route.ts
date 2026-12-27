import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { finalizeLiveRoomRewards } from '@/lib/impacto-play/liveRoomRewards'
import { recordQuestionOutcome } from '@/lib/impacto-play/historyRecorder'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest, ctx: RouteContext<'/api/impacto-play/rooms/[roomId]/advance'>) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível avançar salas pela conta do aluno.' },
      { status: 403 }
    )
  }

  try {
    const { roomId } = await ctx.params
    const body = await request.json().catch(() => ({}))
    const { action = 'next' } = body as { action?: 'reveal' | 'next' | 'force_abandoned' | 'finish' }

    const sb = getAdminClient()
    const { data: room } = await sb.from('play_live_rooms').select('*').eq('id', roomId).maybeSingle()
    if (!room) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }

    const isHost = room.host_player_id === actor.playerId
    if (!isHost && action !== 'force_abandoned') {
      return NextResponse.json({ error: 'Apenas o anfitrião pode avançar a sala.' }, { status: 403 })
    }

    if (room.status === 'finished') {
      return NextResponse.json({ room })
    }

    if (action === 'reveal' && room.mode === 'classroom') {
      const { data: updated } = await sb
        .from('play_live_rooms')
        .update({ status: 'question_reveal' })
        .eq('id', roomId)
        .select('*')
        .single()
      return NextResponse.json({ room: updated })
    }

    if (action === 'force_abandoned') {
      const { data: players } = await sb
        .from('play_live_players')
        .select('*')
        .eq('room_id', roomId)

      const absent = (players || []).filter((p: any) => !p.has_answered_current && !p.has_forfeit)
      const { data: currentLiveQ } = await sb
        .from('play_live_questions')
        .select('bank_question_id')
        .eq('room_id', roomId)
        .eq('sort_order', room.current_question || 0)
        .maybeSingle()

      for (const p of absent) {
        const prev = Array.isArray(p.answer_data) ? p.answer_data : []
        await Promise.all([
          sb
            .from('play_live_players')
            .update({
              has_answered_current: true,
              has_forfeit: true,
              answer_data: [...prev, { isCorrect: false, pointsEarned: 0, timeout: true, forfeit: true }],
            })
            .eq('id', p.id),
          currentLiveQ?.bank_question_id && p.player_id
            ? recordQuestionOutcome(sb, {
                playerId: String(p.player_id),
                questionId: String(currentLiveQ.bank_question_id),
                theme: room.theme || 'aleatorio',
                matchId: room.id,
                wasCorrect: null,
              })
            : Promise.resolve(null),
        ])
      }
    }

    if (action === 'finish') {
      const { data: updated } = await sb
        .from('play_live_rooms')
        .update({ status: 'finished' })
        .eq('id', roomId)
        .select('*')
        .single()
      await finalizeLiveRoomRewards(roomId)
      return NextResponse.json({ room: updated })
    }

    const nextIdx = (room.current_question || 0) + 1
    if (nextIdx >= room.total_questions) {
      const { data: updated } = await sb
        .from('play_live_rooms')
        .update({ status: 'finished', current_question: nextIdx })
        .eq('id', roomId)
        .select('*')
        .single()
      await finalizeLiveRoomRewards(roomId)
      return NextResponse.json({ room: updated })
    }

    await sb
      .from('play_live_players')
      .update({ has_answered_current: false })
      .eq('room_id', roomId)

    const nextStatus = room.mode === 'classroom' ? 'question_open' : 'playing'
    const { data: updated } = await sb
      .from('play_live_rooms')
      .update({
        status: nextStatus,
        current_question: nextIdx,
        question_started_at: new Date().toISOString(),
      })
      .eq('id', roomId)
      .select('*')
      .single()

    return NextResponse.json({ room: updated })
  } catch (err: any) {
    console.error('[impacto-play/rooms/[roomId]/advance]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao avançar sala.' }, { status: 500 })
  }
}

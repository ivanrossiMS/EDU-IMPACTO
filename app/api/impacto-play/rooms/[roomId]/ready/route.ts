import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getQuestionsForMatch } from '@/lib/impacto-play/questionEngine'
import { packOptionsWithQuestionImages } from '@/lib/impacto-play/questionMedia'
import {
  parseValidGradeYear,
  resolveLowestGradeFromSeries,
  sanitizeRoomForClient,
} from '@/lib/impacto-play/roomBalancing'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest, ctx: RouteContext<'/api/impacto-play/rooms/[roomId]/ready'>) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível confirmar prontidão pela conta do aluno.' },
      { status: 403 }
    )
  }

  try {
    const { roomId } = await ctx.params
    const sb = getAdminClient()

    const { data: room } = await sb
      .from('play_live_rooms')
      .select('*')
      .eq('id', roomId)
      .maybeSingle()

    if (!room) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }

    if (room.status !== 'waiting') {
      return NextResponse.json({ room })
    }

    // Classroom (Kahoot) mode: only teacher/host starts the live match
    if (room.mode === 'classroom') {
      if (room.host_player_id !== actor.playerId) {
        return NextResponse.json({ error: 'Apenas o professor anfitrião pode iniciar a arena.' }, { status: 403 })
      }
      const { data: players } = await sb
        .from('play_live_players')
        .select('id, player_id, class_name, avatar_compose')
        .eq('room_id', roomId)

      if (!players || players.length === 0) {
        return NextResponse.json({ error: 'Aguarde pelo menos 1 aluno entrar na sala.' }, { status: 400 })
      }

      // If teacher created a quick classroom room without selecting a turma/série, adapt to the joined students' lowest grade!
      let adaptedSerieLabel = room.serie_nome || ''
      if (room.auto_balance && !room.turma_nome && !room.serie_nome) {
        const playerIds = players.map((p: any) => p.player_id).filter(Boolean)
        const { data: profs } = playerIds.length
          ? await sb.from('play_profiles').select('player_id, serie, turma').in('player_id', playerIds)
          : { data: [] }

        const seriesList = players.map((p: any) => {
          const prof = (profs || []).find((pr: any) => pr.player_id === p.player_id)
          return p.avatar_compose?.serie || prof?.serie || p.class_name || prof?.turma || ''
        })
        const lowest = resolveLowestGradeFromSeries(seriesList)
        if (lowest) {
          adaptedSerieLabel = lowest.label
          if (lowest.minYear !== 6 || lowest.isEarlyChildhood) {
            const targetCount = Math.min(20, Math.max(5, Number(room.total_questions || 8)))
            const participantSummary = Array.from(new Set(seriesList.filter(Boolean))).slice(0, 5).join(', ')
            const balancedQuestions = await getQuestionsForMatch({
              theme: room.theme || 'conhecimentos_gerais',
              difficulty: room.difficulty || 'medium',
              count: targetCount + 1,
              playerId: room.host_player_id,
              playerIds: playerIds.map(String),
              grade: lowest.label,
              participantGrades: participantSummary ? `${participantSummary} (calibrado para ${lowest.label})` : lowest.label,
              includeSimulados: room.theme === 'simulados',
              mode: 'classroom',
            })
            if (balancedQuestions.length > 0) {
              await sb.from('play_live_questions').delete().eq('room_id', roomId)
              await sb.from('play_live_questions').insert(
                balancedQuestions.map((q, idx) => ({
                  room_id: roomId,
                  sort_order: idx,
                  question_text: q.questionText,
                  options: packOptionsWithQuestionImages(q.options, q.questionImages),
                  hint: q.hint || '',
                  explanation: q.explanation || '',
                  bank_question_id: q.bankQuestionId || null,
                }))
              )
            }
          }
        }
      }

      const { data: updatedRoom } = await sb
        .from('play_live_rooms')
        .update({
          status: 'question_open',
          current_question: 0,
          ...(adaptedSerieLabel && !room.serie_nome
            ? { auto_balance_grade: adaptedSerieLabel, serie_nome: adaptedSerieLabel }
            : {}),
          question_started_at: new Date().toISOString(),
        })
        .eq('id', roomId)
        .select('*')
        .single()

      return NextResponse.json({ room: updatedRoom, started: true })
    }

    // 1v1 / 2v2 mode: mark player ready; if >= 2 players and all ready → start!
    await sb
      .from('play_live_players')
      .update({ is_ready: true })
      .eq('room_id', roomId)
      .eq('player_id', actor.playerId)

    const { data: players } = await sb
      .from('play_live_players')
      .select('id, player_id, is_ready, avatar_compose')
      .eq('room_id', roomId)

    const minPlayers = 2
    const allReady = (players?.length || 0) >= minPlayers && (players || []).every((p: any) => p.is_ready)

    if (allReady) {
      let balancedGradeLabel = room.auto_balance_grade || room.serie_nome || ''

      // Balancear por série com IA: ajusta questões para a menor série entre todos os participantes
      if (room.auto_balance) {
        const playerIds = (players || []).map((p: any) => p.player_id).filter(Boolean)
        const { data: profs } = playerIds.length
          ? await sb.from('play_profiles').select('player_id, serie').in('player_id', playerIds)
          : { data: [] }

        const seriesList = (players || []).map((p: any) => {
          const prof = (profs || []).find((pr: any) => pr.player_id === p.player_id)
          return p.avatar_compose?.serie || prof?.serie || ''
        })
        const lowest = resolveLowestGradeFromSeries(seriesList)

        if (lowest) {
          balancedGradeLabel = lowest.label
          const initialHostYear = parseValidGradeYear(room.serie_nome)
          const needsRegenerate =
            initialHostYear === null || lowest.minYear < initialHostYear

          if (needsRegenerate) {
            const targetCount = Math.min(20, Math.max(5, Number(room.total_questions || 8)))
            const participantSummary = Array.from(new Set(seriesList.filter(Boolean))).slice(0, 4).join(', ')
            const balancedQuestions = await getQuestionsForMatch({
              theme: room.theme || 'conhecimentos_gerais',
              difficulty: room.difficulty || 'medium',
              count: targetCount + 1,
              playerId: room.host_player_id,
              playerIds: (players || []).map((p: any) => String(p.player_id)).filter(Boolean),
              grade: lowest.label,
              participantGrades: participantSummary
                ? `${participantSummary} (calibrado para ${lowest.label})`
                : lowest.label,
              includeSimulados: room.theme === 'simulados',
              mode: room.mode,
              turmaNome: room.turma_nome || undefined,
            })

            if (balancedQuestions.length > 0) {
              await sb.from('play_live_questions').delete().eq('room_id', roomId)
              await sb.from('play_live_questions').insert(
                balancedQuestions.map((q, idx) => ({
                  room_id: roomId,
                  sort_order: idx,
                  question_text: q.questionText,
                  options: packOptionsWithQuestionImages(q.options, q.questionImages),
                  hint: q.hint || '',
                  explanation: q.explanation || '',
                  bank_question_id: q.bankQuestionId || null,
                }))
              )
            }
          }
        }
      }

      const { data: updatedRoom } = await sb
        .from('play_live_rooms')
        .update({
          status: 'playing',
          current_question: 0,
          auto_balance_grade: room.auto_balance ? balancedGradeLabel : room.auto_balance_grade,
          serie_nome: room.auto_balance && balancedGradeLabel ? balancedGradeLabel : room.serie_nome,
          question_started_at: new Date().toISOString(),
        })
        .eq('id', roomId)
        .select('*')
        .single()

      return NextResponse.json({ room: sanitizeRoomForClient(updatedRoom), started: true })
    }

    return NextResponse.json({ room: sanitizeRoomForClient(room), started: false })
  } catch (err: any) {
    console.error('[impacto-play/rooms/[roomId]/ready]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao atualizar status.' }, { status: 500 })
  }
}

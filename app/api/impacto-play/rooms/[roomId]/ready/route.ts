import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getQuestionsForMatch } from '@/lib/impacto-play/questionEngine'
import { parseGradeContext, resolveStudentGradeInfo } from '@/lib/impacto-play/gradeResolution'
import { packOptionsWithQuestionImages } from '@/lib/impacto-play/questionMedia'
import {
  resolveLowestGradeFromParticipants,
  sanitizeRoomForClient,
} from '@/lib/impacto-play/roomBalancing'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'

export const dynamic = 'force-dynamic'

async function replaceRoomQuestions(sb: any, roomId: string, questions: any[]) {
  if (!questions || questions.length === 0) return
  await sb.from('play_live_questions').delete().eq('room_id', roomId)
  await sb.from('play_live_questions').insert(
    questions.map((q, idx) => ({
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

      // If auto_balance is enabled in Classroom mode, calibrate to the lowest joined student grade & group ability
      let adaptedSerieLabel = room.serie_nome || ''
      let balancedGradeLabel = room.auto_balance_grade || ''
      if (room.auto_balance) {
        const playerIds = players.map((p: any) => p.player_id).filter(Boolean).map(String)
        const { data: profs } = playerIds.length
          ? await sb.from('play_profiles').select('player_id, serie, turma').in('player_id', playerIds)
          : { data: [] }

        const participantContexts = players.map((p: any) => {
          const prof = (profs || []).find((pr: any) => pr.player_id === p.player_id)
          const info = resolveStudentGradeInfo({
            serie: p.avatar_compose?.serie || prof?.serie,
            turma: p.class_name || prof?.turma,
            profileSerie: prof?.serie || prof?.turma,
          })
          return {
            playerId: String(p.player_id),
            info,
            source: {
              serie: p.avatar_compose?.serie || prof?.serie,
              turma: p.class_name || prof?.turma,
              className: p.class_name,
              profileSerie: prof?.serie,
              profileTurma: prof?.turma,
            },
          }
        })

        const lowest = resolveLowestGradeFromParticipants(participantContexts.map(pc => pc.source))
        if (lowest) {
          adaptedSerieLabel = lowest.label
          balancedGradeLabel = lowest.label
          const initialCtx = parseGradeContext(room.serie_nome || room.turma_nome)
          const gradeChanged = initialCtx.isExplicit
            ? lowest.minYear !== initialCtx.year || lowest.isEarlyChildhood !== initialCtx.isEarlyChildhood
            : lowest.minYear !== 6 || lowest.isEarlyChildhood
          const needsCalib = gradeChanged || lowest.gradeGap >= 2

          if (needsCalib) {
            const targetCount = Math.min(20, Math.max(5, Number(room.total_questions || 8)))
            const participantSummary = lowest.allLabels.slice(0, 5).join(', ')
            const balancedQuestions = await getQuestionsForMatch({
              theme: room.theme || 'conhecimentos_gerais',
              difficulty: room.difficulty || 'medium',
              count: targetCount + 1,
              playerId: room.host_player_id,
              playerIds,
              grade: lowest.label,
              participantGrades: participantSummary
                ? `${participantSummary} (calibrado para ${lowest.label})`
                : lowest.label,
              participantGradeContexts: participantContexts.map(pc => ({
                playerId: pc.playerId,
                gradeYear: pc.info.year,
                isEarlyChildhood: pc.info.isEarlyChildhood,
              })),
              gradeGap: lowest.gradeGap,
              autoBalance: true,
              strictGradeMatch: true,
              includeSimulados: room.theme === 'simulados',
              mode: 'classroom',
            })
            await replaceRoomQuestions(sb, roomId, balancedQuestions)
          }
        }
      }

      const { data: updatedRoom } = await sb
        .from('play_live_rooms')
        .update({
          status: 'question_open',
          current_question: 0,
          ...(room.auto_balance && balancedGradeLabel
            ? { auto_balance_grade: balancedGradeLabel, serie_nome: adaptedSerieLabel || balancedGradeLabel }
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
      .select('id, player_id, is_ready, class_name, avatar_compose')
      .eq('room_id', roomId)

    const minPlayers = 2
    const allReady = (players?.length || 0) >= minPlayers && (players || []).every((p: any) => p.is_ready)

    if (allReady) {
      let balancedGradeLabel = room.auto_balance_grade || room.serie_nome || ''

      // Equilibrar por turma/série com IA: calibra para a menor série e perfil conjunto dos participantes
      if (room.auto_balance) {
        const playerIds = (players || []).map((p: any) => p.player_id).filter(Boolean).map(String)
        const { data: profs } = playerIds.length
          ? await sb.from('play_profiles').select('player_id, serie, turma').in('player_id', playerIds)
          : { data: [] }

        const participantContexts = (players || []).map((p: any) => {
          const prof = (profs || []).find((pr: any) => pr.player_id === p.player_id)
          const info = resolveStudentGradeInfo({
            serie: p.avatar_compose?.serie || prof?.serie,
            turma: p.class_name || prof?.turma,
            profileSerie: prof?.serie || prof?.turma,
          })
          return {
            playerId: String(p.player_id),
            info,
            source: {
              serie: p.avatar_compose?.serie || prof?.serie,
              turma: p.class_name || prof?.turma,
              className: p.class_name,
              profileSerie: prof?.serie,
              profileTurma: prof?.turma,
            },
          }
        })

        const lowest = resolveLowestGradeFromParticipants(participantContexts.map(pc => pc.source))
        const hostCtx = parseGradeContext(room.serie_nome || room.turma_nome)

        if (lowest) {
          balancedGradeLabel = lowest.label
          const gradeChanged =
            !hostCtx.isExplicit ||
            lowest.minYear !== hostCtx.year ||
            lowest.isEarlyChildhood !== hostCtx.isEarlyChildhood ||
            lowest.gradeGap > 0

          // Also check if non-host players already saw any of the initial room questions
          let hasOpponentSeenOverlap = false
          const nonHostIds = playerIds.filter(id => id !== String(room.host_player_id))
          if (!gradeChanged && nonHostIds.length > 0) {
            const { data: existingQs } = await sb
              .from('play_live_questions')
              .select('bank_question_id')
              .eq('room_id', roomId)
              .not('bank_question_id', 'is', null)
            const bankIds = (existingQs || []).map((q: any) => q.bank_question_id).filter(Boolean)
            if (bankIds.length > 0) {
              const { count: seenCount } = await sb
                .from('play_student_question_history')
                .select('id', { count: 'exact', head: true })
                .in('player_id', nonHostIds)
                .in('question_id', bankIds)
              hasOpponentSeenOverlap = (seenCount || 0) > 0
            }
          }

          if (gradeChanged || hasOpponentSeenOverlap) {
            const targetCount = Math.min(20, Math.max(5, Number(room.total_questions || 8)))
            const participantSummary = lowest.allLabels.slice(0, 4).join(', ')
            const balancedQuestions = await getQuestionsForMatch({
              theme: room.theme || 'conhecimentos_gerais',
              difficulty: room.difficulty || 'medium',
              count: targetCount + 1,
              playerId: room.host_player_id,
              playerIds,
              grade: lowest.label,
              participantGrades: participantSummary
                ? `${participantSummary} (calibrado para ${lowest.label})`
                : lowest.label,
              participantGradeContexts: participantContexts.map(pc => ({
                playerId: pc.playerId,
                gradeYear: pc.info.year,
                isEarlyChildhood: pc.info.isEarlyChildhood,
              })),
              gradeGap: lowest.gradeGap,
              autoBalance: true,
              strictGradeMatch: true,
              includeSimulados: room.theme === 'simulados',
              mode: room.mode,
              turmaNome: lowest.gradeGap === 0 ? room.turma_nome || undefined : undefined,
            })

            await replaceRoomQuestions(sb, roomId, balancedQuestions)
          }
        }
      }

      const { data: updatedRoom } = await sb
        .from('play_live_rooms')
        .update({
          status: 'playing',
          current_question: 0,
          auto_balance_grade: room.auto_balance ? balancedGradeLabel : null,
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

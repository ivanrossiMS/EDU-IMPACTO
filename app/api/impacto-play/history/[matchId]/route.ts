import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { loadMatchPowerConfig } from '@/lib/impacto-play/powerConfig'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import {
  buildRoomHistoryDetail,
  type RoomParticipantProfileMeta,
} from '@/lib/impacto-play/roomHistory'
import { buildUnifiedDuelDetail } from '@/lib/impacto-play/unifiedHistory'

export const dynamic = 'force-dynamic'

async function loadProfilesMap(sb: any, playerIds: string[]) {
  const profileMap = new Map<string, RoomParticipantProfileMeta>()
  const uniqueIds = Array.from(new Set(playerIds.filter(Boolean)))
  if (uniqueIds.length === 0) return profileMap

  const [{ data: profs }, passivesMap] = await Promise.all([
    sb
      .from('play_profiles')
      .select(
        'player_id, turma, serie, level, duel_wins, selected_avatar_url, selected_background_url, selected_border_url, equipped_sticker_urls'
      )
      .in('player_id', uniqueIds),
    loadPlayerPassivesBatch(sb, uniqueIds),
  ])

  for (const pr of profs || []) {
    profileMap.set(String(pr.player_id), {
      turma: String(pr.turma || ''),
      serie: String(pr.serie || ''),
      level: Number(pr.level || 1),
      duelWins: Number(pr.duel_wins || 0),
      avatarCompose: {
        avatarUrl: pr.selected_avatar_url || '/play/avatars/default-impacto.png',
        backgroundUrl: pr.selected_background_url || undefined,
        borderUrl: pr.selected_border_url || undefined,
        stickerUrls: Array.isArray(pr.equipped_sticker_urls) ? pr.equipped_sticker_urls : [],
        passivePowers: passivesMap.get(String(pr.player_id)) || [],
      },
    })
  }
  return profileMap
}

export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ matchId: string }> }
) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const kindParam = (searchParams.get('kind') || '').trim()
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const { matchId } = await ctx.params
    const sb = getAdminClient()

    let resolvedKind: 'duel' | 'room' | null =
      kindParam === 'duel' ? 'duel' : kindParam === 'room' ? 'room' : null

    let duelRow: any = null
    let roomRow: any = null

    if (!resolvedKind || resolvedKind === 'duel') {
      const { data } = await sb.from('play_duels').select('*').eq('id', matchId).maybeSingle()
      if (data) {
        duelRow = data
        resolvedKind = 'duel'
      }
    }

    if (!duelRow && (!resolvedKind || resolvedKind === 'room')) {
      const { data } = await sb.from('play_live_rooms').select('*').eq('id', matchId).maybeSingle()
      if (data) {
        roomRow = data
        resolvedKind = 'room'
      }
    }

    if (!resolvedKind || (!duelRow && !roomRow)) {
      return NextResponse.json({ error: 'Partida não encontrada no histórico.' }, { status: 404 })
    }

    if (resolvedKind === 'duel' && duelRow) {
      const isParticipant =
        String(duelRow.challenger_id) === actor.playerId ||
        String(duelRow.challenged_id || '') === actor.playerId
      if (!isParticipant && !actor.isStaff) {
        return NextResponse.json(
          { error: 'Você não tem permissão para visualizar este histórico.' },
          { status: 403 }
        )
      }

      if (duelRow.status !== 'completed') {
        return NextResponse.json({
          kind: 'duel',
          inProgress: true,
          duelSummary: {
            id: String(duelRow.id),
            mode: duelRow.mode,
            theme: duelRow.theme,
            difficulty: duelRow.difficulty,
            questionCount: duelRow.question_count,
            status: duelRow.status,
            challengerName: duelRow.challenger_name,
            challengedName: duelRow.challenged_name,
            createdAt: duelRow.created_at,
          },
          actor: {
            playerId: actor.playerId,
            actorRole: actor.actorRole,
            isStaff: actor.isStaff,
            isGuardianReadOnly: actor.isGuardianReadOnly,
            displayName: actor.displayName,
          },
        })
      }

      const [{ data: questions }, profileMap, powerConfig] = await Promise.all([
        sb
          .from('play_duel_questions')
          .select('*')
          .eq('duel_id', matchId)
          .order('sort_order', { ascending: true }),
        loadProfilesMap(sb, [
          String(duelRow.challenger_id || ''),
          String(duelRow.challenged_id || ''),
        ]),
        loadMatchPowerConfig(sb, duelRow, duelRow.mode || 'challenge'),
      ])

      const detail = buildUnifiedDuelDetail({
        duel: duelRow,
        questions: questions || [],
        actorPlayerId: actor.playerId,
        powerConfig,
        profileMap,
      })

      if (!detail) {
        return NextResponse.json({ error: 'Detalhes indisponíveis.' }, { status: 400 })
      }

      return NextResponse.json({
        kind: 'duel',
        inProgress: false,
        detail,
        actor: {
          playerId: actor.playerId,
          actorRole: actor.actorRole,
          isStaff: actor.isStaff,
          isGuardianReadOnly: actor.isGuardianReadOnly,
          displayName: actor.displayName,
        },
      })
    }

    // Room branch
    if (!roomRow) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }
    if (roomRow.status !== 'finished') {
      return NextResponse.json(
        { error: 'O histórico completo fica disponível somente após o encerramento da sala.' },
        { status: 400 }
      )
    }

    const [{ data: players }, { data: questions }] = await Promise.all([
      sb
        .from('play_live_players')
        .select('*')
        .eq('room_id', matchId)
        .order('detailed_score', { ascending: false }),
      sb
        .from('play_live_questions')
        .select('*')
        .eq('room_id', matchId)
        .order('sort_order', { ascending: true }),
    ])

    const playerRows = players || []
    const isHost = String(roomRow.host_player_id) === actor.playerId
    const isParticipant = playerRows.some(p => String(p.player_id) === actor.playerId)

    if (!isHost && !isParticipant && !actor.isStaff) {
      return NextResponse.json(
        { error: 'Você não tem permissão para visualizar o histórico desta sala.' },
        { status: 403 }
      )
    }

    const [profileMap, powerConfig] = await Promise.all([
      loadProfilesMap(
        sb,
        playerRows.map(p => String(p.player_id))
      ),
      loadMatchPowerConfig(sb, roomRow, roomRow.mode),
    ])

    const history = buildRoomHistoryDetail({
      room: roomRow,
      players: playerRows,
      questions: questions || [],
      actorPlayerId: actor.playerId,
      canViewAllParticipantAnswers: Boolean(actor.isStaff),
      canViewOpponentSummaryPerQuestion: Boolean(!actor.isStaff && roomRow.mode !== 'classroom'),
      powerConfig,
      profileMap,
    })

    if (!history) {
      return NextResponse.json({ error: 'Histórico indisponível.' }, { status: 400 })
    }

    return NextResponse.json({
      kind: 'room',
      inProgress: false,
      history,
      actor: {
        playerId: actor.playerId,
        actorRole: actor.actorRole,
        isStaff: actor.isStaff,
        isGuardianReadOnly: actor.isGuardianReadOnly,
        displayName: actor.displayName,
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/history/[matchId] GET]', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar detalhes da partida.' },
      { status: 500 }
    )
  }
}

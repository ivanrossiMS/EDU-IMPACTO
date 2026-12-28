import { NextResponse, type NextRequest } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { loadMatchPowerConfig } from '@/lib/impacto-play/powerConfig'
import { capEquippedStickers } from '@/lib/impacto-play/playConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { loadPlayerPassivesBatch } from '@/lib/impacto-play/passivePowersServer'
import {
  buildRoomHistoryDetail,
  type RoomParticipantProfileMeta,
} from '@/lib/impacto-play/roomHistory'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ roomId: string }> }
) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  try {
    const { roomId } = await ctx.params
    const sb = getAdminClient()

    const [{ data: room }, { data: players }, { data: questions }] = await Promise.all([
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
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }

    if (room.status !== 'finished') {
      return NextResponse.json(
        { error: 'O histórico completo fica disponível somente após o encerramento da sala.' },
        { status: 400 }
      )
    }

    const playerRows = players || []
    const isHost = String(room.host_player_id) === actor.playerId
    const isParticipant = playerRows.some(p => String(p.player_id) === actor.playerId)

    if (!isHost && !isParticipant && !actor.isStaff) {
      return NextResponse.json(
        { error: 'Você não tem permissão para visualizar o histórico desta sala.' },
        { status: 403 }
      )
    }

    const playerIds = Array.from(
      new Set(playerRows.map(p => String(p.player_id)).filter(Boolean))
    )
    const profileMap = new Map<string, RoomParticipantProfileMeta>()

    const cfg = await getImpactoPlayConfig()

    if (playerIds.length > 0) {
      const [{ data: profs }, passivesMap] = await Promise.all([
        sb
          .from('play_profiles')
          .select(
            'player_id, turma, serie, level, duel_wins, selected_avatar_url, selected_background_url, selected_border_url, equipped_sticker_urls'
          )
          .in('player_id', playerIds),
        room.mode === 'classroom'
          ? Promise.resolve(new Map())
          : loadPlayerPassivesBatch(sb, playerIds, {
              passivePowersEnabled: cfg.rules.passivePowersEnabled,
              maxActive: cfg.rules.maxActivePassivePowers,
            }),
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
            stickerUrls: capEquippedStickers(pr.equipped_sticker_urls, cfg.rules.maxEquippedStickers),
            passivePowers: passivesMap.get(String(pr.player_id)) || [],
          },
        })
      }
    }

    const powerConfig = await loadMatchPowerConfig(sb, room, room.mode)
    const detail = buildRoomHistoryDetail({
      room,
      players: playerRows,
      questions: questions || [],
      actorPlayerId: actor.playerId,
      canViewAllParticipantAnswers: Boolean(actor.isStaff),
      canViewOpponentSummaryPerQuestion: Boolean(!actor.isStaff && room.mode !== 'classroom'),
      powerConfig,
      profileMap,
    })

    if (!detail) {
      return NextResponse.json({ error: 'Histórico indisponível.' }, { status: 400 })
    }

    return NextResponse.json({
      history: detail,
      actor: {
        playerId: actor.playerId,
        actorRole: actor.actorRole,
        isStaff: actor.isStaff,
        isGuardianReadOnly: actor.isGuardianReadOnly,
        displayName: actor.displayName,
      },
    })
  } catch (err: any) {
    console.error('[impacto-play/rooms/[roomId]/history GET]', err)
    return NextResponse.json(
      { error: err?.message || 'Erro ao carregar detalhes da sala.' },
      { status: 500 }
    )
  }
}

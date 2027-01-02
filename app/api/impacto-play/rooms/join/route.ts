import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolveStudentGradeInfo } from '@/lib/impacto-play/gradeResolution'
import {
  isPublicOpenRoomCode,
  resolveLowestGradeFromParticipants,
  sanitizeRoomForClient,
  type ParticipantGradeSource,
} from '@/lib/impacto-play/roomBalancing'
import { loadMatchPowerConfig } from '@/lib/impacto-play/powerConfig'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { capEquippedStickers } from '@/lib/impacto-play/playConfig'
import { notifyPvpRoomOpponentJoined } from '@/lib/impacto-play/pushEngine'
import { resolveEffectiveActivePassivesForMatch } from '@/lib/impacto-play/passivePowersServer'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isMirrorSession) {
    return NextResponse.json(
      { error: 'Modo Visualização (Espelhar): não é possível entrar em salas pela conta do aluno.' },
      { status: 403 }
    )
  }

  if (actor.isGuardianReadOnly) {
    return NextResponse.json({ error: 'Responsáveis não podem entrar em salas de jogo.' }, { status: 403 })
  }

  try {
    const body = await request.json()
    const code = String(body.code || '').trim()
    const roomId = String(body.roomId || '').trim()

    if (!code && !roomId) {
      return NextResponse.json({ error: 'Informe o PIN ou ID da sala.' }, { status: 400 })
    }

    const cfg = await getImpactoPlayConfig()
    if (!actor.isStaff && !cfg.rules.liveRoomsJoinEnabled) {
      return NextResponse.json(
        { error: 'A entrada em salas ao vivo está temporariamente pausada pela coordenação.' },
        { status: 403 }
      )
    }

    const sb = getAdminClient()
    let query = sb.from('play_live_rooms').select('*')
    if (roomId) {
      query = query.eq('id', roomId)
    } else {
      if (isPublicOpenRoomCode(code)) {
        return NextResponse.json({ error: 'PIN inválido.' }, { status: 400 })
      }
      query = query.eq('code', code)
    }

    const { data: room, error } = await query.maybeSingle()
    if (error || !room || (!roomId && !room.is_private && room.mode !== 'classroom')) {
      return NextResponse.json({ error: 'Sala não encontrada. Confira o PIN digitado.' }, { status: 404 })
    }

    if (room.status === 'finished') {
      return NextResponse.json({ error: 'Esta partida já foi encerrada.' }, { status: 400 })
    }

    // Check existing membership (idempotent rejoin!)
    const { data: existingPlayer } = await sb
      .from('play_live_players')
      .select('*')
      .eq('room_id', room.id)
      .eq('player_id', actor.playerId)
      .maybeSingle()

    if (existingPlayer) {
      if (existingPlayer.has_forfeit) {
        return NextResponse.json({ error: 'Você desistiu desta sala anteriormente.' }, { status: 403 })
      }
      const pCfg = await loadMatchPowerConfig(sb, room, room.mode)
      return NextResponse.json({
        room: sanitizeRoomForClient({ ...room, powers_enabled: pCfg.powersEnabled, allowed_powers: pCfg.allowedPowers }),
        player: existingPlayer,
      })
    }

    if (room.status !== 'waiting' && room.mode !== 'classroom') {
      return NextResponse.json({ error: 'Este duelo já começou.' }, { status: 400 })
    }

    const { data: currentPlayers } = await sb
      .from('play_live_players')
      .select('id, team')
      .eq('room_id', room.id)

    const maxPlayers = room.mode === 'classroom' ? 150 : room.mode === '2v2' ? 4 : 2
    if ((currentPlayers?.length || 0) >= maxPlayers) {
      return NextResponse.json({ error: 'A sala já está lotada!' }, { status: 400 })
    }

    // Host of classroom mode stays as spectator/telão, not a player
    if (room.mode === 'classroom' && room.host_player_id === actor.playerId) {
      const pCfg = await loadMatchPowerConfig(sb, room, room.mode)
      return NextResponse.json({
        room: sanitizeRoomForClient({ ...room, powers_enabled: pCfg.powersEnabled, allowed_powers: pCfg.allowedPowers }),
        isHostTelao: true,
      })
    }

    if (actor.isStaff && body?.asSpectator === true) {
      const pCfg = await loadMatchPowerConfig(sb, room, room.mode)
      return NextResponse.json({
        room: sanitizeRoomForClient({ ...room, powers_enabled: pCfg.powersEnabled, allowed_powers: pCfg.allowedPowers }),
        isHostTelao: room.mode === 'classroom' && room.host_player_id === actor.playerId,
        isStaffObserver: true,
      })
    }

    const [profile, activePassives] = await Promise.all([
      ensurePlayProfile(actor),
      resolveEffectiveActivePassivesForMatch(sb, actor.playerId, room.mode),
    ])
    const myGradeInfo = resolveStudentGradeInfo({
      serie: actor.serie,
      turma: actor.turma,
      profileSerie: profile.serie,
    })
    const mySerie = myGradeInfo.isExplicit ? myGradeInfo.label : actor.serie || profile.serie || ''
    const teamCountA = (currentPlayers || []).filter((p: any) => p.team === 'A').length
    const teamCountB = (currentPlayers || []).filter((p: any) => p.team === 'B').length
    const team = room.mode === '2v2' ? (teamCountA <= teamCountB ? 'A' : 'B') : 'A'

    const { data: insertedPlayer, error: pErr } = await sb
      .from('play_live_players')
      .insert({
        room_id: room.id,
        player_id: actor.playerId,
        player_name: actor.displayName,
        class_name: actor.turma || profile.turma || '',
        level: profile.level || 1,
        avatar_compose: {
          avatarUrl: profile.selected_avatar_url,
          backgroundUrl: profile.selected_background_url || undefined,
          borderUrl: profile.selected_border_url || undefined,
          stickerUrls: capEquippedStickers(profile.equipped_sticker_urls, cfg.rules.maxEquippedStickers),
          passivePowers: activePassives,
          serie: mySerie,
        },
        team,
        is_ready: room.mode === 'classroom', // In Kahoot mode, entering means ready!
      })
      .select('*')
      .single()

    if (pErr) throw pErr

    // Atualiza prévia da menor série da sala em tempo real quando Balancear por turma estiver ativo
    let finalRoom = room
    if (room.auto_balance) {
      const { data: roomPlayers } = await sb
        .from('play_live_players')
        .select('player_id, class_name, avatar_compose')
        .eq('room_id', room.id)

      const ids = (roomPlayers || []).map((p: any) => p.player_id).filter(Boolean)
      const { data: profs } = ids.length
        ? await sb.from('play_profiles').select('player_id, serie, turma').in('player_id', ids)
        : { data: [] }

      const participants: ParticipantGradeSource[] = (roomPlayers || []).map((p: any) => {
        const prof = (profs || []).find((pr: any) => pr.player_id === p.player_id)
        return {
          serie: p.avatar_compose?.serie || prof?.serie,
          turma: p.class_name || prof?.turma,
          className: p.class_name,
          profileSerie: prof?.serie,
          profileTurma: prof?.turma,
        }
      })
      if (room.mode !== 'classroom' && room.serie_nome) {
        participants.push({ serie: room.serie_nome })
      }
      const lowest = resolveLowestGradeFromParticipants(participants)
      if (lowest) {
        const { data: updatedRoom } = await sb
          .from('play_live_rooms')
          .update({ auto_balance_grade: lowest.label })
          .eq('id', room.id)
          .select('*')
          .single()
        if (updatedRoom) finalRoom = updatedRoom
      }
    }

    const pCfg = await loadMatchPowerConfig(sb, finalRoom, finalRoom.mode)

    if (finalRoom.mode !== 'classroom') {
      void notifyPvpRoomOpponentJoined({
        room: finalRoom,
        joinerPlayerId: actor.playerId,
        joinerName: actor.displayName,
      })
    }

    return NextResponse.json({
      room: sanitizeRoomForClient({ ...finalRoom, powers_enabled: pCfg.powersEnabled, allowed_powers: pCfg.allowedPowers }),
      player: insertedPlayer,
      isStaffPlayer: Boolean(actor.isStaff),
    })
  } catch (err: any) {
    console.error('[impacto-play/rooms/join]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao entrar na sala.' }, { status: 500 })
  }
}

import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { ensurePlayProfile, resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import {
  isGeoLobbyRoom,
  reconcileGeoRoomState,
} from '@/lib/impacto-play/geoguess/roomLifecycle'
import {
  addOrRefreshGeoRoomParticipant,
  createGeoSessionToken,
  finalizeGeoMatchForPlayer,
  loadGeoCosmeticsSafe,
  loadGeoRoom,
  resolveRoomDestination,
  sanitizeRoomForClient,
  saveGeoRoom,
  withRoomLock,
} from '@/lib/impacto-play/geoguess/storageServer'
import { warmGeoMediaTiles } from '@/lib/impacto-play/geoguess/mediaProxyCache'
import { notifyGeoDuelOpponentJoined } from '@/lib/impacto-play/pushEngine'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const body = await request.json().catch(() => ({}))
    const lookup = String(body?.roomId || body?.code || '').trim()
    if (!lookup) {
      return NextResponse.json({ error: 'Informe o código PIN ou ID da sala.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const initialRoom = await loadGeoRoom(sb, lookup)
    if (!initialRoom) {
      return NextResponse.json({ error: 'Sala não encontrada ou já encerrada.' }, { status: 404 })
    }

    return await withRoomLock(initialRoom.id, async () => {
      const room = (await loadGeoRoom(sb, initialRoom.id)) || initialRoom
      const nowMs = Date.now()
      const rec = reconcileGeoRoomState(room, nowMs)
      const participants = room.room_config?.participants || []
      const existingMe = participants.find(p => p.playerId === actor.playerId)
      if (room.status === 'finished') {
        if (rec.mutated || rec.shouldClose) await saveGeoRoom(sb, room)
        const canViewFinished =
          actor.isStaff ||
          room.host_player_id === actor.playerId ||
          Boolean(existingMe)
        if (!canViewFinished) {
          return NextResponse.json({ error: 'Sala não encontrada ou já encerrada.' }, { status: 404 })
        }
        const anyMatchSub = participants.some(p => Object.keys(p.roundSubmissions || {}).length > 0)
        if (existingMe && room.started_at && anyMatchSub) {
          try {
            const { data: existingReceipt } = await sb
              .from('configuracoes')
              .select('valor')
              .eq('chave', `play_geoguess_match_receipt:${actor.playerId}:${room.id}`)
              .maybeSingle()
            if (!existingReceipt?.valor) {
              const profile = await ensurePlayProfile(actor)
              const cosRes = await loadGeoCosmeticsSafe(sb, actor.playerId, profile)
              await finalizeGeoMatchForPlayer({
                sb,
                room,
                playerId: actor.playerId,
                playerName: actor.displayName,
                turma: actor.turma,
                avatarCompose: {
                  avatarUrl: profile?.selected_avatar_url,
                  backgroundUrl: profile?.selected_background_url,
                  borderUrl: profile?.selected_border_url,
                  stickerUrls: profile?.equipped_sticker_urls,
                },
                geoCosmetics: cosRes.cosmetics,
              })
            }
          } catch {}
        }
        const sessionToken = createGeoSessionToken(actor.playerId, room.id)
        const sanitized = await sanitizeRoomForClient(sb, room, actor.playerId)
        return NextResponse.json({
          room: sanitized,
          sessionToken,
          isSpectator: !existingMe || Boolean(existingMe?.hasLeft),
          actor: {
            playerId: actor.playerId,
            displayName: actor.displayName,
            isStaff: Boolean(actor.isStaff),
            isGuardianReadOnly: Boolean(actor.isGuardianReadOnly),
            isMirrorSession: Boolean(actor.isMirrorSession),
          },
        })
      }
      if (!isGeoLobbyRoom(room) && !actor.isStaff && room.host_player_id !== actor.playerId) {
        return NextResponse.json({ error: 'Esta é uma expedição solo privada.' }, { status: 403 })
      }

      const invitedId = room.room_config?.invitedPlayerId
      const isRematchInvited = Boolean(
        Array.isArray(room.room_config?.rematchParticipantIds) &&
          room.room_config.rematchParticipantIds.includes(actor.playerId)
      )
      if (
        !actor.isStaff &&
        invitedId &&
        invitedId !== actor.playerId &&
        room.host_player_id !== actor.playerId &&
        !isRematchInvited
      ) {
        return NextResponse.json({ error: 'Este duelo é exclusivo para o jogador desafiado.' }, { status: 403 })
      }

      const asSpectator = Boolean(actor.isStaff && body?.asSpectator === true)
      const joinRes = await addOrRefreshGeoRoomParticipant({
        sb,
        room,
        actor,
        nowMs,
        asSpectator,
      })
      if (!joinRes.ok) {
        return NextResponse.json({ error: joinRes.error }, { status: joinRes.status })
      }

      if (rec.mutated || joinRes.shouldSave) {
        await saveGeoRoom(sb, room)
      }

      if (joinRes.joinedAsNewParticipant && room.mode === 'duelo_geografico') {
        void notifyGeoDuelOpponentJoined({
          room,
          joinerPlayerId: actor.playerId,
          joinerName: actor.displayName,
        })
      }

      const activeHumansNow = (room.room_config?.participants || []).filter(p => !p.isBot && !p.hasLeft)
      if (room.status === 'waiting' && activeHumansNow.length >= 2 && room.rounds_payload?.[0]) {
        const r0Meta = room.rounds_payload[0]
        void resolveRoomDestination(sb, room, r0Meta.destinationId)
          .then(d => warmGeoMediaTiles(d, 4))
          .catch(() => undefined)
      }

      const sessionToken = createGeoSessionToken(actor.playerId, room.id)
      const sanitized = await sanitizeRoomForClient(sb, room, actor.playerId)
      const isActiveParticipant = (room.room_config?.participants || []).some(
        p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId
      )
      return NextResponse.json({
        room: sanitized,
        sessionToken,
        isSpectator:
          Boolean(actor.isGuardianReadOnly) ||
          Boolean(actor.isMirrorSession) ||
          joinRes.leftMatchSpectating ||
          !isActiveParticipant,
        ...(joinRes.leftMatchSpectating ? { leftMatchSpectating: true } : {}),
        actor: {
          playerId: actor.playerId,
          displayName: actor.displayName,
          isStaff: Boolean(actor.isStaff),
          isGuardianReadOnly: Boolean(actor.isGuardianReadOnly),
          isMirrorSession: Boolean(actor.isMirrorSession),
        },
      })
    })
  } catch (err: any) {
    console.error('[geoguess/rooms/join]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao entrar na sala.' }, { status: 500 })
  }
}

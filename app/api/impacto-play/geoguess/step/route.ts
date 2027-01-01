import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { fetchPanoramaxStep } from '@/lib/impacto-play/geoguess/infiniteEngine'
import {
  createGeoMediaToken,
  loadGeoRoom,
  resolveGeoRoomLockKey,
  saveGeoRoom,
  withRoomLock,
} from '@/lib/impacto-play/geoguess/storageServer'

export const dynamic = 'force-dynamic'

const MAX_STEPS_PER_ROUND = 10

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json({ error: 'Modo somente leitura não permite navegar na rua.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const roomId = String(body?.roomId || '').trim()
    const direction = body?.direction === 'prev' ? 'prev' : 'next'
    if (!roomId) return NextResponse.json({ error: 'Sala inválida.' }, { status: 400 })

    const sb = getAdminClient()
    const lockKey = await resolveGeoRoomLockKey(sb, roomId)
    if (!lockKey) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }

    return await withRoomLock(lockKey, async () => {
      const room = await loadGeoRoom(sb, lockKey)
      if (!room || room.status !== 'playing') {
        return NextResponse.json({ error: 'A partida não está em andamento.' }, { status: 409 })
      }
      if (!room.room_config?.useInfiniteEngine || room.room_config?.allowStreetWalk === false) {
        return NextResponse.json(
          { error: 'Navegação na rua desativada para esta partida (modo No-Move).' },
          { status: 403 }
        )
      }

      const me = (room.room_config?.participants || []).find(
        p => !p.isBot && !p.hasLeft && p.playerId === actor.playerId
      )
      if (!me) {
        return NextResponse.json({ error: 'Você não está ativo nesta partida.' }, { status: 403 })
      }
      if (me.eliminatedRound !== null) {
        return NextResponse.json({ error: 'Jogadores eliminados não podem avançar na rua.' }, { status: 403 })
      }

      const activeRoundIdx = room.mode === 'corrida_global' ? (me.currentRoundIndex ?? 0) : room.current_round
      const rKey = String(activeRoundIdx)
      const stepKey = `${actor.playerId}:${rKey}`
      const rMeta = room.rounds_payload[activeRoundIdx]
      if (!rMeta) return NextResponse.json({ error: 'Rodada inválida.' }, { status: 400 })

      const dyn = room.room_config?.dynamicDestinations?.[rMeta.destinationId]
      if (!dyn) {
        return NextResponse.json({ error: 'Navegação na rua disponível apenas no modo Street View 360°.' }, { status: 400 })
      }

      room.room_config.stepStates = room.room_config.stepStates || {}
      const currentState = room.room_config.stepStates[stepKey] || {
        currentImageUrl: dyn.imageUrl,
        currentImageHdUrl: dyn.imageHdUrl || null,
        currentTileTemplate: dyn.tileTemplate || null,
        currentTileCols: dyn.tileCols ?? null,
        currentTileRows: dyn.tileRows ?? null,
        prevUrl: dyn.streetPrevUrl || null,
        nextUrl: dyn.streetNextUrl || null,
        isPanorama360: Boolean(dyn.isPanorama360),
        headingDeg: dyn.headingDeg ?? null,
        stepCount: 0,
      }

      if (currentState.stepCount >= MAX_STEPS_PER_ROUND) {
        return NextResponse.json({ error: 'Limite de passos na rua atingido nesta rodada.' }, { status: 400 })
      }

      const targetItemUrl = direction === 'prev' ? currentState.prevUrl : currentState.nextUrl
      if (!targetItemUrl) {
        return NextResponse.json({ error: 'Não há mais fotos nessa direção da rua.' }, { status: 404 })
      }

      const nextStep = await fetchPanoramaxStep(targetItemUrl)
      if (!nextStep) {
        return NextResponse.json({ error: 'Não foi possível carregar o próximo ponto da rua.' }, { status: 502 })
      }

      const updatedState = {
        currentImageUrl: nextStep.imageUrl,
        currentImageHdUrl: nextStep.imageHdUrl || null,
        currentTileTemplate: nextStep.tileTemplate || null,
        currentTileCols: nextStep.tileCols ?? null,
        currentTileRows: nextStep.tileRows ?? null,
        prevUrl: nextStep.prevUrl,
        nextUrl: nextStep.nextUrl,
        isPanorama360: nextStep.isPanorama360,
        headingDeg: nextStep.headingDeg,
        stepCount: currentState.stepCount + 1,
      }
      room.room_config.stepStates[stepKey] = updatedState
      await saveGeoRoom(sb, room)

      const hasTileGrid = Boolean(
        updatedState.currentTileTemplate &&
          updatedState.currentTileCols &&
          updatedState.currentTileRows
      )
      return NextResponse.json({
        mediaToken: createGeoMediaToken(
          rMeta.destinationId,
          'primary',
          room.id,
          updatedState.stepCount,
          undefined,
          actor.playerId
        ),
        hasHdImage: Boolean(updatedState.currentImageHdUrl || hasTileGrid),
        tileGrid: hasTileGrid
          ? { cols: updatedState.currentTileCols!, rows: updatedState.currentTileRows! }
          : null,
        isPanorama360: updatedState.isPanorama360,
        headingDeg: updatedState.headingDeg,
        hasPrevStep: Boolean(updatedState.prevUrl),
        hasNextStep: Boolean(updatedState.nextUrl),
        stepIndex: updatedState.stepCount,
        maxSteps: MAX_STEPS_PER_ROUND,
      })
    })
  } catch (err: any) {
    console.error('[geoguess/step POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao avançar na rua.' }, { status: 500 })
  }
}

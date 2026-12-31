import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  activateGeoPower,
  loadGeoRoom,
  resolveGeoRoomLockKey,
  withRoomLock,
} from '@/lib/impacto-play/geoguess/storageServer'
import type { GeoPowerId } from '@/lib/impacto-play/geoguess/types'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  if (actor.isStaff || actor.isGuardianReadOnly || actor.isMirrorSession) {
    return NextResponse.json({ error: 'Apenas jogadores ativos podem usar poderes.' }, { status: 403 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const roomId = String(body?.roomId || '').trim()
    const powerId = String(body?.powerId || '').trim() as GeoPowerId
    const pinLat = typeof body?.pinLat === 'number' ? body.pinLat : null
    const pinLng = typeof body?.pinLng === 'number' ? body.pinLng : null

    if (!roomId || !powerId) {
      return NextResponse.json({ error: 'Sala e poder são obrigatórios.' }, { status: 400 })
    }

    const sb = getAdminClient()
    const lockKey = await resolveGeoRoomLockKey(sb, roomId)
    if (!lockKey) {
      return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
    }
    return await withRoomLock(lockKey, async () => {
      const [room, cfg] = await Promise.all([
        loadGeoRoom(sb, lockKey),
        getImpactoPlayConfig(),
      ])
      if (!room) {
        return NextResponse.json({ error: 'Sala não encontrada.' }, { status: 404 })
      }

      const res = await activateGeoPower({
        sb,
        room,
        playerId: actor.playerId,
        powerId,
        pinLat,
        pinLng,
        cfg,
      })

      if (!res.ok) {
        return NextResponse.json({ error: res.error || 'Não foi possível ativar o poder.' }, { status: 400 })
      }

      return NextResponse.json({
        result: res.result,
        energyRemaining: res.energyRemaining,
      })
    })
  } catch (err: any) {
    console.error('[geoguess/power POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao ativar poder.' }, { status: 500 })
  }
}

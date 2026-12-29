import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { resolvePlayActor } from '@/lib/impacto-play/serverAuth'
import { closeSnakeRoomInStore } from '@/lib/impacto-play/snake/snakeRoomServer'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { actor, errorResponse } = await resolvePlayActor(request)
  if (errorResponse || !actor) return errorResponse!

  try {
    const body = await request.json().catch(() => ({}))
    const roomId = String(body?.roomId || '').trim()
    if (!roomId) {
      return NextResponse.json({ error: 'roomId obrigatório.' }, { status: 400 })
    }

    const sb = getAdminClient()
    await closeSnakeRoomInStore(sb, roomId)
    return NextResponse.json({ success: true, closedRoomId: roomId })
  } catch (err: any) {
    console.error('[impacto-play/snake/rooms/close POST]', err)
    return NextResponse.json({ error: err?.message || 'Erro ao encerrar sala Snake.' }, { status: 500 })
  }
}

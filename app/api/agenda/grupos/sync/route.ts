import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { reconcileAllTurmasToAgendaGrupos } from '@/lib/server/syncTurmasAgendaGrupos'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json().catch(() => ({}))
    const ano = body?.ano ? String(body.ano).trim() : undefined
    const pruneOrphans = body?.pruneOrphans !== undefined ? Boolean(body.pruneOrphans) : true

    const result = await reconcileAllTurmasToAgendaGrupos({ ano, pruneOrphans })
    return NextResponse.json(
      { ok: true, ...result },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    )
  } catch (err: any) {
    console.error('[POST /api/agenda/grupos/sync]', err)
    return NextResponse.json({ error: err.message || 'Erro ao sincronizar turmas.' }, { status: 500 })
  }
}

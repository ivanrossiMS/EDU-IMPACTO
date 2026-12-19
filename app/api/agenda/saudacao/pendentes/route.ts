import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import {
  dispatchSaudacoesForStudents,
  listPendingSaudacaoStudents,
} from '@/lib/server/saudacaoHelper'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const info = await listPendingSaudacaoStudents()
    return NextResponse.json({
      saudacaoAtiva: info.saudacaoAtiva,
      totalActive: info.totalActive,
      alreadyGreetedCount: info.alreadyGreetedCount,
      pendingCount: info.pendingCount,
      pendingStudents: info.pendingStudents.slice(0, 50),
    })
  } catch (e: any) {
    console.error('[GET /api/agenda/saudacao/pendentes]', e)
    return NextResponse.json({ error: e.message || 'Erro ao consultar pendências' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json().catch(() => ({}))
    const requestedIds = Array.isArray(body?.alunoIds)
      ? body.alunoIds.map((id: any) => String(id).trim()).filter(Boolean)
      : null

    const info = await listPendingSaudacaoStudents()
    if (!info.saudacaoAtiva) {
      return NextResponse.json(
        {
          error:
            'A Mensagem de Saudação está desativada. Ative-a primeiro nas configurações antes de disparar.',
        },
        { status: 400 }
      )
    }

    const targets = requestedIds
      ? info.pendingStudents.filter(s => requestedIds.includes(s.id))
      : info.pendingStudents

    const result = await dispatchSaudacoesForStudents(targets, {
      sendPush: true,
      senderUserId: user?.id,
    })

    return NextResponse.json({
      ok: true,
      pendingBefore: targets.length,
      sentCount: result.sentCount,
      skippedExistingCount: result.skippedExistingCount,
      comunicadoIds: result.comunicadoIds,
    })
  } catch (e: any) {
    console.error('[POST /api/agenda/saudacao/pendentes]', e)
    return NextResponse.json(
      { error: e.message || 'Erro ao disparar saudações pendentes' },
      { status: 500 }
    )
  }
}

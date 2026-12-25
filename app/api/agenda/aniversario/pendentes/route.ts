import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { getCampoGrandeDateStr } from '@/lib/server/calendarReminders'
import {
  dispatchAniversarioForStudents,
  invalidateBirthdayAutoCacheForDate,
  listBirthdayStudentsForDate,
} from '@/lib/server/aniversarioHelper'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const url = new URL(request.url)
    const targetDate = url.searchParams.get('date') || getCampoGrandeDateStr()
    const report = await listBirthdayStudentsForDate(targetDate)

    return NextResponse.json({
      aniversarioAtiva: report.aniversarioAtiva,
      horarioEnvio: report.horarioEnvio,
      targetDate: report.targetDate,
      totalBirthdays: report.totalBirthdays,
      alreadySentCount: report.alreadySentCount,
      pendingCount: report.pendingCount,
      pendingStudents: report.pendingStudents.slice(0, 50),
      sentStudents: report.sentStudents.slice(0, 50),
    })
  } catch (e: any) {
    console.error('[GET /api/agenda/aniversario/pendentes]', e)
    return NextResponse.json(
      { error: e?.message || 'Erro ao consultar aniversariantes pendentes' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  const { user, errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json().catch(() => ({}))
    const targetDate = body?.date || getCampoGrandeDateStr()
    const requestedIds = Array.isArray(body?.alunoIds)
      ? body.alunoIds.map((id: any) => String(id).trim()).filter(Boolean)
      : null

    const report = await listBirthdayStudentsForDate(targetDate)
    if (!report.aniversarioAtiva) {
      return NextResponse.json(
        {
          error:
            'O Comunicado de Aniversário está desativado. Ative-o e salve as alterações antes de disparar.',
        },
        { status: 400 }
      )
    }

    const targets = requestedIds
      ? report.pendingStudents.filter(s => requestedIds.includes(s.id))
      : report.pendingStudents

    const result = await dispatchAniversarioForStudents(targets, {
      targetDate,
      sendPush: true,
      senderUserId: user?.id,
    })

    invalidateBirthdayAutoCacheForDate(targetDate)

    return NextResponse.json({
      ok: true,
      targetDate,
      pendingBefore: targets.length,
      sentCount: result.sentCount,
      skippedExistingCount: result.skippedExistingCount,
      comunicadoIds: result.comunicadoIds,
    })
  } catch (e: any) {
    console.error('[POST /api/agenda/aniversario/pendentes]', e)
    return NextResponse.json(
      { error: e?.message || 'Erro ao disparar comunicados de aniversário pendentes' },
      { status: 500 }
    )
  }
}

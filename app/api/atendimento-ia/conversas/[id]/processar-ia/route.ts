import { NextResponse } from 'next/server'
import { requireStaff } from '@/lib/server/authGuard'
import { processConversationAiTurn } from '@/lib/server/atendimento-ia/aiEngine'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireStaff(request)
  if (errorResponse) return errorResponse

  const { id } = await context.params
  const body = await request.json().catch(() => ({}))
  const result = await processConversationAiTurn(id, {
    forceRun: Boolean(body?.forceRun),
    overrideText: body?.overrideText,
  })

  return NextResponse.json(result)
}

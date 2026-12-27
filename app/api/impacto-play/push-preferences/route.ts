import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import {
  getPlayPushOptOutsMap,
  isAnyIdentifierOptedOut,
  setPlayPushPreferenceForKeys,
} from '@/lib/impacto-play/pushPreferences'

export const dynamic = 'force-dynamic'

async function collectCallerPreferenceKeys(req: Request): Promise<{
  keys: string[]
  errorResponse: NextResponse | null
}> {
  const resolved = await resolveUserRole(req)
  if (resolved.errorResponse || !resolved.user) {
    return {
      keys: [],
      errorResponse: resolved.errorResponse || NextResponse.json({ error: 'Não autorizado.' }, { status: 401 }),
    }
  }

  const { user, dbUser } = resolved
  const keys = new Set<string>()
  if (user.id) keys.add(String(user.id))
  if (user.email) keys.add(String(user.email).toLowerCase().trim())
  if (dbUser?.id) keys.add(String(dbUser.id))
  if (dbUser?.auth_id) keys.add(String(dbUser.auth_id))

  const metaRespId = String(user.user_metadata?.responsavel_id || '').trim()
  const metaAlunoId = String(user.user_metadata?.aluno_id || '').trim()
  if (metaRespId) keys.add(`resp:${metaRespId}`)
  if (metaAlunoId && !metaRespId) keys.add(`alu:${metaAlunoId}`)

  try {
    const scope = await resolveFamilyScope(user)
    for (const rId of scope.responsavelIds) {
      if (rId) keys.add(`resp:${rId}`)
    }
    if (scope.responsavelIds.size === 0) {
      for (const aId of scope.alunoIds) {
        if (aId) keys.add(`alu:${aId}`)
      }
    }
  } catch {
    // Non-fatal
  }

  return { keys: Array.from(keys), errorResponse: null }
}

export async function GET(request: Request) {
  const { keys, errorResponse } = await collectCallerPreferenceKeys(request)
  if (errorResponse) return errorResponse

  try {
    const sb = getAdminClient()
    const map = await getPlayPushOptOutsMap(sb)
    const optedOut = isAnyIdentifierOptedOut(keys, map)
    return NextResponse.json({
      enabled: !optedOut,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao consultar preferências de notificação.' },
      { status: 500 }
    )
  }
}

export async function PUT(request: Request) {
  const { keys, errorResponse } = await collectCallerPreferenceKeys(request)
  if (errorResponse) return errorResponse

  try {
    const body = await request.json().catch(() => ({}))
    const enabled = Boolean(body?.enabled)
    const sb = getAdminClient()
    await setPlayPushPreferenceForKeys(keys, enabled, sb)
    return NextResponse.json({
      success: true,
      enabled,
    })
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Erro ao atualizar preferências de notificação.' },
      { status: 500 }
    )
  }
}

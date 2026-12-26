import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import { GUARDIAN_PLAY_COOKIE, resolvePlayActor } from '@/lib/impacto-play/serverAuth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  const cfg = await getImpactoPlayConfig()
  const guardianAccessEnabled = Boolean(cfg.rules.guardianAccessEnabled)

  return NextResponse.json({
    isGuardianUser: Boolean(actor.isGuardianUser),
    isGuardianPlayMode: Boolean(actor.isGuardianPlayMode),
    isGuardianReadOnly: Boolean(actor.isGuardianReadOnly),
    guardianAccessEnabled,
    activeAlunoId: actor.alunoId || actor.playerId,
    displayName: actor.displayName,
    linkedStudents: actor.linkedStudents || [],
  })
}

export async function POST(request: Request) {
  const resolved = await resolveUserRole(request)
  if (resolved.errorResponse || !resolved.user) {
    return resolved.errorResponse || NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  const { user, isStaff, cargo } = resolved
  if (isStaff) {
    return NextResponse.json({ error: 'Recurso exclusivo para responsáveis.' }, { status: 403 })
  }

  const familyScope = await resolveFamilyScope(user)
  const allowedAlunoIds = Array.from(familyScope.alunoIds).map(String)
  const isGuardian = familyScope.responsavelIds.size > 0 && String(cargo).toLowerCase() !== 'aluno'

  if (!isGuardian || allowedAlunoIds.length === 0) {
    return NextResponse.json({ error: 'Perfil de responsável não identificado.' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const enabled = Boolean(body?.enabled)
  const requestedAlunoId = String(body?.alunoId || '').trim()

  if (!enabled) {
    const res = NextResponse.json({
      success: true,
      enabled: false,
      alunoId: null,
    })
    res.cookies.set(GUARDIAN_PLAY_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    })
    return res
  }

  const cfg = await getImpactoPlayConfig()
  if (!cfg.rules.guardianAccessEnabled) {
    return NextResponse.json(
      { error: 'O acesso da família ao Impacto Play está temporariamente pausado pela coordenação.' },
      { status: 403 }
    )
  }

  const targetAlunoId =
    requestedAlunoId && allowedAlunoIds.includes(requestedAlunoId)
      ? requestedAlunoId
      : allowedAlunoIds[0]

  const res = NextResponse.json({
    success: true,
    enabled: true,
    alunoId: targetAlunoId,
  })
  res.cookies.set(GUARDIAN_PLAY_COOKIE, targetAlunoId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  })
  return res
}

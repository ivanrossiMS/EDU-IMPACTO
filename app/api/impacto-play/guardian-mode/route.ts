import { NextResponse } from 'next/server'
import { resolveUserRole, resolveFamilyScope } from '@/lib/server/authGuard'
import { getAdminClient } from '@/lib/server/supabaseAdminSingleton'
import { getImpactoPlayConfig } from '@/lib/impacto-play/playConfigServer'
import {
  canStaffMirrorAgenda,
  GUARDIAN_CONTEXT_COOKIE,
  GUARDIAN_PLAY_COOKIE,
  LEGACY_GUARDIAN_PLAY_COOKIE,
  MIRROR_ALUNO_COOKIE,
  MIRROR_MODE_COOKIE,
  MIRROR_RESP_COOKIE,
  parseCookieValue,
  resolveMirroredGuardianScope,
  resolvePlayActor,
} from '@/lib/impacto-play/serverAuth'

export const dynamic = 'force-dynamic'

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
}

function clearMirrorCookies(res: NextResponse) {
  for (const name of [MIRROR_MODE_COOKIE, MIRROR_ALUNO_COOKIE, MIRROR_RESP_COOKIE]) {
    res.cookies.set(name, '', {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    })
  }
}

function clearGuardianCookies(res: NextResponse, opts?: { keepFamilyContext?: boolean; keepMirror?: boolean }) {
  res.cookies.set(GUARDIAN_PLAY_COOKIE, '', {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  })
  res.cookies.set(LEGACY_GUARDIAN_PLAY_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  })
  if (!opts?.keepFamilyContext) {
    res.cookies.set(GUARDIAN_CONTEXT_COOKIE, '', {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    })
  }
  if (!opts?.keepMirror) {
    clearMirrorCookies(res)
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const requestedAlunoId = searchParams.get('alunoId')
  const forceStaffEntry = searchParams.get('origem') === 'modulo'
  const { actor, errorResponse } = await resolvePlayActor(request, requestedAlunoId)
  if (errorResponse || !actor) return errorResponse!

  const cfg = await getImpactoPlayConfig()
  const guardianAccessEnabled = Boolean(cfg.rules.guardianAccessEnabled)

  const res = NextResponse.json(
    {
      isGuardianUser: Boolean(actor.isGuardianUser),
      isGuardianPlayMode: Boolean(actor.isGuardianPlayMode),
      isGuardianReadOnly: Boolean(actor.isGuardianReadOnly),
      guardianAccessEnabled,
      activeAlunoId: actor.alunoId || actor.playerId,
      displayName: actor.displayName,
      linkedStudents: actor.linkedStudents || [],
      isMirrorSession: Boolean(actor.isMirrorSession),
      mirrorTarget: actor.mirrorTarget || null,
      mirrorGuardianId: actor.mirrorGuardianId || null,
      mirrorGuardianName: actor.mirrorGuardianName || null,
    },
    { headers: NO_CACHE_HEADERS }
  )

  if (!actor.isGuardianPlayMode && parseCookieValue(request.headers.get('cookie'), LEGACY_GUARDIAN_PLAY_COOKIE)) {
    res.cookies.set(LEGACY_GUARDIAN_PLAY_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      expires: new Date(0),
    })
  }

  if (forceStaffEntry && actor.isStaff) {
    clearGuardianCookies(res)
  } else if (actor.isMirrorSession && actor.alunoId) {
    res.cookies.set(GUARDIAN_CONTEXT_COOKIE, String(actor.alunoId), {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12,
    })
    res.cookies.set(MIRROR_MODE_COOKIE, actor.mirrorTarget || 'student', {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12,
    })
    res.cookies.set(MIRROR_ALUNO_COOKIE, String(actor.alunoId), {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12,
    })
    if (actor.mirrorTarget === 'guardian' && actor.mirrorGuardianId) {
      res.cookies.set(MIRROR_RESP_COOKIE, String(actor.mirrorGuardianId), {
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 12,
      })
    } else {
      res.cookies.set(MIRROR_RESP_COOKIE, '', {
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
        expires: new Date(0),
      })
    }
  } else if (!actor.isStaff && actor.isGuardianUser && actor.alunoId) {
    res.cookies.set(GUARDIAN_CONTEXT_COOKIE, String(actor.alunoId), {
      httpOnly: false,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 12,
    })
  }

  return res
}

export async function POST(request: Request) {
  const resolved = await resolveUserRole(request)
  if (resolved.errorResponse || !resolved.user) {
    return resolved.errorResponse || NextResponse.json({ error: 'Não autorizado.' }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))

  // Limpeza explícita do contexto familiar/espelho ao sair ou entrar como colaborador pela seleção de módulo
  if (body?.clearContext || body?.clearMirror) {
    const res = NextResponse.json({ success: true, cleared: true }, { headers: NO_CACHE_HEADERS })
    clearGuardianCookies(res)
    return res
  }

  const { user, isStaff, cargo } = resolved
  const sb = getAdminClient()
  const cookieHeader = request.headers.get('cookie')
  const bodyMirrorRespId = String(body?.espelharResponsavelId || '').trim()
  const cookieMirrorMode = String(parseCookieValue(cookieHeader, MIRROR_MODE_COOKIE) || '').trim()
  const cookieMirrorRespId = String(parseCookieValue(cookieHeader, MIRROR_RESP_COOKIE) || '').trim()
  const effectiveMirrorRespId =
    bodyMirrorRespId || (cookieMirrorMode === 'guardian' ? cookieMirrorRespId : '')

  let allowedAlunoIds: string[] = []
  let isGuardian = false
  let isMirroredGuardian = false

  if (isStaff && effectiveMirrorRespId && (await canStaffMirrorAgenda(sb, resolved))) {
    const mirroredScope = await resolveMirroredGuardianScope(
      sb,
      effectiveMirrorRespId,
      String(body?.alunoId || '').trim()
    )
    allowedAlunoIds = mirroredScope.alunos.map(a => String(a.id))
    isGuardian = allowedAlunoIds.length > 0
    isMirroredGuardian = true
  } else {
    const familyScope = await resolveFamilyScope(user)
    allowedAlunoIds = Array.from(familyScope.alunoIds).map(String)
    isGuardian =
      familyScope.responsavelIds.size > 0 && (isStaff || String(cargo).toLowerCase() !== 'aluno')
  }

  const enabled = Boolean(body?.enabled)
  const requestedAlunoId = String(body?.alunoId || '').trim()

  if (!enabled) {
    const validAlunoId =
      requestedAlunoId && allowedAlunoIds.includes(requestedAlunoId)
        ? requestedAlunoId
        : allowedAlunoIds[0] || null
    const res = NextResponse.json(
      {
        success: true,
        enabled: false,
        alunoId: validAlunoId,
      },
      { headers: NO_CACHE_HEADERS }
    )
    clearGuardianCookies(res, { keepFamilyContext: true, keepMirror: isMirroredGuardian })
    if (validAlunoId) {
      res.cookies.set(GUARDIAN_CONTEXT_COOKIE, validAlunoId, {
        httpOnly: false,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 12,
      })
    }
    return res
  }

  if (!isGuardian || allowedAlunoIds.length === 0) {
    return NextResponse.json({ error: 'Perfil de responsável não identificado.' }, { status: 403, headers: NO_CACHE_HEADERS })
  }

  const targetAlunoId =
    requestedAlunoId && allowedAlunoIds.includes(requestedAlunoId)
      ? requestedAlunoId
      : allowedAlunoIds[0]

  const cfg = await getImpactoPlayConfig()
  if (!cfg.rules.guardianAccessEnabled) {
    return NextResponse.json(
      { error: 'O acesso da família ao Impacto Play está temporariamente pausado pela coordenação.' },
      { status: 403, headers: NO_CACHE_HEADERS }
    )
  }

  const res = NextResponse.json(
    {
      success: true,
      enabled: true,
      alunoId: targetAlunoId,
    },
    { headers: NO_CACHE_HEADERS }
  )
  res.cookies.set(GUARDIAN_PLAY_COOKIE, targetAlunoId, {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  })
  res.cookies.set(LEGACY_GUARDIAN_PLAY_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  })
  res.cookies.set(GUARDIAN_CONTEXT_COOKIE, targetAlunoId, {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 12,
  })
  return res
}

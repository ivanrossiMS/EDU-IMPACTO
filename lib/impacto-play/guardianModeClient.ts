'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { useApp } from '@/lib/context'
import { apiFetch } from '@/lib/api/apiClient'
import { getAgendaDigitalDestination, isFamilyOrStudent } from '@/lib/auth/moduleRouting'

export const GUARDIAN_MODE_CHANGE_EVENT = 'impacto-play:guardian-mode-change'
export const GUARDIAN_PLAY_COOKIE = 'impacto_play_guardian_play_v2'
export const LEGACY_GUARDIAN_PLAY_COOKIE = 'impacto_play_guardian_play_aluno'
export const GUARDIAN_CONTEXT_COOKIE = 'impacto_play_guardian_context_aluno'
export const MIRROR_MODE_COOKIE = 'impacto_play_mirror_mode'
export const MIRROR_ALUNO_COOKIE = 'impacto_play_mirror_aluno'
export const MIRROR_RESP_COOKIE = 'impacto_play_mirror_responsavel'

export type PlayMirrorTarget = 'student' | 'guardian'

export interface LinkedGuardianStudent {
  id: string
  nome: string
  turma: string
  serie: string
  foto?: string | null
}

export interface GuardianModeStatus {
  isGuardianUser: boolean
  isGuardianPlayMode: boolean
  isGuardianReadOnly: boolean
  guardianAccessEnabled: boolean
  activeAlunoId: string
  displayName: string
  linkedStudents: LinkedGuardianStudent[]
  isMirrorSession?: boolean
  mirrorTarget?: PlayMirrorTarget | null
  mirrorGuardianId?: string | null
  mirrorGuardianName?: string | null
}

export interface GuardianModeChangeDetail {
  enabled: boolean
  alunoId: string | null
}

export interface PlayMirrorState {
  active: boolean
  mode: PlayMirrorTarget | null
  alunoId: string
  responsavelId: string
}

export interface ClientPlayContext {
  isFamily: boolean
  isStudent: boolean
  isResponsible: boolean
  isStaff: boolean
  activeAlunoId: string
  isExplicitModuleEntry: boolean
  isMirror: boolean
  mirrorMode: PlayMirrorTarget | null
  mirrorResponsavelId: string
}

const INACTIVE_COOKIE_SENTINELS = new Set(['0', 'false', 'off', 'null', 'undefined'])

export function readClientCookie(name: string): string {
  if (typeof document === 'undefined') return ''
  const prefix = `${name}=`
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      const raw = trimmed.slice(prefix.length)
      let decoded = raw.trim()
      try {
        decoded = decodeURIComponent(raw).trim()
      } catch {
        decoded = raw.trim()
      }
      return INACTIVE_COOKIE_SENTINELS.has(decoded.toLowerCase()) ? '' : decoded
    }
  }
  return ''
}

function writeClientCookie(name: string, value: string, maxAgeSeconds = 60 * 60 * 12): void {
  if (typeof document === 'undefined') return
  const clean = String(value || '').trim()
  if (!clean) {
    deleteClientCookie(name)
    return
  }
  const securePart = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${name}=${encodeURIComponent(clean)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax${securePart}`
}

function deleteClientCookie(name: string): void {
  if (typeof document === 'undefined') return
  const securePart = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : ''
  document.cookie = `${name}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax${securePart}`
  document.cookie = `${name}=; path=/; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`
  if (readClientCookie(name)) {
    document.cookie = `${name}=off; path=/; max-age=${60 * 60 * 12}; SameSite=Lax${securePart}`
  }
}

export function readPlayFamilyContextCookie(): string {
  return readClientCookie(GUARDIAN_CONTEXT_COOKIE)
}

export function writePlayFamilyContextCookie(alunoId: string): void {
  writeClientCookie(GUARDIAN_CONTEXT_COOKIE, alunoId)
}

export function clearPlayMirrorCookies(): void {
  deleteClientCookie(MIRROR_MODE_COOKIE)
  deleteClientCookie(MIRROR_ALUNO_COOKIE)
  deleteClientCookie(MIRROR_RESP_COOKIE)
}

export function writePlayMirrorCookies(params: {
  mode: PlayMirrorTarget
  alunoId?: string | null
  responsavelId?: string | null
}): void {
  writeClientCookie(MIRROR_MODE_COOKIE, params.mode)
  if (params.alunoId) {
    writeClientCookie(MIRROR_ALUNO_COOKIE, String(params.alunoId))
    writeClientCookie(GUARDIAN_CONTEXT_COOKIE, String(params.alunoId))
  } else {
    deleteClientCookie(MIRROR_ALUNO_COOKIE)
  }

  if (params.mode === 'guardian' && params.responsavelId) {
    writeClientCookie(MIRROR_RESP_COOKIE, String(params.responsavelId))
  } else {
    deleteClientCookie(MIRROR_RESP_COOKIE)
  }
}

export function clearPlayFamilyContextCookie(): void {
  deleteClientCookie(GUARDIAN_CONTEXT_COOKIE)
  deleteClientCookie(GUARDIAN_PLAY_COOKIE)
  deleteClientCookie(LEGACY_GUARDIAN_PLAY_COOKIE)
  clearPlayMirrorCookies()
}

export function isStudentOnlyPlayRoute(pathname?: string | null): boolean {
  if (!pathname) return false
  return (
    pathname === '/impacto-play/quiz' ||
    pathname.startsWith('/impacto-play/quiz/') ||
    pathname === '/impacto-play/snake' ||
    pathname.startsWith('/impacto-play/snake/') ||
    pathname.startsWith('/impacto-play/geo/') ||
    pathname.startsWith('/impacto-play/geoguess/') ||
    pathname === '/impacto-play/solo' ||
    pathname.startsWith('/impacto-play/solo/') ||
    pathname === '/impacto-play/avatar' ||
    pathname.startsWith('/impacto-play/avatar/') ||
    pathname === '/impacto-play/arena' ||
    pathname.startsWith('/impacto-play/arena/') ||
    pathname.startsWith('/impacto-play/duelos/')
  )
}

export function resolvePlayMirrorState(
  user?: {
    perfil?: string
    cargo?: string
  } | null,
  searchParams?: { get: (key: string) => string | null } | null
): PlayMirrorState {
  if (!user || isFamilyOrStudent(user)) {
    return { active: false, mode: null, alunoId: '', responsavelId: '' }
  }

  const origem = String(searchParams?.get('origem') || '').trim()
  if (origem === 'modulo') {
    return { active: false, mode: null, alunoId: '', responsavelId: '' }
  }

  const urlEspelharAluno = searchParams?.get('espelhar_aluno') === 'true'
  const urlEspelharResp = String(searchParams?.get('espelhar_responsavel') || '').trim()
  const urlAlunoId = String(searchParams?.get('alunoId') || '').trim()

  if (urlEspelharAluno) {
    return {
      active: Boolean(urlAlunoId || readClientCookie(MIRROR_ALUNO_COOKIE)),
      mode: 'student',
      alunoId: urlAlunoId || readClientCookie(MIRROR_ALUNO_COOKIE),
      responsavelId: '',
    }
  }

  if (urlEspelharResp) {
    return {
      active: true,
      mode: 'guardian',
      alunoId: urlAlunoId || readClientCookie(MIRROR_ALUNO_COOKIE),
      responsavelId: urlEspelharResp,
    }
  }

  const cookieMode = readClientCookie(MIRROR_MODE_COOKIE)
  const cookieAluno = readClientCookie(MIRROR_ALUNO_COOKIE)
  const cookieResp = readClientCookie(MIRROR_RESP_COOKIE)

  if (cookieMode === 'student' && (urlAlunoId || cookieAluno)) {
    return {
      active: true,
      mode: 'student',
      alunoId: urlAlunoId || cookieAluno,
      responsavelId: '',
    }
  }

  if (cookieMode === 'guardian' && cookieResp) {
    return {
      active: true,
      mode: 'guardian',
      alunoId: urlAlunoId || cookieAluno,
      responsavelId: cookieResp,
    }
  }

  return { active: false, mode: null, alunoId: '', responsavelId: '' }
}

export function buildPlayRouteWithContext(
  href: string,
  opts?: {
    alunoId?: string | null
    mirrorMode?: PlayMirrorTarget | null
    espelharResponsavelId?: string | null
  }
): string {
  const cleanHref = String(href || '/impacto-play')
  const alunoId = String(opts?.alunoId || '').trim()
  const mirrorMode = opts?.mirrorMode || null
  const espelharRespId = String(opts?.espelharResponsavelId || '').trim()

  if (!alunoId && !mirrorMode && !espelharRespId) {
    return cleanHref
  }

  const [basePath, existingQuery = ''] = cleanHref.split('?')
  const params = new URLSearchParams(existingQuery)

  if (alunoId) {
    params.set('alunoId', alunoId)
  }

  if (mirrorMode === 'student') {
    params.set('espelhar_aluno', 'true')
    params.delete('espelhar_responsavel')
  } else if (mirrorMode === 'guardian' && espelharRespId) {
    params.set('espelhar_responsavel', espelharRespId)
    params.delete('espelhar_aluno')
  }

  const qs = params.toString()
  return qs ? `${basePath}?${qs}` : basePath
}

export function buildAgendaReturnHref(opts?: {
  alunoId?: string | null
  mirrorMode?: PlayMirrorTarget | null
  espelharResponsavelId?: string | null
  user?: any
}): string {
  const alunoId = String(opts?.alunoId || '').trim()
  const mirrorMode = opts?.mirrorMode || null
  const espelharRespId = String(opts?.espelharResponsavelId || '').trim()

  if (alunoId) {
    const base = `/agenda-digital/${encodeURIComponent(alunoId)}/comunicados`
    if (mirrorMode === 'student') {
      return `${base}?espelhar_aluno=true`
    }
    if (mirrorMode === 'guardian' && espelharRespId) {
      return `${base}?espelhar_responsavel=${encodeURIComponent(espelharRespId)}`
    }
    return base
  }

  return getAgendaDigitalDestination(opts?.user)
}

export function resolveClientPlayFamilyContext(
  user?: {
    perfil?: string
    cargo?: string
    aluno_id?: string
    responsavel_id?: string
    hasDualRole?: boolean
  } | null,
  searchParams?: { get: (key: string) => string | null } | null
): ClientPlayContext {
  const isFamilyAccount = isFamilyOrStudent(user)
  const isPureStudent =
    isFamilyAccount &&
    (user?.cargo === 'Aluno' ||
      user?.perfil === 'Aluno' ||
      Boolean(user?.aluno_id && user?.cargo !== 'Responsável'))

  const urlAlunoId = String(searchParams?.get('alunoId') || '').trim()
  const origem = String(searchParams?.get('origem') || '').trim()
  const cookieAlunoId = readPlayFamilyContextCookie()

  if (isFamilyAccount) {
    return {
      isFamily: true,
      isStudent: isPureStudent,
      isResponsible: !isPureStudent,
      isStaff: false,
      activeAlunoId: urlAlunoId || (isPureStudent ? String(user?.aluno_id || '') : '') || cookieAlunoId,
      isExplicitModuleEntry: false,
      isMirror: false,
      mirrorMode: null,
      mirrorResponsavelId: '',
    }
  }

  if (origem === 'modulo') {
    return {
      isFamily: false,
      isStudent: false,
      isResponsible: false,
      isStaff: Boolean(user),
      activeAlunoId: '',
      isExplicitModuleEntry: true,
      isMirror: false,
      mirrorMode: null,
      mirrorResponsavelId: '',
    }
  }

  const mirror = resolvePlayMirrorState(user, searchParams)
  if (mirror.active && mirror.mode === 'student' && mirror.alunoId) {
    return {
      isFamily: true,
      isStudent: true,
      isResponsible: false,
      isStaff: false,
      activeAlunoId: mirror.alunoId,
      isExplicitModuleEntry: false,
      isMirror: true,
      mirrorMode: 'student',
      mirrorResponsavelId: '',
    }
  }

  if (mirror.active && mirror.mode === 'guardian' && mirror.responsavelId) {
    return {
      isFamily: true,
      isStudent: false,
      isResponsible: true,
      isStaff: false,
      activeAlunoId: mirror.alunoId || cookieAlunoId,
      isExplicitModuleEntry: false,
      isMirror: true,
      mirrorMode: 'guardian',
      mirrorResponsavelId: mirror.responsavelId,
    }
  }

  const canBeDualRole = Boolean(user?.hasDualRole || user?.responsavel_id)
  const activeAlunoId = urlAlunoId || (canBeDualRole ? cookieAlunoId : '')

  if (user && activeAlunoId) {
    return {
      isFamily: true,
      isStudent: false,
      isResponsible: true,
      isStaff: false,
      activeAlunoId,
      isExplicitModuleEntry: false,
      isMirror: false,
      mirrorMode: null,
      mirrorResponsavelId: '',
    }
  }

  return {
    isFamily: false,
    isStudent: false,
    isResponsible: false,
    isStaff: Boolean(user),
    activeAlunoId: '',
    isExplicitModuleEntry: false,
    isMirror: false,
    mirrorMode: null,
    mirrorResponsavelId: '',
  }
}

export function usePlayContextParams() {
  const { currentUser } = useApp()
  const searchParams = useSearchParams()
  const playCtx = resolveClientPlayFamilyContext(currentUser, searchParams)
  const alunoId = String(searchParams?.get('alunoId') || playCtx.activeAlunoId || '').trim()

  const withPlayContext = useCallback(
    (href: string, overrideAlunoId?: string) =>
      buildPlayRouteWithContext(href, {
        alunoId: overrideAlunoId !== undefined ? overrideAlunoId : alunoId,
        mirrorMode: playCtx.mirrorMode,
        espelharResponsavelId: playCtx.mirrorResponsavelId,
      }),
    [alunoId, playCtx.mirrorMode, playCtx.mirrorResponsavelId]
  )

  return {
    ...playCtx,
    alunoId,
    withPlayContext,
  }
}

export async function clearPlayFamilyContextOnServer(opts?: { clearMirrorOnly?: boolean }): Promise<void> {
  clearPlayFamilyContextCookie()
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timeoutId = controller ? setTimeout(() => controller.abort(), 4000) : null
  try {
    await apiFetch('/api/impacto-play/guardian-mode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts?.clearMirrorOnly ? { clearMirror: true } : { clearContext: true }),
      ...(controller ? { signal: controller.signal } : {}),
    })
  } catch {
    // Non-blocking cleanup: client cookies are already cleared synchronously
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
  }
}

export async function fetchGuardianPlayMode(
  alunoId?: string,
  mirrorOpts?: {
    mirrorMode?: PlayMirrorTarget | null
    espelharResponsavelId?: string | null
  }
): Promise<GuardianModeStatus | null> {
  const url = buildPlayRouteWithContext('/api/impacto-play/guardian-mode', {
    alunoId,
    mirrorMode: mirrorOpts?.mirrorMode,
    espelharResponsavelId: mirrorOpts?.espelharResponsavelId,
  })
  const res = await apiFetch(url, { cache: 'no-store' })
  if (!res.ok) return null
  return (await res.json()) as GuardianModeStatus
}

export async function setGuardianPlayMode(params: {
  enabled: boolean
  alunoId?: string
  espelharResponsavelId?: string
}): Promise<{ enabled: boolean; alunoId: string | null }> {
  const res = await apiFetch('/api/impacto-play/guardian-mode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enabled: params.enabled,
      alunoId: params.alunoId || undefined,
      espelharResponsavelId: params.espelharResponsavelId || undefined,
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(json?.error || 'Não foi possível alternar o modo de jogo.')
  }

  const detail: GuardianModeChangeDetail = {
    enabled: Boolean(json.enabled),
    alunoId: json.alunoId ? String(json.alunoId) : null,
  }

  if (detail.enabled && detail.alunoId) {
    writeClientCookie(GUARDIAN_PLAY_COOKIE, detail.alunoId)
    writeClientCookie(GUARDIAN_CONTEXT_COOKIE, detail.alunoId)
  } else {
    deleteClientCookie(GUARDIAN_PLAY_COOKIE)
    deleteClientCookie(LEGACY_GUARDIAN_PLAY_COOKIE)
    if (params.alunoId) {
      writeClientCookie(GUARDIAN_CONTEXT_COOKIE, params.alunoId)
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<GuardianModeChangeDetail>(GUARDIAN_MODE_CHANGE_EVENT, { detail }))
  }

  return detail
}

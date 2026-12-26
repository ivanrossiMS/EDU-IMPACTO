'use client'

import { apiFetch } from '@/lib/api/apiClient'

export const GUARDIAN_MODE_CHANGE_EVENT = 'impacto-play:guardian-mode-change'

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
}

export interface GuardianModeChangeDetail {
  enabled: boolean
  alunoId: string | null
}

export async function fetchGuardianPlayMode(alunoId?: string): Promise<GuardianModeStatus | null> {
  const url = alunoId
    ? `/api/impacto-play/guardian-mode?alunoId=${encodeURIComponent(alunoId)}`
    : '/api/impacto-play/guardian-mode'
  const res = await apiFetch(url, { cache: 'no-store' })
  if (!res.ok) return null
  return (await res.json()) as GuardianModeStatus
}

export async function setGuardianPlayMode(params: {
  enabled: boolean
  alunoId?: string
}): Promise<{ enabled: boolean; alunoId: string | null }> {
  const res = await apiFetch('/api/impacto-play/guardian-mode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enabled: params.enabled,
      alunoId: params.alunoId || undefined,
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

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<GuardianModeChangeDetail>(GUARDIAN_MODE_CHANGE_EVENT, { detail }))
  }

  return detail
}

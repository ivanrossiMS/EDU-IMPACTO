'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Eye, Loader2, LogOut, ShieldAlert } from 'lucide-react'
import { useApp } from '@/lib/context'
import {
  buildAgendaReturnHref,
  clearPlayFamilyContextOnServer,
  fetchGuardianPlayMode,
  resolveClientPlayFamilyContext,
  type GuardianModeStatus,
} from '@/lib/impacto-play/guardianModeClient'
import { playSfx } from '@/lib/impacto-play/soundEffects'

interface MirrorPlayModeBarProps {
  compact?: boolean
}

export function MirrorPlayModeBar({ compact = false }: MirrorPlayModeBarProps) {
  const { currentUser } = useApp()
  const router = useRouter()
  const searchParams = useSearchParams()

  const playCtx = resolveClientPlayFamilyContext(currentUser, searchParams)
  const requestedAlunoId = String(searchParams?.get('alunoId') || playCtx.activeAlunoId || '').trim()

  const [status, setStatus] = useState<GuardianModeStatus | null>(null)
  const [exiting, setExiting] = useState(false)

  const loadMirrorStatus = useCallback(async () => {
    if (!playCtx.isMirror) {
      setStatus(null)
      return
    }
    const res = await fetchGuardianPlayMode(requestedAlunoId || undefined, {
      mirrorMode: playCtx.mirrorMode,
      espelharResponsavelId: playCtx.mirrorResponsavelId,
    }).catch(() => null)
    setStatus(res)
  }, [playCtx.isMirror, playCtx.mirrorMode, playCtx.mirrorResponsavelId, requestedAlunoId])

  useEffect(() => {
    void loadMirrorStatus()
  }, [loadMirrorStatus])

  if (!playCtx.isMirror) {
    return null
  }

  // If server has explicitly responded and did NOT confirm mirror session, hide banner
  if (status && !status.isMirrorSession) {
    return null
  }

  const effectiveAlunoId = status?.activeAlunoId || requestedAlunoId
  const effectiveTarget = status?.mirrorTarget || playCtx.mirrorMode
  const studentName = status?.displayName || 'Estudante'
  const guardianName = status?.mirrorGuardianName || 'Responsável'

  const agendaReturnHref = buildAgendaReturnHref({
    alunoId: effectiveAlunoId,
    mirrorMode: effectiveTarget,
    espelharResponsavelId: status?.mirrorGuardianId || playCtx.mirrorResponsavelId,
    user: currentUser,
  })

  const handleBackToAgenda = () => {
    playSfx.click()
    router.push(agendaReturnHref)
  }

  const handleExitMirror = async () => {
    if (exiting) return
    setExiting(true)
    playSfx.click()
    try {
      await clearPlayFamilyContextOnServer()
    } finally {
      router.push('/agenda-digital/admin/espelhar')
    }
  }

  return (
    <div
      role="region"
      aria-label="Modo Visualização Espelhar Impacto Play"
      className={
        compact
          ? 'mx-auto max-w-6xl px-3 pt-3 sm:px-6'
          : 'mb-4 sm:mb-5'
      }
    >
      <div className="rounded-2xl border border-rose-400/50 bg-gradient-to-r from-rose-600/90 via-red-600/90 to-rose-700/90 px-3.5 py-2.5 sm:px-5 sm:py-3 text-white shadow-[0_10px_30px_-10px_rgba(225,29,72,0.55)] backdrop-blur-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              {effectiveTarget === 'guardian' ? (
                <Eye size={16} aria-hidden="true" />
              ) : (
                <ShieldAlert size={16} aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/20 border border-white/25 text-[10px] font-black uppercase tracking-wider">
                  {effectiveTarget === 'guardian'
                    ? 'Espelhando Responsável'
                    : 'Espelhando Aluno'}
                </span>
                <span className="text-xs sm:text-sm font-black truncate">
                  {effectiveTarget === 'guardian'
                    ? `${guardianName} • Acompanhando ${studentName}`
                    : studentName}
                </span>
              </div>
              <p className="text-[11px] text-rose-100/95 leading-snug mt-0.5">
                Modo visualização (somente leitura): ações que alteram progresso, XP, moedas ou partidas estão restritas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBackToAgenda}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>Voltar à Agenda</span>
            </button>

            <button
              type="button"
              disabled={exiting}
              onClick={handleExitMirror}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white text-rose-600 hover:bg-rose-50 text-xs font-black inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-70 shadow-sm"
            >
              {exiting ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <LogOut size={14} aria-hidden="true" />
              )}
              <span>Sair do Espelho</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
